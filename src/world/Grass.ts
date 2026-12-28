import { BufferAttribute, DataTexture, DataUtils, DoubleSide, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, Vector3, Vector4 } from 'three';
import { fbm2, rng, smoothstep } from '../core/math';
import type { Quality } from '../core/Quality';
import { worldMaterial } from '../rendering/shared';
import type { WorldData } from './WorldData';

const WIN = 160;

/** Camera-wrapped instanced tufts and wildflowers. A small height/density window is re-sampled as the player moves; everything else happens on the GPU. */
export class Grass {
  readonly group = new Group();
  private window: DataTexture;
  private center = { value: new Vector4(1e9, 1e9, WIN, 0) };
  private field = { value: new Vector4() };
  private grass: Mesh;
  private flowers: Mesh;

  constructor(private data: WorldData, q: Quality) {
    this.window = new DataTexture(new Uint16Array(WIN * WIN * 4), WIN, WIN, RGBAFormat, HalfFloatType); this.window.minFilter = this.window.magFilter = LinearFilter;
    this.grass = new Mesh(new InstancedBufferGeometry(), this.material(false)); this.flowers = new Mesh(new InstancedBufferGeometry(), this.material(true));
    for (const m of [this.grass, this.flowers]) { m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); }
    this.setQuality(q);
  }

  setQuality(q: Quality) {
    const n = Math.round((q.grassRadius * 2) ** 2 * q.grassDensity); this.field.value.set(q.grassRadius * 2, q.grassRadius, 0, 0);
    this.build(this.grass, this.tuft(), n, 3); this.build(this.flowers, this.flower(), Math.round(n / 13), 4);
  }

  private build(mesh: Mesh, base: { p: number[]; n: number[]; u: number[]; c: number[]; i: number[] }, count: number, seed: number) {
    mesh.geometry.dispose();
    const g = new InstancedBufferGeometry(), r = rng(seed), d = new Float32Array(count * 4);
    for (let i = 0; i < d.length; i++) d[i] = r();
    g.setIndex(base.i); g.setAttribute('position', new BufferAttribute(new Float32Array(base.p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(base.n), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(base.u), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(base.c), 3));
    g.setAttribute('iSeed', new InstancedBufferAttribute(d, 4)); g.instanceCount = count; mesh.geometry = g;
  }

  /** Six curved blades; uv.y is the height along the blade. */
  private tuft() {
    const o = { p: [] as number[], n: [] as number[], u: [] as number[], c: [] as number[], i: [] as number[] }, r = rng(5);
    for (let b = 0; b < 6; b++) {
      const a = b * 1.047 + r() * 0.8, x = Math.cos(a) * 0.10 * r(), z = Math.sin(a) * 0.10 * r(), h = 0.22 + r() * 0.26, w = 0.010 + r() * 0.008, lean = 0.10 + r() * 0.26, c = Math.cos(a), s = Math.sin(a), t = r();
      const base = o.p.length / 3;
      for (const [y, k] of [[0, 1], [0.45, 0.8], [0.8, 0.45]]) for (const e of [-1, 1]) { const l = lean * y * y; o.p.push(x + c * l - s * w * k * e, h * y, z + s * l + c * w * k * e); o.n.push(c * 0.35 - s * e * 0.35, 0.85, s * 0.35 + c * e * 0.35); o.u.push((e + 1) / 2, y); o.c.push(t, t, t); }
      o.p.push(x + c * lean, h, z + s * lean); o.n.push(c * 0.4, 0.8, s * 0.4); o.u.push(0.5, 1); o.c.push(t, t, t);
      o.i.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4, base + 3, base + 5, base + 4, base + 4, base + 5, base + 6);
    }
    return o;
  }

  /** Stem, leaves and a cupped five-petal corolla; colour.r marks petal (1), centre (0.5), stem (0). */
  private flower() {
    const o = { p: [] as number[], n: [] as number[], u: [] as number[], c: [] as number[], i: [] as number[] }, r = rng(8);
    for (let k = 0; k < 3; k++) {
      const a0 = k * 2.1 + r(), ox = Math.cos(a0) * 0.09 * k, oz = Math.sin(a0) * 0.09 * k, h = 0.30 + r() * 0.20; let b = o.p.length / 3;
      for (const y of [0, 1]) for (const e of [-1, 1]) { o.p.push(ox + e * 0.005, h * y, oz); o.n.push(0, 1, 0); o.u.push(0, y * 0.8); o.c.push(0, 0, 0); }
      o.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      for (let p = 0; p < 5; p++) {
        const a = p * 1.2566 + a0, c = Math.cos(a), s = Math.sin(a), R = 0.050; b = o.p.length / 3;
        for (const [x, w, y] of [[0.12, 0, 0], [0.62, 0.40, 0.16], [1, 0, 0.30], [0.62, -0.40, 0.16]]) { o.p.push(ox + (c * x - s * w) * R, h + y * R, oz + (s * x + c * w) * R); o.n.push(c * 0.3, 0.95, s * 0.3); o.u.push(x, 1); o.c.push(1, x, 0); }
        o.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      b = o.p.length / 3; for (let p = 0; p < 5; p++) { const a = p * 1.2566; o.p.push(ox + Math.cos(a) * 0.011, h + 0.008, oz + Math.sin(a) * 0.011); o.n.push(0, 1, 0); o.u.push(0, 1); o.c.push(0.5, 0, 0); } o.i.push(b, b + 2, b + 1, b, b + 3, b + 2, b, b + 4, b + 3);
    }
    return o;
  }

  private material(flower: boolean) {
    return worldMaterial(new MeshStandardMaterial({ side: DoubleSide, roughness: 0.78, vertexColors: true }), {
      key: flower ? 'flower' : 'grass', translucency: flower ? 0.8 : 1.3, uniforms: { uWin: { value: this.window }, uCenter: this.center, uField: this.field },
      edit: (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec4 iSeed; uniform sampler2D uWin; uniform vec4 uCenter, uField; varying vec4 vG;`)
          .replace('#include <beginnormal_vertex>', `
          vec2 cell = iSeed.xy * uField.x, gp = cell + floor((cameraPosition.xz - cell) / uField.x + 0.5) * uField.x; vec4 gw = texture2D(uWin, (gp - uCenter.xy) / uCenter.z + 0.5);
          float gd = distance(gp, cameraPosition.xz), keep = smoothstep(uField.y, uField.y * 0.62, gd), clump = texture2D(uNoise, gp * 0.031).g; float dens = ${flower ? 'gw.b' : 'gw.g'} * keep;
          float sc = step(iSeed.z, dens) * (${flower ? '0.8 + 0.7 * iSeed.w' : '(0.55 + 0.85 * iSeed.w) * (0.60 + 0.95 * clump) * mix(0.55, 1.0, gw.g)'}) * (0.35 + 0.65 * keep);
          float ga = iSeed.w * 43.0; mat3 gr = mat3(cos(ga), 0.0, -sin(ga), 0.0, 1.0, 0.0, sin(ga), 0.0, cos(ga)); vec3 objectNormal = normalize(gr * normal + vec3(0.0, 1.1, 0.0));`)
          .replace('#include <begin_vertex>', `
          vec3 transformed = gr * position * sc * vec3(1.15, 1.0, 1.15); vec3 gRoot = vec3(gp.x, gw.r + uCenter.w - 0.03, gp.y); float wt = uv.y * uv.y * sc;
          transformed += gRoot + windOffset(gRoot, wt * 0.30, iSeed.w); vec2 pd = gRoot.xz - uPlayer.xz; float pl = length(pd); transformed.xz += pd / max(pl, 0.05) * smoothstep(0.75, 0.15, pl) * wt * 0.42; transformed.y -= smoothstep(0.65, 0.1, pl) * uv.y * 0.18 * sc;
          if (sc <= 0.0) transformed = vec3(0.0, -9999.0, 0.0); vG = vec4(uv.y, clump, iSeed.w, texture2D(uNoise, gp * 0.0085).r);`);
        s.fragmentShader = s.fragmentShader.replace('vec3 jadeSun = vec3(0.0);', 'vec3 jadeSun = vec3(0.0); varying vec4 vG;')
          .replace('#include <color_fragment>', flower
            ? 'vec3 pc = vG.z < 0.34 ? vec3(0.72, 0.76, 0.86) : vG.z < 0.60 ? vec3(0.16, 0.22, 0.74) : vG.z < 0.80 ? vec3(0.72, 0.22, 0.40) : vec3(0.80, 0.52, 0.07); diffuseColor.rgb = vColor.r > 0.75 ? pc * (0.55 + 0.6 * vColor.g) : vColor.r > 0.25 ? vec3(0.72, 0.45, 0.05) : vec3(0.05, 0.11, 0.025);'
            : 'float dry = smoothstep(0.40, 0.72, vG.w); vec3 gc = mix(vec3(0.088, 0.165, 0.036), vec3(0.235, 0.235, 0.070), dry * 0.75 + vColor.r * 0.22); diffuseColor.rgb = gc * mix(0.50, 1.45, vG.x) * mix(0.82, 1.18, vG.z);')
          .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;')
          .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(0.40, 1.0, vG.x); reflectedLight.directDiffuse *= mix(0.55, 1.0, vG.x); reflectedLight.indirectSpecular *= 0.35 * vG.x; reflectedLight.directSpecular *= vG.x * 0.6;');
      },
    });
  }

  update(cam: Vector3) {
    const c = this.center.value, x = Math.round(cam.x / 8) * 8, z = Math.round(cam.z / 8) * 8;
    if (Math.abs(c.x - x) < 7 && Math.abs(c.y - z) < 7 && this.fresh === this.data.tileKey(x, z)) return;
    if (!this.data.ensureTile(x, z)) return;
    this.fresh = this.data.tileKey(x, z);
    const px = this.window.image.data as Uint16Array, base = this.data.height(x, z), { data } = this, f = DataUtils.toHalfFloat;
    for (let j = 0; j < WIN; j++) for (let i = 0; i < WIN; i++) {
      const wx = x + i + 0.5 - WIN / 2, wz = z + j + 0.5 - WIN / 2, h = data.height(wx, wz), dx = data.height(wx + 1, wz) - data.height(wx - 1, wz), dz = data.height(wx, wz + 1) - data.height(wx, wz - 1), ny = 2 / Math.hypot(dx, 2, dz);
      const open = smoothstep(0.80, 0.90, ny) * (1 - smoothstep(0.18, 0.5, data.path(wx, wz))) * (1 - smoothstep(0.35, 0.7, data.shore(wx, wz))) * (h < data.waterLevel(wx, wz) + 0.3 ? 0 : 1) * (1 - smoothstep(480, 600, h)), g = open * (1 - 0.72 * smoothstep(0.2, 0.7, data.forest(wx, wz))) * this.clear(wx, wz) * (data.caveDepth(wx, wz) > -6 ? 0 : 1) * (1 - data.hell(wx, wz)), o = (j * WIN + i) * 4;
      px[o] = f(Math.max(-900, Math.min(900, h - base))); px[o + 1] = f(g); px[o + 2] = f(g * smoothstep(0.44, 0.62, fbm2(wx / 14, wz / 14, 3, 71))); px[o + 3] = f(1);
    }
    this.window.needsUpdate = true; c.set(x, z, WIN, base);
  }

  private fresh = -2;
  private clear(x: number, z: number) {
    let k = 1;
    for (const { x: a, z: b, r } of this.blockers) k *= smoothstep(r * 0.92, r * 1.08, Math.hypot(x - a, z - b));
    return k;
  }
  /** Building footprints where grass must not grow through floors. */
  blockers: { x: number; z: number; r: number }[] = [];
}
