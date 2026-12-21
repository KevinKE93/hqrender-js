import { createViewer } from 'hqrender-js/viewer';

export async function mount(container, url) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block';
  container.append(canvas);
  const view = createViewer(canvas);
  try {
    await view.load(url);
  } catch (error) {
    view.dispose();
    throw error;
  }
  return () => { view.dispose(); canvas.remove(); };
}
