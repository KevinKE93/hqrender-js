import type { Camera, Lighting, Material, Options, Quality, Stats, Studio, Transform } from './index.js';
import type { LoadedModel, LoadOptions, ModelSource } from './io.js';
import type { CaptureOptions, ImageOptions } from './capture.js';

export interface Controls {
  /** Degrees per CSS pixel. */
  rotateSpeed?: number;
  /** Zoom sensitivity per pixel of wheel input. */
  zoomSpeed?: number;
  wheel?: boolean;
  minDistance?: number;
  maxDistance?: number;
}
export interface ViewerOptions extends Options {
  /** The optional viewer handles orbit, wheel and pinch by default. */
  controls?: boolean | Controls;
  autoResize?: boolean;
  /** When false, the application calls render() from its own loop. */
  autoRender?: boolean;
  worker?: LoadOptions['worker'];
  onError?: (error: unknown) => void;
}
export interface ViewerLoadOptions extends LoadOptions {
  fit?: boolean;
  camera?: Partial<Camera>;
  /** Optionally show a smaller, auto-detected model first. */
  preview?: ModelSource;
  onPreview?: (preview: LoadedModel) => void;
}
export interface Viewer {
  /** Use low-level setters directly for manual drawing. */
  readonly studio: Studio;
  /** Owned by the viewer. Replaced and disposed on the next successful load. */
  readonly model: LoadedModel | null;
  load(source: ModelSource, options?: ViewerLoadOptions): Promise<LoadedModel>;
  cancel(): void;
  fit(camera?: Partial<Camera>): void;
  setCamera(patch: Partial<Camera>): void;
  setLighting(patch: Partial<Lighting>): void;
  setQuality(patch: Partial<Quality>): void;
  setMaterial(name: string, patch: Partial<Material>): void;
  setTransform(id: string, patch: Transform): void;
  resize(width: number, height: number, pixelRatio?: number): void;
  render(): Stats;
  capture(options?: ImageOptions): Promise<Blob>;
  pixels(options?: CaptureOptions): ImageData;
  dispose(): void;
}
export function createViewer(canvas: HTMLCanvasElement, options?: ViewerOptions): Viewer;
