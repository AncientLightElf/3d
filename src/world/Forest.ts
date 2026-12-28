import { DoubleSide, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Mesh, type Texture, type WebGLRenderer } from 'three';
import { meshes, type Assets } from '../core/Assets';
import { fbm2, rng, smoothstep } from '../core/math';
import type { Quality } from '../core/Quality';
import { worldMaterial } from '../rendering/shared';
import { Impostors } from './Impostors';
import { bakeGeometry, Scatter, type Part, type ScatterType } from './Scatter';
import type { WorldData } from './WorldData';

const TREES = ['pineA', 'pineB', 'pineC', 'bonsai', 'firA', 'firB', 'oakA', 'ashA', 'ashB', 'mapleA', 'mapleB', 'blossomA', 'blossomB', 'ginkgo', 'blood'];
/** Garden varieties: source tree and leaf colour. */
export const TINTS: Record<string, [string, [number, number, number]]> = { blossomA: ['mapleA', [1.0, 0.42, 0.48]], blossomB: ['ashA', [1.0, 0.62, 0.66]], ginkgo: ['ashB', [1.0, 0.56, 0.02]], blood: ['oakA', [0.55, 0.03, 0.05]] };
export type TreeSpot = { kind: string; p: Vector3; s: number };
const SHRUBS = ['shrubA', 'shrubB'];
const WIND = 'windOffset(jo, color.r * 0.55, color.b + fract(jo.x * 0.37 + jo.z * 0.21))';
const UP = new Vector3(0, 1, 0);

/** Procedurally placed trees and shrubs with mesh LODs near the camera and lit impostors beyond. */
export class Forest {
  readonly trees: Scatter;
  readonly shrubs: Scatter;
  readonly impostors: Impostors;
  /** Bark and foliage for the world tree. */
  giant!: { bark: Part; crown: Part };

  private constructor(gl: WebGLRenderer, types: ScatterType[], data: WorldData, extra: (add: (kind: string, p: Vector3, s: number) => void) => void) {
    this.trees = new Scatter(types.slice(0, TREES.length)); this.shrubs = new Scatter(types.slice(TREES.length));
    this.populate(data);
    extra((kind, p, s) => this.plant(TREES.indexOf(kind), p.x, p.y, p.z, s, p.x * 3.1 + p.z));
    this.impostors = new Impostors(gl, this.trees.types, this.trees.items);
  }

  static async load(gl: WebGLRenderer, assets: Assets, data: WorldData, extra: (add: (kind: string, p: Vector3, s: number) => void) => void): Promise<Forest> {
    const g = await assets.model('flora'), byName = new Map<string, Mesh>(), mats = new Map<string, MeshStandardMaterial>();
    g.scene.updateMatrixWorld(true);
    for (const m of meshes(g.scene)) byName.set(m.name, m);
    const material = (src: MeshStandardMaterial, tint?: [number, number, number]): MeshStandardMaterial => {
      const leaf = src.name.startsWith('leaf'), id = tint && leaf ? `${src.name}-${tint.join()}` : src.name; let m = mats.get(id);
      if (!m) {
        for (const t of [src.map, src.normalMap] as (Texture | null)[]) if (t) t.anisotropy = 4;
        m = worldMaterial(new MeshStandardMaterial({ name: src.name, map: src.map, normalMap: src.normalMap, roughness: leaf ? 0.72 : 0.92, metalness: 0, side: leaf ? DoubleSide : 0, alphaTest: leaf ? 0.38 : 0, vertexColors: true }), {
          wind: WIND, translucency: leaf ? 1.15 : 0, key: leaf ? (tint ? 'leaf-tint' : 'leaf') : 'bark', uniforms: { uTint: { value: new Vector3(...(tint ?? [1, 1, 1])) } },
          edit: (s) => {
            s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n vTint = fract(sin(instanceMatrix[3].x * 12.9 + instanceMatrix[3].z * 78.2) * 43758.5);\n#else\n vTint = 0.5;\n#endif');
            s.fragmentShader = s.fragmentShader.replace('vec3 jadeSun = vec3(0.0);', 'vec3 jadeSun = vec3(0.0); varying float vTint; uniform vec3 uTint;')
              .replace('#include <color_fragment>', leaf ? `${tint ? 'diffuseColor.rgb = uTint * (0.16 + 3.2 * dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));' : ''} float nearCam = length(vViewPosition); if (nearCam < 2.6 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > smoothstep(0.9, 2.6, nearCam)) discard; diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.80) * mix(vec3(0.68, 0.80, 0.78), vec3(1.08, 1.02, 0.86), vTint) * (0.82 + 0.36 * vColor.b);` : '')
              .replace('#include <normal_fragment_begin>', leaf ? '#include <normal_fragment_begin>\n normal *= faceDirection;' : '#include <normal_fragment_begin>')
              .replace('#include <aomap_fragment>', leaf ? 'reflectedLight.indirectDiffuse *= vColor.g; reflectedLight.directDiffuse *= mix(0.5, 1.0, vColor.g); reflectedLight.indirectSpecular *= vColor.g * 0.35;' : 'reflectedLight.indirectDiffuse *= 0.75;');
          },
        });
        if (leaf) m.alphaToCoverage = true;
        if (tint && leaf) m.userData.tint = tint; mats.set(id, m);
      }
      return m;
    };
    const baked = new Map<string, BufferGeometry>(), part = (name: string, tint?: [number, number, number]): Part => { const m = byName.get(name); if (!m) throw new Error(`flora.glb: missing ${name}`); let g = baked.get(name); if (!g) { g = bakeGeometry(m.geometry, m.matrixWorld); baked.set(name, g); } return { geometry: g, material: material(m.material as MeshStandardMaterial, tint) }; };
    const types = [...TREES, ...SHRUBS].map((n): ScatterType => { const [src, tint] = TINTS[n] ?? [n, undefined]; return { name: n, lods: [[part(`${src}_wood_lod0`), part(`${src}_leaf_lod0`, tint)], [part(`${src}_wood_lod1`), part(`${src}_leaf_lod1`, tint)]], capacity: n.startsWith('shrub') ? [260, 900] : [90, 520], shadow: true }; });
    const f = new Forest(gl, types, data, extra); f.giant = { bark: part('oakA_wood_lod0'), crown: part('ashB_leaf_lod1', [0.10, 0.62, 0.40]) }; return f;
  }

