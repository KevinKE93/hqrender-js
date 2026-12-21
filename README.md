# HQRender.js

**Show a product, change its finish, export a photo.** HQRender.js is a WebGL 2 renderer for JavaScript applications. Start with a model viewer or drive the same renderer from your own game loop.

**13.8 kB** core · **27.8 kB** interactive GLB example (both minified and gzipped) · **zero runtime dependencies** · TypeScript declarations · MIT

[Quick start](#quick-start) · [Offline render lab](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/hqrender.html) · [Live watch study](https://watchlab.laoke.ai/) · [Browser comparisons](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/benchmarks/README.md) · [Image quality](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/benchmarks/QUALITY.md) · [中文](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/README.zh-CN.md)

![HQRender.js lens with a procedural HDR environment, adjustable finish, key shadows and a live assembly slider](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v0.1.0-alpha.4/docs/lab.png)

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

**No bundler?** Serve [hqrender.js](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/hqrender.js) beside your page over HTTP(S) and import from `'./hqrender.js'`. Add [decode.worker.js](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/decode.worker.js) only for background decoding. [Copy a working HTML page or React component](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/VIEWER.md).

**Migrating from the GitHub preview?** Version `0.1.0-alpha.4` uses `hqrender-js` in place of `@kevinke93/hqrender-js`. Keep the same subpaths. [Versioned archive](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/hqrender-js-0.1.0-alpha.4.tgz) · [Release notes](https://github.com/KevinKE93/hqrender-js/releases/tag/v0.1.0-alpha.4)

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

For a custom lighting rig, pass a [Radiance HDR panorama](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/ENVIRONMENT.md). Use [material maps](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/MATERIALS.md) for base color, normals, metallic-roughness, occlusion and emission. Set `shadowMapSize` to 0 to skip the optional depth pass.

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

The page supplies the smaller preview. The viewer draws once at full quality after input stops. [Download the three host examples](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/integrations.html) · [Read the source](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/examples/hosts/hosts.js)

![A storefront, a game item and a scroll-controlled website](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v0.1.0-alpha.4/docs/integrations.png)

## How fine details hold up

Look at the lettering and thin gold ring. From left to right, the same HQRender.js view is drawn at **800 × 600**, **1600 × 1200** and **3200 × 2400**, then reduced to the same output size. The crops are enlarged 2× to show individual pixels.

[![Lettering and coated lens detail at native size, 2x and 4x](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v0.1.0-alpha.4/benchmarks/screenshots/hqrender-detail.png)](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/benchmarks/QUALITY.md)

At native size the violet coating and metal highlights stand out, but the gold line has visible steps. For stills, rendering at twice the target width and height reduced mean edge error from **5.44 to 1.98** on a 0–255 scale against our reduced 4× reference. That takes four times the source pixels. Keep interactive renders at screen size and reserve the extra resolution for hero shots.

[Compare six viewers at three resolutions](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/benchmarks/QUALITY.md). Each uses its own high-resolution reference. Lighting and framing differ. For the lens packed with SGL, only **0.22–0.45%** of foreground pixels changed by more than 8 levels in any RGBA channel across four views. Individual differences reached 76. [See the compression test](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/benchmarks/QUALITY.md#how-much-changes-after-geometry-compression).

## What the numbers measure

We loaded the **same 5.08 MB lens GLB** with 153,356 triangles in six browser integrations. Every adapter displayed the lens, responded to drag and zoom and released its UI. Each measured round used a fresh context. The order rotated over six rounds.

| Browser integration | Viewer code, gzip | Median startup |
| --- | ---: | ---: |
| **HQRender.js 0.1.0-alpha.4** | **27.8 kB** | **73.8 ms** |
| Three.js 0.188.0 + GLTFLoader + OrbitControls | 164.2 kB | 99.3 ms |
| Babylon.js 9.40.0 + glTF loader | 672.8 kB | 361.4 ms |
| Google model-viewer 4.4.0 | 298.3 kB | 163.4 ms |
| Threepipe 0.7.0 | 574.8 kB | 212.3 ms |
| Google Filament Web 1.53.4 | 2,023.3 kB | 221.4 ms |

Headless Edge 159 on Windows, Radeon RX 6900 XT, 800 × 600 at DPR 1, local HTTP. Startup runs from module import through the adapter's load promise and two frame boundaries. The code column includes the adapter, JS dependencies and any WASM, excluding the shared model. A kB is 1,000 bytes. Lighting, feature sets and readiness events differ. These timings apply to the tested configurations. The HQRender.js and Three.js ranges overlap.

[Inspect all six screenshots, raw runs, source and limitations](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/benchmarks/README.md)

In a separate 48 × 48 grid of **repeated geometry**, the new renderer combined 2,304 identical tiles into one draw. Batched time per frame went from 1.875 ms in alpha.3 to 0.400 ms in alpha.4. The lens kept its 49 geometry draws and measured 0.292 → 0.300 ms. [Reproduce the frame tests](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/PERFORMANCE.md)

**SGL compression** reduces the lens's 5,047,176 bytes of typed arrays to 265,180 bytes including metadata. This 19× result reflects a repetitive model with quantized positions and normals. Textures are separate. [Precision and codec limits](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/API.md#geometry-compression)

## Pick the right tool

Use HQRender.js for compact, scriptable product visuals, game items and site graphics. For a declarative embed with AR, consider [model-viewer](https://modelviewer.dev/). For general scene authoring or game systems, see [Three.js](https://threejs.org/) and [Babylon.js](https://www.babylonjs.com/). [Threepipe](https://threepipe.org/) adds a plugin and editor ecosystem. [Filament](https://github.com/google/filament) also targets native applications. [CAD Exploded View Studio](https://github.com/ayoub-elkhader/cad-exploded-view-studio) supports STEP assembly analysis. HQRender.js uses application-authored part motion.

| Entry point | Use it for |
| --- | --- |
| [`hqrender-js`](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/API.md) | Manual drawing, typed geometry, camera, pose, lighting and quality |
| [`/viewer`](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/VIEWER.md) | Controls, camera fitting, resizing, cancellation and teardown |
| [`/io`](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/IO.md) | URL, File, Blob, ArrayBuffer, Uint8Array or a scene. Optional worker and progress events |
| [`/glb`](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/GLB.md) and [`/formats`](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/FORMATS.md) | Direct GLB, embedded glTF JSON and OBJ decoding |
| [`/hdr`](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/ENVIRONMENT.md) | Radiance RGBE environments or custom linear float panoramas |
| [`/capture` and `/export`](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/OUTPUT.md) | PNG, JPEG, WebP, detached canvas, RGBA pixels and posed GLB files |
| [`/codec`](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/docs/API.md#geometry-compression) | Build-time geometry packing and SGL decoding |

The **alpha** supports self-contained static GLB and glTF assets with a single UV set. Glass is approximate. Skinning and animation playback are unsupported. OBJ retains material names and skips external MTL files. Test on your target devices. [WatchLab](https://watchlab.laoke.ai/) is an independently hosted design study. Its assets are separate from the SDK.

## Develop

Use Node.js 22 or newer. Browser checks use installed Edge on Windows or Playwright Chromium elsewhere. Set `BROWSER_CHANNEL` to select another installed Chromium channel.

```sh
npm ci
npm test
npm run check:types
npm run build:demo
# npx playwright install chromium
npm run test:browser
npm run test:package
npm run measure
npm run benchmark
```

Install Playwright Firefox and WebKit for `npm run test:engines`. The [comparison suite](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/benchmarks/README.md#reproduce) uses separate, pinned test projects. [Roadmap](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/ROADMAP.md) · [MIT license](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.4/LICENSE)

By [KevinKE93](https://github.com/KevinKE93) and OpenAI Codex (AI collaborator).
