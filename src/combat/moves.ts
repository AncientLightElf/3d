import { Vector3 } from 'three';
import type { Arena } from './Arena';
import type { Foe, FoeKind, FoeType, Move } from './Foe';

const RED = 0xff2a3c, EMBER = 0xff6a22, VIOLET = 0x9a4dff, TEAL = 0x2fd0a0, GOLD = 0xffb640, DUST = 0xd0a070, ROSE = 0xff3a7a, POISON = 0x8cf02a, f3 = new Vector3(), UP = new Vector3(0, 1, 0);
const front = (f: Foe, d: number, y = 0.1) => { f.facing(f3); return f.position.clone().addScaledVector(f3, d).setY(f.position.y + y); };
const lead = (a: Arena, t: number) => a.player.position.clone().addScaledVector(a.player.velocity, t);
/** Shows where a blow will land. */
const warn = (a: Arena, at: Vector3, r: number, life: number, color = RED) => { const p = at.clone(); p.y = a.ground(p.x, p.z) + 0.12; a.fx.spawn('circle', { at: p, scale: r, life, color, core: 0xffc0a0, power: 1.8 }); return p; };
const muzzle = (f: Foe, a: Arena) => { const from = f.chest(new Vector3()), aim = a.player.position.clone(); aim.y += 1; f.facing(f3); from.addScaledVector(f3, f.type.radius + 0.3); return { from, dir: aim.sub(from).normalize() }; };
const slash = (f: Foe, a: Arena, color: number, scale: number, tilt: number, y = 1.2) => { const s = a.fx.spawn('slash', { at: f.position.clone().setY(f.position.y + y * f.type.scale), scale, life: 0.34, color, power: 2.4 }); s.mesh.rotation.set(0, f.yaw, tilt, 'YXZ'); };

const melee = (name: string, clip: string, speed: number, range: number, windup: number, total: number, damage: number, color: number, tilt: number, weight = 3): Move => ({
  name, clip, speed, range, windup, total, cooldown: 1.0, weight,
  hit: (f, a) => { slash(f, a, color, range * 0.95, tilt); a.audio.play('heavySlash', f.position, 0.7); a.smite(front(f, range * 0.5, 1), range * 0.62, damage); f.facing(f3); f.velocity.addScaledVector(f3, 5); },
});

const slam = (radius: number, damage: number, color: number, windup = 0.86, ahead = 2.2): Move => ({
  name: 'slam', clip: 'mine', speed: 0.75, range: radius + ahead + 0.8, windup, total: windup + 0.64, cooldown: 2.2, weight: 2,
  start: (f, a) => { warn(a, front(f, ahead), radius, windup + 0.09); a.audio.play('growl', f.position, 1); },
  hit: (f, a) => { const p = front(f, ahead, 0.15); a.fx.spawn('ring', { at: p, scale: radius * 1.5, life: 0.8, color }); a.fx.spawn('blast', { at: p, scale: radius * 0.7, life: 0.8, color, core: 0xffd090, power: 1.6 }); a.fx.burst(p, 70, { color, speed: 12, life: 1, size: 0.2, gravity: 1, up: 1.4, radius: radius * 0.4 }); a.audio.play('slam', p); a.fx.shake = Math.min(1.4, a.fx.shake + 0.9); a.smite(p, radius, damage); },
});

/** Burning pillars that chase the player's path. */
const pillars = (n: number, gap: number, r: number, damage: number, color: number, clip: string, phase = 1): Move => ({
  name: 'pillars', clip, speed: 0.9, range: 34, windup: 0.8, total: 1.7, cooldown: 3.4, weight: 2, phase,
  start: (f, a) => { a.audio.play('dark', f.position, 1.2); a.fx.spawn('circle', { at: f.position.clone().setY(f.position.y + 0.12), scale: 3 * f.type.scale, life: 1.6, color, power: 1.8 }); },
  hit: (_f, a) => { for (let i = 0; i < n; i++) a.after(i * gap, () => { const p = warn(a, lead(a, 0.5).add(new Vector3((Math.random() - 0.5) * i * 0.8, 0, (Math.random() - 0.5) * i * 0.8)), r, 0.85, color); a.after(0.75, () => { a.fx.spawn('pillar', { at: p.clone().setY(p.y + 5), scale: [r * 0.8, 10, r * 0.8], life: 0.8, color, power: 2.6 }); a.fx.burst(p, 36, { color, speed: 9, life: 0.9, size: 0.17, up: 2 }); a.audio.play('burst', p, 0.9); a.smite(p, r, damage); }); }); },
});

