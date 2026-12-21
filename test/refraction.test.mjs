import test from 'node:test';
import assert from 'node:assert/strict';
import { lighting, material, materialPreset, snapshot, validateScene } from '../src/state.js';
import { encodeScene, decodeScene } from '../src/codec.js';
import { encodeGLB } from '../src/export.js';

const glass = { color: [1,1,1], finish: 'glass' };
const light = { exposure: 1, rotation: 0, environmentIntensity: 1, shadowStrength: .78,
  key: 1, fill: 1, rim: 1, tint: [1,1,1], background: 'transparent' };

test('refraction is opt-in and presets, patches and snapshots own their lens settings', () => {
  assert.equal(material(glass).refraction, null);
  const input = { backZ: .01753 };
  const preset = materialPreset('glass', { refraction: input, reflection: .5 });
  input.backZ = 9;
  assert.deepEqual(preset.refraction, { backZ: .01753, ior: 1.52, thicknessScale: 1,
    transmission: .98, reflection: 1, dispersion: 0 });
  assert.equal(preset.reflection, .5);
  const state = validateScene({ materials: { lens: preset }, parts: [] });
  const m = state.materials.get('lens');
  preset.refraction.ior = 2;
  const copy = snapshot(state).materials.lens;
  copy.refraction.ior = 1;
  assert.equal(m.refraction.ior, 1.52);
  const next = material({ ...m, roughness: .1 });
  assert.deepEqual(next.refraction, m.refraction);
  assert.notStrictEqual(next.refraction, m.refraction);
  assert.equal(material({ ...m, refraction: null }).refraction, null);
  assert.equal(material({ ...m, refraction: { backZ: 0, ior: 1 } }).refraction.ior, 1);
  assert.equal(material({ ...m, refraction: { backZ: 0, thicknessScale: 0 } }).refraction.thicknessScale, 0);
});

test('lens and clearcoat ranges agree across materials and SGL writers', async () => {
  for (const [key, min, max] of [['ior', 1, 3], ['thicknessScale', 0, 10], ['transmission', 0, 1],
    ['reflection', 0, 4], ['dispersion', 0, .2]]) {
    for (const value of [min, max])
      assert.equal(material({ ...glass, refraction: { backZ: -1, [key]: value } }).refraction[key], value);
    for (const value of [min-.001, max+.001, NaN, '1']) {
      const m = { ...glass, refraction: { backZ: 0, [key]: value } };
      assert.throws(() => material(m), RangeError);
      await assert.rejects(encodeScene({ materials: { m }, parts: [] }), new RegExp(key));
    }
  }
  for (const refraction of [false, [], {}, { backZ: NaN }, { backZ: Infinity }]) {
    const m = { ...glass, refraction };
    assert.throws(() => material(m), /refraction/);
    await assert.rejects(encodeScene({ materials: { m }, parts: [] }), /refraction/);
  }
  for (const key of ['clearcoat', 'clearcoatRoughness']) {
    for (const value of [0, 1]) assert.equal(material({ ...glass, [key]: value })[key], value);
    for (const value of [-.01, 1.01, NaN, null, false]) {
      const m = { ...glass, [key]: value };
      assert.throws(() => material(m), new RegExp(key));
      await assert.rejects(encodeScene({ materials: { m }, parts: [] }), new RegExp(key));
    }
  }
});

test('light settings keep classic defaults and copy the shadow focus on every update', () => {
  const original = lighting(light);
  assert.equal(original.reflectionCompression, 0);
  assert.equal(original.toneMapping, 'classic');
  assert.equal(original.shadowFocus, null);
  const focus = { center: [1,2,-3], radius: .01 };
  const next = lighting({ ...original, shadowFocus: focus, toneMapping: 'filmic', reflectionCompression: 1 });
  focus.center[0] = 9;
  focus.radius = 2;
  assert.deepEqual(next.shadowFocus, { center: [1,2,-3], radius: .01 });
  assert.equal(next.toneMapping, 'filmic');
  assert.equal(next.reflectionCompression, 1);
  assert.notStrictEqual(lighting(next).shadowFocus.center, next.shadowFocus.center);
  assert.equal(lighting({ ...next, shadowFocus: null }).shadowFocus, null);
  for (const radius of [0, -1, Infinity, NaN, '1', null])
    assert.throws(() => lighting({ ...light, shadowFocus: { ...focus, radius } }), /shadowFocus.radius/);
  for (const center of [[], [NaN,0,1], [0,1,Infinity]])
    assert.throws(() => lighting({ ...light, shadowFocus: { ...focus, center } }), /shadowFocus.center/);
  for (const reflectionCompression of [-.01, 1.01, NaN, null, false])
    assert.throws(() => lighting({ ...light, reflectionCompression }), /reflectionCompression/);
  for (const toneMapping of ['unknown', 'Filmic', false, null])
    assert.throws(() => lighting({ ...light, toneMapping }), /toneMapping/);
});

