const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

// One upright triangle in a GLB 2.0 container. No network or external fixtures.
function triangle() {
  const bytes = Buffer.alloc(36);
  [-1,-1,0, 1,-1,0, 0,1,0].forEach((v,i) => bytes.writeFloatLE(v,4*i));
  const json = Buffer.from(JSON.stringify({
    asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-1,-1,0],max:[1,1,0]}],
    buffers:[{byteLength:36}], bufferViews:[{buffer:0,byteLength:36}]
  }));
  const n = Math.ceil(json.length/4)*4;
  const file = Buffer.alloc(n+28+bytes.length,32);
  [0x46546c67,2,file.length,n,0x4e4f534a].forEach((v,i) => file.writeUInt32LE(v,4*i));
  json.copy(file,20);
  file.writeUInt32LE(bytes.length,20+n);
  file.writeUInt32LE(0x004e4942,24+n);
  bytes.copy(file,28+n);
  return file;
}

async function testLighting(page) {
  const wait = text => page.waitForFunction(s => document.querySelector('#params').textContent.includes(s),text);
  await wait('createGallery()');
  await page.uncheck('#shadow');
  await wait('"shadowMapSize":0');
  await page.selectOption('#rig','studio');
  await page.waitForFunction(() => !document.querySelector('#params').textContent.includes('createGallery()'));
  const hdr = Buffer.concat([
    Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 2\n'),
    Buffer.from([128,40,90,129, 60,200,180,130])
  ]);
  const select = buffer => page.setInputFiles('#hdr',{name:'lighting.hdr',mimeType:'image/vnd.radiance',buffer});
  await select(hdr);
  await wait('decodeHDR(');
  assert.equal(await page.locator('#rig').inputValue(),'custom');
  assert((await page.locator('#params').textContent()).length < 2000);
  await select(Buffer.alloc(8));
  await page.waitForSelector('#feedback[data-error=true]');
  assert.equal(await page.locator('#rig').inputValue(),'custom');
  await page.click('#reset');
  await wait('createGallery()');
  await wait('"shadowMapSize":1024');
}

async function testImport(page) {
  const select = buffer => page.setInputFiles('#file', { name:'mesh.glb', mimeType:'model/gltf-binary', buffer });
  await select(triangle());
  await page.waitForFunction(() => document.querySelector('#params').textContent.includes('loadModel('));
  assert.match(await page.locator('#stats').textContent(), /·\s+1 tris/);
  await select(Buffer.alloc(5));
  await page.waitForSelector('#feedback[data-error=true]');
  assert.match(await page.locator('#stats').textContent(), /·\s+1 tris/);
  const obj = Buffer.from('v -1 -1 0\nv 1 -1 0\nv 0 1 0\nf 1 2 3\n');
  await page.setInputFiles('#file',{name:'mesh.obj',mimeType:'text/plain',buffer:obj});
  await page.waitForFunction(() => document.querySelector('.model small').textContent==='OBJ / LOCAL');
  for (const ext of ['sgl','glb']) {
    await page.selectOption('#output',ext);
    const [file] = await Promise.all([page.waitForEvent('download'),page.click('#save')]);
    assert.equal(file.suggestedFilename(),'hqrender-scene.'+ext);
    const buffer = require('node:fs').readFileSync(await file.path());
    assert.equal(buffer.subarray(0,3).toString(),ext==='glb'?'glT':'SGL');
    await page.setInputFiles('#file',{name:'roundtrip.'+ext,mimeType:'application/octet-stream',buffer});
    await page.waitForFunction(name => document.querySelector('.model small').textContent===name+' / LOCAL',ext.toUpperCase());
    assert.match(await page.locator('#stats').textContent(), /·\s+1 tris/);
  }
  const pair = Buffer.concat([obj,Buffer.from('usemtl copper\nf 1 2 3\n')]);
  await page.setInputFiles('#file',{name:'pair.obj',mimeType:'text/plain',buffer:pair});
  await page.waitForSelector('#materialId');
  await page.locator('#swatches button').nth(2).click();
  await page.selectOption('#materialId',{index:1});
  await page.locator('#swatches button').nth(3).click();
  await page.selectOption('#materialId',{index:0});
  assert.equal(await page.locator('#swatches button').nth(2).getAttribute('aria-pressed'),'true');
  await page.click('#reset');
  await page.selectOption('#materialId',{index:1});
  assert.equal(await page.locator('#swatches button').first().getAttribute('aria-pressed'),'true');
  await page.getByRole('button', { name:'Lens', exact:true }).click();
  await page.waitForFunction(() => document.querySelector('#stats').textContent.includes('153,356'));
  assert(await page.isHidden('#feedback'));
}

async function testHosts(page) {
  await page.setViewportSize({width:1200,height:810});
  await page.goto(pathToFileURL(path.resolve('demo/integrations.html')).href);
  await page.locator('[data-finish=fern]').click();
  assert.equal(await page.locator('#finish').textContent(), 'Fern');
  await page.click('#motion');
  await page.click('#split');
  assert.equal(await page.locator('#split').textContent(), 'Assemble');
  // Wait for scroll-driven rendering to settle before testing manual input.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForFunction(() => document.querySelector('#knot').width > 300 &&
    document.querySelector('#progress').textContent === '100%');
  await page.locator('#scrub').evaluate(el => {
    el.value = 64;
    el.dispatchEvent(new Event('input'));
  });
  await page.waitForFunction(() => document.querySelector('#progress').textContent === '64%');
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.locator('[role=alert]').count(), 0);
  console.log('Local GLB, invalid file recovery and three host examples passed.');
}

module.exports = { testImport, testHosts, testLighting };
