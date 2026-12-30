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
  // Compare only scene pixels. Text, play icons and sliders also change during a demo.
  const { x,y,width,height } = await page.locator('canvas').boundingBox();
  const png = await page.screenshot({clip:{x:x+width*.15,y:y+height*.19,width:width*.7,height:height*.62}});
  const sample = await pixels(page,png);
  assert(sample.bright > 18 && sample.dark > 18,'No visible geometry: ' + JSON.stringify(sample));
  return png;
}
function checkLayout(page) {
  return page.evaluate(() => {
    if (document.documentElement.scrollWidth > innerWidth) throw Error('Horizontal overflow at ' + innerWidth);
    for (const el of document.querySelectorAll('header button,header a,header select,aside select,.tools button,.caption,.timeline,footer a')) {
      if (!el.getClientRects().length) continue;
      const box = el.getBoundingClientRect();
      if (box.right > innerWidth + .5 || box.left < 0) throw Error('Clipped ' + el.outerHTML);
      if (el.matches('button,a') && el.scrollWidth > el.clientWidth+1) throw Error('Clipped text '+el.textContent);
    }
    if (document.querySelector('.caption h1')) {
      const title = document.querySelector('.caption h1');
      if (title.scrollWidth > title.clientWidth+1 || title.getBoundingClientRect().right > document.querySelector('.tools').getBoundingClientRect().left)
        throw Error('Scene title clipped at '+innerWidth);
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
  for (const region of ['header','footer']) {
    for (const url of ['https://laoke.ai/',links[3]]) {
      assert(await page.isVisible(region+' a[href="'+url+'"]'),region+' missing '+url);
    }
  }
  assert.deepEqual(await page.locator('a[href^="https://"]').evaluateAll(anchors => anchors
    .filter(a => a.target !== '_blank' || !a.relList.contains('noopener') || !a.relList.contains('noreferrer'))
    .map(a => a.href)),[]);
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
  assert.equal(graph.find(n => n['@type'] === 'SoftwareApplication').softwareVersion,'1.1.1');
  const source = graph.find(n => n['@type'] === 'SoftwareSourceCode');
  assert.equal(source.version,'1.1.1');
  assert.equal(source.codeRepository,links[3]);
  assert.equal(source.author.url,links[9]);
  assert(source.license && source.author.sameAs.includes(links[12]) && source.author.sameAs.includes('https://github.com/KevinKE93'));
  assert.equal(faq.length,5);
  assert.deepEqual(graph.find(n => n['@type'] === 'FAQPage').mainEntity.map(q => [q.name,q.acceptedAnswer.text]),faq);
}

async function checkQuality(page) {
  const canvas = page.locator('canvas');
  await page.evaluate(() => {
    const el = document.querySelector('canvas');
    const samples = document.querySelector('#samples');
    window.renderHistory = [];
    window.sampleObserver = new MutationObserver(() => window.renderHistory.push([el.width,el.height,samples.textContent]));
    window.sampleObserver.observe(samples,{childList:true});
    document.querySelector('#code').open = true;
  });
  await frame(page);
  const size = await canvas.evaluate(c => [c.width,c.height]);
  const code = await page.textContent('#snippet');
  assert.match(code,/samples: 4, maxPixels: (4200000|8400000), occlusion: true/);
  assert.equal(await page.inputValue('#quality'),'auto');
  assert.equal(await page.textContent('#samples'),'4× MSAA');
  await canvas.press('ArrowRight');
  await frame(page);
  const {x,y,width,height} = await canvas.boundingBox();
  await page.mouse.move(x+width/2,y+height/2);
  await page.mouse.down();
  await page.mouse.move(x+width*.64,y+height*.55,{steps:5});
  await frame(page);
  assert.notEqual(await page.textContent('#snippet'),code);
  await page.mouse.up();
  await page.mouse.wheel(0,-120);
  await frame(page);
  await canvas.dblclick();
  await frame(page);
  assert.equal(await page.textContent('#snippet'),code);
  const frames = await page.evaluate(() => window.renderHistory);
  assert(frames.length >= 5);
  for (const render of frames) assert.deepEqual(render,[...size,'4× MSAA']);
  await page.evaluate(() => { window.sampleObserver.disconnect(); document.querySelector('#code').open = false; });
  console.log('Auto quality during keys, drag, zoom and reset:',frames.length,'frames',size,'4× MSAA');
}

async function checkReels(page,base,shot) {
  const videos = page.locator('#reels video');
  assert.equal(await videos.count(),2);
  await page.locator('#reels').evaluate(el => el.scrollIntoView({block:'center'}));
  await page.waitForFunction(() => [...document.querySelectorAll('#reels video')].every(v =>
    v.error || (v.readyState >= 2 && v.currentTime > 0)));
  for (const [index,name] of ['lens','watch'].entries()) {
    const video = videos.nth(index);
    const meta = await video.evaluate(v => ({
      src:v.currentSrc,poster:v.poster,width:v.videoWidth,height:v.videoHeight,duration:v.duration,
      loop:v.loop,autoplay:v.autoplay,muted:v.muted,controls:v.controls,inline:v.playsInline,error:v.error?.message || null
    }));
    assert.deepEqual(meta,{
      src:base+'assets/'+name+'-showcase.mp4',poster:base+'assets/'+name+'-poster.jpg',
      width:1280,height:720,duration:index === 0 ? 8 : 10,loop:true,autoplay:true,muted:true,controls:true,inline:true,error:null
    });
  }
  assert.equal(await page.getAttribute('#reels a[href^="https:"]','href'),'https://watchlab.laoke.ai/');
  await page.evaluate(async () => {
    await Promise.all([...document.querySelectorAll('#reels video')].map((v,i) =>
      new Promise(resolve => {
        v.addEventListener('seeked',resolve,{once:true});
        v.currentTime = i ? 4.25 : 3.85;
      })));
  });
  await shot('desktop-videos');
  await page.locator('#reels a[href="#lens"]').click();
  await page.waitForFunction(() => window.scrollY === 0 && document.querySelector('#triangles').textContent === '153,356');
  assert.equal(new URL(page.url()).hash,'#lens');
  await page.click('[data-scene=speaker]');
  console.log('Reels · 1280×720 metadata, 8s / 10s durations, playback, seek and lens shortcut passed.');
}

async function run(browser,base,glb,review) {
  const errors = [];
  const page = await browser.newPage({locale:review ? 'zh-CN' : 'en-US',viewport:screen,deviceScaleFactor:1});
  // Exercise the auto-profile fallback without a device memory hint.
  if (!review) await page.addInitScript(() => {
    Object.defineProperty(navigator,'deviceMemory',{value:undefined});
    Object.defineProperty(navigator,'hardwareConcurrency',{value:4});
  });
  page.on('console',m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror',e => errors.push(e.message));
  page.on('requestfailed',r => errors.push(r.url()+' '+r.failure().errorText));
  page.on('request',r => {
    if (/^https?:/.test(r.url()) && (!r.url().startsWith(base) || r.method() !== 'GET')) errors.push(r.method()+' '+r.url());
  });
  page.on('response',r => { if (r.status() >= 400) errors.push(r.status()+' '+r.url()); });
  const shot = async name => {
    await frame(page);
    await checkLayout(page);
    if (review) await page.screenshot({path:shots+name+'.png'});
  };
  const scene = async name => {
    await page.click('[data-scene='+name+']');
    assert.equal(new URL(page.url()).hash,'#'+name);
    assert.equal(await page.getAttribute('#demo','aria-pressed'),'false');
  };
  const demo = async on => {
    assert.equal(await page.getAttribute('#demo','aria-pressed'),String(on));
    assert(await page.isVisible('#demo'));
    if (on) assert.equal(await page.textContent('#samples'),'4× MSAA');
  };
  const startDemo = async () => {
    await page.click('#demo');
    await frame(page);
    await demo(true);
  };
  const input = key => page.inputValue('#'+key);
  const select = (id,value) => page.selectOption('#'+id,value);
  const slider = (key,value) => page.fill('#'+key,String(value));
  const code = text => page.waitForFunction(str => document.querySelector('#snippet').textContent.includes(str),text);
  const load = async file => {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'),page.click('#open')]);
    await picker.setFiles(file);
    await title(page,file.name);
    await frame(page);
    assert.equal(new URL(page.url()).hash,'');
  };
  try {
    for (const asset of ['robots.txt','sitemap.xml','llms.txt','og-cover.png','favicon.svg','assets/finishes.png',
      'assets/lens-showcase.mp4','assets/lens-poster.jpg','assets/watch-showcase.mp4','assets/watch-poster.jpg']) {
      const response = await page.request.get(base+asset);
      assert.equal(response.status(),200,asset);
      const body = await response.body();
      if (/\.(mp4|jpg)$/.test(asset)) {
        assert.deepEqual(body,await fs.readFile('site/media/'+path.basename(asset)));
        assert.equal(response.headers()['content-type'],asset.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');
      }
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
    await page.setViewportSize({width:320,height:700});
    await checkLayout(page);
    await page.click('#lang');
    await page.setViewportSize(mobile);
    await shot('mobile-zh');
    const boxes = await page.locator('#reels video').evaluateAll(items => items.map(el => el.getBoundingClientRect().toJSON()));
    assert(boxes[1].top > boxes[0].bottom && boxes.every(box => box.right <= 390 && box.width > 300));
    await page.setViewportSize(screen);
    await page.mouse.move(10,10);
    await page.evaluate(() => window.scrollTo(0,document.body.scrollHeight));
    await page.locator('.reader img').evaluate(el => el.decode());
    await page.evaluate(() => document.querySelector('.reader').scrollIntoView());
    await shot('desktop-mid');
    await checkReels(page,base,shot);
    await page.evaluate(() => window.scrollTo(0,document.body.scrollHeight));
    await shot('desktop-bottom');
    await page.evaluate(() => window.scrollTo(0,0));
    await checkQuality(page);
    await startDemo();
    await page.waitForSelector('[data-material=brushedSteel][aria-pressed=true]');
    assert(!speaker.equals(await picture(page)));
    await demo(true);
    await page.click('[data-material=ceramic]');
    await demo(false);
    assert(!speaker.equals(await picture(page)));
    await page.focus('canvas');
    await page.keyboard.press('Space');
    await frame(page);
    await demo(true);
    await page.mouse.move(450,400);
    await page.mouse.down();
    await page.mouse.move(520,400,{steps:3});
    await page.mouse.up();
    await demo(false);
    await page.click('#reset');
    await page.click('#clear');
    assert.equal(await page.getAttribute('#clear','aria-pressed'),'true');
    await page.click('#clear');
    await scene('lens');
    const lens = await picture(page);
    assert.equal(await page.textContent('#triangles'),'153,356');
    await shot('desktop-lens');
    await startDemo();
    await page.waitForFunction(() => document.querySelector('#spread').valueAsNumber > 12);
    assert(!lens.equals(await picture(page)));
    await demo(true);
    if (review) {
      await page.waitForFunction(() => document.querySelector('#spread').valueAsNumber > 98);
      await page.waitForFunction(() => document.querySelector('#spread').valueAsNumber < 90);
    }
    await slider('spread',35);
    await demo(false);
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
    await code('samples: 0, maxPixels: 900000, occlusion: false');
    await select('tone','filmic');
    await code('"toneMapping":"filmic"');
    for (const level of ['balanced','high','auto']) {
      await select('quality',level);
      await frame(page);
      assert.equal(await page.textContent('#samples'),'4× MSAA');
      await code('samples: 4, maxPixels: ');
    }
    await scene('orrery');
    await picture(page);
    await select('segments','64');
    await frame(page);
    assert.equal(await page.textContent('#triangles'),'21,848');
    await startDemo();
    await page.waitForSelector('[data-material=gold][aria-pressed=true]');
    await demo(true);
    await scene('arcade');
    await picture(page);
    await startDemo();
    assert.equal(await input('look'),'classic');
    await page.waitForFunction(() => document.querySelector('#look').value === 'fast');
    assert(Number(await input('seek')) > 1.5);
    assert.equal(await page.textContent('#paint-mode'),await page.textContent('#look option:checked'));
    await demo(true);
    if (review) {
      await page.waitForFunction(() => document.querySelector('#look').value === 'coated');
      await page.waitForFunction(() => document.querySelector('#look').value === 'wet' && document.querySelector('#seek').valueAsNumber < 2);
      await demo(true);
    }
    await slider('seek',1);
    await demo(false);
    for (const look of ['classic','fast','coated','wet']) {
      await select('look',look);
      await code("raceLighting(model.scene, '"+look+"')");
    }
    await slider('seek',1.5);
    await page.click('#play');
    await page.waitForFunction(() => document.querySelector('#seek').valueAsNumber > 1.55);
    assert.equal(await page.textContent('#samples'),'4× MSAA');
    await page.click('#play');
    await page.click('#code summary');
    await load(glb);
    assert.equal(await page.locator('#slot option').count(),2);
    await picture(page);
    await page.locator('aside').evaluate(el => el.scrollTop = 0);
    await shot('desktop-local-model');
    await page.evaluate(() => { document.querySelector('#code').open = true; });
    await code('loadModel(file)');
    const camera = async () => JSON.parse((await page.textContent('#snippet')).match(/studio\.setCamera\((.*)\);/)[1]);
    const initial = await camera();
    await startDemo();
    await page.waitForFunction(() => document.querySelector('#rotation').valueAsNumber >= 3);
    const moved = await camera();
    assert.notEqual(initial.yaw,moved.yaw);
    assert.notEqual(initial.pitch,moved.pitch);
    await page.locator('canvas').press('ArrowRight');
    await demo(false);
    await page.locator('canvas').dblclick();
    await frame(page);
    assert.deepEqual(await camera(),initial);
    await startDemo();
    await page.click('#demo');
    await demo(false);
    await page.evaluate(() => { document.querySelector('#code').open = false; });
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
    for (const width of [320,390,981,1440]) {
      await page.setViewportSize({width,height:900});
      await checkLayout(page);
    }
    await page.waitForFunction(() => document.querySelector('#lens').width > 300);
    await page.click('.back');
    assert.equal(page.url(),base);
    await page.click('footer a[href="./studio.html"]');
    await page.waitForFunction(() => document.querySelector('#triangles').textContent === '85,546');
    for (const name of ['lens','arcade','orrery','speaker']) {
      await page.goto('about:blank');
      await page.goto(base+'#'+name);
      await page.waitForSelector('[data-scene='+name+'][aria-pressed=true]');
      await picture(page);
      assert.equal(await page.textContent('#samples'),'4× MSAA');
    }
    assert.deepEqual(errors,[]);
    console.log(new URL(base).pathname,'4 hashes, 5 auto demos, GLB/glTF/OBJ/SGL, drop, HDR, materials, PNG/GLB/SGL, languages, SEO, links, 0 errors');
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
  const types = {html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',xml:'application/xml',
    txt:'text/plain',mp4:'video/mp4',jpg:'image/jpeg'};
  const server = http.createServer(async (req,res) => {
    const file = new URL(req.url,'http://localhost').pathname.replace(/^\/(hqrender-js\/)?/,'') || 'index.html';
    try {
      if (!/^[\w./-]+$/.test(file) || file.includes('..') || file.startsWith('/')) throw Error();
      const data = await fs.readFile(path.join(root,file));
      const response = {...headers,'Content-Type':types[file.split('.').pop()] || 'application/octet-stream'};
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      if (file.endsWith('.mp4') && range) {
        const start = Number(range[1]), end = range[2] ? Number(range[2]) : data.length-1;
        res.writeHead(206,{...response,'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${data.length}`,
          'Content-Length':end-start+1});
        res.end(data.subarray(start,end+1));
      } else {
        res.writeHead(200,{...response,'Content-Length':data.length});
        res.end(data);
      }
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
