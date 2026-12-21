import { build } from 'esbuild';
import { chromium } from 'playwright';
import { baseline,commit,reference } from './reference.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

async function bundle(old) {
  const fixtures = `
    import {createLens} from './examples/lens.js';
    import {createGallery} from './examples/lighting.js';
    import {encodeGLB} from './src/export.js';
    import {decodeGLB} from './src/glb.js';
    window.fixtures = {createLens,createGallery,encodeGLB,decodeGLB};
  `;
  const buildResult = await build({
    stdin:{resolveDir:process.cwd(),contents:`
      import {createStudio} from './src/index.js';
      window.${old?'before':'after'} = createStudio;
      ${old?fixtures:''}
    `},
    plugins:old?[reference]:[], write:false, bundle:true, minify:true, target:'es2022'
  });
  return buildResult.outputFiles[0];
}

async function compare({width,height,requireD3D11,assets}) {
  const {createLens,createGallery,encodeGLB,decodeGLB} = window.fixtures;
  const lens = createLens();
  const {bytes} = await encodeGLB(lens.scene,{metersPerUnit:.001});
  if (bytes.byteLength!==5082628) throw Error('Unexpected GLB fixture');
  const model = await decodeGLB(bytes);
  const frames=[], pair=[], pixels=width*height;
  const flat = [21/255,28/255,39/255];
  const orbit = {pitch:16,fov:27,distance:.166,target:[0,0,.0025],roll:0};
  function setup(create) {
    const canvas=document.createElement('canvas');
    const studio=create(canvas,{lighting:{background:flat},camera:orbit});
    studio.resize(width,height,1);
    const gl=canvas.getContext('webgl2');
    const info=gl.getExtension('WEBGL_debug_renderer_info');
    const driver=info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    if (requireD3D11 && !/Direct3D11|D3D11/i.test(driver)) throw Error('D3D11 unavailable');
    const rgba=new Uint8Array(pixels*4), words=new Uint32Array(rgba.buffer);
    function draw(name) {
      const stats=studio.render(), settings=studio.getSettings();
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      const reuse=create===window.after && (name==='transparent'||name.startsWith('backdrop-'));
      const validPass=reuse ? stats.reused && stats.draws===0 && stats.shadowDraws===0
        : !stats.reused && stats.draws>0;
      if (gl.isContextLost() || gl.getError()!==gl.NO_ERROR ||
          gl.drawingBufferWidth!==width || gl.drawingBufferHeight!==height ||
          !validPass || !stats.triangles || stats.samples!==settings.quality.samples)
        throw Error(name+' failed WebGL, size, draw count or MSAA checks');
      let nonzero=0, opaque=0, edges=0;
      for (let i=0;i<pixels;i++) {
        if (words[i]) nonzero++;
        if (rgba[4*i+3]===255) opaque++;
        if (i>=width && Math.abs(rgba[4*i]-rgba[4*(i-width)])>24) edges++;
      }
      // A clear or a bare studio gradient alone cannot pass this check.
      const transparent=settings.lighting.background==='transparent';
      if (edges<100 || opaque<pixels*.02 || (transparent ? nonzero===pixels : opaque!==pixels))
        throw Error(name+' has no recognizable geometry or incorrect alpha');
      return {stats,nonzero};
    }
    return {studio,draw,rgba,words};
  }
  const both = fn => pair.forEach(({studio})=>fn(studio));
  function shot(name,check) {
    const [a,b]=pair;
    const prev=a.draw(name), next=b.draw(name);
    let changedPixels=0, maxChannelDelta=0, sumAbsoluteDelta=0;
    let left=width, top=height, right=0, bottom=0, first;
    for (let i=0;i<pixels;i++) {
      if (a.words[i]===b.words[i]) continue;
      changedPixels++;
      const x=i%width, y=height-1-Math.floor(i/width);
      if (!first) first={x,y,before:[...a.rgba.slice(4*i,4*i+4)],after:[...b.rgba.slice(4*i,4*i+4)]};
      left=Math.min(left,x); top=Math.min(top,y);
      right=Math.max(right,x); bottom=Math.max(bottom,y);
      for (let j=4*i;j<4*i+4;j++) {
        const diff=Math.abs(a.rgba[j]-b.rgba[j]);
        maxChannelDelta=Math.max(maxChannelDelta,diff);
        sumAbsoluteDelta+=diff;
      }
    }
    const row={name,nonzeroPixels:prev.nonzero,changedPixels,maxChannelDelta,sumAbsoluteDelta};
    if (first) Object.assign(row,{first,bounds:[left,top,right,bottom],candidateNonzeroPixels:next.nonzero});
    if (check && (!check(prev.stats) || !check(next.stats))) row.invalidStats=[prev.stats,next.stats];
    frames.push(row);
  }
  try {
    pair.push(setup(window.before));
    pair.push(setup(window.after));
    both(s=>s.setScene(model.scene));
    const full = stats=>stats.triangles===153356;
    // The same 24 camera steps as the Three.js orbit benchmark.
    for (let i=0;i<24;i++) {
      both(s=>s.setCamera({yaw:22+i*24/23}));
      shot('orbit-'+i,full);
    }
    for (const [name,yaw,pitch,roll] of [
      ['hero',34,16,0],['front',0,0,0],['oblique',74,-32,21],['rear',180,5,0]
    ]) {
      both(s=>s.setCamera({yaw,pitch,roll}));
      shot('glb-'+name,full);
    }
    both(s=>s.setCamera({...orbit,yaw:34}));
    for (const [samples,occlusion] of [[4,false],[0,true],[0,false]]) {
      both(s=>s.setQuality({samples,occlusion}));
      shot('glb-msaa'+samples+'-ao'+Number(occlusion),full);
    }
    both(s=>{
      s.setQuality({samples:4,occlusion:true});
      s.setScene(lens.scene);
      s.setLighting({background:'studio'});
      s.setCamera(lens.camera(0));
    });
    shot('assembly',full);
    for (const progress of [.47,1]) {
      const pose=lens.pose(progress);
      both(s=>{
        for (const [id,t] of Object.entries(pose)) s.setTransform(id,t);
        s.setCamera(lens.camera(progress));
      });
      shot('explode-'+progress,full);
    }
    both(s=>s.setMaterial('barrel',{color:[.65,.23,.1],finish:'brushed',roughness:.21}));
    shot('copper',full);
    both(s=>s.setLighting({background:'transparent'}));
    shot('transparent',full);
    const environment=createGallery();
    both(s=>{
      s.setLighting({environment,rotation:33,shadowStrength:.83,background:flat});
      s.setQuality({shadowMapSize:1024});
    });
    shot('hdr-shadow',s=>full(s)&&s.shadowDraws>0);
    both(s=>s.setCamera({yaw:57}));
    shot('hdr-cached-shadow',s=>full(s)&&s.shadowDraws===0);
    for(const [i,background] of ['studio',[.9,.2,.45],'transparent',flat].entries()) {
      both(s=>s.setLighting({background}));
      shot('backdrop-'+i,full);
    }
    both(s=>s.setLighting({exposure:.6}));
    shot('new-exposure',full);
    both(s=>s.setLighting({exposure:1,rotation:7}));
    shot('rotate-lights',s=>full(s)&&s.shadowDraws>0);

    const tile={
      positions:new Float32Array([-.4,-.4,0, .4,-.4,0, .4,.4,0, -.4,.4,0]),
      normals:new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1]),
      texcoords:new Float32Array([0,0, 1,0, 1,1, 0,1]),
      indices:new Uint16Array([0,1,2,0,2,3]), material:'tile'
    };
    const parts=Array.from({length:576},(_,i)=>({
      ...tile,id:'part'+i,position:[i%24-11.5,Math.floor(i/24)-11.5,0]
    }));
    const grid={parts,materials:{tile:{color:[.22,.41,.59],metalness:.5}}};
    both(s=>{
      s.setScene(grid);
      s.setCamera({yaw:0,pitch:0,roll:0,target:[0,0,0],fov:30,distance:58});
      s.setLighting({environment:null,rotation:0});
      s.setQuality({shadowMapSize:0});
    });
    shot('grid',s=>s.instancedDraws===1 && s.triangles===1152);
    both(s=>{
      s.setCamera({distance:21,yaw:18});
      s.setTransform('part300',{position:[.5,.5,.2],rotation:[12,-26,21],scale:.78});
    });
    shot('grid-culled',s=>s.instancedDraws===1 && s.culled>0);
    const map=new ImageData(new Uint8ClampedArray([150,123,248,255]),1,1);
    both(s=>s.setMaterial('tile',{normalMap:map,normalScale:.7,emissive:[.05,0,0]}));
    shot('grid-mapped');
    both(s=>s.setQuality({instancing:false,culling:false,samples:0}));
    shot('grid-individual',s=>s.instancedDraws===0 && s.draws===576);
    for (const name of assets) {
      const response=await fetch('/'+name+'.glb');
      if (!response.ok) throw Error('Missing fixture '+name);
      const asset=await decodeGLB(await response.arrayBuffer());
      try {
        const bottle=name==='WaterBottle';
        const textured=['albedo','metallicRoughnessMap'];
        if (bottle) textured.push('normalMap','occlusionMap','emissiveMap');
        for (const part of asset.scene.parts) {
          const material=asset.scene.materials[part.material];
          if (!part.texcoords || !textured.every(key=>material[key]?.width>0))
            throw Error(name+' missing UVs or expected textures');
        }
        const visible=s=>s.triangles===(bottle ? 4510 : 501776);
        both(s=>{
          s.setQuality({instancing:true,culling:true,samples:4,occlusion:true,shadowMapSize:0});
          s.setLighting({environment:null,rotation:0,background:'transparent'});
          s.setCamera(asset.camera);
          s.setScene(asset.scene);
        });
        shot(name+'-front',visible);
        both(s=>s.setCamera({yaw:29,pitch:11,distance:asset.camera.distance*1.1}));
        shot(name+'-oblique',visible);
        both(s=>{
          s.setLighting({environment,background:flat,rotation:-18,shadowStrength:.83});
          s.setQuality({shadowMapSize:1024});
        });
        shot(name+'-oblique-hdr-shadow',s=>visible(s)&&s.shadowDraws>0);
        both(s=>s.setCamera(asset.camera));
        shot(name+'-front-hdr-cached-shadow',s=>visible(s)&&s.shadowDraws===0);
      } finally {
        both(s=>s.setScene({parts:[],materials:{}}));
        asset.dispose();
      }
    }
    return {width,height,frames};
  } finally {
    both(s=>s.dispose());
    model.dispose();
  }
}

