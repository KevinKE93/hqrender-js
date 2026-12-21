import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { decodeScene, encodeScene } from 'hqrender-js/codec';
import { loadModel } from 'hqrender-js/io';

test('documented ESM exports are available without a browser', async () => {
  // Pin the minimum surface. A minor release can add exports.
  const entries = {
    'hqrender-js': ['createStudio', 'materialPreset'],
    'hqrender-js/viewer': ['createViewer','viewerProfile'],
    'hqrender-js/io': ['loadModel'],
    'hqrender-js/glb': ['decodeGLB'],
    'hqrender-js/formats': ['decodeGLTF', 'decodeOBJ'],
    'hqrender-js/hdr': ['decodeHDR'],
    'hqrender-js/codec': ['encodeScene', 'decodeScene'],
    'hqrender-js/capture': ['captureCanvas', 'captureImage', 'capturePixels'],
    'hqrender-js/export': ['encodeGLB']
  };
  for (const [specifier,names] of Object.entries(entries)) {
    const api=await import(specifier);
    for (const name of names) assert.equal(typeof api[name],'function',specifier+' should export '+name);
  }
  // Check the worker target without evaluating worker-only globals in Node.
  const worker = new URL(import.meta.resolve('hqrender-js/decode.worker.js'));
  assert.ok((await stat(worker)).isFile());
});

test('material presets return independent editable materials and accept overrides', async () => {
  const { materialPreset } = await import('hqrender-js');
  for (const name of ['gold','brushedSteel','ceramic','leather','glass','mattePlastic']) {
    const first = materialPreset(name);
    const second = materialPreset(name);
    assert.notStrictEqual(first,second);
    assert.notStrictEqual(first.color,second.color);
    assert.deepEqual(first,second);
    const patch = {roughness:.17, diffuse:.2, specular:.6, reflection:0};
    const custom = materialPreset(name,patch);
    for (const [key,value] of Object.entries(patch)) assert.equal(custom[key],value);
    assert.deepEqual(materialPreset(name),second);
  }
});

// test/fixtures/alpha.6.sgl was written once by encodeScene(originalScene())
// from src/codec.js at c53b868 (v0.1.0-alpha.6). Never regenerate it in the
// test. A change shared by today's encoder and decoder must not hide a break.
function originalScene() {
  const first = {
    id:'panel', material:'alloy',
    positions:new Float32Array([-1,-1,3, 2,-1,3, 2,2,3, -1,1.5,3]),
    normals:new Float32Array([0,0,1, 0,0,1, 0,.6,.8, -.6,.8,0]),
    texcoords:new Float32Array([0,-0, 1,0, 1.25,1, -.5,1]),
    indices:new Uint16Array([0,1,2, 0,2,3])
  };
  return {
    materials:{alloy:{color:[.4,.25,.08], metalness:.85, roughness:.3, finish:'brushed',
      emissive:[1.25,0,.125], doubleSided:true, normalScale:.8, occlusionStrength:.75}},
    parts:[first, {...first, id:'panel-\u03b1', indices:new Uint32Array([2,1,0]),
      position:[3,1,-2], rotation:[0,0,90], scale:1.5, visible:false}]
  };
}

function checkScene(scene) {
  const original=originalScene();
  for (const [key,value] of Object.entries(original.materials.alloy))
    assert.deepEqual(scene.materials.alloy[key],value);
  assert.equal(scene.parts.length,2);
  const [panel,copy]=scene.parts;
  for (const key of ['positions','normals','texcoords']) {
    assert.ok(panel[key] instanceof Float32Array);
    assert.strictEqual(panel[key],copy[key]);
  }
  for (const [i,part] of scene.parts.entries()) {
    for (const [key,value] of Object.entries(original.parts[i])) {
      if (key!=='positions' && key!=='normals') assert.deepEqual(part[key],value);
    }
  }
  // Check a constant position axis, a point between quantization steps and
  // signed normal components. Allow one float32 rounding step at this scale.
  for (const [key,tolerance] of [['positions',1.5/65535+3e-7],['normals',.5/127+1e-7]]) {
    const source=original.parts[0][key];
    assert.equal(panel[key].length,source.length);
    for (let i=0;i<source.length;i++)
      assert.ok(Math.abs(panel[key][i]-source[i])<=tolerance,key+' at '+i);
  }
}

test('the SGL 1 reader and automatic loader open a frozen alpha.6 file', async () => {
  const bytes=await readFile(new URL('./fixtures/alpha.6.sgl',import.meta.url));
  checkScene(await decodeScene(bytes));
  const model=await loadModel(bytes);
  try {
    assert.equal(model.format,'sgl');
    checkScene(model.scene);
    // Include the hidden instance with its scale, quarter turn and translation.
    assert.deepEqual(model.bounds,{min:[-1,-1,2.5], max:[4.5,4,3]});
  } finally { model.dispose(); }
});

test('the default writer uses SGL 1 and unknown versions fail closed', async () => {
  const bytes=await encodeScene(originalScene());
  assert.deepEqual([...bytes.subarray(0,4)],[83,71,76,1]);
  checkScene(await decodeScene(bytes));
  bytes[3]=255;
  await assert.rejects(decodeScene(bytes),/version/i);
  await assert.rejects(loadModel(bytes),/version/i);
});
