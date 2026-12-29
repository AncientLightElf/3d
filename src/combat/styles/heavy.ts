import type { Arena } from '../Arena';
import { ahead, arc, blow, BLOOD, boom, FIRE, ground, heart, near, pierce, quake, rush, sigil, spot, UP, v, VIOLET, worn, type Blow, type Cast, type Skill, type Style } from './kit';

const HOLY = 0xffd878, IRON = 0xffc090, DUST = 0xd0a070, LAVA = 0xff7a2a;
/** Shock waves that run along the ground. */
const crack = (a: Arena, dir: ReturnType<typeof v>, n: number, color: number, damage: number, width = 1.9) => { const o = a.player.position.clone(), d = dir.clone().setY(0).normalize(); for (let i = 1; i <= n; i++) a.after(i * 0.055, () => { const q = ground(a, o.clone().addScaledVector(d, 1.4 + i * 1.7)); a.fx.spawn('blast', { at: q, scale: width * 0.8, life: 0.55, color, core: 0xffe8c0, power: 1.6 }); a.fx.burst(q, 14, { color, speed: 7, life: 0.7, size: 0.17, up: 1.8, gravity: 1 }); if (i % 3 === 1) a.audio.play('burst', q, 0.7); a.area(q, width, damage, 1); }); };
const combo = (color: number, damage: number, end: (c: Cast) => void): Blow[] => [
  { clip: 'cleave', sec: 0.66, at: [0.32], damage, reach: 3.8, half: 1.7, heavy: true, cuts: [[3.6, 0.15, color]] },
  { clip: 'cleave2', sec: 0.64, at: [0.3], damage, reach: 3.8, half: 1.7, heavy: true, cuts: [[3.6, -0.15, color]] },
  { clip: 'chop', sec: 0.74, at: [0.42], damage: damage * 1.6, reach: 3.9, half: 0.9, heavy: true, slow: 1.2, cuts: [[3.7, 1.55, color]], land: end },
  { clip: 'spin', sec: 0.92, at: [0.2, 0.42, 0.64], damage: damage * 0.7, reach: 3.9, half: 3.2, heavy: true, cuts: [[3.7, 0.08, color, 1.1], [3.8, -0.08, color, 1.2], [3.7, 0.08, color, 1]] },
];
const quakeAt = (c: Cast, d: number, r: number, color: number, damage: number) => { const at = ground(c.a, ahead(c.a, d)); boom(c.a, at, r, color, 0xffe8c0, 'slam'); quake(c.a, 0.35 + r * 0.1); c.a.area(at, r * 0.92, damage, 1.2); return at; };
const leap = (c: Cast, clip: string, hit: number, far: number, done: (at: ReturnType<typeof v>) => void) => { const { a } = c, p = a.player, to = spot(c), d = v().copy(to).sub(p.position).setY(0), l = d.length() || 1, k = Math.max(0, Math.min(far, l - 1)); p.act(clip, 1.3, 1, 0); p.invulnerable = hit + 0.2; a.after(0.16, () => p.lunge(((d.x / l) * k) / (hit - 0.2), 0, ((d.z / l) * k) / (hit - 0.2), hit - 0.2)); a.after(hit, () => done(ground(a, ahead(a, 1.2)))); };

