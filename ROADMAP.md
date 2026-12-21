# HQRender.js · Technical plan

HQRender.js is an embeddable JavaScript renderer for interactive products, games and websites. The application owns layout, input, time and asset choices. HTML export is an optional distribution format.

## Technical decisions

| Area | Choice for the first prototype | Reason |
| --- | --- | --- |
| GPU | WebGL 2, GLSL ES 3.00, indexed geometry, explicit resource ownership | Measure on existing hardware before adding a second backend. |
| API | Browser ES modules with TypeScript declarations, one renderer per canvas | No framework, global state or hidden animation loop. |
| Look | Analytic studio lighting, configurable materials, base colour maps, depth-based contact shading and optional MSAA | Give designers predictable controls for highlights on small surfaces. |
| Delivery | Separate geometry codec, typed arrays, per-axis quantization, gzip via native streams | Keep decompression off the render path and allow build-time packing. |
| Quality | Device pixel ratio and pixel budget, optional transparent output | Let the host choose the trade-off between clarity and frame time. |
| Validation | Node tests, type checking, offline headless Chromium tests and measured frame times | Check actual image content as well as API behaviour. |

## Acceptance and releases

**0.1.0-alpha.1 — vertical slice.** Use the same API for two independently authored objects. Load and round-trip geometry, change a material and the camera, animate a part, render over page content and tear down cleanly. Exercise high-DPI resizing and a 3840 × 2160 draw. Report raw and compressed bytes, precision loss, load time and frame-time distribution separately. The first build target is under 30 KiB gzip for the renderer and 4:1 compression on the showcase geometry. These are dataset-specific targets.

**0.1.0-alpha.2 — HQRender.js.** Shipped the new package name, optional static GLB reader and local file preview. Added a storefront, a host game loop, and scroll-driven animation. Completed headless checks on Edge, Firefox and WebKit on Windows.

**0.1 — integration.** Validate on physical Safari, integrated and mobile GPUs. Expand touch, error reporting and asset lifetime tests. Keep the entry points small.

**0.2 — asset interoperability.** Extend the static GLB adapter with additional glTF material features, texture handling, worker decoding and progressive loading. Test material fidelity and geometry precision across multiple assets. Maintain load and frame-time baselines.

**0.3 — performance and control.** Measure draw-call pressure before adding instancing, visibility culling, LOD, adaptive resolution and user-defined material hooks. Evaluate normal maps, environment lighting and shadows against reference renders.

**1.0 — stable interface.** Publish compatibility guarantees, migration guidance, a reproducible performance matrix and a versioned asset format. Consider a WebGPU backend if measured gains warrant its maintenance cost.

A single-file demo, integration adapters and any future editor depend on the SDK. The SDK must not import them. The alpha API and packed files can change.
