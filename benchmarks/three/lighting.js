import * as THREE from 'three';
import { createStudio } from '../../src/index.js';
import { createStudio as oldStudio } from 'stable-renderer';
import { createStudio as patchStudio } from 'patch-renderer';
import { createLens } from '../../examples/lens.js';
import { encodeGLB } from '../../src/export.js';
import { decodeGLB } from '../../src/glb.js';
import { decodeHDR } from '../../src/hdr.js';
import { createArcade } from '../../examples/arcade.js';
import { followTraffic, raceLighting } from '../../examples/race-lighting.js';
import { createGallery } from '../../examples/lighting.js';
import { three as threeRace } from './game.js';
import { panorama } from './spheres.js';
import { stillLife, samples } from './shapes.js';

const makeCanvas=(w,h)=>{
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;return canvas;
};
function create(mode){
  return mode==='stable'?oldStudio:mode==='patch'?patchStudio:createStudio;
}
function car(canvas,mode){
  const map=createArcade(true);
  if(mode==='three'){
    const view=threeRace(canvas,map,true);
    view.cull(true);
    return view;
  }
  const style=['fast','coated','wet'].includes(mode)?mode:'classic';
  const opts=raceLighting(map.scene,style);
  if(mode==='patch'||mode==='direct')opts.shading='cook-torrance';
  const studio=create(mode)(canvas,opts);
  if(mode==='mask'){
    // A black / emissive pair isolates pixels fully covered by the lead car.
    map.scene.parts.find(p=>p.car===0&&p.material==='coral').material='mask';
    map.scene.materials.mask={color:[0,0,0],metalness:1,roughness:1,specular:0,reflection:0};
    studio.setQuality({occlusion:false});
  }
  studio.setScene(map.scene);
  const moving=map.scene.parts.filter(p=>p.car>=0);
  return {
    draw({camera,traffic}){
      studio.setCamera(camera);
      if(opts.shadowMapSize)studio.setLighting({shadowFocus:followTraffic(traffic)});
      for(const {id,car} of moving)studio.setTransform(id,traffic[car]);
      return studio.render();
    },
    studio, dispose:studio.dispose
  };
}