export const paladin: Style = {
  reach: 6, attack: (() => { const list = combo(HOLY, 23, (c) => quakeAt(c, 1.9, 2.4, HOLY, 12)); return (c: Cast, k: number) => blow(c, list[k % 4]); })(),
  skills: [
    { name: 'Hantaman Perisai', qi: 20, cooldown: 6, reach: 18, icon: 'shield', use(c) {
      const { a } = c, p = a.player; p.act('bash', 0.75, 1, 0); p.invulnerable = 0.5; rush(c, 13, 0.24, 0.8); a.audio.play('dodge', c.feet); a.fx.spawn('shield', { at: ahead(a, 0.2, 1.1), scale: 1.25, life: 0.7, color: HOLY, power: 1.7, tick: (f) => { f.mesh.position.copy(ahead(a, 0.15, 1.1)); f.mesh.rotation.y = p.yaw; } });
      a.after(0.26, () => { const at = ahead(a, 1.5, 1.1); boom(a, at, 3, HOLY, 0xffffff, 'slam'); a.audio.play('clang', at, 1.3); quake(a, 0.7); for (const f of near(a, ahead(a, 1.6), 2.8)) { a.strike(f, 44, p.position, 2.6); const q = f.position.clone().addScaledVector(c.dir, 3.4).setY(f.position.y); if (a.walkable(q.x, q.z, f)) f.seize(0.3, () => q); } });
    } },
    { name: 'Benteng Cahaya', qi: 30, cooldown: 14, reach: 10, icon: 'charm', use(c) {
      const { a } = c, p = a.player; p.act('guard', 1.2, 1, 0.5); a.audio.play('gong', c.feet, 0.7); a.audio.play('chime', c.feet); sigil(c, HOLY, 4.2, 6); for (const f of near(a, p.position, 16)) f.alert(a);
      const parts = [0, 2.094, 4.188].map((o) => { const s = a.fx.spawn('shield', { at: p.position, scale: 1.55, life: 6, color: HOLY, power: 1.2 }); s.tick = (f) => { f.mesh.position.copy(p.position).setY(p.position.y + 1.05); f.mesh.rotation.y = f.age * 0.9 + o; }; return s; });
      a.ward = { t: 6, cut: 0.85, block: (at) => { a.audio.play('clang', p.position, 1.1); a.fx.burst(p.position.clone().setY(p.position.y + 1.2), 26, { color: HOLY, speed: 8, life: 0.5, size: 0.1 }); for (const s of parts) { s.u.uPower.value = 3; a.after(0.12, () => { s.u.uPower.value = 1.2; }); } const f = near(a, at, 3)[0]; if (f) a.strike(f, 24, p.position, 1); } }; for (let i = 0; i < 6; i++) a.after(i, () => a.soul.heal(0.03));
    } },
    { name: 'Penghakiman Langit', qi: 68, cooldown: 27, reach: 36, icon: 'suns', use(c) {
      const { a } = c, p = spot(c); a.player.act('raise', 1.1, 0.7, 0); a.player.invulnerable = 1.8; sigil(c, HOLY, 5, 3); a.audio.play('gong', c.feet, 1); a.fx.spawn('circle', { at: p, scale: 8, life: 2.6, color: HOLY, power: 2 }); a.fx.spawn('circle', { at: p.clone().setY(p.y + 24), scale: 9, life: 2.4, color: HOLY, power: 1.6 }); a.soul.heal(0.25);
      const blade = a.fx.spawn('sword', { at: p.clone().setY(p.y + 24), scale: 15, life: 2.2, color: HOLY, power: 1.8, tick: (f) => { const k = Math.max(0, (f.age - 1.35) / 0.22); f.mesh.position.y = p.y + 24 - Math.min(1, k * k) * 9.5; } }); blade.mesh.rotation.x = Math.PI / 2;
      a.after(1.57, () => { boom(a, p, 9, HOLY); a.audio.play('slam', p, 1.3); quake(a, 1.5); a.area(p, 8, 190, 2.5); a.fx.spawn('pillar', { at: p.clone().setY(p.y + 14), scale: [4, 28, 4], life: 1.4, color: HOLY, power: 2.4 }); for (let i = 0; i < 10; i++) { const q = i * 0.628; a.after(0.1 + i * 0.03, () => { const o = ground(a, p.clone().add(v(Math.sin(q) * 6, 0, Math.cos(q) * 6))); a.fx.spawn('pillar', { at: o.clone().setY(o.y + 4), scale: [0.8, 8, 0.8], life: 0.8, color: HOLY }); }); } });
    } },
    { name: 'Hentakan Penjaga', qi: 24, cooldown: 9, reach: 10, icon: 'slam', use(c) {
      const { a } = c, p = a.player; p.act('stomp', 0.92, 1, 0); p.invulnerable = 0.5; a.after(0.4, () => { const at = ground(a, p.position); boom(a, at, 7, HOLY, 0xffffff, 'slam'); quake(a, 1); a.area(at, 6.4, 36, 3); a.boost({ t: 8, power: 1.25, haste: 1.05, guard: 0.3, color: HOLY }); });
    } },
  ],
};

