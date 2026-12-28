import { Vector3 } from 'three';
import type { CharacterId } from '../player/CharacterModel';
import type { Arena } from './Arena';
import type { Foe } from './Foe';

/** Everything a technique needs to know about the moment it is used. */
export interface Cast { a: Arena; foe: Foe | null; aim: Vector3; dir: Vector3; hand: Vector3; feet: Vector3; yaw: number }
export interface Skill { name: string; qi: number; cooldown: number; reach: number; icon: string; use(c: Cast): void }
export interface Style { reach: number; skills: [Skill, Skill, Skill]; attack(c: Cast, combo: number): number }

const UP = new Vector3(0, 1, 0), v = () => new Vector3(), JADE = 0x58f0c8, GOLD = 0xffb640, MOON = 0x8fc6ff, FROST = 0x74d4ff, STORM = 0x9a8cff, FIRE = 0xff6420;
const ground = (a: Arena, p: Vector3, y = 0.12) => p.clone().setY(a.ground(p.x, p.z) + y);
const spot = (c: Cast) => (c.foe ? ground(c.a, c.foe.position) : ground(c.a, c.aim));
const aura = (c: Cast, color: number, scale: number, life: number) => { const f = c.a.fx.spawn('circle', { at: c.feet.clone().setY(c.feet.y + 0.1), scale, life, color, power: 1.9 }); f.tick = () => f.mesh.position.set(c.a.player.position.x, c.a.player.position.y + 0.1, c.a.player.position.z); };
const quake = (a: Arena, k: number) => { a.fx.shake = Math.min(1.5, a.fx.shake + k); };
const cut = (c: Cast, scale: number, tilt: number, color: number, life = 0.3, y = 1.15) => { const s = c.a.fx.spawn('slash', { at: c.a.player.position.clone().setY(c.a.player.position.y + y), scale, life, color, power: 2.6 }); s.mesh.rotation.set(0, c.yaw, tilt, 'YXZ'); return s; };

