import { CylinderGeometry, Group, InstancedMesh, Line, LineBasicMaterial, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3, BufferGeometry, BufferAttribute, type Material, type PerspectiveCamera } from 'three';
import type { Arena } from '../combat/Arena';
import type { Foe, FoeKind } from '../combat/Foe';
import { FOES } from '../combat/moves';
import { clamp, damp, dampAngle } from '../core/math';
import type { Fx } from '../fx/Effects';
import type { Physics } from '../physics/Physics';
import type { CharacterModel } from '../player/CharacterModel';
import type { Built } from '../progress/Cultivation';
import { CROPS, def, FISH, growth, PIECES, type ItemId, type Piece } from '../progress/Items';
import type { QuestEvent } from '../progress/Quests';
import { shared, worldMaterial } from '../rendering/shared';
import type { Buildings } from '../world/Buildings';
import type { Forest } from '../world/Forest';
import type { Lands } from '../world/Lands';
import { Pieces, type Made } from '../world/Pieces';
import type { Item } from '../world/Scatter';
import type { WorldData } from '../world/WorldData';
import type { Realm } from './Realm';

/** Something the player can do right here. */
export interface Deed { code: string; label: string; run?(): void }
/** A target worked on with a tool. */
export interface Work { at: Vector3; tool: 'pick' | 'axe'; sound: 'mine' | 'chop'; color: number; max: number; left(): number; /** Returns true when the job is finished. */ hit(): boolean; done(): void }
export interface LifeDeps { arena: Arena; data: WorldData; physics: Physics; buildings: Buildings; forest: Forest; lands: Lands; realm: Realm; camera: PerspectiveCamera; wood: Material; scene: { add(o: Group): void }; give(id: ItemId, n: number): void; event(e: QuestEvent): void; toast(s: string): void; save(): void; rebuilt(): void }

