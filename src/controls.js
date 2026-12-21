import { number } from './state.js';

// A viewer only owns input while mounted. Native event handlers are removed
// together and a pre-existing touch policy is restored on unmount.
export function orbit(canvas, studio, update, opts) {
  const rotate = number(opts.rotateSpeed ?? .4, 'rotateSpeed', 0);
  const speed = number(opts.zoomSpeed ?? .001, 'zoomSpeed', 0);
  const near = number(opts.minDistance ?? 1e-6, 'minDistance', 1e-8);
  const far = number(opts.maxDistance ?? 1e10, 'maxDistance', near);
  const pointers = new Map();
  const ctrl = new AbortController();
  const old = canvas.style.touchAction;
  const on = (name, fn, passive = true) => canvas.addEventListener(name, fn, {signal:ctrl.signal, passive});
  function zoom(factor) {
    const { distance } = studio.getSettings().camera;
    update({ distance:Math.max(near, Math.min(far, distance * factor)) });
  }
  function span() {
    const [a,b] = pointers.values();
    return Math.max(1, Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY));
  }
  canvas.style.touchAction = 'none';
  on('pointerdown', e => {
    if (e.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  });
  on('pointermove', e => {
    const previous = pointers.get(e.pointerId);
    if (!previous) return;
    const before = pointers.size === 2 && span();
    pointers.set(e.pointerId,e);
    if (before) return zoom(before/span());
    const {yaw, pitch} = studio.getSettings().camera;
    update({
      yaw: yaw - (e.clientX-previous.clientX)*rotate,
      pitch: Math.max(-89, Math.min(89,pitch+(e.clientY-previous.clientY)*rotate))
    });
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture'])
    on(name, e => pointers.delete(e.pointerId));
  if (opts.wheel !== false) on('wheel', e => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    zoom(Math.exp(e.deltaY*unit*speed));
  }, false);
  return () => {
    ctrl.abort();
    for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
    if (canvas.style.touchAction === 'none') canvas.style.touchAction = old;
  };
}
