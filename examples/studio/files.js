import { loadModel } from '../../src/io.js';

export function localFiles(input, overlay, onModel, onError, onHDR) {
  let reading;
  function cancel() {
    reading?.abort();
  }
  async function open(file) {
    if (!file) return;
    if (onHDR && /\.hdr$/i.test(file.name)) return onHDR(file);
    cancel();
    reading = new AbortController();
    const { signal } = reading;
    let model;
    try {
      model = await loadModel(file, { signal, worker: false });
      if (signal.aborted) return model.dispose();
      onModel(model, file.name);
    } catch (error) {
      model?.dispose();
      if (!signal.aborted) onError(error);
    }
  }
  input.onchange = () => {
    open(input.files[0]);
    input.value = '';
  };
  document.ondragover = event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    overlay.hidden = false;
  };
  document.ondragleave = event => { if (!event.relatedTarget) overlay.hidden = true; };
  document.ondrop = event => {
    event.preventDefault();
    overlay.hidden = true;
    open(event.dataTransfer.files[0]);
  };
  window.addEventListener('pagehide', cancel);
  return cancel;
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
