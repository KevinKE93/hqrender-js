import { defaultClearcoatRoughness, validateScene, textureSlots } from './state.js';

const aligned = n => Math.ceil(n/4)*4;

function rotation(degrees) {
  const [x,y,z] = degrees.map(a => a * Math.PI/360);
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y);
  const d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  return [b*c*e-a*d*f, a*d*e+b*c*f, a*c*f-b*d*e, a*c*e+b*d*f];
}

async function png(source) {
  const width = source.naturalWidth ?? source.videoWidth ?? source.displayWidth ?? source.width;
  const height = source.naturalHeight ?? source.videoHeight ?? source.displayHeight ?? source.height;
  if (!width || !height || width*height > 16_777_216) throw RangeError('Invalid texture size for GLB export');
  let canvas;
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
  } else if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(width,height);
  else throw Error('Texture export needs a canvas. Use textures: "omit" for geometry only.');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('2D context unavailable for texture export');
  if (typeof ImageData !== 'undefined' && source instanceof ImageData) ctx.putImageData(source,0,0);
  else ctx.drawImage(source,0,0,width,height);
  const blob = canvas.convertToBlob ? await canvas.convertToBlob() : await new Promise(r => canvas.toBlob(r));
  if (!blob || blob.type !== 'image/png') throw Error('PNG conversion failed');
  return new Uint8Array(await blob.arrayBuffer());
}

