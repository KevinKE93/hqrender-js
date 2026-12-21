import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeScene } from '../src/codec.js';
import { loadModel } from '../src/io.js';

const obj = new TextEncoder().encode('\uFEFF\n# triangle\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
const scene = () => ({
  materials: { red:{ color:[1,0,0] } },
  parts: [{
    id:'part', material:'red', position:[4,6,5], rotation:[0,0,90], scale:2,
    positions:new Float32Array([0,0,0, 1,0,0, 0,3,0]),
    normals:new Float32Array([0,0,1, 0,0,1, 0,0,1]),
    indices:new Uint16Array([0,1,2])
  }]
});

function triangle(text = false) {
  const data = Buffer.alloc(36);
  data.writeFloatLE(1,12);
  data.writeFloatLE(1,28);
  const json = {
    asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],
    buffers:[{byteLength:36}], bufferViews:[{buffer:0,byteLength:36}]
  };
  if (text) {
    json.buffers[0].uri = 'data:application/octet-stream;base64,' + data.toString('base64');
    return Buffer.from(' \n' + JSON.stringify(json));
  }
  const encoded = Buffer.from(JSON.stringify(json)), n = Math.ceil(encoded.length/4)*4;
  const file = Buffer.alloc(n+28+data.length,32);
  [0x46546c67,2,file.length,n,0x4e4f534a].forEach((v,i) => file.writeUInt32LE(v,4*i));
  encoded.copy(file,20);
  file.writeUInt32LE(data.length,20+n);
  file.writeUInt32LE(0x004e4942,24+n);
  data.copy(file,28+n);
  return file;
}

test('frames borrowed scenes after transforms and never closes caller-owned images', async t => {
  const input = scene();
  const close = t.mock.fn();
  input.materials.red.albedo = {close};
  const model = await loadModel(input, {worker:true});
  assert.equal(model.scene, input);
  assert.equal(model.format, 'scene');
  assert.deepEqual(model.materialNames, {red:'red'});
  assert.deepEqual(model.bounds, {min:[-2,6,5], max:[4,8,5]});
  assert.deepEqual(model.camera.target, [1,7,5]);
  assert.ok(model.camera.distance * Math.tan(model.camera.fov*Math.PI/360) >= 3);
  model.dispose();
  model.dispose();
  assert.equal(close.mock.callCount(), 0);
  await assert.rejects(loadModel({ materials:{}, parts:[] }), /empty scene/);
  await assert.rejects(loadModel(input, {format:'glb'}), /Scene/);
});

test('sniffs formats by content, without relying on the extension or a host server', async () => {
  const packed = await encodeScene(scene());
  for (const [source, format] of [
    [new Blob([obj]), 'obj'],
    [new File([triangle()], 'mislabelled.obj'), 'glb'],
    [triangle(true), 'gltf'],
    [packed.buffer, 'sgl'],
    [new Uint8Array([0,...packed,1]).subarray(1,-1), 'sgl']
  ]) {
    const events = [];
    const model = await loadModel(source, { onProgress: e => events.push(e) });
    const bytes = source.size ?? source.byteLength;
    assert.equal(model.format, format);
    assert.equal(model.scene.parts.length, 1);
    if (format === 'sgl') assert.deepEqual(model.bounds, {min:[-2,6,5], max:[4,8,5]});
    assert.equal(events[0].stage, 'read');
    assert.deepEqual(events.slice(-2), [
      { stage:'decode', loaded:bytes, total:bytes },
      { stage:'ready', loaded:bytes, total:bytes }
    ]);
    model.dispose();
  }
});

test('reads URLs with progress, handles missing size headers and rejects HTTP failures', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(obj));
  const events = [];
  const result = await loadModel(new URL('https://example.invalid/asset'), { onProgress:e => events.push(e) });
  assert.equal(result.format, 'obj');
  assert.equal(events[0].total, undefined);
  assert.equal(events.at(-1).loaded, obj.length);
  fetch.mock.mockImplementation(async () => new Response('missing', {status:404}));
  await assert.rejects(loadModel('/missing'), /read.*HTTP 404/);
  fetch.mock.mockImplementation(async () => new Response(obj, {
    headers:{ 'content-length':'500', 'content-encoding':'gzip' }
  }));
  assert.equal((await loadModel('/compressed', {maxBytes:obj.length})).format, 'obj');
});

test('enforces budgets for blobs, arrays and understated or missing response lengths', async t => {
  for (const source of [obj, new Blob([obj])]) {
    await assert.rejects(loadModel(source, {maxBytes:obj.length-1}), /read.*maxBytes/);
  }
  let cancelled = 0;
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(c) { c.enqueue(obj); },
    cancel() { cancelled++; }
  }), { headers:{'content-length':'1'} }));
  await assert.rejects(loadModel('/understated', {maxBytes:8}), /read.*maxBytes/);
  assert.equal(cancelled, 1);
  mock.mock.mockImplementation(async () => new Response(obj, {headers:{'content-length':'9000'}}));
  await assert.rejects(loadModel('/oversize', {maxBytes:128}), /maxBytes/);
  mock.mock.mockImplementation(async () => new Response(obj));
  await assert.rejects(loadModel('/unknown', {maxBytes:1}), /maxBytes/);
});

test('propagates aborts before a request, while streaming, and at the decode boundary', async t => {
  let cancelled = false;
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(c) { c.enqueue(obj.subarray(0,4)); },
    cancel() { cancelled = true; }
  })));
  await assert.rejects(loadModel('/never', {signal:AbortSignal.abort()}), {name:'AbortError'});
  assert.equal(fetch.mock.callCount(), 0);
  const one = new AbortController();
  await assert.rejects(loadModel('/streaming', {
    signal:one.signal, onProgress: e => { if (e.loaded) one.abort(); }
  }), {name:'AbortError'});
  assert.equal(cancelled,true);
  const two = new AbortController(), reason = Error('superseded');
  await assert.rejects(loadModel(obj, {
    signal:two.signal, onProgress: e => { if (e.stage === 'decode') two.abort(reason); }
  }), error => error === reason);
});

test('retains decoder causes and rejects malformed input without reporting ready', async () => {
  const events = [];
  await assert.rejects(loadModel(obj, {format:'glb', onProgress:e => events.push(e.stage)}),
    e => /decode.*glb/i.test(e.message) && /GLB/.test(e.cause.message));
  assert.ok(!events.includes('ready'));
  await assert.rejects(loadModel(new Uint8Array(12)), /Unknown model format/);
  await assert.rejects(loadModel(obj, {maxBytes:-5}), /maxBytes/);
  await assert.rejects(loadModel(obj, {format:'bad'}), /format/);
  await assert.rejects(loadModel(obj, {worker:'url'}), /worker/);
});

test('reports a worker fallback and leaves the caller buffer usable', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', { value:undefined, configurable:true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'Worker', original);
    else delete globalThis.Worker;
  });
  const bytes = await encodeScene(scene());
  const copy = bytes.slice();
  const model = await loadModel(bytes, {worker:true});
  assert.match(model.warnings.join(' '), /worker unavailable/);
  assert.deepEqual(bytes, copy);
  await assert.rejects(loadModel(bytes, {worker:new URL('https://example.invalid/decoder')}), /Worker/);
});
