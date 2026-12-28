// Cuts one model out of a pack by material name and converts it to metal-rough. usage: node split.mjs <pack.glb> <out dir> name=Mat1,Mat2 ...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { metalRough, prune } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';

const [src, out, ...jobs] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const job of jobs) {
  const [name, list] = job.split('='), keep = list ? new Set(list.split(',')) : null, doc = await io.read(src);
  if (keep) { for (const m of doc.getRoot().listMeshes()) { for (const p of m.listPrimitives()) if (!keep.has(p.getMaterial()?.getName())) p.dispose(); if (!m.listPrimitives().length) m.dispose(); } for (const a of doc.getRoot().listAnimations()) a.dispose(); for (const s of doc.getRoot().listSkins()) s.dispose(); for (const n of doc.getRoot().listNodes()) if (!n.getMesh() && !n.listChildren().length) n.dispose(); }
  await doc.transform(prune(), metalRough()); await io.write(`${out}/${name}.glb`, doc); console.log(name);
}
