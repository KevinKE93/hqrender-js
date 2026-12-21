const { build } = require('esbuild');

async function testPBR(page) {
  const bundle = await build({entryPoints:['src/index.js'], bundle:true, write:false, globalName:'PBRTest'});
  await page.addScriptTag({ content:bundle.outputFiles[0].text });
  const report = await page.evaluate(async () => {
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    function rejects(fn, key) {
      try { fn(); } catch (error) {
        check(error instanceof RangeError && error.message.includes(key), 'Unexpected error for '+key);
        return;
      }
      throw Error('Accepted invalid '+key);
    }
    const canvas = document.createElement('canvas');
    for (const key of ['shading','ibl']) rejects(() => PBRTest.createStudio(canvas,{[key]:'bad'}),key);
    const size=129, center=4*((size*size-1)/2);
    const panel = { id:'panel', material:'paint',
      positions:new Float32Array([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0]),
      normals:new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1]),
      texcoords:new Float32Array([0,0, 1,0, 1,1, 0,1]), indices:new Uint16Array([0,1,2,0,2,3]) };
    const glass = { ...panel, id:'lens', material:'glass', scale:.74, position:[0,0,.55],
      normals:new Float32Array([-.4,-.4,1, .4,-.4,1, .4,.4,1, -.4,.4,1]) };
    const stripes=document.createElement('canvas');
    stripes.width=stripes.height=64;
    const ctx=stripes.getContext('2d');
    ctx.fillStyle='#181818'; ctx.fillRect(0,0,64,64);
    ctx.fillStyle='white';
    for(let x=0;x<64;x+=8) ctx.fillRect(x,0,4,64);
    const paint={color:[.68,.36,.18],roughness:.6};
    const environment={width:64,height:32,data:new Float32Array(64*32*3).fill(.18)};
    for(let y=14;y<18;y++) for(let x=30;x<34;x++) environment.data.fill(4,(y*64+x)*3,(y*64+x+1)*3);
    const lens={backZ:-.36,ior:1.6,transmission:1,reflection:0};
    let studio,gl;
    function setup(options) {
      studio=PBRTest.createStudio(canvas,{camera:{distance:4},samples:0,occlusion:false,
        lighting:{environment,background:'transparent'},...options});
      studio.resize(size,size,1);
      studio.setScene({materials:{paint},parts:[panel]});
      gl=canvas.getContext('webgl2');
    }
    function draw() {
      const stats=studio.render(), pixels=new Uint8Array(size*size*4);
      gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      check(gl.getError()===gl.NO_ERROR,'PBR WebGL error');
      return {pixels,stats};
    }
    function compare(a,b,label,different=true) {
      let changed=0;
      for(let i=0;i<a.pixels.length;i++) if(Math.abs(a.pixels[i]-b.pixels[i])>2) changed++;
      check(different ? changed>100 : changed===0,label+' changed '+changed+' channels');
    }
    const set = refraction => studio.setMaterial('glass',{refraction});
    const modes={shading:'cook-torrance',ibl:'ggx'};
    const rates=[];
    try {
      setup({});
      const classic=draw();
      check(studio.getSettings().shading==='classic' && studio.getSettings().ibl==='classic','Classic defaults');
      studio.setMaterial('paint',{clearcoat:1,refraction:lens});
      compare(draw(),classic,'Inactive classic options',false);
      studio.setLighting({reflectionCompression:1});
      compare(draw(),classic,'Classic HDR compression must be inactive',false);
      studio.dispose();
      setup({shading:'cook-torrance'});
      const cook=draw();
      compare(classic,cook,'Cook-Torrance');
      studio.dispose();
      setup({ibl:'ggx'});
      compare(classic,draw(),'GGX with classic direct lighting');
      studio.dispose();
      setup(modes);
      const ggx=draw();
      compare(cook,ggx,'GGX');
      studio.setMaterial('paint',{refraction:lens});
      compare(ggx,draw(),'Refraction on an opaque material',false);
      studio.setMaterial('paint',{clearcoat:1,clearcoatRoughness:.04});
      const coated=draw();
      compare(ggx,coated,'Clearcoat');
      studio.setMaterial('paint',{clearcoatRoughness:.85});
      compare(coated,draw(),'Clearcoat roughness');
      studio.setMaterial('paint',{clearcoat:0});
      compare(ggx,draw(),'Clearcoat removal',false);
      studio.setMaterial('paint',{metalness:1,roughness:.18});
      const metal=draw();
      studio.setLighting({reflectionCompression:1});
      const compressed=draw();
      check(compressed.pixels[center]<metal.pixels[center]-10,'GGX reflection compression');
      studio.setLighting({toneMapping:'filmic'});
      compare(compressed,draw(),'Filmic transfer');
      const focus={center:[0,0,0],radius:2};
      studio.setQuality({shadowMapSize:512});
      studio.setLighting({key:1,fill:0,rim:0,environment:null,reflection:0,ambient:0,
        shadowFocus:focus,shadowStrength:1});
      const tile={...panel,id:'tile',scale:.13,position:[0,0,.46]};
      studio.setScene({materials:{paint},parts:[panel,tile]});
      const dark=draw();
      check(dark.stats.shadowDraws===2 && draw().stats.shadowDraws===0,'Local shadow cache');
      const settings=studio.getSettings();
      settings.lighting.shadowFocus.center[0]=42;
      check(studio.getSettings().lighting.shadowFocus.center[0]===0,'Shadow focus snapshot alias');
      studio.setLighting({shadowFocus:{center:[20,20,20],radius:1}});
      const lit=draw();
      check(lit.stats.shadowDraws===0,'Outside local shadow volume');
      compare(dark,lit,'Shadow focus');
      studio.setLighting({shadowFocus:null});
      check(draw().stats.shadowDraws===2,'Return to full shadows');

      // The tilted camera sees both the upright emissive panel and the floor.
      // With contact shading disabled the reflection alone needs resolved depth.
      const floor={...panel,id:'floor',material:'floor',rotation:[-90,0,0],scale:3};
      const sign={...panel,id:'sign',material:'sign',position:[0,.32,0],scale:.3};
      studio.setQuality({shadowMapSize:0,samples:4,occlusion:false});
      studio.setCamera({pitch:18});
      studio.setScene({materials:{floor:{color:[0,0,0],specular:0},sign:{color:[0,0,0],emissive:[2,.01,0]}},
        parts:[floor,sign]});
      const dry=draw();
      const ground={planeY:0,strength:1,maxDistance:4};
      studio.setLighting({groundReflection:ground});
      const wet=draw();
      const reflected=studio.getSettings().lighting.groundReflection;
      reflected.strength=0;
      check(studio.getSettings().lighting.groundReflection.strength===1,'Ground reflection snapshot alias');
      let red=0;
      for(let i=0;i<center-4*size;i+=4) {
        if(wet.pixels[i]>dry.pixels[i]+8 && wet.pixels[i]>wet.pixels[i+1]+8) red++;
      }
      check(red>30,'Missing reflected sign on the floor, red pixels '+red);
      studio.setLighting({groundReflection:{...ground,strength:0}});
      compare(dry,draw(),'Zero-strength ground reflection',false);
      studio.setLighting({groundReflection:null});
      compare(dry,draw(),'Removed ground reflection',false);
      studio.setCamera({pitch:0});

      studio.setQuality({shadowMapSize:0,occlusion:true});
      studio.setLighting({environment,ambient:1,reflection:1,reflectionCompression:.3});
      studio.setScene({materials:{paint:{...paint,albedo:stripes},glass:{color:[1,1,1],finish:'glass'}},
        parts:[panel,glass]});
      for(const samples of [0,4]) {
        studio.setQuality({samples});
        studio.setLighting({toneMapping:samples ? 'filmic' : 'classic'});
        set(null);
        const plain=draw();
        rates.push(plain.stats.samples);
        // A white HDR emitter at the normal incidence reflection must survive
        // the small Fresnel weight. Applying the display curve first caps it.
        set({...lens,transmission:0,reflection:1});
        const highlight=draw().pixels[center];
        check(highlight>85,'Dim lens highlight '+highlight);
        set({...lens,transmission:0,reflection:0});
        check(draw().pixels[center]<3,'Missing lens reflection control');
        set(lens);
        const refracted=draw();
        compare(plain,refracted,'Glass refraction '+samples);
        set({...lens,dispersion:.2});
        const dispersed=draw();
        compare(refracted,dispersed,'Dispersion '+samples);
        for(let i=1;i<dispersed.pixels.length;i+=4)
          check(Math.abs(refracted.pixels[i]-dispersed.pixels[i])<=2,'Dispersion shifted the green ray');
        const copy=studio.getScene();
        copy.materials.glass.refraction.ior=1;
        check(studio.getScene().materials.glass.refraction.ior===1.6,'Lens snapshot alias');
        rejects(()=>set({...lens,dispersion:.21}),'dispersion');
        rejects(()=>studio.setLighting({reflectionCompression:-.1}),'reflectionCompression');
        compare(draw(),dispersed,'Invalid patch mutated optics',false);
        studio.setLighting({background:[.8,.7,.5]});
        const cached=draw();
        check(cached.stats.reused && !cached.stats.draws,'Lens background was redrawn');
        studio.setCamera({yaw:0});
        compare(cached,draw(),'Lens backdrop reuse',false);
        studio.setLighting({background:'transparent'});
        for(const disabled of [{...lens,ior:1},{...lens,thicknessScale:0},null]) {
          set(disabled);
          compare(plain,draw(),'Disabled refraction '+samples,false);
        }
        studio.setTransform('panel',{visible:false});
        set(lens);
        check(draw().pixels[center+3]===0,'Neutral glass on an empty background');
        set({...lens,reflection:1,transmission:.98,dispersion:.2});
        const alpha=draw().pixels[center+3];
        check(alpha>0 && alpha<100,'Lens on transparent background '+alpha);
        studio.setTransform('panel',{visible:true});
      }
      studio.setMaterial('paint',{clearcoat:.9,specular:.6,emissive:[.02,0,0],occlusionMap:stripes});
      studio.setQuality({shadowMapSize:512});
      studio.setLighting({shadowFocus:focus});
      const combined=draw();
      check(combined.stats.shadowDraws===1,'Glass cast a shadow');
      const ext=gl.getExtension('WEBGL_lose_context');
      if(ext) {
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('PBR context restoration timeout')),6000);
          canvas.addEventListener('webglcontextrestored',()=>{clearTimeout(timer);resolve();},{once:true});
          canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>ext.restoreContext(),100),{once:true});
          ext.loseContext();
        });
        compare(combined,draw(),'Restored optics',false);
      }
      return {rates,red,restored:!!ext};
    } finally { studio?.dispose(); }
  });
  console.log('PBR lighting, shadows, lens and context restoration passed.',report);
}

module.exports={testPBR};
