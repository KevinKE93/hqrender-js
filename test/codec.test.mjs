import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import { encodeScene, decodeScene } from '../src/codec.js';

function fixture() {
  const face = {
    id: '正面', material: '钛合金',
    positions: new Float32Array([-2, 0, 4, 3, -1, 4, 0, 4, 4]),
    normals: new Float32Array([0, 0, 1, -.6, .8, 0, .8, 0, -.6]),
    texcoords: new Float32Array([.5, 0, -1.3, -0, 2.2, .5]),
    indices: new Uint16Array([2, 0, 1]),
    rotation: [-45, -0.8, 12], scale: 1.5, position: [2, 4, 12]
  };
  return {
    materials: {
      '钛合金': { color: [.25, .5, 1], roughness: .25, metalness: 1, finish: 'satin' },
      ['__proto__']: { color: [0, .5, 1], doubleSided: true, albedo: null }
    },
    parts: [face, { ...face, id: '背面', material: '__proto__', visible: false }]
  };
}

function maxError(before, after) {
  assert.equal(before.length, after.length);
  let e = 0;
  for (let i = 0; i < before.length; i++) e = Math.max(e, Math.abs(before[i] - after[i]));
  return e;
}

test('SGL preserves names, transforms, attribute sharing and UVs through offset and whole buffers', async () => {
  const input = fixture();
  const copy = structuredClone(input);
  const bytes = await encodeScene(input);
  assert.deepEqual(input, copy);
  const offset = new Uint8Array(bytes.length + 13);
  offset.set(bytes, 7);
  const scene = await decodeScene(offset.subarray(7, 7 + bytes.length));
  assert.deepEqual(scene, await decodeScene(bytes.buffer));
  assert.deepEqual(scene.materials, input.materials);
  for (const [i, part] of scene.parts.entries()) {
    for (const key of ['id', 'material', 'scale', 'position', 'rotation', 'visible', 'indices', 'texcoords'])
      assert.deepEqual(part[key], input.parts[i][key]);
    for (const key of ['positions', 'normals', 'indices', 'texcoords'])
      assert.strictEqual(part[key], scene.parts[0][key]);
    assert.ok(maxError(part.positions, input.parts[i].positions) <= 2.5 / 65535 + 1e-6);
    assert.ok(maxError(part.normals, input.parts[i].normals) <= .5 / 127 + 1e-6);
    assert.equal(part.positions[2], 4);
  }
});

test('large deltas, negative jumps and high 16/32-bit indices retain their original width', async () => {
  const n = 65537;
  const scene = fixture();
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    positions[3 * i] = (i % 2 ? -1 : 1) * i / n;
    positions[3 * i + 1] = Math.sin(i * .012);
    normals[3 * i + 2] = -1;
  }
  for (const p of scene.parts) {
    p.positions = positions;
    p.normals = normals;
    delete p.texcoords;
  }
  scene.parts[0].indices = new Uint16Array([65535, 7, 32775, 3, 32771, 0]);
  scene.parts[1].indices = new Uint32Array([65536, 42, 65534, 1, 65535, 0]);
  const packed = await encodeScene(scene);
  assert.ok(packed.length < (positions.byteLength + normals.byteLength) / 5);
  const decoded = await decodeScene(packed);
  for (const [i, p] of decoded.parts.entries()) {
    assert.deepEqual(p.indices, scene.parts[i].indices);
    assert.equal(p.texcoords, undefined);
    assert.deepEqual(p.normals, normals);
    assert.ok(maxError(p.positions, positions) < 1 / 65535 + 1e-7);
  }
});

test('preserves scalar finish settings and refuses each non-serializable texture slot', async () => {
  const input=fixture();
  const m=input.materials['__proto__'];
  Object.assign(m,{emissive:[.2,.4,.3],normalScale:.75,occlusionStrength:.42});
  const slots=['normalMap','metallicRoughnessMap','occlusionMap','emissiveMap'];
  for (const slot of slots) {
    m[slot]={};
    await assert.rejects(encodeScene(input),new RegExp(slot));
    m[slot]=null;
  }
  const copy=await decodeScene(await encodeScene(input));
  assert.deepEqual(copy.materials['__proto__'],m);
});

