# Public comparison assets

The two external samples are original, self-contained GLBs from the [Khronos glTF Sample Assets collection](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models). The benchmark cache stays outside the SDK package and version control.

## Credits for images and models

- [Water Bottle](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/WaterBottle/README.md#legal), model and textures by Microsoft, 2017. [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).
- [Metal-Rough Spheres](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/MetalRoughSpheres/README.md#legal), model and textures by Ed Mackey. © 2017 Analytical Graphics, Inc. [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

Comparison images are new renders of these assets. Camera, lights, background, shadows, material overrides and image layout may vary by experiment. The downloaded files are unchanged. Keep the asset credits, source links, license links and change description with redistributed images. The SDK's MIT license applies to its own code. The original [procedural lens](../examples/lens.js) comes from this project.

## Reproduce the inputs

Run from a checkout using Node.js 22 or later. The download script uses only Node built-ins. The first command fetches missing files from the pinned revision. The second verifies the local copies without network access.

```sh
node benchmarks/assets.mjs
node benchmarks/assets.mjs --offline
```

The script checks both size and SHA-256 before saving or reusing a file. If an existing file fails verification, it stops without overwriting it. Inspect that file and move it aside before re-downloading. To prepare an offline machine, copy both verified GLBs to its `dist/assets/` directory and run the offline command.

| File under `dist/assets/` | Bytes | SHA-256 |
| --- | ---: | --- |
| `WaterBottle.glb` | 8,966,700 | `b337e526fd6a162013c2984aeec163f5fbb4f717252724dfc3f3458bd51df94b` |
| `MetalRoughSpheres.glb` | 11,221,356 | `450c05557b0823a10835e32c05caf77a7b175eba94516555c1c9bb084f563f01` |

## What each sample exercises

The counts and world bounds below come from the [HQRender.js GLB reader](../src/glb.js) after flattening node transforms. Bounds are in metres and rounded to six decimal places. Both models use one material.

| Model | Parts | Vertices | Triangles | World minimum | World maximum |
| --- | ---: | ---: | ---: | --- | --- |
| Water Bottle | 1 | 2,549 | 4,510 | (−0.054450, −0.130220, −0.054450) | (0.054450, 0.130220, 0.054450) |
| Metal-Rough Spheres | 5 | 255,914 | 501,776 | (−4.874636, −4.943780, −3.600000) | (4.749892, 4.387976, 0.400000) |

**Water Bottle** uses four 2048 × 2048 PNGs across five slots. The occlusion and metallic-roughness slots share an image. This sample combines a small mesh with substantial texture data, including a normal map and emission. HQRender.js derives tangents in the shader and ignores the supplied `TANGENT` attribute. Shading can differ at UV seams.

**Metal-Rough Spheres** uses two 1024 × 1024 PNGs for base color and metallic-roughness. Inspect how the highlight changes between rows and columns under the same lights. The grid uses texture variation, so forcing a replacement material can remove the test pattern. HQRender.js substitutes repeat wrapping and linear mip filtering for this asset's clamped custom sampler. This can affect the texture borders.
