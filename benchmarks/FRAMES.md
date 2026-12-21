# HQRender.js vs Three.js at render time

**HQRender.js 1.0 cuts GPU time by 88% when changing a product backdrop**, from 0.184 to 0.021 ms per frame for our 153,356-triangle lens. During a camera orbit median GPU time fell 6% from alpha.6. The slower batches took longer, with P95 rising from 0.346 to 0.373 ms. [All 134.4 million RGBA pixels matched across 112 frames](fidelity.json) on the same machine.

[Glass sphere and 606K-triangle stress test](SPHERES.md) · [Night Shift racing game](GAME.md) · [Six WebGL viewers at startup](README.md) · [Lens close-ups](QUALITY.md)

## GPU time

| 1600 × 1200 · GPU ms per frame | Orbit | Orbit P95 | Change background | Background P95 |
| --- | ---: | ---: | ---: | ---: |
| HQRender.js 1.0 | 0.173 | 0.373 | 0.021 | 0.038 |
| HQRender.js alpha.6 | 0.184 | 0.346 | 0.184 | 0.410 |
| Three.js 0.188 · direct lights | 0.109 | 0.199 | 0.104 | 0.157 |
| Three.js 0.188 · RoomEnvironment | 0.090 | 0.187 | 0.090 | 0.216 |

A color picker can update just the [background](../docs/API.md#materials-and-lighting). HQRender.js 1.0 composites the retained color and depth, including the glass edges and contact shading. The previous SDK and both Three.js integrations redraw the scene after changing the clear color. A custom Three.js app could also cache a foreground. Camera movement requires fresh geometry, and Three.js won that test.

We bracketed 24 frames with `EXT_disjoint_timer_query_webgl2` on the RX 6900 XT. The one-pixel readback and asynchronous result retrieval happen after ending the query. Each of three fresh browsers ran six warm-ups and 36 measured batches per variant, rotating their order. The harness rejects invalid and disjoint queries. GPU intervals may include idle time between commands. These tests exclude display presentation, including any deferred display-buffer resolve. [Samples in milliseconds](gpu.json) · [Query code](three/gpu.js)

## Frame time including synchronization

| Lens orbit at 1600 × 1200 | Submit, µs | Frame, ms | P95, ms |
| --- | ---: | ---: | ---: |
| HQRender.js 1.0 | 16.7 | 0.229 | 0.250 |
| HQRender.js alpha.6 | 16.7 | 0.238 | 0.283 |
| Three.js 0.188 · direct lights | 54.2 | 0.171 | 0.192 |
| Three.js 0.188 · RoomEnvironment | 54.2 | 0.154 | 0.171 |

The main thread took **69% less time** than the Three.js lights adapter to update the camera and submit the frame. The full orbit took 0.229 ms versus 0.171 ms. These wall-clock measurements include GPU work and the readback. They are independent of the GPU timer series above. [Raw orbit timings at both sizes](orbit.json)

## Water Bottle

**Five texture slots, 4,510 triangles.** Look at the scuffs on the cap, the reflection on the brushed bottle and the cast shadow to the right. The same 512 × 256 HDR panorama creates narrower highlights in HQRender.js and broader ones in Three.js. Both reuse the shadow map while the camera moves.

[![Microsoft Water Bottle in HQRender.js and Three.js with clay, original textures, HDR and cached shadows](screenshots/WaterBottle.png)](screenshots/WaterBottle.png)

| 1200 × 900, ms per frame | Alpha.6 | 1.0 | Three.js | P95, 1.0 / Three.js |
| --- | ---: | ---: | ---: | ---: |
| Clay | 0.133 | 0.125 | 0.083 | 0.217 / 0.133 |
| Original materials | 0.142 | 0.142 | 0.092 | 0.167 / 0.117 |
| Materials + HDR | 0.150 | 0.142 | 0.108 | 0.292 / 0.200 |
| Materials + HDR + shadows | 0.142 | 0.142 | 0.108 | 0.183 / 0.150 |

[Water Bottle](ASSETS.md) by Microsoft, CC0. The bottle uses four 2048² images. Occlusion and metallic-roughness share a texture. HQRender.js computes tangents from derivatives. The file also supplies tangents, so highlights around UV seams may differ.

## Metal-Rough Spheres

**501,776 triangles.** Compare the shift from rough to polished metal across each row. In the last column, the spheres also cast shadows on the ground. The gap between HQRender.js and Three.js in that setup was **0.008 ms** per frame.

[![Metal-Rough Spheres comparing roughness, metallic response, HDR lighting and directional shadows in HQRender.js and Three.js](screenshots/MetalRoughSpheres.png)](screenshots/MetalRoughSpheres.png)

| 1200 × 900, ms per frame | Alpha.6 | 1.0 | Three.js | P95, 1.0 / Three.js |
| --- | ---: | ---: | ---: | ---: |
| Clay | 0.208 | 0.200 | 0.150 | 0.233 / 0.192 |
| Original materials | 0.217 | 0.208 | 0.167 | 0.242 / 0.192 |
| Materials + HDR | 0.208 | 0.200 | 0.167 | 0.225 / 0.200 |
| Materials + HDR + shadows | 0.217 | 0.208 | 0.200 | 0.233 / 0.225 |

[Metal-Rough Spheres](ASSETS.md) by Ed Mackey, © 2017 Analytical Graphics, Inc. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). New renders with a ground plane, camera, changed lighting and material overrides. HQRender.js uses repeat wrapping and linear mip filtering for this sample. The original requests a different sampler. [Source files and licenses](ASSETS.md) · [All measurements](products.json)

