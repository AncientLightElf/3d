import { AnimationMixer, Group, LoopOnce, LoopRepeat, MeshStandardMaterial, Vector3, type AnimationAction, type Mesh, type Object3D } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { meshes, type Assets } from '../core/Assets';
import { shared, worldMaterial } from '../rendering/shared';
import { character, type CharacterId } from './roster';
import { SpringBones, type Capsule, type ChainSettings } from './SpringBones';
import { Stow } from './Stow';
import { Tails } from './Tails';


export const CHAINS: Record<string, ChainSettings> = {
  skirt: { stiffness: 46, gravity: 7, drag: 0.13, wind: 1.1, radius: 0.012, limit: 0.62 }, hair: { stiffness: 40, gravity: 8, drag: 0.14, wind: 0.9, radius: 0.015, limit: 0.42 },
  drape: { stiffness: 9, gravity: 9, drag: 0.12, wind: 1.0, radius: 0.0, limit: 1.7 },
  lock: { stiffness: 60, gravity: 6, drag: 0.10, wind: 2.0, radius: 0.008, limit: 0.6 }, sleeve: { stiffness: 70, gravity: 6, drag: 0.12, wind: 1.4, radius: 0.0, limit: 0.5 }, tail: { stiffness: 52, gravity: 1.5, drag: 0.07, wind: 3.0, radius: 0.05, limit: 0.7 },
};

/** Lit material with a white hit flash and a burning dissolve, one instance per creature. */
export function creatureMaterial(src: MeshStandardMaterial, flash: { value: number }, gone: { value: number }): MeshStandardMaterial {
  return worldMaterial(src.clone(), {
    key: `creature-${src.name}`, uniforms: { uFlash: flash, uGone: gone },
    edit: (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFlash, uGone; varying vec3 vRest;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += uFlash * uFlash * vec3(1.0, 0.45, 0.32) * (0.10 + 0.8 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0));
          if (uGone > 0.0) { float gn = texture2D(uNoise, vRest.xy * 0.55).r * 0.6 + texture2D(uNoise, vRest.zy * 0.9 + vRest.x).g * 0.4 - uGone * 1.15 + 0.12; if (gn < 0.0) discard; totalEmissiveRadiance += smoothstep(0.09, 0.0, gn) * vec3(5.0, 0.9, 0.5); }`);
    },
  });
}

/** Skinned character with cross-faded clips and simulated cloth. */
export class CharacterModel {
  readonly root = new Group();
  private mixer: AnimationMixer;
  private dead = false;
  private actions = new Map<string, AnimationAction>();
  private current = '';
  private springs: SpringBones;
  private wind = new Vector3();

  readonly flash = { value: 0 };
  readonly gone = { value: 0 };
  /** Where a weapon goes when it is not in use; only on the playable copy. */
  readonly stow: Stow | null;
  readonly tails: Tails | null;
  private seat: number;

  private constructor(private scene: Object3D, clips: readonly import('three').AnimationClip[], id: CharacterId | null) {
    this.root.add(scene); scene.updateMatrixWorld(true);
    const bone = (n: string) => scene.getObjectByName(n);
    for (const m of meshes(scene)) this.dress(m);
    this.stow = id && Stow.for(id, scene); this.tails = Tails.for(scene); this.seat = bone('hips')?.getWorldPosition(new Vector3()).y ?? 0;
    this.mixer = new AnimationMixer(scene);
    for (const c of clips) { const k = c.clone(); k.tracks = k.tracks.filter((t) => !SpringBones.owns(t.name.split('.')[0])); this.actions.set(c.name, this.mixer.clipAction(k)); }
    const caps: Capsule[] = [], cap = (a: string, b: string, r: number) => { const x = bone(a), y = bone(b); if (x && y) caps.push({ a: x, b: y, r }); };
    for (const s of ['L', 'R']) { cap(`thigh${s}`, `shin${s}`, 0.095); cap(`shin${s}`, `foot${s}`, 0.068); }
    cap('spine', 'neck', 0.125);
    this.springs = new SpringBones(scene, CHAINS, caps);
  }

  /** The copy the player controls, with textures at full size. */
  static async load(assets: Assets, id: CharacterId): Promise<CharacterModel> { const g = await assets.creature(id, true), m = new CharacterModel(clone(g.scene), g.animations, id); m.root.scale.setScalar(character(id).scale ?? 1); return m; }

  /** An independent copy that can flash and dissolve. */
  static async creature(assets: Assets, name: string): Promise<CharacterModel> { const g = await assets.creature(name); return new CharacterModel(clone(g.scene), g.animations, null); }

  bone(name: string) { return this.scene.getObjectByName(name); }

  private dress(m: Mesh) {
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    const src = m.material as MeshStandardMaterial; src.envMapIntensity = 1;
    for (const t of [src.map, src.normalMap, src.roughnessMap, src.metalnessMap]) if (t) t.anisotropy = 8;
    m.material = creatureMaterial(src, this.flash, this.gone);
  }

  play(name: string, fade = 0.22, speed = 1, once = false) {
    const a = this.actions.get(name); if (!a || this.dead) return;
    a.timeScale = speed;
    if (this.current === name) return;
    const prev = this.actions.get(this.current); this.current = name;
    a.reset(); a.setLoop(once ? LoopOnce : LoopRepeat, Infinity); a.clampWhenFinished = once; a.setEffectiveWeight(1).fadeIn(fade).play(); prev?.fadeOut(fade);
  }

  /** Plays a clip from its start even when it is already running. */
  act(name: string, speed = 1, fade = 0.09, loop = false) {
    const a = this.actions.get(name); if (!a || this.dead) return;
    if (this.current === name) { a.time = 0; a.paused = false; a.timeScale = speed; a.play(); } else this.play(name, fade, speed, !loop);
  }

  /** Height of the hips at rest. */
  get hip() { return this.seat * this.root.scale.y; }
  get clip() { return this.current; }
  has(name: string) { return this.actions.has(name); }

  /** Frees what an independent copy owns; geometry and textures stay with the asset cache. */
  dispose() { this.dead = true; this.stow?.dispose(); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.scene); for (const m of meshes(this.scene)) { (m.material as MeshStandardMaterial).dispose(); (m as { skeleton?: { dispose(): void } }).skeleton?.dispose(); } }

  length(name: string) { return this.actions.get(name)?.getClip().duration ?? 0; }

  update(dt: number, velocity: Vector3) {
    if (this.dead) return;
    this.stow?.before(); this.mixer.update(dt); this.root.updateMatrixWorld(true); this.stow?.after(dt, this.current); this.tails?.update(dt, this.root, Math.hypot(velocity.x, velocity.z));
    const w = shared.uWind.value, t = shared.uTime.value, gust = 0.55 + 0.45 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
    this.springs.update(dt, this.wind.set(w.x * w.z * gust, 0.1 * Math.sin(t * 2.1), w.y * w.z * gust).addScaledVector(velocity, -0.12));
  }

  teleport() { this.springs.reset(); }
}
