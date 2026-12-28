import { AnimationMixer, Group, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3, type AnimationAction, type Object3D } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { meshes, type Assets } from '../core/Assets';
import { damp, dampAngle, rng } from '../core/math';
import { worldMaterial } from '../rendering/shared';
import type { WorldData } from './WorldData';

type Species = 'tiger' | 'wolf' | 'deer' | 'fox';
interface Traits { walk: number; run: number; fur: number; shy: number; idle: string[] }
const TRAITS: Record<Species, Traits> = {
  tiger: { walk: 1.15, run: 9, fur: 0.030, shy: 0, idle: ['idle', 'idle', 'roar'] }, wolf: { walk: 1.3, run: 8.5, fur: 0.050, shy: 7, idle: ['idle', 'eat', 'idle', 'roar'] },
  deer: { walk: 1.1, run: 10.5, fur: 0.014, shy: 16, idle: ['eat', 'eat', 'idle', 'idle2'] }, fox: { walk: 1.0, run: 7.5, fur: 0.036, shy: 9, idle: ['idle', 'eat', 'idle'] },
};
const up = new Vector3(0, 1, 0), n = new Vector3(), tilt = new Quaternion(), turn = new Quaternion();

class Animal {
  readonly root = new Group();
  private mixer: AnimationMixer;
  private act = new Map<string, AnimationAction>();
  private cur = '';
  private state: 'idle' | 'walk' | 'flee' = 'idle';
  private timer: number;
  private goal = new Vector3();
  private yaw: number;
  private speed = 0;
  private shells: Object3D[] = [];
  private acc = 0;

  constructor(src: Object3D, clips: readonly import('three').AnimationClip[], private t: Traits, private home: Vector3, private range: number, private data: WorldData, private r: () => number, shells: number, furry: Map<string, MeshStandardMaterial[]>, scale: number) {
    const o = clone(src); this.root.add(o); this.root.position.copy(home); this.root.scale.setScalar(scale); this.yaw = r() * 6.28; this.timer = 1 + r() * 6;
    for (const m of meshes(o)) {
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      if (m.name === 'Body_LOD1') { m.visible = false; continue; }
      const mats = furry.get((m.material as MeshStandardMaterial).name);
      if (mats && m instanceof SkinnedMesh) for (let i = 0; i < Math.min(shells, mats.length); i++) { const s = new SkinnedMesh(m.geometry, mats[i]); s.bind(m.skeleton, m.bindMatrix); s.frustumCulled = false; s.receiveShadow = true; m.parent!.add(s); s.position.copy(m.position); s.quaternion.copy(m.quaternion); s.scale.copy(m.scale); this.shells.push(s); }
    }
    this.mixer = new AnimationMixer(o); for (const c of clips) this.act.set(c.name, this.mixer.clipAction(c));
    this.play('idle');
  }

  private play(name: string, speed = 1) {
    const a = this.act.get(name) ?? this.act.get('idle')!; a.timeScale = speed; if (this.cur === name) return;
    this.act.get(this.cur)?.fadeOut(0.35); this.cur = name; a.reset().fadeIn(0.35).play();
  }

  private walkable(x: number, z: number) { return this.data.normal(x, z, 3)[1] > 0.74 && this.data.height(x, z) > this.data.waterLevel(x, z) + 0.4; }

  private roam(from: Vector3 | null) {
    for (let i = 0; i < 8; i++) {
      const a = from ? Math.atan2(this.root.position.x - from.x, this.root.position.z - from.z) + (this.r() - 0.5) * 1.6 : this.r() * 6.28, d = from ? 22 + this.r() * 14 : 4 + this.r() * this.range, o = from ? this.root.position : this.home, x = o.x + Math.sin(a) * d, z = o.z + Math.cos(a) * d;
      if (this.walkable(x, z)) { this.goal.set(x, 0, z); return true; }
    }
    return false;
  }

