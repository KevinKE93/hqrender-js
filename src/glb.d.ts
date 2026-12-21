import type { Camera, Scene, Vec3 } from './index.js';

export interface DecodedGLB {
  scene: Scene;
  camera: Camera;
  /** Axis-aligned world-space bounds after all node transforms. */
  bounds: { min: Vec3; max: Vec3 };
  /** Untrusted display text keyed by scene material ID. */
  materialNames: Record<string, string>;
  warnings: string[];
  /** Release owned image bitmaps after the renderer no longer uses this scene. */
  dispose(): void;
}

/** Decode a self-contained static glTF 2.0 binary. No network requests. */
export function decodeGLB(bytes: ArrayBuffer | Uint8Array): Promise<DecodedGLB>;
