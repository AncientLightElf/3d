"""Rigs the white-haired swordsman scan. The mesh and textures stay as supplied; only touching surfaces that move apart are separated.
usage: python rig_swordsman.py <mesh.npz> <texture prefix> <adventurer.glb> <out.glb> <workdir> [rest|preview|anims]"""
import sys
import numpy as np
import scan
from scan import chain, limb, poly_dist, seg, sm
from mathutils import Matrix, Vector

MESH, TEX, SRC, OUT, WORK = sys.argv[1:6]; MODE = sys.argv[6] if len(sys.argv) > 6 else 'anims'
T = lambda p: (np.asarray(p, float) + [.012, .045, .499]) * 1.84
V, F, UV, col, e = scan.load(MESH, TEX); X, Y, Z = V.T; lum = col.mean(1); n = len(V)

# joints in model units, measured on slices of the posed mesh (character's left is +x, front is -y)
J = {'hips': (-.006, -.055, .075), 'spine': (-.006, -.055, .150), 'chest': (-.008, -.045, .235), 'neck': (-.012, -.028, .350), 'head': (-.018, -.035, .388), 'top': (-.022, -.035, .497),
     'clavicle.L': (.012, -.025, .325), 'upperarm.L': (.083, -.005, .318), 'forearm.L': (.106, .000, .212), 'hand.L': (.168, -.042, .062), 'fingers1.L': (.180, -.052, .016), 'fingers2.L': (.180, -.058, -.010), 'tip.L': (.166, -.058, -.030),
     'clavicle.R': (-.036, -.025, .325), 'upperarm.R': (-.108, -.005, .318), 'forearm.R': (-.130, -.008, .212), 'hand.R': (-.197, -.026, .062), 'fingers1.R': (-.212, -.036, .020), 'fingers2.R': (-.210, -.048, .000), 'tip.R': (-.198, -.054, -.014),
     'thumb1.L': (.156, -.068, .040), 'thumb2.L': (.145, -.082, .020), 'thumbt.L': (.143, -.088, -.004), 'thumb1.R': (-.196, -.045, .035), 'thumb2.R': (-.196, -.052, .010), 'thumbt.R': (-.196, -.054, -.010),
     'thigh.L': (.046, -.055, .050), 'shin.L': (.042, -.006, -.195), 'foot.L': (.040, .024, -.425), 'toe.L': (.070, -.035, -.475), 'toet.L': (.086, -.070, -.485),
     'thigh.R': (-.050, -.075, .050), 'shin.R': (-.097, -.085, -.195), 'foot.R': (-.144, -.080, -.425), 'toe.R': (-.174, -.145, -.475), 'toet.R': (-.186, -.182, -.485)}
J = {k: np.array(v, float) for k, v in J.items()}
HILT = np.array([(-.110, .092, .127), (-.128, .067, .100), (-.148, .042, .070), (-.168, .013, .040)]); GRIP = np.array([(-.168, .013, .040), (-.190, -.014, .010), (-.214, -.042, -.017)])
GUARD = np.array([(-.214, -.042, -.017), (-.224, -.052, -.040)]); BLADE = np.array([(-.224, -.052, -.040), (-.259, -.100, -.100), (-.285, -.136, -.150), (-.310, -.165, -.200), (-.332, -.195, -.250), (-.353, -.225, -.300), (-.367, -.250, -.350), (-.379, -.266, -.400), (-.388, -.280, -.435)])
TASSEL = np.array([(-.112, .092, .115), (-.117, .086, .050), (-.118, .087, -.012)])
near = lambda a, b, r, extra=True: np.where((seg(V, J[a], J[b])[0] < r) & ~blade & extra)[0]

