# Images, pixels and 3D files

All outputs stay in the application. The SDK returns web objects and byte arrays, leaving downloads, uploads and storage up to the host.

| Need | Call | Result |
| --- | --- | --- |
| Product still or thumbnail | `await view.capture(options)` | PNG, JPEG or WebP `Blob` |
| Composite with a 2D canvas | `captureCanvas(studio, options)` | Detached `HTMLCanvasElement` |
| Pixel processing or tests | `view.pixels(options)` | Top-left-first sRGB RGBA `ImageData` |
| Scene editing or inspection | `studio.getScene()` | Current material, geometry and transform snapshot |
| Exchange a static model | `await encodeGLB(scene, options)` | `{ bytes, warnings }` |
| Compact geometry delivery | `await encodeScene(scene)` | SGL `Uint8Array` with quantized positions and normals |

With [`createViewer`](VIEWER.md), use `view.studio` to access the underlying [renderer](API.md). Finish exporting before replacing or releasing a model that owns images.

## Product shots

```js
const shots = [];
for (const yaw of [0, 45, 90]) {
  shots.push(await view.capture({
    width: 1600, height: 1600, camera: { yaw, pitch: 12 },
    background: 'transparent', samples: 4, occlusion: true
  }));
}
const thumbnail = await view.capture({
  width: 640, type: 'image/jpeg', quality: .86, background: [1, 1, 1]
});
```

Use `captureImage(studio, options)`, `captureCanvas(studio, options)` and `capturePixels(studio, options)` from `hqrender-js/capture` with a manual renderer. These functions synchronously draw and copy the current frame. They restore temporary overrides and redraw the live view before waiting for image encoding. Captures are intended for occasional use. Readback and allocation can stall animation.

- Omit both dimensions for the current drawing buffer. One positive integer dimension in output pixels preserves the logical aspect ratio. Two set an exact output size, changing the horizontal field of view. Adjust `camera.distance` if a narrower crop cuts off the subject.
- An explicit size overrides the live pixel budget. The cap is 16,777,216 pixels total and 16,384 along either axis. Device limits and memory can lower it. Use `samples: 0` or smaller sizes on constrained GPUs. Use CSS to size the live canvas.
- `camera`, `background`, `samples` and `occlusion` affect this shot only. Set `background` to `'studio'`, `'transparent'` or an sRGB triple. Set `type` to `'image/png'` (default), `'image/jpeg'` or `'image/webp'`. JPEG uses white for a transparent backdrop. Lossy `quality` accepts 0 to 1, default 0.92.
- If a browser substitutes another MIME type, the encoder throws `NotSupportedError`. Catch this and choose PNG explicitly. CORS-readable images are required. Keep `Blob` objects as bytes until needed and revoke any temporary object URLs after use.

## Export the edited model

```js
import { encodeGLB } from 'hqrender-js/export';

const scene = view.studio.getScene();
const { bytes, warnings } = await encodeGLB(scene, {
  metersPerUnit: 1, includeHidden: false, textures: 'embed'
});
for (const warning of warnings) console.warn(warning);
const file = new File([bytes], 'product.glb', {type:'model/gltf-binary'});
```

The GLB writer exports the current posed triangles, indexed geometry, normals, UV0, transforms and standard metallic-roughness material data. The source can be a [custom scene](API.md#mesh-input) in Node.js when no textures need embedding. Nodes are named after part IDs and materials after material keys. On [reimport](GLB.md#result), the reader flattens transforms and assigns its own IDs.

| Option | Default | Meaning |
| --- | --- | --- |
| `metersPerUnit` | `1` | Scale local coordinates and translations to metres. Use `0.001` for millimetres. OBJ has no fixed units. |
| `includeHidden` | `false` | Hidden parts are omitted. Set true to export them as visible geometry. |
| `textures` | `'embed'` | Convert the five supported maps to embedded PNGs. Reuse identical image objects. Set `'omit'` to export just geometry and material factors. |

Check the returned warnings. Clearcoat parameters and the screen-space lens settings are omitted from GLB with a warning. SGL preserves them. Procedural finishes and glass use approximate PBR values. Non-unit `reflection`, `diffuse` and `specular` multipliers are reported and omitted from GLB. [SGL 1](COMPATIBILITY.md#sgl-1) retains those controls for the SDK. Emission above one is clamped. Textures without UVs are skipped. PNG conversion requires a canvas, with a limit of 16,777,216 pixels per image. The writer caps the binary chunk at 512 MiB. Peak memory can be higher. Readers, including the SDK's [GLB reader](GLB.md), can impose lower limits. The file contains static meshes. Lighting, camera, shader effects, sound, application logic and animation tracks are outside this format adapter.

## Pack at build time

```js
import { encodeScene } from 'hqrender-js/codec';
const packed = await encodeScene(studio.getScene());
```

SGL is a compact SDK format for geometry, pose and material parameters. The encoder rejects attached maps. Externalize textures and rebind them after loading, or use GLB for a self-contained textured asset. See [precision and size budgets](API.md#geometry-compression) and [measurements](PERFORMANCE.md).