function measurements(key,canvas,view,path) {
  const gl=canvas.getContext('webgl2');
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const q=gl.createQuery(),pixel=new Uint8Array(4);
  return {key, dispose(){gl.deleteQuery(q);view.dispose();gl.getExtension('WEBGL_lose_context')?.loseContext()},
    frame(){
      const stats=view.draw(path[0]);
      if(gl.getError()||stats.samples!==4||!stats.triangles)throw Error(key+' incomplete draw');
      return {stats,png:canvas.toDataURL()};
    },
    async sample(){
      if(!ext||gl.getParameter(ext.GPU_DISJOINT_EXT))throw Error('Missing or disjoint GPU timer');
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
      const t=performance.now();
      for(const pose of path)view.draw(pose);
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      gl.readPixels(canvas.width>>1,canvas.height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      const elapsed=performance.now()-t;
      if(!pixel[3]||gl.getError())throw Error(key+' invalid pixels');
      for(let attempt=0;attempt<100;attempt++){
        if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)){
          if(gl.getParameter(ext.GPU_DISJOINT_EXT))throw Error('GPU timer disjoint');
          const ns=gl.getQueryParameter(q,gl.QUERY_RESULT);
          if(!Number.isFinite(ns)||ns<=0)throw Error('Invalid GPU timer');
          return [ns/1e6,elapsed].map(x=>+(x/path.length).toFixed(6));
        }
        await new Promise(r=>setTimeout(r,2));
      }
      throw Error('GPU timer timeout');
    }
  };
}
async function run(modes,options,path,w,h,build){
  const result={},views=[];
  try{
    for(const key of modes){
      const canvas=makeCanvas(w,h);
      const view=measurements(key,canvas,build(canvas,key),path);
      views.push(view);
      result[key]={...view.frame(),times:[]};
    }
    const n=views.length;
    for(let i=-options.warmup;i<options.rounds;i++)for(let j=0;j<n;j++){
      const v=views[(i+j+options.warmup+options.pass)%n];
      const t=await v.sample();
      if(i>=0)result[v.key].times.push(t);
    }
    return result;
  }finally{for(const v of views)v.dispose()}
}
function inspectPaint(map,modes) {
  const masks=[],report={};
  for (const mode of ['mask',...modes]){
    const canvas=makeCanvas(1280,720);
    const view=car(canvas,mode),gl=canvas.getContext('webgl2');
    const pixels=()=>{
      const data=new Uint8Array(canvas.width*canvas.height*4);
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,data);
      if(gl.getError())throw Error(mode+' paint readback');
      return data;
    };
    try{
      for(let frame=0;frame<=168;frame+=14){
        const pose=map.pose(frame);
        if(mode==='mask'){
          const mask=[];
          view.studio.setMaterial('mask',{emissive:[0,0,0]});
          view.draw(pose);
          const black=pixels();
          view.studio.setMaterial('mask',{emissive:[90,90,90]});
          view.draw(pose);
          const white=pixels();
          for(let i=0;i<white.length;i+=4)if(white[i]-black[i]>=254)mask.push(i);
          if(mask.length<10000)throw Error('Missing lead car at frame '+frame);
          masks.push(mask);
          continue;
        }
        const {shadowDraws}=view.draw(pose);
        const data=pixels(),mask=masks[frame/14],luminance=[];
        let saturation=0,clipped=0;
        for(const i of mask){
          const r=data[i],g=data[i+1],b=data[i+2],peak=Math.max(r,g,b);
          if(peak)saturation+=1-Math.min(r,g,b)/peak;
          if(r===255)clipped++;
          luminance.push(.2126*r+.7152*g+.0722*b);
        }
        luminance.sort((a,b)=>a-b);
        const percent=v=>+(v*100/mask.length).toFixed(2);
        (report[mode]??=[]).push({frame,pixels:mask.length,saturation:percent(saturation),
          clippedRed:percent(clipped),luma:[.05,.95].map(q=>+luminance[Math.floor(mask.length*q)].toFixed(1)),shadowDraws});
      }
    }finally{view.dispose();gl.getExtension('WEBGL_lose_context')?.loseContext()}
  }
  return report;
}

window.raceTest=async options=>{
  const map=createArcade(true);
  const path=Array.from({length:18},(_,i)=>map.pose(i));
  const modes=[...(options.stable?['stable']:[]),...(options.patch?['patch']:[]),'classic','direct','fast','coated','wet','three'];
  const result=await run(modes,options,path,1280,720,car);
  if(!options.pass){
    for(const [key,paint] of Object.entries(inspectPaint(map,modes)))result[key].paint=paint;
  }
  return result;
};

