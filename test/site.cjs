const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = path.resolve('dist/site');
const shots = 'dist/site-review/';
const canonical = 'https://hqrender.laoke.ai/';
const links = ['./','./integrations.html','./studio.html','https://github.com/KevinKE93/hqrender-js',
  'https://www.npmjs.com/package/hqrender-js','https://kevinke93.github.io/hqrender-js/','./llms.txt',
  'https://watchlab.laoke.ai/','https://laoke.ai/projects/overdrive/','https://laoke.ai/',
  'https://laoke.ai/projects/','https://laoke.ai/articles/','https://x.com/keji_laoke_ai','https://github.com/7heaven'];
const obj = { name:'triangle.obj',mimeType:'text/plain',buffer:Buffer.from('v -1 -1 0\nv 1 -1 0\nv 0 1 0\nf 1 2 3\n') };
const hdr = { name:'light.hdr',mimeType:'image/vnd.radiance',buffer:Buffer.concat([
  Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 2\n'), Buffer.from([128,40,90,129,60,200,180,130])
]) };
const screen = {width:1440,height:900};
const mobile = {width:390,height:844};
function gltf() {
  const bytes = Buffer.from(new Float32Array([-1,-1,0,1,-1,0,0,1,0]).buffer);
  const buffer = Buffer.from(JSON.stringify({
    asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-1,-1,0],max:[1,1,0]}],
    buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+bytes.toString('base64')}],
    bufferViews:[{buffer:0,byteLength:36}]
  }));
  return {name:'embedded.gltf',mimeType:'model/gltf+json',buffer};
}
const frame = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
const title = (page,name) => page.waitForFunction(value => document.querySelector('h1').textContent === value,name);

async function drop(page,file) {
  await page.evaluate(({name,bytes}) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)],name));
    document.body.dispatchEvent(new DragEvent('dragover',{dataTransfer,bubbles:true,cancelable:true}));
    if (document.querySelector('#drop').hidden) throw Error('No drag overlay');
    document.body.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
    if (!document.querySelector('#drop').hidden) throw Error('Stuck drag overlay');
  },{name:file.name,bytes:[...file.buffer]});
}

async function download(page,button) {
  const [file] = await Promise.all([page.waitForEvent('download'),page.click(button)]);
  const bytes = await fs.readFile(await file.path());
  await file.delete();
  return bytes;
}
async function pixels(page,bytes) {
  return page.evaluate(async data => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    // Ignore labels and controls at the edges when sampling scene screenshots.
    ctx.drawImage(image,0,0,64,64);
    const rgba = ctx.getImageData(8,12,48,40).data;
    let bright = 0, clear = 0, dark = 0;
    for (let i=0; i<rgba.length; i+=4) {
      if (rgba[i+3] === 0) clear++;
      const peak = Math.max(...rgba.slice(i,i+3));
      if (peak > 115) bright++;
      if (peak < 95) dark++;
    }
    return {bright,clear,dark};
  },bytes.toString('base64'));
}
async function picture(page) {
  await frame(page);
  const png = await page.locator('canvas').screenshot();
  const sample = await pixels(page,png);
  assert(sample.bright > 18 && sample.dark > 18,'No visible geometry: ' + JSON.stringify(sample));
  return png;
}
function checkLayout(page) {
  return page.evaluate(() => {
    if (document.documentElement.scrollWidth > innerWidth) throw Error('Horizontal overflow at ' + innerWidth);
    for (const el of document.querySelectorAll('header button,aside select')) {
      if (!el.getClientRects().length) continue;
      const box = el.getBoundingClientRect();
      if (box.right > innerWidth + .5 || box.left < 0) throw Error('Clipped ' + el.outerHTML);
    }
  });
}
async function metadata(page,integrations = false) {
  const {meta,url,graph,faq,hrefs,alternate} = await page.evaluate(() => ({
    meta:Object.fromEntries([...document.querySelectorAll('meta[content]')].map(el => [el.name || el.getAttribute('property'),el.content])),
    url:document.querySelector('[rel=canonical]').href,
    alternate:document.querySelector('[rel=alternate]').getAttribute('href'),
    graph:JSON.parse(document.querySelector('#schema').textContent)['@graph'],
    faq:[...document.querySelectorAll('#faq details')].map(d => [d.querySelector('summary').textContent,d.querySelector('p').textContent]),
    hrefs:[...document.querySelectorAll('footer a')].map(a => a.getAttribute('href'))
  }));
  assert.deepEqual(hrefs,links);
  assert.equal(alternate,'./llms.txt');
  assert.equal(url,canonical + (integrations ? 'integrations' : ''));
  assert.equal(meta['og:url'],url);
  assert.equal(meta['og:image'],canonical+'og-cover.png');
  assert.equal(meta['twitter:image'],meta['og:image']);
  assert.equal(meta['twitter:card'],'summary_large_image');
  assert.equal(meta['twitter:creator'],'@keji_laoke_ai');
  assert.equal(meta['twitter:site'],'@keji_laoke_ai');
  assert.equal(meta.author,'Kevin Ke (KevinKE93)');
  assert.equal(meta.robots,'index, follow, max-image-preview:large');
  assert.equal(meta['og:image:width'],'1200');
  assert.equal(meta['og:image:height'],'630');
  for (const key of ['description','keywords','og:type','og:site_name','og:description','og:image:alt','og:locale',
    'og:locale:alternate','twitter:title','twitter:description']) assert(meta[key],key);
  assert.equal(meta['og:title'],await page.title());
  if (integrations) return;
  assert.equal(graph.find(n => n['@type'] === 'SoftwareApplication').softwareVersion,'1.1.0');
  const source = graph.find(n => n['@type'] === 'SoftwareSourceCode');
  assert.equal(source.version,'1.1.0');
  assert.equal(source.codeRepository,links[3]);
  assert.equal(source.author.url,links[9]);
  assert(source.license && source.author.sameAs.includes(links[12]) && source.author.sameAs.includes('https://github.com/KevinKE93'));
  assert.equal(faq.length,5);
  assert.deepEqual(graph.find(n => n['@type'] === 'FAQPage').mainEntity.map(q => [q.name,q.acceptedAnswer.text]),faq);
}

