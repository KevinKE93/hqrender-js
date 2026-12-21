const rad = Math.PI / 180;
const finishes = ['plain', 'stripe', 'leather', 'frost', 'glass', 'enamel', 'ink',
  'polished', 'gem', 'brushed', 'satin', 'engraved'];
export const textureSlots = ['albedo', 'normalMap', 'metallicRoughnessMap', 'occlusionMap', 'emissiveMap'];
export const defaultClearcoatRoughness = .15;

export function number(value, label, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(value) || value < min || value > max) throw RangeError('Invalid ' + label);
  return value;
}
function triple(a, label, min, max) {
  if (!a || a.length !== 3) throw TypeError('Expected a 3-vector for ' + label);
  return [number(a[0], label, min, max), number(a[1], label, min, max), number(a[2], label, min, max)];
}

export function quality(q) {
  if (![0, 2, 4].includes(q.samples)) throw RangeError('Expected 0, 2 or 4 samples');
  if (typeof q.occlusion !== 'boolean') throw TypeError('Expected boolean occlusion');
  if (typeof q.instancing !== 'boolean' || typeof q.culling !== 'boolean')
    throw TypeError('Expected boolean instancing and culling');
  if (![0,512,1024,2048,4096].includes(q.shadowMapSize)) throw RangeError('Invalid shadowMapSize');
  number(q.maxPixels, 'maxPixels', 1);
  return q;
}

const presets = {
  gold: { color: [1, .72, .29], metalness: 1, roughness: .18 },
  brushedSteel: { color: [.56, .59, .63], metalness: 1, roughness: .34, finish: 'brushed' },
  ceramic: { color: [.82, .79, .73], roughness: .2 },
  leather: { color: [.17, .055, .025], roughness: .72, finish: 'leather', reflection: .65, specular: .55 },
  glass: { color: [.86, .94, 1], roughness: .08, finish: 'glass' },
  mattePlastic: { color: [.08, .12, .19], roughness: .78, reflection: .5, specular: .35 }
};

export function materialPreset(name, overrides = {}) {
  if (typeof name !== 'string' || !Object.hasOwn(presets, name)) throw RangeError('Unknown material preset');
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides))
    throw TypeError('Expected material overrides');
  return snapshotMaterial(material({ ...presets[name], ...overrides }));
}

function multipliers({ reflection = 1, diffuse = 1, specular = 1 }) {
  return { reflection: number(reflection, 'reflection', 0), diffuse: number(diffuse, 'diffuse', 0),
    specular: number(specular, 'specular', 0) };
}

export function normalizeRefraction(value) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw TypeError('Invalid refraction');
  const { backZ, ior = 1.52, thicknessScale = 1, transmission = .98, reflection = 1, dispersion = 0 } = value;
  return {
    backZ: number(backZ, 'refraction.backZ'),
    ior: number(ior, 'refraction.ior', 1, 3),
    thicknessScale: number(thicknessScale, 'refraction.thicknessScale', 0, 10),
    transmission: number(transmission, 'refraction.transmission', 0, 1),
    reflection: number(reflection, 'refraction.reflection', 0, 4),
    dispersion: number(dispersion, 'refraction.dispersion', 0, .2)
  };
}

export function material(m) {
  const index = finishes.indexOf(m.finish ?? 'plain');
  if (index === -1) throw Error('Unknown finish ' + m.finish);
  if (m.doubleSided !== undefined && typeof m.doubleSided !== 'boolean') throw TypeError('Invalid doubleSided');
  const color = triple(m.color, 'color', 0, 1);
  const metalness = number(m.metalness ?? 0, 'metalness', 0, 1);
  const roughness = number(m.roughness ?? 0.35, 'roughness', 0, 1);
  const { clearcoat = 0, clearcoatRoughness = defaultClearcoatRoughness } = m;
  number(clearcoat, 'clearcoat', 0, 1);
  number(clearcoatRoughness, 'clearcoatRoughness', 0, 1);
  const normalScale = number(m.normalScale ?? 1, 'normalScale');
  const occlusionStrength = number(m.occlusionStrength ?? 1, 'occlusionStrength', 0, 1);
  const emissive = triple(m.emissive ?? [0,0,0], 'emissive', 0);
  return { ...m, ...multipliers(m), color, index, metalness, roughness, normalScale, occlusionStrength, emissive,
    clearcoat, clearcoatRoughness, refraction: normalizeRefraction(m.refraction) };
}

