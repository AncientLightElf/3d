import { PerspectiveCamera, Vector3 } from 'three';
import type { Input } from '../core/Input';
import { clamp, damp } from '../core/math';
import type { Physics } from '../physics/Physics';
import type { WorldData } from '../world/WorldData';
import type { Player } from './Player';

/** Orbit camera on a spring arm that shortens in front of obstacles and never dips below the terrain. */
export class ThirdPersonCamera {
  yaw = 0;
  pitch = 0.16;
  private distance = 5.2;
  private want = 5.2;
  private pivot = new Vector3();
  private dir = new Vector3();
  private fresh = true;

  constructor(readonly camera: PerspectiveCamera, private physics: Physics, private data: WorldData) {}

  snap() { this.fresh = true; }

  update(dt: number, input: Input, player: Player) {
    const k = 0.0021 * input.sensitivity;
    this.yaw -= input.lookX * k; this.pitch = clamp(this.pitch + input.lookY * k, -0.95, 1.35); this.want = clamp(this.want * (1 + input.zoom * 0.10), 1.6, 14);
    const p = player.position, h = player.state === 'swim' ? 1.75 : 1.62, rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), side = 0.32;
    const tx = p.x + rx * side, ty = p.y + h, tz = p.z + rz * side;
    if (this.fresh) { this.pivot.set(tx, ty, tz); this.distance = this.want; this.fresh = false; }
    else { this.pivot.x = damp(this.pivot.x, tx, 22, dt); this.pivot.y = damp(this.pivot.y, ty, 13, dt); this.pivot.z = damp(this.pivot.z, tz, 22, dt); }
    const cp = Math.cos(this.pitch); this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const hit = Math.max(0.5, this.physics.raycast(this.pivot, this.dir, this.want + 0.35, player.collider) - 0.35);
    this.distance = hit < this.distance ? damp(this.distance, hit, 40, dt) : damp(this.distance, hit, 4, dt);
    const c = this.camera; c.position.copy(this.pivot).addScaledVector(this.dir, Math.min(this.distance, hit + 0.15));
    c.position.y = Math.max(c.position.y, this.data.height(c.position.x, c.position.z) + 0.35);
    c.lookAt(this.pivot.x, this.pivot.y + 0.12, this.pivot.z);
    const fov = 54 + clamp((Math.hypot(player.velocity.x, player.velocity.z) - 6) / 4) * 7;
    if (Math.abs(c.fov - fov) > 0.02) { c.fov = damp(c.fov, fov, 4, dt); c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
}
