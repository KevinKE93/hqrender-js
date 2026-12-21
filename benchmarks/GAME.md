# Night Shift

A moving camera follows a hover racer through a low-poly city at sunset. The [map generator](../examples/arcade.js) builds the vehicles, skyline, road markings, signs and striped sun from indexed triangles. All three paths use these same arrays. There are no textures, remote assets or screen overlays.

| Workload | Cars | Tower rows per side | Total parts | Parts updated per frame | Triangles before culling |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sprint | 9 | 2 | 935 | 90 | 55,696 |
| Rush | 33 | 5 | 1,715 | 330 | 130,264 |

## Frame times

With 33 cars in motion, automatic batching submitted **95 geometry draws instead of 1,489** on the first frame. The resulting 0.797 ms median is 44% lower than the individual Three.js Mesh path. The hand-batched Three.js implementation was fastest at 0.572 ms.

| Load · 1280 × 720 | Renderer | Main-thread ms | Frame ms | P95 ms | First frame draws |
| --- | --- | ---: | ---: | ---: | ---: |
| Sprint | HQRender.js auto | 0.114 | 0.750 | 0.811 | 95 |
| Sprint | Three.js Mesh | 0.756 | 0.811 | 0.872 | 852 |
| Sprint | Three.js InstancedMesh | 0.139 | 0.572 | 0.639 | 95 |
| Rush | HQRender.js auto | 0.178 | 0.797 | 0.856 | 95 |
| Rush | Three.js Mesh | 1.383 | 1.428 | 1.483 | 1,489 |
| Rush | Three.js InstancedMesh | 0.161 | 0.572 | 0.622 | 95 |

[Raw timing and visibility data](game.json) · [GPU timing methodology](FRAMES.md) · [Glass sphere](SPHERES.md)

## Matched cameras

| Cars | HQRender.js | Three.js Mesh | Three.js InstancedMesh |
| --- | --- | --- | --- |
| 9 | ![HQRender.js Sprint](screenshots/sprint-hq.png) | ![Three.js Sprint](screenshots/sprint-mesh.png) | ![Instanced Sprint](screenshots/sprint-instanced.png) |
| 33 | ![HQRender.js Rush](screenshots/game.png) | ![Three.js Rush](screenshots/rush-mesh.png) | ![Instanced Rush](screenshots/rush-instanced.png) |

## Reproduce

From the repository root, install the development and Three.js benchmark dependencies and run the [harness](game.mjs).

```sh
npm ci
npm ci --prefix benchmarks/three
node benchmarks/game.mjs --smoke
node benchmarks/scenes.mjs
```

Windows defaults to headless Edge with ANGLE D3D11. Other platforms default to Playwright Chromium. Set `BROWSER_CHANNEL` to select an installed browser channel. The page runs offline with one WebGL 2 context per renderer. Three fresh processes contribute 90 batches per path and load to `dist/game/combined.json`. Each pass replaces `dist/game/results.json` and the first-frame PNGs in `dist/game/`. The Rush frame from HQRender.js is `game.png`. Its Three.js counterparts are `rush-mesh.png` and `rush-instanced.png`.

## What varies

The [three rendering paths](three/game.js) share a 1280 × 720 buffer, device pixel ratio 1, 4× MSAA, a 51° vertical field of view and a common camera path with yaw, pitch and roll. The fixed 1/60-second steps move the camera at 16 m/s along the road. Each car changes position and heading. The paths share color, roughness, metalness, emission and three world-space light directions.

- **HQRender.js** updates each moving part with `setTransform`. The studio keeps its default contact shading, automatic instancing and per-part frustum culling. A reflection multiplier of 0.16 tones down studio reflections for the night scene.
- **Three.js Mesh** reuses geometry and materials, prepares static local matrices once and updates the moving meshes directly. Three.js culls individual meshes.
- **Three.js InstancedMesh** uses one batch per repeated geometry and material pair. Static matrices upload once. Moving batches use dynamic matrix buffers updated on each frame. Static batches have aggregate bounds. Moving batches stay enabled to avoid stale bounds. This can submit offscreen instances even when individual culling would skip them.

Both Three.js paths use `MeshStandardMaterial`, three directional lights, a hemisphere light and ACES filmic tone mapping. The engines use different shading models, environment lighting and tone mapping. Draw counts refer to scene geometry. The measured render calls also include each engine's other passes.

## Validation and measurement

Before timing, the harness renders both endpoints of the route with culling disabled and checks the submitted triangle total, buffer size and sample count. Each renderer must then reproduce its own unculled image pixel for pixel with culling enabled. Another probe holds the camera still and advances traffic to catch missing object updates. The JSON records the draw counts, submitted triangle counts and changed pixel counts.

Each sample averages 18 frames. The three paths rotate through the run order over three warm-up rounds and 30 measured rounds. `--smoke` uses one warm-up and one measured round for validation only. Poses are computed before timing. Matrix updates, culling, draw submission and rendering are included.

- `submit` measures elapsed time until the last render call returns. Driver backpressure can affect this value.
- `frame` includes one synchronous read of a single pixel at the end of the batch, amortized over 18 frames. The batch can overlap CPU and GPU work.

Both metrics are in milliseconds per frame. The report includes each sample pair, the median and the 95th percentile. These numbers describe a short rendering workload. They exclude display synchronization, user input, asset loading, physics and game logic.
