import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from 'three';

export interface Part { geometry: BufferGeometry; material: Material }
export interface ScatterType { name: string; lods: Part[][]; capacity: number[]; shadow: boolean }
export interface Item { type: number; m: Matrix4; x: number; y: number; z: number; s: number; r: number; /** Felled trees are skipped until they grow back. */ hidden?: boolean }

const CELL = 64;
const v = new Vector3();

/** Static instances in a spatial hash; near instances are compacted into instanced LOD meshes as the camera moves. */
export class Scatter {
  readonly group = new Group();
  readonly items: Item[] = [];
  private cells = new Map<number, Item[]>();
  private mesh: InstancedMesh[][][];
  private lastPos = new Vector3(1e9, 0, 0);
  private lastDir = new Vector3();

  constructor(readonly types: ScatterType[]) {
    this.mesh = types.map((t) => t.lods.map((parts, lod) => parts.map((p) => {
      const m = new InstancedMesh(p.geometry, p.material, t.capacity[lod]);
      m.count = 0; m.frustumCulled = false; m.castShadow = t.shadow && lod < 2; m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; this.group.add(m);
      return m;
    })));
  }

  add(type: number, x: number, y: number, z: number, q: Quaternion, s: number | Vector3, r: number) {
    const sv = typeof s === 'number' ? v.set(s, s, s) : v.copy(s), it: Item = { type, m: new Matrix4().compose(new Vector3(x, y, z), q, sv), x, y, z, s: sv.y, r };
    this.items.push(it);
    const k = this.key(Math.floor(x / CELL), Math.floor(z / CELL)), c = this.cells.get(k);
    if (c) c.push(it); else this.cells.set(k, [it]);
  }

  private key(i: number, j: number) { return (i + 512) * 1024 + j + 512; }

  forNear(x: number, z: number, r: number, fn: (it: Item, d: number) => void) {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const c = this.cells.get(this.key(i, j));
      if (c) for (const it of c) { const d = Math.hypot(it.x - x, it.z - z); if (d < r) fn(it, d); }
    }
  }

  update(cam: Vector3, dir: Vector3, near: number, max: number, far: (it: Item) => number) {
    if (cam.distanceToSquared(this.lastPos) < 6 && dir.dot(this.lastDir) > 0.985) return;
    this.lastPos.copy(cam); this.lastDir.copy(dir);
    const n = this.types.map((t) => t.lods.map(() => 0));
    this.forNear(cam.x, cam.z, max, (it, d) => {
      const lim = far(it); if (d > lim || it.hidden) return;
      if (d > 45 + it.s * 8 && (it.x - cam.x) * dir.x + (it.z - cam.z) * dir.z < d * 0.25) return;
      const step = near * Math.max(1, it.r / 6), lod = d < step ? 0 : d < step * 2.6 || this.types[it.type].lods.length < 3 ? 1 : 2, c = n[it.type], cap = this.types[it.type].capacity[lod];
      if (c[lod] >= cap) return;
      for (const m of this.mesh[it.type][lod]) it.m.toArray(m.instanceMatrix.array, c[lod] * 16);
      c[lod]++;
    });
    this.mesh.forEach((lods, t) => lods.forEach((parts, l) => { for (const m of parts) { m.count = n[t][l]; m.visible = m.count > 0; if (m.visible) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } } }));
  }

  invalidate() { this.lastPos.set(1e9, 0, 0); }
}

/** Meshopt/quantized attributes are normalised ints with a node transform; bake that transform so instancing can ignore it. */
export function bakeGeometry(g: BufferGeometry, m: Matrix4): BufferGeometry {
  const out = new BufferGeometry(); out.setIndex(g.index);
  for (const [k, a] of Object.entries(g.attributes)) {
    if (k === 'color') { out.setAttribute(k, a); continue; }
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(k, new BufferAttribute(f, a.itemSize));
  }
  out.applyMatrix4(m); out.computeBoundingBox(); out.computeBoundingSphere(); return out;
}
