import {
  BufferAttribute, BufferGeometry, Camera, DepthTexture, FloatType, HalfFloatType, LinearFilter, Mesh, NearestFilter, NoBlending, RedFormat, RGBAFormat, RawShaderMaterial, Scene, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget,
  type IUniform, type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import type { Quality } from '../core/Quality';
import { FOG_FRAGMENT } from './atmosphere';
import { shared, WORLD_GLSL } from './shared';

const VERT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const COMMON = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uProjInv; varying vec2 vUv;
vec3 viewPos(vec2 uv) { vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).r * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
`;

const AO_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec2 uTexel; uniform float uProjScale;
void main() {
  if (texture2D(tDepth, vUv).r >= 1.0) { gl_FragColor = vec4(1.0); return; }
  vec3 p = viewPos(vUv); if (-p.z > 260.0) { gl_FragColor = vec4(1.0); return; }
  vec3 dx1 = viewPos(vUv + vec2(uTexel.x, 0.0)) - p, dx2 = p - viewPos(vUv - vec2(uTexel.x, 0.0)), dy1 = viewPos(vUv + vec2(0.0, uTexel.y)) - p, dy2 = p - viewPos(vUv - vec2(0.0, uTexel.y));
  vec3 n = normalize(cross(abs(dx1.z) < abs(dx2.z) ? dx1 : dx2, abs(dy1.z) < abs(dy2.z) ? dy1 : dy2));
  float rad = 0.55 + -p.z * 0.022, r = clamp(rad * uProjScale / -p.z, 3.0, 90.0), a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283, occ = 0.0;
  for (int i = 0; i < 12; i++) {
    float t = (float(i) + 0.5) / 12.0, a = a0 + float(i) * 2.39996; vec3 q = viewPos(vUv + vec2(cos(a), sin(a)) * r * t * uTexel) - p; float d2 = dot(q, q);
    occ += max(dot(q, n) - 0.02 * rad - 0.0012 * -p.z, 0.0) / (sqrt(d2) + 1e-3) * smoothstep(rad * rad * 2.2, 0.0, d2);
  }
  gl_FragColor = vec4(clamp(1.0 - occ / 12.0 * 2.3, 0.0, 1.0));
}`;

const COMPOSITE_FRAGMENT = /* glsl */ `
${COMMON}
uniform sampler2D tColor, tFog, tAo; uniform vec2 uHalf;
float lin(vec2 uv) { return -viewPos(uv).z; }
void main() {
  float z = lin(vUv); vec4 fog = vec4(0.0); float ao = 0.0, w = 0.0; vec2 base = (floor(vUv / uHalf - 0.5) + 0.5) * uHalf;
  for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) {
    vec2 q = base + vec2(float(i), float(j)) * uHalf; float k = 1.0 / (0.015 + abs(lin(q) - z) / z) + 1e-4; fog += texture2D(tFog, q) * k; ao += texture2D(tAo, q).r * k; w += k;
  }
  fog /= w; ao /= w; vec3 c = min(texture2D(tColor, vUv).rgb, vec3(60.0));
  gl_FragColor = vec4(c * mix(1.0, ao, 0.72) * fog.a + fog.rgb, 1.0);
}`;

const DOWN_FRAGMENT = /* glsl */ `
uniform sampler2D tColor; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
vec3 s(float x, float y) { vec3 c = min(texture2D(tColor, vUv + vec2(x, y) * uTexel).rgb, vec3(24.0)); if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.85, 2.4, l); } return c; }
void main() { vec3 c = s(0.0, 0.0) * 0.25 + (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.125 + (s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, 2.0) + s(0.0, -2.0)) * 0.0625; gl_FragColor = vec4(c, 1.0); }`;

const UP_FRAGMENT = /* glsl */ `
uniform sampler2D tColor, tPrev; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) c += texture2D(tPrev, vUv + vec2(float(i), float(j)) * uTexel).rgb * (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0) / 16.0;
  gl_FragColor = vec4(texture2D(tColor, vUv).rgb + c * 0.92, 1.0);
}`;

const FINAL_FRAGMENT = /* glsl */ `
uniform sampler2D tColor, tBloom; uniform vec2 uTexel; uniform float uExposure, uTime, uUnder; varying vec2 vUv;
vec3 aces(vec3 v) {
  v = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v;
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0);
}
vec3 tone(vec2 uv) { return texture2D(tColor, uv).rgb; }
void main() {
  vec3 c = tone(vUv), b = tone(vUv + vec2(uTexel.x, 0.0)) + tone(vUv - vec2(uTexel.x, 0.0)) + tone(vUv + vec2(0.0, uTexel.y)) + tone(vUv - vec2(0.0, uTexel.y));
  vec3 sharp = c + (c - b * 0.25) * 0.22; c = clamp(sharp, c * 0.6, c * 1.5);
  c += texture2D(tBloom, vUv).rgb * 0.050; c *= uExposure;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.13); c *= mix(vec3(0.955, 0.995, 1.055), vec3(1.035, 1.005, 0.955), smoothstep(0.05, 0.75, l));
  c = mix(c, c * vec3(0.25, 0.62, 0.72) + vec3(0.0, 0.02, 0.03), uUnder);
  c = aces(c); vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.42;
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 180.0;
  gl_FragColor = vec4(c, 1.0);
}`;

/**
 * Frame graph: opaque (MSAA HDR + depth) → AO and volumetric fog at half resolution → composite → translucent
 * pass (water, falls, particles; reads resolved colour/depth) → bloom → tone mapping.
 */
export class Pipeline {
  /** Resolved opaque inputs for translucent shaders. */
  readonly inputs = { tScene: { value: null as unknown }, tDepth: { value: null as unknown }, tFog: { value: null as unknown }, uRes: { value: new Vector2(1, 1) }, uProjInv: { value: null as unknown }, uProj: { value: null as unknown } };
  exposure = 1;
  underwater = 0;
  private opaque!: WebGLRenderTarget;
  private lit!: WebGLRenderTarget;
  private fog!: WebGLRenderTarget;
  private ao!: WebGLRenderTarget;
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private tri: Mesh;
  private triScene = new Scene();
  private cam = new Camera();
  private size = new Vector2();
  private mats: Record<'fog' | 'ao' | 'composite' | 'down' | 'up' | 'final', ShaderMaterial>;

  constructor(private gl: WebGLRenderer, private camera: PerspectiveCamera, private quality: Quality) {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.tri = new Mesh(g); this.tri.frustumCulled = false; this.triScene.add(this.tri); this.triScene.matrixWorldAutoUpdate = false;
    const mk = (fragmentShader: string, uniforms: Record<string, IUniform>, defines = {}) => new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: NoBlending });
    const pi = this.inputs.uProjInv, d = this.inputs.tDepth;
    pi.value = camera.projectionMatrixInverse; this.inputs.uProj.value = camera.projectionMatrix;
    this.mats = {
      fog: mk(WORLD_GLSL + FOG_FRAGMENT, { ...shared, tDepth: d, uProjInv: pi, uCamWorld: { value: camera.matrixWorld }, uCam: { value: camera.position }, uNearFar: { value: new Vector2() } }, { STEPS: quality.volumetricSteps }),
      ao: mk(AO_FRAGMENT, { tDepth: d, uProjInv: pi, uTexel: { value: new Vector2() }, uProjScale: { value: 1 } }),
      composite: mk(COMPOSITE_FRAGMENT, { tDepth: d, uProjInv: pi, tColor: this.inputs.tScene, tFog: this.inputs.tFog, tAo: { value: null }, uHalf: { value: new Vector2() } }),
      down: mk(DOWN_FRAGMENT, { tColor: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } }),
      up: mk(UP_FRAGMENT, { tColor: { value: null }, tPrev: { value: null }, uTexel: { value: new Vector2() } }),
      final: mk(FINAL_FRAGMENT, { tColor: { value: null }, tBloom: { value: null }, uTexel: { value: new Vector2() }, uExposure: { value: 1 }, uTime: shared.uTime, uUnder: { value: 0 } }),
    };
  }

  setQuality(q: Quality) { this.quality = q; this.mats.fog.defines = { STEPS: q.volumetricSteps }; this.mats.fog.needsUpdate = true; this.size.set(0, 0); }

  resize(w: number, h: number) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h); this.dispose();
    const depth = new DepthTexture(w, h, FloatType); depth.minFilter = depth.magFilter = NearestFilter;
    this.opaque = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, samples: this.quality.msaa, depthTexture: depth, minFilter: LinearFilter, magFilter: LinearFilter });
    this.lit = new WebGLRenderTarget(w, h, { type: HalfFloatType, depthBuffer: false });
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.fog = new WebGLRenderTarget(hw, hh, { type: HalfFloatType, depthBuffer: false });
    this.ao = new WebGLRenderTarget(hw, hh, { type: UnsignedByteType, format: RedFormat, depthBuffer: false });
    for (let i = 0, a = hw, b = hh; i < 6 && Math.min(a, b) > 6; i++, a = a >> 1, b = b >> 1) {
      this.down.push(new WebGLRenderTarget(a, b, { type: HalfFloatType, depthBuffer: false })); this.up.push(new WebGLRenderTarget(a, b, { type: HalfFloatType, depthBuffer: false }));
    }
    this.inputs.tScene.value = this.opaque.texture; this.inputs.tDepth.value = depth; this.inputs.tFog.value = this.fog.texture; this.inputs.uRes.value.set(w, h);
    this.mats.composite.uniforms.tAo.value = this.ao.texture; this.mats.composite.uniforms.uHalf.value.set(1 / hw, 1 / hh);
    this.mats.ao.uniforms.uTexel.value.set(1 / w, 1 / h); this.mats.final.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  render(world: Scene, translucent: Scene) {
    const { gl, mats, camera } = this;
    gl.setRenderTarget(this.opaque); gl.clear(); gl.render(world, camera);
    this.pass(mats.fog, this.fog);
    if (this.quality.ambientOcclusion) { mats.ao.uniforms.uProjScale.value = this.size.y * 0.5 * camera.projectionMatrix.elements[5]; this.pass(mats.ao, this.ao); }
    else { gl.setRenderTarget(this.ao); gl.setClearColor(0xffffff, 1); gl.clear(); gl.setClearColor(0, 1); }
    this.pass(mats.composite, this.lit);
    gl.setRenderTarget(this.lit); gl.render(translucent, camera);
    let src: WebGLRenderTarget = this.lit;
    this.down.forEach((rt, i) => { const u = mats.down.uniforms; u.tColor.value = src.texture; u.uTexel.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i === 0 ? 1 : 0; this.pass(mats.down, rt); src = rt; });
    for (let i = this.down.length - 2; i >= 0; i--) { const u = mats.up.uniforms; u.tColor.value = this.down[i].texture; u.tPrev.value = src.texture; u.uTexel.value.set(1 / src.width, 1 / src.height); this.pass(mats.up, this.up[i]); src = this.up[i]; }
    const f = mats.final.uniforms; f.tColor.value = this.lit.texture; f.tBloom.value = src.texture; f.uExposure.value = this.exposure; f.uUnder.value = this.underwater;
    this.pass(mats.final, null);
  }

  private pass(m: ShaderMaterial | RawShaderMaterial, rt: WebGLRenderTarget | null) { this.tri.material = m; this.gl.setRenderTarget(rt); this.gl.render(this.triScene, this.cam); }

  private dispose() {
    for (const r of [this.opaque, this.lit, this.fog, this.ao, ...this.down, ...this.up]) r?.dispose();
    this.opaque?.depthTexture?.dispose(); this.down = []; this.up = [];
  }
}
