import { vertex, surface, quad, composite } from './shaders.js';

function program(gl, vert, frag) {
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

export function texture(gl, source) {
  if (!source) return null;
  const tex = gl.createTexture();
  if (!tex) throw Error('Texture allocation failed');
  try {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return tex;
  } catch (error) {
    gl.deleteTexture(tex);
    throw error;
  }
}

export function pipeline(gl) {
  const main = program(gl, vertex, surface);
  let post;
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
      target = { ...single, output, w, h, samples, dispose: owned.dispose };
      return target;
    } catch (error) {
      owned.dispose();
      throw error;
    }
  }
  return { main, post, maxSize, resize, blank, dispose() {
    target?.dispose();
    gl.deleteTexture(blank);
    gl.deleteProgram(main.handle);
    gl.deleteProgram(post.handle);
  } };
}
