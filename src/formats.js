import { fit } from './framing.js';
import { decodeGLB } from './glb.js';

const MiB = 1024 * 1024;
const align = n => (n + 3) & ~3;
const integer = n => Number.isSafeInteger(n) && n >= 0;

function source(bytes, format, limit) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > limit * MiB)
    throw Error(format + ': expected a non-empty Uint8Array up to ' + limit + ' MiB');
  try {
    return new TextDecoder('utf-8', { fatal:true }).decode(bytes);
  } catch {
    throw Error(format + ': invalid UTF-8');
  }
}

function embedded(uri, image) {
  const match = typeof uri === 'string' && (image
    ? /^data:(image\/(?:png|jpeg));base64,/i
    : /^data:(application\/(?:octet-stream|gltf-buffer));base64,/i).exec(uri);
  if (!match || match[0].length === uri.length)
    throw Error('glTF: expected an embedded base64 ' + (image ? 'PNG/JPEG image' : 'buffer') +
      ' data URI. External resources are unsupported.');
  const data = uri.slice(match[0].length);
  let bytes;
  try {
    if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(data);
    else {
      const binary = atob(data);
      bytes = new Uint8Array(binary.length);
      for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i);
    }
  } catch {
    throw Error('glTF: invalid base64 data');
  }
  if (!bytes.length) throw Error('glTF: empty data URI');
  return { bytes, mimeType:match[1].toLowerCase() };
}

// Repack into a single, aligned BIN. Keep all the scene, accessor and image
// interpretation (including ownership of decoded images) in the GLB reader.
export async function decodeGLTF(bytes) {
  const text = source(bytes, 'glTF', 128);
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw Error('glTF: invalid JSON');
  }
  if (json?.asset?.version !== '2.0' || !Array.isArray(json.buffers) ||
      !json.buffers.length || json.buffers.length > 65536 || !Array.isArray(json.bufferViews) ||
      !Array.isArray(json.accessors)) throw Error('glTF: expected glTF 2.0 with buffers, bufferViews and accessors');
  const images = json.images ?? [];
  if (!Array.isArray(images) || images.length > 256) throw Error('glTF: expected up to 256 images');

  const chunks = [];
  let length = 0;
  function append(data) {
    const start = align(length);
    length = start + data.length;
    chunks.push({ start, data });
    return start;
  }
  const offsets = json.buffers.map(buffer => {
    const { bytes } = embedded(buffer?.uri, false);
    if (bytes.length !== buffer.byteLength) throw Error('glTF: buffer byteLength mismatch');
    return append(bytes);
  });
  // Check each view in its original buffer so it cannot read into the next one.
  for (const view of json.bufferViews) {
    const start = view?.byteOffset ?? 0;
    if (!integer(view?.buffer) || view.buffer >= offsets.length || !integer(start) ||
        !integer(view.byteLength) || !view.byteLength ||
        start + view.byteLength > json.buffers[view.buffer].byteLength)
      throw Error('glTF: invalid bufferView range');
    view.byteOffset = offsets[view.buffer] + start;
    view.buffer = 0;
  }
  const views = json.bufferViews.length;
  for (const a of json.accessors) {
    if (!integer(a?.bufferView) || a.bufferView >= views) throw Error('glTF: invalid accessor bufferView');
  }
  for (const image of images) {
    if (image?.bufferView !== undefined) {
      if (image.uri !== undefined || !integer(image.bufferView) || image.bufferView >= views ||
          !['image/png','image/jpeg'].includes(image.mimeType)) throw Error('glTF: invalid embedded image view');
    } else {
      const { bytes, mimeType } = embedded(image?.uri, true);
      if (image.mimeType !== undefined && image.mimeType !== mimeType) throw Error('glTF: image MIME type mismatch');
      const byteOffset = append(bytes);
      image.bufferView = json.bufferViews.push({ buffer:0, byteOffset, byteLength:bytes.length }) - 1;
      image.mimeType = mimeType;
      delete image.uri;
    }
  }
  json.buffers = [{ byteLength:length }];
  const metadata = new TextEncoder().encode(JSON.stringify(json));
  const size = align(metadata.length), total = 28 + size + align(length);
  if (size > 8 * MiB || total > 128 * MiB) throw Error('glTF: exceeds GLB size limits');
  const glb = new Uint8Array(total);
  const header = new DataView(glb.buffer);
  [0x46546c67, 2, total, size, 0x4e4f534a].forEach((n,i) => header.setUint32(i*4, n, true));
  glb.set(metadata, 20);
  glb.fill(32, 20 + metadata.length, 20 + size);
  header.setUint32(20 + size, align(length), true);
  header.setUint32(24 + size, 0x004e4942, true);
  for (const { start, data } of chunks) glb.set(data, 28 + size + start);
  return decodeGLB(glb);
}

