import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStudio } from '@kevinke93/loupe-renderer';
import { camera, validateScene, transform } from '../src/state.js';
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
