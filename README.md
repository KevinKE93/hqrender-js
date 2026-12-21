# HQRender.js

**Studio lighting for web products in three lines of JavaScript.** HQRender.js is a lightweight WebGL 2 renderer and GLB viewer for ecommerce, games and websites. No light rig or HDR download required.

[![Same lens and camera. HQRender.js built-in studio on the left, Three.js with two directional lights and a hemisphere light on the right.](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v0.1.0-alpha.6/benchmarks/screenshots/lens-pair.png)](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/QUALITY.md)

## HQRender.js vs Three.js for a GLB product page

The HQRender.js viewer shipped **83% less JavaScript** and took **42% less time to start** in our lens test. During rotation it used **75% less main-thread time** to update the camera and submit a frame. Three.js finished the full draw faster.

| Same GLB · 153,356 triangles | HQRender.js | Three.js |
| --- | ---: | ---: |
| Interactive viewer JS, minified + gzip | **28.3 kB** | 164.2 kB |
| Startup including model load, 800 × 600 | **86.1 ms** | 148.1 ms |
| Main-thread submission per frame, 1600 × 1200 | **12.5 µs** | 50.0 µs |
| Draw including GPU work, 1600 × 1200 | 0.238 ms | **0.167 ms** |

**20% lower draw time than alpha.5** with [zero pixel changes across 100 frames](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/FRAMES.md). Medians on Edge 159 and an RX 6900 XT, local HTTP. Six startup runs, overlapping ranges. The 5.08 MB model is separate from the JS. Frame timings exclude presentation.

[Try the lens lab](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.6/hqrender.html) · [Live watch demo](https://watchlab.laoke.ai/) · [Store, game and website examples](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.6/integrations.html) · [中文](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/README-zh-CN.md)

## Put a product on your page

```sh
npm install hqrender-js
```

```html
<canvas id="product" style="width:100%;height:420px"></canvas>
```

```js
import { createViewer } from 'hqrender-js/viewer';
const view = createViewer(document.querySelector('#product'));
const model = await view.load('/models/product.glb');
```

Drag to rotate, pinch to zoom. Call `view.dispose()` when the component unmounts.

## Change the finish. Export the shot.

```js
view.setMaterial(model.scene.parts[0].material, {
  color: [0.64, 0.27, 0.115], metalness: 0.94, roughness: 0.22
});
view.setLighting({ rotation: 28, exposure: 1.1 });
const png = await view.capture({ width: 2400, height: 2400, background: 'transparent' });
```

- **Storefronts** can [batch product photos](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/docs/RECIPES.md) with custom cameras, shadows and HDR lighting.
- **Games** can drive the **14.3 kB** gzipped [core](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/docs/API.md) from an existing loop. Shared geometry took [one draw for 2,304 tiles](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/docs/PERFORMANCE.md).
- **Websites** can [load a preview first](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/docs/VIEWER.md), reduce resolution during a drag and restore full detail on release.

## Six WebGL viewers, one camera lens

HQRender.js had the **smallest bundle and shortest median startup** in our [comparison with Three.js, Babylon.js, Google model-viewer, Threepipe and Filament Web](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/README.md). Compare the coating on the glass and the ridges around the focus ring. Each viewer uses its own lighting and framing.

[![GLB lens rendered by HQRender.js, Three.js, Babylon.js, Google model-viewer, Threepipe and Google Filament Web](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v0.1.0-alpha.6/benchmarks/screenshots/viewers.png)](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/README.md)

- **Glass and metal** · Compare [Three.js lights and RoomEnvironment](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/QUALITY.md) with the built-in studio at the same camera angle. SGL reduced the [lens geometry by 19×](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/QUALITY.md#how-much-changes-after-geometry-compression).
- **Textures, HDR and shadows** · Inspect [Water Bottle](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/FRAMES.md#water-bottle) and [Metal-Rough Spheres](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/FRAMES.md#metal-rough-spheres) from the [Khronos samples](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/ASSETS.md) with four lighting and material settings. Each image has matching frame timings.
- **Repeated geometry** · [Automatic batching](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/benchmarks/FRAMES.md#repeated-geometry) delivered **7.8× the throughput** of 2,304 individual Three.js meshes. Explicit Three.js `InstancedMesh` was faster still.

**WebGL 2 · TypeScript declarations · zero runtime dependencies · MIT.** The alpha reads self-contained static GLB/glTF, OBJ, SGL and typed meshes. It approximates glass and does not play skeletal animation. [Inputs](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/docs/IO.md) · [Outputs](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/docs/OUTPUT.md) · [React and HTML](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/docs/VIEWER.md) · [Contribute](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/docs/RECIPES.md#develop) · [Roadmap](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.6/ROADMAP.md)

By [KevinKE93](https://github.com/KevinKE93) and OpenAI Codex (AI collaborator).
