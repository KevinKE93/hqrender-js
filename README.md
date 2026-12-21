# HQRender.js

**High-quality 3D rendering for JavaScript.** Embed an interactive product viewer, animate a game item or layer a transparent 3D scene over a website. The WebGL 2 renderer runs on demand, has no runtime dependencies and includes TypeScript declarations.

[Install](#use-the-sdk) · [Plain HTML and React](docs/VIEWER.md) · [Download the lab](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/hqrender.html) · [WatchLab online](https://watchlab.laoke.ai/) · [中文](README.zh-CN.md) · [Roadmap](ROADMAP.md)

![Interactive lens with studio lighting, metal controls and an assembly slider](docs/lab.png)

**0.1.0-alpha.3** · MIT · ES modules · [Measurements](docs/PERFORMANCE.md)

## Use the SDK

Install the versioned package from GitHub Releases. The package is not published on the npm registry.

```sh
npm install https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/kevinke93-hqrender-js-0.1.0-alpha.3.tgz
```

Give the canvas a CSS size, such as `width:100%; height:420px`. Here `file` is a File from an input. You can also pass a URL like `'/models/product.glb'`.

```js
import { createViewer } from '@kevinke93/hqrender-js/viewer';

const view = createViewer(canvas, { samples: 4 });
const model = await view.load(file);
view.setLighting({ rotation: 28, exposure: 1.1 });
view.setMaterial(model.scene.parts[0].material, { roughness: 0.24 });
const png = await view.capture({ width: 1600, background: 'transparent' });
// Call view.dispose() on unmount.
```

Without a build step, download [hqrender.js](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/hqrender.js) and import `{ createViewer }` from `'./hqrender.js'` on an HTTP(S) page. For background decoding, place [decode.worker.js](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/decode.worker.js) beside it and enable `worker: true`. Start with the [tested HTML example](docs/VIEWER.md#plain-html).

## Choose your level of control

| Goal | Import from `@kevinke93/hqrender-js` | Guide |
| --- | --- | --- |
| Drag, zoom, fit and replace models with automatic cleanup | `/viewer` | [Viewer and React lifecycle](docs/VIEWER.md) |
| Own the canvas, timing, camera and typed geometry | Package root | [Renderer API](docs/API.md) |
| Load a URL, File, Blob, ArrayBuffer, Uint8Array or scene | `/io` | [Progress, cancellation and workers](docs/IO.md) |
| Decode a known format directly | `/glb` or `/formats` | [GLB](docs/GLB.md) · [glTF JSON and OBJ](docs/FORMATS.md) |
| Export PNG, JPEG, WebP, a canvas or RGBA pixels | `/capture` | [Product shots](docs/OUTPUT.md#product-shots) |
| Export the current pose with embedded PNG textures | `/export` | [Static GLB writer](docs/OUTPUT.md#export-the-edited-model) |
| Pack or unpack compact SGL geometry | `/codec` | [Codec and precision](docs/API.md#geometry-compression) |

The renderer supports 12 surface styles, [five material maps](docs/MATERIALS.md), adjustable studio lighting, depth-based contact shading, transparent backgrounds and hardware-dependent MSAA. Set the pixel budget and quality independently of the export size. The core alone is about 9 kB minified and gzipped. The viewer entry including the renderer and loaders is about 23 kB. The worker is optional and measured separately.

### Own the render loop

```js
import { createStudio } from '@kevinke93/hqrender-js';
import { loadModel } from '@kevinke93/hqrender-js/io';

const asset = await loadModel('/assets/item.sgl');
const studio = createStudio(canvas, { camera: asset.camera });
studio.setScene(asset.scene);
const part = asset.scene.parts[0];

// Call from the host's update loop.
function draw(seconds) {
  studio.setTransform(part.id, { rotation: [0, seconds * 30, 0] });
  return studio.render();
}
// At teardown call studio.dispose() and then asset.dispose().
```

## Try the demos

Open [hqrender.html](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/hqrender.html) locally. **Open model** reads a file on the device. Drag to orbit, separate the sample parts, change materials or lighting, and export a 4K image, a square PNG or a 3D file. **View live SDK parameters** shows the calls for the current settings.

| Sample | Technique |
| --- | --- |
| [Lens](examples/lens.js) | Product configurator with an engraved focus ring and eight movable assemblies |
| [D20](examples/die.js) | Game item with individually animated faces |
| [Ribbon](examples/sculpture.js) | Sculptural geometry for a responsive website |
| [WatchLab](https://watchlab.laoke.ai/) | Independently hosted watch experiment that inspired the SDK. Its assets and deployment are separate. |

[Download the integration demos](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/integrations.html) · [Read the host code](examples/hosts/hosts.js)

Change a product finish to trigger one redraw, run a die in a game loop, or control a transparent scene through page scroll. Each canvas suspends work off screen.

![Storefront, game and scroll integration examples](docs/integrations.png)

## Scope of this alpha

- GLB and glTF JSON support self-contained static models. Animation clips are ignored with a warning. OBJ retains material names and skips external MTL libraries. The SDK uses UV0 and approximates blended glass. Skinning and accurate refraction are outside this alpha.
- SGL stores geometry and material parameters with quantized positions and normals. The original lens has 153,356 triangles. Its 5,047,176 bytes of geometry become about 265 kB with metadata. This result depends on the mesh and excludes textures, sound and application code.
- The viewer can load a smaller preview supplied by the application before the full asset. Your app owns hosting, UI and any animation logic. The core adds no automatic input handlers or frame loop.

## Develop

Use Node.js 22 or later. Browser tests use Edge on Windows and Playwright Chromium elsewhere. Set `BROWSER_CHANNEL` for another installed Chromium channel.

```sh
npm ci
npm test
npm run check:types
npm run build:demo
# Install Chromium if your platform needs it.
# npx playwright install chromium
npm run test:browser
npm run test:package
# Optional cross-engine coverage
npx playwright install firefox webkit
npm run test:engines
npm run measure
```

`npm run build:sdk` creates the two browser files in `dist/`. `test:package` also builds them, installs the tarball in a temporary project, checks TypeScript and exercises the examples in a browser. See [the measurement protocol](docs/PERFORMANCE.md) and the [roadmap](ROADMAP.md).

## Authors

**[KevinKE93](https://github.com/KevinKE93)** and **OpenAI Codex** (AI collaborator). See the [MIT license](LICENSE).