## Repeated geometry

**2,304 tiles, one automatic draw.** HQRender.js took 0.150 ms per frame with shared geometry, about 12.7× the throughput of individual Three.js meshes. When you can manage instance transforms yourself, Three.js `InstancedMesh` was the fastest option here.

| 48 × 48 grid at 960 × 960 | Geometry draws | Submit, µs | Frame, ms | P95, ms |
| --- | ---: | ---: | ---: | ---: |
| HQRender.js alpha.6 | 1 | 8.3 | 0.150 | 0.258 |
| HQRender.js 1.0 | 1 | 8.3 | 0.150 | 0.242 |
| Three.js · separate Mesh objects | 2,304 | 1858.3 | 1.908 | 2.108 |
| Three.js · InstancedMesh | 1 | 8.3 | 0.075 | 0.108 |

Each path draws the same 4,608 triangles and follows the same orbit. Three.js meshes share geometry and a material, with matrix auto-update disabled. HQRender.js uses a shared set of typed arrays and a material. It [reuses visible groups](../docs/BATCHES.md) as the camera moves. [Raw grid timings](tiles.json)

## Reproduce

From the repository root with the Git tag `v0.1.0-alpha.6` available, install dependencies and fetch the two pinned Khronos GLBs. Windows uses Edge. Elsewhere install Playwright Chromium or select a browser with `BROWSER_CHANNEL`.

```sh
npm ci
npm ci --prefix benchmarks/three --ignore-scripts
node benchmarks/assets.mjs
npm run compare:frames
# Optional on browsers exposing EXT_disjoint_timer_query_webgl2
npm run compare:gpu
# Glass sphere, speaker and racing scene
npm run compare:scenes
```

- Windows, Edge 159, ANGLE D3D11, Radeon RX 6900 XT, DPR 1 and 4× MSAA. Loading, shader warm-up and image capture are outside the measurements. Runs use one WebGL context per adapter. [Runner](run.mjs) · [Strict image check](fidelity.mjs).
- Submit measures the time spent updating the camera and issuing draw commands, which may include driver stalls. Frame time includes a one-pixel GPU readback at the end of each batch. Both divide elapsed time by the frame count. P95 is the 95th percentile of those batch averages. Timings exclude browser presentation, and should not be converted into display FPS.
- Three fresh processes per workload, rotating workload and adapter order. Per process, the lens uses 64 batches × 24 poses, each public model setting uses 45 × 12, and the grid uses 40 × 12. The tables pool all measured batches. The JSON files contain [submit, frame] samples in milliseconds. Small differences approach the clock resolution.
- Both [public-model adapters](three/products.js) share the input geometry, camera, ground, key direction and light directions. Clay replaces the original material with neutral gray. Material restores the GLB maps. HDR replaces the default ambient and reflection setup with the same linear panorama. Shadows add a cached 2048² directional depth map. Each table row is a complete render. Rounded differences do not isolate a shader's cost.
- The engines retain their own light response, tone mapping and filtering. HQRender.js includes its full-screen contact shading and color pass. Three.js uses ACES and has no matching contact pass in this test. The default HQRender.js studio uses analytic softbox reflections. Results apply to the shown setups. The study measures visual changes and frame cost without a calibrated photograph.
- Fresh results are written to `dist/{orbit,products,tiles}/combined.json` and `dist/fidelity/results.json`. The optional commands add `dist/gpu/results.json`, `dist/{game,spheres}/combined.json` and the speaker image under `benchmarks/screenshots/`. The image checks cover the tested poses and GPU. Browser and GPU changes can affect both pixels and performance.
