import { Box3, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export async function mount(container, url) {
  const renderer = new WebGLRenderer({ antialias: true });
  const { clientWidth: width, clientHeight: height } = container;
  renderer.setSize(width, height);
  container.append(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, width / height);
  const controls = new OrbitControls(camera, renderer.domElement);
  const render = () => renderer.render(scene, camera);

  function dispose() {
    controls.removeEventListener('change', render);
    controls.dispose();
    scene.traverse(node => {
      if (!node.isMesh) return;
      node.geometry.dispose();
      for (const material of [].concat(node.material)) {
        for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
        material.dispose();
      }
    });
    renderer.dispose();
    renderer.domElement.remove();
  }

  try {
    renderer.setClearColor(0x151c27);
    const key = new DirectionalLight(0xfff6ec, 3);
    key.position.set(-.45, .65, 1);
    const fill = new DirectionalLight(0xcce6ff, 1.6);
    fill.position.set(.55, -.25, 1);
    scene.add(key, fill, new HemisphereLight(0xffffff, 0x8994a3, 1.5));
    const model = await new GLTFLoader().loadAsync(url);
    scene.add(model.scene);
    const box = new Box3().setFromObject(model.scene);
    const size = box.getSize(new Vector3());
    const distance = .5 * size.z + .55 * Math.max(size.x / camera.aspect, size.y) / Math.tan(Math.PI / 12);
    box.getCenter(controls.target);
    camera.position.copy(controls.target);
    camera.position.z += distance;
    camera.near = distance * .01;
    camera.far = distance * 64;
    camera.updateProjectionMatrix();
    controls.update();
    controls.addEventListener('change', render);
    render();
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
