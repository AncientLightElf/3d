import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, IcosahedronGeometry, SphereGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3,
  type ColorRepresentation, type IUniform,
} from 'three';
import type { Pipeline } from '../rendering/Pipeline';
import { shared, WORLD_GLSL } from '../rendering/shared';
import { TRANSLUCENT_GLSL } from '../world/Water';
import { arcShape, arrowShape, axeShape, crystalShape, lotusShape, pickShape, rodShape, swordShape } from './shapes';

export type Kind = 'circle' | 'ring' | 'slash' | 'glow' | 'pillar' | 'orb' | 'blast' | 'bolt' | 'sword' | 'arrow' | 'lotus' | 'crystal' | 'pick' | 'axe' | 'rod' | 'tail' | 'aura' | 'shield';
export interface Fx { mesh: Mesh; draped?: Vector3; age: number; life: number; /** Freezes the animation phase, for lasting effects. */ hold?: number; u: { uAge: IUniform<number>; uPower: IUniform<number>; uA: IUniform<Vector3>; uB: IUniform<Vector3>; uC: IUniform<Vector3> }; tick?: (fx: Fx, dt: number) => void; done?: () => void }
export interface FxOptions { at?: Vector3; scale?: number | [number, number, number]; life?: number; color?: ColorRepresentation; core?: ColorRepresentation; power?: number; tick?: Fx['tick']; from?: Vector3; to?: Vector3; via?: Vector3 }
export interface BurstOptions { color?: ColorRepresentation; speed?: number; life?: number; size?: number; gravity?: number; radius?: number; dir?: Vector3; spread?: number; up?: number }

const HEAD = 'uniform float uAge, uPower, uSeed; uniform vec3 uColor, uCore, uA, uB, uC; varying vec2 vUv; varying vec3 vW, vN, vL, vK; varying float vZ;';
const VERT = (body = '') => `${WORLD_GLSL}${HEAD}
attribute vec3 color;
void main() { vUv = uv; vL = position; vK = color; vec3 p = position, n = normal; ${body}
  vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * n); vec4 m = viewMatrix * w; vZ = -m.z; gl_Position = projectionMatrix * m; }`;
const BILLBOARD = `${WORLD_GLSL}${HEAD} void main() { vUv = uv; vL = position; vK = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); vec4 w = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0); vW = w.xyz; vec4 m = viewMatrix * w; m.xy += position.xy * length(modelMatrix[0].xyz); vZ = -m.z; gl_Position = projectionMatrix * m; }`;
const RIBBON = `${WORLD_GLSL}${HEAD}
float h(float n) { return fract(sin(n) * 43758.5453); }
vec3 knot(float i, float k) { return vec3(h(i * 17.1 + k), h(i * 31.7 + k), h(i * 53.3 + k)) - 0.5; }
void main() { vUv = uv; vL = position; vK = vec3(0.0); float L = length(uB - uA), k = uSeed + floor(uTime * 22.0) * 3.7, a = uv.x * 12.0, i = floor(a), b = uv.x * 40.0, j = floor(b);
  float pin = sin(3.14159 * clamp(uv.x, 0.0, 1.0)); vec3 o = mix(knot(i, k), knot(i + 1.0, k), fract(a)) * L * 0.20 + mix(knot(j, k + 9.0), knot(j + 1.0, k + 9.0), fract(b)) * L * 0.055;
  vec3 c = mix(uA, uB, uv.x) + o * pin, side = normalize(cross(uB - uA, cameraPosition - c)); c += side * (uv.y - 0.5) * uPower; vW = c; vN = vec3(0.0, 1.0, 0.0); vec4 m = viewMatrix * vec4(c, 1.0); vZ = -m.z; gl_Position = projectionMatrix * m; }`;

