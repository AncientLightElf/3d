import { Color, Group, LOD, Matrix4, Mesh, MeshStandardMaterial, TorusGeometry, Vector3, type BufferGeometry, type Texture } from 'three';
import { meshes, type Assets } from '../core/Assets';
import { shared, worldMaterial } from '../rendering/shared';
import { bakeGeometry } from './Scatter';
import type { WorldData } from './WorldData';

interface Placement { type: string; x: number; y: number; z: number; yaw: number; s: number }
export interface Solid { geometry: BufferGeometry; matrix: Matrix4; x: number; z: number }

/** Clearance radius of a model at scale 1. */
export const size = (type: string) => (type.startsWith('hall') ? 12 : type === 'gate' ? 4 : type === 'lantern' ? 0.5 : 6.6);
const DARK: Record<string, Color> = { stone: new Color(0.16, 0.13, 0.13), tile: new Color(0.10, 0.07, 0.08), ridge: new Color(0.12, 0.06, 0.06), lacquer: new Color(0.42, 0.05, 0.05), wood: new Color(0.14, 0.09, 0.09), planks: new Color(0.16, 0.11, 0.11), lattice: new Color(0.35, 0.12, 0.10) };
const JADE: Record<string, Color> = { tile: new Color(0.55, 1.05, 1.15), lacquer: new Color(0.42, 0.75, 0.80), ridge: new Color(0.8, 1.0, 1.05) };

const TYPE_AT: Record<string, [string, number, number]> = {
  // landmark: [model, scale, yaw facing override in radians or NaN to face the river]
  pavilion: ['pavilion', 1, 0], eastHall: ['hall', 1.15, NaN], eastTower: ['pagodaS', 1, NaN], eastCourt: ['hallS', 1.1, NaN], upperHall: ['hall', 1, NaN], westPagoda: ['pagoda', 1, NaN], westHall: ['hallS', 1.15, NaN], westGate: ['gate', 1, NaN],
  midPavilion: ['pavilion', 1, NaN], northHall: ['hall', 1.1, NaN], northTower: ['pagoda', 1.1, NaN], farPavilion: ['pagodaS', 1.1, NaN], celestial: ['hall', 1.9, 0], celestialGate: ['gate', 1.4, 0],
};

export type Tone = 'plain' | 'dark' | 'jade';
/** Sect grounds: landmark, direction of the entrance (radians) and buildings as [model, right, forward, turn, scale]. */
export const GROUNDS: Record<string, { face: number; tone?: Tone; list: [string, number, number, number, number][] }> = {
  qingyun: { face: -Math.PI / 2, tone: 'jade', list: [['hall', 0, -28, 0, 1.6], ['pagoda', -36, -12, 0, 1.05], ['pagoda', 36, -12, 0, 1.05], ['hallS', -28, 16, Math.PI / 2, 1], ['hallS', 28, 16, -Math.PI / 2, 1], ['gate', 0, 46, 0, 1.35], ...lanterns([10, 20, 30], 7)] },
  buddha: { face: Math.PI / 2, list: [['pagoda', -40, -16, 0, 1.1], ['pagoda', 40, -16, 0, 1.1], ['hallS', -30, 14, Math.PI / 2, 1], ['hallS', 30, 14, -Math.PI / 2, 1], ['gate', 0, 46, 0, 1.3], ...lanterns([0, 11, 22, 33], 7.5)] },
  hehuan: { face: -Math.PI / 2, list: [['hallS', 0, -26, 0, 1.35], ['pavilion', -26, -6, 0, 0.95], ['pavilion', 26, -6, 0, 0.95], ['pagodaS', -34, -34, 0, 1], ['pavilion', 14, 26, 0, 0.8], ['gate', 0, 46, 0, 1.15], ...lanterns([4, 15, 34], 6)] },
  lavaHeart: { face: -1.9, tone: 'dark', list: [['hall', 0, -14, 0, 1.55], ['pagodaS', -30, -10, 0, 1.15], ['pagodaS', 30, -10, 0, 1.15], ['gate', 0, 40, 0, 1.4], ...lanterns([6, 18, 30], 9)] },
};
function lanterns(rows: number[], gap: number): [string, number, number, number, number][] { return rows.flatMap((b) => [-1, 1].map((q): [string, number, number, number, number] => ['lantern', q * gap, b, 0, 1.15])); }
/** Turns a sect's local coordinates (right, forward) into world x, z. */
export const local = (c: readonly number[], face: number, right: number, forward: number): [number, number] => [c[0] + Math.cos(face) * right + Math.sin(face) * forward, c[2] - Math.sin(face) * right + Math.cos(face) * forward];