  private plant(type: number, x: number, y: number, z: number, s: number, seed: number) {
    const q = new Quaternion().setFromAxisAngle(UP, seed * 2.4);
    this.trees.add(type, x, y, z, q, s, 1);
  }

  private populate(data: WorldData) {
    const r = rng(2024), STEP = 7.4, H = data.half, q = new Quaternion();
    for (let gz = -H; gz < H; gz += STEP) for (let gx = -H; gx < H; gx += STEP) {
      const x = gx + r() * STEP, z = gz + r() * STEP, pick = r(), roll = r(), size = r();
      const h = data.coarseHeight(x, z); if (h < -20) continue;
      const f = data.forest(x, z), [, ny] = data.normal(x, z, 5), water = data.waterLevel(x, z); if (h < water + 0.7 || data.path(x, z) > 0.22 || ny < 0.52 || data.caveDepth(x, z) > -6 || data.hell(x, z) > 0.3) continue;
      const near = data.landmarkClear(x, z); if (near < 1) continue;
      const open = 0.022 * smoothstep(0.55, 0.8, ny), density = Math.max(open, f * 0.80); 
      if (roll > density) { if (roll < density + 0.10 && ny > 0.62 && h < 480) { q.setFromAxisAngle(UP, pick * 40); this.shrubs.add(pick < 0.6 ? 0 : 1, x, data.height(x, z) - 0.05, z, q, 0.7 + size * 1.1, 0.2); } continue; }
      const cold = smoothstep(190, 330, h + (fbm2(x / 90, z / 90, 2, 9) - 0.5) * 120), maple = fbm2(x / 75, z / 75, 3, 31), conifer = fbm2(x / 130, z / 130, 3, 14) + cold * 0.6 + (ny < 0.72 ? 0.25 : 0);
      let t: number;
      if (maple > 0.63 && cold < 0.8) t = pick < 0.55 ? 9 : 10;
      else if (conifer > 0.52) t = ny < 0.68 ? (pick < 0.6 ? 1 : 3) : pick < 0.30 ? 0 : pick < 0.45 ? 1 : pick < 0.62 ? 2 : pick < 0.85 ? 4 : 5;
      else t = pick < 0.30 ? 6 : pick < 0.62 ? 7 : pick < 0.9 ? 8 : 2;
      this.plant(t, x, h - 0.25 - (1 - ny) * 0.8, z, (0.72 + size * 0.62) * (1 - cold * 0.22), pick * 97);
    }
  }

  setQuality(q: Quality) { this.impostors.setRange(q.treeMid - 6, q.treeFar); this.trees.invalidate(); this.shrubs.invalidate(); }

  update(cam: Vector3, dir: Vector3, q: Quality) {
    this.trees.update(cam, dir, q.treeNear, q.treeMid, () => q.treeMid);
    this.shrubs.update(cam, dir, q.treeNear * 0.6, q.treeMid * 0.75, () => q.treeMid * 0.75);
  }
}
