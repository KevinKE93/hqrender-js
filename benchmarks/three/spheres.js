import {
  Scene, WebGLRenderer, PerspectiveCamera, DirectionalLight, MeshStandardMaterial, Color,
  DataTexture, RGBAFormat, FloatType, EquirectangularReflectionMapping, LinearFilter,
  CanvasTexture, SRGBColorSpace, BufferGeometry, BufferAttribute, Mesh, ACESFilmicToneMapping
} from 'three';
import { createStudio, materialPreset } from '../../src/index.js';
import { createOrrery } from '../../examples/orrery.js';
import { createGallery } from '../../examples/lighting.js';

const rad = Math.PI/180;

// The same painted sweep in both renderers. Its printed contact gradient is
// static and has no shadow pass. No reflections are painted on the spheres.
function backdrop() {
  const image = document.createElement('canvas');
  image.width = image.height = 1024;
  const c = image.getContext('2d');
  const colors = c.createLinearGradient(0,0,0,1024);
  colors.addColorStop(0,'#0c1123');
  colors.addColorStop(.4,'#193145');
  colors.addColorStop(.6,'#345069');
  colors.addColorStop(.82,'#0c1931');
  colors.addColorStop(1,'#040a1a');
  c.fillStyle = colors;
  c.fillRect(0,0,1024,1024);
  const shade = c.createRadialGradient(512,410,68,512,410,147);
  shade.addColorStop(0,'#000');
  shade.addColorStop(.2,'rgba(2,6,13,.78)');
  shade.addColorStop(.48,'rgba(2,6,13,.32)');
  shade.addColorStop(1,'rgba(2,6,13,0)');
  c.fillStyle = shade;
  c.fillRect(0,0,1024,1024);
  return image;
}

// A second light rig. Keep the same dimensions and leave the direct lights fixed.
function dusk() {
  const map = createGallery(512);
  const { data, width, height } = map;
  for (let y=0,i=0; y<height; y++) for (let x=0; x<width; x++) {
    const u = (x+.5)/width, v = (y+.5)/height;
    const sunset = Math.exp(-((v-.54)**2)*180);
    const left = Math.max(0,Math.sin(u*Math.PI*2));
    data[i]   = data[i]  *(.1+left*2) + sunset*1.8;
    data[i+1] = data[i+1]*(.18+left*.32) + sunset*.28;
    data[i+2] = data[i+2]*(1.4-left*1.26) + sunset*.11;
    i+=3;
  }
  return map;
}

