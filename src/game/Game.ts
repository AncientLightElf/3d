import { MeshStandardMaterial, NoToneMapping, PerspectiveCamera, Scene, Vector3, WebGLRenderer, LinearSRGBColorSpace } from 'three';
import { Assets, meshes } from '../core/Assets';
import { parseAudio } from '../audio/Audio';
import { Input } from '../core/Input';
import { AdaptiveResolution, detectQuality, QUALITY, type QualityName } from '../core/Quality';
import { Physics } from '../physics/Physics';
import { CharacterModel } from '../player/CharacterModel';
import { CHARACTERS, type CharacterId } from '../player/roster';
import { Player } from '../player/Player';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera';
import { Pipeline } from '../rendering/Pipeline';
import { patchLightChunks, shared, worldMaterial } from '../rendering/shared';
import { Sky } from '../rendering/Sky';
import { Hud } from '../ui/Hud';
import { goFull, onStage, stage } from '../ui/stage';
import { Buildings } from '../world/Buildings';
import { groves, Lands } from '../world/Lands';
import { Mine } from '../world/Mine';
import { Dragon } from '../world/Dragon';
import { Forest } from '../world/Forest';
import { Grass } from '../world/Grass';
import { Particles } from '../world/Particles';
import { islandSpots, Rocks } from '../world/Rocks';
import { SunField } from '../world/SunField';
import { loadSurface, terrainMaterial } from '../world/surface';
import { Terrain } from '../world/Terrain';
import { Water } from '../world/Water';
import { Wildlife } from '../world/Wildlife';
import { WorldData } from '../world/WorldData';
import { Adventure } from './Adventure';

interface World {
  data: WorldData; terrain: Terrain; forest: Forest; grass: Grass; rocks: Rocks; buildings: Buildings; water: Water; dragon: Dragon; wildlife: Wildlife; sun: SunField; physics: Physics; player: Player; rig: ThirdPersonCamera; mine: Mine; lands: Lands; adventure: Adventure;
}

/** Owns the renderer and the frame loop, and wires the systems together. */
export class Game {
  readonly camera = new PerspectiveCamera(54, 1, 0.12, 9000);
  readonly scene = new Scene();
  readonly overlay = new Scene();
  readonly assets = new Assets();
  readonly input: Input;
  readonly hud: Hud;
  world!: World;
  private gl: WebGLRenderer;
  private pipe: Pipeline;
  private sky: Sky;
  private quality: QualityName = detectQuality();
  private adaptive = new AdaptiveResolution(1000 / 60, QUALITY[detectQuality()].minScale);
  private character: CharacterId;
  /** The character whose model is in the scene; `character` may still be loading. */
  private worn: CharacterId;
  private mode: 'loading' | 'title' | 'play' | 'pause' = 'loading';
  private last = 0;
  /** The pointer was freed for a menu, which must not pause the game. */
  private yielded = false;
  private look = new Vector3();
  private orbit = 0;

