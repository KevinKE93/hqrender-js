# Choosing a viewer, rendering engine or CAD tool

The starting asset and the question you need to answer determine which tools are relevant. An animation showing where parts move and an engineering check of a proposed path are separate deliverables.

| Starting point and goal | Tool to evaluate first | Integration work |
| --- | --- | --- |
| A product GLB or typed meshes for a website, interactive configurator or game item | [HQRender.js](VIEWER.md) · [MIT](../LICENSE) | Use the viewer for navigation and captures or run the renderer from your own loop. Author the part poses, timing and UI. |
| A physically based rendering pipeline shared between native applications and a browser | [Google Filament](https://google.github.io/filament/) · [Apache-2.0](https://github.com/google/filament/blob/v1.53.4/LICENSE) | The [Web build](https://github.com/google/filament/blob/v1.53.4/web/filament-js/README.md) has JavaScript bindings and a WebAssembly runtime. Configure the render view, lights, camera controls and asset lifecycle. |
| A STEP assembly requiring a proposed disassembly sequence, interference reports or a numbered technical illustration | [CAD Exploded View Studio](https://github.com/ayoub-elkhader/cad-exploded-view-studio/blob/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/README.md) · [MIT](https://github.com/ayoub-elkhader/cad-exploded-view-studio/blob/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/LICENSE) | Run the local Python and OpenCascade toolchain. Its [verifier](https://github.com/ayoub-elkhader/cad-exploded-view-verifier) provides geometric checks. The browser displays the computed result. |

## What each workflow supports

| Task | HQRender.js | Filament on the web | CAD Exploded View Studio |
| --- | --- | --- | --- |
| Open a model | [Self-contained static GLB](GLB.md), embedded glTF JSON, OBJ, SGL or typed arrays | [glTF asset loader](https://github.com/google/filament/blob/v1.53.4/web/filament-js/filament.d.ts) with resource loading. Try Google's [viewer](https://google.github.io/filament/viewer/). | STEP/STP, supported assembly datasets and sample assemblies. The documented inputs omit GLB. |
| Drag and zoom | Built into `createViewer`, can be disabled | Camera and pointer handlers in our adapter. The official [component](https://github.com/google/filament/blob/v1.53.4/web/filament-js/filament-viewer.js) has its own integration choices. | [Trackball, pan and zoom](https://github.com/ayoub-elkhader/cad-exploded-view-studio/blob/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/studio/web/index.html) built into the application |
| Change appearance | [Named materials and texture maps](MATERIALS.md) | Set shader parameters on material instances, or use authored material variants. Names and types depend on the material. | [Part colors, declared materials or technical gray](https://github.com/ayoub-elkhader/cad-exploded-view-studio/blob/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/studio/web/core.js). The plain STEP importer does not recover material metadata. |
| Export PNG | [Capture API](OUTPUT.md) with temporary resolution, camera and background settings | Capture the WebGL canvas immediately after drawing. Image encoding and download belong to the host. | [Composed PNG](https://github.com/ayoub-elkhader/cad-exploded-view-studio/blob/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/studio/web/app.js) at three times the view dimensions with annotation options. Also supports BOM CSV and self-contained HTML. |
| Explode and reassemble | [Application-defined poses](../examples/lens.js) and `setTransform` | Change entity transforms or play authored animation. The application chooses each path. | The backend computes and checks layouts and can propose an order for straight-line removal. |

## Filament check

The [benchmark adapter](../benchmarks/filament/entry.js) targets [filament 1.53.4](https://github.com/google/filament/blob/v1.53.4/web/filament-js/package.json). The version refers specifically to the tested npm package. The browser loads the adapter, the shipped `filament.js` and `filament.wasm`. The [comparison script](../benchmarks/compare.mjs) counts all three files and keeps the common GLB separate. The adapter uses one directional light and a small generated reflection cubemap. Its lighting, tone mapping and antialiasing differ from the other viewers. Startup time describes this specific integration.

Run the two-viewer check from a repository checkout with the root development dependencies and test browser installed.

```sh
npm ci --prefix benchmarks/filament --ignore-scripts --no-fund --no-audit
node benchmarks/compare.mjs hqrender filament --smoke
```

In a separate Edge check, we read the imported `bezel-barrel` material instance and changed the `baseColorFactor` parameter. We translated that entity by 0.014 m and restored its previous transform. Both operations changed visible pixels. Calling `canvas.toBlob` with `image/png` immediately after the draw produced a PNG. These probes are separate from the timed adapter.

## CAD front-end check

The [studio prototype](https://github.com/ayoub-elkhader/cad-exploded-view-studio/blob/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/README.md) uses a Python backend and a [Three.js r128 front end](https://github.com/ayoub-elkhader/cad-exploded-view-studio/blob/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/studio/web/core.js). We exercised the front end separately in an isolated browser. We passed the same original lens geometry directly to the studio's internal scene format, preserving the 49 draw meshes and 153,356 triangles. The lens example supplies each displacement. These draw meshes include material splits and do not represent 49 independently removable mechanical components.

On an 800 × 600 canvas, dragging changed the camera orientation, the wheel reduced the camera radius and a three-times snapshot decoded to 2400 × 1800. Applying and reversing the translations changed the axial extent from 45.11 to 151.11 and back to 45.11 mm. This test bypassed GLB loading, STEP parsing, path planning and interference verification. It is excluded from the startup comparison.

To reproduce the geometry check, serve a local page with a CSS-sized canvas. Load the studio's vendor Three.js and `core.js` as classic scripts from the [pinned revision](https://github.com/ayoub-elkhader/cad-exploded-view-studio/tree/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/studio/web), then run this module from the HQRender.js repository root.

```js
import { createLens } from './examples/lens.js';

const lens = createLens();
const offsets = lens.pose(1);
const parts = lens.scene.parts.map((p, i) => ({
  id: p.id, ref: i + 1, verts: p.positions, idx: Array.from(p.indices),
  vec: offsets[p.id].position
}));
const studio = StudioCore.create(document.querySelector('canvas'));
studio.setUpAxis('y');
studio.load({ parts });
studio.fit(true, false);
for (const fraction of [0, 1, 0]) {
  studio.setFraction(fraction);
  await new Promise(requestAnimationFrame);
  console.log(studio.exploded());
  if (fraction === 1) {
    const png = studio.snapshot({ scale: 3, title: 'Lens', balloons: true });
    console.log(png.slice(0, 22));
  }
}
```

For actual disassembly work, review the studio's [validation limits](https://github.com/ayoub-elkhader/cad-exploded-view-studio/blob/fcbb2fe1f75f854465e27ecd4df2c0b1546613a2/README.md#limitations). Its documented checks use sampled rigid translations. Joints, fasteners and rotations can invalidate an apparent removal path. Physical serviceability requires separate engineering review.
