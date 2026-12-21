import { Scene, WebGLRenderer, PerspectiveCamera, PlaneGeometry, Mesh, InstancedMesh,
  Matrix4, MeshStandardMaterial, DirectionalLight, HemisphereLight } from 'three';
import { createStudio } from '../../src/index.js';

// Same indexed plane, transforms, camera and material factors on all four paths.
window.tiles=({frames,rounds})=>{
  const size=48,width=960,distance=104,fov=30, count=size*size;
  const geometry=new PlaneGeometry(.8,.8);
  const shared={positions:geometry.attributes.position.array,normals:geometry.attributes.normal.array,
    texcoords:geometry.attributes.uv.array,indices:geometry.index.array,material:'tile'};
  const parts=Array.from({length:count},(_,i)=>({...shared,id:String(i),
    position:[i%size-(size-1)/2,Math.floor(i/size)-(size-1)/2,0]}));
  function hq(canvas,create) {
    const studio=create(canvas,{camera:{distance,fov},lighting:{background:[21/255,28/255,39/255]}});
    studio.setScene({materials:{tile:{color:[.22,.32,.47],metalness:.8,roughness:.35}},parts});
    return {draw(yaw) {
      studio.setCamera({yaw});
      const result=studio.render();
      if(result.samples!==4 || result.triangles!==count*2) throw Error('Incomplete tile frame');
      return result.draws;
    },dispose:studio.dispose};
  }
  function three(canvas,instancing) {
    const renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    if(renderer.getContext().getParameter(renderer.getContext().SAMPLES)!==4) throw Error('Expected 4x MSAA');
    renderer.setClearColor(0x151c27);
    const scene=new Scene();
    const camera=new PerspectiveCamera(fov,1,distance*.01,distance*64);
    const material=new MeshStandardMaterial({metalness:.8,roughness:.35});
    material.color.setRGB(.22,.32,.47);
    const light=new DirectionalLight(0xffffff,3);
    light.position.set(-.57,.85,.88);
    scene.add(light,new HemisphereLight(0xffffff,0x8994a3,1.5));
    let batch;
    if(instancing) {
      batch=new InstancedMesh(geometry,material,count);
      const matrix=new Matrix4();
      parts.forEach((part,i)=>batch.setMatrixAt(i,matrix.makeTranslation(...part.position)));
      batch.instanceMatrix.needsUpdate=true;
      scene.add(batch);
    } else for (const part of parts) {
      const item=new Mesh(geometry,material);
      item.position.set(...part.position);
      item.updateMatrix();
      item.matrixAutoUpdate=false;
      scene.add(item);
    }
    return {draw(yaw){
      const a=yaw*Math.PI/180;
      camera.position.set(distance*Math.sin(a),0,distance*Math.cos(a));
      camera.lookAt(0,0,0);
      renderer.render(scene,camera);
      if(renderer.info.render.triangles!==count*2) throw Error('Incomplete Three.js tile frame');
      return renderer.info.render.calls;
    },dispose(){batch?.dispose();material.dispose();renderer.dispose();}};
  }

  const views=[],samples={},draws={};
  let first;
  try {
    for(const id of ['current','alpha5','mesh','instanced']){
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=width;
      const view=id==='mesh'||id==='instanced'?three(canvas,id==='instanced'):hq(canvas,id==='current'?createStudio:window.previous);
      const gl=canvas.getContext('webgl2'),pixel=new Uint8Array(4);
      draws[id]=view.draw(0);
      if(draws[id] !== (id==='mesh'?count:1)) throw Error('Unexpected draws');
      const image=canvas.toDataURL();
      if (id==='current') first=image;
      if (id==='alpha5' && image!==first) throw Error('Tile pixels changed');
      samples[id]=[];
      views.push({dispose:view.dispose,run(){
        const start=performance.now();
        for(let i=0;i<frames;i++) view.draw(-5+10*i/(frames-1));
        const issued=performance.now();
        gl.readPixels(488,488,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        const elapsed=performance.now()-start;
        if(gl.getError()!==gl.NO_ERROR || !pixel[3]) throw Error('Invalid tile render');
        return [+((issued-start)/frames).toFixed(6),+(elapsed/frames).toFixed(6)];
      },id});
    }
    for(let r=-4;r<rounds;r++) for(let k=0;k<4;k++) {
      const v=views[(r+4+k)%4];
      const ms=v.run();
      if(r>=0) samples[v.id].push(ms);
    }
    return {samples,draws};
  } finally { for(const v of views)v.dispose(); geometry.dispose(); }
};
