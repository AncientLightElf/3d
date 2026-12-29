import { Color, Quaternion, Vector3, type ColorRepresentation } from 'three';
import type { Audio } from '../audio/Audio';
import type { Physics } from '../physics/Physics';
import type { Player } from '../player/Player';
import type { Cultivation } from '../progress/Cultivation';
import { pointAlong, type Effects, type Fx, type Kind, type Trail } from '../fx/Effects';
import type { Buildings } from '../world/Buildings';
import type { Lands } from '../world/Lands';
import type { WorldData } from '../world/WorldData';
import type { Foe } from './Foe';

export interface ShotOptions { from: Vector3; dir: Vector3; speed: number; damage: number; kind?: Kind; scale?: number | [number, number, number]; color?: ColorRepresentation; core?: ColorRepresentation; power?: number; radius?: number; life?: number; home?: Foe | 'player' | null; steer?: number; pierce?: boolean; splash?: number; trail?: number; gravity?: number; spin?: number; delay?: number; slow?: number; hostile?: boolean; onHit?: (at: Vector3) => void; sound?: Parameters<Audio['play']>[0] }
interface Shot { o: ShotOptions; pos: Vector3; vel: Vector3; age: number; fx: Fx; trail: Trail | null; hit: Set<Foe>; dead: boolean }
export interface ArenaEvents { number(at: Vector3, text: string, kind: 'hit' | 'crit' | 'hurt' | 'heal'): void; killed(f: Foe): void; fallen(): void; taunt(f: Foe): void; enraged(f: Foe): void; evaded(at: Vector3): void; boosted(b: Boon): void }
/** A passing strength: `leech` heals by a share of the damage dealt, `haste` speeds up blows and steps. */
export interface Boon { t: number; power: number; haste: number; leech?: number; guard?: number; color: number; rage?: boolean }
/** A raised guard: `cut` is the share of damage it stops. */
export interface Ward { t: number; cut: number; block?(at: Vector3): void }

const a = new Vector3(), b = new Vector3(), c = new Vector3(), q = new Quaternion(), white = new Color(0xffffff);

/** Rules of battle: targets, projectiles, area damage and delayed events. */
export class Arena {
  foes: Foe[] = [];
  alive = true;
  boon: Boon | null = null;
  ward: Ward | null = null;
  /** Share of every blow the character's armour takes. */
  armour = 0;
  /** Seconds since the player last fought. */
  calm = 99;
  private shots: Shot[] = [];
  private queue: { t: number; fn: () => void }[] = [];

  constructor(readonly player: Player, readonly fx: Effects, readonly audio: Audio, readonly soul: Cultivation, private data: WorldData, private physics: Physics, private buildings: Buildings, private lands: Lands, private ev: ArenaEvents) {}

  /** Surface under the player's level: terrain, or a deck of the world tree. */
  ground(x: number, z: number) { return this.lands.floor(x, z, this.player.position.y); }
  bed(x: number, z: number) { return this.data.height(x, z); }
  depth(x: number, z: number) { return this.data.waterLevel(x, z) - this.data.height(x, z); }
  /** Height a creature rests at: swimmers stay just under the surface, climbers on their deck. */
  level(f: Foe, x = f.position.x, z = f.position.z) {
    const t = f.type, bed = this.data.height(x, z); if (!t.swim || t.swim === 'wade') return this.lands.floor(x, z, f.position.y); const top = this.data.waterLevel(x, z), sub = t.swim === 'fish' ? t.height * 0.72 : t.height * 0.5;
    return Math.max(bed + (t.swim === 'fish' ? 0.15 : 0), Math.min(top - sub, t.swim === 'fish' && f.state === 'hunt' ? this.player.position.y + 0.3 : 1e9));
  }
  walkable(x: number, z: number, f?: Foe) {
    const h = this.data.height(x, z), swim = f?.type.swim; if (swim === 'fish') return this.data.waterLevel(x, z) - h > f!.type.height * 0.9;
    const y = f ? f.position.y : this.player.position.y; if (y > h + 2.4) return Math.abs(this.lands.floor(x, z, y) - y) < 1.2;
    if (this.data.normal(x, z, 2)[1] < 0.66 || (!swim && h < this.data.waterLevel(x, z) + 0.2) || this.lands.molten(x, z, h)) return false; for (const f of this.buildings.footprints) if (Math.hypot(f.x - x, f.z - z) < f.r + 0.6) return false; return true; }
  after(t: number, fn: () => void) { this.queue.push({ t, fn }); }
  taunt(f: Foe) { this.ev.taunt(f); }
  enraged(f: Foe) { this.ev.enraged(f); }
  boost(b: Boon) { this.boon = b; this.ev.boosted(b); }
  get haste() { return this.boon?.haste ?? 1; }

