import { Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Object3D, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { Audio } from '../audio/Audio';
import { LINES } from '../audio/lines';
import { Arena } from '../combat/Arena';
import { STYLES, type Cast } from '../combat/arsenal';
import { Foe, type FoeKind } from '../combat/Foe';
import { FOES } from '../combat/moves';
import type { Assets } from '../core/Assets';
import type { Input } from '../core/Input';
import { clamp, damp } from '../core/math';
import { Effects, type Fx, type Trail } from '../fx/Effects';
import { swordShape } from '../fx/shapes';
import { Elder } from '../npc/Cast';
import { Puppet } from '../npc/Puppet';
import type { Physics } from '../physics/Physics';
import { CharacterModel, type CharacterId } from '../player/CharacterModel';
import type { Player } from '../player/Player';
import { Cultivation, parseSave, REALMS, realmOf, title } from '../progress/Cultivation';
import { advance, QUESTS, type QuestEvent } from '../progress/Quests';
import type { Pipeline } from '../rendering/Pipeline';
import { shared, worldMaterial } from '../rendering/shared';
import { AdventureHud } from '../ui/AdventureHud';
import type { Buildings } from '../world/Buildings';
import type { Mine, Ore } from '../world/Mine';
import type { WorldData } from '../world/WorldData';

const SAVE = 'jade.save', UP = new Vector3(0, 1, 0);
const CAMPS: [FoeKind, string, number][] = [['iblis', 'demonCamp', 6], ['iblis', 'westGate', 3], ['iblis', 'eastCourt', 3], ['iblis', 'celestialGate', 4], ['wyrm', 'westGate', 1], ['krovath', 'eastCourt', 1], ['nyxarion', 'celestial', 1]];
const NAMES: Record<CharacterId, string> = { maiden: 'Miko', swordsman: 'Pendekar', fenwillow: 'Fenwillow' };

export interface Deps { scene: Scene; overlay: Scene; camera: PerspectiveCamera; gl: WebGLRenderer; assets: Assets; pipe: Pipeline; data: WorldData; physics: Physics; buildings: Buildings; mine: Mine; player: Player; input: Input; toast(s: string): void }

/** The game on top of the world: fighting, sword flight, mining, cultivation, sects and the story. */
export class Adventure {
  readonly audio: Audio;
  readonly fx: Effects;
  readonly soul = new Cultivation(parseSave(localStorage.getItem(SAVE)));
  readonly arena: Arena;
  readonly hud: AdventureHud;
  readonly elders: Elder[] = [];
  readonly cooldowns = [0, 0, 0];
  character: CharacterId = 'maiden';
  marker: Vector3 | null = null;
  ready = false;
  private combo = 0;
  private comboTimer = 0;
  private wait = 0;
  private glide: Group;
  private mounted = 0;
  private streak: Trail | null = null;
  private aura: Fx | null = null;
  private dig: { ore: Ore; t: number; hit: boolean } | null = null;
  private pick: Fx | null = null;
  private beacon: Fx;
  private low = 0;
  private spoken = new Map<string, number>();
  private saveIn = 0;
  private ceremony = 0;
  private stepAcc = 0;
  private spots = new Map<string, Vector3>();
  private dir = new Vector3();
  private right = new Vector3();
  private tmp = new Vector3();

  constructor(private d: Deps) {
    const { data, player } = d; this.audio = new Audio((p) => d.assets.url(p)); this.fx = new Effects(d.pipe, (x, z) => data.coarseHeight(x, z)); d.overlay.add(this.fx.group);
    this.hud = new AdventureHud((code) => this.press(code), { down: (a) => d.input.press(a as 'attack'), up: (a) => d.input.lift(a as 'attack') });
    this.arena = new Arena(player, this.fx, this.audio, this.soul, data, d.physics, d.buildings, {
      number: (p, t, k) => { this.hud.number(p, t, k); if (k === 'hurt') this.hud.hurt(); }, killed: (f) => this.killed(f), fallen: () => this.fall(),
      taunt: (f) => { this.audio.play(f.type.boss ? 'roar' : 'growl', f.position, f.type.boss ? 1.4 : 0.9); if (f.type.boss) this.speak(`${f.type.kind}_taunt`, f.type.label, 3); },
      enraged: (f) => { this.audio.play('roar', f.position, 1.6); this.fx.shake = 1.2; this.fx.spawn('ring', { at: f.position.clone().setY(f.position.y + 0.3), scale: 14, life: 1, color: 0xff3355, power: 3 }); if (f.type.kind === 'nyxarion') this.speak('nyxarion_phase', f.type.label, 4); this.hud.announce('Murka', `${f.type.label} mengamuk`); }, animate: (f, dt) => this.poseBoss(f, dt),
    });
    const lm = data.meta.landmarks; for (const [k, v] of Object.entries(lm)) this.spots.set(k, new Vector3(v[0], data.coarseHeight(v[0], v[2]), v[2]));
    this.glide = this.buildSword(); d.scene.add(this.glide); player.onMount = (up) => { this.audio.play('mount', player.position); this.fx.spawn('ring', { at: player.position.clone(), scale: 3, life: 0.5, color: 0x7fd6ff }); if (up) { this.streak = this.fx.trail(0x66d0ff, 0.55, 34); this.speak(`${this.character}_fly`, NAMES[this.character], 1, 60); } else { this.streak?.end(); this.streak = null; } };
    this.beacon = this.fx.spawn('pillar', { scale: [1.4, 90, 1.4], life: 1e9, color: 0xffcc66, power: 0.8 }); this.beacon.hold = 0.3;
    const g = this.fx.spawn('glow', { at: d.mine.heart, scale: 7, life: 1e9, color: 0x1fb8a0, core: 0x4ff0d0, power: 0.28 }); g.hold = 0.3; this.track();
  }

  /** Compiles effect shaders up front so the first spell does not stall. */
  warm() { const g = new Group(); g.add(...this.fx.samples()); this.d.overlay.add(g); this.d.gl.compile(this.d.overlay, this.d.camera); this.d.overlay.remove(g); }

  /** Streams the cast in after the valley is playable. */
  async populate() {
    const { assets, scene, data } = this.d;
    const show = async (o: Object3D) => { await this.d.gl.compileAsync(o, this.d.camera, scene).catch(() => undefined); scene.add(o); };
    const elder = async (id: 'paladin' | 'shirayume', at: Vector3, face: Vector3) => { const e = await Elder.load(assets, id, at, Math.atan2(face.x - at.x, face.z - at.z)); this.elders.push(e); this.spots.set(id, at); await show(e.body.root); this.track(); };
    const s = this.spots.get('spawn')!, pv = this.spots.get('pavilion')!, gate = this.near(s.clone().lerp(pv, 0.13), 0, 5), spring = this.near(this.spots.get('spiritSpring')!, 4, 8), jobs: (() => Promise<void>)[] = [];
    this.spots.set('paladin', gate); this.spots.set('shirayume', spring); this.track(); jobs.push(() => elder('paladin', gate, s));
    for (const [kind, place, n] of CAMPS) jobs.push(async () => {
      const type = FOES[kind], c = this.spots.get(place)!, r = data.meta.landmarks[place][3];
      for (let i = 0; i < n; i++) { const home = type.boss ? this.near(c, 9, 24, 6) : this.near(c.clone().add(this.tmp.set(Math.sin(i * 2.4) * r * 0.6, 0, Math.cos(i * 2.4) * r * 0.6)), 0, 10), body = kind === 'nyxarion' ? await Puppet.load(assets, kind, ['hair', 'drape']) : await CharacterModel.creature(assets, kind), f = new Foe(type, body, home); await show(f.root); this.arena.foes.push(f); }
    });
    jobs.push(() => elder('shirayume', spring, s));
    for (const j of jobs) try { await j(); } catch (e) { console.error(e); }
    this.ready = true;
  }

  /** Flattest open ground between two distances from a point. */
  private near(c: Vector3, r0: number, r1: number, room = 3): Vector3 {
    const { data } = this.d; let best = c, score = 1e9;
    for (let r = r0; r <= r1; r += 1.5) for (let i = 0; i < 16; i++) { const q = (i / 16) * 6.283, x = c.x + Math.sin(q) * r, z = c.z + Math.cos(q) * r; let lo = 1e9, hi = -1e9, bad = 0; for (let k = 0; k < 8; k++) { const a = k * 0.785, px = x + Math.sin(a) * room, pz = z + Math.cos(a) * room, h = data.coarseHeight(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h); if (h < data.waterLevel(px, pz) + 0.3) bad += 3; for (const f of this.d.buildings.footprints) if (Math.hypot(f.x - px, f.z - pz) < f.r + 0.5) bad++; } const s = hi - lo + bad * 6 + r * 0.03; if (s < score) { score = s; best = new Vector3(x, data.coarseHeight(x, z), z); } if (r === 0) break; }
    return best;
  }

  private buildSword() {
    const g = new Group(), m = new Mesh(swordShape(0.062), worldMaterial(new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.9, roughness: 0.22 }), { key: 'glider', edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'vec3 kind = vColor.rgb; diffuseColor.rgb = kind.g > 1.5 ? vec3(0.95, 0.66, 0.24) : kind.g > 0.5 ? vec3(0.10, 0.05, 0.05) : vec3(0.72, 0.84, 0.90);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += kind.r * vec3(0.10, 0.85, 1.0) * (0.9 + 0.35 * sin(uTime * 4.0));'); } }));
    m.scale.setScalar(2.5); m.position.z = -0.72; m.castShadow = true; g.add(m); g.visible = false; return g;
  }

  save() { localStorage.setItem(SAVE, JSON.stringify({ ...this.soul.state, xp: Math.floor(this.soul.state.xp) })); this.saveIn = 0; }

  /** Subtitles always show; the voice depends on the language setting. */
  speak(key: string, who: string, rank = 1, gap = 0) {
    const now = shared.uTime.value; if (gap && now - (this.spoken.get(key) ?? -1e3) < gap) return; this.spoken.set(key, now);
    const line = LINES[key]; if (!line) return; const guess = 1.4 + line.length * 0.065; if (rank >= 2 || !key.includes('skill')) this.hud.say(who, line, guess);
    void this.audio.say(key, rank).then((s) => { if (s > 0) { if (rank >= 2 || !key.includes('skill')) this.hud.say(who, line, s + 0.6); const e = this.elders.find((x) => key.startsWith(x.id)); if (e) e.speaking = s; } });
  }

  choose(id: CharacterId, greet: boolean) { this.character = id; this.combo = 0; this.cooldowns.fill(0); this.hud.skills(STYLES[id].skills); this.pick = null; if (greet) this.speak(`${id}_select`, NAMES[id], 2); this.audio.preload([1, 2, 3].map((n) => `${id}_skill${n}`)); }
  start() { this.audio.start(); this.choose(this.character, true); }

  // --- story ---------------------------------------------------------------

  private track() { const q = QUESTS[this.soul.state.quest], p = q ? this.spots.get(q.place) : undefined; this.marker = p ?? null; if (this.beacon) { this.beacon.mesh.visible = !!p; if (p) this.beacon.mesh.position.set(p.x, this.d.data.coarseHeight(p.x, p.z) + 44, p.z); } }

  event(e: QuestEvent) {
    const done = advance(this.soul.state, e); if (done) { this.soul.gain(done.xp); this.gainStones(done.stones); this.audio.play('chime'); this.hud.announce('Misi selesai', `${done.title}${done.stones ? `, +${done.stones} batu spiritual` : ''}`); if (done.on === 'mine') this.arena.after(1.2, () => this.speak('paladin_mined', 'Penjaga Sekte Pedang Langit', 2)); if (done.on === 'level') this.arena.after(3, () => this.speak('paladin_demons', 'Penjaga Sekte Pedang Langit', 2)); this.track(); } this.save();
  }

  private gainStones(n: number) { this.soul.state.stones += n; this.saveIn = 1; }

  /** Stones fly out of a point and into the player. */
  private drop(at: Vector3, n: number, rich = false) {
    for (let i = 0; i < Math.min(n, 14); i++) { const share = Math.floor(n / Math.min(n, 14)) + (i < n % Math.min(n, 14) ? 1 : 0), v = new Vector3((Math.random() - 0.5) * 5, 4 + Math.random() * 3, (Math.random() - 0.5) * 5), color = rich ? 0xb070ff : 0x40f0d0, t = this.fx.trail(color, 0.12, 12), to = new Vector3();
      const f = this.fx.spawn('crystal', { at, scale: 0.42, life: 4, color, power: 2.6, tick: (x, dt) => { const p = x.mesh.position; to.copy(this.d.player.position).setY(this.d.player.position.y + 1); if (x.age > 0.5) { to.sub(p); const d = to.length(); v.lerp(to.setLength(16 + x.age * 8), 1 - Math.exp(-6 * dt)); if (d < 0.7) { x.age = x.life; this.gainStones(share); this.audio.play('pickup', p, 0.6); this.fx.burst(p, 8, { color, speed: 3, life: 0.4, size: 0.08 }); } } else v.y -= 12 * dt; p.addScaledVector(v, dt); x.mesh.rotation.x += dt * 5; x.mesh.rotation.z += dt * 4; t.push(p); } }); f.hold = 0.4; f.done = () => t.end(); }
  }

  private killed(f: Foe) {
    this.soul.gain(f.type.xp); this.audio.play(f.type.boss ? 'explosion' : 'burst', f.position); const at = f.chest(new Vector3()); if (f.type.stones) this.drop(at, f.type.stones, f.type.kind === 'nyxarion'); else if (Math.random() < 0.5) this.drop(at, 1);
    if (f.type.boss) { this.speak(`${f.type.kind}_die`, f.type.label, 4); this.hud.announce('Iblis tumbang', f.type.label); this.fx.spawn('pillar', { at: at.clone().setY(at.y + 14), scale: [3, 30, 3], life: 2, color: 0xffd080 }); this.arena.after(4, () => this.soul.state.quest === QUESTS.length - 1 && this.speak('paladin_end', 'Penjaga Sekte Pedang Langit', 3)); }
    this.event(`kill:${f.type.kind}`);
  }

  private fall() {
    const p = this.d.player; p.frozen = true; p.dismount(); p.sitting = false; p.act('death', 9, 1, 0); this.dig = null; this.arena.clear(); this.hud.fallen(true); this.audio.play('gong', undefined, 0.7);
    this.arena.after(3.6, () => { const s = this.spots.get('pavilion')!; p.stopAct(); p.frozen = false; p.invulnerable = 3; p.teleport(this.near(s, 13, 18).clone().add(this.tmp.set(0, 0.3, 0))); this.soul.revive(); this.arena.alive = true; this.hud.fallen(false); this.d.toast('Jiwamu kembali ke Cloudwatch Pavilion'); this.save(); });
  }

  private talk(e: Elder) {
    const st = this.soul.state, q = QUESTS[st.quest], first = q?.on === `talk:${e.id}`; e.speaking = 2;
    if (first) { const last = st.quest === QUESTS.length - 1; this.speak(last ? 'paladin_end' : `${e.id}_greet`, e.label, 3); this.event(`talk:${e.id}`); }
    else if (st.sect !== e.sect) { st.sect = e.sect; this.audio.play('gong', e.position); this.hud.announce(e.sect === 'sword' ? 'Sekte Pedang Langit' : 'Sekte Teratai Giok', e.sect === 'sword' ? 'Kamu menjadi murid. Serangan +15%' : 'Kamu menjadi murid. Pemulihan qi dan darah +30%'); this.fx.spawn('circle', { at: this.d.player.position.clone().setY(this.d.player.position.y + 0.1), scale: 3, life: 2, color: e.sect === 'sword' ? 0xffc060 : 0x58f0c8 }); this.speak(`${e.id}_idle`, e.label, 2); this.save(); }
    else { this.speak(`${e.id}_idle`, e.label, 2); if (e.id === 'shirayume') { this.soul.revive(); this.fx.burst(this.d.player.position.clone().setY(this.d.player.position.y + 1), 60, { color: 0x8ff5e0, speed: 3, life: 1.6, size: 0.12, radius: 1, up: 1 }); this.audio.play('chime'); } }
  }

  private breakthrough() {
    if (this.ceremony > 0 || !this.arena.alive) return; const p = this.d.player; if (!this.soul.ready || p.flying || p.state !== 'ground') { this.audio.play('denied'); return; }
    this.ceremony = 3.2; p.frozen = true; p.sitting = true; p.invulnerable = 5; const at = p.position.clone(), realm = realmOf(this.soul.state.level) !== realmOf(this.soul.state.level + 1), color = realm ? 0xffc850 : 0x58f0c8; this.audio.play('breakthrough', at, 1.2);
    for (let i = 0; i < 3; i++) this.fx.spawn('circle', { at: at.clone().setY(at.y + 0.12 + i * 1.6), scale: 4.4 - i * 1.1, life: 3.6, color, power: 2 }); this.fx.spawn('pillar', { at: at.clone().setY(at.y + 19), scale: [1.8, 40, 1.8], life: 3.6, color, power: 2.4 });
    if (realm) for (let i = 0; i < 7; i++) this.arena.after(0.5 + i * 0.32, () => { const q = i * 2.4, g = at.clone().add(new Vector3(Math.sin(q) * (i === 6 ? 0 : 3.2), 0, Math.cos(q) * (i === 6 ? 0 : 3.2))); this.fx.bolt(g.clone().add(new Vector3(3, 32, 2)), g, 0xb8a0ff, 2.6, 0.45); this.audio.play('thunder', g); this.fx.shake = Math.min(1.2, this.fx.shake + 0.5); this.fx.burst(g, 24, { color: 0xb8a0ff, speed: 9, life: 0.7, size: 0.12, up: 1 }); });
    this.arena.after(2.7, () => { const r = this.soul.breakthrough(); p.frozen = false; p.sitting = false; if (!r) return; this.fx.spawn('ring', { at: at.clone().setY(at.y + 0.4), scale: 15, life: 1.1, color, power: 3 }); this.fx.spawn('blast', { at: at.clone().setY(at.y + 1), scale: 4, life: 0.8, color }); this.fx.burst(at.clone().setY(at.y + 1), 160, { color, speed: 12, life: 1.8, size: 0.16, up: 1 }); this.fx.shake = 1.2; this.audio.play('explosion', at, 0.6); this.arena.area(at, 9, 60); this.hud.announce(r.newRealm ? `Ranah ${REALMS[realmOf(this.soul.state.level)]}` : 'Terobosan berhasil', title(this.soul.state.level)); this.speak(`${this.character}_level`, NAMES[this.character], 2); this.event('level'); });
  }

  // --- actions -------------------------------------------------------------

  press(code: string): boolean {
    const p = this.d.player; if (!this.arena.alive || p.frozen) return false; const i = ['KeyQ', 'KeyR', 'KeyF'].indexOf(code);
    if (i >= 0) { this.skill(i); return true; }
    if (code === 'KeyV') { if (p.flying) p.dismount(); else p.mount(); this.stopDig(); return true; }
    if (code === 'KeyC') { if (p.sitting) p.sitting = false; else if (p.state === 'ground') { p.stopAct(); p.sitting = true; this.stopDig(); } else this.audio.play('denied'); return true; }
    if (code === 'KeyB') { this.breakthrough(); return true; }
    if (code === 'KeyE') { this.d.input.press('use'); this.arena.after(0.1, () => this.d.input.lift('use')); return true; }
    return false;
  }

  private cast(reach: number): Cast {
    const { player: p, camera } = this.d, a = this.arena; camera.getWorldDirection(this.dir); const foe = a.target(camera.position, this.dir, reach), aim = foe ? foe.chest(new Vector3()) : a.aimPoint(camera.position, this.dir, reach, new Vector3()), hand = p.position.clone().addScaledVector(UP, 1.32), dir = aim.clone().sub(hand).normalize(), yaw = Math.atan2(dir.x, dir.z); hand.add(this.tmp.set(dir.x, 0, dir.z).setLength(0.55)); p.turnTo(yaw); p.sitting = false; return { a, foe, aim, dir, hand, feet: p.position.clone(), yaw };
  }

  private attack() { const s = STYLES[this.character]; this.stopDig(); this.wait = s.attack(this.cast(s.reach), this.combo++); this.comboTimer = this.wait + 0.7; }

  private skill(i: number) {
    const s = STYLES[this.character].skills[i], p = this.d.player; if (this.cooldowns[i] > 0 || p.state === 'swim' || !this.soul.spend(s.qi)) { this.audio.play('denied'); return; }
    this.stopDig(); this.cooldowns[i] = s.cooldown; this.wait = 0.7; this.speak(`${this.character}_skill${i + 1}`, NAMES[this.character], 2); this.hud.say(NAMES[this.character], s.name, 1.8, true); s.use(this.cast(s.reach));
  }

  private dodge() {
    const { player: p, input, camera } = this.d; if (p.state === 'swim' || p.invulnerable > 0.2 || !this.soul.spend(10)) return; const a = input.axis(); camera.getWorldDirection(this.dir).setY(0).normalize(); this.right.crossVectors(this.dir, UP); const v = this.tmp.copy(this.dir).multiplyScalar(a.y).addScaledVector(this.right, a.x); if (v.lengthSq() < 0.01) v.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)); v.normalize(); this.stopDig(); p.sitting = false; p.turnTo(Math.atan2(v.x, v.z)); p.invulnerable = 0.5; p.lunge(v.x * (p.flying ? 34 : 13), 0, v.z * (p.flying ? 34 : 13), 0.34); if (!p.flying) p.act('roll', 0.46, 1.7, 0); this.audio.play('dodge', p.position); this.wait = 0.3; this.fx.burst(p.position.clone().setY(p.position.y + 0.8), 16, { color: 0x9fe8ff, speed: 3, life: 0.5, size: 0.1, radius: 0.5 });
  }

  private stopDig() { if (this.dig) { this.dig = null; this.d.player.stopAct(); } if (this.pick) { this.fx.kill(this.pick); this.pick = null; } this.hud.mining(0); }

  private mining(dt: number) {
    const { player: p, input, mine } = this.d, held = input.held.has('use'); let d = this.dig; if (d && (!held || d.ore.left <= 0 || p.state !== 'ground')) { this.stopDig(); d = null; }
    if (!d && held && p.state === 'ground' && !p.busy) { const o = mine.nearest(p.position, 3.1); if (o) { d = this.dig = { ore: o, t: 0, hit: false }; p.sitting = false; p.act('mine', 0.95, 1, 0, true); } }
    if (!d) return; p.turnTo(Math.atan2(d.ore.position.x - p.position.x, d.ore.position.z - p.position.z)); d.t += dt;
    if (!this.pick) { this.pick = this.fx.spawn('pick', { scale: 1.25, life: 1e9, color: 0x58d8ff, power: 1.7 }); this.pick.hold = 0.4; }
    if (d.t > 0.6 && !d.hit) { d.hit = true; const o = d.ore, at = o.position.clone(), color = o.rich ? 0xb070ff : 0x40f0d0; this.audio.play('mine', at, 1.2); this.fx.burst(at, 26, { color, speed: 6, life: 0.6, size: 0.09, gravity: 1, up: 1 }); this.fx.shake = Math.max(this.fx.shake, 0.25); if (mine.strike(o)) { this.audio.play('shatter', at, 1.1); this.fx.burst(at, 70, { color, speed: 8, life: 1, size: 0.13, up: 1, radius: 0.5 }); this.drop(at, o.rich ? 4 : 2, o.rich); this.soul.gain(o.rich ? 10 : 5); this.speak(`${this.character}_mine`, NAMES[this.character], 1, 90); this.event('mine'); this.stopDig(); return; } }
    if (d.t >= 0.95) { d.t = 0; d.hit = false; p.act('mine', 0.95, 1, 0, true); } this.hud.mining((3 - d.ore.left + clamp(d.t / 0.6) * (d.hit ? 0 : 1)) / 3);
  }

  private use() {
    const p = this.d.player.position; let prompt: [string, string] | null = null; const e = this.elders.find((x) => x.position.distanceTo(p) < 3.6);
    if (e) { const q = QUESTS[this.soul.state.quest], talk = q?.on === `talk:${e.id}`; prompt = ['KeyE', talk ? `Bicara dengan ${e.label}` : this.soul.state.sect !== e.sect ? `Gabung ${e.sect === 'sword' ? 'Sekte Pedang Langit' : 'Sekte Teratai Giok'}` : e.id === 'shirayume' ? 'Terima berkah penyembuhan' : `Bicara dengan ${e.label}`]; if (this.d.input.consume('use')) this.talk(e); }
    else if (!this.dig && this.d.player.state === 'ground' && this.d.mine.nearest(p, 3.1)) prompt = ['KeyE', 'Tahan untuk menambang'];
    else if (this.soul.ready && this.ceremony <= 0 && this.d.player.state === 'ground' && this.arena.calm > 3) prompt = ['KeyB', `Terobosan, ${this.soul.cost} batu spiritual`];
    else if (this.d.player.sitting && this.soul.full) prompt = ['KeyE', `Butuh ${this.soul.cost} batu spiritual untuk terobosan`]; this.d.input.consume('use'); this.hud.prompt(prompt?.[0] ?? null, prompt?.[1]);
  }

  // --- frame ---------------------------------------------------------------

  /** Runs before the player moves. */
  update(dt: number, active: boolean) {
    const { player: p, input, camera, data } = this.d, a = this.arena, s = this.soul; this.wait -= dt; this.comboTimer -= dt; this.ceremony -= dt; this.low -= dt; if (this.comboTimer < 0) this.combo = 0; for (let i = 0; i < 3; i++) this.cooldowns[i] = Math.max(0, this.cooldowns[i] - dt);
    if (active && a.alive && !p.frozen) { if (input.consume('dodge')) this.dodge(); const hit = input.consume('attack'); if ((hit || input.held.has('attack')) && this.wait <= 0 && p.state !== 'swim') this.attack(); this.mining(dt); this.use(); } else this.hud.prompt(null);
    s.update(dt, p.sitting); if (p.sitting && this.ceremony <= 0) { if (!s.full) s.gain((dt * s.need) / (14 + s.state.level * 4)); this.fx.burst(this.tmp.copy(p.position).setY(p.position.y + 0.3), Math.random() < dt * 26 ? 1 : 0, { color: 0x7ff0d8, speed: 0.9, life: 2.4, size: 0.1, radius: 2.4, up: 2 }); if (!this.aura) { this.aura = this.fx.spawn('circle', { at: p.position.clone().setY(p.position.y + 0.08), scale: 1.9, life: 1e9, color: 0x58f0c8, power: 1.5 }); this.aura.hold = 0.5; } } else if (this.aura) { this.fx.kill(this.aura); this.aura = null; }
    if (a.alive && s.hp < s.maxHp * 0.3 && this.low <= 0) { this.low = 45; this.speak(`${this.character}_low`, NAMES[this.character], 1); }
    a.update(dt); this.d.mine.update(dt); if (this.saveIn > 0 && (this.saveIn -= dt) <= 0) this.save();
    for (const e of this.elders) e.update(dt, p.position); this.fx.update(dt); this.ride(dt);
    if (p.state === 'ground') { this.stepAcc += Math.hypot(p.velocity.x, p.velocity.z) * dt; if (this.stepAcc > 1.55) { this.stepAcc = 0; this.audio.play('step', p.position, 0.7); } }
    const boss = a.foes.find((f) => f.type.boss && f.fighting), brawl = a.foes.some((f) => f.fighting); this.audio.tension = boss ? 1 : brawl || a.calm < 5 ? 0.62 : 0;
    const river = data.meta.river.reduce((m, r) => Math.min(m, Math.hypot(r[0] - p.position.x, r[1] - p.position.z) - r[3]), 1e9); this.right.setFromMatrixColumn(camera.matrixWorld, 0); this.audio.listener(camera.position, this.right); this.audio.update(dt, p.velocity.length(), clamp(1 - river / 60) * clamp(1 - (p.position.y - 45) / 90));
  }

  /** Places the flying sword and the mining pick on the posed body. */
  private ride(dt: number) {
    const p = this.d.player, g = this.glide, r = p.model.root; this.mounted = damp(this.mounted, p.flying ? 1 : 0, 9, dt); g.visible = this.mounted > 0.02;
    if (g.visible) { g.position.copy(r.position); g.position.y -= 0.075 + (1 - this.mounted) * 0.4; g.quaternion.copy(r.quaternion); g.scale.setScalar(0.3 + this.mounted * 0.7); if (this.streak) { this.tmp.set(0, 0, -1.4).applyQuaternion(g.quaternion).add(g.position); this.streak.push(this.tmp); if (Math.random() < p.velocity.length() * dt * 1.6) this.fx.burst(this.tmp, 1, { color: 0x8fe0ff, speed: 0.8, life: 1.1, size: 0.09, radius: 0.4 }); } }
    if (this.pick) { const h = p.model.bone('handR'), f = p.model.bone('forearmR'); if (h && f) { const m = this.pick.mesh, x = h.getWorldPosition(new Vector3()), y = x.clone().sub(f.getWorldPosition(new Vector3())).normalize(), fwd = new Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), side = new Vector3().crossVectors(y, fwd).normalize(), z = new Vector3().crossVectors(side, y); m.position.copy(x); m.quaternion.setFromRotationMatrix(BASIS.makeBasis(z, y, side.negate())); } }
  }

  /** Called after the camera moved. */
  draw(dt: number) {
    const p = this.d.player.position, s = this.soul.state, m = this.marker, boss = this.arena.foes.filter((f) => f.type.boss && f.fighting).sort((x, y) => x.position.distanceTo(p) - y.position.distanceTo(p))[0] ?? null, style = STYLES[this.character]; this.d.camera.getWorldDirection(this.dir);
    this.hud.quest(QUESTS[s.quest], s.count, m ? m.distanceTo(p) : null); if (m) { const d = Math.hypot(m.x - p.x, m.z - p.z); this.beacon.mesh.visible = d > 12; this.beacon.u.uPower.value = 0.75 * clamp((d - 12) / 20); }
    const aimed = this.arena.target(this.d.camera.position, this.dir, Math.max(style.reach, 24), 0.2); this.hud.update(dt, this.soul, this.cooldowns, style.skills, this.d.player.flying, this.d.player.sitting, this.arena.foes, boss, this.d.camera, !!aimed, this.arena.calm < 5);
  }

  /** Nyxarion has no clips: the scythe arm, halo and body follow the current move. */
  private poseBoss(f: Foe, _dt: number) {
    const b = f.body as Puppet, t = shared.uTime.value, m = f.move, k = m ? clamp(f.clock / m.windup) : 0, h = m ? clamp((f.clock - m.windup) / 0.22) : 0, out = m ? clamp((f.clock - m.windup - 0.3) / Math.max(m.total - m.windup - 0.3, 0.1)) : 1, dead = f.alive ? 0 : clamp(f.clock / 1.2), swing = m && (m.name === 'sweep' || m.name === 'blink'), raise = m && !swing ? Math.sin(Math.min(1, k) * 1.57) * (1 - out) : 0, twist = swing ? (-0.75 * k + 1.75 * h) * (1 - out) : 0;
    b.pose('hips', dead * 0.5 + Math.hypot(f.velocity.x, f.velocity.z) * 0.02, twist * 0.35, 0); b.pose('spine', Math.sin(t * 1.3) * 0.02 - raise * 0.10 + dead * 0.4, twist * 0.45, 0); b.pose('chest', -raise * 0.16 + dead * 0.4, twist * 0.55, Math.sin(t * 0.9) * 0.015); b.pose('head', raise * 0.2 + dead * 0.5, -twist * 0.4, 0);
    b.pose('upperarmR', swing ? (-0.9 * k + 0.5 * h) * (1 - out) : -raise * 1.2, twist * 0.5, swing ? -0.5 * k * (1 - out) : -raise * 0.5); b.pose('upperarmL', -raise * 1.5 + Math.sin(t * 1.1) * 0.04, 0, raise * 0.6); b.pose('halo', 0, 0, t * (f.phase === 2 ? 1.4 : 0.35)); b.pose('scythe', swing ? -0.6 * k * (1 - out) : 0, 0, 0);
  }
}

const BASIS = new Matrix4();
