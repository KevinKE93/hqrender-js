import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer,
  PMREMGenerator, ACESFilmicToneMapping } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createLens } from '../../examples/lens.js';
import { encodeGLB } from '../../src/export.js';
import { decodeGLB } from '../../src/glb.js';
import { createStudio } from '../../src/index.js';

const background=0x151c27;
const pitch=16, fov=27, distance=.166, targetZ=.0025;
const rad=Math.PI/180;

export async function hq(canvas,bytes,create) {
  const model=await decodeGLB(bytes);
  const studio=create(canvas,{
    lighting:{background:[21/255,28/255,39/255]},
    camera:{pitch,fov,distance,target:[0,0,targetZ]}
  });
  studio.setScene(model.scene);
  return {
    draw(yaw,background) {
      if (background!==undefined) studio.setLighting({background});
      else studio.setCamera({yaw});
      const stats=studio.render();
      if (stats.samples!==4) throw Error('This comparison needs 4x MSAA');
      return stats.triangles;
    },
    resize(w,h) { studio.resize(w,h,1); },
    dispose(){studio.dispose();model.dispose();}
  };
}

export async function three(canvas,bytes,room) {
  const renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  const scene=new Scene(), camera=new PerspectiveCamera(fov,1,distance*.01,distance*64);
  const gl=renderer.getContext();
  if (gl.getParameter(gl.SAMPLES)!==4) throw Error('This comparison needs 4x MSAA');
  const model=await new GLTFLoader().parseAsync(bytes.slice().buffer,'');
  renderer.setClearColor(background);
  scene.add(model.scene);
  let map;
  if (room) {
    const environment=new RoomEnvironment();
    const generator=new PMREMGenerator(renderer);
    map=generator.fromScene(environment);
    scene.environment=map.texture;
    renderer.toneMapping=ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.25;
    generator.dispose();
    environment.dispose();
  } else {
    const key=new DirectionalLight(0xfff6ec,3);
    key.position.set(-.45,.65,1);
    const fill=new DirectionalLight(0xcce6ff,1.6);
    fill.position.set(.55,-.25,1);
    scene.add(key,fill,new HemisphereLight(0xffffff,0x8994a3,1.5));
  }
  return {
    draw(yaw,background) {
      if (background!==undefined) renderer.setClearColor(background);
      else {
        const d=distance*Math.cos(pitch*rad);
        camera.position.set(d*Math.sin(yaw*rad),distance*Math.sin(pitch*rad),d*Math.cos(yaw*rad)+targetZ);
        camera.lookAt(0,0,targetZ);
      }
      renderer.render(scene,camera);
      return renderer.info.render.triangles;
    },
    resize(w,h){ renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); },
    dispose(){
      model.scene.traverse(obj=>{if(obj.isMesh){obj.geometry.dispose();obj.material.dispose();}});
      map?.dispose();
      renderer.dispose();
    }
  };
}

window.orbit=async function({width,height,frames,rounds,yaw}) {
  const {bytes}=await encodeGLB(createLens().scene,{metersPerUnit:.001});
  const viewers=[], shots={}, times={};
  try {
    for (const id of ['hqrender','three','room','alpha6']) {
      const canvas=document.createElement('canvas');
      const view=(id==='hqrender'||id==='alpha6')
        ?await hq(canvas,bytes,id==='alpha6'?window.previous:createStudio)
        :await three(canvas,bytes,id==='room');
      const gl=canvas.getContext('webgl2');
      const pixel=new Uint8Array(4);
      view.resize(width,height);
      const count=view.draw(yaw);
      if (count!==153356 || canvas.width!==width || canvas.height!==height)
        throw Error('Unexpected '+id+' frame '+count+' triangles '+canvas.width+'x'+canvas.height);
      shots[id]=canvas.toDataURL().split(',')[1];
      if(id==='alpha6' && shots[id]!==shots.hqrender) throw Error('Lens image changed');
      times[id]=[];
      viewers.push({dispose:view.dispose,run() {
        const start=performance.now();
        for (let j=0;j<frames;j++) view.draw(yaw-12+j*24/(frames-1));
        const submitted=performance.now()-start;
        gl.readPixels(width>>1,height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        const elapsed=performance.now()-start;
        if (gl.getError()!==gl.NO_ERROR || !pixel[3]) throw Error('Invalid frame');
        return {frame:elapsed/frames,submit:submitted/frames};
      },id});
    }
    for (let round=-8;round<rounds;round++) {
      for (let k=0;k<viewers.length;k++) {
        const view=viewers[(round+8+k)%viewers.length];
        const ms=view.run();
        if (round>=0) times[view.id].push([+ms.submit.toFixed(6),+ms.frame.toFixed(6)]);
      }
    }
    return {shots,times,bytes:bytes.length};
  } finally { for(const v of viewers) v.dispose(); }
};
