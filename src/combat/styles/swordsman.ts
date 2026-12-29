import { ahead, arc, blow, boom, CRIMSON, ground, heart, MOON, near, pierce, quake, sigil, STORM, UP, v, type Blow, type Cast, type Style } from './kit';

const wave = (c: Cast, damage: number, scale: number, color: number, slow = 0) => c.a.shoot({ from: ahead(c.a, 0.6, 1.2), dir: c.dir, speed: 30, damage, kind: 'slash', scale, color, power: 3, radius: scale * 0.6, pierce: true, life: 1.2, slow, sound: 'burst' });
/** A needle of light at the end of a thrust. */
const needle = (c: Cast, y = 1.25) => { const { a } = c, from = ahead(a, 0.8, y); a.fx.bolt(from, from.clone().addScaledVector(c.dir, 3.4), MOON, 0.5, 0.16); a.fx.burst(from, 6, { color: MOON, speed: 9, life: 0.3, size: 0.07, dir: c.dir, spread: 0.15 }); };

const COMBO: Blow[] = [
  { clip: 'cut1', sec: 0.46, at: [0.18], damage: 18, cuts: [[2.9, 2.5, MOON]] },
  { clip: 'cut2', sec: 0.46, at: [0.16], damage: 18, cuts: [[2.9, 0.6, MOON]] },
  { clip: 'stab', sec: 0.46, at: [0.2], damage: 24, reach: 4, half: 0.5, step: 9, land: (c) => needle(c) },
  { clip: 'whirl', sec: 0.68, at: [0.2, 0.36, 0.5], damage: 13, half: 3.2, cuts: [[3.2, 0.12, MOON, 1.2], [3.4, -0.1, CRIMSON, 1.1], [3.2, 0.1, MOON, 1.0]] },
  { clip: 'flurry', sec: 0.96, at: [0.07, 0.23, 0.39, 0.55, 0.71], damage: 9, reach: 4, half: 0.6, step: 4, speed: 1.25, land: (c, i) => needle(c, 1.25 + [0.16, -0.1, 0.3, -0.28, 0.05][i]) },
  { clip: 'rise', sec: 0.72, at: [0.24], damage: 32, heavy: true, cuts: [[3.6, 1.55, CRIMSON]], land: (c) => wave(c, 18, 1.8, CRIMSON) },
];

