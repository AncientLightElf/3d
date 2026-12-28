import { BufferAttribute, BufferGeometry, DataTexture, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, NormalBlending, PlaneGeometry, RepeatWrapping, RGBAFormat, ShaderMaterial, UnsignedByteType, Vector4, type IUniform } from 'three';
import { clamp, rng } from '../core/math';
import { SKY_GLSL } from '../rendering/atmosphere';
import type { Pipeline } from '../rendering/Pipeline';
import { shared, WORLD_GLSL } from '../rendering/shared';
import type { WorldData } from './WorldData';

/** Depth helpers for the translucent pass (no hardware depth buffer; occlusion is resolved against the opaque depth). */
export const TRANSLUCENT_GLSL = /* glsl */ `
uniform sampler2D tScene, tDepth, tFog; uniform vec2 uRes; uniform mat4 uProjInv, uProj;
float sceneDist(vec2 uv) { vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).r * 2.0 - 1.0, 1.0); return -v.z / v.w; }
vec3 applyFog(vec3 c, vec2 uv) { vec4 f = texture2D(tFog, uv); return c * f.a + f.rgb; }
`;

function rippleTexture(): DataTexture {
  const n = 256, h = new Float32Array(n * n), r = rng(31), waves = Array.from({ length: 46 }, () => { const k = 2 + Math.floor(r() ** 1.6 * 26), a = r() * 6.283; return [Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), r() * 6.283, 1 / (1 + k * 0.55)]; });
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (const [i, j, p, a] of waves) s += a * (1 - Math.abs(Math.sin(((x * i + y * j) / n) * Math.PI + p))); h[y * n + x] = s; }
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)], dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x], o = (y * n + x) * 4;
    d[o] = clamp(dx * 0.55 + 0.5) * 255; d[o + 1] = clamp(dy * 0.55 + 0.5) * 255; d[o + 2] = clamp(h[y * n + x] / 9) * 255; d[o + 3] = 255;
  }
  const t = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

const RIVER_VERT = /* glsl */ `attribute vec4 aFlow; varying vec3 vW; varying vec4 vFlow; varying float vZ; void main() { vW = position; vFlow = aFlow; vec4 m = viewMatrix * vec4(position, 1.0); vZ = -m.z; gl_Position = projectionMatrix * m; }`;

