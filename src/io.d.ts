import type { Scene } from './index.js';
import type { DecodedGLB } from './glb.js';

/** Strings are URLs. File is accepted through Blob. */
export type ModelSource = string | URL | Blob | ArrayBuffer | Uint8Array | Scene;
export type ModelFormat = 'glb' | 'sgl' | 'gltf' | 'obj';
export interface LoadProgress {
  stage: 'read' | 'decode' | 'ready';
  /** Source bytes read, or zero for a Scene. */
  loaded: number;
  total?: number;
}
export interface LoadOptions {
  format?: 'auto' | ModelFormat;
  signal?: AbortSignal;
  onProgress?: (info: LoadProgress) => void;
  /** True requests the bundled module worker. A URL requires that specific worker. */
  worker?: boolean | URL;
  /** Maximum source byte count. Defaults to 128 MiB. */
  maxBytes?: number;
}
export interface LoadedModel extends DecodedGLB {
  format: ModelFormat | 'scene';
}

/** Call dispose() when the renderer no longer uses this model. Input scenes remain caller-owned. */
export function loadModel(source: ModelSource, options?: LoadOptions): Promise<LoadedModel>;
