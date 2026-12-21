import { ThreeViewer, PMREMGenerator } from 'threepipe';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export async function mount(container, url) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%';
  container.append(canvas);
  const viewer = new ThreeViewer({canvas});
  const room = new RoomEnvironment();
  const generator = new PMREMGenerator(viewer.renderManager.webglRenderer);
  let light;
  const dispose = () => {
    viewer.dispose();
    canvas.remove();
    light?.dispose();
  };
  try {
    light = generator.fromScene(room);
    await viewer.setEnvironmentMap(light.texture);
    const model = await viewer.load(url, {autoCenter:true, autoScale:true});
    if (!model) throw Error('GLB load failed');
    await viewer.fitToView(model, 1.1, 0);
    viewer.setDirty();
    await viewer.doOnce('postRender');
    return dispose;
  } catch (error) { dispose(); throw error; }
  finally { room.dispose(); generator.dispose(); }
}
