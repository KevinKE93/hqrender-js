const { build } = require('esbuild');

async function testEnvironment(page) {
  const bundle = await build({
    stdin:{ contents:`
      import {createStudio} from './src/index.js';
      import {decodeHDR} from './src/hdr.js';
      window.createStudio=createStudio;
      window.decodeHDR=decodeHDR;
    `,resolveDir:process.cwd() }, bundle:true,write:false
  });
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  return page.evaluate(() => {
    const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
    const close=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<=3);
    const canvas=document.createElement('canvas');
    const studio=createStudio(canvas,{
      samples:0,occlusion:false,
      lighting:{key:0,fill:0,rim:0,background:[0,0,0],environmentIntensity:.05}
    });
    const gl=canvas.getContext('webgl2');
    const n=[0,0,1];
    studio.resize(97,97,1);
    studio.setScene({
      materials:{surface:{color:[1,1,1],metalness:1,roughness:0}},
      parts:[{id:'tile',material:'surface',
        positions:new Float32Array([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0]),
        normals:new Float32Array([...n,...n,...n,...n]),
        indices:new Uint16Array([0,1,2,2,1,3])}]
    });
    function render(lighting) {
      if (lighting) studio.setLighting(lighting);
      studio.render();
      const pixels=new Uint8Array(4);
      gl.readPixels(48,48,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      check(gl.getError()===gl.NO_ERROR,'Environment WebGL error');
      return [...pixels];
    }
    const baseline=render();
    // An original, non-power-of-two panorama with three narrow high-intensity
    // lights, including a blue strip crossing the longitude seam.
    const width=126,height=63;
    const header=new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 63 +X 126\n');
    const bytes=new Uint8Array(header.length+4*width*height);
    bytes.set(header);
    for (let y=28; y<35; y++) for (let x=0; x<width; x++) {
      const i=header.length+(y*width+x)*4;
      if (Math.abs(x-62.5)<4) bytes.set([128,0,0,132],i);
      if (Math.abs(x-94)<4) bytes.set([0,128,0,131],i);
      if (x<3 || x>=width-3) bytes.set([0,0,128,130],i);
    }
    const environment=decodeHDR(bytes);
    const created=[];
    const allocate=gl.createTexture.bind(gl);
    gl.createTexture=()=>{const tex=allocate();created.push(tex);return tex;};
    try {
      const sharp=render({environment});
      check(sharp[0]>140 && sharp[1]<5 && sharp[2]<5,'HDR brightness '+sharp);
      check(close(render({environmentIntensity:0}),[0,0,0,255]),'Zero environment intensity');
      const right=render({environmentIntensity:.05,rotation:90});
      check(right[1]>90 && right[0]<5 && right[2]<5,'Environment yaw '+right);
      const seam=render({rotation:179.99});
      check(seam[2]>60 && close(seam,render({rotation:-179.99})),'Longitude seam '+seam);
      studio.setMaterial('surface',{roughness:1});
      const soft=render({rotation:0});
      check(soft[0]<sharp[0]/2,'Roughness mip selection '+soft);
      studio.setMaterial('surface',{metalness:0});
      const diffuse=render({reflection:0});
      check(diffuse[0]>0,'Diffuse environment contribution');
      check(created.length===1,'Scalar updates reuploaded the environment');
      let failed=false;
      try { studio.setLighting({environment:{width,height,data:new Float32Array(2)}}); }
      catch { failed=true; }
      check(failed && close(render(),diffuse),'Invalid map changed the live environment');
      check(studio.getSettings().lighting.environment.data===environment.data,'Environment snapshot');
      const next={width:4,height:2,data:new Float32Array(24).fill(4)};
      const gray=render({environment:next});
      check(gray[0]>50 && close(gray,[gray[0],gray[0],gray[0],255]),'Environment replacement '+gray);
      check(!gl.isTexture(created[0]),'Previous map leaked on replacement');
      studio.setMaterial('surface',{metalness:1,roughness:0});
      check(close(render({environment:null,reflection:1}),baseline),'Studio lighting restore');
      check(!gl.isTexture(created.at(-1)),'Removed map leaked');
      render({environment});
      return {sharp,right,seam,soft,diffuse,gray};
    } finally {
      studio.dispose();
      check(created.every(tex=>!gl.isTexture(tex)),'Environment texture leaked at disposal');
    }
  });
}

module.exports={testEnvironment};
