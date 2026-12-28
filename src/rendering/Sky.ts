import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import type { Quality } from '../core/Quality';
import { lerp, smoothstep } from '../core/math';
import { SKY_FRAGMENT, SKY_GLSL } from './atmosphere';
import { shared, WORLD_GLSL } from './shared';

const VERT = 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }';
const mix = (out: Color, stops: [number, number, number, number][], e: number) => {
  let i = 0; while (i < stops.length - 2 && e > stops[i + 1][0]) i++;
  const a = stops[i], b = stops[i + 1], t = smoothstep(a[0], b[0], e);
  return out.setRGB(lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t));
};
// sun elevation (sine) → linear HDR colours
const SUN: [number, number, number, number][] = [[-0.12, 0.05, 0.07, 0.13], [-0.02, 0.10, 0.09, 0.12], [0.05, 2.1, 0.86, 0.36], [0.22, 4.6, 3.2, 1.95], [0.5, 5.9, 5.1, 4.1], [1, 6.0, 5.5, 4.75]];
const ZENITH: [number, number, number, number][] = [[-0.2, 0.006, 0.012, 0.032], [-0.02, 0.05, 0.08, 0.17], [0.1, 0.17, 0.29, 0.52], [0.4, 0.15, 0.38, 0.86], [1, 0.13, 0.36, 0.88]];
const HORIZON: [number, number, number, number][] = [[-0.2, 0.014, 0.022, 0.045], [-0.02, 0.24, 0.17, 0.18], [0.08, 0.82, 0.56, 0.42], [0.25, 0.80, 0.80, 0.82], [0.5, 0.70, 0.90, 1.10], [1, 0.68, 0.90, 1.14]];

/** Time of day: sun/moon light with cascaded shadows, sky dome and image-based lighting regenerated as the sun moves. */
export class Sky {
  readonly dome: Mesh;
  readonly sun = new SunLight(0xffffff, 1);
  /** Hours, 0–24. */
  time = 9.1;
  /** Game hours per real minute. */
  speed = 0.12;
  readonly dir = new Vector3();
  private envScene = new Scene();
  private pmrem: PMREMGenerator;
  private env: WebGLRenderTarget | null = null;
  private envDir = new Vector3(0, -2, 0);
  private envHell = 0;
  private tint = new Color();

  constructor(gl: WebGLRenderer, q: Quality) {
    const mk = (defines: Record<string, string>) => new ShaderMaterial({ uniforms: shared, vertexShader: VERT, fragmentShader: WORLD_GLSL + SKY_GLSL + SKY_FRAGMENT, side: BackSide, depthWrite: false, defines });
    this.dome = new Mesh(new SphereGeometry(1, 48, 24), mk({})); this.dome.frustumCulled = false; this.dome.renderOrder = 1000;
    const e = new Mesh(new SphereGeometry(1, 48, 24), mk({ ENV: '' })); e.frustumCulled = false; this.envScene.add(e);
    this.pmrem = new PMREMGenerator(gl);
    this.sun.castShadow = true; this.setQuality(q);
    this.update(0);
  }

  setQuality(q: Quality) {
    const s = this.sun.shadow; s.mapSize.set(q.shadowMap, q.shadowMap); s.camera.far = q.shadowDistance; s.camera.near = 1; s.bias = -0.00025; s.normalBias = 0.05; s.radius = 1.6; s.map?.dispose(); s.map = null as never;
  }

  update(dt: number) {
    this.time = (this.time + (dt / 60) * this.speed + 24) % 24;
    const a = ((this.time - 6) / 12) * Math.PI, day = this.time > 5.6 && this.time < 18.4;
    this.dir.set(Math.cos(a) * 0.82, Math.sin(a) * 0.86, 0.50 - 0.18 * Math.sin(a)).normalize();
    const e = this.dir.y;
    mix(shared.uSunColor.value, SUN, e); mix(shared.uSkyColor.value, ZENITH, e); mix(shared.uHorizonColor.value, HORIZON, e);
    shared.uNight.value = smoothstep(0.06, -0.12, e);
    const h = shared.uHell.value; if (h > 0) { shared.uSunColor.value.lerp(this.tint.setRGB(2.1, 0.62, 0.26), h * 0.92); shared.uSkyColor.value.lerp(this.tint.setRGB(0.085, 0.014, 0.012), h); shared.uHorizonColor.value.lerp(this.tint.setRGB(0.62, 0.12, 0.035), h); shared.uNight.value *= 1 - h * 0.8; }
    if (!day) { const m = ((this.time + 12) % 24 - 6) / 12 * Math.PI; this.dir.set(Math.cos(m) * 0.7, Math.max(Math.sin(m), 0.12) * 0.8, 0.45).normalize(); }
    shared.uSunDir.value.copy(this.dir);
    this.sun.position.copy(this.dir); this.sun.color.copy(shared.uSunColor.value); this.sun.intensity = 1.0;
  }

  /** Exposure that keeps night readable without flattening day contrast. */
  get exposure() { return lerp(1.0, 3.4, shared.uNight.value); }

  environment(): Texture | null {
    if (this.envDir.distanceToSquared(this.dir) > 0.0012 || Math.abs(this.envHell - shared.uHell.value) > 0.08) {
      this.envDir.copy(this.dir); this.envHell = shared.uHell.value;
      const next = this.pmrem.fromScene(this.envScene, 0, 0.1, 10);
      this.env?.dispose(); this.env = next;
    }
    return this.env?.texture ?? null;
  }
}
