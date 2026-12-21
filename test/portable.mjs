// An isolated software WebGL 2 check. Never run these browser flags against a
// remote page. Device dimensions and touch input are emulated.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const {outputFiles} = await build({
  stdin:{resolveDir:process.cwd(),contents:`
    import { createViewer, viewerProfile } from 'hqrender-js/viewer';
    import { materialPreset } from 'hqrender-js';
    import { createSpeaker } from './examples/finishes.js';
    Object.assign(window,{createViewer,viewerProfile,createSpeaker,materialPreset});
  `},
  format:'iife', define:{'import.meta.url':'undefined'}, bundle:true, write:false
});
const browser = await chromium.launch({
  channel:process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
  args:['--use-gl=angle','--use-angle=swiftshader']
});
try {
  const page = await browser.newPage({
    offline:true, serviceWorkers:'block', hasTouch:true, isMobile:true,
    viewport:{width:390,height:700}, deviceScaleFactor:3
  });
  const errors = [];
  page.on('request',()=>errors.push('Unexpected request'));
  page.on('pageerror',e=>errors.push(e.message));
  await page.setContent(`<!doctype html>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style>
    <canvas></canvas>`);
  await page.addScriptTag({content:outputFiles[0].text});
  const result = await page.evaluate(async()=>{
    const canvas = document.querySelector('canvas');
    const check = (ok,message)=>{ if (!ok) throw Error(message); };
    const gl = canvas.getContext('webgl2',{powerPreference:'high-performance'});
    check(gl,'Software WebGL 2 unavailable');
    // This diagnostic exists only in the isolated test. The SDK never queries it.
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    check(info && /SwiftShader/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)),
      'Cannot verify the SwiftShader backend');
    check(canvas.clientWidth===390 && canvas.clientHeight===700 && devicePixelRatio===3,'Emulated dimensions');
    check(matchMedia('(pointer: coarse)').matches,'Expected coarse pointer');
    const auto = viewerProfile();
    check(auto.maxPixels===(navigator.deviceMemory<=4 || navigator.hardwareConcurrency<=4 ? 900_000 : 2_100_000),
      'Automatic profile must respect the coarse pointer');
    check(viewerProfile('auto',{deviceMemory:8,hardwareConcurrency:8,coarsePointer:false}).maxPixels===8_400_000,
      'Explicit profile hints must replace browser hints');
    const available = format=>Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES));
    const depth = available(gl.DEPTH_COMPONENT24);
    const samples = available(gl.RGBA8).filter(s=>depth.includes(s));
    const scene = createSpeaker(materialPreset('ceramic'));
    const pixel = (x,y)=>{
      const color = new Uint8Array(4);
      gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,color);
      return color;
    };
    const quality = view=>view.studio.getSettings().quality;
    const initial = createViewer(canvas);
    const previous = quality(initial);
    initial.dispose();
    const rows = [];
    for (const name of ['high','balanced','compact']) {
      const profile = viewerProfile(name);
      const active = name==='compact';
      const view = createViewer(canvas,{...profile,autoRender:active,lighting:{background:'transparent'}});
      if (name==='high') check(JSON.stringify(quality(view))===JSON.stringify(previous),'Default quality changed');
      await view.load(scene);
      const {width,height,triangles,samples:actual} = view.render();
      const scale = Math.min(3,Math.sqrt(profile.maxPixels/(390*700)));
      check(width===Math.floor(390*scale) && height===Math.floor(700*scale),'Wrong pixel budget');
      check(actual===Math.max(0,...samples.filter(s=>s<=profile.samples)),'Unsupported sample count');
      const center = pixel(width>>1,height>>1);
      check(triangles===85546 && center[3]===255 && center[0]>40 && pixel(0,0)[3]===0,'Expected a visible speaker');
      check(gl.getError()===gl.NO_ERROR,'WebGL error');
      rows.push({name,width,height,samples:actual,triangles});
      if (!active) { view.dispose(); continue; }
      window.view = view;
      window.framesDrawn = [];
      const draw = view.studio.render;
      view.studio.render = ()=>{
        const frame = draw();
        framesDrawn.push([frame.width,frame.height]);
        return frame;
      };
    }
    return rows;
  });

  const session = await page.context().newCDPSession(page);
  const touch = (type,x)=>session.send('Input.dispatchTouchEvent',{
    type,touchPoints:x===undefined ? [] : [{x,y:350}]
  });
  await touch('touchStart',120);
  await touch('touchMove',200);
  await touch('touchMove',270);
  await touch('touchEnd');
  await page.waitForFunction(()=>framesDrawn.length>=2 &&
    framesDrawn.at(-1)[0]===Math.floor(390*Math.sqrt(900000/(390*700))),null,{timeout:8000});
  const drag = await page.evaluate(()=>{
    const {camera,quality} = view.studio.getSettings();
    const gl = view.studio.canvas.getContext('webgl2');
    const pixels = view.pixels();
    const alpha = pixels.data[((pixels.height>>1)*pixels.width+(pixels.width>>1))*4+3];
    view.dispose();
    return {yaw:camera.yaw,quality,first:framesDrawn[0],alpha,error:gl.getError()};
  });
  assert(drag.yaw!==0 && drag.quality.maxPixels===900_000 && drag.alpha===255);
  const scale = Math.sqrt(450000/(390*700));
  assert.deepEqual(drag.first,[Math.floor(390*scale),Math.floor(700*scale)]);
  assert.equal(drag.error,0);
  assert.deepEqual(errors,[]);
  console.log('Chromium',browser.version(),'SwiftShader · 390×700 CSS · DPR 3',result);
  console.log('Touch drag and idle restoration passed. Moving buffer',drag.first);
} finally { await browser.close(); }
