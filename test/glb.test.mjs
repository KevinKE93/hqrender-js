import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeGLB } from '../src/glb.js';
import { validateScene } from '../src/state.js';

// Generate all bytes locally. Interleaving exercises stride, component sizes,
// normalized integer UVs and offsets within both the GLB and its backing store.
function fixture(edit = () => {}) {
  const bin = Buffer.alloc(160);
  const rows = [
    [0,0,0, 0,0,1, 0,0],
    [1,0,0, 0,0,1, 65535,0],
    [0,1,0, 0,0,1, 0,65535]
  ];
  rows.forEach((row,i) => {
    const base = 28*i;
    for (let k=0; k<6; k++) bin.writeFloatLE(row[k], base+4*k);
    bin.writeUInt16LE(row[6], base+24);
    bin.writeUInt16LE(row[7], base+26);
  });
  bin.set([0,1,2], 84);
  const primitive = { attributes:{ POSITION:0, NORMAL:1, TEXCOORD_0:2 }, indices:3, material:0 };
  const json = {
    asset:{ version:'2.0' }, buffers:[{ byteLength:bin.length }],
    bufferViews:[
      { buffer:0, byteLength:84, byteStride:28 },
      { buffer:0, byteOffset:84, byteLength:3 }
    ],
    accessors:[
      { bufferView:0, componentType:5126, count:3, type:'VEC3', min:[0,0,0], max:[1,1,0] },
      { bufferView:0, byteOffset:12, componentType:5126, count:3, type:'VEC3' },
      { bufferView:0, byteOffset:24, componentType:5123, count:3, type:'VEC2', normalized:true },
      { bufferView:1, componentType:5121, count:3, type:'SCALAR' }
    ],
    meshes:[{ primitives:[primitive] }],
    nodes:[{ mesh:0 }], scenes:[{ nodes:[0] }], scene:0,
    materials:[{ doubleSided:true, pbrMetallicRoughness:{
      baseColorFactor:[.8,.25,.1,1], metallicFactor:.55, roughnessFactor:.22
    } }]
  };
  edit(json, bin, primitive);
  const text = Buffer.from(JSON.stringify(json));
  const length = (text.length+3)&~3;
  const file = Buffer.alloc(28+length+bin.length, 32);
  file.write('glTF');
  file.writeUInt32LE(2, 4);
  file.writeUInt32LE(file.length, 8);
  file.writeUInt32LE(length, 12);
  file.write('JSON', 16);
  file.set(text, 20);
  file.writeUInt32LE(bin.length, 20+length);
  file.write('BIN\0', 24+length);
  file.set(bin, 28+length);
  return file;
}

function almost(a, b, epsilon = 1e-6) {
  assert.equal(a.length, b.length);
  for (let i=0; i<a.length; i++) assert.ok(Math.abs(a[i]-b[i]) < epsilon, a[i] + ' vs ' + b[i]);
}

test('decodes interleaved attributes, PBR factors, offsets and a front-view camera', async () => {
  const bytes = fixture();
  const padded = Buffer.concat([Buffer.alloc(7), bytes, Buffer.alloc(2)]);
  const result = await decodeGLB(padded.subarray(7,-2));
  const { scene, camera, warnings } = result;
  assert.deepEqual(scene, (await decodeGLB(bytes.buffer)).scene);
  assert.deepEqual(warnings, []);
  assert.equal(validateScene(scene).parts.size, 1);
  const p = scene.parts[0];
  assert.deepEqual([...p.positions], [0,0,0, 1,0,0, 0,1,0]);
  assert.deepEqual([...p.indices], [0,1,2]);
  assert.deepEqual([...p.texcoords], [0,0, 1,0, 0,1]);
  assert.deepEqual(scene.materials[p.material],
    { color:[.8,.25,.1], metalness:.55, roughness:.22, doubleSided:true });
  assert.deepEqual(camera.target, [.5,.5,0]);
  assert.deepEqual(result.bounds, { min:[0,0,0], max:[1,1,0] });
  assert.equal(result.materialNames[p.material], p.material);
  assert.equal(camera.yaw, 0);
  assert.ok(camera.distance*Math.tan(camera.fov*Math.PI/360) > .5);
  result.dispose();
  result.dispose();
});

