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

async function testImport(page) {
  const select = buffer => page.setInputFiles('#file', { name:'mesh.glb', mimeType:'model/gltf-binary', buffer });
  await select(triangle());
  await page.waitForFunction(() => document.querySelector('#params').textContent.includes('decodeGLB('));
  assert.match(await page.locator('#stats').textContent(), /·\s+1 tris/);
  await select(Buffer.alloc(5));
  await page.waitForSelector('#feedback[data-error=true]');
  assert.match(await page.locator('#stats').textContent(), /·\s+1 tris/);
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

module.exports = { testImport, testHosts };