const maiden: Style = {
  reach: 75,
  attack(c, combo) {
    const { a } = c; a.player.act('shoot', 0.52, 1.75, 0.35); a.after(0.17, () => {
      a.audio.play('bow', c.hand); const n = combo % 3 === 2 ? 3 : 1; for (let i = 0; i < n; i++) a.shoot({ from: c.hand.clone(), dir: c.dir.clone().applyAxisAngle(UP, (i - (n - 1) / 2) * 0.07), speed: 62, damage: n === 3 ? 10 : 15, color: JADE, trail: 0.12, home: c.foe, steer: 3, life: 1.6 });
      a.fx.spawn('ring', { at: c.hand, scale: 0.5, life: 0.25, color: JADE }).mesh.lookAt(c.hand.clone().add(c.dir)); a.fx.burst(c.hand, 8, { color: JADE, speed: 5, life: 0.35, size: 0.07, dir: c.dir, spread: 0.3 });
    }); return 0.5;
  },
  skills: [
    { name: 'Hujan Panah Roh', qi: 28, cooldown: 7, reach: 34, icon: 'rain', use(c) {
      const { a } = c, p = spot(c); a.player.act('skyward', 1.0, 1.4, 0); a.fx.spawn('circle', { at: p, scale: 6.5, life: 3.1, color: JADE, power: 2 }); a.fx.spawn('circle', { at: p.clone().setY(p.y + 17), scale: 6.5, life: 3.1, color: GOLD, power: 1.4 });
      a.after(0.3, () => { a.audio.play('bow', c.hand); a.shoot({ from: c.hand.clone(), dir: v().copy(UP).addScaledVector(c.dir, 0.2), speed: 60, damage: 0, color: GOLD, trail: 0.25, life: 0.5, scale: 1.4 }); });
      for (let i = 0; i < 34; i++) a.after(0.75 + i * 0.06, () => { const r = Math.sqrt(Math.random()) * 6, q = Math.random() * 6.28, from = p.clone().add(v().set(Math.sin(q) * r, 17, Math.cos(q) * r)); a.shoot({ from, dir: v().set(0.06, -1, 0.04), speed: 46, damage: 9, color: i % 3 ? JADE : GOLD, trail: 0.16, life: 1.2, scale: 1.5, splash: 1.7, slow: 1.2 }); if (i % 5 === 0) a.audio.play('bow', p, 0.5); });
    } },
    { name: 'Panah Naga', qi: 36, cooldown: 10, reach: 80, icon: 'dragon', use(c) {
      const { a } = c; a.player.act('shoot', 0.85, 1.05, 0); aura(c, GOLD, 2.2, 0.9); a.audio.play('cast', c.hand); a.fx.spawn('glow', { at: c.hand, scale: 1.5, life: 0.4, color: GOLD });
      a.after(0.36, () => {
        if (c.foe?.alive) c.dir.copy(c.foe.chest(v())).sub(c.hand).normalize();
        a.audio.play('heavySlash', c.hand); a.audio.play('roar', c.hand, 0.55); quake(a, 0.5); const side = v().crossVectors(c.dir, UP).normalize(), top = v().crossVectors(side, c.dir);
        a.shoot({ from: c.hand.clone(), dir: c.dir, speed: 44, damage: 62, color: GOLD, trail: 0.9, pierce: true, radius: 1.5, scale: 4.5, life: 2, power: 3.4, sound: 'burst', slow: 1 });
        for (let k = 0; k < 3; k++) { const tr = a.fx.trail(k ? JADE : GOLD, 0.45, 30), base = c.hand.clone(); a.fx.spawn('glow', { at: base, scale: 0.7, life: 1.6, color: k ? JADE : GOLD, tick: (f) => { const s = f.age * 44, q = f.age * 15 + (k * 6.28) / 3, r = 0.5 + Math.min(1, f.age * 3) * 0.7; f.mesh.position.copy(base).addScaledVector(c.dir, s).addScaledVector(side, Math.cos(q) * r).addScaledVector(top, Math.sin(q) * r); tr.push(f.mesh.position); a.fx.burst(f.mesh.position, 1, { color: k ? JADE : GOLD, speed: 1.5, life: 0.7, size: 0.13 }); } }).done = () => tr.end(); }
      });
    } },
    { name: 'Sembilan Matahari', qi: 70, cooldown: 26, reach: 60, icon: 'suns', use(c) {
      const { a } = c; a.player.act('skyward', 1.5, 0.95, 0); a.player.invulnerable = 1.5; aura(c, GOLD, 5, 2.4); a.audio.play('gong', c.feet, 0.8); const goal = c.foe, aim = goal ? null : c.aim.clone();
      for (let i = 0; i < 9; i++) { const q = (i / 9) * 6.28, o = v().set(Math.cos(q) * 3.4, 4.2 + Math.sin(q) * 2.6, 0).applyAxisAngle(UP, c.yaw), at = c.feet.clone().add(o);
        a.after(0.15 + i * 0.07, () => { a.fx.spawn('orb', { at, scale: 0.55, life: 1.0 + i * 0.05, color: FIRE, core: 0xffe08a, power: 2.6 }); a.audio.play('cast', at, 0.4); });
        a.after(1.15 + i * 0.12, () => { const to = goal?.alive ? goal.chest(v()) : (aim ?? c.aim).clone(); a.shoot({ from: at.clone(), dir: to.sub(at), speed: 38, damage: 30, kind: 'orb', scale: 0.6, color: FIRE, core: 0xffe08a, power: 2.6, trail: 0.9, radius: 0.7, splash: 3.4, home: goal, steer: 5, sound: 'explosion', onHit: (p) => { a.fx.spawn('blast', { at: p, scale: 3, life: 0.7, color: FIRE, core: 0xffe6a0, power: 2 }); a.fx.spawn('ring', { at: p, scale: 4, life: 0.6, color: GOLD }); quake(a, 0.3); } }); });
      }
    } },
  ],
};

