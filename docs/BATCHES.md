# Drawing repeated geometry

The renderer enables opaque instancing and frustum culling by default. They apply to both `createStudio` and `createViewer`. Each part keeps its ID, material and transform. Moving one item does not require rebuilding the scene.

## Create an instance grid

Reuse the exact typed arrays for positions, normals, UVs (if present) and indices. Keep parts that share a material and geometry next to each other in the scene. This example draws 400 visible tiles in one geometry call.

```js
import { createStudio } from 'hqrender-js';

const studio = createStudio(canvas, {
  camera: { distance: 42, fov: 30 },
  instancing: true,
  culling: true
});
studio.resize(640, 640, 1);

const tile = {
  positions: new Float32Array([-.4,-.4,0, .4,-.4,0, .4,.4,0, -.4,.4,0]),
  normals: new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1]),
  indices: new Uint16Array([0,1,2, 0,2,3]),
  material: 'copper'
};
const parts = Array.from({ length: 400 }, (_, i) => ({
  ...tile,
  id: 'tile-' + i,
  position: [i % 20 - 9.5, Math.floor(i / 20) - 9.5, 0]
}));
studio.setScene({
  parts,
  materials: { copper: { color: [.62, .26, .12], metalness: .95, roughness: .3 } }
});
console.log(studio.render());

studio.setTransform('tile-209', { rotation: [0, 24, 12] });
studio.render();
// Call studio.dispose() when unmounting the canvas.
```

## Measure the scene

| `render()` field | Meaning |
| --- | --- |
| `draws` | Main geometry submissions. Each instanced group counts once. |
| `instancedDraws` | Number of those submissions containing at least two instances. |
| `triangles` | Submitted main-pass triangles, counting each visible instance separately. |
| `culled` | Visible opaque parts skipped because their bounding spheres lie outside the camera frustum. Parts hidden by `visible: false` are excluded. |

The main counts exclude the fullscreen composite and shadow pass. An offscreen part can still cast a shadow. To compare paths, render the same pose and resolution with `studio.setQuality({ instancing: false, culling: false })`, then restore the settings. Measure frame time as well as draw counts. Reducing submissions helps CPU-bound scenes. If shading or fill rate dominates, check the pixel budget, sampling and shadow settings too.

## Behavior and limits

- Consecutive visible opaque parts with a shared material and the same attribute and index arrays share a draw. Equal values copied into distinct arrays remain separate. Glass is individually depth-sorted and excluded from both optimizations.
- The renderer allocates a transform buffer only after it encounters an instanced run. It reuses that buffer, updating the span of changed rows. Camera movement requires no transform upload while the visible instance rows stay unchanged.
- Starting with alpha.6, a fully visible instanced frame can reuse its groups on camera movement. The renderer checks whether the box enclosing all visible opaque sphere centers fits inside the frustum. Partial views fall back to individual sphere tests. Transform changes and reclassification invalidate the cached groups. See the [48 × 48 comparison](../benchmarks/FRAMES.md#repeated-geometry).
- The culler encloses each local position array in a sphere and transforms its center and radius for each part. Rotation, scale, camera roll, aspect ratio and clipping planes are respected. Boundary cases stay in the draw list. Long, thin meshes and unused vertices can make a bound loose.
- Keep geometry arrays immutable for the lifetime of the scene so the cached bounds continue to describe the uploaded vertices. Call `setScene` with replacement geometry when needed. See the [renderer API](API.md) and [measurement protocol](PERFORMANCE.md).
