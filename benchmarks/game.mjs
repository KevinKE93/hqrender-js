import { build } from 'esbuild';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { summarize } from './statistics.mjs';

const smoke=process.argv.includes('--smoke');
const config={width:1280,height:720,frames:18,warmup:smoke?1:3,rounds:smoke?1:30};
const current=await build({entryPoints:['benchmarks/three/game.js'],write:false,bundle:true,minify:true,target:'es2022'});
const win=process.platform==='win32';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || (win?'msedge':undefined),
  args:['--enable-webgl',...(win?['--use-angle=d3d11']:[])]});
try {
  const report={browser:browser.version(),smoke,...config,loads:{}};
  await mkdir('dist/game',{recursive:true});
  for(const dense of [false,true]) {
    const name=dense?'rush':'sprint';
    const page=await browser.newPage({offline:true,deviceScaleFactor:1});
    await page.addScriptTag({content:current.outputFiles[0].text});
    const {images,samples,...stats}=await page.evaluate(opts=>window.game(opts),{...config,dense});
    await page.close();
    const load=report.loads[name]={...stats,results:{}};
    console.log(name,stats.parts,'parts',stats.triangles,'triangles',stats.moving,'moving parts');
    for(const [id,pairs] of Object.entries(samples)) {
      const result=load.results[id]=summarize(pairs);
      const {draws,triangles}=stats.checks[id].probes[0];
      console.log(id,draws,triangles,...(smoke?[]:[result.submit.median,result.frame.median]));
      const file=dense && id==='hq'?'game':name+'-'+id;
      await writeFile('dist/game/'+file+'.png',Buffer.from(images[id],'base64'));
    }
  }
  await writeFile('dist/game/results.json',JSON.stringify(report,null,2)+'\n');
} finally { await browser.close(); }
