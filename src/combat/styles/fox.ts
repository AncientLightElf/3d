import { Vector3 } from 'three';
import type { Arena } from '../Arena';
import { ahead, BLOOD, blow, boom, ground, heart, near, quake, rake, rush, UP, v, type Blow, type Style } from './kit';

const PALE = 0xffb8d8, hue = (a: Arena) => (a.boon?.rage ? BLOOD : ROSY), ROSY = 0xff5c9c;
/** A spirit tail growing from the fox's back to a point; `lift` bows it upwards. */
const tail = (a: Arena, k: number, life: number, to: (age: number, out: Vector3) => void, lift: (age: number) => number, wide = 0.34) => {
  const p = a.player, from = v(), end = v(), mid = v(), f = a.fx.spawn('tail', { scale: wide, life, color: hue(a), core: PALE, power: 1.7 });
  const place = () => { if (p.model.tails && k < 8) p.model.tails.point(k, 1, from); else from.copy(ahead(a, -0.2, 0.8)); to(f.age, end); mid.copy(from).lerp(end, 0.45); mid.y += lift(f.age); f.u.uA.value.copy(from); f.u.uC.value.copy(mid); f.u.uB.value.copy(end); }; f.tick = place; place(); return f;
};
const COMBO: Blow[] = [
  { clip: 'claw1', sec: 0.42, at: [0.2], damage: 15, step: 7, land: (c) => rake(c.a, 1.9, 0.75, hue(c.a)) },
  { clip: 'claw2', sec: 0.42, at: [0.2], damage: 15, step: 7, land: (c) => rake(c.a, 1.9, -0.75, hue(c.a)) },
  { clip: 'lash', sec: 0.52, at: [0.24], damage: 21, reach: 4.4, half: 2.6, step: 2, slow: 0.8, land: (c) => { const { a } = c; for (let i = 0; i < 3; i++) { const s = (i - 1) * 0.5; tail(a, 3 + i, 0.42, (t, o) => { const q = a.player.yaw + (t / 0.42 - 0.5) * 3.4 + s, p = a.player.position; o.set(p.x + Math.sin(q) * 3.9, p.y + 0.9 + s, p.z + Math.cos(q) * 3.9); }, () => 0.4, 0.19); } } },
  { clip: 'claw3', sec: 0.62, at: [0.3], damage: 30, heavy: true, step: 9, land: (c) => { const { a } = c; rake(a, 2.2, 1.1, hue(a)); rake(a, 2.1, -1.1, hue(a)); for (const s of [-0.16, 0, 0.16]) a.shoot({ from: ahead(a, 0.8, 1), dir: c.dir.clone().applyAxisAngle(UP, s), speed: 26, damage: 9, kind: 'slash', scale: 1.4, color: hue(a), radius: 0.9, pierce: true, life: 0.5, sound: 'burst' }); } },
];

