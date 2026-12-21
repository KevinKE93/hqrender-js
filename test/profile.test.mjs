import test from 'node:test';
import assert from 'node:assert/strict';
import { viewerProfile } from 'hqrender-js/viewer';

test('viewer budgets include separate, bounded interaction settings', () => {
  for (const [name,maxPixels,samples,occlusion,moving] of [
    ['compact',900_000,0,false,450_000],
    ['balanced',2_100_000,2,true,1_000_000],
    ['high',8_400_000,4,true,1_500_000]
  ]) {
    assert.deepEqual(viewerProfile(name),{
      maxPixels,samples,occlusion,shadowMapSize:0,
      interactionQuality:{maxPixels:moving,samples:0,occlusion:false,settleMs:150}
    });
  }
});

test('auto requires strong hints for high and honors low budgets first', () => {
  const strong = {deviceMemory:8,hardwareConcurrency:8,coarsePointer:false};
  const choose = hints => viewerProfile('auto',hints);
  assert.deepEqual(viewerProfile(),viewerProfile('balanced'));
  assert.deepEqual(choose(strong),viewerProfile('high'));
  for (const hints of [{}, {deviceMemory:8}, {hardwareConcurrency:16}, {coarsePointer:true},
    {deviceMemory:8,hardwareConcurrency:12}, {...strong,coarsePointer:true}, {...strong,hardwareConcurrency:6}])
    assert.deepEqual(choose(hints),viewerProfile('balanced'));
  for (const hints of [{deviceMemory:.5},{hardwareConcurrency:2},{...strong,deviceMemory:4},
    {...strong,hardwareConcurrency:4}]) assert.deepEqual(choose(hints),viewerProfile('compact'));
});

test('named profiles ignore device hints and return independent editable options', () => {
  const a = viewerProfile('high',{get deviceMemory(){ throw Error('Unexpected read'); }});
  a.interactionQuality.maxPixels = 100;
  a.maxPixels = 300;
  const b = viewerProfile('high');
  assert.equal(b.maxPixels,8_400_000);
  assert.equal(b.interactionQuality.maxPixels,1_500_000);
  assert.equal({...b,samples:0}.maxPixels,b.maxPixels);
});

test('invalid names and manual hints fail before a renderer is created', () => {
  for (const invalid of ['ultra','constructor','__proto__',null,1,{}])
    assert.throws(()=>viewerProfile(invalid),/viewer profile/);
  for (const invalid of [null,[],false,{deviceMemory:NaN},{deviceMemory:'4'},{deviceMemory:Infinity},
    {deviceMemory:0},{hardwareConcurrency:0},{hardwareConcurrency:2.5},{coarsePointer:1}])
    assert.throws(()=>viewerProfile('auto',invalid));
});