export function lighting(opts) {
  number(opts.environmentIntensity, 'environmentIntensity', 0);
  number(opts.shadowStrength, 'shadowStrength', 0, 1);
  const angle = number(opts.rotation, 'rotation') * rad;
  const s = Math.sin(angle), c = Math.cos(angle);
  const backdrop = opts.background === 'studio' ? [0, 0, 0, -1]
    : opts.background === 'transparent' ? [0, 0, 0, 0]
    : [...triple(opts.background, 'background', 0, 1), 1];
  const controls = multipliers(opts);
  const { ambient = 1, reflectionCompression = 0, toneMapping = 'classic', shadowFocus: focus } = opts;
  if (toneMapping !== 'classic' && toneMapping !== 'filmic') throw RangeError('Invalid toneMapping');
  const shadowFocus = focus == null ? null : {
    center: triple(focus.center, 'shadowFocus.center'),
    radius: number(focus.radius, 'shadowFocus.radius', Number.MIN_VALUE)
  };
  const ground = opts.groundReflection;
  const { strength = .4, maxDistance = 20 } = ground ?? {};
  const groundReflection = ground == null ? null : {
    planeY: number(ground.planeY, 'groundReflection.planeY'),
    strength: number(strength, 'groundReflection.strength', 0, 1),
    maxDistance: number(maxDistance, 'groundReflection.maxDistance', Number.MIN_VALUE)
  };
  return { ...opts, ...controls, toneMapping, shadowFocus, groundReflection, ambient: number(ambient, 'ambient', 0),
    reflectionCompression: number(reflectionCompression, 'reflectionCompression', 0, 1),
    backdrop, exposure: number(opts.exposure, 'exposure', 0),
    background: typeof opts.background === 'string' ? opts.background : backdrop.slice(0,3),
    tint: triple(opts.tint, 'tint', 0),
    intensity: [number(opts.key, 'key', 0), number(opts.fill, 'fill', 0), number(opts.rim, 'rim', 0), controls.reflection],
    matrix: [s, c, 0, 0, 0, 1, -c, s, 0] };
}

export function camera(cam) {
  const d = number(cam.distance, 'distance', 1e-8);
  const y = number(cam.yaw, 'yaw') * rad, p = number(cam.pitch, 'pitch') * rad;
  const r = number(cam.roll, 'roll') * rad;
  const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p);
  const cr = Math.cos(r), sr = Math.sin(r);
  const target = triple(cam.target, 'target');
  const eye = [target[0] + d * sy * cp, target[1] + d * sp, target[2] + d * cy * cp];
  const matrix = [
    cr*cy + sr*sy*sp, sr*cy - cr*sy*sp, -sy*cp,
    -sr*cp, cr*cp, -sp,
    -cr*sy + sr*cy*sp, -sr*sy - cr*cy*sp, -cy*cp
  ];
  const focal = 1 / Math.tan(number(cam.fov, 'fov', 1, 175) * rad / 2);
  return { ...cam, target, eye, matrix, focal, near: d * 0.01, far: d * 64 };
}

