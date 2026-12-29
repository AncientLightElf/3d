import { Vector3 } from 'three';
import type { Fx, FxOptions, Kind } from '../../fx/Effects';
import type { Sfx } from '../../audio/Audio';
import type { Arena } from '../Arena';
import type { Foe } from '../Foe';

/** Everything a technique needs to know about the moment it is used. */
export interface Cast { a: Arena; foe: Foe | null; aim: Vector3; dir: Vector3; hand: Vector3; feet: Vector3; yaw: number; /** The weapon was still put away. */ sheathed: boolean }
export interface Skill { name: string; qi: number; cooldown: number; reach: number; icon: string; use(c: Cast): void }
/** `attack` returns the pause before the next blow. */
export interface Style { reach: number; skills: readonly [Skill, Skill, Skill, Skill]; attack(c: Cast, combo: number): number }

export const JADE = 0x58f0c8, GOLD = 0xffb640, MOON = 0x8fc6ff, FROST = 0x74d4ff, STORM = 0x9a8cff, FIRE = 0xff6420, BLOOD = 0xff2438, VIOLET = 0x9a4dff, ROSE = 0xff3a7a, SHADE = 0x2fd0a0, CRIMSON = 0xff5a6a;
export const UP = new Vector3(0, 1, 0), v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

export const ground = (a: Arena, p: Vector3, y = 0.12) => p.clone().setY(a.ground(p.x, p.z) + y);
export const spot = (c: Cast) => (c.foe ? ground(c.a, c.foe.position) : ground(c.a, c.aim));
export const heart = (f: Foe) => f.chest(v());
/** A point in front of the player, turning with them. */
export const ahead = (a: Arena, d: number, y = 0, side = 0) => { const q = a.player.yaw, p = a.player.position; return v(p.x + Math.sin(q) * d + Math.cos(q) * side, p.y + y, p.z + Math.cos(q) * d - Math.sin(q) * side); };
export const quake = (a: Arena, k: number) => { a.fx.shake = Math.min(1.5, a.fx.shake + k); };
/** An effect that stays with the player. */
export const worn = (a: Arena, kind: Kind, y: number, o: FxOptions): Fx => { const f = a.fx.spawn(kind, { ...o, at: a.player.position.clone().setY(a.player.position.y + y) }); f.tick = () => f.mesh.position.set(a.player.position.x, a.player.position.y + y, a.player.position.z); return f; };
export const sigil = (c: Cast, color: number, scale: number, life: number) => worn(c.a, 'circle', 0.1, { scale, life, color, power: 1.9 });
export const arc = (a: Arena, scale: number, tilt: number, color: number, life = 0.3, y = 1.15, yaw = a.player.yaw) => { const s = a.fx.spawn('slash', { at: a.player.position.clone().setY(a.player.position.y + y), scale, life, color, power: 2.6 }); s.mesh.rotation.set(0, yaw, tilt, 'YXZ'); return s; };
/** Several parallel cuts, like the marks of a paw. */
export const rake = (a: Arena, scale: number, tilt: number, color: number, n = 4, y = 1.05) => { for (let i = 0; i < n; i++) { const s = arc(a, scale * (0.82 + i * 0.1), tilt, color, 0.32, y + (i - (n - 1) / 2) * 0.16); s.mesh.rotation.x = (i - (n - 1) / 2) * 0.12; } };
export const boom = (a: Arena, at: Vector3, r: number, color: number, core = 0xffffff, sound: Sfx = 'explosion') => { a.fx.spawn('blast', { at, scale: r * 0.75, life: 0.75, color, core, power: 2 }); a.fx.spawn('ring', { at: at.clone().setY(at.y + 0.2), scale: r * 1.5, life: 0.75, color, power: 2.6 }); a.fx.burst(at, Math.min(140, 26 + r * 14), { color, speed: 5 + r * 1.6, life: 1, size: 0.16, up: 1.2, gravity: 1, radius: r * 0.3 }); a.audio.play(sound, at); };
export const near = (a: Arena, p: Vector3, r: number) => a.foes.filter((f) => f.alive && Math.hypot(f.position.x - p.x, f.position.z - p.z) < r + f.type.radius).sort((x, y) => x.position.distanceTo(p) - y.position.distanceTo(p));
/** Rushes the player towards the target and stops short of it by `gap`. */
export const rush = (c: Cast, far: number, seconds: number, gap = 1.2) => { const p = c.a.player, d = c.foe ? Math.max(0, Math.min(far, c.foe.position.distanceTo(p.position) - c.foe.type.radius - gap)) : far * 0.6, l = Math.hypot(c.dir.x, c.dir.z) || 1; p.lunge(((c.dir.x / l) * d) / seconds, p.flying ? (c.dir.y * d) / seconds : 0, ((c.dir.z / l) * d) / seconds, seconds); };
/** Passes straight through the target; everything along the line is hit at the end. */
export const pierce = (c: Cast, far: number, t: number, damage: number, color: number, width = 2.4) => {
  const { a } = c, p = a.player, d = c.foe ? Math.min(far, c.foe.position.distanceTo(p.position) + 3) : far * 0.6, flat = v(c.dir.x, p.flying ? c.dir.y : 0, c.dir.z).normalize(), start = p.position.clone(); p.invulnerable = Math.max(p.invulnerable, t + 0.35); p.lunge((flat.x * d) / t, (flat.y * d) / t, (flat.z * d) / t, t);
  const tr = a.fx.trail(color, 0.9, 26); a.fx.spawn('glow', { at: start, scale: 1.3, life: t + 0.25, color, tick: (f) => { f.mesh.position.copy(p.position).setY(p.position.y + 1); tr.push(f.mesh.position); a.fx.burst(f.mesh.position, 3, { color, speed: 3, life: 0.5, size: 0.1, radius: 0.5 }); } }).done = () => tr.end();
  a.after(t + 0.02, () => { const L = p.position.clone().sub(start), q = L.lengthSq(); for (const f of a.foes) if (f.alive) { const s = heart(f), k = Math.min(1, Math.max(0, s.clone().sub(start).dot(L) / Math.max(q, 1e-3))); if (s.distanceTo(start.clone().addScaledVector(L, k)) < f.type.radius + width) a.strike(f, damage, start, 1.4); } });
  return start;
};

