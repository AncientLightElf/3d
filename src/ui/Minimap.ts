import type { WorldData } from '../world/WorldData';
import { clamp } from '../core/math';

export const MAP = 768;

/** Circular, player-centred map rendered once from the terrain data. North (−Z) is up. */
export class Minimap {
  readonly map = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private pins: [number, number][];

  constructor(private canvas: HTMLCanvasElement, private data: WorldData, private range = 210) {
    this.g = canvas.getContext('2d')!; this.map.width = this.map.height = MAP;
    this.pins = Object.entries(data.meta.landmarks).filter(([k]) => k !== 'spawn' && k !== 'islet').map(([, v]) => [v[0], v[2]]);
    this.paint();
  }

  private paint() {
    const g = this.map.getContext('2d')!, img = g.createImageData(MAP, MAP), d = this.data, S = d.meta.size, st = S / MAP;
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
      const wx = (x + 0.5) * st - S / 2, wz = (y + 0.5) * st - S / 2, h = d.coarseHeight(wx, wz), o = (y * MAP + x) * 4, sh = clamp(0.75 + (d.coarseHeight(wx - st, wz - st) - h) * -0.06 * (5 / st), 0.35, 1.25), t = clamp(h / 480), f = d.forest(wx, wz), p = d.path(wx, wz);
      let r = 58 + t * 120, gg = 84 + t * 92, b = 74 + t * 104;
      r *= 1 - 0.42 * f; gg *= 1 - 0.24 * f; b *= 1 - 0.40 * f; r += (188 - r) * p * 0.7; gg += (170 - gg) * p * 0.7; b += (130 - b) * p * 0.7; r *= sh; gg *= sh; b *= sh;
      if (d.waterLevel(wx, wz) > h) { r = 74; gg = 158; b = 178; }
      if (h < d.meta.lava[3] && Math.hypot(wx - d.meta.lava[0], wz - d.meta.lava[1]) < d.meta.lava[2]) { r = 226; gg = 84; b = 28; } else { const e = d.hell(wx, wz) * 0.7; r += (84 - r) * e; gg += (38 - gg) * e; b += (34 - b) * e; }
      const cloud = clamp((20 - h) / 60); r += (196 - r) * cloud; gg += (212 - gg) * cloud; b += (222 - b) * cloud;
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }

  draw(x: number, z: number, yaw: number, camYaw: number, marker: { x: number; z: number } | null = null) {
    const g = this.g, w = this.canvas.width, c = w / 2, k = c / this.range, s = this.data.meta.size;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, w); g.save(); g.beginPath(); g.arc(c, c, c - 1, 0, 7); g.clip();
    g.fillStyle = '#c4d4de'; g.fillRect(0, 0, w, w); g.drawImage(this.map, c - (x + s / 2) * k, c - (z + s / 2) * k, s * k, s * k);
    g.fillStyle = '#f4d58a'; g.strokeStyle = 'rgba(20,24,28,.8)'; g.lineWidth = w / 130;
    for (const [px, pz] of this.pins) { const a = c + (px - x) * k, b = c + (pz - z) * k; if (Math.hypot(a - c, b - c) > c) continue; g.save(); g.translate(a, b); g.rotate(Math.PI / 4); const q = w / 44; g.beginPath(); g.rect(-q / 2, -q / 2, q, q); g.stroke(); g.fill(); g.restore(); }
    if (marker) { let a = (marker.x - x) * k, b = (marker.z - z) * k; const d = Math.hypot(a, b), lim = c - w / 24; if (d > lim) { a *= lim / d; b *= lim / d; } g.save(); g.fillStyle = '#ffb02e'; g.strokeStyle = '#3a2000'; g.lineWidth = w / 90; g.beginPath(); g.arc(c + a, c + b, w / 36, 0, 7); g.stroke(); g.fill(); g.restore(); }
    g.translate(c, c); g.save(); g.rotate(-camYaw); const cone = g.createRadialGradient(0, 0, 0, 0, 0, c * 0.6); cone.addColorStop(0, 'rgba(255,255,255,.42)'); cone.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = cone; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, c * 0.6, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); g.fill(); g.restore();
    g.rotate(Math.PI - yaw); const q = w / 26; g.fillStyle = '#fff'; g.strokeStyle = '#17303a'; g.beginPath(); g.moveTo(0, -q); g.lineTo(q * 0.7, q * 0.8); g.lineTo(0, q * 0.38); g.lineTo(-q * 0.7, q * 0.8); g.closePath(); g.stroke(); g.fill(); g.restore();
  }
}
