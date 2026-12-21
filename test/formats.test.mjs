import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeGLTF, decodeOBJ } from '../src/formats.js';
import { validateScene } from '../src/state.js';

function gltf(edit = () => {}) {
  // An odd-sized buffer before a float buffer forces padding during packing.
  const floats = Buffer.alloc(60);
  [0,0,0, 1,0,0, 0,1,0, 0,0, 1,0, 0,1].forEach((v,i) => floats.writeFloatLE(v, i*4));
  const json = {
    asset:{ version:'2.0' },
    buffers:[
      { byteLength:3, uri:'data:application/octet-stream;base64,AAEC' },
      { byteLength:60, uri:'data:application/gltf-buffer;base64,' + floats.toString('base64') }
    ],
    bufferViews:[
      { buffer:0, byteLength:3 },
      { buffer:1, byteLength:36 },
      { buffer:1, byteOffset:36, byteLength:24 }
    ],
    accessors:[
      { bufferView:0, componentType:5121, count:3, type:'SCALAR' },
      { bufferView:1, componentType:5126, count:3, type:'VEC3', min:[0,0,0], max:[1,1,0] },
      { bufferView:2, componentType:5126, count:3, type:'VEC2' }
    ],
    meshes:[{ primitives:[{ attributes:{ POSITION:1, TEXCOORD_0:2 }, indices:0, material:0 }] }],
    nodes:[{ mesh:0, translation:[1,2,3] }], scenes:[{ nodes:[0] }], scene:0,
    materials:[{ name:'sample', pbrMetallicRoughness:{ roughnessFactor:.2 } }]
  };
  edit(json);
  return Buffer.from(JSON.stringify(json));
}

test('glTF merges embedded buffers and reuses GLB transforms, attributes and camera', async () => {
  const data = Buffer.concat([Buffer.alloc(3), gltf(), Buffer.alloc(4)]);
  const model = await decodeGLTF(data.subarray(3,-4));
  const { scene, camera, bounds, warnings } = model;
  const part = scene.parts[0];
  assert.equal(validateScene(scene).parts.size, 1);
  assert.deepEqual([...part.positions], [1,2,3, 2,2,3, 1,3,3]);
  assert.deepEqual([...part.texcoords], [0,0, 1,0, 0,1]);
  assert.deepEqual([...part.indices], [0,1,2]);
  assert.deepEqual(bounds, { min:[1,2,3], max:[2,3,3] });
  assert.deepEqual(camera.target, [1.5,2.5,3]);
  assert.equal(model.materialNames[part.material], 'sample');
  assert.equal(scene.materials[part.material].roughness, .2);
  assert.deepEqual(warnings, []);
  model.dispose();
});

