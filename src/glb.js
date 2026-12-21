// Optional GLB 2.0 reader for static triangle meshes. All data comes from the
// supplied byte range. Nothing in a document is interpreted as a URL.
import { fit } from './framing.js';

const MiB = 1024 * 1024;
const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const vector = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
const record = a => a !== null && typeof a === 'object' && !Array.isArray(a);
const integer = n => Number.isSafeInteger(n) && n >= 0;
const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
function check(value, message) {
  if (!value) throw Error('GLB: ' + message);
}
function entry(list, index, what) {
  check(Array.isArray(list) && integer(index) && record(list[index]), 'invalid ' + what + ' reference');
  return list[index];
}

function container(input) {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  check(bytes instanceof Uint8Array && bytes.length >= 28 && bytes.length <= 128 * MiB, 'invalid file size');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = at => view.getUint32(at, true);
  check(u32(0) === 0x46546c67 && u32(4) === 2 && u32(8) === bytes.length, 'invalid GLB 2 header');
  let json, binary;
  for (let at = 12; at < bytes.length;) {
    check(at + 8 <= bytes.length, 'truncated chunk header');
    const size = u32(at), kind = u32(at + 4);
    const end = at + 8 + size;
    check(size % 4 === 0 && end <= bytes.length, 'invalid chunk length');
    if (at === 12) {
      check(kind === 0x4e4f534a && size <= 8 * MiB, 'expected a JSON chunk up to 8 MiB');
      json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(at + 8, end)));
    } else if (!binary) {
      check(kind === 0x004e4942, 'expected BIN after JSON');
      binary = bytes.subarray(at + 8, end);
    } else {
      // The format reserves trailing chunks for future extensions.
      check(kind !== 0x4e4f534a && kind !== 0x004e4942, 'duplicate chunk');
    }
    at = end;
  }
  check(binary && json?.asset?.version === '2.0' && (json.asset.minVersion ?? '2.0') === '2.0',
    'expected a binary glTF 2.0 asset');
  check(Array.isArray(json.buffers) && json.buffers.length === 1, 'only a single embedded buffer is supported');
  const buffer = entry(json.buffers, 0, 'buffer');
  check(buffer.uri === undefined, 'buffer URI is not supported');
  const size = buffer.byteLength;
  check(integer(size) && size > 0 && binary.length >= size && binary.length <= size + 3, 'invalid BIN size');
  for (let i = size; i < binary.length; i++) check(binary[i] === 0, 'invalid BIN padding');
  for (const key of ['images','animations','scenes','extensionsUsed','extensionsRequired']) {
    check(json[key] === undefined || Array.isArray(json[key]), 'invalid ' + key);
  }
  check(!json.extensionsRequired?.length, 'required extensions are not supported');
  for (const image of json.images ?? []) check(record(image) && image.uri === undefined, 'image URI is not supported');
  return { json, binary: binary.subarray(0, size) };
}

function bufferView(ctx, index) {
  const v = entry(ctx.json.bufferViews, index, 'bufferView');
  const start = v.byteOffset ?? 0;
  check(v.buffer === 0 && integer(start) && integer(v.byteLength) && v.byteLength > 0 &&
    start + v.byteLength <= ctx.binary.length, 'bufferView exceeds BIN');
  return { start, size: v.byteLength, stride: v.byteStride };
}

function accessor(ctx, index, semantic) {
  const a = entry(ctx.json.accessors, index, semantic + ' accessor');
  check(a.sparse === undefined, 'sparse accessors are not supported');
  const v = bufferView(ctx, a.bufferView);
  const indices = semantic === 'indices', uv = semantic === 'TEXCOORD_0';
  const type = a.componentType, norm = a.normalized ?? false;
  const compact = type === 5121 || type === 5123;
  check(integer(a.count) && a.count > 0 && a.type === (indices ? 'SCALAR' : uv ? 'VEC2' : 'VEC3'),
    'invalid ' + semantic + ' accessor shape');
  check(indices ? (compact || type === 5125) && norm === false :
    (type === 5126 && norm === false) || (uv && compact && norm === true),
    'unsupported ' + semantic + ' component type');
  const width = type === 5121 ? 1 : type === 5123 ? 2 : 4;
  const size = width * (indices ? 1 : uv ? 2 : 3);
  const offset = a.byteOffset ?? 0, stride = v.stride ?? size;
  check(integer(offset) && offset % width === 0 && (v.start + offset) % width === 0 &&
    (indices ? v.stride === undefined : offset % 4 === 0 && stride % 4 === 0) &&
    integer(stride) && stride >= size && stride <= 252, 'invalid accessor alignment or stride');
  check(offset + (a.count - 1) * stride + size <= v.size, 'accessor exceeds bufferView');
  return { count: a.count, start: v.start + offset, width, stride };
}

