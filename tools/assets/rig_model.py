"""Rigs a static, already posed character scan: joints are placed in the pose, parts are separated by geodesic distance and colour, and the shared clips are authored on top.
usage: python rig_model.py <mesh.npz> <texture prefix> <adventurer.glb> <out.glb> <workdir> [rest|anims]"""
import math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import dijkstra
import bl, anim
from clips import author

MESH, TEX, SRC, OUT, WORK = sys.argv[1:6]; MODE = sys.argv[6] if len(sys.argv) > 6 else 'anims'; os.makedirs(WORK, exist_ok=True)
SCALE = 1.74; SHIFT = np.array([-.005, .075, .5])
d = np.load(MESH); V0, F, UV = d['V'], d['F'], d['UV']; rgb = np.asarray(Image.open(TEX + '_color.png').convert('RGB').resize((2048, 2048)), float) / 255
T = lambda p: (np.asarray(p, float) + SHIFT) * SCALE
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
uc = np.clip(np.stack([(1 - UV[..., 1]) * 2048, UV[..., 0] * 2048], -1).astype(int), 0, 2047); fc = rgb[uc[..., 0], uc[..., 1]]
n = len(V0); col = np.zeros((n, 3)); cnt = np.bincount(F.ravel(), minlength=n)[:, None]
for k in range(3): np.add.at(col, F[:, k], fc[:, k])
col /= cnt; X, Y, Z = V0.T; lum = col.mean(1); sat = col.max(1) - col.min(1)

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


def poly_dist(p, line):
    best = np.full(len(p), 9.)
    for a, b in zip(line[:-1], line[1:]): t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); best = np.minimum(best, np.linalg.norm(p - a - t[:, None] * (b - a), axis=1))
    return best


def seg(p, a, b):
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(p - a - t[:, None] * (b - a), axis=1), t


q = V0[:, [0, 2]]; plane = np.abs(Y + .068)
skin = (col[:, 0] > .72) & (sat > .06) & (col[:, 0] - col[:, 2] > .06) & (col[:, 1] > .45)
pale = (lum > .66) & (sat < .13)
bow = ((poly_dist(q, BOW) < .024) & (plane < .019) & ~pale) | ((poly_dist(q, STRING) < .011) & (plane < .014) & ~pale); bow &= ~(skin & (np.linalg.norm(V0 - J['fingers1.L'], axis=1) < .045)) & (X > .08)
dark = (lum < .36) & (sat < .13) & ~bow & (Z > -.30)

# geodesic part labels; crossing from hair to cloth or skin, or on to the bow, is expensive
e = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); L = np.linalg.norm(V0[e[:, 0]] - V0[e[:, 1]], axis=1) + 1e-5
W = L * np.where(dark[e[:, 0]] != dark[e[:, 1]], 30, 1) * np.where(bow[e[:, 0]] != bow[e[:, 1]], 100, 1); G = csr_matrix((np.r_[W, W], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n))
near = lambda a, b, r, extra=True: np.where((seg(V0, J[a], J[b])[0] < r) & ~bow & extra)[0]
PARTS = {'torso': np.r_[near('hips', 'spine', .075, ~dark), near('spine', 'chest', .07, ~dark), near('chest', 'neck', .06, ~dark & (np.abs(X) < .05))],
         'hair': np.where(dark & (Z > .40) & (np.abs(X) < .09))[0], 'face': np.where(~dark & (np.abs(X) < .03) & (Z > .365) & (Z < .43) & (Y < -.06))[0],
         'armL': np.r_[near('upperarm.L', 'forearm.L', .035, ~dark), near('forearm.L', 'hand.L', .035, ~dark), near('hand.L', 'tip.L', .03)], 'armR': np.r_[near('upperarm.R', 'forearm.R', .035, ~dark), near('forearm.R', 'hand.R', .035, ~dark), near('hand.R', 'tip.R', .03)],
         'legL': np.r_[near('thigh.L', 'shin.L', .05, ~dark & (Z < .0)), near('shin.L', 'foot.L', .045), near('foot.L', 'toet.L', .05)], 'legR': np.r_[near('thigh.R', 'shin.R', .055, ~dark & (Z < .0)), near('shin.R', 'foot.R', .045), near('foot.R', 'toet.R', .05)]}
