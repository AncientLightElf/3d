import { Vector3 } from 'three';
import { clamp, damp, dampAngle, wrapAngle } from '../core/math';
import type { CharacterModel } from '../player/CharacterModel';
import type { Puppet } from '../npc/Puppet';
import type { Arena } from './Arena';

export type FoeKind = 'iblis' | 'wyrm' | 'krovath' | 'nyxarion' | 'darkelf' | 'dwarf' | 'durnhelm' | 'ogre' | 'thragmor' | 'morvessa' | 'shark' | 'alligator' | 'naga' | 'dino' | 'boar' | 'rat' | 'bear' | 'lioness' | 'hyena' | 'wolf2' | 'buffalo' | 'moose' | 'lizard' | 'tylosaurus' | 'godzilla' | 'ghidorah' | 'kong' | 'cloudmoose' | 'wyvern';
/** How a tamed flyer carries its rider: the saddle bone with an offset, free height it needs, how far it hangs below the rider. */
export interface Flight { bone: string; up: number; ahead: number; clear: number; sink: number; haste: number; mouth: string; wings: boolean }
export interface Move { name: string; range: number; windup: number; total: number; cooldown: number; weight: number; clip?: string; speed?: number; track?: boolean; start?(f: Foe, a: Arena): void; hit(f: Foe, a: Arena): void; phase?: number }
export interface FoeType { kind: FoeKind; label: string; boss: boolean; hp: number; power: number; xp: number; stones: number; scale: number; height: number; radius: number; walk: number; run: number; sight: number; leash: number; respawn: number; hover: number; moves: Move[]; /** Where it lives, for the bestiary. */ habitat: string; model?: string; /** Spring chains of models without clips. */ puppet?: string[]; /** Leaves the player alone until struck. */ passive?: boolean; /** 'wade' walks along the bed. */ swim?: 'fish' | 'both' | 'wade'; tame?: boolean; fly?: Flight }

const up = new Vector3(0, 1, 0), to = new Vector3();

/** An enemy: wanders near home, hunts the player in sight, picks attacks by range, staggers, dissolves and returns later. */
export class Foe {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  yaw = 0;
  hp: number;
  state: 'idle' | 'roam' | 'hunt' | 'attack' | 'stagger' | 'dead' = 'idle';
  move: Move | null = null;
  clock = 0;
  phase = 1;
  taunted = false;
  slow = 0;
  private struck = false;
  private homing = false;
  private timer = 1;
  private rest = 0;
  private goal = new Vector3();
  private age = 0;
  private acc = 0;
  private angry = 0;
  private wet = false;
  private grip: { t: number; at: () => Vector3 } | null = null;

  constructor(readonly type: FoeType, readonly body: CharacterModel | Puppet, readonly home: Vector3) { this.hp = type.hp; this.position.copy(home); this.goal.copy(home); body.root.scale.setScalar(type.scale); this.yaw = Math.random() * 6.28; body.root.position.copy(home); body.teleport(); this.clip('idle'); }

  /** Giants are seen from farther away and take longer to fall. */
  get giant() { return this.type.height > 8; }
  get alive() { return this.state !== 'dead'; }
  /** Marks a foe that fell before its territory was unloaded. */
  bury(wait: number) { this.state = 'dead'; this.hp = 0; this.clock = this.type.respawn - wait; this.root.visible = false; }
  get fighting() { return this.state === 'hunt' || this.state === 'attack' || this.state === 'stagger'; }
  get root() { return this.body.root; }
  chest(out: Vector3) { return out.copy(this.position).addScaledVector(up, this.type.height * 0.58 + this.type.hover); }
  facing(out: Vector3) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  clip(name: string, speed = 1, act = false, fade = 0.2) { if ('play' in this.body) { if (act) this.body.act(name, speed, 0.12); else this.body.play(name, fade, speed); } }

  /** Returns true when this blow kills. */
  hurt(n: number, from: Vector3, a: Arena): boolean {
    if (!this.alive) return false;
    this.hp -= n; this.body.flash.value = 1; if (!this.fighting) { this.homing = false; this.angry = 25; this.alert(a); }
    if (this.hp <= 0) { this.state = 'dead'; this.clock = 0; this.move = null; this.clip('death', 1.1, true); this.velocity.set(0, 0, 0); return true; }
    if (!this.type.boss && this.state !== 'stagger') { this.state = 'stagger'; this.clock = 0; this.move = null; this.clip('hit', 1.4, true); to.copy(this.position).sub(from).setY(0).normalize(); this.velocity.addScaledVector(to, 4); }
    if (this.type.boss && this.phase === 1 && this.hp < this.type.hp * 0.45) { this.phase = 2; a.enraged(this); }
    return false;
  }

