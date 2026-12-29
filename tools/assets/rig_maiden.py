"""Rigs the shrine maiden scan. The mesh and textures stay as supplied; only touching surfaces that move apart are separated.
usage: python rig_maiden.py <mesh.npz> <texture prefix> <adventurer.glb> <out.glb> <workdir> [rest|preview|anims]"""
import math
import sys
import numpy as np
import scan
from scan import chain, limb, poly_dist, seg, sm
from mathutils import Matrix

MESH, TEX, SRC, OUT, WORK = sys.argv[1:6]; MODE = sys.argv[6] if len(sys.argv) > 6 else 'anims'
SCALE = 1.74; SHIFT = np.array([-.005, .075, .5])
V0, F, UV, col, e = scan.load(MESH, TEX); X, Y, Z = V0.T; n = len(V0); lum = col.mean(1); sat = col.max(1) - col.min(1)
T = lambda p: (np.asarray(p, float) + SHIFT) * SCALE

# joints in model units, measured on the posed mesh (character's left is +x, front is -y)
J = {'hips': (.012, -.075, .075), 'spine': (.022, -.085, .150), 'chest': (.018, -.080, .235), 'neck': (0, -.040, .335), 'head': (.0, -.045, .375), 'top': (0, -.03, .49),
     'clavicle.L': (.022, -.045, .315), 'upperarm.L': (.072, -.010, .310), 'forearm.L': (.128, -.010, .205), 'hand.L': (.218, -.045, .125), 'fingers1.L': (.250, -.062, .118), 'fingers2.L': (.268, -.075, .112), 'tip.L': (.285, -.085, .108),
     'clavicle.R': (-.022, -.045, .315), 'upperarm.R': (-.072, -.060, .310), 'forearm.R': (-.118, -.065, .195), 'hand.R': (-.200, -.105, .078), 'fingers1.R': (-.232, -.118, .042), 'fingers2.R': (-.246, -.124, .015), 'tip.R': (-.255, -.128, -.008),
     'thumb1.L': (.232, -.070, .132), 'thumb2.L': (.250, -.085, .130), 'thumbt.L': (.264, -.092, .122), 'thumb1.R': (-.212, -.125, .062), 'thumb2.R': (-.214, -.135, .035), 'thumbt.R': (-.214, -.138, .012),
     'thigh.L': (.060, -.055, .045), 'shin.L': (.042, .020, -.175), 'foot.L': (-.018, .138, -.415), 'toe.L': (-.022, .080, -.462), 'toet.L': (-.022, .052, -.470),
     'thigh.R': (-.045, -.095, .045), 'shin.R': (-.004, -.172, -.170), 'foot.R': (.040, -.135, -.415), 'toe.R': (.050, -.170, -.470), 'toet.R': (.054, -.195, -.480)}
J = {k: np.array(v, float) for k, v in J.items()}
BOW = np.array([(.325, .497), (.306, .45), (.298, .405), (.299, .34), (.308, .28), (.308, .235), (.288, .175), (.268, .115), (.246, .03), (.236, -.04), (.230, -.11), (.214, -.185), (.182, -.255), (.142, -.325), (.115, -.375), (.099, -.43), (.090, -.495)])
STRING = np.array([(.297, .405), (.232, .185), (.180, -.01), (.135, -.20), (.100, -.40)])


q = V0[:, [0, 2]]; plane = np.abs(Y + .068)
skin = (col[:, 0] > .72) & (sat > .06) & (col[:, 0] - col[:, 2] > .06) & (col[:, 1] > .45)
pale = (lum > .66) & (sat < .13)
bow = ((poly_dist(q, BOW) < .024) & (plane < .019) & ~pale) | ((poly_dist(q, STRING) < .011) & (plane < .014) & ~pale); bow &= ~(skin & (np.linalg.norm(V0 - J['fingers1.L'], axis=1) < .045)) & (X > .08)
dark = (lum < .36) & (sat < .13) & ~bow & (Z > -.30)

