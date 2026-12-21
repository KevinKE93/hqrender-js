import '@google/model-viewer';

export async function mount(container, url) {
  const viewer = document.createElement('model-viewer');
  viewer.style.cssText = 'width:100%;height:100%';
  viewer.cameraControls = true;
  viewer.cameraOrbit = '0deg 90deg auto';
  viewer.interactionPrompt = 'none';
  viewer.loading = 'eager';
  const dispose = () => viewer.remove();
  try {
    await new Promise((resolve, reject) => {
      viewer.addEventListener('load', resolve, {once:true});
      viewer.addEventListener('error', e => reject(e.detail.sourceError), {once:true});
      viewer.src = url;
      container.append(viewer);
    });
    return dispose;
  } catch (error) { dispose(); throw error; }
}
