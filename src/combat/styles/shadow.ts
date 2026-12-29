import { ahead, arc, blow, boom, GOLD, ground, heart, near, quake, ROSE, rush, SHADE, sigil, spot, UP, v, VIOLET, worn, type Blow, type Cast, type Style } from './kit';

const PETAL = 0xff9ac4, GILT = 0xffd070;
const petals = (c: Cast, n = 14) => c.a.fx.burst(ahead(c.a, 1.4, 1.3), n, { color: PETAL, speed: 5, life: 1.1, size: 0.12, dir: c.dir, spread: 0.9 });
/** A spear of light along the thrust. */
const lunge = (c: Cast, y = 1.25, long = 4) => { const { a } = c, from = ahead(a, 1, y); a.fx.bolt(from, from.clone().addScaledVector(c.dir, long), GILT, 0.8, 0.16); petals(c, 8); };
const LANCE: Blow[] = [
  { clip: 'pierce', sec: 0.44, at: [0.19], damage: 21, reach: 4.6, half: 0.45, step: 8, land: (c) => lunge(c) },
  { clip: 'arc', sec: 0.48, at: [0.2], damage: 18, reach: 4.2, half: 1.7, cuts: [[3.9, 0.1, GILT]], land: (c) => petals(c) },
  { clip: 'kick2', sec: 0.46, at: [0.21], damage: 16, half: 0.8, step: 7, sound: 'orb', slow: 0.8 },
  { clip: 'pierce3', sec: 0.86, at: [0.08, 0.25, 0.42, 0.59], damage: 11, reach: 4.8, half: 0.5, step: 4, speed: 1.25, land: (c, i) => lunge(c, 1.25 + [0.1, -0.2, 0.3, 0][i]) },
  { clip: 'twirl', sec: 0.95, at: [0.12, 0.3, 0.62], damage: 16, reach: 4.4, half: 3.2, heavy: true, speed: 1.3, cuts: [[3.9, 0.12, PETAL, 1.8], [3.9, -0.12, GILT, 1.6], [3.6, 1.5, GILT]] },
];
export const exorcist: Style = {
  reach: 7, attack: (c, combo) => blow(c, LANCE[combo % LANCE.length]),
  skills: [
    { name: 'Tujuh Tusukan Teratai', qi: 24, cooldown: 6, reach: 16, icon: 'spear', use(c) {
      const { a } = c, p = a.player; rush(c, 11, 0.2, 2.2); p.invulnerable = 0.4; for (let r = 0; r < 2; r++) a.after(0.14 + r * 0.5, () => p.act('pierce3', 0.52, 1.6, 0.1));
      for (let i = 0; i < 7; i++) a.after(0.22 + i * 0.125, () => { const s = (i - 3) * 0.09, d = c.dir.clone().applyAxisAngle(UP, i === 6 ? 0 : s); a.audio.play('slash', p.position); a.shoot({ from: ahead(a, 1, 1.1 + (i % 3) * 0.18), dir: d, speed: 60, damage: i === 6 ? 40 : 13, kind: 'arrow', scale: i === 6 ? 5 : 3, color: i % 2 ? PETAL : GILT, power: 3, radius: 0.7, pierce: true, life: i === 6 ? 0.35 : 0.16, trail: 0.3, sound: 'burst' }); petals(c, 10); });
      a.after(1.0, () => quake(a, 0.5));
    } },
    { name: 'Loncatan Naga Turun', qi: 32, cooldown: 9, reach: 26, icon: 'dragon', use(c) {
      const { a } = c, p = a.player, to = spot(c); p.act('leap', 1.4, 1, 0); p.invulnerable = 1.1; a.audio.play('dodge', c.feet); a.fx.spawn('circle', { at: to, scale: 4.6, life: 1, color: GILT }); const d = v().copy(to).sub(p.position).setY(0), l = d.length(), far = Math.max(0, Math.min(22, l - 0.7)); a.after(0.16, () => p.lunge((d.x / (l || 1)) * far / 0.6, 0, (d.z / (l || 1)) * far / 0.6, 0.6));
      const tr = a.fx.trail(GILT, 0.8, 26); a.fx.spawn('glow', { at: p.position, scale: 0.9, life: 0.84, color: GILT, tick: (f) => { f.mesh.position.copy(p.position).setY(p.position.y + 1 + Math.sin(Math.min(1, f.age / 0.8) * 3.14) * 3.4); tr.push(f.mesh.position); } }).done = () => tr.end();
      a.after(0.8, () => { const at = ground(a, ahead(a, 0.8)); boom(a, at, 5, GILT, 0xffffff, 'slam'); quake(a, 1); a.area(at, 4.6, 74, 1.6); a.fx.spawn('lotus', { at, scale: 2.6, life: 1.1, color: PETAL, power: 0.8 }); for (let i = 0; i < 8; i++) { const q = i * 0.785; a.shoot({ from: at.clone().setY(at.y + 0.8), dir: v(Math.sin(q), 0, Math.cos(q)), speed: 22, damage: 14, kind: 'slash', scale: 1.4, color: PETAL, radius: 0.9, pierce: true, life: 0.45, sound: 'burst' }); } });
    } },
    { name: 'Badai Kelopak Trisula', qi: 68, cooldown: 26, reach: 40, icon: 'lotus', use(c) {
      const { a } = c, p = a.player, at = spot(c); p.act('skyward', 1.4, 1, 0); p.invulnerable = 1.6; sigil(c, PETAL, 5, 3); a.audio.play('gong', c.feet, 0.8); a.fx.spawn('circle', { at, scale: 8, life: 3.4, color: PETAL, power: 2 }); a.fx.spawn('lotus', { at, scale: 4.2, life: 3.2, color: PETAL, power: 0.3 });
      for (let i = 0; i < 24; i++) a.after(0.7 + i * 0.09, () => { const q = i * 2.4, r = Math.sqrt(i / 24) * 6.5, to = ground(a, at.clone().add(v(Math.sin(q) * r, 0, Math.cos(q) * r))), from = to.clone().add(v(0, 18, 0)); a.shoot({ from, dir: v(0, -1, 0), speed: 48, damage: 18, kind: 'sword', scale: 3, color: i % 3 ? GILT : PETAL, trail: 0.35, radius: 0.6, splash: 2.2, slow: 1.2, life: 1, sound: i % 3 ? 'clang' : 'burst' }); a.fx.burst(to, 8, { color: PETAL, speed: 4, life: 1.6, size: 0.14, up: 1.4 }); });
      a.after(3, () => { boom(a, at, 8, PETAL); quake(a, 1); a.area(at, 7.5, 80, 1); });
    } },
    { name: 'Putaran Penangkal', qi: 18, cooldown: 9, reach: 6, icon: 'shield', use(c) {
      const { a } = c, p = a.player; p.act('parry', 1.5, 1.4, 0.6, true); const w = worn(a, 'aura', 1.2, { scale: [1.9, 2.8, 1.9], life: 1.5, color: PETAL, power: 1.4 }); w.hold = 0.5; for (let i = 0; i < 6; i++) a.after(i * 0.24, () => { arc(a, 3.2, i % 2 ? 0.2 : -0.2, i % 2 ? PETAL : GILT, 0.3, 1.2, p.yaw + i * 1.3); a.sweep(3.6, 3.2, 9); });
      a.ward = { t: 1.5, cut: 0.9, block: () => { a.audio.play('clang', p.position); a.fx.burst(ahead(a, 0.9, 1.3), 24, { color: GILT, speed: 9, life: 0.5, size: 0.1 }); a.sweep(4, 3.2, 26); } };
    } },
  ],
};