// Column-major matrices, applying scale, then rotation, then translation.
function localMatrix(node) {
  if (node.matrix !== undefined) {
    const m = node.matrix;
    check(node.scale === undefined && node.translation === undefined && node.rotation === undefined &&
      vector(m, 16) && m[3] === 0 && m[7] === 0 && m[11] === 0 && m[15] === 1, 'invalid node matrix');
    return m;
  }
  const s = node.scale ?? [1,1,1], q = node.rotation ?? [0,0,0,1], p = node.translation ?? [0,0,0];
  check(vector(s, 3) && vector(q, 4) && vector(p, 3), 'invalid node transform');
  const length = Math.hypot(...q);
  check(Math.abs(length - 1) < .001, 'non-unit rotation quaternion');
  const [x,y,z,w] = q.map(a => a / length);
  return [
    (1-2*y*y-2*z*z)*s[0], 2*(x*y+z*w)*s[0], 2*(x*z-y*w)*s[0], 0,
    2*(x*y-z*w)*s[1], (1-2*x*x-2*z*z)*s[1], 2*(y*z+x*w)*s[1], 0,
    2*(x*z+y*w)*s[2], 2*(y*z-x*w)*s[2], (1-2*x*x-2*y*y)*s[2], 0,
    ...p, 1
  ];
}

function compose(a,b) {
  const m = identity.slice();
  for (let c=0; c<16; c+=4) {
    for (let r=0; r<3; r++) {
      m[c+r] = a[r]*b[c] + a[4+r]*b[c+1] + a[8+r]*b[c+2] + a[12+r]*b[c+3];
    }
  }
  check(m.every(Number.isFinite), 'transform overflow');
  return m;
}

function frames(json) {
  const nodes = json.nodes;
  check(Array.isArray(nodes) && nodes.length <= 65536, 'invalid node list');
  const child = new Set();
  for (const n of nodes) {
    check(record(n) && (n.children === undefined || Array.isArray(n.children)), 'invalid node');
    for (const i of n.children ?? []) {
      entry(nodes, i, 'child');
      check(!child.has(i), 'node has multiple parents');
      child.add(i);
    }
  }
  const roots = nodes.map((_, i) => i).filter(i => !child.has(i));
  const queue = roots.slice();
  for (let i = 0; i < queue.length; i++) {
    for (const next of nodes[queue[i]].children ?? []) queue.push(next);
  }
  check(queue.length === nodes.length, 'node cycle');
  const selected = json.scenes === undefined && json.scene === undefined ? roots :
    entry(json.scenes, json.scene ?? 0, 'scene').nodes;
  check(Array.isArray(selected) && selected.length <= nodes.length &&
    selected.every(i => integer(i) && i < nodes.length && !child.has(i)) &&
    new Set(selected).size === selected.length, 'invalid scene roots');
  const order = selected.map(id => ({ id, matrix: identity }));
  for (const item of order) {
    const node = nodes[item.id];
    check(node.skin === undefined, 'skinning is not supported');
    item.matrix = compose(item.matrix, localMatrix(node));
    for (const id of node.children ?? []) order.push({ id, matrix: item.matrix });
  }
  return order;
}

function normalMatrix(m) {
  // Each cofactor column is a cross product of the other two columns.
  // Normalization cancels |det|, leaving only its sign to correct here.
  const n = [];
  for (let c=0; c<12; c+=4) {
    const a = (c+4)%12, b = (c+8)%12;
    n.push(m[a+1]*m[b+2]-m[a+2]*m[b+1], m[a+2]*m[b]-m[a]*m[b+2], m[a]*m[b+1]-m[a+1]*m[b]);
  }
  const det = m[0]*n[0] + m[1]*n[1] + m[2]*n[2];
  check(det !== 0 && Number.isFinite(det), 'singular mesh transform');
  const mirrored = det < 0;
  return { normal: mirrored ? n.map(v => -v) : n, mirrored };
}

