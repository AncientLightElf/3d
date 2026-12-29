import { AdditiveBlending, AnimationMixer, Color, DoubleSide, Group, LoopOnce, LoopRepeat, ShaderMaterial, Vector3, type AnimationAction, type Object3D } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { meshes, type Assets } from '../core/Assets';
import { damp, dampAngle } from '../core/math';
import type { Pipeline } from '../rendering/Pipeline';
import { shared, WORLD_GLSL } from '../rendering/shared';
import { TRANSLUCENT_GLSL } from '../world/Water';

const SIZE = 3.6, off = new Vector3();

/** The nine-tailed ancestor: a huge spirit fox that stands before its descendant, where the player can see it, and mirrors every blow. */
export class Ancestor {
  readonly root = new Group();
  private mixer: AnimationMixer;
  private acts = new Map<string, AnimationAction>();
  private cur = '';
  private busy = 0;
  private fade = { value: 0 };
  private yaw = 0;

  private constructor(scene: Object3D, clips: readonly import('three').AnimationClip[], pipe: Pipeline) {
    this.root.add(scene); this.root.scale.setScalar(SIZE); this.root.visible = false; const body = this.material(pipe, 0xff0a24, 0xff3040, 1.25), eyes = this.material(pipe, 0xffe060, 0xffffff, 5);
    for (const m of meshes(scene)) { if (m.name === 'Body_LOD1') { m.visible = false; continue; } m.material = m.name === 'Eyes' ? eyes : body; m.frustumCulled = false; m.castShadow = false; m.renderOrder = 5; }
    this.mixer = new AnimationMixer(scene); for (const c of clips) this.acts.set(c.name, this.mixer.clipAction(c)); this.play('idle');
  }
  static async load(assets: Assets, pipe: Pipeline): Promise<Ancestor> { const g = await assets.model('fox'); return new Ancestor(clone(g.scene), g.animations, pipe); }

  private material(pipe: Pipeline, color: number, core: number, gain: number) {
    return new ShaderMaterial({
      uniforms: { ...shared, ...pipe.inputs, uFade: this.fade, uColor: { value: new Color(color) }, uCore: { value: new Color(core) }, uGain: { value: gain } }, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: `${WORLD_GLSL}
        #include <skinning_pars_vertex>
        varying vec3 vW, vN, vL; varying float vZ;
        void main() { vL = position; vec3 objectNormal = normal, transformed = position;
          #include <skinbase_vertex>
          #include <skinnormal_vertex>
          #include <skinning_vertex>
          transformed += objectNormal * (0.012 + 0.02 * sin(position.y * 16.0 - uTime * 7.0)); vec4 w = modelMatrix * vec4(transformed, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * objectNormal); vec4 m = viewMatrix * w; vZ = -m.z; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `${WORLD_GLSL}${TRANSLUCENT_GLSL} uniform float uFade, uGain; uniform vec3 uColor, uCore; varying vec3 vW, vN, vL; varying float vZ;
        void main() { vec2 uv = gl_FragCoord.xy / uRes; float gap = sceneDist(uv) - vZ; if (gap < 0.0) discard; float rim = clamp(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW))), 0.0, 1.0), n = texture2D(uNoise, vec2(vL.x + vL.z, vL.y - uTime * 0.35) * 0.9).r, flame = texture2D(uNoise, vec2(vL.z * 1.6, vL.y * 0.7 - uTime * 0.8)).g;
          float a = (0.05 + pow(rim, 2.2) * 0.85 + smoothstep(0.55, 0.85, flame) * 0.35) * (0.5 + n) * uFade * uGain * smoothstep(0.0, 0.5, gap) * smoothstep(2.2, 7.0, vZ); vec4 f = texture2D(tFog, uv); gl_FragColor = vec4(mix(uColor, uCore, pow(rim, 5.0)) * a * f.a, 1.0); }`,
    });
  }

  private play(name: string, speed = 1, once = false) { const a = this.acts.get(name); if (!a) return; a.timeScale = speed; if (this.cur === name && !once) return; const old = this.acts.get(this.cur); this.cur = name; a.reset().setLoop(once ? LoopOnce : LoopRepeat, Infinity); a.clampWhenFinished = once; a.fadeIn(0.12).play(); if (old && old !== a) old.fadeOut(0.12); }

  rise(at: Vector3, yaw: number) { this.yaw = yaw; this.root.position.copy(at); this.play('roar', 1.5, true); this.busy = 1.9; }
  strike() { if (this.busy > 0.35) return; this.play('attack', 1.9, true); this.busy = 0.66; }

  update(dt: number, on: boolean, at: Vector3, yaw: number, speed: number) {
    this.fade.value = damp(this.fade.value, on ? 1 : 0, on ? 4 : 2.4, dt); this.root.visible = this.fade.value > 0.02; if (!this.root.visible) return;
    this.busy -= dt; if (this.busy <= 0) this.play(speed > 2 ? 'gallop' : 'idle', speed > 2 ? 0.8 : 1); this.yaw = dampAngle(this.yaw, yaw, 7, dt);
    const lunge = this.cur === 'attack' ? 1.6 * Math.sin(Math.min(1, Math.max(0, 1 - this.busy / 0.66)) * Math.PI) : 0; off.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(2.7 + lunge).add(at); off.y += 0.15; this.root.position.lerp(off, 1 - Math.exp(-10 * dt)); this.root.rotation.y = this.yaw; this.mixer.update(dt);
  }
}
