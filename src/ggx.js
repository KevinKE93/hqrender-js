// Integrate rectangular pixels over solid angle. Fractional coverage keeps
// the last row and column of odd-sized panoramas at their true weight.
function reduce({data,width:w,height:h}) {
  const width=w>>1, height=h>>1;
  const out=new Float32Array(width*height*3);
  for (let y=0; y<height; y++) {
    const start=y*h/height, end=(y+1)*h/height;
    const area=Math.cos(Math.PI*y/height)-Math.cos(Math.PI*(y+1)/height);
    for (let row=Math.floor(start); row<end; row++) {
      const a=Math.cos(Math.PI*Math.max(row,start)/h);
      const b=Math.cos(Math.PI*Math.min(row+1,end)/h);
      const factor=(a-b)*width/(area*w);
      let j=3*y*width;
      for (let x=0; x<width; x++,j+=3) {
        const left=x*w/width, right=(x+1)*w/width;
        for (let col=Math.floor(left); col<right; col++) {
          const k=factor*(Math.min(right,col+1)-Math.max(left,col));
          const i=3*(row*w+col);
          out[j]+=k*data[i];
          out[j+1]+=k*data[i+1];
          out[j+2]+=k*data[i+2];
        }
      }
    }
  }
  return {data:out,width,height};
}

// Reconstruct a broader lobe on the finer grid. Reflect across each pole
// with half a turn in longitude. The fourth component carries total weight.
function expand(src,w,h,width,height,final=false) {
  const out=new Float32Array(width*height*(final?3:4));
  let p=0;
  for (let y=0; y<height; y++) {
    const v=(y+.5)*h/height-.5, j=Math.floor(v), fy=v-j;
    const top=Math.max(0,j)*w, bottom=Math.min(h-1,j+1)*w;
    for (let x=0; x<width; x++) {
      const u=(x+.5)*w/width-.5+w;
      const a=u+(j<0?w*.5:0), b=u+(j+1>=h?w*.5:0);
      const ia=Math.floor(a), ib=Math.floor(b), fa=a-ia, fb=b-ib;
      const l=4*(top+ia%w), r=4*(top+(ia+1)%w);
      const s=4*(bottom+ib%w), t=4*(bottom+(ib+1)%w);
      const scale=final ? 1/((1-fy)*src[l+3]+fy*src[s+3]) : 1;
      for (let c=0; c<3; c++) {
        const first=(1-fa)*src[l+c]+fa*src[r+c];
        const second=(1-fb)*src[s+c]+fb*src[t+c];
        const value=scale*((1-fy)*first+fy*second);
        out[p++]=final ? Math.min(65504,value) : value;
      }
      if (!final) out[p++]=(1-fy)*src[l+3]+fy*src[s+3];
    }
  }
  return out;
}

// For V=N the reflected GGX density is proportional to
// N.L / (1-N.L + roughness^4 * (1+N.L))^2. Partition it into a sharp
// cap and progressively flatter tails. Integrating every texel in each
// cap catches isolated HDR lights without thousands of random samples.
function integrate(levels,index,alpha2,ceiling) {
  const {data,width:w,height:h}=levels[index];
  const kernel=z=>z/(1-z+alpha2*(1+z))**2;
  // A radius of five texels keeps the direct work per pixel bounded.
  const cutoff=w>48 ? Math.cos(10*Math.PI/w) : 0;
  const floor=kernel(cutoff);
  let out;
  if (cutoff>0) {
    const next=levels[index+1]??=reduce(levels[index]);
    out=expand(integrate(levels,index+1,alpha2,floor),next.width,next.height,w,h);
  } else out=new Float32Array(4*w*h);

  // All longitudes share the same kernel. A tap is a cyclic row shift.
  const cos=Float64Array.from({length:(w>>1)+1},(_,x)=>Math.cos(2*Math.PI*x/w));
  const rows=Math.ceil(Math.acos(cutoff)*h/Math.PI);
  for (let y=0; y<h; y++) {
    const theta=Math.PI*(y+.5)/h, st=Math.sin(theta), ct=Math.cos(theta);
    const offset=4*y*w;
    let weight=out[offset+3];
    for (let row=Math.max(0,y-rows); row<=Math.min(h-1,y+rows); row++) {
      const t=Math.PI*(row+.5)/h, s=Math.sin(t), a=st*s, b=ct*Math.cos(t);
      const area=s*Math.sin(Math.PI/(2*h))/w;
      const start=3*row*w, end=start+3*w;
      for (let dx=0; dx<=w>>1; dx++) {
        const z=Math.min(1,a*cos[dx]+b);
        if (z<=cutoff) break;
        const k=(Math.min(ceiling,kernel(z))-floor)*area;
        const sides=dx===0 || 2*dx===w ? 1 : 2;
        for (let side=0; side<sides; side++) {
          weight+=k;
          let i=start+3*(side ? w-dx : dx);
          for (let p=offset; p<offset+4*w; p+=4) {
            out[p]+=k*data[i++];
            out[p+1]+=k*data[i++];
            out[p+2]+=k*data[i++];
            if (i===end) i=start;
          }
        }
      }
    }
    for (let x=0; x<w; x++) out[offset+4*x+3]=weight;
  }
  return out;
}

export function createGGXFilter(data,width,height) {
  const levels=[{data,width,height}];
  let diffuse;
  return (w,h,roughness)=>{
    // Keep a few texels across the half-width of the GGX peak.
    const limit=40+10/(roughness*roughness);
    let i=0;
    while (levels[i].width>limit) {
      levels[i+1]??=reduce(levels[i]);
      i++;
    }
    const src=levels[i];
    const sum=diffuse && roughness===1 ? diffuse : integrate(levels,i,Math.max(1e-12,roughness**4),Infinity);
    if (roughness===1) diffuse=sum;
    return expand(sum,src.width,src.height,w,h,true);
  };
}
