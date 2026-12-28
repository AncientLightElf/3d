export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

export interface Quality {
  maxPixelRatio: number;
  /** Lowest render scale the adaptive resolution may fall to. */
  minScale: number;
  msaa: number;
  shadowMap: number;
  shadowDistance: number;
  volumetricSteps: number;
  ambientOcclusion: boolean;
  reflections: boolean;
  grassRadius: number;
  grassDensity: number;
  treeNear: number;
  treeMid: number;
  treeFar: number;
  terrainDetail: number;
  furShells: number;
  textureSize: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { maxPixelRatio: 1.5, minScale: 0.6, msaa: 2, shadowMap: 1024, shadowDistance: 70, volumetricSteps: 10, ambientOcclusion: false, reflections: false, grassRadius: 24, grassDensity: 3, treeNear: 16, treeMid: 55, treeFar: 1400, terrainDetail: 1.1, furShells: 0, textureSize: 512 },
  medium: { maxPixelRatio: 1.75, minScale: 0.8, msaa: 2, shadowMap: 1536, shadowDistance: 110, volumetricSteps: 16, ambientOcclusion: false, reflections: true, grassRadius: 34, grassDensity: 4.2, treeNear: 26, treeMid: 85, treeFar: 2200, terrainDetail: 1.4, furShells: 6, textureSize: 1024 },
  high: { maxPixelRatio: 2, minScale: 0.8, msaa: 4, shadowMap: 2048, shadowDistance: 170, volumetricSteps: 24, ambientOcclusion: true, reflections: true, grassRadius: 46, grassDensity: 5.5, treeNear: 38, treeMid: 125, treeFar: 3200, terrainDetail: 1.45, furShells: 10, textureSize: 1024 },
  ultra: { maxPixelRatio: 2, minScale: 0.9, msaa: 4, shadowMap: 4096, shadowDistance: 240, volumetricSteps: 36, ambientOcclusion: true, reflections: true, grassRadius: 62, grassDensity: 9, treeNear: 55, treeMid: 180, treeFar: 4000, terrainDetail: 2.1, furShells: 14, textureSize: 1024 },
};

export function detectQuality(): QualityName {
  const saved = localStorage.getItem('jade.quality') as QualityName | null;
  if (saved && saved in QUALITY) return saved;
  const mobile = matchMedia('(pointer: coarse)').matches;
  if (mobile) return 'low';
  return (navigator.hardwareConcurrency ?? 4) >= 8 ? 'high' : 'medium';
}

/** Lowers or raises the render scale to hold the target frame time. */
export class AdaptiveResolution {
  scale = 1;
  private acc = 0;
  private frames = 0;
  constructor(private targetMs: number, public min = 0.8) {}
  update(dtMs: number): boolean {
    if (dtMs > 250) return false;
    this.acc += dtMs; this.frames++;
    if (this.acc < 1200) return false;
    const avg = this.acc / this.frames; this.acc = this.frames = 0;
    const prev = this.scale;
    if (avg > this.targetMs * 1.18) this.scale = Math.max(this.min, this.scale - 0.1);
    else if (avg < this.targetMs * 1.03) this.scale = Math.min(1, this.scale + 0.05);
    return Math.abs(prev - this.scale) > 0.01;
  }
}