const orbs = (n: number, damage: number, color: number, clip: string, speed: number, scale: number): Move => ({
  name: 'orbs', clip, speed: 1, range: 36, windup: 0.55, total: 1.3, cooldown: 2.4, weight: 2,
  hit: (f, a) => { const { from, dir } = muzzle(f, a); a.audio.play('dark', from); for (let i = 0; i < n; i++) { const s = n > 1 ? (i / (n - 1) - 0.5) * 1.5 : 0, d = dir.clone().applyAxisAngle(new Vector3(0, 1, 0), s); d.y += 0.12 + Math.random() * 0.1; a.shoot({ from: from.clone(), dir: d, speed, damage, kind: 'orb', scale, color, power: 1.8, radius: scale, home: 'player', steer: n > 1 ? 2.1 : 1.5, life: 4, trail: scale * 1.6, hostile: true, sound: 'burst' }); } },
});

const charge = (distance: number, damage: number, color: number): Move => ({
  name: 'charge', clip: 'thrust', speed: 0.55, range: distance, windup: 0.5, total: 1.2, cooldown: 2.6, weight: 2,
  start: (f, a) => { a.audio.play('growl', f.position); for (let i = 1; i <= 4; i++) warn(a, front(f, (distance * i) / 4.4), 1.3, 0.55, color); },
  hit: (f, a) => { f.facing(f3); f.velocity.set(f3.x * distance * 2.6, 0, f3.z * distance * 2.6); a.audio.play('heavySlash', f.position); for (let i = 0; i < 6; i++) a.after(i * 0.07, () => { a.fx.burst(f.chest(new Vector3()), 12, { color, speed: 4, life: 0.6, size: 0.16 }); a.smite(f.position.clone().setY(f.position.y + 1), f.type.radius + 1.2, damage); }); },
});

/** Jaws and claws: no glowing arc, just impact. */
const bite = (range: number, damage: number): Move => ({
  name: 'bite', clip: 'slash', speed: 1.15, range, windup: 0.34, total: 0.95, cooldown: 1.1, weight: 3,
  hit: (f, a) => { const p = front(f, range * 0.55, f.type.height * 0.5); a.audio.play('slash', p, 0.6); a.smite(p, range * 0.6, damage); f.facing(f3); f.velocity.addScaledVector(f3, 4); },
});
const rush = (distance: number, damage: number): Move => ({
  name: 'rush', clip: 'thrust', speed: 0.8, range: distance, windup: 0.5, total: 1.15, cooldown: 2.4, weight: 1.6,
  start: (f, a) => a.audio.play('growl', f.position, 0.8),
  hit: (f, a) => { f.facing(f3); f.velocity.set(f3.x * distance * 1.9, 0, f3.z * distance * 1.9); for (let i = 0; i < 5; i++) a.after(i * 0.08, () => { if (f.alive) a.smite(f.position.clone().setY(f.position.y + 0.8), f.type.radius + 1.1, damage); }); },
});

/** Swords fall in a ring around the player. */
const swordfall = (n: number, damage: number, color: number, phase = 1): Move => ({
  name: 'swordfall', clip: 'skyward', speed: 1, range: 40, windup: 0.95, total: 1.7, cooldown: 4, weight: 2, phase,
  start: (f, a) => { a.audio.play('dark', f.position, 1.2); a.fx.spawn('circle', { at: f.position.clone().setY(f.position.y + 6 * f.type.scale), scale: 5, life: 2.6, color, power: 1.6 }); },
  hit: (_f, a) => { for (let i = 0; i < n; i++) a.after(i * 0.13, () => { const g = lead(a, 0.55).add(new Vector3((Math.random() - 0.5) * 7, 0, (Math.random() - 0.5) * 7)), p = warn(a, g, 1.3, 0.75, color), from = p.clone().add(new Vector3((Math.random() - 0.5) * 5, 17, (Math.random() - 0.5) * 5)); a.shoot({ from, dir: p.clone().sub(from), speed: 30, damage, kind: 'sword', scale: 2.4, color, radius: 0.6, splash: 1.5, trail: 0.4, hostile: true, delay: 0.15, sound: 'clang' }); }); },
});

