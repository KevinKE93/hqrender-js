import { Scene, WebGLRenderer, PerspectiveCamera, Mesh, InstancedMesh, MeshStandardMaterial,
  BufferAttribute, BufferGeometry, Matrix4, Vector3, Euler, DynamicDrawUsage, DirectionalLight,
  HemisphereLight, ACESFilmicToneMapping, REVISION } from 'three';
import { createStudio } from '../../src/index.js';
import { createArcade } from '../../examples/arcade.js';

function hq(canvas, map) {
  const studio=createStudio(canvas,{lighting:{background:[.08,.06,.25],reflection:.16}});
  studio.setScene(map.scene);
  const moving=map.scene.parts.filter(part=>part.car>=0);
  return {
    cull(value) { studio.setQuality({culling:value}); },
    draw({camera,traffic}) {
      studio.setCamera(camera);
      for (const {id,car} of moving) studio.setTransform(id,traffic[car]);
      return studio.render();
    },
    dispose:studio.dispose
  };
}

export function three(canvas, map, instanced) {
  const renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setSize(canvas.width,canvas.height,false);
  renderer.setClearColor(0x140f40);
  renderer.toneMapping=ACESFilmicToneMapping;
  const gl=renderer.getContext();
  const samples=gl.getParameter(gl.SAMPLES);
  const {distance,fov}=map;
  const camera=new PerspectiveCamera(fov,canvas.width/canvas.height,distance*.01,distance*64);
  const scene=new Scene();
  // Convert the studio's three default light directions into world space.
  for (const [x,y,z,intensity] of [[-.57,.85,.88,1.24],[-.29,.67,-.76,1.04],[.83,-.4,-.25,.74]]) {
    const light=new DirectionalLight(0xffffff,Math.PI*intensity);
    light.position.set(x,y,z);
    scene.add(light);
  }
  scene.add(new HemisphereLight(0xffffff,0x8994a3,.19*Math.PI));
  const materials={};
  for (const [name,m] of Object.entries(map.scene.materials)) {
    const material=new MeshStandardMaterial({metalness:m.metalness,roughness:m.roughness});
    material.color.setRGB(...m.color);
    if (m.emissive) material.emissive.setRGB(...m.emissive);
    materials[name]=material;
  }
  const geometry=[],meshes=[],dynamic=[],batches=[];
  const matrix=new Matrix4(),euler=new Euler(),scale=new Vector3(),rad=Math.PI/180;
  function transform({position,rotation,scale:s=1}) {
    euler.set(rotation[0]*rad,rotation[1]*rad,rotation[2]*rad,'ZYX');
    return matrix.makeRotationFromEuler(euler).scale(scale.setScalar(s)).setPosition(...position);
  }
  function add(mesh) {
    mesh.matrixAutoUpdate=false;
    scene.add(mesh);
    meshes.push(mesh);
  }
  for (const group of map.groups) {
    const geo=new BufferGeometry();
    geo.setAttribute('position',new BufferAttribute(group.positions,3));
    geo.setAttribute('normal',new BufferAttribute(group.normals,3));
    geo.setIndex(new BufferAttribute(group.indices,1));
    geometry.push(geo);
    const material=materials[group.material],parts=group.instances;
    if (instanced && parts.length>1) {
      const mesh=new InstancedMesh(geo,material,parts.length);
      add(mesh);
      if (parts[0].car>=0) {
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        batches.push({mesh,parts});
      } else {
        for(let i=0;i<parts.length;i++) mesh.setMatrixAt(i,transform(parts[i]));
        mesh.instanceMatrix.needsUpdate=true;
      }
    } else for (const part of parts) {
      const mesh=new Mesh(geo,material);
      add(mesh);
      if (part.car>=0) dynamic.push({mesh,car:part.car});
      else mesh.matrix.copy(transform(part));
    }
  }
  return {
    cull(value) {
      for (const mesh of meshes) mesh.frustumCulled=value;
      // Moving InstancedMesh groups cross the frustum. Avoid stale bounding spheres.
      for (const {mesh} of batches) mesh.frustumCulled=false;
    },
    draw({eye,camera:pose,traffic}) {
      camera.position.set(...eye);
      camera.lookAt(...pose.target);
      camera.rotateZ(-pose.roll*rad);
      for (const {mesh,car} of dynamic) {
        mesh.matrix.copy(transform(traffic[car]));
        mesh.matrixWorldNeedsUpdate=true;
      }
      for (const {mesh,parts} of batches) {
        for(let i=0;i<parts.length;i++) mesh.setMatrixAt(i,transform(traffic[parts[i].car]));
        mesh.instanceMatrix.needsUpdate=true;
      }
      renderer.render(scene,camera);
      const {calls,triangles}=renderer.info.render;
      return {draws:calls,triangles,samples};
    },
    dispose() {
      for(const mesh of meshes) if(mesh.isInstancedMesh) mesh.dispose();
      for(const g of geometry) g.dispose();
      for(const material of Object.values(materials)) material.dispose();
      renderer.dispose();
    }
  };
}

