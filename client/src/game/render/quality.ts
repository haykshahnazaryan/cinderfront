export type QualityId = 'low' | 'medium' | 'high' | 'ultra';

export interface Quality {
  id: QualityId; label: string;
  /** Upper bound for the device pixel ratio. */
  pixelRatio: number;
  textureSize: number; anisotropy: number;
  shadowSize: number; shadowRadius: number;
  normalMaps: boolean; lights: number;
  post: boolean; bloom: boolean;
  /** MSAA samples for the post-processing target. */
  msaa: number;
  /** Multiplier for weather, smoke and debris particle counts. */
  particles: number; decals: number;
  propDistance: number; lodDistance: number;
}

export const QUALITY: Record<QualityId, Quality> = {
  low: { id: 'low', label: 'Low', pixelRatio: 0.8, textureSize: 256, anisotropy: 2, shadowSize: 0, shadowRadius: 0, normalMaps: false, lights: 0, post: false, bloom: false, msaa: 0, particles: 0.35, decals: 48, propDistance: 70, lodDistance: 14 },
  medium: { id: 'medium', label: 'Medium', pixelRatio: 1, textureSize: 512, anisotropy: 4, shadowSize: 1024, shadowRadius: 32, normalMaps: true, lights: 2, post: false, bloom: false, msaa: 0, particles: 0.7, decals: 128, propDistance: 110, lodDistance: 24 },
  high: { id: 'high', label: 'High', pixelRatio: 1.25, textureSize: 512, anisotropy: 8, shadowSize: 2048, shadowRadius: 42, normalMaps: true, lights: 4, post: true, bloom: true, msaa: 4, particles: 1, decals: 256, propDistance: 160, lodDistance: 36 },
  ultra: { id: 'ultra', label: 'Ultra', pixelRatio: 1.75, textureSize: 1024, anisotropy: 16, shadowSize: 4096, shadowRadius: 55, normalMaps: true, lights: 6, post: true, bloom: true, msaa: 8, particles: 1.5, decals: 400, propDistance: 240, lodDistance: 60 },
};