  constructor(private canvas: HTMLCanvasElement) {
    patchLightChunks();
    this.gl = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false });
    this.gl.toneMapping = NoToneMapping; this.gl.outputColorSpace = LinearSRGBColorSpace; this.gl.shadowMap.enabled = true; this.gl.autoClear = false; this.gl.info.autoReset = false;
    const q = QUALITY[this.quality]; this.pipe = new Pipeline(this.gl, this.camera, q); this.sky = new Sky(this.gl, q);
    this.scene.add(this.sky.dome, this.sky.sun);
    const saved = localStorage.getItem('jade.character') as CharacterId | null; this.character = CHARACTERS.some((c) => c.id === saved) ? saved! : 'swordsman';
    this.worn = this.character; this.input = new Input(canvas, (code) => this.key(code));
    this.hud = new Hud({
      start: () => this.play(), resume: () => this.play(), character: (id) => void this.choose(id), quality: (n) => this.setQuality(n), time: (h) => { this.sky.time = h; }, flow: (on) => { this.sky.speed = on ? 0.12 : 0; },
      music: (v) => this.world?.adventure.audio.set({ music: v }), sfx: (v) => this.world?.adventure.audio.set({ sfx: v }), voice: (v) => this.world?.adventure.audio.set({ voice: v }),
      language: (l) => { const a = this.world?.adventure; if (!a) return; a.audio.set({ language: l }); a.choose(this.character, true); },
      sensitivity: (v) => { this.input.sensitivity = v; localStorage.setItem('jade.sensitivity', String(v)); },
    }, { character: this.character, quality: this.quality, sensitivity: this.input.sensitivity, audio: parseAudio(localStorage.getItem('jade.audio')) });
    onStage(() => this.resize()); this.resize();
    document.addEventListener('pointerlockchange', () => { if (this.input.locked) return; if (this.yielded) this.yielded = false; else if (this.mode === 'play' && !stage.touch && !this.world.adventure.panel.busy) this.pause(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl.setAnimationLoop(null); this.hud.error('Konteks WebGL hilang. Muat ulang halaman untuk melanjutkan.'); });
  }

  async load() {
    const { assets, gl } = this, q = QUALITY[this.quality]; assets.creatureTexture = this.quality === 'low' ? 1024 : 4096; this.hud.mode('loading'); assets.onProgress = (r) => this.hud.progress(r * 0.86, 'Memuat lembah');
    const data = await assets.track(WorldData.load(assets)), spawnAt = data.meta.landmarks.spawn;
    const [tex, physics, model, buildings, dragon, wildlife] = await Promise.all([
      assets.track(loadSurface(assets, data, q.textureSize, Math.min(8, gl.capabilities.getMaxAnisotropy()))), assets.track(Physics.create(data)), assets.track(CharacterModel.load(assets, this.character)), Buildings.load(assets, data),
      Dragon.load(assets, new Vector3(data.meta.landmarks.celestial[0], data.meta.landmarks.celestial[1] + 60, data.meta.landmarks.celestial[2])), Wildlife.load(assets, data, q.furShells),
    ]);
    this.hud.progress(0.9, 'Menanam hutan'); await frame();
    const rocks = await Rocks.load(assets, data, tex), forest = await Forest.load(gl, assets, data, (add) => { for (const s of islandSpots(rocks)) add(s.kind, s.p, s.s); for (const s of groves(data)) add(s.kind, s.p, s.s); });
    forest.setQuality(q);
    const ground = terrainMaterial(tex), terrain = new Terrain(data, ground, q.terrainDetail), grass = new Grass(data, q), water = new Water(data, this.pipe, q.reflections); grass.blockers = buildings.footprints;
    const plank = meshes((await assets.model('arch')).scene).map((m) => m.material as MeshStandardMaterial).find((m) => m.name === 'planks'), timber = worldMaterial(new MeshStandardMaterial({ color: plank ? 0xb0a090 : 0x6b4a30, map: plank?.map ?? null, normalMap: plank?.normalMap ?? null, roughness: 0.85 }), { key: 'timber' });
    const mine = new Mine(data, rocks, timber); buildings.solids.push(...mine.solids);
    const lands = await Lands.load(assets, data, buildings, timber, forest, rocks, ground, this.quality !== 'low'); buildings.solids.push(...lands.solids);
    physics.register(buildings.solids, forest.trees, rocks.scatter);
    await data.loadAround(spawnAt[0], spawnAt[2], 300);
    const spawn = new Vector3(spawnAt[0], data.height(spawnAt[0], spawnAt[2]) + 0.3, spawnAt[2]), player = new Player(physics, data, model, spawn), rig = new ThirdPersonCamera(this.camera, physics, data);
    player.onRespawn = () => { rig.snap(); this.hud.toast('Lautan awan mengembalikanmu ke tepi'); };
    this.scene.add(terrain.group, forest.trees.group, forest.shrubs.group, forest.impostors.group, grass.group, rocks.group, buildings.group, dragon.group, wildlife.group, mine.group, lands.group, model.root);
    this.overlay.add(water.group, new Particles(this.pipe).group);
    const adventure = new Adventure({ scene: this.scene, overlay: this.overlay, camera: this.camera, gl, assets, pipe: this.pipe, data, physics, buildings, mine, lands, player, forest, wood: timber, input: this.input, toast: (s) => this.hud.toast(s), snap: () => rig.snap(), menu: (open) => this.menu(open), atlas: () => this.hud.atlas, pause: () => this.pause(), playing: () => this.mode === 'play' }); adventure.choose(this.character, false);
    this.world = { data, terrain, forest, grass, rocks, buildings, water, dragon, wildlife, sun: new SunField(data), physics, player, rig, mine, lands, adventure };
    this.hud.attach(data); this.hud.progress(0.95, 'Menyiapkan cahaya'); await frame();
    this.world.rig.update(0, this.input, player); for (let i = 0; i < 40; i++) terrain.update(this.camera.position, 40);
    adventure.warm(); this.mode = 'title'; this.hud.mode('title'); this.last = performance.now(); gl.setAnimationLoop((t) => this.frame(t)); assets.onProgress = () => undefined;
  }

  private async choose(id: CharacterId) {
    if (!this.world || id === this.character) return;
    const old = this.world.player.model, was = this.worn; this.character = id; localStorage.setItem('jade.character', id); this.hud.character(id); this.hud.busy(true);
    try { const m = await CharacterModel.load(this.assets, id); if (this.character !== id) { m.dispose(); this.assets.release(id, true); return; } const p = this.world.player; await this.gl.compileAsync(m.root, this.camera, this.scene).catch(() => undefined); this.scene.remove(old.root); this.scene.add(m.root); p.setModel(m); this.worn = id; old.dispose(); this.assets.release(was, true); this.world.adventure.choose(id, this.mode !== 'title'); }
    catch { this.hud.toast('Karakter gagal dimuat'); if (this.character === id) { this.character = this.worn; this.hud.character(this.worn); localStorage.setItem('jade.character', this.worn); } }
    finally { if (this.character === this.worn) this.hud.busy(false); }
  }

  private setQuality(n: QualityName) {
    this.quality = n; localStorage.setItem('jade.quality', n); const q = QUALITY[n], w = this.world; this.adaptive.min = q.minScale;
    this.sky.setQuality(q); this.pipe.setQuality(q); w.terrain.detail = q.terrainDetail; w.grass.setQuality(q); w.forest.setQuality(q); w.rocks.scatter.invalidate(); w.water.setReflections(q.reflections); this.adaptive.scale = 1; this.resize();
  }

  play() { const a = this.world.adventure; if (this.mode === 'title') { this.world.player.yaw = Math.PI; a.start(); } else a.audio.start(); this.mode = 'play'; this.input.enabled = true; this.hud.mode('play'); this.world.rig.snap(); if (stage.touch) void goFull(); else this.lock(); }
  private lock() { void Promise.resolve(this.canvas.requestPointerLock()).catch(() => undefined); }
  /** Menus free the pointer and stop input while the world keeps moving. */
  private menu(open: boolean) { if (this.mode !== 'play') return; this.input.enabled = !open; document.body.classList.toggle('menuing', open); if (open) { this.yielded ||= this.input.locked; this.input.release(); } else if (!stage.touch) this.lock(); }
  pause() { this.world.adventure.panel.hush(); this.world.adventure.save(); this.mode = 'pause'; this.input.enabled = false; this.hud.setTime(this.sky.time); this.hud.mode('pause'); this.input.release(); }

  private key(code: string) {
    if (this.mode === 'loading') return;
    const c = CHARACTERS[(Number(/^Digit(\d)$/.exec(code)?.[1] ?? -1) + 9) % 10]; if (c) void this.choose(c.id);
    if (this.mode === 'play' && this.world.adventure.press(code)) return;
    if (code === 'KeyH') this.hud.toggle();
    if (code === 'Escape' || code === 'KeyP') { if (this.mode === 'play') this.pause(); else if (this.mode === 'pause' && code === 'KeyP') this.play(); }
  }

  private resize() {
    const { w, h } = stage, r = Math.min(devicePixelRatio, QUALITY[this.quality].maxPixelRatio) * this.adaptive.scale;
    this.gl.setPixelRatio(r); this.gl.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.pipe.resize(this.canvas.width, this.canvas.height);
  }

  private frame(t: number) {
    const ms = Math.max(0, t - this.last); this.last = t; if (this.adaptive.update(ms)) this.resize();
    this.step(Math.min(ms / 1000, 0.1)); this.render();
  }

  step(dt: number) {
    const w = this.world, q = QUALITY[this.quality], c = this.camera, p = w.player;
    shared.uTime.value += dt; if (this.mode !== 'pause') this.sky.update(dt); else this.sky.update(0);
    if (this.mode !== 'pause') for (let left = dt; left > 1e-5; ) { const s = Math.min(left, 1 / 30); w.adventure.update(s, this.mode === 'play'); p.update(s, this.input, w.rig.yaw, w.rig.pitch); left -= s; }
    if (this.mode === 'title') this.titleCamera(dt); else if (this.mode === 'play') { w.rig.shake = w.adventure.fx.shake; w.rig.update(dt, this.input, p); w.adventure.draw(dt); }
    this.input.endFrame(); shared.uPlayer.value.copy(p.position); shared.uViewInv.value.copy(c.matrixWorld);
    c.getWorldDirection(this.look); void w.data.loadAround(c.position.x, c.position.z, 620); w.data.evictFar(c.position.x, c.position.z, 1600);
    w.sun.update(this.sky.dir); w.terrain.update(c.position); w.forest.update(c.position, this.look, q); w.rocks.update(c.position, this.look, q); w.grass.update(c.position); w.buildings.update(); w.lands.update(dt, c.position, p.position); w.dragon.update(dt); w.wildlife.update(dt, p.position);
    this.pipe.exposure = this.sky.exposure; this.pipe.underwater = c.position.y < w.data.waterLevel(c.position.x, c.position.z) ? 1 : 0;
    this.hud.update(dt, w.data, p.position, p.yaw, w.rig.yaw, this.sky.time, w.adventure.marker);
  }

  private titleCamera(dt: number) {
    this.orbit += dt; const p = this.world.player, a = 0.62 + Math.sin(this.orbit * 0.12) * 0.22; p.yaw = 0; p.model.root.rotation.y = 0;
    // the list of characters is on the left, so the chosen one stands to the right of it
    const k = Math.min(1.4, Math.max(1, p.model.hip / 0.95)), d = 3.5 * k, s = -0.42 * this.camera.aspect * k; this.camera.position.set(p.position.x + Math.sin(a) * d, p.position.y + 1.42 * k, p.position.z + Math.cos(a) * d); this.camera.lookAt(p.position.x + Math.cos(a) * s, p.position.y + 1.08 * k, p.position.z - Math.sin(a) * s); this.camera.updateMatrixWorld();
  }

  render() {
    this.gl.info.reset(); this.scene.environment = this.sky.environment(); this.scene.environmentIntensity = 1.35 * (1 - shared.uCave.value * 0.58) * (1 + shared.uHell.value * 0.5); this.pipe.render(this.scene, this.overlay);
  }

  /** Read-only figures for automated checks. */
  get stats() { const i = this.gl.info; return { calls: i.render.calls, triangles: i.render.triangles, scale: this.adaptive.scale, time: this.sky.time, state: this.world?.player.state, position: this.world?.player.position.toArray(), mode: this.mode }; }
  debug(set: { time?: number; yaw?: number; pitch?: number; at?: [number, number, number]; quality?: QualityName }) {
    const w = this.world; if (set.time !== undefined) { this.sky.time = set.time; this.sky.update(0); } if (set.yaw !== undefined) w.rig.yaw = set.yaw; if (set.pitch !== undefined) w.rig.pitch = set.pitch; if (set.at) { w.player.teleport(new Vector3(...set.at)); w.rig.snap(); } if (set.quality) this.setQuality(set.quality);
  }
}

const frame = () => new Promise<void>((r) => setTimeout(r, 0));