function differentPixels(a,b) {
  let n=0;
  for(let i=0;i<a.length;i++) if(a[i]!==b[i]) n++;
  return n;
}

window.game=({width,height,frames,warmup,rounds,dense})=>{
  const map=createArcade(dense), path=Array.from({length:frames},(_,i)=>map.pose(i));
  const views=[],samples={},checks={},images={};
  const total=map.scene.parts.reduce((sum,p)=>sum+p.indices.length/3,0);
  try {
    for(const id of ['hq','mesh','instanced']) {
      const canvas=document.createElement('canvas');
      canvas.width=width;
      canvas.height=height;
      const view=id==='hq'?hq(canvas,map):three(canvas,map,id==='instanced');
      const gl=canvas.getContext('webgl2'),pixel=new Uint8Array(4);
      const pixels=()=>{
        const data=new Uint8Array(width*height*4);
        gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
        return new Uint32Array(data.buffer);
      };
      samples[id]=[];
      views.push({id,dispose:view.dispose,run() {
        const start=performance.now();
        for(const frame of path) view.draw(frame);
        const issued=performance.now();
        gl.readPixels(width>>1,height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        const elapsed=performance.now()-start;
        if(gl.getError()!==gl.NO_ERROR || !pixel[3]) throw Error(id+' invalid game frame');
        return [+((issued-start)/frames).toFixed(6),+(elapsed/frames).toFixed(6)];
      }});
      // Check both ends of the route against the same renderer drawing every triangle.
      const probes=[];
      let first;
      for(const frame of [path[0],path.at(-1)]) {
        view.cull(false);
        const full=view.draw(frame);
        if(full.triangles!==total || full.samples!==4 || gl.drawingBufferWidth!==width || gl.drawingBufferHeight!==height)
          throw Error(id+' incomplete full draw '+JSON.stringify(full));
        const reference=pixels();
        view.cull(true);
        const stats=view.draw(frame),visible=pixels();
        const diff=differentPixels(reference,visible);
        if(diff || (id==='hq' && !stats.culled) || !stats.triangles || gl.getError()!==gl.NO_ERROR)
          throw Error(id+' failed visibility check '+JSON.stringify({stats,diff}));
        probes.push({draws:stats.draws,triangles:stats.triangles,culled:stats.culled,pixelDiff:diff});
        if(!first) {
          first=visible;
          images[id]=canvas.toDataURL().split(',')[1];
        } else {
          const changed=differentPixels(first,visible);
          if(changed<width*height*.05) throw Error(id+' static frame');
          view.draw({...path[0],traffic:frame.traffic});
          const trafficChanged=differentPixels(first,pixels());
          if(trafficChanged<width*height*.01) throw Error(id+' frozen traffic');
          checks[id]={probes,changed,trafficChanged};
        }
      }
    }
    for(let r=-warmup;r<rounds;r++) for(let k=0;k<views.length;k++) {
      const view=views[(r+warmup+k)%views.length];
      const pair=view.run();
      if(r>=0) samples[view.id].push(pair);
    }
    return {three:REVISION,cars:map.drivers,parts:map.scene.parts.length,
      moving:map.scene.parts.filter(p=>p.car>=0).length,triangles:total,checks,samples,images};
  } finally { for(const v of views)v.dispose(); }
};
