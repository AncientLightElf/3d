import RAPIER from '@dimforge/rapier3d-compat';
import { Matrix4, Vector3, type BufferGeometry } from 'three';
import type { Item, Scatter } from '../world/Scatter';
import type { Solid } from '../world/Buildings';
import type { WorldData } from '../world/WorldData';

const BLOCK = 128;
const CELLS = 128;

/** Static collision streamed around the player: terrain blocks, building meshes, trunks and rocks. */
export class Physics {
  readonly world: RAPIER.World;
  private blocks = new Map<string, RAPIER.Collider>();
  private solids = new Map<Solid, RAPIER.Collider>();
  private items = new Map<Item, RAPIER.Collider | null>();
  private solidList: Solid[] = [];
  private trees: Scatter | null = null;
  private rocks: Scatter | null = null;
  private last = new Vector3(1e9, 0, 0);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  private constructor(private data: WorldData) { this.world = new RAPIER.World({ x: 0, y: 0, z: 0 }); }

  static async create(data: WorldData): Promise<Physics> { await RAPIER.init(); return new Physics(data); }

  register(solids: Solid[], trees: Scatter, rocks: Scatter) { this.solidList.push(...solids); this.trees = trees; this.rocks = rocks; }

  /** Drops the collider of a removed structure. */
  remove(list: Solid[]) { for (const s of list) { const c = this.solids.get(s); if (c) this.world.removeCollider(c, false); this.solids.delete(s); } this.solidList = this.solidList.filter((s) => !list.includes(s)); }
  addSolids(list: Solid[]) { this.solidList.push(...list); this.refresh(); }
  /** Re-reads colliders on the next step. */
  refresh() { this.last.set(1e9, 0, 0); }

  /** Streams colliders; returns false while the terrain block below the player is still loading. */
  stream(p: Vector3): boolean {
    const bx = Math.floor(p.x / BLOCK), bz = Math.floor(p.z / BLOCK), here = this.blocks.has(`${bx},${bz}`);
    if (here && this.last.distanceToSquared(p) < 9) return true;
    this.last.copy(p);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) this.addBlock(bx + i, bz + j);
    for (const [k, c] of this.blocks) { const [i, j] = k.split(',').map(Number); if (Math.abs(i - bx) > 2 || Math.abs(j - bz) > 2) { this.world.removeCollider(c, false); this.blocks.delete(k); } }
    for (const s of this.solidList) {
      const d = Math.hypot(s.x - p.x, s.z - p.z), c = this.solids.get(s);
      if (!c && d < 190) this.solids.set(s, this.world.createCollider(this.trimesh(s.geometry, s.matrix)));
      else if (c && d > 260) { this.world.removeCollider(c, false); this.solids.delete(s); }
    }
    const keep = new Set<Item>();
    this.trees?.forNear(p.x, p.z, 26, (it) => { if (it.hidden) return; keep.add(it); if (!this.items.has(it)) this.items.set(it, this.world.createCollider(RAPIER.ColliderDesc.cylinder(3 * it.s, (0.24 + 0.05 * it.s) * it.s).setTranslation(it.x, it.y + 2.6 * it.s, it.z))); });
    this.rocks?.forNear(p.x, p.z, 70, (it, d) => {
      const big = it.type >= 4; if (!big && (d > 30 || it.s < 0.45)) return;
      keep.add(it); if (this.items.has(it)) return;
      const g = this.rocks!.types[it.type].lods[1][0].geometry;
      if (big) this.items.set(it, this.world.createCollider(this.trimesh(g, it.m)));
      else { const h = RAPIER.ColliderDesc.convexHull(this.vertices(g, it.m)); this.items.set(it, h ? this.world.createCollider(h) : null); }
    });
    for (const [it, c] of this.items) if (!keep.has(it)) { if (c) this.world.removeCollider(c, false); this.items.delete(it); }
    this.world.step();
    return this.blocks.has(`${bx},${bz}`);
  }

  private addBlock(i: number, j: number) {
    const k = `${i},${j}`; if (this.blocks.has(k)) return;
    const x0 = i * BLOCK, z0 = j * BLOCK, step = BLOCK / CELLS;
    if (![[1, 1], [BLOCK - 1, 1], [1, BLOCK - 1], [BLOCK - 1, BLOCK - 1]].map(([a, b]) => this.data.ensureTile(x0 + a, z0 + b)).every(Boolean)) return;
    const h = new Float32Array((CELLS + 1) ** 2);
    for (let c = 0; c <= CELLS; c++) for (let r = 0; r <= CELLS; r++) h[c * (CELLS + 1) + r] = this.data.height(x0 + c * step - (c === CELLS ? 0.001 : 0), z0 + r * step - (r === CELLS ? 0.001 : 0));
    this.blocks.set(k, this.world.createCollider(RAPIER.ColliderDesc.heightfield(CELLS, CELLS, h, { x: BLOCK, y: 1, z: BLOCK }).setTranslation(x0 + BLOCK / 2, 0, z0 + BLOCK / 2)));
  }

  private vertices(g: BufferGeometry, m: Matrix4): Float32Array {
    const p = g.attributes.position, out = new Float32Array(p.count * 3), v = new Vector3();
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(out, i * 3);
    return out;
  }

  private trimesh(g: BufferGeometry, m: Matrix4) { return RAPIER.ColliderDesc.trimesh(this.vertices(g, m), g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i)); }

  /** Distance to the first hit, or `max`. */
  raycast(o: Vector3, d: Vector3, max: number, exclude?: RAPIER.Collider): number {
    this.ray.origin = o; this.ray.dir = d;
    return this.world.castRay(this.ray, max, true, undefined, undefined, exclude)?.timeOfImpact ?? max;
  }
}
