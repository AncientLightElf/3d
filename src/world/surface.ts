import {
  DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, UnsignedByteType, type IUniform,
} from 'three';
import type { Assets } from '../core/Assets';
import { worldMaterial } from '../rendering/shared';
import type { WorldData } from './WorldData';

const LAYERS = ['grass', 'forest', 'rock', 'moss', 'gravel', 'path'];

export interface SurfaceTextures { uAlb: IUniform; uNrm: IUniform; uSurf: IUniform; uFarN: IUniform; uIsland?: IUniform }

export async function loadSurface(assets: Assets, data: WorldData, size: number, anisotropy: number): Promise<SurfaceTextures> {
  const build = async (suffix: string) => {
    const px = new Uint8Array(size * size * 4 * LAYERS.length);
    await Promise.all(LAYERS.map(async (n, i) => { px.set((await assets.track(assets.pixels(`assets/textures/${n}_${suffix}.webp`, size))).data, i * size * size * 4); }));
    const t = new DataArrayTexture(px, size, size, LAYERS.length);
    t.format = RGBAFormat; t.type = UnsignedByteType; t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = anisotropy; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  };
  const [alb, nrm] = await Promise.all([build('a'), build('n')]);
  const linear = (d: Uint8Array, n: number) => { const t = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType); t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
  const n = 1024, s = data.meta.size / n, fn = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * s - data.half, z = (j + 0.5) * s - data.half, e = s, dx = data.coarseHeight(x - e, z) - data.coarseHeight(x + e, z), dz = data.coarseHeight(x, z - e) - data.coarseHeight(x, z + e), l = Math.hypot(dx, 2 * e, dz), o = (j * n + i) * 4;
    fn[o] = (dx / l * 0.5 + 0.5) * 255; fn[o + 1] = (dz / l * 0.5 + 0.5) * 255; fn[o + 2] = (2 * e / l) * 255; fn[o + 3] = 255;
  }
  return { uAlb: { value: alb }, uNrm: { value: nrm }, uSurf: { value: linear(data.surface, n) }, uFarN: { value: linear(fn, n) }, uIsland: { value: 0 } };
}

