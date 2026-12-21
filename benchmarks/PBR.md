# Lighting comparison

## Development snapshot

Median GPU milliseconds per frame on a Radeon RX 6900 XT with Windows, D3D11, Edge 159 and 4× MSAA. Parentheses show the p95 of the batch means. Each row uses the same camera path within the scene. Feature sets and rendering passes differ.

| Scene | 1.0.1 classic | Original patch | Development | Three.js r188 |
| --- | ---: | ---: | ---: | ---: |
| 33 cars, direct light | 0.723 (0.764) | 0.902 (0.945) | 0.791 (0.831) | 0.510 (0.563) |
| Cylinder, sphere and cone, PBR | 0.272 (0.289) | 0.531 (0.547) | 0.328 (0.347) | 0.350 (0.357) |
| Lens with transmission | 0.275 (0.297) | 0.495 (0.512) | 0.422 (0.434) | 0.587 (0.610) |

The 1.0.1 column uses the original lighting and alpha glass. Three.js led in the instanced race. Selective car reflections took 0.719 ms in the development version. Adding clearcoat, filmic lighting and focused shadows took the total to 0.992 ms, with wet roads at 1.037 ms. Median paint saturation across 13 poses fell from 81.8% to 65.6% with selective reflections and 60.5% with clearcoat. The lens comparison includes a transmission pass in Three.js and an opaque buffer copy in HQRender.

Over 1,903 sampled directions, mean group-relative HDR filtering error fell from 16.56% to 2.24%. 38 of 42 groups improved. Two intermediate levels each in the courtyard and soft studio had slightly higher error. The CPU filtering median fell from 230.9 to 49.0 ms. The metric evaluates only the environment filter.

The trade-off is delivery size. `npm run measure` reports 22,146 bytes gzip for the core and 36,392 bytes for the viewer, up from 15,193 and 29,365 bytes for the 1.0.1 source. With the new features disabled, 112 reference frames matched 1.0.1 across 134.4 million pixels on this machine.

## Run locally

Run `npm ci` in this project and `npm ci --prefix benchmarks/three` to get the locked tools and Three.js. On Windows the runner uses headless Edge and D3D11. On other systems install Playwright Chromium. Hardware timing requires WebGL 2 and `EXT_disjoint_timer_query_webgl2`. The still-image smoke run skips timer queries.

```sh
npm run compare:lighting -- --smoke
npm run compare:lighting
```

The default run compares the working tree with Three.js. Output goes to `dist/lighting/results.json` and PNG files in the same directory. Use `--case race`, `--case shapes` or `--case lens` to write a separate case JSON. Smoke runs use `dist/lighting-smoke`.

## Reproduce the comparison with earlier sources

The optional arguments below point to local, trusted SDK sources. The reference checkout is `v1.0.1`. The original experiment is a separate checkout of `d744595` with the proposed PBR changes applied. The old commit on its own contains the original documentation changes. The patch and the HDR data are separate inputs and are excluded from this package.

```sh
npm run compare:lighting -- --stable path/to/v1.0.1 --patch path/to/patched-tree --hdr path/to/studio_small_08_1k.hdr
node benchmarks/ggx-reference.mjs path/to/patched-tree
```

The lens uses the procedural Gallery panorama if `--hdr` is omitted. The CPU reference runner expects the six 1024 × 512 Radiance files named in its `names` list at the root of the patched tree.

## Measurement

The test draws the same 18 poses for each timed batch. Each of three browser launches warms up four batches, then measures 24 per mode, rotating the order. GPU time is the duration of the WebGL timer query divided by 18. Elapsed time includes a synchronous readback. The runner rejects disjoint samples and invalid draws. Per-mode medians and p95 values summarize 72 batch means. Setup, shader compilation, HDR filtering, screenshots, and display presentation are outside the GPU measurements. Results vary by driver and hardware.

- **Race** uses 33 cars, the same camera and traffic path, 1280 × 720 and four samples. `patch` and `direct` enable Cook–Torrance with no HDR. `fast` changes car and window reflections. `coated` adds a filmic curve, adjusts fill and rim lighting and replaces car shadow plates with a 512² moving shadow map. `wet` adds a road material change and screen-space reflections. Three.js uses InstancedMesh with standard materials, hemisphere fill, ACES and the original shadow plates. Changes in those presets include artistic choices.
- **Paint** is measured outside the timed path. Two emissive overrides identify fully covered pixels of the lead body at frames 0 through 168 in increments of 14. The same mask is applied to all renderers at each pose. Report mean HSV saturation, red-channel clipping and the 5th and 95th percentiles of display luma. These characterize color and contrast.
- **Shapes** share geometry, linear material inputs, Gallery HDR and three light positions. A moving camera views 44,580 triangles at 1600 × 900, 4× MSAA with cached 2048² key shadows. The timed material set is matte blue, polished gold and porcelain. The other sets are visual comparisons. Three.js uses MeshPhysicalMaterial, PMREM, PCF and ACES. The two renderers differ in filtering, shadow fitting and tone response.
- **Lens** uses a single decoded GLB at 1200 × 900 and 4× MSAA. Both renderers use the same panoramic source, three light directions and camera path. `opaque` is a PBR control with the earlier alpha glass. `pbr` adds two-interface front lens refraction, `dispersion` adds a 0.05 IOR spread. Three.js uses standard materials and a transmitting MeshPhysicalMaterial with a constant center thickness. The SDK uses spatially varying thickness, opaque depth and a planar exit. Both use 1.52 IOR and 0.98 transmission. The SDK's GGX highlight compression is 0.8. The shader models and work differ.
- **Environment filtering** compares float mip data before GPU upload against numerical integration over the original spherical image. Sample each of seven mip levels on a fixed angular grid and around the brightest red texel. Report the arithmetic mean over 42 groups of `sqrt(sum(error²) / sum(reference²))`. The last level uses the cosine kernel. Use one warm-up and four alternating CPU runs per image and method. Timing includes input validation and mip construction, excluding image decoding and GPU transfer.

When supplied, the stable source must reproduce the candidate's classic first frame pixel for pixel. Comparing `patch` with the candidate also measures differences in their underlying SDK versions. For feature-specific checks, run `npm run test:engines` to toggle the lighting, glass and shadow controls independently.