test('composes matrix and TRS ancestors, mirrors winding and inverse-transposes normals', async () => {
  const bytes = fixture((json, bin) => {
    json.materials[0].name = 'Satin copper';
    json.nodes = [
      { matrix:[1,0,0,0, 0,1,0,0, 0,0,1,0, 3,4,5,1], children:[1] },
      { translation:[2,0,0], rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2], scale:[-2,3,1], mesh:0 }
    ];
    for (const k of [12,16,20]) bin.writeFloatLE(1/Math.sqrt(3), k);
  });
  const { scene, bounds, materialNames } = await decodeGLB(bytes);
  const p = scene.parts[0];
  assert.equal(materialNames[p.material], 'Satin copper');
  almost(bounds.min, [2,2,5]);
  almost(bounds.max, [5,4,5]);
  almost(p.positions, [5,4,5, 5,2,5, 2,4,5]);
  assert.deepEqual([...p.indices], [0,2,1]);
  almost(p.normals, [-2/7,-3/7,6/7, 0,0,1, 0,0,1]);
});

test('splits corners for flat normals and supports non-indexed geometry and a default material', async () => {
  const bytes = fixture((json, bin, primitive) => {
    delete primitive.attributes.NORMAL;
    delete primitive.material;
    json.meshes[0].primitives.push({ attributes:primitive.attributes });
    json.nodes[0].scale = [-1,1,1];
    json.bufferViews[1].byteLength = 12;
    Object.assign(json.accessors[3], { componentType:5123, count:6 });
    [0,1,2, 2,1,0].forEach((v,i) => bin.writeUInt16LE(v,84+2*i));
  });
  const { scene, materialNames } = await decodeGLB(bytes);
  const [a,b] = scene.parts;
  assert.equal(a.positions.length, 18);
  almost(a.normals, [0,0,1, 0,0,1, 0,0,1, 0,0,-1, 0,0,-1, 0,0,-1]);
  almost(a.texcoords, [0,0, 0,1, 1,0, 0,1, 0,0, 1,0]);
  assert.deepEqual([...b.indices], [0,1,2]);
  almost(b.positions, [0,0,0, 0,1,0, -1,0,0]);
  assert.deepEqual(scene.materials[b.material].color, [1,1,1]);
  assert.equal(materialNames.default, 'default');
  assert.notEqual(a.id, b.id);
});

test('selects the requested scene, instantiates reused meshes, and reports approximations', async () => {
  const bytes = fixture(json => {
    json.nodes.push({ mesh:0, translation:[-3,0,0] }, { mesh:0, translation:[3,0,0] });
    json.scenes.push({ nodes:[1,2] });
    json.scene = 1;
    json.materials[0].alphaMode = 'BLEND';
    json.animations = [{}];
  });
  const { scene, camera, warnings } = await decodeGLB(bytes);
  assert.equal(scene.parts.length, 2);
  assert.equal(scene.parts[0].positions[0], -3);
  assert.equal(scene.parts[1].positions[0], 3);
  assert.deepEqual(camera.target, [.5,.5,0]);
  assert.equal(scene.materials[scene.parts[0].material].finish, 'glass');
  assert.match(warnings.join(' '), /Animations/);
  assert.match(warnings.join(' '), /BLEND/);
});

