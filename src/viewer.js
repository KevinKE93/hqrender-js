import { createStudio } from './index.js';
import { loadModel } from './io.js';
import { describeScene } from './model.js';
import { camera as validateCamera, number, quality } from './state.js';
import { captureImage, capturePixels } from './capture.js';
import { orbit } from './controls.js';

// A hint object is a complete input. Tests and server-side callers never need
// to mock browser globals or create a graphics context to choose a budget.
function autoProfile(hints) {
  if (hints === undefined) {
    if (typeof window === 'undefined') return 'balanced';
    hints = {
      deviceMemory:window.navigator.deviceMemory,
      hardwareConcurrency:window.navigator.hardwareConcurrency,
      coarsePointer:window.matchMedia?.('(pointer: coarse)').matches
    };
  }
  if (!hints || typeof hints !== 'object' || Array.isArray(hints)) throw TypeError('Expected viewer profile hints');
  const {deviceMemory,hardwareConcurrency,coarsePointer} = hints;
  if (deviceMemory !== undefined && !(Number.isFinite(deviceMemory) && deviceMemory > 0))
    throw RangeError('Invalid deviceMemory');
  if (hardwareConcurrency !== undefined && !(Number.isSafeInteger(hardwareConcurrency) && hardwareConcurrency > 0))
    throw RangeError('Invalid hardwareConcurrency');
  if (coarsePointer !== undefined && typeof coarsePointer !== 'boolean') throw TypeError('Invalid coarsePointer');
  if (deviceMemory <= 4 || hardwareConcurrency <= 4) return 'compact';
  if (deviceMemory >= 8 && hardwareConcurrency >= 8 && coarsePointer === false) return 'high';
  return 'balanced';
}

export function viewerProfile(name = 'auto', hints) {
  if (name === 'auto') name = autoProfile(hints);
  function budget(maxPixels,samples,occlusion,movingPixels) {
    return {
      maxPixels, samples, occlusion, shadowMapSize:0,
      interactionQuality:{maxPixels:movingPixels, samples:0, occlusion:false, settleMs:150}
    };
  }
  switch (name) {
    case 'compact': return budget(900_000,0,false,450_000);
    case 'balanced': return budget(2_100_000,2,true,1_000_000);
    case 'high': return budget(8_400_000,4,true,1_500_000);
    default: throw RangeError('Unknown viewer profile');
  }
}