export const swordsman: Style = {
  reach: 5,
  attack(c, combo) {
    if (c.sheathed) return blow(c, { clip: 'draw', sec: 0.52, at: [0.23], damage: 34, reach: 4.2, half: 1.5, step: 10, heavy: true, cuts: [[3.8, 0.05, 0xffffff, 1.15]], land: (k) => { arc(k.a, 3.9, 0.05, CRIMSON, 0.42); k.a.fx.burst(ahead(k.a, 1, 1.15), 22, { color: MOON, speed: 10, life: 0.4, size: 0.08, dir: k.dir, spread: 0.7 }); } });
    return blow(c, COMBO[combo % COMBO.length]);
  },
  skills: [
    { name: 'Cabut Pedang Kilat', qi: 28, cooldown: 7, reach: 26, icon: 'dash', use(c) {
      const { a } = c, p = a.player, s = p.model.stow; if (s) s.drawn = false; p.act('draw', 0.72, 1, 0); a.fx.spawn('ring', { at: c.feet.clone().setY(c.feet.y + 0.2), scale: 2.4, life: 0.5, color: MOON }); a.audio.play('ui', c.feet);
      a.after(0.16, () => { if (s) s.drawn = true; a.audio.play('thunder', c.feet, 0.5); a.audio.play('heavySlash', c.feet); const start = pierce(c, 22, 0.18, 46, MOON); a.after(0.2, () => { a.fx.bolt(start.clone().setY(start.y + 1), p.position.clone().setY(p.position.y + 1), STORM, 1.4, 0.45); quake(a, 0.4); }); });
      // the cuts open only after the blade has passed
      a.after(0.62, () => { for (const f of near(a, p.position, 14).slice(0, 8)) if (f.slow > 0) { const h = heart(f); for (const t of [0.5, -0.6, 1.5]) { const x = a.fx.spawn('slash', { at: h, scale: 2.4, life: 0.35, color: 0xffffff, power: 2.6 }); x.mesh.rotation.set(0, Math.random() * 6, t, 'YXZ'); } a.strike(f, 34, p.position); a.audio.play('clang', h, 0.8); } });
    } },
    { name: 'Tebasan Angin Bulan', qi: 26, cooldown: 7, reach: 40, icon: 'moon', use(c) {
      const { a } = c; a.player.act('whirl', 0.72, 1.1, 0.1); a.after(0.72, () => a.player.act('cut2', 0.62, 1, 0.1)); a.after(0.72 + 0.4, () => a.player.act('cut1', 0.62, 1, 0.1));
      [0.24, 0.42, 0.9, 1.3].forEach((t, i) => a.after(t, () => { arc(a, 3.6, [0.15, -0.15, 0.6, 1.5][i], MOON); a.audio.play('heavySlash', a.player.position); wave(c, i === 3 ? 36 : 22, i === 3 ? 3.4 : 2.5, i === 3 ? CRIMSON : MOON, 1.5); a.fx.burst(ahead(a, 0.7, 1.2), 18, { color: MOON, speed: 12, life: 0.5, size: 0.1, dir: c.dir, spread: 0.5 }); }));
    } },
    { name: 'Sepuluh Ribu Pedang', qi: 70, cooldown: 26, reach: 60, icon: 'swords', use(c) {
      const { a } = c, N = 36, goal = c.foe, aim = c.aim.clone(); a.player.act('skyward', 1.5, 0.95, 0); a.player.invulnerable = 1.6; sigil(c, MOON, 5, 2.8); a.audio.play('gong', c.feet, 0.8);
      const dome = a.fx.spawn('circle', { at: c.feet.clone().setY(c.feet.y + 7), scale: 7, life: 3, color: MOON, power: 1.5 }); dome.mesh.rotation.set(0.5 * Math.cos(c.yaw), 0, -0.5 * Math.sin(c.yaw));
      for (let i = 0; i < N; i++) {
        const ring = i % 3, q = (i / N) * 6.28 * 3 + ring, r = 2.6 + ring * 1.7, o = v(Math.cos(q) * r, 4.6 + ring * 1.3 + Math.sin(q) * r * 0.55, -1.2 - ring * 0.5).applyAxisAngle(UP, c.yaw), at = c.feet.clone().add(o), face = (goal?.alive ? heart(goal) : aim.clone()).sub(at), color = i % 4 ? MOON : 0xff7080;
        a.after(0.1 + i * 0.022, () => { const s = a.fx.spawn('sword', { at, scale: 1.9, life: 1.15 + i * 0.022, color, power: 2 }); s.mesh.lookAt(at.clone().add(face)); a.fx.burst(at, 3, { color: MOON, speed: 2, life: 0.5, size: 0.08 }); if (i % 6 === 0) a.audio.play('mount', at, 0.4); });
        a.after(1.22 + i * 0.045, () => { const to = goal?.alive ? heart(goal) : aim.clone().add(v((Math.random() - 0.5) * 7, 0, (Math.random() - 0.5) * 7)); a.shoot({ from: at.clone(), dir: to.sub(at), speed: 58, damage: 11, kind: 'sword', scale: 1.9, color, power: 2.6, trail: 0.28, radius: 0.5, splash: 1.9, home: goal, steer: 6, life: 1.8, sound: i % 3 ? 'clang' : 'burst' }); if (i % 4 === 0) { a.audio.play('slash', at, 0.6); quake(a, 0.12); } });
      }
      a.after(2.5, () => { const p = goal ? ground(a, goal.position) : ground(a, aim), from = p.clone().setY(p.y + 26); a.fx.spawn('circle', { at: p, scale: 6, life: 1, color: MOON }); a.shoot({ from, dir: v(0, -1, 0), speed: 52, damage: 0, kind: 'sword', scale: 11, color: MOON, power: 2.4, trail: 1.6, life: 0.5 }); });
      a.after(3, () => { const p = goal ? ground(a, goal.position) : ground(a, aim); a.fx.spawn('pillar', { at: p.clone().setY(p.y + 8), scale: [2.4, 16, 2.4], life: 1, color: MOON }); boom(a, p, 6, MOON); quake(a, 0.9); a.area(p, 5.5, 74); });
    } },
    { name: 'Bintang Jatuh', qi: 34, cooldown: 11, reach: 24, icon: 'meteor', use(c) {
      const { a } = c, p = a.player; p.invulnerable = 1.1; p.act('rise', 0.42, 1.2, 0); arc(a, 3.4, 1.55, MOON); a.audio.play('heavySlash', c.feet); a.after(0.18, () => a.sweep(3.4, 1.4, 20));
      a.after(0.4, () => { p.act('plunge', 1.15, 1, 0); const d = c.foe ? Math.min(18, Math.max(0, c.foe.position.distanceTo(p.position) - 0.6)) : 6, l = Math.hypot(c.dir.x, c.dir.z) || 1; p.lunge(((c.dir.x / l) * d) / 0.5, 0, ((c.dir.z / l) * d) / 0.5, 0.5); a.fx.spawn('sword', { at: p.position, scale: 4.6, life: 0.62, color: MOON, power: 1.7, tick: (f) => { f.mesh.position.copy(p.position).setY(p.position.y + 5.8 - Math.max(0, f.age - 0.36) * 11); f.mesh.rotation.set(Math.PI / 2, 0, 0); } }); });
      a.after(0.96, () => { const at = ground(a, ahead(a, 0.8)); boom(a, at, 5, MOON, 0xffffff, 'slam'); quake(a, 0.9); a.area(at, 4.8, 66, 1.5); for (let i = 0; i < 9; i++) { const q = i * 0.698, s = a.fx.spawn('sword', { at: at.clone().add(v(Math.sin(q) * 3, 1.7, Math.cos(q) * 3)), scale: 1.7, life: 0.9, color: i % 3 ? MOON : CRIMSON, power: 2 }); s.mesh.lookAt(at.clone().add(v(Math.sin(q) * 3.4, -2, Math.cos(q) * 3.4))); } });
    } },
  ],
};