names = list(PARTS); D = np.stack([dijkstra(G, indices=PARTS[k], min_only=True) for k in names], 1); lab = np.array(names)[D.argmin(1)]
lab[dark & (Z > -.29) & (np.minimum(X, 0) + Y > -.35)] = 'hair'; lab[bow] = 'bow'; red = (col[:, 0] > .4) & (col[:, 1] < .35)
skirt = np.isin(lab, ['torso', 'legL', 'legR']) & (Z > .002) & (Z < .165) & (np.hypot(X - .012, Y + .08) > .068 + .10 * np.clip(.15 - Z, 0, 1)) & ~skin
lab[skirt] = 'skirt'; lab[np.isin(lab, ['legL', 'legR']) & (Z > .085)] = 'torso'
# scans are fused where parts touch: cut the faces that would stretch between parts moving on their own
GR = {'torso': 0, 'face': 0, 'skirt': 0, 'legL': 0, 'legR': 0, 'armL': 1, 'armR': 2, 'hair': 3, 'bow': 4}; gr = np.array([GR[k] for k in lab]); hang = Z < .27
def severed(a, b): return (gr[a] != gr[b]) & ((gr[a] == 4) | (gr[b] == 4) | ((hang[a] | hang[b]) & ~((gr[a] % 3 == 0) & (gr[b] % 3 == 0) & (Z[a] > .30))))
keep = ~(severed(F[:, 0], F[:, 1]) | severed(F[:, 1], F[:, 2]) | severed(F[:, 2], F[:, 0])); keep &= ~((np.isin(lab, ['legL'])[F].any(1)) & (np.isin(lab, ['legR'])[F].any(1)) & (Z[F].mean(1) < -.02)); print('cut', int((~keep).sum())); F, UV = F[keep], UV[keep]
print({str(k): int((lab == k).sum()) for k in np.unique(lab)})

# ------------------------------------------------------------------ skeleton
PAR = {'clavicle': 'chest', 'upperarm': 'clavicle', 'forearm': 'upperarm', 'hand': 'forearm', 'fingers1': 'hand', 'fingers2': 'fingers1', 'thumb1': 'hand', 'thumb2': 'thumb1', 'thigh': 'hips', 'shin': 'thigh', 'foot': 'shin', 'toe': 'foot'}
END = {'clavicle': 'upperarm', 'upperarm': 'forearm', 'forearm': 'hand', 'hand': 'fingers1', 'fingers1': 'fingers2', 'fingers2': 'tip', 'thumb1': 'thumb2', 'thumb2': 'thumbt', 'thigh': 'shin', 'shin': 'foot', 'foot': 'toe', 'toe': 'toet'}
bones = [('root', None, None, None), ('hips', 'root', J['hips'], J['spine']), ('spine', 'hips', J['spine'], J['chest']), ('chest', 'spine', J['chest'], J['neck']), ('neck', 'chest', J['neck'], J['head']), ('head', 'neck', J['head'], J['top'])]
for s in 'LR':
    for b, p in PAR.items(): bones.append((f'{b}.{s}', p if p in ('chest', 'hips') else f'{p}.{s}', J[f'{b}.{s}'], J[f'{END[b]}.{s}']))
CH = []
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


def chain(tt, m):
    c = np.clip(tt, 0, m - 1e-6) - .5; o = np.zeros((len(tt), m)); i = np.floor(c).astype(int); f = c - i
    for k, g in ((0, 1 - f), (1, f)): o[np.arange(len(tt)), np.clip(i + k, 0, m - 1)] += g
    return o


