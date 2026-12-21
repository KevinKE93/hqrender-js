import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStudio } from '@kevinke93/hqrender-js';
import { camera, validateScene, transform, material, snapshot } from '../src/state.js';
import { createLens } from '../examples/lens.js';

test('import is DOM-free and a missing context gives a useful error', () => {
  assert.throws(() => createStudio({ getContext: () => null }), /WebGL 2/);
});

test('each camera basis is orthonormal and looks at its target', () => {
  for (const [yaw,pitch,roll] of [[90,0,0],[0,90,160],[-130,-70,55],[34,16,-13]]) {
    const c = camera({ yaw, pitch, roll, target: [-2,3,1], distance: 55, fov: 24 });
    const m = c.matrix;
    for (let i=0; i<3; i++) {
      for (let j=0; j<3; j++) {
        const dot = m[i]*m[j]+m[i+3]*m[j+3]+m[i+6]*m[j+6];
        assert.ok(Math.abs(dot - Number(i===j)) < 1e-6);
      }
      const projection = c.target.reduce((p,x,k) => p+(x-c.eye[k])*m[i+3*k], 0);
      assert.ok(Math.abs(projection - (i===2 ? 55 : 0)) < 1e-5);
    }
  }
});

test('typed geometry and transforms, including invalid input', () => {
  const part = { id: 'p', material: 'm', positions: new Float32Array([0,0,0, 1,0,0, 0,1,0]),
    normals: new Float32Array([0,0,1, 0,0,1, 0,0,1]), indices: new Uint16Array([0,1,2]) };
  const input = { materials: { m: { color: [1,1,1] } }, parts: [part] };
  const p = validateScene(input).parts.get('p');
  transform(p, { rotation: [0,0,90], position: [1,2,3] });
  assert.ok(Math.abs(p.matrix[1]-1)<1e-6 && Math.abs(p.matrix[0])<1e-6);
  assert.throws(() => transform(p, { position: [4,5,6], scale: 0 }), /scale/);
  assert.deepEqual(p.position,[1,2,3]);
  assert.throws(() => validateScene({ ...input, parts: [part,part] }), /duplicate/);
  part.indices[1] = 3;
  assert.throws(() => validateScene(input), /Index/);
  part.positions[1] = NaN;
  assert.throws(() => validateScene(input), /finite/);
});

test('sample controls cover every part, including intermediate poses', () => {
  const model = createLens();
  const { parts } = validateScene(model.scene);
  assert.equal(parts.size,49);
  for (const progress of [0, 0.25, 0.5, 1]) {
    const pose = model.pose(progress);
    assert.equal(Object.keys(pose).length,parts.size);
    for (const [name,t] of Object.entries(pose)) transform(parts.get(name),t);
    assert.ok(camera(model.camera(progress)).distance > 0);
  }
});

test('material factors and public scene snapshots preserve ownership', () => {
  const model = createLens();
  const source = model.scene.parts[0], mat = model.scene.materials[source.material];
  const bitmap = {};
  Object.assign(mat, { normalMap:bitmap, emissive:[1.2,.3,.4] });
  const state=validateScene(model.scene);
  const p=state.parts.get(source.id);
  const rotation=[22,18,0];
  transform(p,{rotation,position:[2,3,4],visible:false,scale:.75});
  rotation[0]=90;
  const copy=snapshot(state), part=copy.parts[0], m=copy.materials[source.material];
  assert.deepEqual(part.rotation,[22,18,0]);
  assert.equal(part.scale,.75);
  assert.equal(part.visible,false);
  assert.equal(m.occlusionStrength,1);
  assert.equal(m.normalScale,1);
  assert.equal(m.normalMap,bitmap);
  assert.equal(part.positions,source.positions);
  assert.equal(part.indices,source.indices);
  assert.equal('matrix' in part,false);
  assert.equal('index' in m,false);
  m.emissive[0]=0;
  part.position[0]=100;
  part.rotation[0]=45;
  assert.equal(state.materials.get(source.material).emissive[0],1.2);
  assert.equal(p.position[0],2);
  assert.equal(p.rotation[0],22);
  for (const invalid of [
    {normalScale:Infinity}, {occlusionStrength:1.01}, {occlusionStrength:-.1},
    {emissive:[0,0]}, {emissive:[0,-1,0]}, {emissive:[NaN,0,0]}
  ]) assert.throws(() => material({...mat,...invalid}), /Invalid|3-vector/);
});
