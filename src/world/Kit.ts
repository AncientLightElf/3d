import { BoxGeometry, BufferAttribute, CylinderGeometry, Euler, Group, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Solid } from './Buildings';

const UP = new Vector3(0, 1, 0), v = new Vector3(), q = new Quaternion(), one = new Vector3(1, 1, 1);

/** Collects simple parts, projects world-scale texture coordinates and merges them into one mesh per material. */
export class Kit {
  private parts = new Map<Material, { g: BufferGeometry; solid: boolean }[]>();
  constructor(private base = new Matrix4()) {}

  add(m: Material, g: BufferGeometry, at: Matrix4, solid = true, tile = 2.4) {
    const n = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(at), p = n.attributes.position, k = n.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const x = Math.abs(k.getX(i)), y = Math.abs(k.getY(i)), z = Math.abs(k.getZ(i)); if (y > x && y > z) uv.set([p.getX(i) / tile, p.getZ(i) / tile], i * 2); else if (x > z) uv.set([p.getZ(i) / tile, p.getY(i) / tile], i * 2); else uv.set([p.getX(i) / tile, p.getY(i) / tile], i * 2); }
    n.setAttribute('uv', new BufferAttribute(uv, 2)); if (!n.attributes.color) n.setAttribute('color', new BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
    for (const a of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) n.deleteAttribute(a);
    const l = this.parts.get(m) ?? []; l.push({ g: n.applyMatrix4(this.base), solid }); this.parts.set(m, l);
  }

  box(m: Material, w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0, solid = true, tilt = 0) { this.add(m, new BoxGeometry(w, h, d), new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(tilt, yaw, 0, 'YXZ')), one), solid); }
  /** Upright cylinder standing on y. */
  post(m: Material, r0: number, r1: number, h: number, x: number, y: number, z: number, sides = 10, solid = true) { this.add(m, new CylinderGeometry(r1, r0, h, sides), new Matrix4().makeTranslation(x, y + h / 2, z), solid); }
  beam(m: Material, a: Vector3, b: Vector3, r0: number, r1 = r0, sides = 7, solid = true) { v.copy(b).sub(a); const l = v.length(); q.setFromUnitVectors(UP, v.normalize()); this.add(m, new CylinderGeometry(r1, r0, l, sides), new Matrix4().compose(a.clone().lerp(b, 0.5), q, one), solid); }

  build(group: Group, solids: Solid[], shadows = true): Mesh[] {
    const out: Mesh[] = [], id = new Matrix4();
    for (const [m, list] of this.parts) {
      const mesh = new Mesh(mergeGeometries(list.map((p) => p.g)), m); mesh.castShadow = mesh.receiveShadow = shadows; group.add(mesh); out.push(mesh);
      const hard = list.filter((p) => p.solid); if (!hard.length) continue; const g = hard.length === list.length ? mesh.geometry : mergeGeometries(hard.map((p) => p.g)); g.computeBoundingSphere(); const c = g.boundingSphere!.center; solids.push({ geometry: g, matrix: id, x: c.x, z: c.z });
    }
    return out;
  }
}