const swordsman: Style = {
  reach: 5,
  attack(c, combo) {
    const { a } = c, k = combo % 4, clip = ['slash', 'slash2', 'slash', 'slash3'][k], heavy = k === 3; a.player.act(clip, heavy ? 0.66 : 0.42, heavy ? 1.35 : 1.7, 0.2); a.player.lunge(c.dir.x * (c.foe ? 7 : 4), a.player.flying ? c.dir.y * 9 : 0, c.dir.z * (c.foe ? 7 : 4), 0.12);
    a.after(heavy ? 0.24 : 0.12, () => { cut(c, heavy ? 3.4 : 2.8, [0.35, -0.45, 2.7, 1.5][k], heavy ? 0xff5a6a : MOON); a.audio.play(heavy ? 'heavySlash' : 'slash', c.feet); if (a.sweep(heavy ? 3.7 : 3.1, heavy ? 1.7 : 1.25, heavy ? 30 : 18)) { a.audio.play('clang', c.feet, 0.7); quake(a, heavy ? 0.4 : 0.15); }
      if (heavy) a.shoot({ from: c.hand.clone(), dir: c.dir, speed: 26, damage: 16, kind: 'slash', scale: 1.7, color: 0xff5a6a, radius: 1.1, pierce: true, life: 0.8, sound: 'burst' }); }); return heavy ? 0.62 : 0.38;
  },
  skills: [
    { name: 'Tebasan Angin Bulan', qi: 24, cooldown: 6, reach: 40, icon: 'moon', use(c) {
      const { a } = c; a.player.act('slash3', 1.0, 1.1, 0.1); for (let i = 0; i < 3; i++) a.after(0.18 + i * 0.22, () => { cut(c, 3.6, [0.4, -0.5, 1.5][i], MOON); a.audio.play('heavySlash', c.feet); a.shoot({ from: c.hand.clone(), dir: c.dir, speed: 30, damage: 26, kind: 'slash', scale: 2.7, color: MOON, power: 3, radius: 1.6, pierce: true, life: 1.3, slow: 1.5, sound: 'burst' }); a.fx.burst(c.hand, 20, { color: MOON, speed: 12, life: 0.5, size: 0.1, dir: c.dir, spread: 0.5 }); });
    } },
    { name: 'Langkah Petir', qi: 30, cooldown: 8, reach: 26, icon: 'dash', use(c) {
      const { a } = c, p = a.player, d = c.foe ? Math.min(22, c.foe.position.distanceTo(p.position) + 3) : 13, flat = v().set(c.dir.x, p.flying ? c.dir.y : 0, c.dir.z).normalize(), t = 0.22, start = p.position.clone(); p.act('thrust', 0.6, 1.6, 0); p.invulnerable = 0.6; p.lunge((flat.x * d) / t, (flat.y * d) / t, (flat.z * d) / t, t); a.audio.play('dodge', start); a.audio.play('thunder', start, 0.55);
      const tr = a.fx.trail(STORM, 0.9, 26); a.fx.spawn('glow', { at: start, scale: 1.4, life: 0.5, color: STORM, tick: (f) => { f.mesh.position.copy(p.position).setY(p.position.y + 1); tr.push(f.mesh.position); a.fx.burst(f.mesh.position, 3, { color: STORM, speed: 3, life: 0.5, size: 0.1, radius: 0.5 }); } }).done = () => tr.end();
      a.after(t + 0.02, () => { const end = p.position.clone(), h = v().set(0, 1, 0); a.fx.bolt(start.clone().add(h), end.clone().add(h), STORM, 1.6, 0.5); quake(a, 0.5); for (const f of a.foes) if (f.alive) { const q = f.chest(v()), s = q.clone().sub(start), L = end.clone().sub(start), k = Math.min(1, Math.max(0, s.dot(L) / Math.max(L.lengthSq(), 1e-3))); if (q.distanceTo(start.clone().addScaledVector(L, k)) < f.type.radius + 2.6) { a.strike(f, 52, start, 1.5); a.fx.bolt(q.clone().add(v().set(0, 9, 0)), q, STORM, 1.3); } } });
    } },
    { name: 'Sepuluh Ribu Pedang', qi: 70, cooldown: 26, reach: 60, icon: 'swords', use(c) {
      const { a } = c, N = 36, goal = c.foe, aim = c.aim.clone(); a.player.act('skyward', 1.5, 0.95, 0); a.player.invulnerable = 1.6; aura(c, MOON, 5, 2.8); a.audio.play('gong', c.feet, 0.8);
      const dome = a.fx.spawn('circle', { at: c.feet.clone().setY(c.feet.y + 7), scale: 7, life: 3, color: MOON, power: 1.5 }); dome.mesh.rotation.set(0.5 * Math.cos(c.yaw), 0, -0.5 * Math.sin(c.yaw));
      for (let i = 0; i < N; i++) { const ring = i % 3, q = (i / N) * 6.28 * 3 + ring, r = 2.6 + ring * 1.7, o = v().set(Math.cos(q) * r, 4.6 + ring * 1.3 + Math.sin(q) * r * 0.55, -1.2 - ring * 0.5).applyAxisAngle(UP, c.yaw), at = c.feet.clone().add(o), face = (goal?.alive ? goal.chest(v()) : aim.clone()).sub(at);
        a.after(0.1 + i * 0.022, () => { const s = a.fx.spawn('sword', { at, scale: 1.9, life: 1.15 + i * 0.022, color: i % 4 ? MOON : 0xff7080, power: 2 }); s.mesh.lookAt(at.clone().add(face)); a.fx.burst(at, 3, { color: MOON, speed: 2, life: 0.5, size: 0.08 }); if (i % 6 === 0) a.audio.play('mount', at, 0.4); });
        a.after(1.22 + i * 0.045, () => { const to = goal?.alive ? goal.chest(v()) : aim.clone().add(v().set((Math.random() - 0.5) * 7, 0, (Math.random() - 0.5) * 7)); a.shoot({ from: at.clone(), dir: to.sub(at), speed: 58, damage: 11, kind: 'sword', scale: 1.9, color: i % 4 ? MOON : 0xff7080, power: 2.6, trail: 0.28, radius: 0.5, splash: 1.9, home: goal, steer: 6, life: 1.8, sound: i % 3 ? 'clang' : 'burst' }); if (i % 4 === 0) { a.audio.play('slash', at, 0.6); quake(a, 0.12); } });
      }
      a.after(3.0, () => { const p = goal ? ground(a, goal.position) : ground(a, aim); a.fx.spawn('ring', { at: p, scale: 9, life: 0.8, color: MOON, power: 3 }); a.fx.spawn('pillar', { at: p.clone().setY(p.y + 8), scale: [2.4, 16, 2.4], life: 1, color: MOON }); a.audio.play('explosion', p); quake(a, 0.9); a.area(p, 5.5, 70); });
    } },
  ],
};

