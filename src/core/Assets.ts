import { type Mesh, type Object3D, Texture, SRGBColorSpace } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** Central loader with progress reporting. Paths are relative to the deployed base URL. */
export class Assets {
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private cache = new Map<string, Promise<GLTF>>();
  private done = 0;
  private total = 0;
  onProgress: (ratio: number) => void = () => undefined;

  url(path: string) { return `${import.meta.env.BASE_URL}${path}`; }

  model(name: string): Promise<GLTF> {
    let p = this.cache.get(name);
    if (!p) { p = this.track(this.gltf.loadAsync(this.url(`assets/models/${name}.glb`))); this.cache.set(name, p); }
    return p;
  }

  buffer(path: string): Promise<ArrayBuffer> {
    return fetch(this.url(path)).then((r) => { if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.arrayBuffer(); });
  }

  json<T>(path: string): Promise<T> {
    return fetch(this.url(path)).then((r) => { if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json() as Promise<T>; });
  }

  async pixels(path: string, size?: number): Promise<ImageData> {
    const blob = new Blob([await this.buffer(path)]);
    const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' as const } : {}) });
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0); bmp.close();
    return g.getImageData(0, 0, c.width, c.height);
  }

  async bitmap(path: string, size?: number): Promise<ImageBitmap> {
    return createImageBitmap(new Blob([await this.buffer(path)]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' as const } : {}) });
  }

  track<T>(p: Promise<T>): Promise<T> {
    this.total++;
    return p.then((v) => { this.done++; this.onProgress(this.done / this.total); return v; });
  }
}

export function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh); });
  return out;
}

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new Texture(c); t.colorSpace = SRGBColorSpace; t.needsUpdate = true; return t;
}
