import test from 'node:test';
import assert from 'node:assert/strict';
import validator from 'gltf-validator';
import { encodeGLB } from '../src/export.js';
import { encodeScene, decodeScene } from '../src/codec.js';
import { decodeGLB } from '../src/glb.js';
import { validateScene } from '../src/state.js';
import { createLens } from '../examples/lens.js';

function fixture() {
  const part = {
    id:'housing', material:'paint',
    positions:new Float32Array([0,0,0, 15,0,0, 0,10,0]),
    normals:new Float32Array([0,0,1, 0,0,1, 0,0,1.01]),
    indices:new Uint16Array([0,1,2]),
    position:[-20,55,15], rotation:[29,-55,80], scale:.4
  };
  return {
    materials:{paint:{color:[.1,.2,.3], roughness:.66, metalness:.5, doubleSided:true}},
    parts:[part, {...part,id:'hidden',visible:false}]
  };
}

async function validate(bytes) {
  const result = await validator.validateBytes(bytes, {uri:'scene.glb',maxIssues:12});
  assert.equal(result.issues.numErrors,0,JSON.stringify(result.issues.messages));
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12,true);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+n)));
}

test('GLB preserves current transformed vertices in metres and material factors',async () => {
  const scene = fixture();
  const {bytes, warnings} = await encodeGLB(scene,{metersPerUnit:.001});
  assert.deepEqual(warnings,[]);
  const doc = await validate(bytes);
  assert.equal(doc.nodes.length,1);
  assert.equal(doc.nodes[0].name,'housing');
  const copy = await decodeGLB(bytes);
  const part = copy.scene.parts[0], src = validateScene(scene).parts.get('housing');
  for (let i=0; i<9; i++) {
    const row = i%3, offset = i-row;
    let coord = src.position[row];
    for (let k=0;k<3;k++) coord += src.matrix[k*3+row]*src.scale*src.positions[offset+k];
    assert.ok(Math.abs(part.positions[i]-coord*.001)<1e-7);
  }
  const mat = copy.scene.materials[part.material];
  assert.deepEqual(mat.color,[.1,.2,.3]);
  assert.equal(mat.roughness,.66);
  assert.equal(mat.doubleSided,true);
  assert.equal(copy.materialNames[part.material],'paint');
  assert.equal(scene.parts[0].positions[3],15);
  copy.dispose();
});

test('instances share binary accessors and lossy material choices produce warnings',async () => {
  const scene = fixture();
  Object.assign(scene.materials.paint,{finish:'glass',emissive:[2,0,0],albedo:{}});
  const {bytes,warnings} = await encodeGLB(scene,{textures:'omit',includeHidden:true});
  const doc = await validate(bytes);
  assert.equal(doc.nodes.length,2);
  assert.equal(doc.accessors.length,3);
  assert.equal(doc.materials.length,1);
  assert.equal(doc.materials[0].alphaMode,'BLEND');
  assert.equal(warnings.length,3);
  scene.parts[0].visible = false;
  await assert.rejects(encodeGLB(scene),/visible/);
  await assert.rejects(encodeGLB(scene,{metersPerUnit:0}),/metersPerUnit/);
  await assert.rejects(encodeGLB(scene,{textures:'external'}),/textures/);
});

test('SGL retains emission and map strengths without coercing invalid values',async () => {
  const scene = fixture();
  scene.parts[0].normals[8] = 1;
  const paint = scene.materials.paint;
  Object.assign(paint,{emissive:[2,0,.3],normalScale:.5,occlusionStrength:.4});
  const copy = await decodeScene(await encodeScene(scene));
  assert.deepEqual(copy.materials.paint,paint);
  for (const patch of [{emissive:[-1,0,1]},{normalScale:NaN},{occlusionStrength:1.2}])
    await assert.rejects(encodeScene({...scene, materials:{paint:{...paint,...patch}}}),/material/);
});

test('all lens parts can be exchanged with a glTF consumer',async () => {
  const {scene} = createLens();
  const {bytes} = await encodeGLB(scene,{metersPerUnit:.001,includeHidden:true});
  const doc = await validate(bytes);
  assert.equal(doc.nodes.length,scene.parts.length);
  const copy = await decodeGLB(bytes);
  assert.equal(copy.scene.parts.length,scene.parts.length);
  copy.dispose();
});