function unitVector(out, i, x,y,z) {
  const len = Math.hypot(x,y,z);
  check(len > 0 && Number.isFinite(len), 'invalid normal or degenerate flat triangle');
  out[i] = x/len; out[i+1] = y/len; out[i+2] = z/len;
}

function flatNormals(p, out) {
  for (let i=0; i<p.length; i+=9) {
    const a=p[i+3]-p[i], b=p[i+4]-p[i+1], c=p[i+5]-p[i+2];
    const d=p[i+6]-p[i], e=p[i+7]-p[i+1], f=p[i+8]-p[i+2];
    unitVector(out, i, b*f-c*e, c*d-a*f, a*e-b*d);
    out.copyWithin(i+3, i, i+3);
    out.copyWithin(i+6, i, i+3);
  }
}

function geometry(ctx, primitive, m, { normal, mirrored }) {
  check(record(primitive) && (primitive.mode ?? 4) === 4, 'only TRIANGLES primitives are supported');
  check(primitive.targets === undefined, 'morph targets are not supported');
  const attrs = primitive.attributes;
  check(record(attrs), 'missing attributes');
  const pos = accessor(ctx, attrs.POSITION, 'POSITION');
  const nor = attrs.NORMAL === undefined ? null : accessor(ctx, attrs.NORMAL, 'NORMAL');
  const uv = attrs.TEXCOORD_0 === undefined ? null : accessor(ctx, attrs.TEXCOORD_0, 'TEXCOORD_0');
  const ix = primitive.indices === undefined ? null : accessor(ctx, primitive.indices, 'indices');
  check((!nor || nor.count === pos.count) && (!uv || uv.count === pos.count), 'attribute count mismatch');
  if (Object.keys(attrs).some(k => !['POSITION','NORMAL','TEXCOORD_0'].includes(k)))
    ctx.warnings.add('Extra vertex attributes are ignored.');
  const count = ix ? ix.count : pos.count;
  check(count % 3 === 0, 'triangle count must be a multiple of three indices');
  const vertices = nor ? pos.count : count;
  const Index = Math.max(pos.count, vertices) <= 65535 ? Uint16Array : Uint32Array;
  ctx.bytes += vertices * (uv ? 32 : 24) + count * Index.BYTES_PER_ELEMENT;
  check(ctx.bytes <= 128 * MiB, 'decoded geometry exceeds 128 MiB');
  const data = ctx.data, indices = new Index(count);
  const restart = ix ? 2 ** (ix.width * 8) - 1 : -1;
  for (let i=0; i<count; i++) {
    const at = ix ? ix.start + i*ix.width : 0;
    const j = !ix ? i : ix.width === 4 ? data.getUint32(at,true) :
      ix.width === 2 ? data.getUint16(at,true) : data.getUint8(at);
    check(j < pos.count && j !== restart, 'invalid triangle index');
    indices[i] = j;
  }
  if (mirrored) {
    for (let i=0; i<count; i+=3) {
      const t = indices[i+1]; indices[i+1] = indices[i+2]; indices[i+2] = t;
    }
  }
  const positions = new Float32Array(vertices*3), normals = new Float32Array(vertices*3);
  const texcoords = uv ? new Float32Array(vertices*2) : undefined;
  for (let i=0; i<vertices; i++) {
    // Flat normals need one independent vertex per triangle corner.
    const j = nor ? i : indices[i];
    const at = pos.start+j*pos.stride, k=i*3;
    const x=data.getFloat32(at,true), y=data.getFloat32(at+4,true), z=data.getFloat32(at+8,true);
    for (let r=0; r<3; r++) {
      positions[k+r] = m[r]*x + m[r+4]*y + m[r+8]*z + m[r+12];
      const value = positions[k+r];
      check(Number.isFinite(value), 'non-finite position');
      ctx.min[r] = Math.min(ctx.min[r], value);
      ctx.max[r] = Math.max(ctx.max[r], value);
    }
    if (nor) {
      const a = nor.start + j*nor.stride;
      const u=data.getFloat32(a,true), v=data.getFloat32(a+4,true), w=data.getFloat32(a+8,true);
      unitVector(normals, k, normal[0]*u+normal[3]*v+normal[6]*w,
        normal[1]*u+normal[4]*v+normal[7]*w, normal[2]*u+normal[5]*v+normal[8]*w);
    } else {
      indices[i] = i;
    }
    if (uv) {
      for (let c=0; c<2; c++) {
        const a = uv.start + j*uv.stride + c*uv.width;
        const value = uv.width === 4 ? data.getFloat32(a,true) :
          uv.width === 2 ? data.getUint16(a,true)/65535 : data.getUint8(a)/255;
        check(Number.isFinite(value), 'non-finite UV');
        texcoords[i*2+c] = value;
      }
    }
  }
  if (!nor) flatNormals(positions, normals);
  return { positions, normals, indices, texcoords };
}

