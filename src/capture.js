const limit = 16_777_216;
const formats = ['image/png', 'image/jpeg', 'image/webp'];

export function captureCanvas(studio, options = {}) {
  const prev = studio.getSettings();
  const { width, height, background, samples, occlusion, camera } = options;
  const explicit = width !== undefined || height !== undefined;
  const aspect = prev.width / prev.height;
  const w = width ?? Math.max(1, Math.round(height * aspect));
  const h = height ?? Math.max(1, Math.round(width / aspect));
  if (explicit && (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) ||
      w < 1 || h < 1 || w*h > limit || Math.max(w,h) > 16384))
    throw RangeError('Capture size must be positive integers up to 16384 per axis and 16 megapixels');

  // Copy synchronously while the drawing buffer is valid. Restore the live
  // viewport before any asynchronous encoding or application callback.
  const original = studio.canvas;
  const canvas = original.ownerDocument.createElement('canvas');
  const changed = explicit || camera !== undefined || background !== undefined || samples !== undefined || occlusion !== undefined;
  try {
    if (explicit) studio.resize(w,h,1);
    if (changed) studio.setQuality({
      maxPixels: explicit ? w*h : prev.quality.maxPixels,
      samples: samples ?? prev.quality.samples,
      occlusion: occlusion ?? prev.quality.occlusion
    });
    if (camera !== undefined) studio.setCamera(camera);
    if (background !== undefined) studio.setLighting({ background });
    const stats = studio.render();
    if (explicit && (w !== stats.width || h !== stats.height))
      throw RangeError('Requested capture exceeds the device drawing buffer limit');
    canvas.width = stats.width;
    canvas.height = stats.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('2D capture canvas unavailable');
    ctx.drawImage(original, 0, 0);
    return canvas;
  } finally {
    if (changed) {
      studio.resize(prev.width, prev.height, prev.pixelRatio);
      studio.setQuality(prev.quality);
      if (camera !== undefined) studio.setCamera(prev.camera);
      studio.setLighting({ background: prev.lighting.background });
      studio.render();
    }
  }
}

export function capturePixels(studio, options) {
  const canvas = captureCanvas(studio, options);
  return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
}

export async function captureImage(studio, options = {}) {
  const { type = 'image/png', quality = .92 } = options;
  if (!formats.includes(type)) throw TypeError('Unsupported capture MIME type: ' + type);
  if (!Number.isFinite(quality) || quality < 0 || quality > 1) throw RangeError('Image quality must be in [0, 1]');
  const bg = options.background ?? studio.getSettings().lighting.background;
  // JPEG cannot encode alpha. Composite against white by default.
  const background = type === 'image/jpeg' && bg === 'transparent' ? [1,1,1] : options.background;
  const canvas = captureCanvas(studio, { ...options, background });
  const blob = await new Promise(resolve => canvas.toBlob(resolve, type, quality));
  if (!blob) throw Error('Image encoding failed');
  if (blob.type !== type) throw new DOMException('Encoder unavailable: ' + type, 'NotSupportedError');
  return blob;
}
