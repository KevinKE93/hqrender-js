import { vertex, surface, quad, composite } from './shaders.js';
import { textureSlots } from './state.js';

export function program(gl, vert, frag) {
  const handle = gl.createProgram();
  try {
    for (const [stage, code] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const shader = gl.createShader(stage);
      try {
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(handle, shader);
      } finally { gl.deleteShader(shader); }
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(handle));
    const uniforms = {};
    const n = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const { name } = gl.getActiveUniform(handle, i);
      uniforms[name] = gl.getUniformLocation(handle, name);
    }
    return { handle, uniforms };
  } catch (error) {
    gl.deleteProgram(handle);
    throw error;
  }
}

function resources(gl) {
  const release = [];
  function create(type) {
    const obj = gl['create' + type]();
    if (!obj) throw Error('Cannot allocate WebGL ' + type);
    release.push(() => gl['delete' + type](obj));
    return obj;
  }
  return { create, dispose() { while (release.length) release.pop()(); } };
}

export function upload(gl, parts) {
  const owned = resources(gl);
  const buffers = new Map();
  function bind(target, array) {
    if (buffers.has(array)) {
      gl.bindBuffer(target, buffers.get(array));
    } else {
      const handle = owned.create('Buffer');
      buffers.set(array, handle);
      gl.bindBuffer(target, handle);
      gl.bufferData(target, array, gl.STATIC_DRAW);
    }
  }
  try {
    const meshes = parts.map(part => {
      const vao = owned.create('VertexArray');
      gl.bindVertexArray(vao);
      [part.positions, part.normals, part.texcoords].forEach((data, i) => {
        if (!data) return;
        bind(gl.ARRAY_BUFFER, data);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 0, 0);
      });
      bind(gl.ELEMENT_ARRAY_BUFFER, part.indices);
      const type = part.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      return { part, vao, type, count: part.indices.length };
    });
    return { meshes, dispose: owned.dispose };
  } catch (error) {
    owned.dispose();
    throw error;
  } finally {
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
}

function texture(gl, source, srgb) {
  if (typeof source !== 'object') throw TypeError('Expected a texture image source');
  const tex = gl.createTexture();
  if (!tex) throw Error('Texture allocation failed');
  const conversion = gl.getParameter(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL);
  try {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw Error('Texture upload failed (WebGL ' + error + ')');
    return tex;
  } catch (error) {
    gl.deleteTexture(tex);
    throw error;
  } finally {
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, conversion);
  }
}

export function releaseTextures(gl, maps, keep = []) {
  for (const tex of new Set(maps)) if (tex && !keep.includes(tex)) gl.deleteTexture(tex);
}

// Stage replacements before releasing old handles. Reuse untouched slots and
// share packed maps within one material, except across colour spaces.
export function uploadTextures(gl, mat, previous, patch) {
  if (previous && !textureSlots.some(slot => slot in patch)) return previous.maps;
  const maps = [], old = previous?.maps ?? [];
  const colors = new Map(), data = new Map();
  try {
    for (const [i,slot] of textureSlots.entries()) {
      const source = mat[slot];
      if (source == null) continue;
      const srgb = slot === 'albedo' || slot === 'emissiveMap';
      const cache = srgb ? colors : data;
      if (!cache.has(source)) {
        const refresh = !previous || textureSlots.some(key => key in patch && mat[key] === source);
        cache.set(source, refresh ? texture(gl, source, srgb) : old[i]);
      }
      maps[i] = cache.get(source);
    }
  } catch (error) {
    releaseTextures(gl, maps, old);
    throw error;
  }
  releaseTextures(gl, old, maps);
  return maps;
}

