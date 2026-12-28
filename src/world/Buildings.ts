import { Group, LOD, Matrix4, Mesh, MeshStandardMaterial, TorusGeometry, Vector3, type BufferGeometry, type Texture } from 'three';
import { meshes, type Assets } from '../core/Assets';
import { shared, worldMaterial } from '../rendering/shared';
import { bakeGeometry } from './Scatter';
import type { WorldData } from './WorldData';

interface Placement { type: string; x: number; y: number; z: number; yaw: number; s: number }
export interface Solid { geometry: BufferGeometry; matrix: Matrix4; x: number; z: number }

const TYPE_AT: Record<string, [string, number, number]> = {
  // landmark: [model, scale, yaw facing override in radians or NaN to face the river]
  pavilion: ['pavilion', 1, 0], eastHall: ['hall', 1.15, NaN], eastTower: ['pagodaS', 1, NaN], eastCourt: ['hallS', 1.1, NaN], upperHall: ['hall', 1, NaN], westPagoda: ['pagoda', 1, NaN], westHall: ['hallS', 1.15, NaN], westGate: ['gate', 1, NaN],
  midPavilion: ['pavilion', 1, NaN], northHall: ['hall', 1.1, NaN], northTower: ['pagoda', 1.1, NaN], farPavilion: ['pagodaS', 1.1, NaN], celestial: ['hall', 1.9, 0], celestialGate: ['gate', 1.4, 0],
};

export class Buildings {
  readonly group = new Group();
  readonly solids: Solid[] = [];
  readonly footprints: { x: number; z: number; r: number }[] = [];
  private night: MeshStandardMaterial[] = [];
  private ring: Mesh;

  private constructor(kit: Map<string, [Mesh[], Mesh[]]>, data: WorldData) {
    const mats = new Map<string, MeshStandardMaterial>(), geo = new Map<Mesh, BufferGeometry>();
    const material = (m: MeshStandardMaterial) => {
      let r = mats.get(m.name);
      if (!r) {
        r = worldMaterial(new MeshStandardMaterial({ name: m.name, color: m.color, map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, roughness: m.roughness, metalness: m.metalness, metalnessMap: null, side: m.name === 'planks' || m.name === 'lattice' ? 2 : 0 }), { key: 'arch' });
        for (const t of [r.map, r.normalMap, r.roughnessMap] as (Texture | null)[]) if (t) t.anisotropy = 8;
        if (m.name === 'glow') { r.emissive.setRGB(1, 0.52, 0.2); r.emissiveIntensity = 0.4; this.night.push(r); }
        if (m.name === 'lattice') { r.emissiveMap = m.map; r.emissive.setRGB(1, 0.60, 0.28); r.emissiveIntensity = 0; this.night.push(r); }
        mats.set(m.name, r);
      }
      return r;
    };
    const place = (p: Placement) => {
      const lods = kit.get(p.type); if (!lods) throw new Error(`arch.glb: missing ${p.type}`);
      const lod = new LOD(); lod.position.set(p.x, p.y, p.z); lod.rotation.y = p.yaw; lod.scale.setScalar(p.s);
      lods.forEach((list, i) => {
        const g = new Group();
        for (const m of list) { let b = geo.get(m); if (!b) { b = bakeGeometry(m.geometry, m.matrixWorld); geo.set(m, b); } const o = new Mesh(b, material(m.material as MeshStandardMaterial)); o.castShadow = o.receiveShadow = true; g.add(o); if (i === 1 && !/gold|glow/.test(m.name)) { lod.updateMatrix(); this.solids.push({ geometry: b, matrix: lod.matrix.clone(), x: p.x, z: p.z }); } }
        lod.addLevel(g, i * 95 * p.s, 0.08);
      });
      lod.updateMatrixWorld(true); this.group.add(lod);
    };
    for (const [name, [type, s, yaw]] of Object.entries(TYPE_AT)) {
      const [lx, , z, r] = data.meta.landmarks[name], x = name === 'celestialGate' ? lx + 50 : lx, y = this.ground(data, x, z, Math.min(r, 9) * 0.8);
      const river = data.meta.river.reduce((b, q) => (Math.hypot(q[0] - x, q[1] - z) < Math.hypot(b[0] - x, b[1] - z) ? q : b)), face = Number.isNaN(yaw) ? Math.atan2(river[0] - x, river[1] + 60 - z) : yaw;
      place({ type, x, y: y - 0.05, z, yaw: face, s }); this.footprints.push({ x, z, r: (type.startsWith('hall') ? 12 : type === 'gate' ? 4 : 6.6) * s });
    }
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
    return new Buildings(kit, data);
  }

  private ground(data: WorldData, x: number, z: number, r: number) { let s = 0; for (let i = 0; i < 8; i++) s += data.coarseHeight(x + Math.cos(i * 0.785) * r, z + Math.sin(i * 0.785) * r); return s / 8; }

  update() {
    const n = shared.uNight.value; for (const m of this.night) m.emissiveIntensity = m.name === 'glow' ? 0.4 + n * 5 : n * 0.75;
    this.ring.rotation.z = shared.uTime.value * 0.02;
  }
}

export const facing = (from: Vector3, to: Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