blade = (poly_dist(V, HILT) < .0245) & (X < -.105) | (poly_dist(V, GUARD) < .036) & (Z < -.012) | (poly_dist(V, BLADE) < .021) & (Z < -.035) | (poly_dist(V, TASSEL) < .0145)
legs = np.minimum.reduce([seg(V, J[f'{a}.{s}'], J[f'{b}.{s}'])[0] for s in 'LR' for a, b in (('thigh', 'shin'), ('shin', 'foot'), ('foot', 'toet'))]); arms = np.minimum.reduce([seg(V, J[f'{a}.{s}'], J[f'{b}.{s}'])[0] for s in 'LR' for a, b in (('upperarm', 'forearm'), ('forearm', 'hand'), ('hand', 'tip'))])
charm = (X > -.092) & (X < -.040) & (Y < -.1255) & (Z > -.04) & (Z < .115)  # pendant hanging from the belt
SEED = {'torso': np.r_[near('hips', 'spine', .07), near('spine', 'chest', .065), near('chest', 'neck', .07, (np.abs(X + .01) < .06) & (Z < .33)), np.where(charm)[0]], 'collar': np.where((lum < .22) & (Z > .355) & (Z < .405))[0], 'head': np.where((lum > .45) & (Z > .392) & (np.hypot(X + .025, Y + .04) < .075))[0],
        'coat': np.where((legs > .080) & (arms > .055) & (Z < .02) & ~blade)[0], 'blade': np.where(blade)[0]}
for s in 'LR':
    SEED[f'arm{s}'] = np.r_[near(f'upperarm.{s}', f'forearm.{s}', .030, Z < .30), near(f'forearm.{s}', f'hand.{s}', .036), near(f'hand.{s}', f'tip.{s}', .022)]
    SEED[f'leg{s}'] = np.r_[near(f'thigh.{s}', f'shin.{s}', .036, Z < .02), near(f'shin.{s}', f'foot.{s}', .036), near(f'foot.{s}', f'toet.{s}', .042)]
edge = lambda m: m[e[:, 0]] != m[e[:, 1]]
lab = scan.label(V, e, np.where(edge(blade), 100, 1) * np.where(edge(lum > .4) & (Z[e[:, 0]] > .345), 25, 1), SEED); 
stray = (lab == 'armR') & ((Z < -.050) | (Z < -.014) & (poly_dist(V, GUARD) < .052) & (seg(V, J['fingers2.R'], J['tip.R'])[0] > .012)); blade |= stray | (lab == 'blade'); lab[blade] = 'blade'
side = (Z > .185) & (Z < .290) & np.isin(lab, ['torso', 'armL', 'armR']); lab[side & (X > -.091) & (X < .070)] = 'torso'; lab[side & (X <= -.091)] = 'armR'; lab[side & (X >= .070)] = 'armL'
lab[np.isin(lab, ['legL', 'legR']) & (Z > .062)] = 'torso'; lab[(lab == 'torso') & (Z < .055) & ~charm & (legs > .062)] = 'coat'
for k in ('armL', 'armR', 'legL', 'legR'): lab[scan.islands(lab, e, k)] = 'coat'
print({str(k): int((lab == k).sum()) for k in np.unique(lab)})
GR = {'torso': 0, 'collar': 0, 'head': 0, 'coat': 1, 'legL': 2, 'legR': 3, 'armL': 4, 'armR': 5, 'blade': 6}; gr = np.array([GR[k] for k in lab])


def severed(a, b):
    p, q = np.minimum(gr[a], gr[b]), np.maximum(gr[a], gr[b]); shoulder = (p == 0) & (q >= 4) & (q < 6) & (np.maximum(Z[a], Z[b]) > .255); return (p != q) & ~shoulder & ~((p == 0) & (q <= 3))


keep = ~(severed(F[:, 0], F[:, 1]) | severed(F[:, 1], F[:, 2]) | severed(F[:, 2], F[:, 0])); print('cut', int((~keep).sum())); F, UV = F[keep], UV[keep]

# coat chains: angle around the hips (0 = front), sampled from the mesh so they follow the flying tails
bones = scan.skeleton(J); CX, CY = -.010, -.050; LV = np.array([.075, -.045, -.165, -.285, -.405]); ANG = np.radians([-65, -100, -135, -165, 165, 135, 100, 65]); ang = np.arctan2(X - CX, -(Y - CY)); coat = lab == 'coat'; CH = []
for k, a in enumerate(ANG):
    pts = []
    for i, z in enumerate(LV):
        m = coat & (np.abs(Z - z) < .035) & (np.abs((ang - a + np.pi) % (2 * np.pi) - np.pi) < .33); r = np.median(np.hypot(X[m] - CX, Y[m] - CY)) if m.sum() > 12 else (.115 if not i else rs * 1.12); r = max(r, rs * .95) if i else r; rs = r; pts.append([CX + np.sin(a) * r, CY - np.cos(a) * r, z])
    CH.append(np.array(pts)); bones += [(f'skirt{k}_{i}', 'hips' if not i else f'skirt{k}_{i - 1}', pts[i], pts[i + 1]) for i in range(4)]
