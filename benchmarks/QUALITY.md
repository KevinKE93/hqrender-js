# Glass, metal and light

[Water Bottle and Metal-Rough Spheres · materials, HDR, shadows and frame times](FRAMES.md) · [Six WebGL viewers](README.md)

**One GLB. One camera. Three lighting setups.** Look at the two light strips reflected in the glass and the fine diamond pattern on the focus ring. HQRender.js produces both with its built-in studio and no HDR file.

![Same 35 mm lens, HQRender.js studio and Three.js with two directional lights and a hemisphere light](screenshots/lens-pair.png)

## Glass above, metal below

![Pixel-for-pixel crops of HQRender.js studio lighting, Three.js with direct lighting and Three.js with RoomEnvironment](screenshots/lens-details.png)

| Setup | Glass contrast | Knurl contrast | Orbit time per frame |
| --- | ---: | ---: | ---: |
| HQRender.js · built-in studio | **61.1** | 94.9 | 0.238 ms |
| Three.js · two directional lights + hemisphere | 4.7 | 25.9 | 0.167 ms |
| Three.js · RoomEnvironment + ACES | 11.3 | **110.5** | **0.154 ms** |

The studio gave the glass the strongest reflection. Three.js with RoomEnvironment brought out the most contrast in the metal and rendered the orbit fastest. The knurl is geometry in the same file. Contrast measures light and dark separation in these patches. Physical accuracy would require a calibrated photograph.

[Six-viewer benchmark](README.md) · [Orbit samples](orbit.json) · [Render code](three/orbit.js) · [Measurement code](orbit.mjs)

<details>
<summary>Camera, lighting, sample regions and timing</summary>

All three renders use the same 5,082,628-byte GLB, 153,356 triangles, 1600 × 1200 canvas, 4× MSAA, dark background and 27° vertical field of view. Yaw is 34°, pitch 16°. The two headline crops use identical coordinates. No color correction or sharpening. HQRender.js uses analytic reflections, contact shading and an approximate glass shader. Three.js 0.188.0 uses GLTFLoader and the GLB materials. Its third setup adds a PMREM room with ACES filmic tone mapping at exposure 1.25. These lighting and shading choices differ by design.

Contrast is the 95th minus 5th percentile of 8-bit display luma (0.2126 R + 0.7152 G + 0.0722 B). Coordinates in the full render start at the top left. Glass covers (650, 595), 100 × 85 pixels. The knurled ring covers (1148, 570), 56 × 100 pixels. The two regions are specific to this camera.