const smoke = (a: Cast['a'], at: ReturnType<typeof v>, n = 46) => { a.fx.burst(at, n, { color: 0x1f9a80, speed: 3.6, life: 0.9, size: 0.34, radius: 0.7 }); a.fx.spawn('blast', { at, scale: 1.5, life: 0.4, color: SHADE, core: 0x103028, power: 1.2 }); };
/** Steps out of the shadow behind the target. */
const behind = (c: Cast, f = c.foe) => { const { a } = c, p = a.player; if (!f) { rush(c, 12, 0.12); return; } const d = v().copy(f.position).sub(p.position).setY(0).normalize(), to = f.position.clone().addScaledVector(d, f.type.radius + 1); smoke(a, p.position.clone().setY(p.position.y + 1)); if (a.walkable(to.x, to.z)) { p.position.x = to.x; p.position.z = to.z; p.position.y = Math.max(p.position.y, a.ground(to.x, to.z) + 0.05); p.model.teleport(); } const y = Math.atan2(f.position.x - p.position.x, f.position.z - p.position.z); p.yaw = y; p.turnTo(y); smoke(a, p.position.clone().setY(p.position.y + 1)); a.audio.play('dodge', p.position); };
const DAGGER: Blow[] = [
  { clip: 'dag1', sec: 0.3, at: [0.12], damage: 13, step: 8, cuts: [[2.2, 0.35, SHADE]] },
  { clip: 'dag2', sec: 0.3, at: [0.12], damage: 13, step: 8, cuts: [[2.2, -0.35, SHADE]] },
  { clip: 'dagx', sec: 0.46, at: [0.19], damage: 24, step: 9, land: (c) => { arc(c.a, 2.5, 0.8, SHADE); arc(c.a, 2.5, -0.8, 0xffffff); } },
  { clip: 'dagspin', sec: 0.64, at: [0.12, 0.24, 0.36, 0.48], damage: 9, half: 3.2, step: 6, cuts: [[2.5, 0.2, SHADE, 1.5], [2.5, -0.2, 0xffffff, 1.2], [2.5, 0.2, SHADE, 1], [2.5, -0.1, SHADE, 0.7]] },
];
export const assassin: Style = {
  reach: 6, attack: (c, combo) => blow(c, { speed: 1.2, ...DAGGER[combo % DAGGER.length] }),
  skills: [
    { name: 'Hujan Belati', qi: 20, cooldown: 5, reach: 34, icon: 'dagger', use(c) {
      const { a } = c; for (let r = 0; r < 2; r++) a.after(r * 0.4, () => a.player.act('throw', 0.5, 1.4, 0.4)); for (let r = 0; r < 2; r++) a.after(0.16 + r * 0.4, () => { a.audio.play('bow', c.hand); for (let i = 0; i < 7; i++) a.shoot({ from: ahead(a, 0.5, 1.25), dir: c.dir.clone().applyAxisAngle(UP, (i - 3) * (r ? 0.05 : 0.13)), speed: 50, damage: 10, kind: 'sword', scale: 0.7, color: SHADE, power: 2.6, trail: 0.16, home: r ? c.foe : null, steer: 4, life: 1, slow: 1.2 }); });
    } },
    { name: 'Langkah Bayangan', qi: 24, cooldown: 7, reach: 28, icon: 'dash', use(c) {
      const { a } = c, p = a.player; p.invulnerable = 0.9; p.act('vanish', 0.2, 1.6, 0); a.audio.play('dark', c.feet, 0.7); a.after(0.14, () => { behind(c); p.act('stabdown', 0.8, 1.1, 0); });
      a.after(0.48, () => { arc(a, 2.8, 1.5, SHADE); const f = c.foe?.alive ? c.foe : null; if (f) { a.strike(f, 78, p.position, 1.5); a.fx.burst(heart(f), 40, { color: SHADE, speed: 9, life: 0.6, size: 0.13 }); } else a.sweep(3, 1.4, 60); a.audio.play('clang', p.position); quake(a, 0.5); });
    } },
    { name: 'Tarian Seribu Bayangan', qi: 66, cooldown: 25, reach: 34, icon: 'swords', use(c) {
      const { a } = c, p = a.player, home = p.position.clone(); p.invulnerable = 3.2; sigil(c, SHADE, 4, 1.2); a.audio.play('gong', c.feet, 0.8); a.audio.play('dark', c.feet); p.act('vanish', 0.3, 1.4, 0);
      for (let i = 0; i < 9; i++) a.after(0.3 + i * 0.26, () => { const list = near(a, i ? p.position : home, 18), f = list.length ? list[i % Math.min(list.length, 4)] : null; behind(c, f); p.act(['dag1', 'dagx', 'dag2', 'dagspin'][i % 4], 0.28, 2, 0); a.after(0.08, () => { arc(a, 3, (i % 3) * 0.9 - 0.8, i % 2 ? SHADE : 0xffffff); a.audio.play('slash', p.position); if (f?.alive) a.strike(f, 32, p.position, 1); else a.sweep(3, 3.2, 26); quake(a, 0.14); }); });
      a.after(2.7, () => { p.act('dagx', 0.6, 1, 0); arc(a, 4, 0.8, SHADE, 0.5); arc(a, 4, -0.8, SHADE, 0.5); boom(a, ground(a, p.position, 0.6), 5, SHADE); quake(a, 0.8); a.area(p.position, 5, 60, 1); });
    } },
    { name: 'Tabir Asap Beracun', qi: 22, cooldown: 12, reach: 8, icon: 'leaf', use(c) {
      const { a } = c, p = a.player, at = c.feet.clone(); p.act('evade', 0.6, 1, 0); p.invulnerable = 1.4; p.evading = 1.4; p.lunge(-c.dir.x * 13, 0, -c.dir.z * 13, 0.36); a.audio.play('dark', at, 0.8); smoke(a, at.clone().setY(at.y + 0.8), 120); a.boost({ t: 6, power: 1.45, haste: 1.2, color: SHADE });
      for (let i = 0; i < 8; i++) a.after(0.2 + i * 0.4, () => { a.fx.burst(at.clone().setY(at.y + 0.6), 34, { color: 0x3cc890, speed: 1.6, life: 1.6, size: 0.4, radius: 3 }); a.area(at, 3.8, 9, 1.4); });
    } },
  ],
};

