// Animates the supplied giants on their own skeletons; shapes and textures stay as they are. usage: node titan.mjs <source dir> <out dir> [name...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Euler, Quaternion, Vector3 } from 'three';
import { fuse } from './fuse.mjs';

const { sin, cos, max, min, PI } = Math, TR = PI * 2, X = new Vector3(1, 0, 0);
const R = (x = 0, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));   // +x leans forward, +y turns left, +z lifts the left side
const sm = (a, b, t) => { t = min(1, max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
const pulse = (a, b, c, d, t) => sm(a, b, t) - sm(c, d, t);

/** Shared walk of the two bipeds: hips, knees and level feet. */
function legs(p, t, amp, flex, still = 0) {
  for (const [s, o] of [['L', 0], ['R', .5]]) { const q = (t + o) * TR, k = max(0, cos(q)) ** 1.4 * flex; p[`thigh${s}`] = R(-sin(q) * amp - k * .55 - still * .28); p[`calf${s}`] = R(k + still * .5); p[`foot${s}`] = { abs: R(max(0, -sin(q - .5)) * amp * .5 * (amp > 0 ? 1 : 0) - k * .1) }; }
}
const chain = (p, n, name, f) => { for (let i = 0; i < n; i++) p[`${name}${i}`] = f(i, n); };

function biped(clip, t, c) {
  const p = {}, b = sin(t * TR), T = c.tail, ape = !T; let up = 0, turn = null;
  const tail = (amp, lift = 0) => T && chain(p, T, 'tail', (i) => R(lift / T, sin(t * TR - i * .5) * amp * (.4 + i / T)));
  const arms = (xL, zL, eL, xR = xL, zR = zL, eR = eL) => { p.armL = R(-xL, 0, zL); p.armR = R(-xR, 0, -zR); p.foreL = R(-eL); p.foreR = R(-eR); };
  if (clip === 'idle' || clip === 'combat') {
    const g = clip === 'combat'; legs(p, 0, 0, 0, g ? .5 : .12); p.spine0 = R(b * .012 + (g ? .10 : 0)); p.spine1 = R(b * .018 + (g ? .05 : 0)); p.neck = R(b * .015 - (g ? .08 : 0), sin(t * TR) * (g ? .05 : .14)); p.head = R(-(g ? .06 : 0), sin(t * TR + .6) * (g ? .03 : .10)); p.jaw = R(g ? .10 + b * .04 : .02 + b * .02);
    arms(b * .04 + (g ? (ape ? .06 : .28) : 0), g ? .16 : 0, g ? (ape ? .18 : .45) : .05); tail(g ? .07 : .045);
  } else if (clip === 'walk' || clip === 'run') {
    const r = clip === 'run'; legs(p, t, r ? c.run : c.walk, r ? .85 : .5, r ? .35 : .1); const a = sin(t * TR), w = r ? (ape ? .30 : .20) : .05;
    p.hips = R(0, a * .06, cos(t * TR) * .03); p.spine0 = R(w * .5, -a * .05); p.spine1 = R(w * .5, -a * .07, -cos(t * TR) * .02); p.neck = R(-w * .5 + sin(2 * t * TR) * .02); p.head = R(-w * .4, a * .04); p.jaw = R(r ? .14 : .03);
    arms(-a * (r ? .62 : .32) * (ape ? 1 : .5) + (r ? .12 : 0), r ? .08 : 0, r ? .5 : .14, a * (r ? .62 : .32) * (ape ? 1 : .5) + (r ? .12 : 0)); tail(r ? .10 : .07, r ? .15 : 0);
  } else if (clip === 'slash') {            // winds up to the right, rakes across
    const a = pulse(0, .32, .32, .46, t), h = pulse(.34, .48, .62, 1, t); legs(p, 0, 0, 0, .3 + h * .5); p.thighL = R(-.28 * (.3 + h * .5) - h * .22);
    p.spine0 = R(h * .20 - a * .05, a * -.28 + h * .30); p.spine1 = R(h * .14, a * -.26 + h * .30); p.neck = R(-h * .15, a * .25 - h * .2); p.head = R(-h * .1, a * .2 - h * .15); p.jaw = R(.08 + h * .3);
    arms(.25, .12, .4, a * 1.0 + h * 1.35, a * .85 - h * .35, a * 1.0 + h * .15); tail(.05 + h * .08);
  } else if (clip === 'mine') {             // both fists up, then a slam
    const a = pulse(0, .40, .46, .58, t), h = pulse(.50, .60, .74, 1, t); legs(p, 0, 0, 0, .2 + h * 1.3); p.hips = R(h * .12); p.spine0 = R(-a * .22 + h * .42); p.spine1 = R(-a * .20 + h * .36); p.neck = R(-a * .15 - h * .3); p.head = R(-a * .25 - h * .25); p.jaw = R(a * .45 + h * .3);
    arms(a * (ape ? 2.5 : 1.7) + h * 1.1, a * .15 + h * .05, a * .6 + h * .15); tail(.04, a * -.1 + h * .3);
  } else if (clip === 'thrust') {           // shoulder charge
    const a = pulse(0, .26, .28, .40, t), h = pulse(.30, .42, .78, 1, t); legs(p, t * 2, h * c.run, h * .8, .3 + a * .5); p.spine0 = R(-a * .1 + h * .3, h * .16); p.spine1 = R(h * .22, h * .16); p.neck = R(-h * .22); p.head = R(-h * .2, -h * .2); p.jaw = R(h * .3); arms(h * .7, h * .2, .3 + h * .9, h * -.3, h * .1, .4); tail(.05, h * .2);
  } else if (clip === 'cast') {             // draws breath, then roars or breathes fire
    const a = pulse(0, .30, .34, .44, t), h = pulse(.36, .46, .84, 1, t); legs(p, 0, 0, 0, .2 + h * .7); p.hips = R(h * .05); p.spine0 = R(-a * .14 + h * .16); p.spine1 = R(-a * .16 + h * .18); p.neck = R(-a * .25 + h * (ape ? -.25 : .12), sin(t * TR * 3) * h * .06); p.head = R(-a * .2 + h * (ape ? -.35 : -.02)); p.jaw = R(a * .1 + h * .55);
    const beat = max(0, sin(t * TR * 7)), beat2 = max(0, -sin(t * TR * 7)); arms(-h * .35 + a * .2, h * .3, .2 + h * .2); tail(.05 + h * .05, -a * .2);
    if (ape) { p.foreL = R(-h * (1.15 + beat * .4), -h * 1.15); p.foreR = R(-h * (1.15 + beat2 * .4), h * 1.15); p.armL = R(-h * .25, 0, h * (.35 - beat * .15)); p.armR = R(-h * .25, 0, -h * (.35 - beat2 * .15)); }
  } else if (clip === 'hit') {
    const a = sin(min(1, t * 1.5) * PI); legs(p, 0, 0, 0, .2 + a * .3); p.spine0 = R(-a * .12, a * .12); p.spine1 = R(-a * .12, a * .10); p.neck = R(-a * .15, a * .2); p.head = R(0, a * .15); p.jaw = R(a * .3); arms(a * .3, a * .25, a * .4); tail(.06);
  } else if (clip === 'death') {            // knees give way, then the body falls forward
    const k = sm(0, .40, t), f = sm(.34, .80, t); legs(p, 0, 0, 0, k * 1.7 * (1 - f * .8)); p.spine0 = R(k * .10 - f * .08); p.spine1 = R(k * .14 - f * .12); p.neck = R(k * .2 - f * .32); p.head = R(-f * .15); p.jaw = R(k * .3 - f * .1); arms(k * .1 + f * 1.6, f * .35, k * .2 + f * .1); tail(.04 * (1 - f), -f * 1.25); turn = R(f * (ape ? 1.42 : .92)); delete p.footL; delete p.footR;
  }
  return { p, up, turn };
}

function dragon(clip, t) {
  const p = {}; let up = 0, turn = null; const chainTail = (amp, lift = 0, w = 1) => chain(p, 8, 'tail', (i, n) => R(lift / n + sin(t * TR * w - i * .55) * amp * .5, sin(t * TR * w - i * .5 + 1) * amp));
  const wings = (a, fold = 0, w = 1) => { const q = t * TR * w, f = sin(q) * a, g = sin(q - .7) * a, h = sin(q - 1.3) * a; for (const [s, k] of [['L', 1], ['R', -1]]) { p[`arm${s}`] = R(0, k * fold * .5, k * (f * .75 + .12 + fold * .55)); p[`fore${s}`] = R(0, k * fold * .4, k * (g * .55 - fold * .25)); p[`hand${s}`] = R(0, k * -fold * .5, k * (h * .45 - fold * .25)); } return -cos(q) * a; };
  const dangle = (x, k = 0) => { for (const s of ['L', 'R']) { const d = s === 'L' ? 0 : .7; p[`thigh${s}`] = R(x + sin(t * TR + d) * .05); p[`calf${s}`] = R(.25 + k); p[`shin${s}`] = R(-.15 - k * .5); p[`foot${s}`] = R(.35); } };
  const neck = (x, y = 0) => { chain(p, 4, 'neck', (i) => R(x / 4 + sin(t * TR - i * .5) * .025, y / 4 + sin(t * TR * .5 - i * .4) * 0)); };
  if (clip === 'idle' || clip === 'combat' || clip === 'walk') { const c = clip === 'combat'; up = wings(c ? .62 : .5) * .9; dangle(.1); neck(c ? -.35 : -.12); p.head = R(c ? .30 : .12, 0); p.jaw = R(c ? .3 : .05); p.body = R(clip === 'walk' ? .04 : -.22); chainTail(.10, .15); }
  else if (clip === 'run' || clip === 'swim') { up = wings(.72) * 1.1; dangle(.75, .2); neck(.05); p.head = R(-.05); p.jaw = R(.12); p.body = R(.10); chainTail(.09, -.1); }
  else if (clip === 'slash') { const a = pulse(0, .32, .32, .46, t), h = pulse(.34, .47, .62, 1, t); up = wings(.35, a * .5) * .5 + a * 1.6 - h * 2.6; dangle(.1 - h * .7); neck(-a * .9 + h * .55); p.head = R(a * .4 - h * .3); p.jaw = R(a * .35 + h * .3 - pulse(.46, .52, .6, .8, t) * .4); p.body = R(-.22 - a * .22 + h * .38); chainTail(.10, -a * .5); }
  else if (clip === 'mine') { const a = pulse(0, .42, .46, .58, t), h = pulse(.50, .58, .78, 1, t); up = a * 4 - h * 3.6; wings(.15, 0); for (const [s, k] of [['L', 1], ['R', -1]]) { p[`arm${s}`] = R(0, 0, k * (a * .95 - h * .40)); p[`fore${s}`] = R(0, 0, k * (a * .35 - h * .22)); p[`hand${s}`] = R(0, 0, k * (a * .2 - h * .15)); } dangle(.1 - h * .35); neck(-a * .5 + h * .2); p.head = R(a * .2); p.jaw = R(a * .5 + h * .4); p.body = R(-.22 - a * .25 + h * .2); chainTail(.10, a * .6 - h * .3); }
  else if (clip === 'thrust') { const a = pulse(0, .3, .32, .44, t), h = pulse(.32, .46, .82, 1, t); up = wings(.3, h * .55) * .4 + a * 1.2 - h * 2.2; dangle(.1 + h * .8); neck(-a * .5 + h * .3); p.head = R(a * .2 - h * .2); p.jaw = R(h * .4); p.body = R(-.22 - a * .1 + h * .5); chainTail(.06, -h * .2); }
  else if (clip === 'cast') { const a = pulse(0, .32, .34, .44, t), h = pulse(.36, .46, .84, 1, t); up = wings(.45, 0, 2) * .7 + a * .8; dangle(.1); neck(-a * .9 + h * .35, sin(t * TR * 2) * h * .4); p.head = R(a * .5 - h * .05); p.jaw = R(a * .1 + h * .6); p.body = R(-.22 - a * .15 + h * .05); chainTail(.12, .2); }
  else if (clip === 'hit') { const a = sin(min(1, t * 1.5) * PI); up = wings(.5, a * .4) * .7 - a; dangle(.1 - a * .3); neck(-a * .5, a * .5); p.head = R(a * .2, a * .3); p.jaw = R(a * .5); p.body = R(-.22 - a * .18, 0, a * .16); chainTail(.14); }
  else if (clip === 'death') { const f = sm(.05, .62, t), g = sm(.6, .9, t); for (const [s, k] of [['L', 1], ['R', -1]]) { p[`arm${s}`] = R(0, 0, k * (f * .75 * (1 - g) + g * .02)); p[`fore${s}`] = R(0, 0, k * (f * .4 * (1 - g) - g * .04)); p[`hand${s}`] = R(0, 0, k * f * .3 * (1 - g)); } dangle(.1 + f * .9, f * .3); neck(-f * .7 * (1 - g) + g * .3, f * .3); p.head = R(-g * .2, 0, f * .3); p.jaw = R(f * .4); p.body = R(-.22 * (1 - f) + f * .1 * (1 - g), 0, f * .12 * (1 - g)); chainTail(.10 * (1 - g), f * .3 * (1 - g) + g * .5); up = 'fall'; }
  return { p, up, turn };
}

const G = (a) => a.map((v, i) => [`tail${i}`, v]);
const CLIPS = { idle: 4.2, combat: 2.6, walk: 3.6, run: 1.9, slash: 1.5, mine: 2.1, thrust: 1.7, cast: 2.8, hit: .7, death: 2.6 };
const JOBS = {
  godzilla: {
    scale: .17, lie: 6.6, pose: biped, tail: 11, walk: .26, run: .40, clips: { ...CLIPS, walk: 5.5, run: 2.2 }, foot: ['footL', 'footR'],
    bones: { hips: 'Pelvis_03', thighL: 'Bip001 L Thigh_05', calfL: 'Bip001 L Calf_06', footL: 'bip_foot_l_07', thighR: 'Bip001 R Thigh_024', calfR: 'Bip001 R Calf_025', footR: 'bip_foot_r_026', spine0: 'wp05_062', spine1: 'wp04_065', neck: 'Bip001 Neck_068', head: 'wp01_070', jaw: 'Bn_Jaw_071', armL: 'bip_upperarm_l_0118', foreL: 'bip_lowerarm_l_0122', armR: 'bip_upperarm_r_0138', foreR: 'bip_lowerarm_r_0142', ...Object.fromEntries(G(['tail 01_043', 'tail 02_044', 'tail 03_045', 'tail 04_046', 'tail 05_047', 'tail 06_048', 'tail 07_049', 'tail 08_050', 'tail 09_051', 'tail 10_052', 'tail 11_053'])) },
  },
  kong: {
    scale: 1800, lie: 1.6, pose: biped, tail: 0, walk: .30, run: .50, clips: { ...CLIPS, walk: 3.9, run: 1.5 }, keep: { GVK_KK_Hairs: .25, GVK_KK_Body: .6, GVK_KK_ArmLegs: .6 }, foot: ['footL', 'footR'],
    bones: { hips: 'CATRigHub003_03', thighL: 'CATRigLLeg1_04', calfL: 'CATRigLLeg2_05', footL: 'CATRigLLegAnkle_06', thighR: 'CATRigRLeg1_022', calfR: 'CATRigRLeg2_023', footR: 'CATRigRLegAnkle_024', spine0: 'CATRigSpine1_040', spine1: 'CATRigSpine3_042', neck: 'CATRigNeck_064', head: 'CATRigHub005_065', jaw: 'CATRigJawBone_066', armL: 'CATRigLArm1_046', foreL: 'CATRigLArm2_047', armR: 'CATRigRArm003_070', foreR: 'CATRigRArm004_071' },
  },
  ghidorah: {
    scale: .42, lift: 7.6, lie: 1.3, pose: dragon, fly: true, clips: { ...CLIPS, idle: 2.6, combat: 2.0, walk: 2.4, run: 1.5 }, foot: ['footL', 'footR'],
    // the export left the dorsal spikes seven times too large and upside down; they go back onto the back, sides unchanged in shape
    mend: { Object_126: [.1435, .3004, .0543, 3.1506], Object_128: [.1435, .3004, .0543, 3.1506] },
    bones: { body: 'Bone_01', neck0: 'Neck_03', neck1: 'Neck2_04', neck2: 'Neck3_05', neck3: 'Neck4_06', head: 'Head_07', jaw: 'Jaw_08', armL: 'UpperArm_L_035', foreL: 'LowerArm_L_037', handL: 'Hand_L_038', armR: 'UpperArm_R_058', foreR: 'LowerArm_R_060', handR: 'Hand_R_061', thighL: 'UpperLeg_L_087', calfL: 'LowerLeg_L_088', shinL: 'HorseLINK_L_089', footL: 'Foot_L_090', thighR: 'UpperLeg_R_0102', calfR: 'LowerLeg_R_0103', shinR: 'HorseLINK_R_0104', footR: 'Foot_R_0105', ...Object.fromEntries(G(['tail_079', 'tail1_080', 'tail2_081', 'tail3_082', 'tail4_083', 'tail5_084', 'tail6_085', 'tail7_086'])) },
  },
};

const [src, out, ...only] = process.argv.slice(2), io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [name, job] of Object.entries(JOBS)) {
  if (only.length && !only.includes(name)) continue;
  const doc = await io.read(`${src}/${name}.glb`), root = doc.getRoot(), buf = root.listBuffers()[0], nodes = new Map(root.listNodes().map((n) => [n.getName(), n])), S = job.scale;
  for (const [n, [s, dy, dz, a]] of Object.entries(job.mend ?? {})) for (const p of nodes.get(n).getMesh().listPrimitives()) for (const k of ['POSITION', 'NORMAL', 'TANGENT']) { const v = p.getAttribute(k); if (v) for (let i = 0; i < v.getCount(); i++) { const e = v.getElement(i, []), q = new Vector3(...e).applyAxisAngle(X, a); if (k === 'POSITION') q.multiplyScalar(s).add(new Vector3(0, dy, dz)); v.setElement(i, [...q.toArray(), ...e.slice(3)]); } }
  const B = Object.entries(job.bones).map(([k, n]) => { const node = nodes.get(n); if (!node) throw new Error(`${name}: ${n}`); return { k, node, r: new Vector3(...node.getWorldTranslation()).multiplyScalar(S), local: new Quaternion(...node.getRotation()), up: new Quaternion(...node.getParentNode().getWorldRotation()) }; });
  const by = new Map(B.map((b) => [b.node, b])); for (const b of B) { let q = b.node.getParentNode(); while (q && !by.has(q)) q = q.getParentNode?.() ?? null; b.par = q ? by.get(q) : null; }
  const order = []; const add = (b) => { if (order.includes(b)) return; if (b.par) add(b.par); order.push(b); }; B.forEach(add);
  const rig = nodes.get(job.bones.hips ?? job.bones.body), lead = rig.getParentNode(), turnAt = by.get(rig).r, soles = job.foot.map((k) => B.find((b) => b.k === k));
  const at0 = new Vector3(...rig.getTranslation()), leadQ = new Quaternion(...lead.getWorldRotation()).invert(), leadS = lead.getWorldScale()[0] * S;
  const low0 = min(...soles.map((b) => b.r.y));
  for (const [clip, dur] of Object.entries(job.clips)) {
    const m = max(8, Math.round(dur * 16)), time = new Float32Array(m + 1), rot = new Map(order.map((b) => [b, new Float32Array((m + 1) * 4)])), pos = new Float32Array((m + 1) * 3), prev = new Map();
    for (let i = 0; i <= m; i++) {
      const t = i / m, { p, up, turn } = job.pose(clip, t, job), A = new Map(), H = new Map(); time[i] = t * dur;
      for (const b of order) { const PA = b.par ? A.get(b.par) : new Quaternion(); let d = p[b.k] ?? new Quaternion(); if (b.node === rig && turn) d = turn.clone().multiply(d); if (d.abs) d = PA.clone().invert().multiply(d.abs); A.set(b, PA.clone().multiply(d)); H.set(b, b.par ? H.get(b.par).clone().add(b.r.clone().sub(b.par.r).applyQuaternion(PA)) : b.r.clone()); const q = b.up.clone().invert().multiply(d).multiply(b.up).multiply(b.local); if (prev.has(b) && prev.get(b).dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); prev.set(b, q); q.toArray(rot.get(b), i * 4); }
      const low = min(...soles.map((b) => H.get(b).y)), move = new Vector3();
      if (up === 'fall') move.y = (job.lie - turnAt.y - job.lift) * sm(0, .62, t);
      else if (job.fly) move.y = up; else if (turn) { const f = sm(.34, .80, t), stand = low0 - low; move.y = stand * (1 - f) + (job.lie - turnAt.y) * f; } else move.y = low0 - low + up;
      const e = move.applyQuaternion(leadQ).divideScalar(leadS).add(at0); e.toArray(pos, i * 3);
    }
    const a = doc.createAnimation(clip), T = doc.createAccessor().setType('SCALAR').setArray(time).setBuffer(buf), put = (node, path, arr, type) => { const s = doc.createAnimationSampler().setInput(T).setOutput(doc.createAccessor().setType(type).setArray(arr).setBuffer(buf)); a.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s)); };
    for (const b of order) put(b.node, 'rotation', rot.get(b), 'VEC4'); put(rig, 'translation', pos, 'VEC3');
  }
  await fuse(doc);
  if (job.keep) { await MeshoptSimplifier.ready; await doc.transform(weld()); for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const r = job.keep[p.getMaterial().getName()], n0 = p.getIndices().getCount() / 3; if (r) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: r, error: .001, lockBorder: false }); console.log(p.getMaterial().getName(), n0, '->', p.getIndices().getCount() / 3); } }
  for (const s of root.listScenes()) { const fit = doc.createNode('fit').setScale([S, S, S]).setTranslation([0, job.lift ?? 0, job.shift ?? 0]); for (const c of s.listChildren()) fit.addChild(c); s.addChild(fit); }
  await doc.transform(prune({ keepLeaves: true })); await io.write(`${out}/${name}.glb`, doc); console.log(name, Object.keys(job.clips).length);
}
