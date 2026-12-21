const assert = require('node:assert/strict');
const { build } = require('esbuild');
const validator = require('gltf-validator');

async function testViewer(page) {
  const bundle = await build({
    stdin:{contents:`
      import {createViewer} from './src/viewer.js';
      import {encodeGLB} from './src/export.js';
      import {captureCanvas} from './src/capture.js';
      Object.assign(window,{createViewer,encodeGLB,captureCanvas});
    `,resolveDir:process.cwd()},
    define:{'import.meta.url':'undefined'}, format:'iife',bundle:true,write:false
  });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const result = await page.evaluate(async () => {
    function check(ok,msg) { if (!ok) throw Error(msg); }
    async function rejected(task, name) {
      try { await task(); }
      catch (e) { if (name) check(e.name === name,e.message); return; }
      throw Error('Expected rejection');
    }
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:240px;height:180px;touch-action:pan-y';
    document.body.append(canvas);
    const view = createViewer(canvas, {samples:0, maxPixels:50000, pixelRatio:1, camera:{yaw:8}});
    const bytes = new TextEncoder().encode('v -1 -1 0\nv 1 -1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt .5 1\nf 1/1 2/2 3/3\n');
    const file = new File([bytes],'mesh.obj');
    const src = await view.load(file);
    check(src.format === 'obj' && view.model === src, 'File input');
    const get = () => view.studio.getSettings();
    const dist = get().camera.distance;
    check(get().camera.yaw === 8, 'Camera preset');
    canvas.style.width = '90px';
    for (let i=0;i<20 && get().width!==90;i++) await new Promise(requestAnimationFrame);
    check(get().width===90 && get().camera.distance>1.8*dist, 'Resize and portrait fit');
    const beforeWheel = get().camera.distance;
    const wheel = () => canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:120,cancelable:true}));
    check(!wheel() && get().camera.distance>beforeWheel,'Wheel zoom');
    const active = view.load(bytes);
    const cancel = rejected(() => active,'AbortError');
    const second = await view.load(bytes.buffer,{fit:false});
    await cancel;
    check(view.model===second && get().camera.distance>beforeWheel,'Latest load, keep camera');
    const stop = new AbortController();
    const aborted = view.load(file,{signal:stop.signal});
    stop.abort();
    await rejected(() => aborted,'AbortError');
    const pending = view.load(file);
    view.cancel();
    await rejected(() => pending,'AbortError');
    await rejected(() => view.load(bytes,{camera:{distance:-1}}));
    check(view.model===second,'Invalid camera should keep the old model');
    let preview;
    await rejected(() => view.load(new Uint8Array(4),{
      preview:bytes, onPreview: model => { preview = model; }
    }));
    check(preview && preview===view.model && view.render().draws===1,'Preview survives failed upgrade');

    canvas.style.width = '240px';
    view.resize(240,180,1);
    view.fit({yaw:0});
    view.setLighting({background:[.2,.5,.8]});
    view.setQuality({occlusion:false});
    const part = preview.scene.parts[0];
    view.setMaterial(part.material,{color:[.8,.25,.07]});
    view.setTransform(part.id,{position:[3,0,0],visible:false});
    await rejected(() => view.fit());
    view.setTransform(part.id,{visible:true});
    view.fit();
    check(get().camera.target[0]===3,'Fit the current pose');
    view.setTransform(part.id,{position:[0,0,0],rotation:[0,0,2]});
    view.fit();
    const initial = JSON.stringify(get());
    const restore = () => check(JSON.stringify(get())===initial && canvas.width===240 && canvas.height===180,'Restore live viewport');
    const pixels = view.pixels({width:256,background:'transparent',samples:2,occlusion:true});
    check(pixels instanceof ImageData && pixels.height===192 && pixels.data[3]===0 &&
      pixels.data[4*(96*256+128)+3]===255,'Pixel output and alpha');
    restore();
    const detached = captureCanvas(view.studio,{height:90,camera:{yaw:-25}});
    check(detached.width===120 && detached!==canvas,'Detached canvas');
    restore();
    const task = view.capture({width:400,height:400,type:'image/png',camera:{yaw:45}});
    restore();
    const png = await task;
    const photo = await view.capture({width:128,height:96,type:'image/jpeg',quality:.95,background:'transparent'});
    check(photo.type==='image/jpeg' && png.type==='image/png','PNG and JPEG');
    const bmp = await createImageBitmap(photo);
    const dc = detached.getContext('2d');
    dc.drawImage(bmp,0,0);
    check(dc.getImageData(0,0,1,1).data[0]>=250,'White JPEG matte');
    bmp.close();
    let webp;
    try { webp = (await view.capture({type:'image/webp'})).type; }
    catch (e) { if (e.name!=='NotSupportedError') throw e; webp = 'unsupported'; }
    check(webp==='image/webp'||webp==='unsupported','WebP MIME');
    await rejected(() => view.capture({type:'image/bmp'}));
    await rejected(() => view.capture({quality:2}));
    await rejected(() => view.capture({width:9000,height:9000}));
    await rejected(() => view.capture({width:10,camera:{fov:-1}}));
    restore();
    const img = document.createElement('canvas');
    img.width=img.height=4;
    const g = img.getContext('2d');
    g.fillStyle='#c04f50'; g.fillRect(0,0,4,4);
    view.setMaterial(part.material,{albedo:img, emissiveMap:img, emissive:[.4,0,0],
      normalMap:img, normalScale:.25, metallicRoughnessMap:img, occlusionMap:img, occlusionStrength:.55});
    const {bytes:output} = await encodeGLB(view.studio.getScene());
    const model = await view.load(output);
    const mat = model.scene.materials[model.scene.parts[0].material];
    check(mat.albedo.width===4 && mat.normalScale===.25 && mat.occlusionStrength===.55 &&
      mat.emissiveMap && mat.metallicRoughnessMap && mat.normalMap && mat.occlusionMap,'Textured GLB reimport');
    check(view.render().triangles===1,'Reimport drawing');
    view.dispose(); view.dispose();
    check(mat.albedo.width===0 && canvas.style.touchAction==='pan-y' && wheel(),'Viewer lifetime');
    await rejected(() => view.load(file));
    const manual = createViewer(canvas,{autoResize:false,autoRender:false,controls:false});
    await manual.load(src.scene);
    manual.resize(160,120,1);
    check(wheel() && canvas.width===240 && manual.render().width===160,'Manual loop');
    manual.dispose();
    const frame = () => new Promise(requestAnimationFrame);
    const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
    const interactionQuality = {maxPixels:10800,settleMs:100};
    const settings = {autoResize:false,pixelRatio:1,maxPixels:43200,interactionQuality};
    for (const budget of [true,{maxPixels:0},{samples:3},{settleMs:-1},{occlusion:1}]) {
      await rejected(() => createViewer(canvas,{interactionQuality:budget}));
    }
    const dynamic = createViewer(canvas,settings);
    await dynamic.load(src.scene);
    const draws = [], normal = dynamic.studio.render;
    dynamic.studio.render = () => {
      const stats = normal();
      draws.push({...stats,occlusion:dynamic.studio.getSettings().quality.occlusion});
      return stats;
    };
    const gl = canvas.getContext('webgl2');
    const allocate = gl.createFramebuffer;
    let allocations = 0;
    gl.createFramebuffer = function () { allocations++; return allocate.call(this); };
    wheel(); wheel(); wheel();
    await frame();
    check(draws.length===1 && draws[0].width===120 && draws[0].height===90 &&
      draws[0].samples===0 && !draws[0].occlusion,'Coalesced interaction frame');
    const q = dynamic.studio.getSettings().quality;
    check(q.maxPixels===43200 && q.samples===4 && q.occlusion,'Preserve quality settings');
    const firstAllocations = allocations;
    dynamic.setQuality({maxPixels:27648});
    wheel(); await frame();
    check(draws.length===2 && draws[1].width===120 && allocations===firstAllocations,'Reuse interaction targets');
    gl.createFramebuffer = allocate;
    await wait(140); await frame(); await frame();
    check(draws.length===3 && draws[2].width===192 && draws[2].height===144 && draws[2].occlusion,
      'One idle redraw with latest quality');
    wheel(); await frame();
    check(dynamic.pixels().width===192,'Capture at normal quality during motion');
    wheel(); await frame();
    check(dynamic.render().width===192,'Explicit draw at normal quality during motion');
    const total = draws.length;
    await wait(140); await frame();
    check(draws.length===total,'Explicit render cancels idle redraw');
    wheel(); await frame();
    dynamic.dispose();
    const host = createViewer(canvas,{...settings,autoRender:false});
    await host.load(src.scene);
    wheel(); await frame();
    check(canvas.width===120 && host.render().width===240,'Manual loop retains full quality');
    await wait(140); await frame();
    check(draws.length===total+1,'Unmount cancels interaction work');
    host.dispose();
    return {webp,glb:Array.from(output)};
  });
  const report = await validator.validateBytes(Uint8Array.from(result.glb),{uri:'maps.glb',maxIssues:8});
  assert.equal(report.issues.numErrors,0,JSON.stringify(report.issues.messages));
  assert.equal(report.info.resources.filter(r => r.mimeType==='image/png').length,1);
  console.log('Viewer, captures, replacement, cleanup and GLB validation passed.',result.webp);
}
module.exports = {testViewer};
