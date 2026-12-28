import { BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RingGeometry, Shape, SphereGeometry, TorusGeometry, Vector3, type Material } from 'three';
import { meshes, type Assets } from '../core/Assets';
import { clamp, rng, smoothstep } from '../core/math';
import { crystalShape, swordShape } from '../fx/shapes';
import { LAMPS, shared, worldMaterial } from '../rendering/shared';
import { GROUNDS, local, type Buildings, type Solid } from './Buildings';
import type { Forest, TreeSpot } from './Forest';
import { Kit } from './Kit';
import type { Rocks } from './Rocks';
import { bakeGeometry } from './Scatter';
import type { WorldData } from './WorldData';

export interface Deck { x: number; z: number; y: number; r0: number; r: number }
export interface Lamp { at: Vector3; color: Color; r: number; /** Share of the light that stays on in daylight. */ day: number }
export interface Portal { at: Vector3; to: Vector3; yaw: number; label: string; color: number }
export interface Fire { at: Vector3; size: number; color: number }

const EMBER = new Color(5.2, 1.7, 0.45), WARM = new Color(3.4, 1.9, 0.8), JADE = new Color(0.5, 2.4, 1.6), VIOLET = new Color(1.6, 0.5, 2.6);
const T1 = 17, T2 = 34, TURN = 2.2;
const UP = new Vector3(0, 1, 0), tmp = new Vector3();
/** Angle of the spiral walk where it meets the first ring. */
const meet = TURN + (T1 / 12) * Math.PI * 2;

/** Garden trees of the sects and groves. */
export function groves(data: WorldData): TreeSpot[] {
  const out: TreeSpot[] = [], r = rng(4242), lm = data.meta.landmarks;
  const free = (name: string, x: number, z: number, room: number) => { const g = GROUNDS[name]; if (g) for (const [t, a, b, , s] of g.list) { const [px, pz] = local(lm[name], g.face, a, b), size = (t.startsWith('hall') ? 12 : t === 'gate' ? 5 : t === 'lantern' ? 1.2 : 7) * s; if (Math.hypot(px - x, pz - z) < size + room) return false; } return !out.some((o) => Math.hypot(o.p.x - x, o.p.z - z) < room * 1.5); };
  const ring = (name: string, kinds: string[], n: number, r0: number, r1: number, s0: number, s1: number) => { const c = lm[name], g = GROUNDS[name]; for (let i = 0, k = 0; k < n && i < n * 12; i++) { const a = r() * 6.283, d = r0 + (r1 - r0) * Math.sqrt(r()), x = c[0] + Math.sin(a) * d, z = c[2] + Math.cos(a) * d, y = data.coarseHeight(x, z), [, ny] = data.normal(x, z, 4), side = g ? Math.abs((x - c[0]) * Math.cos(g.face) - (z - c[2]) * Math.sin(g.face)) : 99, ahead = g ? (x - c[0]) * Math.sin(g.face) + (z - c[2]) * Math.cos(g.face) : 0; if (ny < 0.8 || (side < 11 && ahead > -8) || y < data.waterLevel(x, z) + 0.7 || !free(name, x, z, 3.4)) continue; out.push({ kind: kinds[Math.floor(r() * kinds.length)], p: new Vector3(x, y - 0.3, z), s: s0 + r() * (s1 - s0) }); k++; } };
  ring('hehuan', ['blossomA', 'blossomB'], 58, 14, 84, 0.7, 1.15); ring('buddha', ['ginkgo', 'ginkgo', 'pineA'], 34, 18, 78, 0.8, 1.25); ring('qingyun', ['pineA', 'pineC', 'bonsai', 'blossomB'], 30, 18, 76, 0.7, 1.15); ring('thornGrove', ['blood'], 46, 20, 82, 0.8, 1.3); ring('swordSect', ['mapleA', 'blossomB'], 12, 24, 56, 0.7, 1); ring('worldTree', ['ashA', 'blossomB'], 20, 46, 96, 0.6, 1);
  return out;
}

/** Everything that makes a territory its own place: lava, world tree, dwarf hall, sect monuments, war camps. */
export class Lands {
  readonly group = new Group();
  readonly solids: Solid[] = [];
  readonly decks: Deck[] = [];
  readonly lamps: Lamp[] = [];
  readonly portals: Portal[] = [];
  readonly fires: Fire[] = [];
  /** Names used by the story and the cast. */
  readonly spots = new Map<string, { at: Vector3; yaw: number }>();
  private flip = 0;
  private near: Lamp[] = [];

  private constructor(private data: WorldData, private buildings: Buildings, private wood: Material, private props: Map<string, BufferGeometry>, forest: Forest, rocks: Rocks, terrain: Material, rich: boolean) {
    const stone = buildings.material('stone'), gold = this.metal(0xd9a441, 0.26, 'gold'), bronze = this.metal(0x6b5231, 0.42, 'bronze');
    this.demon(rocks); this.cave(rocks, terrain, stone); this.tree(forest, rich); this.sects(stone, gold, bronze); this.camps();
    for (const p of buildings.lamps) this.lamps.push({ at: p, color: data.hell(p.x, p.z) > 0.5 ? EMBER : WARM, r: 13, day: data.hell(p.x, p.z) > 0.5 ? 0.6 : 0 });
    for (const f of this.fires) this.lamps.push({ at: f.at.clone().add(new Vector3(0, f.size, 0)), color: f.color === 0xff6a22 ? EMBER : JADE, r: 9 + f.size * 7, day: 0.35 });
  }

  static async load(assets: Assets, data: WorldData, buildings: Buildings, wood: Material, forest: Forest, rocks: Rocks, terrain: Material, rich: boolean): Promise<Lands> {
    const g = await assets.model('props'), props = new Map<string, BufferGeometry>(); g.scene.updateMatrixWorld(true); for (const m of meshes(g.scene)) props.set(m.name.replace(/_\d+$/, ''), bakeGeometry(m.geometry, m.matrixWorld));
    return new Lands(data, buildings, wood, props, forest, rocks, terrain, rich);
  }

