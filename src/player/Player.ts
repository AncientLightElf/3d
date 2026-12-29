import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { Input } from '../core/Input';
import { clamp, damp, dampAngle, smoothstep, wrapAngle } from '../core/math';
import type { Physics } from '../physics/Physics';
import type { WorldData } from '../world/WorldData';
import type { CharacterModel } from './CharacterModel';

const HALF = 0.55, RADIUS = 0.34, FOOT = HALF + RADIUS, GRAVITY = 20;
const SPEED = { walk: 1.7, run: 5.0, sprint: 9.4, swim: 2.6, swimFast: 4.2 };
const FLIGHT = { cruise: 15, fast: 34, climb: 9, ceiling: 780, edge: 1980 };
/** A tamed beast that carries the player. */
export interface Steed { /** Free height it needs over the ground. */ readonly clear: number; readonly haste: number; /** Where the rider sits, after `carry`. */ readonly seat: Vector3; carry(dt: number, p: Player): void }
export type PlayerState = 'ground' | 'air' | 'swim' | 'fly';

/** Capsule character: camera-relative movement, slopes, steps, jumping, swimming and sword flight. `position` is at the feet. */
export class Player {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  yaw = Math.PI;
  state: PlayerState = 'ground';
  readonly collider: RAPIER.Collider;
  onRespawn: () => void = () => undefined;
  onLand: (impact: number) => void = () => undefined;
  onMount: (up: boolean) => void = () => undefined;
  /** 0..1 lean of the flying sword, for effects. */
  bank = 0;
  frozen = false;
  sitting = false;
  invulnerable = 0;
  /** Flight speed factor. */
  haste = 1;
  /** Ground speed factor. */
  pace = 1;
  /** Seconds left of a dodge; blows that would land now are evaded. */
  evading = 0;
  /** The beast being ridden; without one flight is on the sword. */
  steed: Steed | null = null;
  private acting = 0;
  private hold = 0;
  private face: number | null = null;
  private dash = { t: 0, x: 0, y: 0, z: 0 };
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

  setModel(m: CharacterModel) { this.model = m; this.acting = 0; m.root.position.copy(this.position); m.root.rotation.y = this.yaw; m.teleport(); }

  get busy() { return this.acting > 0; }
  get flying() { return this.state === 'fly'; }

  /** One-shot body action. `slow` scales walking while it plays. */
  act(clip: string, seconds: number, speed = 1, slow = 0.25, loop = false) { this.acting = seconds; this.hold = slow; this.model.act(clip, speed, 0.09, loop); }
  stopAct() { this.acting = 0; }
  turnTo(yaw: number) { this.face = yaw; }
  lunge(x: number, y: number, z: number, seconds: number) { this.dash = { t: seconds, x, y, z }; }

  mount(steed: Steed | null = null) { if (this.state === 'fly' || this.frozen) return; this.steed = steed; this.sitting = false; this.state = 'fly'; this.velocity.y = Math.max(this.velocity.y, 0) + 5; this.onMount(true); }
  dismount() { if (this.state !== 'fly') return; this.state = 'air'; this.airTime = 0; this.velocity.multiplyScalar(0.5); this.onMount(false); this.steed = null; }

  private sync() { this.collider.setTranslation({ x: this.position.x, y: this.position.y + FOOT, z: this.position.z }); }

