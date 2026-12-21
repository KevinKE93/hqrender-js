# Self-contained glTF and OBJ

Pass a `File`, `Blob`, `Uint8Array` or `ArrayBuffer` to [`loadModel`](../src/io.d.ts) for automatic format detection. It accepts GLB, SGL, glTF JSON and OBJ. Strings denote URLs. To load pasted text, pass `new TextEncoder().encode(text)` or a `Blob`. Only the source URL supplied by your application can trigger a model download. Both text decoders work offline.

## Load a file and customize a material

```js
import { createViewer } from '@kevinke93/hqrender-js/viewer';

export async function showProduct(canvas, file) {
  const viewer = createViewer(canvas);
  try {
    const model = await viewer.load(file, { worker: true });
    for (const message of model.warnings) console.warn(message);
    for (const [id, label] of Object.entries(model.materialNames)) {
      if (label === 'brass') {
        viewer.setMaterial(id, { color: [.83, .57, .22], metalness: 1, roughness: .24 });
      }
    }
    return viewer;
  } catch (error) {
    viewer.dispose();
    throw error;
  }
}
```

Call `viewer.dispose()` when removing the view. The viewer owns the loaded model. Use material IDs for edits and `textContent` to display file-provided names or part IDs.

## Decode bytes without a viewer

```js
import { decodeGLTF, decodeOBJ } from '@kevinke93/hqrender-js/formats';

export function inspectOBJ(text) {
  const model = decodeOBJ(new TextEncoder().encode(text));
  try {
    return { parts: model.scene.parts.length, bounds: model.bounds, warnings: model.warnings };
  } finally {
    model.dispose();
  }
}

export async function readGLTF(file) {
  return decodeGLTF(new Uint8Array(await file.arrayBuffer()));
}
```

`decodeOBJ` is synchronous. `decodeGLTF` returns a promise, since image decoding can be asynchronous. Both produce the [same result as the GLB reader](GLB.md#result). Direct callers own the result and should call `model.dispose()` after all renderers have released the scene. For background decoding, use `loadModel(file, { worker: true })` or the viewer.

## glTF 2.0 JSON

Use an embedded export of a [glTF 2.0 asset](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html). The loader combines the buffers into one aligned binary chunk, then uses the [GLB reader](GLB.md) for scene transforms, attributes, material maps and validation.

- Each buffer needs a base64 data URI with MIME type `application/octet-stream` or `application/gltf-buffer`. Its decoded length must equal `byteLength`.
- Images may use a base64 `image/png` or `image/jpeg` data URI, or a `bufferView` with that `mimeType`. Referenced textures require `createImageBitmap`.
- An external buffer or image URI fails the import, including unused resources. For a file with sidecars, export a self-contained GLB or embed all buffers and images first.
- Static triangle meshes follow the GLB reader's feature set. The text path temporarily holds JSON, decoded buffers and a packed GLB in memory. GLB avoids the base64 expansion and repacking cost.

## Wavefront OBJ

Use one directive per line in a UTF-8 file. Input positions, winding, units and UV values are preserved. The renderer uses +Y up with a camera looking from +Z.

| Input | Result |
| --- | --- |
| `v`, `vt`, `vn` | XYZ positions, UV coordinates and normalized normals. A single UV component gets V = 0. Extra weights, colors and third UV components generate warnings. |
| `f` | Supports `v`, `v/vt`, `v//vn` and `v/vt/vn`. Use a consistent form per face. Positive indices are one-based. Negative indices count backwards from the data defined so far. |
| Polygons | Supply simple planar faces. Ear clipping supports concave outlines in either winding. Triangulate nonplanar faces, holes or crossing edges before export. Missing normals yield flat shading per face. |
| `o`, `g`, `usemtl` | Start new parts. A UV layout change or a large batch can also split a part. The part ID includes the object and group labels. |
| `mtllib` | Libraries and external textures are skipped. The importer warns, uses neutral materials and preserves `usemtl` names in `materialNames`. Use the viewer example above to assign finishes. |
| Other directives | Smoothing groups, lines, points and free-form surfaces are ignored with warnings. Export explicit vertex normals for smooth shading. |

An OBJ with no faces fails to load. Invalid numeric components, missing indices, zero normals and degenerate faces report their line number.

## Limits

| Budget | glTF JSON | OBJ |
| --- | --- | --- |
| Source | 128 MiB | 32 MiB |
| Geometry | 128 MiB through the GLB reader | 128 MiB counting four bytes per index |
| Structure | 65,536 buffers, 256 images, 8 MiB packed JSON, 128 MiB packed GLB | 65,536 parts, 65,536 characters per line, 256 characters per name, 8,388,608 input components |
| Per-face complexity | Triangles | 3–256 corners, with a cumulative work limit for ear clipping |

Set a lower application limit with `loadModel(file, { maxBytes: 8 * 1024 * 1024 })`. Source byte caps do not bound peak memory usage. For large uploads, preconvert to GLB or an optimized scene and check the target device's memory budget.