// --assets consumes two optional local GLBs. Fulfill their requests in memory
// with networking disabled. No external models are fetched or redistributed.
const fixtures = new Map();
if (process.argv.includes('--assets')) {
  for (const name of ['WaterBottle','MetalRoughSpheres']) {
    fixtures.set(name,await readFile('dist/assets/'+name+'.glb'));
  }
}
const win=process.platform==='win32';
const [old,current]=await Promise.all([bundle(true),bundle(false)]);
const browser=await chromium.launch({
  channel:process.env.BROWSER_CHANNEL || (win?'msedge':undefined),
  args:['--enable-webgl',...(win?['--use-angle=d3d11']:[])]
});
try {
  const report={baseline,commit,candidateBundle:current.hash,browser:browser.version(),
    backend:win?'D3D11':'WebGL 2',groups:[]};
  for (const [width,height] of [[800,600],[1600,1200]]) {
    const page=await browser.newPage({offline:true,deviceScaleFactor:1});
    try {
      if (fixtures.size) {
        const origin='http://localhost/';
        await page.route('**/*',route=>{
          const url=route.request().url();
          if (url===origin) return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
          for (const [name,body] of fixtures)
            if (url===origin+name+'.glb') return route.fulfill({contentType:'model/gltf-binary',body});
          return route.abort();
        });
        await page.goto(origin);
      }
      await page.addScriptTag({content:old.text});
      await page.addScriptTag({content:current.text});
      const group=await page.evaluate(compare,{width,height,requireD3D11:win,assets:[...fixtures.keys()]});
      assert.equal(group.frames.length,48+fixtures.size*4);
      group.changedPixels=group.frames.reduce((n,f)=>n+f.changedPixels,0);
      group.maxChannelDelta=Math.max(...group.frames.map(f=>f.maxChannelDelta));
      report.groups.push(group);
    } finally { await page.close(); }
  }
  const frames=report.groups.flatMap(g=>g.frames);
  const failed=frames.filter(f=>f.changedPixels || f.invalidStats);
  report.summary={
    frames:frames.length,
    comparedPixels:report.groups.reduce((n,g)=>n+g.width*g.height*g.frames.length,0),
    changedPixels:frames.reduce((n,f)=>n+f.changedPixels,0),
    maxChannelDelta:Math.max(...frames.map(f=>f.maxChannelDelta)),
    invalidFrames:frames.filter(f=>f.invalidStats).length
  };
  await mkdir('dist/fidelity',{recursive:true});
  await writeFile('dist/fidelity/results.json',JSON.stringify(report)+'\n');
  console.log(report.summary);
  assert.equal(failed.length,0,'Review pixel or draw mismatches in dist/fidelity/results.json');
} finally { await browser.close(); }