  private metal(color: number, roughness: number, key: string) { return worldMaterial(new MeshStandardMaterial({ color, metalness: 1, roughness, vertexColors: true, envMapIntensity: 1.5 }), { key: `prop-${key}`, edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(0.16, 1.0, vColor.r); ').replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= mix(0.12, 1.0, vColor.r); reflectedLight.indirectDiffuse *= vColor.r;'); } }); }
  private glow(color: number, power = 1.6, key = 'lamp') { const c = new Color(color); return worldMaterial(new MeshStandardMaterial({ color: c.clone().multiplyScalar(0.3), emissive: c, emissiveIntensity: power, roughness: 0.3 }), { key: `glow-${key}` }); }
  private y(x: number, z: number) { return this.data.coarseHeight(x, z); }

  private prop(name: string, mat: Material, x: number, y: number, z: number, yaw: number, s: number) {
    const g = this.props.get(name); if (!g) throw new Error(`props.glb: missing ${name}`); const m = new Mesh(g, mat); m.position.set(x, y, z); m.rotation.y = yaw; m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; m.updateMatrixWorld(); this.group.add(m);
    g.computeBoundingBox(); const b = g.boundingBox!, w = (b.max.x - b.min.x) * 0.42, h = b.max.y; this.solids.push({ geometry: new CylinderGeometry(w * 0.72, w, h, 10).translate(0, h / 2, 0), matrix: m.matrixWorld.clone(), x, z }); this.buildings.footprints.push({ x, z, r: w * s + 0.3 });
  }

  // --- demon realm -----------------------------------------------------------

  private demon(rocks: Rocks) {
    const { data } = this, [cx, cz, r, level] = data.meta.lava, lm = data.meta.landmarks; shared.uLava.value.set(cx, cz, r, level);
    const lava = worldMaterial(new MeshStandardMaterial({ color: 0x0c0807, roughness: 0.85 }), {
      key: 'lava', edit: (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLava;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLava = (modelMatrix * vec4(position, 1.0)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLava;').replace('#include <emissivemap_fragment>', `
          vec2 lp = vLava.xz; vec2 warp = vec2(texture2D(uNoise, lp * 0.011 + uTime * 0.0021).r, texture2D(uNoise, lp * 0.013 - uTime * 0.0017).g) - 0.5;
          float la = texture2D(uNoise, lp * 0.017 + warp * 0.22 + uTime * vec2(0.0024, 0.0011)).r, lb = texture2D(uNoise, lp * 0.061 + warp * 0.35 - uTime * 0.0040).g, lc = texture2D(uNoise, lp * 0.21 + warp).b;
          float web = pow(1.0 - clamp(abs(la - 0.5) * 6.5, 0.0, 1.0), 2.2) + 0.8 * pow(1.0 - clamp(abs(lb - 0.5) * 7.5, 0.0, 1.0), 3.0), pool = smoothstep(0.56, 0.76, la * 0.7 + lb * 0.4);
          float heat = clamp(web * 0.75 + pool * 1.1 - lc * 0.35, 0.0, 1.6); diffuseColor.rgb *= 0.6 + lc; totalEmissiveRadiance += mix(vec3(0.16, 0.010, 0.002), vec3(4.6, 0.95, 0.10), smoothstep(0.05, 0.85, heat)) + vec3(3.4, 2.6, 0.9) * smoothstep(0.9, 1.45, heat);`);
      },
    });
    const pool = new Mesh(new CircleGeometry(r + 6, 96).rotateX(-Math.PI / 2), lava); pool.position.set(cx, level, cz); this.group.add(pool);
    // obsidian teeth around the lake, the lit rim and the centre island
    const rnd = rng(66), spire = rocks.scatter.types.findIndex((t) => t.name === 'spire1'), q = new Quaternion(); for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, d = i < 30 ? 205 + rnd() * 45 : 82 + rnd() * 50, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d; if (Math.abs(d - 150) < 14 || ['demonGate', 'krovathPit', 'wyrmPit'].some((k) => Math.hypot(lm[k][0] - x, lm[k][2] - z) < 24) || [-1.9, 0.2, 2.35].some((w) => Math.abs((x - cx) * Math.cos(w) - (z - cz) * Math.sin(w)) < 12 && (x - cx) * Math.sin(w) + (z - cz) * Math.cos(w) > 0)) continue; const s = 0.16 + rnd() * 0.30; rocks.scatter.add(spire, x, this.y(x, z) + 14 * s, z, q.setFromAxisAngle(UP, a * 3), new Vector3(s, s * (0.8 + rnd() * 0.7), s), 30 * s); }
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, d = 66 + (i % 2) * 60; this.lamps.push({ at: new Vector3(cx + Math.sin(a) * d, level + 4, cz + Math.cos(a) * d), color: EMBER, r: 46, day: 0.8 }); }
    const g = GROUNDS.lavaHeart, basalt = this.buildings.material('stone', 'dark'), idol = worldMaterial(new MeshStandardMaterial({ color: 0x2a2024, roughness: 0.38, metalness: 0.25, vertexColors: true }), { key: 'idol', edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(0.3, 1.0, vColor.r);'); } });
    for (const [a, b] of [[-15, 24], [15, 24], [-15, 11], [15, 11]] as const) { const [x, z] = local(lm.lavaHeart, g.face, a, b); this.prop('idol', idol, x, this.y(x, z) - 0.1, z, g.face - Math.sign(a) * 0.9, 1.05); }
    for (const [a, b] of [[-6, 2], [6, 2]] as const) { const [x, z] = local(lm.lavaHeart, g.face, a, b), y = this.y(x, z); this.prop('burner', idol, x, y - 0.05, z, 0, 1.1); this.fires.push({ at: new Vector3(x, y + 1.5, z), size: 1.2, color: 0xff6a22 }); }
    const [hx, hz] = local(lm.lavaHeart, g.face, 0, 8); this.spots.set('patriark', { at: new Vector3(hx, this.y(hx, hz), hz), yaw: g.face });
    // the paired gates between the valley and the realm
    const gate = (x: number, z: number, yaw: number) => { const k = new Kit(new Matrix4().compose(new Vector3(x, this.y(x, z), z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(1, 1, 1))); k.post(basalt, 4.6, 4.1, 0.5, 0, -0.1, 0, 12); for (let i = 0; i < 11; i++) { const a = -0.45 + (i / 10) * (Math.PI + 0.9), b = a + 0.38, p = (t: number, o = 0) => new Vector3(Math.cos(t) * (3.1 + o), 3.2 + Math.sin(t) * (3.1 + o), 0); k.beam(basalt, p(a), p(b), 0.42, 0.40, 6); if (i % 2 === 1) k.beam(basalt, p(a), p(a, 1.7), 0.30, 0.02, 5, false); } k.build(this.group, this.solids); this.buildings.footprints.push({ x, z, r: 2.2 }); };
    const cl = lm.demonCamp, outA = cl[0] - 14, outZ = cl[2] - 12, inn = lm.demonGate, back = Math.atan2(cx - inn[0], cz - inn[2]), y0 = this.y(outA, outZ), y1 = this.y(inn[0], inn[2]), yo = 0.7; gate(outA, outZ, yo); gate(inn[0], inn[2], back);
    const at = (x: number, y: number, z: number, yaw: number, d: number) => new Vector3(x + Math.sin(yaw) * d, y + 0.6, z + Math.cos(yaw) * d);
    this.portals.push({ at: new Vector3(outA, y0 + 3.2, outZ), to: at(inn[0], y1, inn[2], back, 7), yaw: yo, label: 'Masuki Dunia Iblis', color: 0xff3a1c }, { at: new Vector3(inn[0], y1 + 3.2, inn[2]), to: at(outA, y0, outZ, yo, 6), yaw: back, label: 'Kembali ke lembah', color: 0x58d8ff });
  }

  // --- dwarf hall ------------------------------------------------------------

  private cave(rocks: Rocks, terrain: Material, stone: Material) {
    const { data } = this, c = data.meta.cave; shared.uDelve.value.set(c.x, c.z, c.y, c.yaw); shared.uDelveSize.value.set(c.r, c.half, c.mouth); const W = c.cols, half = data.half, wx = (i: number) => (c.col + i) * c.cell - half, wz = (j: number) => (c.row + j) * c.cell - half;
    const lid = (x: number, z: number) => { const u = clamp((x + half) / c.cell - c.col, 0, W - 1.001), v = clamp((z + half) / c.cell - c.row, 0, c.rows - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, L = data.lid; return (L[j * W + i] * (1 - f) + L[j * W + i + 1] * f) * (1 - g) + (L[(j + 1) * W + i] * (1 - f) + L[(j + 1) * W + i + 1] * f) * g; };
    const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), P = (a: number, s: number): [number, number] => [c.x + sn * a + cs * s, c.z + cs * a - sn * s]; let open = c.r; while (open < c.mouth && lid(...P(open, 0)) - c.y > 8.5) open += 1; open -= 1;
    const along = (x: number, z: number) => (x - c.x) * sn + (z - c.z) * cs;
    const sheet = (y: (x: number, z: number, d: number) => number | null, flip: boolean) => {
      const pos: number[] = [], idx: number[] = [], id = new Map<number, number>(), n = 2, step = c.cell / n, put = (i: number, j: number) => { const k = j * 4096 + i; let v = id.get(k); if (v === undefined) { const x = wx(0) + i * step, z = wz(0) + j * step, h = y(x, z, data.caveDepth(x, z)); if (h === null) return -1; v = pos.length / 3; pos.push(x, h, z); id.set(k, v); } return v; };
      for (let j = 0; j < (c.rows - 1) * n; j++) for (let i = 0; i < (W - 1) * n; i++) { const q = [put(i, j), put(i + 1, j), put(i, j + 1), put(i + 1, j + 1)]; if (q.includes(-1)) continue; const [a, b, d, e] = q; if (flip) idx.push(a, b, d, b, e, d); else idx.push(a, d, b, b, d, e); }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('color', new BufferAttribute(new Float32Array(pos.length).fill(0.8), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.computeBoundingSphere(); return g;
    };
    const top = sheet((x, z, d) => (d < -5.5 || (d > -5 && along(x, z) > open + 1.2) ? null : lid(x, z) + 0.05), false);
    const arch = (x: number, z: number, d: number) => { const room = c.r - Math.hypot(x - c.x, z - c.z), n = Math.sin(x * 0.61) * Math.cos(z * 0.53) * 0.7 + Math.sin(x * 1.7 + z * 1.3) * 0.25; return Math.min(c.y + 7 + smoothstep(-2, 24, room) * 15 + n * (0.4 + smoothstep(0, 10, d)), lid(x, z) - 0.3); };
    const roof = sheet((x, z, d) => (d < -5.2 || along(x, z) > open + 0.6 ? null : arch(x, z, d)), true), rock = rocks.parts.get('cliff0')![0].material, id = new Matrix4();
    for (const [g, m] of [[top, terrain], [roof, rock]] as const) { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; this.group.add(o); this.solids.push({ geometry: g, matrix: id, x: c.x, z: c.z }); }
    // carved gate at the mouth
    const [fx, fz] = P(open, 0), h = Math.max(lid(fx, fz) - c.y, 9) + 1.6, face = new Shape(); face.moveTo(-15, -2); face.lineTo(-4.6, -2); face.lineTo(-4.6, 4.4); face.absarc(0, 4.4, 4.6, Math.PI, 0, true); for (const [x, y] of [[4.6, -2], [15, -2], [15, h * 0.8], [10, h], [-10, h], [-15, h * 0.8]]) face.lineTo(x, y);
    const k = new Kit(new Matrix4().compose(new Vector3(fx, c.y, fz), new Quaternion().setFromAxisAngle(UP, c.yaw), new Vector3(1, 1, 1))), gold = this.metal(0xc9962f, 0.35, 'dwarfgold'); k.add(stone, new ExtrudeGeometry(face, { depth: 2.4, bevelEnabled: false }), new Matrix4().makeTranslation(0, 0, -1.4));
    for (const s of [-1, 1]) { k.post(stone, 1.25, 1.0, 6.6, s * 6.4, 0, 1.4, 8); k.post(stone, 1.6, 1.6, 0.8, s * 6.4, 0, 1.4, 8); k.post(gold, 1.12, 1.12, 0.35, s * 6.4, 5.6, 1.4, 8, false); k.box(stone, 2.9, 0.9, 2.9, s * 6.4, 7.0, 1.4); } k.box(stone, 16.5, 1.1, 1.6, 0, 9.4 > h ? h - 0.8 : 9.4, 1.2); k.build(this.group, this.solids);
    const lamp = this.glow(0xffa24a, 3, 'warm'), blue = this.glow(0x39e0c8, 2, 'cool');
    const fit = new Kit(); const light = (x: number, y: number, z: number, color: Color, mat: Material, r: number) => { fit.add(mat, new SphereGeometry(0.24, 10, 8), new Matrix4().makeTranslation(x, y, z), false); this.lamps.push({ at: new Vector3(x, y, z), color, r, day: 1 }); };
    for (const s of [-1, 1]) { const [x, z] = P(open + 3.4, s * 4.9); light(x, c.y + 4.6, z, WARM, lamp, 13); }
    for (let a = 8; a < open - 4 - c.r; a += 11) for (const s of [-1, 1]) { const [x, z] = P(c.r + a, s * 5.3), y = c.y + 3.2; fit.post(this.wood, 0.16, 0.14, 3.2, x, c.y - 0.1, z, 6); light(x, y + 0.25, z, WARM, lamp, 17); }
    // the hall: a ring of columns, forge, anvils, tables, chests
    for (let i = 0; i < 10; i++) { const a = c.yaw + 0.314 + (i / 10) * 6.283, x = c.x + Math.sin(a) * 23, z = c.z + Math.cos(a) * 23, H = arch(x, z, data.caveDepth(x, z)) - c.y + 0.6; fit.post(stone, 1.7, 1.7, 1.0, x, c.y - 0.2, z, 8); fit.post(stone, 1.25, 1.05, H, x, c.y, z, 8); fit.post(gold, 1.28, 1.28, 0.3, x, c.y + 4.4, z, 8, false); fit.post(stone, 1.0, 1.9, 1.4, x, c.y + H - 1.9, z, 8, false); if (i % 2) { const lx = c.x + Math.sin(a) * 21.4, lz = c.z + Math.cos(a) * 21.4; light(lx, c.y + 4.4, lz, WARM, lamp, 27); } }
    const [ax, az] = P(-20, 0), dark = this.buildings.material('stone', 'dark'); fit.box(dark, 9, 3.2, 5, ax, c.y + 1.4, az, c.yaw); fit.box(this.glow(0xff5a14, 4.5, 'forge'), 4.6, 1.3, 0.3, ax + sn * 2.5, c.y + 1.3, az + cs * 2.5, c.yaw, false); fit.beam(dark, new Vector3(ax, c.y + 2.8, az), new Vector3(ax, c.y + 19, az), 2.6, 1.0, 8); this.lamps.push({ at: new Vector3(ax + sn * 5, c.y + 2.2, az + cs * 5), color: EMBER, r: 32, day: 1 });
    const iron = worldMaterial(new MeshStandardMaterial({ color: 0x4a4d52, metalness: 0.9, roughness: 0.42 }), { key: 'anvil' }); for (const s of [-6, 6]) { const [x, z] = P(-10, s); fit.post(this.wood, 0.55, 0.5, 0.6, x, c.y, z, 9); fit.box(iron, 1.3, 0.35, 0.5, x, c.y + 0.95, z, c.yaw); fit.box(iron, 0.5, 0.3, 0.35, x, c.y + 0.72, z, c.yaw); }
    for (const s of [-1, 1]) { const [x, z] = P(4, s * 13); fit.box(this.wood, 1.4, 0.14, 6.4, x, c.y + 0.95, z, c.yaw); for (const e of [-1, 1]) { const [px, pz] = P(4 + e * 2.7, s * 13); fit.box(this.wood, 1.1, 0.9, 0.2, px, c.y + 0.45, pz, c.yaw); } for (const e of [-1, 1]) { const [bx, bz] = P(4, s * 13 + e * 1.3); fit.box(this.wood, 0.4, 0.12, 6, bx, c.y + 0.5, bz, c.yaw); } }
    const rnd = rng(17); for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, d = c.r - 3 - rnd() * 3, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d; if (along(x, z) > c.r - 9) continue; const l = 0.9 + rnd() * 2.2; fit.add(blue, crystalShape(), new Matrix4().compose(new Vector3(x, this.y(x, z) - 0.2, z), new Quaternion().setFromUnitVectors(UP, new Vector3((c.x - x) / d * rnd(), 1, (c.z - z) / d * rnd()).normalize()), new Vector3(l * 0.7, l, l * 0.7)), false); if (i % 6 === 0) this.lamps.push({ at: new Vector3(x, c.y + 2.5, z), color: JADE, r: 14, day: 1 }); }
    fit.build(this.group, this.solids);
  }

  // --- world tree ------------------------------------------------------------

  private tree(forest: Forest, rich: boolean) {
    const [x0, , z0] = this.data.meta.landmarks.worldTree, y0 = this.y(x0, z0) - 1.2, r = rng(909), planks = this.buildings.material('planks'), wood = this.wood, bark = forest.giant.bark.material, R = (h: number) => 6.6 * (1 - h / 150) + 6.6 * Math.exp(-Math.max(h, 0) / 5.5), at = (a: number, d: number, h: number) => new Vector3(x0 + Math.sin(a) * d, y0 + h, z0 + Math.cos(a) * d);
    // trunk, roots and limbs share the willow bark
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], tube = (pts: Vector3[], rad: number[], sides: number, ridge: number, vScale: number) => {
      const base = pos.length / 3, d = new Vector3(), u = new Vector3(), w = new Vector3(); let len = 0; u.set(1, 0, 0);
      pts.forEach((p, i) => { d.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize(); u.addScaledVector(d, -u.dot(d)).normalize(); w.crossVectors(d, u); if (i) len += p.distanceTo(pts[i - 1]); for (let s = 0; s <= sides; s++) { const a = (s / sides) * 6.283, k = rad[i] * (1 + ridge * (0.55 * Math.sin(a * 7 + len * 0.05) + 0.35 * Math.sin(a * 13 - len * 0.09) + 0.2 * Math.sin(a * 3 + len * 0.03))); tmp.copy(p).addScaledVector(u, Math.cos(a) * k).addScaledVector(w, Math.sin(a) * k); pos.push(tmp.x, tmp.y, tmp.z); uv.push((s / sides) * Math.max(1, Math.round((rad[0] * 6.283) / vScale)), len / vScale); if (i && s < sides) { const q = base + (i - 1) * (sides + 1) + s, e = q + sides + 1; idx.push(q, q + 1, e, q + 1, e + 1, e); } } });
    };
    const H = 92, trunk = Array.from({ length: 34 }, (_, i) => { const h = (i / 33) ** 1.25 * H; return new Vector3(x0 + Math.sin(h * 0.045) * h * 0.035, y0 + h, z0 + Math.cos(h * 0.04) * h * 0.03); }); tube(trunk, trunk.map((p) => R(p.y - y0)), 44, 0.07, 5);
    for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283 + r() * 0.3, L = 13 + r() * 12, pts = Array.from({ length: 9 }, (_, k) => { const t = k / 8, d = 6 + t * L, b = a + Math.sin(t * 3 + i) * 0.22, p = at(b, d, 0); p.y = this.y(p.x, p.z) + 2.6 * (1 - t) ** 1.6 + 0.4 - t * 1.3; return p; }); tube(pts, pts.map((_, k) => 2.1 * (1 - k / 8.6) + 0.12), 10, 0.09, 4); }
    const crown: Vector3[] = []; for (let i = 0; i < 15; i++) { const a = i * 2.4, h = 44 + i * 3.2, L = 40 - Math.abs(i - 5) * 1.6, rise = 10 + r() * 12, pts = Array.from({ length: 9 }, (_, k) => { const t = k / 8, p = at(a + Math.sin(t * 2.5 + i) * 0.16, 2 + t * L, h + rise * t ** 0.8 - 4 * t * t); return p; }); tube(pts, pts.map((_, k) => (2.5 - i * 0.07) * (1 - k / 9) + 0.14), 9, 0.06, 4); for (const t of [4, 5, 6, 7, 8]) crown.push(pts[t].clone().add(new Vector3((r() - 0.5) * 9, 3 + r() * 5, (r() - 0.5) * 9))); }
    for (let i = 0; i < 34; i++) { const a = i * 2.4, e = Math.acos(1 - (i / 34) * 1.05), b = at(a, Math.sin(e) * 33, 84 + Math.cos(e) * 24); crown.push(b); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.computeVertexNormals(); const col = new Float32Array(pos.length); for (let i = 0; i < col.length; i += 3) col[i + 1] = 0.85; g.setAttribute('color', new BufferAttribute(col, 3)); g.computeBoundingSphere();
    const body = new Mesh(g, bark); body.castShadow = body.receiveShadow = true; this.group.add(body); this.solids.push({ geometry: g, matrix: new Matrix4(), x: x0, z: z0 });
    const list = rich ? crown : crown.filter((_, i) => i % 2 === 0), leaf = forest.giant.crown, im = new InstancedMesh(leaf.geometry, leaf.material, list.length), m = new Matrix4(), q = new Quaternion(), c = leaf.geometry.boundingSphere!.center;
    list.forEach((p, i) => { const s = (rich ? 1.7 : 2.3) + r() * 0.6; q.setFromAxisAngle(UP, r() * 6.283); tmp.copy(c).multiplyScalar(s).applyQuaternion(q); im.setMatrixAt(i, m.compose(p.clone().sub(tmp), q, new Vector3(s, s, s))); }); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); this.group.add(im);
    // ring decks, spiral walk and tree houses
    const k = new Kit(), rope = worldMaterial(new MeshStandardMaterial({ color: 0x8a7350, roughness: 1 }), { key: 'rope' }), rail = (a: Vector3, b: Vector3, posts = true) => { if (posts) k.post(wood, 0.09, 0.08, 1.15, a.x, a.y, a.z, 6, false); const A = a.clone().add(new Vector3(0, 1.05, 0)), B = b.clone().add(new Vector3(0, 1.05, 0)); k.beam(rope, A, B, 0.04, 0.04, 4, false); k.beam(rope, A.clone().setY(A.y - 0.45), B.clone().setY(B.y - 0.45), 0.03, 0.03, 4, false); };
    const deck = (c: Vector3, r0: number, r1: number, gaps: [number, number][]) => {
      const n = Math.max(18, Math.round(r1 * 3)); k.add(planks, new RingGeometry(Math.max(r0, 0.01), r1, n, 2).rotateX(-Math.PI / 2), new Matrix4().makeTranslation(c.x, c.y, c.z)); k.add(planks, new RingGeometry(Math.max(r0, 0.01), r1, n, 1).rotateX(Math.PI / 2), new Matrix4().makeTranslation(c.x, c.y - 0.35, c.z), false); k.add(wood, new CylinderGeometry(r1, r1, 0.4, n, 1, true), new Matrix4().makeTranslation(c.x, c.y - 0.18, c.z));
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, b = ((i + 1) / n) * 6.283; if (gaps.some(([g0, w]) => Math.abs(((((a + b) / 2 - g0) % 6.283) + 9.425) % 6.283 - 3.1416) < w / r1)) continue; rail(new Vector3(c.x + Math.sin(a) * (r1 - 0.2), c.y, c.z + Math.cos(a) * (r1 - 0.2)), new Vector3(c.x + Math.sin(b) * (r1 - 0.2), c.y, c.z + Math.cos(b) * (r1 - 0.2))); }
      this.decks.push({ x: c.x, z: c.z, y: c.y, r0, r: r1 - 0.4 });
    };
    const lampAt = (p: Vector3, h: number) => { k.add(lantern, new SphereGeometry(0.26, 10, 8), new Matrix4().makeScale(1, 1.25, 1).setPosition(p.x, p.y + h, p.z), false); k.beam(rope, new Vector3(p.x, p.y + h, p.z), new Vector3(p.x, p.y + h + 1.1, p.z), 0.015, 0.015, 4, false); this.lamps.push({ at: new Vector3(p.x, p.y + h, p.z), color: JADE, r: 15, day: 0.15 }); }, lantern = this.glow(0x4ff0b8, 2.6, 'elf');
    const ring = (h: number, r1: number, sats: number[], end: number) => {
      const c = at(0, 0, h), links = sats.map((s) => meet + s); deck(c, R(h) * 0.86, r1, [[end, 2.4], ...links.map((a): [number, number] => [a, 1.7])]); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.3; k.beam(wood, at(a, R(h - 7) - 0.4, h - 7), at(a, r1 - 1.6, h - 0.35), 0.34, 0.26, 7); lampAt(at(a, R(h) + 1.2, h), 3.2); }
      links.forEach((a, i) => { const D = r1 + 15, p = at(a, D, h), P = 6.8; deck(p, 0, P, [[a + Math.PI, 1.6]]); k.beam(bark as Material, at(a, R(h - 13) - 1, h - 13), at(a, D, h - 0.4), 1.5, 0.75, 9); for (const w of [-0.9, 0.9]) k.beam(wood, at(a, D - 9, h - 7), at(a + w * 0.14, D + 2, h - 0.4), 0.4, 0.22, 7);
        const mid = (r1 + D - P) / 2, len = D - P - r1 + 0.8, m4 = at(a, mid, h - 0.12); k.box(planks, 2.5, 0.22, len, m4.x, m4.y, m4.z, a); for (const s of [-1, 1]) { const o = (d: number) => at(a, d, h).add(new Vector3(Math.cos(a) * 1.15 * s, 0, -Math.sin(a) * 1.15 * s)); rail(o(r1), o(mid)); rail(o(mid), o(D - P)); }
        this.decks.push({ x: m4.x, z: m4.z, y: h + y0, r0: 0, r: 1.1 }); const o = this.buildings.place('pavilion', p.x, p.y - 0.02, p.z, a + Math.PI, 0.72, i % 2 ? 'plain' : 'jade'); this.solids.push(...o.solids); lampAt(at(a + 0.16, D - 5.6, h), 2.7); lampAt(at(a - 0.16, D - 5.6, h), 2.7); });
    };
    ring(T1, 13.6, [1.75, 3.14, 4.5], meet); ring(T2, 11.4, [1.9, 4.2], TURN + (T2 / 12) * 6.283);
    const steps = Math.round((T2 / 12) * 6.283 * 6), S = (i: number) => { const h = (i / steps) * T2, a = TURN + (h / 12) * 6.283, d = Math.max(R(h) + 2.2, h < T1 ? 17.4 - h * 0.12 : 15.2 - (h - T1) * 0.13); return { h, a, d }; };
    const rp: number[] = [], ri: number[] = []; for (let i = 0; i <= steps; i++) { const { h, a, d } = S(i); for (const e of [-1.45, 1.45]) rp.push(...at(a, d + e, h + 0.02 - (i === 0 ? 0.6 : 0)).toArray()); if (i) { const b = i * 2; ri.push(b - 2, b, b - 1, b - 1, b, b + 1); } if (i % 6 === 0 && i < steps) { const n = S(Math.min(steps, i + 6)); rail(at(a, d + 1.4, h), at(n.a, n.d + 1.4, n.h)); const foot = at(a, R(h - 4) - 0.6, h - 4); if (h > 3) k.beam(wood, foot, at(a, d + 1.2, h - 0.25), 0.2, 0.14, 6, false); if (i % 24 === 0 && h > 2) lampAt(at(a, d + 1.4, h), 2.3); } }
    const rg = new BufferGeometry(); rg.setAttribute('position', new BufferAttribute(new Float32Array(rp), 3)); rg.setIndex(ri); rg.computeVertexNormals(); k.add(planks, rg, new Matrix4()); const under = rg.clone(); under.setIndex([...ri].reverse()); under.computeVertexNormals(); k.add(planks, under, new Matrix4().makeTranslation(0, -0.18, 0), false);
    k.build(this.group, this.solids); this.buildings.footprints.push({ x: x0, z: z0, r: 11 });
    this.spots.set('vaelshira', { at: at(meet + 2.4, 10.2, T2), yaw: meet + 2.4 }); this.spots.set('treeRing', { at: at(meet + 1, 10.5, T1), yaw: meet + 1 }); this.spots.set('treeHigh', { at: at(meet + 5.2, 9.6, T2), yaw: 0 });
  }

  // --- sects and camps -------------------------------------------------------

  private sects(stone: Material, gold: Material, bronze: Material) {
    const lm = this.data.meta.landmarks, marble = worldMaterial(new MeshStandardMaterial({ color: 0xc9c5ba, roughness: 0.62, vertexColors: true }), { key: 'marble', edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vec3(0.30, 0.29, 0.26), vec3(1.0), vColor.r);'); } });
    const put = (name: string, prop: string, mat: Material, a: number, b: number, turn: number, s: number) => { const f = GROUNDS[name].face, [x, z] = local(lm[name], f, a, b); this.prop(prop, mat, x, this.y(x, z) - 0.08, z, f + turn, s); return new Vector3(x, this.y(x, z), z); }, spot = (id: string, name: string, a: number, b: number) => { const f = GROUNDS[name].face, [x, z] = local(lm[name], f, a, b); this.spots.set(id, { at: new Vector3(x, this.y(x, z), z), yaw: f }); };
    const f = GROUNDS.buddha.face, [bx, bz] = local(lm.buddha, f, 0, -33), by = this.y(bx, bz), k = new Kit(new Matrix4().compose(new Vector3(bx, by, bz), new Quaternion().setFromAxisAngle(UP, f), new Vector3(1, 1, 1))); for (let i = 0; i < 3; i++) k.post(stone, 13.4 - i * 0.9, 13.2 - i * 0.9, 0.75, 0, -0.25 + i * 0.7, 0, 32); for (let i = 0; i < 6; i++) k.box(stone, 6, 0.36, 0.7, 0, 0.12 + i * 0.35, 15.4 - i * 0.62); k.build(this.group, this.solids);
    this.prop('buddha', gold, bx, by + 1.85, bz, f, 5.2); const halo = new Mesh(new TorusGeometry(4.6, 0.32, 10, 72), gold); halo.geometry.setAttribute('color', new BufferAttribute(new Float32Array(halo.geometry.attributes.position.count * 3).fill(1), 3)); halo.position.set(bx - Math.sin(f) * 2.4, by + 22.6, bz - Math.cos(f) * 2.4); halo.rotation.y = f; halo.castShadow = true; this.group.add(halo); this.lamps.push({ at: new Vector3(bx + Math.sin(f) * 13, by + 9, bz + Math.cos(f) * 13), color: new Color(2.8, 1.9, 0.9), r: 34, day: 0 });
    const smoke = put('buddha', 'burner', bronze, 0, -8, 0, 1.9); this.fires.push({ at: smoke.setY(smoke.y + 2.5), size: 0.7, color: 0xff6a22 }); spot('kuil', 'buddha', 4.5, -3); spot('buddhaPray', 'buddha', 0, -1);
    for (const [n, m] of [['buddha', bronze], ['qingyun', marble], ['hehuan', marble]] as const) for (const s of [-1, 1]) put(n, 'lion', m, s * 7.5, 41, -s * 0.12, 2.1); put('qingyun', 'burner', bronze, 0, 2, 0, 1.6); put('hehuan', 'burner', marble, -9, -3, 0, 0.9); spot('qingyunElder', 'qingyun', 0, -8); spot('exorcist', 'hehuan', 3, -9);
    // the sword pavilion's field of planted blades
    const c = lm.eastHall, face = Math.atan2(200 - c[0], 200 - c[2]), steel = worldMaterial(new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.95, roughness: 0.3, envMapIntensity: 1.4 }), { key: 'blade', edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'vec3 kind = vColor.rgb; diffuseColor.rgb = kind.g > 1.5 ? vec3(0.80, 0.52, 0.18) : kind.g > 0.5 ? vec3(0.16, 0.06, 0.05) : vec3(0.55, 0.62, 0.68);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += kind.r * vec3(0.12, 0.65, 0.95) * (0.35 + uNight * 0.9 + 0.2 * sin(uTime * 1.5));'); } }), blade = swordShape(0.07), r = rng(321);
    const plant = (a: number, b: number, s: number, tilt: number) => { const [x, z] = local(c, face, a, b), y = this.y(x, z), o = new Mesh(blade, steel); o.scale.setScalar(s); o.position.set(x, y + s * 0.80, z); o.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(Math.sin(r() * 6.28) * tilt, -1, Math.cos(r() * 6.28) * tilt).normalize()); o.rotateZ(r() * 3.14); o.castShadow = true; o.updateMatrixWorld(); this.group.add(o); this.solids.push({ geometry: new CylinderGeometry(s * 0.05, s * 0.05, s * 1.0, 6).translate(0, s * 0.45, 0), matrix: new Matrix4().makeTranslation(x, y, z), x, z }); this.buildings.footprints.push({ x, z, r: s * 0.08 + 0.4 }); };
    plant(0, 38, 15, 0); for (const [a, b] of [[-13, 30], [13, 30], [-18, 42], [18, 42], [-9, 51], [9, 51]]) plant(a, b, 6.5 + r() * 2, 0.10); for (let i = 0; i < 34; i++) { const a = (r() - 0.5) * 56, b = 20 + r() * 38; if (Math.abs(a) < 5) continue; plant(a, b, 1.7 + r() * 1.7, 0.34); }
    const [sx, sz] = local(c, face, 0, 19); this.spots.set('pedang', { at: new Vector3(sx, this.y(sx, sz), sz), yaw: face }); this.lamps.push({ at: new Vector3(...[local(c, face, 0, 38)].map(([x, z]) => [x, this.y(x, z) + 6, z])[0] as [number, number, number]), color: new Color(0.5, 1.5, 2.6), r: 24, day: 0 });
  }

  private camps() {
    const lm = this.data.meta.landmarks, r = rng(88), k = new Kit(), bone = worldMaterial(new MeshStandardMaterial({ color: 0xb5aa90, roughness: 0.8 }), { key: 'bone' }), hide = worldMaterial(new MeshStandardMaterial({ color: 0x5a3f2a, roughness: 1, side: 2 }), { key: 'hide' });
    const fire = (x: number, z: number, s: number, color = 0xff6a22) => { const y = this.y(x, z); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; k.beam(this.wood, new Vector3(x + Math.sin(a) * s, y - 0.05, z + Math.cos(a) * s), new Vector3(x - Math.sin(a) * s * 0.1, y + s * 0.8, z - Math.cos(a) * s * 0.1), 0.12 * s, 0.09 * s, 6, false); } this.fires.push({ at: new Vector3(x, y + 0.1, z), size: s, color }); };
    const c = lm.ogreCamp; fire(c[0], c[2], 1.7); for (let i = 0; i < 44; i++) { const a = (i / 44) * 6.283; if (Math.abs(((a - 4.6 + 9.42) % 6.283) - 3.14) < 0.36) continue; const x = c[0] + Math.sin(a) * 30, z = c[2] + Math.cos(a) * 30, y = this.y(x, z), h = 4 + r() * 1.6; k.beam(this.wood, new Vector3(x, y - 0.8, z), new Vector3(x + Math.sin(a) * 0.5, y + h, z + Math.cos(a) * 0.5), 0.42, 0.34, 7); k.beam(bone, new Vector3(x + Math.sin(a) * 0.5, y + h, z + Math.cos(a) * 0.5), new Vector3(x + Math.sin(a) * 0.6, y + h + 1, z + Math.cos(a) * 0.6), 0.34, 0.02, 7, false); }
    for (let i = 0; i < 4; i++) { const a = 0.6 + i * 1.15, x = c[0] + Math.sin(a) * 19, z = c[2] + Math.cos(a) * 19, y = this.y(x, z); k.add(hide, new ConeGeometry(4.2, 5.4, 9, 1, true), new Matrix4().makeTranslation(x, y + 2.5, z)); for (let j = 0; j < 5; j++) { const b = (j / 5) * 6.283; k.beam(this.wood, new Vector3(x + Math.sin(b) * 0.3, y + 4.6, z + Math.cos(b) * 0.3), new Vector3(x + Math.sin(b) * 0.9, y + 6.6, z + Math.cos(b) * 0.9), 0.12, 0.08, 5, false); } this.buildings.footprints.push({ x, z, r: 4.2 }); }
    for (const s of [-1, 1]) { const a = 4.6 + s * 0.42, x = c[0] + Math.sin(a) * 30, z = c[2] + Math.cos(a) * 30, y = this.y(x, z); k.post(this.wood, 0.6, 0.5, 7, x, y - 0.4, z, 8); for (const q of [-1, 1]) k.beam(bone, new Vector3(x, y + 6.2, z), new Vector3(x + q * 1.5, y + 8, z), 0.28, 0.03, 7, false); }
    // ribs of a giant in the dinosaur valley, claw marks of the old world
    const d = lm.dinoValley, dx = d[0] + 16, dz = d[2] - 10; for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { const z = dz + i * 2.4, y = this.y(dx, z), H = 4.6 * Math.sin(0.5 + (i / 8) * 2.2), W = 3.4 * Math.sin(0.6 + (i / 8) * 2.0); let p = new Vector3(dx, y + 0.1, z); for (let j = 1; j <= 6; j++) { const t = j / 6, n = new Vector3(dx + s * W * Math.sin(t * 2.5), y + H * (1 - Math.cos(t * 2.5)) * 0.62, z + t * 0.8); k.beam(bone, p, n, 0.26 * (1.1 - t * 0.7), 0.26 * (0.95 - t * 0.7), 6); p = n; } }
    k.beam(bone, new Vector3(dx, this.y(dx, dz) + 0.1, dz - 5), new Vector3(dx, this.y(dx, dz + 19) + 0.1, dz + 21), 0.45, 0.2, 7); const t = lm.thornGrove; for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; fire(t[0] + Math.sin(a) * 15, t[2] + Math.cos(a) * 15, 0.5, 0x9a4dff); }
    for (let i = 0; i < 22; i++) { const a = r() * 6.283, e = 18 + r() * 26, x = t[0] + Math.sin(a) * e, z = t[2] + Math.cos(a) * e; let p = new Vector3(x, this.y(x, z) - 0.4, z), v = new Vector3(r() - 0.5, 1.4, r() - 0.5); for (let j = 0; j < 7; j++) { const n = p.clone().add(v); k.beam(this.wood, p, n, 0.34 * (1 - j / 7.6), 0.34 * (1 - (j + 1) / 7.6), 6, j < 3); if (j) k.beam(this.wood, n, n.clone().add(new Vector3((r() - 0.5) * 1.4, 0.3, (r() - 0.5) * 1.4)), 0.08, 0.005, 4, false); v = v.applyAxisAngle(new Vector3(Math.sin(a * 5), 0, Math.cos(a * 5)), 0.42); p = n; } }
    k.build(this.group, this.solids); for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; this.lamps.push({ at: new Vector3(t[0] + Math.sin(a) * 15, this.y(t[0], t[2]) + 2, t[2] + Math.cos(a) * 15), color: VIOLET, r: 15, day: 0.2 }); }
  }

  /** Highest standing surface at or just below `y`. */
  floor(x: number, z: number, y: number): number {
    let best = this.data.height(x, z); if (y < best + 2.5) return best;
    for (const d of this.decks) { if (d.y > y + 1.4 || d.y < best) continue; const r = Math.hypot(d.x - x, d.z - z); if (r < d.r && r > d.r0) best = d.y; } return best;
  }

  /** True where the ground lies in or right beside the lava lake. */
  molten(x: number, z: number, h: number) { const [cx, cz, r, level] = this.data.meta.lava; return h < level + 0.6 && Math.hypot(x - cx, z - cz) < r; }

  /** Feeds the closest lamps to the shaders and blends the regional atmosphere. */
  update(dt: number, cam: Vector3, player: Vector3) {
    const { data } = this, hell = data.hell(cam.x, cam.z) * smoothstep(data.meta.lava[3] + 190, data.meta.lava[3] + 90, cam.y), c = data.meta.cave, cave = data.caveDepth(cam.x, cam.z), lid = cave > 0 && cam.y < c.y + 24 ? smoothstep(-2, 6, Math.hypot(cam.x - c.x, cam.z - c.z) < c.r ? 9 : c.mouth - 8 - ((cam.x - c.x) * Math.sin(c.yaw) + (cam.z - c.z) * Math.cos(c.yaw))) : 0, k = 1 - Math.exp(-dt * 2.2);
    shared.uHell.value += (hell - shared.uHell.value) * k; shared.uCave.value += (lid - shared.uCave.value) * k; if (shared.uHell.value < 0.002) shared.uHell.value = 0;
    if ((this.flip -= dt) < 0) { this.flip = 0.2; const far = (l: Lamp) => l.at.distanceTo(player) - l.r; this.near = this.lamps.filter((l) => l.at.distanceToSquared(cam) < 9e3).sort((a, b) => far(a) - far(b)).slice(0, LAMPS); }
    for (let i = 0; i < LAMPS; i++) { const l = this.near[i], p = shared.uLampPos.value[i], o = shared.uLampCol.value[i]; if (!l) { p.set(0, -1e5, 0, 1); continue; } const e = Math.max(l.day, shared.uNight.value, shared.uCave.value) * (1 + 0.7 * shared.uCave.value) * (0.93 + 0.07 * Math.sin(shared.uTime.value * 9 + i * 2)) * smoothstep(92, 60, l.at.distanceTo(cam)); p.set(l.at.x, l.at.y, l.at.z, l.r); o.set(l.color.r * e, l.color.g * e, l.color.b * e); }
  }
}
