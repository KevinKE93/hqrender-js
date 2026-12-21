# HQRender.js 1.x compatibility

## Upgrade from 0.1.0-alpha.6

```sh
npm install hqrender-js@1
```

1. Keep your existing `hqrender-js` imports and subpaths. The renderer, viewer, loader and capture calls from alpha.6 remain available. If you deploy browser files directly, update `hqrender.js` and the optional `decode.worker.js` together. Use the same version in both files and invalidate any cached copies.
2. Keep existing meshes and valid SGL 1 files. No repacking is needed. Continue to supply texture images separately for SGL.
3. When interpreting render statistics, use `reused` to identify a background-only draw. It retains the previous triangle count and issues zero new geometry draws. The viewer can opt into [device budgets](VIEWER.md#choose-a-device-budget). Existing apps keep the original quality defaults.
4. Leave the new controls unset for the previous unit multipliers. If you validate settings or material snapshots against an exact list of keys, allow the new fields. Compare representative product shots on the browsers you ship before updating your visual reference images.

The global lighting controls add `ambient`, `diffuse` and `specular` alongside the existing `reflection`. Materials gain `diffuse`, `specular` and `reflection`. These optional multipliers accept finite, nonnegative values and default to `1`. Named presets can supply their own values. The example assumes a CSS-sized canvas and a File from a file input.

```js
import { materialPreset } from 'hqrender-js';
import { createViewer } from 'hqrender-js/viewer';

const view = createViewer(canvas);
const model = await view.load(file);
const id = model.scene.parts[0].material;
view.setLighting({ ambient: 1.1, specular: .9 });
view.setMaterial(id, materialPreset('brushedSteel', { roughness: .28 }));
// Call view.dispose() when the component unmounts.
```

`materialPreset(name, overrides?)` returns a fresh material. The supported names are `gold`, `brushedSteel`, `ceramic`, `leather`, `glass` and `mattePlastic`. A material ID can be shared by several parts. All of them receive the patch. Set an existing texture slot to `null` if you want to remove that map.

## Public surface

The 1.x compatibility commitment covers the documented ES module exports below, their published TypeScript declarations and the documented behavior of the objects they return. Within 1.x, existing calls with valid inputs remain supported. Minor releases can add options, result fields and exports. Removing or renaming a supported entry point or requiring new arguments goes into a new major release.

| Package entry | Public functions or purpose |
| --- | --- |
| `hqrender-js` | [createStudio](API.md), [materialPreset](MATERIALS.md) |
| `hqrender-js/viewer` | [createViewer and viewerProfile](VIEWER.md) |
| `hqrender-js/io` | [loadModel](IO.md) |
| `hqrender-js/glb` | [decodeGLB](GLB.md) |
| `hqrender-js/formats` | [decodeGLTF and decodeOBJ](FORMATS.md) |
| `hqrender-js/hdr` | [decodeHDR](ENVIRONMENT.md) |
| `hqrender-js/codec` | [encodeScene and decodeScene](#sgl-1) |
| `hqrender-js/capture` | [captureCanvas, capturePixels and captureImage](OUTPUT.md) |
| `hqrender-js/export` | [encodeGLB](OUTPUT.md#export-the-edited-model) |
| `hqrender-js/decode.worker.js` | [Optional browser module worker](IO.md#choose-a-decoding-thread) |

Keep the application boundary at these package entries. Internal source paths, the worker message protocol, shader text, benchmark adapters, example UI and any explicitly experimental features may change independently. Code should handle errors and warnings without matching their exact text. Importers may reject malformed files that older versions happened to accept. Only the documented format subsets are covered.

### Asset support

| Input | Supported use in 1.x |
| --- | --- |
| Typed scene | Right-handed +Y-up indexed triangles, linear material colors, per-part position, Euler angles in degrees, positive uniform scale and visibility. |
| [GLB](GLB.md#supported-subset) or [glTF JSON](FORMATS.md#gltf-20-json) | Self-contained static glTF 2.0 meshes, the first UV set and embedded PNG or JPEG maps. The loader uses the static pose and approximates blended glass. Skinning, morph targets and animation playback are outside this support boundary. |
| [OBJ](FORMATS.md#wavefront-obj) | UTF-8 polygon meshes. External MTL and texture files are skipped. Reapply materials using the retained names. |
| [HDR](ENVIRONMENT.md) | Radiance RGBE panoramas or application-supplied linear RGB environment data. |
| [SGL 1](#sgl-1) | Packed geometry and material parameters. Store textures separately. |

For interchange, [GLB output](OUTPUT.md#export-the-edited-model) carries the static pose and standard material values. The writer warns about approximations, including procedural finishes and omission of non-unit per-material light multipliers. Keep these controls in your application data or an SGL scene if they must survive reloading.

### Runtime and ownership

- Rendering needs a browser HTML canvas with WebGL 2. Supply a CSS size and use one renderer per canvas. The viewer uses browser APIs such as ResizeObserver and Pointer Events for automatic sizing and input. Access those APIs after mounting on the client.
- Modules can be imported in Node.js. Geometry processing needs typed arrays and the relevant web APIs. SGL uses native gzip streams. Embedded images require `createImageBitmap`, and encoding texture images requires a canvas. Test browser encoders, requested MSAA levels and texture limits on your target devices.
- Keep application-provided geometry, texture sources and HDR data alive and unmodified while in use. The renderer may need them after context loss. `getScene()` shares arrays and images. Finish exports before releasing their sources. A viewer releases the assets it decoded on replacement or disposal. For standalone `loadModel`, call the model's `dispose()` once no renderer uses its images.
- An SDK upgrade can change shading, sampling and batching. Pixels, draw counts, device limits, timings and encoded file bytes can vary across versions and GPUs. Pin the SDK, browser and GPU when reproducing an exact reference render. See [measurements](PERFORMANCE.md).

## SGL 1

The SGL format version is independent of the npm version. The default 1.x writer produces SGL 1. The 1.x reader accepts valid SGL 1 scenes from alpha.6 within the limits below. Unknown version bytes are rejected. Older clients may ignore newer material controls. Test those clients separately if you need matching appearance in a mixed deployment.

| Field | SGL 1 layout |
| --- | --- |
| File bytes 0–3 | ASCII `SGL` followed by the numeric byte `1` |
| File bytes 4–7 | Unsigned little-endian 32-bit byte length of the uncompressed payload |
| Remaining file | Gzip stream containing the payload |
| Payload | Unsigned little-endian 32-bit metadata byte length, UTF-8 JSON metadata, then contiguous attribute blocks in metadata order |

SGL carries indexed triangle geometry, part IDs, transforms, visibility and material parameters. The codec rejects attached texture images. Keep images, lighting, cameras, animation and application logic in separate assets. Use [GLB export](OUTPUT.md#export-the-edited-model) for a portable static mesh with embedded textures.

- Position components are quantized independently to 16 bits per axis. Maximum error is approximately half the axis range divided by 65,535, plus float32 rounding.
- Normal components in the range −1 to 1 are quantized to signed bytes. Maximum component error is approximately `0.5 / 127`, plus float32 rounding.
- UVs retain their float32 bits. Triangle indices retain their values and original 16-bit or 32-bit width. Repeated references to the same typed array for a given attribute share a decoded array.
- The codec permits up to 65,536 parts, 262,144 attribute blocks, 4 MiB of metadata, 128 MiB of uncompressed payload and 128 MiB of decoded attribute arrays. These are separate limits. The direct reader accepts files up to 129 MiB including the header. The unified loader defaults to a 128 MiB source limit. Its `maxBytes` option does not raise codec limits. Peak memory can exceed the individual budgets.

### Reproduce the compatibility check

From the source tree, run `node --test test/compatibility.test.mjs`. The test imports the public package paths, resolves the worker and opens a [fixed SGL file](../test/fixtures/alpha.6.sgl) generated by the alpha.6 encoder. The direct reader and automatic loader must preserve its transforms, attribute sharing, index widths and precision. The check runs offline without fetching tags, launching a browser or regenerating the fixture.
