# How much detail survives at product-page size?

[Full screenshots and versions](README.md) · [All measurements](quality.json) · [Measurement code](quality.mjs) · [Compression test](#how-much-changes-after-geometry-compression)

On this front view, **HQRender.js** shows a vivid violet coating, distinct concentric highlights and comparatively dark aperture blades. At 800 × 600 the fine gold ring breaks up in places. The lettering is close to the higher-resolution render. The larger differences appear around bright, narrow rings. For a catalogue photo with small engraving, render at twice the delivery width and height and reduce once. For an interactive page, start at the actual display size.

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

## How much changes after geometry compression?

This separate check holds the HQRender.js renderer, lighting, camera and pose fixed and changes only the geometry representation. The original lens uses 5,047,176 bytes of typed arrays. The [SGL codec](../docs/API.md#geometry-compression) stores 265,180 bytes including metadata. Position and normal quantization is lossy. The model uses no external textures.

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