export function createViewer(canvas, options = {}) {
  const studio = createStudio(canvas, options);
  const win = canvas.ownerDocument.defaultView;
  const drawOnChange = options.autoRender !== false;
  let current = null, pending = null, observer, releaseInput;
  let disposed = false, lost = false, frame = null, autoFit = null;
  let interaction, moving = false, settle = null;
  const guard = () => { if (disposed) throw Error('Viewer disposed'); };
  function stopMotion() {
    if (settle !== null) win.clearTimeout(settle);
    settle = null;
    moving = false;
  }
  function cancelFrame() {
    stopMotion();
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
  }
  function render() {
    guard();
    cancelFrame();
    return studio.render();
  }
  function draw() {
    if (!moving) return studio.render();
    const {quality:q,width,height,pixelRatio} = studio.getSettings();
    const maxPixels = Math.min(q.maxPixels, interaction.maxPixels);
    const samples = Math.min(q.samples, interaction.samples);
    const occlusion = q.occlusion && interaction.occlusion;
    if (maxPixels >= Math.min(q.maxPixels,width*height*pixelRatio*pixelRatio) &&
        samples === q.samples && occlusion === q.occlusion) return render();

    // Restore settings without drawing. Consecutive input frames reuse the
    // smaller target while captures and explicit renders use normal quality.
    studio.setQuality({maxPixels,samples,occlusion});
    try { studio.render(); }
    finally { studio.setQuality(q); }
    if (settle === null) settle = win.setTimeout(() => {
      settle = null;
      moving = false;
      invalidate();
    },interaction.settleMs);
  }
  function invalidate() {
    if (lost || disposed || !drawOnChange || frame !== null) return;
    frame = win.requestAnimationFrame(() => {
      frame = null;
      try { draw(); }
      catch (error) {
        stopMotion();
        if (options.onError) options.onError(error);
        else throw error;
      }
    });
  }
  function fitCamera(model, extra = {}) {
    const base = { ...model.camera, ...extra };
    if (extra.distance !== undefined) return base;
    const {width,height} = studio.getSettings();
    const {matrix:m,target,focal} = validateCamera(base);
    const {min,max} = model.bounds;
    let distance = 1e-8;
    // Project the eight corners in camera space. This also fits portrait
    // viewports and custom yaw, pitch, roll, field of view or focus point.
    for (let i=0;i<8;i++) {
      const x = (i & 1 ? max : min)[0] - target[0];
      const y = (i & 2 ? max : min)[1] - target[1];
      const z = (i & 4 ? max : min)[2] - target[2];
      const axis = k => x*m[k] + y*m[k+3] + z*m[k+6];
      const radius = Math.max(Math.abs(axis(0))*height/width,Math.abs(axis(1)));
      distance = Math.max(distance,axis(2)*1.02,axis(2)+1.1*radius*focal,-axis(2)/60);
    }
    return {...base,distance};
  }
  function fit(extra = {}) {
    guard();
    if (!current) throw Error('Load a scene before fitting the camera');
    // Explicit fit follows changed transforms. Resize can reuse these bounds.
    const {camera, bounds} = describeScene(studio.getScene(), 'scene', true);
    studio.setCamera(fitCamera({camera,bounds}, extra));
    autoFit = extra.distance === undefined ? {camera,bounds} : null;
    invalidate();
  }
  function setCamera(patch) {
    studio.setCamera(patch);
    if (patch.distance !== undefined || patch.fov !== undefined) autoFit = null;
    invalidate();
  }
  function move(patch) {
    setCamera(patch);
    if (!interaction || !drawOnChange || lost) return;
    stopMotion();
    moving = true;
  }
  function resize(width, height, ratio) {
    studio.resize(width,height,ratio);
    if (autoFit) {
      const { distance, ...view } = studio.getSettings().camera;
      studio.setCamera({ distance:fitCamera(autoFit,view).distance });
    }
    invalidate();
  }
  function cancel() {
    pending?.abort();
  }
  async function load(source, config = {}) {
    guard();
    cancel();
    const job = new AbortController();
    pending = job;
    const abort = () => job.abort(config.signal.reason);
    if (config.signal?.aborted) abort();
    else config.signal?.addEventListener('abort', abort, {once:true});
    const active = () => job.signal.throwIfAborted();
    async function swap(input, preview) {
      active();
      const model = await loadModel(input, {
        signal:job.signal, worker:config.worker ?? options.worker,
        maxBytes:config.maxBytes, format:preview ? 'auto' : config.format,
        onProgress:preview ? undefined : config.onProgress
      });
      try {
        active();
        const extra = { ...options.camera, ...config.camera };
        const next = config.fit === false
          ? { ...studio.getSettings().camera, ...config.camera }
          : fitCamera(model, extra);
        validateCamera(next);
        // Keep the previous asset alive until its replacement is validated
        // and uploaded. Aborted or failed replacements release only their own data.
        studio.setScene(model.scene);
        studio.setCamera(next);
        autoFit = config.fit !== false && extra.distance === undefined
          ? { camera:model.camera,bounds:model.bounds } : null;
      } catch (error) {
        model.dispose();
        throw error;
      }
      const old = current;
      current = model;
      old?.dispose();
      if (drawOnChange && !lost) render();
      return model;
    }
    try {
      if (config.preview !== undefined) {
        const preview = await swap(config.preview, true);
        config.onPreview?.(preview);
      }
      return await swap(source, false);
    } finally {
      config.signal?.removeEventListener('abort', abort);
      if (pending === job) pending = null;
    }
  }
  function suspend() { lost = true; cancelFrame(); }
  function resume() { lost = false; invalidate(); }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancel();
    cancelFrame();
    observer?.disconnect();
    releaseInput?.();
    canvas.removeEventListener('webglcontextlost', suspend);
    canvas.removeEventListener('webglcontextrestored', resume);
    studio.dispose();
    current?.dispose();
    current = autoFit = null;
  }
  try {
    const budget = options.interactionQuality;
    if (budget !== undefined && budget !== false) {
      if (!budget || typeof budget !== 'object' || Array.isArray(budget))
        throw TypeError('Expected interactionQuality to be false or an object');
      const {maxPixels=1_500_000, samples=0, occlusion=false, settleMs=150} = budget;
      quality({...studio.getSettings().quality,maxPixels,samples,occlusion});
      interaction = {maxPixels,samples,occlusion,settleMs:number(settleMs,'settleMs',0,2147483647)};
    }
    if (options.controls !== false) releaseInput = orbit(canvas, studio, move, options.controls ?? {});
    canvas.addEventListener('webglcontextlost', suspend);
    canvas.addEventListener('webglcontextrestored', resume);
    if (options.autoResize !== false) {
      observer = new win.ResizeObserver(() => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (disposed || !w || !h) return;
        const prev = studio.getSettings();
        const dpr = options.pixelRatio ?? win.devicePixelRatio ?? 1;
        if (prev.width === w && prev.height === h && prev.pixelRatio === dpr) return;
        // An unstyled canvas changes its own layout when its backing size
        // changes. Avoid feeding that intrinsic size back into the DPR scale.
        if (w === canvas.width && h === canvas.height && prev.pixelRatio === dpr) return;
        resize(w,h,dpr);
      });
      observer.observe(canvas);
    }
  } catch (error) { dispose(); throw error; }

  return {
    studio, get model() { return current; }, load, cancel, fit, setCamera, resize, render, dispose,
    setMaterial(name, patch) { studio.setMaterial(name,patch); invalidate(); },
    setTransform(id, patch) { studio.setTransform(id,patch); invalidate(); },
    setLighting(patch) { studio.setLighting(patch); invalidate(); },
    setQuality(patch) { studio.setQuality(patch); invalidate(); },
    capture(opts) { return captureImage(studio,opts); },
    pixels(opts) { return capturePixels(studio,opts); }
  };
}