const physical={shading:'cook-torrance',ibl:'ggx'};
const rig={key:.96,fill:.215,rim:.23,exposure:.91,environmentIntensity:.81,shadowStrength:.86};
function threeShapes(canvas,environment,model){
  const {geometries,pose,parts}=model;
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setSize(canvas.width,canvas.height,false);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=rig.exposure;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  const scene=new THREE.Scene();
  scene.environment=panorama(environment);
  scene.environmentIntensity=rig.environmentIntensity;
  const rad=Math.PI/180, pitch=pose.pitch*rad, d=pose.distance*Math.cos(pitch);
  const camera=new THREE.PerspectiveCamera(pose.fov,canvas.width/canvas.height,pose.distance*.01,pose.distance*64);
  const lights=[];
  for(const [x,y,z,intensity] of [[-.57,.85,.88,1.24*rig.key],[-.29,.67,-.76,1.04*rig.fill],[.83,-.4,-.25,.74*rig.rim]]){
    const light=new THREE.DirectionalLight(0xffffff,Math.PI*intensity);
    light.position.set(x,y,z).multiplyScalar(10);
    if(!lights.length){
      light.castShadow=true;
      Object.assign(light.shadow.camera,{near:.1,far:34,left:-11.9,right:11.9,top:11.9,bottom:-11.9});
      light.shadow.camera.updateProjectionMatrix();
      light.shadow.mapSize.set(2048,2048);light.shadow.intensity=rig.shadowStrength;
      light.shadow.bias=-.00015;light.shadow.normalBias=.004;
    }
    lights.push(light);scene.add(light);
  }
  const objects=geometries.map((geometry,i)=>{
    const object=new THREE.Mesh(geometry,new THREE.MeshPhysicalMaterial());
    object.castShadow=object.receiveShadow=true;
    object.position.set(...parts[i].position);scene.add(object);
    return object;
  });
  const gl=renderer.getContext();
  const samples=gl.getParameter(gl.SAMPLES);
  const api={
    set(materials){
      for(const [i,{material}] of objects.entries()){
        const m=materials['m'+i];
        material.color.setRGB(...m.color);
        material.metalness=m.metalness;material.roughness=m.roughness;
        material.clearcoat=m.clearcoat??0;material.clearcoatRoughness=m.clearcoatRoughness??.15;
      }
    },
    draw(yaw){
      camera.position.set(d*Math.sin(yaw*rad),pose.target[1]+pose.distance*Math.sin(pitch),d*Math.cos(yaw*rad));
      camera.lookAt(...pose.target);renderer.render(scene,camera);
      return {triangles:renderer.info.render.triangles,draws:renderer.info.render.calls,samples};
    },
    dispose(){
      for (const o of objects){o.geometry.dispose();o.material.dispose()}
      lights[0].shadow.dispose();scene.environment.dispose();renderer.dispose();
    }
  };
  api.draw(0);
  renderer.shadowMap.autoUpdate=false;
  return api;
}

const floor={color:[.123,.145,.178],metalness:0,roughness:.89};
function shapes(canvas,mode,environment) {
  const model=stillLife();
  const {parts,pose}=model;
  const tuned=mode==='filmic';
  const pbr=mode==='patch'||mode==='pbr'||tuned;
  const studio=mode==='three'?null:create(mode)(canvas,{camera:pose,shadowMapSize:2048,occlusion:false,
    ...(pbr?physical:{}),lighting:{...rig,environment,toneMapping:tuned?'filmic':'classic'}});
  const view=studio?{
    set:materials=>studio.setScene({parts,materials}),
    draw(yaw){ studio.setCamera({yaw});return studio.render(); },
    dispose:studio.dispose
  }:threeShapes(canvas,environment,model);
  const cases=samples();
  function select(id){
    const [m0,m1,m2]=cases[id];
    view.set({m0,m1,m2,m3:floor});
  }
  select('mix');
  view.draw(0); // cache the shadow pass, and the first HDR upload
  return {...view,select};
}
window.shapesTest=async options=>{
  const env=createGallery(1024);
  const modes=[...(options.stable?['stable']:[]),...(options.patch?['patch']:[]),'classic','pbr','filmic','three'];
  const path=Array.from({length:18},(_,i)=>i*.5);
  const result=await run(modes,options,path,1600,900,(c,key)=>shapes(c,key,env));
  if(!options.pass)for(const key of modes.filter(k=>k!=='classic')){
    const canvas=makeCanvas(1600,900),view=shapes(canvas,key,env);
    try{
      for(const name of Object.keys(samples())){
        if(name==='mix'||(name==='coated'&&['patch','stable'].includes(key)))continue;
        view.select(name);
        const stat=view.draw(0);
        if(stat.triangles!==44580||canvas.getContext('webgl2').getError())throw Error('Shape mismatch '+name);
        result[name+'-'+key]={png:canvas.toDataURL()};
      }
    }finally{view.dispose();canvas.getContext('webgl2').getExtension('WEBGL_lose_context')?.loseContext()}
  }
  return result;
};

