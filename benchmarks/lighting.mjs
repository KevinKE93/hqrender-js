// Isolate SDK versions in one bundle. Optional roots are trusted local source trees.
import { resolve, join } from 'node:path';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const args=process.argv.slice(2);
function arg(name) {
  if (!args.includes(name)) return null;
  const value=args[args.indexOf(name)+1];
  if (!value || value.startsWith('--')) throw Error('Missing value for '+name);
  return value;
}
const cases=['race','shapes','lens'];
const selected=arg('--case');
if (selected && !cases.includes(selected)) throw Error('--case must be race, shapes or lens');
const patch=arg('--patch'),stable=arg('--stable');
const smoke=args.includes('--smoke');
const out=resolve('dist',smoke?'lighting-smoke':'lighting');
await mkdir(out,{recursive:true});
const entry=root=>resolve(root??'.','src/index.js');
const bundle=await build({
  entryPoints:['benchmarks/three/lighting.js'],bundle:true,minify:true,write:false,target:'es2022',
  alias:{'stable-renderer':entry(stable),'patch-renderer':entry(patch)}
});
const runs=smoke?1:3;
const options={stable:!!stable,patch:!!patch,warmup:smoke?0:4,rounds:smoke?0:24};
const jobs=selected?[selected]:cases;
const data={runs,options,smoke,externalHDR:!!arg('--hdr')};
for(let pass=0;pass<runs;pass++){
  const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':undefined),
    args:['--enable-webgl',...(process.platform==='win32'?['--use-angle=d3d11']:[])]});
  try{
    data.browser=browser.version();
    for(const job of jobs){
      const page=await browser.newPage({offline:true,deviceScaleFactor:1});
      page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,300))});
      await page.addScriptTag({content:bundle.outputFiles[0].text});
      const hdr=job==='lens' && arg('--hdr') ? (await readFile(arg('--hdr'))).toString('base64'):null;
      const outputs=await page.evaluate(({name,options})=>window[name+'Test'](options),{name:job,options:{...options,pass,hdr}});
      await page.close();
      const series=data[job]??={};
      for (const [id,{png,times,...rest}] of Object.entries(outputs)){
        if(!pass&&png)await writeFile(join(out,job+'-'+id+'.png'),Buffer.from(png.split(',')[1],'base64'));
        const row=series[id]??={...rest,times:[]};
        if(times)row.times.push(...times);
      }
      if(outputs.stable&&outputs.classic)assert.equal(outputs.stable.png===outputs.classic.png,true,job+' changed default pixels');
      console.log(job,'pass',pass+1);
    }
  }finally{await browser.close()}
}
for(const job of jobs)for(const [name,row] of Object.entries(data[job])){
  if(!row.times.length)continue;
  const quant=(i,q)=>{
    const a=row.times.map(t=>t[i]).sort((a,b)=>a-b);
    return +(q===.5?(a[a.length/2-1]+a[a.length/2])/2:a[Math.ceil(a.length*q)-1]).toFixed(5);
  };
  row.gpu=quant(0,.5);row.gpuP95=quant(0,.95);row.elapsed=quant(1,.5);
  console.log(job,name,row.gpu,row.gpuP95,row.elapsed,row.stats?.shadowDraws);
}
await writeFile(join(out,(selected||'results')+'.json'),JSON.stringify(data,null,2)+'\n');