/** Three rotating scythe crescents, then the boss reappears beside the player. */
const crescent = (damage: number): Move => ({
  name: 'sweep', clip: 'cleave', speed: 0.5, range: 22, windup: 0.62, total: 1.35, cooldown: 1.8, weight: 4,
  hit: (f, a) => { a.audio.play('heavySlash', f.position, 1.2); slash(f, a, VIOLET, 6, 0.35, 0.55); a.smite(front(f, 2.6, 1), 4.2, damage * 1.2); const { from, dir } = muzzle(f, a); for (const s of [-0.42, 0, 0.42]) a.shoot({ from: from.clone(), dir: dir.clone().applyAxisAngle(new Vector3(0, 1, 0), s), speed: 19, damage, kind: 'slash', scale: 2.4, color: VIOLET, core: 0xffc8ff, radius: 1.3, life: 1.6, hostile: true, power: 2.6, sound: 'burst' }); },
});
const blink = (damage: number): Move => ({
  name: 'blink', clip: 'cleave2', speed: 0.42, range: 60, windup: 0.7, total: 1.5, cooldown: 2, weight: 2,
  start: (f, a) => { a.audio.play('dark', f.position, 1.3); a.fx.spawn('blast', { at: f.chest(new Vector3()), scale: 3, life: 0.6, color: VIOLET }); a.after(0.25, () => { if (!f.alive) return; const p = a.player.position, q = Math.random() * 6.28; for (let i = 0; i < 8; i++) { const x = p.x + Math.sin(q + i) * 4.2, z = p.z + Math.cos(q + i) * 4.2; if (a.walkable(x, z) && Math.hypot(x - f.home.x, z - f.home.z) < f.type.leash) { f.warp(x, z, a); f.yaw = Math.atan2(p.x - x, p.z - z); break; } } a.fx.spawn('blast', { at: f.chest(new Vector3()), scale: 3, life: 0.6, color: VIOLET }); }); },
  hit: (f, a) => { slash(f, a, VIOLET, 5.4, -0.3, 0.5); a.audio.play('heavySlash', f.position, 1.2); a.smite(front(f, 2.2, 1), 4, damage); },
});
const eclipse = (damage: number): Move => ({
  name: 'eclipse', clip: 'raise', speed: 0.4, range: 60, windup: 1.6, total: 3.4, cooldown: 6, weight: 3, phase: 2,
  start: (f, a) => { warn(a, f.position, 15, 2.4, VIOLET); a.audio.play('gong', f.position, 1.4); a.fx.spawn('orb', { at: f.position.clone().setY(f.position.y + 9), scale: 0.4, life: 3.2, color: VIOLET, core: 0x14001e, power: 2.6, tick: (x) => x.mesh.scale.setScalar(Math.min(3.6, 0.4 + x.age * 2)) }); },
  hit: (f, a) => { const c = f.position.clone(); for (let w = 0; w < 3; w++) a.after(w * 0.55, () => { a.audio.play('explosion', c, 0.9); a.fx.shake = 1.1; a.fx.spawn('ring', { at: c.clone().setY(c.y + 0.3), scale: 9 + w * 5, life: 0.9, color: VIOLET, power: 3 }); const r0 = 2 + w * 5, d = Math.hypot(a.player.position.x - c.x, a.player.position.z - c.z); if (d < r0 + 5.2 && d > r0 - 2 && a.player.position.y < c.y + 1.4) a.hurtPlayer(damage, c); for (let i = 0; i < 12; i++) { const q = (i / 12) * 6.28, p = c.clone().add(new Vector3(Math.sin(q) * (r0 + 2.5), 0, Math.cos(q) * (r0 + 2.5))); p.y = a.ground(p.x, p.z); a.fx.spawn('pillar', { at: p.clone().setY(p.y + 4), scale: [0.8, 8, 0.8], life: 0.7, color: VIOLET }); } }); },
});

