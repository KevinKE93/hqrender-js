import type { EnvironmentMap } from './hdr.js';
export type { EnvironmentMap } from './hdr.js';

/** Right-handed coordinates, +Y up, +Z toward a camera at zero yaw and pitch. */
export type Vec3 = [number, number, number];
export type Finish = 'plain'|'stripe'|'leather'|'frost'|'glass'|'enamel'|'ink'|'polished'|'gem'|'brushed'|'satin'|'engraved';
/** A plano-convex lens with the curved face along local +Z. */
export interface Refraction {
  /** Local Z coordinate of the rear plane, before the part transform. */
  backZ: number;
  /** Refractive index in [1,3]. 1 disables refraction. */
  ior?: number;
  thicknessScale?: number;
  transmission?: number;
  reflection?: number;
  /** Blue minus red IOR, 0..0.2. */
  dispersion?: number;
}
export interface Material {
  /** Linear RGB, 0..1. */
  color: Vec3;
  metalness?: number;
  roughness?: number;
  finish?: Finish;
  /** Screen-space optics for glass. null restores alpha blending. */
  refraction?: Refraction | null;
  /** Dielectric top layer for Cook-Torrance shading, 0..1. */
  clearcoat?: number;
  /** Top-layer roughness in [0,1]. Defaults to 0.15. */
  clearcoatRoughness?: number;
  /** Environment reflections. Nonnegative linear multiplier, default 1. */
  reflection?: number;
  /** Direct and indirect diffuse light. Nonnegative linear multiplier, default 1. */
  diffuse?: number;
  /** Direct highlights. Nonnegative linear multiplier, default 1. */
  specular?: number;
  /** Opaque base colour texture, decoded as sRGB. v=0 is the source image's first row. */
  albedo?: TexImageSource | null;
  /** Tangent-space RGB in linear data, with positive Y along increasing V. */
  normalMap?: TexImageSource | null;
  /** Scales the tangent-space X and Y components before normalization. Default 1. */
  normalScale?: number;
  /** Linear data. G scales roughness and B scales metalness. */
  metallicRoughnessMap?: TexImageSource | null;
  /** Linear red channel. Modulates indirect lighting only. */
  occlusionMap?: TexImageSource | null;
  /** A value in [0,1]. Default 1. */
  occlusionStrength?: number;
  /** Linear RGB emission, black by default. Multiplies emissiveMap. */
  emissive?: Vec3;
  /** Emissive colour texture, decoded as sRGB. */
  emissiveMap?: TexImageSource | null;
  doubleSided?: boolean;
}
export type MaterialPresetName = 'gold'|'brushedSteel'|'ceramic'|'leather'|'glass'|'mattePlastic';
/** Returns a fresh material. Supplied texture sources are shared by reference. */
export function materialPreset(name: MaterialPresetName, overrides?: Partial<Material>): Material;
export interface Transform {
  /** Translation in world units, rotation in degrees around local X, then Y, then Z. */
  position?: Vec3;
  rotation?: Vec3;
  visible?: boolean;
  scale?: number;
}
export interface Part extends Transform {
  id: string;
  positions: Float32Array;
  normals: Float32Array;
  texcoords?: Float32Array;
  /** Triangle list, counterclockwise when seen from outside. */
  indices: Uint32Array | Uint16Array;
  material: string;
}
export interface Scene {
  materials: Record<string, Material>;
  parts: Part[];
}
export interface Camera {
  target: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  /** Vertical field of view in degrees. */
  fov: number;
  distance: number;
}
export interface Lighting {
  /** Optional linear RGB panorama. Retain until replaced or disposed. */
  environment: EnvironmentMap | null;
  /** Linear scale for the environment, default 1. */
  environmentIntensity: number;
  /** Key light occlusion in [0,1]. Only used with a shadow map. */
  shadowStrength: number;
  /** Screen-space reflections on a world-space horizontal plane. */
  groundReflection?: { planeY: number; strength?: number; maxDistance?: number } | null;
  /** Limit shadow casters and receivers to a light-space box around a world point. */
  shadowFocus?: { center: Vec3; radius: number } | null;
  /** Bright specular compression for GGX HDR reflections, 0..1. */
  reflectionCompression?: number;
  /** Filmic gently desaturates bright highlights. */
  toneMapping?: 'classic' | 'filmic';
  /** Relative brightness. Default 1. */
  exposure: number;
  /** Rotate the environment, in degrees. */
  rotation: number;
  /** Relative intensities of the main, fill and rim lights. */
  key: number;
  fill: number;
  rim: number;
  /** Environment reflections. Nonnegative linear multiplier, default 1. */
  reflection: number;
  /** Indirect diffuse light. Nonnegative linear multiplier, default 1. */
  ambient?: number;
  /** Direct and indirect diffuse light. Nonnegative linear multiplier, default 1. */
  diffuse?: number;
  /** Direct highlights. Nonnegative linear multiplier, default 1. */
  specular?: number;
  /** Linear RGB tint. */
  tint: Vec3;
  /** Background is an sRGB triple, a transparent canvas, or a studio gradient. */
  background: Vec3 | 'transparent' | 'studio';
}
export interface Quality {
  maxPixels: number;
  samples: 0 | 2 | 4;
  occlusion: boolean;
  /** Opaque meshes with identical geometry and material. Default true. */
  instancing: boolean;
  /** Conservative frustum rejection of opaque parts. Default true. */
  culling: boolean;
  /** Key light shadow texture resolution. Zero disables the shadow pass. */
  shadowMapSize: 0 | 512 | 1024 | 2048 | 4096;
}
export interface Options extends Partial<Quality> {
  /** Immutable direct lighting model. */
  shading?: 'classic' | 'cook-torrance';
  /** Immutable HDR filtering mode. */
  ibl?: 'classic' | 'ggx';
  pixelRatio?: number;
  camera?: Partial<Camera>;
  lighting?: Partial<Lighting>;
  onRestore?: () => void;
}
export interface Stats {
  width: number;
  height: number;
  samples: number;
  triangles: number;
  /** Main geometry submissions, excluding shadows and composition. */
  draws: number;
  instancedDraws: number;
  culled: number;
  /** True on a backdrop-only composite. The triangle count describes the cached geometry. */
  reused: boolean;
  /** Depth-only submissions. Zero for a cached shadow map. */
  shadowDraws: number;
}
export interface Studio {
  readonly canvas: HTMLCanvasElement;
  /** Snapshot of the public settings. Width and height are logical CSS pixels. */
  getSettings(): {
    shading: NonNullable<Options['shading']>;
    ibl: NonNullable<Options['ibl']>;
    camera: Camera;
    lighting: Required<Lighting>;
    quality: Quality;
    width: number;
    height: number;
    pixelRatio: number;
  };
  /** Snapshot of public parameters. Geometry arrays and image sources are shared, read-only references. */
  getScene(): Scene;
  setScene(scene: Scene): void;
  setMaterial(name: string, patch: Partial<Material>): void;
  setTransform(id: string, patch: Transform): void;
  setCamera(patch: Partial<Camera>): void;
  setQuality(patch: Partial<Quality>): void;
  setLighting(patch: Partial<Lighting>): void;
  resize(width: number, height: number, pixelRatio?: number): void;
  render(): Stats;
  dispose(): void;
}
export function createStudio(canvas: HTMLCanvasElement, options?: Options): Studio;
