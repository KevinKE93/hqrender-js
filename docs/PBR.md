# Physical lighting and optics

These options are available in the development source tree. Version 1.0.1 keeps the earlier API. Existing calls continue to use classic shading. Choose the lighting models when you create the studio or viewer. Use material and lighting patches for live adjustments.

## Paint under HDR lighting

```js
import { createViewer, viewerProfile } from 'hqrender-js/viewer';
import { decodeHDR } from 'hqrender-js/hdr';

const response = await fetch('/studio.hdr');
if (!response.ok) throw Error('HDR request failed ' + response.status);
const budget = viewerProfile('auto');
const view = createViewer(canvas, {
  ...budget,
  shading: 'cook-torrance',
  ibl: 'ggx',
  lighting: {
    environment: decodeHDR(await response.arrayBuffer()),
    toneMapping: 'filmic',
    reflectionCompression: 0.15
  }
});
const asset = await view.load('/body.glb');
// Use the material key for the part you want to change.
const paint = asset.scene.parts[0].material;
view.setMaterial(paint, { roughness: 0.32, clearcoat: 0.68, clearcoatRoughness: 0.17 });
```

Use the same options with `createStudio`. Supply a scene before calling `setMaterial` and call `render()` after edits. Inspect the active options through `studio.getSettings()`. Release the viewer or studio with `dispose()` on unmount.

| Control | Default | Effect |
| --- | --- | --- |
| `shading` | `'classic'` | `'cook-torrance'` uses GGX direct highlights, Schlick Fresnel and Smith visibility on plain, stripe, frost, brushed and satin materials. Other procedural finishes retain their custom response. |
| `ibl` | `'classic'` | `'ggx'` prefilters an [HDR panorama](ENVIRONMENT.md) by roughness and uses a cosine-weighted diffuse level. The built-in studio uses analytic lighting. |
| `lighting.toneMapping` | `'classic'` | `'filmic'` rolls off bright colors, mixes highlights toward neutral and applies an sRGB transfer. |
| `lighting.reflectionCompression` | `0` | 0–1. Reduce highlights from the specular GGX environment on solid surfaces. Use 0 for uncompressed comparisons. Direct lights and the optical glass path are independent. |
| `material.clearcoat` | `0` | 0–1. Add a dielectric layer on surfaces using Cook–Torrance. |
| `material.clearcoatRoughness` | `0.15` | 0–1. Broaden the top highlight independently of the substrate. |

GGX filtering runs synchronously on the CPU when a new panorama is uploaded or restored. Start with a 512 × 256 or 1024 × 512 image. Keep the decoded object and rotate it with `setLighting({rotation})`. Setting `key`, `fill` and `rim` to zero isolates the panorama. The two model flags are independent, so you can try direct lighting alone.

## Moving shadows and floor reflections

```js
view.setQuality({ shadowMapSize: 512 });
view.setLighting({
  shadowFocus: { center: [0, 0.6, -4.8], radius: 9 },
  groundReflection: { planeY: 0, strength: 0.42, maxDistance: 18 }
});
```

- `shadowFocus` defaults to `null`. Set a world-space center and a positive radius for a light-space box. The renderer filters casters, snaps the projection to shadow texels and fades the edges. Track a nearby subject by updating the center. Objects outside the box can lose shadows. Full-scene framing resumes with `null`. Shadow maps still require a nonzero size.
- `groundReflection` defaults to `null`. Set a horizontal world-space plane, a strength from 0 to 1 (default 0.4), and positive travel distance in scene units (default 20). Zero strength disables tracing. The effect applies to all surfaces matching that plane. It samples visible color and depth with limited steps. Occluded surfaces, offscreen objects, thin geometry and screen edges can have missing or discontinuous reflections.

## Front lens

A lens needs a curved front along local +Z and a flat rear plane. Use the actual local Z of the rear surface in the same units as the mesh. For a separate plano-convex front element, this is usually its minimum vertex Z.

```js
const glass = asset.scene.parts.find(p => asset.scene.materials[p.material].finish === 'glass');
if (glass) {
  let backZ = Infinity;
  for (let i = 2; i < glass.positions.length; i += 3) backZ = Math.min(backZ, glass.positions[i]);
  view.setMaterial(glass.material, {
    refraction: { backZ, ior: 1.52, thicknessScale: 1, transmission: 0.98, reflection: 1, dispersion: 0.02 }
  });
}
```

| Field inside `refraction` | Range | Default |
| --- | --- | --- |
| `backZ` | Finite local coordinate | Required |
| `ior` | 1–3 | 1.52 |
| `thicknessScale` | 0–10 | 1 |
| `transmission` | 0–1 | 0.98 |
| `reflection` | 0–4, scales the lens Fresnel term | 1 |
| `dispersion` | 0–0.2, blue minus red index | 0 |

Supply the complete `refraction` object when updating the lens. Use `null`, an index of 1, or zero thickness to restore alpha glass. The renderer captures opaque color and depth only when an enabled lens is visible. Positive dispersion traces two extra wavelengths. A missed ray uses the original sample. Stacked transparent objects, arbitrary curved rear surfaces and geometry hidden from the camera are outside the approximation.

[SGL](API.md#geometry-compression) preserves these material controls. [GLB export](OUTPUT.md) emits warnings when custom lens or coat data would be lost. The lighting rig and camera are application settings.

## Try and measure

Build the offline studio with `npm run build:demo`. Open `demo/studio.html#arcade` to compare the original, selective reflections, clearcoat with local shadows and a wet road at one playhead position. Auto uses clearcoat on the high profile and selective reflections on lower profiles. The demo uses nine cars. The [benchmark](../benchmarks/PBR.md) uses 33.
