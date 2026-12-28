import { AnimationMixer, Group, LoopOnce, LoopRepeat, MeshStandardMaterial, Vector3, type AnimationAction, type Mesh, type Object3D } from 'three';
import { meshes, type Assets } from '../core/Assets';
import { shared, worldMaterial } from '../rendering/shared';
import { SpringBones, type Capsule, type ChainSettings } from './SpringBones';

export type CharacterId = 'maiden' | 'cultivator' | 'kitsune' | 'scholar';
export const CHARACTERS: { id: CharacterId; label: string }[] = [
  { id: 'maiden', label: 'Miko Pemanah' }, { id: 'cultivator', label: 'Pendekar Pedang' }, { id: 'kitsune', label: 'Gadis Rubah' }, { id: 'scholar', label: 'Cendekiawan Batik' },
];

const CHAINS: Record<string, ChainSettings> = {
  skirt: { stiffness: 46, gravity: 7, drag: 0.13, wind: 1.1, radius: 0.012, limit: 0.62 }, hair: { stiffness: 40, gravity: 8, drag: 0.14, wind: 0.9, radius: 0.015, limit: 0.42 },
  drape: { stiffness: 9, gravity: 9, drag: 0.12, wind: 1.0, radius: 0.0, limit: 1.7 },
  lock: { stiffness: 60, gravity: 6, drag: 0.10, wind: 2.0, radius: 0.008, limit: 0.6 }, sleeve: { stiffness: 70, gravity: 6, drag: 0.12, wind: 1.4, radius: 0.0, limit: 0.5 }, tail: { stiffness: 52, gravity: 1.5, drag: 0.07, wind: 3.0, radius: 0.05, limit: 0.7 },
};

/** Skinned character with cross-faded clips and simulated cloth. */
export class CharacterModel {
  readonly root = new Group();
  private mixer: AnimationMixer;
  private actions = new Map<string, AnimationAction>();
  private current = '';
  private springs: SpringBones;
  private wind = new Vector3();

  private constructor(scene: Object3D, clips: readonly import('three').AnimationClip[], sword: Object3D | null) {
    this.root.add(scene);
    const bone = (n: string) => scene.getObjectByName(n);
    for (const m of meshes(scene)) this.dress(m);
    if (sword) { const s = bone('swordBack'); if (s) { for (const m of meshes(sword)) this.dress(m); s.add(sword); } }
    this.mixer = new AnimationMixer(scene);
    for (const c of clips) { const k = c.clone(); k.tracks = k.tracks.filter((t) => !SpringBones.owns(t.name.split('.')[0])); this.actions.set(c.name, this.mixer.clipAction(k)); }
    const caps: Capsule[] = [], cap = (a: string, b: string, r: number) => { const x = bone(a), y = bone(b); if (x && y) caps.push({ a: x, b: y, r }); };
    for (const s of ['L', 'R']) { cap(`thigh${s}`, `shin${s}`, 0.095); cap(`shin${s}`, `foot${s}`, 0.068); }
    cap('spine', 'neck', 0.125);
    this.springs = new SpringBones(scene, CHAINS, caps);
  }

  static async load(assets: Assets, id: CharacterId): Promise<CharacterModel> {
    const [g, s] = await Promise.all([assets.model(id), id === 'cultivator' ? assets.model('sword') : Promise.resolve(null)]);
    return new CharacterModel(g.scene, g.animations, s?.scene ?? null);
  }

  private dress(m: Mesh) {
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    const src = m.material as MeshStandardMaterial, n = src.name, hair = /hair|brow|lash/.test(n), cloth = /robe|coat|mantle|inner|batik|slacks|trousers/.test(n);
    src.envMapIntensity = 1;
    if (/hair/.test(n)) { src.alphaTest = 0.36; src.alphaToCoverage = true; src.transparent = false; }
    else if (/brow|lash/.test(n)) { src.transparent = false; src.alphaTest = 0.3; src.alphaToCoverage = true; }
    if (/blade|gem/.test(n)) { src.emissive.setRGB(0.10, 0.45, 1.0); src.emissiveIntensity = n === 'gem' ? 5 : 1.5; }
    if (/skin/.test(n)) src.roughness = 0.52;
    m.material = worldMaterial(src, { key: `ch-${n}`, translucency: cloth ? 0.18 : hair ? 0.25 : /furTail|earFur/.test(n) ? 0.5 : 0 });
  }

  play(name: string, fade = 0.22, speed = 1, once = false) {
    const a = this.actions.get(name); if (!a) return;
    a.timeScale = speed;
    if (this.current === name) return;
    const prev = this.actions.get(this.current); this.current = name;
    a.reset(); a.setLoop(once ? LoopOnce : LoopRepeat, Infinity); a.clampWhenFinished = once; a.setEffectiveWeight(1).fadeIn(fade).play(); prev?.fadeOut(fade);
  }

  update(dt: number, velocity: Vector3) {
    this.mixer.update(dt); this.root.updateMatrixWorld(true);
    const w = shared.uWind.value, t = shared.uTime.value, gust = 0.55 + 0.45 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
    this.springs.update(dt, this.wind.set(w.x * w.z * gust, 0.1 * Math.sin(t * 2.1), w.y * w.z * gust).addScaledVector(velocity, -0.12));
  }

  teleport() { this.springs.reset(); }
}
