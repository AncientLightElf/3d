import {
  Color, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, RedFormat, RepeatWrapping, RGBAFormat, ShaderChunk, UnsignedByteType, Vector3, Vector4,
  type IUniform, type Material, type WebGLProgramParametersWithUniforms,
} from 'three';
import { rng } from '../core/math';

/** Tileable value-noise in four channels (two octaves of fbm each at different frequencies). */
export function noiseTexture(n = 256): DataTexture {
  const d = new Uint8Array(n * n * 4), r = rng(77);
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(n * n);
    let amp = 1;
    for (let f = c < 2 ? 4 : 8, o = 0; o < 5; o++, f *= 2, amp *= 0.52) {
      const g = Float32Array.from({ length: f * f }, () => r());
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = (x / n) * f, v = (y / n) * f, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), i1 = (i + 1) % f, j1 = (j + 1) % f;
        acc[y * n + x] += amp * ((g[j * f + i] * (1 - s) + g[j * f + i1] * s) * (1 - t) + (g[j1 * f + i] * (1 - s) + g[j1 * f + i1] * s) * t);
      }
    }
    let lo = 1e9, hi = -1e9;
    for (const v of acc) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < acc.length; i++) d[i * 4 + c] = ((acc[i] - lo) / (hi - lo)) * 255;
  }
  const t = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export const SUN_MAP = 512;
const sunMap = new DataTexture(new Uint16Array(SUN_MAP * SUN_MAP), SUN_MAP, SUN_MAP, RedFormat, HalfFloatType);
sunMap.minFilter = sunMap.magFilter = LinearFilter;

/** Point lights evaluated by every world material; the closest ones are picked each frame. */
export const LAMPS = 5;

/** Uniforms shared by every world material, the sky, water and post passes. Mutate `.value` only. */
export const shared = {
  uTime: { value: 0 },
  uSunDir: { value: new Vector3(0.4, 0.6, 0.3).normalize() },
  uSunColor: { value: new Color(1, 0.95, 0.85) },
  uSkyColor: { value: new Color(0.35, 0.5, 0.75) },
  uHorizonColor: { value: new Color(0.7, 0.8, 0.9) },
  uSunMap: { value: sunMap },
  uNoise: { value: noiseTexture() },
  uWind: { value: new Vector4(0.8, 0.6, 1, 0) },
  uWorldSize: { value: 4096 },
  uPlayer: { value: new Vector3() },
  uNight: { value: 0 },
  uMist: { value: 1 },
  /** 0..1 how far the camera is inside the demon realm and the dwarf cavern. */
  uHell: { value: 0 },
  uCave: { value: 0 },
  /** Lava lake: centre x, z, radius, surface height. */
  uLava: { value: new Vector4(0, 0, 1, -1e4) },
  /** Dwarf cavern: centre x, z, floor height, facing; then hall radius, tunnel half width, tunnel end. */
  uDelve: { value: new Vector4(0, 0, -1e4, 0) },
  uDelveSize: { value: new Vector3(1, 1, 1) },
  /** Nearest lamps: position and radius, colour. */
  uLampPos: { value: Array.from({ length: LAMPS }, () => new Vector4(0, -1e5, 0, 1)) },
  uLampCol: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
  uViewInv: { value: new Matrix4() },
} satisfies Record<string, IUniform>;

