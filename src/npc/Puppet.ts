import { Euler, Group, Matrix4, Quaternion, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { meshes, type Assets } from '../core/Assets';
import { CHAINS, creatureMaterial } from '../player/CharacterModel';
import { SpringBones } from '../player/SpringBones';
import { shared } from '../rendering/shared';

interface Joint { bone: Object3D; rest: Quaternion; frame: Quaternion; inverse: Quaternion }
const e = new Euler(), q = new Quaternion(), wind = new Vector3();

/** A rigged model without clips: bones are posed by code as rotations in the model's own axes. */
export class Puppet {
  readonly root = new Group();
  readonly flash = { value: 0 };
  readonly gone = { value: 0 };
  private joints = new Map<string, Joint>();
  private springs: SpringBones;

  private constructor(scene: Object3D, chains: string[]) {
    this.root.add(scene); scene.updateMatrixWorld(true);
    for (const m of meshes(scene)) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; const s = m.material as MeshStandardMaterial; for (const t of [s.map, s.normalMap, s.roughnessMap]) if (t) t.anisotropy = 8; m.material = creatureMaterial(s, this.flash, this.gone); }
    const m4 = new Matrix4(), a = new Vector3(), b = new Vector3();
    scene.traverse((o) => { if (!(o as { isBone?: boolean }).isBone || !o.parent) return; const frame = new Quaternion(); m4.copy(o.parent.matrixWorld).decompose(a, frame, b); this.joints.set(o.name, { bone: o, rest: o.quaternion.clone(), frame, inverse: frame.clone().invert() }); });
    this.springs = new SpringBones(scene, Object.fromEntries(Object.entries(CHAINS).filter(([k]) => chains.includes(k))), []);
  }

  static async load(assets: Assets, name: string, chains: string[]): Promise<Puppet> { return new Puppet(clone((await assets.creature(name)).scene), chains); }

  /** Rotates a bone from its rest pose; angles are around the model's x (right), y (up) and z (forward) axes. */
  pose(name: string, x: number, y: number, z: number) {
    const j = this.joints.get(name); if (!j) return;
    j.bone.quaternion.copy(j.inverse).multiply(q.setFromEuler(e.set(x, y, z, 'YXZ'))).multiply(j.frame).multiply(j.rest);
  }

  bone(name: string) { return this.joints.get(name)?.bone; }

  update(dt: number, velocity: Vector3) {
    this.root.updateMatrixWorld(true); const w = shared.uWind.value, t = shared.uTime.value;
    this.springs.update(dt, wind.set(w.x * w.z * (0.6 + 0.4 * Math.sin(t * 0.9)), 0.3 * Math.sin(t * 1.7), w.y * w.z).addScaledVector(velocity, -0.1));
  }
  teleport() { this.springs.reset(); }
  dispose() { for (const m of meshes(this.root)) { (m.material as MeshStandardMaterial).dispose(); (m as { skeleton?: { dispose(): void } }).skeleton?.dispose(); } }
}