export async function encodeGLB(scene, { includeHidden=false, textures='embed', metersPerUnit=1 } = {}) {
  if (!['embed','omit'].includes(textures)) throw TypeError('Expected textures to be embed or omit');
  if (!Number.isFinite(metersPerUnit) || metersPerUnit <= 0) throw RangeError('Invalid metersPerUnit');
  const { parts, materials } = validateScene(scene);
  const warnings = new Set();
  const json = {
    asset: { version:'2.0', generator:'HQRender.js' },
    scene:0, scenes:[{nodes:[]}], nodes:[], meshes:[], materials:[],
    accessors:[], bufferViews:[], buffers:[]
  };
  const blocks = [], slots = new Map(), images = new Map();
  const cache = { POSITION:new Map(), NORMAL:new Map(), TEXCOORD_0:new Map(), indices:new Map() };
  let length = 0;
  function block(bytes, target) {
    if (length + bytes.byteLength > 512*1024*1024) throw RangeError('GLB binary exceeds 512 MiB');
    const id = json.bufferViews.length;
    json.bufferViews.push({buffer:0, byteOffset:length, byteLength:bytes.byteLength, target});
    blocks.push(bytes);
    length += aligned(bytes.byteLength);
    return id;
  }
  function attribute(name, input) {
    const store = cache[name];
    if (store.has(input)) return store.get(input);
    const scalar = name === 'indices';
    const components = scalar ? 1 : name === 'TEXCOORD_0' ? 2 : 3;
    const ref = {count:input.length/components, type:scalar ? 'SCALAR' : 'VEC'+components};
    let data = input;
    if (name === 'POSITION') {
      ref.min = [Infinity,Infinity,Infinity];
      ref.max = [-Infinity,-Infinity,-Infinity];
      if (metersPerUnit !== 1) data = new Float32Array(input.length);
      for (let i=0; i<input.length; i++) {
        const k = i%3;
        if (data !== input) data[i] = input[i]*metersPerUnit;
        if (!Number.isFinite(data[i])) throw RangeError('Position exceeds float32');
        ref.min[k] = Math.min(ref.min[k],data[i]);
        ref.max[k] = Math.max(ref.max[k],data[i]);
      }
    } else if (name === 'NORMAL') {
      // Quantized inputs can be slightly off unit length.
      data = new Float32Array(input.length);
      for (let i=0; i<data.length; i+=3) {
        const n = Math.hypot(input[i],input[i+1],input[i+2]);
        if (!n) throw RangeError('GLB requires nonzero normals');
        for (let k=0; k<3; k++) data[i+k]=input[i+k]/n;
      }
    } else if (scalar && input instanceof Uint16Array && input.includes(65535)) {
      // glTF reserves the maximum index of each component type.
      data = new Uint32Array(input);
    }
    ref.componentType = !scalar ? 5126 : data instanceof Uint16Array ? 5123 : 5125;
    ref.bufferView = block(new Uint8Array(data.buffer,data.byteOffset,data.byteLength), scalar ? 34963 : 34962);
    const id = json.accessors.push(ref)-1;
    store.set(input,id);
    return id;
  }
  async function texture(image) {
    if (!images.has(image)) {
      const view = block(await png(image));
      json.images ??= [];
      json.textures ??= [];
      const source = json.images.push({bufferView:view,mimeType:'image/png'})-1;
      images.set(image,json.textures.push({source})-1);
    }
    return {index:images.get(image)};
  }
  async function surface(name, mapped) {
    const key = Number(mapped)+'/'+name;
    if (slots.has(key)) return slots.get(key);
    const m = materials.get(name);
    const glass = m.finish === 'glass';
    const pbr = {
      baseColorFactor:[...m.color, glass ? .2 : 1],
      metallicFactor:m.metalness, roughnessFactor:m.roughness
    };
    const mat = {name, pbrMetallicRoughness:pbr, doubleSided:!!m.doubleSided};
    if (glass) mat.alphaMode = 'BLEND';
    if (m.index) warnings.add('Procedural finishes and glass use approximate standard materials.');
    if (m.refraction) warnings.add('GLB omits screen-space refraction and dispersion settings.');
    if (m.clearcoat || m.clearcoatRoughness !== defaultClearcoatRoughness)
      warnings.add('GLB omits clearcoat and clearcoatRoughness.');
    if (m.reflection !== 1 || m.diffuse !== 1 || m.specular !== 1)
      warnings.add('GLB omits per-material reflection, diffuse and specular multipliers.');
    if (m.emissive.some(x => x>1)) warnings.add('Emission above 1 was clamped to the glTF core range.');
    mat.emissiveFactor = m.emissive.map(v => Math.min(1,v));
    if (mapped) {
      if (m.albedo) pbr.baseColorTexture = await texture(m.albedo);
      if (m.metallicRoughnessMap) pbr.metallicRoughnessTexture = await texture(m.metallicRoughnessMap);
      if (m.normalMap) mat.normalTexture = {...await texture(m.normalMap), scale:m.normalScale};
      if (m.occlusionMap) mat.occlusionTexture = {...await texture(m.occlusionMap),strength:m.occlusionStrength};
      if (m.emissiveMap) mat.emissiveTexture = await texture(m.emissiveMap);
    }
    const id = json.materials.push(mat)-1;
    slots.set(key,id);
    return id;
  }
  for (const part of parts.values()) {
    if (!part.visible && !includeHidden) continue;
    const m = materials.get(part.material);
    const hasMap = textureSlots.some(key => m[key] != null);
    const mapped = hasMap && textures === 'embed' && !!part.texcoords;
    if (hasMap && !mapped) warnings.add('Texture omitted by request or because a mesh lacks UVs.');
    const attributes = { POSITION:attribute('POSITION',part.positions), NORMAL:attribute('NORMAL',part.normals) };
    if (part.texcoords) attributes.TEXCOORD_0 = attribute('TEXCOORD_0',part.texcoords);
    const primitive = { attributes, indices:attribute('indices',part.indices), material:await surface(part.material,mapped) };
    const mesh = json.meshes.push({ primitives:[primitive] })-1;
    const node = { name:part.id, mesh };
    if (part.position.some(x => x !== 0)) node.translation = part.position.map(x=>x*metersPerUnit);
    if (node.translation?.some(x => !Number.isFinite(Math.fround(x)))) throw RangeError('Translation exceeds float32');
    if (part.rotation.some(x => x !== 0)) node.rotation = rotation(part.rotation);
    if (!Number.isFinite(Math.fround(part.scale))) throw RangeError('Scale exceeds float32');
    if (part.scale !== 1) node.scale = [part.scale,part.scale,part.scale];
    json.scenes[0].nodes.push(json.nodes.push(node)-1);
  }
  if (!json.nodes.length) throw Error('No visible geometry to export');
  json.buffers.push({byteLength:length});
  const text = new TextEncoder().encode(JSON.stringify(json));
  const n = aligned(text.byteLength);
  const bytes = new Uint8Array(28+n+length);
  const view = new DataView(bytes.buffer);
  const word = (i,value) => view.setUint32(i,value,true);
  word(0,0x46546c67); word(4,2); word(8,bytes.byteLength);
  word(12,n); word(16,0x4e4f534a);
  bytes.fill(32,20+text.length,20+n);
  bytes.set(text,20);
  word(20+n,length); word(24+n,0x004e4942);
  blocks.forEach((data,i) => bytes.set(data,28+n+json.bufferViews[i].byteOffset));
  return {bytes,warnings:[...warnings]};
}
