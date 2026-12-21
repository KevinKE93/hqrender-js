import { build } from 'esbuild';
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { summarize } from './statistics.mjs';

const dir = 'dist/spheres';
const smoke = process.argv.includes('--smoke');
const cases = [
  { name:'ceramic', material:'ceramic', segments:128, light:'gallery', title:'Ceramic' },
  { name:'gold', material:'gold', segments:128, light:'gallery', title:'Gold' },
  { name:'glass', material:'glass', segments:128, light:'gallery', title:'Glass' },
  { name:'dusk', material:'glass', segments:128, light:'dusk', title:'Dusk HDR' },
  { name:'low', material:'glass', segments:16, light:'gallery', title:'Glass · Low' },
  { name:'high', material:'glass', segments:768, light:'gallery', title:'Glass · High' }
];
const options = { width:1200, height:900, frames:12, warmup:smoke?2:6, rounds:smoke?3:46, cases };
const version = async file => JSON.parse(await readFile(file,'utf8')).version;
const current = await version('package.json'), three = await version('benchmarks/three/node_modules/three/package.json');
const bundle = await build({ entryPoints:['benchmarks/three/spheres.js'], write:false,
  bundle:true, minify:true, target:'es2022' });
await mkdir(dir,{ recursive:true });
const win = process.platform==='win32';
const browser = await chromium.launch({
  channel:process.env.BROWSER_CHANNEL || (win?'msedge':undefined),
  args:['--enable-webgl', ...(win?['--use-angle=d3d11']:[])]
});
try {
  const page = await browser.newPage({ offline:true, deviceScaleFactor:1 });
  try {
    await page.addScriptTag({ content:bundle.outputFiles[0].text });
    const { measurements, images } = await page.evaluate(opts=>window.spheres(opts),options);
    const report = { browser:browser.version(), current, three, smoke, samples:4, ...options, measurements };
    const fixed = measurements.glass.triangles - measurements.glass.shell;
    for (const { name, segments } of cases) {
      const row = measurements[name];
      if (row.shell!==segments*(segments-2) || row.triangles!==row.shell+fixed)
        throw Error('Unexpected triangle count for '+name);
      for (const key of ['current','three']) {
        if (row[key].length!==options.rounds) throw Error('Incomplete samples for '+name);
        row[key] = summarize(row[key]);
      }
      console.log(name,row.triangles,'triangles',...(smoke?[]:[row.current.frame.median,row.three.frame.median]));
    }
    const sheet = await page.evaluate(compose,{ ...options, images });
    await writeFile(dir+'/spheres.png',Buffer.from(sheet,'base64'));
    await writeFile(dir+'/results.json',JSON.stringify(report)+'\n');
  } finally { await page.close(); }
} finally { await browser.close(); }

async function compose({ width, height, cases, images }) {
  const col=810, gap=8, header=112, bar=92;
  const out = document.createElement('canvas');
  out.width = (col+gap)*cases.length+gap;
  out.height = 2*(height+header+bar)+gap;
  const c = out.getContext('2d',{ willReadFrequently:true });
  c.fillStyle = '#0c1522';
  c.fillRect(0,0,out.width,out.height);
  for (const [row,id] of ['current','three'].entries()) {
    const y = row*(height+header+bar);
    c.fillStyle = '#f2f6ff';
    c.font = 'bold 58px Arial';
    c.fillText(row?'Three.js':'HQRender.js',32,y+77);
    c.fillStyle = '#a7bfd3';
    c.font = '46px Arial';
    const note = '1200 × 900    /    4× MSAA    /    Glass uses alpha blending';
    c.fillText(note,out.width-32-c.measureText(note).width,y+76);
    const seen = new Set();
    for (const [i,{ name,title,segments }] of cases.entries()) {
      const x = gap+i*(col+gap);
      const image = new Image(), src = images[id+'-'+name];
      seen.add(src);
      image.src = 'data:image/png;base64,'+src;
      await image.decode();
      if (image.width!==width || image.height!==height) throw Error('Unexpected render size');
      c.drawImage(image,(width-col)/2,0,col,height,x,y+header,col,height);
      const label = y+header+height+61;
      c.font = 'bold 48px Arial';
      c.fillStyle = name==='glass'?'#98eed9':'#eff5fd';
      c.fillText(title,x+20,label);
      const grid = segments+' × '+segments/2;
      c.font = '42px Arial';
      c.fillStyle = '#a7bfd3';
      c.fillText(grid,x+col-20-c.measureText(grid).width,label);
    }
    if (seen.size!==cases.length) throw Error('Duplicate '+id+' images');
  }
  return out.toDataURL().split(',')[1];
}
