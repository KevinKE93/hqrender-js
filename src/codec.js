import { defaultClearcoatRoughness, normalizeRefraction, textureSlots } from './state.js';

// SGL 1: "SGL", version byte, uint32 LE payload size, gzip payload.
// The payload starts with uint32 LE JSON byte length, UTF-8 metadata, then
// one binary block per attribute in metadata order. There is no padding.
const LIMIT = 128 * 1024 * 1024;
const META_LIMIT = 4 * 1024 * 1024;
const properties = ['positions', 'normals', 'texcoords', 'indices'];
const kinds = ['positions', 'normals', 'texcoords', 'indices', 'indices'];
const widths = [2, 1, 4, 2, 4];
const multipliers = ['reflection', 'diffuse', 'specular'];

function check(ok, reason) {
  if (!ok) throw new Error('SGL: ' + reason);
}
const record = x => x && typeof x === 'object' && !Array.isArray(x);
const vector = v => Array.isArray(v) && v.length === 3 &&
  Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;

function validate({ materials, parts }) {
  check(record(materials) && Array.isArray(parts) && parts.length <= 65536, 'invalid scene');
  for (const m of Object.values(materials)) {
    check(record(m) && vector(m.color) && m.color.every(unit), 'invalid material color');
    for (const slot of textureSlots) {
      check(m[slot] == null, 'externalize ' + slot + ' textures before encoding');
    }
    for (const k of multipliers)
      check(m[k] === undefined || (Number.isFinite(m[k]) && m[k] >= 0), 'invalid material ' + k);
    for (const k of ['clearcoat', 'clearcoatRoughness'])
      check(m[k] === undefined || unit(m[k]), 'invalid material ' + k);
    if (m.refraction != null) {
      try { normalizeRefraction(m.refraction); }
      catch (error) { throw Error('SGL: ' + error.message); }
    }
    check((m.roughness === undefined || unit(m.roughness)) &&
          (m.metalness === undefined || unit(m.metalness)) &&
          (m.emissive === undefined || (vector(m.emissive) && m.emissive.every(x=>x>=0))) &&
          (m.normalScale === undefined || Number.isFinite(m.normalScale)) &&
          (m.occlusionStrength === undefined || unit(m.occlusionStrength)) &&
          (m.doubleSided === undefined || typeof m.doubleSided === 'boolean') &&
          (m.finish === undefined || typeof m.finish === 'string'), 'invalid material');
  }
  const ids = new Set();
  for (const p of parts) {
    check(record(p) && typeof p.id === 'string' && p.id && !ids.has(p.id), 'invalid or duplicate part id');
    ids.add(p.id);
    check(typeof p.material === 'string' && Object.hasOwn(materials, p.material), 'unknown material');
    check((p.position === undefined || vector(p.position)) &&
          (p.rotation === undefined || vector(p.rotation)) &&
          (p.scale === undefined || (Number.isFinite(p.scale) && p.scale >= 1e-8)) &&
          (p.visible === undefined || typeof p.visible === 'boolean'), 'invalid transform');
  }
}

// Validate lengths before allocating or indexing typed arrays. A small gzipped
// file cannot request an arbitrarily large decoded set of vertex buffers.
function layout(blocks) {
  check(Array.isArray(blocks) && blocks.length <= 262144, 'invalid block list');
  let size = 0, expanded = 0;
  for (const b of blocks) {
    check(record(b) && Number.isInteger(b.type) && b.type >= 0 && b.type < kinds.length,
      'invalid attribute type');
    check(Number.isSafeInteger(b.n) && b.n > 0 && b.n % (b.type === 2 ? 2 : 3) === 0,
      'invalid attribute length');
    size += b.n * widths[b.type];
    expanded += b.n * (b.type === 3 ? 2 : 4);
    check(expanded <= LIMIT, 'decoded attributes exceed 128 MiB');
  }
  return size;
}

function verifyParts(parts, blocks) {
  for (const p of parts) {
    for (const key of properties) {
      if (key === 'texcoords' && p[key] === undefined) continue;
      check(Number.isInteger(p[key]) && kinds[blocks[p[key]]?.type] === key, 'bad ' + key + ' reference');
    }
    const n = blocks[p.positions].n;
    check(blocks[p.normals].n === n &&
      (p.texcoords === undefined || blocks[p.texcoords].n === n / 3 * 2), 'attribute size mismatch');
    check(blocks[p.indices].maxIndex < n / 3, 'index out of range');
  }
}

