import { DataUtils, Vector3 } from 'three';
import { shared, SUN_MAP } from '../rendering/shared';
import type { WorldData } from './WorldData';

/** Sweeps the heightfield along the sun direction; the texture stores the height below which a point is in mountain shadow. */
export class SunField {
  private h = new Float32Array(SUN_MAP * SUN_MAP);
  private out = new Float32Array(SUN_MAP * SUN_MAP);
  private last = new Vector3(0, -9, 0);

  constructor(private data: WorldData) {
    const s = data.meta.size / SUN_MAP;
    for (let j = 0; j < SUN_MAP; j++) for (let i = 0; i < SUN_MAP; i++) this.h[j * SUN_MAP + i] = data.coarseHeight((i + 0.5) * s - data.half, (j + 0.5) * s - data.half);
  }

  update(sun: Vector3) {
    if (sun.distanceToSquared(this.last) < 4e-5) return;
    this.last.copy(sun);
    const n = SUN_MAP, cell = this.data.meta.size / n, { h, out } = this, hor = Math.hypot(sun.x, sun.z) || 1e-4, alongX = Math.abs(sun.x) > Math.abs(sun.z);
    const major = alongX ? sun.x : sun.z, minor = alongX ? sun.z : sun.x, dir = Math.sign(major) || 1, shift = minor / Math.abs(major || 1e-4), drop = (cell * (hor / Math.abs(major || 1e-4)) * Math.max(sun.y, 0.02)) / hor;
    for (let a = 0; a < n; a++) {
      const m = dir > 0 ? n - 1 - a : a, p = m + dir;
      for (let b = 0; b < n; b++) {
        const c = alongX ? b * n + m : m * n + b;
        let v = h[c];
        if (a > 0) {
          const t = b + shift, b0 = Math.floor(t), f = t - b0;
          if (b0 >= 0 && b0 < n - 1) { const q0 = alongX ? b0 * n + p : p * n + b0, q1 = alongX ? q0 + n : q0 + 1; v = Math.max(v, out[q0] * (1 - f) + out[q1] * f - drop); }
        }
        out[c] = v;
      }
    }
    const tex = shared.uSunMap.value, d = tex.image.data as Uint16Array;
    for (let i = 0; i < out.length; i++) d[i] = DataUtils.toHalfFloat(out[i]);
    tex.needsUpdate = true;
  }
}