/** A plump tube along the curve uA, uC, uB; the mesh scale is its thickness. */
const TAIL = `${WORLD_GLSL}${HEAD}
void main() { float t = position.y + 0.5; vUv = vec2(uv.x, t); vL = position; vK = vec3(0.0); vec3 c = mix(mix(uA, uC, t), mix(uC, uB, t), t), d = normalize(mix(uC - uA, uB - uC, t) + 1e-4), s = normalize(cross(d, abs(d.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), r = cross(s, d);
  float wide = modelMatrix[0][0], w = wide * (0.16 * (1.0 - t) + smoothstep(0.0, 0.5, t) * sqrt(max(1.0 - pow(t, 3.5), 0.0))) * (1.0 + 0.12 * sin(t * 22.0 - uTime * 11.0 + uSeed)); vec3 o = s * position.x + r * position.z;
  c += (s * sin(t * 6.0 - uTime * 6.0 + uSeed) + r * cos(t * 5.0 - uTime * 5.0 + uSeed * 2.0)) * wide * 0.35 * t; vW = c + o * w; vN = o; vec4 m = viewMatrix * vec4(vW, 1.0); vZ = -m.z; gl_Position = projectionMatrix * m; }`;

const FRAG = (body: string, soft = '0.6') => `${WORLD_GLSL}${TRANSLUCENT_GLSL}${HEAD}
float n2(vec2 p) { return texture2D(uNoise, p).r; }
void main() { vec2 scr = gl_FragCoord.xy / uRes; float gap = sceneDist(scr) - vZ; if (gap < 0.0) discard; float a = 0.0; vec3 c = uColor; vec3 view = normalize(cameraPosition - vW); float rim = clamp(1.0 - abs(dot(normalize(vN), view)), 0.0, 1.0);
  ${body}
  a *= smoothstep(0.0, ${soft}, gap) * smoothstep(0.15, 0.7, vZ); vec4 f = texture2D(tFog, scr); gl_FragColor = vec4(c * a * f.a, 1.0); }`;