  /** Seizes the body for a while; giants and bosses only slow down. */
  seize(t: number, at: () => Vector3): boolean { if (!this.alive) return false; this.slow = Math.max(this.slow, t); if (this.type.boss || this.type.radius > 1.4) return false; this.grip = { t, at }; this.state = 'stagger'; this.move = null; this.clip('hit', 0.5, true); return true; }

  alert(a: Arena) { if (!this.fighting) { this.state = 'hunt'; this.rest = 0.6; } if (!this.taunted) { this.taunted = true; a.taunt(this); } }

  update(dt: number, a: Arena) {
    const p = this.position, pl = a.player.position, d = Math.hypot(pl.x - p.x, pl.z - p.z), root = this.root, sight = this.giant ? 420 : 260; this.age += dt; this.body.flash.value = damp(this.body.flash.value, 0, 9, dt); this.slow -= dt;
    if (this.state === 'dead') { this.clock += dt; const slow = this.giant ? 2.2 : 1; this.body.gone.value = clamp((this.clock / slow - 0.9) / 1.6); root.visible = d < sight && this.clock < 2.6 * slow; if (root.visible) this.body.update(dt, this.velocity); if (this.clock > this.type.respawn && d > 45) this.revive(); return; }
    root.visible = d < sight; if (!root.visible) return;
    this.acc += dt; if (d > 110 && this.acc < 0.08) return; dt = Math.min(this.acc, 0.1); this.acc = 0; this.angry -= dt; this.rest -= dt * (this.phase === 2 ? 1.5 : 1);
    if (this.grip) { const g = this.grip; p.lerp(g.at(), 1 - Math.exp(-14 * dt)); root.position.copy(p); this.velocity.set(0, 0, 0); this.clock = 0; this.body.update(dt, this.velocity); if ((g.t -= dt) <= 0) this.grip = null; return; }
    const far = Math.hypot(p.x - this.home.x, p.z - this.home.z), high = pl.y - p.y, awake = a.alive && !this.homing && far < this.type.leash; if (this.homing) { if (far < 8) this.homing = false; this.hp = Math.min(this.type.hp, this.hp + dt * this.type.hp * 0.25); }
    if (!this.fighting && awake && d < this.type.sight && Math.abs(high) < (this.type.boss ? 26 : 9) && (!this.type.passive || this.angry > 0) && (this.type.swim !== 'fish' || a.depth(pl.x, pl.z) > 0.5)) this.alert(a);
    if (this.fighting && (!a.alive || (far > this.type.leash && this.state === 'hunt') || d > this.type.sight * 2.6 || (this.type.swim === 'fish' && a.depth(pl.x, pl.z) < 0.5) || (this.type.passive && this.angry < 0))) { this.state = 'roam'; this.homing = true; this.goal.copy(this.home); this.timer = 30; this.move = null; if (this.type.boss) { this.taunted = false; } }
    let want = 0; const face = Math.atan2(pl.x - p.x, pl.z - p.z), pace = this.slow > 0 ? 0.45 : 1;
    if (this.state === 'idle') { this.clip('idle'); this.timer -= dt; if (far > 6 || this.timer < 0) { this.timer = 12; this.state = 'roam'; const q = Math.random() * 6.28, r = Math.random() * 9; this.goal.set(this.home.x + Math.sin(q) * r, 0, this.home.z + Math.cos(q) * r); } if (!this.type.boss) this.hp = Math.min(this.type.hp, this.hp + dt * 6); else if (this.timer < 6) this.hp = Math.min(this.type.hp, this.hp + dt * this.type.hp * 0.03); }
    else if (this.state === 'roam') { this.timer -= dt; const gx = this.goal.x - p.x, gz = this.goal.z - p.z; this.yaw = dampAngle(this.yaw, Math.atan2(gx, gz), 4, dt); want = far > 14 ? this.type.run : this.type.walk; if (Math.hypot(gx, gz) < 1.2 || this.timer < 0) { this.state = 'idle'; this.timer = 3 + Math.random() * 5; } }
    else if (this.state === 'stagger') { this.clock += dt; if (this.clock > 0.42) { this.state = 'hunt'; this.rest = Math.max(this.rest, 0.35); } }
    else if (this.state === 'hunt') {
      this.yaw = dampAngle(this.yaw, face, 6, dt); const near = this.type.radius + 1.5; if (d > near) want = d > near + 1.5 ? this.type.run : this.type.walk;
      if (this.rest <= 0) { const list = this.type.moves.filter((m) => d < m.range && (m.phase ?? 1) <= this.phase && (Math.abs(high) < 4 || m.range > 9)); if (list.length) { let w = Math.random() * list.reduce((s, m) => s + m.weight, 0), pick = list[0]; for (const m of list) { w -= m.weight; if (w <= 0) { pick = m; break; } } this.move = pick; this.state = 'attack'; this.clock = 0; this.struck = false; if (pick.clip) this.clip(pick.clip, pick.speed ?? 1, true); pick.start?.(this, a); } }
    }
    if (this.state === 'attack' && this.move) { const m = this.move; this.clock += dt * (this.slow > 0 ? 0.7 : 1); if (this.clock < m.windup || m.track) this.yaw = dampAngle(this.yaw, face, this.clock < m.windup ? 7 : 2, dt); if (!this.struck && this.clock >= m.windup) { this.struck = true; m.hit(this, a); } if (this.clock >= m.total) { this.state = 'hunt'; this.rest = m.cooldown * (0.7 + Math.random() * 0.6); this.move = null; } }
    this.travel(dt, want * pace, a, face); if (this.state === 'hunt' || this.state === 'roam') { const v = Math.hypot(this.velocity.x, this.velocity.z); if (this.wet && v > 0.2) this.clip('swim', 0.6 + v * 0.2); else if (v > 2.4) this.clip('run', 0.6 + v * 0.085 / this.type.scale); else if (v > 0.3) this.clip('walk', Math.max(0.6, v / 1.5 / this.type.scale)); else this.clip(this.state === 'hunt' ? 'combat' : 'idle'); }
    root.position.set(p.x, p.y + this.type.hover * (1 + 0.12 * Math.sin(this.age * 1.4)), p.z); root.rotation.y = this.yaw; this.body.update(dt, this.velocity);
  }

