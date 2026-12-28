import type { Assets } from '../core/Assets';
import { clamp, fbm2, lerp, smoothstep } from '../core/math';

export interface Fall { name: string; width: number; lip: number; dir: [number, number]; pts: [number, number, number][] }
export interface WorldMeta {
  size: number; tiles: number; tileSize: number; tileRes: number; coarseRes: number; hMin: number; hMax: number;
  river: [number, number, number, number][]; falls: Fall[]; bridges: [number, number, number, number, number][];
  landmarks: Record<string, [number, number, number, number]>;
  /** Centre x, z, radius and surface height of the demon realm's lava. */
  lava: [number, number, number, number];
  cave: { x: number; y: number; z: number; r: number; half: number; yaw: number; mouth: number; col: number; row: number; cols: number; rows: number; cell: number };
}

const DIR = 'world/jade-valley';
const MASK = 1024;
const NO_WATER = -9999;

/** CPU-side terrain: a coarse grid that is always resident plus streamed 2 m tiles around the player. */
export class WorldData {
  readonly half: number;
  /** r forest density, g river shore, b path/clearing, a baked ambient occlusion */
  readonly surface = new Uint8Array(MASK * MASK * 4);
  private coarse: Uint16Array;
  private tiles = new Map<number, Uint16Array | null>();
  private water = new Float32Array(MASK * MASK).fill(NO_WATER);
  private scale: number;
  /** Old hill surface above the carved cavern. */
  readonly lid: Float32Array;

  private constructor(private assets: Assets, readonly meta: WorldMeta, coarse: ArrayBuffer, masks: ImageData, lid: ArrayBuffer) {
    this.half = meta.size / 2;
    this.scale = (meta.hMax - meta.hMin) / 65535;
    this.coarse = new Uint16Array(coarse); this.lid = Float32Array.from(new Uint16Array(lid), (v) => v * this.scale + meta.hMin);
    this.stampWater();
    this.buildSurface(masks);
  }

  static async load(assets: Assets): Promise<WorldData> {
    const [meta, coarse, masks, lid] = await Promise.all([
      assets.track(assets.json<WorldMeta>(`${DIR}/meta.json`)), assets.track(assets.buffer(`${DIR}/coarse.bin`)), assets.track(assets.pixels(`${DIR}/masks.webp`)), assets.track(assets.buffer(`${DIR}/cave.bin`)),
    ]);
    return new WorldData(assets, meta, coarse, masks, lid);
  }

  tileKey(x: number, z: number) {
    const { tileSize, tiles } = this.meta, i = Math.floor((x + this.half) / tileSize), j = Math.floor((z + this.half) / tileSize);
    return i < 0 || j < 0 || i >= tiles || j >= tiles ? -1 : j * tiles + i;
  }

  /** True when the 2 m tile is resident; otherwise starts streaming it. Outside the world counts as resident. */
  ensureTile(x: number, z: number): boolean {
    const k = this.tileKey(x, z);
    if (k < 0) return true;
    const t = this.tiles.get(k);
    if (t !== undefined) return t !== null;
    this.tiles.set(k, null);
    const n = this.meta.tiles;
    this.assets.buffer(`${DIR}/h_${k % n}_${Math.floor(k / n)}.bin`).then((b) => this.tiles.set(k, new Uint16Array(b)), () => { setTimeout(() => this.tiles.delete(k), 3000); });
    return false;
  }

  async loadAround(x: number, z: number, r: number) {
    const s = this.meta.tileSize, wait: Promise<void>[] = [];
    for (let i = -r; i <= r + 1; i += s) for (let j = -r; j <= r + 1; j += s) {
      wait.push(new Promise((res) => { const f = () => (this.ensureTile(x + i, z + j) ? res() : setTimeout(f, 30)); f(); }));
    }
    await Promise.all(wait);
  }

  evictFar(x: number, z: number, r: number) {
    const { tileSize, tiles } = this.meta;
    for (const [k, t] of this.tiles) {
      if (t && Math.hypot((k % tiles + 0.5) * tileSize - this.half - x, (Math.floor(k / tiles) + 0.5) * tileSize - this.half - z) > r) this.tiles.delete(k);
    }
  }

  height(x: number, z: number): number {
    const { tileSize, tiles, tileRes } = this.meta, k = this.tileKey(x, z), t = k < 0 ? null : this.tiles.get(k);
    if (t) {
      const step = tileSize / (tileRes - 1);
      return this.sample(t, tileRes, (x + this.half - (k % tiles) * tileSize) / step, (z + this.half - Math.floor(k / tiles) * tileSize) / step);
    }
    return this.coarseHeight(x, z);
  }

  coarseHeight(x: number, z: number): number {
    const n = this.meta.coarseRes, s = (n - 1) / this.meta.size;
    return this.sample(this.coarse, n, (x + this.half) * s, (z + this.half) * s);
  }

