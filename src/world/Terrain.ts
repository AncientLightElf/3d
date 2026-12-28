import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3, type Material } from 'three';
import type { WorldData } from './WorldData';

const N = 64;
const LEAF = 128;
const ROOT = 2048;

function buildIndex(): BufferAttribute {
  const w = N + 3, out: number[] = [];
  for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; out.push(a, c, b, b, c, d); }
  return new BufferAttribute(new Uint16Array(out), 1);
}

interface Node { mesh: Mesh | null; used: number }

/** Quadtree of heightfield patches. Patches are generated on demand within a per-frame budget; parents stay visible until all children exist. */
export class Terrain {
  readonly group = new Group();
  private nodes = new Map<string, Node>();
  private index = buildIndex();
  private frame = 0;
  private budget = 0;
  private queue: { k: string; x: number; z: number; s: number; d: number }[] = [];

  constructor(private data: WorldData, private material: Material, public detail: number) { this.group.matrixAutoUpdate = false; }

  update(cam: Vector3, budget = 3) {
    this.frame++; this.queue.length = 0;
    for (const c of this.group.children) c.visible = false;
    for (const x of [-ROOT, 0]) for (const z of [-ROOT, 0]) this.visit(x, z, ROOT, cam);
    this.queue.sort((a, b) => b.s - a.s || a.d - b.d);
    this.budget = budget;
    for (const q of this.queue) { if (this.budget <= 0) break; this.create(q.k, q.x, q.z, q.s); this.budget--; }
    if (this.frame % 120 === 0) this.prune();
    return this.queue.length;
  }

  private visit(x: number, z: number, s: number, cam: Vector3): void {
    const node = this.touch(x, z, s, cam), dx = Math.max(x - cam.x, 0, cam.x - x - s), dz = Math.max(z - cam.z, 0, cam.z - z - s), h = node?.mesh ? cam.y - (node.mesh.geometry.boundingBox as Box3).max.y : 0, d = Math.hypot(dx, dz, Math.max(h, 0));
    if (s > LEAF && d < s * this.detail) {
      const c = s / 2, kids = [[x, z], [x + c, z], [x, z + c], [x + c, z + c]];
      let ready = true;
      for (const [a, b] of kids) if (!this.touch(a, b, c, cam)?.mesh) ready = false;
      if (ready || !node?.mesh) { for (const [a, b] of kids) this.visit(a, b, c, cam); return; }
    }
    if (node?.mesh) node.mesh.visible = true;
  }

  private touch(x: number, z: number, s: number, cam: Vector3): Node | undefined {
    const k = `${x},${z},${s}`, n = this.nodes.get(k);
    if (n) { n.used = this.frame; return n; }
    if (!this.queue.some((q) => q.k === k)) this.queue.push({ k, x, z, s, d: Math.hypot(x + s / 2 - cam.x, z + s / 2 - cam.z) });
    return undefined;
  }

  private create(k: string, x: number, z: number, s: number) {
    const step = s / N, { data } = this;
    if (step < 4) { let ok = true; for (const a of [1, s - 1]) for (const b of [1, s - 1]) ok = data.ensureTile(x + a, z + b) && ok; if (!ok) return; }
    const w = N + 3, H = new Float32Array((w + 2) * (w + 2)), pos = new Float32Array(w * w * 3), nor = new Int8Array(w * w * 4), lim = data.half - 0.01;
    const hw = w + 2, at = (i: number) => Math.min(lim, Math.max(-lim, i));
    const height = step < 4 ? (a: number, b: number) => data.height(a, b) : (a: number, b: number) => data.coarseHeight(a, b);
    for (let j = 0; j < hw; j++) for (let i = 0; i < hw; i++) H[j * hw + i] = height(at(x + (i - 2) * step), at(z + (j - 2) * step));
    let lo = 1e9, hi = -1e9;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const p = j * w + i, q = (j + 1) * hw + i + 1, edge = i === 0 || j === 0 || i === w - 1 || j === w - 1, ci = Math.min(N, Math.max(0, i - 1)), cj = Math.min(N, Math.max(0, j - 1));
      const y = edge ? H[(cj + 2) * hw + ci + 2] - step * 3 : H[q];
      pos[p * 3] = x + ci * step; pos[p * 3 + 1] = y; pos[p * 3 + 2] = z + cj * step;
      const c = (cj + 2) * hw + ci + 2, dx = H[c - 1] - H[c + 1], dz = H[c - hw] - H[c + hw], l = 127 / Math.hypot(dx, 2 * step, dz);
      nor[p * 4] = dx * l; nor[p * 4 + 1] = 2 * step * l; nor[p * 4 + 2] = dz * l;
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    const g = new BufferGeometry();
    g.setIndex(this.index); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 4, true));
    g.boundingBox = new Box3(new Vector3(x, lo, z), new Vector3(x + s, hi, z + s)); g.boundingSphere = g.boundingBox.getBoundingSphere(new Sphere());
    const m = new Mesh(g, this.material);
    m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = s <= LEAF * 2; m.visible = false;
    this.group.add(m); this.nodes.set(k, { mesh: m, used: this.frame });
  }

  private prune() {
    for (const [k, n] of this.nodes) if (this.frame - n.used > 600 && n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); this.nodes.delete(k); }
  }
}
