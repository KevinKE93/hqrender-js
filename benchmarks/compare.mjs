import { createServer } from 'node:http';
import { once } from 'node:events';
import { strict as assert } from 'node:assert';
import { gzipSync } from 'node:zlib';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createLens } from '../examples/lens.js';
import { encodeGLB } from '../src/export.js';

const all = ['hqrender','three','babylon','model-viewer','threepipe','filament'];
const names = process.argv.slice(2).filter(arg=>all.includes(arg));
const entries = names.length ? names : all;
const runs = process.argv.includes('--smoke') ? 1 : 6;
const quality = process.argv.includes('--quality');
const dir = quality ? 'dist/quality' : 'dist/comparison';
await mkdir(dir,{recursive:true});
const {scene} = createLens();
const {bytes} = await encodeGLB(scene,{metersPerUnit:.001});
const triangles=scene.parts.reduce((n,p)=>n+p.indices.length/3,0);
const gzip = bytes=>gzipSync(bytes,{level:9});
const assets=new Map();
const results={};
for(const name of entries) {
  const file=name==='hqrender'?'benchmarks/hqrender.js':'benchmarks/'+name+'/entry.js';
  const result=await build({entryPoints:[file],write:false,bundle:true,minify:true,
    format:'esm',platform:'browser',target:'es2022',legalComments:'inline',logLevel:'silent'});
  const files=new Map([['/entry.js',result.outputFiles[0].contents]]);
  if(name==='filament') for(const ext of ['js','wasm']){
    const path='filament.'+ext;
    files.set('/'+path,await readFile('benchmarks/filament/node_modules/filament/'+path));
  }
  let size=0, compressed=0;
  const payload=new Map();
  for(const [path,body] of files){
    const data=gzip(body);
    size+=body.byteLength;
    compressed+=data.length;
    payload.set(path,data);
  }
  assets.set(name,payload);
  const pkg=JSON.parse(await readFile(name==='hqrender'?'package.json':'benchmarks/'+name+'/package.json','utf8'));
  const versions=name==='hqrender'?{[pkg.name]:pkg.version}:pkg.dependencies;
  results[name]={versions,bytes:size,gzip:compressed,samples:[]};
}

const html='<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">'+
  '<style>*{margin:0}#app{width:800px;height:600px;background:#202734}canvas{display:block}</style><div id="app"></div>';
let active, requests;
const server=createServer((req,res)=>{
  const path=req.url;
  const entry=assets.get(active).get(path);
  requests.push(path);
  const headers={'Cache-Control':'no-store'};
  if(path==='/') return res.writeHead(200,{...headers,'Content-Type':'text/html'}).end(html);
  if(path==='/lens.glb') return res.writeHead(200,{...headers,'Content-Type':'model/gltf-binary',
    'Content-Length':bytes.byteLength}).end(bytes);
  if(entry) return res.writeHead(200,{...headers,'Content-Type':path.endsWith('.wasm')?
    'application/wasm':'text/javascript','Content-Encoding':'gzip','Content-Length':entry.length}).end(entry);
  res.writeHead(404).end();
});