test('rejects invalid parts and texture data without silently dropping attributes', async () => {
  for (const [change, reason] of [
    [s => { s.parts[0].material = 'constructor'; }, /unknown material/],
    [s => { s.parts[0].id = s.parts[1].id; }, /duplicate/],
    [s => { s.parts[0].scale = NaN; }, /transform/],
    [s => { s.parts[0].positions[4] = NaN; }, /position/],
    [s => { s.parts[0].normals[0] = 2; }, /normal/],
    [s => { s.parts[0].indices[2] = 3; }, /index/],
    [s => { s.parts[0].indices = new Uint32Array(1); }, /length/],
    [s => { s.parts[0].normals = new Float32Array(6); }, /size/],
    [s => { s.parts[0].texcoords = new Float32Array(2); }, /size/],
    [s => { s.parts[0].texcoords[0] = Infinity; }, /UV/],
    [s => { s.materials['钛合金'].albedo = {}; }, /albedo/]
  ]) {
    const s = fixture();
    change(s);
    await assert.rejects(encodeScene(s), reason);
  }
});

// Rebuild gzip checksums after deliberately corrupting metadata or attribute bytes.
function repack(bytes, edit) {
  const payload = gunzipSync(bytes.subarray(8));
  const end = 4 + payload.readUInt32LE(0);
  const metadata = JSON.parse(payload.toString('utf8', 4, end));
  const binary = payload.subarray(end);
  edit(metadata, binary);
  const json = Buffer.from(JSON.stringify(metadata));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(json.length);
  const data = Buffer.concat([length, json, binary]);
  const prefix = Buffer.from(bytes.subarray(0, 8));
  prefix.writeUInt32LE(data.length, 4);
  return Buffer.concat([prefix, gzipSync(data)]);
}

test('guards against malformed metadata, malicious dimensions and out-of-range shared indices', async () => {
  const bytes = await encodeScene(fixture());
  for (const [edit, reason] of [
    [m => { m.blocks[0].n = 3 * 64000000; }, /128 MiB/],
    [m => { m.blocks[0].n = -3; }, /length/],
    [m => { m.blocks[0].min[0] = 99; }, /range/],
    [m => { m.blocks[0].type = 5; }, /type/],
    [m => { m.parts[1].normals = 0; }, /reference/],
    [m => { m.parts[1].indices = 999; }, /reference/],
    [(m, b) => { b[b.length - 6] = 14; }, /index/]
  ]) {
    await assert.rejects(decodeScene(repack(bytes, edit)), reason);
  }
});

test('rejects invalid clearcoat and lens values in incoming SGL metadata', async () => {
  const bytes = await encodeScene(fixture());
  for (const patch of [{ clearcoat: 2 }, { clearcoatRoughness: -1 }, { refraction: [] },
    { refraction: { ior: 1.6 } }, { refraction: { backZ: 0, dispersion: .21 } }]) {
    const bad = repack(bytes, m => Object.assign(m.materials['钛合金'], patch));
    await assert.rejects(decodeScene(bad), /SGL:.*(clearcoat|refraction)/);
  }
});

test('rejects truncated input, unsupported versions and invalid decompression budgets', async () => {
  const bytes = await encodeScene(fixture());
  await assert.rejects(decodeScene('SGL'), /Uint8Array/);
  await assert.rejects(decodeScene(bytes.subarray(0, 7)), /header/);
  await assert.rejects(decodeScene(bytes.subarray(0, bytes.length - 2)));
  await assert.rejects(decodeScene(bytes.with(0, 0)), /header/);
  await assert.rejects(decodeScene(bytes.with(3, 3)), /version/);
  for (const [size, reason] of [[0xffffffff, /size/], [5, /oversized/], [2048, /truncated/]]) {
    const bad = bytes.slice();
    new DataView(bad.buffer).setUint32(4, size, true);
    await assert.rejects(decodeScene(bad), reason);
  }
});
