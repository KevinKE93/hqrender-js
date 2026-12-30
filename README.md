# HQRender.js

**A 22 kB zero-dependency WebGL 2 renderer and local 3D product studio for JavaScript and TypeScript.** Drop a local `GLB / glTF / OBJ / SGL` in your browser, tune PBR materials and HDR lighting, and export a **4K transparent PNG** without uploading your files—or embed the lightweight core directly into your web app or game loop.

**[Open Live Studio (Drop Local GLB / Auto Demo)](https://kevinke93.github.io/hqrender-js/)** · [hqrender.laoke.ai](https://hqrender.laoke.ai/) · [35 mm Lens Refraction](https://kevinke93.github.io/hqrender-js/#lens) · [WatchLab 5078R Demo](https://watchlab.laoke.ai/) · [Developer Blog (Laoke.ai)](https://laoke.ai/) · [中文](https://github.com/KevinKE93/hqrender-js/blob/main/README-zh-CN.md)

## Real-time rendering in 1.1.0

Captured directly from **HQRender.js 1.1.0** in WebGL 2 (4× MSAA). Click either reel to open the live interactive scene.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://kevinke93.github.io/hqrender-js/#lens">
        <img src="https://raw.githubusercontent.com/KevinKE93/hqrender-js/main/benchmarks/screenshots/lens-demo.webp" alt="HQRender.js 1.1.0 35mm lens two-interface refraction and exploded view" width="100%" />
      </a>
      <br />
      <strong>35 mm ƒ/1.8 · Two-Interface Refraction &amp; Explode</strong><br />
      <a href="https://kevinke93.github.io/hqrender-js/#lens">Inspect &amp; tune dispersion</a> · <a href="https://kevinke93.github.io/hqrender-js/assets/lens-showcase.mp4">60fps MP4</a>
    </td>
    <td width="50%" align="center">
      <a href="https://watchlab.laoke.ai/">
        <img src="https://raw.githubusercontent.com/KevinKE93/hqrender-js/main/benchmarks/screenshots/watch-demo.webp" alt="WatchLab Patek Philippe 5078R 991,155-triangle minute repeater rendered with HQRender.js 1.1.0" width="100%" />
      </a>
      <br />
      <strong>WatchLab 5078R · 991K Triangles Real-Time</strong><br />
      <a href="https://watchlab.laoke.ai/">Open interactive watch</a> · <a href="https://kevinke93.github.io/hqrender-js/assets/watch-showcase.mp4">60fps MP4</a>
    </td>
  </tr>
</table>

[![HQRender.js renders the same speaker in gold, brushed steel, ceramic, leather, glass and matte plastic](https://raw.githubusercontent.com/KevinKE93/hqrender-js/main/benchmarks/screenshots/finishes.png)](https://kevinke93.github.io/hqrender-js/)

One camera, one HDR panorama, six [material presets](https://github.com/KevinKE93/hqrender-js/blob/main/docs/MATERIALS.md#start-with-a-preset). Click **Auto Demo** in the [live studio](https://kevinke93.github.io/hqrender-js/) to cycle through all finishes (choose **Glass** to inspect the internal PCB and copper coil), or drag your own `.glb`, `.obj`, or `.hdr` onto the canvas to render locally and export 4K transparent PNGs.

## Why HQRender.js

- **Tiny & zero runtime dependencies**: **22.1 kB** gzipped core, **36.4 kB** gzipped 1.1.0 interactive viewer (vs 164.2 kB for our Three.js viewer setup), with built-in touch orbit, pinch zoom, and adaptive quality profiles.
- **Opt-in 1.1.0 physical shading & optics**: Pass `{ shading: 'cook-torrance', ibl: 'ggx' }` for [Cook–Torrance direct highlights and GGX prefiltered HDR](https://github.com/KevinKE93/hqrender-js/blob/main/docs/PBR.md), plus clearcoat, filmic tone mapping, focused moving shadows, wet-road reflections, and two-interface front lens refraction with dispersion. Classic shading stays default for 100% backward compatibility.
- **Local 4K stills & AI-native onboarding**: Decode models and export 4K transparent PNGs, 1:1 cutouts, GLB, or SGL completely client-side. Ships with [llms.txt](https://kevinke93.github.io/hqrender-js/llms.txt) for one-prompt integration in Claude Code, Codex, and Cursor.

## Install with an AI coding assistant

Open your project in Claude Code, Codex, or Cursor and paste this prompt. To update an existing viewer, attach the [SDK reference](https://kevinke93.github.io/hqrender-js/llms.txt) and describe the change.

```text
Use this project's package manager to install hqrender-js@1.
Read node_modules/hqrender-js/llms.txt or https://hqrender.laoke.ai/llms.txt
Add a responsive 3D viewer with viewerProfile('auto') and a transparent PNG download button.
Load an existing static GLB, or add a local file picker and drag-and-drop zone if there isn't one.
Show load errors and dispose the viewer on unmount. Run the build and
check that the model is visible, drag and zoom work, and the PNG opens.
Report changed files and any checks you couldn't run.
```

## Quick start: viewer, PBR materials & 4K cutout export

```sh
npm install hqrender-js
```

```html
<canvas id="product" style="width:100%;height:420px"></canvas>
```

```js
import { createViewer, viewerProfile } from 'hqrender-js/viewer';
import { materialPreset } from 'hqrender-js';

// Opt in to 1.1.0 Cook–Torrance + GGX PBR (omit both for classic mode)
const view = createViewer(document.querySelector('#product'), {
  ...viewerProfile('auto'),
  shading: 'cook-torrance',
  ibl: 'ggx'
});
const model = await view.load('/models/product.glb');

// Tune finish, clearcoat and lighting, then export a transparent cutout
const id = model.scene.parts[0].material;
view.setMaterial(id, materialPreset('brushedSteel', { roughness: 0.28, reflection: 0.8, clearcoat: 0.5 }));
view.setLighting({ ambient: 0.9, diffuse: 1.1, specular: 0.7, reflection: 1.2, toneMapping: 'filmic' });
const png = await view.capture({ width: 2400, height: 2400, background: 'transparent' });
```

Choose [`auto`, `compact`, `balanced`, or `high`](https://github.com/KevinKE93/hqrender-js/blob/main/docs/VIEWER.md#choose-a-device-budget) or embed via [plain HTML without a bundler](https://github.com/KevinKE93/hqrender-js/blob/main/docs/VIEWER.md). Call `view.dispose()` on unmount. Calling `view.setLighting({ background: [1, 1, 1] })` reuses the existing foreground frame. See [Physical lighting & optics](https://github.com/KevinKE93/hqrender-js/blob/main/docs/PBR.md) for clearcoat, local shadows, floor reflections, and lens refraction.

## Benchmarks: HQRender.js 1.1.0 vs Three.js r188

Medians on a **Radeon RX 6900 XT, Edge 159, 4× MSAA** (lower is faster). Every benchmark script and raw sample lives in `benchmarks/`.

| Measured workload | HQRender.js 1.1.0 | Three.js r188 | Notes |
| --- | ---: | ---: | --- |
| [Core / interactive viewer JS (gzip)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/PBR.md) | **22.1 / 36.4 kB** | 164.2 kB | **78% smaller** viewer, zero runtime deps |
| [Startup with 5.08 MB GLB](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/README.md) | **72.1 ms** | 94.3 ms | 18-run median, ranges overlap |
| [Cylinder, sphere & cone PBR (GPU)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/PBR.md) | **0.328 ms** | 0.350 ms | 44,580 triangles + cached 2048² shadows |
| [35 mm lens refraction / transmission (GPU)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/PBR.md) | **0.422 ms** | 0.587 ms | Two-interface refraction vs Three.js transmission |
| [Backdrop color change (GPU)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md#gpu-time) | **0.021 ms** | 0.104 ms | HQRender reuses foreground; Three.js redraws |
| [Main-thread orbit submission](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md) | **16.7 µs** | 54.2 µs | **69% less** main-thread submission time |
| [Full synced lens orbit frame (GPU + readback)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md) | 0.229 ms | **0.171 ms** | Three.js leads full synchronized orbit frames |
| [33 moving cars (direct light GPU)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/PBR.md) | 0.791 ms | **0.510 ms** | Three.js uses manual `InstancedMesh` |

> **Methodology & trade-offs**: Startup, backdrop, and classic orbit rows follow the 1.0 baseline path (classic mode in 1.1.0 matched 1.0.1 across [112 frames / 134.4M pixels with zero diff](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/fidelity.json)). Rendering passes differ across engines: with individual car meshes as input, HQRender automatic instancing cuts first-frame draws from 1,489 to **95** (0.797 vs 1.428 ms), while manually instanced Three.js stays fastest. GGX HDR prefiltering achieved **2.24%** mean relative error at **49.0 ms** CPU median. Reports: [1.1.0 PBR](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/PBR.md) · [Frames](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md) · [606K-tri Glass Sphere](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/SPHERES.md) · [Night Shift Race](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/GAME.md).

[![Matched WebGL examples in HQRender.js and Three.js. A glass orrery under two HDR panoramas and an animated city race with 33 cars.](https://raw.githubusercontent.com/KevinKE93/hqrender-js/main/benchmarks/screenshots/scenes.png)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md)

## One GLB in six WebGL viewers

HQRender.js had the **smallest viewer bundle and lowest median startup** in our [comparison with Three.js, Babylon.js, Google model-viewer, Threepipe and Filament Web](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/README.md).

[![The same lens in HQRender.js, Three.js, Babylon.js, Google model-viewer, Threepipe and Filament Web](https://raw.githubusercontent.com/KevinKE93/hqrender-js/main/benchmarks/screenshots/viewers.png)](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/README.md)

[Matched camera & RoomEnvironment](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/QUALITY.md) · [Water Bottle textures](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md#water-bottle) · [Metal-Rough Spheres](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/FRAMES.md#metal-rough-spheres) · [19× SGL geometry compression](https://github.com/KevinKE93/hqrender-js/blob/main/benchmarks/QUALITY.md#how-much-changes-after-geometry-compression)

## Scope & documentation

MIT licensed · Zero runtime dependencies · Supports self-contained static GLB/glTF, OBJ, SGL, and typed meshes (skeletal animation is outside 1.x scope).

- **Docs**: [Physical lighting & optics (1.1.0)](https://github.com/KevinKE93/hqrender-js/blob/main/docs/PBR.md) · [Viewer & React](https://github.com/KevinKE93/hqrender-js/blob/main/docs/VIEWER.md) · [Materials](https://github.com/KevinKE93/hqrender-js/blob/main/docs/MATERIALS.md) · [Inputs](https://github.com/KevinKE93/hqrender-js/blob/main/docs/IO.md) · [Outputs](https://github.com/KevinKE93/hqrender-js/blob/main/docs/OUTPUT.md) · [Game loop](https://github.com/KevinKE93/hqrender-js/blob/main/docs/RECIPES.md) · [Compatibility](https://github.com/KevinKE93/hqrender-js/blob/main/docs/COMPATIBILITY.md) · [Deployment](https://github.com/KevinKE93/hqrender-js/blob/main/docs/DEPLOY.md) · [Roadmap](https://github.com/KevinKE93/hqrender-js/blob/main/ROADMAP.md)

## Live demos, showcases & ecosystem

| Category | Links |
| --- | --- |
| **Live Studio** | [GitHub Pages (Live Now)](https://kevinke93.github.io/hqrender-js/) · [hqrender.laoke.ai (Canonical)](https://hqrender.laoke.ai/) · [Integration examples](https://kevinke93.github.io/hqrender-js/integrations.html) · [Offline studio](https://kevinke93.github.io/hqrender-js/studio.html) · [llms.txt](https://kevinke93.github.io/hqrender-js/llms.txt) |
| **Open Source & Package** | [GitHub](https://github.com/KevinKE93/hqrender-js) · [npm (`hqrender-js`)](https://www.npmjs.com/package/hqrender-js) · [v1.1.0 Release](https://github.com/KevinKE93/hqrender-js/releases/tag/v1.1.0) |
| **Interactive Showcases** | [WatchLab · Patek Philippe 5078R](https://watchlab.laoke.ai/) · [Overdrive](https://laoke.ai/projects/overdrive/) |
| **Developer & Credits** | [Laoke.ai (Kevin Ke's Blog)](https://laoke.ai/) · [Projects](https://laoke.ai/projects/) · [X `@keji_laoke_ai`](https://x.com/keji_laoke_ai) · [7heaven](https://github.com/7heaven) & AI collaborators |
