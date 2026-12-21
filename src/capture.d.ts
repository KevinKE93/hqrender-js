import type { Camera, Lighting, Studio } from './index.js';

export interface CaptureOptions {
  /** Output pixels. A single dimension preserves the logical viewport aspect. */
  width?: number;
  height?: number;
  /** Temporary camera overrides for this shot only. */
  camera?: Partial<Camera>;
  background?: Lighting['background'];
  samples?: 0 | 2 | 4;
  occlusion?: boolean;
}
export interface ImageOptions extends CaptureOptions {
  type?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** Encoder quality in [0,1]. Ignored for PNG. */
  quality?: number;
}
/** Render a detached, origin-clean canvas without retaining a second WebGL context. */
export function captureCanvas(studio: Studio, options?: CaptureOptions): HTMLCanvasElement;
/** Top-left first, unpremultiplied sRGB RGBA bytes. */
export function capturePixels(studio: Studio, options?: CaptureOptions): ImageData;
export function captureImage(studio: Studio, options?: ImageOptions): Promise<Blob>;