// Read dimensions before allocating decoded pixel memory. The image decoder
// still validates the complete image and checksums.
function dimensions(bytes, mime) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png') {
    check(bytes.length >= 33 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a &&
      v.getUint32(8) === 13 && v.getUint32(12) === 0x49484452, 'invalid PNG header');
    return [v.getUint32(16), v.getUint32(20)];
  }
  check(mime === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216, 'expected PNG or JPEG');
  let at = 2;
  while (at+4 <= bytes.length && bytes[at] === 255) {
    while (bytes[at] === 255) at++;
    const marker = bytes[at++];
    check(at+2 <= bytes.length && marker !== 218 && marker !== 217, 'missing JPEG dimensions');
    const size = v.getUint16(at);
    check(size >= 2 && at+size <= bytes.length, 'invalid JPEG segment');
    if (marker === 192 || marker === 193 || marker === 194) {
      check(size >= 8, 'invalid JPEG frame');
      return [v.getUint16(at+5), v.getUint16(at+3)];
    }
    at += size;
  }
  throw Error('GLB: unsupported JPEG frame');
}

async function bitmap(ctx, source, charged) {
  // A packed ORM image shares one linear upload within a material. A source
  // also used for a colour map needs a separate sRGB view, but only one decode.
  if (charged.has(source)) return ctx.images.get(source);
  charged.add(source);
  if (ctx.images.has(source)) {
    const cached = ctx.images.get(source);
    ctx.pixels += cached.width * cached.height;
    check(ctx.pixels <= 16777216, 'image dimensions exceed budget');
    return cached;
  }
  const image = entry(ctx.json.images, source, 'image');
  const { start, size, stride } = bufferView(ctx, image.bufferView);
  check(stride === undefined, 'interleaved image data');
  const bytes = ctx.binary.subarray(start, start+size);
  const [w,h] = dimensions(bytes, image.mimeType);
  ctx.pixels += w*h;
  check(w && h && w <= 8192 && h <= 8192 && ctx.pixels <= 16777216 && ctx.images.size < 256,
    'image dimensions exceed budget');
  check(typeof globalThis.createImageBitmap === 'function', 'embedded textures require createImageBitmap');
  const result = await globalThis.createImageBitmap(new Blob([bytes], { type: image.mimeType }), {
    colorSpaceConversion: 'none', premultiplyAlpha: 'none'
  });
  ctx.images.set(source, result);
  check(result.width === w && result.height === h, 'decoded image dimensions mismatch');
  return result;
}

