import { ahead, arc, blow, boom, GOLD, ground, heart, JADE, near, quake, rush, sigil, v, worn, type Blow, type Cast, type Style } from './kit';

/** The shock of a bare fist or foot. */
const punch = (c: Cast, y: number, scale = 0.7, color = GOLD) => { const { a } = c, at = ahead(a, 1.05, y); a.fx.spawn('ring', { at, scale, life: 0.24, color, power: 2.6 }).mesh.lookAt(at.clone().add(c.dir)); a.fx.burst(at, 9, { color, speed: 8, life: 0.3, size: 0.08, dir: c.dir, spread: 0.5 }); };
const COMBO: Blow[] = [
  { clip: 'jab', sec: 0.3, at: [0.15], damage: 11, half: 0.8, sound: 'orb', land: (c) => punch(c, 1.35) },
  { clip: 'cross', sec: 0.36, at: [0.17], damage: 14, half: 0.8, sound: 'orb', land: (c) => punch(c, 1.35, 0.9) },
  { clip: 'kick1', sec: 0.46, at: [0.22], damage: 19, cuts: [[1.7, 0.25, GOLD, 1.3]], sound: 'orb' },
  { clip: 'sweepkick', sec: 0.62, at: [0.22, 0.4], damage: 13, half: 3.2, cuts: [[1.9, 0.02, GOLD, 0.25]], sound: 'orb', slow: 1.4 },
  { clip: 'kick2', sec: 0.46, at: [0.21], damage: 21, half: 0.8, step: 9, sound: 'orb', land: (c) => punch(c, 1.25, 1.2) },
  { clip: 'staff1', sec: 0.5, at: [0.2], damage: 24, reach: 3.8, half: 1.7, cuts: [[2.9, 0.1, JADE, 1.2]], heavy: true },
  { clip: 'flipkick', sec: 0.76, at: [0.17], damage: 30, step: 0, sound: 'orb', heavy: true, cuts: [[2, 1.55, GOLD, 1.4]], slow: 1 },
];
const palm = (a: Cast['a'], at: ReturnType<typeof v>, size: number) => { a.fx.spawn('lotus', { at, scale: size, life: 0.8, color: GOLD, power: 1.8 }); };

