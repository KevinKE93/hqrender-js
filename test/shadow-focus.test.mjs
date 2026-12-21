import test from 'node:test';
import assert from 'node:assert/strict';
import { createArcade } from '../examples/arcade.js';
import { createBatches, sphere } from '../src/batches.js';
import { transform, validateScene } from '../src/state.js';
import { createShadows, lightProjection } from '../src/shadows.js';

const lights=[0,1,0, 0,0,1, -1,0,0];
const focus={center:[0,0,0],radius:9};
const size=512;

function recordDraws() {
  const draws=[];
  let current;
  const gl={
    createFramebuffer:()=>({}), createTexture:()=>({}), createProgram:()=>({}),
    LINK_STATUS:1, ACTIVE_UNIFORMS:2, FRAMEBUFFER_COMPLETE:3,
    getShaderParameter:()=>true, getProgramParameter:(_,key)=>key===1 ? true : 0,
    checkFramebufferStatus:()=>3,
    bindVertexArray(vao){current=vao;},
    drawElements(){draws.push(current);}
  };
  for (const name of ['createShader','shaderSource','compileShader','attachShader','deleteShader','linkProgram',
    'activeTexture','bindTexture','texStorage2D','texParameteri','bindFramebuffer','framebufferTexture2D',
    'drawBuffers','readBuffer','viewport','useProgram','enable','depthMask','disable','polygonOffset','clear',
    'uniformMatrix4fv','uniform3fv','uniform1f','uniformMatrix3fv','deleteFramebuffer','deleteTexture','deleteProgram'])
    gl[name]=()=>{};
  return {draws,shadows:createShadows(gl,size)};
}

test('light-space focus moves by whole texels independently of the caster set',()=>{
  const projection=center=>lightProjection([],sphere,lights,{...focus,center},size);
  const initial=projection(focus.center);
  const step=2*focus.radius/size;
  for (let i=0;i<3;i++) {
    const axis=[initial[i],initial[i+4],initial[i+8]].map(x=>x*focus.radius);
    assert.ok(Math.abs(Math.hypot(...axis)-1)<1e-6);
    const tiny=projection(axis.map(x=>x*step*.4));
    const moved=projection(axis.map(x=>x*step*.6));
    for (let j=0;j<16;j++) {
      assert.ok(tiny[j]===initial[j]);
      assert.ok(moved[j]-initial[j]===(j===12+i ? -2/size : 0));
    }
  }
});

test('focus retains transformed local bounds, clears stale maps and leaves full shadows intact',()=>{
  const {draws,shadows}=recordDraws();
  const mesh=(id,position,visible=true)=>{
    const part={positions:new Float32Array([99,-1,0,101,-1,0,100,1,0]),matrix:new Float32Array(9)};
    transform(part,{position,visible,rotation:[0,90,0],scale:2});
    return {part,vao:id};
  };
  const list=[mesh('near',[0,0,200]),mesh('far',[0,0,0]),mesh('hidden',[0,0,200],false)];
  assert.equal(shadows.update(list,sphere,lights,focus),1);
  assert.deepEqual(draws,['near']);
  assert.equal(shadows.update(list,sphere,lights,focus),0);
  shadows.invalidate();
  assert.equal(shadows.update(list,sphere,lights,{...focus,center:[0,300,0]}),0);
  assert.equal(shadows.valid,false);
  shadows.invalidate();
  assert.equal(shadows.update(list,sphere,lights,null),2);
  assert.deepEqual(draws,['near','near','far']);
  shadows.dispose();
});

test('keep small triangles crossing each of the six focus planes',()=>{
  const {draws,shadows}=recordDraws();
  const m=lightProjection([],sphere,lights,focus,size);
  const list=[];
  for (let i=0;i<3;i++) for (const sign of [-1,1]) {
    const axis=[m[i],m[i+4],m[i+8]].map(x=>x*focus.radius*sign);
    const positions=new Float32Array([...axis.map(x=>-x*.01),...axis.map(x=>x*.01),0,.001,0]);
    for (const distance of [.005,.05]) {
      const part={positions,matrix:new Float32Array(9)};
      transform(part,{position:axis.map(x=>x*(focus.radius+distance)),rotation:[0,0,0],visible:true,scale:1});
      list.push({part,vao:list.length});
    }
  }
  shadows.update(list,sphere,lights,focus);
  assert.deepEqual(draws,[0,2,4,6,8,10]);
  shadows.dispose();
});

test('dense arcade keeps the three nearby racers and excludes distant backdrops',()=>{
  const map=createArcade(true), {parts}=validateScene(map.scene);
  const meshes=[...parts.values()].filter(p=>p.material!=='shadow').map(part=>({part,vao:part}));
  const {draws,shadows}=recordDraws(), batches=createBatches(null,meshes);
  for (const frame of [0,60,120,180]) {
    const {traffic}=map.pose(frame);
    for (const {part} of meshes) if (part.car>=0) transform(part,traffic[part.car]);
    const center=[0,.6,traffic[0].position[2]-4.8];
    shadows.invalidate();
    draws.length=0;
    assert.equal(shadows.update(meshes,batches.sphere,lights,{...focus,center}),draws.length);
    assert.ok(draws.length<meshes.length*.1);
    assert.ok(draws.every(p=>!p.material.startsWith('sky') && !p.material.startsWith('sun')));
    for (const {part} of meshes) if (part.car>=0 && part.car<3) assert.ok(draws.includes(part));
  }
  batches.dispose();
  shadows.dispose();
});
