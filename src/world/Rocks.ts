import { Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { meshes, type Assets } from '../core/Assets';
import { noise2, rng, smoothstep } from '../core/math';
import type { Quality } from '../core/Quality';
import { bakeGeometry, Scatter, type Part } from './Scatter';
import { rockMaterial, type SurfaceTextures } from './surface';
import type { WorldData } from './WorldData';

const TYPES = ['boulder0', 'boulder1', 'boulder2', 'slab0', 'cliff0', 'cliff1', 'cliff2', 'spire0', 'spire1'];
/** Floating islands: x, altitude, z, scale, yaw, model */
export const ISLANDS: [number, number, number, number, number, string][] = [
  [-330, 372, -640, 1.7, 0.4, 'island0'], [330, 420, -760, 1.6, 2.1, 'island1'], [-600, 470, -980, 2.2, 1.2, 'island0'], [640, 505, -1010, 2.4, 4.0, 'island0'],
  [-170, 285, -330, 1.1, 3.0, 'island2'], [225, 318, -480, 1.2, 0.9, 'island1'], [-330, 610, -1330, 1.6, 5.1, 'island1'], [430, 660, -1420, 2.0, 0.2, 'island1'], [-640, 380, -330, 1.4, 2.6, 'island1'], [700, 380, -420, 1.5, 1.7, 'island0'],
];
const UP = new Vector3(0, 1, 0);

/** Boulders, cliff buttresses on steep ground, spires and floating islands. All share the triplanar rock surface. */
export class Rocks {
  readonly group = new Group();
  readonly scatter: Scatter;
  readonly islands: Mesh[] = [];

  private constructor(readonly parts: Map<string, Part[]>, data: WorldData, tex: SurfaceTextures) {
    this.scatter = new Scatter(TYPES.map((n) => { const p = parts.get(n)!, big = n.startsWith('cliff') || n.startsWith('spire'); return { name: n, lods: p.map((q) => [q]), capacity: big ? [40, 120, 900] : [120, 700], shadow: true }; }));
    this.group.add(this.scatter.group);
    this.boulders(data); this.cliffs(data);
    const mat = rockMaterial(tex, true);
    for (const [x, y, z, s, yaw, name] of ISLANDS) {
      const m = new Mesh(parts.get(name)![0].geometry, mat);
      m.position.set(x, y, z); m.scale.setScalar(s); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true; m.updateMatrixWorld(true); this.islands.push(m); this.group.add(m);
    }
  }

  static async load(assets: Assets, data: WorldData, tex: SurfaceTextures): Promise<Rocks> {
    const g = await assets.model('rocks'), parts = new Map<string, Part[]>(), mat = rockMaterial(tex, false);
    g.scene.updateMatrixWorld(true);
    for (const m of meshes(g.scene)) {
      const [, name, lod] = /^(.*)_lod(\d)$/.exec(m.name)!;
      const p = parts.get(name) ?? []; p[Number(lod)] = { geometry: bakeGeometry(m.geometry, m.matrixWorld), material: mat }; parts.set(name, p);
    }
    return new Rocks(parts, data, tex);
  }

  private boulders(data: WorldData) {
    const r = rng(404), H = data.half, STEP = 11, q = new Quaternion(), tilt = new Quaternion();
    for (let gz = -H; gz < H; gz += STEP) for (let gx = -H; gx < H; gx += STEP) {
      const x = gx + r() * STEP, z = gz + r() * STEP, roll = r(), pick = r(), s0 = r(), h = data.coarseHeight(x, z);
      if (h < -20 || !data.landmarkClear(x, z) || data.path(x, z) > 0.3) continue;
      const [nx, ny, nz] = data.normal(x, z, 4), shore = data.shore(x, z), patch = smoothstep(0.55, 0.78, noise2(x / 38, z / 38, 12)), p = 0.012 + patch * 0.16 + (shore > 0.3 && shore < 0.95 ? 0.20 : 0) + (ny < 0.74 ? 0.10 : 0);
      if (roll > p || ny < 0.45) continue;
      const s = 0.35 + s0 ** 3 * 2.3 + patch * 0.4;
      q.setFromUnitVectors(UP, new Vector3(nx, ny, nz)).slerp(new Quaternion(), 0.45).multiply(tilt.setFromAxisAngle(UP, pick * 50));
      this.scatter.add(Math.min(3, Math.floor(pick * 4)), x, data.height(x, z) + s * 0.22, z, q, s, s);
    }
  }

  private cliffs(data: WorldData) {
    const r = rng(77), H = data.half, STEP = 21, q = new Quaternion();
    for (let gz = -H; gz < H; gz += STEP) for (let gx = -H; gx < H; gx += STEP) {
      const x = gx + r() * STEP, z = gz + r() * STEP, a = r(), b = r(), h = data.coarseHeight(x, z);
      if (h < -160 || !data.landmarkClear(x, z)) continue;
      const [nx, ny, nz] = data.normal(x, z, 7); if (ny > 0.56 || a > 0.46 || data.caveDepth(x, z) > -14) continue;
      let blocked = false; for (const f of data.meta.falls) for (let i = 0; i < f.pts.length; i += 5) if (Math.hypot(f.pts[i][0] - x, f.pts[i][2] - z) < f.width * 0.6 + 14) { blocked = true; break; }
      if (blocked) continue;
      const yaw = Math.atan2(nx, nz) + (b - 0.5) * 0.7, s = 0.55 + b * 0.75; q.setFromAxisAngle(UP, yaw);
      this.scatter.add(4 + Math.floor(b * 2.99), x - nx * 3.5 * s, h - 2 * s, z - nz * 3.5 * s, q, new Vector3(s * 1.1, s * (0.85 + a), s), 30 * s);
    }
    for (const [x, z, s, t] of [[-420, -1180, 1.6, 8], [-520, -1290, 2.1, 8], [560, -1240, 2.0, 8], [470, -1130, 1.3, 7], [690, -900, 1.7, 8], [-700, -760, 1.8, 8], [-620, 20, 1.2, 7], [760, 330, 1.5, 8], [-520, 480, 1.1, 7]] as const) this.scatter.add(t, x, data.coarseHeight(x, z) + 30 * s, z, q.setFromAxisAngle(UP, x), s, 60);
  }

  update(cam: Vector3, dir: Vector3, q: Quality) { this.scatter.update(cam, dir, q.treeNear, 1700, (it) => (it.type >= 4 ? 1700 : 60 + it.s * 75)); }
}

/** Points on top of a floating island, for planting trees. */
export function islandSpots(rocks: Rocks): { p: Vector3; kind: string; s: number }[] {
  const out: { p: Vector3; kind: string; s: number }[] = [], r = rng(9), kinds = ['pineB', 'pineA', 'mapleB', 'bonsai', 'pineC'], v = new Vector3(), inv = new Matrix4();
  for (const m of rocks.islands) {
    const g = m.geometry, pos = g.attributes.position, nor = g.attributes.normal, top: Vector3[] = []; inv.copy(m.matrixWorld);
    for (let i = 0; i < pos.count; i++) if (nor.getY(i) > 0.86 && pos.getY(i) > g.boundingBox!.max.y * 0.55) top.push(v.fromBufferAttribute(pos, i).clone());
    for (let i = 0, n = Math.round(9 + m.scale.x * g.boundingBox!.max.x * 0.34); i < n && top.length; i++) { const p = top[Math.floor(r() * top.length)].clone(); if (Math.hypot(p.x, p.z) > g.boundingBox!.max.x * 0.82) continue; out.push({ p: p.applyMatrix4(inv).add(new Vector3(0, -0.3, 0)), kind: kinds[Math.floor(r() * kinds.length)], s: 0.7 + r() * 0.5 }); }
  }
  return out;
}
