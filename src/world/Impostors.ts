import {
  Box3, BufferAttribute, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, OrthographicCamera, Scene, ShaderMaterial, Sphere, Vector2, Vector3, Vector4, WebGLRenderTarget,
  type Texture, type WebGLRenderer,
} from 'three';
import { worldMaterial } from '../rendering/shared';
import type { Item, ScatterType } from './Scatter';

const VIEWS = 8;
const CELL = 192;
const REGION = 512;

/** Bakes every tree type from eight directions (albedo + normal/AO) and draws the distant forest as lit billboards. */
export class Impostors {
  readonly group = new Group();
  private range = { value: new Vector2(100, 3000) };
  private boxes: Vector4[] = [];

  constructor(gl: WebGLRenderer, types: ScatterType[], items: Item[]) {
    const [albedo, normal] = this.bake(gl, types), rows = types.length;
    const mat = worldMaterial(new MeshStandardMaterial({ map: albedo, alphaTest: 0.30, roughness: 0.9, side: DoubleSide }), {
      key: 'impostor', translucency: 0.45,
      uniforms: { uNrmAtlas: { value: normal }, uRange: this.range, uBox: { value: this.boxes } },
      edit: (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec4 iPos; attribute vec3 iData; uniform vec2 uRange; uniform vec4 uBox[${rows}]; varying vec4 vImp; varying float vRnd;`)
          .replace('#include <uv_vertex>', '')
          .replace('#include <begin_vertex>', `
          vec4 b = uBox[int(iData.y + 0.5)]; vec3 to = cameraPosition - iPos.xyz; float d = length(to.xz); vec2 f = to.xz / max(d, 0.01); vec3 right = vec3(f.y, 0.0, -f.x);
          float a = atan(f.x, f.y) - iData.x, view = a / 6.2831853 * ${VIEWS}.0; float v0 = floor(view + 0.5);
          vImp = vec4((uv.x + mod(v0, ${VIEWS}.0)) / ${VIEWS}.0, (uv.y + iData.y) / ${rows}.0, f); vRnd = iData.z; vMapUv = vImp.xy;
          vec3 transformed = iPos.xyz + (right * (uv.x - 0.5) * b.x + vec3(0.0, b.y + uv.y * b.z, 0.0)) * iPos.w; if (d < uRange.x || d > uRange.y) transformed = vec3(0.0, -9999.0, 0.0);`)
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
        s.fragmentShader = s.fragmentShader.replace('vec3 jadeSun = vec3(0.0);', 'vec3 jadeSun = vec3(0.0); uniform sampler2D uNrmAtlas; varying vec4 vImp; varying float vRnd;')
          .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.2)); diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.80) * mix(vec3(0.62, 0.74, 0.74), vec3(0.94, 0.92, 0.80), vRnd); vec4 impN = texture2D(uNrmAtlas, vImp.xy);')
          .replace('#include <normal_fragment_maps>', 'vec3 ln = impN.xyz * 2.0 - 1.0; vec2 ff = vImp.zw; normal = normalize((viewMatrix * vec4(vec3(ff.y, 0.0, -ff.x) * ln.x + vec3(0.0, 1.0, 0.0) * ln.y + vec3(ff.x, 0.0, ff.y) * ln.z, 0.0)).xyz);')
          .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= impN.a; reflectedLight.directDiffuse *= mix(0.55, 1.0, impN.a); reflectedLight.indirectSpecular *= 0.3;');
      },
    });
    mat.alphaToCoverage = true;
    const regions = new Map<string, Item[]>();
    for (const it of items) { const k = `${Math.floor(it.x / REGION)},${Math.floor(it.z / REGION)}`, r = regions.get(k); if (r) r.push(it); else regions.set(k, [it]); }
    const quad = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
    for (const list of regions.values()) {
      const g = new InstancedBufferGeometry(), p = new Float32Array(list.length * 4), d = new Float32Array(list.length * 3), box = new Box3();
      list.forEach((it, i) => { const e = it.m.elements; p.set([it.x, it.y, it.z, it.s], i * 4); d.set([Math.atan2(e[8], e[10]), it.type, (Math.sin(it.x * 12.9 + it.z * 78.2) * 43758.5) % 1 * 0.5 + 0.5], i * 3); box.expandByPoint(new Vector3(it.x, it.y, it.z)); });
      g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('position', new BufferAttribute(new Float32Array(12), 3)); g.setAttribute('uv', new BufferAttribute(quad, 2)); g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
      g.setAttribute('iPos', new InstancedBufferAttribute(p, 4)); g.setAttribute('iData', new InstancedBufferAttribute(d, 3)); g.instanceCount = list.length;
      box.expandByScalar(26); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new Sphere());
      const m = new Mesh(g, mat); m.receiveShadow = false; m.matrixAutoUpdate = false; this.group.add(m);
    }
  }

  setRange(near: number, far: number) { this.range.value.set(near, far); }

  private bake(gl: WebGLRenderer, types: ScatterType[]): [Texture, Texture] {
    const w = CELL * VIEWS, h = CELL * types.length, rts = [0, 1].map(() => { const r = new WebGLRenderTarget(w, h, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }); r.texture.anisotropy = 4; return r; });
    const cam = new OrthographicCamera(), old = gl.getClearColor(new Color()), oldA = gl.getClearAlpha(), auto = gl.autoClear;
    const vert = 'attribute vec3 aColor; varying vec2 vUv2; varying vec3 vN; varying vec3 vC; void main() { vUv2 = uv; vN = mat3(viewMatrix) * mat3(modelMatrix) * normal; vC = color.rgb; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'.replace('attribute vec3 aColor; ', '');
    const mk = (map: Texture | null, leaf: boolean, pass: number, tint?: [number, number, number]) => new ShaderMaterial({
      uniforms: { map: { value: map }, uTint: { value: new Vector3(...(tint ?? [1, 1, 1])) } }, vertexShader: vert, vertexColors: true, side: DoubleSide,
      fragmentShader: `uniform vec3 uTint; uniform sampler2D map; varying vec2 vUv2; varying vec3 vN; varying vec3 vC; void main() { vec4 t = texture2D(map, vUv2); ${leaf ? 'if (t.a < 0.38) discard;' : ''} ${pass === 0 ? `vec3 c = ${tint ? 'uTint * (0.16 + 3.2 * dot(t.rgb, vec3(0.3, 0.6, 0.1)))' : 't.rgb'}; gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)), 1.0);` : `vec3 n = normalize(vN) ${leaf ? '' : '* (gl_FrontFacing ? 1.0 : -1.0)'}; gl_FragColor = vec4(n * 0.5 + 0.5, vC.g);`} }`,
    });
    gl.autoClear = false;
    for (let pass = 0; pass < 2; pass++) {
      gl.setRenderTarget(rts[pass]); gl.setClearColor(pass === 0 ? 0x2c3a1c : 0x8080ff, 0); gl.clear();
      types.forEach((t, row) => {
        const scene = new Scene(), box = new Box3();
        for (const p of t.lods[0]) { const m = p.material as MeshStandardMaterial; scene.add(new Mesh(p.geometry, mk(m.map, m.alphaTest > 0, pass, m.userData.tint))); box.union(p.geometry.boundingBox!); }
        const rad = Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z) * 1.02, lo = Math.max(box.min.y, -0.5), height = (box.max.y - lo) * 1.01;
        this.boxes[row] = new Vector4(rad * 2, lo, height, 0);
        cam.left = -rad; cam.right = rad; cam.bottom = 0; cam.top = height; cam.near = 0.1; cam.far = rad * 4; cam.updateProjectionMatrix();
        for (let v = 0; v < VIEWS; v++) {
          const a = (v / VIEWS) * Math.PI * 2; cam.position.set(Math.sin(a) * rad * 2, lo, Math.cos(a) * rad * 2); cam.lookAt(0, lo, 0); cam.updateMatrixWorld();
          rts[pass].viewport.set(v * CELL, row * CELL, CELL, CELL); rts[pass].scissor.set(v * CELL, row * CELL, CELL, CELL); rts[pass].scissorTest = true; gl.setRenderTarget(rts[pass]); gl.render(scene, cam);
        }
      });
      rts[pass].scissorTest = false; rts[pass].viewport.set(0, 0, w, h); rts[pass].scissor.set(0, 0, w, h);
    }
    gl.setRenderTarget(null); gl.setClearColor(old, oldA); gl.autoClear = auto;
    return [this.mips(gl, rts[0]), this.mips(gl, rts[1])];
  }

  private mips(gl: WebGLRenderer, rt: WebGLRenderTarget): Texture {
    gl.setRenderTarget(rt); gl.render(new Scene(), new OrthographicCamera()); gl.setRenderTarget(null); return rt.texture;
  }
}
