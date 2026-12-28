import type { Vector3 } from 'three';
import type { Effects, Fx } from '../fx/Effects';
import { shared } from '../rendering/shared';
import type { Lands } from '../world/Lands';
import type { WorldData } from '../world/WorldData';

/** Living details that only exist near the player: flames, portals, embers and drifting petals. */
export class Ambience {
  private lit = new Map<object, Fx[]>();
  private acc = 0;
  constructor(private fx: Effects, private lands: Lands, private data: WorldData) {}

  update(dt: number, p: Vector3) {
    this.acc += dt; const slow = this.acc > 0.3; if (slow) this.acc = 0;
    for (const f of this.lands.fires) { const d = f.at.distanceTo(p); if (slow) this.keep(f, d < 90, () => [this.fx.spawn('pillar', { at: f.at.clone().setY(f.at.y + f.size * 0.95), scale: [f.size * 0.62, f.size * 2.2, f.size * 0.62], life: 1e9, color: f.color, core: 0xffe0a0, power: 3.6 }), this.fx.spawn('glow', { at: f.at.clone().setY(f.at.y + f.size * 0.6), scale: f.size * 1.7, life: 1e9, color: f.color, power: 0.34 })]); if (d < 60 && Math.random() < dt * 5) this.fx.burst(f.at, 1, { color: f.color, speed: 1.4 * f.size, life: 1.6, size: 0.08, radius: f.size * 0.5, up: 3 }); }
    for (const g of this.lands.portals) { const d = g.at.distanceTo(p); if (slow) this.keep(g, d < 180, () => { const ring = (s: number, power: number) => { const c = this.fx.spawn('circle', { at: g.at, scale: s, life: 1e9, color: g.color, power }); c.mesh.rotation.set(Math.PI / 2, g.yaw, 0, 'YXZ'); return c; }; return [ring(2.8, 2.2), ring(1.7, 1.5), this.fx.spawn('glow', { at: g.at, scale: 3.2, life: 1e9, color: g.color, power: 0.3 })]; }); if (d < 60 && Math.random() < dt * 14) this.fx.burst(g.at, 1, { color: g.color, speed: 1.6, life: 1.5, size: 0.11, radius: 2.6 }); }
    if (shared.uHell.value > 0.25 && Math.random() < dt * 26) this.fx.burst(p.clone().add({ x: (Math.random() - 0.5) * 34, y: Math.random() * 7, z: (Math.random() - 0.5) * 34 } as Vector3), 1, { color: 0xff7a2a, speed: 1.4, life: 3.4, size: 0.09, up: 1.5 });
    for (const [k, color] of [['hehuan', 0xff9ac4], ['thornGrove', 0xd03050], ['buddha', 0xffc84a]] as const) { const [x, , z, r] = this.data.meta.landmarks[k]; if (Math.hypot(x - p.x, z - p.z) < r * 1.6 && Math.random() < dt * 12) this.fx.burst(p.clone().add({ x: (Math.random() - 0.5) * 26, y: 2 + Math.random() * 5, z: (Math.random() - 0.5) * 26 } as Vector3), 1, { color, speed: 0.7, life: 4.5, size: 0.075 }); }
  }

  private keep(key: object, on: boolean, make: () => Fx[]) { const l = this.lit.get(key); if (on && !l) { const n = make(); for (const f of n) f.hold = 0.42; this.lit.set(key, n); } else if (!on && l) { for (const f of l) this.fx.kill(f); this.lit.delete(key); } }
  /** Puts out a fire that was removed from the world. */
  prune() { const live = new Set<object>([...this.lands.fires, ...this.lands.portals]); for (const k of [...this.lit.keys()]) if (!live.has(k)) this.keep(k, false, () => []); }
}
