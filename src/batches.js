const stride = 13; // Three columns of rotation, translation and uniform scale.
const bytes = stride * Float32Array.BYTES_PER_ELEMENT;

export function sphere({positions}) {
  let lx=Infinity, ly=Infinity, lz=Infinity, hx=-Infinity, hy=-Infinity, hz=-Infinity;
  for (let i=0; i<positions.length; i+=3) {
    const x=positions[i], y=positions[i+1], z=positions[i+2];
    lx=Math.min(lx,x); ly=Math.min(ly,y); lz=Math.min(lz,z);
    hx=Math.max(hx,x); hy=Math.max(hy,y); hz=Math.max(hz,z);
  }
  const x=(lx+hx)*.5, y=(ly+hy)*.5, z=(lz+hz)*.5;
  return {x,y,z, hx:hx-x, hy:hy-y, hz:hz-z, radius:Math.hypot(hx-x,hy-y,hz-z), offset:Math.abs(x)+Math.abs(y)+Math.abs(z)};
}

function outside(part, bounds, cam, kx, nx, ny, eyeSize) {
  const {x,y,z,radius,offset} = bounds;
  const {matrix:m, position:p, scale:s} = part;
  const {matrix:v, eye, near, far, focal} = cam;
  const a = (m[0]*x+m[3]*y+m[6]*z)*s+p[0]-eye[0];
  const b = (m[1]*x+m[4]*y+m[7]*z)*s+p[1]-eye[1];
  const c = (m[2]*x+m[5]*y+m[8]*z)*s+p[2]-eye[2];
  const depth = v[2]*a+v[5]*b+v[8]*c;
  // CPU doubles and shader floats can disagree near a plane. Keep the
  // boundary cases, including large local offsets cancelled by a translation.
  const size = eyeSize+Math.abs(p[0])+Math.abs(p[1])+Math.abs(p[2])+s*(offset+radius);
  const r = s*radius + size*2e-6;
  if (depth+r < near || depth-r > far*1.001) return true;
  // A sphere intersects a side plane when the signed distance to that
  // plane is at most its radius. In view space positive Z points forward.
  return Math.abs(v[0]*a+v[3]*b+v[6]*c)*kx > depth+r*nx ||
    Math.abs(v[1]*a+v[4]*b+v[7]*c)*focal > depth+r*ny;
}

// If the box of all visible sphere centres stays inside the frustum, no
// sphere can be culled. Reuse the original groups and GPU rows in that case.
// A partially clipped box falls back to the exact per-part tests above.
function centerBounds(meshes,localSphere) {
  let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
  for (const {part} of meshes) {
    if (!part.visible) continue;
    const {x,y,z}=localSphere(part);
    const {matrix:m,position:p,scale:s}=part;
    const a=(m[0]*x+m[3]*y+m[6]*z)*s+p[0];
    const b=(m[1]*x+m[4]*y+m[7]*z)*s+p[1];
    const c=(m[2]*x+m[5]*y+m[8]*z)*s+p[2];
    lx=Math.min(lx,a); hx=Math.max(hx,a);
    ly=Math.min(ly,b); hy=Math.max(hy,b);
    lz=Math.min(lz,c); hz=Math.max(hz,c);
  }
  return [lx,hx,ly,hy,lz,hz];
}

function inside(box,{matrix:v,eye,near,far,focal},kx) {
  for(let i=0;i<8;i++) {
    const a=box[i&1]-eye[0], b=box[2+((i>>1)&1)]-eye[1], c=box[4+(i>>2)]-eye[2];
    const depth=v[2]*a+v[5]*b+v[8]*c;
    if (!(depth>near && depth<far && Math.abs(v[0]*a+v[3]*b+v[6]*c)*kx<depth &&
        Math.abs(v[1]*a+v[4]*b+v[7]*c)*focal<depth)) return false;
  }
  return true;
}

function compatible(a,b) {
  const x=a.part, y=b.part;
  return a.surface===b.surface && x.positions===y.positions && x.indices===y.indices &&
    x.normals===y.normals && x.texcoords===y.texcoords;
}