// Convert +Z-centred, top-down samples into Three.js equirectangular axes.
export function panorama({ width:w, height:h, data }) {
  const pixels = new Float32Array(w*h*4);
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const i = 4*(y*w+x), j = 3*((h-1-y)*w+(5*w/4-1-x)%w);
    pixels[i]=data[j]; pixels[i+1]=data[j+1]; pixels[i+2]=data[j+2]; pixels[i+3]=1;
  }
  const texture = new DataTexture(pixels,w,h,RGBAFormat,FloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function hq(canvas) {
  const studio = createStudio(canvas);
  return {
    configure({ scene, camera, environment }) {
      studio.setCamera(camera);
      studio.setLighting({ environment });
      studio.setScene(scene);
    },
    draw(yaw) {
      studio.setCamera({ yaw });
      const stats = studio.render();
      if (stats.samples!==4) throw Error('Expected 4× MSAA');
      return stats.triangles;
    },
    dispose: studio.dispose
  };
}

function three(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias:true, powerPreference:'high-performance' });
  const gl = renderer.getContext();
  if (gl.getParameter(gl.SAMPLES)!==4) throw Error('Expected 4× MSAA');
  renderer.setSize(canvas.width,canvas.height,false);
  renderer.toneMapping = ACESFilmicToneMapping;
  const world = new Scene();
  const camera = new PerspectiveCamera();
  // The same three direct light vectors and diffuse coefficients as the SDK.
  for (const [x,y,z,strength] of [[-.57,.85,.88,1.24],[-.29,.67,-.76,1.04],[.83,-.4,-.25,.74]]) {
    const light = new DirectionalLight(0xffffff, strength*Math.PI);
    light.position.set(x,y,z).normalize();
    world.add(light);
  }
  const meshes = [], materials = new Map(), maps = new Map();
  let target, radius, elevation;
  function clear() {
    for (const mesh of meshes) { world.remove(mesh); mesh.geometry.dispose(); }
    for (const mat of materials.values()) mat.dispose();
    meshes.length = 0;
    materials.clear();
  }
  return {
    configure({ scene, camera:pose, environment }) {
      clear();
      const { distance, pitch, fov } = pose;
      target = pose.target;
      radius = distance*Math.cos(pitch*rad);
      elevation = distance*Math.sin(pitch*rad);
      Object.assign(camera,{ fov, aspect:canvas.width/canvas.height, near:distance*.01, far:distance*64 });
      camera.updateProjectionMatrix();
      if (!maps.has(environment)) maps.set(environment,panorama(environment));
      world.environment = maps.get(environment);
      for (const [id,m] of Object.entries(scene.materials)) {
        const glass = m.finish==='glass';
        const mat = new MeshStandardMaterial({
          color:new Color(...m.color), metalness:m.metalness??0, roughness:m.roughness,
          transparent:glass, opacity:glass ? .1 : 1, depthWrite:!glass
        });
        if (m.albedo) {
          if (!maps.has(m.albedo)) {
            const t = new CanvasTexture(m.albedo);
            t.colorSpace = SRGBColorSpace;
            t.flipY = false;
            maps.set(m.albedo,t);
          }
          mat.map = maps.get(m.albedo);
        }
        materials.set(id,mat);
      }
      for (const part of scene.parts) {
        const g = new BufferGeometry();
        g.setAttribute('position',new BufferAttribute(part.positions,3));
        g.setAttribute('normal',new BufferAttribute(part.normals,3));
        g.setAttribute('uv',new BufferAttribute(part.texcoords,2));
        g.setIndex(new BufferAttribute(part.indices,1));
        const mesh = new Mesh(g,materials.get(part.material));
        mesh.position.set(...part.position);
        mesh.rotation.set(...part.rotation.map(x=>x*rad),'ZYX');
        mesh.updateMatrix();
        mesh.matrixAutoUpdate=false;
        world.add(mesh);
        meshes.push(mesh);
      }
    },
    draw(yaw) {
      camera.position.set(target[0]+radius*Math.sin(yaw*rad), target[1]+elevation, target[2]+radius*Math.cos(yaw*rad));
      camera.lookAt(...target);
      renderer.render(world,camera);
      return renderer.info.render.triangles;
    },
    dispose() {
      clear();
      for (const texture of maps.values()) texture.dispose();
      renderer.dispose();
    }
  };
}

window.spheres = ({ width, height, frames, rounds, warmup, cases }) => {
  const background = backdrop(), environments = { gallery:createGallery(512), dusk:dusk() };
  const views = [], measurements = {}, images = {};
  try {
    for (const [id,create] of [['current',hq],['three',three]]) {
      const canvas = document.createElement('canvas');
      canvas.width=width; canvas.height=height;
      const adapter = create(canvas);
      const gl = canvas.getContext('webgl2'), pixel = new Uint8Array(4);
      views.push({ id, adapter, canvas, run(triangles) {
        const start = performance.now();
        let last;
        for (let i=0; i<frames; i++) last = adapter.draw(-10+20*i/(frames-1));
        const issued = performance.now();
        gl.readPixels(width>>1,height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        const elapsed = performance.now()-start;
        if (last!==triangles || gl.getError()!==gl.NO_ERROR || !pixel[3]) throw Error('Invalid '+id+' render');
        return [+((issued-start)/frames).toFixed(6), +(elapsed/frames).toFixed(6)];
      } });
    }
    for (const { name, material, segments, light } of cases) {
      const fixture = createOrrery(materialPreset(material),segments,background);
      const triangles = fixture.scene.parts.reduce((sum,p)=>sum+p.indices.length/3,0);
      const shell = fixture.scene.parts.find(p=>p.id==='globe').indices.length/3;
      const row = measurements[name] = { triangles, shell, current:[], three:[] };
      for (const { id, adapter, canvas } of views) {
        adapter.configure({ ...fixture, environment:environments[light] });
        adapter.draw(0);
        if (adapter.draw(0)!==triangles) throw Error('Triangle mismatch on '+name+' '+id);
        images[id+'-'+name] = canvas.toDataURL().split(',')[1];
      }
      for (let r=-warmup; r<rounds; r++) for (let k=0; k<2; k++) {
        const view = views[(r+warmup+k)%2];
        const sample = view.run(triangles);
        if (r>=0) row[view.id].push(sample);
      }
    }
    return { measurements, images };
  } finally { for (const v of views) v.adapter.dispose(); }
};