const SHADERS: Record<Kind, { vert: string; frag: string }> = {
  circle: { vert: VERT(), frag: FRAG(`
    vec2 q = (vUv - 0.5) * 2.0; float r = length(q), th = atan(q.y, q.x), s = uTime * 0.5, grow = smoothstep(0.0, 0.22, uAge), fade = smoothstep(1.0, 0.72, uAge);
    #define LINE(d, w) smoothstep(w, w * 0.25, abs(d))
    float v = LINE(r - 0.96, 0.016) + LINE(r - 0.88, 0.008) + LINE(r - 0.60, 0.010) + LINE(r - 0.30, 0.010);
    for (int i = 0; i < 2; i++) { float k = i == 0 ? 1.0 : -1.0, t = th + s * k, seg = 6.28318 / (i == 0 ? 3.0 : 4.0), m = mod(t, seg) - seg * 0.5; v += LINE(r * cos(m) - (i == 0 ? 0.44 : 0.62), 0.010) * step(r, 0.88) * step(0.30, r); }
    float t1 = (th - s * 0.7) / 6.28318 * 36.0, id = floor(t1), f1 = fract(t1) - 0.5, band = step(abs(r - 0.92), 0.0) ; vec2 g = vec2(f1 * 0.16, r - 0.74); float gl = step(abs(g.y), 0.055) * step(abs(g.x), 0.05);
    float pat = step(0.45, fract(sin(floor(g.x * 60.0) * 3.1 + floor(g.y * 60.0) * 7.7 + id * 13.7) * 437.5)); v += gl * pat * 0.75;
    v += step(0.90, r) * step(r, 0.945) * step(0.5, fract((th + s) * 11.46)) * 0.5 + smoothstep(1.0, 0.0, r) * 0.12;
    a = v * step(r, 1.0) * smoothstep(grow * 1.2 + 0.02, grow * 1.2 - 0.1, r) * fade * uPower; c = mix(uColor, uCore, clamp(v - 0.6, 0.0, 1.0));`, '0.02') },
  ring: { vert: VERT(), frag: FRAG(`
    vec2 q = (vUv - 0.5) * 2.0; float r = length(q), e = 1.0 - pow(1.0 - uAge, 2.6), n = n2(vec2(atan(q.y, q.x) * 0.32, uAge * 0.4 + uSeed));
    float d = r - e * 0.94; a = (exp(-d * d * 900.0) * 1.6 + smoothstep(-0.42, 0.0, d) * step(d, 0.0) * (0.15 + n * 0.7)) * pow(1.0 - uAge, 1.5) * uPower; c = mix(uColor, uCore, exp(-d * d * 1500.0));`, '0.35') },
  slash: { vert: VERT(), frag: FRAG(`
    float head = smoothstep(0.0, 0.45, uAge) * 1.25, tail = smoothstep(0.22, 1.0, uAge) * 1.2, x = vUv.x, m = smoothstep(head, head - 0.12, x) * smoothstep(tail - 0.35, tail + 0.12, x), n = n2(vec2(x * 0.55 - uTime * 0.6, vUv.y * 0.25 + uSeed));
    float edge = pow(vUv.y, 7.0), body = pow(vUv.y, 2.0) * (0.25 + n * 0.9); a = m * (edge * 2.4 + body) * uPower; c = mix(uColor, uCore, edge);`, '0.15') },
  glow: { vert: BILLBOARD, frag: FRAG(`
    float r = length(vUv - 0.5) * 2.0; a = (pow(max(1.0 - r, 0.0), 3.0) + exp(-r * r * 36.0) * 1.4) * uPower * smoothstep(1.0, 0.6, uAge) * smoothstep(0.0, 0.08, uAge); c = mix(uColor, uCore, exp(-r * r * 22.0));`) },
  pillar: { vert: VERT(), frag: FRAG(`
    float y = vL.y + 0.5, th = atan(vL.x, vL.z) / 6.28318, n = n2(vec2(th * 2.0 + uSeed, y * 0.5 - uTime * 1.1)) * 0.65 + n2(vec2(th * 5.0, y * 1.6 - uTime * 2.3)) * 0.35;
    a = pow(1.0 - rim, 1.5) * smoothstep(0.30, 0.75, n + 0.25) * smoothstep(1.0, 0.35, y) * smoothstep(0.0, 0.1, uAge) * smoothstep(1.0, 0.55, uAge) * uPower * 0.34; c = mix(uColor, uCore, pow(n, 3.0) * 0.8);`, '1.2') },
  orb: { vert: VERT('float w0 = texture2D(uNoise, p.xy * 0.35 + uTime * 0.7 + uSeed).r + texture2D(uNoise, p.zy * 0.4 - uTime * 0.6).g - 1.0; p += n * w0 * 0.30;'), frag: FRAG(`
    float n = n2(vL.xy * 0.4 + uTime * 0.5 + uSeed) * n2(vL.zy * 0.5 - uTime * 0.4) * 2.0; a = (pow(1.0 - rim, 1.6) * 1.2 + n * 0.8 + pow(rim, 3.0) * 0.5) * uPower * smoothstep(1.0, 0.85, uAge); c = mix(uColor, uCore, pow(1.0 - rim, 2.0));`, '0.4') },
  blast: { vert: VERT('float w0 = texture2D(uNoise, p.xy * 0.30 + uSeed).r + texture2D(uNoise, p.zx * 0.36 + uSeed).g - 1.0; p *= (1.0 - pow(1.0 - uAge, 3.5)) * (1.0 + w0 * 0.6);'), frag: FRAG(`
    float n = n2(vL.xy * 0.34 + uSeed) * 0.6 + n2(vL.zy * 0.8 + uAge * 0.3) * 0.5, k = smoothstep(uAge * 1.05 - 0.15, uAge * 1.05 + 0.25, n); a = k * (0.12 + pow(1.0 - rim, 2.0)) * smoothstep(1.0, 0.65, rim) * pow(1.0 - uAge, 0.8) * uPower * 0.7; c = mix(uColor, uCore, clamp((1.0 - uAge * 2.2) * (1.0 - rim) + k * 0.2, 0.0, 1.0));`, '1.0') },
  bolt: { vert: RIBBON, frag: FRAG(`
    float d = abs(vUv.y - 0.5) * 2.0, fl = 0.6 + 0.4 * sin(uTime * 90.0 + uSeed); a = (exp(-d * d * 160.0) * 3.0 + exp(-d * 5.0) * 0.55) * smoothstep(1.0, 0.5, uAge) * fl * 1.3 * step(d, 0.99); c = mix(uColor, uCore, exp(-d * d * 120.0));`, '0.2') },
  sword: { vert: VERT(), frag: FRAG('a = (0.30 + pow(rim, 1.5) * 1.5 + vK.r * 0.9) * uPower * smoothstep(1.0, 0.8, uAge) * smoothstep(0.0, 0.06, uAge); c = mix(uColor, uCore, vK.r * 0.5 + pow(rim, 3.0) * 0.5);', '0.05') },
  arrow: { vert: VERT(), frag: FRAG('a = (vK.g > 1.5 ? 0.22 : 0.7 + rim + vK.r * 1.5) * uPower * smoothstep(1.0, 0.85, uAge); c = mix(uColor, uCore, vK.r);', '0.05') },
  pick: { vert: VERT(), frag: FRAG('a = (0.35 + pow(rim, 1.5) * 1.2 + vK.r * 0.8) * uPower; c = mix(uColor, uCore, vK.r * 0.6);', '0.03') },
  axe: { vert: VERT(), frag: FRAG('a = (0.35 + pow(rim, 1.5) * 1.2 + vK.r * 0.8) * uPower; c = mix(uColor, uCore, vK.r * 0.6);', '0.03') },
  rod: { vert: VERT(), frag: FRAG('a = (0.35 + pow(rim, 1.5) * 1.2 + vK.r * 0.8) * uPower; c = mix(uColor, uCore, vK.r * 0.6);', '0.03') },
  tail: { vert: TAIL, frag: FRAG(`
    float n = n2(vec2(vUv.x * 3.0 + uSeed, vUv.y * 1.3 - uTime * 0.9)), hair = pow(n2(vec2(vUv.x * 9.0, vUv.y * 0.8 - uTime * 0.5 + uSeed)), 2.0); a = (0.10 + pow(rim, 1.8) * 0.95 + hair * 0.8 + n * 0.22) * uPower * smoothstep(0.0, 0.10, uAge) * smoothstep(1.0, 0.72, uAge) * smoothstep(0.0, 0.12, vUv.y); c = mix(uColor, uCore, smoothstep(0.72, 1.0, vUv.y) * 0.8 + hair * 0.2);`, '0.25') },
  aura: { vert: VERT('float y0 = p.y + 0.5; p.xz *= 0.55 + 0.55 * sin(3.14159 * pow(y0, 0.65)) + 0.10 * sin(y0 * 14.0 - uTime * 9.0 + atan(p.x, p.z) * 3.0);'), frag: FRAG(`
    float y = vL.y + 0.5, th = atan(vL.x, vL.z) / 6.28318, n = n2(vec2(th * 3.0 + uSeed, y * 0.55 - uTime * 0.9)) * 0.6 + n2(vec2(th * 7.0, y * 1.2 - uTime * 1.7)) * 0.4;
    a = smoothstep(0.38 + y * 0.30, 0.72 + y * 0.22, n) * (0.25 + pow(rim, 1.6)) * smoothstep(1.0, 0.55, y) * smoothstep(0.0, 0.08, y) * uPower * smoothstep(0.0, 0.06, uAge) * smoothstep(1.0, 0.9, uAge); c = mix(uColor, uCore, pow(n, 4.0));`, '0.5') },
  shield: { vert: VERT(), frag: FRAG(`
    vec2 g = vUv * vec2(9.0, 8.0), s = vec2(1.0, 1.7320508), h1 = mod(g, s) - s * 0.5, h2 = mod(g - s * 0.5, s) - s * 0.5, h = dot(h1, h1) < dot(h2, h2) ? h1 : h2; h = abs(h); float e = max(dot(h, s * 0.5), h.x), line = smoothstep(0.40, 0.49, e);
    vec2 q = abs(vUv - 0.5) * 2.0; float edge = max(q.x, q.y), wave = 0.6 + 0.4 * sin(vUv.y * 16.0 - uTime * 4.0); a = (line * 0.55 * wave + 0.05 + smoothstep(0.90, 0.98, edge) * 1.3 + pow(rim, 3.0) * 0.4) * uPower * smoothstep(0.0, 0.05, uAge) * smoothstep(1.0, 0.92, uAge); c = mix(uColor, uCore, smoothstep(0.92, 1.0, edge) * 0.6 + line * 0.2);`, '0.1') },
  lotus: { vert: VERT('float o = smoothstep(0.0, 0.28, uAge); p.xz *= mix(0.12, 1.0, o); p.y *= mix(1.7, 1.0, o); p *= smoothstep(0.0, 0.12, uAge);'), frag: FRAG(`
    float side = abs(vUv.x - 0.5) * 2.0, vein = pow(abs(sin((vUv.x - 0.5) * 24.0 + vUv.y * 5.0)), 6.0) * 0.25, dis = n2(vL.xz * 0.5 + uSeed); a = (0.16 + pow(side, 5.0) * 1.1 + vein + vUv.y * 0.35 + rim * 0.35) * smoothstep(uAge * 1.6 - 0.95, uAge * 1.6 - 0.75, dis) * uPower; c = mix(uColor, uCore, pow(side, 4.0) * 0.7 + vUv.y * vUv.y * 0.5);`, '0.1') },
  crystal: { vert: VERT('p.y *= smoothstep(0.0, 0.10, uAge);'), frag: FRAG('a = (0.25 + pow(rim, 1.6) * 1.3 + vL.y * 0.35) * smoothstep(1.0, 0.7, uAge) * uPower; c = mix(uColor, uCore, pow(rim, 2.0));', '0.08') },
};

