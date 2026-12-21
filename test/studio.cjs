// Run against a single-file build. Set STUDIO_SHOTS=1 to save local review images.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function smoke() {
  const url = pathToFileURL(path.resolve(process.argv[2] || 'demo/studio.html')).href;
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: process.env.STUDIO_SOFTWARE === '1' ? ['--use-gl=angle', '--use-angle=swiftshader'] : []
  });
  try {
    const page = await browser.newPage({
      offline: true, serviceWorkers: 'block', viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('request', request => { if (request.url() !== url) errors.push('Unexpected resource request'); });
    page.setDefaultTimeout(10_000);
    await page.goto(url);
    const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const canvas = page.locator('canvas');
    const picture = () => canvas.screenshot();
    const triangles = async () => Number((await page.textContent('#triangles')).replaceAll(',', ''));
    const select = name => page.click('[data-scene="' + name + '"]');
    const stats = {};

    async function check(name) {
      await frame();
      assert.deepEqual(errors, []);
      assert.equal(await page.isVisible('#message'), false);
      const size = await canvas.evaluate(c => c.width + ' × ' + c.height);
      assert.equal(await page.textContent('#pixels'), size);
      assert.ok(await triangles() > 1000, 'Expected visible geometry');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
      const key = name + page.viewportSize().width;
      stats[key] = [size, await triangles()];
      if (process.env.STUDIO_SHOTS === '1') await page.screenshot({ path: 'dist/studio-test/' + key + '.png' });
      // Verify the composited image, including CSS behind transparent pixels.
      const png = await picture();
      const range = await page.evaluate(async src => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const target = document.createElement('canvas');
        target.width = target.height = 64;
        const ctx = target.getContext('2d');
        ctx.drawImage(img, 0, 0, 64, 64);
        const pixels = ctx.getImageData(0, 0, 64, 64).data;
        let bright = 0;
        for (let i = 0; i < pixels.length; i += 4) if (Math.max(pixels[i], pixels[i+1], pixels[i+2]) > 150) bright++;
        return bright;
      }, 'data:image/png;base64,' + png.toString('base64'));
      assert.ok(range > 25 && range < 4000, key + ' has no visible subject');
      return png;
    }

    const speaker = await check('speaker');
    await page.click('[data-material="glass"]');
    assert.equal(await page.textContent('#finish'), 'Glass');
    assert.ok(!speaker.equals(await picture()), 'Material did not change the image');
    await page.selectOption('#environment', 'dusk');
    const dusk = await picture();
    await page.selectOption('#environment', 'gallery');
    assert.ok(!dusk.equals(await picture()), 'Environment did not change the image');
    for (const key of ['ambient', 'diffuse', 'specular', 'reflection']) {
      await page.fill('#' + key, '0.4');
      assert.ok((await page.textContent('#snippet')).includes(key + ': 0.4'));
    }
    await page.selectOption('#quality', 'compact');
    await frame();
    assert.equal(await page.textContent('#samples'), 'MSAA off');
    assert.equal(await page.textContent('#finish'), 'Glass');
    assert.match(await page.textContent('#snippet'), /shading: 'classic'/);
    await page.selectOption('#quality', 'high');
    await frame();
    assert.match(await page.textContent('#snippet'), /shading: 'cook-torrance'/);
    assert.equal(await page.inputValue('#reflection'), '0.4');
    await page.click('#reset');
    assert.equal(await page.textContent('#finish'), 'Gold');
    assert.equal(await page.inputValue('#quality'), 'auto');
    await canvas.press('ArrowRight');
    await page.waitForTimeout(220);
    assert.ok(!speaker.equals(await picture()), 'Orbit control did not change the view');

    await select('orrery');
    await check('orrery');
    const core = await triangles() - 16128;
    for (const n of [16, 64, 256, 512]) {
      await page.selectOption('#segments', String(n));
      await frame();
      assert.equal(await triangles(), core + n * (n - 2), 'Incorrect globe mesh at ' + n);
    }
    await select('arcade');
    const still = await check('arcade');
    assert.equal(await page.textContent('#play'), 'Play');
    await page.fill('#seek', '1.5');
    await frame();
    assert.equal(await page.textContent('#time'), '1.50 s');
    assert.ok(!still.equals(await picture()), 'Seeking did not move the race');
    const options = {};
    for (const look of ['classic', 'fast', 'coated', 'wet']) {
      await page.selectOption('#look', look);
      options[look] = await check(look);
      assert.equal(await page.textContent('#time'), '1.50 s');
      assert.ok((await page.textContent('#snippet')).includes("raceLighting(scene, '" + look + "')"));
    }
    assert.ok(!options.classic.equals(options.fast));
    assert.ok(!options.fast.equals(options.coated));
    assert.ok(!options.coated.equals(options.wet));
    assert.match(await page.textContent('#snippet'), /groundReflection/);
    await page.click('#play');
    await page.waitForFunction(() => document.querySelector('#seek').valueAsNumber > 1.55);
    await page.click('#play');
    await frame();
    const paused = await page.inputValue('#seek');
    await page.evaluate(() => {
      window.paints = 0;
      new MutationObserver(() => window.paints++).observe(document.querySelector('footer'), { childList: true, subtree: true });
    });
    await frame();
    assert.equal(await page.inputValue('#seek'), paused);
    assert.equal(await page.evaluate(() => window.paints), 0, 'Paused scene still drawing');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const name of ['speaker', 'orrery', 'arcade']) {
      await select(name);
      await check(name);
    }
    await page.setViewportSize({ width: 320, height: 690 });
    await page.click('summary');
    await frame();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Code overflow');
    assert.ok(await canvas.evaluate(c => c.getBoundingClientRect().top >= 0), 'Preview hidden behind mobile controls');
    assert.deepEqual(errors, []);
    await page.goto(url + '#arcade');
    await page.reload();
    await frame();
    assert.equal(await page.textContent('h1'), 'Night shift');
    assert.deepEqual(errors, []);
    console.log('Offline studio smoke passed', stats);
  } finally {
    await browser.close();
  }
}
smoke().catch(error => { console.error(error); process.exitCode = 1; });
