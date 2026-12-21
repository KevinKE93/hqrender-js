import { bitmaps, decodeModel, describeScene } from './model.js';

const formats = ['auto', 'glb', 'sgl', 'gltf', 'obj'];
const aborted = signal => signal.reason ?? new DOMException('Model load aborted', 'AbortError');
function checkAbort(signal) {
  if (signal?.aborted) throw aborted(signal);
}

function identify(bytes) {
  if (bytes[0] === 103 && bytes[1] === 108 && bytes[2] === 84 && bytes[3] === 70) return 'glb';
  if (bytes[0] === 83 && bytes[1] === 71 && bytes[2] === 76) return 'sgl';
  const prefix = new TextDecoder().decode(bytes.subarray(0, 4096)).trimStart();
  if (prefix.startsWith('{')) return 'gltf';
  if (/^(?:#|(?:v|vt|vn|vp|f|o|g|s|mtllib|usemtl)(?:\s|$))/.test(prefix)) return 'obj';
  throw Error('Unknown model format. Expected GLB, SGL, glTF JSON or OBJ');
}

function limit(n, maxBytes) {
  if (n > maxBytes) throw RangeError('Input exceeds maxBytes (' + maxBytes + ')');
}

async function readStream(stream, total, maxBytes, signal, report) {
  if (!stream) throw Error('Missing response body');
  const reader = stream.getReader();
  let cancelled = false;
  const cancel = () => {
    // Preserve the original read error even if the source rejects cleanup.
    if (!cancelled) reader.cancel().catch(() => {});
    cancelled = true;
  };
  signal?.addEventListener('abort', cancel, { once:true });
  let done = false;
  try {
    if (total !== undefined) limit(total, maxBytes);
    report('read', 0, total);
    let bytes = new Uint8Array(0), loaded = 0;
    for (;;) {
      const chunk = await reader.read();
      checkAbort(signal);
      if (chunk.done) break;
      const end = loaded + chunk.value.byteLength;
      limit(end, maxBytes);
      // A server may omit or misstate Content-Length. Bound allocation by
      // actual data received and the caller's budget, even for compressed HTTP.
      if (end > bytes.length) {
        const capacity = Math.min(maxBytes, Math.max(end, bytes.length * 2, Math.min(total ?? 65536, 1048576)));
        const next = new Uint8Array(capacity);
        next.set(bytes);
        bytes = next;
      }
      bytes.set(chunk.value, loaded);
      loaded = end;
      if (total !== undefined && loaded > total) total = undefined;
      report('read', loaded, total);
    }
    done = true;
    return bytes.subarray(0, loaded);
  } finally {
    signal?.removeEventListener('abort', cancel);
    if (!done) cancel();
    reader.releaseLock();
  }
}

async function readSource(source, maxBytes, signal, report) {
  if (typeof source === 'string' || source instanceof URL) {
    if (typeof source === 'string' && !source.trim()) throw Error('Missing model URL');
    const response = await fetch(source, { signal });
    if (!response.ok) {
      response.body?.cancel().catch(() => {});
      throw Error('HTTP ' + response.status + ' while reading model');
    }
    const header = response.headers.get('content-length');
    const total = !response.headers.get('content-encoding') && header && /^\d+$/.test(header)
      ? Number(header) : undefined;
    return readStream(response.body, total, maxBytes, signal, report);
  }
  if (source instanceof Blob) {
    limit(source.size, maxBytes);
    return readStream(source.stream(), source.size, maxBytes, signal, report);
  }
  const bytes = source instanceof ArrayBuffer ? new Uint8Array(source) : source;
  if (!(bytes instanceof Uint8Array)) throw TypeError('Expected URL, Blob, ArrayBuffer, Uint8Array or Scene');
  limit(bytes.byteLength, maxBytes);
  report('read', bytes.byteLength, bytes.byteLength);
  return bytes;
}

// Native image and gzip decoders cannot always be interrupted on this thread.
// Reject promptly and release a late result instead of handing it to the caller.
function onMain(bytes, format, signal) {
  if (!signal) return decodeModel(bytes, format);
  return new Promise((resolve, reject) => {
    const cancel = () => reject(aborted(signal));
    signal.addEventListener('abort', cancel, { once:true });
    decodeModel(bytes, format).then(model => {
      signal.removeEventListener('abort', cancel);
      if (signal.aborted) model.dispose();
      else resolve(model);
    }, error => {
      signal.removeEventListener('abort', cancel);
      reject(error);
    });
  });
}

function inWorker(bytes, format, worker, signal, borrowed) {
  return new Promise((resolve, reject) => {
    let thread, started = false;
    function stop() {
      signal?.removeEventListener('abort', cancel);
      thread?.terminate();
    }
    function cancel() {
      stop();
      reject(aborted(signal));
    }
    function failure(error) {
      stop();
      // Only an unavailable default worker may fall back. Decoding errors
      // and failures of explicitly requested URLs must reach the caller.
      if (!started && worker === true) resolve(null);
      else reject(error);
    }
    try {
      thread = worker === true
        ? new Worker(new URL('./decode.worker.js', import.meta.url), { type:'module' })
        : new Worker(worker, { type:'module' });
    } catch (error) {
      failure(error);
      return;
    }
    signal?.addEventListener('abort', cancel, { once:true });
    thread.onerror = event => {
      event.preventDefault();
      failure(Error(event.message || 'Module worker failed to load'));
    };
    thread.onmessageerror = () => failure(Error('Worker message could not be decoded'));
    thread.onmessage = ({ data }) => {
      try {
        if (data.ready && !started) {
          started = true;
          // Never detach caller-owned bytes or expose a surrounding buffer.
          const input = borrowed ? new Uint8Array(bytes) : bytes;
          thread.postMessage({ format, bytes:input }, [input.buffer]);
          return;
        }
        if (data.error) throw Error(data.error);
        if (!started || !data.model) throw Error('Unexpected worker response');
        const images = bitmaps(data.model.scene);
        const dispose = () => {
          for (const image of images) image.close();
          images.clear();
        };
        stop();
        if (signal?.aborted) dispose();
        else resolve({ ...data.model, dispose });
      } catch (error) {
        failure(error);
      }
    };
  });
}

export async function loadModel(source, options = {}) {
  const { format='auto', maxBytes=128*1024*1024, signal, worker=false, onProgress } = options;
  let stage = 'read', kind = format, model;
  function report(next, loaded, total) {
    stage = next;
    checkAbort(signal);
    onProgress?.({ stage, loaded, total });
    checkAbort(signal);
  }
  try {
    checkAbort(signal);
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw RangeError('maxBytes must be a positive integer');
    if (!formats.includes(format)) throw TypeError('Unsupported format');
    if (typeof worker !== 'boolean' && !(worker instanceof URL)) throw TypeError('worker must be a boolean or URL');
    let size = 0;
    if (Array.isArray(source?.parts)) {
      if (format !== 'auto') throw Error('A Scene cannot specify a file format');
      kind = 'scene';
      report('read', 0, 0);
      report('decode', 0, 0);
      model = describeScene(source, kind);
    } else {
      const bytes = await readSource(source, maxBytes, signal, report);
      size = bytes.length;
      report('decode', size, size);
      if (kind === 'auto') kind = identify(bytes);
      if (worker) model = await inWorker(bytes, kind, worker, signal,
        source instanceof ArrayBuffer || source instanceof Uint8Array);
      if (!model) {
        checkAbort(signal);
        model = await onMain(bytes, kind, signal);
        if (worker) model.warnings.push('Module worker unavailable. Decoded on the calling thread.');
      }
    }
    report('ready', size, size);
    return model;
  } catch (cause) {
    model?.dispose();
    checkAbort(signal);
    throw new Error('Model ' + stage + ' (' + kind + '): ' + (cause?.message || String(cause)), { cause });
  }
}