export interface Placed { lod: LOD; solids: Solid[] }

export class Buildings {
  readonly group = new Group();
  readonly solids: Solid[] = [];
  readonly footprints: { x: number; z: number; r: number }[] = [];
  readonly lamps: Vector3[] = [];
  private night: MeshStandardMaterial[] = [];
  private ring: Mesh;
  private mats = new Map<string, MeshStandardMaterial>();
  private geo = new Map<Mesh, BufferGeometry>();

  /** Shared building material; `tone` recolours it for a sect. */
  material(name: string, tone: Tone = 'plain'): MeshStandardMaterial {
    const id = `${name}-${tone}`; let r = this.mats.get(id); if (r) return r;
    const m = this.sources.get(name); if (!m) throw new Error(`arch.glb: missing material ${name}`);
    r = worldMaterial(new MeshStandardMaterial({ name: m.name, color: m.color, map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, roughness: m.roughness, metalness: m.metalness, metalnessMap: null, side: name === 'planks' || name === 'lattice' ? 2 : 0 }), { key: 'arch' });
    for (const t of [r.map, r.normalMap, r.roughnessMap] as (Texture | null)[]) if (t) t.anisotropy = 8;
    if (tone === 'dark' && name !== 'glow' && name !== 'gold') r.color.multiply(DARK[name] ?? DARK.stone); if (tone === 'jade' && JADE[name]) r.color.multiply(JADE[name]);
    if (name === 'glow') { if (tone === 'dark') r.emissive.setRGB(1, 0.12, 0.04); else r.emissive.setRGB(1, 0.52, 0.2); r.emissiveIntensity = 0.4; this.night.push(r); }
    if (name === 'lattice') { r.emissiveMap = m.map; if (tone === 'dark') r.emissive.setRGB(1, 0.10, 0.03); else r.emissive.setRGB(1, 0.60, 0.28); r.emissiveIntensity = 0; this.night.push(r); }
    this.mats.set(id, r); return r;
  }

  /** Adds a building model; the caller decides whether its colliders are registered. */
  place(type: string, x: number, y: number, z: number, yaw: number, s: number, tone: Tone = 'plain'): Placed {
    const lods = this.kit.get(type); if (!lods) throw new Error(`arch.glb: missing ${type}`);
    const lod = new LOD(), solids: Solid[] = []; lod.position.set(x, y, z); lod.rotation.y = yaw; lod.scale.setScalar(s);
    lods.forEach((list, i) => {
      const g = new Group();
      for (const m of list) { let b = this.geo.get(m); if (!b) { b = bakeGeometry(m.geometry, m.matrixWorld); this.geo.set(m, b); } const o = new Mesh(b, this.material((m.material as MeshStandardMaterial).name, tone)); o.castShadow = o.receiveShadow = true; g.add(o); if (i === 1 && !/gold|glow/.test(m.name)) { lod.updateMatrix(); solids.push({ geometry: b, matrix: lod.matrix.clone(), x, z }); } }
      lod.addLevel(g, i * 95 * s, 0.08);
    });
    lod.updateMatrixWorld(true); this.group.add(lod); return { lod, solids };
  }