export const shirayume: Style = {
  reach: 6,
  attack(c, combo) { const b = COMBO[combo % COMBO.length]; if (b.clip === 'lash') c.a.player.model.tails?.act('lash'); return blow(c, b); },
  skills: [
    { name: 'Cengkeraman Cakar', qi: 24, cooldown: 7, reach: 16, icon: 'claw', use(c) {
      const { a } = c, p = a.player, prey = c.foe; p.act('grab', 1.5, 1, 0); p.model.tails?.act('grip'); p.invulnerable = 0.9; rush(c, 14, 0.36, 0.6); a.audio.play('growl', c.feet, 0.7);
      a.after(0.42, () => {
        const f = prey?.alive && prey.position.distanceTo(p.position) < 4 + prey.type.radius ? prey : near(a, p.position, 3)[0]; rake(a, 2, 0.4, hue(a)); a.audio.play('slash', p.position); if (!f) return;
        const held = f.seize(0.8, () => ahead(a, 0.75 + f.type.radius, 0.35)), at = () => (held ? ahead(a, 0.85, 1.1) : heart(f)); a.strike(f, 18, p.position, 1);
        // a spirit paw closes round the prey
        for (let i = 0; i < 5; i++) { const q = (i / 5) * 6.28; a.fx.spawn('tail', { scale: 0.13, life: 0.85, color: hue(a), core: 0xffffff, power: 2, tick: (g) => { const o = at(), s = f.type.radius + 0.9 - Math.min(1, g.age / 0.6) * 0.55, w = v(Math.cos(q), 0, Math.sin(q)); g.u.uA.value.copy(o).addScaledVector(w, s * 1.1).setY(o.y + 1.5); g.u.uC.value.copy(o).addScaledVector(w, s * 1.5).setY(o.y + 0.3); g.u.uB.value.copy(o).addScaledVector(w, s * 0.25).setY(o.y - 0.4); } }); }
        [0.45, 0.6, 0.75].forEach((t, i) => a.after(t, () => { if (!f.alive) return; a.strike(f, i === 2 ? 62 : 22, p.position, 1.5); const o = at(); a.fx.burst(o, 26, { color: BLOOD, speed: 5 + i * 3, life: 0.6, size: 0.12, gravity: 1 }); a.audio.play(i === 2 ? 'shatter' : 'clang', o, 0.9); quake(a, 0.2 + i * 0.15); if (i === 2) a.fx.spawn('blast', { at: o, scale: 1.8, life: 0.5, color: hue(a), core: 0xffffff }); }));
      });
    } },
    { name: 'Tusukan Sembilan Ekor', qi: 28, cooldown: 8, reach: 22, icon: 'tails', use(c) {
      const { a } = c, p = a.player, aim = c.aim.clone(), mark = () => (c.foe?.alive ? heart(c.foe) : aim); p.act('sting', 1.1, 1, 0.1); p.model.tails?.act('sting'); a.audio.play('dark', c.feet, 0.7);
      for (let k = 0; k < 9; k++) a.after([0.2, 0.44, 0.68][k % 3] + Math.floor(k / 3) * 0.05, () => {
        const off = v((Math.random() - 0.5) * 1.3, (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 1.3), side = (k - 4) * 0.5, back = ahead(a, -0.6, 2.4 + (k % 3) * 0.5, side); a.audio.play('slash', p.position, 0.8);
        tail(a, k, 0.46, (t, o) => { const m = mark().clone().add(off), s = Math.min(1, t / 0.1); o.copy(back).lerp(m, s * s); if (t > 0.26) o.lerp(back, (t - 0.26) / 0.2); }, () => 0.9, 0.24);
        a.after(0.1, () => { const m = mark().clone().add(off); a.fx.burst(m, 14, { color: hue(a), speed: 8, life: 0.4, size: 0.1 }); a.fx.spawn('ring', { at: m, scale: 0.9, life: 0.25, color: PALE }).mesh.lookAt(p.position); a.area(m, 1.1, 15, 1); quake(a, 0.12); });
      });
    } },
    { name: 'Roh Rubah Leluhur', qi: 66, cooldown: 34, reach: 14, icon: 'fox', use(c) {
      const { a } = c, p = a.player; p.act('rage', 1.7, 1, 0); p.model.tails?.act('rage'); p.invulnerable = 2; a.audio.play('gong', c.feet, 0.8); a.audio.play('growl', c.feet, 1);
      a.fx.spawn('circle', { at: c.feet.clone().setY(c.feet.y + 0.1), scale: 5, life: 2, color: BLOOD, power: 2.2 }); for (let i = 0; i < 9; i++) { const q = (i / 9) * 6.28; a.after(0.1 + i * 0.05, () => { const o = c.feet; tail(a, 8, 1.3, (t, e) => e.set(o.x + Math.sin(q + t * 1.6) * (1 + t * 2.4), o.y + 0.6 + t * 2.4, o.z + Math.cos(q + t * 1.6) * (1 + t * 2.4)), (t) => -0.2 + t, 0.32); }); }
      a.after(0.62, () => { a.boost({ t: 20, power: 1.7, haste: 1.3, leech: 0.12, guard: 0.25, color: BLOOD, rage: true }); a.audio.play('roar', p.position, 1.5); boom(a, ground(a, p.position, 0.4), 8, BLOOD); quake(a, 1.2); a.area(p.position, 8, 60, 2.5); a.fx.spawn('pillar', { at: p.position.clone().setY(p.position.y + 10), scale: [2.6, 20, 2.6], life: 1.6, color: BLOOD, power: 2.4 }); });
    } },
    { name: 'Hantaman Sembilan Ekor', qi: 34, cooldown: 10, reach: 24, icon: 'slam', use(c) {
      const { a } = c, p = a.player, at = c.foe ? ground(a, c.foe.position) : ground(a, c.aim), yaw = c.yaw; p.act('slam', 1.25, 1, 0); p.model.tails?.act('slam'); p.invulnerable = 0.7; a.audio.play('dark', c.feet, 0.8); a.fx.spawn('circle', { at, scale: 5, life: 1, color: hue(a), power: 1.7 });
      for (let k = 0; k < 9; k++) {
        const s = (k - 4) / 4, land = at.clone().add(v(Math.cos(yaw) * s * 3.6, 0, -Math.sin(yaw) * s * 3.6)).addScaledVector(v(Math.sin(yaw), 0, Math.cos(yaw)), -Math.abs(s) * 1.2), high = p.position.clone().add(v(Math.cos(yaw) * s * 4.4, 7.4 - Math.abs(s) * 2, -Math.sin(yaw) * s * 4.4)); land.y = a.ground(land.x, land.z) + 0.2;
        tail(a, k, 1.1, (t, o) => { const u = Math.min(1, t / 0.38), d = Math.min(1, Math.max(0, (t - 0.44) / 0.15)); o.copy(p.position).setY(p.position.y + 1).lerp(high, u * (2 - u)).lerp(land, d * d); }, (t) => (t < 0.44 ? 0.4 : 3.4 - Math.min(1, (t - 0.44) / 0.15) * 1.6), 0.5);
        a.after(0.58 + Math.abs(s) * 0.05, () => { a.fx.spawn('blast', { at: land, scale: 1.7, life: 0.6, color: hue(a), core: 0xffffff }); a.fx.burst(land, 20, { color: hue(a), speed: 10, life: 0.8, size: 0.16, up: 1.4, gravity: 1 }); });
      }
      a.after(0.6, () => { boom(a, at, 6, hue(a), PALE, 'slam'); quake(a, 1.1); a.area(at, 5.2, 78, 1.8); });
    } },
  ],
};
