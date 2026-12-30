# HQRender.js

**A 22 kB zero-dependency WebGL 2 renderer and local 3D product studio for JavaScript and TypeScript.** Drop a local `GLB / glTF / OBJ / SGL` in your browser, tune PBR materials and HDR lighting, and export a **4K transparent PNG** without uploading your files—or embed the lightweight core directly into your web app or game loop.

**[Open Live Studio (Drop Local GLB / Auto Demo)](https://kevinke93.github.io/hqrender-js/)** · [hqrender.laoke.ai](https://hqrender.laoke.ai/) · [35 mm Lens Refraction](https://kevinke93.github.io/hqrender-js/#lens) · [Night Race](https://kevinke93.github.io/hqrender-js/#arcade) · [WatchLab 5078R Demo](https://watchlab.laoke.ai/) · [Developer Blog (Laoke.ai)](https://laoke.ai/) · [中文](https://github.com/KevinKE93/hqrender-js/blob/main/README-zh-CN.md)

[![HQRender.js renders the same speaker in gold, brushed steel, ceramic, leather, glass and matte plastic](https://raw.githubusercontent.com/KevinKE93/hqrender-js/main/benchmarks/screenshots/finishes.png)](https://kevinke93.github.io/hqrender-js/)

One camera, one HDR panorama, six [material presets](https://github.com/KevinKE93/hqrender-js/blob/main/docs/MATERIALS.md#start-with-a-preset). Click **Auto Demo** in the [live studio](https://kevinke93.github.io/hqrender-js/) to cycle through every finish (choose **Glass** to inspect the internal PCB and copper coil), or drag your own `.glb`, `.obj`, or `.hdr` onto the canvas to render locally and export 4K transparent PNGs.

## Why HQRender.js

- **Tiny & zero runtime dependencies**: **22.1 kB** gzipped core, **36.4 kB** gzipped 1.1.0 interactive viewer (29.1 kB in 1.0 vs 164.2 kB for Three.js), with built-in touch orbit, pinch zoom, and adaptive quality profiles.
- **Opt-in 1.1.0 physical shading & optics**: Pass `{ shading: 'cook-torrance', ibl: 'ggx' }` for [Cook–Torrance direct highlights and GGX prefiltered HDR](https://github.com/KevinKE93/hqrender-js/blob/main/docs/PBR.md), plus clearcoat, filmic tone mapping, focused moving shadows, wet-road reflections, and two-interface front lens refraction with dispersion. Classic shading remains the default for 100% backward compatibility.
- **Local 4K stills & AI-native onboarding**: Render and export 4K transparent PNGs, 1:1 product cutouts, GLB, or SGL completely client-side. Ships with [llms.txt](https://hqrender.laoke.ai/llms.txt) for one-prompt integration in Claude Code, Codex, and Cursor.

## Install with an AI coding assistant

Open your project in Claude Code, Codex, or Cursor and paste this prompt. To modify an existing viewer, attach the [SDK reference](https://hqrender.laoke.ai/llms.txt) and describe the change.

```text
Use this project's package manager to install hqrender-js@1.
Read node_modules/hqrender-js/llms.txt or https://hqrender.laoke.ai/llms.txt
Add a responsive 3D viewer with viewerProfile('auto') and a transparent PNG download button.
Load an existing static GLB, or add a local file picker and drag-and-drop zone if there isn't one.
Show load errors and dispose the viewer on unmount. Run the build and
check that the model is visible, drag and zoom work, and the PNG opens.
Report changed files and any checks you couldn't run.
```

## Add a 3D product viewer in three lines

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

Choose [`auto`, `compact`, `balanced`, or `high`](https://github.com/KevinKE93/hqrender-js/blob/main/docs/VIEWER.md#choose-a-device-budget) and override any option. Call `view.dispose()` on unmount. A [plain HTML example](https://github.com/KevinKE93/hqrender-js/blob/main/docs/VIEWER.md) works with no bundler.

## Tune PBR finishes, clearcoat and export a 4K transparent PNG

```js
import { materialPreset } from 'hqrender-js';

// Enable 1.1.0 PBR when creating the viewer:
// createViewer(canvas, { ...viewerProfile('auto'), shading: 'cook-torrance', ibl: 'ggx' })
const id = model.scene.parts[0].material;
view.setMaterial(id, materialPreset('brushedSteel', { roughness: 0.28, reflection: 0.8, clearcoat: 0.5 }));
view.setLighting({ ambient: 0.9, diffuse: 1.1, specular: 0.7, reflection: 1.2, toneMapping: 'filmic' });
const png = await view.capture({ width: 2400, height: 2400, background: 'transparent' });
```

[Ambient, diffuse, specular, reflection, and HDR rotation](https://github.com/KevinKE93/hqrender-js/blob/main/docs/ENVIRONMENT.md#control-the-light) are controlled independently. See [Physical lighting and optics](https://github.com/KevinKE93/hqrender-js/blob/main/docs/PBR.md) for clearcoat, local shadows, floor reflections, and lens refraction. Calling `view.setLighting({ background: [1, 1, 1] })` reuses the existing foreground frame.

## Benchmarks: HQRender.js vs Three.js

### 1.1.0 physical lighting & lens refraction (GPU time)

Median GPU frame times in milliseconds (lower is faster) on a Radeon RX 6900 XT, Edge 159, 4× MSAA across 72 batches (1,296 frames). [Methodology and raw data](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/PBR.md).

| Scene | HQRender.js 1.0.1 | HQRender.js 1.1.0 | Three.js r188 |
| --- | ---: | ---: | ---: |
| Cylinder, sphere & cone (PBR) | 0.272 | **0.328** | 0.350 |
| 35 mm lens (two-interface refraction / transmission) | 0.275 | **0.422** | 0.587 |
| 33 moving cars (direct light) | 0.723 | 0.791 | **0.510** |

> 1.0.1 uses classic shading and alpha glass. Rendering passes differ across engines, and manually instanced Three.js still leads the 33-car race. Mean GGX HDR prefiltering relative error dropped from 16.56% to **2.24%** while CPU prefiltering dropped from 230.9 ms to **49.0 ms**. Classic mode matched 1.0.1 across 112 frames (134.4M pixels) with zero pixel diff.

### Delivery size, startup & classic workloads

On our 5.08 MB GLB lens page, HQRender.js 1.0 shipped **82% less JavaScript** and used **69% less main-thread submission time** per orbit. Three.js finished the full synchronized orbit frames faster.

| Measured workload | HQRender.js 1.0 | Three.js 0.188 |
| --- | ---: | ---: |
| [Interactive viewer JS, minified + gzip](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/README.md) | **29.1 kB** (36.4 kB in 1.1.0) | 164.2 kB |
| [Startup with 5.08 MB GLB, 18 runs](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/results.json) | **72.1 ms** | 94.3 ms |
| [Main-thread submission per orbit frame](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md) | **16.7 µs** | 54.2 µs |
| [GPU time to change a backdrop](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md#gpu-time) | **0.021 ms** | 0.104 ms |
| [Lens orbit including GPU work & sync](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md) | 0.229 ms | **0.171 ms** |
| [33 moving cars, individual meshes](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/GAME.md) | **0.797 ms** | 1.428 ms |
| [33 moving cars, Three.js InstancedMesh](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/GAME.md) | 0.797 ms | **0.572 ms** |

[![Matched WebGL examples in HQRender.js and Three.js. A glass orrery under two HDR panoramas and an animated city race with 33 cars.](https://raw.githubusercontent.com/KevinKE93/hqrender-js/main/benchmarks/screenshots/scenes.png)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md)

- **Product configurators**: [Glass sphere stress test](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/SPHERES.md) from 224 to 588,288 triangles under two HDR panoramas.
- **Games**: [Night Shift](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/GAME.md) updates 330 parts per frame; automatic instancing cuts first-frame draws from 1,489 to **95**. [Use your own game loop](https://github.com/KevinKE93/hqrender-js/blob/main/docs/RECIPES.md).
- **Websites**: Load a lightweight preview first, or use [19× SGL geometry compression](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/QUALITY.md#how-much-changes-after-geometry-compression) (textures separate).

## One GLB in six WebGL viewers

HQRender.js had the **smallest viewer bundle and lowest median startup** in our [comparison with Three.js, Babylon.js, Google model-viewer, Threepipe and Filament Web](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/README.md).

[![The same lens in HQRender.js, Three.js, Babylon.js, Google model-viewer, Threepipe and Filament Web](https://raw.githubusercontent.com/KevinKE93/hqrender-js/main/benchmarks/screenshots/viewers.png)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/README.md)

[Matched camera & RoomEnvironment](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/QUALITY.md) · [Water Bottle textures](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md#water-bottle) · [Metal-Rough Spheres & shadows](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md#metal-rough-spheres) · [112-frame pixel regression](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/fidelity.json)

## Scope & documentation

MIT licensed · Zero runtime dependencies · Supports self-contained static GLB/glTF, OBJ, SGL, and typed meshes (skeletal animation is outside 1.x scope).

- **Docs**: [Physical lighting & optics (1.1.0)](https://github.com/KevinKE93/hqrender-js/blob/main/docs/PBR.md) · [Viewer & React](https://github.com/KevinKE93/hqrender-js/blob/main/docs/VIEWER.md) · [Materials](https://github.com/KevinKE93/hqrender-js/blob/main/docs/MATERIALS.md) · [Inputs](https://github.com/KevinKE93/hqrender-js/blob/main/docs/IO.md) · [Outputs](https://github.com/KevinKE93/hqrender-js/blob/main/docs/OUTPUT.md) · [Compatibility](https://github.com/KevinKE93/hqrender-js/blob/main/docs/COMPATIBILITY.md) · [Deployment](https://github.com/KevinKE93/hqrender-js/blob/main/docs/DEPLOY.md) · [Roadmap](https://github.com/KevinKE93/hqrender-js/blob/main/ROADMAP.md)

## Live demos, showcases & ecosystem

| Category | Links |
| --- | --- |
| **Live Studio (Canonical)** | [hqrender.laoke.ai](https://hqrender.laoke.ai/) · [Integration examples](https://hqrender.laoke.ai/integrations) · [Offline studio](https://hqrender.laoke.ai/studio) · [llms.txt](https://hqrender.laoke.ai/llms.txt) |
| **Open Source & Mirrors** | [GitHub](https://github.com/KevinKE93/hqrender-js) · [GitHub Pages mirror](https://kevinke93.github.io/hqrender-js/) · [npm (`hqrender-js`)](https://www.npmjs.com/package/hqrender-js) |
| **Interactive Showcases** | [WatchLab · Patek Philippe 5078R](https://watchlab.laoke.ai/) · [Overdrive](https://laoke.ai/projects/overdrive/) |
| **Developer & Credits** | [Laoke.ai (Kevin Ke's Blog)](https://laoke.ai/) · [Projects](https://laoke.ai/projects/) · [X `@keji_laoke_ai`](https://x.com/keji_laoke_ai) · [7heaven](https://github.com/7heaven) & AI collaborators |
