# HQRender.js

**Studio lighting for web products in three lines of JavaScript.** Load a GLB and see reflections on glass, highlights on metal and fine surface detail. No light rig or HDR download required.

[![Same lens and camera. HQRender.js built-in studio on the left, Three.js with two directional lights and a hemisphere light on the right.](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v0.1.0-alpha.5/benchmarks/screenshots/lens-pair.png)](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/benchmarks/QUALITY.md)

**83% less JavaScript · 26% lower median startup time** than our Three.js viewer for the same 153,356-triangle lens.

| Same model, same browser | HQRender.js | Three.js |
| --- | ---: | ---: |
| Interactive viewer JS, minified + gzip | **27.8 kB** | 164.2 kB |
| Startup, median of six runs | **73.8 ms** | 99.3 ms |
| Orbit rendering, ms per frame at 1600 × 1200 | 0.313 | **0.175** |

Edge 159 · RX 6900 XT · local HTTP. The 5.08 MB GLB is separate. Startup includes loading the model at 800 × 600. Orbit measures batched draws. [Lighting comparison with Three.js RoomEnvironment](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/benchmarks/QUALITY.md) · [Six viewers, data and source](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/benchmarks/README.md)

[Try the lens lab](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.5/hqrender.html) · [Live watch demo](https://watchlab.laoke.ai/) · [Store, game and website examples](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.5/integrations.html) · [中文](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/README-zh-CN.md)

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

- **Storefronts** can [batch product photos](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/docs/RECIPES.md) with custom cameras, shadows and HDR lighting.
- **Games** can drive the **13.8 kB** gzipped [core](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/docs/API.md) from an existing loop. Shared geometry took [one draw for 2,304 tiles](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/docs/PERFORMANCE.md).
- **Websites** can [load a preview first](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/docs/VIEWER.md), reduce resolution during a drag and restore full detail on release.

**WebGL 2 · TypeScript declarations · zero runtime dependencies · MIT.** The alpha reads self-contained static GLB/glTF, OBJ, SGL and typed meshes. It approximates glass and does not play skeletal animation. [Inputs](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/docs/IO.md) · [Outputs](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/docs/OUTPUT.md) · [React and HTML](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/docs/VIEWER.md) · [Contribute](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/docs/RECIPES.md#develop) · [Roadmap](https://github.com/KevinKE93/hqrender-js/blob/v0.1.0-alpha.5/ROADMAP.md)

By [KevinKE93](https://github.com/KevinKE93) and OpenAI Codex (AI collaborator).
