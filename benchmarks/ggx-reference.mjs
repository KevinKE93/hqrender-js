// Run against a trusted source tree with the original patch and its six 1K maps.
// Compare the actual float mip buffers before device-specific half-float rounding.
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {decodeHDR} from '../src/hdr.js';
import {uploadEnvironment as next} from '../src/environment.js';

const root=process.argv[2];
if(!root) throw Error('Usage: node benchmarks/ggx-reference.mjs <patched-tree>');
const {uploadEnvironment:orig}=await import(pathToFileURL(resolve(root,'src/environment.js')));
function run(fn,map,ggx=true) {
  const levels=[];
  const gl={getParameter(){return 4096},createTexture(){return {}},bindTexture(){},texParameteri(){},texStorage2D(){},texSubImage2D(t,m,x,y,w,h,f,k,data){levels.push(data)},getError(){},deleteTexture(){}};
  const t=performance.now();
  fn(gl,map,ggx);
  return {levels,ms:performance.now()-t};
}
function reference({width:w,height:h,data},lon,lat,r) {
  const ct=Math.cos(lat),st=Math.sin(lat),a=r**4;
  const cos=Float64Array.from({length:w},(_,x)=>Math.cos(2*Math.PI*(x+.5)/w-lon));
  let red=0,green=0,blue=0,weight=0;
  for(let y=0;y<h;y++){
    const theta=Math.PI*(y+.5)/h,s=Math.sin(theta),v=s*st,u=ct*Math.cos(theta);
    for(let x=0;x<w;x++){
      const z=u+v*cos[x];
      if(z<=0) continue;
      const k=z*s/(1-z+a*(1+z))**2;
      const i=(y*w+x)*3;
      red+=k*data[i];green+=k*data[i+1];blue+=k*data[i+2];weight+=k;
    }
  }
  return [red/weight,green/weight,blue/weight];
}

const results=[];
const names=['studio_small_03','courtyard','industrial_sunset_02','studio_small_08','studio_small_09','venice_sunset'];
for (const [index,name] of names.entries()) {
  const map=decodeHDR(await readFile(resolve(root,name+'_1k.hdr')));
  assert.equal(map.width,1024);
  assert.equal(map.height,512);
  const c=run(orig,map,false), d=run(next,map,false);
  assert.deepEqual(c.levels,d.levels,'Classic mip change');
  const oldMs=[],newMs=[],levels=[];
  let a,b;
  for(let i=0;i<5;i++){
    if((index+i)%2){ b=run(next,map);a=run(orig,map); }
    else { a=run(orig,map);b=run(next,map); }
    if(i){oldMs.push(a.ms);newMs.push(b.ms)}
  }
  let peak=0;
  for(let j=0;j<map.data.length;j+=3)if(map.data[j]>map.data[peak])peak=j;
  for(let m=1;m<8;m++){
    const w=1024>>m,h=512>>m;
    const refx=Math.floor(peak/3%1024)>>m,refy=Math.floor(peak/3072)>>m;
    // Deterministic global samples plus the area around the brightest red texel.
    const points=new Set();
    for(let i=0;i<24;i++){
      points.add(Math.floor(h*((i+.5)/24))*w+Math.floor(w*((i*.61803398875)%1)));
    }
    for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
      points.add((w+refx+x)%w+w*Math.min(h-1,Math.max(0,refy+y)));
    }
    let va=0,vb=0,total=0;
    for(const i of points) {
      const ref=reference(map,2*Math.PI*(i%w+.5)/w,Math.PI*(Math.floor(i/w)+.5)/h,Math.min(1,m/6));
      for(let k=0;k<3;k++){
        va+=(a.levels[m][3*i+k]-ref[k])**2;
        vb+=(b.levels[m][3*i+k]-ref[k])**2;
        total+=ref[k]**2;
      }
    }
    assert.ok(total>0 && Number.isFinite(va+vb));
    levels.push({mip:m,points:points.size,original:Math.sqrt(va/total),integrated:Math.sqrt(vb/total)});
  }
  results.push({name,oldMs,newMs,levels});
}
function median(list){
  const sorted=list.sort((a,b)=>a-b),i=sorted.length/2;
  return (sorted[i-1]+sorted[i])/2;
}
const rows=results.flatMap(r=>r.levels);
const mean=key=>rows.reduce((sum,r)=>sum+r[key],0)/rows.length;
const summary={points:rows.reduce((sum,r)=>sum+r.points,0),groups:rows.length,
  improved:rows.filter(r=>r.integrated<r.original).length,
  meanRelativeRMSE:[mean('original'),mean('integrated')],
  cpuMs:[median(results.flatMap(r=>r.oldMs)),median(results.flatMap(r=>r.newMs))]};
await mkdir('dist/lighting',{recursive:true});
await writeFile('dist/lighting/ggx.json',JSON.stringify({summary,results},null,2)+'\n');
console.log(summary);