def limb(mask, joints, blend):
    """Hard nearest segment along a limb with soft hinges at the joints."""
    p = V0[mask]; o = np.zeros((len(p), len(joints) - 1)); up_ = np.ones(len(p))
    for k in range(len(joints) - 2):
        a, b, c = (J[j] for j in joints[k:k + 3]); h = (b - a) / np.linalg.norm(b - a) + (c - b) / np.linalg.norm(c - b); h /= np.linalg.norm(h); s_ = sm(-blend[k], blend[k], (p - b) @ h); o[:, k] = up_ * (1 - s_); up_ = up_ * s_
    o[:, -1] = up_; return o


def put(mask, cols, val): w[np.ix_(np.where(mask)[0], [ix(c) for c in cols])] = val


m = np.isin(lab, ['torso', 'skirt']); z = Z[m]; a, b = sm(.125, .165, z), sm(.215, .262, z); put(m, ['hips', 'spine', 'chest'], np.stack([1 - a, a * (1 - b), a * b], 1))
c = np.where(m & (Z > .325) & (np.abs(X) < .05) & (Y > -.10))[0]; k = sm(.325, .355, Z[c]); w[c] *= (1 - k)[:, None]; w[c, ix('neck')] += k
m = lab == 'face'; k = sm(.345, .372, Z[m]); put(m, ['neck', 'head'], np.stack([1 - k, k], 1)); w[(lab == 'face') & (Y < -.075)] = 0; w[(lab == 'face') & (Y < -.075), ix('head')] = 1
for s in 'LR':
    m = lab == f'arm{s}'; put(m, [f'{b}.{s}' for b in ('clavicle', 'upperarm', 'forearm', 'hand', 'fingers1', 'fingers2')], limb(m, [f'{b}.{s}' for b in ('clavicle', 'upperarm', 'forearm', 'hand', 'fingers1', 'fingers2', 'tip')], (.022, .030, .016, .010, .008)))
    dt, _ = seg(V0, J[f'thumb1.{s}'], J[f'thumbt.{s}']); df = np.minimum(seg(V0, J[f'fingers1.{s}'], J[f'tip.{s}'])[0], 9); t_ = m & (dt < .011) & (dt < df); w[t_] = 0; w[t_, ix(f'thumb1.{s}')] = 1
    p = np.array(SLV[s]); df, tf = seg(V0, J[f'forearm.{s}'], J[f'hand.{s}']); below = J[f'forearm.{s}'][2] + (J[f'hand.{s}'][2] - J[f'forearm.{s}'][2]) * tf - Z
    k = m * ~skin * sm(.030, .085, below) * sm(.0, .25, tf + (Z < .05)); tt = np.interp(-Z, -p[:, 2], np.arange(4.)); sw = np.zeros_like(w); sw[:, [ix(f'drape{s}_{i}') for i in range(3)]] = chain(tt, 3); w = w * (1 - k[:, None]) + sw * k[:, None]
    m = lab == f'leg{s}'; put(m, ['hips'] + [f'{b}.{s}' for b in ('thigh', 'shin', 'foot', 'toe')], np.c_[np.zeros(m.sum()), limb(m, [f'{b}.{s}' for b in ('thigh', 'shin', 'foot', 'toe', 'toet')], (.034, .020, .012))])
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
same = (dark[e[:, 0]] == dark[e[:, 1]]) & ~severed(e[:, 0], e[:, 1]); es = e[same]; A = coo_matrix((np.ones(2 * len(es)), (np.r_[es[:, 0], es[:, 1]], np.r_[es[:, 1], es[:, 0]])), (n, n)).tocsr(); dg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]; hold = bow[:, None]
for _ in range(7): w = np.where(hold, w, .5 * w + .5 * (A @ w) / dg)
w /= w.sum(1, keepdims=True)

# ------------------------------------------------------------------ Blender
bl.reset(); arm_d = bpy.data.armatures.new('Rig'); arm = bpy.data.objects.new('Maiden', arm_d); bpy.context.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for nm, p, a, b in bones:
    eb = arm_d.edit_bones.new(nm); eb.head, eb.tail = ((0, 0, 0), (0, 0, .15)) if a is None else (T(a), T(b)); eb.parent = arm_d.edit_bones.get(p) if p else None
