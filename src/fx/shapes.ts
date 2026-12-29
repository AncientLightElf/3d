import { BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, Float32BufferAttribute, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Paints every vertex: r = glow weight, g = material (0 metal, 1 grip, 2 gold). */
const paint = (g: BufferGeometry, glow: number, kind: number) => {
  const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([glow, kind, 0], i * 3);
  g.setAttribute('color', new BufferAttribute(c, 3)); return g;
};
const join = (parts: BufferGeometry[]) => { const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p))); if (!g) throw new Error('shapes: incompatible parts'); return g; };

/** Double-edged straight sword pointing along +Z, 1.0 long blade starting at z = 0. */
export function swordShape(width = 0.045): BufferGeometry {
  const at = [[0, 1], [0.78, 0.86], [0.9, 0.62], [1, 0]], pos: number[] = [], col: number[] = [], w = width, h = width * 0.26, f = w * 0.24;
  const ring = (z: number, k: number) => [[w * k, 0, z], [f * k, h * k, z], [-f * k, h * k, z], [-w * k, 0, z], [-f * k, -h * k, z], [f * k, -h * k, z]];
  for (let i = 0; i < at.length - 1; i++) {
    const a = ring(at[i][0], at[i][1]), b = ring(at[i + 1][0], at[i + 1][1]);
    for (let j = 0; j < 6; j++) { const k = (j + 1) % 6, g = j === 1 || j === 4 ? 1 : 0; for (const p of [a[j], b[j], b[k], a[j], b[k], a[k]]) { pos.push(...p); col.push(g, 0, 0); } }
  }
  const blade = new BufferGeometry(); blade.setAttribute('position', new Float32BufferAttribute(pos, 3)); blade.computeVertexNormals(); blade.setAttribute('uv', new Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); blade.setAttribute('color', new Float32BufferAttribute(col, 3));
  const guard = paint(new BoxGeometry(w * 4.2, w * 0.85, w * 0.7).translate(0, 0, -w * 0.3), 0, 2), wing = [-1, 1].map((s) => paint(new ConeGeometry(w * 0.45, w * 1.7, 6).rotateX(Math.PI / 2).translate(s * w * 1.8, 0, w * 0.6), 0, 2));
  const grip = paint(new CylinderGeometry(w * 0.34, w * 0.40, 0.17, 8).rotateX(Math.PI / 2).translate(0, 0, -0.10), 0, 1), pommel = paint(new SphereGeometry(w * 0.6, 10, 8).translate(0, 0, -0.20), 1, 2);
  return join([blade, guard, ...wing, grip, pommel]);
}

/** Arrow pointing along +Z, tip at the origin. */
export function arrowShape(): BufferGeometry {
  const fins = [0, 1, 2].map((i) => {
    const g = new BoxGeometry(0.004, 0.05, 0.2).translate(0, 0.025, -0.86), p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) if (p.getZ(k) > -0.86) p.setY(k, 0.004); // swept back to a point
    return g.rotateZ((i * Math.PI * 2) / 3);
  });
  return join([paint(new CylinderGeometry(0.008, 0.008, 0.9, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5), 0.3, 1), paint(new ConeGeometry(0.028, 0.13, 4).rotateX(Math.PI / 2).translate(0, 0, -0.065), 1, 0), ...fins.map((f) => paint(f, 0.6, 2))]);
}

/** Miner's pick: handle along +Y, head at the top. */
export function pickShape(): BufferGeometry {
  return join([paint(new CylinderGeometry(0.016, 0.02, 0.82, 8).translate(0, 0.28, 0), 0, 1), paint(new TorusGeometry(0.42, 0.024, 6, 18, 1.25).rotateZ(Math.PI / 2 - 0.625).translate(0, 0.27, 0), 1, 0)]);
}

/** Woodcutter's axe: handle along +Y, blade at the top. */
export function axeShape(): BufferGeometry {
  const wedge = new CylinderGeometry(0.19, 0.19, 0.045, 14, 1, false, -0.75, 1.5).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).translate(-0.02, 0.58, 0);
  return join([paint(new CylinderGeometry(0.017, 0.021, 0.92, 8).translate(0, 0.28, 0), 0, 1), paint(wedge, 1, 0), paint(new BoxGeometry(0.09, 0.09, 0.06).translate(0, 0.58, 0), 0.4, 0)]);
}

/** Fishing rod along +Y. */
export function rodShape(): BufferGeometry { return join([paint(new CylinderGeometry(0.004, 0.018, 2.3, 7).translate(0, 1.05, 0), 0.2, 1), paint(new CylinderGeometry(0.026, 0.026, 0.3, 8).translate(0, 0.02, 0), 0, 2)]); }

/** Six-sided crystal standing on the origin, height 1. */
export function crystalShape(radius = 0.2, tip = 0.68): BufferGeometry {
  const g = join([new CylinderGeometry(radius, radius * 0.72, tip, 6, 1, true).translate(0, tip / 2, 0), new ConeGeometry(radius, 1 - tip, 6, 1, true).translate(0, (1 + tip) / 2, 0)]); g.computeVertexNormals(); return g;
}

/** Lotus: `n` pointed petals per layer, unit radius. */
export function lotusShape(layers = 3, n = 9): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], v = new Vector3();
  for (let l = 0; l < layers; l++) for (let i = 0; i < n; i++) {
    const a = ((i + l * 0.5) / n) * Math.PI * 2, lift = 0.35 + l * 0.42, len = 1 - l * 0.2, S = 8;
    const p = (s: number, side: number) => { const w = Math.sin(Math.PI * Math.min(s * 0.92 + 0.08, 1)) ** 0.8 * 0.27 * len; v.set(side * w, Math.sin(s * lift * 1.5) * len * 0.62 * (1 + l * 0.5) + side * side * w * 0.45, 0.14 + s * len * Math.cos(s * lift * 0.9)); return v.applyAxisAngle(new Vector3(0, 1, 0), a).toArray(); };
    for (let s = 0; s < S; s++) for (const side of [-1, 0]) { const a0 = s / S, a1 = (s + 1) / S; for (const [t, q] of [[a0, side], [a0, side + 1], [a1, side + 1], [a0, side], [a1, side + 1], [a1, side]]) { pos.push(...p(t, q)); uv.push(q * 0.5 + 0.5, t); } }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

/** Flat arc in the XZ plane: uv.x runs along the sweep, uv.y from the inner to the outer edge. */
export function arcShape(sweep = 3.5, inner = 0.42, segments = 40): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segments; i++) { const t = i / segments, a = (t - 0.5) * sweep, w = Math.sin(Math.PI * t) ** 0.6; for (const r of [1 - (1 - inner) * w, 1]) { pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); uv.push(t, r === 1 ? 1 : 0); } if (i < segments) { const k = i * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2); } }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
