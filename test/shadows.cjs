const { build } = require('esbuild');

async function testShadows(page) {
  const result=await build({entryPoints:['src/index.js'],bundle:true,write:false,globalName:'ShadowTest'});
  await page.addScriptTag({content:result.outputFiles[0].text});
  const report = await page.evaluate(async ()=>{
    function check(ok,msg) { if(!ok) throw Error(msg); }
    const canvas=document.createElement('canvas');
    const studio=ShadowTest.createStudio(canvas,{
      shadowMapSize:1024, samples:0, occlusion:false, camera:{pitch:90,distance:5},
      lighting:{key:1,fill:0,rim:0,reflection:0,shadowStrength:1,background:'transparent'}
    });
    const gl=canvas.getContext('webgl2');
    const ground = {
      positions:new Float32Array([-1.25,0,1.25, 1.25,0,1.25, 1.25,0,-1.25, -1.25,0,-1.25]),
      normals:new Float32Array([0,1,0,0,1,0,0,1,0,0,1,0]),
      indices:new Uint16Array([0,1,2,0,2,3]),
      id:'receiver',material:'white'
    };
    const shadow = () => {
      // Sample below the raised tile along the light direction.
      const bytes=new Uint8Array(4);
      gl.readPixels(173,197,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
      check(bytes[3]===255 && gl.getError()===gl.NO_ERROR,'Depth or sampling failure');
      return bytes[0];
    };
    try {
      studio.setScene({materials:{white:{color:[.5,.5,.5]}},parts:[
        ground,{...ground,id:'caster',scale:.19,position:[0,.7,0]}
      ]});
      studio.resize(256,256,1);
      const cold=studio.render(), dark=shadow();
      check(cold.shadowDraws===2 && cold.draws===1,'Shadow submissions counted separately');
      studio.setCamera({distance:5.01});
      check(studio.render().shadowDraws===0 && Math.abs(shadow()-dark)<=2,'Reuse shadow after orbit');
      studio.setLighting({shadowStrength:0});
      check(studio.render().shadowDraws===0,'Zero strength');
      const bright=shadow();
      check(bright-dark>35,'Missing key shadow '+dark+' vs '+bright);
      studio.setLighting({shadowStrength:.5});
      check(studio.render().shadowDraws===0 && shadow()>dark+10 && shadow()<bright-10,'Shadow strength');
      studio.setLighting({shadowStrength:1,rotation:180});
      check(studio.render().shadowDraws===2 && shadow()>dark+35,'Rotation invalidation');
      studio.setLighting({rotation:0});
      studio.setTransform('caster',{visible:false});
      check(studio.render().shadowDraws===1 && shadow()>dark+35,'Hidden shadow');
      studio.setTransform('caster',{visible:true});
      studio.setQuality({shadowMapSize:512});
      check(studio.render().shadowDraws===2 && Math.abs(shadow()-dark)<=3,'Resize and visibility reset');
      studio.setTransform('caster',{position:[.9,.7,0]});
      check(studio.render().shadowDraws===2 && shadow()>dark+35,'Moving caster');
      studio.setTransform('caster',{position:[0,.7,0]});
      studio.setMaterial('white',{emissive:[.025,0,0]});
      const environment={width:8,height:4,data:new Float32Array(96).fill(.4)};
      studio.setLighting({environment});
      studio.setQuality({samples:4});
      check(studio.render().shadowDraws===2,'Detailed material, environment and shadows');
      const both=shadow();
      const ext=gl.getExtension('WEBGL_lose_context');
      if(ext) {
        const restored = new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('Shadow restoration timeout')),5000);
          canvas.addEventListener('webglcontextrestored',()=>{clearTimeout(timer);resolve();},{once:true});
          canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>ext.restoreContext(),100),{once:true});
        });
        ext.loseContext();
        await restored;
        check(studio.render().shadowDraws===0 && Math.abs(shadow()-both)<=3,'Rebuild depth and environment after context restoration');
      }
      studio.setQuality({shadowMapSize:0});
      check(studio.render().shadowDraws===0 && shadow()>both+25,'No residual shadows');
      studio.setQuality({shadowMapSize:512});
      studio.setMaterial('white',{finish:'glass'});
      check(studio.render().shadowDraws===0 && gl.getError()===gl.NO_ERROR,'No glass depth writes');
      return {dark,bright,restored:!!ext};
    } finally { studio.dispose(); }
  });
  console.log('Shadow map, cache invalidation, intensity and combined shader passed.',report);
}

module.exports={testShadows};
