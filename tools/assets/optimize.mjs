// Compresses raw GLB exports for the web. usage: node optimize.mjs <in dir> <out dir> [name...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, resample, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';

const [src, dst, ...names] = process.argv.slice(2);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const hero = new Set(['maiden', 'swordsman', 'fenwillow', 'krovath', 'wyrm', 'nyxarion', 'paladin', 'shirayume']);  // keep the supplied textures at full size
const cast = new Set(['darkelf', 'vaelshira', 'thragmor', 'durnhelm']);  // 2K colour, light compression
const play = new Set(['exorcist', 'assassin', 'morvessa']);  // playable, supplied with very large sheets: 4K, light compression
const fine = new Set(['godzilla', 'ghidorah', 'kong', 'tylosaurus', 'lizard']);  // small sheets kept at their own size
const big = { rat: 512, ogre: 2304, wolf2: 2048, tiger: 1024, arch: 512, flora: 512, iblis: 512 };
await Promise.all(names.map(async (n) => {
  const doc = await io.read(`${src}/${n}.glb`);
  const r = big[n] ?? (play.has(n) ? 4096 : cast.has(n) ? 2048 : 1024);
  await doc.transform(dedup(), weld(), resample(), prune({ keepAttributes: true, keepLeaves: true }),
    ...(hero.has(n) ? [textureCompress({ encoder: sharp, targetFormat: 'webp', nearLossless: true, quality: 80 })]
      : [textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [r, r], quality: cast.has(n) || fine.has(n) ? 91 : play.has(n) ? 88 : 84 })]),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13, quantizeColor: 8 }));
  await io.write(`${dst}/${n}.glb`, doc);
  console.log(n, (statSync(`${src}/${n}.glb`).size / 1e6).toFixed(2), '->', (statSync(`${dst}/${n}.glb`).size / 1e6).toFixed(2), 'MB');
}));
