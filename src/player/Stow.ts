import { BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three';
import { damp } from '../core/math';
import { worldMaterial } from '../rendering/shared';

interface Spec {
  weapon: string; carrier: string;
  /** Rest-pose line of the weapon and a direction across it; where that line goes when put away. */
  from: Vector3; along: Vector3; across: Vector3; to: Vector3; dir: Vector3; up: Vector3;
  /** Clips that use the weapon; null leaves the choice to the game. */
  uses: ReadonlySet<string> | null; sheath?: boolean;
}
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Centre line of the swordsman's blade from the guard to the tip, in his rest pose. */
const BLADE = [v(-0.372, 0.868, -0.004), v(-0.429, 0.775, 0.066), v(-0.463, 0.717, 0.111), v(-0.496, 0.654, 0.156), v(-0.528, 0.588, 0.199), v(-0.557, 0.525, 0.239), v(-0.586, 0.458, 0.278), v(-0.612, 0.391, 0.314), v(-0.638, 0.321, 0.350), v(-0.661, 0.247, 0.382), v(-0.688, 0.115, 0.425)];
const SPECS: Record<string, Spec> = {
  swordsman: { weapon: 'blade', carrier: 'hips', from: BLADE[0], along: BLADE[10].clone().sub(BLADE[0]), across: v(-0.55, 0.6, 0.58), to: v(0.215, 1.02, 0.1), dir: v(0.2, -0.5, -0.84), up: v(0, 1, 0), uses: null, sheath: true },
  fenwillow: { weapon: 'held', carrier: 'chest', from: v(-0.268, 0.852, 0.126), along: v(-0.054, 1.696, 0.034), across: v(0, 0, 1), to: v(0, 1.07, -0.185), dir: v(-0.62, 0.78, -0.05), up: v(0, 0, 1), uses: new Set(['idle', 'combat', 'walk', 'run', 'jump', 'fall', 'staff1', 'staffspin', 'vault', 'parry', 'block', 'shoot', 'cast', 'skyward', 'burst', 'slash', 'slash2', 'slash3', 'spin', 'thrust']) },
};

const basis = (d: Vector3, u: Vector3) => { const z = d.clone().normalize(), x = u.clone().cross(z).normalize(); return new Matrix4().makeBasis(x, z.clone().cross(x), z); };
const m = new Matrix4(), goal = new Matrix4(), p0 = new Vector3(), q0 = new Quaternion(), s0 = new Vector3(), p1 = new Vector3(), q1 = new Quaternion();

/** Puts a weapon away: on the hip in a scabbard, or slung across the back. Runs after the animation mixer. */
export class Stow {
  /** Asked for by the game; ignored by weapons that follow their clips. */
  drawn = false;
  private k = 1;
  private bone: Object3D;
  private carrier: Object3D;
  private sheath: Mesh | null = null;
  private offset = new Matrix4();
  private pos = new Vector3();
  private rot = new Quaternion();

  private constructor(root: Object3D, private spec: Spec) {
    this.bone = root.getObjectByName(spec.weapon)!; this.carrier = root.getObjectByName(spec.carrier)!; const inv = new Matrix4().copy(this.carrier.matrixWorld).invert();
    // world transform that moves the weapon from its rest place to where it is kept
    const w = new Matrix4().makeTranslation(spec.to).multiply(basis(spec.dir, spec.up)).multiply(basis(spec.along, spec.across).invert()).multiply(new Matrix4().makeTranslation(-spec.from.x, -spec.from.y, -spec.from.z)), kept = inv.clone().multiply(w);
    this.offset.copy(kept).multiply(this.bone.matrixWorld); this.pos.copy(this.bone.position); this.rot.copy(this.bone.quaternion);
    if (spec.sheath) { const s = new Mesh(scabbard(BLADE, spec.across), worldMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.35 }), { key: 'scabbard' })); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; s.matrixAutoUpdate = false; s.matrix.copy(kept); this.carrier.add(s); this.sheath = s; }
  }
  dispose() { this.sheath?.geometry.dispose(); }

  /** `root` must still be in its rest pose at the origin. */
  static for(id: string, root: Object3D): Stow | null { const s = SPECS[id]; return s && root.getObjectByName(s.weapon) ? new Stow(root, s) : null; }

  /** The mixer only writes changed values, so its own result has to be put back first. */
  before() { this.bone.position.copy(this.pos); this.bone.quaternion.copy(this.rot); }

  after(dt: number, clip: string) {
    const b = this.bone; this.pos.copy(b.position); this.rot.copy(b.quaternion); const out = this.spec.uses ? this.spec.uses.has(clip) : this.drawn; this.k = damp(this.k, out ? 0 : 1, 26, dt); if (this.k < 0.01) return;
    goal.multiplyMatrices(m.copy(b.parent!.matrixWorld).invert(), this.carrier.matrixWorld).multiply(this.offset).decompose(p1, q1, s0); const k = this.k > 0.99 ? 1 : this.k;
    b.position.copy(p0.copy(this.pos).lerp(p1, k)); b.quaternion.copy(q0.copy(this.rot).slerp(q1, k)); b.updateMatrixWorld(true);
  }
}

/** Lacquered sheath swept along a blade, with a brass mouth, two bands and a tip. */
function scabbard(line: Vector3[], across: Vector3): BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], R = 14, n = line.length, stations: [number, number, number][] = [];
  const at = (t: number) => { const f = Math.min(n - 1.001, Math.max(0, t * (n - 1))), i = Math.floor(f); return line[i].clone().lerp(line[i + 1], f - i); };
  for (const [t, w, c] of [[-0.012, 0.9, 1], [-0.012, 1.18, 1], [0.035, 1.18, 1], [0.035, 1, 0], [0.13, 1, 0], [0.13, 1.12, 1], [0.155, 1.12, 1], [0.155, 1, 0], [0.3, 1, 0], [0.3, 1.12, 1], [0.325, 1.12, 1], [0.325, 1, 0], ...[0.45, 0.6, 0.75, 0.9].map((q) => [q, 0.98 - (q - 0.4) * 0.12, 0]), [0.93, 0.92, 0], [0.93, 1.02, 1], [1.0, 0.88, 1], [1.025, 0.5, 1], [1.03, 0.02, 1]] as [number, number, number][]) stations.push([t, w, c]);
  for (const [t, w, c] of stations) {
    const d = at(Math.min(1, t + 0.05)).sub(at(Math.max(0, t - 0.05))).normalize(), e = across.clone().addScaledVector(d, -across.dot(d)).normalize(), f = d.clone().cross(e), o = t < 0 || t > 1 ? at(t < 0 ? 0 : 1).addScaledVector(d, (t < 0 ? t : t - 1) * 0.95) : at(t);
    for (let k = 0; k < R; k++) { const a = (k / R) * Math.PI * 2, q = o.clone().addScaledVector(e, Math.cos(a) * 0.036 * w).addScaledVector(f, Math.sin(a) * 0.021 * w); pos.push(q.x, q.y, q.z); if (c) col.push(0.62, 0.42, 0.16); else col.push(0.028, 0.024, 0.03); }
  }
  for (let i = 0; i < stations.length - 1; i++) for (let k = 0; k < R; k++) { const a = i * R + k, b = i * R + ((k + 1) % R); idx.push(a, b, a + R, b, b + R, a + R); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
