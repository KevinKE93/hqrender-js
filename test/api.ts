import { createStudio, type Scene } from '@kevinke93/hqrender-js';
import { decodeScene, encodeScene } from '@kevinke93/hqrender-js/codec';
import { decodeGLB } from '@kevinke93/hqrender-js/glb';

async function load(canvas: HTMLCanvasElement, data: ArrayBuffer) {
  const model = await decodeGLB(data);
  const studio = createStudio(canvas, { camera: model.camera });
  try {
    studio.setScene(model.scene);
    return { warnings: model.warnings, stats: studio.render() };
  } finally {
    studio.dispose();
    model.dispose();
  }
}

async function example(canvas: HTMLCanvasElement, scene: Scene) {
  const renderer = createStudio(canvas, { samples: 4, lighting: { background: 'transparent' } });
  const packed = await encodeScene(scene);
  renderer.setScene(await decodeScene(packed));
  renderer.setTransform('mesh', { rotation: [0, 8, 0], scale: 0.8 });
  renderer.setMaterial('metal', { color: [0.35, 0.12, 0.04], finish: 'brushed' });
  renderer.setLighting({ key: 0.8, fill: 0.7, rim: 1, tint: [1,1,1], exposure: 1 });
  renderer.setCamera({ yaw: 10, fov: 35 });
  renderer.setQuality({ maxPixels: 8_400_000, samples: 0, occlusion: false });
  renderer.resize(1920, 1080, 2);
  const { triangles, width, height } = renderer.render();
  renderer.dispose();
  return [triangles, width, height];
}
