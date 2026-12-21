import { createStudio, materialPreset, type Lighting, type Material, type MaterialPresetName, type Scene } from 'hqrender-js';
import { decodeHDR, type EnvironmentMap } from 'hqrender-js/hdr';
import { decodeScene, encodeScene } from 'hqrender-js/codec';
import { decodeGLB } from 'hqrender-js/glb';
import { createViewer, type ViewerOptions } from 'hqrender-js/viewer';
import { loadModel, type ModelSource } from 'hqrender-js/io';
import { decodeGLTF, decodeOBJ } from 'hqrender-js/formats';
import { captureCanvas, captureImage, capturePixels } from 'hqrender-js/capture';
import { encodeGLB } from 'hqrender-js/export';

async function viewer(canvas: HTMLCanvasElement, source: ModelSource, signal: AbortSignal, normalMap: ImageBitmap) {
  const config: ViewerOptions = {
    controls: { wheel: false, rotateSpeed: .5 }, worker: true,
    instancing: true, culling: true, shadowMapSize: 1024,
    shading: 'cook-torrance', ibl: 'ggx',
    lighting: { toneMapping:'filmic', reflectionCompression:.4,
      shadowFocus:{center:[0,1,0],radius:9}, groundReflection:{planeY:0} },
    interactionQuality:{maxPixels:1_000_000, samples:0, occlusion:false, settleMs:150}
  };
  const view = createViewer(canvas, config);
  try {
    const asset = await view.load(source, { signal, preview: '/preview.sgl',
      onProgress: ({stage,loaded,total}) => console.log(stage,loaded,total) });
    view.setMaterial(asset.scene.parts[0].material, {
      normalMap, normalScale: .5, emissive: [.1,0,0], occlusionStrength: .8,
      metallicRoughnessMap: null, occlusionMap: null, emissiveMap: null
    });
    view.setLighting({ ambient: .7, diffuse: .9, reflection: 1.2, specular: 1 });
    view.setMaterial('paint', { clearcoat:.68, clearcoatRoughness:.17 });
    view.setMaterial('lens', { finish:'glass', refraction:{backZ:0,ior:1.52,
      transmission:.98,thicknessScale:1,reflection:1,dispersion:.03} });
    view.setLighting({ groundReflection:null, shadowFocus:null });
    // @ts-expect-error A lens requires the rear plane in local coordinates.
    view.setMaterial('lens', {refraction:{ior:1.5}});
    // @ts-expect-error The shading model is fixed at creation time.
    view.setLighting({shading:'classic'});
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

function preset(name: MaterialPresetName): Material {
  const options: Partial<Material> = { diffuse: 0, reflection: 1.3, specular: .7 };
  return materialPreset(name, options);
}

function invalidInputs() {
  // @ts-expect-error Preset names are case-sensitive.
  materialPreset('Gold');
  // @ts-expect-error Ambient is a global lighting control.
  materialPreset('ceramic', { ambient: .5 });
  // @ts-expect-error Multipliers are numbers.
  materialPreset('brushedSteel', { specular: '1' });
}

function inspectLight(canvas: HTMLCanvasElement, bytes: Uint8Array) {
  const environment: EnvironmentMap = decodeHDR(bytes);
  // A complete v0.1.0-alpha.6 lighting object remains valid.
  const lighting: Lighting = { environment, environmentIntensity: .75, shadowStrength: .8,
    exposure: 1, rotation: 0, key: 1, fill: 1, rim: 1, reflection: 1, tint: [1,1,1], background: 'studio' };
  const studio = createStudio(canvas, { lighting });
  const { ambient, diffuse, specular } = studio.getSettings().lighting;
  studio.setLighting({ ambient: ambient / 2, diffuse: diffuse * 1.1, specular: specular + .2 });
  studio.setQuality({shadowMapSize:2048});
  const {shadowDraws,instancedDraws,culled} = studio.render();
  studio.setLighting({environment:null});
  studio.dispose();
  return [shadowDraws,instancedDraws,culled];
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
  renderer.setMaterial('metal', materialPreset('brushedSteel', { color: [0.35, 0.12, 0.04], reflection: .8 }));
  renderer.setMaterial('metal', { diffuse: .5, specular: 1.2 });
  renderer.setLighting({ key: 0.8, fill: 0.7, rim: 1, tint: [1,1,1], exposure: 1 });
  renderer.setCamera({ yaw: 10, fov: 35 });
  renderer.setQuality({ maxPixels: 8_400_000, samples: 0, occlusion: false });
  renderer.resize(1920, 1080, 2);
  const { triangles, width, height } = renderer.render();
  renderer.dispose();
  return [triangles, width, height];
}
