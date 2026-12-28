import { AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Group } from 'three';
import { rng } from '../core/math';
import type { Pipeline } from '../rendering/Pipeline';
import { shared, WORLD_GLSL } from '../rendering/shared';
import { TRANSLUCENT_GLSL } from './Water';

/** Spirit motes and drifting leaves, wrapped around the camera on the GPU. */
export class Particles {
  readonly group = new Group();
  constructor(pipe: Pipeline) {
    const geo = (n: number, seed: number) => {
      const g = new InstancedBufferGeometry(), p = new PlaneGeometry(1, 1), r = rng(seed); g.index = p.index; g.setAttribute('position', p.attributes.position);
      g.setAttribute('iS', new InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4)); g.instanceCount = n; return g;
    };
    const wrap = 'vec3 c = iS.xyz * B; c = c + drift; c = cameraPosition + mod(c - cameraPosition, B) - B * 0.5;';
    const mk = (vs: string, fs: string, add: boolean) => new ShaderMaterial({ uniforms: { ...shared, ...pipe.inputs }, vertexShader: WORLD_GLSL + vs, fragmentShader: WORLD_GLSL + TRANSLUCENT_GLSL + fs, transparent: true, depthTest: false, depthWrite: false, blending: add ? AdditiveBlending : NormalBlending });
    const motes = new Mesh(geo(420, 3), mk(`attribute vec4 iS; varying vec2 vQ; varying float vZ, vR; varying vec3 vP; void main() { vec3 B = vec3(56.0, 22.0, 56.0), drift = vec3(uTime * 0.35 + sin(uTime * 0.5 + iS.w * 40.0) * 1.2, sin(uTime * 0.33 + iS.w * 70.0) * 1.4 + uTime * 0.12, cos(uTime * 0.41 + iS.w * 55.0) * 1.2); ${wrap} vec4 m = viewMatrix * vec4(c, 1.0); m.xy += position.xy * (0.05 + 0.10 * iS.w); vQ = position.xy * 2.0; vZ = -m.z; vR = iS.w; vP = c; gl_Position = projectionMatrix * m; }`,
      'varying vec2 vQ; varying float vZ, vR; varying vec3 vP; void main() { float r = length(vQ); if (r > 1.0 || vZ > sceneDist(gl_FragCoord.xy / uRes)) discard; float tw = 0.5 + 0.5 * sin(uTime * (1.0 + vR * 2.0) + vR * 90.0), a = (pow(1.0 - r, 3.0) + smoothstep(0.25, 0.0, r) * 1.5) * tw * smoothstep(28.0, 14.0, vZ) * smoothstep(0.4, 2.0, vZ); vec3 c = mix(vec3(0.25, 0.75, 1.0), vec3(1.0, 0.82, 0.42), step(0.72, vR)); gl_FragColor = vec4(c * a * mix(0.9, 1.6, uNight), 1.0); }', true));
    const leaves = new Mesh(geo(90, 8), mk(`attribute vec4 iS; varying vec2 vQ; varying float vZ, vR, vL; varying vec3 vP; void main() { vec3 B = vec3(48.0, 20.0, 48.0), drift = vec3(uWind.x, 0.0, uWind.y) * uTime * 1.1 + vec3(sin(uTime + iS.w * 50.0), -uTime * (0.55 + iS.w * 0.4), cos(uTime * 0.8 + iS.w * 30.0)); ${wrap} float a = uTime * (1.0 + iS.w * 2.0) + iS.w * 60.0, b = uTime * 1.7 + iS.x * 40.0; vec3 u = vec3(cos(a), sin(b) * 0.6, sin(a)), v = normalize(cross(u, vec3(sin(b), 0.4, cos(b)))); vec3 q = c + (u * position.x + v * position.y * 0.62) * 0.085; vec4 m = viewMatrix * vec4(q, 1.0); vQ = position.xy * 2.0; vZ = -m.z; vR = iS.w; vL = abs(dot(normalize(cross(u, v)), uSunDir)); vP = q; gl_Position = projectionMatrix * m; }`,
      'varying vec2 vQ; varying float vZ, vR, vL; varying vec3 vP; void main() { vec2 uv = gl_FragCoord.xy / uRes; if (abs(vQ.y) > (1.0 - vQ.x * vQ.x) || vZ > sceneDist(uv)) discard; vec3 c = mix(vec3(0.42, 0.045, 0.02), vec3(0.36, 0.22, 0.04), vR); c *= (uSunColor * terrainSun(vP) * (0.25 + 0.6 * vL) * 0.32 + uSkyColor * 0.5); gl_FragColor = vec4(applyFog(c, uv), smoothstep(24.0, 14.0, vZ)); }', false));
    for (const m of [leaves, motes]) { m.frustumCulled = false; m.renderOrder = 5; this.group.add(m); }
  }
}