  /** Best enemy near the aim ray; `reach` limits the distance from the player. */
  target(eye: Vector3, dir: Vector3, reach: number, cone = 0.34): Foe | null {
    let best: Foe | null = null, score = 1e9; const p = this.player.position;
    for (const f of this.foes) { if (!f.alive || !f.root.visible) continue; f.chest(a); const d = a.distanceTo(p); if (d > reach + f.type.radius) continue; b.copy(a).sub(eye); const l = b.length(), ang = Math.acos(Math.min(1, Math.max(-1, b.dot(dir) / l))), wide = cone + Math.atan2(f.type.radius + 0.4, l); if (ang > wide && d > 4.5) continue; const s = ang * 26 + d * 0.35 + (d <= 4.5 ? -4 : 0); if (s < score) { score = s; best = f; } }
    return best;
  }

  /** Where the aim ray meets the ground, limited to `reach`. */
  aimPoint(eye: Vector3, dir: Vector3, reach: number, out: Vector3): Vector3 { const p = this.player.position; for (let t = 2; t < reach + 14; t += 0.7) { out.copy(eye).addScaledVector(dir, t); if (out.y < this.ground(out.x, out.z)) break; if (Math.hypot(out.x - p.x, out.z - p.z) > reach) break; } return out; }

  strike(f: Foe, damage: number, from: Vector3, slow = 0) {
    if (!f.alive) return; const crit = Math.random() < this.soul.crit, n = Math.max(1, Math.round(damage * this.soul.power * (this.boon?.power ?? 1) * (0.9 + Math.random() * 0.2) * (crit ? 1.8 : 1))); f.chest(c); this.calm = 0; if (this.boon?.leech) this.soul.heal((n * this.boon.leech) / this.soul.maxHp);
    this.ev.number(c, String(n), crit ? 'crit' : 'hit'); if (slow) f.slow = Math.max(f.slow, slow); if (f.hurt(n, from, this)) { this.fx.burst(c, 60, { color: 0xff3355, speed: 7, life: 1.4, size: 0.16, radius: 0.6 }); this.fx.spawn('ring', { at: f.position.clone().setY(f.position.y + 0.15), scale: 4 * f.type.scale, life: 0.7, color: 0xff2244 }); this.ev.killed(f); }
  }

  /** Damages every enemy around a point. */
  area(at: Vector3, r: number, damage: number, slow = 0): number { let n = 0; for (const f of this.foes) { if (!f.alive) continue; f.chest(a); const dy = Math.abs(a.y - at.y); if (Math.hypot(a.x - at.x, a.z - at.z) < r + f.type.radius && dy < r + f.type.height) { this.strike(f, damage, at, slow); n++; } } return n; }

  /** Damages enemies in front of the player. */
  sweep(reach: number, half: number, damage: number): number {
    let n = 0; if (this.boon?.rage) reach *= 1.5; const p = this.player.position, y = this.player.yaw, fx = Math.sin(y), fz = Math.cos(y);
    for (const f of this.foes) { if (!f.alive) continue; const dx = f.position.x - p.x, dz = f.position.z - p.z, d = Math.hypot(dx, dz); if (d > reach + f.type.radius || Math.abs(f.position.y + f.type.height * 0.5 - p.y - 0.9) > f.type.height * 0.5 + 1.8) continue; if (d > f.type.radius + 0.5 && Math.acos(Math.min(1, Math.max(-1, (dx * fx + dz * fz) / d))) > half) continue; this.strike(f, damage, p); f.chest(b); this.fx.burst(b, 14, { color: 0xffe0b0, speed: 7, life: 0.4, size: 0.1 }); n++; }
    return n;
  }

  hurtPlayer(n: number, at: Vector3): boolean {
    const p = this.player, w = this.ward; if (!this.alive) return false; if (p.invulnerable > 0) { if (p.evading > 0) { p.evading = 0; this.ev.evaded(at); } return false; } this.calm = 0; if (w) { w.block?.(at); if (w.cut >= 1) { p.invulnerable = 0.2; return false; } }
    const d = Math.max(1, Math.round(n * (0.9 + Math.random() * 0.2) * (1 - this.soul.guard) * (1 - this.armour) * (1 - (w?.cut ?? 0)) * (1 - (this.boon?.guard ?? 0)))); a.copy(p.position).setY(p.position.y + 1.5); this.ev.number(a, `-${d}`, 'hurt'); this.fx.burst(a, 16, { color: 0xff5060, speed: 4, life: 0.5, size: 0.09 }); p.model.flash.value = 0.6; this.audio.play('hurt', p.position); this.fx.shake = Math.min(1.3, this.fx.shake + 0.45); p.invulnerable = 0.35;
    if (this.soul.hurt(d)) { this.alive = false; this.ev.fallen(); } else if (!p.busy && !p.flying && p.state === 'ground' && !w) { p.sitting = false; p.act('hit', 0.3, 1.4, 0.3); } return true;
  }

  /** Enemy blow around a point. */
  smite(at: Vector3, r: number, n: number) { const p = this.player.position; if (Math.hypot(p.x - at.x, p.z - at.z) < r + 0.35 && Math.abs(p.y + 0.9 - at.y) < Math.max(2.6, r * 0.8)) this.hurtPlayer(n, at); }