const RIVER_FRAG = /* glsl */ `
uniform sampler2D tRipple; uniform vec4 uFalls[12]; varying vec3 vW; varying vec4 vFlow; varying float vZ;
vec3 ripple(vec2 p) { return texture2D(tRipple, p).xyz - vec3(0.5, 0.5, 0.0); }
vec3 flowRipple(vec2 p, vec2 flow, float k) {
  float t = uTime * 0.22 * k, a = fract(t), b = fract(t + 0.5); vec2 f = flow * 4.2;
  return mix(ripple((p - f * a) + 0.17), ripple((p - f * b) + 0.63), abs(a * 2.0 - 1.0));
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes; float sd = sceneDist(uv); if (vZ > sd + 0.02) discard;
  vec3 V = normalize(cameraPosition - vW); vec2 flow = vFlow.xy * vFlow.z; float far = smoothstep(40.0, 420.0, vZ);
  vec3 r1 = flowRipple(vW.xz * 0.090, flow * 0.09, 1.0), r2 = flowRipple(vW.xz * 0.29, flow * 0.29, 1.3), r3 = ripple(vW.xz * 0.021 + uTime * uWind.xy * 0.0035);
  float churn = 0.0; for (int i = 0; i < 12; i++) { float d = distance(vW.xz, uFalls[i].xz); churn = max(churn, smoothstep(uFalls[i].w * 1.7, uFalls[i].w * 0.2, d) * step(abs(uFalls[i].y - vW.y), 12.0)); }
  vec2 g = (r1.xy * 0.62 + r2.xy * 0.34 * (1.0 - far) + r3.xy * 0.42) * (0.42 + vFlow.z * 0.25 + churn * 1.6) * mix(1.0, 0.45, far); vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  float under = max(sd - vZ, 0.0) * V.y / max(V.y, 0.05); vec2 ruv = uv + (viewMatrix * vec4(N.x, 0.0, N.z, 0.0)).xy * 0.085 * clamp(under * 0.5, 0.0, 1.0) / (1.0 + vZ * 0.03); float rd = sceneDist(ruv); if (rd < vZ) { ruv = uv; rd = sd; }
  float thick = max(rd - vZ, 0.0) * length(cameraPosition - vW) / max(vZ, 0.01); float sun = terrainSun(vW + vec3(0.0, 1.0, 0.0)) * cloudSun(vW);
  vec3 absorb = exp(-thick * vec3(0.42, 0.135, 0.105)), body = vec3(0.016, 0.150, 0.158) * (uSunColor * sun * 0.42 * max(uSunDir.y, 0.05) + uSkyColor * 0.65);
  vec3 refr = texture2D(tScene, ruv).rgb * absorb + body * (1.0 - absorb);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.012; R = normalize(R); vec3 refl = skyWithClouds(R);
  #ifdef SSR
  { vec3 ro = (viewMatrix * vec4(vW, 1.0)).xyz, rdv = (viewMatrix * vec4(R, 0.0)).xyz; float t = 0.6 + vZ * 0.03, st = 0.7 + vZ * 0.045, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); t += st * j;
    for (int i = 0; i < 22; i++) { vec3 p = ro + rdv * t; vec4 c = uProj * vec4(p, 1.0); vec2 q = c.xy / c.w * 0.5 + 0.5; if (c.w <= 0.0 || q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) break;
      float d = sceneDist(q); if (d < -p.z && -p.z - d < st * 2.2 + 3.0) { float e = min(min(q.x, 1.0 - q.x), 1.0 - q.y); vec4 f = texture2D(tFog, q); vec3 hit = texture2D(tScene, q).rgb * f.a + f.rgb; refl = mix(refl, hit, smoothstep(0.0, 0.12, e)); break; }
      st *= 1.24; t += st; } }
  #endif
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0); F *= 0.92; vec3 c = mix(refr, min(refl, vec3(6.0)), F);
  vec3 H = normalize(V + uSunDir); float nh = max(dot(normalize(vec3(-g.x * 1.6, 1.0, -g.y * 1.6)), H), 0.0); c += uSunColor * sun * (pow(nh, 900.0) * 9.0 + pow(nh, 160.0) * 0.42) * (0.3 + F);
  float foamN = texture2D(uNoise, vW.xz * 0.11 - flow * uTime * 0.05).a * 0.6 + texture2D(uNoise, vW.xz * 0.43 - flow * uTime * 0.09).b * 0.4;
  float edge = smoothstep(0.75, 0.0, thick + (foamN - 0.5) * 0.9) * smoothstep(0.0, 0.05, thick), rapid = smoothstep(1.35, 2.6, vFlow.z) * smoothstep(0.52, 0.72, foamN), foam = clamp(edge * 0.55 * smoothstep(0.38, 0.62, foamN) + rapid + smoothstep(1.02 - churn * 0.75, 1.18 - churn * 0.55, foamN + r2.z * 0.35) * churn, 0.0, 1.0);
  c = mix(c, (uSunColor * sun * 0.27 + uSkyColor * 0.55 + uHorizonColor * 0.12), foam * 0.88);
  float soft = smoothstep(0.0, 0.10, thick); gl_FragColor = vec4(applyFog(c, uv), soft);
}`;

const FALL_VERT = /* glsl */ `attribute vec4 aFall; varying vec4 vF; varying vec3 vW; varying float vZ; varying vec3 vN; void main() { vF = aFall; vN = normal; vec3 p = position + normal * (texture2D(uNoise, vec2(aFall.x * 0.21 + aFall.w, aFall.y * 0.16 - uTime * 0.16)).g - 0.35) * 1.5 * aFall.z; vW = p; vec4 m = viewMatrix * vec4(p, 1.0); vZ = -m.z; gl_Position = projectionMatrix * m; }`;