Run `npm ci`, `npm ci --prefix benchmarks/three --ignore-scripts` and `node benchmarks/orbit.mjs`. Each process records 64 batches of 24 camera poses after eight warm-up batches, rotating the order. We pool three fresh processes using [the frame suite](FRAMES.md#reproduce). A one-pixel GPU readback ends each batch. The table gives the median batch time divided by 24, excluding loading and presentation. Windows, Edge 159, Radeon RX 6900 XT. Results and uncropped images go to `dist/orbit/`.

</details>

## Fine edges and compression

The [100-frame regression](fidelity.json) compares alpha.6 with alpha.5 at two resolutions. The 120 million RGBA pixels matched exactly on the test PC.

Rendering at 1600 × 1200 for an 800 × 600 product photo cut mean edge error from **5.44 to 1.98** against our 3200 × 2400 reference. Left to right, native, 2× and 4×.

![Focus ring details across three resolutions](screenshots/hqrender-detail.png)

## How much changes after geometry compression?

The lens geometry shrank **19×**, from 5,047,176 to 265,180 bytes. Across four poses, **0.22–0.45%** of foreground pixels changed by more than 8 out of 255 in any RGBA channel. The worst single-channel change was 76. SGL quantizes positions and normals. Textures are separate.

<details>
<summary>Edge measurements and crops for all six viewers</summary>

## Edges and engraving

Each viewer renders the same GLB at **800 × 600**, **1600 × 1200** and **3200 × 2400**. We average the two larger images down to 800 × 600. Each row uses its **own** 3200 × 2400 render as a reference. A smaller error means the detail changes less as resolution increases for that setup. The reference can itself contain artifacts.

| Viewer | Strong edge pixels | Edge error at 1× | Edge error at 2× | Inscription band at 1× | Inscription band at 2× |
| --- | ---: | ---: | ---: | ---: | ---: |
| HQRender.js | 41,134 | 5.440 | 1.984 | 6.009 | 2.150 |
| Three.js | 21,545 | 4.145 | 1.506 | 6.656 | 2.347 |
| Babylon.js | 14,606 | 4.227 | 1.509 | 6.742 | 2.396 |
| Google model-viewer | 36,843 | 4.678 | 1.672 | 5.913 | 2.085 |
| Threepipe | 30,086 | 11.205 | 3.679 | 14.954 | 5.187 |
| Google Filament Web | 18,395 | 10.464 | 3.609 | 19.771 | 6.384 |

The HQRender.js example has almost twice as many high-contrast edge pixels as the Three.js example. Three.js has lower average edge error here. Google model-viewer and HQRender.js are close on the inscriptions. Lighting, contrast, framing, shader choices and the number of qualifying pixels differ. Even a blurred image could have low error when compared with a similarly blurred reference. Use the crops alongside the numbers.

**How to read the images** — left to right, native output, 2× reduced, 4× reduced. Each column shows the upper inscription above the coating and rings. Pixels are doubled with nearest-neighbour sampling for inspection. Open any sheet at full size.

### HQRender.js

[![HQRender.js lettering and rings, native, 2x and 4x](screenshots/hqrender-detail.png)](screenshots/hqrender-detail.png)

### Three.js

[![Three.js lettering and rings, native, 2x and 4x](screenshots/three-detail.png)](screenshots/three-detail.png)

### Babylon.js

[![Babylon.js lettering and rings, native, 2x and 4x](screenshots/babylon-detail.png)](screenshots/babylon-detail.png)

### Google model-viewer

[![Google model-viewer lettering and rings, native, 2x and 4x](screenshots/model-viewer-detail.png)](screenshots/model-viewer-detail.png)

### Threepipe

[![Threepipe lettering and rings, native, 2x and 4x](screenshots/threepipe-detail.png)](screenshots/threepipe-detail.png)

### Google Filament Web

[![Google Filament Web lettering and rings, native, 2x and 4x](screenshots/filament-detail.png)](screenshots/filament-detail.png)

## Glass, reflections and dark tones

The central 145-pixel radius contains the aperture and lens glass. These are native 8-bit display values across 66,076 pixels. P01, median and P99 describe the dark, middle and bright parts of the image. Near-white means all three channels are at least 250. Near-black means all three are at most 5.

| Viewer | P01 | Median | P99 | Near-white pixels | Near-black pixels | What is visible in this setup |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| HQRender.js | 15.2 | 51.2 | 130.9 | 0 | 0 | Bright violet bands, deep central reflection, subtle blade edges |
| Three.js | 35.8 | 72.1 | 99.1 | 0 | 0 | Point highlights and brighter blades, subdued coating |
| Babylon.js | 34.5 | 56.0 | 104.8 | 157 | 0 | Small bright spots, legible blade shapes, dark bezel |
| Google model-viewer | 30.6 | 53.8 | 156.3 | 0 | 0 | Bright upper rim, reflected square, strong change in blade brightness |
| Threepipe | 59.7 | 89.1 | 196.4 | 0 | 0 | Lightest midtones, bright rectangular reflections, stepping on fine diagonals |
| Google Filament Web | 39.4 | 55.6 | 76.3 | 0 | 0 | Dark bezel and subtle aperture contrast, diffuse highlight |

A bright reflection can be intentional. These statistics describe the light distribution in each example. Judging material accuracy would require a calibrated reference, matching lights and cameras, and matched color management. This study does not establish physical accuracy, temporal stability during motion or a universal quality ranking.

</details>

<details>
<summary>Compression results by pose and reproduction steps</summary>

| View | Foreground pixels | Mean error per channel | P99 worst channel | Pixels with any error > 8 | Maximum error |
| --- | ---: | ---: | ---: | ---: | ---: |
| front | 679,008 | 0.1402 | 3 | 0.241% | 76 |
| oblique | 714,452 | 0.2271 | 4 | 0.313% | 75 |
| rear | 686,778 | 0.1730 | 5 | 0.451% | 64 |
| exploded | 346,045 | 0.1748 | 3 | 0.223% | 64 |

We compare two 1600 × 1200 WebGL readbacks using 4× MSAA and transparent backgrounds. A pixel is included when either frame has nonzero alpha. We compare premultiplied RGBA bytes, taking the absolute difference per channel. For P99 and the threshold count we use the largest difference in each pixel. Most pixels are close, but the worst individual channel differs by 76 out of 255. Inspect thin features and silhouettes on your own assets before shipping compressed geometry.

## Reproduce

Follow the [dependency setup](README.md#reproduce) and run the following command from the repository root.

```sh
npm run compare -- --quality
```

The harness saves the full renders, inspection sheets and JSON to `dist/quality/`. It starts a fresh browser context at DPR 1 for each capture, checks the canvas dimensions and waits 650 ms after the two startup frame callbacks. Each native PNG in this run matched the [timing study](README.md) screenshot byte for byte. Neither quality capture nor image analysis contributes to the startup timings.

- The source is the 153,356-triangle, 5,082,628-byte lens GLB. Each integration keeps its original lighting and camera. The test uses the same Windows, Edge 159 and Radeon RX 6900 XT setup as the timing study.
- We box-average 2 × 2 or 4 × 4 blocks of displayed sRGB bytes per channel, round to 8 bits, then compute luma using `0.2126 R + 0.7152 G + 0.0722 B`. The tables report mean absolute luma error out of 255. This display-space comparison uses no HDR scene data.
- We test the central disc of radius 240 pixels. A strong edge has a luma range of at least 32 in a 3 × 3 window of the reduced 4× reference. The inscription band retains edge pixels with radius 198–236 and vertical distance from the centre of at least 155. It includes nearby rim detail. The crops start at (234, 64) and (385, 128), both 160 × 80.
- A 2× frame requires four times as many source pixels. A 4× frame requires sixteen times as many. Use the higher settings for selected stills when GPU memory and latency allow. The comparison covers a single static lens. CAD Exploded View Studio has a [separate workflow test](../docs/TOOLS.md).

</details>