export function createBatches(gl, meshes) {
  const groups = [], result = {groups, culled:0};
  const records = new Map(), bounds = new Map(), enabled = new Set();
  let buffer, data, first, end, cached;

  // The opaque list is an ordered subset of the uploaded meshes. Each run
  // starts at its first mesh's stable slot, with no need to rebind pointers
  // when a preceding run loses instances to culling.
  for (const mesh of meshes) {
    records.set(mesh, {mesh, count:0, start:records.size, bind});
  }

  function localSphere(part) {
    let bound=bounds.get(part.positions);
    if (!bound) {
      bound=sphere(part);
      bounds.set(part.positions,bound);
    }
    return bound;
  }

  function write(part, slot) {
    const base=slot*stride, {matrix,position,scale}=part;
    let dirty = false;
    for (let i=0; i<stride; i++) {
      const value = i<9 ? matrix[i] : Math.fround(i===12 ? scale : position[i-9]);
      if (data[base+i]!==value) {
        data[base+i]=value;
        dirty=true;
      }
    }
    if (dirty) {
      first=Math.min(first,base);
      end=base+stride;
    }
  }

  function bind() {
    gl.bindVertexArray(this.mesh.vao);
    if (this.count<2 || enabled.has(this)) return;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for (let i=0; i<4; i++) {
      gl.enableVertexAttribArray(3+i);
      gl.vertexAttribPointer(3+i,i===3 ? 4 : 3,gl.FLOAT,false,bytes,this.start*bytes+i*12);
      gl.vertexAttribDivisor(3+i,1);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,null);
    enabled.add(this);
  }

  function disable(group) {
    gl.bindVertexArray(group.mesh.vao);
    for (let k=3; k<=6; k++) {
      gl.disableVertexAttribArray(k);
      gl.vertexAttribDivisor(k,0);
    }
    gl.bindVertexArray(null);
    enabled.delete(group);
  }

  function prepare(solid, cam, aspect, quality, revision) {
    const {culling=true,instancing=true} = quality;
    const kx=cam.focal/aspect;
    if (cached && cached.solid===solid && revision===cached.revision && instancing) {
      if (!culling) return result;
      // Defer the scan until a second static frame. Animated parts never pay
      // to build a box they would invalidate immediately.
      cached.box ??= centerBounds(solid,localSphere);
      if (inside(cached.box,cam,kx)) return result;
    }
    cached=null;
    const nx=Math.sqrt(1+kx*kx), ny=Math.sqrt(1+cam.focal*cam.focal);
    const eyeSize=Math.abs(cam.eye[0])+Math.abs(cam.eye[1])+Math.abs(cam.eye[2]);
    let group, count=0;
    result.culled=0;
    result.hasInstances=false;
    first=Infinity; end=0;
    for (const old of enabled) old.count=0;
    for (const mesh of solid) {
      const part=mesh.part;
      if (!part.visible) continue;
      if (culling && outside(part,localSphere(part),cam,kx,nx,ny,eyeSize)) {
        result.culled++;
        continue;
      }
      if (instancing && group && compatible(group.mesh,mesh)) {
        result.hasInstances=true;
        if (!data) data = new Float32Array(meshes.length*stride);
        if (group.count===1) write(group.mesh.part,group.start);
        write(part,group.start+group.count++);
      } else {
        group=records.get(mesh);
        group.count=1;
        groups[count++]=group;
      }
    }
    groups.length=count;
    // An old group leader can now be a single part, hidden, or glass.
    for (const old of enabled) if (old.count<2) disable(old);
    if (data && !buffer) {
      buffer=gl.createBuffer();
      if (!buffer) throw Error('Cannot allocate the instance buffer');
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER,null);
    } else if (end) {
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER,first*4,data,first,end-first);
      gl.bindBuffer(gl.ARRAY_BUFFER,null);
    }
    if (revision!==undefined && result.hasInstances && !result.culled) {
      cached={solid,revision,box:null};
    }
    return result;
  }

  function dispose() {
    for (const group of enabled) disable(group);
    if (buffer) gl.deleteBuffer(buffer);
    buffer=null;
    data=cached=null;
    records.clear();
    bounds.clear();
    groups.length=0;
  }
  return {prepare,dispose,sphere:localSphere};
}
