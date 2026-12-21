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
export interface InteractionQuality {
  /** Pixel budget for built-in gestures. Defaults to 1,500,000. */
  maxPixels?: number;
  /** Maximum MSAA samples during interaction. Defaults to 0. */
  samples?: Quality['samples'];
  /** Allow contact shading during interaction. Defaults to false. */
  occlusion?: boolean;
  /** Delay before redrawing at normal quality, in milliseconds. Defaults to 150. */
  settleMs?: number;
}
export type ViewerProfileName = 'auto' | 'compact' | 'balanced' | 'high';
export interface ViewerProfileHints {
  /** Approximate device memory in GiB. */
  deviceMemory?: number;
  /** Number of logical processors. */
  hardwareConcurrency?: number;
  /** Whether the primary pointing device has coarse accuracy. */
  coarsePointer?: boolean;
}
export interface ViewerProfile extends Pick<Quality, 'maxPixels' | 'samples' | 'occlusion' | 'shadowMapSize'> {
  interactionQuality: Required<InteractionQuality>;
}
/** Returns fresh, overridable viewer options. Explicit hints replace all browser hints. */
export function viewerProfile(name?: ViewerProfileName, hints?: ViewerProfileHints): ViewerProfile;
export interface ViewerOptions extends Options {
  /** The optional viewer handles orbit, wheel and pinch by default. */
  controls?: boolean | Controls;
  /** Optional quality limits during automatic drag, wheel and pinch redraws. */
  interactionQuality?: false | InteractionQuality;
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
