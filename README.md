# HQRender.js

**High Quality Render for JavaScript.** A compact WebGL 2 SDK for real-time 3D graphics. Light a product, animate a game asset or place a 3D object over a web page. Your application owns the canvas, input, layout and render loop.

[Download the offline lab](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.2/hqrender.html) · [WatchLab online](https://watchlab.laoke.ai/) · [中文](README.zh-CN.md) · [API](docs/API.md) · [Roadmap](ROADMAP.md)

![Interactive lens with studio lighting, metal controls and an assembly slider](docs/lab.png)

**Alpha 0.1.0-alpha.2** · MIT · ES modules with TypeScript declarations · No runtime dependencies

## Try it

Download [hqrender.html](demo/hqrender.html) and open it locally in a WebGL 2 browser. Switch scenes, drag to orbit and use the slider to separate parts. Change a finish, move the light, enable transparency or export a 3840 × 2160 PNG. Expand **View live SDK parameters** for the code corresponding to the current controls.

| Sample | Technique |
| --- | --- |
| [Lens](examples/lens.js) | Product configurator with an engraved focus ring, material variants and eight movable assemblies |
| [D20](examples/die.js) | Game item with individually animated faces |
| [Ribbon](examples/sculpture.js) | Sculptural geometry for a responsive website hero |
| [WatchLab](https://watchlab.laoke.ai/) | The independently hosted watch experiment that inspired HQRender.js. Its assets and deployment are separate from this repository. |

The first three share [one host application](examples/lab.js). The SDK does not load the examples or install UI, gesture handlers or an animation scheduler.

## Use the SDK

Clone this repository. The alpha is distributed through GitHub. Import `src/index.js` directly, or install a local checkout into a bundler project with `npm install ../hqrender-js`. No registry release is required.

This example runs from the repository root on an HTTP development server. The canvas has a CSS size independent of its drawing buffer.

```html
<canvas id="product" style="width:100%;height:420px"></canvas>
<script type="module">
  import { createStudio } from './src/index.js';
  import { createLens } from './examples/lens.js';

  const canvas = document.querySelector('#product');
  const lens = createLens();
  const view = createStudio(canvas, { camera: lens.camera(0), samples: 4 });
  view.setScene(lens.scene);
  view.setMaterial('barrel', { color: [0.04, 0.09, 0.24], roughness: 0.24 });
  view.setLighting({ rotation: 28, exposure: 1.1 });
  view.render();

  const observer = new ResizeObserver(() => {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    view.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio);
    view.render();
  });
  observer.observe(canvas);
  // On unmount, call observer.disconnect() and view.dispose().
</script>
```

For your own models, provide indexed triangle meshes with typed arrays. The [API guide](docs/API.md) covers the data format, dynamic transforms, transparent compositing, textures, and the separate geometry codec.

## What fits today

- Real-time analytic studio reflections, 12 surface styles, optional base colour maps, depth-based contact shading and hardware-dependent MSAA.
- Independent control of camera, light intensity, material finish, pose, pixel budget, background and drawing cadence.
- Optional [geometry codec](src/codec.js) with quantized positions and normals, exact UVs and indices, and native gzip streams.
- An original sample lens with 153,356 triangles. Its geometry buffers take 5,047,176 bytes before packing and about 265 kB after packing. Geometry varies by model. This comparison excludes external textures, sound and animation code.

The alpha targets rigid meshes. It has no built-in GLB loader, skinning, physics, ray tracing or physically accurate refraction. Use it for visual presentation. Validate on the browsers and devices you plan to support.

## Develop

Use Node.js 22 or later. Browser tests use installed Edge on Windows and Playwright Chromium elsewhere. Set `BROWSER_CHANNEL` to select a different installed Chromium channel.

```sh
npm ci
npm test
npm run check:types
npm run build:demo
# Install Playwright Chromium if your platform needs it.
# npx playwright install chromium
npm run test:browser
npm run measure
```

[Measurements](docs/PERFORMANCE.md) describe the workload and what the timing numbers mean. Build tools are development-only. The generated HTML is optional.

## Authors

**[KevinKE93](https://github.com/KevinKE93)** and **OpenAI Codex** (AI collaborator). See [MIT license](LICENSE).
