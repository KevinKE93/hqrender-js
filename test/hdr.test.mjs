import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeHDR } from '../src/hdr.js';
import { uploadEnvironment } from '../src/environment.js';

function file(resolution, pixels, hdr='#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n') {
  return Buffer.concat([Buffer.from(hdr+'\n'+resolution+'\n'),Buffer.from(pixels)]);
}

test('HDR accepts bounded views, RGBE exponents, CRLF and both signatures',() => {
  const input=file('-Y 1 +X 2\r',[128,64,32,132, 230,217,0,0],
    '#?RGBE\r\n# test\r\nFORMAT=32-bit_rle_rgbe\r\n\r');
  const storage=Buffer.concat([Buffer.alloc(5),input,Buffer.alloc(9)]);
  const bytes=storage.subarray(5,5+input.length);
  for (const x of [bytes,Uint8Array.from(bytes).buffer]) {
    const {width,height,data}=decodeHDR(x);
    assert.equal(width,2);
    assert.equal(height,1);
    assert.deepEqual(data,new Float32Array([8,4,2,0,0,0]));
  }
});

test('normalizes row-major and column-major orientations',() => {
  for (const vertical of [true,false]) for (const sx of ['+','-']) for (const sy of ['+','-']) {
    const dims=[sx+'X 4',sy+'Y 2'];
    if (!vertical) dims.reverse();
    const pixels=[];
    for (let i=0;i<8;i++) {
      const x=vertical ? i>>1 : i%4, y=vertical ? i%2 : i>>2;
      const id=(sx==='+' ? x : 3-x)+4*(sy==='-' ? y : 1-y);
      pixels.push(id,0,128,136);
    }
    const {data}=decodeHDR(file(dims.join(' '),pixels));
    assert.deepEqual([...data.filter((v,i)=>i%3===0)],[0,1,2,3,4,5,6,7]);
  }
});

test('decodes literal and repeated RLE packets at their length boundaries',() => {
  const row=[2,2,0,128,128,...Array.from({length:128},(_,i)=>i),
    255,128,129,200, 129,64,255,32, 255,129,129,130];
  const {data}=decodeHDR(file('-Y 64 +X 128',Array(64).fill(row).flat()));
  assert.deepEqual([...data.slice(0,3)],[0,1,.5]);
  assert.deepEqual([...data.slice(-3)],[127/64,200/64,.5]);
});

test('rejects malformed HDR before unsafe allocation or scanline access',() => {
  assert.throws(()=>decodeHDR('file.hdr'),/Uint8Array/);
  assert.throws(()=>decodeHDR(new Uint8Array(65537)),/header/);
  assert.throws(()=>decodeHDR(file('-Y 1 +X 2',[],'#?RGBE\nFORMAT=32-bit_rle_xyze\n')),/format/);
  assert.throws(()=>decodeHDR(file('-Y 1 +X 2',[],'#?RGBE\n')),/FORMAT/);
  assert.throws(()=>decodeHDR(file('-Y 1 -Y 2',[])),/resolution/);
  for (const dims of ['-Y 8 +X 7','-Y 2049 +X 4098','+Y 0 -X 0']) {
    assert.throws(()=>decodeHDR(file(dims,[])),/2:1/);
  }
  assert.throws(()=>decodeHDR(file('-Y 1 +X 2',[0,1])),/truncated/);
  assert.throws(()=>decodeHDR(file('-Y 1 +X 2',new Uint8Array(9))),/trailing/);
  assert.throws(()=>decodeHDR(file('-Y 2048 +X 4096',[])),/truncated/);
  const row=[2,2,0,8,136,128,136,0,136,0,136,129];
  const prefix=Array(4).fill(row).flat();
  assert.throws(()=>decodeHDR(file('-Y 4 +X 8',[2,2,0,7,...prefix])),/width/);
  for (const packet of [[0],[136],[137,0],[8,1],[1,2,136,0]]) {
    // A valid literal scanline gives the file enough bytes to check the
    // malformed final packet inside the decoder.
    const flat=Array(8).fill([128,0,0,129]).flat();
    assert.throws(()=>decodeHDR(file('-Y 4 +X 8',[...flat,...row,...row,2,2,0,8,...packet])),/packet/);
  }
});

function context(error=0) {
  return {
    MAX_TEXTURE_SIZE:1, TEXTURE_BINDING_2D:2, NO_ERROR:0, levels:[], bound:'previous',
    getParameter(id){ return id===1 ? 4096 : this.bound; },
    createTexture(){ return 'new'; },
    bindTexture(target,tex){ this.bound=tex; },
    texParameteri(){}, texStorage2D(){},
    texSubImage2D(target,mip,x,y,w,h,format,type,data) {
      assert.equal(data.length,w*h*3);
      this.levels.push(data);
    },
    getError(){ return error; },
    deleteTexture(tex){ this.deleted=tex; }
  };
}

test('environment upload preserves constant linear radiance and weights the equator',() => {
  for (const width of [2,4,18,32,74,128]) {
    const gl=context(), height=width/2;
    const data=new Float32Array(3*width*height).fill(4.5);
    assert.equal(uploadEnvironment(gl,{width,height,data}),'new');
    assert.equal(gl.bound,'previous');
    assert(gl.levels.length>=2);
    assert(gl.levels.every(mip=>mip.every(v=>Math.abs(v-4.5)<1e-5)));
  }
  const gl=context(), data=new Float32Array(3*32*16);
  data.fill(1,0,3*32);
  uploadEnvironment(gl,{width:32,height:16,data});
  assert(gl.levels[1][0]>.24 && gl.levels[1][0]<.26);
  assert(gl.levels.at(-1)[0]>gl.levels.at(-1).at(-1));
});

test('environment validation and failed upload preserve the input and previous binding',() => {
  const gl=context(1282);
  const map={width:2,height:1,data:new Float32Array([1e5,1,1,1,1,1])};
  assert.throws(()=>uploadEnvironment(gl,map),/WebGL 1282/);
  assert.equal(gl.deleted,'new');
  assert.equal(gl.bound,'previous');
  assert.equal(map.data[0],1e5);
  assert.equal(gl.levels[0][0],65504);
  assert.throws(()=>uploadEnvironment(gl,{...map,width:4}),/dimensions/);
  assert.throws(()=>uploadEnvironment(gl,{...map,data:new Uint8Array(6)}),/Float32Array/);
  for (const value of [NaN,Infinity,-1]) {
    map.data[0]=value;
    assert.throws(()=>uploadEnvironment(gl,map),/radiance/);
  }
});