export const fenwillow: Style = {
  reach: 6,
  attack: (c, combo) => blow(c, { speed: 1.15, ...COMBO[combo % COMBO.length] }),
  skills: [
    { name: 'Tongkat Naga Berputar', qi: 26, cooldown: 7, reach: 18, icon: 'staff', use(c) {
      const { a } = c, p = a.player; p.act('staffspin', 1.1, 1, 0.5); p.invulnerable = 0.55; rush(c, 8, 0.45);
      const w = worn(a, 'aura', 1.2, { scale: [2.6, 3, 2.6], life: 0.6, color: JADE, power: 1.5 }); w.hold = 0.5; [0.08, 0.19, 0.3, 0.41].forEach((t, i) => a.after(t, () => { arc(a, 3.6, i % 2 ? 0.14 : -0.14, i % 2 ? GOLD : JADE, 0.32, 1.9 - i * 0.2, a.player.yaw + i * 1.6); a.audio.play('slash', p.position); a.sweep(3.9, 3.2, 13); }));
      a.after(0.62, () => { const at = ground(a, ahead(a, 2.2)); boom(a, at, 4, GOLD, 0xffffff, 'slam'); quake(a, 0.6); a.area(at, 3.8, 46, 1.6); for (let i = 1; i < 6; i++) a.after(i * 0.07, () => { const q = ground(a, ahead(a, 2.2 + i * 2)); a.fx.spawn('ring', { at: q, scale: 2.2, life: 0.4, color: JADE }); a.fx.burst(q, 12, { color: GOLD, speed: 6, life: 0.6, size: 0.14, up: 1.6, gravity: 1 }); a.area(q, 1.8, 12, 1); }); });
    } },
    { name: 'Naik Tongkat Menendang Langit', qi: 28, cooldown: 8, reach: 18, icon: 'dash', use(c) {
      const { a } = c, p = a.player; p.invulnerable = 1; rush(c, 9, 0.24, 1.4); a.after(0.12, () => { p.act('vault', 1.05, 1, 0); a.audio.play('dodge', p.position); });
      [0.5, 0.62, 0.74, 0.86].forEach((t, i) => a.after(t, () => { arc(a, 3, i % 2 ? 0.1 : -0.1, GOLD, 0.28, 1.5, a.player.yaw + i * 1.5); a.audio.play('orb', p.position, 0.8); if (a.sweep(3.2, 3.2, 20)) quake(a, 0.25); a.fx.burst(p.position.clone().setY(p.position.y + 1.5), 10, { color: GOLD, speed: 7, life: 0.4, size: 0.1 }); }));
      a.after(1.02, () => { const at = ground(a, ahead(a, 1.2)); boom(a, at, 3, JADE, 0xffffff, 'burst'); a.area(at, 3, 26, 1.4); });
    } },
    { name: 'Tinju Seratus Delapan', qi: 68, cooldown: 25, reach: 16, icon: 'fist', use(c) {
      const { a } = c, p = a.player, seq = ['jab', 'cross', 'kick1', 'jab', 'cross', 'kick2', 'sweepkick']; p.invulnerable = 3.4; sigil(c, GOLD, 4, 3.6); a.audio.play('gong', c.feet, 0.9); rush(c, 12, 0.22); const body = worn(a, 'aura', 1.1, { scale: [1.3, 2.8, 1.3], life: 3.3, color: GOLD, power: 1.3 }); body.hold = 0.5;
      seq.forEach((clip, i) => a.after(0.2 + i * 0.3, () => { p.act(clip, 0.32, 1.7, 0); for (let k = 0; k < 4; k++) a.after(k * 0.07, () => { const y = 0.8 + Math.random() * 0.9, at = ahead(a, 1.4 + Math.random() * 1.2, y, (Math.random() - 0.5) * 1.6); a.fx.spawn('ring', { at, scale: 0.8, life: 0.22, color: GOLD, power: 2.6 }).mesh.lookAt(at.clone().add(c.dir)); a.audio.play('orb', at, 0.45); a.sweep(4, 1.2, 8); }); }));
      a.after(2.4, () => { p.act('palm', 0.95, 0.85, 0); });
      a.after(2.72, () => { const from = ahead(a, 1, 1.4); a.audio.play('explosion', from); quake(a, 1.1); palm(a, from, 1.5); a.shoot({ from, dir: c.foe?.alive ? heart(c.foe).sub(from) : c.dir, speed: 26, damage: 130, kind: 'orb', scale: 1.7, color: GOLD, core: 0xfff4c8, power: 2.6, trail: 3, radius: 2.4, splash: 5, pierce: true, life: 0.9, sound: 'explosion', onHit: (at) => { palm(a, at, 3.4); boom(a, at, 5, GOLD); } }); });
    } },
    { name: 'Tangkisan Tongkat', qi: 16, cooldown: 8, reach: 8, icon: 'shield', use(c) {
      const { a } = c, p = a.player; let blocked = 0; p.act('parry', 1.7, 1.2, 0.35, true); a.audio.play('dodge', c.feet);
      const wheel = a.fx.spawn('circle', { at: ahead(a, 0.75, 1.3), scale: 1.25, life: 1.7, color: JADE, power: 1.5, tick: (f) => { f.mesh.position.copy(ahead(a, 0.75, 1.3)); f.mesh.quaternion.setFromUnitVectors(v(0, 1, 0), v(Math.sin(p.yaw), 0, Math.cos(p.yaw))); } }); wheel.hold = 0.5;
      const counter = () => { a.ward = null; a.fx.kill(wheel); p.act('palm', 0.6, 1.3, 0); a.after(0.2, () => { const at = ahead(a, 1.6, 1.2); boom(a, at, 3.4, GOLD, 0xffffff, 'burst'); quake(a, 0.5); a.area(at, 3.6, 30 + blocked * 34, 2); }); };
      a.ward = { t: 1.7, cut: 1, block: (at) => { blocked++; a.audio.play('clang', p.position, 1.2); a.fx.burst(ahead(a, 0.9, 1.3), 24, { color: GOLD, speed: 9, life: 0.4, size: 0.09 }); p.turnTo(Math.atan2(at.x - p.position.x, at.z - p.position.z)); for (const f of near(a, p.position, 4)) f.slow = Math.max(f.slow, 1.5); if (blocked === 1) a.after(0.12, counter); } };
      a.after(1.6, () => { if (!blocked) counter(); });
    } },
  ],
};