  private travel(dt: number, want: number, a: Arena, face: number) {
    const p = this.position, v = this.velocity, dir = this.state === 'hunt' && Math.abs(wrapAngle(face - this.yaw)) > 1.2 ? 0.2 : 1, k = this.state === 'attack' || this.state === 'stagger' ? 3.2 : 6;
    v.x = damp(v.x, Math.sin(this.yaw) * want * dir, k, dt); v.z = damp(v.z, Math.cos(this.yaw) * want * dir, k, dt);
    for (const f of a.foes) if (f !== this && f.alive) { const dx = p.x - f.position.x, dz = p.z - f.position.z, d = Math.hypot(dx, dz), r = (this.type.radius + f.type.radius) * 1.1; if (d < r && d > 1e-3) { v.x += (dx / d) * (r - d) * 8 * dt; v.z += (dz / d) * (r - d) * 8 * dt; } }
    const x = p.x + v.x * dt, z = p.z + v.z * dt; if (a.walkable(x, z, this)) { p.x = x; p.z = z; } else if (a.walkable(x, p.z, this)) p.x = x; else if (a.walkable(p.x, z, this)) p.z = z; else { v.multiplyScalar(0.5); if (this.state === 'roam') this.timer = 0; }
    const y = a.level(this); this.wet = !!this.type.swim && y > a.bed(p.x, p.z) + 0.3 && ('has' in this.body ? this.body.has('swim') : false); p.y = damp(p.y, y, this.type.swim ? 5 : 18, dt);
  }

  /** Moves the body directly, for lunges and teleports. */
  warp(x: number, z: number, a: Arena) { if (!a.walkable(x, z, this)) return; this.position.set(x, a.level(this, x, z), z); this.root.position.copy(this.position); this.body.teleport(); }

  private revive() { this.state = 'idle'; this.grip = null; this.homing = false; this.hp = this.type.hp; this.phase = 1; this.taunted = false; this.slow = 0; this.position.copy(this.home); this.body.gone.value = 0; this.velocity.set(0, 0, 0); this.body.teleport(); this.clip('idle'); }
}
