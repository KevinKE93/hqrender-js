import type { DecodedGLB } from './glb.js';

/** Static glTF 2.0 JSON with embedded buffers and PNG/JPEG images only. */
export function decodeGLTF(bytes: Uint8Array): Promise<DecodedGLB>;

/** UTF-8 Wavefront OBJ. Material names are kept, external files are never opened. */
export function decodeOBJ(bytes: Uint8Array): DecodedGLB;