/** GLSL available to all world shaders. */
export const WORLD_GLSL = /* glsl */ `
#define LAMPS ${LAMPS}
uniform float uTime, uWorldSize, uNight, uMist, uHell, uCave;
uniform vec3 uDelveSize; uniform vec4 uLava, uDelve, uLampPos[LAMPS]; uniform vec3 uLampCol[LAMPS];
uniform vec3 uSunDir, uSunColor, uSkyColor, uHorizonColor, uPlayer;
uniform vec4 uWind;
uniform sampler2D uSunMap, uNoise;
float terrainSun(vec3 p) {
  vec2 uv = p.xz / uWorldSize + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  return smoothstep(-5.0, 7.0, p.y - texture2D(uSunMap, uv).r + 4.0);
}
float hellAt(vec3 p) { return smoothstep(uLava.z + 26.0, uLava.z - 46.0, distance(p.xz, uLava.xy)); }
float cloudSun(vec3 p) {
  vec2 q = (p.xz - uSunDir.xz * (p.y / max(uSunDir.y, 0.2))) * 0.00055 + uTime * vec2(0.0016, 0.0009);
  return mix(0.42, 1.0, smoothstep(0.30, 0.56, texture2D(uNoise, q).r * 0.72 + texture2D(uNoise, q * 3.1).g * 0.28));
}
vec3 windOffset(vec3 p, float w, float phase) {
  float gust = texture2D(uNoise, p.xz * 0.006 - uTime * uWind.xy * 0.035).r;
  float s = sin(uTime * 1.3 + phase * 6.28 + dot(p.xz, vec2(0.11, 0.07))), f = sin(uTime * 4.7 + phase * 19.0 + p.y * 1.3 + p.x * 0.9);
  return vec3(uWind.x, -0.12, uWind.y) * uWind.z * w * ((gust * 1.5 - 0.35) + s * 0.30) + vec3(f, f * 0.5, -f) * w * 0.10 * (0.4 + gust);
}
`;

let patched = false;
/** Lets world materials attenuate the sun with large-scale terrain and cloud shadows. */
export function patchLightChunks() {
  if (patched) return;
  patched = true;
  const src = ShaderChunk.lights_fragment_begin, key = 'getSunLightInfo( sunLight, directLight );', at = src.indexOf(key), call = src.indexOf('RE_Direct( directLight', at);
  if (at < 0 || call < 0) throw new Error('Unsupported three.js revision: sun light chunk not found');
  ShaderChunk.lights_fragment_begin = `${src.slice(0, call)}
    #ifdef JADE
      { vec3 jadeP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz; directLight.color *= terrainSun(jadeP) * cloudSun(jadeP); jadeSun = directLight.color; }
    #endif
    ${src.slice(call)}
    #ifdef JADE
      { vec3 jw = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, jn = (vec4(normal, 0.0) * viewMatrix).xyz;
        for (int i = 0; i < LAMPS; i++) { vec3 ld = uLampPos[i].xyz - jw; float l2 = dot(ld, ld), k = 1.0 - l2 / (uLampPos[i].w * uLampPos[i].w); if (k > 0.0) reflectedLight.directDiffuse += uLampCol[i] * diffuseColor.rgb * k * k * (0.35 + 0.65 * max(dot(jn, ld) * inversesqrt(l2), 0.0)) / (1.0 + l2 * 0.05); } }
    #endif`;
}

type Shader = WebGLProgramParametersWithUniforms;
export interface WorldPatch {
  /** Vertex: `wind` expects vertex colour r=weight b=phase (or a custom expression). */
  wind?: string;
  /** Adds light transmitted through thin foliage/cloth. */
  translucency?: number;
  uniforms?: Record<string, IUniform>;
  key?: string;
  edit?: (s: Shader) => void;
}

/** Installs shared uniforms and optional effects on a built-in lit material. */
export function worldMaterial<T extends Material>(mat: T, patch: WorldPatch = {}): T {
  mat.defines = { ...(mat.defines ?? {}), JADE: '' };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, patch.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WORLD_GLSL}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${WORLD_GLSL}\nvec3 jadeSun = vec3(0.0);`);
    if (patch.wind) {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { mat4 jm = modelMatrix;
        #ifdef USE_INSTANCING
          jm = modelMatrix * instanceMatrix;
        #endif
        vec3 jw = (jm * vec4(transformed, 1.0)).xyz, jo = jm[3].xyz; vec3 off = ${patch.wind}; mat3 j3 = mat3(jm); transformed += (off * j3) / max(dot(j3[0], j3[0]), 1e-4); }`);
    }
    if (patch.translucency) {
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 jl = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz); float jt = pow(saturate(dot(normalize(-vViewPosition), jl)), 3.0) * 0.85 + 0.28 * saturate(-dot(normal, jl)); reflectedLight.directDiffuse += jadeSun * diffuseColor.rgb * jt * ${patch.translucency.toFixed(2)} * RECIPROCAL_PI; }`);
    }
    patch.edit?.(s);
  };
  const key = `${patch.key ?? ''}|${patch.wind ?? ''}|${patch.translucency ?? 0}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}
