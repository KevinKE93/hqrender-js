import test from 'node:test';
import assert from 'node:assert/strict';
import { createBatches, sphere } from '../src/batches.js';
import { camera, transform, validateScene } from '../src/state.js';

const front = camera({yaw:0,pitch:0,roll:0,target:[0,0,0],distance:5,fov:90});

function meshes(n, overrides = {}) {
  const shape = {
    positions:new Float32Array([-.2,-.2,0, .2,-.2,0, 0,.2,0]),
    normals:new Float32Array([0,0,1, 0,0,1, 0,0,1]),
    indices:new Uint16Array([0,1,2]), material:'shell', ...overrides
  };
  const {parts,materials} = validateScene({
    materials:{shell:{color:[1,1,1]}},
    parts:Array.from({length:n},(_,i) => ({...shape,id:String(i)}))
  });
  return [...parts.values()].map((part,vao) => ({part,vao,surface:materials.get(part.material)}));
}

function mockGL() {
  let current, buffer;
  const slots=new Map();
  return {
    ARRAY_BUFFER:1, DYNAMIC_DRAW:2, FLOAT:3, slots, creates:0, updates:[], releases:0,
    bindVertexArray(id) {
      if (id!==null && !slots.has(id)) slots.set(id,new Map());
      current=slots.get(id);
    },
    createBuffer() { this.creates++; return {}; },
    deleteBuffer(obj) { assert.equal(obj.data,this.data); this.releases++; },
    bindBuffer(target,obj) { assert.equal(target,this.ARRAY_BUFFER); buffer=obj; },
    bufferData(target,array,usage) {
      assert.equal(target,this.ARRAY_BUFFER);
      assert.equal(usage,this.DYNAMIC_DRAW);
      this.data=buffer.data=array.slice();
    },
    bufferSubData(target,byteOffset,array,offset,size) {
      assert.equal(target,this.ARRAY_BUFFER);
      buffer.data.set(array.subarray(offset,offset+size),byteOffset/4);
      this.updates.push([offset,size]);
    },
    enableVertexAttribArray(slot) { current.set(slot,{enabled:true}); },
    vertexAttribPointer(slot,width,type,normalized,stride,offset) {
      assert.equal(type,this.FLOAT);
      assert.equal(normalized,false);
      assert.equal(buffer.data,this.data);
      assert.equal(stride,52);
      Object.assign(current.get(slot),{offset,width});
    },
    vertexAttribDivisor(slot,divisor) { current.get(slot).divisor=divisor; },
    disableVertexAttribArray(slot) { current.get(slot).enabled=false; }
  };
}

test('group adjacent identical geometry and stage changed instance rows only',() => {
  const list=meshes(6), gl=mockGL(), batches=createBatches(gl,list);
  const surface = {metalness:.5};
  list[2].surface=surface;
  list[4].part.visible=false;
  transform(list[5].part,{position:[1.1,.5,-1],rotation:[30,45,60],scale:.3});
  const draw=() => {
    const {groups}=batches.prepare(list,front,1,{});
    groups.forEach(g=>g.bind());
    return groups.map(g=>[g.mesh.vao,g.count]);
  };
  const expected=[[0,2],[2,1],[3,2]];
  assert.deepEqual(draw(),expected);
  assert.deepEqual(draw(),expected);
  assert.equal(gl.creates,1);
  assert.equal(gl.updates.length,0);
  for (const id of [0,3]) {
    const slots=gl.slots.get(id);
    for (let k=3;k<=6;k++) {
      assert.deepEqual(slots.get(k),{enabled:true,divisor:1,width:k===6 ? 4 : 3,offset:52*id+(k-3)*12});
    }
  }
  assert.deepEqual(gl.data.slice(4*13,5*13),new Float32Array([...list[5].part.matrix,1.1,.5,-1,.3]));
  transform(list[5].part,{position:[2,-1,0]});
  assert.deepEqual(draw(),expected);
  assert.deepEqual(gl.updates,[[4*13,13]]);
  transform(list[0].part,{position:[10,0,0]});
  assert.deepEqual(draw(),[[1,1],[2,1],[3,2]]);
  list[3].part.visible=false;
  assert.deepEqual(draw(),[[1,1],[2,1],[5,1]]);
  for (const id of [0,3]) for (const slot of gl.slots.get(id).values()) {
    assert.equal(slot.enabled,false);
    assert.equal(slot.divisor,0);
  }
  transform(list[0].part,{position:[0,0,0]});
  draw();
  batches.dispose(); batches.dispose();
  assert.equal(gl.releases,1);
  assert.equal(gl.slots.get(0).get(3).enabled,false);
});

test('material, UV, position, normal and index differences break runs',() => {
  for (const field of ['positions','normals','indices','texcoords','surface']) {
    const list=meshes(3,{texcoords:new Float32Array(6)}), gl=mockGL();
    if (field==='surface') list[1].surface={...list[1].surface};
    else list[1].part[field]=list[1].part[field].slice();
    const batches=createBatches(gl,list);
    assert.deepEqual(batches.prepare(list,front,1,{}).groups.map(g=>g.count),[1,1,1]);
    assert.equal(gl.creates,0);
    batches.dispose();
  }
});