export interface Blow { clip: string; /** Clip seconds until the next blow may start. */ sec: number; /** Clip seconds at which it lands. */ at: number[]; damage: number; reach?: number; half?: number; speed?: number; step?: number; cuts?: [scale: number, tilt: number, color: number, y?: number][]; slow?: number; sound?: Sfx; heavy?: boolean; land?(c: Cast, i: number): void }
/** One strike of a combo. */
export function blow(c: Cast, b: Blow): number {
  const { a } = c, s = (b.speed ?? 1.1) * a.haste, step = b.step ?? 5; a.player.act(b.clip, b.sec / s, s, 0.2);
  if (step) a.player.lunge(c.dir.x * step * (c.foe ? 1.3 : 0.7), a.player.flying ? c.dir.y * 9 : 0, c.dir.z * step * (c.foe ? 1.3 : 0.7), 0.13);
  b.at.forEach((t, i) => a.after(t / s, () => {
    const w = b.cuts?.[i % b.cuts.length]; if (w) arc(a, w[0], w[1], w[2], 0.3, w[3]); a.audio.play(b.sound ?? (b.heavy ? 'heavySlash' : 'slash'), a.player.position, 0.9);
    if (a.sweep(b.reach ?? 3.1, b.half ?? 1.25, b.damage)) { a.audio.play(b.sound === 'orb' ? 'burst' : 'clang', a.player.position, 0.6); quake(a, b.heavy ? 0.4 : 0.14); if (b.slow) for (const f of near(a, a.player.position, b.reach ?? 3.1)) f.slow = Math.max(f.slow, b.slow); }
    b.land?.(c, i);
  }));
  return b.sec / s;
}