export const thragmor: Style = {
  reach: 6, attack: (() => { const list = combo(BLOOD, 26, (c) => crack(c.a, c.dir, 4, DUST, 10)); return (c: Cast, k: number) => blow(c, list[k % 4]); })(),
  skills: [
    { name: 'Loncatan Gempa', qi: 26, cooldown: 8, reach: 26, icon: 'slam', use: (c) => leap(c, 'leap', 0.68, 20, (at) => { boom(c.a, at, 6, DUST, 0xffe8c0, 'slam'); quake(c.a, 1.2); c.a.area(at, 5.6, 78, 2); for (let i = 0; i < 6; i++) { const q = i * 1.047; crack(c.a, v(Math.sin(q), 0, Math.cos(q)), 3, DUST, 8, 1.4); } }) },
    { name: 'Auman Perang', qi: 24, cooldown: 18, reach: 12, icon: 'fang', use(c) {
      const { a } = c, p = a.player; p.act('roar', 1.25, 1, 0); p.invulnerable = 1; a.after(0.4, () => { a.audio.play('roar', p.position, 1.5); quake(a, 0.9); for (let i = 0; i < 3; i++) a.after(i * 0.16, () => a.fx.spawn('ring', { at: p.position.clone().setY(p.position.y + 0.4), scale: 7 + i * 3, life: 0.7, color: BLOOD, power: 2.4 })); a.area(p.position, 9, 22, 2.6); a.boost({ t: 14, power: 1.55, haste: 1.2, leech: 0.1, color: BLOOD }); });
    } },
    { name: 'Amukan Badai', qi: 66, cooldown: 25, reach: 14, icon: 'suns', use(c) {
      const { a } = c, p = a.player; p.invulnerable = 1.2; sigil(c, BLOOD, 4, 3); a.audio.play('roar', c.feet, 1.2); const w = worn(a, 'aura', 1.5, { scale: [3.4, 4.4, 3.4], life: 3, color: BLOOD, power: 1.5 }); w.hold = 0.5; for (let r = 0; r < 4; r++) a.after(r * 0.72, () => p.act('spin', 0.74, 1.35, 1.1));
      for (let i = 0; i < 14; i++) a.after(0.12 + i * 0.2, () => { arc(a, 4.4, i % 2 ? 0.1 : -0.1, i % 3 ? BLOOD : IRON, 0.32, 1.2, p.yaw + i * 1.9); a.audio.play('heavySlash', p.position, 0.8); if (a.sweep(4.8, 3.2, 22)) quake(a, 0.2); for (const f of near(a, p.position, 11)) if (!f.type.boss && f.type.radius < 1.5) { const d = p.position.clone().sub(f.position).setY(0); if (d.length() > 2.6) f.velocity.addScaledVector(d.normalize(), 5); } });
      a.after(3, () => { p.act('chop', 0.98, 1.1, 0); a.after(0.4, () => { const at = quakeAt(c, 1.6, 7, BLOOD, 110); crack(a, c.dir, 9, BLOOD, 26, 2.4); a.fx.spawn('pillar', { at: at.clone().setY(at.y + 8), scale: [2.6, 16, 2.6], life: 1, color: BLOOD }); }); });
    } },
    { name: 'Lempar Batu', qi: 18, cooldown: 7, reach: 40, icon: 'ore', use(c) {
      const { a } = c, to = spot(c); a.player.act('chop', 0.95, 1, 0); a.after(0.36, () => { const from = ahead(a, 1, 2.6); a.audio.play('heavySlash', from); a.shoot({ from, dir: to.clone().setY(to.y + 0.8).sub(from), speed: 40, damage: 58, kind: 'orb', scale: 1.1, color: 0x9a8468, core: 0x6a5c4c, power: 0.9, radius: 1.1, splash: 4, trail: 0.8, life: 2, slow: 2, sound: 'slam', onHit: (at) => { boom(a, at, 4, DUST, 0xffe8c0, 'slam'); quake(a, 0.6); } }); });
    } },
  ],
};