const MAX = 2600;
const DRAPE = 20;
const col = new Color(), dirV = new Vector3(), tmp = new Vector3();

/** All transient magic: pooled GPU sparks, short-lived shader meshes and ribbon trails. Lives in the translucent pass. */
export class Effects {
  readonly group = new Group();
  shake = 0;
  private list: Fx[] = [];
  private trails: Trail[] = [];
  private geo: Record<Kind, BufferGeometry>;
  private master = new Map<Kind, ShaderMaterial>();
  private sparks: InstancedBufferGeometry;
  private cursor = 0;
  private dirty = 0;

  constructor(private pipe: Pipeline, private ground: (x: number, z: number) => number) {
    const flat = new PlaneGeometry(2, 2, DRAPE, DRAPE).rotateX(-Math.PI / 2), ball = new IcosahedronGeometry(1, 5);
    this.geo = { circle: flat, ring: flat, slash: arcShape(), glow: new PlaneGeometry(2, 2), pillar: new CylinderGeometry(1, 1, 1, 40, 12, true), orb: ball, blast: ball, bolt: new PlaneGeometry(1, 1, 80, 1), sword: swordShape(), arrow: arrowShape(), lotus: lotusShape(), crystal: crystalShape(), pick: pickShape(), axe: axeShape(), rod: rodShape(), tail: new CylinderGeometry(1, 1, 1, 14, 34, true), aura: new CylinderGeometry(1, 1, 1, 40, 14, true), shield: new SphereGeometry(1, 36, 24, 0.55, 2.04, 0.62, 1.7) };
    for (const g of new Set(Object.values(this.geo))) if (!g.attributes.color) g.setAttribute('color', new BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    for (const k of Object.keys(SHADERS) as Kind[]) this.master.set(k, this.material(k));
    const g = this.sparks = new InstancedBufferGeometry(), p = new PlaneGeometry(1, 1); g.index = p.index; g.setAttribute('position', p.attributes.position); g.instanceCount = MAX;
    for (const [n, s] of [['iP', 4], ['iV', 4], ['iC', 4]] as const) { const a = new InstancedBufferAttribute(new Float32Array(MAX * s).fill(n === 'iP' ? -1e3 : 0), s); a.setUsage(DynamicDrawUsage); g.setAttribute(n, a); }
    const m = new Mesh(g, new ShaderMaterial({ uniforms: { ...shared, ...pipe.inputs }, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `${WORLD_GLSL} attribute vec4 iP, iV, iC; varying vec2 vQ; varying vec3 vC; varying float vZ;
        void main() { float t = uTime - iP.w, k = t / max(abs(iV.w), 1e-3); vQ = position.xy * 2.0; vC = iC.rgb; if (k < 0.0 || k > 1.0) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
          float grav = iV.w < 0.0 ? 9.0 : -0.5; vec3 p = iP.xyz + iV.xyz * (1.0 - exp(-t * 2.4)) / 2.4 - vec3(0.0, 0.5 * grav * t * t, 0.0) + sin(vec3(1.7, 2.3, 1.9) * t + iP.xyz * 9.0) * 0.08 * t; vec3 vel = iV.xyz * exp(-t * 2.4) - vec3(0.0, grav * t, 0.0);
          vec4 m = viewMatrix * vec4(p, 1.0); vec2 d = (viewMatrix * vec4(vel, 0.0)).xy; float l = length(d); vec2 ax = l > 0.05 ? d / l : vec2(0.0, 1.0); float s = iC.w * (1.0 - k) * (0.35 + 0.65 * smoothstep(0.0, 0.06, k)); m.xy += (ax * position.y * (1.0 + min(l * 0.22, 5.0)) + vec2(ax.y, -ax.x) * position.x) * s; vC *= 1.0 - k * k; vZ = -m.z; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `${WORLD_GLSL}${TRANSLUCENT_GLSL} varying vec2 vQ; varying vec3 vC; varying float vZ; void main() { vec2 uv = gl_FragCoord.xy / uRes; float r = length(vQ), gap = sceneDist(uv) - vZ; if (r > 1.0 || gap < 0.0) discard; gl_FragColor = vec4(vC * (pow(1.0 - r, 2.0) + exp(-r * r * 14.0) * 1.6) * smoothstep(0.0, 0.15, gap) * smoothstep(0.2, 0.9, vZ), 1.0); }` }));
    m.frustumCulled = false; m.renderOrder = 9; this.group.add(m);
  }

  /** One mesh of every kind, for compiling shaders before play. */
  samples(): Mesh[] { return (Object.keys(SHADERS) as Kind[]).map((k) => { const m = new Mesh(this.geo[k], this.master.get(k)!); m.frustumCulled = false; return m; }); }

  private material(kind: Kind): ShaderMaterial {
    return new ShaderMaterial({ uniforms: { ...shared, ...this.pipe.inputs, uAge: { value: 0 }, uPower: { value: 1 }, uSeed: { value: Math.random() * 10 }, uColor: { value: new Color() }, uCore: { value: new Color() }, uA: { value: new Vector3() }, uB: { value: new Vector3(0, 1, 0) }, uC: { value: new Vector3() } }, vertexShader: SHADERS[kind].vert, fragmentShader: SHADERS[kind].frag, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  }

  spawn(kind: Kind, o: FxOptions = {}): Fx {
    const mat = this.material(kind), decal = kind === 'circle' || kind === 'ring', mesh = new Mesh(decal ? this.geo[kind].clone() : this.geo[kind], mat), u = mat.uniforms as unknown as Fx['u'] & Record<'uColor' | 'uCore', IUniform<Color>>;
    u.uColor.value.set(o.color ?? 0x66ddff); u.uCore.value.set(o.core ?? 0xffffff).multiplyScalar(1.6); u.uPower.value = o.power ?? 2; if (o.from) u.uA.value.copy(o.from); if (o.to) u.uB.value.copy(o.to); if (o.via) u.uC.value.copy(o.via);
    if (o.at) mesh.position.copy(o.at); if (Array.isArray(o.scale)) mesh.scale.set(...o.scale); else mesh.scale.setScalar(o.scale ?? 1); mesh.frustumCulled = false; mesh.renderOrder = 6;
    const fx: Fx = { mesh, age: 0, life: o.life ?? 1, u, tick: o.tick, draped: decal ? new Vector3(0, -1e4, 0) : undefined }; this.group.add(mesh); this.list.push(fx); return fx;
  }

  /** Bends a floor decal over the terrain; decals up in the air stay flat. */
  private drape(f: Fx) {
    const p = f.mesh.position, last = f.draped; if (!last || last.distanceToSquared(p) < 0.04) return; last.copy(p);
    const a = f.mesh.geometry.attributes.position as BufferAttribute, s = f.mesh.scale.x, low = Math.abs(this.ground(p.x, p.z) - p.y) < 0.8 && f.mesh.quaternion.w > 0.999;
    for (let i = 0; i < a.count; i++) a.setY(i, low ? (this.ground(p.x + a.getX(i) * s, p.z + a.getZ(i) * s) + 0.14 - p.y) / f.mesh.scale.y : 0); a.needsUpdate = true;
  }

  kill(fx: Fx) { fx.age = fx.life; }

  /** A lightning strike with a few branches. */
  bolt(from: Vector3, to: Vector3, color: ColorRepresentation = 0x7fb8ff, width = 1.1, life = 0.34) {
    this.spawn('bolt', { from, to, color, power: width, life });
    for (let i = 0; i < 2; i++) { const a = tmp.copy(from).lerp(to, 0.35 + i * 0.25).clone(), L = from.distanceTo(to) * 0.28; this.spawn('bolt', { from: a, to: a.clone().add(dirV.set(Math.random() - 0.5, -0.5, Math.random() - 0.5).multiplyScalar(L)), color, power: width * 0.45, life: life * 0.7 }); }
  }

  burst(at: Vector3, n: number, o: BurstOptions = {}) {
    const { iP, iV, iC } = this.sparks.attributes as Record<string, InstancedBufferAttribute>, sp = o.speed ?? 5, life = o.life ?? 0.8, size = o.size ?? 0.12, r = o.radius ?? 0; col.set(o.color ?? 0xffffff);
    for (let k = 0; k < n; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % MAX; dirV.randomDirection(); if (o.dir) dirV.multiplyScalar(o.spread ?? 0.5).add(o.dir).normalize(); if (o.up) dirV.y = Math.abs(dirV.y) * o.up + 0.1;
      tmp.randomDirection().multiplyScalar(r * Math.random()).add(at); const v = sp * (0.35 + Math.random() * 0.9), l = life * (0.5 + Math.random() * 0.7), b = 1.5 + Math.random() * 3;
      iP.setXYZW(i, tmp.x, tmp.y, tmp.z, shared.uTime.value); iV.setXYZW(i, dirV.x * v, dirV.y * v, dirV.z * v, o.gravity ? -l : l); iC.setXYZW(i, col.r * b, col.g * b, col.b * b, size * (0.6 + Math.random() * 0.8));
    }
    this.dirty = Math.min(MAX, this.dirty + n);
  }

  trail(color: ColorRepresentation, width: number, points = 22): Trail { const t = new Trail(this.pipe, color, width, points); this.trails.push(t); this.group.add(t.mesh); return t; }

  update(dt: number) {
    if (this.dirty) { for (const n of ['iP', 'iV', 'iC']) this.sparks.attributes[n].needsUpdate = true; this.dirty = 0; }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i]; f.age += dt; f.tick?.(f, dt); this.drape(f); f.u.uAge.value = f.hold ?? Math.min(1, f.age / f.life);
      if (f.age >= f.life) { this.group.remove(f.mesh); if (f.draped) f.mesh.geometry.dispose(); (f.mesh.material as ShaderMaterial).dispose(); this.list[i] = this.list[this.list.length - 1]; this.list.pop(); f.done?.(); }
    }
    for (let i = this.trails.length - 1; i >= 0; i--) if (this.trails[i].update(dt)) { this.group.remove(this.trails[i].mesh); this.trails[i].dispose(); this.trails.splice(i, 1); }
  }
}

/** Camera-facing ribbon through recent positions. */
export class Trail {
  readonly mesh: Mesh;
  private pts: Vector3[] = [];
  private pos: BufferAttribute;
  private next: BufferAttribute;
  private ending = 0;
  private acc = 0;
  private fade = { value: 1 };

  constructor(pipe: Pipeline, color: ColorRepresentation, width: number, private n: number) {
    const g = new BufferGeometry(), uv = new Float32Array(n * 4), idx: number[] = []; for (let i = 0; i < n; i++) { uv.set([i / (n - 1), 0, i / (n - 1), 1], i * 4); if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2); }
    this.pos = new BufferAttribute(new Float32Array(n * 6), 3); this.next = new BufferAttribute(new Float32Array(n * 6), 3); this.pos.setUsage(DynamicDrawUsage); this.next.setUsage(DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('aNext', this.next); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new Mesh(g, new ShaderMaterial({ uniforms: { ...shared, ...pipe.inputs, uColor: { value: new Color(color) }, uWidth: { value: width }, uFade: this.fade }, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: 'attribute vec3 aNext; uniform float uWidth; varying vec2 vUv; varying float vZ; void main() { vUv = uv; vec3 d = aNext - position, s = cross(d, cameraPosition - position); float l = length(s); vec3 p = position + (l > 1e-6 ? s / l : vec3(0.0)) * (uv.y - 0.5) * uWidth * (1.0 - uv.x * 0.7); vec4 m = viewMatrix * vec4(p, 1.0); vZ = -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: `${WORLD_GLSL}${TRANSLUCENT_GLSL} uniform vec3 uColor; uniform float uFade; varying vec2 vUv; varying float vZ; void main() { vec2 uv = gl_FragCoord.xy / uRes; float gap = sceneDist(uv) - vZ; if (gap < 0.0) discard; float d = abs(vUv.y - 0.5) * 2.0, n = texture2D(uNoise, vec2(vUv.x * 0.6 - uTime * 0.8, vUv.y * 0.2)).r, a = (exp(-d * d * 30.0) * 2.2 + (1.0 - d) * n) * pow(1.0 - vUv.x, 1.4) * uFade * smoothstep(0.2, 1.0, vZ); gl_FragColor = vec4(mix(uColor, vec3(1.6), exp(-d * d * 60.0) * (1.0 - vUv.x)) * a, 1.0); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }

  push(p: Vector3) {
    if (!this.pts.length) for (let i = 0; i < this.n; i++) this.pts.push(p.clone());
    this.pts[0].copy(p);
  }
  end() { this.ending = 1e-3; }

  update(dt: number): boolean {
    if (!this.pts.length) return this.ending > 0;
    this.acc += dt; if (this.acc > 0.016) { this.acc = 0; const last = this.pts.pop()!; this.pts.unshift(last.copy(this.pts[0])); }
    for (let i = 0; i < this.n; i++) { const p = this.pts[i], q = this.pts[Math.min(i + 1, this.n - 1)], r = i === this.n - 1 ? this.pts[i - 1] : q, s = i === this.n - 1 ? -1 : 1; for (let k = 0; k < 2; k++) { this.pos.setXYZ(i * 2 + k, p.x, p.y, p.z); this.next.setXYZ(i * 2 + k, p.x + (r.x - p.x) * s, p.y + (r.y - p.y) * s, p.z + (r.z - p.z) * s); } }
    this.pos.needsUpdate = this.next.needsUpdate = true; this.mesh.visible = true;
    if (this.ending) { this.ending += dt; this.fade.value = Math.max(0, 1 - this.ending / 0.35); }
    return this.ending > 0.35;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as ShaderMaterial).dispose(); }
}

/** Quaternion-free helper: points a +Z shaped mesh along a direction. */
export function pointAlong(m: Mesh, dir: Vector3) { m.lookAt(tmp.copy(m.position).add(dir)); }