  update(dt: number, input: Input, camYaw: number, camPitch = 0) {
    this.acting -= dt; this.invulnerable -= dt; this.evading -= dt; this.dash.t -= dt; const solid = this.physics.stream(this.position);
    if (this.face !== null) { this.yaw = dampAngle(this.yaw, this.face, 20, dt); if (this.acting <= 0) this.face = null; }
    if (this.state === 'fly') { this.fly(dt, input, camYaw, camPitch, solid); return; }
    if (!solid) { this.model.update(dt, this.velocity); return; }
    const a = this.frozen ? { x: 0, y: 0 } : input.axis(); if (this.acting > 0) { a.x *= this.hold; a.y *= this.hold; } if (Math.hypot(a.x, a.y) > 0.1 && this.acting <= 0) this.sitting = false;
    const amount = Math.hypot(a.x, a.y), sprint = input.held.has('sprint'), s = Math.sin(camYaw), c = Math.cos(camYaw);
    const wx = -s * a.y + c * a.x, wz = -c * a.y - s * a.x, water = this.data.waterLevel(this.position.x, this.position.z), depth = water - this.position.y, swim = depth > 1.22;
    if (swim) this.state = 'swim'; else if (this.state === 'swim') this.state = 'ground';
    const wade = 1 - 0.45 * smoothstep(0.25, 1.1, depth), top = (this.state === 'swim' ? (sprint ? SPEED.swimFast : SPEED.swim) : (input.held.has('walk') ? SPEED.walk : sprint ? SPEED.sprint : SPEED.run) * wade * this.pace) * amount;
    const accel = this.state === 'air' ? 2.4 : this.state === 'swim' ? 3 : amount > 0 ? 9 : 12;
    this.velocity.x = damp(this.velocity.x, wx / Math.max(amount, 1e-4) * top, accel, dt); this.velocity.z = damp(this.velocity.z, wz / Math.max(amount, 1e-4) * top, accel, dt);
    if (amount > 0.05 && this.face === null) this.yaw = dampAngle(this.yaw, Math.atan2(wx, wz), this.state === 'air' ? 5 : 11, dt);

    this.coyote = this.state === 'ground' ? 0.12 : this.coyote - dt; this.buffered = input.consume('jump') && !this.frozen ? 0.14 : this.buffered - dt;
    if (this.state === 'swim') {
      this.velocity.y = damp(this.velocity.y, (depth - 1.34) * 4.5, 5, dt);
      if (this.buffered > 0 && depth < 1.6) { this.velocity.y = 6.2; this.state = 'air'; this.buffered = 0; this.position.y += 0.15; }
    } else if (this.buffered > 0 && this.coyote > 0) { this.velocity.y = sprint ? 8.4 : 7.6; this.state = 'air'; this.coyote = this.buffered = 0; this.airTime = 0; }
    else if (this.state === 'ground') this.velocity.y = -0.5; else this.velocity.y = Math.max(this.velocity.y - GRAVITY * dt, -46);

    if (this.buffered > 0) this.sitting = false;
    if (this.dash.t > 0) this.velocity.set(this.dash.x, this.velocity.y, this.dash.z);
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

  /** Standing on the spirit sword: W follows the camera, Space and Ctrl change height. */
  private fly(dt: number, input: Input, camYaw: number, camPitch: number, solid: boolean) {
    const a = this.frozen ? { x: 0, y: 0 } : input.axis(), s = Math.sin(camYaw), c = Math.cos(camYaw), cp = Math.cos(camPitch), down = input.held.has('walk'), top = (input.held.has('sprint') ? FLIGHT.fast : FLIGHT.cruise) * this.haste * (this.steed?.haste ?? 1), k = this.acting > 0 ? 0.55 : 1, clear = this.steed?.clear ?? 0.7;
    const wx = (-s * cp * a.y + c * a.x) * top * k, wz = (-c * cp * a.y - s * a.x) * top * k, wy = (-Math.sin(camPitch - 0.16) * a.y) * top * k + ((input.held.has('jump') ? 1 : 0) - (down ? 1 : 0)) * FLIGHT.climb;
    this.velocity.set(damp(this.velocity.x, wx, 2.4, dt), damp(this.velocity.y, wy, 3, dt), damp(this.velocity.z, wz, 2.4, dt)); if (this.dash.t > 0) this.velocity.set(this.dash.x, this.dash.y, this.dash.z);
    const old = this.yaw, v = Math.hypot(this.velocity.x, this.velocity.z); if (this.face === null) this.yaw = dampAngle(this.yaw, v > 1 ? Math.atan2(this.velocity.x, this.velocity.z) : camYaw + Math.PI, v > 1 ? 5 : 2, dt);
    this.move.copy(this.velocity).multiplyScalar(dt); this.sync(); this.controller.disableSnapToGround(); let touching = false;
    if (solid) { this.controller.computeColliderMovement(this.collider, this.move); const m = this.controller.computedMovement(); if (dt > 0) { this.velocity.x += (m.x / dt - this.velocity.x) * 0.4; this.velocity.y += (m.y / dt - this.velocity.y) * 0.4; this.velocity.z += (m.z / dt - this.velocity.z) * 0.4; } this.position.x += m.x; this.position.y += m.y; this.position.z += m.z; touching = this.controller.computedGrounded(); } else this.position.add(this.move);
    const p = this.position, floor = Math.max(this.data.height(p.x, p.z), this.data.waterLevel(p.x, p.z)); p.x = Math.min(FLIGHT.edge, Math.max(-FLIGHT.edge, p.x)); p.z = Math.min(FLIGHT.edge, Math.max(-FLIGHT.edge, p.z)); if (p.y > FLIGHT.ceiling) { p.y = FLIGHT.ceiling; this.velocity.y = Math.min(0, this.velocity.y); }
    if (down && (touching || p.y - floor < clear + 0.05)) { this.dismount(); this.sync(); return; }
    if (p.y < floor + clear) { p.y = damp(p.y, floor + clear, 10, dt); this.velocity.y = Math.max(this.velocity.y, 0); if (p.y < floor + 0.1) p.y = floor + 0.1; }
    this.sync(); if (this.steed) this.model.play('ride', 0.25); else if (this.acting <= 0) this.model.play('fly', 0.25);
    const turn = dt > 0 ? wrapAngle(this.yaw - old) / dt : 0; this.bank = damp(this.bank, clamp(-turn * 0.28 * Math.min(1, v / 10), -0.55, 0.55), 4, dt);
    const r = this.model.root; if (this.steed) { this.steed.carry(dt, this); r.rotation.set(damp(r.rotation.x, clamp(-this.velocity.y * 0.008, -0.25, 0.25), 5, dt), this.yaw, this.bank * 0.8, 'YXZ'); r.position.copy(this.move.set(0, -this.model.hip, 0).applyEuler(r.rotation)).add(this.steed.seat); this.model.update(dt, this.velocity); return; }
    r.position.copy(p); r.position.y += 0.16 + Math.sin(performance.now() * 0.0017) * 0.05; r.rotation.set(damp(r.rotation.x, clamp(-this.velocity.y * 0.012 + v * 0.004, -0.4, 0.4), 5, dt), this.yaw, this.bank, 'YXZ'); this.model.update(dt, this.velocity);
  }

  private animate(dt: number, amount: number) {
    const v = Math.hypot(this.velocity.x, this.velocity.z), m = this.model; this.landed -= dt;
    if (this.acting > 0 && this.state !== 'swim') m.root.rotation.order = 'YXZ';
    else if (this.sitting) m.play('meditate', 0.4);
    else if (this.state === 'swim') m.play(v > 0.5 ? 'swim' : 'tread', 0.3, v > 0.5 ? 0.75 + v * 0.12 : 1);
    else if (this.state === 'air' && (this.airTime > 0.12 || this.velocity.y > 1)) m.play(this.velocity.y > 0.5 ? 'jump' : 'fall', 0.16, 1, this.velocity.y > 0.5);
    else if (v > 2.6) m.play('run', 0.2, 0.62 + v * 0.088);
    else if (v > 0.25 && amount > 0) m.play('walk', 0.22, Math.max(0.6, v / 1.45));
    else m.play('idle', this.landed > 0 ? 0.12 : 0.28);
    const r = m.root; r.position.copy(this.position); if (this.state === 'swim') r.position.y += v > 0.5 ? 0.42 : 0.12;
    r.rotation.set(damp(r.rotation.x, 0, 8, dt), this.yaw, damp(r.rotation.z, 0, 8, dt), 'YXZ'); m.update(dt, this.velocity);
  }
}