export function pipeline(gl, cook = false, ggx = false) {
  const flags = (cook ? '#define COOK_TORRANCE\n' : '') + (ggx ? '#define GGX_IBL\n' : '');
  const fragment = flags ? surface.replace('\n','\n'+flags) : surface;
  const main = program(gl, vertex, fragment);
  const variants = new Map([[0, main]]);
  let post, reflected;
  try { post = program(gl, quad, composite); }
  catch (error) { gl.deleteProgram(main.handle); throw error; }
  const possible = format => [...gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)];
  const depthRates = possible(gl.DEPTH_COMPONENT24);
  const rates = possible(gl.RGBA8).filter(rate => depthRates.includes(rate));
  const maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  const blank = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, blank);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    new Uint8Array([255, 255, 255, 255]));
  let target;
  function resize(w, h, requested) {
    const samples = Math.max(0, ...rates.filter(rate => rate <= requested));
    if (target && target.w === w && target.h === h && target.samples === samples) return target;
    target?.dispose();
    target = null;
    const owned = resources(gl);
    const attach = (format, point, ms) => {
      if (ms) {
        const rb = owned.create('Renderbuffer');
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, rb);
        return rb;
      }
      const tex = owned.create('Texture');
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
      for (const p of [gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_S])
        gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, point, gl.TEXTURE_2D, tex, 0);
      return tex;
    };
    const allocate = ms => {
      const fb = owned.create('Framebuffer');
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      const color = attach(gl.RGBA8, gl.COLOR_ATTACHMENT0, ms);
      const depth = attach(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, ms);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Framebuffer incomplete. Reduce maxPixels or samples.');
      return { fb, color, depth };
    };
    try {
      const single = allocate(false);
      const output = samples ? allocate(true).fb : single.fb;
      let copy;
      function opaqueSnapshot(){
        // Reuse the resolve target under MSAA. Single-sample drawing requires
        // a distinct target to avoid sampling an attached texture.
        const dst=samples ? single : (copy ??= allocate(false));
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,output);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,dst.fb);
        gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER,output);
        return dst;
      }
      target = { ...single, output, w, h, samples, opaqueSnapshot, dispose: owned.dispose };
      return target;
    } catch (error) {
      owned.dispose();
      throw error;
    }
  }
  // Compile optional paths only on demand. Simple scenes avoid the extra samplers.
  function surfaceProgram(maps, environment, shadows, instances, finishes, custom, lens, coat, local, filmic) {
    const mask = Number(maps) + 2*Number(environment) + 4*Number(shadows) + 8*Number(instances) + 16*Number(finishes) + 32*Number(custom)
      + 64*Number(lens) + 128*Number(coat) + 256*Number(local) + 512*Number(filmic);
    if (variants.has(mask)) return variants.get(mask);
    const define = '\n' + (custom ? '#define RESPONSE\n' : '') + (finishes ? '#define FINISHES\n' : '') + (instances ? '#define INSTANCING\n' : '') + (maps ? '#define MATERIAL_MAPS\n' : '') +
      (environment ? '#define ENVIRONMENT\n' : '') + (shadows ? '#define SHADOWS\n' : '');
    const extra = (lens ? '#define LENS\n' : '') + (coat ? '#define CLEARCOAT\n' : '') +
      (local ? '#define LOCAL_SHADOW\n' : '') + (filmic ? '#define FILMIC\n' : '');
    const next = program(gl, vertex.replace('\n', define), fragment.replace('\n', define+extra));
    gl.useProgram(next.handle);
    const u = next.uniforms;
    if (lens) {
      gl.uniform1i(u.opaqueColor,7);
      gl.uniform1i(u.opaqueDepth,8);
    }
    if (maps) textureSlots.forEach((slot,i) => gl.uniform1i(u[slot], i));
    if (environment) gl.uniform1i(u.environmentMap, 5);
    if (shadows) gl.uniform1i(u.shadowMap, 6);
    variants.set(mask,next);
    return next;
  }
  function compositeProgram(reflect) {
    if (!reflect) return post;
    return reflected ??= program(gl, quad, composite.replace('\n','\n#define GROUND\n'));
  }
  return { surfaceProgram, compositeProgram, maxSize, resize, blank, dispose() {
    if (reflected) gl.deleteProgram(reflected.handle);
    target?.dispose();
    gl.deleteTexture(blank);
    for (const p of variants.values()) gl.deleteProgram(p.handle);
    gl.deleteProgram(post.handle);
  } };
}
