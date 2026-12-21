import { bitmaps, decodeModel } from './model.js';

// One request per worker. Transfer complete buffers once, including those
// referenced by several parts, and move ownership of decoded image bitmaps.
self.onmessage = async ({ data }) => {
  let result;
  try {
    result = await decodeModel(data.bytes, data.format);
    const { dispose, ...model } = result;
    const transfer = bitmaps(model.scene);
    for (const part of model.scene.parts) {
      for (const key of ['positions', 'normals', 'texcoords', 'indices']) {
        if (part[key]) transfer.add(part[key].buffer);
      }
    }
    self.postMessage({ model }, Array.from(transfer));
  } catch (error) {
    result?.dispose();
    self.postMessage({ error: error?.message || String(error) });
  }
};
self.postMessage({ ready: true });
