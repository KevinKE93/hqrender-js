import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { lighting, material, materialPreset, snapshot, validateScene } from '../src/state.js';
import { encodeScene, decodeScene } from '../src/codec.js';
import { encodeGLB } from '../src/export.js';
import { decodeGLB } from '../src/glb.js';

const white = { color: [1, 1, 1] };
const oldLight = { environment: null, environmentIntensity: 1, shadowStrength: .78, rotation: 0,
  key: .9, fill: .4, rim: .8, exposure: 1, tint: [1,1,1], background: 'studio' };
const gains = ['reflection', 'diffuse', 'specular'];
const invalid = [null, false, '1', -.01, NaN, Infinity, -Infinity];

test('lighting and material patches keep each term independent and accept linear gains above 1', () => {
  const original = lighting(oldLight);
  const next = lighting({ ...original, ambient: 0, diffuse: .75, reflection: 2, specular: 3 });
  assert.deepEqual(next.intensity, [.9, .4, .8, 2]);
  assert.equal(next.ambient, 0);
  assert.equal(lighting({ ...next, specular: 0 }).ambient, 0);
  assert.equal(lighting({ ...next, ambient: undefined }).ambient, 1);
  assert.equal(original.ambient, 1);
  const before = material(white);
  const after = material({ ...before, reflection: 0, diffuse: 2.5, specular: .45 });
  for (const key of gains) {
    assert.equal(original[key], 1);
    assert.equal(before[key], 1);
    assert.equal(material({ ...after, roughness: .25 })[key], after[key]);
    assert.equal(material({ ...after, [key]: undefined })[key], 1);
  }
  assert.deepEqual(gains.map(k => next[k]), [2, .75, 3]);
  assert.deepEqual(gains.map(k => after[k]), [0, 2.5, .45]);
});

test('invalid multipliers fail in lighting, materials and SGL writers', async () => {
  for (const key of ['ambient', ...gains]) {
    for (const x of invalid) {
      const pattern = new RegExp(key);
      assert.throws(() => lighting({ ...oldLight, [key]: x }), pattern);
      if (key === 'ambient') continue;
      const paint = { ...white, [key]: x };
      assert.throws(() => material(paint), pattern);
      assert.throws(() => materialPreset('ceramic', paint), pattern);
      await assert.rejects(encodeScene({ materials: { paint }, parts: [] }), pattern);
    }
  }
});

test('presets validate names and overrides and expose only public material state', () => {
  for (const name of ['Gold', 'toString', '__proto__', 'constructor', ['gold'], null])
    assert.throws(() => materialPreset(name), /preset/);
  for (const value of [null, false, 1, []])
    assert.throws(() => materialPreset('gold', value), /overrides/);
  assert.throws(() => materialPreset('gold', { roughness: 1.1 }), /roughness/);
  for (const doubleSided of ['false', 0, null]) {
    assert.throws(() => material({ ...white, doubleSided }), /doubleSided/);
    assert.throws(() => materialPreset('gold', { doubleSided }), /doubleSided/);
  }
  assert.equal(materialPreset('gold', { doubleSided: true }).doubleSided, true);
  assert.equal(materialPreset('gold').metalness, 1);
  assert.equal(materialPreset('ceramic').metalness, 0);
  assert.equal(materialPreset('brushedSteel').finish, 'brushed');
  assert.equal(materialPreset('glass').finish, 'glass');
  assert.equal(materialPreset('leather').finish, 'leather');
  assert.ok(materialPreset('mattePlastic').roughness > materialPreset('ceramic').roughness);
  const patch = { color: [.3,.4,.5], emissive: [1,2,3], albedo: {}, maps: {}, index: 8 };
  const copy = materialPreset('gold', patch);
  assert.strictEqual(copy.albedo, patch.albedo);
  assert.notStrictEqual(copy.color, patch.color);
  assert.notStrictEqual(copy.emissive, patch.emissive);
  assert.ok(!('index' in copy) && !('maps' in copy));
});

test('alpha.6 SGL resolves neutral defaults, omits them on write and retains custom gains', async () => {
  const bytes = await readFile(new URL('./fixtures/alpha.6.sgl', import.meta.url));
  const legacy = await decodeScene(bytes);
  const state = validateScene(legacy);
  const copy = snapshot(state);
  const alloy = copy.materials.alloy;
  assert.deepEqual(gains.map(k => alloy[k]), [1, 1, 1]);
  const sparse = structuredClone(copy);
  for (const key of gains) delete sparse.materials.alloy[key];
  assert.deepEqual(await encodeScene(copy), await encodeScene(sparse));
  assert.deepEqual(gains.map(k => alloy[k]), [1, 1, 1]);
  Object.assign(alloy, { reflection: 1.8, diffuse: 0, specular: .23 });
  assert.deepEqual(gains.map(k => state.materials.get('alloy')[k]), [1, 1, 1]);
  const saved = await decodeScene(await encodeScene(copy));
  assert.deepEqual(saved.materials.alloy, alloy);
  assert.deepEqual(snapshot(validateScene(saved)).materials.alloy, alloy);
});

// Construct the envelope independently so malformed input never reaches encodeScene.
function packet(paint) {
  const json = Buffer.from(JSON.stringify({ materials: { paint }, parts: [], blocks: [] }));
  const header = Buffer.from([83, 71, 76, 1, 0, 0, 0, 0]);
  header.writeUInt32LE(json.length + 4, 4);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(json.length);
  return Buffer.concat([header, gzipSync(Buffer.concat([size, json]))]);
}

test('SGL readers reject malformed multipliers even for unused materials', async () => {
  for (const key of gains) {
    for (const x of [null, false, -1, '1'])
      await assert.rejects(decodeScene(packet({ ...white, [key]: x })), new RegExp(key));
  }
});

test('GLB preserves PBR factors and warns about each unsupported light control', async () => {
  const scene = { materials: { paint: materialPreset('gold') }, parts: [{
    id: 'panel', material: 'paint', positions: new Float32Array([0,0,0, 1,0,0, 0,1,0]),
    normals: new Float32Array([0,0,1, 0,0,1, 0,0,1]), indices: new Uint16Array([0,1,2])
  }] };
  assert.deepEqual((await encodeGLB(scene)).warnings, []);
  for (const key of gains) {
    scene.materials.paint = materialPreset('gold', { [key]: 0 });
    const { bytes, warnings } = await encodeGLB(scene);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], new RegExp(key));
    const loaded = await decodeGLB(bytes);
    try {
      const m = material(loaded.scene.materials[loaded.scene.parts[0].material]);
      assert.equal(m[key], 1);
      assert.equal(m.metalness, 1);
      assert.equal(m.roughness, scene.materials.paint.roughness);
    } finally { loaded.dispose(); }
  }
});
