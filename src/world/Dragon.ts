import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { meshes, type Assets } from '../core/Assets';
import { worldMaterial } from '../rendering/shared';
import { bakeGeometry } from './Scatter';

const LEN = 62, N = 48, SCALE = 4.4;

/** Azure dragon circling Celestial Peak. The mesh is modelled straight and bent along a spline of spine points in the vertex shader. */
export class Dragon {
  readonly group = new Group();
  readonly head = new Vector3();
  private spine = Array.from({ length: N }, () => new Vector3());
  private s = 0;

  private constructor(parts: Mesh[], private center: Vector3) {
    for (const p of parts) {
      const src = p.material as MeshStandardMaterial, glow = src.name === 'eye' ? 6 : src.name === 'mane' ? 1.5 : 1.0;
      const mat = worldMaterial(new MeshStandardMaterial({ vertexColors: true, normalMap: src.normalMap, roughness: src.roughness, metalness: src.metalness, side: src.name === 'mane' ? 2 : 0 }), {
        key: `dragon-${src.name}`, uniforms: { uSpine: { value: this.spine }, uGlow: { value: glow } },
        edit: (s) => {
          s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
            uniform vec3 uSpine[${N}];
            vec3 sp(float t) { t = clamp(t, 0.0, ${N - 1}.0); int i = int(min(floor(t), ${N - 2}.0)); float f = t - float(i); vec3 a = uSpine[max(i - 1, 0)], b = uSpine[i], c = uSpine[i + 1], d = uSpine[min(i + 2, ${N - 1})]; return b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a))); }
            mat3 frame(float t) { vec3 f = normalize(sp(t - 0.5) - sp(t + 0.5)); vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f)); return mat3(r, cross(f, r), f); }`)
            .replace('#include <beginnormal_vertex>', `float dt0 = -position.z / ${LEN}.0 * ${N - 1}.0; mat3 df = frame(dt0); vec3 objectNormal = df * normal;`)
            .replace('#include <begin_vertex>', `float hair = color.a * step(0.45, color.a); vec3 lp = position; lp.xy += vec2(sin(uTime * 2.6 + position.z * 0.55), cos(uTime * 2.1 + position.z * 0.7)) * hair * 0.16; vec3 transformed = sp(dt0) + df * vec3(lp.xy * ${SCALE.toFixed(2)}, 0.0);`);
          s.fragmentShader = s.fragmentShader.replace('vec3 jadeSun = vec3(0.0);', 'vec3 jadeSun = vec3(0.0); uniform float uGlow;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vColor.a * uGlow * vec3(0.75, 1.05, 1.25) * mix(1.0, 2.6, uNight);').replace('#include <opaque_fragment>', 'diffuseColor.a = 1.0;\n#include <opaque_fragment>');
        },
      });
      const m = new Mesh(bakeGeometry(p.geometry, p.matrixWorld), mat); m.frustumCulled = false; this.group.add(m);
    }
    this.update(0);
  }

  static async load(assets: Assets, center: Vector3): Promise<Dragon> { const g = await assets.model('dragon'); g.scene.updateMatrixWorld(true); return new Dragon(meshes(g.scene), center); }

  private path(s: number, out: Vector3) {
    const a = s / 175, r = 215 + 50 * Math.sin(a * 0.73 + 1), c = this.center;
    return out.set(c.x + Math.cos(a) * r + 9 * Math.sin(s / 27), c.y + 20 + 58 * Math.sin(a * 0.61) + 11 * Math.sin(s / 24), c.z + 60 + Math.sin(a) * r * 0.82 + 9 * Math.cos(s / 31));
  }

  update(dt: number) {
    this.s += dt * 24; const step = (LEN * SCALE) / (N - 1);
    for (let i = 0; i < N; i++) this.path(this.s - i * step, this.spine[i]);
    this.head.copy(this.spine[0]);
  }
}