  shoot(o: ShotOptions) {
    const fx = this.fx.spawn(o.kind ?? 'arrow', { at: o.from, scale: o.scale ?? 1, color: o.color, core: o.core, power: o.power ?? 2.4, life: (o.life ?? 3) + (o.delay ?? 0) + 0.3 }); pointAlong(fx.mesh, o.dir); if (o.kind === 'slash') fx.hold = 0.33;
    this.shots.push({ o, pos: o.from.clone(), vel: o.dir.clone().normalize().multiplyScalar(o.speed), age: -(o.delay ?? 0), fx, trail: o.trail ? this.fx.trail(o.color ?? white, o.trail) : null, hit: new Set(), dead: false });
  }

  private impact(s: Shot, solid: boolean) {
    const o = s.o; if (o.splash) { if (o.hostile) this.smite(s.pos, o.splash, o.damage); else this.area(s.pos, o.splash, o.damage, o.slow); }
    this.fx.burst(s.pos, o.splash ? 30 : 12, { color: o.color, speed: o.splash ? 8 : 5, life: 0.55, size: 0.12 }); if (o.sound) this.audio.play(o.sound, s.pos); else this.audio.play('arrowHit', s.pos, 0.7); o.onHit?.(s.pos); if (solid || !o.pierce) s.dead = true;
  }

  update(dt: number) {
    this.calm += dt; if (this.boon && (this.boon.t -= dt) <= 0) this.boon = null; if (this.ward && (this.ward.t -= dt) <= 0) this.ward = null; const run: (() => void)[] = []; this.queue = this.queue.filter((e) => { e.t -= dt; if (e.t <= 0) run.push(e.fn); return e.t > 0; }); for (const f of run) f();
    for (const f of this.foes) f.update(dt, this);
    for (const s of this.shots) {
      s.age += dt; if (s.age < 0) continue; const o = s.o, home = o.home;
      if (home && s.age < 2.2) { if (home === 'player') { a.copy(this.player.position); a.y += 1; } else if (home.alive) home.chest(a); else a.copy(s.pos).add(s.vel); b.copy(a).sub(s.pos).normalize().multiplyScalar(o.speed); s.vel.lerp(b, 1 - Math.exp(-(o.steer ?? 5) * dt)); s.vel.setLength(o.speed); }
      if (o.gravity) s.vel.y -= o.gravity * dt;
      const step = s.vel.length() * dt; c.copy(s.pos); s.pos.addScaledVector(s.vel, dt);
      if (o.hostile) { a.copy(this.player.position); a.y += 0.95; if (seg(c, s.pos, a) < (o.radius ?? 0.4) + 0.45 && this.alive && (this.player.invulnerable <= 0 || this.player.evading > 0)) { if (!o.splash) this.hurtPlayer(o.damage, s.pos); this.impact(s, true); } }
      else for (const f of this.foes) { if (!f.alive || s.hit.has(f)) continue; f.chest(a); const lift = Math.max(0, f.type.height * 0.42 - f.type.radius); a.y += Math.min(lift, Math.max(-lift, s.pos.y - a.y)); if (seg(c, s.pos, a) < (o.radius ?? 0.25) + f.type.radius) { s.hit.add(f); s.pos.lerp(a, 0.3); if (!o.splash) this.strike(f, o.damage, c, o.slow); this.impact(s, false); if (s.dead) break; } }
      if (!s.dead && s.age > 0.04) { const g = this.data.height(s.pos.x, s.pos.z); if (s.pos.y < g) { s.pos.y = g + 0.05; this.impact(s, true); } else if (this.physics.raycast(c, b.copy(s.vel).normalize(), step + 0.05, this.player.collider) < step) this.impact(s, true); }
      if (s.age > (o.life ?? 3)) s.dead = true;
      s.fx.mesh.position.copy(s.pos); pointAlong(s.fx.mesh, s.vel); if (o.spin) { q.setFromAxisAngle(b.set(0, 0, 1), s.age * o.spin); s.fx.mesh.quaternion.multiply(q); } s.trail?.push(s.pos);
    }
    for (const s of this.shots) if (s.dead) { this.fx.kill(s.fx); s.trail?.end(); }
    this.shots = this.shots.filter((s) => !s.dead);
  }

  clear() { for (const s of this.shots) if (s.o.hostile) s.dead = true; this.queue = []; this.boon = null; this.ward = null; }
}

const ab = new Vector3(), ap = new Vector3();
/** Distance from p to the segment x–y. */
export function seg(x: Vector3, y: Vector3, p: Vector3) { ab.copy(y).sub(x); ap.copy(p).sub(x); const t = Math.min(1, Math.max(0, ap.dot(ab) / Math.max(ab.lengthSq(), 1e-9))); return ap.addScaledVector(ab, -t).length(); }
