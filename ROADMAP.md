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

**1.0.0 — stable WebGL 2 API.** The [public entries and SGL 1 format](docs/COMPATIBILITY.md) now have explicit compatibility guarantees. This release adds [lighting controls](docs/ENVIRONMENT.md), six [material presets](docs/MATERIALS.md), optional [device profiles](docs/VIEWER.md#choose-a-device-budget) and GPU reuse for background and lighting changes. The [performance matrix](benchmarks/FRAMES.md) covers the six-viewer startup test, static products, the glass sphere, GPU timers, repeated meshes and a moving game scene.

## Next measurements

1. Test physical Safari, integrated and mobile GPUs. The current matrix includes Windows WebGL 2, browser-engine checks and an isolated software renderer with simulated touch input. Track thermal throttling and peak memory on physical devices.
2. Reduce GPU time for moving cameras. Measure the cost of multisample resolves and contact shading per backend. Keep the image comparison strict on the reference device. Evaluate per-object level of detail as an explicit setting.
3. Evaluate compressed texture inputs, authored tangents and progressive assets on constrained networks. Test extension handling against actual files before committing to a new format.

Single-file demos, integration adapters and any future editor depend on the SDK. The SDK must stay independent of them. Any additional backend will need measurements on target devices and compatibility tests for the published API.
