# HDR environment lighting

Use a 2:1 panoramic image to light shiny products and matte surfaces. The supplied panorama replaces the studio reflections and ambient fill. The key, fill and rim lights remain independent. The [background](API.md#materials-and-lighting) can still be transparent, a solid color or the built-in gradient.

## Load a Radiance panorama

```js
import { createViewer } from 'hqrender-js/viewer';
import { decodeHDR } from 'hqrender-js/hdr';

const response = await fetch('/lighting/showroom.hdr');
if (!response.ok) throw Error('HDR download failed (' + response.status + ')');
const environment = decodeHDR(await response.arrayBuffer());
const view = createViewer(canvas, {
  lighting: { environment, environmentIntensity: 0.8, rotation: 25 }
});
await view.load('/models/product.glb');
```

The decoder works in a browser, module worker or Node.js. Give the canvas CSS dimensions and dispose of the viewer on unmount. [Manual renderers](API.md) accept the same lighting settings. The native browser module exports both functions.

### Control the light

```js
view.setLighting({ rotation: 90, environmentIntensity: 1.25 });
view.setLighting({ key: 0, fill: 0, rim: 0 }); // isolate the environment
view.setLighting({ environment: null });       // restore studio reflections
```

| Option | Behavior |
| --- | --- |
| `environment` | Supply a decoded panorama or a new `EnvironmentMap` object. The default `null` uses the built-in studio lighting. |
| `environmentIntensity` | Nonnegative linear multiplier for the panorama. Defaults to 1. Use 0 to suppress environmental light. |
| `rotation` | Rotate the lighting rig around +Y in degrees. At 0°, a front-facing mirror at the center of the view samples the panorama center. At 90°, it samples three quarters across. |
| `reflection` | Adjust specular reflections independently of the diffuse contribution. |
| `exposure` | Adjust overall brightness, including direct lights and emission. |

## Generate a map from code

The input has `width`, `height` and a `Float32Array` named `data`. Each pixel contains three nonnegative finite linear RGB values, ordered from left to right and top to bottom. The +Y pole is at the top, +Z at the center and +X at u = 0.75. Longitudes wrap at the left and right edges.

```js
const width = 512, height = width / 2;
const data = new Float32Array(width * height * 3);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width, v = (y + 0.5) / height;
    const light = Math.abs(u - 0.4) < 0.06 && Math.abs(v - 0.4) < 0.18;
    const i = 3 * (y * width + x);
    data[i] = light ? 6 : 0.1;
    data[i + 1] = light ? 5 : 0.13;
    data[i + 2] = light ? 4 : 0.2;
  }
}
view.setLighting({ environment: { width, height, data } });
```

## Precision, ownership and cost

- `decodeHDR` accepts an `ArrayBuffer` or `Uint8Array` with a Radiance `#?RADIANCE` or `#?RGBE` signature and `FORMAT=32-bit_rle_rgbe`. Flat and modern channel-RLE scanlines in either axis order are supported. Legacy repeat markers, XYZE and OpenEXR are outside this reader. The decoder uses the stored RGBE values directly and skips exposure and color metadata.
- The decoder caps source files at 64 MiB and headers at 64 KiB. Both imported and generated panoramas must be 2:1, at most 4096 × 2048 and within the device texture limit. A 1024 × 512 float RGB source occupies 6 MiB. The renderer also allocates a GPU texture and temporary mip data during upload.
- Keep the map and its data unmodified for context recovery. Pass a new map object to replace it. Rotation and intensity changes reuse the texture. Switching to `null` or disposing releases the GPU texture. The application owns the input array.
- Upload builds a roughness mip chain in linear light. The filter weights latitudes by solid angle and uses a cosine-weighted hemisphere average at the coarsest level. This approximates broad reflections and diffuse illumination. The GPU samples a half-float texture with a per-channel ceiling of 65,504. The original float array is preserved.
- Decoding and the first texture upload are synchronous. Start with a 512 × 256 or 1024 × 512 source and reuse it across model changes. Use a larger panorama when a close-up of polished metal needs more detail.