async function run(browser,base,glb,review) {
  const errors = [];
  const page = await browser.newPage({locale:review ? 'zh-CN' : 'en-US',viewport:screen,deviceScaleFactor:1});
  page.on('console',m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror',e => errors.push(e.message));
  page.on('requestfailed',r => errors.push(r.url()));
  page.on('request',r => {
    if (/^https?:/.test(r.url()) && (!r.url().startsWith(base) || r.method() !== 'GET')) errors.push(r.method()+' '+r.url());
  });
  page.on('response',r => { if (r.status() >= 400) errors.push(r.status()+' '+r.url()); });
  const shot = async name => {
    await frame(page);
    await checkLayout(page);
    if (review) await page.screenshot({path:shots+name+'.png'});
  };
  const scene = name => page.click('[data-scene='+name+']');
  const input = key => page.inputValue('#'+key);
  const select = (id,value) => page.selectOption('#'+id,value);
  const slider = (key,value) => page.fill('#'+key,String(value));
  const code = text => page.waitForFunction(str => document.querySelector('#snippet').textContent.includes(str),text);
  const load = async file => {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'),page.click('#open')]);
    await picker.setFiles(file);
    await title(page,file.name);
    await frame(page);
  };
  try {
    for (const asset of ['robots.txt','sitemap.xml','llms.txt','og-cover.png','favicon.svg','assets/finishes.png']) {
      const response = await page.request.get(base+asset);
      assert.equal(response.status(),200,asset);
      const body = await response.body();
      if (asset === 'llms.txt') assert.deepEqual(body,await fs.readFile('llms.txt'));
      if (asset === 'robots.txt' || asset === 'sitemap.xml') assert(body.toString().includes(canonical));
      if (asset === 'og-cover.png') {
        assert.deepEqual([body.readUInt32BE(16),body.readUInt32BE(20)],[1200,630]);
        assert((await pixels(page,body)).bright > 25);
      }
    }
    await page.goto(base);
    await page.waitForFunction(() => document.querySelector('#triangles').textContent === '85,546');
    assert.equal(await page.getAttribute('html','lang'),review ? 'zh-CN' : 'en');
    await metadata(page);
    const speaker = await picture(page);
    if (!review) await page.click('#lang');
    await shot('desktop-zh-top');
    await page.click('#lang');
    await metadata(page);
    assert.equal(await page.textContent('h1'),'Desktop speaker');
    await shot('desktop-en-top');
    await page.click('#lang');
    await page.setViewportSize(mobile);
    await shot('mobile-zh');
    await page.setViewportSize(screen);
    await page.evaluate(() => window.scrollTo(0,document.body.scrollHeight));
    await page.locator('.reader img').evaluate(el => el.decode());
    await page.evaluate(() => document.querySelector('.reader').scrollIntoView());
    await shot('desktop-mid');
    await page.evaluate(() => window.scrollTo(0,document.body.scrollHeight));
    await shot('desktop-bottom');
    await page.evaluate(() => window.scrollTo(0,0));
    await page.click('[data-material=ceramic]');
    assert(!speaker.equals(await picture(page)));
    await page.click('#rotate');
    await frame(page);
    await page.click('#reset');
    assert.equal(await page.getAttribute('#rotate','aria-pressed'),'false');
    await page.click('#clear');
    assert.equal(await page.getAttribute('#clear','aria-pressed'),'true');
    await page.click('#clear');
    await scene('lens');
    const lens = await picture(page);
    assert.equal(await page.textContent('#triangles'),'153,356');
    await shot('desktop-lens');
    await slider('ior',1.9);
    await slider('dispersion',.11);
    await slider('spread',75);
    assert(!lens.equals(await picture(page)));
    await page.click('#code summary');
    await code('"ior":1.9');
    await code('"dispersion":0.11');
    await code('"backZ":');
    await select('shading','classic');
    await code("shading:'classic'");
    await select('quality','compact');
    await code("viewerProfile('compact')");
    await select('tone','filmic');
    await code('"toneMapping":"filmic"');
    await select('quality','auto');
    await scene('orrery');
    await picture(page);
    await select('segments','64');
    await frame(page);
    assert.equal(await page.textContent('#triangles'),'21,848');
    await scene('arcade');
    await picture(page);
    for (const look of ['classic','fast','coated','wet']) {
      await select('look',look);
      await code("raceLighting(model.scene, '"+look+"')");
    }
    await slider('seek',1.5);
    await page.click('#play');
    await page.waitForFunction(() => document.querySelector('#seek').valueAsNumber > 1.55);
    await page.click('#play');
    await page.click('#code summary');
    await load(glb);
    assert.equal(await page.locator('#slot option').count(),2);
    await picture(page);
    await page.locator('aside').evaluate(el => el.scrollTop = 0);
    await shot('desktop-local-model');
    const slots = await page.locator('#slot option').evaluateAll(els => els.map(el => el.value));
    const original = await input('roughness');
    await page.click('[data-material=gold]');
    await slider('clearcoat',.82);
    await slider('clearcoatRoughness',.28);
    await select('slot',slots[1]);
    assert.equal(await input('clearcoat'),'0');
    await page.click('[data-material=leather]');
    await select('slot',slots[0]);
    assert.equal(await input('clearcoat'),'0.82');
    assert.equal(await input('clearcoatRoughness'),'0.28');
    await select('output','glb');
    const exported = await download(page,'#save');
    const {decodeGLB} = await import('../src/glb.js');
    const decoded = await decodeGLB(exported);
    const materials = Object.values(decoded.scene.materials);
    assert(materials.some(m => m.roughness === .18 && m.metalness === 1));
    assert(materials.some(m => m.roughness === .72));
    decoded.dispose();
    // GLB uses core glTF materials. Check the warning and the lossless SGL path.
    assert.match(await page.textContent('#notice'),/clearcoat|清漆/);
    await select('output','sgl');
    const {decodeScene} = await import('../src/codec.js');
    const saved = await decodeScene(await download(page,'#save'));
    assert(Object.values(saved.materials).some(m => m.clearcoat === .82 && m.clearcoatRoughness === .28));
    await page.click('#original');
    assert.equal(await input('roughness'),original);
    await select('output','png');
    const png = await download(page,'#save');
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[3840,2160]);
    const sample = await pixels(page,png);
    assert(sample.clear > 20 && sample.bright > 20,JSON.stringify(sample));
    if (review) {
      for (const type of ['square','jpeg','webp']) {
        await select('output',type);
        const bytes = await download(page,'#save');
        const size = await page.evaluate(async url => {
          const image = new Image();
          image.src = url;
          await image.decode();
          return [image.width,image.height];
        },'data:image/'+(type === 'square' ? 'png' : type)+';base64,'+bytes.toString('base64'));
        assert.deepEqual(size,type === 'square' ? [2048,2048] : [3840,2160]);
      }
    }
    await load(gltf());
    await load(obj);
    assert(!await page.isVisible('#slot'));
    await drop(page,{...obj,name:'drop.obj'});
    await title(page,'drop.obj');
    assert.equal(await page.textContent('#triangles'),'1');
    const before = await page.locator('canvas').screenshot();
    await drop(page,hdr);
    await page.waitForFunction(() => document.querySelector('#environment').value === 'custom');
    assert(!before.equals(await page.locator('canvas').screenshot()));
    await select('environment','dusk');
    await page.setInputFiles('#hdr',hdr);
    await page.waitForFunction(() => document.querySelector('#environment').value === 'custom');
    await select('output','sgl');
    const sgl = await download(page,'#save');
    await load({name:'triangle.sgl',mimeType:'application/octet-stream',buffer:sgl});
    await drop(page,{name:'bad.glb',buffer:Buffer.from([0])});
    await page.waitForSelector('#notice:not([hidden])');
    assert.equal(await page.textContent('h1'),'triangle.sgl');
    await page.setViewportSize({width:320,height:700});
    await checkLayout(page);
    await page.click('#lang');
    await checkLayout(page);
    await page.setViewportSize({width:981,height:700});
    await checkLayout(page);
    await page.setViewportSize(mobile);
    await scene('speaker');
    await picture(page);
    await page.setViewportSize(screen);
    await page.click('footer a[href="./integrations.html"]');
    await metadata(page,true);
    await page.waitForFunction(() => document.querySelector('#lens').width > 300);
    await page.click('.back');
    assert.equal(page.url(),base);
    await page.click('footer a[href="./studio.html"]');
    await page.waitForFunction(() => document.querySelector('#triangles').textContent === '85,546');
    assert.deepEqual(errors,[]);
    console.log(new URL(base).pathname,'4 scenes, GLB/glTF/OBJ/SGL, drop, HDR, materials, PNG/GLB/SGL, languages, SEO, links, 0 errors');
  } finally {
    if (errors.length) console.error(errors);
    await page.close();
  }
}