const thorn = (a: Cast['a'], at: ReturnType<typeof v>, s: number, lean = 0.4) => { const k = a.fx.spawn('crystal', { at: at.clone().setY(at.y - 0.15), scale: [s * 0.8, s * 2.1, s * 0.8], life: 1.5, color: ROSE, core: 0xffc0d8, power: 1.5 }), q = Math.random() * 6.28; k.mesh.rotation.set(Math.cos(q) * lean, q, Math.sin(q) * lean); };
export const morvessa: Style = {
  reach: 60,
  attack(c, combo) {
    const { a } = c, k = combo % 3; a.player.act(k === 2 ? 'cast' : k ? 'hex2' : 'hex1', 0.5, k === 2 ? 1.7 : 1.25, 0.35);
    a.after(0.18, () => { a.audio.play('orb', c.hand); const n = k === 2 ? 3 : 1; for (let i = 0; i < n; i++) a.shoot({ from: ahead(a, 0.7, 1.5), dir: c.dir.clone().applyAxisAngle(UP, (i - (n - 1) / 2) * 0.35), speed: 34, damage: n === 3 ? 10 : 17, kind: 'orb', scale: 0.28, color: k ? ROSE : VIOLET, core: 0xffd0e8, power: 2.4, trail: 0.45, radius: 0.4, splash: 1.4, home: c.foe, steer: 4.5, life: 2, sound: 'burst' }); a.fx.burst(ahead(a, 0.7, 1.5), 12, { color: ROSE, speed: 4, life: 0.4, size: 0.08, dir: c.dir, spread: 0.6 }); }); return 0.46;
  },
  skills: [
    { name: 'Taman Duri Merah', qi: 28, cooldown: 7, reach: 34, icon: 'leaf', use(c) {
      const { a } = c, p = spot(c), dir = v(Math.sin(c.yaw), 0, Math.cos(c.yaw)); a.player.act('cast', 0.9, 1.1, 0.1); sigil(c, ROSE, 1.8, 1); a.audio.play('dark', c.hand, 0.8); a.fx.spawn('circle', { at: p, scale: 5.4, life: 2.4, color: ROSE, power: 1.9 });
      const far = p.distanceTo(c.feet), n = Math.min(12, Math.ceil(far / 1.6)); for (let i = 1; i < n; i++) a.after(0.2 + i * 0.03, () => { const q = ground(a, c.feet.clone().addScaledVector(dir, i * 1.6)); thorn(a, q, 0.7); a.area(q, 1.3, 9, 1); });
      a.after(0.55, () => { a.audio.play('shatter', p, 1.1); quake(a, 0.5); a.area(p, 5, 44, 2.4); for (let i = 0; i < 20; i++) { const r = Math.sqrt(Math.random()) * 4.8, q = Math.random() * 6.28; thorn(a, ground(a, p.clone().add(v(Math.sin(q) * r, 0, Math.cos(q) * r))), 0.8 + Math.random() * 0.9); } a.fx.burst(p, 70, { color: ROSE, speed: 8, life: 1.4, size: 0.15, up: 1.5, radius: 2.5 }); }); a.after(1.5, () => a.area(p, 5, 26, 1.5));
    } },
    { name: 'Cengkeraman Mawar Hitam', qi: 32, cooldown: 9, reach: 30, icon: 'hand', use(c) {
      const { a } = c, f = c.foe; a.player.act('grasp', 1.15, 0.85, 0); a.audio.play('dark', c.hand); if (!f) { a.sweep(5, 0.8, 30); return; }
      const base = f.position.clone(), held = f.seize(1.35, () => base.clone().setY(base.y + 1.6)); for (let i = 0; i < 6; i++) { const q = (i / 6) * 6.28; a.fx.spawn('tail', { scale: 0.16, life: 1.5, color: i % 2 ? ROSE : VIOLET, core: 0xffffff, power: 1.7, tick: (x) => { const o = heart(f), k = Math.min(1, x.age / 0.4), r = f.type.radius + 0.5, w = v(Math.cos(q + x.age), 0, Math.sin(q + x.age)); x.u.uA.value.copy(base).addScaledVector(w, r * 1.9); x.u.uC.value.copy(o).addScaledVector(w, r * 1.9); x.u.uB.value.copy(base).lerp(o, k).addScaledVector(v(Math.cos(q + 2), 0.3, Math.sin(q + 2)), r * 0.7); } }); }
      for (let i = 0; i < 6; i++) a.after(0.3 + i * 0.16, () => { if (!f.alive) return; a.strike(f, 13, a.player.position, 1); a.soul.heal(0.015); a.fx.burst(heart(f), 12, { color: ROSE, speed: 5, life: 0.5, size: 0.1 }); }); a.after(1.35, () => { const o = heart(f); boom(a, o, 3, ROSE, 0xffffff, 'shatter'); quake(a, held ? 0.6 : 0.3); if (f.alive) a.strike(f, 56, a.player.position, 1); });
    } },
    { name: 'Gerhana Mawar', qi: 72, cooldown: 28, reach: 50, icon: 'moon', use(c) {
      const { a } = c, p = spot(c), sky = p.clone().setY(p.y + 13); a.player.act('wide', 1.45, 0.75, 0); a.player.invulnerable = 1.9; sigil(c, ROSE, 5, 3); a.audio.play('gong', c.feet, 0.8); a.fx.spawn('circle', { at: p, scale: 9, life: 4, color: ROSE, power: 1.8 }); a.fx.spawn('circle', { at: sky, scale: 6, life: 3.6, color: VIOLET, power: 1.6 });
      a.fx.spawn('orb', { at: sky, scale: 0.3, life: 3.5, color: VIOLET, core: 0x200010, power: 2.4, tick: (f) => f.mesh.scale.setScalar(Math.min(3.4, 0.3 + f.age * 2.2)) });
      for (let i = 0; i < 26; i++) a.after(1 + i * 0.09, () => { const near_ = near(a, p, 9), f = near_.length ? near_[i % near_.length] : null, q = Math.random() * 6.28, r = Math.random() * 7, to = f && i % 2 ? heart(f) : ground(a, p.clone().add(v(Math.sin(q) * r, 0, Math.cos(q) * r))), from = sky.clone().add(v(Math.sin(q) * 2.6, 0, Math.cos(q) * 2.6)); a.shoot({ from, dir: to.clone().sub(from), speed: 36, damage: 17, kind: 'orb', scale: 0.34, color: i % 2 ? ROSE : VIOLET, core: 0xffd0e8, trail: 0.7, radius: 0.5, splash: 2.2, life: 1.4, sound: 'burst' }); });
      a.after(3.5, () => { a.fx.spawn('lotus', { at: p, scale: 5, life: 1.7, color: ROSE, power: 0.9 }); boom(a, p, 9, ROSE); quake(a, 1.3); a.area(p, 8.5, 120, 2); for (let i = 0; i < 16; i++) { const q = i * 0.39; thorn(a, ground(a, p.clone().add(v(Math.sin(q) * 6, 0, Math.cos(q) * 6))), 1.8, 0.7); } a.soul.heal(0.2); });
    } },
    { name: 'Kabut Kelopak', qi: 20, cooldown: 10, reach: 14, icon: 'lotus', use(c) {
      const { a } = c, p = a.player, at = p.position.clone(); p.act('burst', 0.7, 1.2, 0); p.invulnerable = 0.8; boom(a, ground(a, at, 0.4), 5, ROSE, 0xffd0e8, 'burst'); a.area(at, 5.4, 26, 2.4); p.lunge(-c.dir.x * 17, 0, -c.dir.z * 17, 0.4); a.fx.burst(at.clone().setY(at.y + 1), 90, { color: ROSE, speed: 6, life: 1.6, size: 0.16, radius: 1 });
      const s = worn(a, 'shield', 1, { scale: 1.25, life: 5, color: ROSE, power: 1 }); s.mesh.scale.set(1.2, 1.3, 1.2); const spin = s.tick!; s.tick = (f, dt) => { spin(f, dt); f.mesh.rotation.y += dt * 3; }; a.ward = { t: 5, cut: 0.45, block: () => a.fx.burst(p.position.clone().setY(p.position.y + 1), 14, { color: GOLD, speed: 5, life: 0.4, size: 0.09 }) };
    } },
  ],
};