  update(dt: number, player: Vector3) {
    const p = this.root.position, dp = Math.hypot(player.x - p.x, player.z - p.z); this.root.visible = dp < 420; if (!this.root.visible) return;
    this.acc += dt; if (dp > 90 && this.acc < 0.066) return; dt = Math.min(this.acc, 0.1); this.acc = 0;
    for (const s of this.shells) s.visible = dp < 34;
    this.timer -= dt;
    if (this.t.shy && dp < this.t.shy && this.state !== 'flee' && this.roam(player)) { this.state = 'flee'; this.timer = 7; }
    if (this.state === 'idle') { this.speed = damp(this.speed, 0, 6, dt); if (this.timer < 0) { if (this.roam(null)) this.state = 'walk'; this.timer = 22; } }
    else {
      const want = this.state === 'flee' ? this.t.run : this.t.walk, dx = this.goal.x - p.x, dz = this.goal.z - p.z, d = Math.hypot(dx, dz);
      this.speed = damp(this.speed, want, 3, dt); this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), this.state === 'flee' ? 5 : 2.2, dt);
      const x = p.x + Math.sin(this.yaw) * this.speed * dt, z = p.z + Math.cos(this.yaw) * this.speed * dt, ok = this.walkable(x, z); if (ok) { p.x = x; p.z = z; }
      this.play(this.state === 'flee' ? 'gallop' : 'walk', this.state === 'flee' ? this.speed / 8 : this.speed / this.t.walk);
      if (d < 1.2 || this.timer < 0 || !ok) { this.state = 'idle'; this.timer = 5 + this.r() * 9; this.play(this.t.idle[Math.floor(this.r() * this.t.idle.length)]); }
    }
    p.y = this.data.height(p.x, p.z); n.set(...this.data.normal(p.x, p.z, 1.2)); tilt.setFromUnitVectors(up, n).slerp(new Quaternion(), 0.25).multiply(turn.setFromAxisAngle(up, this.yaw)); this.root.quaternion.slerp(tilt, 1 - Math.exp(-9 * dt));
    this.mixer.update(dt);
  }
}

/** Ambient animals: they idle, graze, roam their territory and bolt when approached. No combat in this phase. */
export class Wildlife {
  readonly group = new Group();
  private animals: Animal[] = [];

  static async load(assets: Assets, data: WorldData, shells: number): Promise<Wildlife> {
    const w = new Wildlife(), kinds: Species[] = ['tiger', 'wolf', 'deer', 'fox'], models = await Promise.all(kinds.map((k) => assets.model(k))), r = rng(55), lm = data.meta.landmarks;
    kinds.forEach((k, i) => {
      const g = models[i], furry = new Map<string, MeshStandardMaterial[]>();
      for (const m of meshes(g.scene)) {
        const src = m.material as MeshStandardMaterial, fur = /^fur/.test(src.name), tail = src.name === 'furTail'; src.vertexColors = false; if (fur) src.roughness = 0.92; if (src.name === 'beastEye') src.roughness = 0.12;
        m.material = worldMaterial(src, { key: `beast-${fur}`, translucency: tail ? 0.5 : 0 });
        if (fur && !tail && shells > 0) furry.set(src.name, Array.from({ length: shells }, (_, s) => furShell(src, (s + 1) / shells, TRAITS[k].fur)));
      }
      const spots: [number, number, number, number][] = k === 'tiger' ? [[lm.tigerRidge[0], lm.tigerRidge[2], 12, 1.12]] : k === 'fox' ? [[lm.spawn[0] + 24, lm.spawn[2] + 4, 9, 1], [lm.spiritSpring[0], lm.spiritSpring[2], 18, 1]]
        : k === 'wolf' ? [0, 1, 2, 3].map((q) => [lm.wolfDen[0] + q * 5 - 8, lm.wolfDen[2] + (q % 2) * 6, 26, 0.95 + r() * 0.15]) : [0, 1, 2, 3, 4, 5].map((q) => [lm.spawn[0] - 34 + (q % 3) * 6, lm.spawn[2] + 26 + q * 4, 24, 0.86 + r() * 0.22]);
      for (const [x, z, range, s] of spots) { const a = new Animal(g.scene, g.animations, TRAITS[k], new Vector3(x, data.height(x, z), z), range, data, r, shells, furry, s); w.animals.push(a); w.group.add(a.root); }
    });
    return w;
  }

  update(dt: number, player: Vector3) { for (const a of this.animals) a.update(dt, player); }
}

/** One layer of shell fur; vertex colour r carries fur length. */
function furShell(base: MeshStandardMaterial, h: number, length: number): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: base.map, roughness: 0.95, vertexColors: true });
  return worldMaterial(m, {
    key: 'fur', translucency: 0.5, uniforms: { uShell: { value: h }, uFur: { value: length } },
    edit: (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uShell, uFur; varying vec3 vRest; varying float vLen;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vRest = position; vLen = color.r; transformed += normal * uFur * uShell * color.r + vec3(0.0, -0.28, -0.42) * uFur * color.r * uShell * uShell;');
      s.fragmentShader = s.fragmentShader.replace('vec3 jadeSun = vec3(0.0);', 'vec3 jadeSun = vec3(0.0); uniform float uShell; varying vec3 vRest; varying float vLen; float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }')
        .replace('#include <color_fragment>', 'vec3 fp = vRest * vec3(330.0, 330.0, 210.0); float fr = h31(floor(fp)); vec3 fc = fract(fp) - 0.5; if (vLen < 0.04 || fr < uShell * 0.92 + dot(fc, fc) * uShell * 0.8) discard; diffuseColor.rgb *= mix(0.55, 1.14, uShell) * (0.85 + 0.3 * fr);');
    },
  });
}