export function transform(part, patch) {
  const position = patch.position === undefined ? part.position : triple(patch.position, 'position');
  const scale = patch.scale === undefined ? part.scale : number(patch.scale, 'scale', 1e-8);
  if (patch.visible !== undefined && typeof patch.visible !== 'boolean') throw TypeError('Invalid visibility');
  if (patch.rotation !== undefined) {
    const [x, y, z] = triple(patch.rotation, 'rotation');
    part.rotation = [x,y,z];
    const a = Math.cos(x*rad), b = Math.sin(x*rad), c = Math.cos(y*rad);
    const d = Math.sin(y*rad), e = Math.cos(z*rad), f = Math.sin(z*rad);
    // Rz * Ry * Rx, column-major as expected by uniformMatrix3fv.
    const m = part.matrix;
    m[0]=c*e; m[1]=c*f; m[2]=-d;
    m[3]=b*d*e-a*f; m[4]=b*d*f+a*e; m[5]=b*c;
    m[6]=a*d*e+b*f; m[7]=a*d*f-b*e; m[8]=a*c;
  }
  part.position = position;
  part.scale = scale;
  part.visible = patch.visible ?? part.visible;
}

export function validateScene(input) {
  const materials = new Map(Object.entries(input.materials).map(([name, m]) => [name, material(m)]));
  const parts = new Map();
  const checked = new Map();
  for (const data of input.parts) {
    const { id, positions, normals, indices, texcoords } = data;
    if (!id || typeof id !== 'string' || parts.has(id)) throw Error('Invalid or duplicate part id: ' + id);
    if (!materials.has(data.material)) throw Error('Unknown material for ' + id);
    if (!(positions instanceof Float32Array) || positions.length % 3 || !positions.length ||
        !(normals instanceof Float32Array) || normals.length !== positions.length ||
        (texcoords !== undefined && (!(texcoords instanceof Float32Array) || texcoords.length * 3 !== positions.length * 2)) ||
        !(indices instanceof Uint16Array || indices instanceof Uint32Array) || indices.length % 3 || !indices.length)
      throw Error('Invalid mesh for ' + id);
    for (const a of [positions, normals, texcoords]) {
      if (!a || checked.has(a)) continue;
      for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) throw Error('Non-finite mesh for ' + id);
      checked.set(a, true);
    }
    if (!checked.has(indices)) {
      let max = 0;
      for (let i = 0; i < indices.length; i++) max = Math.max(max, indices[i]);
      checked.set(indices, max);
    }
    if (checked.get(indices) >= positions.length / 3) throw RangeError('Index out of range for ' + id);
    const state = { ...data, visible: true, scale: 1, position: [0,0,0], rotation: [0,0,0],
      matrix: new Float32Array([1,0,0, 0,1,0, 0,0,1]) };
    transform(state, data);
    parts.set(id, state);
  }
  return { materials, parts };
}

// Deliberately whitelist public data. Never expose GPU handles or derived matrices.
function snapshotMaterial(m) {
  const { metalness, roughness, normalScale, occlusionStrength, reflection, diffuse, specular } = m;
  const copy = { color: [...m.color], metalness, roughness, finish: finishes[m.index],
    doubleSided: m.doubleSided ?? false, normalScale, occlusionStrength, emissive: [...m.emissive],
    reflection, diffuse, specular };
  if (m.clearcoat || m.clearcoatRoughness !== defaultClearcoatRoughness) {
    copy.clearcoat = m.clearcoat;
    copy.clearcoatRoughness = m.clearcoatRoughness;
  }
  if (m.refraction) copy.refraction = { ...m.refraction };
  for (const slot of textureSlots) if (m[slot] !== undefined) copy[slot] = m[slot];
  return copy;
}

export function snapshot(state) {
  const materials = Object.fromEntries(Array.from(state.materials, ([name, m]) => [name, snapshotMaterial(m)]));
  const parts = Array.from(state.parts.values(), p => {
    const { id, material, positions, normals, indices, scale, visible } = p;
    const copy = { id, material, positions, normals, indices, scale, visible,
      position: [...p.position], rotation: [...p.rotation] };
    if (p.texcoords !== undefined) copy.texcoords = p.texcoords;
    return copy;
  });
  return { materials, parts };
}
