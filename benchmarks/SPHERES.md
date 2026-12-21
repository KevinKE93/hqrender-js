# Glass sphere comparison

An original [desktop orrery](../examples/orrery.js) sits under a replaceable sphere. Both adapters draw the same 18 indexed meshes, including the internal parts when the shell is opaque. Start at **Glass**, the middle-resolution reference, and compare one variable at a time.

[![The same desktop orrery in HQRender.js and Three.js with six shell and HDR variations](screenshots/spheres.png)](screenshots/spheres.png)

## Frame times

At 606,212 triangles the median gap was **0.008 ms**, with equal P95 batch times to three decimals. The low-detail glass shell shows a faceted silhouette. The medium shell smooths the edge, while the high-resolution version adds 572,160 triangles for a much smaller visible change at this display size.

| 1200 × 900 · ms per frame | HQRender.js | Three.js | P95 HQ / Three | Main-thread µs HQ / Three |
| --- | ---: | ---: | ---: | ---: |
| Ceramic | 0.192 | 0.142 | 0.233 / 0.167 | 16.7 / 41.7 |
| Gold | 0.217 | 0.150 | 0.325 / 0.200 | 16.7 / 33.3 |
| Glass | 0.200 | 0.175 | 0.233 / 0.200 | 16.7 / 33.3 |
| Glass · Dusk HDR | 0.200 | 0.175 | 0.267 / 0.217 | 16.7 / 33.3 |
| Glass · Low | 0.200 | 0.158 | 0.233 / 0.192 | 16.7 / 33.3 |
| Glass · High | 0.242 | 0.233 | 0.258 / 0.258 | 16.7 / 33.3 |

[Raw samples](spheres.json) · [Lens, texture and shadow timings](FRAMES.md) · [Racing scene](GAME.md)

## Scene settings

| Column | Shell | HDR panorama | Longitude × latitude | Shell triangles | Total triangles |
| --- | --- | --- | ---: | ---: | ---: |
| Ceramic | Glossy ceramic | Gallery | 128 × 64 | 16,128 | 34,052 |
| Gold | Gold | Gallery | 128 × 64 | 16,128 | 34,052 |
| Glass | Transparent | Gallery | 128 × 64 | 16,128 | 34,052 |
| Dusk HDR | Transparent | Dusk | 128 × 64 | 16,128 | 34,052 |
| Glass · Low | Transparent | Gallery | 16 × 8 | 224 | 18,148 |
| Glass · High | Transparent | Gallery | 768 × 384 | 588,288 | 606,212 |

- **Materials.** Compare the broad ceramic shading, the reflected panels on gold and the view of the brass orbits through the glass. Both adapters receive the linear base colors, metalness and roughness from [the same presets](../docs/MATERIALS.md#start-with-a-preset). Transparent surfaces also change blending and depth writes, which affect the cost of drawing the objects behind them.
- **Lighting.** Compare Glass with Dusk HDR. Only the 512 × 256 panorama changes. The three direct lights stay fixed. Dusk recolors the [Gallery](../examples/lighting.js) softboxes and adds a warm horizon. Both renderers use the same linear radiance samples with the axis and row conversions each expects.
- **Geometry.** Compare Glass with Low and High. Look at the curved outline above the outer orbit. The UV sphere skips collapsed triangles at the poles. The other 17,924 triangles stay fixed. All geometry, including the stand and the curved studio background, is generated locally.

## Limits of this comparison

HQRender.js uses its built-in glass finish with view-dependent opacity. Three.js uses `MeshStandardMaterial` with `transparent: true`, `opacity: 0.10` and `depthWrite: false`. Both draw the front surface with alpha blending. The orbits remain visible without optical refraction, absorption or caustics. This test does not measure the cost of physical transmission.

HQRender.js uses its default contact shading, reflection filters and tone mapping. Three.js uses its PMREM environment filtering and ACES filmic tone mapping. Both use the same static floor texture with a painted contact gradient under the stand. Shadow maps are off. The adapters share scene inputs but use different shading equations, so highlight shapes, edge brightness and color can differ. These pictures illustrate those differences without assigning a quality score.

## Reproduce

From the repository root, install the locked dependencies. Use the installed Edge browser on Windows, or install Playwright Chromium on other platforms.

```sh
npm ci
npm ci --prefix benchmarks/three
# Outside Windows, if Playwright Chromium is missing
npx playwright install chromium
node benchmarks/spheres.mjs --smoke
node benchmarks/scenes.mjs
```

The [runner](spheres.mjs) bundles [both adapters](three/spheres.js) and renders in one offline browser page. No model or lighting downloads are needed. Each pass writes `dist/spheres/spheres.png` and `dist/spheres/results.json`. The smoke check verifies rendering and triangle counts with two warm-up batches and three recorded batches. The full experiment pools three fresh browser processes into `dist/spheres/combined.json`. The accompanying racing benchmark runs before or after this study on alternate passes.

- Each renderer has its own WebGL 2 context at 1200 × 900, DPR 1 and 4× MSAA. The PNG shows an unscaled 810 × 900 center crop at yaw 0°. Each timed batch renders 12 equally spaced camera angles from −10° to +10°, pitch 9°, vertical field of view 28°.
- For each case, the full run warms both renderers for six batches, then records 46 batches each. Their order alternates every batch. Geometry creation, uploads, first draws and image capture are outside the timed interval.
- The JSON stores per-frame milliseconds under `measurements[case].current` and `measurements[case].three`. Each raw pair holds submission time and elapsed time through a one-pixel readback, both divided by 12. Submission includes camera work and any driver stalls. Median and P95 summarize batch averages. Browser presentation and display refresh are outside this measurement.
