import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { Input } from '../core/Input';
import { damp, dampAngle, smoothstep } from '../core/math';
import type { Physics } from '../physics/Physics';
import type { WorldData } from '../world/WorldData';
import type { CharacterModel } from './CharacterModel';

const HALF = 0.55, RADIUS = 0.34, FOOT = HALF + RADIUS, GRAVITY = 20;
const SPEED = { walk: 1.7, run: 5.0, sprint: 9.4, swim: 2.6, swimFast: 4.2 };
export type PlayerState = 'ground' | 'air' | 'swim';

/** Capsule character: camera-relative movement, slopes, steps, jumping and swimming. `position` is at the feet. */
export class Player {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  yaw = Math.PI;
  state: PlayerState = 'ground';
  readonly collider: RAPIER.Collider;
  onRespawn: () => void = () => undefined;
  onLand: (impact: number) => void = () => undefined;
  private controller: RAPIER.KinematicCharacterController;
  private safe = new Vector3();
  private coyote = 0;
  private buffered = 0;
  private landed = 0;
  private airTime = 0;
  private move = new Vector3();

  constructor(private physics: Physics, private data: WorldData, public model: CharacterModel, spawn: Vector3) {
    this.collider = physics.world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS));
    const c = this.controller = physics.world.createCharacterController(0.03);
    c.enableAutostep(0.42, 0.18, false); c.enableSnapToGround(0.45); c.setMaxSlopeClimbAngle(0.92); c.setMinSlopeSlideAngle(1.02); c.setSlideEnabled(true);
    this.teleport(spawn);
  }

  teleport(p: Vector3) { this.position.copy(p); this.safe.copy(p); this.velocity.set(0, 0, 0); this.sync(); this.model.root.position.copy(p); this.model.teleport(); }

  setModel(m: CharacterModel) { this.model = m; m.root.position.copy(this.position); m.root.rotation.y = this.yaw; m.teleport(); }

  private sync() { this.collider.setTranslation({ x: this.position.x, y: this.position.y + FOOT, z: this.position.z }); }

  update(dt: number, input: Input, camYaw: number) {
    if (!this.physics.stream(this.position)) { this.model.update(dt, this.velocity); return; }
    const a = input.axis(), amount = Math.hypot(a.x, a.y), sprint = input.held.has('sprint'), s = Math.sin(camYaw), c = Math.cos(camYaw);
    const wx = -s * a.y + c * a.x, wz = -c * a.y - s * a.x, water = this.data.waterLevel(this.position.x, this.position.z), depth = water - this.position.y, swim = depth > 1.22;
    if (swim) this.state = 'swim'; else if (this.state === 'swim') this.state = 'ground';
    const wade = 1 - 0.45 * smoothstep(0.25, 1.1, depth), top = (this.state === 'swim' ? (sprint ? SPEED.swimFast : SPEED.swim) : (input.held.has('walk') ? SPEED.walk : sprint ? SPEED.sprint : SPEED.run) * wade) * amount;
    const accel = this.state === 'air' ? 2.4 : this.state === 'swim' ? 3 : amount > 0 ? 9 : 12;
    this.velocity.x = damp(this.velocity.x, wx / Math.max(amount, 1e-4) * top, accel, dt); this.velocity.z = damp(this.velocity.z, wz / Math.max(amount, 1e-4) * top, accel, dt);
    if (amount > 0.05) this.yaw = dampAngle(this.yaw, Math.atan2(wx, wz), this.state === 'air' ? 5 : 11, dt);

    this.coyote = this.state === 'ground' ? 0.12 : this.coyote - dt; this.buffered = input.consume('jump') ? 0.14 : this.buffered - dt;
    if (this.state === 'swim') {
      this.velocity.y = damp(this.velocity.y, (depth - 1.34) * 4.5, 5, dt);
      if (this.buffered > 0 && depth < 1.6) { this.velocity.y = 6.2; this.state = 'air'; this.buffered = 0; this.position.y += 0.15; }
    } else if (this.buffered > 0 && this.coyote > 0) { this.velocity.y = sprint ? 8.4 : 7.6; this.state = 'air'; this.coyote = this.buffered = 0; this.airTime = 0; }
    else if (this.state === 'ground') this.velocity.y = -0.5; else this.velocity.y = Math.max(this.velocity.y - GRAVITY * dt, -46);

    if (this.velocity.y > 0.5) this.controller.disableSnapToGround(); else this.controller.enableSnapToGround(this.state === 'ground' ? 0.45 : 0.08);
    if (amount === 0 && this.state === 'ground' && Math.hypot(this.velocity.x, this.velocity.z) < 0.15 && this.data.normal(this.position.x, this.position.z)[1] > 0.6) this.velocity.set(0, -0.2, 0);
    this.move.copy(this.velocity).multiplyScalar(dt); this.sync();
    this.controller.computeColliderMovement(this.collider, this.move);
    const m = this.controller.computedMovement(), grounded = this.controller.computedGrounded() && this.velocity.y <= 0.5;
    this.position.x += m.x; this.position.y += m.y; this.position.z += m.z;
    if (dt > 0) { const k = Math.hypot(m.x, m.z) < Math.hypot(this.move.x, this.move.z) * 0.75 ? 0.35 : 0; this.velocity.x += (m.x / dt - this.velocity.x) * k; this.velocity.z += (m.z / dt - this.velocity.z) * k; if (this.velocity.y > 0 && m.y < this.move.y * 0.4) this.velocity.y = 0; }

    if (this.state !== 'swim') {
      if (grounded) { if (this.state === 'air' && this.airTime > 0.25) { this.landed = 0.16; this.onLand(-this.velocity.y); } this.state = 'ground'; this.airTime = 0; if (Math.hypot(this.velocity.x, this.velocity.z) < 12 && this.data.normal(this.position.x, this.position.z)[1] > 0.8) this.safe.copy(this.position); }
      else { this.airTime += dt; if (this.airTime > 0.09 || this.velocity.y > 0.5) this.state = 'air'; }
    }
    if (this.position.y < this.data.height(this.position.x, this.position.z) - 3 && this.position.y < 220) this.position.y = this.data.height(this.position.x, this.position.z) + 0.05;
    if (this.position.y < -70) { this.teleport(this.safe.clone().add(new Vector3(0, 0.3, 0))); this.onRespawn(); }
    this.sync(); this.animate(dt, amount);
  }

  private animate(dt: number, amount: number) {
    const v = Math.hypot(this.velocity.x, this.velocity.z), m = this.model; this.landed -= dt;
    if (this.state === 'swim') m.play(v > 0.5 ? 'swim' : 'tread', 0.3, v > 0.5 ? 0.75 + v * 0.12 : 1);
    else if (this.state === 'air' && (this.airTime > 0.12 || this.velocity.y > 1)) m.play(this.velocity.y > 0.5 ? 'jump' : 'fall', 0.16, 1, this.velocity.y > 0.5);
    else if (v > 2.6) m.play('run', 0.2, 0.62 + v * 0.088);
    else if (v > 0.25 && amount > 0) m.play('walk', 0.22, Math.max(0.6, v / 1.45));
    else m.play('idle', this.landed > 0 ? 0.12 : 0.28);
    const r = m.root; r.position.copy(this.position); if (this.state === 'swim') r.position.y += v > 0.5 ? 0.42 : 0.12;
    r.rotation.y = this.yaw; r.rotation.x = damp(r.rotation.x, 0, 8, dt); m.update(dt, this.velocity);
  }
}
