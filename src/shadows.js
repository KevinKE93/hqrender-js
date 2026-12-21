import { program } from './gpu.js';

const vertex = `#version 300 es
layout(location=0) in vec3 position;
uniform mat3 orientation;
uniform vec3 offset;
uniform float scale;
uniform mat4 shadowMatrix;
void main(){
  gl_Position=shadowMatrix*vec4(orientation*(position*scale)+offset,1.);
}`;
const fragment = `#version 300 es
precision highp float;
void main(){}`;

const normalize = a => a.map(v=>v/Math.hypot(...a));
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

// Form an orthographic camera facing away from the key light.
export function lightProjection(meshes, sphere, lights, shadowFocus, size) {
  // Keep this direction aligned with the key in shaders.js.
  const z = normalize([.88,.57,-.85]);
  const x = normalize([-z[1],z[0],0]);
  const y = [-z[2]*x[1], z[2]*x[0], z[0]*x[1]-z[1]*x[0]];
  const axes = [x,y,z].map(axis => [0,3,6].map(i => dot(axis,lights.slice(i,i+3))));
  if (shadowFocus) {
    const {center,radius}=shadowFocus;
    const matrix=new Float32Array(16);
    // Keep the scale fixed as casters enter/leave. Quantize the translation
    // in light space so a moving focus never shifts the shadow texel grid.
    for (let i=0;i<3;i++) {
      for (let j=0;j<3;j++) matrix[4*j+i]=axes[i][j]/radius;
      matrix[12+i]=-Math.round(dot(center,axes[i])*size/(2*radius))*2/size;
    }
    matrix[15]=1;
    return matrix;
  }
  // Without a focus, fit the entire scene, including offscreen casters.
  const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
  for (const {part} of meshes) {
    if (!part.visible) continue;
    const b=sphere(part), m=part.matrix;
    const center = part.position.map((v,i)=>v+part.scale*(m[i]*b.x+m[i+3]*b.y+m[i+6]*b.z));
    const radius = b.radius*part.scale;
    for (let i=0;i<3;i++) {
      const origin=dot(center,axes[i]);
      lo[i]=Math.min(lo[i], origin-radius);
      hi[i]=Math.max(hi[i], origin+radius);
    }
  }
  if (lo[0]===Infinity) return null;
  const matrix = new Float32Array(16);
  for (let i=0;i<3;i++) {
    const scale=1.96/Math.max(hi[i]-lo[i],1e-10);
    for (let j=0;j<3;j++) matrix[4*j+i]=axes[i][j]*scale;
    matrix[12+i]=-(lo[i]+hi[i])*.5*scale;
  }
  matrix[15]=1;
  return matrix;
}

function inFocus(part,b,m,{center,radius},size) {
  const {matrix:r,position:p,scale:s}=part;
  const x=(r[0]*b.x+r[3]*b.y+r[6]*b.z)*s+p[0];
  const y=(r[1]*b.x+r[4]*b.y+r[7]*b.z)*s+p[1];
  const z=(r[2]*b.x+r[5]*b.y+r[8]*b.z)*s+p[2];
  // Retain grazing boxes even when large local offsets cancel translations.
  const magnitude=Math.abs(p[0])+Math.abs(p[1])+Math.abs(p[2])+s*(b.offset+b.radius);
  const limit=1+2e-6*(magnitude/radius+Math.abs(m[12])+Math.abs(m[13])+Math.abs(m[14]));
  for (let i=0;i<3;i++) {
    const a=m[i], c=m[i+4], d=m[i+8];
    const gap=Math.abs(a*x+c*y+d*z+m[12+i])-limit;
    if (gap<=0) continue;
    if (gap>b.radius*s/radius) return false;
    // A wide backdrop may have a sphere covering the whole scene. Test
    // the rotated local box against the same planes the GPU will clip to.
    const reach=b.hx*Math.abs(a*r[0]+c*r[1]+d*r[2])+
      b.hy*Math.abs(a*r[3]+c*r[4]+d*r[5])+b.hz*Math.abs(a*r[6]+c*r[7]+d*r[8]);
    if (gap>reach*s) return false;
  }
  // Large flat boxes can overlap all three projected intervals and still
  // miss the focus. Test its enclosing sphere (including the snap) locally.
  if (s*b.radius>radius) {
    const a=x-center[0], c=y-center[1], d=z-center[2];
    const extent=Math.sqrt(3)*radius*(limit+1/size);
    if (Math.abs(a*r[0]+c*r[1]+d*r[2])>extent+s*b.hx ||
        Math.abs(a*r[3]+c*r[4]+d*r[5])>extent+s*b.hy ||
        Math.abs(a*r[6]+c*r[7]+d*r[8])>extent+s*b.hz) return false;
  }
  return true;
}

export function createShadows(gl, size) {
  const fb=gl.createFramebuffer(), depth=gl.createTexture();
  let shader, matrix, dirty=true;
  function dispose() {
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(depth);
    if (shader) gl.deleteProgram(shader.handle);
  }
  try {
    if (!fb || !depth) throw Error('Shadow allocation failed');
    shader=program(gl,vertex,fragment);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D,depth);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,size,size);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
      throw Error('Shadow framebuffer incomplete. Reduce shadowMapSize.');
  } catch (err) {
    dispose();
    throw err;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.activeTexture(gl.TEXTURE0);
  }

  function update(meshes,sphere,lights,shadowFocus) {
    if (!dirty) return 0;
    matrix=lightProjection(meshes,sphere,lights,shadowFocus,size);
    if (!matrix) { dirty=false; return 0; }
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.viewport(0,0,size,size);
    gl.useProgram(shader.handle);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5,2);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const u=shader.uniforms;
    gl.uniformMatrix4fv(u.shadowMatrix,false,matrix);
    let draws=0;
    try {
      for (const {part,vao,type,count} of meshes) {
        if (!part.visible || (shadowFocus && !inFocus(part,sphere(part),matrix,shadowFocus,size))) continue;
        gl.uniform3fv(u.offset,part.position);
        gl.uniform1f(u.scale,part.scale);
        gl.uniformMatrix3fv(u.orientation,false,part.matrix);
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES,count,type,0);
        draws++;
      }
      if (!draws) matrix=null;
      dirty=false;
      return draws;
    } finally {
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
  }
  return { size, update, dispose, invalidate(){ dirty=true; },
    get valid(){ return !!matrix; },
    bind(u,strength){
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D,depth);
      gl.uniformMatrix4fv(u.shadowMatrix,false,matrix);
      gl.uniform2f(u.shadowParams,1/size,strength);
    }
  };
}
