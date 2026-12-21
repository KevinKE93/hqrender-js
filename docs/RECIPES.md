# Build a product page with HQRender.js

## Quick start

```sh
npm install hqrender-js
```

Give the canvas a CSS size, for example `<canvas id="product" style="width:100%;height:420px"></canvas>`. Use a model URL or pass a local File from a file input.

```js
import { createViewer } from 'hqrender-js/viewer';

const view = createViewer(document.querySelector('#product'));
const model = await view.load('/models/product.glb');
```

This gives you automatic framing, drag to orbit, pinch and wheel zoom, responsive sizing and redraws on change. To replace the product, call `view.load(nextFile)`. A new request cancels pending work. A failed replacement keeps the last good model. Call `view.dispose()` when the component unmounts.

**No bundler?** Serve [hqrender.js](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.0/hqrender.js) beside your page over HTTP(S) and import from `'./hqrender.js'`. Add [decode.worker.js](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.0/decode.worker.js) only for background decoding. [Copy a working HTML page or React component](VIEWER.md).

## Three ways to use it

### Storefront · one model, many product shots

Change a shared material and take square, transparent photos at different angles. Each export restores the live camera and resolution before encoding the image.

```js
const shell = model.scene.parts[0].material;
view.setMaterial(shell, { color: [0.64, 0.27, 0.115], metalness: 0.94, roughness: 0.22 });
view.setLighting({ rotation: 28, exposure: 1.1 });
view.setQuality({ shadowMapSize: 1024 });

const photos = [];
for (const yaw of [0, 45, 90]) {
  photos.push(await view.capture({
    width: 1600, height: 1600, camera: { yaw, pitch: 12 },
    background: 'transparent', samples: 4
  }));
}
```

For a custom lighting rig, pass a [Radiance HDR panorama](ENVIRONMENT.md). Use [material maps](MATERIALS.md) for base color, normals, metallic-roughness, occlusion and emission. Set `shadowMapSize` to 0 to skip the optional depth pass.

### Game · keep your own loop

Pass indexed meshes directly or load a file. The core submits one frame when you call `render()`. Adjacent opaque copies that share material and geometry arrays can use a single GPU draw. Glass stays separately sorted.

```js
import { createStudio } from 'hqrender-js';
import { loadModel } from 'hqrender-js/io';

const item = await loadModel('/assets/item.sgl');
const studio = createStudio(gameCanvas, { camera: item.camera });
studio.setScene(item.scene);

function draw(seconds) {
  studio.setTransform(item.scene.parts[0].id, { rotation: [0, seconds * 30, 0] });
  return studio.render(); // draws, triangles, instancedDraws, culled, shadowDraws
}
// At teardown call studio.dispose() and then item.dispose().
```

### Website · spend fewer pixels while the visitor moves

```js
const hero = createViewer(heroCanvas, {
  lighting: { background: 'transparent' },
  controls: { wheel: false },
  interactionQuality: { maxPixels: 1_000_000, samples: 0, settleMs: 150 }
});
await hero.load('/hero.glb', { preview: '/small.sgl', worker: true });
```

The page supplies the smaller preview. The viewer draws once at full quality after input stops. [Download the three host examples](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.0/integrations.html) · [Read the source](../examples/hosts/hosts.js)

![A storefront, a game item and a scroll-controlled website](integrations.png)

## API by task

| Entry point | Use it for |
| --- | --- |
| [`hqrender-js`](API.md) | Manual drawing, typed geometry, camera, pose, lighting and quality |
| [`/viewer`](VIEWER.md) | Controls, camera fitting, resizing, cancellation and teardown |
| [`/io`](IO.md) | URL, File, Blob, ArrayBuffer, Uint8Array or a scene. Optional worker and progress events |
| [`/glb`](GLB.md) and [`/formats`](FORMATS.md) | Direct GLB, embedded glTF JSON and OBJ decoding |
| [`/hdr`](ENVIRONMENT.md) | Radiance RGBE environments or custom linear float panoramas |
| [`/capture` and `/export`](OUTPUT.md) | PNG, JPEG, WebP, detached canvas, RGBA pixels and posed GLB files |
| [`/codec`](API.md#geometry-compression) | Build-time geometry packing and SGL decoding |

The **1.x viewer** supports self-contained static GLB and glTF assets with a single UV set. Glass is approximate. Skinning and animation playback are unsupported. OBJ retains material names and skips external MTL files. Test on your target devices. [WatchLab](https://watchlab.laoke.ai/) is an independently hosted design study. Its assets are separate from the SDK.

## Develop

Use Node.js 22 or newer. Browser checks use installed Edge on Windows or Playwright Chromium elsewhere. Set `BROWSER_CHANNEL` to select another installed Chromium channel.

```sh
npm ci
npm test
npm run check:types
npm run build:demo
# npx playwright install chromium
npm run test:browser
npm run test:studio
npm run test:portable
npm run test:package
npm run measure
npm run benchmark
```

Install Playwright Firefox and WebKit for `npm run test:engines`. The [comparison suite](../benchmarks/README.md#reproduce) uses separate, pinned test projects. [Roadmap](../ROADMAP.md) · [MIT license](../LICENSE)

Download [Scene Studio](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.0/studio.html) to test six speaker finishes, vary the glass shell density or scrub a short race. The [source](../examples/studio/studio.js) connects the same light controls to three procedural models. It runs offline. The interactive scene uses responsive framing and lower motion budgets. Use the [benchmark harness](../benchmarks/FRAMES.md#reproduce) for fixed-camera timings.

For the full lens demo, download the [render lab](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.0/hqrender.html). Try different lighting, materials and assembly positions before choosing your own defaults.

![Lens material controls and HDR lighting](lab.png)

If you used the GitHub preview, replace `@kevinke93/hqrender-js` with `hqrender-js` in your imports. The subpaths are the same.
