import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { reduceFrame, compareDetail } from '../benchmarks/quality.mjs';

test('a box average preserves pixel boundaries and rounds to byte values',()=>{
  const src=Uint8ClampedArray.from([0,1,2,255, 1,1,3,255, 8,8,8,255, 8,8,8,255,
    2,1,4,255, 3,1,5,255, 4,4,4,255, 4,4,4,255]);
  assert.deepEqual(Array.from(reduceFrame(src,2,1,2)),[2,1,4,255,6,6,6,255]);
  assert.deepEqual(reduceFrame(src,4,2,1),src);
  assert.throws(()=>reduceFrame(src,2,2,2),/size/);
});

test('detail comparison uses the reference edges and excludes the background',()=>{
  const native=new Uint8ClampedArray(800*600*4).fill(49);
  const ref=native.slice();
  for(let i=400;i<800*600;i+=800) {
    native.fill(149,i*4,(i+400)*4);
    ref.fill(149,i*4,(i+400)*4);
  }
  for(let i=0;i<native.length;i++) native[i]+=5;
  native.fill(255,0,800*50*4);
  const metrics=compareDetail([native,ref,ref]);
  assert.equal(metrics.face.native.mean,5);
  assert.equal(metrics.inscriptionBand.native.p95,5);
  assert.equal(metrics.edges.count,960);
  assert.equal(metrics.edges.double.mean,0);
  assert.equal(metrics.glass.white,0);
  assert.throws(()=>compareDetail([ref,ref,ref.fill(80)]),/No reference edges/);
});