export const durnhelm: Style = {
  reach: 6, attack: (() => { const list = combo(LAVA, 22, (c) => crack(c.a, c.dir, 5, LAVA, 10, 1.6)); return (c: Cast, k: number) => blow(c, list[k % 4]); })(),
  skills: [
    { name: 'Lentera Bara', qi: 22, cooldown: 5, reach: 40, icon: 'flame', use(c) {
      const { a } = c; a.player.act('hex1', 0.6, 1, 0.2); a.after(0.2, () => { for (let i = 0; i < 5; i++) { const from = ahead(a, 0.7, 1.1); a.shoot({ from, dir: c.dir.clone().applyAxisAngle(UP, (i - 2) * 0.32).add(v(0, 0.16, 0)), speed: 26, damage: 20, kind: 'orb', scale: 0.42, color: LAVA, core: 0xffe08a, power: 2.6, trail: 0.7, radius: 0.5, splash: 2.4, home: c.foe, steer: 4.6, life: 2.2, slow: 0.8, sound: 'burst' }); } a.audio.play('orb', c.hand); });
    } },
    { name: 'Cincin Tungku', qi: 28, cooldown: 9, reach: 10, icon: 'ring', use(c) {
      const { a } = c, p = a.player; p.act('spin', 1.05, 1, 0.8); const w = worn(a, 'aura', 1, { scale: [3, 2.4, 3], life: 4, color: FIRE, power: 1.6 }); w.hold = 0.5; sigil(c, LAVA, 4, 4); a.audio.play('explosion', c.feet, 0.6); [0.2, 0.42, 0.64].forEach((t) => a.after(t, () => { arc(a, 3.8, 0.06, LAVA, 0.32, 1); a.sweep(4, 3.2, 18); })); for (let i = 0; i < 9; i++) a.after(0.8 + i * 0.36, () => a.area(p.position, 4, 9, 0.7));
      a.ward = { t: 4, cut: 0.4, block: () => { const f = near(a, p.position, 4)[0]; if (f) a.strike(f, 16, p.position); } };
    } },
    { name: 'Palu Leluhur', qi: 68, cooldown: 26, reach: 30, icon: 'craft', use: (c) => leap(c, 'leap', 0.68, 20, (at) => {
      const { a } = c; boom(a, at, 8, LAVA); a.audio.play('slam', at, 1.4); quake(a, 1.5); a.area(at, 7, 120, 2); a.fx.spawn('circle', { at, scale: 9, life: 3.2, color: LAVA, power: 2 });
      for (let i = 0; i < 18; i++) a.after(0.25 + i * 0.13, () => { const q = i * 2.4, r = 2 + Math.sqrt(i / 18) * 6.5, o = ground(a, at.clone().add(v(Math.sin(q) * r, 0, Math.cos(q) * r))); a.fx.spawn('pillar', { at: o.clone().setY(o.y + 4.5), scale: [1.3, 9, 1.3], life: 0.8, color: FIRE, power: 2.6 }); a.fx.burst(o, 26, { color: LAVA, speed: 9, life: 0.9, size: 0.17, up: 2, gravity: 1 }); a.audio.play('burst', o, 0.7); a.area(o, 2.3, 30, 1); });
    }) },
    { name: 'Tempaan Batin', qi: 20, cooldown: 18, reach: 8, icon: 'fist', use(c) {
      const { a } = c, p = a.player; p.act('raise', 1.1, 1, 0); a.audio.play('mine', c.feet, 1.2); a.after(0.3, () => { a.audio.play('explosion', p.position, 0.6); a.fx.spawn('pillar', { at: p.position.clone().setY(p.position.y + 6), scale: [1.5, 12, 1.5], life: 1.2, color: LAVA }); a.soul.heal(0.18); a.boost({ t: 16, power: 1.35, haste: 1.1, guard: 0.35, color: LAVA }); });
    } },
  ],
};

