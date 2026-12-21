import { build } from 'esbuild';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { previousRenderer, baseline } from './reference.mjs';

const smoke=process.argv.includes('--smoke');
const old=await previousRenderer();
const [{text}]=(await build({entryPoints:['benchmarks/three/gpu.js'],bundle:true,write:false,minify:true,target:'es2022'})).outputFiles;
const win=process.platform==='win32', runs=smoke?1:3;
const report={baseline,runs,frames:24,rounds:smoke?3:36,width:1600,height:1200,results:{}};
const {results}=report;
for(let pass=0;pass<runs;pass++){
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(win?'msedge':undefined),
    args:['--enable-webgl',...(win?['--use-angle=d3d11']:[])]});
  try {
    report.browser=browser.version();
    const page=await browser.newPage({offline:true,deviceScaleFactor:1});
    for(const content of [old,text]) await page.addScriptTag({content});
    const {frames,rounds,width,height}=report;
    const data=await page.evaluate(opts=>window.gpuTimes(opts),{frames,rounds,width,height,pass});
    for(const [mode,samples] of Object.entries(data)) {
      const group=results[mode]??={};
      for (const [id,values] of Object.entries(samples)) {
        const row=group[id]??={samples:[]};
        row.samples.push(...values);
        const sorted=[...row.samples].sort((a,b)=>a-b), n=sorted.length;
        row.median=(sorted[(n-1)>>1]+sorted[n>>1])/2;
        row.p95=sorted[Math.ceil(.95*n)-1];
      }
    }
  } finally { await browser.close(); }
}
for(const [mode,group] of Object.entries(results)) {
  console.log(mode,'ms',Object.entries(group).map(([id,r])=>[id,r.median,r.p95]));
}
await mkdir('dist/gpu',{recursive:true});
await writeFile('dist/gpu/'+(smoke?'smoke':'results')+'.json',JSON.stringify(report)+'\n');
