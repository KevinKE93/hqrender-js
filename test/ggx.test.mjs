import test from 'node:test';
import assert from 'node:assert/strict';
import { createGGXFilter } from '../src/ggx.js';
import { uploadEnvironment } from '../src/environment.js';

function upload(width,data,ggx) {
  const height=width/2, levels=[];
  const gl={
    getParameter(){return 4096;}, createTexture(){return {};},
    bindTexture(){}, texParameteri(){}, getError(){}, deleteTexture(){},
    texStorage2D(target,n){ this.count=n; },
    texSubImage2D(target,mip,x,y,w,h,format,type,pixels) {
      assert.equal(w,width>>mip);
      assert.equal(h,Math.max(1,height>>mip));
      assert.equal(pixels.length,w*h*3);
      levels.push(pixels);
    }
  };
  uploadEnvironment(gl,{width,height,data},ggx);
  assert.equal(levels.length,gl.count);
  return levels;
}

test('GGX preserves constant linear HDR through small and odd mip levels',()=>{
  for (const w of [2,4,6,14,30,32,74,158,256]) {
    const data=new Float32Array(w*w/2*3);
    for (let i=0; i<data.length; i+=3) { data[i+1]=.3; data[i+2]=18; }
    const levels=upload(w,data,true);
    assert.equal(levels[0],data);
    assert.equal(levels.length,w===2 ? 2 : Math.max(3,Math.floor(Math.log2(w))-2));
    for (const level of levels) assert.ok(level.every((v,i)=>Math.abs(v-data[i])<.0001));
  }
});

test('GGX broadens a highlight across the seam and respects polar symmetry',()=>{
  const w=128, h=64, data=new Float32Array(w*h*3);
  for (const y of [0,h-1,31,32]) for (const x of [0,w-1]) data[3*(y*w+x)]=1000;
  const sample=createGGXFilter(data,w,h);
  const smooth=sample(w,h,.25), rough=sample(w,h,.7);
  const i=3*31*w;
  assert.ok(smooth[i]>rough[i]);
  assert.ok(rough[i+48]>smooth[i+48]);
  assert.ok(smooth[0]>0 && smooth[0]<smooth[i]);
  for (const level of [smooth,rough]) for (let y=0; y<h; y++) {
    const left=3*y*w, right=left+3*(w-1), mirror=3*(h-1-y)*w;
    assert.ok(Math.abs(level[left]-level[right])<.001);
    assert.ok(Math.abs(level[left]-level[mirror])<.001);
  }
});

test('a one-pixel HDR light survives GGX filtering on an odd source grid',()=>{
  const w=150,h=75, data=new Float32Array(w*h*3);
  const row=37;
  data[3*(row*w+w-1)]=50000;
  const sample=createGGXFilter(data,w,h);
  const rough=sample(w,h,1);
  // A cosine lobe integrates to pi. The equatorial texel spans this
  // fraction of that area, including its fractional odd-grid coverage.
  const peak=50000*4*Math.sin(Math.PI/(2*h))/w;
  assert.ok(Math.abs(rough[3*(row*w+w-1)]/peak-1)<.04);
  assert.ok(Math.abs(rough[3*row*w]/peak-1)<.04);
  assert.equal(rough[3*(row*w+75)],0);
});

test('GGX is opt-in, preserving the unfiltered panorama and classic path',()=>{
  const w=64, data=new Float32Array(w*w/2*3);
  data[0]=123;
  const classic=upload(w,data), ggx=upload(w,data,true);
  assert.deepEqual(upload(w,data,false),classic);
  assert.deepEqual(ggx[0],classic[0]);
  assert.notDeepEqual(ggx[1],classic[1]);
  assert.ok(ggx.at(-1)[0]>0);
  assert.equal(data[0],123);
});
