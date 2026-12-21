import { createStudio, type Scene } from '@kevinke93/hqrender-js';
import { decodeScene, encodeScene } from '@kevinke93/hqrender-js/codec';
import { decodeGLB } from '@kevinke93/hqrender-js/glb';
import { createViewer, type ViewerOptions } from '@kevinke93/hqrender-js/viewer';
import { loadModel, type ModelSource } from '@kevinke93/hqrender-js/io';
import { decodeGLTF, decodeOBJ } from '@kevinke93/hqrender-js/formats';
import { captureCanvas, captureImage, capturePixels } from '@kevinke93/hqrender-js/capture';
import { encodeGLB } from '@kevinke93/hqrender-js/export';

async function viewer(canvas: HTMLCanvasElement, source: ModelSource, signal: AbortSignal, normalMap: ImageBitmap) {
  const config: ViewerOptions = { controls: { wheel: false, rotateSpeed: .5 }, worker: true };
  const view = createViewer(canvas, config);
  try {
    const asset = await view.load(source, { signal, preview: '/preview.sgl',
      onProgress: ({stage,loaded,total}) => console.log(stage,loaded,total) });
    view.setMaterial(asset.scene.parts[0].material, {
      normalMap, normalScale: .5, emissive: [.1,0,0], occlusionStrength: .8,
      metallicRoughnessMap: null, occlusionMap: null, emissiveMap: null
    });
    view.fit({ yaw: 30 });
    const before = view.studio.getSettings();
    const rgba: ImageData = view.pixels({ width: 256 });
    const photo = await view.capture({ type: 'image/jpeg', camera: { yaw: -50 }, quality: .9 });
    const img = await captureImage(view.studio, { background:'transparent', width: 300 });
    const copy = captureCanvas(view.studio, { height: 400 });
    const pixels = capturePixels(view.studio);
    const { bytes } = await encodeGLB(view.studio.getScene(), { metersPerUnit: .001 });
    const blob = new Blob([bytes], {type:'model/gltf-binary'});
    const model = await loadModel(blob, {worker: new URL('/decode.worker.js',location.href)});
    model.dispose();
    return { before, rgba, photo, img, copy, pixels, blob };
  } finally { view.dispose(); }
}

async function textFormats(bytes: Uint8Array, obj: boolean) {
  const model = obj ? decodeOBJ(bytes) : await decodeGLTF(bytes);
  model.dispose();
}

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
