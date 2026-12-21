# HQRender.js vs Three.js at render time

**HQRender.js cut lens frame time by 20% over alpha.5.** We compared [100 frames](fidelity.json) at 800 × 600 and 1600 × 1200. All 120 million RGBA pixels matched alpha.5 exactly on this PC.

In the 1600 × 1200 orbit, HQRender.js spent **75% less time submitting each frame** than the Three.js lights example. Three.js finished the full draw sooner. The table separates time on the page's main thread from time including GPU work.

| 153,356-triangle lens | Submit, µs | Frame, ms | P95, ms |
| --- | ---: | ---: | ---: |
| HQRender.js alpha.5 | 16.7 | 0.296 | 0.454 |
| **HQRender.js alpha.6** | **12.5** | **0.238** | **0.296** |
| Three.js 0.188.0 · directional lights + hemisphere | 50.0 | 0.167 | 0.213 |
| Three.js 0.188.0 · RoomEnvironment | 54.2 | 0.154 | 0.196 |

[Matched lens renders](QUALITY.md) · [Raw orbit timings](orbit.json) · [Six viewer startup tests](README.md)

## Water Bottle

**Five texture slots, 4,510 triangles.** Look at the scuffs on the cap, the reflection on the brushed bottle and the cast shadow to the right. The same 512 × 256 HDR panorama creates narrower highlights in HQRender.js and broader ones in Three.js. Both reuse the shadow map while the camera moves.

[![Microsoft Water Bottle in HQRender.js and Three.js with clay, original textures, HDR and cached shadows](screenshots/WaterBottle.png)](screenshots/WaterBottle.png)

| 1200 × 900, ms per frame | Alpha.5 | Alpha.6 | Three.js | P95, alpha.6 / Three.js |
| --- | ---: | ---: | ---: | ---: |
| Clay | 0.142 | **0.125** | 0.083 | 0.167 / 0.108 |
| Original materials | 0.150 | **0.133** | 0.083 | 0.150 / 0.100 |
| Materials + HDR | 0.150 | **0.133** | 0.092 | 0.167 / 0.117 |
| Materials + HDR + shadows | 0.150 | **0.133** | 0.100 | 0.192 / 0.142 |

[Water Bottle](ASSETS.md) by Microsoft, CC0. The bottle uses four 2048² images. Occlusion and metallic-roughness share a texture. HQRender.js computes tangents from derivatives. The file also supplies tangents, so highlights around UV seams may differ.

## Metal-Rough Spheres

**501,776 triangles.** Compare the shift from rough to polished metal across each row. In the last column, the spheres also cast shadows on the ground. The gap between HQRender.js and Three.js in that setup was **0.017 ms** per frame.

[![Metal-Rough Spheres comparing roughness, metallic response, HDR lighting and directional shadows in HQRender.js and Three.js](screenshots/MetalRoughSpheres.png)](screenshots/MetalRoughSpheres.png)

| 1200 × 900, ms per frame | Alpha.5 | Alpha.6 | Three.js | P95, alpha.6 / Three.js |
| --- | ---: | ---: | ---: | ---: |
| Clay | 0.233 | **0.192** | 0.142 | 0.217 / 0.175 |
| Original materials | 0.242 | **0.208** | 0.158 | 0.233 / 0.183 |
| Materials + HDR | 0.233 | **0.200** | 0.158 | 0.225 / 0.183 |
| Materials + HDR + shadows | 0.250 | **0.208** | 0.192 | 0.225 / 0.208 |

[Metal-Rough Spheres](ASSETS.md) by Ed Mackey, © 2017 Analytical Graphics, Inc. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). New renders with a ground plane, camera, changed lighting and material overrides. HQRender.js uses repeat wrapping and linear mip filtering for this sample. The original requests a different sampler. [Source files and licenses](ASSETS.md) · [All measurements](products.json)

## Repeated geometry

**2,304 tiles, one automatic draw.** HQRender.js took 0.242 ms per frame with shared geometry, about 7.8× the throughput of individual Three.js meshes. When you can manage instance transforms yourself, Three.js `InstancedMesh` was the fastest option here.

| 48 × 48 grid at 960 × 960 | Geometry draws | Submit, µs | Frame, ms | P95, ms |
| --- | ---: | ---: | ---: | ---: |
| HQRender.js alpha.5 | 1 | 125.0 | 0.375 | 0.408 |
| **HQRender.js alpha.6** | **1** | **8.3** | **0.242** | **0.275** |
| Three.js · separate Mesh objects | 2,304 | 1,858.3 | 1.892 | 2.000 |
| Three.js · InstancedMesh | 1 | 8.3 | 0.100 | 0.125 |

Each path draws the same 4,608 triangles and follows the same orbit. Three.js meshes share geometry and a material, with matrix auto-update disabled. HQRender.js uses a shared set of typed arrays and a material. It [reuses visible groups](../docs/BATCHES.md) as the camera moves. [Raw grid timings](tiles.json)

## Reproduce

From the repository root with the Git tag `v0.1.0-alpha.5` available, install dependencies and fetch the two pinned Khronos GLBs. Windows uses Edge. Elsewhere install Playwright Chromium or select a browser with `BROWSER_CHANNEL`.

```sh
npm ci
npm ci --prefix benchmarks/three --ignore-scripts
node benchmarks/assets.mjs
npm run compare:frames
```

- Windows, Edge 159, ANGLE D3D11, Radeon RX 6900 XT, DPR 1 and 4× MSAA. Loading, shader warm-up and image capture are outside the measurements. Runs use one WebGL context per adapter. [Runner](run.mjs) · [Strict image check](fidelity.mjs).
- Submit measures the time spent updating the camera and issuing draw commands, which may include driver stalls. Frame time includes a one-pixel GPU readback at the end of each batch. Both divide elapsed time by the frame count. P95 is the 95th percentile of those batch averages. Timings exclude browser presentation, and should not be converted into display FPS.
- Three fresh processes per workload, rotating workload and adapter order. Per process, the lens uses 64 batches × 24 poses, each public model setting uses 45 × 12, and the grid uses 40 × 12. The tables pool all measured batches. The JSON files contain [submit, frame] samples in milliseconds. Small differences approach the clock resolution.
- Both [public-model adapters](three/products.js) share the input geometry, camera, ground, key direction and light directions. Clay replaces the original material with neutral gray. Material restores the GLB maps. HDR replaces the default ambient and reflection setup with the same linear panorama. Shadows add a cached 2048² directional depth map. Each table row is a complete render. Rounded differences do not isolate a shader's cost.
- The engines retain their own light response, tone mapping and filtering. HQRender.js includes its full-screen contact shading and color pass. Three.js uses ACES and has no matching contact pass in this test. The default HQRender.js studio uses analytic softbox reflections. Results apply to the shown setups. The study measures visual changes and frame cost without a calibrated photograph.
- Fresh results are written to `dist/{orbit,products,tiles}/combined.json` and `dist/fidelity/results.json`. The image checks cover the tested poses and GPU. Browser and GPU changes can affect both pixels and performance.
