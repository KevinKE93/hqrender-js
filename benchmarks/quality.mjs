import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';

// Average the displayed sRGB codes. This describes the screenshot users see.
// The final result is deliberately separate from the timed mount tests.
export function reduceFrame(pixels,width,height,scale) {
  if (![1,2,4].includes(scale) || pixels.length!==width*height*scale*scale*4)
    throw Error('Unexpected frame buffer size');
  const output=new Uint8ClampedArray(width*height*4);
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const j=(y*width+x)*4;
    let r=0,g=0,b=0;
    for(let v=0;v<scale;v++) for(let u=0;u<scale;u++) {
      const i=((y*scale+v)*width*scale+x*scale+u)*4;
      r+=pixels[i];
      g+=pixels[i+1];
      b+=pixels[i+2];
    }
    output[j]=r/(scale*scale);
    output[j+1]=g/(scale*scale);
    output[j+2]=b/(scale*scale);
    output[j+3]=255;
  }
  return output;
}

export function compareDetail(frames) {
  const width=800, height=600;
  if (frames.length!==3 || !frames.every(a=>a.length===width*height*4))
    throw Error('Expected three 800 by 600 images');
  const [native,double,ref]=frames.map(rgba=>Float32Array.from({length:width*height},(_,i)=>
    .2126*rgba[4*i]+.7152*rgba[4*i+1]+.0722*rgba[4*i+2]));
  const face=[], glass=[], edges=[], letters=[];
  let saturated=0,white=0,black=0;
  // Stay inside the front bezel even for the adapter with the smallest framing.
  for (let y=60;y<540;y++) for(let x=160;x<640;x++) {
    const r2=(x+.5-400)**2+(y+.5-300)**2;
    if (r2>240**2) continue;
    const i=y*width+x;
    face.push(i);
    if (r2<=145**2) {
      glass.push(native[i]);
      const r=frames[0][4*i],g=frames[0][4*i+1],b=frames[0][4*i+2];
      if (Math.max(r,g,b)===255) saturated++;
      if (Math.min(r,g,b)>=250) white++;
      if (Math.max(r,g,b)<=5) black++;
    }
    let lo=255,hi=0;
    for (let v=-1;v<=1;v++) for(let u=-1;u<=1;u++) {
      const luma=ref[i+v*width+u];
      lo=Math.min(lo,luma);
      hi=Math.max(hi,luma);
    }
    if(hi-lo>=32) {
      edges.push(i);
      if (r2>=198**2 && r2<=236**2 && Math.abs(y+.5-300)>=155) letters.push(i);
    }
  }
  if (!edges.length || !letters.length) throw Error('No reference edges');
  const round=n=>+n.toFixed(3);
  const percentile=(sorted,p)=>round(sorted[Math.ceil(p*sorted.length)-1]);
  const stats=(indices,source)=>{
    const errors=indices.map(i=>Math.abs(source[i]-ref[i])).sort((a,b)=>a-b);
    return {mean:round(errors.reduce((a,b)=>a+b,0)/errors.length),p95:percentile(errors,.95)};
  };
  const metrics=indices=>({count:indices.length,native:stats(indices,native),double:stats(indices,double)});
  glass.sort((a,b)=>a-b);
  return {face:metrics(face),edges:metrics(edges),inscriptionBand:metrics(letters),
    glass:{count:glass.length,anyChannel255:saturated,white,black,
      p01:percentile(glass,.01),p50:percentile(glass,.5),p99:percentile(glass,.99)}};
}

