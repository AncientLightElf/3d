import { dedup, joinPrimitives } from '@gltf-transform/functions';

/** Merges skinned meshes that share a skin and a material into one draw call each. */
export async function fuse(doc) {
  for (const m of doc.getRoot().listMaterials()) for (const e of ['KHR_materials_unlit', 'KHR_materials_specular', 'KHR_materials_clearcoat']) if (m.getExtension(e)) { m.setExtension(e, null); if (e === 'KHR_materials_unlit') m.setMetallicFactor(0).setRoughnessFactor(.82); }
  for (const e of doc.getRoot().listExtensionsUsed()) if (/unlit|specular$|clearcoat/.test(e.extensionName)) e.dispose();
  await doc.transform(dedup());
  const sets = new Map();
  for (const n of doc.getRoot().listNodes()) { const mesh = n.getMesh(), skin = n.getSkin(); if (mesh && skin) for (const p of mesh.listPrimitives()) { const k = [skin, p.getMaterial(), p.listSemantics().sort().join()], hit = [...sets.keys()].find((q) => q.every((v, i) => v === k[i])); hit ? sets.get(hit).push([n, mesh, p]) : sets.set(k, [[n, mesh, p]]); } }
  for (const list of sets.values()) if (list.length > 1) { const one = joinPrimitives(list.map((l) => l[2])); for (const [n, mesh, p] of list) { mesh.removePrimitive(p); if (!mesh.listPrimitives().length) { mesh.dispose(); n.setSkin(null); } } const [n, , p] = list[0]; let host = n.getMesh(); if (!host) { host = doc.createMesh(); n.setMesh(host); } n.setSkin(list[0].skin ?? doc.getRoot().listSkins()[0]); host.addPrimitive(one); p.dispose(); }
}
