import { Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Material, type Object3D, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { Audio } from '../audio/Audio';
import { LINES } from '../audio/lines';
import { Arena } from '../combat/Arena';
import { STYLES, type Cast } from '../combat/arsenal';
import type { Foe, FoeKind } from '../combat/Foe';
import { FOES } from '../combat/moves';
import type { Assets } from '../core/Assets';
import type { Input } from '../core/Input';
import { clamp, damp } from '../core/math';
import { Ancestor } from '../fx/Ancestor';
import { Effects, type Fx, type Trail } from '../fx/Effects';
import { swordShape } from '../fx/shapes';
import type { Elder } from '../npc/Cast';
import type { Physics } from '../physics/Physics';
import type { CharacterModel } from '../player/CharacterModel';
import { character, ROLL, type CharacterId } from '../player/roster';
import type { Player } from '../player/Player';
import { Cultivation, parseSave, PERKS, REALMS, realmOf, SECTS, title } from '../progress/Cultivation';
import { def, roll, type ItemId, type Piece, type Recipe } from '../progress/Items';
import { advance, FINALE, QUESTS, type QuestEvent } from '../progress/Quests';
import type { Pipeline } from '../rendering/Pipeline';
import { shared, worldMaterial } from '../rendering/shared';
import { AdventureHud } from '../ui/AdventureHud';
import { stage } from '../ui/stage';
import { Panel, type Choice, type TabId } from '../ui/Panel';
import type { Buildings } from '../world/Buildings';
import type { Forest } from '../world/Forest';
import type { Lands } from '../world/Lands';
import type { Mine } from '../world/Mine';
import { PLACES } from '../world/places';
import type { WorldData } from '../world/WorldData';
import { Ambience } from './Ambience';
import { Life, type Work } from './Life';
import { Realm } from './Realm';
import { screen } from './screens';
import { Steed } from './Steed';

const SAVE = 'jade.save', UP = new Vector3(0, 1, 0);
const SKILL_KEYS = ['KeyQ', 'KeyR', 'KeyF', 'KeyG'];
/** Subtitles of bosses without recorded voices. */
const CRIES: Record<string, string> = {
  durnhelm_taunt: 'Siapa yang berani menyentuh tungku leluhurku?', durnhelm_die: 'Apinya padam. Tempaanmu lebih keras.', thragmor_taunt: 'GRAAH! Daging segar masuk ke bentengku!', thragmor_die: 'Kau... kepala suku sekarang.', morvessa_taunt: 'Mawarku haus. Darahmu akan membuatnya mekar.', morvessa_die: 'Bahkan duri pun bisa layu.', naga_taunt: 'Sssss. Rawa ini punya penunggu.', naga_die: 'Air rawa kembali tenang.',
  tylosaurus_taunt: 'Bayangan raksasa naik dari dasar danau.', tylosaurus_die: 'Danau kembali tenang.', godzilla_taunt: 'Punggungnya menyala. Bumi ikut bergetar.', godzilla_die: 'Raja para titan rebah di tepi sungai.', ghidorah_taunt: 'Langit retak. Petir turun bersamanya.', ghidorah_die: 'Badai mereda bersama jatuhnya sang naga.', kong_taunt: 'Ia memukul dadanya. Seluruh rimba terdiam.', kong_die: 'Raja rimba tumbang, burung-burung kembali bernyanyi.',
};

export interface Deps { scene: Scene; overlay: Scene; camera: PerspectiveCamera; gl: WebGLRenderer; assets: Assets; pipe: Pipeline; data: WorldData; physics: Physics; buildings: Buildings; mine: Mine; lands: Lands; forest: Forest; wood: Material; player: Player; input: Input; toast(s: string): void; /** The camera jumps along with the player. */ snap(): void; /** A menu or conversation opened or closed. */ menu(open: boolean): void; atlas(): HTMLCanvasElement | null; pause(): void; playing(): boolean }

/** The game on top of the world: fighting, sword flight, mining, cultivation, sects and the story. */
export class Adventure {
  readonly audio: Audio;
  readonly fx: Effects;
  readonly soul = new Cultivation(parseSave(localStorage.getItem(SAVE)));
  readonly arena: Arena;
  readonly hud: AdventureHud;
  readonly realm: Realm;
  readonly life: Life;
  readonly panel: Panel;
  readonly cooldowns = [0, 0, 0, 0];
  character: CharacterId = 'maiden';
  marker: Vector3 | null = null;
  private combo = 0;
  private comboTimer = 0;
  private wait = 0;
  private glide: Group;
  private mounted = 0;
  private steed: Steed | null = null;
  private saddling = false;
  private ancestor: Ancestor | null = null;
  private power: { fx: Fx; color: number } | null = null;
  /** Seconds since the last blow, for putting the sword away. */
  private rested = 99;
  private streak: Trail | null = null;
  private aura: Fx | null = null;
  private dig: { job: Work; t: number; hit: boolean } | null = null;
  private ambience: Ambience;
  private pinned: string | null = null;
  private burn = 0;
  private scan = 0;
  private voyage = false;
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
    this.hud = new AdventureHud((code) => { if (code === 'Pause') d.pause(); else if (d.playing()) this.press(code); }, { down: (a) => d.input.press(a as 'attack'), up: (a) => d.input.lift(a as 'attack'), look: (x, y) => d.input.look(x, y) });
    this.arena = new Arena(player, this.fx, this.audio, this.soul, data, d.physics, d.buildings, d.lands, {
      number: (p, t, k) => { this.hud.number(p, t, k); if (k === 'hurt') this.hud.hurt(); }, killed: (f) => this.killed(f), fallen: () => this.fall(),
      taunt: (f) => { this.audio.play(f.type.boss ? 'roar' : 'growl', f.position, f.type.boss ? 1.4 : 0.9); if (f.type.boss) this.cry(f, 'taunt', 3); },
      enraged: (f) => { this.audio.play('roar', f.position, 1.6); this.fx.shake = 1.2; this.fx.spawn('ring', { at: f.position.clone().setY(f.position.y + 0.3), scale: 14, life: 1, color: 0xff3355, power: 3 }); if (f.type.kind === 'nyxarion') this.speak('nyxarion_phase', f.type.label, 4); this.hud.announce('Murka', `${f.type.label} mengamuk`); }, 
      evaded: () => this.evaded(), boosted: (b) => { this.audio.play('breakthrough', player.position, 0.6); if (b.rage) this.ancestor?.rise(player.position, player.yaw); },
    });
    const lm = data.meta.landmarks; for (const [k, v] of Object.entries(lm)) this.spots.set(k, new Vector3(v[0], data.coarseHeight(v[0], v[2]), v[2]));
    const show = async (o: Object3D) => { await d.gl.compileAsync(o, d.camera, d.scene).catch(() => undefined); d.scene.add(o); };
    this.realm = new Realm(d.assets, data, d.buildings, d.lands, this.arena, show, (o) => d.scene.remove(o)); this.ambience = new Ambience(this.fx, d.lands, data);
    this.life = new Life({ arena: this.arena, data, physics: d.physics, buildings: d.buildings, forest: d.forest, lands: d.lands, realm: this.realm, camera: d.camera, wood: d.wood, scene: d.scene, give: (id, n) => this.give(id, n), event: (e) => this.event(e), toast: d.toast, save: () => this.save(), rebuilt: () => { this.ambience.prune(); this.settle(); } }); d.scene.add(this.life.root);
    this.panel = new Panel((t) => screen(this, t), (open) => d.menu(open), () => { const map = d.atlas(); return map && { map, data, at: { x: player.position.x, z: player.position.z, yaw: player.yaw }, marker: this.marker, found: new Set(this.soul.state.found), travel: (k) => void this.travel(k) }; });
    this.spots.set('awan', this.realm.open(this.spots.get('spiritSpring')!.clone().add(new Vector3(38, 0, 26)), 0, 9)); this.spots.set('paladin', this.realm.open(this.spots.get('spawn')!.clone().lerp(this.spots.get('pavilion')!, 0.13), 0, 5)); this.spots.set('shirayume', this.realm.open(this.spots.get('spiritSpring')!, 4, 8)); this.settle();
    this.glide = this.buildSword(); d.scene.add(this.glide); player.onMount = (up) => { this.audio.play('mount', player.position); this.fx.spawn('ring', { at: player.position.clone(), scale: 3, life: 0.5, color: 0x7fd6ff }); if (up) { if (!player.steed) this.streak = this.fx.trail(0x66d0ff, 0.55, 34); this.speak(`${this.character}_fly`, this.name, 1, 60); } else { this.streak?.end(); this.streak = null; this.steed?.body.root.removeFromParent(); } };
    this.beacon = this.fx.spawn('pillar', { scale: [1.4, 90, 1.4], life: 1e9, color: 0xffcc66, power: 0.8 }); this.beacon.hold = 0.3;
    const g = this.fx.spawn('glow', { at: d.mine.heart, scale: 7, life: 1e9, color: 0x1fb8a0, core: 0x4ff0d0, power: 0.28 }); g.hold = 0.3; this.track();
  }

  /** Compiles effect shaders up front so the first spell does not stall. */
  warm() { const g = new Group(); g.add(...this.fx.samples()); this.d.overlay.add(g); this.d.gl.compile(this.d.overlay, this.d.camera); this.d.overlay.remove(g); }

  get ready() { return this.realm.ready; }
  get elders(): readonly Elder[] { return this.realm.elders; }
  /** Fighting, flying or travelling: no time for carpentry. */
  get busy() { return this.arena.calm < 4 || this.d.player.flying || this.voyage; }
  private settle() { this.realm.settle(this.spots, this.spots.get('spawn')!, this.life.home, this.soul.state.wives); this.track(); }

  private buildSword() {
    const g = new Group(), m = new Mesh(swordShape(0.062), worldMaterial(new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.9, roughness: 0.22 }), { key: 'glider', edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'vec3 kind = vColor.rgb; diffuseColor.rgb = kind.g > 1.5 ? vec3(0.95, 0.66, 0.24) : kind.g > 0.5 ? vec3(0.10, 0.05, 0.05) : vec3(0.72, 0.84, 0.90);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += kind.r * vec3(0.10, 0.85, 1.0) * (0.9 + 0.35 * sin(uTime * 4.0));'); } }));
    m.scale.setScalar(2.5); m.position.z = -0.72; m.castShadow = true; g.add(m); g.visible = false; return g;
  }

  save() { localStorage.setItem(SAVE, JSON.stringify({ ...this.soul.state, xp: Math.floor(this.soul.state.xp) })); this.saveIn = 0; }

  /** Subtitles always show; the voice depends on the language setting. */
  speak(key: string, who: string, rank = 1, gap = 0) {
    const now = shared.uTime.value; if (gap && now - (this.spoken.get(key) ?? -1e3) < gap) return; this.spoken.set(key, now);
    const line = LINES[key]; if (!line) return; const guess = 1.4 + line.length * 0.065; if (rank >= 2 || !key.includes('skill')) this.hud.say(who, line, guess);
    void this.audio.say(key, rank).then((s) => { if (s > 0) { if (rank >= 2 || !key.includes('skill')) this.hud.say(who, line, s + 0.6); const e = /_(greet|idle|mined|demons|end)$/.test(key) && this.elders.find((x) => key.startsWith(x.id)); if (e) e.speaking = s; } });
  }

  private cry(f: Foe, what: 'taunt' | 'die', rank: number) { const k = `${f.type.kind}_${what}`; if (LINES[k]) this.speak(k, f.type.label, rank); else if (CRIES[k]) this.hud.say(f.type.label, CRIES[k], 3.4); }

  /** The model of `id` is already in the scene. */
  choose(id: CharacterId, greet: boolean) {
    const c = character(id), p = this.d.player; this.character = id; this.combo = 0; this.cooldowns.fill(0); this.arena.boon = this.arena.ward = null; this.arena.armour = c.guard ?? 0; this.hud.skills(STYLES[id].skills, !!c.sword); this.stopDig(); if (p.flying) p.dismount();
    if (id === 'shirayume' && !this.ancestor) void Ancestor.load(this.d.assets, this.d.pipe).then((x) => { this.ancestor = x; this.d.overlay.add(x.root); }).catch(() => undefined);
    if (greet) this.speak(`${id}_select`, c.name, 2); this.audio.preload([1, 2, 3, 4].map((n) => `${id}_skill${n}`));
  }
  private get name() { return character(this.character).name; }
  start() { this.audio.start(); this.choose(this.character, true); }

  // --- story ---------------------------------------------------------------

  /** Points the beacon at a person until they are reached. */
  pin(id: string) { this.pinned = id; this.track(); this.d.toast('Ditandai di peta'); }
  private track() { const q = QUESTS[this.soul.state.quest], p = this.spots.get(this.pinned ?? q?.place ?? ''); this.marker = p ?? null; if (this.beacon) { this.beacon.mesh.visible = !!p; if (p) this.beacon.mesh.position.set(p.x, this.d.data.coarseHeight(p.x, p.z) + 44, p.z); } }

  event(e: QuestEvent) {
    const done = advance(this.soul.state, e); if (done) { this.soul.gain(done.xp); this.gainStones(done.stones); this.audio.play('chime'); this.hud.announce('Misi selesai', `${done.title}${done.stones ? `, +${done.stones} batu spiritual` : ''}`); if (done.on === 'mine') this.arena.after(1.2, () => this.speak('paladin_mined', 'Penjaga Sekte Pedang Langit', 2)); if (done.on === 'level') this.arena.after(3, () => this.speak('paladin_demons', 'Penjaga Sekte Pedang Langit', 2)); this.track(); } this.save();
  }

  /** Adds loot to the bag and shows it at the edge of the screen. */
  give(id: ItemId, n: number) { this.soul.add(id, n); const d = def(id); this.hud.loot(d.name, n, d.color, d.icon); if (d.rarity >= 3) { this.audio.play('chime'); this.d.toast(`${d.name}!`); } this.saveIn = Math.max(this.saveIn, 1); }

  station(at: Recipe['at']) { const p = this.d.player.position, c = this.d.data.meta.cave; return at === 'tangan' || (at === 'api' ? this.life.near('api', p, 6) || this.life.near('tempa', p, 6) || this.d.lands.fires.some((f) => f.at.distanceTo(p) < 5) : this.life.near('tempa', p, 6) || (Math.hypot(p.x - c.x, p.z - c.z) < 30 && p.y < c.y + 12)); }
  craft(r: Recipe) { if (!this.station(r.at) || !this.soul.take(r.need, r.stones)) { this.audio.play('denied'); return; } this.audio.play(r.at === 'tempa' ? 'mine' : 'chime'); this.give(r.out, r.n); this.event(`craft:${r.out}`); }
  build(p: Piece) { this.panel.close(); this.life.plan(p); }

  /** Flies the player to a discovered place behind a short fade. */
  async travel(k: string) { const l = this.d.data.meta.landmarks[k]; if (!l || this.busy) { this.audio.play('denied'); this.d.toast('Tidak bisa bepergian sekarang'); return; } const c = this.realm.open(this.spots.get(k)!, Math.min(l[3] * 0.4, 14), Math.min(l[3], 34)); await this.shift(c); }
  private async shift(to: Vector3) {
    const p = this.d.player; if (this.voyage) return; this.voyage = true; p.frozen = true; p.sitting = false; this.stopDig(); this.audio.play('mount', p.position); document.body.classList.add('voyage');
    try { await Promise.all([this.d.data.loadAround(to.x, to.z, 260), new Promise((r) => setTimeout(r, 420))]); p.dismount(); p.teleport(to.clone().setY(Math.max(to.y, this.d.lands.floor(to.x, to.z, to.y + 1)) + 0.25)); this.d.snap(); await Promise.race([this.realm.around(p.position), new Promise((r) => setTimeout(r, 2500))]); } finally { p.frozen = false; this.voyage = false; document.body.classList.remove('voyage'); }
  }

  private gainStones(n: number) { this.soul.state.stones += n; this.saveIn = 1; }

  /** Stones fly out of a point and into the player. */
  private drop(at: Vector3, n: number, rich = false) {
    for (let i = 0; i < Math.min(n, 14); i++) { const share = Math.floor(n / Math.min(n, 14)) + (i < n % Math.min(n, 14) ? 1 : 0), v = new Vector3((Math.random() - 0.5) * 5, 4 + Math.random() * 3, (Math.random() - 0.5) * 5), color = rich ? 0xb070ff : 0x40f0d0, t = this.fx.trail(color, 0.12, 12), to = new Vector3();
      const f = this.fx.spawn('crystal', { at, scale: 0.42, life: 4, color, power: 2.6, tick: (x, dt) => { const p = x.mesh.position; to.copy(this.d.player.position).setY(this.d.player.position.y + 1); if (x.age > 0.5) { to.sub(p); const d = to.length(); v.lerp(to.setLength(16 + x.age * 8), 1 - Math.exp(-6 * dt)); if (d < 0.7) { x.age = x.life; this.gainStones(share); this.audio.play('pickup', p, 0.6); this.fx.burst(p, 8, { color, speed: 3, life: 0.4, size: 0.08 }); } } else v.y -= 12 * dt; p.addScaledVector(v, dt); x.mesh.rotation.x += dt * 5; x.mesh.rotation.z += dt * 4; t.push(p); } }); f.hold = 0.4; f.done = () => t.end(); }
  }

  private killed(f: Foe) {
    this.soul.gain(f.type.xp); this.audio.play(f.type.boss ? 'explosion' : 'burst', f.position); const at = f.chest(new Vector3()); if (f.type.stones) this.drop(at, f.type.stones, f.type.kind === 'nyxarion'); else if (Math.random() < 0.5) this.drop(at, 1);
    const st = this.soul.state; st.kills[f.type.kind] = (st.kills[f.type.kind] ?? 0) + 1; if (st.sect === 'demon') this.soul.heal(0.08); for (const [id, n] of roll(f.type.kind, this.soul.luck)) this.give(id, n);
    if (f.type.boss) { this.cry(f, 'die', 4); this.hud.announce('Penguasa tumbang', f.type.label); this.fx.spawn('pillar', { at: at.clone().setY(at.y + 14), scale: [3, 30, 3], life: 2, color: 0xffd080 }); if (f.type.kind === 'nyxarion') this.arena.after(4, () => st.quest === FINALE && this.speak('paladin_end', 'Penjaga Sekte Pedang Langit', 3)); }
    if (f.type.boss || (Math.random() < 0.4 && !this.arena.foes.some((x) => x.alive && x.fighting))) this.arena.after(f.type.boss ? 3 : 0.7, () => this.arena.alive && this.speak(`${this.character}_win`, this.name, 1, f.type.boss ? 0 : 50));
    this.event(`kill:${f.type.kind}`);
  }

  private fall() {
    const p = this.d.player; p.frozen = true; p.dismount(); p.sitting = false; this.life.cancel(); p.act('death', 9, 1, 0); this.dig = null; this.arena.clear(); this.hud.fallen(true); this.audio.play('gong', undefined, 0.7);
    this.arena.after(3.6, () => { const s = this.spots.get('pavilion')!; p.stopAct(); p.frozen = false; p.invulnerable = 3; p.teleport(this.realm.open(s, 13, 18).clone().add(this.tmp.set(0, 0.3, 0))); this.soul.revive(); this.arena.alive = true; this.hud.fallen(false); this.d.toast('Jiwamu kembali ke Cloudwatch Pavilion'); this.save(); });
  }

  private talk(e: Elder) {
    const st = this.soul.state, q = QUESTS[st.quest], w = e.who; e.speaking = 2; if (this.pinned === e.id) { this.pinned = null; this.track(); }
    if (q?.on === `talk:${e.id}`) { if (LINES[`${e.id}_greet`]) this.speak(st.quest === FINALE ? 'paladin_end' : `${e.id}_greet`, e.label, 3); else this.hud.say(e.label, w.lines[0], 5); this.event(`talk:${e.id}`); return; }
    const wife = st.wives.includes(e.id), favour = st.favour[e.id] ?? 0, choices: Choice[] = [];
    if (w.sect && st.sect !== w.sect) choices.push({ label: `Gabung ${SECTS[w.sect]}`, run: () => this.join(e) });
    if (e.id === 'shirayume') choices.push({ label: 'Terima berkah', run: () => { this.speak('shirayume_idle', e.label, 2); this.soul.revive(); this.fx.burst(this.d.player.position.clone().setY(this.d.player.position.y + 1), 60, { color: 0x8ff5e0, speed: 3, life: 1.6, size: 0.12, radius: 1, up: 1 }); this.audio.play('chime'); } });
    if (wife) { const wait = (st.gifts[e.id] ?? 0) + 6e5 - Date.now(); choices.push({ label: wait > 0 ? `Hadiah lagi ${Math.ceil(wait / 6e4)} menit` : 'Terima hadiah darinya', off: wait > 0, run: () => { st.gifts[e.id] = Date.now(); const pick: ItemId[] = ['teh', 'bubur', 'pkultivasi', 'giok', 'pdarah', 'bteratai']; this.give(pick[Math.floor(Math.random() * pick.length)], 1 + Math.floor(Math.random() * 2)); this.hud.say(e.label, 'Kubuatkan ini untukmu. Jangan lupa makan.', 4); this.save(); } }, { label: 'Minum teh bersama', run: () => { this.soul.feel('Harmoni', { hp: 1, qi: 1, power: 0.15, seconds: 300 }); this.d.player.sitting = true; e.speaking = 4; this.audio.play('chime'); this.hud.say(e.label, 'Duduklah di sampingku. Lembah bisa menunggu sebentar.', 5); this.petals(e.position); } }); }
    else if (w.wed) { choices.push({ label: `Beri hadiah, kedekatan ${favour}/100`, run: () => this.gift(e) }); if (favour >= 100) choices.push({ label: 'Lamar dengan Cincin sumpah', off: !st.bag.cincin, run: () => this.propose(e) }); }
    choices.push({ label: 'Sampai jumpa', run: () => undefined }); this.panel.ask(e.label, w.lines[Math.floor(Math.random() * w.lines.length)], choices);
  }

  private petals(at: Vector3) { this.fx.burst(at.clone().setY(at.y + 1.4), 90, { color: 0xff9ac4, speed: 3.4, life: 2.6, size: 0.12, up: 1, radius: 1.2 }); }
  private join(e: Elder) { const s = e.who.sect; if (!s) return; this.soul.state.sect = s; this.audio.play('gong', e.position); this.hud.announce(SECTS[s], `Kamu menjadi murid. ${PERKS[s]}`); this.fx.spawn('circle', { at: this.d.player.position.clone().setY(this.d.player.position.y + 0.1), scale: 3, life: 2, color: 0xffc060 }); if (LINES[`${e.id}_idle`]) this.speak(`${e.id}_idle`, e.label, 2); this.event('join'); }
  private gift(e: Elder) {
    const st = this.soul.state, list = (Object.keys(st.bag) as ItemId[]).filter((k) => def(k).favour && (st.bag[k] ?? 0) > 0); if (!list.length) { this.panel.ask(e.label, 'Kamu belum punya hadiah. Rangkai buket bunga atau tusuk rambut giok di menu Rakit.', [{ label: 'Baik', run: () => undefined }]); return; }
    this.panel.ask(e.label, 'Untukku?', [...list.slice(0, 5).map((k): Choice => ({ label: `${def(k).name} ×${st.bag[k]}`, run: () => { const n = Math.round((def(k).favour ?? 0) * (st.sect === 'hehuan' ? 1.5 : 1)); if (!this.soul.take({ [k]: 1 })) return; const f = st.favour[e.id] = Math.min(100, (st.favour[e.id] ?? 0) + n); e.speaking = 2; this.audio.play('chime'); this.petals(e.position); this.hud.say(e.label, f >= 100 ? 'Hatiku sudah lama memilihmu. Kau tahu apa yang harus kau bawa.' : f > 50 ? 'Kau selalu ingat apa yang kusukai.' : 'Terima kasih. Ini indah.', 4); this.save(); } })), { label: 'Batal', run: () => undefined }]);
  }
  private propose(e: Elder) {
    const st = this.soul.state; if (st.wives.includes(e.id) || !this.soul.take({ cincin: 1 })) return; st.wives.push(e.id); const p = this.d.player.position; e.speaking = 5; this.audio.play('gong', p); this.audio.play('breakthrough', p, 0.7); this.hud.say(e.label, e.who.wed ?? '', 7); this.hud.announce('Terikat sumpah', `${e.label} kini pasanganmu`);
    for (let i = 0; i < 5; i++) this.arena.after(i * 0.5, () => this.petals(i % 2 ? p : e.position)); this.fx.spawn('lotus', { at: p.clone().lerp(e.position, 0.5), scale: 2.6, life: 4, color: 0xff9ac4, power: 1.6 }); this.event('marry'); this.arena.after(8, () => this.settle());
  }

  private breakthrough() {
    if (this.ceremony > 0 || !this.arena.alive) return; const p = this.d.player; if (!this.soul.ready || p.flying || p.state !== 'ground') { this.audio.play('denied'); return; }
    this.ceremony = 3.2; p.frozen = true; p.sitting = true; p.invulnerable = 5; const at = p.position.clone(), realm = realmOf(this.soul.state.level) !== realmOf(this.soul.state.level + 1), color = realm ? 0xffc850 : 0x58f0c8; this.audio.play('breakthrough', at, 1.2);
    for (let i = 0; i < 3; i++) this.fx.spawn('circle', { at: at.clone().setY(at.y + 0.12 + i * 1.6), scale: 4.4 - i * 1.1, life: 3.6, color, power: 2 }); this.fx.spawn('pillar', { at: at.clone().setY(at.y + 19), scale: [1.8, 40, 1.8], life: 3.6, color, power: 2.4 });
    if (realm) for (let i = 0; i < 7; i++) this.arena.after(0.5 + i * 0.32, () => { const q = i * 2.4, g = at.clone().add(new Vector3(Math.sin(q) * (i === 6 ? 0 : 3.2), 0, Math.cos(q) * (i === 6 ? 0 : 3.2))); this.fx.bolt(g.clone().add(new Vector3(3, 32, 2)), g, 0xb8a0ff, 2.6, 0.45); this.audio.play('thunder', g); this.fx.shake = Math.min(1.2, this.fx.shake + 0.5); this.fx.burst(g, 24, { color: 0xb8a0ff, speed: 9, life: 0.7, size: 0.12, up: 1 }); });
    this.arena.after(2.7, () => { const r = this.soul.breakthrough(); p.frozen = false; p.sitting = false; if (!r) return; this.fx.spawn('ring', { at: at.clone().setY(at.y + 0.4), scale: 15, life: 1.1, color, power: 3 }); this.fx.spawn('blast', { at: at.clone().setY(at.y + 1), scale: 4, life: 0.8, color }); this.fx.burst(at.clone().setY(at.y + 1), 160, { color, speed: 12, life: 1.8, size: 0.16, up: 1 }); this.fx.shake = 1.2; this.audio.play('explosion', at, 0.6); this.arena.area(at, 9, 60); this.hud.announce(r.newRealm ? `Ranah ${REALMS[realmOf(this.soul.state.level)]}` : 'Terobosan berhasil', title(this.soul.state.level)); this.speak(`${this.character}_level`, this.name, 2); this.event('level'); });
  }

  // --- actions -------------------------------------------------------------

  press(code: string): boolean {
    if (this.panel.busy) { if (code === 'Escape') this.panel.back(); else { const t = TABS[code]; if (t) this.panel.toggle(t); } return true; }
    if (this.life.placing) { if (code === 'KeyR') { this.life.turn(); return true; } if (code === 'KeyX' || code === 'Escape') { this.life.cancel(); return true; } if (code === 'KeyE') { this.life.confirm(); return true; } }
    const tab = TABS[code]; if (tab) { if (this.arena.alive) this.panel.show(tab); return true; }
    const p = this.d.player; if (!this.arena.alive || p.frozen) return false; const i = SKILL_KEYS.indexOf(code);
    if (i >= 0) { this.skill(i); return true; }
    if (code === 'KeyX' || code === 'KeyT') { const t = code === 'KeyX' ? this.life.raze(p.position) : this.life.tame(p.position); if (t?.code === code) { t.run?.(); return true; } return false; }
    if (code === 'KeyV') { this.stopDig(); if (p.flying) p.dismount(); else void this.takeOff(); return true; }
    if (code === 'KeyC') { if (p.sitting) p.sitting = false; else if (p.state === 'ground') { p.stopAct(); p.sitting = true; this.stopDig(); this.arena.after(1.2, () => p.sitting && this.ceremony <= 0 && this.speak(`${this.character}_rest`, this.name, 1, 45)); } else this.audio.play('denied'); return true; }
    if (code === 'KeyB') { this.breakthrough(); return true; }
    if (code === 'KeyE') { this.d.input.press('use'); this.arena.after(0.1, () => this.d.input.lift('use')); return true; }
    return false;
  }

  /** Only the swordsman rides his blade; everyone else calls a tamed flyer. */
  private async takeOff() {
    const p = this.d.player, s = this.soul.state; if (character(this.character).sword) { p.mount(); return; } if (this.saddling) return;
    const flies = (k: string): k is FoeKind => Object.hasOwn(FOES, k) && !!FOES[k as FoeKind].fly, kind = flies(s.pet) ? s.pet : s.pets.findLast(flies);
    if (!kind) { this.audio.play('denied'); this.pin('awan'); this.d.toast('Hanya Pendekar Pedang yang terbang di atas pedang. Jinakkan Rusa Awan di dekat Spirit Spring untuk terbang.'); return; }
    this.saddling = true; try {
      if (this.steed?.type.kind !== kind) { const t = FOES[kind], b = await this.realm.borrow(t.model ?? kind) as CharacterModel; if (this.steed) this.realm.giveBack(this.steed.type.model ?? this.steed.type.kind, this.steed.body); this.steed = new Steed(t, b, this.arena); }
      if (!this.arena.alive || p.frozen || character(this.character).sword) return; s.pet = kind; this.steed.body.root.position.copy(p.position); this.d.scene.add(this.steed.body.root); this.steed.body.teleport(); p.mount(this.steed); this.fx.burst(p.position, 60, { color: 0xcfe8ff, speed: 6, life: 1.4, size: 0.4, up: 1, radius: 1 });
    } catch { this.d.toast('Tunggangan gagal dimuat'); } finally { this.saddling = false; }
  }

  private cast(reach: number): Cast {
    const { player: p, camera } = this.d, a = this.arena; camera.getWorldDirection(this.dir); const foe = a.target(camera.position, this.dir, reach), aim = foe ? foe.chest(new Vector3()) : a.aimPoint(camera.position, this.dir, reach, new Vector3()), hand = p.position.clone().addScaledVector(UP, 1.32), dir = aim.clone().sub(hand).normalize(), yaw = Math.atan2(dir.x, dir.z); hand.add(this.tmp.set(dir.x, 0, dir.z).setLength(0.55)); p.turnTo(yaw); p.sitting = false; return { a, foe, aim, dir, hand, feet: p.position.clone(), yaw, sheathed: !!p.model.stow && !p.model.stow.drawn };
  }

  private attack() {
    const s = STYLES[this.character], p = this.d.player; this.stopDig(); this.rested = 0; if (p.steed) { const c = this.cast(70); this.wait = this.steed!.strike(c.aim, c.dir, c.foe); return; }
    const c = this.cast(s.reach), w = p.model.stow; this.wait = s.attack(c, c.sheathed ? 0 : this.combo++) * 0.96; this.comboTimer = this.wait + 0.8; if (w && c.sheathed) this.arena.after(0.1, () => { w.drawn = true; }); if (this.arena.boon?.rage) this.ancestor?.strike();
  }

  private skill(i: number) {
    const s = STYLES[this.character].skills[i], p = this.d.player; if (p.steed) { this.audio.play('denied'); this.d.toast('Turun dulu dengan V untuk memakai jurus'); return; } if (this.cooldowns[i] > 0 || p.state === 'swim' || !this.soul.spend(s.qi)) { this.audio.play('denied'); return; }
    this.stopDig(); this.cooldowns[i] = s.cooldown; this.wait = 0.7; this.rested = 0; this.speak(`${this.character}_skill${i + 1}`, this.name, 2); this.hud.say(this.name, s.name, 1.8, true); const c = this.cast(s.reach); if (p.model.stow) p.model.stow.drawn = true; s.use(c); if (this.arena.boon?.rage) this.ancestor?.strike();
  }

  private dodge() {
    const { player: p, input, camera } = this.d; if (p.state === 'swim' || p.invulnerable > 0.2) return; const how = character(this.character).dodge ?? ROLL; if (!this.soul.spend(how.cost)) return; const a = input.axis(); camera.getWorldDirection(this.dir).setY(0).normalize(); this.right.crossVectors(this.dir, UP); const v = this.tmp.copy(this.dir).multiplyScalar(a.y).addScaledVector(this.right, a.x); if (v.lengthSq() < 0.01) v.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)); v.normalize(); this.stopDig(); p.sitting = false; p.turnTo(Math.atan2(v.x, v.z)); p.invulnerable = p.evading = how.safe; const far = p.flying ? 34 : how.speed; p.lunge(v.x * far, 0, v.z * far, 0.34); if (!p.flying) p.act(how.clip, 0.46, how.clip === 'evade' ? 1.25 : how.clip === 'somersault' ? 1.6 : 1.7, 0); this.audio.play('dodge', p.position); this.wait = 0.3; this.fx.burst(p.position.clone().setY(p.position.y + 0.8), 16, { color: 0x9fe8ff, speed: 3, life: 0.5, size: 0.1, radius: 0.5 });
  }

  /** A blow that would have landed during a dodge. Nimble characters answer it. */
  private evaded() {
    const p = this.d.player, at = p.position.clone().setY(p.position.y + 1.4), how = character(this.character).dodge; this.hud.number(at, 'Luput', 'heal'); this.speak(`${this.character}_dodge`, this.name, 1, 9); this.audio.play('chime', at, 0.6); this.soul.qi = Math.min(this.soul.maxQi, this.soul.qi + 14); this.fx.spawn('ring', { at, scale: 2.4, life: 0.4, color: 0x9fe8ff }).mesh.lookAt(this.d.camera.position);
    for (const f of this.arena.foes) if (f.alive && f.position.distanceTo(p.position) < 14) f.slow = Math.max(f.slow, how ? 2 : 1); if (how && !this.arena.boon) this.arena.boost({ t: 3.5, power: 1.5, haste: 1.15, color: 0x9fe8ff });
  }

  private stopDig() { if (this.dig) { this.dig = null; this.d.player.stopAct(); } if (this.pick) { this.fx.kill(this.pick); this.pick = null; } this.hud.mining(0); }

  /** Ore or tree within reach. */
  private job(): Work | null {
    const p = this.d.player.position, mine = this.d.mine, o = mine.nearest(p, 3.1); if (!o) return this.life.tree(p);
    return { at: o.position, tool: 'pick', sound: 'mine', color: o.rich ? 0xb070ff : 0x40f0d0, max: 3, left: () => o.left, hit: () => mine.strike(o), done: () => { const at = o.position.clone(), luck = this.soul.luck; this.audio.play('shatter', at, 1.1); this.fx.burst(at, 70, { color: o.rich ? 0xb070ff : 0x40f0d0, speed: 8, life: 1, size: 0.13, up: 1, radius: 0.5 }); this.drop(at, o.rich ? 4 : 2, o.rich); this.give('batu', 2 + Math.floor(Math.random() * 3)); if (Math.random() < 0.45 * luck) this.give('besi', 1 + Math.floor(Math.random() * 2)); if (Math.random() < (o.rich ? 0.6 : 0.16) * luck) this.give('giok', 1); this.soul.gain(o.rich ? 10 : 5); this.speak(`${this.character}_mine`, this.name, 1, 90); this.event('mine'); } };
  }

  private labour(dt: number) {
    const { player: p, input } = this.d, held = input.held.has('use'); let d = this.dig; if (d && (!held || d.job.left() <= 0 || p.state !== 'ground')) { this.stopDig(); d = null; }
    if (!d && held && p.state === 'ground' && !p.busy && !this.life.cast && !this.offer) { const j = this.job(); if (j) { d = this.dig = { job: j, t: 0, hit: false }; p.sitting = false; p.act('mine', 0.95, 1, 0, true); } }
    if (!d) return; const j = d.job; p.turnTo(Math.atan2(j.at.x - p.position.x, j.at.z - p.position.z)); d.t += dt;
    if (!this.pick) { this.pick = this.fx.spawn(j.tool, { scale: 1.25, life: 1e9, color: j.tool === 'axe' ? 0xffc070 : 0x58d8ff, power: 1.7 }); this.pick.hold = 0.4; }
    if (d.t > 0.6 && !d.hit) { d.hit = true; this.audio.play(j.sound, j.at, 1.2); this.fx.burst(j.at, 26, { color: j.color, speed: 6, life: 0.6, size: 0.09, gravity: 1, up: 1 }); this.fx.shake = Math.max(this.fx.shake, 0.25); if (j.hit()) { this.stopDig(); j.done(); return; } }
    if (d.t >= 0.95) { d.t = 0; d.hit = false; p.act('mine', 0.95, 1, 0, true); } this.hud.mining((j.max - j.left() + clamp(d.t / 0.6) * (d.hit ? 0 : 1)) / j.max);
  }

  /** True while E belongs to a person, portal or field rather than to tools. */
  private offer = false;
  private use() {
    const pl = this.d.player, p = pl.position; let prompt: [string, string] | null = null, run: (() => void) | undefined; this.offer = false;
    const e = this.elders.find((x) => x.position.distanceTo(p) < 3.6), gate = this.d.lands.portals.find((g) => g.at.distanceTo(p) < 4.6), l = this.life.placing;
    if (l) prompt = ['KeyE', (l.ok ? `Letakkan ${l.piece.name}` : 'Tempat ini tidak cocok') + (stage.touch ? '' : ', R putar, X batal')];
    else if (e) { prompt = ['KeyE', `Bicara dengan ${e.label}`]; run = () => this.talk(e); }
    else if (gate) { prompt = ['KeyE', gate.label]; run = () => void this.shift(gate.to); }
    else if (!this.dig && pl.state === 'ground') {
      const d = this.life.deed(p); if (d && d.label !== 'Memancing') { prompt = [d.code, d.label]; if (d.code === 'KeyE') run = d.run; } else { const j = this.job(); if (j) prompt = ['KeyE', j.tool === 'axe' ? 'Tahan untuk menebang' : 'Tahan untuk menambang']; else if (this.soul.ready && this.ceremony <= 0 && this.arena.calm > 3) prompt = ['KeyB', `Terobosan, ${this.soul.cost} batu spiritual`]; else if (d) { prompt = [d.code, d.label]; run = d.run; } else if (pl.sitting && this.soul.full) prompt = ['', `Butuh ${this.soul.cost} batu spiritual untuk terobosan`]; else if (this.arena.calm > 6) { const x = this.life.raze(p); if (x) prompt = [x.code, x.label]; } }
    }
    this.offer = !!run; if (this.d.input.consume('use')) { if (l) this.life.confirm(); else run?.(); } this.hud.prompt(prompt?.[0] ?? null, prompt?.[1]);
  }

  /** Lava burns and throws the player back up; new places are remembered. */
  private hazards(dt: number) {
    const p = this.d.player, q = p.position, { data } = this.d, [cx, cz, r, level] = data.meta.lava; this.burn -= dt;
    if (q.y < level + 0.15 && this.burn <= 0 && Math.hypot(q.x - cx, q.z - cz) < r && this.arena.alive) { this.burn = 0.7; p.invulnerable = 0; this.arena.hurtPlayer(this.soul.maxHp * 0.16, q); p.velocity.y = 11; q.y = level + 0.4; p.state = 'air'; this.audio.play('burst', q); this.fx.burst(q, 50, { color: 0xff6a22, speed: 7, life: 1, size: 0.18, up: 2 }); }
    if ((this.scan -= dt) > 0) return; this.scan = 0.5; const f = this.soul.state.found; for (const [k, [x, , z, s]] of Object.entries(data.meta.landmarks)) if (PLACES[k] && !f.includes(k) && Math.hypot(x - q.x, z - q.z) < Math.max(s * 1.4, 26)) { f.push(k); this.soul.gain(8); this.saveIn = 1; }
  }

  // --- frame ---------------------------------------------------------------

  /** Runs before the player moves. */
  update(dt: number, active: boolean) {
    const { player: p, input, camera, data } = this.d, a = this.arena, s = this.soul; this.wait -= dt; this.comboTimer -= dt; this.ceremony -= dt; this.low -= dt; if (this.comboTimer < 0) this.combo = 0; for (let i = 0; i < 4; i++) this.cooldowns[i] = Math.max(0, this.cooldowns[i] - dt);
    if (active && a.alive && !p.frozen) { if (input.consume('dodge')) this.dodge(); const hit = input.consume('attack'); if (this.life.placing) { if (hit) this.life.confirm(); } else if ((hit || input.held.has('attack')) && this.wait <= 0 && p.state !== 'swim') this.attack(); this.use(); this.labour(dt); this.hazards(dt); } else this.hud.prompt(null);
    p.haste = s.state.sect === 'qingyun' ? 1.25 : 1; s.update(dt, p.sitting); const rest = p.sitting ? this.life.restful(p.position) : null; if (rest === 'kolam') { s.heal(dt * 0.12); s.qi = Math.min(s.maxQi, s.qi + dt * 30); } if (p.sitting && this.ceremony <= 0) { if (!s.full) s.gain(((rest ? 1.5 : 1) * dt * s.need) / (14 + s.state.level * 4)); this.fx.burst(this.tmp.copy(p.position).setY(p.position.y + 0.3), Math.random() < dt * 26 ? 1 : 0, { color: 0x7ff0d8, speed: 0.9, life: 2.4, size: 0.1, radius: 2.4, up: 2 }); if (!this.aura) { this.aura = this.fx.spawn('circle', { at: p.position.clone().setY(p.position.y + 0.08), scale: 1.9, life: 1e9, color: 0x58f0c8, power: 1.5 }); this.aura.hold = 0.5; } } else if (this.aura) { this.fx.kill(this.aura); this.aura = null; }
    if (a.alive && s.hp < s.maxHp * 0.3 && this.low <= 0) { this.low = 45; this.speak(`${this.character}_low`, this.name, 1); }
    a.update(dt); this.d.mine.update(dt); if (this.saveIn > 0 && (this.saveIn -= dt) <= 0) this.save();
    this.realm.update(dt, p.position); this.life.update(dt); this.ambience.update(dt, p.position); for (const e of this.elders) e.update(dt, p.position); this.fx.update(dt); this.ride(dt); this.bearing(dt);
    if (p.state === 'ground') { this.stepAcc += Math.hypot(p.velocity.x, p.velocity.z) * dt; if (this.stepAcc > 1.55) { this.stepAcc = 0; this.audio.play('step', p.position, 0.7); } }
    const boss = a.foes.find((f) => f.type.boss && f.fighting), brawl = a.foes.some((f) => f.fighting); this.audio.tension = boss ? 1 : brawl || a.calm < 5 ? 0.62 : 0;
    const river = data.meta.river.reduce((m, r) => Math.min(m, Math.hypot(r[0] - p.position.x, r[1] - p.position.z) - r[3]), 1e9); this.right.setFromMatrixColumn(camera.matrixWorld, 0); this.audio.listener(camera.position, this.right); this.audio.update(dt, p.velocity.length(), clamp(1 - river / 60) * clamp(1 - (p.position.y - 45) / 90));
  }

  /** Sheathing after a fight, and what a boon looks like. */
  private bearing(dt: number) {
    const p = this.d.player, b = this.arena.boon, w = p.model.stow, c = character(this.character), rage = !!b?.rage; this.rested += dt; p.model.flash.value = damp(p.model.flash.value, 0, 12, dt); p.pace = (c.pace ?? 1) * (b?.haste ?? 1);
    if (c.sword && w?.drawn && this.arena.alive) { const move = this.d.input.axis(), walks = Math.hypot(move.x, move.y) > 0.1, calm = Math.min(this.rested, this.arena.calm); if (p.model.clip === 'sheathe' && p.busy) { if (walks) { p.stopAct(); w.drawn = false; } } else if (calm > 5 && !p.busy) { if (p.state === 'ground' && !walks && !p.sitting && p.velocity.length() < 0.6) { p.act('sheathe', 1.35, 1, 0.1); this.arena.after(0.98, () => { if (p.model.clip === 'sheathe') { w.drawn = false; this.audio.play('clang', p.position, 0.35); } }); } else if (calm > 9 || p.sitting || p.state === 'swim') w.drawn = false; } }
    if (this.power && (!b || b.color !== this.power.color)) { this.fx.kill(this.power.fx); this.power = null; } if (p.model.tails) p.model.tails.fury = damp(p.model.tails.fury, rage ? 1 : 0, 4, dt);
    if (b && !this.power) { const f = this.fx.spawn('aura', { at: p.position, scale: rage ? [1.35, 2.7, 1.35] : [1.1, 2.7, 1.1], life: 1e9, color: b.color, core: b.color, power: 1 }); f.hold = 0.5; const y = 1.2; f.tick = () => { f.mesh.position.set(p.position.x, p.position.y + y, p.position.z); f.u.uPower.value = (rage ? 0.9 : 1) * Math.min(1, (this.arena.boon?.t ?? 0) * 0.8); }; this.power = { fx: f, color: b.color }; }
    if (b && Math.random() < dt * (rage ? 46 : 12)) this.fx.burst(p.position.clone().setY(p.position.y + 0.3), 1, { color: b.color, speed: 1.4, life: 1.3, size: 0.15, radius: 1.2, up: 2.4 }); this.ancestor?.update(dt, rage && this.character === 'shirayume', p.position, p.yaw, p.velocity.length());
  }

  /** Places the flying sword and the mining pick on the posed body. */
  private ride(dt: number) {
    const p = this.d.player, g = this.glide, r = p.model.root; this.mounted = damp(this.mounted, p.flying && !p.steed ? 1 : 0, 9, dt); g.visible = this.mounted > 0.02;
    if (g.visible) { g.position.copy(r.position); g.position.y -= 0.075 + (1 - this.mounted) * 0.4; g.quaternion.copy(r.quaternion); g.scale.setScalar(0.3 + this.mounted * 0.7); if (this.streak) { this.tmp.set(0, 0, -1.4).applyQuaternion(g.quaternion).add(g.position); this.streak.push(this.tmp); if (Math.random() < p.velocity.length() * dt * 1.6) this.fx.burst(this.tmp, 1, { color: 0x8fe0ff, speed: 0.8, life: 1.1, size: 0.09, radius: 0.4 }); } }
    if (this.pick) { const h = p.model.bone('handR'), f = p.model.bone('forearmR'); if (h && f) { const m = this.pick.mesh, x = h.getWorldPosition(new Vector3()), y = x.clone().sub(f.getWorldPosition(new Vector3())).normalize(), fwd = new Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), side = new Vector3().crossVectors(y, fwd).normalize(), z = new Vector3().crossVectors(side, y); m.position.copy(x); m.quaternion.setFromRotationMatrix(BASIS.makeBasis(z, y, side.negate())); } }
  }

  /** Called after the camera moved. */
  draw(dt: number) {
    document.body.classList.toggle('placing', !!this.life.placing);
    const p = this.d.player.position, s = this.soul.state, m = this.marker, boss = this.arena.foes.filter((f) => f.type.boss && f.fighting).sort((x, y) => x.position.distanceTo(p) - y.position.distanceTo(p))[0] ?? null, style = STYLES[this.character]; this.d.camera.getWorldDirection(this.dir);
    this.hud.quest(QUESTS[s.quest], s.count, m ? m.distanceTo(p) : null); if (m) { const d = Math.hypot(m.x - p.x, m.z - p.z); this.beacon.mesh.visible = d > 12; this.beacon.u.uPower.value = 0.75 * clamp((d - 12) / 20); }
    const aimed = this.arena.target(this.d.camera.position, this.dir, Math.max(style.reach, 24), 0.2); this.hud.update(dt, this.soul, this.cooldowns, style.skills, this.d.player.flying, this.d.player.sitting, this.arena.foes, boss, this.d.camera, !!aimed, this.arena.calm < 5);
  }
}

const BASIS = new Matrix4();
const TABS: Partial<Record<string, TabId>> = { KeyI: 'tas', Tab: 'tas', KeyK: 'rakit', KeyN: 'bangun', KeyM: 'peta', KeyJ: 'makhluk', KeyL: 'sekte', KeyO: 'pasangan' };
