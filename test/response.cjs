const { build }=require('esbuild');

async function testResponse(page) {
  const result=await build({entryPoints:['src/index.js'],bundle:true,write:false,globalName:'ResponseTest'});
  await page.addScriptTag({content:result.outputFiles[0].text});
  const report=await page.evaluate(()=>{
    const {createStudio,materialPreset}=ResponseTest;
    const check=(ok,message)=>{if(!ok)throw Error(message);};
    const canvas=document.createElement('canvas');
    const studio=createStudio(canvas,{lighting:{background:'transparent'},camera:{distance:4}});
    const gl=canvas.getContext('webgl2');
    const part={id:'front',material:'surface',positions:new Float32Array([-.9,-.9,0,.9,-.9,0,.9,.9,0,-.9,.9,0]),
      indices:new Uint16Array([0,1,2,0,2,3]),normals:new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1])};
    const scene={materials:{surface:{color:[.6,.3,.15],roughness:.35}},parts:[part]};
    function draw() {
      const stats=studio.render(),{width,height}=stats;
      const pixels=new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      check(gl.getError()===gl.NO_ERROR,'WebGL error');
      return {stats,pixels,red:pixels[4*((height>>1)*width+(width>>1))]};
    }
    const set=patch=>studio.setMaterial('surface',patch);
    const lighting=patch=>studio.setLighting(patch);
    let comparisons=0;
    function match(cached,label){
      // Reapply the camera to force fresh geometry and depth for the reference.
      studio.setCamera(studio.getSettings().camera);
      const full=draw();
      check(full.stats.draws>0 && full.pixels.length===cached.pixels.length,label+' missing draw');
      check(full.pixels.every((v,i)=>v===cached.pixels[i]),label+' stale pixels');
      comparisons++;
    }
    try {
      studio.resize(173,129,1);
      studio.setScene(scene);
      lighting({reflection:0,key:0,fill:0,rim:0});
      const indirect=draw().red;
      lighting({ambient:0});
      check(indirect>25 && draw().red===0,'Indirect diffuse');
      lighting({ambient:1});
      set({diffuse:0});
      check(draw().red===0,'Local diffuse');
      lighting({reflection:1});
      const reflection=draw().red;
      set({reflection:0});
      check(reflection>5 && draw().red===0,'Local reflection');
      lighting({key:1,fill:1,rim:1,specular:1});
      set({roughness:1,metalness:1});
      const highlight=draw().red;
      set({specular:0});
      check(highlight>5 && draw().red===0,'Local highlight');
      set({specular:1});
      lighting({specular:0});
      check(draw().red===0,'Global highlight');
      lighting({diffuse:0});
      set({diffuse:1,metalness:0,emissive:[.12,0,0]});
      const emitted=draw().red;
      set({emissive:[0,0,0]});
      check(emitted>10 && draw().red===0,'Emission independent of response');
      for(const [name,value] of [['diffuse',-1],['specular',NaN],['ambient',Infinity]]) {
        let rejected=false;
        try {lighting({[name]:value});} catch(e){rejected=e instanceof RangeError;}
        check(rejected && draw().red===0,'Invalid '+name+' mutated lighting');
      }
      lighting({specular:1,diffuse:1});
      for(const name of ['gold','brushedSteel','ceramic','leather','glass','mattePlastic']){
        set(materialPreset(name));
        const first=draw();
        check(first.stats.draws===1 && first.red>0,'Preset '+name);
        lighting({background:[.15,.2,.25]});
        const next=draw();
        check(next.stats.reused && !next.stats.draws && !next.stats.shadowDraws && next.stats.triangles===2,'Reuse '+name);
        match(next,name+' backdrop');
        lighting({background:'transparent'});
        match(draw(),name+' transparent');
        lighting({rotation:37,exposure:.9});
        match(draw(),name+' relight');
      }
      for(const change of [
        ()=>studio.setTransform('front',{position:[.24,.17,0]}),
        ()=>studio.setCamera({yaw:14}),
        ()=>studio.resize(128,117,1),
        ()=>studio.setQuality({samples:0,occlusion:false}),
        ()=>studio.setScene(scene),
        ()=>lighting({key:.42}),
        ()=>set({color:[1,0,0]})
      ]) {
        change();
        lighting({background:'studio'});
        const next=draw();
        check(next.stats.draws===1,'Cache invalidation');
        match(next,'invalidate');
      }
      studio.resize(512,512,1);
      studio.setQuality({samples:4,occlusion:true});
      studio.setCamera({yaw:0});
      const insert={...part,id:'insert',scale:.52,indices:new Uint16Array([2,1,0,3,2,0]),position:[0,0,.014]};
      studio.setScene({...scene,parts:[part,insert]});
      draw();
      set({doubleSided:true});
      match(draw(),'enable back faces');
      set({doubleSided:false});
      match(draw(),'disable back faces');
      return {comparisons};
    } finally {studio.dispose();}
  });
  console.log('Response, depth and backdrop checks passed.',report);
}
module.exports={testResponse};
