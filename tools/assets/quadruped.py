"""Quadruped beasts sculpted with SDFs, painted from rest positions, rigged, animated with retargeted CC0 clips.
usage: python quadruped.py <tiger|wolf|deer|fox> <src dir> <out.glb> <workdir> [rest|anims]"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from mathutils import Matrix, Vector
from PIL import Image
import anim, bl, uvpaint as up
from sdf import Sculpt
from srcanim import Src, ortho

KIND, SRCD, OUT, WORK = sys.argv[1:5]; MODE = sys.argv[5] if len(sys.argv) > 5 else ''
os.makedirs(WORK, exist_ok=True); bl.reset(); sm = up.smooth; rot = lambda ax, d: np.array(Matrix.Rotation(math.radians(d), 3, ax))
lerp = lambda a, b, t: np.array(a) * (1 - t) + np.array(b) * t

S = {
 'tiger': dict(src='wolf', cell=.0085, tris=15000,
    spine=[(0, .60, .83), (0, .30, .88), (0, -.02, .87), (0, -.34, .86), (0, -.60, .93), (0, -.80, 1.01), (0, -.93, 1.05)], nose=(0, -1.275, .93),
    front=[(.125, -.50, .78), (.150, -.33, .53), (.145, -.40, .245), (.145, -.445, .085), (.145, -.60, .045)],
    hind=[(.110, .56, .78), (.160, .37, .50), (.140, .72, .30), (.140, .665, .085), (.140, .50, .045)],
    tail=[(0, .70, .84), (0, .90, .72), (0, 1.08, .56), (0, 1.27, .45), (0, 1.47, .44), (0, 1.64, .53), (0, 1.74, .66)], tail_r=(.050, .036)),
 'wolf': dict(src='wolf', cell=.0075, tris=13000,
    spine=[(0, .47, .80), (0, .24, .82), (0, -.02, .81), (0, -.28, .81), (0, -.46, .90), (0, -.60, 1.00), (0, -.70, 1.06)], nose=(0, -.985, .965),
    front=[(.085, -.38, .73), (.100, -.27, .52), (.092, -.31, .245), (.092, -.335, .07), (.092, -.43, .032)],
    hind=[(.080, .44, .75), (.108, .29, .50), (.095, .56, .285), (.095, .525, .07), (.095, .42, .032)],
    tail=[(0, .54, .80), (0, .66, .70), (0, .76, .58), (0, .84, .46), (0, .90, .34)], tail_r=(.040, .030)),
 'deer': dict(src='deer', cell=.0085, tris=12000,
    spine=[(0, .50, 1.02), (0, .25, 1.03), (0, -.03, 1.00), (0, -.32, 1.00), (0, -.47, 1.16), (0, -.57, 1.36), (0, -.62, 1.50)], nose=(0, -.90, 1.40),
    front=[(.080, -.40, .90), (.090, -.29, .68), (.080, -.32, .37), (.080, -.335, .09), (.080, -.375, .025)],
    hind=[(.080, .47, .95), (.115, .31, .68), (.090, .60, .45), (.090, .565, .09), (.090, .52, .025)],
    tail=[(0, .60, 1.03), (0, .66, .97), (0, .69, .89)], tail_r=(.030, .022)),
 'fox': dict(src='wolf', cell=.0065, tris=13000,
    spine=[(0, .36, .60), (0, .19, .62), (0, -.01, .615), (0, -.20, .62), (0, -.33, .70), (0, -.42, .79), (0, -.49, .85)], nose=(0, -.725, .775),
    front=[(.062, -.27, .56), (.070, -.20, .41), (.065, -.225, .20), (.065, -.24, .055), (.065, -.31, .024)],
    hind=[(.058, .34, .57), (.080, .22, .385), (.068, .42, .22), (.068, .395, .055), (.068, .315, .024)], tail=None, tail_r=None),
}[KIND]
SP = [np.array(p, float) for p in S['spine']]; FR = [np.array(p, float) for p in S['front']]; HI = [np.array(p, float) for p in S['hind']]; NOSE = np.array(S['nose'], float); HEAD = SP[-1]
G = np.linalg.norm(NOSE - HEAD) / .32                                             # head scale vs the tiger head
TAILS = [[np.array(p, float) for p in S['tail']]] if S['tail'] else []
if KIND == 'fox':
    base = np.array([0, .43, .62])
    for i in range(9):
        a = math.radians(-76 + 19 * i); row = (i % 2) * .5; e = 1.02 - .10 * abs(i - 4) / 4 + .05 * row
        fan = np.array([math.sin(a), 0, math.cos(a)]); pts = [base + np.array([math.sin(a) * .03, 0, math.cos(a) * .02])]
        for t in (.18, .40, .64, .84, 1.0):
            out = fan * e * (.92 * t + .02) ; y = .46 * math.sin(t * 2.3) + .12 * row * t; cu = .20 * t**3; pts.append(base + out * [1, 1, .92] + np.array([math.cos(a) * cu * np.sign(a + 1e-3), y, -abs(math.sin(a)) * cu * .3 - .04 * t]))
        TAILS.append(pts)

ext = np.array(SP + FR + HI + [NOSE] + [p for t in TAILS for p in t]); pad = .30 if KIND in ('tiger', 'wolf') else .22
hiZ = ext[:, 2].max() + (.32 if KIND != 'deer' else .25); xw = max(.36, np.abs(ext[:, 0]).max() + .14)
if KIND == 'fox': sc = Sculpt((-.24, -.80, -.01), (.24, .56, 1.12), S['cell'])
else: sc = Sculpt((-xw, ext[:, 1].min() - .1, -.01), (xw, ext[:, 1].max() + .12, hiZ), S['cell'])
fy = (NOSE - HEAD) / np.linalg.norm(NOSE - HEAD); up_ = np.cross([1, 0, 0], fy); up_ *= np.sign(up_[2])
hp = lambda x, f, u: HEAD + np.array([x, 0, 0]) * G + fy * f * G + up_ * u * G  # head space: x side, f toward nose (0..0.32), u up
Rh = np.stack([[1, 0, 0], fy, up_], 1)


def legs(front, hind, fr, hr, k=.03):
    for i in range(3): sc.sym(sc.cone, front[i], front[i + 1], fr[i], fr[i + 1], k=k)
    for i in range(3): sc.sym(sc.cone, hind[i], hind[i + 1], hr[i], hr[i + 1], k=k)


def paw(j, toe, r, spread=.030):
    d = toe - j; d[2] = 0; d /= np.linalg.norm(d); sc.sym(sc.ball, j * [1, 1, 0] + d * .05 + [0, 0, r * 1.15], (r * 1.12, r * 1.35, r * .95), k=.02)
    for i, o in enumerate((-1.45, -.5, .5, 1.45)):
        c = j * [1, 1, 0] + d * (np.linalg.norm((toe - j)[:2]) - (.012 if i in (0, 3) else 0)) + [o * spread, 0, r * .72]; sc.sym(sc.ball, c, (r * .50, r * .80, r * .66), k=.010)


EYE = None
if KIND == 'tiger':
    sc.cone(SP[0], SP[1], .165, .175, k=.05); sc.cone(SP[1] - [0, 0, .035], SP[2] - [0, 0, .06], .185, .20, k=.05); sc.cone(SP[2] - [0, 0, .06], SP[3] - [0, 0, .07], .20, .225, k=.05)
    sc.cone(SP[3] - [0, .06, .10], SP[4] - [0, 0, .07], .205, .165, k=.05); sc.cone(SP[4] - [0, 0, .03], SP[6] + [0, .04, -.02], .165, .135, k=.05)
    sc.ball((0, -.50, .66), (.15, .16, .15), k=.06); sc.ball((0, .28, .74), (.16, .26, .13), k=.06); sc.cone((0, -.30, 1.02), (0, -.52, 1.04), .06, .05, k=.07)
    sc.sym(sc.ball, (.125, -.47, .84), (.085, .15, .20), k=.05, R=rot('X', 18)); sc.sym(sc.cone, FR[0] + [.01, .01, -.03], FR[1], .125, .096, k=.06)
    sc.sym(sc.ball, (.115, .52, .70), (.095, .19, .22), k=.05, R=rot('X', -16)); sc.sym(sc.cone, HI[0] + [.01, -.03, -.05], HI[1] + [0, .02, 0], .13, .085, k=.05)
    legs(FR, HI, (.105, .088, .066, .058), (.145, .100, .056, .054)); paw(FR[3], FR[4], .058, .028); paw(HI[3], HI[4], .053, .025)
    sc.ball(hp(0, .02, .03), np.array((.115, .15, .112)), k=.03, R=Rh); sc.ball(hp(0, .06, -.035), (.10, .13, .085), k=.03, R=Rh)
    sc.cone(hp(0, .11, .055), hp(0, .245, .03), .050, .037, k=.030); sc.sym(sc.ball, hp(.036, .245, -.030), (.047, .062, .044), k=.022, R=Rh)
    sc.cone(hp(0, .12, -.075), hp(0, .235, -.082), .055, .034, k=.02); sc.sym(sc.ball, hp(.088, .055, -.030), (.048, .085, .085), k=.035, R=Rh); sc.sym(sc.ball, hp(.055, .115, .068), (.040, .045, .026), k=.025, R=Rh)
    sc.sym(sc.ball, hp(.116, .00, -.075), (.036, .065, .075), k=.04, R=Rh)
    sc.ball(hp(0, .300, .006), (.027, .016, .018), k=.012, R=Rh)
    sc.sym(sc.ball, hp(.062, .150, .029), .0195, k=.016, op='cut')
    sc.sym(sc.cone, hp(.010, .305, -.052), hp(.066, .185, -.062), .0065, .0055, k=.008, op='cut')
    for i in (1,): sc.sym(sc.ball, hp(.090, -.030, .118), (.046, .020, .046), k=.018, R=Rh @ rot('Z', -22) @ rot('X', -8)); sc.sym(sc.ball, hp(.090, -.010, .124), (.030, .016, .032), k=.012, R=Rh @ rot('Z', -22) @ rot('X', -8), op='cut')
    EYE = (hp(.0560, .134, .030), .0165)
elif KIND in ('wolf', 'fox'):
    q = 1.0 if KIND == 'wolf' else .76
    sc.cone(SP[0], SP[1], .115 * q, .115 * q, k=.04); sc.cone(SP[1] - [0, 0, .015], SP[2] - [0, 0, .035], .118 * q, .135 * q, k=.04); sc.cone(SP[2] - [0, 0, .035], SP[3] - [0, 0, .06], .138 * q, .158 * q, k=.04)
    n = 1.28 if KIND == 'wolf' else 1.15; q *= 1.10
    sc.cone(SP[3] - [0, .04, .06], SP[4] - [0, 0, .03], .155 * q, .135 * q * n, k=.04); sc.cone(SP[4] - [0, 0, .02], SP[6] + [0, .05 * q, -.02], .135 * q * n, .100 * q * n, k=.04)
    sc.ball(lerp(FR[0], (0, FR[0][1], FR[0][2]), 1) + [0, -.05 * q, -.03], np.array((.095, .10, .13)) * q, k=.04)
    sc.sym(sc.ball, FR[0] + [0, .02, .06 * q], np.array((.055, .105, .14)) * q, k=.04, R=rot('X', 16)); sc.sym(sc.cone, FR[0] + [0, 0, -.02], FR[1], .068 * q, .046 * q, k=.035)
    sc.sym(sc.ball, HI[0] + [0, -.02, -.02], np.array((.060, .125, .15)) * q, k=.04, R=rot('X', -16)); sc.sym(sc.cone, HI[0] + [0, -.02, -.05], HI[1] + [0, .015, 0], .080 * q, .052 * q, k=.035)
    legs(FR, HI, np.array((.070, .054, .038, .034)) * q, np.array((.095, .064, .034, .032)) * q, k=.028); paw(FR[3], FR[4], .040 * q, .020 * q); paw(HI[3], HI[4], .036 * q, .018 * q)
    sc.ball(hp(0, .01, .02), np.array((.088, .125, .088)) * G, k=.03, R=Rh); sc.ball(hp(0, .04, -.03), np.array((.075, .11, .070)) * G, k=.03, R=Rh)
    sl = .038 if KIND == 'wolf' else .028
    sc.cone(hp(0, .09, .035), hp(0, .285, .012), .048 * G, sl * .86 * G, k=.03 * G); sc.cone(hp(0, .11, -.005), hp(0, .275, -.018), .050 * G, sl * G, k=.022 * G); sc.cone(hp(0, .09, -.055), hp(0, .245, -.052), .036 * G, .019 * G, k=.014 * G)
    sc.sym(sc.ball, hp(.066, .015, -.030), np.array((.045, .075, .070)) * G, k=.04 * G, R=Rh); sc.sym(sc.ball, hp(.040, .085, .058), np.array((.030, .036, .020)) * G, k=.022 * G, R=Rh)
    sc.ball(hp(0, .312, .012), np.array((.021, .017, .017)) * G, k=.010 * G, R=Rh); sc.sym(sc.ball, hp(.0475, .112, .033), .0140 * G, k=.014 * G, op='cut')
    sc.sym(sc.cone, hp(.006, .305, -.030), hp(.048, .125, -.044), .0055 * G, .005 * G, k=.007 * G, op='cut')
    e = 1.0 if KIND == 'wolf' else 1.32
    a, b = hp(.062, -.030, .070), hp(.080, -.050, .070 + .125 * e); sc.sym(sc.cone, a, b, .046 * G * e**.5, .007 * G, k=.016 * G, squash=(1, 2.3)); a2, b2 = a + fy * .026 * G, b + fy * .012 * G - up_ * .02 * G
    sc.sym(sc.cone, a2, b2, .030 * G * e**.5, .004 * G, k=.008 * G, squash=(1, 1.7), op='cut'); EYE = (hp(.0425, .100, .034), .0118 * G)
else:
    sc.cone(SP[0], SP[1], .135, .135, k=.04); sc.cone(SP[1] - [0, 0, .04], SP[2] - [0, 0, .06], .150, .160, k=.04); sc.cone(SP[2] - [0, 0, .06], SP[3] - [0, 0, .08], .160, .160, k=.04)
    sc.cone(SP[3] - [0, .02, .06], SP[4], .135, .098, k=.05); sc.cone(SP[4], SP[5], .098, .072, k=.04); sc.cone(SP[5], SP[6], .072, .060, k=.03); sc.ball((0, -.45, .92), (.08, .09, .12), k=.05)
    sc.sym(sc.ball, FR[0] + [0, .03, .03], (.055, .11, .15), k=.04, R=rot('X', 16)); sc.sym(sc.cone, FR[0], FR[1], .062, .042, k=.035)
    sc.sym(sc.ball, HI[0] + [0, -.01, -.02], (.075, .145, .17), k=.04, R=rot('X', -16)); sc.sym(sc.cone, HI[0] + [0, -.02, -.05], HI[1] + [0, .02, 0], .092, .055, k=.035)
    legs(FR, HI, (.062, .046, .027, .024), (.105, .062, .028, .024), k=.024)
    for j in (FR, HI):
        sc.sym(sc.ball, j[2], .031, k=.02); sc.sym(sc.cone, j[3] + [.010, -.005, -.01], j[4] + [.012, -.018, -.002], .020, .021, k=.008); sc.sym(sc.cone, j[3] + [-.010, -.005, -.01], j[4] + [-.012, -.018, -.002], .020, .021, k=.008)
    sc.ball(hp(0, .02, .012), np.array((.062, .105, .068)) * G, k=.02, R=Rh); sc.cone(hp(0, .06, .005), hp(0, .275, -.006), .052 * G, .030 * G, k=.03); sc.cone(hp(0, .08, -.035), hp(0, .255, -.030), .035 * G, .020 * G, k=.02)
    sc.ball(hp(0, .295, .0), np.array((.027, .018, .020)) * G, k=.012, R=Rh); sc.sym(sc.ball, hp(.050, .085, .022), .017 * G, k=.012, op='cut'); sc.sym(sc.ball, hp(.038, .070, .046), np.array((.026, .034, .017)) * G, k=.02, R=Rh)
    a, b = hp(.050, -.045, .045), hp(.150, -.075, .120); sc.sym(sc.cone, a, lerp(a, b, .55), .017, .029, k=.012, squash=(1, 1.7)); sc.sym(sc.cone, lerp(a, b, .55), b, .029, .006, k=.01, squash=(1, 1.7))
    sc.sym(sc.cone, lerp(a, b, .2) + fy * .022, lerp(a, b, .88) + fy * .018, .016, .008, k=.008, op='cut'); EYE = (hp(.048, .080, .023), .0155 * G)
if KIND != 'fox':
    t = TAILS[0]; r0, r1 = S['tail_r']; m_ = len(t) - 1; sc.cone(SP[0] + [0, .02, 0], t[0], r0 * 1.5, r0 * 1.2, k=.03)
    bulge = {'wolf': lambda u: 1 + 1.0 * math.sin(math.pi * min(u * 1.05, 1)), 'tiger': lambda u: 1, 'deer': lambda u: 1 + .5 * math.sin(math.pi * u)}[KIND]
    for i in range(m_): sc.cone(t[i], t[i + 1], (r0 + (r1 - r0) * i / m_) * bulge(i / m_), (r0 + (r1 - r0) * (i + 1) / m_) * bulge((i + 1) / m_), k=.02)
# muscle and fur-clump breakup
amp = {'tiger': .006, 'wolf': .009, 'deer': .003, 'fox': .006}[KIND]
sc.displace(lambda p: -amp * up.fbm3(p * [16, 9, 16], 3, 5) * sm(.10, .35, p[:, 2]))
(v0, f0), (v1, f1) = sc.mesh([S['tris'], S['tris'] // 4])

# nine tails: separate lathed plumes, denser than the voxel grid would allow
plume = []
if KIND == 'fox':
    for ti, pts in enumerate(TAILS):
        P = np.array(pts); uu = np.linspace(0, 1, len(P)); from scipy.interpolate import CubicSpline
        cs = CubicSpline(uu, P); tt = np.linspace(0, 1, 26); c = cs(tt); d = cs(tt, 1); d /= np.linalg.norm(d, axis=1, keepdims=True); r = .014 + .100 * np.sin(np.pi * tt**.92) ** .9 * (1 - .25 * tt); r *= np.where(tt > .8, 1 - .9 * ((tt - .8) / .2)**1.6, 1); r[-1] = .002; ang = np.linspace(0, 2 * np.pi, 14, endpoint=False)
        s_ = np.cross(d, [0, 1, 0]); s_ /= np.linalg.norm(s_, axis=1, keepdims=True); b_ = np.cross(d, s_)
        w = 1 + .10 * np.sin(ang[None] * 3 + tt[:, None] * 9 + ti); vv = c[:, None] + (s_[:, None] * np.cos(ang)[None, :, None] + b_[:, None] * np.sin(ang)[None, :, None]) * (r[:, None] * w)[..., None]
        ff = [(i * 14 + j, i * 14 + (j + 1) % 14, (i + 1) * 14 + (j + 1) % 14, (i + 1) * 14 + j) for i in range(25) for j in range(14)]; plume.append((vv.reshape(-1, 3), np.array(ff), ti))

# ------------------------------------------------------------------ rig
B = [('root', None, (0, 0, 0), (0, 0, .1)), ('hips', 'root', SP[0], SP[0] + [0, .12, 0]), ('spine1', 'hips', SP[0], SP[1]), ('spine2', 'spine1', SP[1], SP[2]), ('chest', 'spine2', SP[2], SP[3]), ('neck1', 'chest', SP[3], SP[4]), ('neck2', 'neck1', SP[4], SP[5]), ('neck3', 'neck2', SP[5], SP[6]), ('head', 'neck3', SP[6], NOSE)]
jh = hp(0, .05, -.06); B.append(('jaw', 'head', jh, hp(0, .24, -.075)))
for s, sg in (('L', 1), ('R', -1)):
    m = np.array([sg, 1, 1])
    for nm, J_, par in (('f', FR, 'chest'), ('h', HI, 'hips')):
        for i, seg in enumerate(('upper', 'lower', 'meta', 'toe')): B.append((f'{nm}_{seg}.{s}', par if i == 0 else f"{nm}_{('upper', 'lower', 'meta', 'toe')[i - 1]}.{s}", J_[i] * m, J_[i + 1] * m))
for ti, t in enumerate(TAILS):
    for i in range(len(t) - 1): B.append((f'tail{ti}_{i}', 'hips' if i == 0 else f'tail{ti}_{i - 1}', t[i], t[i + 1]))
ad = bpy.data.armatures.new('Rig'); arm = bpy.data.objects.new(KIND.capitalize(), ad); bpy.context.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for n, p, a, b in B: e = ad.edit_bones.new(n); e.head, e.tail = a, b; e.parent = ad.edit_bones.get(p) if p else None
bpy.ops.object.mode_set(mode='OBJECT'); BN = [b[0] for b in B]; BA = np.array([b[2] for b in B], float); BB = np.array([b[3] for b in B], float)
RAD = {'hips': .16, 'spine1': .19, 'spine2': .20, 'chest': .22, 'neck1': .17, 'neck2': .15, 'neck3': .13, 'head': .12, 'jaw': .05}


def weights(v):
    """Radius-normalised capsule distance, sharpened, with limbs kept to their own side and tail kept off the legs."""
    D = np.full((len(v), len(BN)), 1e3); q = {'tiger': 1, 'wolf': .72, 'deer': .85, 'fox': .55}[KIND]
    for i, n in enumerate(BN):
        if n in ('root', 'hips'): continue
        a, b = BA[i], BB[i]; ab = b - a; t = np.clip((v - a) @ ab / (ab @ ab), 0, 1); d = np.linalg.norm(v - a - t[:, None] * ab, axis=1)
        r = RAD.get(n, .06) * q if n in RAD else {'upper': .11, 'lower': .06, 'meta': .05, 'toe': .055}.get(n.split('.')[0].split('_')[-1], .045) * q
        d = d / r
        if n.endswith('.L'): d = d + 30 * np.clip(-v[:, 0] - .0, 0, None) / q + (v[:, 0] < 0) * .5
        if n.endswith('.R'): d = d + 30 * np.clip(v[:, 0], 0, None) / q + (v[:, 0] > 0) * .5
        if n.startswith('tail'): d = d + 40 * np.clip(BA[BN.index('tail0_0')][1] - v[:, 1], 0, None)
        if n == 'jaw': d = d + 60 * np.clip((v - jh) @ up_ + .012 * G, 0, None) / G
        D[:, i] = d
    w = np.exp(-(D - D.min(1, keepdims=True)) * 4.2) * (D < 1e2)
    # hips joins spine1 around the pelvis
    y0 = SP[0][1]; h = sm(y0 - .10 * q, y0 + .06 * q, v[:, 1]); i1, ih = BN.index('spine1'), BN.index('hips'); w[:, ih] = w[:, i1] * h; w[:, i1] *= 1 - h
    return w / w.sum(1, keepdims=True)


# ------------------------------------------------------------------ paint
def coat(P, N, W):
    x, y, z = P[..., 0], P[..., 1], P[..., 2]; g = lambda *n: sum(W[..., BN.index(k)] for k in BN if any(k.startswith(m) for m in n)); one = np.ones_like(x)
    legsW = g('f_lower', 'f_meta', 'f_toe', 'h_lower', 'h_meta', 'h_toe'); headW = g('head', 'jaw'); q = (P - HEAD) @ Rh / G; hf, hu, hx = q[..., 1], q[..., 2], np.abs(q[..., 0])
    st = np.where((legsW > .5)[..., None], P * [260, 260, 42], P * [250, 40, 230]); fur = up.fbm3(st, 3, 3); big = up.fbm3(P * 7, 3, 21); ao = .5 + .5 * np.clip(N[..., 2] * .5 + .62, 0, 1); nose = np.exp(-((hx / .030)**2 + ((hf - .305) / .026)**2 + ((hu - .008) / .022)**2)**2) * headW
    mouth = np.exp(-((hu + .050 - .10 * np.clip(.31 - hf, 0, 1)) / .006)**2) * (hf > .16) * headW; eyeR = np.linalg.norm(np.stack([hx - EYE[0][0] / G, hf - ((EYE[0] - HEAD) @ fy) / G, hu - ((EYE[0] - HEAD) @ up_) / G], -1), axis=-1)
    mix = lambda a, b, t: a * (1 - t[..., None]) + np.array(b, float) * t[..., None]; earI = sm(.05, .09, hu) * (hf < .03) * (N @ fy > .25) * (hx > .04)
    L = one * .9
    if KIND == 'tiger':
        c = one[..., None] * [232, 229, 222.]; c = mix(c, [246, 245, 242], sm(.72, .52, z) * (1 - legsW)); c = mix(c, [214, 206, 192], np.clip(sm(.9, 1.05, z) * .6 + big * .2, 0, 1) * (1 - headW))
        w1 = up.fbm3(P * [3.2, 2.4, 3.2], 3, 31); w2 = up.fbm3(P * [9, 7, 9], 3, 35)
        ph = y * 52 + w1 * 8 + w2 * 2.2 + np.abs(x) * 9 + (z - .8) * 7 * np.sign(y + .1); wd = .25 + .34 * up.fbm3(P * [6, 6, 5], 2, 41) + .10 * sm(.86, 1.0, z) - .20 * sm(.80, .60, z)
        body = sm(1 - wd - .10, 1 - wd + .10, np.sin(ph) * .5 + .5) * sm(-.30, .02, up.fbm3(P * [5, 9, 8], 2, 44) + .20 - .8 * sm(.74, .58, z)); lp = sm(.74, .90, np.sin(z * 66 + w1 * 6 + w2 * 2) * .5 + .5) * sm(.10, .20, z) * sm(-.35, .2, up.fbm3(P * 8, 2, 47) + (np.abs(x) - .13) * 6)
        tw = g('tail0'); tl = np.sin(y * 34 + w2) * .5 + .5; tp = np.maximum(sm(.45, .62, tl), sm(1.62, 1.68, y))
        r_ = np.hypot(hx * 1.15, hf - .13); hs = sm(.55, .72, np.sin((r_ * 92 + w2 * 1.8) * np.where(hu > .06, 1, .85)) * .5 + .5) * sm(.05, .085, np.maximum(hu, hx * .9)) * sm(.17, .11, hf); hs = np.maximum(hs, sm(.012, .006, np.abs(hx - .012 - .25 * np.clip(hu - .08, 0, 1))) * sm(.07, .09, hu) * (hf < .10) * .9)
        ck = sm(.55, .7, np.sin(hf * 95 + hu * 30 + w2 * 2) * .5 + .5) * sm(.075, .10, hx) * (hu < .05) * sm(.13, .08, hf); hs = np.maximum(hs, ck)
        s_ = body * (1 - legsW) * (1 - headW) * (1 - tw) + lp * legsW + tp * tw + hs * headW; s_ = np.clip(s_ + fur * .22 * (s_ * (1 - s_) * 4), 0, 1); c = mix(c, [30, 25, 24], s_ * .95)
        c = mix(c, [205, 150, 140], np.clip(nose * 1.2, 0, 1)); c = mix(c, [70, 45, 42], mouth * .8); c = mix(c, [35, 28, 26], sm(.032, .022, eyeR)); c = mix(c, [225, 190, 180], earI * .6); c = mix(c, [35, 30, 30], sm(.07, .10, hu) * (hx > .05) * (N @ fy < -.1) * (np.abs(hu - .125) > .016) * (hf < 0))
        L = np.where(headW > .5, .35 + .9 * sm(.10, -.02, hf) * sm(.05, .11, hx), 1.0) * (1 - .55 * legsW) + .5 * sm(.70, .55, z) * (1 - legsW)
    elif KIND == 'wolf':
        t = sm(.48, .90, z + big * .10 - np.abs(x) * .25); c = mix(one[..., None] * [92, 88, 86.], [34, 34, 38], t); saddle = sm(.78, .9, z + big * .12) * (1 - headW); c = mix(c, [17, 17, 20], saddle * .8)
        c = mix(c, [58, 56, 56], legsW * .7); c = mix(c, [122, 116, 110], sm(.02, -.05, hu) * headW * .55); c = mix(c, [24, 24, 28], sm(.025, .06, hu) * headW * .7); c = mix(c, [12, 12, 13], np.clip(nose * 1.3 + mouth, 0, 1)); c = mix(c, [10, 10, 11], sm(.030, .018, eyeR)); c = mix(c, [70, 62, 60], earI * .6)
        L = np.where(headW > .5, .3 + .7 * sm(.08, -.04, hf), 1.35) * (1 - .7 * legsW)
    elif KIND == 'fox':
        c = mix(one[..., None] * [240, 236, 234.], [222, 210, 212], np.clip(big * .6 + .3, 0, 1)); c = mix(c, [226, 150, 158], sm(.13, .05, z) * .55 * legsW); c = mix(c, [150, 70, 76], np.clip(nose * 1.3, 0, 1)); c = mix(c, [150, 84, 90], mouth * .8); c = mix(c, [190, 62, 74], sm(.034, .020, eyeR) * .9); c = mix(c, [236, 150, 158], earI * .75)
        c = mix(c, [214, 74, 88], sm(.012, .006, np.hypot(hx * 1.1, (hf - .085) * .8)) * (hu > .06) * .9); c = mix(c, [224, 120, 130], sm(.19, .23, hu) * headW * .8); L = np.where(headW > .5, .3 + .7 * sm(.08, -.04, hf), 1.1) * (1 - .7 * legsW)
    else:
        c = mix(one[..., None] * [146, 98, 58.], [112, 70, 40], sm(.98, 1.14, z + big * .1) * (1 - headW)); c = mix(c, [226, 212, 190], sm(.88, .80, z + np.abs(x) * .55) * (1 - sm(.0, .35, legsW + g('f_upper', 'h_upper'))) * (1 - headW)); c = mix(c, [128, 88, 56], legsW * .8); c = mix(c, [226, 214, 196], sm(.46, .56, y) * (np.abs(x) < .07) * (z > .8))
        sp = up.noise3(P * [26, 26, 26], 9); c = mix(c, [225, 205, 175], sm(.52, .66, sp) * sm(.92, 1.0, z) * (1 - headW) * (y > -.32) * .75); c = mix(c, [205, 180, 150], sm(-.01, -.05, hu) * headW * .8); c = mix(c, [28, 22, 20], np.clip(nose * 1.4 + mouth * .6, 0, 1)); c = mix(c, [40, 28, 20], sm(.032, .020, eyeR)); c = mix(c, [214, 190, 170], earI * .6)
        c = mix(c, [26, 22, 20], sm(.055, .040, z)); L = np.where(headW > .5, .25, .55) * (1 - .6 * legsW)
    c = c * (1 + .16 * fur + .05 * big)[..., None] * ao[..., None]; L = np.clip(L * (1 - np.clip(nose * 2, 0, 1)) * sm(.022, .034, eyeR) * (1 - .8 * mouth), 0, 1.6) * (1 - .7 * sm(.06, .03, z))
    return c, L, fur


def vnormals(v, f):
    t = f if f.shape[1] == 3 else np.concatenate([f[:, :3], f[:, [0, 2, 3]]]); n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); o = np.zeros_like(v, 'f8')
    for k in range(3): np.add.at(o, t[:, k], n)
    return o / (np.linalg.norm(o, axis=1, keepdims=True) + 1e-12)


def unwrap(name, v, f):
    o = bl.mesh(name, v, f); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT'); return o


def bind(o, w):
    o.parent = arm; o.modifiers.new('a', 'ARMATURE').object = arm; idx = np.argsort(-w, 1)[:, :4]; top = np.take_along_axis(w, idx, 1); top /= top.sum(1, keepdims=True)
    for b in np.unique(idx[top > .01]):
        g = o.vertex_groups.new(name=BN[b])
        for c in range(4):
            for i in np.where((idx[:, c] == b) & (top[:, c] > .01))[0]: g.add([int(i)], float(top[i, c]), 'REPLACE')


SZ = 1024 if KIND != 'tiger' else 2048; objs = []; mat = None
for li, (v, f) in enumerate(((v0, f0), (v1, f1))):
    o = unwrap(f'Body_LOD{li}', v, f); me = o.data; vv = np.array([p.co for p in me.vertices]); w = weights(vv); nn = vnormals(vv, np.array([p.vertices for p in me.polygons]))
    uv = np.zeros(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); lv = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', lv); uv = uv.reshape(-1, 3, 2); lv = lv.reshape(-1, 3)
    sz = SZ if li == 0 else 512; A = np.concatenate([vv, nn, w], 1); img, _ = up.bake(uv, A[lv], sz); c, L, fur = coat(img[..., :3], img[..., 3:6], img[..., 6:]); p = f'{WORK}/{KIND}_{li}.jpg'; Image.fromarray(np.clip(c, 0, 255).astype('u1')).save(p, quality=90)
    nrm = None
    if li == 0: nrm = f'{WORK}/{KIND}_n.jpg'; Image.fromarray(up.normal_from_height(fur, 1.1)).save(nrm, quality=88)
    _, Lv, _ = coat(vv, nn, w); col = np.stack([np.clip(Lv / 1.6, 0, 1), np.zeros(len(vv)), np.zeros(len(vv)), np.ones(len(vv))], 1); ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', col.astype('f4').ravel())
    me.materials.append(bl.material(f'fur{li}', img=p, normal=nrm, rough=.82)); bind(o, w); objs.append(o)
if plume:
    vs, fs_, uvs, ws, n = [], [], [], [], 0
    for v, f, ti in plume:
        vs.append(v); fs_.append(f + n); n += len(v)
        k = len(TAILS[ti]) - 1; t = np.repeat(np.linspace(0, 1, 26), 14); c = np.clip(t * k, 0, k - 1e-4) - .5; i = np.floor(c).astype(int); fr = c - i; w = np.zeros((len(v), len(BN)))
        for d, ww in ((0, 1 - fr), (1, fr)): w[np.arange(len(v)), [BN.index(f'tail{ti}_{q}') for q in np.clip(i + d, 0, k - 1)]] += ww
        ws.append(w)
        for i in range(25):
            for j in range(14): uvs += [(j / 14, i / 25), ((j + 1) / 14, i / 25), ((j + 1) / 14, (i + 1) / 25), (j / 14, (i + 1) / 25)]
    yy, xx = np.mgrid[0:512, 0:512]; T = 1 - yy / 511.; st = up.fbm3(np.stack([np.sin(xx / 512 * 2 * np.pi) * 14, np.cos(xx / 512 * 2 * np.pi) * 14, T * 7], -1), 4, 8); k = sm(.60, .88, T + st * .10)[..., None]
    img = (np.array([240, 235, 234.]) * (1 - k) + np.array([222, 96, 118.]) * k) * (1 + .20 * st)[..., None]; Image.fromarray(np.clip(img, 0, 255).astype('u1')).save(f'{WORK}/tail.jpg', quality=90)
    v = np.concatenate(vs); o = bl.mesh('Tails', v, np.concatenate(fs_), uvs, bl.material('furTail', img=f'{WORK}/tail.jpg', rough=.85)); col = np.tile([1., 0, 0, 1], (len(v), 1)); ca = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', col.astype('f4').ravel()); bind(o, np.concatenate(ws)); objs.append(o)


def lathe_obj(name, prof, c, axis, mat, bone, seg=16):
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False); q = np.array(Vector((0, 0, 1)).rotation_difference(Vector(axis)).to_matrix()); v = np.array([(r * math.cos(t), r * math.sin(t), z) for r, z in prof for t in a]) @ q.T + c; n = len(prof)
    f = np.array([(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(n - 1) for j in range(seg)]); return v, f


# eyes: iris painted along the pole so the pupil faces outward
IR = {'tiger': (120, 176, 214), 'wolf': (214, 160, 40), 'deer': (46, 28, 18), 'fox': (206, 64, 72)}[KIND]; ey = np.zeros((128, 128, 3)); yy = np.mgrid[0:128, 0:128][0] / 127.; ey[:] = np.array(IR) * (1 - .55 * sm(.18, .33, yy))[..., None]; ey[yy < (.15 if KIND != 'deer' else .26)] = 5; ey[yy > .36] = [14, 11, 11]; Image.fromarray(ey.astype('u1')).save(f'{WORK}/eye.png')
em = bl.material('beastEye', img=f'{WORK}/eye.png', rough=.08); V_, F_, U_, n = [], [], [], 0
for sg in (1, -1):
    r = EYE[1]; c = EYE[0] * [sg, 1, 1]; ax = np.array([.72 * sg, 0, 0]) + fy * .70 + up_ * .10; prof = [(r * math.sin(t), r * math.cos(t)) for t in np.linspace(1e-3, math.pi * .75, 11)]; v, f = lathe_obj('e', prof, c, ax / np.linalg.norm(ax), em, 'head'); V_.append(v); F_.append(f + n); n += len(v)
    U_ += [uv for i in range(10) for j in range(16) for uv in ((j / 16, 1 - i / 10), ((j + 1) / 16, 1 - i / 10), ((j + 1) / 16, 1 - (i + 1) / 10), (j / 16, 1 - (i + 1) / 10))]
o = bl.mesh('Eyes', np.concatenate(V_), np.concatenate(F_), U_, em); w = np.zeros((n, len(BN))); w[:, BN.index('head')] = 1; bind(o, w); objs.append(o)
if KIND == 'deer':
    hc = Sculpt((-.40, -.85, 1.45), (.40, -.35, 2.15), .0058); b0 = hp(.030, -.030, .055)
    for a, b, ra, rb in (((0, 0, 0), (.09, .05, .16), .015, .013), ((.09, .05, .16), (.19, .05, .32), .013, .011), ((.19, .05, .32), (.20, -.04, .50), .011, .004), ((.03, .01, .05), (.05, -.12, .12), .011, .003), ((.10, .05, .18), (.13, -.09, .27), .010, .003), ((.19, .05, .32), (.29, .04, .43), .009, .003)): hc.sym(hc.cone, b0 + a, b0 + b, ra, rb, k=.012)
    sv = []
    for sg in (1, -1):
        d = hc.d if sg > 0 else hc.d; h2 = Sculpt.__new__(Sculpt); h2.__dict__ = dict(hc.__dict__); mid = hc.n[0] // 2; h2.d = d.copy(); (h2.d.__setitem__(slice(0, mid), 1.) if sg > 0 else h2.d.__setitem__(slice(mid, None), 1.)); sv.append(h2.mesh([900])[0])
    v = np.concatenate([sv[0][0], sv[1][0]]); f = np.concatenate([sv[0][1], sv[1][1] + len(sv[0][0])]); o = bl.mesh('Antlers', v, f, None, bl.material('antler', (.30, .20, .12), .6)); w = np.zeros((len(v), len(BN))); w[:, BN.index('head')] = 1; bind(o, w); objs.append(o)
print(KIND, 'tris', [len(o.data.polygons) for o in objs], 'bones', len(BN))
ctr = (0, (SP[0][1] + NOSE[1]) / 2 + .1, SP[2][2] * .72); far = {'tiger': 5.4, 'wolf': 3.9, 'deer': 5.2, 'fox': 4.0}[KIND]
if MODE == 'rest':
    objs[1].hide_render = True
    bl.render(f'{WORK}/rest.png', [(90, 5), (35, 10), (18, 4, 1.7 * G + .3, tuple(HEAD + fy * .1)), (200, 18)], target=ctr, dist=far, size=(560, 480), samples=14); sys.exit()

# ------------------------------------------------------------------ clips
src = Src(f"{SRCD}/{S['src']}.glb"); C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]]); B2G = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]])
MAP = {'hips': 'Back', 'spine1': 'Back', 'spine2': 'Torso', 'chest': 'Torso2', 'neck1': 'Torso3', 'neck2': 'Neck1', 'neck3': 'Neck2', 'head': 'Head'}
for s in 'LR': MAP.update({f'f_upper.{s}': f'FrontUpperLeg.{s}', f'f_lower.{s}': f'FrontLowerLeg.{s}', f'f_meta.{s}': f'IKFrontLeg.{s}', f'f_toe.{s}': f'FF.{s}', f'h_upper.{s}': f'BackLeg.{s}', f'h_lower.{s}': f'BackUpperLeg.{s}', f'h_meta.{s}': f'BackLowerLeg.{s}', f'h_toe.{s}': f'FFB.{s}'})
ntS = max(int(j[4:]) for j in src.joints if j.startswith('Tail'))
if KIND != 'fox':
    for i in range(len(TAILS[0]) - 1): MAP[f'tail0_{i}'] = f'Tail{1 + round(i * (ntS - 1) / max(len(TAILS[0]) - 2, 1))}'
bindR = {j: B2G @ ortho(src.bind[j]) for j in src.joints}; order = anim.hierarchy(arm); restM = {b.name: np.array(b.matrix_local.to_3x3()) for b in ad.bones}; keyb = [b for b in order if b != 'root' and not (KIND == 'fox' and b.startswith('tail'))]
idle = src.sample(src.tracks('Idle'), 0); srcH = idle['Back'][1][1] - .0; SCL = SP[0][2] / srcH; hip0 = Vector(SP[0]); tb = {j: ortho(np.eye(3) @ idle[j][0] @ bindR[j].T) for j in src.joints}
clips = {}


def rescale(R, k):
    q = Matrix(R.tolist()).to_quaternion(); return np.array(Matrix().to_quaternion().slerp(q, k).to_matrix())


def make(name, clip, amp=1.0, jaw=None, headUp=0.0):
    tr = src.tracks(clip); dur = src.duration(clip); n = max(2, round(dur * 30)); act = anim.new_action(arm, name, n); feet = []
    for f in range(n + 1):
        P = src.sample(tr, dur * f / n); W = {}
        for b, j in MAP.items():
            D = P[j][0] @ bindR[j].T
            D = rescale(D @ tb[j].T, amp) if b.startswith('tail') or b in ('hips', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'neck3', 'head') else D
            if b in ('f_meta.L', 'f_meta.R'):
                s = b[-1]; a = P[f'IKFrontLeg.{s}'][1]; c = P[f'FF.{s}'][1]; D = P[j][0] @ bindR[j].T
            W[b] = C @ D @ C.T @ restM[b]
        if jaw: W['jaw'] = W['head'] @ restM['head'].T @ rot('X', jaw(f / n)) @ restM['jaw']
        h = C @ (P['Back'][1] - idle['Back'][1]) * SCL; anim.set_pose(arm, order, {k: Matrix(v.tolist()) for k, v in W.items()}, 'hips', (h[0], h[1], h[2])); anim.key(arm, keyb, f, 'hips')
        bpy.context.view_layer.update(); feet.append(min(arm.pose.bones[f'{q}_toe.{s}'].head.z - (FR if q == 'f' else HI)[3][2] for q in 'fh' for s in 'LR'))
    fix = float(np.percentile(feet, 25 if 'gallop' not in name else 10)); ax = np.array(ad.bones['hips'].matrix_local.to_3x3().inverted() @ Vector((0, 0, -fix)))
    for l in act.layers:
        for st in l.strips:
            for cb in st.channelbags:
                for fc in cb.fcurves:
                    if fc.data_path.endswith('["hips"].location'):
                        for k in fc.keyframe_points: k.co.y += ax[fc.array_index]
    clips[name] = (n, round(fix, 3))


pulse = lambda a, b, d: (lambda t: d * float(sm(a, a + .12, t) * (1 - sm(b, b + .15, t))))
make('idle', 'Idle'); make('walk', 'Walk'); make('gallop', 'Gallop'); make('eat', 'Eating'); make('death', 'Death'); make('hit', 'Idle_HitReact_Left')
if KIND == 'deer': make('attack', 'Attack_Headbutt'); make('idle2', 'Idle_2')
else: make('attack', 'Attack', jaw=pulse(.15, .5, 26)); make('roar', 'Idle_2', jaw=pulse(.2, .55, 30)); make('sneak', 'Idle_2_HeadLow')
print('clips', clips)
if MODE == 'anims':
    objs[1].hide_render = True; ims = []
    for n_, f_ in (('idle', 5), ('walk', 6), ('walk', 18), ('gallop', 3), ('gallop', 10), ('attack', 14), ('eat', 40), ('death', 29)):
        a = bpy.data.actions[n_]; arm.animation_data.action = a; arm.animation_data.action_slot = a.slots[0]; bpy.context.scene.frame_set(f_); bl.render(f'{WORK}/a.png', [(75, 6)], target=ctr, dist=far * 1.15, size=(420, 330), samples=6); ims.append(Image.open(f'{WORK}/a.png').copy())
    w = Image.new('RGB', (1680, 660)); [w.paste(im, (i % 4 * 420, i // 4 * 330)) for i, im in enumerate(ims)]; w.save(f'{WORK}/anims.png'); objs[1].hide_render = False
arm.animation_data.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
bl.export(OUT, [arm] + objs, anim=True); print('size', os.path.getsize(OUT))
