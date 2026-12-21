# HQRender.js

**A lightweight WebGL 2 renderer for JavaScript and TypeScript.** Load a GLB, change the finish, light the scene and export a product photo. The interactive viewer handles touch and zoom. The 22.1 kB gzipped core also runs inside your game loop.

[Interactive studio · save as studio.html](https://raw.githubusercontent.com/KevinKE93/hqrender-js/f0c244e63e0554949e863a19c0a2072ffddc6fc1/demo/studio.html) · [AI setup](#install-with-an-ai-coding-assistant) · [Live watch demo](https://watchlab.laoke.ai/) · [Lens lab](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.1/hqrender.html) · [中文](https://github.com/KevinKE93/hqrender-js/blob/main/README-zh-CN.md)

[![HQRender.js renders the same speaker in gold, brushed steel, ceramic, leather, glass and matte plastic](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v1.0.1/benchmarks/screenshots/finishes.png)](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/MATERIALS.md#start-with-a-preset)

One camera, one HDR panorama, six [material presets](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/MATERIALS.md#start-with-a-preset). The speaker has real internal geometry. Choose glass in the studio and rotate it to see the circuit board.

**New in 1.1.0** · Enable [Cook–Torrance lighting and GGX reflections](https://github.com/KevinKE93/hqrender-js/blob/main/docs/PBR.md) with `{ ...viewerProfile('auto'), shading: 'cook-torrance', ibl: 'ggx' }`. Add clearcoat to paint, focus moving shadows, or set refraction and dispersion on a front lens. Classic shading stays on by default.

## Install with an AI coding assistant

Copy this prompt into Codex, Claude Code or Cursor with your project open. To adapt an existing viewer, attach the [SDK reference](https://cdn.jsdelivr.net/npm/hqrender-js@1.1.0/llms.txt) and describe the change you want.

```text
Use this project's package manager to install hqrender-js@1.
Read node_modules/hqrender-js/llms.txt or
https://cdn.jsdelivr.net/npm/hqrender-js@1.1.0/llms.txt
Add a responsive 3D viewer with viewerProfile('auto') and a PNG download button.
Load an existing static GLB, or add a local file picker if there isn't one.
Show load errors and dispose the viewer on unmount. Run the build and
check that the model is visible, drag and zoom work, and the PNG opens.
Report changed files and any checks you couldn't run.
```

## Add a 3D product viewer

```sh
npm install hqrender-js
```

```html
<canvas id="product" style="width:100%;height:420px"></canvas>
```

```js
import { createViewer, viewerProfile } from 'hqrender-js/viewer';
const view = createViewer(document.querySelector('#product'), viewerProfile('auto'));
const model = await view.load('/models/product.glb');
```

Choose [automatic, compact, balanced or high quality](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/VIEWER.md#choose-a-device-budget). Override any setting. Call `view.dispose()` on unmount. The [plain HTML example](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/VIEWER.md) works without a build step.

## Tune reflections and export a transparent PNG

```js
import { materialPreset } from 'hqrender-js';

const id = model.scene.parts[0].material;
view.setMaterial(id, materialPreset('brushedSteel', { roughness: 0.28, reflection: 0.8 }));
view.setLighting({ ambient: 0.9, diffuse: 1.1, specular: 0.7, reflection: 1.2 });
const png = await view.capture({ width: 2400, height: 2400, background: 'transparent' });
```

The material reflects at 0.8 × 1.2 = **0.96** of the default strength. [Ambient, diffuse and specular controls](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/ENVIRONMENT.md#control-the-light) let you lift the shadows on fabric or soften highlights on metal. Set `view.setLighting({ background: [1, 1, 1] })` to reuse the existing frame on white.

## HQRender.js vs Three.js

[1.1 GPU measurements](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/PBR.md) · On an RX 6900 XT, HQRender.js and Three.js r188 took **0.328 vs 0.350 ms** for the material study, **0.422 vs 0.587 ms** for the refractive lens and **0.791 vs 0.510 ms** for 33 moving cars. Each number is a median GPU frame time. The rendering passes differ. The 1.1 viewer is 36.4 kB minified and gzipped.

On our GLB product page, HQRender.js 1.0 shipped **82% less JavaScript** and used **69% less main-thread time** to submit a camera orbit. Three.js completed the full orbit frames faster.

| Measured workload | HQRender.js 1.0 | Three.js 0.188 |
| --- | ---: | ---: |
| [Interactive viewer JS, minified + gzip](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/README.md) | **29.1 kB** | 164.2 kB |
| [Startup with 5.08 MB GLB, 18 runs](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/results.json) | **72.1 ms** | 94.3 ms |
| [Main-thread submission per orbit frame](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/FRAMES.md) | **16.7 µs** | 54.2 µs |
| [GPU time to change a backdrop](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/FRAMES.md#gpu-time) | **0.021 ms** | 0.104 ms |
| [Lens orbit including GPU work and synchronization](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/FRAMES.md) | 0.229 ms | **0.171 ms** |
| [33 moving cars, individual meshes as input](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/GAME.md) | **0.797 ms** | 1.428 ms |
| [33 moving cars, Three.js InstancedMesh](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/GAME.md) | 0.797 ms | **0.572 ms** |

Medians on Edge 159 and an RX 6900 XT. Startup used local HTTP at 800 × 600. The ranges overlap. The lens uses 1600 × 1200, Three.js direct lights and a hemisphere light. HQRender.js reuses the foreground on a backdrop edit. Both Three.js examples redraw it. Games use 1280 × 720. Frame times exclude display presentation.

[![Matched WebGL examples in HQRender.js and Three.js. A glass orrery under two HDR panoramas and an animated city race with 33 cars.](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v1.0.1/benchmarks/screenshots/scenes.png)](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/FRAMES.md)

- **Product configurators** · [Compare a glass sphere](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/SPHERES.md) under two HDR panoramas and change its shell from 224 to 588,288 triangles. Both examples approximate glass with alpha blending.
- **Games** · [Night Shift](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/GAME.md) moves 330 parts per frame. Automatic instancing cut the first frame from 1,489 individual draws to **95**. [Use your own game loop](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/RECIPES.md).
- **Websites** · [Load a preview first](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/VIEWER.md) and keep the full model for close-ups. [SGL compressed the lens geometry 19×](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/QUALITY.md#how-much-changes-after-geometry-compression). Textures are separate.

## One GLB in six WebGL viewers

HQRender.js had the **smallest viewer bundle and lowest median startup** in our [comparison with Three.js, Babylon.js, Google model-viewer, Threepipe and Filament Web](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/README.md). Check the glass coating and focus ring. Each viewer keeps its own lighting and framing.

[![The same lens in HQRender.js, Three.js, Babylon.js, Google model-viewer, Threepipe and Filament Web](https://raw.githubusercontent.com/KevinKE93/hqrender-js/v1.0.1/benchmarks/screenshots/viewers.png)](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/README.md)

[Matched camera and RoomEnvironment](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/QUALITY.md) · [Water Bottle textures](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/FRAMES.md#water-bottle) · [Metal-Rough Spheres and shadows](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/FRAMES.md#metal-rough-spheres) · [112 frames with zero pixel changes vs alpha.6](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/benchmarks/fidelity.json)

## Integration and compatibility

MIT · Zero runtime dependencies · [1.x API and migration](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/COMPATIBILITY.md) · [Storefront, game and scroll demos](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.1/integrations.html)

Supports self-contained static GLB/glTF, OBJ, SGL and typed meshes. Glass is approximate. Skeletal animation is outside the 1.0 scope. [Inputs](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/IO.md) · [Outputs](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/OUTPUT.md) · [React](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/VIEWER.md) · [Device tests](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/PERFORMANCE.md) · [Contribute](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/docs/RECIPES.md#develop) · [Roadmap](https://github.com/KevinKE93/hqrender-js/blob/v1.0.1/ROADMAP.md)

By [KevinKE93](https://github.com/KevinKE93), [7heaven](https://github.com/7heaven), and OpenAI Codex (AI collaborator).