bones.append(('blade', 'hand.R', np.array([-.196, -.022, .002]), np.array([-.224, -.056, -.050]))); NAMES = [b[0] for b in bones]; ix = NAMES.index; w = np.zeros((n, len(bones)))


def put(mask, cols, val): w[np.ix_(np.where(mask)[0], [ix(c) for c in cols])] = val


m = np.isin(lab, ['torso', 'collar', 'coat']); a, b = sm(.125, .170, Z[m]), sm(.205, .260, Z[m]); put(m, ['hips', 'spine', 'chest'], np.stack([1 - a, a * (1 - b), a * b], 1))
m = lab == 'head'; k = sm(.352, .392, Z[m]); put(m, ['neck', 'head'], np.stack([1 - k, k], 1)); k = sm(.325, .355, Z) * (lab == 'head'); w *= np.where(lab == 'head', k, 1)[:, None]; w[lab == 'head', ix('chest')] = 1 - k[lab == 'head']
for s in 'LR':
    sg = 1 if s == 'L' else -1; N = ('clavicle', 'upperarm', 'forearm', 'hand'); m = lab == f'arm{s}'; put(m, [f'{b}.{s}' for b in N], limb(V[m], J, [f'{b}.{s}' for b in N + ('fingers1',)], (.030, .032, .014)))  # hands keep their sculpted grip
    k = np.isin(lab, ['torso']) * sm(.268, .300, Z) * sm(.070, .098, (X + .012) * sg); w *= (1 - k)[:, None]; w[:, ix(f'clavicle.{s}')] += k  # shoulder pads follow the clavicle
    N = ('thigh', 'shin', 'foot', 'toe'); m = lab == f'leg{s}'; put(m, [f'{b}.{s}' for b in N], limb(V[m], J, [f'{b}.{s}' for b in N + ('toet',)], (.036, .022, .014)))
    c = np.where(m)[0]; k = sm(.005, .070, Z[c]); w[c] *= (1 - k)[:, None]; w[c, ix('hips')] += k
A = np.degrees(np.where(ang < 0, ang + 2 * np.pi, ang)); CEN = np.array([65, 100, 135, 165, 195, 225, 260, 295.]); ORD = [7, 6, 5, 4, 3, 2, 1, 0]; hat = np.stack([np.interp(A, CEN, np.eye(8)[i]) for i in range(8)], 1); sb = chain(np.interp(-Z, -LV, np.arange(5.)), 4); sw = np.zeros_like(w); k = sm(.085, .035, Z) * coat
for i in range(4):
    for c in range(8): sw[:, ix(f'skirt{ORD[c]}_{i}')] = sb[:, i] * hat[:, c]
w = w * (1 - k[:, None]) + sw * k[:, None]; w[charm] = 0; w[charm, ix('hips')] = 1; w[blade] = 0; w[blade, ix('blade')] = 1; w[w.sum(1) < 1e-6, ix('hips')] = 1
w = scan.relax(w, e[~severed(e[:, 0], e[:, 1])], blade | charm)


def hold(clip, Wm, rest, pose=None):
    """The sword follows the hand but its blade is kept clear of the ground and the legs."""
    B = np.array(Wm['hand.R']) @ np.array(rest['hand.R']).T @ np.array(rest['blade']); d = np.array(rest['blade'])[:, 1]; body = np.array(Wm['chest']) @ np.array(rest['chest']).T; yaw = np.array(Matrix.Rotation(np.arctan2(body[1, 0], body[0, 0]), 3, 'Z'))
    want = yaw @ {'run': np.array([-.50, .80, -.18]), 'walk': np.array([-.42, -.50, -.76]), 'idle': np.array([-.42, -.50, -.76]), 'swim': np.array([-.35, .92, .0]), 'jump': np.array([-.75, .45, -.45]), 'fall': np.array([-.75, .45, -.45]), 'tread': np.array([-.6, .3, -.7])}.get(clip, d); q = Vector(d).rotation_difference(Vector(want)).to_matrix(); Wm['blade'] = np.array(q) @ np.array(rest['blade'])


isb = blade[F].sum(1) >= 2
scan.build('Swordsman', V, F, UV, w, bones, T, J, {'Body': (~isb, True), 'Sword': (isb, False)}, TEX, SRC, OUT, WORK, MODE, hold, 'sword', 'blade')