const FALL_FRAG = /* glsl */ `
varying vec4 vF; varying vec3 vW; varying float vZ; varying vec3 vN; uniform float uW;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes; float sd = sceneDist(uv); if (vZ > sd + 0.6) discard;
  float x = vF.x, t = vF.y - uTime * 1.0, steep = vF.z, id = vF.w * 7.31;
  float a = texture2D(uNoise, vec2(x * 0.055 + id, t * 0.11)).g, b = texture2D(uNoise, vec2(x * 0.17 + id, t * 0.23)).b, c = texture2D(uNoise, vec2(x * 0.48 - id, t * 0.37)).a, fine = texture2D(uNoise, vec2(x * 1.3 + id, t * 0.62)).a;
  float s = a * 0.38 + b * 0.30 + c * 0.20 + fine * 0.12, edge = 1.0 - abs(vF.x) / uW; edge = smoothstep(0.0, 0.42, edge + (s - 0.5) * 0.75);
  s = clamp((s - 0.5) * 1.9 + 0.5, 0.0, 1.0); float white = smoothstep(0.26, 0.80, s + steep * 0.10), alpha = edge * mix(0.24 + 0.55 * white, 0.42 + 0.60 * white, steep);
  float sun = terrainSun(vW + vN * 4.0) * cloudSun(vW); float wrap = 0.45 + 0.55 * max(dot(normalize(vN + vec3(0.0, 0.5, 0.0)), uSunDir), 0.0); float back = pow(max(dot(normalize(vW - cameraPosition), uSunDir), 0.0), 4.0);
  vec3 lit = uSunColor * sun * (0.215 * wrap + back * 0.25) + uSkyColor * 0.52 + uHorizonColor * 0.14; vec3 deep = vec3(0.10, 0.32, 0.36) * (uSkyColor + uSunColor * sun * 0.2);
  vec3 col = mix(deep, lit, white * 0.82 + 0.10) * (0.72 + 0.5 * s); alpha *= smoothstep(-0.6, 1.2, sd - vZ + 0.4);
  gl_FragColor = vec4(applyFog(col, uv), clamp(alpha, 0.0, 1.0));
}`;

const SPRAY_VERT = /* glsl */ `attribute vec4 iP; attribute vec4 iS; varying vec2 vQ; varying float vA, vZ; varying vec3 vW;
void main() { float life = fract(uTime * iS.y + iS.z); vec3 c = iP.xyz + vec3(uWind.x, 0.0, uWind.y) * life * 5.0 + vec3(sin(iS.w * 40.0), 0.0, cos(iS.w * 40.0)) * life * iP.w * 0.8 + vec3(0.0, life * iS.x * 0.9, 0.0); float sz = iS.x * (0.55 + life * 1.1); float a = iS.w * 6.28 + life * 0.6; vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy; vec4 m = viewMatrix * vec4(c, 1.0); m.xy += q * sz; vQ = position.xy; vZ = -m.z; vW = c; vA = sin(life * 3.1416); gl_Position = projectionMatrix * m; }`;
const SPRAY_FRAG = /* glsl */ `varying vec2 vQ; varying float vA, vZ; varying vec3 vW;
void main() { vec2 uv = gl_FragCoord.xy / uRes; float r = length(vQ) * 2.0; if (r > 1.0) discard; float n = texture2D(uNoise, vQ * 0.34 + vW.xz * 0.013 + uTime * 0.012).g, sd = sceneDist(uv); float a = smoothstep(1.0, 0.1, r + (n - 0.5) * 0.7) * vA * 0.24 * clamp((sd - vZ) / 5.0, 0.0, 1.0) * smoothstep(1.5, 9.0, vZ); if (a < 0.004) discard;
  float sun = terrainSun(vW) * cloudSun(vW), back = pow(max(dot(normalize(vW - cameraPosition), uSunDir), 0.0), 3.0); vec3 c = uSunColor * sun * (0.20 + 0.34 * back) + uSkyColor * 0.45 + uHorizonColor * 0.22; gl_FragColor = vec4(applyFog(c, uv), a); }`;

/** River surface, cascades and spray. Lives in the translucent scene. */
export class Water {
  readonly group = new Group();
  readonly fallBases: { x: number; y: number; z: number; w: number }[] = [];
  private river: ShaderMaterial;

  constructor(data: WorldData, pipe: Pipeline, reflections: boolean) {
    const falls = data.meta.falls; for (const f of falls) { const [x, y, z] = f.pts[f.pts.length - 1]; this.fallBases.push({ x, y, z, w: f.width }); }
    const base: Record<string, IUniform> = { ...shared, ...pipe.inputs, uFalls: { value: this.fallBases.map((b) => new Vector4(b.x, b.y, b.z, b.w)) } }, pre = WORLD_GLSL + TRANSLUCENT_GLSL;
    const mk = (vs: string, fs: string, extra: Record<string, IUniform> = {}) => new ShaderMaterial({ uniforms: { ...base, ...extra }, vertexShader: WORLD_GLSL + vs, fragmentShader: pre + fs, transparent: true, depthTest: false, depthWrite: false, blending: NormalBlending });
    this.river = mk(RIVER_VERT, SKY_GLSL + RIVER_FRAG, { tRipple: { value: rippleTexture() } }); this.setReflections(reflections);
    const m = new Mesh(this.riverGeometry(data), this.river); m.frustumCulled = false; m.renderOrder = 0; this.group.add(m);
    falls.forEach((f, i) => { const mat = mk(FALL_VERT, FALL_FRAG, { uW: { value: f.width / 2 } }); mat.side = 2; const q = new Mesh(this.fallGeometry(data, i), mat); q.renderOrder = 1; this.group.add(q); });
    const s = new Mesh(this.sprayGeometry(), mk(SPRAY_VERT, SPRAY_FRAG)); s.frustumCulled = false; s.renderOrder = 2; this.group.add(s);
  }