// Project along the dominant normal axis. Ear clipping preserves concavities,
// winding and each corner's independent texture/normal indices.
function triangulate(points, face, budget, fail) {
  const polygon = face.map(([i]) => [points[i], points[i+1], points[i+2]]);
  const normal = [0,0,0], count = face.length;
  for (let i=1; i<count-1; i++) {
    const a = polygon[i], b = polygon[i+1], o = polygon[0];
    for (let j=0; j<3; j++) {
      const u = (j+1)%3, v = (j+2)%3;
      normal[j] += (a[u]-o[u])*(b[v]-o[v]) - (a[v]-o[v])*(b[u]-o[u]);
    }
  }
  const length = Math.hypot(...normal);
  if (!length) fail('degenerate face');
  const flat = normal.map(x => x/length);
  if (count === 3) return { flat, triangles:[0,1,2] };
  const abs = normal.map(Math.abs), axis = abs.indexOf(Math.max(...abs));
  const u = (axis+1)%3, v = (axis+2)%3, sign = Math.sign(normal[axis]);
  function side(i,j,k) {
    const a = polygon[i], b = polygon[j], c = polygon[k];
    return sign*((b[u]-a[u])*(c[v]-a[v]) - (b[v]-a[v])*(c[u]-a[u]));
  }
  const ring = polygon.map((_,i) => i), triangles = [];
  while (ring.length > 3) {
    const n = ring.length;
    let found = false;
    for (let i=0; i<n; i++) {
      const a = ring[(i+n-1)%n], b = ring[i], c = ring[(i+1)%n];
      if (side(a,b,c) <= 0) continue;
      budget.tests += n;
      if (budget.tests > 32 * MiB) fail('polygon triangulation limit exceeded');
      if (ring.some(k => k !== a && k !== b && k !== c &&
          side(a,b,k) >= 0 && side(b,c,k) >= 0 && side(c,a,k) >= 0)) continue;
      triangles.push(a,b,c);
      ring.splice(i,1);
      found = true;
      break;
    }
    if (!found) fail('expected a simple polygon');
  }
  if (side(...ring) <= 0) fail('degenerate or overlapping polygon');
  return { flat, triangles:triangles.concat(ring) };
}

