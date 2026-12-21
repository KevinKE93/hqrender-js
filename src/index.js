import { pipeline, upload, uploadTextures, releaseTextures } from './gpu.js';
import { number, transform, material, lighting, camera, quality, validateScene, snapshot, textureSlots } from './state.js';

import { createBatches } from './batches.js';
import { uploadEnvironment } from './environment.js';
import { createShadows } from './shadows.js';

export { materialPreset } from './state.js';

const owners = new WeakSet();

export function createStudio(canvas, options = {}) {
  if (owners.has(canvas)) throw Error('Canvas already has a renderer');
  const { shading = 'classic', ibl = 'classic' } = options;
  if (shading !== 'classic' && shading !== 'cook-torrance') throw RangeError('Invalid shading');
  if (ibl !== 'classic' && ibl !== 'ggx') throw RangeError('Invalid ibl');
  const cook = shading==='cook-torrance', ggx = ibl==='ggx';
  let q = quality({ maxPixels: options.maxPixels ?? 8_400_000, samples: options.samples ?? 4,
    occlusion: options.occlusion ?? true, instancing: options.instancing ?? true,
    culling: options.culling ?? true, shadowMapSize: options.shadowMapSize ?? 0 });
  let cam = camera({ target: [0, 0, 0], distance: 5, fov: 30, yaw: 0, pitch: 0, roll: 0, ...options.camera });
  let light = lighting({ exposure: 1, rotation: 0, tint: [1, 1, 1], background: 'studio',
    environment: null, environmentIntensity: 1, shadowStrength: .78,
    key: 1, fill: 1, rim: 1, reflection: 1, ...options.lighting });
  let ratio = number(options.pixelRatio ?? globalThis.devicePixelRatio ?? 1, 'pixelRatio', 0.01);
  let width = canvas.clientWidth || canvas.width || 1, height = canvas.clientHeight || canvas.height || 1;
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, depth: false,
    antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw Error('WebGL 2 is required');
  let gpu = pipeline(gl,cook,ggx), state = { materials: new Map(), parts: new Map() };
  let environment=null, shadows=null;
  try { if (light.environment != null) environment=uploadEnvironment(gl,light.environment,ggx); }
  catch (error) { gpu.dispose(); throw error; }
  let geometry = upload(gl, []), disposed = false, lost = false;
  let batches = createBatches(gl,geometry.meshes);
  let poseRevision=0, customSurfaces=0, coatedSurfaces=0;
  // The offscreen attachments survive presentation. A backdrop only needs
  // composition. Relighting can reuse the resolved depth of an unchanged pose.
  let previousFrame, resolvedDepth, backdropOnly=false;
  function invalidateGeometry() { previousFrame=resolvedDepth=null; }
  let solid = [], transparent = [], detailed = false, finishes = false;
  const guard = () => { if (disposed) throw Error('Renderer disposed'); };
  const active = () => { guard(); if (lost) throw Error('WebGL context lost'); };
  function prepare(mat, previous, patch) {
    mat.lens = mat.finish==='glass' && mat.refraction?.ior>1 && mat.refraction.thicknessScale>0;
    mat.custom = mat.reflection!==1 || mat.specular!==1 || mat.diffuse!==1;
    mat.maps = uploadTextures(gl, mat, previous, patch);
    mat.mask = mat.maps.reduce((flags,tex,i) => tex ? flags | (1 << i) : flags, 0);
    mat.detailed = !!(mat.mask & ~1) || mat.emissive.some(v => v !== 0);
  }
  function arrange() {
    invalidateGeometry();
    shadows?.invalidate();
    solid = []; transparent = []; detailed = false; finishes = false;
    for (const mesh of geometry.meshes) {
      mesh.surface = state.materials.get(mesh.part.material);
      detailed ||= mesh.surface.detailed;
      // Plain glTF surfaces and glass never need procedural grain or seams.
      finishes ||= mesh.surface.index !== 0 && mesh.surface.finish !== 'glass';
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
      batches.dispose();
      geometry.dispose();
      for (const mat of state.materials.values()) releaseTextures(gl, mat.maps);
    }
    customSurfaces=coatedSurfaces=0;
    for (const mat of next.materials.values()) {
      if (mat.custom) customSurfaces++;
      if (mat.clearcoat>0) coatedSurfaces++;
    }
    state = next;
    geometry = replacement;
    batches = createBatches(gl,geometry.meshes);
    arrange();
  }
  function lose(e) { e.preventDefault(); lost = true; }
  function restore() {
    gpu = pipeline(gl,cook,ggx);
    shadows = null;
    environment = light.environment == null ? null : uploadEnvironment(gl,light.environment,ggx);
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
  function composite(target) {
    const {w,h}=target, {near,far,focal}=cam;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
    const ground = light.groundReflection;
    const program = gpu.compositeProgram(ground?.strength>0);
    gl.useProgram(program.handle);
    const post = program.uniforms;
    if (ground?.strength>0) {
      const m=cam.matrix;
      gl.uniform3f(post.groundNormal,m[3],m[4],m[5]);
      gl.uniform4f(post.ground,cam.eye[1]-ground.planeY,ground.strength,ground.maxDistance,focal);
    }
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
  }
  function render() {
    active();
    const scale = Math.min(ratio, Math.sqrt(q.maxPixels / (width * height)), gpu.maxSize / Math.max(width, height));
    const w = Math.max(1, Math.floor(width * scale)), h = Math.max(1, Math.floor(height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    if (backdropOnly && previousFrame && previousFrame.target.w===w && previousFrame.target.h===h) {
      gl.viewport(0, 0, w, h);
      const {target,triangles,culled}=previousFrame;
      composite(target);
      return { width:w, height:h, samples:target.samples, triangles, draws:0, instancedDraws:0, culled, shadowDraws:0, reused:true };
    }
    backdropOnly=false;
    previousFrame=null;
    const {groups,culled,hasInstances} = batches.prepare(solid,cam,w/h,q,poseRevision);
    const size = Math.min(q.shadowMapSize,gpu.maxSize);
    if (shadows && shadows.size !== size) { shadows.dispose(); shadows=null; }
    const useShadows = size>0 && light.key>0 && light.shadowStrength>0 && solid.length>0;
    if (useShadows && !shadows) shadows=createShadows(gl,size);
    const shadowDraws = useShadows ? shadows.update(solid,batches.sphere,light.matrix,light.shadowFocus) : 0;
    const shadowed = useShadows && shadows.valid;
    const target = gpu.resize(w, h, q.samples);
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.output);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const custom = customSurfaces>0 || light.ambient!==1 || light.specular!==1 || light.diffuse!==1;
    const lens=transparent.some(mesh=>mesh.part.visible && mesh.surface.lens);
    const coat=cook && coatedSurfaces>0;
    const program = gpu.surfaceProgram(detailed,!!environment,shadowed,hasInstances,finishes,custom,
      lens,coat,shadowed && !!light.shadowFocus,light.toneMapping==='filmic');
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
    if (environment) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D,environment);
      gl.uniform1f(u.environmentIntensity,light.environmentIntensity);
      if (ggx) gl.uniform1f(u.reflectionCompression,light.reflectionCompression);
    }
    if (shadowed) shadows.bind(u,light.shadowStrength);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.albedo, 0);
    const bound = [];
    let last = null, lastMask = -1, draws = 0, triangles = 0, instancedDraws = 0;
    let instanced, previousPart, previousSide = null, previousKind, previousMap;
    function draw(mesh, group) {
      const { part, surface, vao, type, count } = mesh;
      if (!part.visible) return;
      const mask = part.texcoords ? surface.mask : 0;
      if (last !== surface || lastMask !== mask) {
        const { color, metalness, roughness, index, maps, doubleSided } = surface;
        if (previousSide !== doubleSided) {
          if (doubleSided) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
          previousSide = doubleSided;
        }
        gl.uniform4f(u.material, color[0], color[1], color[2], metalness);
        gl.uniform1f(u.roughness, roughness);
        if (custom && (!last || last.diffuse!==surface.diffuse || last.specular!==surface.specular ||
            last.reflection!==surface.reflection)) {
          gl.uniform4f(u.response, light.ambient, light.diffuse*surface.diffuse,
            light.specular*surface.specular, surface.reflection);
        }
        if (coat && (!last || last.clearcoat!==surface.clearcoat || last.clearcoatRoughness!==surface.clearcoatRoughness))
          gl.uniform2f(u.coat,surface.clearcoat,surface.clearcoatRoughness);
        if (lens && index===4) {
          const r=surface.refraction;
          if (surface.lens) {
            gl.uniform4f(u.lens,r.ior,r.backZ,r.thicknessScale,r.transmission);
            gl.uniform2f(u.coating,r.reflection,r.dispersion);
          } else gl.uniform4f(u.lens,0,0,0,0);
        }
        if (previousKind !== index) gl.uniform1i(u.kind, index);
        if (previousMap !== (mask & 1)) gl.uniform1i(u.mapped, mask & 1);
        previousKind = index;
        previousMap = mask & 1;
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
      const copies = group ? group.count : 1;
      if (hasInstances && instanced !== (copies>1)) {
        instanced = copies>1;
        gl.uniform1i(u.instanced,instanced ? 1 : 0);
      }
      if (instanced) {
        group.bind();
        gl.drawElementsInstanced(gl.TRIANGLES,count,type,0,copies);
        instancedDraws++;
      } else {
        // Parts in one assembly often share their pose but use different materials.
        const old = previousPart;
        const p=part.position, r=part.rotation;
        if (!old || p[0]!==old.position[0] || p[1]!==old.position[1] || p[2]!==old.position[2])
          gl.uniform3fv(u.offset, p);
        if (!old || part.scale!==old.scale) gl.uniform1f(u.scale, part.scale);
        if (!old || r[0]!==old.rotation[0] || r[1]!==old.rotation[1] || r[2]!==old.rotation[2])
          gl.uniformMatrix3fv(u.orientation, false, part.matrix);
        previousPart = part;
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, count, type, 0);
      }
      draws++;
      triangles += copies * (count / 3);
    }
    for (const group of groups) draw(group.mesh, group);
    if (transparent.length) {
      if (lens) {
        // Allocation may change the active texture. Preserve all material bindings.
        gl.activeTexture(gl.TEXTURE7);
        const opaque=target.opaqueSnapshot();
        gl.bindTexture(gl.TEXTURE_2D,opaque.color);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.activeTexture(gl.TEXTURE8);
        gl.bindTexture(gl.TEXTURE_2D,opaque.depth);
        // The multisample resolve now holds opaque-only depth, even on relights.
        resolvedDepth=null;
      }
      const depth = ({ part: { position: p } }) => matrix[2]*p[0] + matrix[5]*p[1] + matrix[8]*p[2];
      transparent.sort((a,b) => depth(b) - depth(a));
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      let writeDepth=true;
      for (const mesh of transparent) {
        if (!mesh.part.visible) continue;
        if (mesh.surface.lens!==writeDepth) gl.depthMask(writeDepth=mesh.surface.lens);
        draw(mesh,null);
      }
      if (!writeDepth) gl.depthMask(true);
      if (lens) {
        gl.activeTexture(gl.TEXTURE7);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
        gl.bindTexture(gl.TEXTURE_2D,null);
        gl.activeTexture(gl.TEXTURE8);
        gl.bindTexture(gl.TEXTURE_2D,null);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.disable(gl.BLEND);
    }
    if (target.samples) {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fb);
      // Both contact shading and ground reflections need resolved depth.
      const needDepth = q.occlusion || light.groundReflection?.strength>0;
      const bits = gl.COLOR_BUFFER_BIT | (needDepth && resolvedDepth!==target ? gl.DEPTH_BUFFER_BIT : 0);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, bits, gl.NEAREST);
    }
    if (q.occlusion || light.groundReflection?.strength>0) resolvedDepth=target;
    previousFrame={target,triangles,culled};
    composite(target);
    return { width: w, height: h, samples: target.samples, triangles, draws, instancedDraws, culled, shadowDraws, reused:false };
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
      const { maxPixels, samples, occlusion, instancing, culling, shadowMapSize } = q;
      const { environment, environmentIntensity, shadowStrength, ambient, diffuse, specular } = light;
      return {
        shading, ibl,
        camera: { target: [...target], yaw, pitch, roll, fov, distance },
        lighting: { exposure, rotation, tint: [...tint], key, fill, rim, reflection, ambient, diffuse, specular,
          environment, environmentIntensity, shadowStrength,
          toneMapping: light.toneMapping, reflectionCompression: light.reflectionCompression,
          groundReflection: light.groundReflection && {...light.groundReflection},
          shadowFocus: light.shadowFocus && {center:[...light.shadowFocus.center],radius:light.shadowFocus.radius},
          background: typeof background === 'string' ? background : [...background] },
        quality: { maxPixels, samples, occlusion, instancing, culling, shadowMapSize },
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
      invalidateGeometry();
      poseRevision++;
      shadows?.invalidate();
    },
    setMaterial(name, patch) {
      active();
      const current = state.materials.get(name);
      if (!current) throw Error('Unknown material: ' + name);
      const next = material({ ...current, ...patch });
      prepare(next, current, patch);
      // Toggling back-face culling changes depth even on an opaque material.
      if (current.doubleSided!==next.doubleSided || current.lens!==next.lens) resolvedDepth=null;
      coatedSurfaces += Number(next.clearcoat>0)-Number(current.clearcoat>0);
      previousFrame=null;
      const reclassify = current.finish !== next.finish || current.detailed !== next.detailed;
      if (current.custom !== next.custom) customSurfaces += next.custom ? 1 : -1;
      Object.assign(current, next);
      if (reclassify) arrange();
    },
    setCamera(patch) { guard(); cam = camera({ ...cam, ...patch }); invalidateGeometry(); },
    setLighting(patch) {
      guard();
      const next = lighting({ ...light, ...patch });
      if (next.environment !== light.environment && !lost) {
        const texture = next.environment == null ? null : uploadEnvironment(gl,next.environment,ggx);
        if (environment) gl.deleteTexture(environment);
        environment = texture;
      }
      const before=light.shadowFocus, after=next.shadowFocus;
      if (next.rotation!==light.rotation || before?.radius!==after?.radius ||
          (after && after.center.some((x,i)=>x!==before.center[i]))) shadows?.invalidate();
      backdropOnly=Object.keys(patch).length===1 && Object.hasOwn(patch,'background');
      if (!backdropOnly) previousFrame=null;
      light = next;
    },
    setQuality(patch) {
      guard();
      const next=quality({ ...q, ...patch });
      if (Object.keys(q).some(k=>q[k]!==next[k])) invalidateGeometry();
      q=next;
    },
    resize, render,
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', restore);
      gl.bindVertexArray(null);
      gl.useProgram(null);
      batches.dispose();
      shadows?.dispose();
      if (environment) gl.deleteTexture(environment);
      geometry.dispose();
      for (const mat of state.materials.values()) releaseTextures(gl, mat.maps);
      gpu.dispose();
      geometry = gpu = state = batches = shadows = environment = light = null;
      solid = transparent = [];
      invalidateGeometry();
      owners.delete(canvas);
    }
  };
}
