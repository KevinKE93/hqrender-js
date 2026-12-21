import { build } from 'esbuild';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';

// Both renderers run in the same process. Read a pixel after each batch to
// wait for the GPU without turning every draw into a synchronization point.
const reference = process.argv.includes('--previous');
async function bundle(old) {
  const cache = new Map();
  const plugins = old ? [{
    name:'reference',setup(build) {
      build.onLoad({filter:/[\\/]src[\\/][a-z.]+\.js$/}, ({path}) => {
        const file = 'src/'+path.split(/[\\/]/).at(-1);
        if (!cache.has(file)) cache.set(file,execFileSync('git',['show','v0.1.0-alpha.3:'+file],{encoding:'utf8'}));
        return {contents:cache.get(file),resolveDir:process.cwd()+'/src'};
      });
    }
  }] : [];
  const result = await build({
    stdin:{contents:`import {createStudio} from './src/index.js';
      import {createLens} from './examples/lens.js';
      window.${old?'previous':'current'} = createStudio;
      window.lens = createLens;`, resolveDir:process.cwd()},
    bundle:true, minify:true, write:false, plugins
  });
  return result.outputFiles[0].text;
}

const win = process.platform==='win32';
const browser = await chromium.launch({
  channel:process.env.BROWSER_CHANNEL || (win?'msedge':undefined),
  args:['--enable-webgl',...(win?['--use-angle=d3d11']:[])]
});
try {
  const page = await browser.newPage({offline:true});
  await page.addScriptTag({content:await bundle(false)});
  if (reference) await page.addScriptTag({content:await bundle(true)});
  console.log('Chromium',browser.version());
  const report = await page.evaluate(compare=>{
    function grid(size) {
      const positions = new Float32Array([-.4,-.4,0, .4,-.4,0, .4,.4,0, -.4,.4,0]);
      const normals = new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]);
      const indices = new Uint16Array([0,1,2,0,2,3]);
      const parts = Array.from({length:size*size},(_,i)=>({
        id:'tile'+i, positions,normals,indices,material:'finish',
        position:[i%size-(size-1)/2,Math.floor(i/size)-(size-1)/2,0]
      }));
      return {scene:{parts,materials:{finish:{color:[.22,.32,.47],metalness:.8}}}};
    }
    function runner(sample, camera, width, height, old, simple=false) {
      const canvas = document.createElement('canvas');
      const render = (old ? window.previous : window.current)(canvas,{
        camera, samples:4, occlusion:true, instancing:!simple, culling:!simple
      });
      const gl = canvas.getContext('webgl2'), pixel = new Uint8Array(4);
      render.resize(width,height,1);
      render.setScene(sample.scene);
      function run(n) {
        const start = performance.now();
        let stats;
        for(let i=0;i<n;i++) {
          render.setCamera({yaw:camera.yaw+i*.45});
          stats = render.render();
        }
        gl.readPixels(width>>1,height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        const ms = (performance.now()-start)/n;
        if(gl.getError()!==gl.NO_ERROR || !pixel[3]) throw Error('Invalid benchmark frame');
        return {ms,stats};
      }
      run(8);
      return {run,dispose:render.dispose};
    }
    const item = window.lens(), tiles = grid(48);
    const summary = [];
    for (const [label,sample,camera,w,h] of [
      ['product',item,item.camera(0),1920,1080],
      ['grid',tiles,{distance:104,yaw:0},960,960],
      ['partial',tiles,{distance:45,yaw:0},960,960]
    ]) {
      const pair = [runner(sample,camera,w,h,compare,!compare),runner(sample,camera,w,h,false)];
      try {
        const ms = [[],[]], frames=[];
        for (let k=0;k<11;k++) {
          for (const which of k%2 ? [1,0] : [0,1]) {
            const result = pair[which].run(12);
            ms[which].push(result.ms);
            frames[which] = result.stats;
          }
        }
        for (let i=0;i<2;i++) {
          const times = ms[i].sort((a,b)=>a-b);
          const {draws,triangles,culled=0,instancedDraws=0,samples} = frames[i];
          summary.push({label, path:i?'default':compare?'alpha.3':'no batching or culling',
            draws,triangles,culled,instancedDraws,samples,
            medianMs:+times[5].toFixed(3),p90Ms:+times[9].toFixed(3)});
        }
      } finally { for (const r of pair) r.dispose(); }
    }
    return summary;
  },reference);
  console.table(report);
  if (process.argv.includes('--json')) await writeFile('dist/benchmark.json',JSON.stringify(report,null,2));
  assert.equal(report[0].triangles,report[1].triangles);
  assert.equal(report[2].triangles,report[3].triangles);
  assert(report[3].draws<report[2].draws && report[5].culled>0);
} finally { await browser.close(); }
