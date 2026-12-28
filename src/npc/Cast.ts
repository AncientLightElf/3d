import { Vector3 } from 'three';
import type { Assets } from '../core/Assets';
import { clamp, damp, dampAngle, wrapAngle } from '../core/math';
import { shared } from '../rendering/shared';
import { Puppet } from './Puppet';

const still = new Vector3();

/** A sect elder who stays in place, breathes and follows the player with their eyes. */
export class Elder {
  private turn = 0;
  private nod = 0;
  speaking = 0;
  private constructor(readonly id: 'paladin' | 'shirayume', readonly label: string, readonly sect: 'sword' | 'lotus', readonly body: Puppet, readonly position: Vector3, readonly yaw: number, readonly height: number) { body.root.position.copy(position); body.root.rotation.y = yaw; }
  static async load(assets: Assets, id: 'paladin' | 'shirayume', position: Vector3, yaw: number) { const fox = id === 'shirayume', b = await Puppet.load(assets, id, fox ? ['hair'] : ['skirt', 'drape']); return new Elder(id, fox ? 'Shirayume, Roh Ekor Sembilan' : 'Penjaga Sekte Pedang Langit', fox ? 'lotus' : 'sword', b, position, yaw, fox ? 1.55 : 2.15); }

  update(dt: number, player: Vector3) {
    const p = this.position, dx = player.x - p.x, dz = player.z - p.z, d = Math.hypot(dx, dz), b = this.body; b.root.visible = d < 240; if (!b.root.visible) return;
    const t = shared.uTime.value, fox = this.id === 'shirayume', near = d < 14; this.speaking = Math.max(0, this.speaking - dt); this.turn = dampAngle(this.turn, near ? clamp(wrapAngle(Math.atan2(dx, dz) - this.yaw), -0.7, 0.7) : 0, 3, dt); this.nod = damp(this.nod, this.speaking > 0 ? Math.sin(t * 5.2) * 0.05 + Math.sin(t * 3.1) * 0.04 : 0, 8, dt);
    const breath = Math.sin(t * 1.35); b.pose('spine', breath * 0.008, this.turn * 0.08, 0); b.pose('chest', breath * 0.012, this.turn * 0.10, 0); b.pose('neck', this.nod * 0.4, this.turn * 0.35, 0); b.pose('head', this.nod + (fox ? Math.sin(t * 0.7) * 0.03 : 0), this.turn * 0.5, fox ? Math.sin(t * 0.53) * 0.05 : 0);
    if (fox) for (let k = 0; k < 8; k++) for (let i = 0; i < 4; i++) { const w = t * (1.1 + (k % 3) * 0.12) + k * 1.7 - i * 0.75, m = 0.035 + i * 0.03; b.pose(`tail${k}_${i}`, Math.sin(w) * m, Math.sin(w * 0.8 + 1) * m * 1.2, Math.cos(w * 0.9) * m); }
    b.update(dt, still);
  }
}
