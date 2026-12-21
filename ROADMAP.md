# HQRender.js · Technical plan

HQRender.js is an embeddable JavaScript renderer for interactive products, games and websites. The application controls layout, timing and asset choices. It can opt into a viewer for input and scheduling. HTML export is an optional distribution format.

## Technical decisions

| Area | Choice for the first prototype | Reason |
| --- | --- | --- |
| GPU | WebGL 2, GLSL ES 3.00, indexed geometry, explicit resource ownership | Measure on existing hardware before adding a second backend. |
| API | Browser ES modules with TypeScript declarations, one renderer per canvas | The core draws on demand. The optional viewer groups updates by frame. |
| Look | Analytic studio lighting, configurable materials, five map slots, depth-based contact shading and optional MSAA | Give designers predictable controls for highlights on small surfaces. |
| Delivery | Separate geometry codec, typed arrays, per-axis quantization, gzip via native streams | Keep decompression off the render path and allow build-time packing. |
| Quality | Device pixel ratio and pixel budget, optional transparent output | Let the host choose the trade-off between clarity and frame time. |
| Validation | Node tests, type checking, cross-engine browser checks, consumer builds and measured frame times | Check actual image content as well as API behaviour. |

## Acceptance and releases

**0.1.0-alpha.1 — vertical slice.** Use the same API for two independently authored objects. Load and round-trip geometry, change a material and the camera, animate a part, render over page content and tear down cleanly. Exercise high-DPI resizing and a 3840 × 2160 draw. Report raw and compressed bytes, precision loss, load time and frame-time distribution separately. The first build target is under 30 KiB gzip for the renderer and 4:1 compression on the showcase geometry. These are dataset-specific targets.

**0.1.0-alpha.2 — HQRender.js.** Shipped the new package name, optional static GLB reader and local file preview. Added a storefront, a host game loop, and scroll-driven animation. Completed headless checks on Edge, Firefox and WebKit on Windows.

**0.1.0-alpha.3 — developer integration.** Added an optional [viewer](docs/VIEWER.md), an [input API](docs/IO.md) for GLB, embedded glTF, OBJ, SGL and application meshes, a module worker and a preview-first path. Added [five material maps](docs/MATERIALS.md), still image capture, pixel access and [GLB export](docs/OUTPUT.md). Check the installed package, native ES module and HTML quick start as part of distribution testing.

**0.1.0-alpha.4 — image quality and performance.** Added [HDR environment lighting](docs/ENVIRONMENT.md), [cached key shadows](docs/API.md#key-shadows), filtered procedural detail, [automatic GPU instancing and culling](docs/BATCHES.md) and an optional [interaction budget](docs/VIEWER.md). Added a reproducible [viewer comparison](benchmarks/README.md) and [frame measurements](docs/PERFORMANCE.md). The new public package name is `hqrender-js`. Use the same subpaths under that name.

**0.1.0-alpha.5 — product comparison.** Published matched-camera studio renders, local contrast and orbit timings. A single package README links to the Chinese edition. The renderer is unchanged from alpha.4.

**0.1.0-alpha.6 — frame time and visual parity.** Specialized static GLB shading, reused visible instance groups and reduced redundant GPU work. Added [material, HDR and shadow comparisons](benchmarks/FRAMES.md) on two public assets, CPU submission timings and a strict pixel regression against alpha.5. Further work targets the full-screen contact pass and multisample resolve cost on high-resolution screens.

**0.1 — integration.** Validate on physical Safari, integrated and mobile GPUs. Extend multi-touch, error recovery and asset lifetime coverage. Keep the manual renderer small. Track time to first useful frame, peak memory and frame intervals separately.

**0.2 — asset interoperability.** Evaluate externally supplied file sets and compressed textures. Compare material fidelity, geometry precision and decode times across multiple assets. Measure progressive display with real preview assets and slow networks.

**0.3 — performance and control.** Extend batching to more asset layouts when profiling justifies it. Evaluate LOD, frame-time-driven resolution, authored tangents and material hooks. Compare high-gloss materials and transparent layers against reference renders.

**1.0 — stable interface.** Publish compatibility guarantees, migration guidance, a reproducible performance matrix and a versioned asset format. Consider a WebGPU backend if measured gains warrant its maintenance cost.

A single-file demo, integration adapters and any future editor depend on the SDK. The SDK must not import them. The alpha API and packed files can change.