export function decodeOBJ(bytes) {
  const text = source(bytes, 'OBJ', 32);
  const points = [], uv = [], directions = [], warnings = new Set();
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  const parts = [], materials = {}, materialNames = {}, ids = new Map();
  const budget = { tests:0 };
  let line = 0, used = 0, object = '', group = '', name = '';
  let library = false;
  let positions = [], normals = [], texcoords = [], indices = [];
  const shared = new Map();
  function fail(message) {
    throw Error('OBJ line ' + line + ': ' + message);
  }
  function finish() {
    if (!indices.length) return;
    if (parts.length >= 65536) fail('too many parts');
    if (!ids.has(name)) {
      const key = 'material-' + ids.size;
      ids.set(name, key);
      materials[key] = { color:[.8,.8,.8], metalness:0, roughness:.6 };
      materialNames[key] = name || 'Default';
    }
    const label = [object,group].filter(Boolean).join('/');
    const Index = positions.length / 3 <= 65535 ? Uint16Array : Uint32Array;
    parts.push({
      id:'obj-' + parts.length + (label ? '/' + label : ''), material:ids.get(name),
      positions:new Float32Array(positions), normals:new Float32Array(normals),
      texcoords:texcoords.length ? new Float32Array(texcoords) : undefined,
      indices:new Index(indices)
    });
    positions = []; normals = []; texcoords = []; indices = [];
    shared.clear();
  }
  function number(s) {
    const x = Math.fround(Number(s));
    if (!Number.isFinite(x) || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) fail('invalid vertex component');
    return x;
  }
  function offset(s, data, size) {
    const n = Number(s);
    const at = n < 0 ? data.length + n*size : (n-1)*size;
    if (!/^[+-]?\d+$/.test(s) || !Number.isSafeInteger(n) || at < 0 || at >= data.length)
      fail('invalid or out-of-range face index');
    return at;
  }
  function corner(s) {
    const refs = s.split('/');
    if (refs.length > 3 || !refs.at(-1)) fail('malformed face corner');
    return [offset(refs[0], points, 3), refs[1] ? offset(refs[1], uv, 2) : -1,
      refs[2] ? offset(refs[2], directions, 3) : -1];
  }
  function emit(args) {
    if (args.length < 3 || args.length > 256) fail('expected 3 to 256 face corners');
    const face = args.map(corner);
    const textured = face[0][1] >= 0, smooth = face[0][2] >= 0;
    if (face.some(([,t,n]) => (t >= 0) !== textured || (n >= 0) !== smooth))
      fail('inconsistent face attributes');
    if ((indices.length && !!texcoords.length !== textured) ||
        positions.length >= 3 * 262144 || indices.length >= 1048576) finish();
    const { flat, triangles } = triangulate(points, face, budget, fail);
    const local = face.map(([p,t,n]) => {
      const key = smooth ? p + '/' + t + '/' + n : undefined;
      if (smooth && shared.has(key)) return shared.get(key);
      const index = positions.length / 3;
      if (smooth) shared.set(key, index);
      for (let k=0; k<3; k++) {
        const x = points[p+k];
        min[k] = Math.min(min[k],x);
        max[k] = Math.max(max[k],x);
        positions.push(x);
        normals.push(smooth ? directions[n+k] : flat[k]);
      }
      if (textured) texcoords.push(uv[t],uv[t+1]);
      used += textured ? 32 : 24;
      return index;
    });
    used += triangles.length * 4;
    if (used > 128 * MiB) fail('geometry budget exceeds 128 MiB');
    for (const i of triangles) indices.push(local[i]);
  }

  for (let at=0; at<text.length;) {
    let end = text.indexOf('\n', at);
    if (end < 0) end = text.length;
    line++;
    if (end-at > 65536) fail('line too long');
    const raw = text.slice(at,end).split('#',1)[0].trim();
    at = end+1;
    if (!raw) continue;
    const [op,...args] = raw.split(/\s+/);
    if (op === 'v' || op === 'vt' || op === 'vn') {
      const values = args.map(number);
      if (op === 'v' && values.length >= 3) {
        points.push(values[0],values[1],values[2]);
        if (values.length > 3) warnings.add('Vertex weights and colors are ignored.');
      } else if (op === 'vt' && values.length && values.length <= 3) {
        uv.push(values[0],values[1] ?? 0);
        if (values.length === 3) warnings.add('The third texture coordinate is ignored.');
      } else if (op === 'vn' && values.length === 3) {
        const length = Math.hypot(...values);
        if (!length) fail('zero normal');
        for (const x of values) directions.push(x/length);
      } else fail('invalid ' + op + ' component count');
      if (points.length + uv.length + directions.length > 8 * MiB) fail('too many vertex components');
    } else if (op === 'f') {
      emit(args);
    } else if (op === 'o' || op === 'g' || op === 'usemtl') {
      finish();
      const label = args.join(' ');
      if (label.length > 256) fail('name too long');
      if (op === 'o') object = label;
      if (op === 'g') group = label;
      if (op === 'usemtl') name = label;
    } else if (op === 'mtllib') {
      library = true;
    } else if (op === 's') {
      if (!['off','0'].includes(args[0])) warnings.add('Smoothing groups are ignored. Missing normals use flat shading.');
    } else {
      warnings.add('Unsupported OBJ directives are ignored. Only polygon faces are drawn.');
    }
  }
  finish();
  if (!parts.length) throw Error('OBJ: no polygon faces found');
  warnings.add((library ? 'External MTL files are ignored.' : 'OBJ has no MTL library.') +
    ' Neutral materials are assigned. Customize them by material ID.');
  return { scene:{ parts, materials }, camera:fit(min,max), bounds:{ min,max },
    materialNames, warnings:[...warnings], dispose() {} };
}
