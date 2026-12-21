// Render one product, with the camera, lights and every other material fixed.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../',import.meta.url));
const entries = [
  ['gold','Gold'], ['brushedSteel','Brushed steel'], ['ceramic','Ceramic'],
  ['leather','Leather'], ['glass','Glass'], ['mattePlastic','Matte plastic']
];
const {outputFiles} = await build({
  stdin:{resolveDir:root,contents:`
    import { createStudio, materialPreset } from './src/index.js';
    import { createSpeaker } from './examples/finishes.js';
    import { createGallery } from './examples/lighting.js';
    Object.assign(window,{createStudio,materialPreset,createSpeaker,createGallery});
  `},
  format:'iife', bundle:true, write:false
});
const browser = await chromium.launch({
  channel:process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined)
});
try {
  const page = await browser.newPage({offline:true,viewport:{width:2220,height:1460},deviceScaleFactor:1});
  await page.setContent(`<!doctype html><meta charset="utf-8">
    <style>
      body { margin:0; padding:0 44px 20px; color:#f3f7ff; background:#0c1626; font:40px 'Segoe UI',Arial,sans-serif }
      header { height:140px; display:flex; align-items:center; justify-content:space-between }
      h1 { font-size:62px; font-weight:600; letter-spacing:-1.6px; margin:0 }
      small { font:32px Consolas,monospace; color:#b0c2db }
      main { display:grid; grid-template-columns:repeat(3,696px); gap:24px 22px }
      figure { margin:0 }
      canvas { display:block }
      figcaption { text-align:center; font-weight:600; line-height:98px }
    </style>
    <header><h1>One speaker, six finishes</h1>
      <small>Same camera · Same lighting</small></header>
    <main>${entries.map(([,label])=>`<figure><canvas width="696" height="540"></canvas>
      <figcaption>${label}</figcaption></figure>`).join('')}</main>`);
  await page.addScriptTag({content:outputFiles[0].text});
  const stats = await page.evaluate(entries=>{
    const canvas = document.createElement('canvas');
    const studio = createStudio(canvas,{
      camera:{target:[0,-1,2],distance:458,yaw:29,pitch:20,fov:18},
      lighting:{
        environment:createGallery(),rotation:-4,exposure:1,
        key:.95,fill:.53,rim:.63,shadowStrength:.82,
        ambient:1.1,diffuse:.95,specular:.88,reflection:1.08
      },
      samples:4, shadowMapSize:2048
    });
    try {
      studio.setScene(createSpeaker(materialPreset('gold'),{floor:true}));
      const tiles = document.querySelectorAll('canvas');
      const {width,height} = tiles[0];
      studio.resize(width,height,2);
      return entries.map(([name],i)=>{
        studio.setMaterial('shell',materialPreset(name));
        const frame = studio.render();
        if (frame.width!==2*width || frame.height!==2*height || !frame.triangles)
          throw Error('Unexpected render size or empty scene for ' + name);
        const ctx=tiles[i].getContext('2d');
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(canvas,0,0,width,height);
        return {name,triangles:frame.triangles,samples:frame.samples,draws:frame.draws};
      });
    } finally { studio.dispose(); }
  },entries);
  const file = new URL('./screenshots/finishes.png',import.meta.url);
  await writeFile(file,await page.screenshot());
  console.log('Wrote benchmarks/screenshots/finishes.png',stats);
} finally { await browser.close(); }