const fenwillow: Style = {
  reach: 60,
  attack(c, combo) {
    const { a } = c, color = [FIRE, FROST, STORM][combo % 3]; a.player.act('cast', 0.5, 1.8, 0.35); a.after(0.16, () => { a.audio.play('orb', c.hand); a.shoot({ from: c.hand.clone(), dir: c.dir, speed: 34, damage: 16, kind: 'orb', scale: 0.26, color, power: 2.4, trail: 0.42, radius: 0.4, splash: 1.3, home: c.foe, steer: 4, life: 2, sound: 'burst', slow: combo % 3 === 1 ? 1.5 : 0 }); a.fx.burst(c.hand, 12, { color, speed: 4, life: 0.4, size: 0.08, dir: c.dir, spread: 0.6 }); }); return 0.46;
  },
  skills: [
    { name: 'Teratai Es', qi: 30, cooldown: 7, reach: 32, icon: 'lotus', use(c) {
      const { a } = c, p = spot(c); a.player.act('cast', 0.9, 1.1, 0.1); aura(c, FROST, 1.8, 1); a.fx.spawn('circle', { at: p, scale: 5.5, life: 2.6, color: FROST, power: 1.9 }); a.audio.play('cast', c.hand);
      a.after(0.4, () => { a.audio.play('ice', p, 1.2); const l = a.fx.spawn('lotus', { at: p, scale: 5, life: 2.4, color: FROST, core: 0xeaffff, power: 1.9 }); l.mesh.rotation.y = Math.random() * 6; l.tick = (f, dt) => { f.mesh.rotation.y += dt * 0.35; }; a.fx.spawn('ring', { at: p, scale: 7, life: 0.7, color: FROST }); a.fx.burst(p, 80, { color: FROST, speed: 9, life: 1.3, size: 0.13, up: 1.6, radius: 2 }); quake(a, 0.4); a.area(p, 5.2, 34, 3);
        for (let i = 0; i < 11; i++) { const q = (i / 11) * 6.28, r = 3.4 + Math.random() * 1.4, at = ground(a, p.clone().add(v().set(Math.sin(q) * r, 0, Math.cos(q) * r)), -0.1), s = 1 + Math.random() * 1.3, k = a.fx.spawn('crystal', { at, scale: s, life: 2.1, color: FROST, power: 1.5 }); k.mesh.rotation.set(Math.cos(q) * 0.45, q, -Math.sin(q) * 0.45); } });
      a.after(2.1, () => { a.audio.play('shatter', p); a.fx.burst(p, 90, { color: 0xc8f4ff, speed: 13, life: 0.9, size: 0.12, up: 1, radius: 3, gravity: 1 }); a.area(p, 5.8, 30, 2); });
    } },
    { name: 'Naga Petir', qi: 38, cooldown: 10, reach: 45, icon: 'bolt', use(c) {
      const { a } = c, p = spot(c), sky = p.clone().setY(p.y + 24); a.player.act('skyward', 1.0, 1.3, 0); a.fx.spawn('circle', { at: sky, scale: 9, life: 2.6, color: STORM, power: 1.7 }); a.fx.spawn('circle', { at: p, scale: 6, life: 2.4, color: STORM, power: 1.4 }); a.audio.play('dark', c.hand, 0.8);
      for (let i = 0; i < 8; i++) a.after(0.45 + i * 0.2, () => { const near = a.foes.filter((f) => f.alive && Math.hypot(f.position.x - p.x, f.position.z - p.z) < 9), f = near.length ? near[Math.floor(Math.random() * near.length)] : null, q = Math.random() * 6.28, r = Math.random() * 5, at = f && i % 4 !== 3 ? ground(a, f.position) : ground(a, p.clone().add(v().set(Math.sin(q) * r, 0, Math.cos(q) * r))); a.fx.bolt(sky.clone().add(v().set((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8)), at, STORM, 2.6, 0.4); a.fx.spawn('ring', { at, scale: 3.4, life: 0.4, color: STORM }); a.fx.spawn('glow', { at: at.clone().setY(at.y + 0.6), scale: 2.6, life: 0.25, color: STORM }); a.fx.burst(at, 26, { color: STORM, speed: 11, life: 0.6, size: 0.12, up: 1.2, gravity: 1 }); a.audio.play('thunder', at, 0.9); quake(a, 0.35); a.area(at, 2.9, 24, 0.8); });
    } },
    { name: 'Meteor Langit', qi: 72, cooldown: 28, reach: 60, icon: 'meteor', use(c) {
      const { a } = c, p = spot(c), from = p.clone().add(v().set(-c.dir.x * 16, 52, -c.dir.z * 16)).add(v().crossVectors(c.dir, UP).multiplyScalar(14)); a.player.act('skyward', 1.6, 0.9, 0); a.player.invulnerable = 1.6; aura(c, FIRE, 5, 2.8); a.audio.play('gong', c.feet, 0.8);
      for (let i = 0; i < 3; i++) { const g = a.fx.spawn('circle', { at: p.clone().lerp(from, 0.45 + i * 0.22), scale: 7 + i * 2.5, life: 3, color: i % 2 ? GOLD : FIRE, power: 1.6 }); g.mesh.quaternion.setFromUnitVectors(UP, from.clone().sub(p).normalize()); } a.fx.spawn('circle', { at: p, scale: 9.5, life: 2.7, color: FIRE, power: 2 });
      a.after(1.1, () => { a.audio.play('roar', p, 0.7); a.shoot({ from, dir: p.clone().sub(from), speed: 46, damage: 150, kind: 'orb', scale: 3.4, color: FIRE, core: 0xffd070, power: 2.6, trail: 6, radius: 3, splash: 10, life: 3, pierce: true, sound: 'explosion', onHit: (at) => { if (at.y > a.ground(at.x, at.z) + 3) return; quake(a, 1.5); a.audio.play('slam', at); a.fx.spawn('blast', { at, scale: 10, life: 1.3, color: FIRE, core: 0xffe0a0, power: 2.4 }); a.fx.spawn('blast', { at, scale: 6, life: 0.8, color: GOLD, core: 0xffffff, power: 2 }); a.fx.spawn('ring', { at: at.clone().setY(at.y + 0.3), scale: 17, life: 1.1, color: GOLD, power: 3 }); a.fx.spawn('pillar', { at: at.clone().setY(at.y + 11), scale: [4, 22, 4], life: 1.3, color: FIRE }); a.fx.burst(at, 260, { color: FIRE, speed: 20, life: 1.8, size: 0.26, up: 1.3, gravity: 1, radius: 2.5 }); } });
        for (let i = 0; i < 7; i++) a.after(0.25 + i * 0.16, () => { const q = Math.random() * 6.28, r = 3 + Math.random() * 7, to = ground(a, p.clone().add(v().set(Math.sin(q) * r, 0, Math.cos(q) * r))), f2 = to.clone().add(from.clone().sub(p).multiplyScalar(0.7)); a.shoot({ from: f2, dir: to.clone().sub(f2), speed: 44, damage: 24, kind: 'orb', scale: 0.7, color: FIRE, core: 0xffd070, trail: 1.3, radius: 0.8, splash: 3, life: 3, sound: 'burst', onHit: (at) => a.fx.spawn('blast', { at, scale: 2.6, life: 0.6, color: FIRE, core: 0xffe0a0 }) }); }); });
    } },
  ],
};

export const STYLES: Record<CharacterId, Style> = { maiden, swordsman, fenwillow };
