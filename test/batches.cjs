const { build } = require('esbuild');

async function testBatches(page) {
  const bundle = await build({
    stdin:{contents:"import {createStudio} from './src/index.js'; window.batchStudio=createStudio;",
      resolveDir:process.cwd()},
    bundle:true, write:false, format:'iife'
  });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const report=await page.evaluate(() => {
    const check = (ok,msg) => { if (!ok) throw Error(msg); };
    const w=227, h=193;
    const tile = {
      positions:new Float32Array([-.22,-.21,0, .22,-.21,0, .22,.21,0, -.22,.21,0]),
      normals:new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1]),
      texcoords:new Float32Array([0,0, 1,0, 1,1, 0,1]),
      indices:new Uint16Array([0,1,2,0,2,3])
    };
    const positions = [
      [-.65,.6,0],[0,.6,.22],[.65,.6,.08],[-.65,-.04,0],[0,0,0],
      [.75,-.1,0],[-.65,-.68,0],[25,0,0],[.71,-.69,0],[0,-.75,0]
    ];
    const scene = {materials:{a:{color:[.54,.21,.06]},b:{color:[.14,.32,.65]}},
      parts:positions.map((position,i)=>({
        ...tile,id:'tile'+i,material:[3,4,9].includes(i) ? 'b' : 'a',
        position, rotation:[i*3,-i*4,i*5], scale:.9+i*.014, visible:i!==8
      }))};
    function create(optimized) {
      const canvas=document.createElement('canvas');
      const studio=batchStudio(canvas,{
        ...(optimized ? {} : {instancing:false,culling:false}),
        camera:{distance:4,fov:39},samples:0,occlusion:false,
        lighting:{background:'transparent'}
      });
      const gl=canvas.getContext('webgl2');
      studio.resize(w,h,1);
      studio.setScene(scene);
      const pixels=new Uint8Array(w*h*4);
      function draw() {
        const stats=studio.render();
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        check(gl.getError()===gl.NO_ERROR,'GL error after batch rendering');
        return stats;
      }
      return {studio,pixels,draw};
    }
    const ref=create(false), batched=create(true);
    const both=fn=>[ref,batched].forEach(({studio})=>fn(studio));
    let frames=0, maxError=0;
    function compare(label,draws,instanced,culled) {
      const source=ref.draw(), stats=batched.draw();
      check(stats.draws===draws && stats.instancedDraws===instanced && stats.culled===culled,
        label+' draw counts '+JSON.stringify(stats));
      check(source.triangles===stats.triangles+culled*2,label+' triangle count');
      check(source.draws*2===source.triangles && source.instancedDraws===0 && source.culled===0,
        'Reference drawing must use individual meshes');
      let painted=0;
      for (let i=0;i<ref.pixels.length;i++) {
        const delta=Math.abs(ref.pixels[i]-batched.pixels[i]);
        maxError=Math.max(maxError,delta);
        if ((i & 3)===3 && ref.pixels[i]) painted++;
      }
      check(painted>100,label+' empty image');
      check(maxError<=1,label+' pixel difference '+maxError);
      frames++;
    }
    try {
      compare('Shared tiles',4,3,1);
      both(s=>s.setTransform('tile5',{position:[.49,-.08,.16],rotation:[0,20,33],scale:.7}));
      compare('Moved instance',4,3,1);
      both(s=>{
        s.setTransform('tile0',{position:[-20,0,0]});
        s.setTransform('tile1',{visible:false});
        s.setTransform('tile7',{position:[.44,.12,-.5]});
        s.setTransform('tile8',{visible:true});
      });
      compare('New leaders',4,2,1);
      both(s=>s.setMaterial('b',{finish:'glass'}));
      compare('Batch becomes transparent',4,1,1);
      both(s=>s.setMaterial('a',{finish:'glass'}));
      compare('All transparent',9,0,0);
      both(s=>s.setMaterial('b',{finish:'plain'}));
      compare('Glass becomes opaque',7,1,0);
      const normalMap=new ImageData(new Uint8ClampedArray([160,103,231,255]),1,1);
      both(s=>{
        s.setMaterial('a',{finish:'plain',normalMap});
        s.setCamera({yaw:8,pitch:11,roll:-15});
      });
      compare('Detailed shader',4,2,1);
      batched.studio.setQuality({instancing:false});
      compare('Individual submissions',8,0,1);
      batched.studio.setQuality({instancing:true,culling:false});
      compare('No culling',4,3,0);
      batched.studio.setQuality({culling:true});
      both(s=>s.setScene(scene));
      compare('Replacement',4,3,1);
      both(s=>s.setTransform('tile7',{position:[.44,.12,-.5]}));
      compare('All centres in view',4,3,0);
      both(s=>s.setCamera({yaw:3}));
      compare('Reuse groups after orbit',4,3,0);
      both(s=>s.setMaterial('a',{finish:'leather'}));
      compare('Procedural shader variant',4,3,0);
      both(s=>s.setMaterial('a',{finish:'plain'}));
      both(s=>s.setTransform('tile7',{position:[25,0,0]}));
      compare('Invalidate groups and switch shader',4,3,1);
      return {frames,maxError};
    } finally { both(s=>s.dispose()); }
  });
  console.log('Opaque batch and frustum checks passed.',report);
}
module.exports={testBatches};