function encodePositions(a, bytes, b) {
  b.min = [];
  b.max = [];
  const count = a.length / 3;
  for (let c = 0; c < 3; c++) {
    let min = Infinity, max = -Infinity;
    for (let j = c; j < a.length; j += 3) {
      min = Math.min(min, a[j]);
      max = Math.max(max, a[j]);
    }
    check(Number.isFinite(min) && Number.isFinite(max), 'non-finite position');
    b.min.push(min);
    b.max.push(max);
    const scale = max === min ? 0 : 65535 / (max - min);
    let last = 0, at = c * 2 * count;
    for (let j = c; j < a.length; j += 3) {
      const q = Math.round((a[j] - min) * scale);
      const delta = q - last;
      bytes[at] = delta;
      bytes[at + count] = delta >> 8;
      at++;
      last = q;
    }
  }
}

function decodePositions(bytes, b, a) {
  check(vector(b.min) && vector(b.max), 'invalid bounds');
  const count = a.length / 3;
  for (let c = 0; c < 3; c++) {
    const min = b.min[c], max = b.max[c];
    check(min <= max && Number.isFinite(Math.fround(min)) && Number.isFinite(Math.fround(max)),
      'invalid position range');
    const scale = (max - min) / 65535;
    let q = 0, at = c * 2 * count;
    for (let j = c; j < a.length; j += 3) {
      q = (q + bytes[at] + (bytes[at + count] << 8)) & 65535;
      a[j] = min + q * scale;
      at++;
    }
  }
}

// Signed differences are zigzagged and separated into byte planes.
// The 16-bit path wraps before zigzagging to keep large jumps reversible.
function deltas(bytes, a, read, stride) {
  const small = a instanceof Uint16Array;
  const n = a.length / stride;
  let max = 0;
  for (let c = 0; c < stride; c++) {
    let last = 0, j = c * n * a.BYTES_PER_ELEMENT;
    for (let i = c; i < a.length; i += stride, j++) {
      if (read) {
        let v = bytes[j] | bytes[n + j] << 8;
        if (!small) v |= bytes[2 * n + j] << 16 | bytes[3 * n + j] << 24;
        a[i] = last + ((v >>> 1) ^ -(v & 1));
      } else {
        let d = a[i] - last;
        if (small) d = d << 16 >> 16;
        const v = d << 1 ^ d >> 31;
        bytes[j] = v;
        bytes[n + j] = v >>> 8;
        if (!small) {
          bytes[2 * n + j] = v >>> 16;
          bytes[3 * n + j] = v >>> 24;
        }
      }
      last = a[i];
      max = Math.max(max, last);
    }
  }
  return max;
}

function transfer(bytes, b, a, read) {
  if (b.type === 0) {
    if (read) decodePositions(bytes, b, a);
    else encodePositions(a, bytes, b);
  } else if (b.type === 1) {
    let at = 0;
    for (let c = 0; c < 3; c++) {
      for (let i = c; i < a.length; i += 3) {
        if (read) {
          const v = bytes[at++] << 24 >> 24;
          check(v !== -128, 'invalid packed normal');
          a[i] = v / 127;
        } else {
          check(Math.abs(a[i]) <= 1.00001, 'normal outside [-1, 1]');
          bytes[at++] = Math.round(a[i] * 127);
        }
      }
    }
  } else if (b.type === 2) {
    // Encode the IEEE bits of U and V independently, including signed zero.
    deltas(bytes, new Uint32Array(a.buffer, a.byteOffset, a.length), read, 2);
    for (let i = 0; i < a.length; i++) check(Number.isFinite(a[i]), 'non-finite UV');
  } else {
    b.maxIndex = deltas(bytes, a, read, 1);
  }
}

function stream(chunks) {
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++]);
      else controller.close();
    }
  });
}

