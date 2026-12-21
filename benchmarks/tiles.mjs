import { build } from 'esbuild';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { previousRenderer, baseline, summarize } from './reference.mjs';

const old=await previousRenderer();
const current=await build({entryPoints:['benchmarks/three/tiles.js'],write:false,bundle:true,minify:true,target:'es2022'});
const win=process.platform==='win32';
const b=await chromium.launch({channel:process.env.BROWSER_CHANNEL || (win?'msedge':undefined),
  args:['--enable-webgl',...(win?['--use-angle=d3d11']:[])]});
try {
  const page=await b.newPage({offline:true,deviceScaleFactor:1});
  for(const content of [old,current.outputFiles[0].text]) await page.addScriptTag({content});
  const config={frames:12,rounds:40};
  const {samples,draws}=await page.evaluate(opts=>window.tiles(opts),config);
  const report={browser:b.version(),baseline,...config,draws,results:{}};
  for (const [name,data] of Object.entries(samples)){
    const result=report.results[name]=summarize(data);
    console.log(name,draws[name],result.submit.median,result.frame.median);
  }
  await mkdir('dist/tiles',{recursive:true});
  await writeFile('dist/tiles/results.json',JSON.stringify(report)+'\n');
} finally { await b.close(); }