async function offline(browser,glb) {
  const page = await browser.newPage({offline:true,viewport:screen});
  const url = pathToFileURL(path.join(root,'studio.html')).href;
  const errors = [];
  page.on('request',r => { if (r.url() !== url) errors.push(r.url()); });
  page.on('console',m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror',e => errors.push(e.message));
  await page.goto(url);
  await page.setInputFiles('#file',glb);
  await title(page,glb.name);
  await picture(page);
  await drop(page,obj);
  await title(page,obj.name);
  await frame(page);
  assert.equal(await page.textContent('#triangles'),'1');
  const png = await download(page,'#png');
  const sample = await pixels(page,png);
  assert(sample.clear && sample.bright);
  await page.click('[data-scene=speaker]');
  await title(page,'Desktop speaker');
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Offline file · local GLB, drop OBJ, transparent PNG, return to speaker, 0 external requests');
}

async function main() {
  const { createSculpture } = await import('../examples/sculpture.js');
  const { encodeGLB } = await import('../src/export.js');
  const { bytes } = await encodeGLB(createSculpture().scene);
  const glb = {name:'Ribbon.glb',mimeType:'model/gltf-binary',buffer:Buffer.from(bytes)};
  const headers = Object.fromEntries((await fs.readFile(path.join(root,'_headers'),'utf8')).trim().split(/\r?\n/).slice(1)
    .map(line => [line.slice(0,line.indexOf(':')).trim(),line.slice(line.indexOf(':')+1).trim()]));
  const types = {html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',xml:'application/xml',txt:'text/plain'};
  const server = http.createServer(async (req,res) => {
    const file = new URL(req.url,'http://localhost').pathname.replace(/^\/(hqrender-js\/)?/,'') || 'index.html';
    try {
      if (!/^[\w./-]+$/.test(file) || file.includes('..') || file.startsWith('/')) throw Error();
      const data = await fs.readFile(path.join(root,file));
      res.writeHead(200,{...headers,'Content-Type':types[file.split('.').pop()] || 'application/octet-stream'});
      res.end(data);
    } catch { console.error('404',req.url); res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch({
      channel:process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
      args:process.platform === 'linux' ? ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] : []
    });
    const base = 'http://127.0.0.1:'+server.address().port+'/';
    await run(browser,base,glb,true);
    await run(browser,base+'hqrender-js/',glb,false);
    await offline(browser,glb);
  } finally { await browser?.close(); server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
