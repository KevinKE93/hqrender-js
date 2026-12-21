import { build } from 'esbuild';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

import { previousRenderer, baseline, summarize } from './reference.mjs';

const old=await previousRenderer();
const dir='dist/orbit';
await mkdir(dir,{recursive:true});
const {outputFiles}=await build({entryPoints:['benchmarks/three/orbit.js'],write:false,bundle:true,minify:true,target:'es2022'});
const win=process.platform==='win32';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || (win?'msedge':undefined),
  args:['--enable-webgl',...(win?['--use-angle=d3d11']:[])]});
try {
  const report={browser:browser.version(),baseline,frames:24,rounds:64,yaw:34,results:[]};
  for(const [width,height] of [[800,600],[1600,1200]]) {
    const page=await browser.newPage({offline:true,deviceScaleFactor:1});
    await page.addScriptTag({content:old});
    await page.addScriptTag({content:outputFiles[0].text});
    const {frames,rounds,yaw}=report;
    const data=await page.evaluate(opts=>window.orbit(opts),{width,height,frames,rounds,yaw});
    if (width===1600) {
      const {hero,detail,contrast}=await page.evaluate(plates,data.shots);
      report.contrast=contrast;
      for (const [name,png] of Object.entries({hero,detail}))
        await writeFile(dir+'/'+name+'.png',Buffer.from(png,'base64'));
    }
    await page.close();
    if (data.bytes!==5082628) throw Error('Lens model changed');
    report.glbBytes=data.bytes;
    const results={};
    for(const [id,ms] of Object.entries(data.times)) {
      results[id]=summarize(ms);
      await writeFile(dir+'/'+id+'-'+width+'.png',Buffer.from(data.shots[id],'base64'));
      console.log(width,id,results[id].frame.median,results[id].frame.p95,results[id].submit.median);
    }
    report.results.push({width,height,results});
  }
  await writeFile(dir+'/orbit.json',JSON.stringify(report)+'\n');
} finally { await browser.close(); }

// Keep every crop at the original pixel scale. Both headline renders use
// the same coordinates. No color adjustment, sharpening or retouching.
async function plates(shots) {
  const ids=['hqrender','three','room'];
  const frames=await Promise.all(ids.map(async name=>{
    const image=new Image();
    image.src='data:image/png;base64,'+shots[name];
    await image.decode();
    return image;
  }));
  const sheet=(width,height)=>{
    const el=document.createElement('canvas');
    el.width=width;
    el.height=height;
    const c=el.getContext('2d',{willReadFrequently:true});
    c.fillStyle='#151c27';
    c.fillRect(0,0,width,height);
    return c;
  };
  const label=(c,x,y,text,size,color,weight)=>{
    c.font=weight+' '+size+'px Arial, sans-serif';
    c.fillStyle=color;
    c.fillText(text,x,y);
  };
  const hero=sheet(2304,1136);
  const detail=sheet(1296,596);
  const contrast={};
  frames.forEach((frame,i)=>{
    if (i<2) {
      const x=i*1152;
      hero.drawImage(frame,208,160,1152,976,x,136,1152,976);
      label(hero,x+66,96,i?'Three.js':'HQRender.js',48,'#f5f6fa',700);
      label(hero,x+(i?297:394),95,i?'Two directional lights + hemisphere':'Built-in studio lighting',36,'#bcc9d9',400);
    }
    const x=i*432;
    label(detail,x+16,42,['HQRender.js','Three.js  /  lights','Three.js  /  room'][i],30,'#f5f6fa',700);
    detail.drawImage(frame,436,471,432,268,x,60,432,268);
    detail.drawImage(frame,814,332,432,268,x,328,432,268);

    const region=sheet(1600,1200);
    region.drawImage(frame,0,0);
    function span(x,y,w,h) {
      const data=region.getImageData(x,y,w,h).data;
      const sorted=Array.from({length:w*h},(_,p)=>
        .2126*data[p*4]+.7152*data[p*4+1]+.0722*data[p*4+2]).sort((a,b)=>a-b);
      const at=q=>sorted[Math.ceil(w*h*q)-1];
      return {p05:+at(.05).toFixed(2),p95:+at(.95).toFixed(2),span:+(at(.95)-at(.05)).toFixed(2)};
    }
    contrast[ids[i]]={knurl:span(1148,570,56,100),glass:span(650,595,100,85)};
  });
  hero.fillStyle='#435064';
  hero.fillRect(1151,0,2,1136);
  const png=c=>c.canvas.toDataURL().split(',')[1];
  return {hero:png(hero),detail:png(detail),contrast};
}
