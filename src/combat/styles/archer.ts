import { ahead, blow, boom, GOLD, ground, heart, JADE, near, quake, sigil, spot, UP, v, type Blow, type Cast, type Style } from './kit';

const loose = (c: Cast, n: number, spread: number, damage: number, o: { color?: number; speed?: number; pierce?: boolean; y?: number; trail?: number } = {}) => {
  const { a } = c, from = ahead(a, 0.55, o.y ?? 1.35), dir = (c.foe?.alive ? heart(c.foe) : c.aim.clone()).sub(from).normalize(), color = o.color ?? JADE; a.audio.play('bow', from);
  for (let i = 0; i < n; i++) a.shoot({ from: from.clone(), dir: dir.clone().applyAxisAngle(UP, (i - (n - 1) / 2) * spread), speed: o.speed ?? 64, damage, color, trail: o.trail ?? 0.12, home: c.foe, steer: 3, life: 1.6, pierce: o.pierce, scale: o.pierce ? 1.7 : 1 });
  a.fx.spawn('ring', { at: from, scale: 0.5, life: 0.25, color }).mesh.lookAt(from.clone().add(dir)); a.fx.burst(from, 8, { color, speed: 5, life: 0.35, size: 0.07, dir, spread: 0.3 });
};
/** Up close the bow is a staff and the feet are quick. */
const CLOSE: Blow[] = [
  { clip: 'bowhit', sec: 0.42, at: [0.2], damage: 17, cuts: [[1.9, 0.3, JADE]] },
  { clip: 'kick2', sec: 0.46, at: [0.21], damage: 20, half: 0.9, step: 6, sound: 'orb', slow: 0.8 },
  { clip: 'flipkick', sec: 0.66, at: [0.2], damage: 22, step: 0, sound: 'orb', slow: 1, land: (c) => { const { a } = c; a.player.lunge(-c.dir.x * 9, 0, -c.dir.z * 9, 0.28); a.after(0.3, () => loose(c, 3, 0.09, 12)); } },
];

