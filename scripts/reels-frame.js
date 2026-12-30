import { createStudio } from '../src/index.js';
import { createLens } from '../examples/lens.js';
import { createGallery } from '../examples/lighting.js';

const size = [1280,720];
const quality = { samples:4, maxPixels:1280*720, occlusion:true };
const tau = 2*Math.PI;
const ease = (a,b,t) => {
  const x = Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
};

function lens() {
  const model = createLens();
  const studio = createStudio(document.createElement('canvas'),{
    ...quality, shading:'cook-torrance', ibl:'ggx', culling:false,
    lighting:{ environment:createGallery(),key:.4,fill:.4,rim:.4,reflectionCompression:.8,background:'transparent' }
  });
  studio.setScene(model.scene);
  const { positions } = model.scene.parts.find(p => p.material === 'glass');
  let backZ = Infinity;
  for (let i=2;i<positions.length;i+=3) backZ = Math.min(backZ,positions[i]);
  studio.setMaterial('glass',{refraction:{
    backZ,ior:1.52,transmission:.98,reflection:1,dispersion:.05,thicknessScale:1
  }});
  return { studio, triangles:153356, update(t) {
    const cycle = tau*t/8;
    const progress = ease(1.8,4.6,t)-ease(4.6,6.8,t);
    const turn = ease(1.4,4.65,t)-ease(4.65,7.3,t);
    const camera = model.camera(progress);
    camera.yaw = 29-11*Math.sin(cycle)+30*turn;
    camera.pitch = 13+4*Math.cos(cycle);
    camera.roll = -12+7*turn+3*Math.sin(cycle);
    camera.distance = 151-5*Math.sin(cycle)+86*turn+9*progress;
    studio.setCamera(camera);
    studio.setLighting({rotation:26*Math.sin(cycle)-8*Math.sin(2*cycle)});
    for (const [id,transform] of Object.entries(model.pose(progress))) studio.setTransform(id,transform);
  }};
}

// These classic-script bindings belong to WatchLab's WebDeploy page. Use its
// decoded meshes, materials, pose function and renderer without rewriting the app.
function watch() {
  const { studio, version } = renderer;
  const parts = JSON.parse(document.getElementById('metadata').textContent).parts;
  if (parts.length !== 39 || version !== '1.1.0') throw Error('Unexpected WatchLab build: '+version);
  studio.setQuality({...quality,shadowMapSize:2048});
  studio.setLighting({background:'transparent',exposure:.93});
  const fov = 16;
  return { studio, triangles:991155, update(t) {
    const cycle = tau*t/10;
    const flip = ease(2.2,4.45,t);
    const reveal = ease(4.6,7.6,t)-ease(7.6,10,t);
    const turn = ease(4.65,7.45,t);
    const home = ease(7.6,9.95,t);
    const wide = ease(4.55,7.3,t)-ease(7.72,9.96,t);
    const span = 45-3*Math.sin(cycle)+27*wide;
    studio.setCamera({target:[0,0,0],fov,distance:span/(2*Math.tan(fov*Math.PI/360)),
      yaw:17-13*Math.sin(cycle)+169*flip+43*turn+148*home,
      pitch:8+4*Math.cos(cycle)+7*wide,roll:-19+6*Math.sin(cycle)+28*flip-18*turn-10*home});
    // Reset the hands while the back faces the camera and wind the hidden
    // gear train back under the dial. The visible balance runs at 3 Hz throughout.
    const movement = t-10*ease(.15,2.15,t);
    const hands = t-10*ease(3.65,4.65,t);
    for (const group of parts) {
      const run = group.layer === 'balance' ? t : group.name.startsWith('Wheel') ? movement : hands;
      const [[x,y,z],angle] = pose({...s, time:movement+6,run,progress:reveal},group);
      const rotation = group.layer === 'crown' ? [-angle,0,0] : [0,0,angle];
      for (const mesh of group.meshes) studio.setTransform(group.name+'/'+mesh.material,{position:[y,z,-x],rotation});
    }
  }};
}

window.setupReel = name => {
  const {studio,triangles,update} = name === 'lens' ? lens() : watch();
  const gl = studio.canvas.getContext('webgl2');
  const gpu = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  if (!/6900 XT/i.test(gpu)) throw Error('Expected RX 6900 XT, got '+gpu);
  studio.resize(...size,1);
  const output = document.createElement('canvas');
  [output.width,output.height] = size;
  const ctx = output.getContext('2d',{alpha:false});
  const bg = ctx.createRadialGradient(575,280,10,580,325,780);
  bg.addColorStop(0,'#34495f');
  bg.addColorStop(.62,'#142337');
  bg.addColorStop(1,'#070e19');
  ctx.fillStyle = bg;
  window.captureFrame = frame => {
    update(frame/60);
    const stats = studio.render();
    if (stats.samples !== 4 || stats.triangles !== triangles || stats.width !== 1280 || stats.height !== 720)
      throw Error(JSON.stringify(stats));
    ctx.fillRect(0,0,...size);
    ctx.drawImage(studio.canvas,0,0);
    return output.toDataURL().split(',')[1];
  };
  return {gpu,triangles};
};
