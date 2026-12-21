import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';

export async function mount(container, url) {
  const canvas = document.createElement('canvas');
  canvas.width = container.clientWidth;
  canvas.height = container.clientHeight;
  container.append(canvas);
  const engine = new Engine(canvas, true);
  const scene = new Scene(engine);
  let frame;
  function dispose() {
    cancelAnimationFrame(frame);
    scene.dispose();
    engine.dispose();
    canvas.remove();
  }

  try {
    scene.useRightHandedSystem = true;
    scene.skipPointerMovePicking = scene.skipPointerDownPicking = scene.skipPointerUpPicking = true;
    scene.clearColor = Color4.FromHexString('#151c27ff');
    new DirectionalLight('key', new Vector3(.45, -.65, -1), scene).intensity = 3;
    new DirectionalLight('fill', new Vector3(-.55, .25, -1), scene).intensity = 1.6;
    new HemisphericLight('sky', Vector3.Up(), scene).intensity = 1.5;
    await ImportMeshAsync(url, scene);
    const { min, max } = scene.getWorldExtends();
    const size = max.subtract(min), aspect = canvas.width / canvas.height;
    const distance = .5 * size.z + .55 * Math.max(size.x / aspect, size.y) / Math.tan(Math.PI / 12);
    const camera = new ArcRotateCamera('camera', Math.PI / 2, Math.PI / 2, distance, min.add(max).scale(.5), scene);
    camera.fov = Math.PI / 6;
    camera.minZ = distance * .01;
    camera.maxZ = distance * 64;
    camera.inertia = camera.panningInertia = 0;
    camera.wheelDeltaPercentage = .01;
    camera.attachControl(canvas, false);
    await scene.whenReadyAsync();
    scene.onPointerObservable.add(({ event }) => {
      if (!event.buttons && event.type !== 'wheel') return;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; scene.render(); });
    });
    scene.render();
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