# geodesic part labels; crossing from hair to cloth or skin, or on to the bow, is expensive
cost = np.where(dark[e[:, 0]] != dark[e[:, 1]], 30, 1) * np.where(bow[e[:, 0]] != bow[e[:, 1]], 100, 1)
near = lambda a, b, r, extra=True: np.where((seg(V0, J[a], J[b])[0] < r) & ~bow & extra)[0]
PARTS = {'torso': np.r_[near('hips', 'spine', .075, ~dark), near('spine', 'chest', .07, ~dark), near('chest', 'neck', .06, ~dark & (np.abs(X) < .05))],
         'hair': np.where(dark & (Z > .40) & (np.abs(X) < .09))[0], 'face': np.where(~dark & (np.abs(X) < .03) & (Z > .365) & (Z < .43) & (Y < -.06))[0],
         'armL': np.r_[near('upperarm.L', 'forearm.L', .035, ~dark), near('forearm.L', 'hand.L', .035, ~dark), near('hand.L', 'tip.L', .03)], 'armR': np.r_[near('upperarm.R', 'forearm.R', .035, ~dark), near('forearm.R', 'hand.R', .035, ~dark), near('hand.R', 'tip.R', .03)],
         'legL': np.r_[near('thigh.L', 'shin.L', .05, ~dark & (Z < .0)), near('shin.L', 'foot.L', .045), near('foot.L', 'toet.L', .05)], 'legR': np.r_[near('thigh.R', 'shin.R', .055, ~dark & (Z < .0)), near('shin.R', 'foot.R', .045), near('foot.R', 'toet.R', .05)]}
lab = scan.label(V0, e, cost, PARTS)
lab[dark & (Z > -.29) & (np.minimum(X, 0) + Y > -.35)] = 'hair'; lab[bow] = 'bow'; red = (col[:, 0] > .4) & (col[:, 1] < .35)
skirt = np.isin(lab, ['torso', 'legL', 'legR']) & (Z > .002) & (Z < .165) & (np.hypot(X - .012, Y + .08) > .068 + .10 * np.clip(.15 - Z, 0, 1)) & ~skin
lab[skirt] = 'skirt'; lab[np.isin(lab, ['legL', 'legR']) & (Z > .085)] = 'torso'
# the sleeves hang clear of the skirt and legs, so what lies beyond their inner edge belongs to them
low = np.isin(lab, ['torso', 'skirt', 'legL', 'legR']) & ~dark; cloth = (sat < .16) & (lum > .36); gapL = np.interp(Z, [-.14, -.08, -.03, 0, .04, .08, .12], [.085, .105, .1125, .1155, .1085, .094, .085])
lab[low & (X > gapL) & ((Z < 0) | (Z < .125) & cloth & (Y > -.055))] = 'armL'; lab[low & ((Z < 0) & (X < -.094) | (Z < .125) & (Z >= 0) & cloth & (X < -.082) & (Y > -.125))] = 'armR'
for k in ('armL', 'armR'): lab[scan.islands(lab, e, k) & (lum < .45)] = 'hair'
# scans are fused where parts touch: cut the faces that would stretch between parts moving on their own
GR = {'torso': 0, 'face': 0, 'skirt': 0, 'legL': 0, 'legR': 0, 'armL': 1, 'armR': 2, 'hair': 3, 'bow': 4}; gr = np.array([GR[k] for k in lab]); hang = Z < .27
def severed(a, b): return (gr[a] != gr[b]) & ((gr[a] == 4) | (gr[b] == 4) | (gr[a] % 3 != gr[b] % 3) & (hang[a] | hang[b] | (gr[a] == 3) | (gr[b] == 3)) | (gr[a] % 3 == gr[b] % 3) & (Z[a] < .335))
keep = ~(severed(F[:, 0], F[:, 1]) | severed(F[:, 1], F[:, 2]) | severed(F[:, 2], F[:, 0])); keep &= ~((np.isin(lab, ['legL'])[F].any(1)) & (np.isin(lab, ['legR'])[F].any(1)) & (Z[F].mean(1) < -.02)); print('cut', int((~keep).sum())); F, UV = F[keep], UV[keep]
print({str(k): int((lab == k).sum()) for k in np.unique(lab)})

