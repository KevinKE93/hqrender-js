import type { Scene } from './index.js';

export interface GLBExportOptions {
  /** Include parts hidden in the renderer. They become visible in the GLB. */
  includeHidden?: boolean;
  /** Convert supported image sources to PNG. Explicit omission reports a warning. */
  textures?: 'embed' | 'omit';
  /** Multiply local positions and translations by this scale to obtain metres. */
  metersPerUnit?: number;
}
export interface GLBExport {
  bytes: Uint8Array<ArrayBuffer>;
  warnings: string[];
}
/** Export static mesh instances and their current poses as a glTF 2.0 binary. */
export function encodeGLB(scene: Scene, options?: GLBExportOptions): Promise<GLBExport>;
