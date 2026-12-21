import {
  Scene, WebGLRenderer, PerspectiveCamera, DirectionalLight, HemisphereLight, MeshStandardMaterial,
  DataTexture, RGBAFormat, FloatType, EquirectangularReflectionMapping, LinearFilter,
  PlaneGeometry, Mesh, PCFShadowMap, ACESFilmicToneMapping, Color
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createGallery } from '../../examples/lighting.js';
import { createStudio } from '../../src/index.js';
import { decodeGLB } from '../../src/glb.js';

const scenes={
  WaterBottle:{target:[0,0,0],distance:.607,pitch:11,yaw:68,bottom:-.13023,radius:.14,triangles:4510},
  MetalRoughSpheres:{target:[-.062372,-.277902,-1.6],distance:22.7,pitch:11,yaw:13,bottom:-4.946,radius:5.4,triangles:501776}
};
const steps=['clay','material','lighting','shadows'];
const floorColor=[.115,.135,.17],clay=[.46,.46,.46],fov=30,rad=Math.PI/180;
const key=[-.57,.85,.88],fill=[-.29,.67,-.76],rim=[.83,-.4,-.25];
const studioMap=createGallery(512);

function hq(canvas,scene,model,create) {
  const {target,distance,pitch,bottom:y,radius}=scene;
  const studio=create(canvas,{camera:{fov,target,distance,pitch},lighting:{background:[.1,.125,.165]}});
  const d=radius*3.5;
  const ground={id:'ground',material:'ground',positions:new Float32Array([-d,y,-d,-d,y,d,d,y,d,d,y,-d]),
    normals:new Float32Array([0,1,0,0,1,0,0,1,0,0,1,0]),indices:new Uint16Array([0,1,2,0,2,3])};
  const parts=[...model.scene.parts,ground];
  function configure(step) {
    const materials={...model.scene.materials};
    if(step==='clay') for (const id of Object.keys(materials)) materials[id]={color:clay,roughness:.55};
    materials.ground={color:floorColor,roughness:.88};
    studio.setScene({materials,parts});
    const hdr=step==='lighting'||step==='shadows';
    studio.setLighting({environment:hdr?studioMap:null,reflection:1,shadowStrength:1});
    studio.setQuality({shadowMapSize:step==='shadows'?2048:0});
  }
  return {configure,dispose:studio.dispose,draw(yaw){
    studio.setCamera({yaw});
    const result=studio.render();
    if(result.samples!==4) throw Error('Expected four samples');
    return result.triangles;
  }};
}

