// Renames, trims and rescales the clips of supplied animated models. usage: node conform.mjs <source dir> <out dir> [name...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { metalRough, prune, resample } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { fuse } from './fuse.mjs';

// pin: the node that carries the root motion; gaits lose their travel, other clips stay in place
// clips: game name -> [source clip, start, end, stretch] (seconds; the whole clip when omitted)
const JOBS = {
  dino: { scale: 75, clips: { idle: ['idle'], combat: ['Idle01'], walk: ['walk'], run: ['walk'], slash: ['attack'], mine: ['Attack01'], thrust: ['Attack01'], hit: ['hit'], death: ['Death'] } },
  boar: { scale: 75, clips: { idle: ['idle'], combat: ['idle'], walk: ['walk'], run: ['run'], slash: ['Attack01'], mine: ['Attack02'], thrust: ['Attack02'], hit: ['hit'], death: ['Death'] } },
  rat: { scale: .55, clips: { idle: ['Mammals|idle_A2'], combat: ['Mammals|idle_A1'], walk: ['Mammals|walk_A1'], run: ['Mammals|run_A1'], slash: ['Mammals|run_start_A'], mine: ['Mammals|run_start_A'], thrust: ['Mammals|run_A1'], hit: ['Mammals|run_end_A'], death: ['Mammals|walk_end_A'] } },
  shark: { file: 'jaws', scale: 1, turn: -Math.PI / 2, clips: { idle: ['SharkALL_Swim'], combat: ['SharkALL_SwimAt'], walk: ['SharkALL_Swim'], run: ['SharkALL_SwimAt'], slash: ['SharkALL_BiteLeft'], mine: ['SharkALL_BiteRight'], thrust: ['SharkALL_SwimAt'], hit: ['SharkALL_SwimLeft', 0, .6], death: ['SharkALL_Dead'] } },
  snake: { scale: 1, turn: -Math.PI / 2, clips: { idle: ['Snake', 11.2, 12.8], combat: ['Snake', 19.4, 25.4], walk: ['Snake', 19.4, 25.4], run: ['Snake', 19.4, 25.4], slash: ['Snake', 25.6, 28.1], mine: ['Snake', 17.4, 19.2], thrust: ['Snake', 31.3, 35], hit: ['Snake', 27.2, 27.7], death: ['Snake', 44.2, 46.4] } },
  lizard: { scale: 1.75, pin: 'koshi_1', clips: { idle: ['en013_clip_000'], combat: ['en013_clip_001'], walk: ['en013_clip_005'], run: ['en013_clip_007', 0, 9, 2.7], slash: ['en013_clip_053', .25], mine: ['en013_clip_057'], thrust: ['en013_clip_054'], hit: ['en013_clip_032', 0, .8], death: ['en013_clip_024'] } },
  tylosaurus: { file: 'tylo', scale: .6, clips: { idle: ['sk98_move_mosasaurswimcasual'], combat: ['sk98_move_mosasaurswimcasual'], walk: ['sk98_move_mosasaurswimcasual'], run: ['sk98_move_mosasaurswimfast'], swim: ['sk98_move_mosasaurswimfast', 0, 9, 2.2], slash: ['sk98_mosasaurswimfast_bigchomp'], mine: ['sk98_mosasaurswimcasual_chargeram', 0, 3.2], thrust: ['sk98_mosasaurswimcasual_chargeram', .6, 3.6], hit: ['sk98_mosasaurlookleft', .5, 1.2], death: ['sk98_action_104mosasaurbitesaroundpylons', 0, 1.9] } },
};
const [src, out, ...only] = process.argv.slice(2), io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const [name, job] of Object.entries(JOBS)) {
  if (only.length && !only.includes(name)) continue;
  const doc = await io.read(`${src}/${job.file ?? name}.glb`), root = doc.getRoot(), buf = root.listBuffers()[0], old = new Map(root.listAnimations().map((a) => [a.getName(), a]));
  await doc.transform(metalRough()); if (job.pin || name === 'tylosaurus') await fuse(doc);
  for (const [k, [from, t0 = 0, t1 = Infinity, slow = 1]] of Object.entries(job.clips)) {
    const a = old.get(from), b = doc.createAnimation(k); if (!a) throw new Error(`${name}: ${from}`);
    for (const c of a.listChannels()) {
      const s = c.getSampler(), T = s.getInput().getArray(), Vs = s.getOutput(), n = Vs.getElementSize(), arr = Vs.getArray(), cubic = s.getInterpolation() === 'CUBICSPLINE' ? 3 : 1, pick = [...T.keys()].filter((i) => T[i] >= t0 - 1e-4 && T[i] <= t1 + 1e-4); if (!pick.length) continue;
      const inp = doc.createAccessor().setType('SCALAR').setBuffer(buf).setArray(Float32Array.from(pick, (i) => (T[i] - t0) * slow)), v = new arr.constructor(pick.length * n * cubic); pick.forEach((i, j) => v.set(arr.subarray(i * n * cubic, (i + 1) * n * cubic), j * n * cubic));
      if (job.pin === c.getTargetNode().getName() && c.getTargetPath() === 'translation') { const m = pick.length - 1, gait = k === 'walk' || k === 'run', t = pick.map((i) => (T[i] - T[pick[0]]) / (T[pick[m]] - T[pick[0]] || 1)); for (const x of [0, 2]) { const a0 = v[x], d = v[m * 3 + x] - a0; for (let j = 0; j <= m; j++) v[j * 3 + x] = gait ? v[j * 3 + x] - d * t[j] : a0; } }
      const smp = doc.createAnimationSampler().setInput(inp).setOutput(doc.createAccessor().setType(Vs.getType()).setNormalized(Vs.getNormalized()).setBuffer(buf).setArray(v)).setInterpolation(s.getInterpolation()); b.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(c.getTargetNode()).setTargetPath(c.getTargetPath()).setSampler(smp));
    }
  }
  for (const a of old.values()) a.dispose();
  for (const s of root.listScenes()) { const fit = doc.createNode('fit').setScale([job.scale, job.scale, job.scale]); if (job.turn) fit.setRotation([0, Math.sin(job.turn / 2), 0, Math.cos(job.turn / 2)]); if (job.shift) fit.setTranslation(job.shift); for (const c of s.listChildren()) fit.addChild(c); s.addChild(fit); }
  await doc.transform(resample(), prune({ keepLeaves: true })); await io.write(`${out}/${name}.glb`, doc); console.log(name, Object.keys(job.clips).length);
}
