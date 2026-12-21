# Static GLB import

Use the optional `/glb` module to turn a self-contained [glTF 2.0 binary](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#glb-file-format-specification) into an SDK scene. Your application supplies the bytes. The importer makes no network requests and requires no runtime packages.

## Render a file

Pass an existing canvas and a `File` from a file input to this function. Give the canvas a CSS width and height. The function returns a cleanup callback to use when removing the view.

```js
import { createStudio } from '@kevinke93/hqrender-js';
import { decodeGLB } from '@kevinke93/hqrender-js/glb';

export async function showModel(canvas, file) {
  const model = await decodeGLB(await file.arrayBuffer());
  let renderer;
  try {
    renderer = createStudio(canvas, { camera: model.camera });
    renderer.setScene(model.scene);
    renderer.render();
    for (const warning of model.warnings) console.warn(warning);
  } catch (error) {
    renderer?.dispose();
    model.dispose();
    throw error;
  }
  return () => {
    renderer.dispose();
    model.dispose();
  };
}
```

Keep the model alive while the renderer uses its textures. The renderer may need the source bitmaps to recover from a lost WebGL context. When replacing a scene, dispose of the old model after `renderer.setScene(next.scene)` succeeds.

## Result

`await decodeGLB(bytes)` accepts an `ArrayBuffer` or a `Uint8Array`, including a view into a larger buffer. See [the result type](../src/glb.d.ts).

| Field | Meaning |
| --- | --- |
| `scene` | Flat [SDK scene](API.md#mesh-input) with one part per triangle primitive per node. Part IDs use `node-<node index>/<primitive index>`. Material IDs use `material-<material index>` or `default`. |
| `bounds` | World-space axis-aligned box. `min` and `max` are XYZ triples after applying the node hierarchy. |
| `camera` | Front view from +Z toward the box center, +Y up, 30° vertical field of view. Fits square and landscape viewports. |
| `materialNames` | Display text by material ID, falling back to the ID. Labels can repeat and come from the file. Use `textContent` for display. |
| `warnings` | Distinct messages for approximations and skipped features. |
| `dispose()` | Closes all owned image bitmaps. Repeated calls are safe. A failed import releases any images already decoded. |

For a portrait canvas, increase the front-view camera distance to account for the narrower field of view. Recompute from the original camera on each resize.

```js
const { camera, bounds } = model;
const halfDepth = (bounds.max[2] - bounds.min[2]) / 2;
const aspect = width / height;
renderer.resize(width, height);
renderer.setCamera({
  ...camera,
  distance: halfDepth + (camera.distance - halfDepth) / Math.min(aspect, 1)
});
renderer.render();
```

## Supported subset

- One embedded BIN buffer. The importer selects the declared default scene or the first scene. With no scene list, it uses all root nodes.
- Static triangle lists, with optional 8-, 16- or 32-bit unsigned indices. Positions and normals use float32 triples. Missing normals produce independent triangle corners with flat face normals. Interleaved attributes and byte offsets are supported.
- Node matrices and translation, quaternion rotation and scale. The importer bakes world transforms into geometry, applies inverse-transpose normal transforms and corrects winding for reflections. Further part rotations operate around the world origin.
- UV set 0 as float32 or normalized unsigned 8- or 16-bit pairs. UVs keep the upper-left image origin. Images must be PNG or JPEG in buffer views. Decoding uses `createImageBitmap`. Untextured models also work in runtimes without that API.
- Double-sided materials, the five core glTF texture roles and their factors. [Material controls](MATERIALS.md) can be changed at runtime without re-importing the scene.

| glTF input | SDK material field | Sampling |
| --- | --- | --- |
| `baseColorTexture` × `baseColorFactor` | `albedo` × `color` | sRGB texture converted to linear RGB |
| `metallicRoughnessTexture` | `metallicRoughnessMap` | Linear G × `roughness`, B × `metalness` |
| `normalTexture` | `normalMap`, `normalScale` | Linear RGB, tangent-space XY scaled before normalization |
| `occlusionTexture` | `occlusionMap`, `occlusionStrength` | Linear R, indirect lighting only |
| `emissiveTexture` × `emissiveFactor` | `emissiveMap` × `emissive` | sRGB texture converted to linear RGB, factor defaults to black |

The importer uses glTF's default metallic and roughness factors of 1. It derives the tangent frame from position and UV derivatives. Authored `TANGENT` attributes and additional UV sets are ignored. When a primitive lacks UV0, an assigned base color map is an error. Other maps fall back to material factors, with a warning. Degenerate UVs leave the surface normal unchanged.

The importer uses the static pose and its own camera. It reports skipped animations, extra attributes and optional extensions. Custom samplers use repeat wrapping and linear mip filtering. The glass finish approximates `BLEND` and cannot reproduce exact alpha. Use opaque assets for predictable base color rendering. The studio lighting and tone curve are specific to HQRender.js.

## Rejections and limits

The promise rejects for unsupported required extensions, URI resources including data URIs, sparse mesh accessors, skinned or morphed meshes, singular mesh transforms, non-triangle modes, alpha masks, and textures requesting a UV set other than 0. Invalid byte ranges, index references, hierarchies and image dimensions also reject. The reader checks the data it consumes. It does not validate every optional or unused property.

| Budget | Limit |
| --- | ---: |
| Input file | 128 MiB |
| JSON chunk | 8 MiB |
| Decoded vertex and index buffers | 128 MiB |
| Nodes / instantiated primitives | 65,536 each |
| Distinct images across all texture roles | 256 |
| Maximum image width or height | 8,192 pixels |
| Total texture pixels across materials | 16,777,216 |

Each embedded image is decoded once. The pixel budget counts each upload by material, image source and transfer function. A packed occlusion-roughness-metallic image reused by two slots in one material counts once. Reusing that image in another material or in an sRGB slot counts again. The limit excludes mipmaps, framebuffers and browser overhead.

These limits do not guarantee that a device has enough GPU memory. Keep file sizes appropriate for the target device. To store geometry with the [optional codec](../src/codec.js), separate the material bitmaps first and rebind them after decoding.