const DARK = 0xff2a50;
export const wyrm: Style = {
  reach: 6, attack: (() => { const list = combo(DARK, 25, (c) => c.a.shoot({ from: ahead(c.a, 1, 1.2), dir: c.dir, speed: 26, damage: 16, kind: 'slash', scale: 2, color: DARK, radius: 1.2, pierce: true, life: 0.8, sound: 'burst' })); return (c: Cast, k: number) => blow(c, list[k % 4]); })(),
  skills: [
    { name: 'Gelombang Kegelapan', qi: 26, cooldown: 7, reach: 40, icon: 'moon', use(c) { const { a } = c; for (let i = 0; i < 2; i++) a.after(i * 0.56, () => { a.player.act(i ? 'cleave2' : 'cleave', 0.7, 1.15, 0); a.after(0.28, () => { arc(a, 4.2, i ? -0.3 : 0.3, DARK); a.audio.play('heavySlash', a.player.position, 1.2); quake(a, 0.4); a.shoot({ from: ahead(a, 1, 1.3), dir: c.dir, speed: 27, damage: 50, kind: 'slash', scale: 4, color: DARK, power: 3, radius: 2.2, pierce: true, life: 1.3, slow: 1.4, sound: 'explosion' }); }); }); } },
    { name: 'Terjang Wyrm', qi: 28, cooldown: 8, reach: 26, icon: 'dash', use(c) { const { a } = c; a.player.act('thrust', 0.8, 1.2, 0); a.audio.play('roar', c.feet, 0.8); a.after(0.12, () => { pierce(c, 22, 0.26, 66, DARK, 3); a.after(0.3, () => quakeAt(c, 0.6, 4, DARK, 24)); }); } },
    { name: 'Hujan Pedang Iblis', qi: 68, cooldown: 26, reach: 46, icon: 'swords', use(c) {
      const { a } = c, p = spot(c); a.player.act('raise', 1.1, 0.75, 0); a.player.invulnerable = 1.6; sigil(c, DARK, 5, 3); a.audio.play('gong', c.feet); a.audio.play('dark', p, 1.2); a.fx.spawn('circle', { at: p, scale: 8.5, life: 3.6, color: DARK, power: 2 }); a.fx.spawn('circle', { at: p.clone().setY(p.y + 19), scale: 8, life: 3.4, color: DARK, power: 1.5 });
      for (let i = 0; i < 26; i++) a.after(0.8 + i * 0.09, () => { const list = near(a, p, 9), f = list.length && i % 2 ? list[i % list.length] : null, q = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 7, to = f ? ground(a, f.position) : ground(a, p.clone().add(v(Math.sin(q) * r, 0, Math.cos(q) * r))), from = to.clone().add(v(Math.sin(q) * 4, 19, Math.cos(q) * 4)); a.shoot({ from, dir: to.clone().sub(from), speed: 50, damage: 20, kind: 'sword', scale: 3.6, color: DARK, trail: 0.4, radius: 0.7, splash: 2.4, life: 1, sound: i % 3 ? 'clang' : 'burst' }); });
      a.after(3.3, () => { boom(a, p, 9, DARK); quake(a, 1.2); a.area(p, 8, 100, 1.6); });
    } },
    { name: 'Perisai Sisik Naga', qi: 22, cooldown: 13, reach: 8, icon: 'scale', use(c) { const { a } = c, p = a.player; p.act('guard', 1, 1, 0.3); a.audio.play('dark', c.feet); const s = a.fx.spawn('shield', { at: p.position, scale: 1.5, life: 4.5, color: DARK, power: 1.3 }); s.tick = (f) => { f.mesh.position.copy(p.position).setY(p.position.y + 1.05); f.mesh.rotation.y = p.yaw; }; a.ward = { t: 4.5, cut: 0.7, block: () => { a.audio.play('clang', p.position); a.soul.heal(0.02); arc(a, 3.4, 0.2, DARK); a.sweep(3.8, 1.6, 22); } }; } },
  ],
};