bpy.ops.object.mode_set(mode='OBJECT'); objs = []; tex = {}
for k, size in (('color', 2048), ('normal', 1024), ('orm', 1024)): tex[k] = f'{WORK}/{k}.png'; Image.open(f'{TEX}_{k}.png').convert('RGB').resize((size, size), Image.LANCZOS).save(tex[k])
isb = bow[F].sum(1) >= 2
for nm, fm in (('Body', ~isb), ('Bow', isb)):
    f = F[fm]; u, inv = np.unique(f, return_inverse=True); o = bl.mesh(nm, T(V0[u]), inv.reshape(-1, 3), UV[fm].reshape(-1, 2), bl.material(nm.lower(), img=tex['color'], normal=tex['normal'], orm=tex['orm'], double=nm == 'Body')); o.parent = arm; md = o.modifiers.new('a', 'ARMATURE'); md.object = arm
    ww = w[u]; id4 = np.argsort(-ww, 1)[:, :4]; t4 = np.take_along_axis(ww, id4, 1); t4 /= t4.sum(1, keepdims=True)
    for b in np.unique(id4[t4 > .004]):
        g = o.vertex_groups.new(name=NAMES[b])
        for c in range(4):
            for i in np.where((id4[:, c] == b) & (t4[:, c] > .004))[0]: g.add([int(i)], float(t4[i, c]), 'REPLACE')
    objs.append(o)
print('tris', len(F), 'bones', len(bones))
if MODE == 'rest':
    pal = np.random.default_rng(3).random((len(bones), 3)); cv = (w @ pal); q_ = bl.mesh('W', T(V0) + [1.3, 0, 0], F, None, bl.material('w', vcol=True), colors=np.c_[cv, np.ones(n)]); bl.render(f'{WORK}/rest.png', [(0, 4), (180, 4), (90, 4)], target=(.6, 0, .9), dist=5.2, size=(900, 860), samples=10); sys.exit()

HDM = {'spine05': 'hips', 'upperleg01': 'thigh', 'lowerleg01': 'shin', 'foot': 'foot', 'toe2-2': 'toet'}
HD = lambda name: T(J[HDM[name.split('.')[0]] + (name[-2:] if name[-2:] in ('.L', '.R') else '')])
TILT = {'run': 38, 'swim': 80, 'fall': 25, 'jump': 25, 'walk': 14, 'roll': 60}


def hold_bow(clip, Wm, rest):
    """The bow keeps its own upright orientation instead of following the wrist."""
    h = Wm['chest'] @ rest['chest'].T; Wm['bow'] = np.array(Matrix.Rotation(math.atan2(h[1, 0], h[0, 0]), 3, 'Z') @ Matrix.Rotation(math.radians(TILT.get(clip, 6)), 3, 'X')) @ rest['bow']


clips = author(arm, HD, SRC, hold_bow); print('clips', len(clips))
if MODE == 'preview':
    ims = []
    for n_, f_, az in (('idle', 10, 20), ('idle', 10, 200), ('walk', 8, 60), ('walk', 24, 60), ('run', 5, 110), ('run', 14, 60), ('jump', 8, 30), ('fall', 6, 160), ('swim', 10, 110), ('tread', 6, 20)):
        a = bpy.data.actions[n_]; arm.animation_data.action = a
        if hasattr(arm.animation_data, 'action_slot') and a.slots: arm.animation_data.action_slot = a.slots[0]
        bpy.context.scene.frame_set(f_); bl.render(f'{WORK}/a.png', [(az, 6)], target=(0, 0, .85), dist=4.8, size=(400, 520), samples=6); ims.append(Image.open(f'{WORK}/a.png').copy())
    sheet = Image.new('RGB', (2000, 1040)); [sheet.paste(im, (i % 5 * 400, i // 5 * 520)) for i, im in enumerate(ims)]; sheet.save(f'{WORK}/anims.png')
arm.animation_data.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
bl.export(OUT, [arm] + objs, anim=True); print('size', os.path.getsize(OUT))