test('glTF passes PNG and JPEG data URIs and image views to the bitmap decoder unchanged', async t => {
  const original = globalThis.createImageBitmap;
  t.after(() => {
    if (original === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = original;
  });
  // Only the headers are needed here. The mock checks the entire routed payload.
  const png = Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001000000000000000000','hex');
  const jpeg = Buffer.from('ffd8ffc00008080001000101','hex');
  for (const [type, data, view] of [['image/png',png,false], ['image/jpeg',jpeg,false], ['image/png',png,true]]) {
    let closed = 0;
    const bitmap = { width:1, height:1, close() { closed++; } };
    globalThis.createImageBitmap = async blob => {
      assert.equal(blob.type, type);
      assert.deepEqual(Buffer.from(await blob.arrayBuffer()), data);
      return bitmap;
    };
    const model = await decodeGLTF(gltf(j => {
      const payload = ';base64,' + data.toString('base64');
      if (view) {
        j.buffers.push({ byteLength:data.length, uri:'data:application/octet-stream' + payload });
        j.bufferViews.push({ buffer:2, byteLength:data.length });
        j.images = [{ bufferView:3, mimeType:type }];
      } else j.images = [{ uri:'data:' + type + payload }];
      j.textures = [{ source:0 }];
      j.materials[0].pbrMetallicRoughness.baseColorTexture = { index:0 };
    }));
    assert.equal(Object.values(model.scene.materials)[0].albedo, bitmap);
    model.dispose();
    model.dispose();
    assert.equal(closed, 1);
  }
});

test('model references never trigger network access, even for unused resources', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected request'); });
  for (const uri of ['mesh.bin', 'https://example.invalid/mesh', 'blob:other', 'data:text/html;base64,YQ==']) {
    await assert.rejects(decodeGLTF(gltf(j => j.buffers.push({ uri, byteLength:1 }))), /data URI/);
    await assert.rejects(decodeGLTF(gltf(j => j.images = [{ uri }])), /data URI/);
  }
  const model = obj('mtllib https://example.invalid/deck.mtl\nusemtl deck\nf 1 2 3');
  assert.match(model.warnings.join(' '), /MTL/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('glTF rejects bad JSON, malformed data and cross-buffer reads before repacking', async () => {
  await assert.rejects(decodeGLTF(Buffer.from('{')), /invalid JSON/);
  for (const [edit, error] of [
    [j => j.asset.version = '1.0', /2.0/],
    [j => j.buffers[0].uri += '!', /base64/],
    [j => j.buffers[0].byteLength = 4, /byteLength/],
    [j => j.bufferViews[0].byteLength = 5, /bufferView/],
    [j => j.bufferViews[1].buffer = 8, /bufferView/],
    [j => j.bufferViews[2].byteOffset = -4, /bufferView/],
    [j => j.images = [{ uri:'data:image/png;base64,AQ==', mimeType:'image/jpeg' }], /MIME/],
    [j => j.images = [{ uri:'image.png', bufferView:1, mimeType:'image/png' }], /image view/],
    [j => {
      j.accessors[0].bufferView = 3;
      j.images = [{ uri:'data:image/png;base64,AAEC' }];
    }, /accessor bufferView/]
  ]) await assert.rejects(decodeGLTF(gltf(edit)), error);
});

const quad = 'v 0 0 0\nv 2 0 0\nv 2 2 0\nv 0 2 0\n';
const obj = tail => decodeOBJ(Buffer.from(quad + tail));

test('OBJ resolves relative corner indices, groups, named materials and UV seams', () => {
  const model = obj([
    'o sample', 'g front', 'vt 0 0', 'vt 1 0', 'vt 1 1', 'vt 0 1', 'vn 0 0 4',
    'usemtl __proto__', 'f -4/-4/-1 -3/-3/-1 -2/-2/-1', 'f 1/1/1 3/3/1 4/4/1 # second',
    'f 1/2/1 3/3/1 4/4/1', 'g rear', 'usemtl back', 'vn 0 0 -2',
    'f 4//2 3//2 2//2 1//2', 'v 100 100 100'
  ].join('\r\n'));
  const [front, rear] = model.scene.parts;
  assert.equal(validateScene(model.scene).parts.size, 2);
  assert.match(front.id, /sample\/front/);
  assert.match(rear.id, /rear/);
  assert.equal(model.materialNames[front.material], '__proto__');
  assert.equal(model.materialNames[rear.material], 'back');
  assert.match(model.warnings.join(' '), /MTL/);
  assert.deepEqual([...front.indices], [0,1,2, 0,2,3, 4,2,3]);
  assert.deepEqual([...front.texcoords], [0,0, 1,0, 1,1, 0,1, 1,0]);
  assert.equal(front.normals[2], 1);
  assert.equal(rear.normals[2], -1);
  assert.equal(rear.indices.length, 6);
  assert.equal(rear.texcoords, undefined);
  assert.deepEqual(model.bounds, { min:[0,0,0], max:[2,2,0] });
  assert.deepEqual(model.camera.target, [1,1,0]);
  model.dispose();
});

test('OBJ triangulates concave faces in either winding with consistent flat normals', () => {
  for (const direction of [1,-1]) {
    const face = direction > 0 ? '1 2 3 5 4' : '4 5 3 2 1';
    const { positions:p, indices, normals } = obj('v 1 .5 0\nf ' + face).scene.parts[0];
    assert.equal(indices.length, 9);
    assert.equal(normals[2], direction);
    let area = 0;
    for (let i=0; i<indices.length; i+=3) {
      const [a,b,c] = [...indices.slice(i,i+3)].map(n => 3*n);
      const signed = ((p[b]-p[a])*(p[c+1]-p[a+1]) - (p[b+1]-p[a+1])*(p[c]-p[a]))/2;
      assert.ok(signed * direction > 0);
      area += signed;
    }
    assert.equal(area, direction * 2.5);
  }
});

test('OBJ keeps UV-only faces separate and reports ignored data once', () => {
  const { scene, warnings } = obj('vt .5 .25\ns 1\nf 1/1 2/1 3/1\nf 3 4 1\nl 1 2\np 1');
  assert.deepEqual([...scene.parts[0].texcoords], [.5,.25, .5,.25, .5,.25]);
  assert.equal(scene.parts[1].texcoords, undefined);
  assert.equal(warnings.length, 3);
  assert.match(warnings.join(' '), /no MTL/);
  assert.match(warnings.join(' '), /Smoothing/);
});

test('OBJ identifies bad lines, out-of-range indices, degenerate and excessive faces', () => {
  for (const line of ['f 1 2 0','f -5 -1 -2','f 1 2 3/1','f 1 1 3','f 1 2/ 3',
    'f 1 3 2 4','v Infinity 1 2','v 1e99 2 3','vn 0 0 0','f ' + '1 '.repeat(257)])
    assert.throws(() => obj(line), /OBJ line 5/);
  assert.throws(() => obj('vt 0 0\nf 1/1 2 3'), /inconsistent/);
  assert.throws(() => obj('l 1 2'), /no polygon/);
  assert.throws(() => decodeOBJ(Uint8Array.of(255)), /UTF-8/);
});