async function trial(browser,origin,name,index,scale=1) {
  active=name;
  requests=[];
  const page=await browser.newPage({viewport:{width:800*scale,height:600*scale},deviceScaleFactor:1,serviceWorkers:'block'});
  const errors=[];
  try {
    page.setDefaultTimeout(20000);
    page.on('pageerror',e=>errors.push(e.message.slice(0,240)));
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,240));});
    await page.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.origin===origin || ['blob:','data:'].includes(url.protocol)) return r.continue();
      errors.push('Unexpected network request '+url.origin);
      return r.abort();
    });
    await page.goto(origin);
    if (quality) {
      await page.evaluate(()=>{
        const el=document.querySelector('#app');
        el.style.width='100vw';
        el.style.height='100vh';
      });
    }
    const timing=await page.evaluate(async()=>{
      // Include dynamic import, JS evaluation, fetching the GLB and the
      // adapter's load promise. The same two frame boundaries follow each.
      const frame=()=>new Promise(requestAnimationFrame);
      const entered=performance.now();
      const {mount}=await import('/entry.js');
      const imported=performance.now();
      const timeout=new Promise((_,reject)=>setTimeout(()=>reject(Error('Viewer startup timed out')),18000));
      window.release=await Promise.race([mount(document.querySelector('#app'),location.origin+'/lens.glb'),timeout]);
      await frame();
      await frame();
      return {importMs:+(imported-entered).toFixed(1),readyMs:+(performance.now()-entered).toFixed(1)};
    });
    if (quality) {
      await page.waitForTimeout(650);
      const canvas=await page.evaluate(()=>{
        const root=document.querySelector('model-viewer')?.shadowRoot ?? document;
        const canvas=root.querySelector('canvas');
        return [canvas?.width,canvas?.height];
      });
      assert.deepEqual(canvas,[800*scale,600*scale],'Unexpected canvas dimensions');
      const frame=await page.screenshot();
      await page.evaluate(()=>window.release());
      assert.deepEqual(errors,[]);
      await writeFile(dir+'/'+name+'-'+scale+'x.png',frame);
      return frame;
    }
    await page.waitForTimeout(300);
    const initial=await page.screenshot();
    if(index===0) await writeFile(dir+'/'+name+'.png',initial);
    await page.mouse.move(378,295);
    await page.mouse.down();
    await page.mouse.move(498,335,{steps:14});
    await page.mouse.up();
    await page.waitForTimeout(250);
    const moved=await page.screenshot();
    if(index===0) await writeFile(dir+'/'+name+'-drag.png',moved);
    await page.mouse.wheel(0,-160);
    await page.waitForTimeout(250);
    const zoomed=await page.screenshot();
    const pixels=await page.evaluate(async images=>{
      const canvas=document.createElement('canvas');
      canvas.width=800; canvas.height=600;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const data=[];
      for(const str of images){
        const blob=await (await fetch('data:image/png;base64,'+str)).blob();
        const b=await createImageBitmap(blob);
        ctx.drawImage(b,0,0);
        data.push(ctx.getImageData(0,0,800,600).data);
        b.close();
      }
      let dark=255,bright=0,changed=0,zoom=0;
      for(let y=90;y<510;y++) for(let x=120;x<680;x++){
        const i=(y*800+x)*4;
        const v=data[0][i+1];
        dark=Math.min(dark,v);bright=Math.max(bright,v);
        if(Math.abs(v-data[1][i+1])>12) changed++;
        if(Math.abs(data[1][i+1]-data[2][i+1])>12) zoom++;
      }
      return {contrast:bright-dark,changed,zoom};
    },[initial,moved,zoomed].map(bytes=>bytes.toString('base64')));
    assert.equal(await page.evaluate(async()=>{
      await window.release();
      return document.querySelector('#app').childElementCount;
    }),0,'A viewer did not remove its elements');
    assert.ok(requests.includes('/lens.glb'),'No lens load');
    assert.deepEqual(errors,[]);
    assert(pixels.contrast>40 && pixels.changed>1000 && pixels.zoom>500,'Check visible output and controls '+JSON.stringify(pixels));
    console.log(index,name,results[name].gzip,timing,pixels);
    if(index>=0) results[name].samples.push({...timing,...pixels});
  } catch(err) {
    console.error(name,errors,requests.map(x=>x.slice(0,80)),err.message.slice(0,450));
    process.exitCode=1;
  } finally {await page.close();}
}

let browser;
try {
  server.listen(0,'localhost');
  await once(server,'listening');
  const origin='http://localhost:'+server.address().port;
  const win=process.platform==='win32';
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || (win?'msedge':undefined),
    args:['--enable-webgl',...(win?['--use-angle=d3d11']:[])]});
  console.log({engine:browser.version(),triangles,bytes:bytes.byteLength});
  if (quality) {
    const {measureQuality,measurePacking}=await import('./quality.mjs');
    const data={browser:browser.version(),triangles,glbBytes:bytes.byteLength,results:{}};
    for (const name of entries) {
      const frames=[];
      for (const scale of [1,2,4]) {
        const frame=await trial(browser,origin,name,0,scale);
        assert(frame,name+' '+scale+'x capture failed');
        frames.push(frame);
      }
      const metrics=await measureQuality(browser,frames,dir,name);
      data.results[name]={versions:results[name].versions,...metrics};
      console.log(name,metrics);
    }
    if (entries.includes('hqrender')) {
      data.packing=await measurePacking(browser,build);
      console.table(data.packing.poses);
    }
    await writeFile(dir+'/quality.json',JSON.stringify(data,null,2)+'\n');
  } else {
    // Rotate order. Each adapter gets a fresh context, no HTTP cache, one
    // unreported warm-up and one run at each position in the full rotation.
    for(let run=runs>1?-1:0;run<runs;run++) {
      for(let j=0;j<entries.length;j++) await trial(browser,origin,entries[(j+Math.max(0,run))%entries.length],run);
      if(process.exitCode) break;
    }
    function median(values) {
      const a=values.sort((x,y)=>x-y);
      return +((a[(a.length-1)>>1]+a[a.length>>1])/2).toFixed(1);
    }
    if(!process.exitCode){
      const meta={browser:browser.version(),triangles,glbBytes:bytes.byteLength,runs};
      for(const row of Object.values(results))
        row.medianMs=median(row.samples.map(s=>s.readyMs));
      console.table(Object.fromEntries(entries.map(name=>[name,{gzip:results[name].gzip,medianMs:results[name].medianMs}])));
      await writeFile(dir+'/results.json',JSON.stringify({meta,results},null,2)+'\n');
    }
  }
} finally {
  await browser?.close();
  server.close();
  server.closeAllConnections();
}
