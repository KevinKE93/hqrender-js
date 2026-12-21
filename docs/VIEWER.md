# Add an interactive model to a page

Use `createViewer` when the page needs a camera, pointer controls and redraws on change. Use [`createStudio`](API.md) directly when your game or application already manages these. Both accept the same renderer options. There are no framework dependencies.

## Plain HTML

Save [hqrender.js](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.0/hqrender.js) next to this page and serve both over HTTP(S). No build step is needed. File input stays on the device. If you enable `worker: true`, also serve [decode.worker.js](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.0/decode.worker.js) next to the module.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<input id="pick" type="file" accept=".glb,.gltf,.obj,.sgl">
<button id="save" disabled>Save PNG</button>
<output id="status"></output>
<canvas style="width:100%;height:60vh;display:block"></canvas>
<script type="module">
  import { createViewer } from './hqrender.js';
  const view = createViewer(document.querySelector('canvas'));
  const status = document.querySelector('#status');
  const save = document.querySelector('#save');
  document.querySelector('#pick').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    status.textContent = 'Loading…';
    try {
      const model = await view.load(file);
      status.textContent = model.warnings.join(' ') || 'Ready';
      save.disabled = false;
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = error.message;
    }
  };
  save.onclick = async () => {
    try {
      const blob = await view.capture({ width: 1600, background: 'transparent' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'product.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (error) { status.textContent = error.message; }
  };
  addEventListener('pagehide', e => { if (!e.persisted) view.dispose(); });
</script>
```

The native module exports every public function. With an [installed package](../README.md#add-a-3d-product-viewer), use the subpath imports below. Give the canvas an explicit CSS width and height independent of its drawing buffer.

## Load quickly and adjust the look

```js
import { createViewer } from 'hqrender-js/viewer';

const view = createViewer(canvas, {
  lighting: { exposure: 1.1, rotation: 25, background: 'transparent' },
  samples: 4, maxPixels: 3_000_000,
  interactionQuality: { maxPixels: 1_000_000, samples: 0, settleMs: 150 },
  controls: { rotateSpeed: 0.35, wheel: false },
  onError: console.error
});
const model = await view.load('/assets/product.glb', {
  preview: '/assets/small.sgl',
  worker: true,
  camera: { yaw: 20, pitch: 12, fov: 32 },
  onPreview: () => console.log('Preview available'),
  onProgress: ({stage, loaded, total}) => console.log(stage, loaded, total)
});
const part = model.scene.parts[0];
view.setMaterial(part.material, { metalness: 0.85, roughness: 0.26 });
view.setTransform(part.id, { rotation: [0, 45, 0] });
view.fit({ yaw: 15 });
```

The application supplies the smaller model. The viewer loads it first and waits for it to succeed before starting the full asset. Provide matching pivots, framing and scale. For a single asset, omit `preview`. Preview and final replacement are separate operations. A failed final load leaves the last successful model in place. Errors reject `load()`. Progress events refer to the full source. `onError` handles scheduled drawing errors.

## Choose a device budget

Use `viewerProfile()` to opt into a starting budget. Calling `createViewer(canvas)` alone preserves the full default quality and leaves interaction limits off. All profiles require WebGL 2.

```js
import { createViewer, viewerProfile } from 'hqrender-js/viewer';

const profile = viewerProfile('auto');
const view = createViewer(canvas, {
  ...profile,
  samples: 0, // Optional per-setting override
  interactionQuality: { ...profile.interactionQuality, settleMs: 200 }
});
```

| Profile | Pixel limit | MSAA limit | Contact shading | Moving pixels |
| --- | ---: | ---: | --- | ---: |
| `compact` | 900,000 | Off | Off | 450,000 |
| `balanced` | 2,100,000 | 2× | On | 1,000,000 |
| `high` | 8,400,000 | 4× | On | 1,500,000 |

Each profile returns fresh settings, disables shadow maps and limits built-in gestures to zero MSAA and no contact shading. The default recovery delay is 150 ms. Device limits still apply. Check `view.render().samples` for the actual sample count. Pixel limits constrain drawing buffers. Complex meshes and large textures can still consume substantial memory.

`auto` checks local hints once. Up to 4 GiB of reported memory or up to four logical processors selects `compact`. At least 8 GiB **and** eight processors with a non-coarse primary pointer selects `high`. The remaining cases use `balanced`, including when no hints are available. The SDK does not query GPU identities, store these hints or transmit them. For a known target use a named profile. For reproducible selection, pass `viewerProfile('auto', { deviceMemory: 4, hardwareConcurrency: 8, coarsePointer: true })`. This object fully replaces browser hints.

Run `node test/portable.mjs` for an offline Chromium software check. In Edge 159 with ANGLE SwiftShader and an emulated 390 × 700 CSS viewport at DPR 3, the 85,546-triangle speaker used 708 × 1270 pixels in `compact` and 500 × 898 while dragging. The `balanced` profile used 1081 × 1941 pixels with no MSAA because this backend only exposed 4×. The `high` profile used 1170 × 2100 with 4× MSAA. The test checks pixels, touch input and recovery. Physical phone performance requires separate device tests.

## Keep interaction responsive

By default every frame uses your normal quality settings. Set `interactionQuality: {}` to cap built-in drag, pinch and wheel redraws at 1,500,000 pixels, turn off MSAA and skip screen-space contact shading. Customize `maxPixels`, `samples` (0, 2 or 4), `occlusion` and `settleMs` in that object. The limits never raise the normal budget. Set `occlusion: true` to retain contact shading when it is enabled in your normal settings.

After input stops, the viewer waits `settleMs` (default 150 ms) and schedules one redraw at the latest normal quality. Continuous movement at a fixed size reuses the reduced render target. Use explicit CSS dimensions to keep the canvas layout independent of its pixel buffer.

Captures and explicit `view.render()` calls use normal quality. An explicit render also cancels the pending restoration. The feature has no effect with `controls: false` or `autoRender: false`. For custom input, use `setQuality()` to manage the budget in your own loop.

## Controls and lifetime

| Setting or method | Behavior |
| --- | --- |
| `controls` | Defaults to drag to orbit, pinch and wheel to zoom. Set `false` to own all input, or pass `rotateSpeed` (degrees per CSS pixel), `zoomSpeed`, `minDistance`, `maxDistance` and `wheel`. Set `wheel: false` on scroll-driven pages. |
| `autoResize` | Defaults to a ResizeObserver. Set `false` and call `resize(width, height, pixelRatio)` for manual sizing. The viewer recalculates its fit on resize until you specify distance or change the field of view. |
| `autoRender` | Defaults to an immediate draw on load and at most one scheduled redraw per frame for subsequent changes. Set `false` and call `render()` in an existing loop. Captures and context recovery can still draw. |
| `load(source, options)` | Accepts [all loader inputs](IO.md). A new load cancels any pending one. Use `fit: false` to retain the current camera or provide a `camera` patch. Supply `signal` for external cancellation. |
| `cancel()` | Abort the active load. The default cancellation error has name `AbortError`. |
| `fit(camera?)` | Recompute visible world bounds from the current poses, reset to a front view and apply optional overrides. This scans vertices. Use it after a large change in pose, outside a frame loop. |
| `setCamera`, `setLighting`, `setQuality`, `setMaterial`, `setTransform` | Same parameters as [the core](API.md#lifecycle). These viewer methods also request a redraw. |
| `studio` | Direct access to the core for advanced controls, settings and [image or model output](OUTPUT.md). Call `view.render()` after direct changes. Let the viewer own scene replacement. |
| `model` | Current loaded asset or `null`. Treat its input arrays and image sources as read-only. For current edits, use `studio.getScene()`. |
| `dispose()` | Cancel work, release pointer handlers, observer, GPU resources and owned model images. Safe to repeat. |

Models decoded by the viewer are released on replacement and teardown. Finish exporting their image data first. If you pass a scene or supply extra images yourself, keep them live through context restoration and release them yourself. A snapshot shares the original images. To keep an independent textured model after replacement, export a GLB while the source remains available.

## Component lifecycle

Mount in the browser once per canvas and reuse that instance across URL changes. Here is a React example. The package can be imported by server-side code, but creating a viewer requires a browser.

```jsx
import { useEffect, useRef } from 'react';
import { createViewer } from 'hqrender-js/viewer';

export function Product({ url }) {
  const canvas = useRef(null);
  const viewer = useRef(null);
  useEffect(() => {
    const view = createViewer(canvas.current, { controls: { wheel: false } });
    viewer.current = view;
    return () => { view.dispose(); viewer.current = null; };
  }, []);
  useEffect(() => {
    const view = viewer.current;
    view.load(url).catch(error => {
      if (error.name !== 'AbortError') console.error(error);
    });
    return () => view.cancel();
  }, [url]);
  return <canvas ref={canvas} style={{width:'100%', height:420}} />;
}
```

See [the TypeScript definitions](../src/viewer.d.ts), [host-driven examples](../examples/hosts/hosts.js) and [material reference](MATERIALS.md).
