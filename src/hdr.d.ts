/** Equirectangular, 2:1, with +Y at the top and +Z in the centre. */
export interface EnvironmentMap {
  width: number;
  height: number;
  /** Top row first, then left to right. Linear RGB triples without alpha. */
  data: Float32Array;
}
/** Decode a self-contained Radiance RGBE file. No browser context is required. */
export function decodeHDR(input: ArrayBuffer | Uint8Array): EnvironmentMap;
