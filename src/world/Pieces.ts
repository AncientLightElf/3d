import { BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math';
import { lotusShape } from '../fx/shapes';
import { worldMaterial } from '../rendering/shared';
import type { Buildings, Solid } from './Buildings';
import { Kit } from './Kit';
import type { Fire, Lamp, Lands } from './Lands';

export interface Made { root: Group; solids: Solid[]; fire?: Fire; lamp?: Lamp; r: number }
const ARCH: Record<string, [string, number]> = { rumah: ['hallS', 1], aula: ['hall', 1.15], gazebo: ['pavilion', 1], menara: ['pagodaS', 1], gerbang: ['gate', 1.05], lentera: ['lentera', 1] };
const UP = new Vector3(0, 1, 0);

/** Builds player-made structures from the shared architecture kit and a few carved props. */
export class Pieces {
  private soil: Material;
  private spring: Material;
  private crops = new Map<string, Mesh['geometry']>();
  private cropMat: Material;
  constructor(private buildings: Buildings, private wood: Material, private lands: Lands) {
    this.soil = worldMaterial(new MeshStandardMaterial({ color: 0x3a261a, roughness: 1 }), { key: 'soil' }); this.cropMat = worldMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: 2 }), { key: 'crop', translucency: 0.7 });
    this.spring = worldMaterial(new MeshStandardMaterial({ color: 0x2f9a94, roughness: 0.08, emissive: 0x0c4a48, emissiveIntensity: 0.35 }), { key: 'spring', edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n vec2 wq = gl_FragCoord.xy * 0.004; normal = normalize(normal + 0.10 * (texture2D(uNoise, wq + uTime * 0.03).rgb - 0.5));'); } });
  }

  make(id: string, x: number, y: number, z: number, yaw: number): Made {
    const root = new Group(), solids: Solid[] = [], arch = ARCH[id];
    if (arch) { const [type, s] = arch, p = this.buildings.place(type === 'lentera' ? 'lantern' : type, x, y - 0.05, z, yaw, s); root.add(p.lod); return { root, solids: p.solids, r: 0, lamp: id === 'lentera' ? { at: new Vector3(x, y + 1.5, z), color: new Color(3.4, 1.9, 0.8), r: 13, day: 0 } : undefined }; }
    const k = new Kit(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(1, 1, 1))), stone = this.buildings.material('stone'), made: Made = { root, solids, r: 0 }, r = rng(5);
    if (id === 'ladang') { k.box(this.soil, 2.4, 0.24, 2.4, 0, 0.02, 0, 0, false); for (const s of [-1, 1]) { k.box(this.wood, 2.7, 0.3, 0.14, 0, 0.05, s * 1.28, 0, false); k.box(this.wood, 0.14, 0.3, 2.7, s * 1.28, 0.05, 0, 0, false); } for (let i = 0; i < 4; i++) k.box(this.soil, 2.3, 0.14, 0.26, 0, 0.16, -0.9 + i * 0.6, 0, false); }
    if (id === 'api') { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; k.add(stone, new SphereGeometry(0.19 + r() * 0.06, 7, 5), new Matrix4().makeTranslation(Math.sin(a) * 0.72, 0.08, Math.cos(a) * 0.72), false); } for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; k.beam(this.wood, new Vector3(Math.sin(a) * 0.55, 0.05, Math.cos(a) * 0.55), new Vector3(-Math.sin(a) * 0.05, 0.5, -Math.cos(a) * 0.05), 0.07, 0.05, 6, false); } made.fire = { at: new Vector3(x, y + 0.1, z), size: 0.62, color: 0xff6a22 }; }
    if (id === 'meja') { k.post(this.wood, 0.3, 0.26, 0.42, 0, 0, 0, 10); k.post(this.wood, 0.85, 0.88, 0.1, 0, 0.42, 0, 24); for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.78; k.post(this.wood, 0.3, 0.33, 0.22, Math.sin(a) * 1.35, 0, Math.cos(a) * 1.35, 12); k.post(stone, 0.05, 0.07, 0.08, Math.sin(a) * 0.55, 0.52, Math.cos(a) * 0.55, 10, false); } k.add(stone, new SphereGeometry(0.17, 14, 10), new Matrix4().makeScale(1, 0.8, 1).setPosition(0, 0.65, 0), false); k.beam(stone, new Vector3(0.12, 0.64, 0), new Vector3(0.32, 0.74, 0), 0.03, 0.02, 6, false); k.add(stone, new TorusGeometry(0.11, 0.018, 6, 14), new Matrix4().makeTranslation(-0.2, 0.68, 0), false); }
    if (id === 'kolam') { for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283, s = 0.42 + r() * 0.25; k.add(stone, new SphereGeometry(s, 8, 6), new Matrix4().makeScale(1, 0.75, 1).setPosition(Math.sin(a) * 2.75, 0.06, Math.cos(a) * 2.75), false); } k.add(this.spring, new CylinderGeometry(2.6, 2.6, 0.06, 40), new Matrix4().makeTranslation(0, 0.22, 0), false); }
    if (id === 'tempa') { k.box(stone, 2.2, 1.1, 1.6, 0, 0.5, 0); k.beam(stone, new Vector3(0, 1, -0.2), new Vector3(0, 3.6, -0.2), 0.62, 0.34, 8); k.box(this.wood, 0.7, 0.55, 0.5, 2, 0.27, 0.6); k.box(stone, 1.0, 0.26, 0.42, 2, 0.68, 0.6); made.fire = { at: new Vector3(x + Math.sin(yaw) * 0.85, y + 0.7, z + Math.cos(yaw) * 0.85), size: 0.5, color: 0xff6a22 }; }
    k.build(root, solids); if (made.fire) made.lamp = { at: made.fire.at.clone().add(new Vector3(0, 0.7, 0)), color: new Color(5.2, 1.7, 0.45), r: 13, day: 0.35 }; return made;
  }

  /** Ripe plant geometry of a crop: nine plants on one plot. */
  crop(seed: string, color: number): Mesh {
    let g = this.crops.get(seed); if (!g) {
      const r = rng(9), parts: Mesh['geometry'][] = [], fruit = new Color(color), leaf = new Color(0x3f8a34), add = (b: Mesh['geometry'], m: Matrix4, c: Color) => { const n = (b.index ? b.toNonIndexed() : b.clone()).applyMatrix4(m), N = n.attributes.position.count, a = new Float32Array(N * 3); for (let i = 0; i < N; i++) c.toArray(a, i * 3); for (const e of Object.keys(n.attributes)) if (!['position', 'normal'].includes(e)) n.deleteAttribute(e); n.setAttribute('color', new BufferAttribute(a, 3)); parts.push(n); }, at = (x: number, y: number, z: number, s: number, dir = UP) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromUnitVectors(UP, dir), new Vector3(s, s, s));
      const spots: [number, number][] = seed === 'bpersik' ? [[0, 0]] : seed === 'bteratai' ? [[-0.6, -0.6], [0.6, -0.5], [0, 0.1], [-0.55, 0.65], [0.6, 0.6]] : [-0.8, -0.27, 0.27, 0.8].flatMap((a): [number, number][] => [-0.9, -0.3, 0.3, 0.9].map((b) => [a, b]));
      for (const [x, z] of spots) {
        const j = () => (r() - 0.5) * 0.14;
        if (seed === 'bpadi') for (let i = 0; i < 7; i++) { const d = new Vector3(r() - 0.5, 1.7, r() - 0.5).normalize(), h = 0.6 + r() * 0.3, px = x + j(), pz = z + j(); add(new ConeGeometry(0.018, h, 4).translate(0, h / 2, 0), at(px, 0.15, pz, 1, d), leaf.clone().lerp(fruit, 0.55)); add(new SphereGeometry(0.05, 6, 5).scale(0.7, 1.9, 0.7), at(px + d.x * h, 0.15 + d.y * h, pz + d.z * h, 1, d), fruit); }
        else if (seed === 'bginseng') { for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + r(), d = new Vector3(Math.sin(a), 0.75, Math.cos(a)).normalize(); add(new ConeGeometry(0.075, 0.42, 5).scale(1, 1, 0.25).translate(0, 0.21, 0), at(x, 0.24, z, 1, d), leaf); } add(new SphereGeometry(0.075, 8, 6), at(x, 0.5, z, 1), fruit); add(new CylinderGeometry(0.05, 0.03, 0.2, 7), at(x, 0.2, z, 1), new Color(0xd8a868)); }
        else if (seed === 'bteratai') { add(new CylinderGeometry(0.015, 0.02, 0.4, 5).translate(0, 0.2, 0), at(x, 0.15, z, 1), leaf); add(lotusShape(3, 9), at(x, 0.52, z, 0.24), fruit); add(new CylinderGeometry(0.3, 0.02, 0.05, 12), at(x + 0.22, 0.26, z + 0.1, 1), leaf); }
        else { add(new CylinderGeometry(0.07, 0.13, 1.2, 7).translate(0, 0.6, 0), at(0, 0.1, 0, 1), new Color(0x6a4630)); for (let i = 0; i < 16; i++) { const a = i * 2.4, h = 1.1 + (i / 16) * 1.0, d = 0.75 * Math.sin((i / 16) * 2.6 + 0.4); add(new SphereGeometry(0.34, 7, 5).scale(1, 0.7, 1), at(Math.sin(a) * d, h, Math.cos(a) * d, 1), leaf.clone().multiplyScalar(0.8 + r() * 0.5)); if (i % 2) add(new SphereGeometry(0.13, 9, 7), at(Math.sin(a) * (d + 0.3), h - 0.12, Math.cos(a) * (d + 0.3), 1), fruit); } }
      }
      g = mergeGeometries(parts); this.crops.set(seed, g);
    }
    const m = new Mesh(g, this.cropMat); m.castShadow = m.receiveShadow = true; return m;
  }

  /** Lights and fires a piece brings along. */
  light(m: Made) { if (m.fire) this.lands.fires.push(m.fire); if (m.lamp) this.lands.lamps.push(m.lamp); }
  remove(m: Made) { m.root.removeFromParent(); const f = this.lands.fires, l = this.lands.lamps; if (m.fire && f.includes(m.fire)) f.splice(f.indexOf(m.fire), 1); if (m.lamp && l.includes(m.lamp)) l.splice(l.indexOf(m.lamp), 1); }
}