# ------------------------------------------------------------------ skeleton
bones = scan.skeleton(J); CH = []
hair = (lab == 'hair'); front = hair & (Y < -.030) & (np.abs(X) < .085) & (Z > .10); backh = hair & ~front; HZ = np.linspace(.375, -.24, 6); COL = (-.21, -.12, -.03, .06)
for k, x0 in enumerate(COL):
    pts = []
    for i, z in enumerate(HZ): x = -.03 + (x0 + .03) * min(1, .30 + i * .19); m = backh & (np.abs(Z - z) < .05) & (np.abs(X - x) < .05); pts.append([x, Y[m].mean() if m.sum() > 8 else pts[-1][1] + .02, z])
    CH.append((f'hair{k}', 'head', np.array(pts)))
for s, sg in (('L', 1), ('R', -1)): CH.append((f'lock{s}', 'head', np.array([[sg * .050, -.085, .385], [sg * .052, -.088, .315], [sg * .055, -.092, .245], [sg * .058, -.095, .175]])))
SK = 8; ang = (np.arange(SK) + .5) * 2 * np.pi / SK - np.pi
for k, a in enumerate(ang): r0, r1 = .072, .118; CH.append((f'skirt{k}', 'hips', np.array([[.012 + np.sin(a) * r, -.08 - np.cos(a) * r, z] for r, z in ((r0, .125), ((r0 + r1) / 2, .068), (r1, .010))])))
SLV = {'L': [(.165, -.015, .135), (.175, -.005, -.02), (.190, .0, -.17), (.205, .0, -.32)], 'R': [(-.150, -.070, .110), (-.165, -.062, -.03), (-.185, -.058, -.18), (-.200, -.055, -.33)]}
for s in 'LR': CH.append((f'drape{s}', f'forearm.{s}', np.array(SLV[s])))
for nm, p, pts in CH:
    for i in range(len(pts) - 1): bones.append((f'{nm}_{i}', p if i == 0 else f'{nm}_{i - 1}', pts[i], pts[i + 1]))
bones.append(('bow', 'hand.L', np.array([.262, -.068, .115]), np.array([.262, -.068, .235])))
NAMES = [b[0] for b in bones]; ix = NAMES.index; w = np.zeros((n, len(bones)))


def put(mask, cols, val): w[np.ix_(np.where(mask)[0], [ix(c) for c in cols])] = val


m = np.isin(lab, ['torso', 'skirt']); z = Z[m]; a, b = sm(.125, .165, z), sm(.215, .262, z); put(m, ['hips', 'spine', 'chest'], np.stack([1 - a, a * (1 - b), a * b], 1))
c = np.where(m & (Z > .325) & (np.abs(X) < .05) & (Y > -.10))[0]; k = sm(.325, .355, Z[c]); w[c] *= (1 - k)[:, None]; w[c, ix('neck')] += k
m = lab == 'face'; k = sm(.345, .372, Z[m]); put(m, ['neck', 'head'], np.stack([1 - k, k], 1)); w[(lab == 'face') & (Y < -.075)] = 0; w[(lab == 'face') & (Y < -.075), ix('head')] = 1
for s in 'LR':
    m = lab == f'arm{s}'; put(m, [f'{b}.{s}' for b in ('clavicle', 'upperarm', 'forearm', 'hand', 'fingers1', 'fingers2')], limb(V0[m], J, [f'{b}.{s}' for b in ('clavicle', 'upperarm', 'forearm', 'hand', 'fingers1', 'fingers2', 'tip')], (.022, .030, .016, .010, .008)))
    dt, _ = seg(V0, J[f'thumb1.{s}'], J[f'thumbt.{s}']); df = np.minimum(seg(V0, J[f'fingers1.{s}'], J[f'tip.{s}'])[0], 9); t_ = m & (dt < .011) & (dt < df); w[t_] = 0; w[t_, ix(f'thumb1.{s}')] = 1
    p = np.array(SLV[s]); df, tf = seg(V0, J[f'forearm.{s}'], J[f'hand.{s}']); below = J[f'forearm.{s}'][2] + (J[f'hand.{s}'][2] - J[f'forearm.{s}'][2]) * tf - Z
    k = m * ~skin * sm(.030, .085, below) * sm(.0, .25, tf + (Z < .05)); tt = np.interp(-Z, -p[:, 2], np.arange(4.)); sw = np.zeros_like(w); sw[:, [ix(f'drape{s}_{i}') for i in range(3)]] = chain(tt, 3); w = w * (1 - k[:, None]) + sw * k[:, None]
    m = lab == f'leg{s}'; put(m, ['hips'] + [f'{b}.{s}' for b in ('thigh', 'shin', 'foot', 'toe')], np.c_[np.zeros(m.sum()), limb(V0[m], J, [f'{b}.{s}' for b in ('thigh', 'shin', 'foot', 'toe', 'toet')], (.034, .020, .012))])
    c = np.where(m)[0]; k = sm(-.005, .075, Z[c]); w[c] *= (1 - k)[:, None]; w[c, ix('hips')] += k
