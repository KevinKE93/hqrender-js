// Lay out existing screenshots at native size, without rerunning the benchmark.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const entries = [
  ['hqrender', 'HQRender.js'], ['three', 'Three.js'], ['babylon', 'Babylon.js'],
  ['model-viewer', 'model-viewer'], ['threepipe', 'Threepipe'], ['filament', 'Filament Web']
];
const shot = name => new URL('./screenshots/' + name + '.png', import.meta.url);
const {meta} = JSON.parse(await readFile(new URL('./results.json',import.meta.url),'utf8'));
const dataURL = bytes => 'data:image/png;base64,' + bytes.toString('base64');
const panels = await Promise.all(entries.map(async ([key,name]) =>
  `<figure><div><img alt="${name}" src="${dataURL(await readFile(shot(key)))}"></div>
    <figcaption>${name}</figcaption></figure>`));
const browser = await chromium.launch({
  channel:process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined)
});
try {
  const page = await browser.newPage({offline:true, viewport:{width:2220,height:1540}, deviceScaleFactor:1});
  await page.setContent(`<!doctype html><meta charset="utf-8">
    <style>
      body { margin:0; padding:0 44px 20px; color:#f3f7ff; background:#0c1626; font:40px 'Segoe UI',Arial,sans-serif }
      header { height:140px; display:flex; align-items:center; justify-content:space-between }
      h1 { font-size:62px; font-weight:600; letter-spacing:-1.6px; margin:0 }
      small { font:32px Consolas,monospace; color:#b0c2db }
      main { display:grid; grid-template-columns:repeat(3,696px); gap:24px 22px }
      figure { margin:0 }
      div { width:696px; height:580px; overflow:hidden }
      img { display:block; margin-left:-52px; position:relative; top:-10px }
      figcaption { text-align:center; font-weight:600; line-height:98px }
      figure:first-child figcaption { color:#94eed8 }
    </style>
    <header><h1>One GLB, six viewers</h1>
      <small>35 mm ƒ/1.8 · ${meta.triangles.toLocaleString('en-US')} triangles</small></header>
    <main>${panels.join('')}</main>`);
  await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
  const png = await page.screenshot();

  // Verify each displayed crop against the corresponding source pixels.
  await page.evaluate(async src => {
    const board = new Image();
    board.src = src;
    await board.decode();
    const ctx = document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    function pixels(source,x,y,w,h) {
      ctx.canvas.width=w;
      ctx.canvas.height=h;
      ctx.drawImage(source,x,y,w,h,0,0,w,h);
      return ctx.getImageData(0,0,w,h).data;
    }
    for (const image of document.images) {
      if (image.naturalWidth !== 800 || image.naturalHeight !== 600)
        throw Error('Unexpected source size for ' + image.alt);
      const {x,y,width,height} = image.parentElement.getBoundingClientRect();
      const input = pixels(image,52,10,width,height);
      const output = pixels(board,x,y,width,height);
      if (input.some((v,i) => v !== output[i])) throw Error('Pixel mismatch for ' + image.alt);
    }
  },dataURL(png));
  await writeFile(shot('viewers'),png);
  console.log('All six crops match. Wrote benchmarks/screenshots/viewers.png');
} finally { await browser.close(); }
