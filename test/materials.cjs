const { build } = require('esbuild');
const path = require('node:path');

// Compare actual WebGL pixels against equivalent constant material parameters.
// This avoids reference screenshots tied to a specific browser or GPU.
async function testMaterials(page) {
  const bundle = await build({
    entryPoints: [path.resolve(__dirname, '../src/index.js')],
    bundle: true, write: false, globalName: 'MaterialFixture'
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  return page.evaluate(() => {
    const check = (ok, label) => { if (!ok) throw Error(label); };
    const difference = (a,b) => Math.max(...a.map((x,i) => Math.abs(x-b[i])));
    const close = (a,b,label) => check(difference(a,b)<=3, label+' ('+a+' vs '+b+')');
    const pixel = (r,g,b) => new ImageData(new Uint8ClampedArray([r,g,b,255]),1,1);
    const linear = v => ((v/255+.055)/1.055)**2.4;
    const canvas = document.createElement('canvas');
    const background = [.01,.02,.03];
    const sdk = MaterialFixture.createStudio(canvas, { samples:0, occlusion:false, lighting:{background} });
    const gl = canvas.getContext('webgl2');
    sdk.resize(64,64,1.5);
    const quad = {
      id:'tile',material:'test',positions:new Float32Array([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0]),
      texcoords:new Float32Array([0,1, 1,1, 0,0, 1,0]), indices:new Uint16Array([0,1,2, 2,1,3])
    };
    const base = {color:[.53,.19,.065],metalness:.83,roughness:.72};
    function scene(material,normal=[0,0,1],uv=quad.texcoords) {
      const normals = new Float32Array([...normal,...normal,...normal,...normal]);
      sdk.setScene({ materials:{test:material}, parts:[{...quad,normals,texcoords:uv ?? undefined}] });
    }
    function sample(patch) {
      if (patch) sdk.setMaterial('test',patch);
      sdk.render();
      const bytes = new Uint8Array(4);
      gl.readPixels(48,45,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
      check(gl.getError()===gl.NO_ERROR,'Material draw produced a WebGL error');
      return [...bytes];
    }
    try {
      const before = sdk.getSettings();
      background[0] = 1;
      before.lighting.background[1] = 1;
      before.lighting.tint[0] = 2;
      before.camera.target[0] = 3;
      before.quality.maxPixels = 1;
      const saved = sdk.getSettings();
      check(sdk.canvas===canvas && saved.width===64 && saved.height===64 && saved.pixelRatio===1.5,
        'Snapshot preserves logical dimensions');
      check(saved.lighting.background.join()==='0.01,0.02,0.03' &&
        saved.lighting.tint[0]===1 && saved.camera.target[0]===0 && saved.quality.maxPixels>1,
        'Settings alias mutable inputs');

      scene(base);
      const initial=sample();
      const packed=pixel(0,147,35);
      const actual=sample({metallicRoughnessMap:packed});
      const expected=sample({metallicRoughnessMap:null, roughness:.72*147/255, metalness:.83*35/255});
      close(actual,expected,'Linear G/B channels');
      check(difference(initial,actual)>5,'Metallic-roughness map had no effect');

      const normalMap=pixel(219,191,219);
      const direction=[183,127,183];
      scene({...base,normalMap});
      const tilted=sample();
      check(difference(initial,tilted)>5,'Normal map had no effect');
      close(sample({normalScale:0}),initial,'Zero normal scale');
      close(sample({normalScale:1,normalMap:null}),initial,'Removed normal map');
      scene(base,[direction[0],-direction[1],direction[2]]);
      close(tilted,sample(),'Normal orientation');
      scene({...base,normalMap,normalScale:.5},undefined,new Float32Array([1,1, 0,1, 1,0, 0,0]));
      const mirrored=sample();
      scene(base,[-direction[0]*.5,-direction[1]*.5,direction[2]]);
      close(mirrored,sample(),'Mirrored UVs and normal scale');
      for (const uv of [null,new Float32Array(8)]) {
        scene({...base,normalMap},undefined,uv);
        close(sample(),initial,'Missing or singular UVs');
      }

      sdk.setLighting({key:0,fill:0,rim:0,reflection:0});
      scene({color:[1,1,1],occlusionMap:packed,metallicRoughnessMap:packed});
      const dark=sample();
      close(dark,[0,0,0,255],'AO must use linear R');
      const half=sample({occlusionStrength:.5});
      close(half,sample({occlusionMap:null,color:[.5,.5,.5]}),'Partial occlusion');
      check(difference(half,dark)>10,'Occlusion was not applied');
      const shared=pixel(128,64,32);
      const srgb=sample({metallicRoughnessMap:null,albedo:shared,color:[1,1,1]});
      close(srgb,sample({albedo:null,color:[128,64,32].map(linear)}),'sRGB base color');
      scene({color:[0,0,0],emissiveMap:shared,emissive:[1,.5,1],occlusionMap:packed});
      const glow=sample();
      close(glow,sample({emissiveMap:null,emissive:[linear(128),linear(64)*.5,linear(32)]}),'sRGB emission');
      check(glow[0]>100,'Emission did not survive zero indirect light');
      close(sample({emissive:[0,0,0]}),dark,'Disabled emission');

      // A single bitmap may supply both encoded colour and linear data.
      scene({...base,normalMap,albedo:shared,emissive: [.1,.2,.3],
        metallicRoughnessMap:shared,occlusionMap:shared,emissiveMap:shared});
      const combined=sample();
      let failed=false;
      try { sdk.setMaterial('test',{normalMap:packed,emissiveMap:1}); }
      catch { failed=true; }
      check(failed,'Invalid map accepted');
      close(sample(),combined,'Partial upload damaged a live material');
      sdk.setMaterial('test',{metallicRoughnessMap:null,emissiveMap:null});
      const copy = sdk.getScene();
      const mat = copy.materials.test;
      check(mat.albedo===shared && mat.occlusionMap===shared && !mat.emissiveMap &&
        copy.parts[0].positions===quad.positions && !('maps' in mat),'Scene snapshot');
      const kept=sample();
      scene({...base,normalMap,albedo:shared,occlusionMap:shared,emissive:[.1,.2,.3]});
      close(sample(),kept,'Shared texture deleted while still in use');
      return { initial, tilted, glow };
    } finally { sdk.dispose(); }
  });
}

module.exports = { testMaterials };
