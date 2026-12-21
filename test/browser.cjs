const { chromium, firefox, webkit } = require('playwright');
const { build } = require('esbuild');
const fs = require('node:fs');
const { testBatches } = require('./batches.cjs');
const { testEnvironment } = require('./environment.cjs');
const { testShadows } = require('./shadows.cjs');
const { testViewer } = require('./viewer.cjs');
const { testWorker } = require('./worker.cjs');
const { testResponse } = require('./response.cjs');
const { testPBR } = require('./pbr.cjs');
const { testMaterials } = require('./materials.cjs');
const { testImport, testHosts, testLighting } = require('./pages.cjs');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function main() {
  const win = process.platform === 'win32';
  const engine = process.argv[2] || 'chromium';
  const target = { chromium, firefox, webkit }[engine];
  if (!target) throw Error('Expected chromium, firefox or webkit');
  const browser = await target.launch({
    headless: true,
    ...(engine === 'chromium' ? {
      channel: process.env.BROWSER_CHANNEL || (win ? 'msedge' : undefined),
      args: ['--mute-audio', '--enable-webgl', ...(win ? ['--use-angle=d3d11'] : [])]
    } : {})
  });
  console.log(engine, browser.version());
  const errors = [];
  try {
    const page = await browser.newPage({ offline: true, locale: 'en-US', viewport: { width: 1220, height: 850 } });
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('Unexpected network request'); });
    await page.goto(pathToFileURL(path.resolve('demo/hqrender.html')).href);
    await page.waitForFunction(() => document.getElementById('stats').textContent || !document.getElementById('error').hidden);
    assert.equal(await page.locator('#error').textContent(), '');
    assert.match(await page.locator('#stats').textContent(), /153,356/);
    if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
    await page.locator('#swatches button').nth(2).click();
    await page.locator('summary').click();
    await page.waitForFunction(() => document.getElementById('params').textContent.includes('0.64,0.27'));
    await page.click('#toggle');
    await page.waitForFunction(() => Number(document.getElementById('spread').value) === 100);
    await page.selectOption('#quality', 'fast');
    await page.waitForFunction(() => document.getElementById('stats').textContent.includes('AA off'));
    await page.check('#clear');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    const png = fs.readFileSync(await file.path());
    assert.equal(png.readUInt32BE(16), 3840);
    assert.equal(png.readUInt32BE(20), 2160);
    assert.ok(png.length > 50000);
    assert.equal(await page.isVisible('#error'), false);
    await page.click('#reset');
    for (const [label, model, field] of [['D20','createDie','shell'], ['Ribbon','createSculpture','ribbon'], ['Lens','createLens','barrel']]) {
      await page.getByRole('button', { name:label, exact:true }).click();
      await page.waitForFunction(({fn,key}) => {
        const code = document.getElementById('params').textContent;
        return code.includes(fn + '()') && code.includes('setMaterial(' + JSON.stringify(key));
      }, {fn:model,key:field});
      const stats = await page.locator('#stats').textContent();
      assert.match(stats, /[1-9].*tris/);
      await page.evaluate(() => {
        const slider = document.getElementById('spread');
        slider.value = 56;
        slider.dispatchEvent(new Event('input'));
      });
      await page.waitForFunction(() => document.getElementById('params').textContent.includes('model.pose(0.56)'));
    }
    await testLighting(page);
    await testImport(page);
    await page.setViewportSize({ width: 390, height: 840 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log('Standalone demo, controls, narrow layout and 4K PNG passed.');
    await testHosts(page);
    await page.goto('about:blank');
    const bundle = await build({
      stdin: { contents: `
        import { createStudio } from './src/index.js';
        import { encodeScene, decodeScene } from './src/codec.js';
        import { createLens } from './examples/lens.js';
        Object.assign(window, { createStudio, createLens, encodeScene, decodeScene });
      `, resolveDir: process.cwd() },
      write: false, bundle: true
    });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const result = await page.evaluate(async () => {
      function check(ok, why) { if (!ok) throw Error(why); }
      const canvas = document.createElement('canvas');
      document.body.append(canvas);
      const source = createLens();
      const packed = await encodeScene(source.scene);
      const scene = await decodeScene(packed);
      let restored;
      const waiting = new Promise(resolve => { restored = resolve; });
      const sdk = createStudio(canvas, { camera: source.camera(0), onRestore: restored });
      sdk.setScene(scene);
      sdk.resize(320, 240, 2);
      const stats = sdk.render();
      check(stats.width === 640 && stats.height === 480 && stats.triangles === 153356, 'DPI or geometry');
      const gl = canvas.getContext('webgl2');
      const pixel = (x,y) => {
        const bytes = new Uint8Array(4);
        gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
        return [...bytes];
      };
      const first = pixel(320,240);
      check(first[3] === 255 && first.join() !== pixel(1,1).join(), 'No model rendered');
      sdk.setLighting({ background: 'transparent' });
      sdk.render();
      check(pixel(1,1)[3] === 0 && pixel(320,240)[3] > 0, 'Alpha composition');
      for (const part of scene.parts) sdk.setTransform(part.id, { visible:false });
      check(sdk.render().draws === 0 && pixel(320,240)[3] === 0, 'Visibility');
      const albedo = document.createElement('canvas');
      const ctx = albedo.getContext('2d');
      ctx.fillStyle = '#ff0000'; ctx.fillRect(0,0,albedo.width,albedo.height);
      const tri = {
        id:'triangle', material:'plastic', positions:new Float32Array([-1,-1,0, 1,-1,0, 0,1,0]),
        normals:new Float32Array([0,0,1, 0,0,1, 0,0,1]), texcoords:new Float32Array([0,1, 1,1, 0,0]),
        indices:new Uint16Array([0,1,2])
      };
      sdk.setScene({ materials: { plastic:{color:[1,1,1], albedo} }, parts:[tri] });
      sdk.setCamera({distance:4, yaw:0, roll:0, pitch:0, target:[0,0,0]});
      sdk.render();
      const red = pixel(320,240);
      check(red[0] > red[1] + 60, 'Colour map');
      sdk.setMaterial('plastic',{ albedo:null, color:[0,1,0] });
      sdk.render();
      check(pixel(320,240)[1] > red[1] + 60, 'Material override');
      let rejected = false;
      try { sdk.setScene({ materials:{}, parts:[tri] }); } catch { rejected = true; }
      check(rejected && sdk.render().triangles === 1, 'Failed replacement must keep old scene');
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) {
        canvas.addEventListener('webglcontextlost', () => setTimeout(() => ext.restoreContext(), 80), {once:true});
        ext.loseContext();
        await Promise.race([waiting, new Promise((_, reject) => setTimeout(()=>reject(Error('Context restore timed out')),5000))]);
        sdk.render();
        check(pixel(320,240)[1] > red[1]+60, 'Context restore');
      }
      sdk.setScene(scene);
      sdk.resize(1920,1080,1);
      sdk.setLighting({ background:'studio' });
      sdk.setCamera(source.camera(0));
      const periods = [];
      let previous;
      for (let i=0;i<80;i++) {
        const now = await new Promise(requestAnimationFrame);
        if (i>=20) periods.push(now-previous);
        previous = now;
        sdk.setCamera({yaw:34+i*.55});
        sdk.render();
      }
      periods.sort((a,b)=>a-b);
      const actual = sdk.render();
      check(gl.getError() === gl.NO_ERROR, 'WebGL error');
      sdk.dispose(); sdk.dispose();
      let stopped = false;
      try { sdk.render(); } catch { stopped = true; }
      check(stopped, 'Disposed renderer');
      const other = createStudio(canvas);
      check(other.render().draws === 0, 'Canvas reuse');
      other.dispose();
      return { ...actual, restored:!!ext, frameIntervalMedianMs:periods[29], frameIntervalP95Ms:periods[56] };
    });
    console.log('SDK checks passed.', result);
    for (const run of [testWorker,testMaterials,testResponse,testViewer,testBatches,testEnvironment,testShadows,testPBR]) {
      await page.goto('about:blank');
      await run(page);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
