import { createGGXFilter } from './ggx.js';

// The studio lighting basis points along (-Z, X, Y) at zero rotation.
export const environmentShader = `
uniform highp sampler2D environmentMap;
vec3 sampleEnvironment(vec3 r, float rough) {
    float yaw = abs(r.x)<1e-7 ? 1.5707963*sign(r.y) : atan(r.y,-r.x);
    vec2 uv = vec2(.5+yaw*.15915494,acos(clamp(r.z,-1.,1.))*.31830989);
    float width = float(textureSize(environmentMap,0).x);
    float last = max(1.,floor(log2(width))-3.);
#ifdef GGX_IBL
    last = max(last,min(2.,floor(log2(width))));
    float lod = rough<0. ? last : clamp(rough,0.,1.)*(last-1.);
#else
    float lod = log2(1.+rough*rough*(exp2(last)-1.));
#endif
    return textureLod(environmentMap,uv,lod).rgb;
}`;

// Each row represents a different solid angle. Weight in linear light and
// include the last column/row when reducing non-power-of-two panoramas.
function downsample(src,w,h) {
  const width=w>>1, height=h>>1;
  const rgb=new Float32Array(3*width*height);
  let offset=0;
  if (!(w%2 || h%2)) {
    // A regular 2 by 2 reduction is the hot path for full-size panoramas.
    for (let y=0; y<h; y+=2) {
      const a=Math.sin(Math.PI*(y+.5)/h), b=Math.sin(Math.PI*(y+1.5)/h);
      const first=.5*a/(a+b), second=.5-first;
      let i=y*w*3, j=i+w*3;
      for (let x=0; x<width; x++,i+=6,j+=6) {
        for (let k=0; k<3; k++) {
          rgb[offset++]=(src[i+k]+src[i+k+3])*first+(src[j+k]+src[j+k+3])*second;
        }
      }
    }
    return rgb;
  }
  for (let y=0; y<height; y++) {
    const top=Math.floor(y*h/height), bottom=Math.floor((y+1)*h/height);
    let total=0;
    for (let row=top; row<bottom; row++) total+=Math.sin(Math.PI*(row+.5)/h);
    for (let row=top; row<bottom; row++) {
      const weight=Math.sin(Math.PI*(row+.5)/h);
      let i=row*w*3, j=offset;
      for (let x=0; x<width; x++) {
        const end=3*(row*w+Math.floor((x+1)*w/width));
        const factor=3*weight/(total*(end-i));
        let r=0,g=0,b=0;
        while (i<end) { r+=src[i++]; g+=src[i++]; b+=src[i++]; }
        rgb[j++]+=factor*r;
        rgb[j++]+=factor*g;
        rgb[j++]+=factor*b;
      }
    }
    offset+=3*width;
  }
  return rgb;
}

// Project the coarsest level onto broad cosine lobes. The source for this
// pass has fewer than 32 columns. This keeps the one-time integration small.
function irradiance(src,w,h) {
  if (w===2) return Float32Array.from([0,1,2],c=>(src[c]+src[c+3])*.5);
  const width=w>>1, height=Math.max(1,h>>1);
  function direction(x,y,w,h) {
    const phi=2*Math.PI*(x+.5)/w, theta=Math.PI*(y+.5)/h;
    const s=Math.sin(theta);
    return [s*Math.sin(phi),s*Math.cos(phi),Math.cos(theta),s];
  }
  const dirs=Array.from({length:w*h},(_,i)=>direction(i%w,Math.floor(i/w),w,h));
  const rgb=new Float32Array(3*width*height);
  let offset=0;
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const [a,b,c]=direction(x,y,width,height);
    let r=0,g=0,blue=0,total=0;
    for (let i=0; i<dirs.length; i++) {
      const d=dirs[i], k=d[3]*Math.max(0,d[0]*a+d[1]*b+d[2]*c);
      total+=k;
      r+=k*src[i*3]; g+=k*src[i*3+1]; blue+=k*src[i*3+2];
    }
    rgb[offset++]=r/total;
    rgb[offset++]=g/total;
    rgb[offset++]=blue/total;
  }
  return rgb;
}

export function uploadEnvironment(gl,map,ggx=false) {
  let {width:w,height:h,data}=map;
  if (!Number.isInteger(h) || h<1 || w!==2*h || w>4096 || w>gl.getParameter(gl.MAX_TEXTURE_SIZE))
    throw RangeError('Invalid environment dimensions. Supply a 2:1 panorama up to 4096 by 2048.');
  if (!(data instanceof Float32Array) || data.length!==w*h*3)
    throw TypeError('Expected environment data as Float32Array RGB triples');
  for (let i=0; i<data.length; i++) {
    if (!(data[i]>=0 && Number.isFinite(data[i]))) throw RangeError('Invalid environment radiance');
    if (data[i]>65504) {
      if (data===map.data) data=new Float32Array(data);
      data[i]=65504;
    }
  }

  const previous=gl.getParameter(gl.TEXTURE_BINDING_2D);
  const tex=gl.createTexture();
  if (!tex) throw Error('Environment texture allocation failed');
  try {
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    // WebGL 2 filters RGB16F, but generateMipmap needs a renderable format.
    const depth=Math.floor(Math.log2(w));
    const last=Math.max(ggx ? Math.min(2,depth) : 1,depth-3);
    const filter=ggx ? createGGXFilter(data,w,h) : null;
    gl.texStorage2D(gl.TEXTURE_2D,last+1,gl.RGB16F,w,h);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,last);
    for (let mip=0; mip<=last; mip++) {
      gl.texSubImage2D(gl.TEXTURE_2D,mip,0,0,w,h,gl.RGB,gl.FLOAT,data);
      const error=gl.getError();
      if (error!==gl.NO_ERROR) throw Error('Environment upload failed (WebGL '+error+')');
      if (mip===last) break;
      if (!ggx) data=mip+1===last ? irradiance(data,w,h) : downsample(data,w,h);
      w>>=1; h=Math.max(1,h>>1);
      // At roughness one GGX reduces to the diffuse cosine kernel.
      if (ggx) data=filter(w,h,mip+1===last ? 1 : (mip+1)/(last-1));
    }
    return tex;
  } catch (error) {
    gl.deleteTexture(tex);
    throw error;
  } finally { gl.bindTexture(gl.TEXTURE_2D,previous); }
}