function threeLens(canvas,environment,model,pose,thickness){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setSize(canvas.width,canvas.height,false);
  renderer.setClearColor(0x151c27);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  const gl=renderer.getContext(),samples=gl.getParameter(gl.SAMPLES);
  const scene=new THREE.Scene();
  scene.environment=panorama(environment);
  const rad=Math.PI/180, pitch=pose.pitch*rad, d=pose.distance*Math.cos(pitch);
  const camera=new THREE.PerspectiveCamera(pose.fov,canvas.width/canvas.height,pose.distance*.01,pose.distance*64);
  for (const [x,y,z,gain] of [[-.57,.85,.88,1.24],[-.29,.67,-.76,1.04],[.83,-.4,-.25,.74]]){
    const light=new THREE.DirectionalLight(0xffffff,Math.PI*.3*gain);
    light.position.set(x,y,z);
    scene.add(light);
  }
  // Reuse the decoded, flattened GLB buffers. Only the front element transmits.
  const materials=new Map();
  for(const [key,m] of Object.entries(model.materials)){
    const material=m.finish==='glass'?
      new THREE.MeshPhysicalMaterial({transmission:.98,ior:1.52,thickness}):new THREE.MeshStandardMaterial();
    material.color.setRGB(...m.color);material.emissive.setRGB(...m.emissive);
    material.metalness=m.metalness;material.roughness=m.roughness;material.side=m.doubleSided?THREE.DoubleSide:THREE.FrontSide;
    materials.set(key,material);
  }
  for(const part of model.parts){
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.BufferAttribute(part.positions,3));
    geom.setAttribute('normal',new THREE.BufferAttribute(part.normals,3));
    geom.setIndex(new THREE.BufferAttribute(part.indices,1));
    scene.add(new THREE.Mesh(geom,materials.get(part.material)));
  }
  return {
    draw(yaw){
      camera.position.set(d*Math.sin(yaw*rad),pose.distance*Math.sin(pitch),pose.target[2]+d*Math.cos(yaw*rad));
      camera.lookAt(...pose.target);renderer.render(scene,camera);
      return {triangles:renderer.info.render.triangles,draws:renderer.info.render.calls,samples};
    },
    dispose(){
      for(const mesh of scene.children)mesh.geometry?.dispose();
      for(const m of materials.values())m.dispose();
      scene.environment.dispose();renderer.dispose();
    }
  };
}

window.lensTest=async options=>{
  const {bytes}=await encodeGLB(createLens().scene,{metersPerUnit:.001});
  const model=await decodeGLB(bytes);
  const glass=model.scene.parts.find(p=>model.scene.materials[p.material].finish==='glass');
  let backZ=Infinity,frontZ=-Infinity;
  for(let i=2;i<glass.positions.length;i+=3){
    backZ=Math.min(backZ,glass.positions[i]);frontZ=Math.max(frontZ,glass.positions[i]);
  }
  const camera={yaw:34,pitch:16,roll:0,fov:27,distance:.166,target:[0,0,.0025]};
  const environment=options.hdr?decodeHDR(Uint8Array.from(atob(options.hdr),c=>c.charCodeAt(0))):createGallery(1024);
  function lens(canvas,mode){
    if(mode==='three')return threeLens(canvas,environment,model.scene,camera,frontZ-backZ);
    const studio=create(mode)(canvas,{...(mode==='stable'||mode==='classic'?{}:physical),
      lighting:{environment,background:[21/255,28/255,39/255],key:.3,fill:.3,rim:.3,reflectionCompression:.8},camera});
    studio.setScene(model.scene);
    if(!['stable','classic','opaque'].includes(mode))studio.setMaterial(glass.material,{
      refraction:{backZ,ior:1.52,dispersion:mode==='dispersion' ? .05 : 0}});
    return {draw(yaw){studio.setCamera({yaw});return studio.render()},dispose:studio.dispose};
  }
  const modes=[...(options.stable?['stable']:[]),...(options.patch?['patch']:[]),'classic','opaque','pbr','dispersion','three'];
  const path=Array.from({length:18},(_,i)=>34+i);
  try{return await run(modes,options,path,1200,900,lens)}
  finally{model.dispose()}
};