test('disable optimizations independently, keep visibility and clear stale VAO slots for glass',() => {
  const list=meshes(4), gl=mockGL(), batches=createBatches(gl,list);
  list[2].part.visible=false;
  list[3].part.position=[20,0,0];
  const frame=(solid,opts) => {
    const {groups,culled}=batches.prepare(solid,front,1,opts);
    groups.forEach(g=>g.bind());
    return [culled,...groups.map(g=>g.count)];
  };
  assert.deepEqual(frame(list,{instancing:false,culling:false}),[0,1,1,1]);
  assert.deepEqual(frame(list,{instancing:false}),[1,1,1]);
  assert.equal(gl.creates,0);
  assert.deepEqual(frame(list,{}),[1,2]);
  assert.deepEqual(frame(list,{culling:false}),[0,3]);
  assert.equal(gl.slots.get(0).get(3).enabled,true);
  assert.deepEqual(frame([],{}),[0]); // the entire material is now transparent
  assert.equal(gl.slots.get(0).get(3).enabled,false);
  batches.dispose();
});

test('test all six frustum planes and preserve objects intersecting the edge',() => {
  const list=meshes(1), batches=createBatches(mockGL(),list), part=list[0].part;
  function culled(position,aspect=1,scale=1) {
    transform(part,{position,scale});
    return batches.prepare(list,front,aspect,{}).culled;
  }
  for (const p of [[6,0,0],[-6,0,0],[0,6,0],[0,-6,0],[0,0,6],[0,0,-320]])
    assert.equal(culled(p),1);
  for (const p of [[5.1,0,0],[-5.1,0,0],[0,5.1,0],[0,-5.1,0],[0,0,4.94],[0,0,-315]])
    assert.equal(culled(p),0);
  assert.equal(culled([6,0,0],2),0);
  assert.equal(culled([3,0,0],.5),1);
  assert.equal(culled([6,0,0],1,10),0);
  batches.dispose();
});

test('transform local bounds in a rotated camera and reuse each distinct position array',() => {
  const list=meshes(2,{positions:new Float32Array([99,-1,0, 101,-1,0, 100,1,0])});
  const batches=createBatches(mockGL(),list);
  const ball=batches.sphere(list[0].part);
  assert.equal(batches.sphere(list[1].part),ball);
  assert.deepEqual(ball,sphere(list[1].part));
  assert.equal(ball.x,100);
  assert.equal(ball.radius,Math.SQRT2);
  for (const [yaw,pitch,roll] of [[30,20,45],[-120,79,0],[85,10,160]]) {
    const cam=camera({yaw,pitch,roll,target:[4,2,-1],distance:12,fov:25});
    transform(list[0].part,{position:[4,2,-51],scale:.5,rotation:[0,-90,0]});
    const frame=batches.prepare(list,cam,.75,{});
    assert.equal(frame.culled,1);
    assert.equal(frame.groups[0].mesh,list[0]);
  }
  batches.dispose();
});

test('recover after an instance buffer allocation failure',() => {
  const list=meshes(2), gl=mockGL(), batches=createBatches(gl,list);
  const create=gl.createBuffer;
  gl.createBuffer=()=>null;
  assert.throws(()=>batches.prepare(list,front,1,{}),/instance buffer/);
  gl.createBuffer=create;
  const frame=batches.prepare(list,front,1,{});
  frame.groups[0].bind();
  assert.equal(gl.data[0],1);
  batches.dispose();
});

test('reuse fully visible instance rows until pose, group or frustum changes',()=>{
  const list=meshes(32), gl=mockGL(), groups=createBatches(gl,list);
  let revision=1, reads=0;
  const base=list[1].part.matrix;
  Object.defineProperty(list[1].part,'matrix',{get(){reads++;return base;}});
  const run=(opts={},aspect=1,solid=list)=>{
    const {groups:draws,culled}=groups.prepare(solid,front,aspect,opts,revision);
    draws.forEach(g=>g.bind());
    return [culled,draws.length,draws[0]?.count];
  };
  transform(list[2].part,{position:[2,0,0]});
  assert.deepEqual(run(),[0,1,32]);
  assert.deepEqual(run({},1),[0,1,32]);
  const first=reads;
  assert.ok(first>0);
  assert.deepEqual(run({},.9),[0,1,32]);
  assert.equal(first,reads);
  assert.deepEqual(run({},.1),[1,1,31]);
  assert.deepEqual(run(),[0,1,32]);
  assert.deepEqual(run({instancing:false}),[0,32,1]);
  assert.deepEqual(run(),[0,1,32]);
  transform(list[0].part,{position:[6,0,0]});
  revision++;
  assert.deepEqual(run(),[1,1,31]);
  assert.deepEqual(run({culling:false}),[0,1,32]);
  assert.deepEqual(run(),[1,1,31]);
  assert.deepEqual(run({},1,list.slice(1)),[0,1,31]);
  assert.deepEqual(run({},1,list.slice(3)),[0,1,29]);
  transform(list[2].part,{visible:false});
  revision++;
  assert.deepEqual(run(),[1,1,30]);
  groups.dispose();
});
