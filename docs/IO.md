# Loading models

`loadModel` reads a file, URL, byte buffer or existing scene without a canvas. Use it with a custom rendering loop, or pass the same sources to `viewer.load()` when the viewer manages scene replacement. See the [TypeScript declarations](../src/io.d.ts).

```js
import { createStudio } from '@kevinke93/hqrender-js';
import { loadModel } from '@kevinke93/hqrender-js/io';

export async function show(canvas, source, signal) {
  const model = await loadModel(source, {
    worker: true,
    signal,
    maxBytes: 32 * 1024 * 1024,
    onProgress({ stage, loaded, total }) {
      if (stage === 'read' && total) console.log(Math.round(100 * loaded / total) + '%');
    }
  });

  let studio;
  try {
    studio = createStudio(canvas, { camera: model.camera });
    studio.setScene(model.scene);
    studio.render();
    for (const message of model.warnings) console.warn(message);
  } catch (error) {
    studio?.dispose();
    model.dispose();
    throw error;
  }
  return () => {
    studio.dispose();
    model.dispose();
  };
}
```

## Choose an input

| Source | How it is read |
| --- | --- |
| URL string or `URL` | One top-level fetch using the runtime's normal URL resolution, origin and credential rules. Use absolute URLs in Node. |
| `File` or `Blob` | Read locally with `stream()`. Pass `input.files[0]` directly. |
| `Uint8Array` or `ArrayBuffer` | Read only the supplied range. Caller-owned buffers remain attached even in worker mode. Keep the bytes unchanged until loading settles. |
| [SDK scene](API.md#mesh-input) | Validate and frame the existing geometry, including part transforms. The original object and textures stay with the caller. No download or worker is needed. |

Only pass trusted application URLs as strings. For inline OBJ or JSON text, use `new Blob([text])` or `new TextEncoder().encode(text)`. To supply custom HTTP headers, fetch in your application and pass the resulting bytes. In that case the application manages request cancellation, download progress and network size limits.

Set `format` to choose a specific decoder. The default `'auto'` inspects binary signatures or the first 4 KiB of text, ignoring the file name. Use an explicit format for text with an unusually long whitespace prefix. Existing scenes accept only `'auto'`.

| Format | Scope |
| --- | --- |
| `'glb'` | [Binary glTF](GLB.md) with an embedded buffer. |
| `'gltf'` | Self-contained glTF 2.0 JSON with embedded resources. External texture and buffer references are rejected. |
| `'obj'` | Text polygon meshes. Material library files are not loaded. |
| `'sgl'` | Packed SDK geometry and material parameters from `encodeScene`. Requires native gzip decompression. |

## Use the result

`LoadedModel` provides `format`, `scene`, `camera`, `bounds`, `materialNames`, `warnings` and `dispose()`. The format is `'scene'` for an existing scene. The front camera looks from +Z and fits square or landscape views. For portrait canvases, use the [portrait adjustment](GLB.md#result) or the viewer's automatic fitting.

The world-space `bounds.min` and `bounds.max` triples include transformed geometry. Existing scenes and SGL include hidden parts so that showing a part does not change the initial fit. Display labels from `materialNames` as plain text. Warnings describe approximations, ignored data and any worker fallback.

Keep a loaded model alive until all renderers using it have released or replaced that scene. Calling `dispose()` closes decoded images, including those transferred from a worker. Repeated calls are safe. A failed load cleans up its own resources. `viewer.load()` manages this lifecycle automatically.

## Monitor or cancel a load

- `onProgress` runs synchronously on the calling thread. Each event has `stage`, `loaded` and an optional `total`. The counts measure source bytes. A direct scene reports zero bytes.
- `read` reports chunks as they arrive. A compressed HTTP response or missing size header can leave `total` unknown. `decode` and `ready` carry the final byte count. The latter means the model is available to the application. GPU upload happens at `setScene()`.
- `maxBytes` defaults to 128 MiB. It must be a positive safe integer. The loader checks the declared and actual source lengths while reading. Decoders apply their own independent limits, including a 32 MiB OBJ text limit. This option does not limit GPU memory or an existing scene.
- Pass an `AbortController` signal. Calling `controller.abort()` cancels the request, reader or active worker and rejects with the signal's reason. A synchronous decoder on the calling thread cannot be interrupted mid-loop. Async native operations may finish later, in which case the loader releases any result.
- Other errors identify the stage and format and expose the underlying exception as `error.cause`. An error thrown by a progress callback also fails the load.

## Choose a decoding thread

| `worker` | Behavior |
| --- | --- |
| `false` or omitted | Decode on the calling thread. |
| `true` | Start a dedicated module worker for this load. If the default worker cannot start, decode on the calling thread and append a warning. Once the worker accepts work, decoder failures propagate. |
| `URL` | Use the specific worker module and reject startup errors. Supply only trusted code from your own deployment. |

The standard ESM distribution resolves `decode.worker.js` relative to `io.js`. Serve the modules with JavaScript MIME types over HTTP(S), preserving their relative paths. If your bundler does not emit workers automatically, bundle the package entry `@kevinke93/hqrender-js/decode.worker.js` as an ES module and pass its deployed URL.

```js
const model = await loadModel(file, {
  worker: new URL('./assets/decode.worker.js', import.meta.url),
  signal: AbortSignal.timeout(30000)
});
```

The worker transfers geometry buffers and image bitmaps back and terminates after each load. Support for textured models requires `createImageBitmap` in the chosen execution context. Some browsers restrict worker startup for local files or embedded pages. Keep `worker: false` for offline single-file bundles without a separately hosted worker.
