import type { Scene } from './index.js';

/** SGL 1 uses 16-bit positions, signed 8-bit normals, lossless UVs and indices.
 * Bind all texture maps after loading. Requires a native gzip CompressionStream. */
export function encodeScene(scene: Scene): Promise<Uint8Array>;

/** Repeated references to an attribute share one decoded typed array. */
export function decodeScene(bytes: Uint8Array | ArrayBuffer): Promise<Scene>;
