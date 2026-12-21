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
- UV set 0 as float32 or normalized unsigned 8- or 16-bit pairs. UVs keep the upper-left image origin. Base color images must be PNG or JPEG in buffer views. Decoding uses `createImageBitmap`. Untextured models also work in runtimes without that API.
- Base color, metallic and roughness factors, and double-sided materials. Embedded base color images use the renderer's sRGB sampling.

The importer uses the static pose and its own camera. It reports skipped animations, extra attributes, optional extensions and unsupported shading inputs. Custom samplers use repeat wrapping and linear mip filtering. The glass finish approximates `BLEND` and cannot reproduce exact alpha. Use opaque assets for predictable base color rendering.

## Rejections and limits

The promise rejects for unsupported required extensions, URI resources including data URIs, sparse mesh accessors, skinned or morphed meshes, singular mesh transforms, non-triangle modes, alpha masks, and base color textures requiring another UV set. Invalid byte ranges, index references, hierarchies and image dimensions also reject. The reader checks the data it consumes. It does not validate every optional or unused property.

| Budget | Limit |
| --- | ---: |
| Input file | 128 MiB |
| JSON chunk | 8 MiB |
| Decoded vertex and index buffers | 128 MiB |
| Nodes / instantiated primitives | 65,536 each |
| Distinct base color images | 256 |
| Maximum image width or height | 8,192 pixels |
| Total base color pixels across materials | 16,777,216 |

These limits do not guarantee that a device has enough GPU memory. Keep file sizes appropriate for the target device. To store geometry with the [optional codec](../src/codec.js), separate the material bitmaps first and rebind them after decoding.