m = lab == 'skirt'; a = np.arctan2(X + -.012, -(Y + .08)); g = ((a + np.pi) / (2 * np.pi) * SK - .5) % SK; i0 = np.floor(g).astype(int) % SK; f = g - np.floor(g); sb = chain(np.interp(-Z, [-.125, -.068, -.010], [0, 1, 2]), 2); k = sm(.135, .095, Z) * m; sw = np.zeros_like(w)
for i in range(2):
    for v in range(SK): sw[:, ix(f'skirt{v}_{i}')] = sb[:, i] * ((i0 == v) * (1 - f) + ((i0 + 1) % SK == v) * f)
w = w * (1 - k[:, None]) + sw * k[:, None]
hb = chain(np.interp(-Z, -HZ, np.arange(6.)), 5); k = sm(.40, .33, Z); sw = np.zeros_like(w); gx = np.stack([np.interp(-Z, -CH[c][2][:, 2], CH[c][2][:, 0]) for c in range(4)], 1); dx = np.exp(-((X[:, None] - gx) / .035)**2) + 1e-9; dx /= dx.sum(1, keepdims=True)
for c in range(4):
    for i in range(5): sw[:, ix(f'hair{c}_{i}')] = hb[:, i] * dx[:, c]
hw = np.zeros_like(w); hw[:, ix('head')] = 1; w[backh] = (hw * (1 - k[:, None]) + sw * k[:, None])[backh]
lb = chain(np.interp(-Z, [-.385, -.315, -.245, -.175], np.arange(4.)), 3); sw = np.zeros_like(w); k = sm(.385, .345, Z)
for s, sg in (('L', 1), ('R', -1)):
    for i in range(3): sw[:, ix(f'lock{s}_{i}')] = lb[:, i] * (X * sg > 0)
w[front] = (hw * (1 - k[:, None]) + sw * k[:, None])[front]
w[bow] = 0; w[bow, ix('bow')] = 1; w[w.sum(1) < 1e-6, ix('hips')] = 1

# relax the weights over the surface without leaking between hair, cloth and bow
w = scan.relax(w, e[(dark[e[:, 0]] == dark[e[:, 1]]) & ~severed(e[:, 0], e[:, 1])], bow)

TILT = {'run': 38, 'swim': 80, 'fall': 25, 'jump': 25, 'walk': 14, 'roll': 60}


def hold_bow(clip, Wm, rest, pose=None):
    """The bow keeps its own upright orientation instead of following the wrist."""
    if clip in ('kneelshot', 'backshot', 'spinshot'): Wm['bow'] = pose.get('turned', np.eye(3)) @ np.array(Matrix.Rotation(math.radians(-90), 3, 'Z')) @ rest['bow']; return
    if clip == 'bowhit': Wm['bow'] = np.array(Wm['hand.L']) @ np.array(rest['hand.L']).T @ rest['bow']; return
    if clip == 'shoot': Wm['bow'] = np.array(Matrix.Rotation(math.radians(-90), 3, 'Z')) @ rest['bow']; return
    h = Wm['chest'] @ rest['chest'].T; Wm['bow'] = np.array(Matrix.Rotation(math.atan2(h[1, 0], h[0, 0]), 3, 'Z') @ Matrix.Rotation(math.radians(TILT.get(clip, 6)), 3, 'X')) @ rest['bow']


isb = bow[F].sum(1) >= 2
scan.build('Maiden', V0, F, UV, w, bones, T, J, {'Body': (~isb, True), 'Bow': (isb, False)}, TEX, SRC, OUT, WORK, MODE, hold_bow, 'archer')
