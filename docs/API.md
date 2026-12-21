# Application integration

For drag, zoom, responsive sizing and model replacement, start with the [interactive viewer](VIEWER.md). For manual drawing, import `createStudio` from `src/index.js` or from a local installation of `hqrender-js`. The renderer only needs a browser canvas and WebGL 2. The [declarations](../src/index.d.ts) list all options. There is no dependency on a component framework or a specific scene graph.

## Model files

Use [loadModel](IO.md) for a URL, a local file, binary data or an existing scene. It returns a scene, world bounds, a suggested camera, warnings and a disposer. For direct decoding, use the [GLB reader](GLB.md), [glTF JSON or OBJ adapters](FORMATS.md) or the [SGL codec](#geometry-compression). Read [image and model output](OUTPUT.md) to capture a frame or export the current pose. The [host examples](../examples/hosts/hosts.js) show how to schedule event-driven, frame-driven and scroll-driven rendering independently.

## Mesh input

A scene is a material dictionary and a flat list of indexed triangle meshes. Here is a complete example with no model file.

```js
import { createStudio } from 'hqrender-js';

const renderer = createStudio(canvas, {
  lighting: { background: 'transparent' },
  camera: { distance: 5 },
  samples: 4
});
const scene = {
  materials: {
    shell: { color: [0.91, 0.38, 0.11], metalness: 0.96, roughness: 0.2 }
  },
  parts: [{
    id: 'face',
    material: 'shell',
    positions: new Float32Array([-1,-1,0, 1,-1,0, 0,1,0]),
    normals: new Float32Array([0,0,1, 0,0,1, 0,0,1]),
    indices: new Uint16Array([0,1,2])
  }]
};
renderer.setScene(scene);
renderer.render();
```

Use a right-handed frame, +Y up. A zero-angle camera looks toward the origin from +Z. Vertices wind counterclockwise as seen from outside. Use normalized normals, and split shared vertices at sharp edges. Positions and normals are flat float32 triples. Indices are unsigned 16- or 32-bit triples. Use a separate part for each material. Reusing the exact same typed arrays shares GPU buffers across parts in one scene.

## Lifecycle

Use one renderer per canvas. Size the canvas using CSS and pass the displayed dimensions to `resize`. The renderer controls its drawing buffer, GL state and resources. It does not share a context with other renderers. Call `render()` after changing parameters. No hidden frame loop runs between calls.

| Call | Effect |
| --- | --- |
| `canvas` | The renderer's HTML canvas. |
| `getSettings()` | Read a snapshot of camera, lighting, quality, logical width and height and device pixel ratio. |
| `getScene()` | Snapshot poses and material parameters. Treat shared typed arrays and sources as read-only. The snapshot does not extend bitmap lifetime. |
| `setScene(scene)` | Validate and replace all geometry. IDs must be nonempty and unique. Retain CPU arrays and texture sources unmodified for context recovery. |
| `setTransform(id, patch)` | Change position, Euler rotation, positive uniform scale or visibility. Only the supplied fields change. |
| `setMaterial(name, patch)` | Update all parts sharing this material. Set `albedo: null` to remove a map. |
| `setCamera(patch)` | Set `target`, `yaw`, `pitch`, `roll`, vertical `fov` in degrees and positive `distance`. Near/far planes are 0.01× and 64× distance. |
| `setLighting(patch)` | Set `exposure`, `rotation` in degrees, `tint`, `key`, `fill`, `rim`, `ambient`, `diffuse`, `specular`, `reflection`, `background`, [HDR environment](ENVIRONMENT.md), `environmentIntensity` or `shadowStrength`. |
| `setQuality(patch)` | Set `samples` (0, 2 or 4), `maxPixels` (default 8,400,000), `occlusion`, `shadowMapSize`, `instancing` and `culling`. MSAA is capped by device support. |
| `resize(width, height, pixelRatio?)` | Set the desired CSS dimensions and scale. Zooming a page or moving between screens may require a new pixel ratio. |
| `render()` | Draw one frame. Return drawing buffer width, height, actual samples, visible triangle count and geometry draw calls. See [batch counters](BATCHES.md) for `culled` and `instancedDraws`. `shadowDraws` counts separate depth draws. The composite pass is excluded. On a background-only redraw, `reused` is true, `draws` is zero and `triangles` describes the retained image. |
| `dispose()` | Release SDK-owned GPU objects and event listeners. Calling twice is safe. Reuse the canvas by creating a new renderer. |

Subscribe to `webglcontextlost` to pause your own loop. The SDK retains geometry and reuploads the current scene after restoration, draws one frame and calls the optional `onRestore` callback. The application disposes its own listeners, bitmaps, observers and animation handles.

## Materials and lighting

[Optional PBR lighting and optics](PBR.md) covers the creation flags, clearcoat, filmic highlights, focused shadows, wet floors and front-lens refraction. The classic paths remain the defaults.

Start with [six material presets](MATERIALS.md#start-with-a-preset) or pass your own parameters. Set [ambient light, diffuse response, highlights and reflections](ENVIRONMENT.md#control-the-light) independently. A material's reflection, diffuse and specular multipliers combine with the global ones. A value of 1 preserves the existing response.

```js
import { materialPreset } from 'hqrender-js';

studio.setLighting({ ambient: 0.7, diffuse: 1.1, reflection: 1.2, specular: 0.9 });
studio.setMaterial('housing', materialPreset('brushedSteel', { roughness: 0.28 }));
studio.setMaterial('grip', { reflection: 0.25, diffuse: 1.15 });
studio.render();
```

A backdrop edit can reuse the offscreen image and its depth. Call `setLighting({ background })` on its own, then `render()`. The renderer composites against the new background, including reflections, glass coverage and contact shading. Camera changes, transforms, replacement geometry, material edits, quality changes and other light changes require a fresh surface draw. A change to the actual drawing buffer dimensions also forces a fresh draw. The SDK still owns its WebGL context. For a static page, prefer drawing on demand to submitting unchanged frames.

Supply linear RGB triples in [0,1], metalness and roughness in [0,1]. Choose one of `plain`, `stripe`, `leather`, `frost`, `glass`, `enamel`, `ink`, `polished`, `gem`, `brushed`, `satin` or `engraved`. The patterned finishes use local coordinates. The examples use millimetre-scale units.

For an optional opaque sRGB base colour map, set `albedo` to a decoded image source and `texcoords` to a Float32Array containing one UV pair per vertex. V=0 samples the first source row. Supply your own CORS-readable images. The [material guide](MATERIALS.md) covers normal, metallic-roughness, occlusion and emissive maps, channel order, color spaces and ownership. Use `doubleSided: true` for open shells. Glass uses a thin reflective approximation. Its parts are sorted by their origin, so intersecting transparent meshes can produce ordering artifacts.

Background options are `'studio'`, `'transparent'` or a constant sRGB triple. Transparent mode produces premultiplied output. The lighting controls are artistic multipliers, not physical units.

## Key shadows

```js
renderer.setQuality({ shadowMapSize: 1024, culling: true, instancing: true });
renderer.setLighting({ shadowStrength: .75, rotation: 20 });
const { draws, shadowDraws, instancedDraws, culled } = renderer.render();
```

Set `shadowMapSize` to 512, 1024, 2048 or 4096 to enable directional shadows. The default 0 disables the extra pass. `shadowStrength` controls how much key light is blocked, between 0 and 1 (default .78). Contact shading uses screen depth independently. The built-in background does not receive shadows. Add an opaque plane to the scene for a floor.

The map covers all visible opaque parts including offscreen casters. Glass does not cast. Moving the camera or changing exposure reuses the map. Changing the model, pose or light direction can rebuild it. Each visible opaque part makes one depth submission on a rebuild. A lower resolution reduces memory and can soften edges. Wide scenes trade fine shadow detail for coverage. For the lab, the three quality levels use 512, 1024 and 2048 when the shadow checkbox is enabled.

## Host animation

```js
// Call from an existing game's update loop. Time is in seconds.
function update(seconds) {
  renderer.setTransform('face', {
    rotation: [0, Math.sin(seconds) * 35, 0],
    position: [0, Math.cos(seconds) * 0.08, 0]
  });
  renderer.render();
}
```

Rotation is applied about the local origin in X, Y, Z order. Store vertex positions relative to the desired pivot. Supply a world-space translation after rotation. The [interactive lab](../examples/lab.js) demonstrates reversible assembly progress and rendering only when state changes.

## Geometry compression

```js
import { encodeScene, decodeScene } from 'hqrender-js/codec';

const packed = await encodeScene(scene);       // Uint8Array
const restored = await decodeScene(packed);   // also accepts ArrayBuffer
renderer.setScene(restored);
renderer.render();
```

Prepack geometry at build time for large scenes. Decode before calling `setScene`. Both methods work independently of WebGL and require native gzip streams. The optional SGL v1 codec stores vertex positions quantized to 16 bits per component and normals to signed 8 bits. Indices and UV bits are preserved. Position error is approximately half a quantization step plus float32 rounding. Meshes with very different spatial extents should use separate position arrays.

The current format bounds payload and decoded attribute data to 128 MiB each and metadata to 4 MiB. These limits are not a cap on total process memory. Externalize textures before encoding and bind them afterwards. The codec carries scene geometry, pose and material parameters. Store animation functions, image assets and application logic separately.