/** A solid shaft of light between two points. */
const ray = (a: Arena, from: Vector3, to: Vector3, r: number, color: number, life: number) => { const d = to.clone().sub(from), L = d.length(), at = from.clone().lerp(to, 0.5), q = d.divideScalar(L); for (const k of [1, 0.45]) a.fx.spawn('pillar', { at, scale: [r * k, L, r * k], life, color: k < 1 ? 0xffffff : color, core: 0xffffff, power: 3 }).mesh.quaternion.setFromUnitVectors(UP, q); };
/** A beam from the mouth that walks along the ground towards the player. */
const breath = (reach: number, damage: number, color: number, mouth: [number, number], solid = false): Move => ({
  name: 'breath', clip: 'cast', speed: 1, range: reach, windup: 1.25, total: 2.8, cooldown: 3.6, weight: 2.4,
  start: (f, a) => { a.audio.play('dark', f.position, 1.4); for (let i = 0; i < 6; i++) a.after(0.2 + i * 0.16, () => { if (f.alive) a.fx.spawn('glow', { at: front(f, mouth[0], mouth[1]), scale: 1 + i * 0.6, life: 0.3, color, power: 2.4 }); }); warn(a, lead(a, 0.6), 2.6, 1.3, color); },
  hit: (f, a) => {
    const aim = lead(a, 0.3), near = front(f, f.type.radius + 4, 0), n = 16; a.audio.play('explosion', f.position, 1.2); a.fx.shake = Math.min(1.2, a.fx.shake + 0.6);
    for (let i = 0; i < n; i++) a.after(i * 0.065, () => { if (!f.alive) return; const to = near.clone().lerp(aim, Math.min(1.35, (i / n) * 1.6)); to.y = a.ground(to.x, to.z) + 0.3; const from = front(f, mouth[0], mouth[1]); if (solid) ray(a, from, to, 1.1, color, 0.22); else a.fx.bolt(from, to, color, 3.4, 0.2); a.fx.spawn('glow', { at: from, scale: 3, life: 0.14, color, power: 2.6 }); a.fx.spawn('blast', { at: to, scale: 2.8, life: 0.6, color, core: 0xffffff, power: 2 }); a.fx.burst(to, 14, { color, speed: 9, life: 0.7, size: 0.18, up: 1.6 }); a.smite(to, 2.8, damage); });
  },
});
/** Lightning called down around the player. */
const storm = (n: number, damage: number, color: number, phase = 1): Move => ({
  name: 'storm', clip: 'cast', speed: 1, range: 60, windup: 1.2, total: 2.6, cooldown: 3.6, weight: 2, phase,
  start: (f, a) => { a.audio.play('roar', f.position, 1.2); },
  hit: (_f, a) => { for (let i = 0; i < n; i++) a.after(i * 0.22, () => { const p = warn(a, lead(a, 0.55).add(new Vector3((Math.random() - 0.5) * Math.min(12, i * 1.6), 0, (Math.random() - 0.5) * Math.min(12, i * 1.6))), 2.4, 0.8, color); a.after(0.75, () => { a.fx.bolt(p.clone().add(new Vector3((Math.random() - 0.5) * 8, 34, (Math.random() - 0.5) * 8)), p, color, 2.4, 0.3); a.fx.spawn('blast', { at: p, scale: 2.4, life: 0.6, color, core: 0xffffff, power: 2 }); a.audio.play('burst', p, 1); a.smite(p, 2.4, damage); }); }); },
});
/** A roar whose ring throws back anyone standing on the ground nearby. */
const roar = (radius: number, damage: number, color: number): Move => ({
  name: 'roar', clip: 'cast', speed: 1, range: radius, windup: 1.3, total: 2.7, cooldown: 4, weight: 1.6,
  start: (f, a) => { warn(a, f.position, radius, 1.4, color); a.audio.play('roar', f.position, 1.5); },
  hit: (f, a) => { for (let i = 0; i < 3; i++) a.after(i * 0.28, () => { a.fx.spawn('ring', { at: f.position.clone().setY(f.position.y + 0.3), scale: radius * (0.7 + i * 0.25), life: 0.8, color, power: 2.4 }); a.audio.play('slam', f.position); a.fx.shake = Math.min(1.2, a.fx.shake + 0.5); }); a.smite(f.position.clone().setY(f.position.y + 0.5), radius, damage); },
});
const boulder = (n: number, damage: number): Move => ({
  name: 'boulder', clip: 'mine', speed: 1, range: 42, windup: 1.18, total: 2.1, cooldown: 3, weight: 2,
  hit: (f, a) => { for (let i = 0; i < n; i++) { const from = front(f, f.type.radius + 1, f.type.height * 0.85), to = lead(a, 0.9).add(new Vector3((Math.random() - 0.5) * i * 5, 0, (Math.random() - 0.5) * i * 5)), p = warn(a, to, 3, 1.1, DUST); a.shoot({ from, dir: p.clone().sub(from), speed: Math.max(18, from.distanceTo(p) / 0.9), damage, kind: 'orb', scale: 1.5, color: 0x8a7a66, core: 0x5c5148, power: 0.7, radius: 1.2, splash: 3, trail: 0.6, life: 3, hostile: true, sound: 'slam' }); } },
});

