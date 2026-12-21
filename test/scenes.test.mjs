import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeScene, decodeScene } from '@kevinke93/loupe-renderer/codec';
import { camera, validateScene, transform } from '../src/state.js';
import { createDie } from '../examples/die.js';
import { createSculpture } from '../examples/sculpture.js';

for (const create of [createDie, createSculpture]) {
  test(create.name + ' survives packing and host animation', async () => {
    const model = create();
    const packed = await encodeScene(model.scene);
    const result = await decodeScene(packed);
    const { parts } = validateScene(result);
    assert.equal(parts.size, model.scene.parts.length);
    result.parts.forEach((part,i) => assert.deepEqual(part.indices, model.scene.parts[i].indices));
    for (let i = 0; i <= 100; i++) {
      const p = i / 100;
      for (const [id,t] of Object.entries(model.pose(p, i))) transform(parts.get(id),t);
      assert.ok(camera(model.camera(p)).distance > 0);
    }
  });
}
