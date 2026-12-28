import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';

export interface ChainSettings { stiffness: number; gravity: number; drag: number; wind: number; radius: number; limit: number }
interface Joint { bone: Object3D; axis: Vector3; length: number; rest: Quaternion; cur: Vector3; prev: Vector3; k: number; set: ChainSettings }
export interface Capsule { a: Object3D; b: Object3D; r: number }

const STEP = 1 / 60;
const pos = new Vector3(), dir = new Vector3(), next = new Vector3(), target = new Vector3(), pa = new Vector3(), pb = new Vector3(), tmp = new Vector3();
const pq = new Quaternion(), rq = new Quaternion(), dq = new Quaternion(), scale = new Vector3(), m4 = new Matrix4();

/** Verlet bone chains for robes, hair, sleeves and tails with capsule collision. Runs after the animation mixer. */
export class SpringBones {
  private joints: Joint[] = [];
  private acc = 0;
  private fresh = true;

  constructor(root: Object3D, prefixes: Record<string, ChainSettings>, private capsules: Capsule[]) {
    root.updateMatrixWorld(true);
    const bones: Object3D[] = []; root.traverse((o) => { if (Object.keys(prefixes).some((p) => new RegExp(`^${p}\\w*_\\d$`).test(o.name))) bones.push(o); });
    for (const b of bones) {
      const p = Object.keys(prefixes).find((k) => b.name.startsWith(k))!, child = b.children.find((c) => bones.includes(c)), axis = (child ? child.position : b.position).clone(), depth = Number(b.name.slice(-1));
      if (axis.lengthSq() < 1e-8) continue;
      const length = axis.length(), set = prefixes[p];
      this.joints.push({ bone: b, axis: axis.normalize(), length, rest: b.quaternion.clone(), cur: new Vector3(), prev: new Vector3(), k: set.stiffness * (1 - depth * 0.2), set });
    }
  }

  static owns(name: string) { return /^(skirt|hair|lock|sleeve|drape|tail)\w*_\d$/.test(name); }

  reset() { this.fresh = true; }

  update(dt: number, wind: Vector3) {
    if (!this.joints.length) return;
    this.acc = Math.min(this.acc + dt, STEP * 3);
    let n = 0; while (this.acc >= STEP) { this.acc -= STEP; n++; }
    for (let i = 0; i < Math.max(n, 1); i++) this.solve(n > 0, wind);
  }

  private solve(integrate: boolean, wind: Vector3) {
    for (const j of this.joints) {
      const b = j.bone, pm = b.parent!.matrixWorld; pm.decompose(tmp, pq, scale); const L = j.length * scale.x;
      pos.copy(b.position).applyMatrix4(pm); rq.copy(pq).multiply(j.rest); dir.copy(j.axis).applyQuaternion(rq); target.copy(pos).addScaledVector(dir, L);
      if (this.fresh || j.cur.distanceToSquared(pos) > L * L * 16) { j.cur.copy(target); j.prev.copy(target); }
      next.copy(j.cur);
      if (integrate) {
        const s = j.set; next.sub(j.prev).multiplyScalar(1 - s.drag).add(j.cur); j.prev.copy(j.cur);
        next.x += (wind.x * s.wind + (target.x - j.cur.x) * j.k) * STEP * STEP; next.y += (wind.y * s.wind - s.gravity + (target.y - j.cur.y) * j.k) * STEP * STEP; next.z += (wind.z * s.wind + (target.z - j.cur.z) * j.k) * STEP * STEP;
      }
      next.sub(pos).setLength(L).add(pos);
      for (const c of this.capsules) {
        pa.setFromMatrixPosition(c.a.matrixWorld); pb.setFromMatrixPosition(c.b.matrixWorld).sub(pa);
        const t = Math.min(1, Math.max(0, tmp.copy(next).sub(pa).dot(pb) / Math.max(pb.lengthSq(), 1e-6))); pa.addScaledVector(pb, t);
        tmp.copy(next).sub(pa); const d = tmp.length(), R = c.r + j.set.radius;
        if (d < R && d > 1e-5) { next.addScaledVector(tmp, (R - d) / d); next.sub(pos).setLength(L).add(pos); }
      }
      // keep each segment inside a cone around its animated direction
      tmp.copy(next).sub(pos).divideScalar(L); const co = tmp.dot(dir), lim = Math.cos(j.set.limit);
      if (co < lim) { tmp.addScaledVector(dir, -co); const l = tmp.length(); if (l > 1e-5) tmp.multiplyScalar(Math.sin(j.set.limit) / l); next.copy(pos).addScaledVector(dir, lim * L).addScaledVector(tmp, L); }
      if (integrate) j.cur.copy(next);
      dir.copy(next).sub(pos).normalize().applyQuaternion(rq.invert()); dq.setFromUnitVectors(j.axis, dir); b.quaternion.copy(j.rest).multiply(dq); b.updateMatrix(); b.matrixWorld.multiplyMatrices(pm, m4.copy(b.matrix));
    }
    this.fresh = false;
  }
}
