import { decodeScene } from './codec.js';
import { decodeGLB } from './glb.js';
import { decodeGLTF, decodeOBJ } from './formats.js';
import { fit } from './framing.js';
import { textureSlots, validateScene } from './state.js';

// Match the renderer's transform order. Transform actual vertices, since a
// rotated local bounding box can be much larger than the content it encloses.
export function describeScene(scene, format, visibleOnly = false) {
  const { parts, materials } = validateScene(scene);
  if (!parts.size) throw Error('Cannot frame an empty scene');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { positions: p, matrix: m, position, scale, visible } of parts.values()) {
    if (visibleOnly && !visible) continue;
    for (let i=0; i<p.length; i+=3) {
      for (let k=0; k<3; k++) {
        const value = position[k] + scale * (p[i]*m[k] + p[i+1]*m[k+3] + p[i+2]*m[k+6]);
        min[k] = Math.min(min[k], value);
        max[k] = Math.max(max[k], value);
      }
    }
  }
  if (visibleOnly && min[0] === Infinity) throw Error('Cannot frame an empty view');
  if (![...min,...max].every(v => Number.isFinite(Math.fround(v)))) throw Error('World bounds overflow');
  const materialNames = Object.fromEntries(Array.from(materials.keys(), key => [key, key]));
  return { scene, format, bounds:{ min, max }, camera:fit(min,max), materialNames, warnings:[], dispose() {} };
}

export async function decodeModel(bytes, format) {
  switch (format) {
    case 'sgl': return describeScene(await decodeScene(bytes), format);
    case 'glb': return { ...await decodeGLB(bytes), format };
    case 'gltf': return { ...await decodeGLTF(bytes), format };
    case 'obj': return { ...decodeOBJ(bytes), format };
    default: throw Error('Unknown model format');
  }
}

export function bitmaps(scene) {
  const images = new Set();
  for (const material of Object.values(scene.materials)) {
    for (const key of textureSlots) {
      if (material[key]) images.add(material[key]);
    }
  }
  return images;
}