  private sample(a: Uint16Array, n: number, u: number, v: number): number {
    u = clamp(u, 0, n - 1.001); v = clamp(v, 0, n - 1.001);
    const i = u | 0, j = v | 0, f = u - i, g = v - j, p = j * n + i;
    return lerp(lerp(a[p], a[p + 1], f), lerp(a[p + n], a[p + n + 1], f), g) * this.scale + this.meta.hMin;
  }

  normal(x: number, z: number, e = 2): [number, number, number] {
    const dx = this.height(x - e, z) - this.height(x + e, z), dz = this.height(x, z - e) - this.height(x, z + e), l = Math.hypot(dx, 2 * e, dz);
    return [dx / l, (2 * e) / l, dz / l];
  }

  private cell(x: number, z: number) {
    const s = MASK / this.meta.size;
    return clamp(Math.floor((z + this.half) * s), 0, MASK - 1) * MASK + clamp(Math.floor((x + this.half) * s), 0, MASK - 1);
  }

  forest(x: number, z: number) { return this.surface[this.cell(x, z) * 4] / 255; }
  shore(x: number, z: number) { return this.surface[this.cell(x, z) * 4 + 1] / 255; }
  path(x: number, z: number) { return this.surface[this.cell(x, z) * 4 + 2] / 255; }

  /** 0 inside a building clearing, 1 outside every landmark. */
  landmarkClear(x: number, z: number): number {
    for (const [lx, , lz, r] of Object.values(this.meta.landmarks)) if (Math.hypot(x - lx, z - lz) < r * 1.12) return 0;
    for (const [x0, z0, x1, z1] of this.meta.bridges) for (const [a, b] of [[x0, z0], [x1, z1]]) if (Math.hypot(x - a, z - b) < 9) return 0;
    return 1;
  }

  /** Metres inside the cavern's outline; negative outside. */
  caveDepth(x: number, z: number): number {
    const c = this.meta.cave, dx = x - c.x, dz = z - c.z, along = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw), across = dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw);
    return Math.max(c.r - Math.hypot(dx, dz), Math.min(c.half - Math.abs(across), along, c.mouth - along));
  }

  /** Depth of a point inside the demon realm, 0..1. */
  hell(x: number, z: number): number { const [cx, cz, r] = this.meta.lava; return smoothstep(r + 90, r - 30, Math.hypot(x - cx, z - cz)); }

  /** River surface height, or -Infinity where there is no open water. */
  waterLevel(x: number, z: number): number { const w = this.water[this.cell(x, z)]; return w === NO_WATER ? -Infinity : w; }

  private stampWater() {
    const { river, size } = this.meta, s = MASK / size, best = new Float32Array(MASK * MASK).fill(1e9);
    for (let k = 0; k < river.length - 1; k++) {
      const [x0, z0, l0, w0] = river[k], [x1, z1, l1, w1] = river[k + 1], dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1, R = Math.max(w0, w1) + 24;
      const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - R + this.half) * s)), i1 = Math.min(MASK - 1, Math.ceil((Math.max(x0, x1) + R + this.half) * s));
      const j0 = Math.max(0, Math.floor((Math.min(z0, z1) - R + this.half) * s)), j1 = Math.min(MASK - 1, Math.ceil((Math.max(z0, z1) + R + this.half) * s));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5) / s - this.half, pz = (j + 0.5) / s - this.half, t = clamp(((px - x0) * dx + (pz - z0) * dz) / L2), d = Math.hypot(px - x0 - dx * t, pz - z0 - dz * t), c = j * MASK + i;
        if (d < best[c] && d < lerp(w0, w1, t) + 20) { best[c] = d; this.water[c] = lerp(l0, l1, t); }
      }
    }
  }

  private buildSurface(masks: ImageData) {
    const s = this.meta.size / MASK, spots = Object.values(this.meta.landmarks);
    for (let j = 0; j < MASK; j++) for (let i = 0; i < MASK; i++) {
      const c = j * MASK + i, o = c * 4, x = (i + 0.5) * s - this.half, z = (j + 0.5) * s - this.half, h = this.coarseHeight(x, z), m = masks.data[o] / 255;
      const e = 6, slope = Math.hypot(this.coarseHeight(x + e, z) - this.coarseHeight(x - e, z), this.coarseHeight(x, z + e) - this.coarseHeight(x, z - e)) / (2 * e), w = this.water[c];
      const shore = w === NO_WATER ? 0 : smoothstep(5, 0.4, h - w), path = masks.data[o + 2] / 255;
      let f = 0;
      if (h > -30 && slope < 1.15) {
        f = smoothstep(0.40, 0.60, fbm2(x / 170, z / 170, 4, 5) + m * 0.34 + 0.05) * (1 - smoothstep(0.55, 1.1, slope)) * (1 - shore) * (1 - smoothstep(0.08, 0.35, path)) * (1 - smoothstep(560, 760, h) * 0.8);
        for (const [lx, , lz, r] of spots) f *= smoothstep(r * 0.95, r * 1.7, Math.hypot(x - lx, z - lz));
      }
      this.surface[o] = f * 255; this.surface[o + 1] = shore * 255; this.surface[o + 2] = path * 255; this.surface[o + 3] = masks.data[o + 1];
    }
  }
}