const UP = new Vector3(0, 1, 0), tmp = new Vector3(), dir = new Vector3(), q = new Quaternion(), lean = new Matrix4(), pivot = new Matrix4();
const REGROW = 240, BAIT: Partial<Record<FoeKind, ItemId>> = { buffalo: 'padi', moose: 'padi', cloudmoose: 'padi', boar: 'padi', rat: 'padi' };
const cell = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`;

/** Life between battles: felling trees, fishing, farming, building and tamed beasts. */
export class Life {
  readonly root = new Group();
  /** Piece being placed. */
  placing: { piece: Piece; made: Made; yaw: number; ok: boolean; mark: Fx } | null = null;
  pet: { kind: FoeKind; body: CharacterModel; at: Vector3; v: Vector3; yaw: number; wait: number; busy: number } | null = null;
  cast: { bob: Mesh; line: Line; at: Vector3; t: number; bite: number; rod: Fx } | null = null;
  private pieces: Pieces;
  private built: { b: Built; made: Made }[] = [];
  private plots: { key: string; at: Vector3; crop: Mesh | null; seed: string }[] = [];
  private falling: { it: Item; t: number; axis: Vector3; meshes: InstancedMesh[]; done: boolean }[] = [];
  private stumps: { it: Item; mesh: Mesh; t: number }[] = [];
  private wounds = new Map<Item, number>();
  private calling = '';
  private tick = 0;

  constructor(private d: LifeDeps) {
    this.pieces = new Pieces(d.buildings, d.wood, d.lands); d.scene.add(this.root); const h = d.data.meta.landmarks.herbTerrace, c = d.realm.open(new Vector3(h[0], 0, h[2]), 0, 18, 6);
    for (let i = 0; i < 6; i++) { const x = Math.round(c.x + (i % 3) * 4 - 4), z = Math.round(c.z + Math.floor(i / 3) * 4 - 2), y = d.data.coarseHeight(x, z), m = this.pieces.make('ladang', x, y, z, 0); this.root.add(m.root); this.plot(x, y, z); }
    for (const b of d.arena.soul.state.built) this.raise(b);
  }

  /** Where spouses live: the newest house, if any. */
  get home(): { at: Vector3; yaw: number } | null { const b = this.d.arena.soul.state.built.findLast((x) => x.k === 'rumah' || x.k === 'aula'); return b ? { at: new Vector3(b.x, b.y, b.z), yaw: b.r } : null; }
  near(id: string, p: Vector3, r: number) { return this.built.some((x) => x.b.k === id && Math.hypot(x.b.x - p.x, x.b.z - p.z) < r); }
  /** A calm place doubles as a better spot to meditate. */
  restful(p: Vector3): string | null { if (this.near('kolam', p, 3.6)) return 'kolam'; if (this.near('meja', p, 3) || this.near('gazebo', p, 5) || this.near('api', p, 4)) return 'santai'; return null; }

  // --- trees ---------------------------------------------------------------

  tree(p: Vector3): Work | null {
    let best: Item | null = null, d = 2.6; this.d.forest.trees.forNear(p.x, p.z, 4, (it, e) => { const r = e - 0.3 * it.s; if (!it.hidden && r < d && Math.abs(it.y - p.y) < 3) { d = r; best = it; } }); const it = best as Item | null; if (!it) return null;
    const max = it.s > 1.3 ? 5 : 3, left = () => max - (this.wounds.get(it) ?? 0); return { at: new Vector3(it.x, it.y + 1.1, it.z), tool: 'axe', sound: 'chop', color: 0xffc070, max, left, hit: () => { this.wounds.set(it, (this.wounds.get(it) ?? 0) + 1); return left() <= 0; }, done: () => this.fell(it) };
  }

  private fell(it: Item) {
    const { arena: a, forest, physics } = this.d, p = a.player.position; this.wounds.delete(it); it.hidden = true; forest.trees.invalidate(); physics.refresh();
    const axis = new Vector3(it.z - p.z, 0, -(it.x - p.x)).normalize(), list = forest.trees.types[it.type].lods[0].map((part) => { const m = new InstancedMesh(part.geometry, part.material, 1); m.setMatrixAt(0, it.m); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.root.add(m); return m; });
    this.falling.push({ it, t: 0, axis, meshes: list, done: false }); a.audio.play('fell', new Vector3(it.x, it.y, it.z), 1.2);
    const s = 0.2 + it.s * 0.05, mesh = new Mesh(new CylinderGeometry(s, s * 1.25, 0.6, 10), this.d.wood); mesh.position.set(it.x, this.d.data.height(it.x, it.z) + 0.25, it.z); mesh.castShadow = mesh.receiveShadow = true; this.root.add(mesh); this.stumps.push({ it, mesh, t: REGROW });
  }

  private trees(dt: number) {
    for (const f of this.falling) {
      f.t += dt; const a = Math.min(1.45, 0.5 * 2.6 * f.t * f.t * 0.75), it = f.it; if (a >= 1.45 && !f.done) { f.done = true; const c = tmp.set(it.x, it.y, it.z).addScaledVector(dir.crossVectors(f.axis, UP).negate(), 4 * it.s); this.d.arena.fx.burst(c.clone().setY(this.d.data.height(c.x, c.z) + 0.5), 60, { color: 0xb8c890, speed: 6, life: 1.2, size: 0.16, up: 1, radius: 3 }); this.d.arena.fx.shake = Math.max(this.d.arena.fx.shake, 0.6); this.d.give('kayu', 2 + Math.round(it.s * 2)); if (Math.random() < 0.18) this.d.give('ginseng', 1); if (Math.random() < 0.05) this.d.give('bpersik', 1); this.d.event('chop'); }
      q.setFromAxisAngle(f.axis, a); const sink = Math.max(0, f.t - 3) * 0.7; lean.makeTranslation(it.x, it.y - sink, it.z).multiply(pivot.makeRotationFromQuaternion(q)).multiply(pivot.makeTranslation(-it.x, -it.y, -it.z)).multiply(it.m); for (const m of f.meshes) { m.setMatrixAt(0, lean); m.instanceMatrix.needsUpdate = true; }
    }
    for (const f of this.falling) if (f.t > 6) for (const m of f.meshes) { m.removeFromParent(); m.dispose(); } this.falling = this.falling.filter((f) => f.t <= 6);
    for (const s of this.stumps) if ((s.t -= dt) <= 0) { s.it.hidden = false; s.mesh.removeFromParent(); s.mesh.geometry.dispose(); this.d.forest.trees.invalidate(); this.d.physics.refresh(); } this.stumps = this.stumps.filter((s) => s.t > 0);
  }

  // --- fishing -------------------------------------------------------------

  private water(): Vector3 | null {
    const p = this.d.arena.player, { data } = this.d; this.d.camera.getWorldDirection(dir).setY(0).normalize(); if (p.state !== 'ground') return null;
    for (let r = 3; r <= 11; r += 1) { const x = p.position.x + dir.x * r, z = p.position.z + dir.z * r, w = data.waterLevel(x, z); if (w - data.height(x, z) > 0.9 && w < p.position.y + 1 && w > p.position.y - 5) return new Vector3(x + dir.x * 1.5, w, z + dir.z * 1.5); } return null;
  }

  private throwLine(at: Vector3) {
    const { arena: a } = this.d, bob = new Mesh(new SphereGeometry(0.11, 12, 9), worldMaterial(new MeshStandardMaterial({ color: 0xd83a2a, roughness: 0.4 }), { key: 'bob' })), g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(17 * 3), 3)); const line = new Line(g, new LineBasicMaterial({ color: 0xe8f0f0 })); line.frustumCulled = false; bob.castShadow = true; this.root.add(bob, line);
    const rod = a.fx.spawn('rod', { scale: 1, life: 1e9, color: 0xc89a5a, power: 1.2 }); rod.hold = 0.4; this.cast = { bob, line, at, t: 0, bite: 2.5 + Math.random() * 5, rod }; a.player.sitting = false; a.player.act('interact', 0.8, 1, 0); a.after(0.35, () => a.audio.play('splash', at, 0.8)); a.player.turnTo(Math.atan2(at.x - a.player.position.x, at.z - a.player.position.z));
  }

  reel(): void {
    const c = this.cast; if (!c) return; const { arena: a } = this.d, hooked = c.t > c.bite && c.t < c.bite + 1.5; c.bob.removeFromParent(); c.line.removeFromParent(); c.line.geometry.dispose(); a.fx.kill(c.rod); this.cast = null; if (!hooked) { this.d.toast(c.t > c.bite ? 'Ikannya lepas' : 'Terlalu cepat'); return; }
    let w = Math.random() * FISH.reduce((s, [, n]) => s + n, 0), id: ItemId = 'ikan'; for (const [k, n] of FISH) { w -= n; if (w <= 0) { id = k; break; } } a.audio.play('splash', c.at, 1.2); a.fx.burst(c.at, 40, { color: 0xbfe8f0, speed: 5, life: 0.8, size: 0.1, up: 2, gravity: 1 }); a.player.act('interact', 0.7, 1.3, 0); this.d.give(id, 1); a.soul.gain(id === 'ikan' ? 6 : 22); this.d.event('fish');
  }

  private angle(dt: number) {
    const c = this.cast; if (!c) return; const { arena: a } = this.d, p = a.player; c.t += dt; if (p.state !== 'ground' || Math.hypot(p.velocity.x, p.velocity.z) > 1.2 || !a.alive || c.t > c.bite + 2.4) { if (c.t <= c.bite + 2.4) c.t = -1; this.reel(); return; }
    const pull = c.t > c.bite && c.t < c.bite + 1.5, fly = clamp(c.t / 0.5), t = shared.uTime.value; if (pull && c.t - dt <= c.bite) { a.audio.play('splash', c.at, 1); a.fx.burst(c.at, 22, { color: 0xbfe8f0, speed: 3, life: 0.6, size: 0.08, up: 1.5 }); }
    const f = p.yaw, hand = p.model.bone('handR')?.getWorldPosition(new Vector3()) ?? p.position.clone().setY(p.position.y + 1.1), up = new Vector3(Math.sin(f) * 0.75, 0.75 + (pull ? 0.12 * Math.sin(t * 30) : 0), Math.cos(f) * 0.75).normalize(), tip = hand.clone().addScaledVector(up, 2.2), b = c.bob.position; c.rod.mesh.position.copy(hand); c.rod.mesh.quaternion.setFromUnitVectors(UP, up);
    b.copy(tip).lerp(c.at, fly); b.y += Math.sin(fly * 3.14) * 2 + (fly >= 1 ? Math.sin(t * 2.2) * 0.03 - (pull ? 0.28 + 0.1 * Math.sin(t * 22) : 0) : 0); const at = c.line.geometry.attributes.position as BufferAttribute; for (let i = 0; i <= 16; i++) { const k = i / 16; at.setXYZ(i, tip.x + (b.x - tip.x) * k, tip.y + (b.y - tip.y) * k - Math.sin(k * 3.14) * (pull ? 0.05 : 0.55), tip.z + (b.z - tip.z) * k); } at.needsUpdate = true;
  }

  // --- farming -------------------------------------------------------------

  private plot(x: number, y: number, z: number) { this.plots.push({ key: cell(x, z), at: new Vector3(x, y, z), crop: null, seed: '' }); }

  private field(p: Vector3): Deed | null {
    const o = this.plots.find((f) => Math.hypot(f.at.x - p.x, f.at.z - p.z) < 1.9 && Math.abs(f.at.y - p.y) < 2.5); if (!o) return null; const { soul, player, audio, fx } = this.d.arena, s = soul.state, f = s.farm[o.key], bow = () => player.act('interact', 0.7, 1.2, 0);
    if (!f) { const c = CROPS.findLast((x) => (s.bag[x.seed] ?? 0) > 0); return c ? { code: 'KeyE', label: `Tanam ${def(c.seed).name}`, run: () => { if (!soul.take({ [c.seed]: 1 })) return; s.farm[o.key] = { seed: c.seed, t: Date.now(), wet: false }; bow(); audio.play('ui'); this.d.save(); } } : { code: '', label: 'Butuh benih' }; }
    const c = CROPS.find((x) => x.seed === f.seed) ?? CROPS[0], g = growth(c, f.t, f.wet, Date.now());
    if (g >= 1) return { code: 'KeyE', label: `Panen ${def(c.out).name}`, run: () => { delete s.farm[o.key]; bow(); audio.play('pickup', o.at); fx.burst(o.at.clone().setY(o.at.y + 0.6), 30, { color: c.color, speed: 3, life: 0.9, size: 0.12, up: 1, radius: 0.8 }); this.d.give(c.out, c.n[0] + Math.floor(Math.random() * (c.n[1] - c.n[0] + 1))); if (Math.random() < 0.75 * soul.luck) this.d.give(c.seed, 1 + (Math.random() < 0.35 ? 1 : 0)); soul.gain(12); this.d.event('harvest'); } };
    if (!f.wet) return { code: 'KeyE', label: `Siram ${def(c.out).name}, tumbuh ${Math.floor(g * 100)}%`, run: () => { f.t = Date.now() - ((Date.now() - f.t) / 2); f.wet = true; bow(); audio.play('splash', o.at, 0.7); fx.burst(o.at.clone().setY(o.at.y + 1), 30, { color: 0x9fdcff, speed: 2, life: 0.8, size: 0.07, gravity: 1, radius: 0.9 }); this.d.save(); } }; return { code: '', label: `${def(c.out).name} tumbuh ${Math.floor(g * 100)}%` };
  }

  private grow() { const s = this.d.arena.soul.state, now = Date.now(); for (const o of this.plots) { const f = s.farm[o.key], c = f && CROPS.find((x) => x.seed === f.seed); if (o.seed !== (f?.seed ?? '')) { o.crop?.removeFromParent(); o.crop = null; o.seed = f?.seed ?? ''; if (f && c) { o.crop = this.pieces.crop(f.seed, c.color); o.crop.position.copy(o.at); this.root.add(o.crop); } } if (o.crop && f && c) o.crop.scale.setScalar(0.18 + 0.82 * growth(c, f.t, f.wet, now)); } }

  // --- building ------------------------------------------------------------

  private raise(b: Built) { const made = this.pieces.make(b.k, b.x, b.y, b.z, b.r), r = PIECES.find((p) => p.id === b.k)?.r ?? 2; made.r = r; this.root.add(made.root); this.d.physics.addSolids(made.solids); this.pieces.light(made); this.built.push({ b, made }); this.d.buildings.footprints.push({ x: b.x, z: b.z, r: r * 0.85 }); if (b.k === 'ladang') this.plot(b.x, b.y, b.z); this.clear(b.x, b.z, r + 1.5); }
  private clear(x: number, z: number, r: number) { let n = 0; this.d.forest.trees.forNear(x, z, r, (it) => { it.hidden = true; n++; }); if (n) { this.d.forest.trees.invalidate(); this.d.physics.refresh(); } }

  plan(piece: Piece) { this.cancel(); const p = this.d.arena.player.position, made = this.pieces.make(piece.id, p.x, p.y, p.z, 0); this.root.add(made.root); const mark = this.d.arena.fx.spawn('circle', { at: p.clone(), scale: piece.r, life: 1e9, color: 0x58f0c8, power: 1.6 }); mark.hold = 0.5; this.placing = { piece, made, yaw: this.d.arena.player.yaw + Math.PI, ok: false, mark }; }
  cancel() { const l = this.placing; if (!l) return; l.made.root.removeFromParent(); this.d.arena.fx.kill(l.mark); this.placing = null; }
  turn() { if (this.placing) this.placing.yaw += Math.PI / 8; }

  confirm() {
    const l = this.placing, a = this.d.arena, s = a.soul; if (!l) return; if (!l.ok || !s.take(l.piece.cost, l.piece.stones)) { a.audio.play('denied'); this.d.toast(l.ok ? 'Bahan belum cukup' : 'Tempat ini tidak rata atau terhalang'); return; }
    const p = l.mark.mesh.position, b: Built = { k: l.piece.id, x: p.x, y: this.base(p.x, p.z, l.piece.r), z: p.z, r: Math.atan2(Math.sin(l.yaw), Math.cos(l.yaw)) }; if (b.k === 'ladang') { b.x = Math.round(b.x); b.z = Math.round(b.z); } s.state.built.push(b); this.cancel(); this.raise(b); a.audio.play('slam', p); a.audio.play('chime'); a.fx.burst(p.clone().setY(p.y + 1), 90, { color: 0xffd890, speed: 7, life: 1.2, size: 0.15, up: 1, radius: l.piece.r * 0.7 }); a.fx.spawn('ring', { at: p.clone().setY(p.y + 0.3), scale: l.piece.r * 1.6, life: 0.9, color: 0xffd890 }); s.gain(20); this.d.event(`build:${b.k}`); this.d.rebuilt();
  }

  /** Lowest ground under a footprint, so nothing floats. */
  private base(x: number, z: number, r: number) { let y = this.d.data.height(x, z); for (let i = 0; i < 8; i++) y = Math.min(y, this.d.data.height(x + Math.sin(i * 0.785) * r * 0.6, z + Math.cos(i * 0.785) * r * 0.6)); return y; }

  raze(p: Vector3): Deed | null {
    const i = this.built.findIndex((x) => Math.hypot(x.b.x - p.x, x.b.z - p.z) < x.made.r + 1.5); if (i < 0) return null; const { b, made } = this.built[i], piece = PIECES.find((x) => x.id === b.k);
    return { code: 'KeyX', label: `Bongkar ${piece?.name ?? ''}`, run: () => { const s = this.d.arena.soul.state; this.built.splice(i, 1); s.built.splice(s.built.indexOf(b), 1); this.pieces.remove(made); this.d.physics.remove(made.solids); const f = this.d.buildings.footprints, k = f.findIndex((o) => o.x === b.x && o.z === b.z); if (k >= 0) f.splice(k, 1); if (b.k === 'ladang') { const n = this.plots.findIndex((o) => o.key === cell(b.x, b.z)); if (n >= 0) { this.plots[n].crop?.removeFromParent(); this.plots.splice(n, 1); delete s.farm[cell(b.x, b.z)]; } } for (const [id, n] of Object.entries(piece?.cost ?? {}) as [ItemId, number][]) if (n > 1) this.d.give(id, Math.floor(n / 2)); this.d.arena.audio.play('shatter', made.root.position, 0.8); this.d.save(); this.d.rebuilt(); } };
  }

  private preview(dt: number) {
    const l = this.placing; if (!l) return; const { arena: a, data } = this.d, p = a.player.position; this.d.camera.getWorldDirection(dir).setY(0).normalize(); const reach = l.piece.r + 3.5, m = l.mark.mesh.position; m.x = damp(m.x, p.x + dir.x * reach, 14, dt); m.z = damp(m.z, p.z + dir.z * reach, 14, dt); let lo = 1e9, hi = -1e9, ok = true;
    for (let i = 0; i < 12; i++) { const x = m.x + Math.sin(i * 0.5236) * l.piece.r * 0.7, z = m.z + Math.cos(i * 0.5236) * l.piece.r * 0.7, h = data.height(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); if (h < data.waterLevel(x, z) + 0.3 || this.d.lands.molten(x, z, h)) ok = false; } if (hi - lo > 0.5 + l.piece.r * 0.42) ok = false; for (const f of this.d.buildings.footprints) if (Math.hypot(f.x - m.x, f.z - m.z) < f.r * 0.9 + l.piece.r * 0.85) ok = false;
    const y = this.base(m.x, m.z, l.piece.r); m.y = data.height(m.x, m.z) + 0.15; l.ok = ok; (l.mark.u as unknown as { uColor: { value: { set(c: number): void } } }).uColor.value.set(ok ? 0x58f0c8 : 0xff3a3a);
    // the draft was made at the origin of the plan, so move it as a whole
    const r = l.made.root, first = r.children[0]; if (first && first.type === 'LOD') { first.position.set(m.x, y - 0.05, m.z); first.rotation.y = l.yaw; } else { const o = r.userData as { x?: number; y?: number; z?: number }; if (o.x === undefined) { o.x = p.x; o.y = p.y; o.z = p.z; } q.setFromAxisAngle(UP, l.yaw); r.quaternion.copy(q); r.position.set(m.x, y, m.z).sub(tmp.set(o.x!, o.y!, o.z!).applyQuaternion(q)); }
  }

  // --- beasts --------------------------------------------------------------

  tame(p: Vector3): Deed | null {
    let best: Foe | null = null, d = 5; for (const f of this.d.arena.foes) if (f.alive && f.type.tame && (f.type.passive || f.hp < f.type.hp * 0.35)) { const e = f.position.distanceTo(p) - f.type.radius; if (e < d) { d = e; best = f; } } const f = best as Foe | null; if (!f) return null;
    const bait = BAIT[f.type.kind] ?? 'daging', a = this.d.arena, s = a.soul.state, n = s.bag[bait] ?? 0, chance = Math.min(0.95, 0.45 + 0.5 * (1 - f.hp / (f.type.hp * (f.type.passive ? 1 : 0.35)))) * (n ? 1 : 0.55); if (s.pets.includes(f.type.kind)) return null;
    return { code: 'KeyT', label: `Jinakkan ${f.type.label}, peluang ${Math.round(chance * 100)}%${n ? '' : `, lebih mudah dengan ${def(bait).name}`}`, run: () => { if (n) a.soul.take({ [bait]: 1 }); a.player.act('interact', 0.7, 1.2, 0); const c = f.chest(new Vector3()); if (Math.random() > chance) { a.audio.play('growl', c); this.d.toast('Ia belum percaya padamu. Coba lagi.'); this.d.save(); return; } f.bury(f.type.respawn); a.audio.play('chime'); a.fx.burst(c, 70, { color: 0xffa0c8, speed: 4, life: 1.4, size: 0.15, up: 1, radius: 0.8 }); a.fx.spawn('ring', { at: f.position.clone().setY(f.position.y + 0.2), scale: 4, life: 0.8, color: 0xffa0c8 }); s.pets.push(f.type.kind); s.pet = f.type.kind; this.d.toast(f.type.fly ? `${f.type.label} kini tungganganmu. Tekan V untuk terbang.` : `${f.type.label} kini sahabatmu`); this.d.event('tame'); } };
  }

  private async call(kind: FoeKind) {
    this.calling = kind; const t = FOES[kind], b = await this.d.realm.borrow(t.model ?? kind) as CharacterModel; if (this.calling !== kind || this.d.arena.soul.state.pet !== kind) { this.d.realm.giveBack(t.model ?? kind, b); if (this.calling === kind) this.calling = ''; return; }
    b.root.scale.setScalar(t.scale * 0.9); this.d.scene.add(b.root); const p = this.d.arena.player; this.pet = { kind, body: b, at: p.position.clone().add(new Vector3(1.8, 0, 1.8)), v: new Vector3(), yaw: p.yaw, wait: 1, busy: 0 }; this.calling = ''; b.teleport();
  }

  private follow(dt: number) {
    const a = this.d.arena, want = a.soul.state.pet, o = this.pet; if (o && o.kind !== want) { this.d.realm.giveBack(FOES[o.kind].model ?? o.kind, o.body); this.pet = null; return; } if (!o) { if (want && Object.hasOwn(FOES, want) && this.calling !== want) this.call(want as FoeKind).catch(() => { this.calling = 'x'; }); return; }
    const t = FOES[o.kind], p = a.player.position, hide = a.player.flying || a.player.state === 'swim'; o.body.root.visible = !hide; o.wait -= dt; o.busy -= dt; if (hide || o.at.distanceTo(p) > 42) { o.at.copy(p); o.body.teleport(); return; }
    let prey: Foe | null = null, d = 15; for (const f of a.foes) if (f.alive && f.fighting && !f.type.swim) { const e = f.position.distanceTo(p); if (e < d) { d = e; prey = f; } } const goal = prey ? prey.position : p, reach = prey ? prey.type.radius + t.radius + 0.9 : 2.6 + t.radius, dx = goal.x - o.at.x, dz = goal.z - o.at.z, L = Math.hypot(dx, dz), run = L > reach ? Math.min(t.run * 1.15, Math.max(1.4, (L - reach) * 2.4)) : 0;
    if (L > 0.4 && (run > 0 || prey)) o.yaw = dampAngle(o.yaw, Math.atan2(dx, dz), 7, dt); const k = o.busy > 0 ? 0 : run; o.v.x = damp(o.v.x, Math.sin(o.yaw) * k, 7, dt); o.v.z = damp(o.v.z, Math.cos(o.yaw) * k, 7, dt); o.at.x += o.v.x * dt; o.at.z += o.v.z * dt; o.at.y = damp(o.at.y, this.d.lands.floor(o.at.x, o.at.z, Math.max(o.at.y, p.y)), 16, dt);
    if (prey && L < reach + 0.4 && o.wait <= 0) { o.wait = 1.7; o.busy = 0.8; o.body.act('slash', 1.15); const f = prey; a.after(0.35, () => a.strike(f, 12 * t.power, o.at)); a.audio.play('slash', o.at, 0.5); }
    if (o.busy <= 0) { const v = Math.hypot(o.v.x, o.v.z); if (v > 2.4) o.body.play('run', 0.2, 0.6 + v * 0.085 / t.scale); else if (v > 0.3) o.body.play('walk', 0.2, Math.max(0.6, v / 1.5)); else o.body.play('idle'); } o.body.root.position.copy(o.at); o.body.root.rotation.y = o.yaw; o.body.update(dt, o.v);
  }

  // --- frame ---------------------------------------------------------------

  /** Offers nearby activities, most specific first. */
  deed(p: Vector3): Deed | null {
    if (this.cast) return this.cast.t > this.cast.bite ? { code: 'KeyE', label: 'Tarik sekarang!', run: () => this.reel() } : { code: 'KeyE', label: 'Menunggu ikan', run: () => this.reel() };
    const t = this.tame(p) ?? this.field(p); if (t) return t; if (this.d.arena.calm < 3) return null; const w = this.water(); return w ? { code: 'KeyE', label: 'Memancing', run: () => this.throwLine(w) } : null;
  }

  update(dt: number) { this.trees(dt); this.angle(dt); this.preview(dt); this.follow(dt); if ((this.tick -= dt) < 0) { this.tick = 1; this.grow(); } }
}