/** Layer sampling shared by terrain, boulders, cliffs and islands. All in world space, albedo textures are sRGB-encoded. */
const SURFACE_GLSL = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uAlb, uNrm;
uniform sampler2D uSurf, uFarN;
uniform float uIsland;
varying vec3 vWp; varying vec3 vWn;
struct Surf { vec3 alb; float h; vec3 n; float rough; float ao; };
vec3 toLin(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
Surf planar(vec2 uv, float layer, vec3 nW, float bump) {
  vec4 a = texture(uAlb, vec3(uv, layer)), n = texture(uNrm, vec3(uv, layer));
  vec2 t = (n.xy * 2.0 - 1.0) * bump;
  return Surf(toLin(a.rgb), a.a, normalize(nW + vec3(t.x, 0.0, -t.y)), n.b, n.a);
}
Surf rocky(vec3 p, vec3 nW, float layer, float scale, float bump) {
  vec3 w = pow(abs(nW), vec3(6.0)); w /= w.x + w.y + w.z;
  Surf s = Surf(vec3(0.0), 0.0, vec3(0.0), 0.0, 0.0); vec3 dn = vec3(0.0); p *= scale;
  if (w.x > 0.04) { vec2 uv = p.zy * vec2(1.0, -1.0); vec4 a = texture(uAlb, vec3(uv, layer)), n = texture(uNrm, vec3(uv, layer)); vec2 t = n.xy * 2.0 - 1.0; s.alb += a.rgb * w.x; s.h += a.a * w.x; dn += vec3(0.0, t.y, t.x) * w.x; s.rough += n.b * w.x; s.ao += n.a * w.x; }
  if (w.y > 0.04) { vec2 uv = p.xz; vec4 a = texture(uAlb, vec3(uv, layer)), n = texture(uNrm, vec3(uv, layer)); vec2 t = n.xy * 2.0 - 1.0; s.alb += a.rgb * w.y; s.h += a.a * w.y; dn += vec3(t.x, 0.0, -t.y) * w.y; s.rough += n.b * w.y; s.ao += n.a * w.y; }
  if (w.z > 0.04) { vec2 uv = p.xy * vec2(1.0, -1.0); vec4 a = texture(uAlb, vec3(uv, layer)), n = texture(uNrm, vec3(uv, layer)); vec2 t = n.xy * 2.0 - 1.0; s.alb += a.rgb * w.z; s.h += a.a * w.z; dn += vec3(t.x, t.y, 0.0) * w.z; s.rough += n.b * w.z; s.ao += n.a * w.z; }
  s.alb = toLin(s.alb); s.n = normalize(nW + dn * bump); return s;
}
Surf blend(Surf a, Surf b, float w) {
  float k = clamp((w * 2.0 - 1.0 + (b.h - a.h) * 0.9 * (1.0 - abs(w * 2.0 - 1.0))) * 2.2 * 0.5 + 0.5, 0.0, 1.0);
  return Surf(mix(a.alb, b.alb, k), mix(a.h, b.h, k), normalize(mix(a.n, b.n, k)), mix(a.rough, b.rough, k), mix(a.ao, b.ao, k));
}
void scorch(inout Surf s, vec3 p, out vec3 glow) {
  vec2 dv = p.xz - uDelve.xy, dd = vec2(sin(uDelve.w), cos(uDelve.w)); float al = dot(dv, dd), rim = min(length(dv) - uDelveSize.x, max(abs(dv.x * dd.y - dv.y * dd.x) - uDelveSize.y, max(-al, al - uDelveSize.z))), hall = smoothstep(4.0, 0.0, rim) * smoothstep(uDelve.z + 9.0, uDelve.z + 5.0, p.y);
  if (hall > 0.0) {
    vec2 q = p.xz * 0.52; q.x += step(1.0, mod(q.y, 2.0)) * 0.5; vec2 f = abs(fract(q) - 0.5); float v = texture2D(uNoise, floor(q) * 0.137).r, w = texture2D(uNoise, p.xz * 0.11).g, seam = smoothstep(0.44, 0.49, max(f.x, f.y)) * s.n.y;
    s.alb = mix(s.alb, vec3(0.115, 0.108, 0.104) * (0.45 + v * 0.7 + w * 0.5) * (1.0 - seam * 0.7), hall); s.rough = mix(s.rough, 0.62 + w * 0.3, hall);
  }
  float k = hellAt(p); glow = vec3(0.0); if (k <= 0.0) return;
  vec4 a = texture2D(uNoise, p.xz * 0.021 + p.y * 0.01), b = texture2D(uNoise, p.xz * 0.083); float g = dot(s.alb, vec3(0.333)), ridge = 1.0 - abs(a.r + b.g * 0.35 - 0.67) * 9.0, low = smoothstep(uLava.w + 11.0, uLava.w + 0.5, p.y);
  s.alb = mix(s.alb, vec3(0.030, 0.024, 0.023) * (0.45 + g * 7.0) + vec3(0.035, 0.008, 0.003) * smoothstep(0.55, 0.8, a.b), k); s.rough = mix(s.rough, 0.62 + 0.3 * b.r, k);
  glow = k * vec3(3.4, 0.62, 0.07) * (pow(clamp(ridge, 0.0, 1.0), 3.0) * (0.15 + low) * (0.65 + 0.35 * sin(uTime * 0.7 + a.g * 20.0)) + low * low * 0.10);
}
Surf cliff(vec3 p, vec3 nW, float dist, float wet) {
  float fade = smoothstep(18.0, 110.0, dist);
  Surf far = rocky(p, nW, 2.0, 1.0 / 34.0, 1.25);
  Surf s = far;
  if (fade < 1.0) { Surf near = rocky(p, nW, 2.0, 1.0 / 5.5, 1.0); float g = dot(far.alb, vec3(0.333)); near.alb *= mix(1.0, g / 0.135, 0.55); near.n = normalize(near.n + (far.n - nW) * 0.8); s = Surf(mix(near.alb, far.alb, fade), mix(near.h, far.h, fade), normalize(mix(near.n, far.n, fade)), mix(near.rough, far.rough, fade), mix(near.ao, far.ao, fade)); }
  vec4 nz = texture2D(uNoise, p.xz * 0.0045 + p.y * 0.002), streak = texture2D(uNoise, vec2((p.x + p.z) * 0.021, p.y * 0.0021));
  float bed = texture2D(uNoise, vec2(p.y * 0.016 + nz.g * 0.10, 0.37)).b;
  s.alb *= mix(vec3(0.80, 0.84, 0.90), vec3(1.16, 1.08, 0.96), nz.r) * mix(0.62, 1.22, bed) * mix(1.0, 0.52, smoothstep(0.52, 0.80, streak.r) * (1.0 - nW.y));
  float lichen = smoothstep(0.50, 0.78, nz.b + nW.y * 0.22 + wet * 0.2) * (1.0 - fade * 0.4);
  s.alb = mix(s.alb, s.alb * vec3(0.74, 0.90, 0.50), lichen * 0.75);
  return s;
}
`;

const APPLY = /* glsl */ `
  vec3 scorchGlow; scorch(sf, vWp, scorchGlow); diffuseColor.rgb = sf.alb;
`;

function patchSurface(mat: MeshStandardMaterial, tex: SurfaceTextures, key: string, main: string, vertex: string) {
  return worldMaterial(mat, {
    key, uniforms: { ...tex },
    edit: (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;').replace('#include <project_vertex>', `#include <project_vertex>\n${vertex}`);
      s.fragmentShader = s.fragmentShader
        .replace('vec3 jadeSun = vec3(0.0);', `vec3 jadeSun = vec3(0.0);\n${SURFACE_GLSL}`)
        .replace('#include <map_fragment>', `float jd = length(vViewPosition); Surf sf;\n${main}\n${APPLY}`)
        .replace('#include <color_fragment>', '').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sf.rough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(sf.n, 0.0)).xyz);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += scorchGlow;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= sf.ao; reflectedLight.indirectSpecular *= sf.ao * sf.ao;');
    },
  });
}