export const maiden: Style = {
  reach: 75,
  attack(c, combo) {
    const { a } = c; if (c.foe && c.foe.position.distanceTo(a.player.position) < 2.9 + c.foe.type.radius) return blow(c, CLOSE[combo % 3]);
    if (combo % 5 === 4) { a.player.act('kneelshot', 0.84, 1.25, 0); a.after(0.5, () => { loose(c, 1, 0, 34, { color: GOLD, speed: 90, pierce: true, y: 1.0, trail: 0.24 }); quake(a, 0.12); }); return 0.8; }
    a.player.act('shoot', 0.5, 1.8, 0.45); a.after(0.17, () => (combo % 5 === 2 ? loose(c, 3, 0.07, 10) : loose(c, 1, 0, 16))); return 0.44;
  },
  skills: [
    { name: 'Hujan Panah Roh', qi: 28, cooldown: 7, reach: 34, icon: 'rain', use(c) {
      const { a } = c, p = spot(c); a.player.act('skyward', 1.0, 1.4, 0); a.fx.spawn('circle', { at: p, scale: 6.5, life: 3.1, color: JADE, power: 2 }); a.fx.spawn('circle', { at: p.clone().setY(p.y + 17), scale: 6.5, life: 3.1, color: GOLD, power: 1.4 });
      a.after(0.3, () => { a.audio.play('bow', c.hand); a.shoot({ from: c.hand.clone(), dir: UP.clone().addScaledVector(c.dir, 0.2), speed: 60, damage: 0, color: GOLD, trail: 0.25, life: 0.5, scale: 1.4 }); });
      for (let i = 0; i < 34; i++) a.after(0.75 + i * 0.06, () => { const r = Math.sqrt(Math.random()) * 6, q = Math.random() * 6.28, from = p.clone().add(v(Math.sin(q) * r, 17, Math.cos(q) * r)); a.shoot({ from, dir: v(0.06, -1, 0.04), speed: 46, damage: 9, color: i % 3 ? JADE : GOLD, trail: 0.16, life: 1.2, scale: 1.5, splash: 1.7, slow: 1.2 }); if (i % 5 === 0) a.audio.play('bow', p, 0.5); });
    } },
    { name: 'Panah Naga', qi: 36, cooldown: 10, reach: 80, icon: 'dragon', use(c) {
      const { a } = c; a.player.act('kneelshot', 1.1, 1, 0); sigil(c, GOLD, 2.2, 1); a.audio.play('cast', c.hand); a.fx.spawn('glow', { at: ahead(a, 0.6, 1), scale: 1.5, life: 0.7, color: GOLD });
      a.after(0.64, () => {
        const from = ahead(a, 0.6, 1.05); if (c.foe?.alive) c.dir.copy(heart(c.foe)).sub(from).normalize(); a.audio.play('heavySlash', from); a.audio.play('roar', from, 0.55); quake(a, 0.5); const side = v().crossVectors(c.dir, UP).normalize(), top = v().crossVectors(side, c.dir);
        a.shoot({ from: from.clone(), dir: c.dir, speed: 44, damage: 66, color: GOLD, trail: 0.9, pierce: true, radius: 1.5, scale: 4.5, life: 2, power: 3.4, sound: 'burst', slow: 1 });
        for (let k = 0; k < 3; k++) { const color = k ? JADE : GOLD, tr = a.fx.trail(color, 0.45, 30); a.fx.spawn('glow', { at: from, scale: 0.7, life: 1.6, color, tick: (f) => { const q = f.age * 15 + (k * 6.28) / 3, r = 0.5 + Math.min(1, f.age * 3) * 0.7; f.mesh.position.copy(from).addScaledVector(c.dir, f.age * 44).addScaledVector(side, Math.cos(q) * r).addScaledVector(top, Math.sin(q) * r); tr.push(f.mesh.position); a.fx.burst(f.mesh.position, 1, { color, speed: 1.5, life: 0.7, size: 0.13 }); } }).done = () => tr.end(); }
      });
    } },
    { name: 'Sembilan Busur Bayangan', qi: 70, cooldown: 26, reach: 70, icon: 'suns', use(c) {
      const { a } = c, goal = c.foe, aim = c.aim.clone(); a.player.act('spinshot', 1.3, 0.75, 0); a.player.invulnerable = 1.9; sigil(c, JADE, 5, 3); a.audio.play('gong', c.feet, 0.8);
      const face = Math.atan2(c.dir.x, c.dir.z), mark = () => (goal?.alive ? heart(goal) : aim.clone());
      for (let i = 0; i < 9; i++) {
        const q = ((i - 4) / 4) * 1.25, at = c.feet.clone().add(v(Math.sin(q) * 5, 2.6 + Math.cos(q) * 3, -1.4).applyAxisAngle(UP, face));
        a.after(0.12 + i * 0.06, () => { const b = a.fx.spawn('slash', { at, scale: 1.1, life: 2.9 - i * 0.06, color: i % 2 ? JADE : GOLD, core: 0xffffff, power: 1.6 }); b.hold = 0.33; b.tick = () => { b.mesh.lookAt(mark()); b.mesh.rotateZ(Math.PI / 2); }; a.audio.play('mount', at, 0.35); });
        for (let k = 0; k < 5; k++) a.after(0.95 + i * 0.05 + k * 0.38, () => { const to = mark(); if (!goal?.alive) to.add(v((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6)); a.shoot({ from: at.clone(), dir: to.sub(at), speed: 72, damage: 9, color: i % 2 ? JADE : GOLD, trail: 0.2, scale: 1.5, home: goal, steer: 5, life: 1.8, splash: 1.4 }); if (i % 3 === 0) a.audio.play('bow', at, 0.55); });
      }
      a.after(2.95, () => { loose(c, 1, 0, 90, { color: GOLD, speed: 100, pierce: true, trail: 0.6 }); quake(a, 0.6); a.audio.play('explosion', c.hand, 0.7); });
    } },
    { name: 'Salto Lima Panah', qi: 18, cooldown: 5, reach: 60, icon: 'dodge', use(c) {
      const { a } = c, p = a.player; p.invulnerable = 0.85; p.evading = 0.85; p.act('backshot', 1.0, 1.05, 0); p.lunge(-c.dir.x * 15, 0, -c.dir.z * 15, 0.42); a.audio.play('dodge', c.feet);
      const trap = ground(a, c.feet), prey = near(a, c.feet, 3.4); a.fx.spawn('circle', { at: trap, scale: 3, life: 1.1, color: JADE }); a.after(0.34, () => { boom(a, trap, 3, JADE, 0xffffff, 'burst'); a.area(trap, 3.2, 16, 1.6); for (const f of prey) f.slow = 2; }); a.after(0.62, () => { loose(c, 5, 0.09, 15, { color: GOLD, y: 1.9, trail: 0.2 }); });
    } },
  ],
};
