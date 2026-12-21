# A lens in six browser viewers

See the [development lighting comparison](PBR.md) for per-frame GPU costs and the updated SDK size. The startup measurements below use the versions listed in the table.

**HQRender.js had the smallest viewer bundle and the lowest median startup time in this test.** Every example loaded the same 5.08 MB GLB and passed drag, zoom and teardown checks. [Games](GAME.md) · [Glass sphere](SPHERES.md) · [GPU results](FRAMES.md#gpu-time) · [Lens close-ups](QUALITY.md) · [Water Bottle and Metal-Rough Spheres](FRAMES.md) · [Three.js instancing](FRAMES.md#repeated-geometry)

| Adapter and source | Version | JS + WASM, gzip | Median startup | 18-run range |
| --- | ---: | ---: | ---: | ---: |
| [HQRender.js](hqrender.js) | 1.0.0 | 29,068 B | 72.1 ms | 66.3–194.2 ms |
| [Three.js](three/entry.js) | 0.188.0 | 164,226 B | 94.3 ms | 76.7–215.0 ms |
| [Babylon.js](babylon/entry.js) | 9.40.0 | 672,759 B | 365.8 ms | 348.8–467.3 ms |
| [Google model-viewer](model-viewer/entry.js) | 4.4.0 | 298,287 B | 162.6 ms | 145.8–272.7 ms |
| [Threepipe](threepipe/entry.js) | 0.7.0 | 574,758 B | 205.9 ms | 189.2–318.3 ms |
| [Google Filament Web](filament/entry.js) | 1.53.4 | 2,023,336 B | 225.2 ms | 216.8–246.9 ms |

[Image quality, detail crops and compression](QUALITY.md) · [Raw measurements](results.json) · [Harness](compare.mjs) · [Per-frame tests within HQRender.js](../docs/PERFORMANCE.md) · [Filament and CAD Studio notes](../docs/TOOLS.md)

The largest saving here is viewer code. The shared 5,082,628-byte GLB outweighs even the largest runtime. With this uncompressed GLB included, the HQRender.js and Three.js implementations transferred about 5.11 MB and 5.25 MB respectively. Asset optimization still matters. A page that already ships Three.js may have a much smaller incremental cost.

## What the browser drew

These are unedited 800 × 600 screenshots from the first measured round. The source model is identical. Camera framing, lighting, tone mapping, antialiasing and glass approximations vary. Use these to inspect the examples. A photometric comparison would require a separate matched lighting setup and a reference image.

| HQRender.js | Three.js | Babylon.js |
| --- | --- | --- |
| ![HQRender.js](screenshots/hqrender.png) | ![Three.js](screenshots/three.png) | ![Babylon.js](screenshots/babylon.png) |
| **Google model-viewer** | **Threepipe** | **Google Filament Web** |
| ![model-viewer](screenshots/model-viewer.png) | ![Threepipe](screenshots/threepipe.png) | ![Filament](screenshots/filament.png) |

[Inspect glass, reflections and edges at three resolutions](QUALITY.md) and compare the original lens with its packed geometry. Run `npm run compare -- --quality` after the installation steps below.

## Choose for the application

| Project | Where to start | License |
| --- | --- | --- |
| [HQRender.js](../README.md) | A small viewer with studio reflections, direct mesh and material access, transparent stills and an optional manual draw loop. The current GLB path supports self-contained static assets. | MIT |
| [Three.js](https://github.com/mrdoob/three.js) | Choose your own scene graph, loaders, materials and post-processing. [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) gives explicit control of large repeated sets. This adapter imports GLTFLoader and OrbitControls. | MIT |
| [Babylon.js](https://github.com/BabylonJS/Babylon.js) | A full game engine with animation, input, tools and physics integrations. The adapter selectively imports engine modules and the glTF 2 loader. [Thin instances](https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/thinInstances) are useful for large sets of objects. | Apache-2.0 |
| [Google model-viewer](https://modelviewer.dev/docs/) | A declarative custom element with camera controls, AR and presentation features. A basic embed can be shorter than any JavaScript example here. | Apache-2.0 |
| [Threepipe](https://threepipe.org/) | A product viewer with plugins, editor tooling, configurable materials and an extensible post-processing pipeline. This adapter adds a local RoomEnvironment. | Apache-2.0 |
| [Google Filament](https://github.com/google/filament) | Cross-platform physically based rendering and native applications. The Web test includes its WebAssembly runtime and a generated lighting cube. | Apache-2.0 |
| [CAD Exploded View Studio](https://github.com/ayoub-elkhader/cad-exploded-view-studio) | STEP assembly processing, automatic part separation, geometric verification and standalone export. The frontend was checked separately with adapted mesh data. Its backend workflow has no comparable GLB startup time here. | MIT |

## Protocol

- Windows, Radeon RX 6900 XT, headless Microsoft Edge 159 with ANGLE D3D11. Three browser processes, a fresh context per trial, 800 × 600 CSS pixels, device pixel ratio 1. The original [lens](../examples/lens.js) was exported once as a static GLB with 49 parts and 153,356 triangles. No external textures or remote assets.
- Each adapter bundles its entry point and dependencies with esbuild 0.25.12 targeting ES2022, ESM, minification and inline license comments. JS and any WASM are compressed separately with gzip level 9 and summed. Filament's prebuilt classic JS and WASM are served as supplied. HTML, browser internals, optional plugins and the common GLB are excluded from the code column.
- Startup starts before the module import and ends two animation frame callbacks after the adapter's load and mount logic completes. This includes model transfer from a local HTTP server, JS startup, scene creation and loading. The libraries signal readiness differently. This is a wall-clock integration measurement, with neither network throttling nor hardware GPU timers. The raw `importMs` covers the module import only. Filament fetches its classic script and WASM inside `mount`.
- Each [browser process](startup.mjs) runs one unreported warm-up per adapter and six measured rounds with rotated order. HTTP caching is disabled. Browser or driver caches may persist. The table uses the median, with all 18 values and the screenshot checks recorded in [results.json](results.json). Timing ranges overlap. Across three processes, the six-run medians for HQRender.js were 84.8, 71.8, 77.4 ms. Three.js recorded 146.1, 91.9, 87.8 ms. Different browsers, version choices and adapter code can move the results substantially.
- Validation happens after timing. The harness rejects blank images, checks for pixel changes after drag and wheel input, checks that the container empties on disposal and blocks network requests outside the local server. Per-engine defaults include different shader and animation behavior. This test does not rank animation frame rates or maximum visual fidelity.

## Reproduce

From the repository root with Node.js 22 or newer, install the separate test projects. They are excluded from the published SDK and are never loaded by the demos.

```sh
npm ci
npm ci --prefix benchmarks/three --ignore-scripts
npm ci --prefix benchmarks/babylon --ignore-scripts
npm ci --prefix benchmarks/model-viewer --ignore-scripts
npm ci --prefix benchmarks/threepipe --ignore-scripts
npm ci --prefix benchmarks/filament --ignore-scripts
# Use installed Edge on Windows, or install Playwright Chromium elsewhere.
# npx playwright install chromium
npm run compare:startup
```

For a short check, run `npm run compare -- hqrender three --smoke`. The local output goes to `dist/comparison/`. The harness leaves the committed measurements unchanged. Run `node benchmarks/gallery.mjs` to rebuild the [six-panel image](screenshots/viewers.png) from the checked-in originals and verify every lens crop. It also builds the [glass and game preview](screenshots/scenes.png) from matching downscaled crops.