export const FOES: Record<FoeKind, FoeType> = {
  iblis: { kind: 'iblis', label: 'Iblis Darah', boss: false, hp: 90, power: 1, xp: 16, stones: 0, scale: 1, height: 1.95, radius: 0.55, walk: 1.5, run: 5.6, sight: 24, leash: 46, respawn: 70, hover: 0, habitat: 'Demon Camp, gerbang lembah, dan dunia iblis', moves: [melee('claw', 'slash', 1.15, 2.6, 0.3, 0.8, 9, RED, 0.5), melee('claw2', 'slash2', 1.15, 2.7, 0.32, 0.85, 10, RED, -0.5), { ...orbs(1, 8, EMBER, 'cast', 13, 0.35), weight: 0.8 }] },
  wyrm: { kind: 'wyrm', label: 'Ksatria Wyrm', boss: true, hp: 2000, power: 1.6, xp: 160, stones: 6, scale: 1.12, height: 2.3, radius: 0.75, walk: 1.7, run: 6.2, sight: 26, leash: 44, respawn: 300, hover: 0, habitat: 'Mist Gate dan dunia iblis', moves: [melee('cut', 'slash', 0.9, 4, 0.4, 1.05, 17, RED, 0.6), melee('cut2', 'slash3', 0.9, 4.2, 0.55, 1.25, 21, RED, 1.35), charge(13, 20, RED), swordfall(6, 16, RED), swordfall(12, 17, RED, 2)] },
  krovath: { kind: 'krovath', label: 'Krovath, Raja Iblis Bertanduk', boss: true, hp: 5200, power: 2, xp: 320, stones: 12, scale: 1.62, height: 3.1, radius: 1.15, walk: 1.9, run: 6.6, sight: 28, leash: 44, respawn: 360, hover: 0, habitat: 'Quiet Court dan dunia iblis', moves: [melee('claw', 'slash', 0.8, 4.6, 0.45, 1.1, 24, EMBER, 0.4), melee('claw2', 'slash2', 0.8, 4.6, 0.45, 1.15, 26, EMBER, -0.4), slam(5.5, 34, EMBER), charge(16, 28, EMBER), pillars(5, 0.4, 1.9, 24, EMBER, 'cast'), pillars(10, 0.28, 2.1, 26, EMBER, 'skyward', 2)] },
  nyxarion: { kind: 'nyxarion', label: 'Nyxarion, Kaisar Gerhana Ungu', boss: true, hp: 12500, power: 2.6, xp: 700, stones: 30, scale: 1, height: 2.8, radius: 1.1, walk: 2.2, run: 7, sight: 36, leash: 40, respawn: 480, hover: 0, habitat: 'Celestial Peak', moves: [crescent(28), blink(34), orbs(5, 24, VIOLET, 'cast', 12, 0.5), pillars(8, 0.3, 2, 28, VIOLET, 'cast'), eclipse(44)] },

  darkelf: { kind: 'darkelf', label: 'Elf Bayangan', boss: false, hp: 210, power: 1.3, xp: 34, stones: 1, scale: 1, height: 1.75, radius: 0.5, walk: 1.5, run: 6.4, sight: 15, leash: 24, respawn: 90, hover: 0, habitat: 'Rumah pohon di Pohon Dunia', moves: [melee('stab', 'slash', 1.3, 2.6, 0.26, 0.7, 14, TEAL, 0.4), melee('stab2', 'slash2', 1.3, 2.7, 0.28, 0.72, 15, TEAL, -0.6), { ...orbs(3, 9, TEAL, 'cast', 15, 0.26), weight: 1.2 }] },
  dwarf: { kind: 'dwarf', label: 'Prajurit Dwarf', boss: false, model: 'durnhelm', hp: 240, power: 1.2, xp: 30, stones: 1, scale: 0.92, height: 1.35, radius: 0.55, walk: 1.2, run: 4.6, sight: 14, leash: 40, respawn: 90, hover: 0, habitat: 'Gua dwarf', moves: [melee('chop', 'slash', 1, 2.6, 0.36, 0.95, 15, GOLD, 0.5), melee('chop2', 'slash3', 1, 2.8, 0.5, 1.15, 19, GOLD, 1.4)] },
  durnhelm: { kind: 'durnhelm', label: 'Durnhelm, Raja Penempa', boss: true, hp: 4200, power: 2, xp: 320, stones: 12, scale: 1.65, height: 2.4, radius: 1, walk: 1.6, run: 5.4, sight: 20, leash: 40, respawn: 330, hover: 0, habitat: 'Tungku besar di gua dwarf', moves: [melee('chop', 'slash', 0.85, 4, 0.45, 1.1, 24, GOLD, 0.5), melee('chop2', 'slash3', 0.85, 4.2, 0.6, 1.3, 28, GOLD, 1.4), slam(5.2, 32, EMBER), pillars(5, 0.35, 1.8, 24, EMBER, 'cast'), pillars(9, 0.28, 2, 26, EMBER, 'skyward', 2)] },
  ogre: { kind: 'ogre', label: 'Ogre', boss: false, hp: 520, power: 1.6, xp: 60, stones: 2, scale: 1, height: 3, radius: 1.05, walk: 1.5, run: 5, sight: 24, leash: 46, respawn: 110, hover: 0, habitat: 'Benteng ogre', moves: [melee('club', 'slash', 0.8, 4.2, 0.5, 1.25, 24, DUST, 0.5), slam(4, 28, DUST)] },
  thragmor: { kind: 'thragmor', label: 'Thragmor, Kepala Suku Ogre', boss: true, hp: 6600, power: 2.2, xp: 460, stones: 16, scale: 1.5, height: 3.8, radius: 1.35, walk: 1.8, run: 6, sight: 28, leash: 44, respawn: 360, hover: 0, habitat: 'Pusat benteng ogre', moves: [melee('club', 'slash', 0.8, 5, 0.48, 1.2, 28, RED, 0.5), melee('club2', 'slash2', 0.8, 5, 0.48, 1.2, 30, RED, -0.5), slam(6.4, 38, DUST), charge(16, 32, RED), { ...slam(9, 44, RED), phase: 2, weight: 3 }] },
  morvessa: { kind: 'morvessa', label: 'Morvessa, Ratu Mawar Duri', boss: true, hp: 8200, power: 2.3, xp: 560, stones: 20, scale: 1, height: 2.4, radius: 0.95, walk: 2, run: 6, sight: 30, leash: 42, respawn: 400, hover: 0, habitat: 'Kebun duri merah', moves: [orbs(5, 22, ROSE, 'cast', 13, 0.42), pillars(7, 0.3, 1.9, 26, ROSE, 'cast'), pillars(14, 0.2, 1.9, 26, ROSE, 'cast', 2), { ...blink(28), clip: 'hex1', speed: 0.3 }] },
  shark: { kind: 'shark', label: 'Hiu Danau', boss: false, hp: 420, power: 1.5, xp: 46, stones: 1, scale: 0.8, height: 1.3, radius: 1.2, walk: 2.4, run: 7, sight: 30, leash: 80, respawn: 110, hover: 0, swim: 'fish', habitat: 'Perairan dalam di sekitar Jade Islet', moves: [bite(4.2, 24), rush(10, 26)] },
  alligator: { kind: 'alligator', label: 'Buaya Rawa', boss: false, hp: 280, power: 1.3, xp: 32, stones: 1, scale: 1.05, height: 0.95, radius: 0.95, walk: 1.1, run: 5, sight: 13, leash: 34, respawn: 90, hover: 0, swim: 'both', tame: true, habitat: 'Tepi sungai dan danau', moves: [bite(3.6, 19), rush(8, 20)] },
  naga: { kind: 'naga', label: 'Naga Rawa', model: 'snake', boss: true, hp: 3700, power: 1.9, xp: 280, stones: 11, scale: 1.5, height: 3.6, radius: 1.3, walk: 1.8, run: 6, sight: 24, leash: 40, respawn: 330, hover: 0, swim: 'both', habitat: 'Rawa di hulu sungai', moves: [bite(5, 25), rush(13, 27), { ...orbs(3, 18, POISON, 'mine', 14, 0.45), name: 'venom' }, { ...pillars(8, 0.28, 1.9, 22, POISON, 'mine', 2), name: 'geyser' }] },
  dino: { kind: 'dino', label: 'Raptor Purba', boss: false, hp: 480, power: 1.5, xp: 56, stones: 1, scale: 1.1, height: 2.5, radius: 1.05, walk: 1.8, run: 8, sight: 28, leash: 56, respawn: 110, hover: 0, tame: true, habitat: 'Lembah dinosaurus', moves: [bite(4, 24), rush(12, 26)] },
  boar: { kind: 'boar', label: 'Babi Hutan', boss: false, hp: 140, power: 1, xp: 14, stones: 0, scale: 0.72, height: 1.2, radius: 0.7, walk: 1.2, run: 6.4, sight: 9, leash: 40, respawn: 70, hover: 0, tame: true, habitat: 'Bukit babi hutan di selatan', moves: [bite(2.6, 9), rush(9, 13)] },
  rat: { kind: 'rat', label: 'Tikus Gua', boss: false, hp: 50, power: 0.7, xp: 7, stones: 0, scale: 1.1, height: 0.65, radius: 0.45, walk: 1.2, run: 5.4, sight: 10, leash: 28, respawn: 60, hover: 0, tame: true, habitat: 'Lorong gua dwarf', moves: [bite(1.9, 5)] },
  bear: { kind: 'bear', label: 'Beruang Gunung', boss: false, hp: 340, power: 1.3, xp: 34, stones: 1, scale: 1.2, height: 1.5, radius: 0.95, walk: 1.2, run: 6.6, sight: 14, leash: 44, respawn: 90, hover: 0, tame: true, habitat: 'Hutan beruang di utara', moves: [bite(3.2, 17), { ...slam(3, 21, DUST), windup: 0.7 }] },
  lioness: { kind: 'lioness', label: 'Singa Betina', boss: false, hp: 180, power: 1.2, xp: 22, stones: 0, scale: 1.05, height: 1.2, radius: 0.75, walk: 1.4, run: 8.4, sight: 20, leash: 50, respawn: 80, hover: 0, tame: true, habitat: 'Padang savana', moves: [bite(2.8, 13), rush(10, 15)] },
  hyena: { kind: 'hyena', label: 'Hyena', boss: false, hp: 95, power: 1, xp: 13, stones: 0, scale: 1, height: 1.05, radius: 0.6, walk: 1.4, run: 7.4, sight: 18, leash: 46, respawn: 70, hover: 0, tame: true, habitat: 'Padang savana', moves: [bite(2.4, 9)] },
  wolf2: { kind: 'wolf2', label: 'Serigala Puncak', boss: false, hp: 130, power: 1.1, xp: 16, stones: 0, scale: 1.15, height: 1.2, radius: 0.65, walk: 1.5, run: 8.2, sight: 22, leash: 52, respawn: 70, hover: 0, tame: true, habitat: 'Puncak serigala', moves: [bite(2.6, 10), rush(9, 12)] },
  buffalo: { kind: 'buffalo', label: 'Kerbau Liar', boss: false, hp: 260, power: 1.2, xp: 20, stones: 0, scale: 1, height: 1.6, radius: 1, walk: 0.9, run: 6.8, sight: 16, leash: 50, respawn: 90, hover: 0, passive: true, tame: true, habitat: 'Padang savana', moves: [bite(3, 13), rush(11, 18)] },
  moose: { kind: 'moose', label: 'Rusa Raksasa', boss: false, hp: 230, power: 1.1, xp: 19, stones: 0, scale: 1, height: 2.2, radius: 0.95, walk: 1, run: 7, sight: 16, leash: 50, respawn: 90, hover: 0, passive: true, tame: true, habitat: 'Padang rusa di utara', moves: [bite(3.1, 13), rush(10, 16)] },
  cloudmoose: { kind: 'cloudmoose', label: 'Rusa Awan', model: 'moose', boss: false, hp: 150, power: 1, xp: 24, stones: 1, scale: 1.05, height: 2.3, radius: 0.95, walk: 1, run: 7, sight: 14, leash: 50, respawn: 60, hover: 0, passive: true, tame: true, habitat: 'Padang awan dekat Spirit Spring', moves: [bite(3.1, 9), rush(10, 11)], fly: { bone: 'spine', up: 0.42, ahead: -0.05, clear: 1.5, sink: 1.1, haste: 1, mouth: 'head', wings: false } },
  wyvern: { kind: 'wyvern', label: 'Wyvern Badai', model: 'ghidorah', boss: false, hp: 1100, power: 1.7, xp: 120, stones: 4, scale: 0.36, height: 3.4, radius: 1.35, walk: 1.8, run: 7.4, sight: 26, leash: 60, respawn: 150, hover: 0, tame: true, habitat: 'Tebing Falls Overlook di barat laut', moves: [{ ...bite(4.2, 22), windup: 0.7, total: 1.4, speed: 1 }, { ...rush(13, 24), speed: 1, windup: 0.7 }, { ...orbs(3, 16, GOLD, 'cast', 17, 0.4), windup: 1, total: 2.2 }], fly: { bone: 'BodySpine_02', up: 0.42, ahead: 0.1, clear: 1.6, sink: 2.2, haste: 1.35, mouth: 'Head_07', wings: true } },
  lizard: { kind: 'lizard', label: 'Kadal Purba', boss: false, hp: 390, power: 1.4, xp: 46, stones: 1, scale: 1, height: 1.2, radius: 1.1, walk: 1.5, run: 8.2, sight: 24, leash: 54, respawn: 100, hover: 0, habitat: 'Ngarai kadal di timur laut', moves: [bite(4.2, 20), rush(12, 22), { ...bite(9, 17), name: 'tongue', clip: 'mine', speed: 1.9, windup: 0.7, total: 1.4, cooldown: 2.2, weight: 1.6 }] },
  tylosaurus: { kind: 'tylosaurus', label: 'Tylosaurus, Penguasa Danau', boss: true, hp: 4600, power: 2, xp: 360, stones: 12, scale: 1, height: 3.4, radius: 2.4, walk: 2.6, run: 8.6, sight: 34, leash: 90, respawn: 330, hover: 0, swim: 'fish', habitat: 'Palung terdalam danau Jade Islet', moves: [{ ...bite(7.5, 28), windup: 0.42, total: 1.3 }, { ...rush(18, 30), total: 1.5 }, { ...slam(6.5, 32, 0x6fd0ff, 0.95, 3), name: 'splash', clip: 'mine' }, { ...orbs(3, 22, 0x6fd0ff, 'slash', 15, 0.6), name: 'jet' }] },
  godzilla: { kind: 'godzilla', label: 'Godzilla, Raja Para Titan', boss: true, hp: 28000, power: 2.8, xp: 950, stones: 40, scale: 1, height: 16, radius: 4.2, walk: 2.2, run: 6.6, sight: 48, leash: 80, respawn: 540, hover: 0, swim: 'wade', habitat: 'Tepian Titan di hulu sungai', moves: [{ ...melee('claw', 'slash', 1, 11, 0.7, 1.5, 30, ROSE, 0.5), weight: 2.6 }, slam(8, 40, DUST, 1.18, 6), { ...rush(20, 34), speed: 1, windup: 0.68, total: 1.7 }, breath(46, 30, 0xff5ac8, [8, 13.6], true), { ...pillars(10, 0.26, 2.4, 32, 0xff5ac8, 'cast', 2), windup: 1.2, total: 2.7 }] },
  ghidorah: { kind: 'ghidorah', label: 'Ghidorah, Naga Badai', boss: true, hp: 22000, power: 2.7, xp: 860, stones: 36, scale: 1, height: 11, radius: 3.6, walk: 3, run: 8.4, sight: 50, leash: 84, respawn: 540, hover: 0, habitat: 'Puncak Badai di barat daya', moves: [{ ...bite(9, 30), speed: 1, windup: 0.7, total: 1.5 }, { ...rush(22, 32), speed: 1, windup: 0.75, total: 1.7 }, slam(9, 36, GOLD, 1.2, 3), breath(48, 28, GOLD, [7, 9]), storm(7, 28, GOLD), storm(14, 28, GOLD, 2)] },
  kong: { kind: 'kong', label: 'Kong, Raja Rimba', boss: true, hp: 18000, power: 2.5, xp: 780, stones: 30, scale: 1, height: 10.6, radius: 2.8, walk: 2.2, run: 8.4, sight: 44, leash: 70, respawn: 500, hover: 0, habitat: 'Rimba Kong di selatan Pohon Dunia', moves: [{ ...melee('punch', 'slash', 1, 8.5, 0.7, 1.5, 28, DUST, 0.5), weight: 2.6 }, slam(7.5, 38, DUST, 1.18, 4.5), { ...rush(18, 32), speed: 1, windup: 0.68, total: 1.7 }, roar(13, 26, EMBER), boulder(1, 30), { ...boulder(3, 30), phase: 2, weight: 3 }] },
};
