import { BoxGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, OctahedronGeometry, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math';
import { crystalShape } from '../fx/shapes';
import { worldMaterial } from '../rendering/shared';
import type { Solid } from './Buildings';
import type { Rocks } from './Rocks';
import type { WorldData } from './WorldData';

export interface Ore { position: Vector3; crystals: Mesh; left: number; wait: number; rich: boolean }
const UP = new Vector3(0, 1, 0), HITS = 3, REGROW = 45;

/** Spirit-stone quarry against the cliff: ore outcrops, a timbered adit, rails and a cart. */
export class Mine {
  readonly group = new Group();
  readonly solids: Solid[] = [];
  readonly ores: Ore[] = [];
  readonly heart: Vector3;

  constructor(data: WorldData, rocks: Rocks, wood: Material) {
    const [cx, , cz] = data.meta.landmarks.mine, r = rng(808), h = (x: number, z: number) => data.coarseHeight(x, z);
    let up = 0, best = -1e9; for (let i = 0; i < 32; i++) { const a = (i / 32) * 6.283, y = h(cx + Math.sin(a) * 26, cz + Math.cos(a) * 26); if (y > best) { best = y; up = a; } }
    const glow = this.crystalMaterial(new Color(0.10, 0.75, 0.72), new Color(0.12, 1.5, 1.25)), rare = this.crystalMaterial(new Color(0.42, 0.25, 0.85), new Color(0.75, 0.35, 1.9));
    const outcrop = (x: number, z: number, s: number, rich: boolean) => {
      const y = h(x, z), q = new Quaternion().setFromAxisAngle(UP, r() * 6.28), rock = rocks.scatter.types[Math.floor(r() * 4)], part = rock.lods[0][0], m = new Mesh(part.geometry, part.material); m.position.set(x, y + s * 0.1, z); m.quaternion.copy(q); m.scale.set(s, s * 0.7, s); m.castShadow = m.receiveShadow = true; m.updateMatrixWorld(); this.group.add(m);
      this.solids.push({ geometry: rock.lods[1][0].geometry, matrix: m.matrixWorld.clone(), x, z });
      const parts: BufferGeometry[] = [], n = 6 + Math.floor(r() * 4); for (let i = 0; i < n; i++) { const a = r() * 6.28, t = i === 0 ? 0.1 : 0.35 + r() * 0.6, l = (i === 0 ? 1.7 : 0.7 + r() * 0.8) * s, w = l * (0.55 + r() * 0.35); parts.push(crystalShape().applyMatrix4(new Matrix4().compose(new Vector3(Math.sin(a) * t * s * 0.7, s * (0.35 - t * 0.35), Math.cos(a) * t * s * 0.7), new Quaternion().setFromUnitVectors(UP, new Vector3(Math.sin(a) * t, 1, Math.cos(a) * t).normalize()), new Vector3(w, l, w)))); }
      const c = new Mesh(mergeGeometries(parts), rich ? rare : glow); c.position.set(x, y, z); c.castShadow = true; this.group.add(c); return { c, y };
    };
    for (let i = 0; i < 13; i++) { const a = up + 0.55 + (i / 12) * (6.283 - 1.1), d = 7 + (i % 3) * 3.4 + r() * 1.5, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, rich = i % 5 === 2, { c, y } = outcrop(x, z, 0.75 + r() * 0.45, rich); this.ores.push({ position: new Vector3(x, y + 0.7, z), crystals: c, left: HITS, wait: 0, rich }); }
    // single outcrops scattered over the valley
    const lm = data.meta.landmarks; for (const [k, dx, dz] of [['pavilion', 24, 10], ['tigerRidge', 16, 12], ['spiritSpring', -17, 6], ['herbTerrace', 26, 18], ['westGate', 18, 16], ['westHall', -26, 14], ['eastCourt', 26, 12], ['northTower', 22, 14], ['celestialGate', 22, 12], ['wolfDen', 24, 14]] as const) { const x = lm[k][0] + dx, z = lm[k][2] + dz, { c, y } = outcrop(x, z, 0.9, k === 'celestialGate' || k === 'northTower'); this.ores.push({ position: new Vector3(x, y + 0.7, z), crystals: c, left: HITS, wait: 0, rich: k === 'celestialGate' || k === 'northTower' }); }

    const dir = new Vector3(Math.sin(up), 0, Math.cos(up)), side = new Vector3(dir.z, 0, -dir.x); let depth = 9; while (depth < 22 && h(cx + dir.x * depth, cz + dir.z * depth) - h(cx, cz) < 2.6) depth += 0.5;
    const gate = new Group(), gx = cx + dir.x * depth, gz = cz + dir.z * depth, gy = h(cx + dir.x * (depth - 2), cz + dir.z * (depth - 2)) - 0.1; gate.position.set(gx, gy, gz); gate.rotation.y = up + Math.PI; this.group.add(gate);
    const beam = (sx: number, sy: number, sz: number, x: number, y: number, z: number, rz = 0) => { const m = new Mesh(new BoxGeometry(sx, sy, sz), wood); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = m.receiveShadow = true; gate.add(m); };
    for (let k = 0; k < 4; k++) { const z = 1.6 - k * 1.3; for (const s of [-1, 1]) beam(0.34, 3.9, 0.34, s * 1.75, 1.75, z, s * 0.07); beam(4.4, 0.36, 0.38, 0, 3.72, z); } for (const s of [-1, 1]) for (let i = 0; i < 5; i++) beam(0.1, 0.42, 5, s * 1.95, 0.5 + i * 0.72, -0.3); for (let i = 0; i < 9; i++) beam(0.44, 0.08, 5.2, -1.9 + i * 0.475, 3.94, -0.3); beam(2.6, 0.62, 0.1, 0, 4.45, 1.75);
    const dark = new Mesh(new BoxGeometry(3.4, 3.6, 0.1), worldMaterial(new MeshStandardMaterial({ color: 0x030506, roughness: 1, emissive: 0x0c3a38, emissiveIntensity: 0.5 }), { key: 'adit' })); dark.position.set(0, 1.8, -2.6); gate.add(dark);
    const lamp = new OctahedronGeometry(0.16), cord = new CylinderGeometry(0.012, 0.012, 0.5, 5); for (const s of [-1, 1]) { const l = new Mesh(lamp, glow), c = new Mesh(cord, wood); l.position.set(s * 1.15, 2.85, 1.85); c.position.set(s * 1.15, 3.25, 1.85); gate.add(l, c); }
    const iron = worldMaterial(new MeshStandardMaterial({ color: 0x5a5148, metalness: 0.8, roughness: 0.55 }), { key: 'rail' }), len = depth + 1; for (let i = 0; i < len / 0.8; i++) { const d = depth - i * 0.8, x = cx + dir.x * d, z = cz + dir.z * d, tie = new Mesh(new BoxGeometry(1.5, 0.12, 0.2), wood); tie.position.set(x, h(x, z) + 0.05, z); tie.rotation.y = up; tie.receiveShadow = true; this.group.add(tie);
      for (const s of [-1, 1]) { const a = new Vector3(x + side.x * s * 0.5, 0, z + side.z * s * 0.5), b = a.clone().addScaledVector(dir, -0.8); a.y = h(a.x, a.z) + 0.16; b.y = h(b.x, b.z) + 0.16; const rail = new Mesh(new BoxGeometry(0.07, 0.1, a.distanceTo(b) + 0.02), iron); rail.position.copy(a).lerp(b, 0.5); rail.lookAt(b); this.group.add(rail); } }
    const cart = new Group(), cd = depth - 7, px = cx + dir.x * cd, pz = cz + dir.z * cd; cart.position.set(px, h(px, pz) + 0.2, pz); cart.rotation.y = up; for (const [sx, sy, sz, x, y, z] of [[1.1, 0.08, 1.6, 0, 0.42, 0], [0.07, 0.62, 1.6, -0.55, 0.74, 0], [0.07, 0.62, 1.6, 0.55, 0.74, 0], [1.1, 0.62, 0.07, 0, 0.74, -0.8], [1.1, 0.62, 0.07, 0, 0.74, 0.8]]) { const m = new Mesh(new BoxGeometry(sx, sy, sz), wood); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; cart.add(m); }
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) { const w = new Mesh(new CylinderGeometry(0.22, 0.22, 0.08, 16).rotateZ(Math.PI / 2), iron); w.position.set(x, 0.2, z); w.castShadow = true; cart.add(w); }
    const load: BufferGeometry[] = []; for (let i = 0; i < 14; i++) load.push(crystalShape().applyMatrix4(new Matrix4().compose(new Vector3((r() - 0.5) * 0.8, 0.5 + r() * 0.2, (r() - 0.5) * 1.3), new Quaternion().setFromUnitVectors(UP, new Vector3(r() - 0.5, 0.6, r() - 0.5).normalize()), new Vector3(0.45, 0.6, 0.45)))); cart.add(new Mesh(mergeGeometries(load), glow)); this.group.add(cart);

    // the vein's heart, a tall cluster beside the adit
    const hx = gx + side.x * 6.5 - dir.x * 2, hz = gz + side.z * 6.5 - dir.z * 2, hy = h(hx, hz), big: BufferGeometry[] = []; for (const [x, z, l, tx, tz] of [[0, 0, 6.4, 0.05, 0.08], [1.0, 0.4, 4.2, 0.35, 0.1], [-0.9, 0.5, 3.8, -0.38, 0.12], [0.3, -1.0, 3.2, 0.1, -0.5], [-0.6, -0.8, 2.6, -0.45, -0.4], [0.9, -0.6, 2.2, 0.6, -0.3], [0.1, 1.1, 2.8, 0.05, 0.55]]) big.push(crystalShape(0.17, 0.74).applyMatrix4(new Matrix4().compose(new Vector3(x, -0.5, z), new Quaternion().setFromUnitVectors(UP, new Vector3(tx, 1, tz).normalize()), new Vector3(l * 0.9, l, l * 0.9))));
    const heart = new Mesh(mergeGeometries(big), glow); heart.position.set(hx, hy, hz); heart.castShadow = true; this.group.add(heart); this.heart = new Vector3(hx, hy + 2.6, hz); this.solids.push({ geometry: new CylinderGeometry(1.2, 1.5, 6, 8), matrix: new Matrix4().makeTranslation(hx, hy + 2, hz), x: hx, z: hz });
    this.merge([wood, iron]);
  }

  /** Bakes the carpentry into one mesh per material. */
  private merge(mats: Material[]) {
    this.group.updateMatrixWorld(true);
    for (const mat of mats) { const list: Mesh[] = []; this.group.traverse((o) => { if ((o as Mesh).isMesh && (o as Mesh).material === mat) list.push(o as Mesh); }); const m = new Mesh(mergeGeometries(list.map((o) => o.geometry.clone().applyMatrix4(o.matrixWorld))), mat); m.castShadow = m.receiveShadow = true; for (const o of list) o.removeFromParent(); this.group.add(m); }
  }

  private crystalMaterial(color: Color, glow: Color) {
    return worldMaterial(new MeshStandardMaterial({ color, roughness: 0.12, metalness: 0.05, flatShading: true, envMapIntensity: 1.6 }), {
      key: 'ore', uniforms: { uGlow: { value: glow } }, edit: (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOre;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOre = (modelMatrix * vec4(position, 1.0)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGlow; varying vec3 vOre;').replace('#include <emissivemap_fragment>', 'float fr = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0), vein = texture2D(uNoise, vOre.xz * 0.35 + vOre.y * 0.22).r; totalEmissiveRadiance += uGlow * (0.10 + fr * 0.75 + pow(vein, 4.0) * 1.6) * (0.85 + 0.25 * sin(uTime * 1.3 + vOre.x + vOre.z)) * mix(1.0, 1.9, uNight);'); },
    });
  }

  nearest(p: Vector3, reach: number): Ore | null { let best: Ore | null = null, d0 = reach; for (const o of this.ores) { if (o.left <= 0) continue; const d = o.position.distanceTo(p); if (d < d0) { d0 = d; best = o; } } return best; }

  /** One swing; returns true when the outcrop breaks. */
  strike(o: Ore): boolean { o.left--; o.crystals.scale.setScalar(o.left > 0 ? 0.7 + (0.3 * o.left) / HITS : 0); if (o.left > 0) return false; o.wait = REGROW; o.crystals.visible = false; return true; }

  update(dt: number) {
    for (const o of this.ores) if (o.left <= 0) { o.wait -= dt; if (o.wait <= 0) { o.left = HITS; o.crystals.visible = true; o.crystals.scale.setScalar(0.01); } } else if (o.left === HITS && o.crystals.scale.x < 1) o.crystals.scale.setScalar(Math.min(1, o.crystals.scale.x + dt * 1.2));
  }
}