export async function encodeScene(scene) {
  validate(scene);
  const blocks = [], arrays = [];
  const refs = properties.map(() => new Map());
  const parts = scene.parts.map(({ id, material, position, rotation, visible, scale, ...attrs }) => {
    const part = { id, material, position, rotation, visible, scale };
    properties.forEach((key, slot) => {
      const a = attrs[key];
      if (slot === 2 && a === undefined) return;
      check(slot === 3 ? a instanceof Uint16Array || a instanceof Uint32Array : a instanceof Float32Array,
        'invalid ' + key + ' array');
      if (!refs[slot].has(a)) {
        refs[slot].set(a, blocks.length);
        blocks.push({ type: a instanceof Uint32Array ? 4 : slot, n: a.length });
        arrays.push(a);
      }
      part[key] = refs[slot].get(a);
    });
    return part;
  });
  const binary = new Uint8Array(layout(blocks));
  let at = 0;
  blocks.forEach((b, i) => {
    const size = b.n * widths[b.type];
    transfer(binary.subarray(at, at + size), b, arrays[i], false);
    at += size;
  });
  verifyParts(parts, blocks);
  // Preserve SGL 1 metadata for materials using the default light response and finish.
  const materials = Object.fromEntries(Object.entries(scene.materials).map(([name, source]) => {
    const m = { ...source };
    for (const key of multipliers) if (m[key] === 1) delete m[key];
    if (m.clearcoat === 0) delete m.clearcoat;
    if (m.clearcoatRoughness === defaultClearcoatRoughness) delete m.clearcoatRoughness;
    if (m.refraction == null) delete m.refraction;
    return [name, m];
  }));
  const metadata = new TextEncoder().encode(JSON.stringify({ materials, parts, blocks }));
  const size = 4 + metadata.length + binary.length;
  check(metadata.length <= META_LIMIT && size <= LIMIT, 'scene too large');
  const prefix = new Uint8Array(4);
  new DataView(prefix.buffer).setUint32(0, metadata.length, true);
  const compressed = stream([prefix, metadata, binary]).pipeThrough(new CompressionStream('gzip'));
  const gzip = new Uint8Array(await new Response(compressed).arrayBuffer());
  const out = new Uint8Array(8 + gzip.length);
  out.set([83, 71, 76, 1]);
  new DataView(out.buffer).setUint32(4, size, true);
  out.set(gzip, 8);
  return out;
}

async function inflate(bytes) {
  check(bytes.length >= 18 && bytes.length <= LIMIT + 1024 * 1024 &&
        bytes[0] === 83 && bytes[1] === 71 && bytes[2] === 76, 'invalid file header');
  check(bytes[3] === 1, 'unsupported file version');
  const size = new DataView(bytes.buffer, bytes.byteOffset, 8).getUint32(4, true);
  check(size > 4 && size <= LIMIT, 'invalid payload size');
  const data = new Uint8Array(size);
  // Bound each compressed input chunk so overlong output can be cancelled early.
  const chunks = [];
  for (let i = 8; i < bytes.length; i += 32768) chunks.push(bytes.subarray(i, i + 32768));
  const reader = stream(chunks).pipeThrough(new DecompressionStream('gzip')).getReader();
  let at = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (at + value.length > size) {
      await reader.cancel();
      throw new Error('SGL: oversized payload');
    }
    data.set(value, at);
    at += value.length;
  }
  check(at === size, 'truncated payload');
  return data;
}

export async function decodeScene(input) {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  check(bytes instanceof Uint8Array, 'expected Uint8Array or ArrayBuffer');
  const data = await inflate(bytes);
  const length = new DataView(data.buffer).getUint32(0, true);
  check(length > 0 && length <= META_LIMIT && 4 + length <= data.length, 'invalid metadata size');
  const metadata = new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(4, 4 + length));
  const scene = JSON.parse(metadata);
  check(record(scene), 'invalid metadata');
  validate(scene);
  const { blocks, materials, parts } = scene;
  let at = 4 + length;
  check(layout(blocks) === data.length - at, 'invalid binary size');
  const arrays = blocks.map(b => {
    const a = b.type === 3 ? new Uint16Array(b.n) : b.type === 4 ? new Uint32Array(b.n) : new Float32Array(b.n);
    const size = b.n * widths[b.type];
    transfer(data.subarray(at, at + size), b, a, true);
    at += size;
    return a;
  });
  verifyParts(parts, blocks);
  for (const part of parts) {
    for (const k of properties) if (part[k] !== undefined) part[k] = arrays[part[k]];
  }
  return { materials, parts };
}