async function loadMaterial(ctx, index) {
  const m = index === undefined ? {} : entry(ctx.json.materials, index, 'material');
  const pbr = m.pbrMetallicRoughness ?? {};
  const factor = pbr.baseColorFactor ?? [1,1,1,1];
  const metalness = pbr.metallicFactor ?? 1, roughness = pbr.roughnessFactor ?? 1;
  const doubleSided = m.doubleSided ?? false;
  check(record(pbr) && vector(factor,4) && factor.every(unit) && unit(metalness) && unit(roughness) &&
    typeof doubleSided === 'boolean', 'invalid material properties');
  const result = { color: factor.slice(0,3), metalness, roughness, doubleSided };
  if (m.alphaMode === 'BLEND') {
    result.finish = 'glass';
    ctx.warnings.add('BLEND uses the glass finish. Exact opacity and alpha textures are not reproduced.');
  } else check((m.alphaMode ?? 'OPAQUE') === 'OPAQUE', 'unsupported alpha mode');
  if (m.emissiveFactor !== undefined) {
    check(vector(m.emissiveFactor,3) && m.emissiveFactor.every(unit), 'invalid emissive factor');
    result.emissive = m.emissiveFactor;
  }
  if (m.normalTexture?.scale !== undefined) {
    check(Number.isFinite(m.normalTexture.scale), 'invalid normal scale');
    result.normalScale = m.normalTexture.scale;
  }
  if (m.occlusionTexture?.strength !== undefined) {
    check(unit(m.occlusionTexture.strength), 'invalid occlusion strength');
    result.occlusionStrength = m.occlusionTexture.strength;
  }
  const color = new Set(), data = new Set();
  for (const [slot,ref,charged] of [
    ['albedo', pbr.baseColorTexture, color],
    ['normalMap', m.normalTexture, data],
    ['metallicRoughnessMap', pbr.metallicRoughnessTexture, data],
    ['occlusionMap', m.occlusionTexture, data],
    ['emissiveMap', m.emissiveTexture, color]
  ]) {
    if (ref === undefined) continue;
    check(record(ref) && (ref.texCoord === undefined || ref.texCoord === 0), 'only TEXCOORD_0 is supported');
    const texture = entry(ctx.json.textures, ref.index, 'texture');
    if (texture.sampler !== undefined) {
      const s = entry(ctx.json.samplers, texture.sampler, 'sampler');
      if ((s.wrapS ?? 10497) !== 10497 || (s.wrapT ?? 10497) !== 10497 ||
        (s.magFilter ?? 9729) !== 9729 || (s.minFilter ?? 9987) !== 9987)
        ctx.warnings.add('Custom samplers are replaced with repeat wrapping and linear mip filtering.');
    }
    result[slot] = await bitmap(ctx, texture.source, charged);
  }
  return result;
}

export async function decodeGLB(input) {
  const { json, binary } = container(input);
  const images = new Map();
  function dispose() {
    for (const img of images.values()) img.close();
    images.clear();
  }
  const warnings = new Set();
  if (json.animations?.length) warnings.add('Animations are ignored. Node transforms use the static pose.');
  if (json.extensionsUsed?.length) warnings.add('Optional extensions are ignored. Core glTF fallbacks are used.');
  if (json.scenes?.length > 1) warnings.add('Only the default scene is loaded, or the first when no default is set.');
  const ctx = { json, binary, images, warnings, bytes:0, pixels:0,
    data:new DataView(binary.buffer, binary.byteOffset, binary.byteLength),
    min:[Infinity,Infinity,Infinity], max:[-Infinity,-Infinity,-Infinity] };
  const scene = { materials:{}, parts:[] };
  const materialNames = {};
  try {
    for (const { id, matrix } of frames(json)) {
      const node = json.nodes[id];
      if (node.camera !== undefined) warnings.add('Embedded cameras are replaced with an automatic front view.');
      if (node.mesh === undefined) continue;
      const mesh = entry(json.meshes, node.mesh, 'mesh');
      const n = normalMatrix(matrix);
      check(Array.isArray(mesh.primitives) && mesh.primitives.length &&
        scene.parts.length + mesh.primitives.length <= 65536, 'invalid or excessive primitive count');
      for (const [i, primitive] of mesh.primitives.entries()) {
        const data = geometry(ctx, primitive, matrix, n);
        const index = primitive.material;
        check(index === undefined || integer(index), 'invalid material index');
        const material = index === undefined ? 'default' : 'material-' + index;
        if (!scene.materials[material]) {
          scene.materials[material] = await loadMaterial(ctx, index);
          const name = index === undefined ? undefined : json.materials[index].name;
          materialNames[material] = typeof name === 'string' && name.trim() ? name : material;
        }
        if (!data.texcoords) {
          const mat = scene.materials[material];
          check(!mat.albedo, 'base color texture needs TEXCOORD_0');
          if (mat.normalMap || mat.occlusionMap || mat.metallicRoughnessMap || mat.emissiveMap)
            ctx.warnings.add('Additional texture maps are skipped for primitives without TEXCOORD_0.');
        }
        scene.parts.push({ id:'node-' + id + '/' + i, material, ...data });
      }
    }
    check(scene.parts.length, 'no triangle meshes in selected scene');
    const bounds = { min:ctx.min, max:ctx.max };
    return { scene, camera:fit(ctx.min, ctx.max), bounds, materialNames, warnings:[...warnings], dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