// Convert the same radiance samples to Three.js equirectangular axes and row order.
function panorama({width:w,height:h,data}) {
  const rgba=new Float32Array(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const index=4*(y*w+x);
    const src=3*((h-1-y)*w+(5*w/4-1-x)%w);
    rgba[index]=data[src]; rgba[index+1]=data[src+1]; rgba[index+2]=data[src+2]; rgba[index+3]=1;
  }
  const texture=new DataTexture(rgba,w,h,RGBAFormat,FloatType);
  texture.mapping=EquirectangularReflectionMapping;
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

async function three(canvas,config,bytes) {
  const {target,distance,pitch,bottom,radius}=config;
  const renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setSize(canvas.width,canvas.height,false);
  const scene=new Scene();
  const camera=new PerspectiveCamera(fov,canvas.width/canvas.height,distance*.01,distance*64);
  const gl=renderer.getContext();
  if(gl.getParameter(gl.SAMPLES)!==4) throw Error('Expected four samples');
  renderer.toneMapping=ACESFilmicToneMapping;
  renderer.setClearColor(0x1a202a);
  const model=await new GLTFLoader().parseAsync(bytes,'');
  scene.add(model.scene);
  const grey=new MeshStandardMaterial({color:new Color(...clay),roughness:.55});
  const floor=new Mesh(new PlaneGeometry(radius*7,radius*7),
    new MeshStandardMaterial({color:new Color(...floorColor),roughness:.88}));
  floor.rotation.x=-Math.PI/2;
  floor.position.y=bottom;
  scene.add(floor);
  const meshes=new Map();
  model.scene.traverse(obj=>{if(obj.isMesh)meshes.set(obj,obj.material);});
  const lights=[key,fill,rim].map((xyz,i)=>{
    const light=new DirectionalLight(0xffffff,[1.24,1.04,.74][i]*Math.PI);
    light.position.set(...xyz).normalize().multiplyScalar(radius*6);
    scene.add(light);
    return light;
  });
  const sky=new HemisphereLight(0xffffff,0x888888,1);
  scene.add(sky);
  const map=panorama(studioMap);
  const shadow=lights[0].shadow;
  shadow.mapSize.set(2048,2048);
  const span=radius*2.2;
  Object.assign(shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.01*radius,far:14*radius});
  shadow.camera.updateProjectionMatrix();
  shadow.normalBias=radius*.002;
  renderer.shadowMap.type=PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  function configure(step){
    const shadows=step==='shadows';
    scene.environment=(step==='lighting'||shadows)?map:null;
    sky.visible=!scene.environment;
    for(const [mesh,mat] of meshes){
      mesh.material=step==='clay'?grey:mat;
      mesh.castShadow=mesh.receiveShadow=shadows;
    }
    floor.castShadow=floor.receiveShadow=lights[0].castShadow=shadows;
    renderer.shadowMap.enabled=renderer.shadowMap.needsUpdate=shadows;
  }
  return {configure,draw(yaw){
    const r=distance*Math.cos(pitch*rad);
    camera.position.set(target[0]+r*Math.sin(yaw*rad),target[1]+distance*Math.sin(pitch*rad),target[2]+r*Math.cos(yaw*rad));
    camera.lookAt(...target);
    renderer.render(scene,camera);
    return renderer.info.render.triangles;
  },dispose(){
    const textures=new Set();
    for(const [mesh,mat] of meshes){
      mesh.geometry.dispose();
      for(const prop of Object.values(mat)) if(prop?.isTexture)textures.add(prop);
      mat.dispose();
    }
    for(const texture of textures){texture.dispose();texture.image?.close?.();}
    shadow.dispose();map.dispose();grey.dispose();floor.material.dispose();floor.geometry.dispose();renderer.dispose();
  }};
}

window.benchmarkModel=async ({name,width,height,frames,rounds})=>{
  const config=scenes[name],{yaw}=config;
  const bytes=await (await fetch('/'+name+'.glb')).arrayBuffer();
  const model=await decodeGLB(bytes);
  const viewers=[],samples={},images={};
  try {
    for(const id of ['alpha6','current','three']){
      const canvas=document.createElement('canvas');
      canvas.width=width; canvas.height=height;
      const adapter=id==='three'?await three(canvas,config,bytes):
        hq(canvas,config,model,id==='alpha6'?window.previous:createStudio);
      const gl=canvas.getContext('webgl2');
      const pixel=new Uint8Array(4);
      viewers.push({id,...adapter,canvas,run(){
        const start=performance.now();
        for(let i=0;i<frames;i++) adapter.draw(yaw-10+20*i/(frames-1));
        const issued=performance.now();
        gl.readPixels(width>>1,height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        const elapsed=performance.now()-start;
        if(gl.getError()!==gl.NO_ERROR||!pixel[3]) throw Error('Invalid '+id+' frame');
        return [+((issued-start)/frames).toFixed(6),+(elapsed/frames).toFixed(6)];
      }});
    }
    for(const step of steps) {
      const row=samples[step]={};
      let ref;
      for(const v of viewers){
        v.configure(step);
        v.draw(yaw);
        const count=v.draw(yaw);
        if(count!==config.triangles+2) throw Error('Triangle mismatch '+v.id+' '+count);
        const shot=v.canvas.toDataURL().split(',')[1];
        if(v.id==='alpha6') ref=shot;
        else {
          if(v.id==='current'&&ref!==shot) throw Error('Pixel regression '+name+' '+step);
          images[v.id+'-'+step]=shot;
        }
        row[v.id]=[];
      }
      for (let i=-6;i<rounds;i++) for(let k=0;k<3;k++){
        const v=viewers[(i+6+k)%3],ms=v.run();
        if(i>=0) row[v.id].push(ms);
      }
    }
    return {samples,images};
  } finally {
    for(const v of viewers)v.dispose();
    model.dispose();
  }
};