  setReflections(on: boolean) { this.river.defines = on ? { SSR: '' } : {}; this.river.needsUpdate = true; }

  private riverGeometry(data: WorldData): BufferGeometry {
    const r = data.meta.river, C = 8, pos: number[] = [], flow: number[] = [], idx: number[] = [];
    r.forEach(([x, z, y, w], i) => {
      const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, drop = Math.max(0, a[2] - b[2]) / l, sp = clamp(0.35 + 22 / w + drop * 14, 0.4, 3), W = w * 1.06 + 9;
      for (let c = 0; c <= C; c++) { const u = (c / C) * 2 - 1; pos.push(x - fz * u * W, y, z + fx * u * W); flow.push(fx, fz, sp * (1 - 0.6 * u * u), u); }
      if (i) for (let c = 0; c < C; c++) { const p = (i - 1) * (C + 1) + c, q = p + C + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aFlow', new BufferAttribute(new Float32Array(flow), 4)); g.setIndex(idx); this.river.side = 2; return g;
  }

  private fallGeometry(data: WorldData, k: number): BufferGeometry {
    const f = data.meta.falls[k], n = f.pts.length, C = 8, pos: number[] = [], nor: number[] = [], at: number[] = [], idx: number[] = []; let time = 0;
    for (let i = 0; i < n; i++) {
      const a = f.pts[Math.max(0, i - 1)], b = f.pts[Math.min(n - 1, i + 1)], p = f.pts[i], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], hl = Math.hypot(dx, dz) || 1e-3, L = Math.hypot(hl, dy), hx = dx / hl, hz = dz / hl, steep = clamp((-dy / L - 0.12) / 0.45);
      if (i) { const q = f.pts[i - 1], d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); time += d / (3.2 + 11 * steep); }
      const nx = (hx * -dy) / L, ny = hl / L, nz = (hz * -dy) / L, taper = 0.66 + 0.42 * (i / n) + 0.12 * Math.sin(i * 0.9 + k * 2) + 0.08 * Math.sin(i * 2.3 + k);
      for (let c = 0; c <= C; c++) {
        const u = (c / C) * 2 - 1, o = u * (f.width / 2) * taper, x = p[0] - hz * o, z = p[2] + hx * o, lift = 0.45 + steep * 1.5 - u * u * 0.4, ground = data.coarseHeight(x, z), y = Math.max(p[1], Math.min(ground, p[1] + 1.6));
        pos.push(x + nx * lift, y + ny * lift, z + nz * lift); nor.push(nx, ny, nz); at.push(o, time, steep, k);
        if (i && c < C) { const q = (i - 1) * (C + 1) + c, r = q + C + 1; idx.push(q, r, q + 1, q + 1, r, r + 1); }
      }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('aFall', new BufferAttribute(new Float32Array(at), 4)); g.setIndex(idx); g.computeBoundingSphere(); return g;
  }

  private sprayGeometry(): BufferGeometry {
    const g = new InstancedBufferGeometry(), src = new PlaneGeometry(1, 1), r = rng(6), P: number[] = [], S: number[] = [];
    g.index = src.index; g.setAttribute('position', src.attributes.position);
    for (const b of this.fallBases) for (let i = 0; i < 22; i++) { const s = Math.min(b.w, 20) * (0.55 + r() * 0.7); P.push(b.x + (r() - 0.5) * b.w, b.y + r() * 2, b.z + (r() - 0.5) * b.w, b.w); S.push(s, 0.045 + r() * 0.06, r(), r()); }
    g.setAttribute('iP', new InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('iS', new InstancedBufferAttribute(new Float32Array(S), 4)); g.instanceCount = P.length / 4; return g;
  }
}