const eclipse: Skill = { name: 'Gerhana Abadi', qi: 72, cooldown: 28, reach: 44, icon: 'suns', use(c) {
  const { a } = c, p = spot(c), sky = p.clone().setY(p.y + 11); a.player.act('raise', 1.1, 0.6, 0); a.player.invulnerable = 1.9; sigil(c, VIOLET, 5, 3); a.audio.play('gong', c.feet, 1.2); a.fx.spawn('circle', { at: p, scale: 10, life: 3.6, color: VIOLET, power: 2 });
  a.fx.spawn('orb', { at: sky, scale: 0.4, life: 3.3, color: VIOLET, core: 0x14001e, power: 2.6, tick: (x) => x.mesh.scale.setScalar(Math.min(4, 0.4 + x.age * 2.4)) });
  for (let w = 0; w < 4; w++) a.after(1.1 + w * 0.6, () => { a.fx.spawn('ring', { at: p.clone().setY(p.y + 0.3), scale: 6 + w * 3, life: 0.8, color: VIOLET, power: 3 }); a.audio.play('explosion', p, 0.8); quake(a, 0.6); a.area(p, 4 + w * 1.7, 46, 1.6); for (const f of near(a, p, 12)) if (!f.type.boss && f.type.radius < 1.5) f.velocity.addScaledVector(p.clone().sub(f.position).setY(0).normalize(), 9); for (let i = 0; i < 6; i++) { const q = i * 1.047 + w; a.fx.bolt(sky, ground(a, p.clone().add(v(Math.sin(q) * (3 + w * 1.6), 0, Math.cos(q) * (3 + w * 1.6)))), VIOLET, 2, 0.35); } });
  a.after(3.3, () => { boom(a, p, 10, VIOLET); a.area(p, 9, 90, 2); quake(a, 1.4); });
} };
export const nyxarion: Style = {
  reach: 7, attack: (() => { const list = combo(VIOLET, 23, (c) => { arc(c.a, 4.4, 1.3, 0xd8b0ff); }).map((b) => ({ ...b, reach: 4.8 })); return (c: Cast, k: number) => blow(c, list[k % 4]); })(),
  skills: [
    { name: 'Sabit Bulan Kembar', qi: 26, cooldown: 7, reach: 40, icon: 'scythe', use(c) { const { a } = c; a.player.act('cleave', 0.85, 1, 0); a.after(0.32, () => { arc(a, 5, 0.2, VIOLET); a.audio.play('heavySlash', a.player.position, 1.2); quake(a, 0.4); for (const s of [-0.3, 0, 0.3]) a.shoot({ from: ahead(a, 1, 1.3), dir: c.dir.clone().applyAxisAngle(UP, s), speed: 25, damage: 34, kind: 'slash', scale: 2.8, color: VIOLET, core: 0xffc8ff, radius: 1.5, pierce: true, life: 1.5, spin: 9, power: 2.8, home: c.foe, steer: 1.6, slow: 1.2, sound: 'burst' }); }); } },
    { name: 'Langkah Gerhana', qi: 28, cooldown: 8, reach: 34, icon: 'dash', use(c) {
      const { a } = c, p = a.player, puff = () => { const at = p.position.clone().setY(p.position.y + 1.3); a.fx.spawn('blast', { at, scale: 2.4, life: 0.6, color: VIOLET }); a.fx.burst(at, 40, { color: VIOLET, speed: 6, life: 0.8, size: 0.18 }); }; p.invulnerable = 1; puff(); a.audio.play('dark', c.feet); const f = c.foe;
      a.after(0.1, () => { if (f) { const d = p.position.clone().sub(f.position).setY(0).normalize(), to = f.position.clone().addScaledVector(d, f.type.radius + 1.8); if (a.walkable(to.x, to.z)) { p.position.x = to.x; p.position.z = to.z; p.position.y = Math.max(p.position.y, a.ground(to.x, to.z) + 0.05); p.model.teleport(); } } else rush(c, 14, 0.12); puff(); p.act('spin', 0.95, 1.1, 0); });
      [0.3, 0.52, 0.74].forEach((t, i) => a.after(t, () => { arc(a, 5, i % 2 ? 0.12 : -0.12, VIOLET, 0.34); a.audio.play('heavySlash', p.position); if (a.sweep(5.2, 3.2, 32)) quake(a, 0.3); }));
    } },
    eclipse,
    { name: 'Panen Jiwa', qi: 24, cooldown: 12, reach: 14, icon: 'orb', use(c) {
      const { a } = c, p = a.player; p.act('cleave2', 0.85, 0.9, 0); a.after(0.34, () => { arc(a, 6, 0.05, VIOLET, 0.45, 1.1); a.audio.play('heavySlash', p.position, 1.2); a.audio.play('dark', p.position); for (const f of near(a, p.position, 6.5)) { a.strike(f, 36, p.position, 1.6); a.soul.heal(0.06); const tr = a.fx.trail(VIOLET, 0.4, 18), from = heart(f); a.fx.spawn('orb', { at: from, scale: 0.24, life: 0.7, color: VIOLET, power: 2.4, tick: (x) => { x.mesh.position.copy(from).lerp(p.position.clone().setY(p.position.y + 1.2), x.age / 0.7); tr.push(x.mesh.position); } }).done = () => tr.end(); } });
    } },
  ],
};