  private constructor(private kit: Map<string, [Mesh[], Mesh[]]>, private sources: Map<string, MeshStandardMaterial>, data: WorldData) {
    const place = (p: Placement, tone?: Tone) => { this.solids.push(...this.place(p.type, p.x, p.y, p.z, p.yaw, p.s, tone).solids); if (p.type === 'lantern') this.lamps.push(new Vector3(p.x, p.y + 1.5 * p.s, p.z)); };
    for (const [name, [type, s, yaw]] of Object.entries(TYPE_AT)) {
      const [lx, , z, r] = data.meta.landmarks[name], x = name === 'celestialGate' ? lx + 50 : lx, y = this.ground(data, x, z, Math.min(r, 9) * 0.8);
      const river = data.meta.river.reduce((b, q) => (Math.hypot(q[0] - x, q[1] - z) < Math.hypot(b[0] - x, b[1] - z) ? q : b)), face = Number.isNaN(yaw) ? Math.atan2(river[0] - x, river[1] + 60 - z) : yaw;
      place({ type, x, y: y - 0.05, z, yaw: face, s }); this.footprints.push({ x, z, r: size(type) * s });
    }
    for (const [name, g] of Object.entries(GROUNDS)) for (const [type, a, b, turn, s] of g.list) { const [x, z] = local(data.meta.landmarks[name], g.face, a, b); place({ type, x, y: this.ground(data, x, z, Math.min(size(type) * s * 0.7, 9)) - 0.06, z, yaw: g.face + turn, s }, g.tone); this.footprints.push({ x, z, r: size(type) * s }); }
    const [cx, , cz] = data.meta.landmarks.celestial, cy = this.ground(data, cx, cz, 8);
    for (const s of [-1, 1]) place({ type: 'pagodaS', x: cx + s * 30, y: this.ground(data, cx + s * 30, cz + 6, 5) - 0.2, z: cz + 6, yaw: 0, s: 1.15 });
    data.meta.bridges.forEach(([x0, z0, x1, z1, y], i) => { place({ type: `bridge${i}`, x: x0, y, z: z0, yaw: -Math.atan2(z1 - z0, x1 - x0), s: 1 }); });
    const [px, , pz] = data.meta.landmarks.pavilion, [sx, , sz] = data.meta.landmarks.spawn;
    for (const [x, z] of [[px - 3.4, pz + 9.6], [px + 3.4, pz + 9.6], [px - 3.4, pz - 9.6], [px + 3.4, pz - 9.6], [sx + 9, sz + 16], [sx + 17, sz + 34], [sx + 30, sz + 58]]) { place({ type: 'lantern', x, y: data.coarseHeight(x, z) - 0.05, z, yaw: x, s: 1.05 }); this.footprints.push({ x, z, r: 0.5 }); }

    this.ring = new Mesh(new TorusGeometry(58, 1.5, 10, 160), worldMaterial(new MeshStandardMaterial({ color: 0x9a7a3c, metalness: 0.85, roughness: 0.34, emissive: 0x7ec8ff, emissiveIntensity: 0.55 }), {
      key: 'ring', edit: (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRing;').replace('#include <emissivemap_fragment>', 'float seg = abs(fract(vRing.x * 72.0) - 0.5); totalEmissiveRadiance *= smoothstep(0.10, 0.02, abs(fract(vRing.y * 2.0) - 0.5)) * smoothstep(0.42, 0.36, seg) * (2.2 + sin(uTime * 0.8 + vRing.x * 25.0));'); },
    }));
    this.ring.position.set(cx, cy + 40, cz - 16); this.ring.castShadow = true; this.group.add(this.ring);
  }

  static async load(assets: Assets, data: WorldData): Promise<Buildings> {
    const g = await assets.model('arch'), kit = new Map<string, [Mesh[], Mesh[]]>(); g.scene.updateMatrixWorld(true);
    for (const m of meshes(g.scene)) { const [, type, , lod] = /^([^_]+)_(\w+)_lod(\d)$/.exec(m.name)!; const e = kit.get(type) ?? [[], []]; e[Number(lod)].push(m); kit.set(type, e as [Mesh[], Mesh[]]); }
    const sources = new Map(meshes(g.scene).map((m) => [(m.material as MeshStandardMaterial).name, m.material as MeshStandardMaterial])); return new Buildings(kit, sources, data);
  }

  private ground(data: WorldData, x: number, z: number, r: number) { let s = 0; for (let i = 0; i < 8; i++) s += data.coarseHeight(x + Math.cos(i * 0.785) * r, z + Math.sin(i * 0.785) * r); return s / 8; }

  update() {
    const n = shared.uNight.value; for (const m of this.night) m.emissiveIntensity = m.name === 'glow' ? 0.4 + n * 5 : n * 0.75;
    this.ring.rotation.z = shared.uTime.value * 0.02;
  }
}

export const facing = (from: Vector3, to: Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
