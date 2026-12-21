import { pipeline, upload, uploadTextures, releaseTextures } from './gpu.js';
import { number, transform, material, lighting, camera, quality, validateScene, snapshot, textureSlots } from './state.js';

const owners = new WeakSet();

export function createStudio(canvas, options = {}) {
  if (owners.has(canvas)) throw Error('Canvas already has a renderer');
  let q = quality({ maxPixels: options.maxPixels ?? 8_400_000, samples: options.samples ?? 4,
    occlusion: options.occlusion ?? true });
  let cam = camera({ target: [0, 0, 0], distance: 5, fov: 30, yaw: 0, pitch: 0, roll: 0, ...options.camera });
  let light = lighting({ exposure: 1, rotation: 0, tint: [1, 1, 1], background: 'studio',
    key: 1, fill: 1, rim: 1, reflection: 1, ...options.lighting });
  let ratio = number(options.pixelRatio ?? globalThis.devicePixelRatio ?? 1, 'pixelRatio', 0.01);
  let width = canvas.clientWidth || canvas.width || 1, height = canvas.clientHeight || canvas.height || 1;
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, depth: false,
    antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw Error('WebGL 2 is required');
  let gpu = pipeline(gl), state = { materials: new Map(), parts: new Map() };
  let geometry = upload(gl, []), disposed = false, lost = false;
  let solid = [], transparent = [], detailed = false;
  const guard = () => { if (disposed) throw Error('Renderer disposed'); };
  const active = () => { guard(); if (lost) throw Error('WebGL context lost'); };
  function prepare(mat, previous, patch) {
    mat.maps = uploadTextures(gl, mat, previous, patch);
    mat.mask = mat.maps.reduce((flags,tex,i) => tex ? flags | (1 << i) : flags, 0);
    mat.detailed = !!(mat.mask & ~1) || mat.emissive.some(v => v !== 0);
  }
  function arrange() {
    solid = []; transparent = []; detailed = false;
    for (const mesh of geometry.meshes) {
      mesh.surface = state.materials.get(mesh.part.material);
      detailed ||= mesh.surface.detailed;
      (mesh.surface.finish === 'glass' ? transparent : solid).push(mesh);
    }
  }
  function replace(next) {
    const created = [];
    let replacement;
    try {
      for (const mat of next.materials.values()) {
        prepare(mat);
        created.push(mat.maps);
      }
      replacement = upload(gl, [...next.parts.values()]);
    } catch (error) {
      created.forEach(maps => releaseTextures(gl, maps));
      throw error;
    }
    if (next !== state) {
      geometry.dispose();
      for (const mat of state.materials.values()) releaseTextures(gl, mat.maps);
    }
    state = next;
    geometry = replacement;
    arrange();
  }
  function lose(e) { e.preventDefault(); lost = true; }
  function restore() {
    gpu = pipeline(gl);
    replace(state);
    lost = false;
    render();
    options.onRestore?.();
  }
  function resize(w, h, pixelRatio = ratio) {
    guard();
    number(w, 'width', 1);
    number(h, 'height', 1);
    ratio = number(pixelRatio, 'pixelRatio', 0.01);
    width = w;
    height = h;
  }
  function render() {
    active();
    const scale = Math.min(ratio, Math.sqrt(q.maxPixels / (width * height)), gpu.maxSize / Math.max(width, height));
    const w = Math.max(1, Math.floor(width * scale)), h = Math.max(1, Math.floor(height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const target = gpu.resize(w, h, q.samples);
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.output);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const program = detailed ? gpu.detailedProgram() : gpu.main;
    gl.useProgram(program.handle);
    const u = program.uniforms;
    const { near, far, eye, focal, matrix } = cam;
    gl.uniformMatrix3fv(u.view, false, matrix);
    gl.uniformMatrix3fv(u.lights, false, light.matrix);
    gl.uniform3fv(u.eye, eye);
    gl.uniform4f(u.projection, focal*h/w, focal, (far+near)/(far-near), -2*near*far/(far-near));
    gl.uniform1f(u.exposure, light.exposure);
    gl.uniform4fv(u.intensity, light.intensity);
    gl.uniform3fv(u.tint, light.tint);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.albedo, 0);
    const bound = [];
    let last = null, lastMask = -1, draws = 0, triangles = 0;
    function draw(mesh) {
      const { part, surface, vao, type, count } = mesh;
      if (!part.visible) return;
      const mask = part.texcoords ? surface.mask : 0;
      if (last !== surface || lastMask !== mask) {
        const { color, metalness, roughness, index, maps, doubleSided } = surface;
        if (doubleSided) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
        gl.uniform4f(u.material, color[0], color[1], color[2], metalness);
        gl.uniform1f(u.roughness, roughness);
        gl.uniform1i(u.kind, index);
        gl.uniform1i(u.mapped, mask & 1);
        if (detailed) {
          gl.uniform1i(u.mapMask, mask);
          gl.uniform2f(u.mapFactors, surface.normalScale, surface.occlusionStrength);
          gl.uniform3fv(u.emissive, surface.emissive);
        }
        for (let i=0; i<(detailed ? textureSlots.length : 1); i++) {
          const tex = maps[i] ?? gpu.blank;
          if (bound[i] === tex) continue;
          gl.activeTexture(gl.TEXTURE0+i);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          bound[i] = tex;
        }
        last = surface;
        lastMask = mask;
      }
      gl.uniform3fv(u.offset, part.position);
      gl.uniform1f(u.scale, part.scale);
      gl.uniformMatrix3fv(u.orientation, false, part.matrix);
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, count, type, 0);
      draws++;
      triangles += count / 3;
    }
    solid.forEach(draw);
    if (transparent.length) {
      const depth = ({ part: { position: p } }) => matrix[2]*p[0] + matrix[5]*p[1] + matrix[8]*p[2];
      transparent.sort((a,b) => depth(b) - depth(a));
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      transparent.forEach(draw);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    if (target.samples) {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fb);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
    gl.useProgram(gpu.post.handle);
    const post = gpu.post.uniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target.color);
    gl.uniform1i(post.art, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, target.depth);
    gl.uniform1i(post.depth, 1);
    gl.uniform2f(post.planes, near, far);
    gl.uniform1f(post.aspect, w / h);
    gl.uniform2f(post.kernel, focal * 0.5, cam.distance / 150);
    gl.uniform4fv(post.backdrop, light.backdrop);
    gl.uniform1i(post.detail, q.occlusion ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return { width: w, height: h, samples: target.samples, triangles, draws };
  }
  owners.add(canvas);
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);
  return {
    get canvas() { return canvas; },
    getSettings() {
      guard();
      const { target, yaw, pitch, roll, fov, distance } = cam;
      const { exposure, rotation, tint, background, key, fill, rim, reflection } = light;
      const { maxPixels, samples, occlusion } = q;
      return {
        camera: { target: [...target], yaw, pitch, roll, fov, distance },
        lighting: { exposure, rotation, tint: [...tint], key, fill, rim, reflection,
          background: typeof background === 'string' ? background : [...background] },
        quality: { maxPixels, samples, occlusion },
        width, height, pixelRatio: ratio
      };
    },
    getScene() { guard(); return snapshot(state); },
    setScene(scene) { active(); replace(validateScene(scene)); },
    setTransform(id, patch) {
      guard();
      const part = state.parts.get(id);
      if (!part) throw Error('Unknown part: ' + id);
      transform(part, patch);
    },
    setMaterial(name, patch) {
      active();
      const current = state.materials.get(name);
      if (!current) throw Error('Unknown material: ' + name);
      const next = material({ ...current, ...patch });
      prepare(next, current, patch);
      const reclassify = current.finish !== next.finish || current.detailed !== next.detailed;
      Object.assign(current, next);
      if (reclassify) arrange();
    },
    setCamera(patch) { guard(); cam = camera({ ...cam, ...patch }); },
    setLighting(patch) { guard(); light = lighting({ ...light, ...patch }); },
    setQuality(patch) { guard(); q = quality({ ...q, ...patch }); },
    resize, render,
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', restore);
      gl.bindVertexArray(null);
      gl.useProgram(null);
      geometry.dispose();
      for (const mat of state.materials.values()) releaseTextures(gl, mat.maps);
      gpu.dispose();
      geometry = gpu = state = null;
      solid = transparent = [];
      owners.delete(canvas);
    }
  };
}
