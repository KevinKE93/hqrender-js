import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { strict as assert } from 'node:assert';
import { createLens } from '../examples/lens.js';
import { encodeScene, decodeScene } from '../src/codec.js';

for (const file of ['index','codec','glb','hdr','formats','io','decode.worker','capture','export','viewer'].map(n=>'src/'+n+'.js')) {
  const result = await build({ entryPoints:[file], write:false, bundle:true, format:'esm', minify:true });
  const bytes = result.outputFiles[0].contents;
  console.log(file, { minified: bytes.length, gzip: gzipSync(bytes, { level:9 }).length });
}

const { scene } = createLens();
const raw = [...new Set(scene.parts.flatMap(p => [p.positions,p.normals,p.indices,p.texcoords].filter(Boolean)))]
  .reduce((n,a) => n+a.byteLength,0);
let start = performance.now();
const bytes = await encodeScene(scene);
const encodeMs = performance.now()-start;
const times = [];
let copy;
for (let i=0;i<12;i++) {
  start = performance.now();
  copy = await decodeScene(bytes);
  times.push(performance.now()-start);
}
const coldMs = times.shift();
let position = 0, normal = 0, triangles = 0;
for (let i=0; i<scene.parts.length; i++) {
  const p=scene.parts[i], q=copy.parts[i];
  assert.equal(p.id,q.id);
  assert.deepEqual(p.indices,q.indices);
  triangles += p.indices.length / 3;
  for(let j=0; j<p.positions.length; j++) {
    position = Math.max(position, Math.abs(q.positions[j]-p.positions[j]));
    normal = Math.max(normal, Math.abs(q.normals[j]-p.normals[j]));
  }
}
console.log({ triangles, raw, encoded: bytes.length, ratio: raw/bytes.length,
  maxPositionError: position, maxNormalError: normal, encodeMs, coldMs,
  warmMedianMs: times.sort((a,b)=>a-b)[5] });
assert(raw/bytes.length >= 4 && position < .001 && normal < .004);
