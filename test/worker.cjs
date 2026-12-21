const assert = require('node:assert/strict');
const { build } = require('esbuild');

// Blob module workers require a non-opaque origin on some engines. Supply an
// empty page entirely from Playwright. Firefox's offline mode blocks even
// fulfilled routes, so intercept every request and deny all network access.
async function testWorker(page) {
  const context = await page.context().browser().newContext({serviceWorkers:'block'});
  try {
    const host = await context.newPage();
    await context.route('**/*', r => {
      const url = r.request().url();
      if (url.startsWith('blob:')) return r.continue();
      if (url === 'http://localhost/') return r.fulfill({contentType:'text/html',
        body:'<!doctype html><title>Worker test</title>'});
      return r.abort();
    });
    await host.goto('http://localhost/');
    await exerciseWorker(host);
  } finally {
    await context.close();
  }
}

async function exerciseWorker(page) {
  const options = { bundle:true, write:false, target:'es2022' };
  const [host, worker] = await Promise.all([
    build({ ...options, format:'iife', define:{ 'import.meta.url':'undefined' },
      stdin: { contents:`
        import { loadModel } from './src/io.js';
        import { encodeScene } from './src/codec.js';
        window.hqWorkerTest = { loadModel, encodeScene };
      `, resolveDir:process.cwd() } }),
    build({ ...options, format:'esm', entryPoints:['src/decode.worker.js'] })
  ]);
  await page.addScriptTag({ content:host.outputFiles[0].text });
  const result = await page.evaluate(async code => {
    const { loadModel, encodeScene } = window.hqWorkerTest;
    const url = new URL(URL.createObjectURL(new Blob([code], {type:'application/javascript'})));
    const opts = { worker:url, signal:AbortSignal.timeout(10000) };
    const log = {};
    try {
      const input = new TextEncoder().encode('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
      const obj = await loadModel(input, opts);
      log.obj = obj.format;
      const part = obj.scene.parts[0];
      obj.scene.parts.push({ ...part, id:part.id + '-copy' });
      const packed = await encodeScene(obj.scene);
      obj.dispose();
      const container = new Uint8Array(packed.length + 12);
      container.set(packed, 7);
      const restored = await loadModel(container.subarray(7,-5), opts);
      const [a,b] = restored.scene.parts;
      log.shared = a.positions instanceof Float32Array && a.positions === b.positions &&
        a.indices === b.indices && a.indices.length === 3;
      log.intact = container.length === packed.length + 12 && container[7] === 83;
      restored.dispose();

      const png = document.createElement('canvas');
      png.width = png.height = 2;
      const gltf = {
        asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
        meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],
        accessors:[
          {bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]},
          {bufferView:1,componentType:5126,count:3,type:'VEC2'}
        ],
        bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:24}],
        images:[{uri:png.toDataURL()}], textures:[{source:0}],
        materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}},normalTexture:{index:0}}]
      };
      const floats = new Float32Array([0,0,0,1,0,0,0,1,0, 0,0,1,0,0,1]);
      const base64 = btoa(String.fromCharCode(...new Uint8Array(floats.buffer)));
      gltf.buffers = [{byteLength:60,uri:'data:application/octet-stream;base64,' + base64}];
      const data = new Blob([JSON.stringify(gltf)]);
      const text = await loadModel(data, opts);
      const [mat] = Object.values(text.scene.materials);
      log.image = text.format === 'gltf' && mat.albedo.width === 2 && mat.normalMap.width === 2;
      text.dispose();
      text.dispose();
      log.released = mat.albedo.width === 0 && mat.normalMap.width === 0;

      const controller = new AbortController();
      try {
        await loadModel(input, {worker:url,signal:controller.signal,onProgress:e => {
          if (e.stage === 'decode') queueMicrotask(() => controller.abort());
        }});
      } catch (error) { log.aborted = error.name; }
      try { await loadModel(input, { ...opts, format:'glb' }); }
      catch (error) { log.rejected = /decode.*glb/i.test(error.message); }
      return log;
    } finally {
      URL.revokeObjectURL(url.href);
      delete window.hqWorkerTest;
    }
  }, worker.outputFiles[0].text);
  assert.deepEqual(result, {obj:'obj',shared:true,intact:true,image:true,released:true,
    aborted:'AbortError',rejected:true});
  console.log('Worker mesh and bitmap transfer, disposal, cancellation and errors passed.');
}

module.exports = { testWorker };