export async function measureQuality(browser,frames,dir,name) {
  const page=await browser.newPage({viewport:{width:960,height:480},deviceScaleFactor:1});
  try {
    await page.addScriptTag({content:'window.reduceFrame='+reduceFrame.toString()});
    await page.addScriptTag({content:'window.compareDetail='+compareDetail.toString()});
    const data=await page.evaluate(async images=>{
      const views=[];
      for (const [j,src] of images.entries()) {
        const bitmap=await createImageBitmap(await (await fetch('data:image/png;base64,'+src)).blob());
        const canvas=document.createElement('canvas');
        const w=canvas.width=bitmap.width,h=canvas.height=bitmap.height;
        if (w!==800*2**j || h!==600*2**j) throw Error('Unexpected screenshot resolution');
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(bitmap,0,0);
        bitmap.close();
        views.push(window.reduceFrame(ctx.getImageData(0,0,w,h).data,800,600,2**j));
      }
      const metrics=window.compareDetail(views);
      // Each column shows two 160 by 80 crops with the pixels doubled.
      // The top crop covers the inscription, the bottom covers glass and rings.
      const plate=document.createElement('canvas');
      plate.width=960;
      plate.height=320;
      const ctx=plate.getContext('2d');
      ctx.imageSmoothingEnabled=false;
      views.forEach((rgba,i)=>{
        const view=document.createElement('canvas');
        view.width=800;
        view.height=600;
        view.getContext('2d').putImageData(new ImageData(rgba,800,600),0,0);
        ctx.drawImage(view,234,64,160,80,i*320,0,320,160);
        ctx.drawImage(view,385,128,160,80,i*320,160,320,160);
      });
      return {metrics,png:plate.toDataURL().split(',')[1]};
    },frames.map(f=>f.toString('base64')));
    assert(data.metrics.edges.count>1000 && data.metrics.inscriptionBand.count>200);
    await writeFile(dir+'/'+name+'-detail.png',Buffer.from(data.png,'base64'));
    return data.metrics;
  } finally { await page.close(); }
}

// Compare the original typed arrays with a round trip through the SGL codec.
// The images are taken in the same WebGL context and drawing buffer.
export async function measurePacking(browser,build) {
  const page=await browser.newPage({offline:true});
  try {
    const result=await build({stdin:{resolveDir:process.cwd(),contents:`
      import {createLens} from './examples/lens.js';
      import {createStudio} from './src/index.js';
      import {encodeScene,decodeScene} from './src/codec.js';
      window.lib={createLens,createStudio,encodeScene,decodeScene};`},bundle:true,write:false});
    await page.addScriptTag({content:result.outputFiles[0].text});
    return await page.evaluate(async()=>{
      const {createLens,createStudio,encodeScene,decodeScene}=window.lib;
      const lens=createLens();
      const data=await encodeScene(lens.scene);
      const copy=await decodeScene(data);
      const w=1600,h=1200,canvas=document.createElement('canvas');
      const studio=createStudio(canvas,{samples:4,lighting:{background:'transparent'}});
      const gl=canvas.getContext('webgl2');
      const poses=[];
      try {
        studio.resize(w,h,1);
        const read=(scene,progress,camera)=>{
          studio.setScene(scene);
          for (const [id,t] of Object.entries(lens.pose(progress))) studio.setTransform(id,t);
          studio.setCamera(camera);
          const stats=studio.render();
          if (stats.width!==w || stats.height!==h || stats.samples!==4) throw Error('Unexpected drawing buffer');
          const rgba=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
          if (gl.getError()!==gl.NO_ERROR) throw Error('Readback failed');
          return rgba;
        };
        for(const [label,t,camera] of [
          ['front',0,{...lens.camera(0),yaw:0,pitch:0,roll:0}],
          ['oblique',0,lens.camera(0)],
          ['rear',0,{...lens.camera(0),yaw:155}],
          ['exploded',1,lens.camera(1)]
        ]) {
          const a=read(lens.scene,t,camera),b=read(copy,t,camera);
          const hist=new Uint32Array(256);
          let count=0,total=0,large=0,worst=0;
          for(let i=0;i<a.length;i+=4) {
            if (!a[i+3] && !b[i+3]) continue;
            count++;
            let peak=0;
            for(let j=0;j<4;j++) {
              const error=Math.abs(a[i+j]-b[i+j]);
              total+=error;
              peak=Math.max(peak,error);
            }
            if(peak>8) large++;
            hist[peak]++;
            worst=Math.max(worst,peak);
          }
          if(count<10000) throw Error('Not enough foreground pixels');
          let p99=0,sum=hist[0];
          while(sum<count*.99) sum+=hist[++p99];
          poses.push({label,count,meanPerChannel:+(total/(4*count)).toFixed(4),p99MaxChannel:p99,
            over8:large,percentOver8:+(100*large/count).toFixed(3),worst});
        }
        return {width:w,height:h,sglBytes:data.length,poses};
      } finally { studio.dispose(); }
    });
  } finally { await page.close(); }
}