test('ground reflections own a finite plane and a positive fade distance', () => {
  assert.equal(lighting(light).groundReflection, null);
  const groundReflection = { planeY: -1 };
  const next = lighting({ ...light, groundReflection });
  groundReflection.planeY = 2;
  assert.deepEqual(next.groundReflection, { planeY: -1, strength: .4, maxDistance: 20 });
  assert.notStrictEqual(lighting(next).groundReflection, next.groundReflection);
  assert.equal(lighting({ ...next, groundReflection: null }).groundReflection, null);
  for (const strength of [0, 1]) {
    const g = { planeY: 0, strength, maxDistance: .003 };
    assert.deepEqual(lighting({ ...light, groundReflection: g }).groundReflection, g);
  }
  for (const patch of [{ planeY: NaN }, { planeY: undefined }, { strength: 1.1 }, { strength: -.1 },
    { maxDistance: 0 }, { maxDistance: Infinity }, { maxDistance: null }])
    assert.throws(() => lighting({ ...light, groundReflection: { planeY: 0, ...patch } }), /groundReflection/);
});

test('SGL preserves lens and clearcoat settings without expanding legacy defaults', async () => {
  const plain = { materials: { glass }, parts: [] };
  const defaults = { ...glass, clearcoat: 0, clearcoatRoughness: .15, refraction: null };
  assert.equal(material(glass).clearcoat, 0);
  assert.equal(material(glass).clearcoatRoughness, .15);
  assert.deepEqual(await encodeScene(plain), await encodeScene({ materials: { glass: defaults }, parts: [] }));
  const scene = { materials: {
    lens: { ...glass, refraction: { backZ: .125, ior: 1.62, thicknessScale: .6, transmission: .9,
      reflection: 2, dispersion: .18 } },
    paint: { color: [.3,.1,.2], clearcoat: .8, clearcoatRoughness: .27 },
    matte: { color: [.4,.2,.5], clearcoatRoughness: 0 }
  }, parts: [] };
  const saved = await decodeScene(await encodeScene(scene));
  assert.deepEqual(saved, scene);
  const copy = snapshot(validateScene(saved));
  assert.equal(copy.materials.paint.clearcoat, .8);
  assert.equal(copy.materials.paint.clearcoatRoughness, .27);
  assert.equal(copy.materials.matte.clearcoatRoughness, 0);
  assert.deepEqual(snapshot(validateScene(await decodeScene(await encodeScene(copy)))), copy);
});

test('GLB explicitly reports omitted optical settings for exported materials', async () => {
  const part = { id: 'panel', material: 'paint', positions: new Float32Array([0,0,0, 1,0,0, 0,1,0]),
    normals: new Float32Array([0,0,1, 0,0,1, 0,0,1]), indices: new Uint16Array([0,1,2]) };
  const materials = { paint: materialPreset('gold', { clearcoat: .7 }),
    lens: materialPreset('glass', { refraction: { backZ: -.1 } }) };
  const parts = [part, { ...part, id: 'glass', material: 'lens', visible: false }];
  const hidden = await encodeGLB({ materials, parts });
  assert.equal(hidden.warnings.length, 1);
  assert.match(hidden.warnings[0], /clearcoat/);
  const full = await encodeGLB({ materials, parts }, { includeHidden: true });
  assert.ok(full.warnings.some(w => /refraction/.test(w)));
  materials.paint = materialPreset('gold', { clearcoatRoughness: .32 });
  const rough = await encodeGLB({ materials, parts });
  assert.match(rough.warnings[0], /clearcoatRoughness/);
});
