import { build } from 'esbuild';
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { previousRenderer,baseline,summarize } from './reference.mjs';

const dir='dist/products';
const width=1200,height=900,frames=12,rounds=process.argv.includes('--smoke')?3:45;
await mkdir(dir,{recursive:true});
const old=await previousRenderer();
const current=await build({entryPoints:['benchmarks/three/products.js'],write:false,bundle:true,minify:true,target:'es2022'});
const win=process.platform==='win32';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || (win?'msedge':undefined),
  args:['--enable-webgl',...(win?['--use-angle=d3d11']:[])]});
const report={browser:browser.version(),baseline,width,height,frames,rounds,models:{}};
try {
  for (const name of ['WaterBottle','MetalRoughSpheres']) {
    const page=await browser.newPage({offline:true,deviceScaleFactor:1});
    try {
      const body=await readFile('dist/assets/'+name+'.glb');
      const origin='http://localhost/';
      await page.route('**/*',route=>{
        const url=route.request().url();
        if(url===origin) return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
        if(url===origin+name+'.glb') return route.fulfill({contentType:'model/gltf-binary',body});
        return route.abort();
      });
      await page.goto(origin);
      for(const content of [old,current.outputFiles[0].text]) await page.addScriptTag({content});
      const {samples,images}=await page.evaluate(opts=>window.benchmarkModel(opts),{name,width,height,frames,rounds});
      const measurements=report.models[name]={};
      for(const [step,values] of Object.entries(samples)){
        const row=measurements[step]={};
        for(const [key,data] of Object.entries(values)) {
          row[key]=summarize(data);
        }
        console.log(name,step,...Object.values(row).map(r=>r.frame.median));
      }
      for(const [key,data] of Object.entries(images)){
        await writeFile(dir+'/'+name+'-'+key+'.png',Buffer.from(data,'base64'));
      }
      const sheet=await page.evaluate(compareView,{name,images,width,height});
      await writeFile(dir+'/'+name+'.png',Buffer.from(sheet,'base64'));
    } finally { await page.close(); }
  }
  await writeFile(dir+'/results.json',JSON.stringify(report)+'\n');
} finally { await browser.close(); }

async function compareView({name,images,width,height}) {
  const col=name==='WaterBottle'?680:1120;
  const out=document.createElement('canvas');
  const cw=out.width=4*col+32,ch=out.height=2*height+256;
  const c=out.getContext('2d',{willReadFrequently:true});
  c.fillStyle='#0e1622';
  c.fillRect(0,0,cw,ch);
  for (const [j,id] of ['current','three'].entries()) {
    const top=j*(height+128);
    c.font='bold 54px Arial';
    c.fillStyle='#f5f7ff';
    c.fillText(j?'Three.js':'HQRender.js',35,top+81);
    const seen=new Set();
    for(const [i,step] of ['clay','material','lighting','shadows'].entries()){
      const x=4+i*(col+8);
      const img=new Image();
      const data=images[id+'-'+step];
      seen.add(data);
      img.src='data:image/png;base64,'+data;
      await img.decode();
      c.drawImage(img,(width-col)/2,0,col,height,x,top+128,col,height);
      c.fillStyle='#e6edf8';
      c.font='bold 40px Arial';
      const title=['Clay','Material','HDR light','HDR + shadows'][i];
      c.fillText(title,x+col-c.measureText(title).width-20,top+81);
    }
    if(seen.size!==4) throw Error('Two conditions rendered identical images');
  }
  return out.toDataURL().split(',')[1];
}