// Tiny header fixtures for a mocked decoder. They are deliberately not artwork.
function images(json, bin, primitive) {
  json.bufferViews.push({buffer:0, byteOffset:88, byteLength:36}, {buffer:0, byteOffset:124, byteLength:36});
  bin.set([137,80,78,71,13,10,26,10, 0,0,0,13,73,72,68,82, 0,0,0,2, 0,0,0,3], 88);
  bin.set([255,216, 255,224,0,4,0,0, 255,192,0,11,8,0,2,0,4,1,1,0,0], 124);
  json.images = [{mimeType:'image/png',bufferView:2},{mimeType:'image/jpeg',bufferView:3}];
  json.textures = [{source:0},{source:0},{source:1}];
  json.materials = json.textures.map((_,index) => ({pbrMetallicRoughness:{baseColorTexture:{index}}}));
  json.meshes[0].primitives = json.materials.map((_,material) => ({...primitive,material}));
}

test('shares embedded image bitmaps and closes them on dispose or partial failure', async t => {
  const previous = globalThis.createImageBitmap;
  t.after(() => {
    if (previous === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previous;
  });
  let closed = 0, called = 0, fail = false;
  globalThis.createImageBitmap = async (blob, opts) => {
    called++;
    assert.equal(opts.colorSpaceConversion, 'none');
    assert.equal(opts.premultiplyAlpha, 'none');
    const png = blob.type === 'image/png';
    if (fail && !png) throw Error('image decoder failed');
    return { width:png ? 2 : 4, height:png ? 3 : 2, close() { closed++; } };
  };
  const model = await decodeGLB(fixture(images));
  const [m,n] = Object.values(model.scene.materials);
  assert.equal(m.albedo, n.albedo);
  assert.equal(called, 2);
  model.dispose();
  model.dispose();
  assert.equal(closed, 2);
  fail = true;
  await assert.rejects(decodeGLB(fixture(images)), /decoder failed/);
  assert.equal(closed, 3);
  await assert.rejects(decodeGLB(fixture((j,b,p) => {
    images(j,b,p);
    b.writeUInt32BE(8193,104);
  })), /dimensions/);
  assert.equal(called, 4);
});

test('rejects untrusted ranges, invalid topology and unsupported features', async () => {
  const bytes = fixture();
  await assert.rejects(decodeGLB(bytes.subarray(0,-1)), /header/);
  await assert.rejects(decodeGLB(bytes.with(4,1)), /header/);
  await assert.rejects(decodeGLB(bytes.with(15,127)), /chunk length/);
  for (const [edit, error] of [
    [j => { j.asset.version = '1.0'; }, /2\.0/],
    [j => { j.buffers[0].uri = 'mesh.bin'; }, /URI/],
    [j => { j.images = [{uri:'example.png'}]; }, /URI/],
    [j => { j.extensionsRequired = ['TEST_extension']; }, /extensions/],
    [j => { j.nodes[0].children = [0]; }, /cycle/],
    [j => { j.nodes.push({children:[0]}, {children:[0]}); }, /multiple parents/],
    [j => { j.nodes[0].skin = 0; }, /skinning/],
    [j => { j.nodes[0].scale = [1,0,1]; }, /singular/],
    [j => { j.nodes[0].rotation = [2,0,0,0]; }, /quaternion/],
    [j => { j.bufferViews[0].byteLength = 300; }, /bufferView/],
    [j => { j.bufferViews[0].byteStride = 10; }, /stride/],
    [j => { j.accessors[0].count = 1e12; }, /accessor/],
    [j => { j.accessors[0].sparse = {}; }, /sparse/],
    [j => { j.accessors[1].count = 2; }, /mismatch/],
    [j => { j.accessors[2].normalized = false; }, /component/],
    [(_,b) => { b.writeFloatLE(NaN,0); }, /position/],
    [(_,b) => { b[85]=4; }, /index/],
    [(_,b) => { b[85]=255; }, /index/],
    [(_,b,p) => { p.mode=1; }, /TRIANGLES/],
    [(_,b,p) => { p.targets=[{}]; }, /morph/],
    [(j,b,p) => { images(j,b,p); j.materials[0].pbrMetallicRoughness.baseColorTexture.texCoord=1; }, /TEXCOORD_0/]
  ]) await assert.rejects(decodeGLB(fixture(edit)), error);
});

test('imports all UV0 texture roles, factors and shared sources', async t => {
  const previous = globalThis.createImageBitmap;
  t.after(() => {
    if (previous === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previous;
  });
  let opened=0, closed=0;
  globalThis.createImageBitmap = async blob => {
    opened++;
    const png = blob.type === 'image/png';
    return { width:png?2:4, height:png?3:2, close() { closed++; } };
  };
  const maps = (j,b,p) => {
    images(j,b,p);
    j.meshes[0].primitives=[p];
    const m=j.materials[0];
    m.pbrMetallicRoughness.metallicRoughnessTexture={index:2};
    m.occlusionTexture={index:2,strength:.7};
    m.normalTexture={index:1,texCoord:0,scale:.5};
    m.emissiveTexture={index:0};
    m.emissiveFactor=[1,.4,.7];
  };
  const model = await decodeGLB(fixture(maps));
  const m = model.scene.materials['material-0'];
  assert.deepEqual(model.warnings,[]);
  assert.equal(opened,2);
  assert.equal(m.normalMap,m.albedo);
  assert.equal(m.emissiveMap,m.albedo);
  assert.equal(m.occlusionMap,m.metallicRoughnessMap);
  assert.notEqual(m.albedo,m.occlusionMap);
  assert.equal(m.normalScale,.5);
  assert.equal(m.occlusionStrength,.7);
  assert.deepEqual(m.emissive,[1,.4,.7]);
  assert.equal(validateScene(model.scene).materials.size,1);
  model.dispose(); model.dispose();
  assert.equal(closed,2);

  const noUV = await decodeGLB(fixture((j,b,p) => {
    maps(j,b,p);
    delete p.attributes.TEXCOORD_0;
    delete j.materials[0].pbrMetallicRoughness.baseColorTexture;
  }));
  assert.match(noUV.warnings.join(' '),/TEXCOORD_0/);
  noUV.dispose();

  for (const [mutate,reason] of [
    [m => { m.normalTexture.texCoord=1; }, /TEXCOORD_0/],
    [m => { m.emissiveTexture.index=9; }, /texture reference/],
    [m => { m.normalTexture.scale='2'; }, /normal scale/],
    [m => { m.occlusionTexture.strength=1.1; }, /occlusion strength/],
    [m => { m.emissiveFactor=[1,2,3]; }, /emissive/]
  ]) {
    await assert.rejects(decodeGLB(fixture((j,b,p) => {
      maps(j,b,p);
      mutate(j.materials[0]);
    })), reason);
    assert.equal(closed,opened);
  }
});

test('charges a packed image once per material and transfer function', async t => {
  const previous=globalThis.createImageBitmap;
  t.after(() => {
    if (previous === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previous;
  });
  let closed=0;
  globalThis.createImageBitmap=async () => ({width:4096,height:4096,close(){closed++;}});
  const packed=(j,b,p) => {
    images(j,b,p);
    j.meshes[0].primitives=[p];
    b.writeUInt32BE(4096,104);
    b.writeUInt32BE(4096,108);
    j.materials[0]={
      pbrMetallicRoughness:{metallicRoughnessTexture:{index:0}}, occlusionTexture:{index:1}
    };
  };
  const model=await decodeGLB(fixture(packed));
  assert.equal(model.scene.materials['material-0'].occlusionMap.width,4096);
  model.dispose();
  await assert.rejects(decodeGLB(fixture((j,b,p) => {
    packed(j,b,p);
    j.materials[0].emissiveTexture={index:0};
  })), /budget/);
  await assert.rejects(decodeGLB(fixture((j,b,p) => {
    packed(j,b,p);
    j.materials[1]=j.materials[0];
    j.meshes[0].primitives.push({...p,material:1});
  })), /budget/);
  assert.equal(closed,3);
});