export function terrainMaterial(tex: SurfaceTextures): MeshStandardMaterial {
  return patchSurface(new MeshStandardMaterial({ roughness: 1, metalness: 0 }), tex, 'terrain', /* glsl */ `
  vec2 suv = vWp.xz / uWorldSize + 0.5; vec4 mk = texture2D(uSurf, suv); vec3 fnT = texture2D(uFarN, suv).rgb; vec3 farN = normalize(vec3(fnT.r * 2.0 - 1.0, fnT.b, fnT.g * 2.0 - 1.0));
  vec3 nW = normalize(mix(normalize(vWn), farN, smoothstep(220.0, 600.0, jd) * 0.8)); float slope = 1.0 - nW.y;
  vec4 mz = texture2D(uNoise, vWp.xz * 0.0085), mz2 = texture2D(uNoise, vWp.xz * 0.051);
  float rockW = smoothstep(0.235, 0.40, slope + (mz2.r - 0.5) * 0.17 + (mz.g - 0.5) * 0.10);
  float farK = smoothstep(30.0, 160.0, jd);
  if (rockW < 0.99) {
    vec2 uvN = vWp.xz / 3.2; vec2 uvF = vWp.xz / 19.0 + 0.37; float bump = 0.9 * (1.0 - farK * 0.7);
    Surf g = planar(uvN, 0.0, nW, bump); g.alb = mix(g.alb, planar(uvF, 0.0, nW, 0.4).alb, 0.35 + 0.65 * farK);
    float dry = smoothstep(0.40, 0.72, mz.r); g.alb *= mix(vec3(1.55, 1.90, 1.30), vec3(2.5, 2.2, 1.35), dry) * mix(0.80, 1.22, mz2.g); g.ao *= mix(0.86, 1.0, farK);
    float fw = smoothstep(0.25, 0.62, mk.r + (mz2.b - 0.5) * 0.45); if (fw > 0.01) { Surf f = planar(uvN * 0.92, 1.0, nW, bump); f.alb = mix(f.alb, vec3(0.040, 0.068, 0.020), farK * 0.75); f.alb *= 1.55; g = blend(g, f, fw); }
    float mw = smoothstep(0.10, 0.24, slope + (mz2.a - 0.5) * 0.20) * (1.0 - rockW); if (mw > 0.01) g = blend(g, planar(vWp.xz / 4.5, 3.0, nW, bump), mw * 0.8);
    float pw = smoothstep(0.30, 0.66, mk.b + (mz2.r - 0.5) * 0.40); if (pw > 0.01) g = blend(g, planar(uvN, 5.0, nW, bump), pw);
    float sw = smoothstep(0.42, 0.72, mk.g + (mz2.b - 0.5) * 0.30); if (sw > 0.01) { Surf r = planar(vWp.xz / 2.6, 4.0, nW, bump * 1.2); float wet = smoothstep(0.72, 0.95, mk.g); r.alb *= mix(1.0, 0.45, wet); r.rough *= mix(1.0, 0.45, wet); g = blend(g, r, sw); }
    sf = g;
  }
  if (rockW > 0.01) { Surf c = cliff(vWp, nW, jd, mk.r); float ledge = smoothstep(0.62, 0.86, nW.y + (mz2.g - 0.5) * 0.35); c.alb = mix(c.alb, vec3(0.075, 0.115, 0.030) * (0.6 + mz2.r), ledge * 0.85); if (rockW < 0.99) sf = blend(sf, c, rockW); else sf = c; }
  sf.ao *= mix(0.45, 1.0, mk.a);
  float cap = smoothstep(560.0, 760.0, vWp.y + mz.r * 160.0) * smoothstep(0.52, 0.78, nW.y + (mz2.r - 0.5) * 0.3); sf.alb = mix(sf.alb, vec3(0.80, 0.86, 0.93), cap); sf.rough = mix(sf.rough, 0.6, cap);`,
  'vWp = transformed; vWn = normal;');
}

export function rockMaterial(tex: SurfaceTextures, grassy: boolean): MeshStandardMaterial {
  return patchSurface(new MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: true }), { ...tex, uIsland: { value: grassy ? 1 : 0 } }, 'rock', /* glsl */ `
  vec3 nW = normalize(vWn); vec4 mz2 = texture2D(uNoise, vWp.xz * 0.045); sf = cliff(vWp, nW, jd, 0.4);
  float mossy = smoothstep(0.52, 0.82, nW.y + (mz2.g - 0.5) * 0.55); vec2 muv = vWp.xz / 3.2; Surf m = planar(muv, uIsland > 0.5 ? 0.0 : 3.0, nW, 0.7); m.alb *= mix(vec3(1.4, 1.75, 1.15), vec3(2.0, 1.85, 1.15), mz2.r); sf = blend(sf, m, mossy * 0.95);
  sf.ao *= mix(0.42, 1.0, smoothstep(0.25, 0.75, vColor.r));`,
  `mat4 rm = modelMatrix;
   #ifdef USE_INSTANCING
     rm = modelMatrix * instanceMatrix;
   #endif
   vWp = (rm * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(rm) * normal);`);
}
