"""Playable characters: MakeHuman CC0 body + hair + outfit, restyled, re-rigged for a game skeleton with cloth/hair chains, CC0 clips retargeted.
usage: python human.py <cultivator|kitsune|scholar> <ara3d-data/assets> <adventurer.glb> <out.glb> <workdir> [preview]"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from scipy.spatial import cKDTree
import bl, mhpack, uvpaint as up, anim
from srcanim import Src

CHAR, DATA, SRC, OUT, WORK = sys.argv[1:6]
MODE = sys.argv[6] if len(sys.argv) > 6 else ''
PREVIEW = MODE == 'anims'
ROBED = CHAR != 'scholar'; FOX = CHAR == 'kitsune'
os.makedirs(WORK, exist_ok=True)
TEX = DATA + '/textures/'
sm = up.smooth

bl.reset()
h = mhpack.Human(DATA)
g_ = 'female' if FOX else 'male'
MACRO = {'cultivator': dict(asian=.8, cauc=.2, avg=.45, slim=.35, musc=.2, tall=.4, ideal=1), 'kitsune': dict(asian=.85, cauc=.15, avg=.35, slim=.6, musc=.05, tall=.1, ideal=.8), 'scholar': dict(asian=.8, cauc=.2, avg=.55, slim=.4, musc=.05, tall=.0, ideal=.45)}[CHAR]
for t, w in ((f'macrodetails/asian-{g_}-young', MACRO['asian']), (f'macrodetails/caucasian-{g_}-young', MACRO['cauc']), (f'macrodetails/universal-{g_}-young-averagemuscle-averageweight', MACRO['avg']),
             (f'macrodetails/universal-{g_}-young-averagemuscle-minweight', MACRO['slim']), (f'macrodetails/universal-{g_}-young-maxmuscle-averageweight', MACRO['musc']),
             (f'macrodetails/height/{g_}-young-averagemuscle-averageweight-maxheight', MACRO['tall']), (f'macrodetails/proportions/{g_}-young-averagemuscle-averageweight-idealproportions', MACRO['ideal'])):
    h.target(t, w)
FACE = {
    'cultivator': {'head/head-fat-decr': .55, 'head/head-scale-horiz-decr': .35, 'head/head-oval': .25, 'chin/chin-prominent-incr': .35, 'chin/chin-width-decr': .30, 'chin/chin-height-incr': .15, 'eyes/*-eye-corner2-up': .45, 'eyes/*-eye-scale-incr': .22,
                   'nose/nose-scale-horiz-decr': .55, 'nose/nose-greek-incr': .30, 'nose/nose-point-width-decr': .4, 'nose/nose-nostrils-width-decr': .4, 'mouth/mouth-scale-horiz-decr': .20, 'mouth/mouth-lowerlip-volume-decr': .35, 'mouth/mouth-upperlip-volume-decr': .2,
                   'cheek/*-cheek-inner-decr': .35, 'cheek/*-cheek-bones-incr': .35, 'eyebrows/eyebrows-angle-up': .55, 'eyebrows/eyebrows-trans-down': .30},
    'kitsune': {'head/head-oval': .45, 'head/head-fat-decr': .35, 'chin/chin-width-decr': .55, 'chin/chin-height-decr': .25, 'eyes/*-eye-scale-incr': .55, 'eyes/*-eye-height2-incr': .30, 'eyes/*-eye-corner2-up': .35, 'nose/nose-scale-horiz-decr': .60,
                'nose/nose-volume-decr': .40, 'nose/nose-point-up': .15, 'nose/nose-nostrils-width-decr': .5, 'mouth/mouth-scale-horiz-decr': .35, 'mouth/mouth-upperlip-volume-incr': .35, 'mouth/mouth-lowerlip-volume-incr': .30, 'mouth/mouth-cupidsbow-incr': .4, 'forehead/forehead-temple-decr': .2},
    'scholar': {'head/head-oval': .35, 'head/head-fat-decr': .2, 'chin/chin-width-decr': .1, 'eyes/*-eye-scale-incr': .15, 'nose/nose-scale-horiz-incr': .15, 'mouth/mouth-upperlip-volume-incr': .2, 'mouth/mouth-lowerlip-volume-incr': .3, 'eyebrows/eyebrows-trans-down': .1, 'neck/neck-scale-horiz-decr': .2}}[CHAR]
for t, w in FACE.items():
    for n_ in ([t.replace('*', q) for q in 'lr'] if '*' in t else [t]): h.target(n_, w)
floor = h.v[:13380, 1].min(); K = {'cultivator': 1.82, 'kitsune': 1.70, 'scholar': 1.72}[CHAR] / (h.v[:13380, 1].max() - floor)
yz = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1] - floor], 1) * K
V = yz(h.v)
J = lambda n: yz(h.joint(n)[None])[0]

# ------------------------------------------------------------------ skeleton
SIDE = {'clavicle': ('clavicle', 'upperarm01'), 'upperarm': ('upperarm01', 'lowerarm01'), 'forearm': ('lowerarm01', 'wrist'), 'hand': ('wrist', 'finger3-1'),
        'fingers1': ('finger3-1', 'finger3-2'), 'fingers2': ('finger3-2', 'finger3-3'), 'thumb1': ('finger1-1', 'finger1-2'), 'thumb2': ('finger1-2', 'finger1-3'),
        'thigh': ('upperleg01', 'lowerleg01'), 'shin': ('lowerleg01', 'foot'), 'foot': ('foot', 'toe2-1'), 'toe': ('toe2-1', 'toe2-2')}
PAR = {'clavicle': 'chest', 'upperarm': 'clavicle', 'forearm': 'upperarm', 'hand': 'forearm', 'fingers1': 'hand', 'fingers2': 'fingers1', 'thumb1': 'hand', 'thumb2': 'thumb1',
       'thigh': 'hips', 'shin': 'thigh', 'foot': 'shin', 'toe': 'foot'}
HD = lambda n: J(n + '____head'); TL = lambda n: J(n + '____tail')
bones = [('root', None, np.zeros(3), np.array([0, 0, .15])),
         ('hips', 'root', HD('spine05'), HD('spine04')), ('spine', 'hips', HD('spine04'), HD('spine02')), ('chest', 'spine', HD('spine02'), HD('neck01')),
         ('neck', 'chest', HD('neck01'), HD('head')), ('head', 'neck', HD('head'), TL('head'))]
for s in 'LR':
    for b, (a, c) in SIDE.items():
        bones.append((f'{b}.{s}', PAR[b] + ('' if PAR[b] in ('chest', 'hips') else f'.{s}'), HD(f'{a}.{s}'), HD(f'{c}.{s}')))

GROUP = [('spine05', 'hips'), ('spine04', 'spine'), ('spine03', 'spine'), ('spine02', 'chest'), ('spine01', 'chest'), ('pelvis', 'hips'), ('root', 'hips'), ('breast', 'chest'),
         ('neck', 'neck'), ('head', 'head'), ('clavicle', 'clavicle.'), ('shoulder01', 'upperarm.'), ('upperarm', 'upperarm.'), ('lowerarm', 'forearm.'), ('wrist', 'hand.'), ('metacarpal', 'hand.'),
         ('finger1-1', 'thumb1.'), ('finger1', 'thumb2.'), ('upperleg', 'thigh.'), ('lowerleg', 'shin.'), ('foot', 'foot.'), ('toe', 'toe.')]
mb = {b['name']: b for b in h.meta['bones']}


def game_bone(n):
    side = n[-1] if n[-2:] in ('.L', '.R') else ''
    if n.startswith('finger') and n[6] in '2345': return ('fingers1.' if n[8] == '1' else 'fingers2.') + side
    for k, g in GROUP:
        if n.startswith(k): return g + side if g.endswith('.') else g
    return game_bone(mb[n]['parent']) if mb[n]['parent'] else 'head'


NAMES = [b[0] for b in bones]
W0 = h.weights(); W = np.zeros((len(V), 200))
for i, b in enumerate(h.meta['bones']): W[:, NAMES.index(game_bone(b['name']))] += W0[:, i]


# ------------------------------------------------------------------ helpers on indexed meshes
def join(name, *ms):
    v, f, uv, w, n = [], [], [], [], 0
    for m in ms: v.append(m.v); f.append(m.f + n); uv.append(m.uv); w.append(m.w); n += len(m.v)
    return M(np.concatenate(v), np.concatenate(f), np.concatenate(uv), np.concatenate(w))


class M:
    def __init__(s, v, f, uv, w): s.v, s.f, s.uv, s.w = v, f, uv, w

    def keep(s, fm):
        f = s.f[fm]; uq, inv = np.unique(f, return_inverse=True)
        return M(s.v[uq], inv.reshape(f.shape), s.uv[fm], s.w[uq])

    def normals(s):
        t = np.concatenate([s.f[:, [0, 1, 2]], s.f[:, [0, 2, 3]]]); n = np.cross(s.v[t[:, 1]] - s.v[t[:, 0]], s.v[t[:, 2]] - s.v[t[:, 0]])
        o = np.zeros_like(s.v)
        for k in range(3): np.add.at(o, t[:, k], n)
        # weld duplicates by position so seams share a normal
        key = np.unique(np.round(s.v, 5), axis=0, return_inverse=True)[1].ravel(); g = np.zeros((key.max() + 1, 3)); np.add.at(g, key, o); o = g[key]
        return o / (np.linalg.norm(o, axis=1, keepdims=True) + 1e-12)

    def subdivide(s):
        """One Loop-ish quad split: midpoints + light smoothing, keeps UV corners."""
        f = s.f; e = np.stack([f, np.roll(f, -1, 1)], -1); es = np.sort(e.reshape(-1, 2), 1); uq, inv, cnt = np.unique(es, axis=0, return_inverse=True, return_counts=True)
        n = len(s.v); ne = len(uq); em = inv.reshape(f.shape) + n; fc = np.arange(len(f)) + n + ne
        fp = s.v[f].mean(1); fs = np.zeros((ne, 3)); np.add.at(fs, inv.ravel(), np.repeat(fp, 4, 0)); mid = s.v[uq].mean(1)
        ep = np.where((cnt == 2)[:, None], (mid * 2 + fs) / 4, mid)
        # Catmull-Clark vertex rule on interior verts
        val = np.zeros(n); np.add.at(val, uq.ravel(), 1); bnd = np.zeros(n, bool); bnd[uq[cnt == 1].ravel()] = True
        Rm = np.zeros((n, 3)); np.add.at(Rm, uq[:, 0], mid); np.add.at(Rm, uq[:, 1], mid); Rm /= val[:, None]
        Q = np.zeros((n, 3)); qn = np.zeros(n); np.add.at(Q, f.ravel(), np.repeat(fp, 4, 0)); np.add.at(qn, f.ravel(), 1); Q /= qn[:, None]
        nv = (Q + 2 * Rm + (val[:, None] - 3) * s.v) / val[:, None]; nv = np.where(bnd[:, None] | (val < 3)[:, None], s.v, nv)
        F = np.stack([np.stack([f[:, i], em[:, i], fc, em[:, (i - 1) % 4]], 1) for i in range(4)], 1).reshape(-1, 4)
        uc = s.uv.mean(1); um = (s.uv + np.roll(s.uv, -1, 1)) / 2
        U = np.stack([np.stack([s.uv[:, i], um[:, i], uc, um[:, (i - 1) % 4]], 1) for i in range(4)], 1).reshape(-1, 4, 2)
        return M(np.concatenate([nv, ep, fp]), F, U, np.concatenate([s.w, s.w[uq].mean(1), s.w[f].mean(1)]))


def tri_uv_attr(m, attr):
    t = np.array([[0, 1, 2], [0, 2, 3]]); return m.uv[:, t].reshape(-1, 3, 2), attr[m.f][:, t].reshape(-1, 3, attr.shape[1])


def proxy(name):
    _, a, p, r, w = h.proxy(name)
    uv = a['uvs'].reshape(-1, 2)[a['faceUVs']].reshape(-1, 4, 2)
    ww = (W[r] * w[..., None]).sum(1); ww = np.clip(ww, 0, None); ww /= ww.sum(1, keepdims=True) + 1e-9
    return M(yz(p), a['faceVerts'].reshape(-1, 4).astype(int), uv, ww), a


def save(name, rgb, q=92):
    p = f'{WORK}/{name}.jpg'; Image.fromarray(np.clip(rgb, 0, 255).astype('u1')).save(p, quality=q); return p


# ------------------------------------------------------------------ robe
hipz = HD('upperleg01.L')[2]; cx = 0.0; cy = float(HD('spine05')[1]); waist = HD('spine03')[2]
if ROBED:
    kim, ka = proxy('outfit_mindfront_kimono')
    uc = kim.uv.mean(1); u, v = uc[:, 0], 1 - uc[:, 1]
    strip = (v < .05) | ((u > .575) & (u < .625) & (v > .04) & (v < .99))
    sleeve = (v > .05) & (v < .375) & (u < .53) & ~strip
    waist = float(np.median(kim.v[kim.f[(v < .024)]][..., 2])) if (v < .024).any() else 1.08
    hipz = HD('upperleg01.L')[2]
    kim0 = kim.keep(~((v < .05)))           # drop the stock rope belt, a proper belt is built below
    u0 = kim0.uv.mean(1); v0_ = 1 - u0[:, 1]; sl0 = (v0_ < .375) & (u0[:, 0] < .53)
    sleeveV = np.zeros(len(kim0.v), bool); sleeveV[np.unique(kim0.f[sl0])] = True
    cx = 0.0; cy = float(V[13380:][:, 1].mean() * 0 + HD('spine05')[1])


    def shape_skirt(p, flare, hem, lift=0.0):
        """Hem to ankle height, A-line flare and soft pleats that open toward the hem."""
        p = p.copy(); z = p[:, 2]; low = (z < waist) & ~sleeveV_cur
        zmin = p[low, 2].min(); t = np.clip((waist - z) / (waist - zmin), 0, 1) * low
        ang = np.arctan2(p[:, 0] - cx, -(p[:, 1] - cy))
        nz = waist - t * (waist - hem - lift * np.cos(ang).clip(0)); p[:, 2] = np.where(low, nz, z)
        pl = .016 * np.sin(ang * 13 + 2.2 * np.sin(ang * 3)) + .010 * np.sin(ang * 29 + 1.3)
        r = 1 + flare * t**1.35
        d = np.stack([p[:, 0] - cx, p[:, 1] - cy], 1); l = np.linalg.norm(d, axis=1, keepdims=True) + 1e-6
        q = d * r[:, None] + d / l * (pl * (t**.8) * 1.6)[:, None]
        p[:, 0] = np.where(low, cx + q[:, 0], p[:, 0]); p[:, 1] = np.where(low, cy + q[:, 1], p[:, 1])
        return p


    kim0 = kim0.subdivide(); sleeveV = kim0.w[:, [NAMES.index(b) for b in ('upperarm.L', 'forearm.L', 'hand.L', 'upperarm.R', 'forearm.R', 'hand.R')]].sum(1) > .5
    sleeveV_cur = sleeveV
    robe = M(shape_skirt(kim0.v, .25, .075, .03), kim0.f, kim0.uv, kim0.w)
    # cinch at the belt, let the chest blouse over it
    z = robe.v[:, 2]; c = np.exp(-((z - waist) / .07)**2) * ~sleeveV
    robe.v[:, 0] = cx + (robe.v[:, 0] - cx) * (1 - .10 * c); robe.v[:, 1] = cy + (robe.v[:, 1] - cy) * (1 - .07 * c)

    if not FOX:
        for s in 'LR':
            a_, m_, b_ = HD(f'upperarm01.{s}'), HD(f'lowerarm01.{s}'), HD(f'wrist.{s}'); on_ = sleeveV & (robe.v[:, 0] * (1 if s == 'L' else -1) > 0); p = robe.v[on_]
            best = None
            for q0, q1, r0_, r1_ in ((a_, m_, .105, .078), (m_, b_, .078, .046)):
                d_ = q1 - q0; t_ = np.clip((p - q0) @ d_ / (d_ @ d_), 0, 1); c_ = q0 + t_[:, None] * d_; e_ = p - c_; l_ = np.linalg.norm(e_, axis=1); lim_ = r0_ + (r1_ - r0_) * t_
                cand = (l_, c_, e_, lim_)
                best = cand if best is None else tuple(np.where((cand[0] < best[0])[:, None] if x.ndim > 1 else cand[0] < best[0], x, y) for x, y in zip(cand, best))
            l_, c_, e_, lim_ = best; nl = np.where(l_ > lim_, lim_ + (l_ - lim_) * .10, l_); robe.v[on_] = c_ + e_ / (l_[:, None] + 1e-9) * nl[:, None]
    # outer layer: tails from the belt down (open front, slit back) + shoulder mantle
    nrm = robe.normals(); ang = np.arctan2(robe.v[:, 0] - cx, -(robe.v[:, 1] - cy)); fa = ang[robe.f]; fz = robe.v[robe.f][..., 2].mean(1)
    fam = np.abs(np.arctan2(np.sin(fa).mean(1), np.cos(fa).mean(1))); fs = sleeveV[robe.f].mean(1) > .3
    down = np.clip((waist - fz) / (waist - .08), 0, 1)
    tails = (fz < waist + .05) & ~fs & (fam > .78 + .25 * down) & (fam < math.pi - .05 - .30 * down)
    neckc = (HD('neck01') + HD('spine01')) / 2; rn = np.linalg.norm((robe.v - neckc) * [1, 1.15, .9], axis=1)
    mantle = (rn[robe.f].max(1) < .255) & (fz > waist + .25)
    lay = robe.keep(tails); on = lay.normals()
    tl = np.clip((waist - lay.v[:, 2]) / waist, 0, 1)


    def fair(m, it=14):
        """Relax open borders so face-stepped cuts become clean curves."""
        key = np.unique(np.round(m.v, 5), axis=0, return_inverse=True)[1].ravel(); n = key.max() + 1; p = np.zeros((n, 3)); p[key] = m.v
        e = np.sort(np.stack([key[m.f], np.roll(key[m.f], -1, 1)], -1).reshape(-1, 2), 1); uq, c = np.unique(e, axis=0, return_counts=True); b = uq[c == 1]
        deg = np.bincount(b.ravel(), minlength=n); mv = deg == 2; allE = uq
        for _ in range(it):
            s_ = np.zeros((n, 3)); np.add.at(s_, b[:, 0], p[b[:, 1]]); np.add.at(s_, b[:, 1], p[b[:, 0]]); p[mv] = p[mv] * .4 + s_[mv] / 2 * .6
        for _ in range(3):  # let the interior follow the moved border
            s_ = np.zeros((n, 3)); d_ = np.bincount(allE.ravel(), minlength=n); np.add.at(s_, allE[:, 0], p[allE[:, 1]]); np.add.at(s_, allE[:, 1], p[allE[:, 0]]); q = ~mv & (d_ > 0); p[q] = p[q] * .6 + (s_[q] / d_[q, None]) * .4
        m.v = p[key]


    fair(lay)
    dxy = lay.v[:, :2] - [cx, cy]; rr = np.linalg.norm(dxy, axis=1, keepdims=True); lay.v[:, :2] = [cx, cy] + dxy * (1.03 + .10 * tl)[:, None] + dxy / rr * (.012 + .012 * tl)[:, None]; lay.v[:, 2] -= .015 * tl
    man = robe.keep(mantle); mn = man.normals(); fair(man, 10); man.v = man.v + mn * .015
# ------------------------------------------------------------------ cloth textures painted from rest positions
SZ = 1024
fab = np.asarray(Image.open(TEX + 'outfit_mindfront_kimono_normal.jpg').convert('RGB').resize((SZ, SZ)), float)


PAL = dict(base=[236, 226, 226.], emb=[196, 40, 52], band=[176, 26, 38.], out=[186, 30, 42.], outEmb=[226, 178, 92], trim=[214, 170, 92], trim2=[176, 26, 38]) if FOX else dict(base=[226, 228, 233.], emb=[74, 90, 134], band=[34, 46, 86.], out=[24, 34, 68.], outEmb=[158, 172, 206], trim=[150, 160, 188], trim2=[158, 168, 192])


def blossoms(P, scale, seed, r0=.36):
    """Five-petal flowers scattered on a jittered lattice around the body (angle x height)."""
    a = np.arctan2(P[..., 0] - cx, -(P[..., 1] - cy)) * np.hypot(P[..., 0] - cx, P[..., 1] - cy).mean() * scale; b = P[..., 2] * scale; i, j = np.floor(a).astype(int), np.floor(b).astype(int); o = np.zeros_like(a); rg = np.random.default_rng(seed).random((64, 64, 4))
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            q = rg[(i + di) & 63, (j + dj) & 63]; dx = a - (i + di + .2 + .6 * q[..., 0]); dy = b - (j + dj + .2 + .6 * q[..., 1]); r = np.hypot(dx, dy); t = np.arctan2(dy, dx) + q[..., 2] * 6
            R_ = r0 * (.5 + .5 * q[..., 3]) * (.62 + .38 * np.abs(np.cos(t * 2.5))); o = np.maximum(o, sm(R_, R_ * .86, r) * (1 - .75 * sm(R_ * .32, R_ * .24, r)) * (q[..., 3] > .3))
    return o


def paint(m, kind):
    U, A = tri_uv_attr(m, np.concatenate([m.v, m.w[:, :1] * 0], 1)); img, mask = up.bake(U, A, SZ); P = img[..., :3]
    a = np.arctan2(P[..., 0] - cx, -(P[..., 1] - cy)); zz = P[..., 2]
    weave = up.noise3(P * [900, 900, 260], 3) * .03 + up.fbm3(P * 14, 4, 5) * .05
    q = P * 9; w1 = up.fbm3(q, 3, 11); sw = up.fbm3(q * 1.2 + np.stack([w1, -w1, w1], -1) * 2.6, 3, 17)
    scroll = np.clip(1 - np.abs(np.sin(sw * 17)) * 3.2, 0, 1)
    if kind == 'white':
        c = np.array(PAL['base']); base = c * (1 + weave)[..., None]
        hem = sm(.55, .12, zz) * (zz < .7); emb = np.maximum(blossoms(P, 9, 5) * (.35 + .65 * sm(.9, .3, zz)) * .85, 0) if FOX else np.maximum(scroll, blossoms(P, 10, 3) * .7) * hem * .8
        base = base * (1 - emb[..., None]) + np.array(PAL['emb']) * emb[..., None]
        band = sm(.128, .118, zz) * sm(.085, .093, zz); base = base * (1 - band[..., None]) + np.array(PAL['band']) * band[..., None]
        base *= (1 - .16 * sm(.5, .08, zz) * (zz < .6))[..., None]
    else:
        c = np.array(PAL['out']); base = c * (1 + weave * 2.2)[..., None]
        emb = np.maximum(scroll, blossoms(P, 8, 7) * .8) * (.15 + .85 * sm(.75, .15, zz)) * (.85 if kind == 'navy' else .5)
        base = base * (1 - emb[..., None] * .8) + np.array(PAL['outEmb']) * emb[..., None] * .8
    return base, P, scroll


if ROBED:
    white, Pw, _ = paint(robe, 'white')
    # collar band: the vertical strip island
    cu = slice(int(.578 * SZ), int(.622 * SZ)); white[:, cu] = np.array(PAL['band']) * (1 + .1 * up.noise3(np.stack([*np.meshgrid(np.arange(cu.stop - cu.start) / 3, np.arange(SZ) / 9), np.zeros((SZ, cu.stop - cu.start))], -1), 4))[..., None]
    edge = [int(.583 * SZ), int(.616 * SZ)]
    for e in edge: white[:, e:e + 3] = [176, 186, 208]
    navy, _, ns = paint(lay, 'navy'); mantleT, _, _ = paint(man, 'mantle')


    def border(m, tex, col, dist):
        """Silver trim along open mesh borders."""
        e = np.sort(np.stack([m.f, np.roll(m.f, -1, 1)], -1).reshape(-1, 2), 1); uq, c = np.unique(e, axis=0, return_counts=True)
        be = m.v[uq[c == 1]]; wk = np.round(m.v, 5); ek = [tuple(sorted((tuple(wk[a]), tuple(wk[b])))) for a, b in uq[c == 1]]; cn = {}
        for k_ in ek: cn[k_] = cn.get(k_, 0) + 1
        be = be[[cn[k_] == 1 for k_ in ek]]; bp = np.concatenate([be[:, 0] * (1 - f_) + be[:, 1] * f_ for f_ in np.linspace(0, 1, 9)]); U, A = tri_uv_attr(m, m.v); P, _ = up.bake(U, A, SZ)
        d, _ = cKDTree(bp).query(P.reshape(-1, 3)); d = d.reshape(SZ, SZ); w = (sm(dist, dist * .8, d) )[..., None]
        return tex * (1 - w) + np.array(col) * w


    navy = border(lay, navy, PAL['trim'], .011); mantleT = border(man, mantleT, PAL['trim2' if not FOX else 'trim'], .009); white = border(robe, white, PAL['trim2'], .022 if FOX else .008)
    fabn = save('robe_n', fab, 90)
    matR = bl.material('robe', img=save('robe', white), normal=fabn, rough=.78, double=True, nstrength=.8)
    matN = bl.material('coat', img=save('coat', navy), normal=fabn, rough=.62, double=True, nstrength=.8)
    matM = bl.material('mantle', img=save('mantle', mantleT), normal=fabn, rough=.55, double=True)
else:
    suit, sa = proxy('outfit_male_casualsuit03'); par = np.arange(len(suit.v))
    for _ in range(60):
        lo_ = par[suit.f].min(1); np.minimum.at(par, suit.f.ravel(), np.repeat(lo_, 4))
    top_z = np.full(len(suit.v), -1.); np.maximum.at(top_z, par, suit.v[:, 2]); isP = top_z[par] < waist + .12; pf = isP[suit.f].all(1); shirt, slacks = suit.keep(~pf), suit.keep(pf); shirt.v = shirt.v + shirt.normals() * .004
    U_, A_ = tri_uv_attr(shirt, shirt.v); P, _ = up.bake(U_, A_, SZ); x_, z_ = P[..., 0], P[..., 2]; fr_ = (P[..., 1] < cy + .01) & (np.abs(x_) < .135)
    w1 = up.fbm3(P * 11, 3, 11); w2 = up.fbm3(P * 11 + 9.3, 3, 12); swirl = up.fbm3(P * 16 + np.stack([w1, w2, -w1], -1) * 2.2, 3, 17); ln_ = np.clip(1 - np.abs(np.sin(swirl * 13)) * 4.5, 0, 1); fl = blossoms(P, 15, 4)
    mix = lambda a, b, t: a * (1 - t[..., None]) + np.array(b, float) * t[..., None]
    c = np.ones((SZ, SZ, 3)) * [22, 25, 48]; leaf = sm(.02, .10, np.sin(swirl * 13)) * sm(.02, .12, w2 + .06); c = mix(c, [104, 46, 36], leaf * .9); c = mix(c, [196, 158, 116], ln_ * leaf * .8); c = mix(c, [128, 58, 42], fl); c = mix(c, [222, 194, 152], np.clip(fl * 4 * (1 - fl), 0, 1) * .9)
    u_, v_ = (x_ * .55 + z_) * 28, (x_ - z_ * .42) * 74; pr = np.sin(2 * np.pi * (v_ + .32 * np.sin(2 * np.pi * u_ * .5)) * .5); lane = np.abs((u_ * .5) % 1 - .5) * 2; knife = sm(.25, .55, pr) * sm(.96, .80, lane); par_ = mix(np.ones((SZ, SZ, 3)) * [50, 24, 26], [226, 198, 158], knife); par_ = mix(par_, [120, 62, 40], sm(.86, .94, lane)); par_ = mix(par_, [70, 34, 30], sm(.72, .9, pr) * knife)
    edge_ = sm(.074, .078, np.abs(x_)); c = np.where(fr_[..., None], mix(par_, [92, 36, 34], edge_), c); mot = np.clip(ln_ + fl, 0, 1) * edge_ * fr_; c = mix(c, [208, 168, 124], mot * .8); c = np.where((fr_ & (np.abs(x_) > .122))[..., None], [58, 28, 30], c); c[(np.abs(x_) < .0025) & fr_] = [30, 16, 18]
    c = c * (1 + .06 * up.noise3(P * [700, 700, 700], 2))[..., None]
    nm_ = TEX + 'outfit_male_casualsuit03_normal.jpg'; matR = bl.material('batik', img=save('batik', c), rough=.68, double=True); matN = bl.material('slacks', (.72, .70, .66), .82, double=True)

# ------------------------------------------------------------------ body: only what shows
bf = h.a['faceVerts'].reshape(-1, 4).astype(int); buv = h.a['uvs'].reshape(-1, 2)[h.a['faceUVs']].reshape(-1, 4, 2)
dom = W.argmax(1); keepB = {'head', 'neck', 'hand.L', 'hand.R', 'fingers1.L', 'fingers1.R', 'fingers2.L', 'fingers2.R', 'thumb1.L', 'thumb1.R', 'thumb2.L', 'thumb2.R'}
kv = np.array([NAMES[d] in keepB for d in dom]); kv |= (V[:, 2] > HD('spine01')[2] - .14) & (np.abs(V[:, 0]) < .17)
for s in 'LR':
    wr = HD(f'wrist.{s}'); kv |= np.linalg.norm(V - wr, axis=1) < .10
body = M(V, bf, buv, W[:, :]).keep(kv[bf].all(1))
# inner garment: torso shell with a crossed navy collar, cut to a V by alpha
tb = np.isin(dom, [NAMES.index(b) for b in ('hips', 'spine', 'chest', 'neck', 'clavicle.L', 'clavicle.R', 'upperarm.L', 'upperarm.R')]) & (np.abs(V[:, 0]) < .20) & (V[:, 2] > waist - .05)
inner = M(V, bf, buv, W).keep(tb[bf].all(1)); inner.v = inner.v + inner.normals() * .006
U_, A_ = tri_uv_attr(inner, inner.v); Pi, _ = up.bake(U_, A_, 512); vz = HD('spine01')[2] - .015; lim = vz + np.abs(Pi[..., 0]) * 1.55; bk = Pi[..., 1] > cy + .02
lim = np.where(bk, HD('neck01')[2] + .035, lim); lim = np.full_like(lim, HD('neck02')[2] + .006) if FOX else lim; dv = lim - Pi[..., 2]; it_ = np.ones((512, 512, 3)) * ([222, 214, 214] if FOX else [205, 209, 218]); it_ *= (1 + .05 * up.fbm3(Pi * 60, 3, 9))[..., None]
it_[dv < .075] = [34, 24, 28] if FOX else [28, 40, 78]; it_[(dv < .012) | ((dv > .068) & (dv < .078))] = [184, 36, 48] if FOX else [170, 178, 200]; it_[(np.abs(Pi[..., 0] + (Pi[..., 2] - vz) * .55) < .003) & (dv > .06)] = [120, 128, 150]
Image.fromarray(np.concatenate([np.clip(it_, 0, 255), (dv > 0)[..., None] * 255.], -1).astype('u1')).save(f'{WORK}/inner.png'); matI = bl.material('inner', img=f'{WORK}/inner.png', alpha='MASK', rough=.7, double=True)
skin = np.asarray(Image.open(TEX + 'skin_young_asian_male.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS), float)
if FOX: skin = np.asarray(Image.open(TEX + 'skin_young_asian_female.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS), float)
skin = skin * {'cultivator': [1.02, 1.0, .985], 'kitsune': [1.03, 1.01, 1.0], 'scholar': [.90, .82, .75]}[CHAR]
if FOX:
    full = M(V, bf, buv, W); U_, A_ = tri_uv_attr(full, V); Ps, _ = up.bake(U_, A_, 1024); hx_ = np.abs(Ps[..., 0]); front = Ps[..., 1] < HD('head')[1]
    ec = HD('eye.L'); de = np.hypot((hx_ - ec[0] * 1.10) / 1.25, Ps[..., 2] - ec[2] - .004); lid = np.exp(-(de / .015)**2) * front; mc = (HD('oris05') + HD('oris01')) / 2
    lip = np.exp(-((hx_ / .021)**2 + ((Ps[..., 2] - mc[2]) / .0085)**2)**2) * front; blush = np.exp(-(((hx_ - .040) / .022)**2 + ((Ps[..., 2] - ec[2] + .034) / .018)**2)) * front
    for k_, c_, a_ in ((lid, [186, 84, 92], .55), (lip, [198, 62, 80], .60), (blush, [232, 140, 140], .35)): skin = skin * (1 - k_[..., None] * a_) + np.array(c_) * k_[..., None] * a_
matS = bl.material('skin', img=save('skin', skin, 90), rough=.46)
eyes, _ = proxy('eyes_high-poly'); brow, _ = proxy('eyebrows_eyebrow001'); lash, _ = proxy('eyelashes_eyelashes01'); hair, _ = proxy('hair_long01'); shoe, _ = proxy('shoes_shoes06' if ROBED else 'shoes_shoes05')

# ------------------------------------------------------------------ hair: dark strands, topknot, pin
TONE = {'cultivator': (np.array([.42, .41, .46]), [4, 4, 7]), 'kitsune': (np.array([.62, .50, .47]), [12, 8, 8]), 'scholar': (np.array([.50, .48, .48]), [6, 5, 6])}[CHAR]


def hair_tex(name, out, gain=1.0):
    ha = np.asarray(Image.open(f'{TEX}{name}').convert('RGBA').resize((1024, 1024), Image.LANCZOS), float); lum = ha[..., :3].mean(-1, keepdims=True) * gain; c_ = np.clip(lum * TONE[0] + TONE[1], 0, 255); c_[ha[..., 3] < 8] = np.array(TONE[1]) * 2
    Image.fromarray(np.concatenate([c_, np.clip((ha[..., 3:] - 40) * 1.4, 0, 255)], -1).astype('u1')).save(f'{WORK}/{out}.png'); return bl.material(out, img=f'{WORK}/{out}.png', alpha='MASK', rough=.40, double=True)


hd = HD('head'); nape = hd[2] - .02
if ROBED:
    matH = hair_tex('hair_long01.png', 'hair'); hair.v = hair.v.copy(); ey_ = HD('eye.L'); ear = hd[1] + .012
    if not FOX:
        fv_ = hair.v[hair.f]; hair = hair.keep(~((fv_[..., 1].mean(1) < ear + .004) & (fv_[..., 2].mean(1) < ey_[2] + .028)))
        cap, _ = proxy('hair_ponytail01'); fc_ = cap.v[cap.f].mean(1); cap = cap.keep((fc_[:, 2] > nape) & (np.hypot(fc_[:, 0], fc_[:, 1] - hd[1]) < .118) & (fc_[:, 1] < hd[1] + .085)); cn_ = np.array([0, hd[1], ey_[2] + .02]); cap.v = cn_ + (cap.v - cn_) * 1.012; matC = hair_tex('hair_ponytail01.png', 'hairCap', 1.0)
        top_ = hair.v[:, 2] > ey_[2] + .02; hair.v[top_] = cn_ + (hair.v[top_] - cn_) * [.94, .97, .955]
    back = hair.v[:, 1] > hd[1] - .02; lowh = np.clip((nape - hair.v[:, 2]) / .75, 0, 1)
    hair.v[:, 0] *= 1 - .38 * lowh * back; hair.v[:, 1] += .035 * lowh * back; hair.v[:, 2] -= (.10 if not FOX else .22) * lowh * back
else:
    hair, _ = proxy('hair_culturalibre_hair_05'); c0_ = HD('eye.L') * [0, 1, 1] + [0, .08, .03]; hair.v = c0_ + (hair.v - c0_) * [.97, .97, .98]; back = np.ones(len(hair.v), bool)
    Image.open(TEX + 'hair_culturalibre_hair_05.jpg').convert('RGBA').save(f'{WORK}/curl.png'); ha = np.asarray(Image.open(f'{WORK}/curl.png').resize((512, 512)), float); matH = bl.material('hair', img=save('curl', ha[..., :3].mean(-1, keepdims=True) * TONE[0] * .8 + TONE[1]), rough=.82, double=True)
crown = V[13380 - 1] * 0 + np.array([0, hd[1] + .035, V[:13380, 2].max() + .002])


def lathe(prof, n=20, c=(0, 0, 0), axis=None):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); r = np.array([p[0] for p in prof]); zc = np.array([p[1] for p in prof])
    v = np.stack([np.outer(r, np.cos(a)), np.outer(r, np.sin(a)), np.repeat(zc[:, None], n, 1)], -1).reshape(-1, 3)
    k = len(prof); f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(k - 1) for j in range(n)]
    uv = [[(j / n, i / (k - 1)), ((j + 1) / n, i / (k - 1)), ((j + 1) / n, (i + 1) / (k - 1)), (j / n, (i + 1) / (k - 1))] for i in range(k - 1) for j in range(n)]
    v = v if axis is None else v @ np.array(axis).T
    return v + c, np.array(f), np.array(uv, float)


def rigid(v, f, uv, bone):
    w = np.zeros((len(v), 200)); w[:, NAMES.index(bone)] = 1; return M(v, f, uv, w)


tilt = np.array(Matrix.Rotation(-.55, 3, 'X'))
kv_, kf, ku = lathe([(0.001, .074), (.016, .073), (.029, .064), (.034, .05), (.031, .034), (.023, .021), (.021, .012), (.028, .0), (.05, -.012)], 28, (0, 0, 0))
tw = np.arctan2(kv_[:, 1], kv_[:, 0]); kv_[:, :2] *= (1 + .07 * np.sin(tw * 9 + kv_[:, 2] * 90))[:, None]
kv_ = kv_ @ tilt.T + crown + [0, .018, -.006]
ku2 = ku * [.10, .28] + [.14, .42]                                             # sample a dense strand area of the hair sheet
knot = rigid(kv_, kf, ku2, 'head')
matG = bl.material('silver', (.72, .74, .80), .28, 1.0)
rv, rf, ru = lathe([(.0235, .010), (.029, .013), (.031, .020), (.029, .027), (.0235, .030)], 24); ring = rigid(rv @ tilt.T + crown + [0, .018, -.006], rf, ru, 'head')
pv, pf, pu = lathe([(.0005, -.085), (.003, -.07), (.003, .06), (.0065, .068), (.008, .078), (.0005, .092)], 8, (0, 0, 0), np.array(Matrix.Rotation(math.pi / 2, 3, 'Y')))
pin = rigid(pv @ tilt.T + crown + tilt @ np.array([0, 0, .021]) + [0, .018, -.006], pf, pu, 'head')

# ------------------------------------------------------------------ belt with buckle + jade pendant, boots
if ROBED:
    bz = np.linspace(waist - .055, waist + .06, 6); N = 40; ba = np.linspace(-np.pi, np.pi, N, endpoint=False)
    sleeveV = robe.w[:, [NAMES.index(b) for b in ('upperarm.L', 'forearm.L', 'hand.L', 'upperarm.R', 'forearm.R', 'hand.R')]].sum(1) > .5; torso = robe.v[~sleeveV]; ta = np.arctan2(torso[:, 0] - cx, -(torso[:, 1] - cy)); tr = np.hypot(torso[:, 0] - cx, torso[:, 1] - cy)
    bv = []
    for zc in bz:
        for a_ in ba:
            m_ = (np.abs(torso[:, 2] - zc) < .035) & (np.abs(np.angle(np.exp(1j * (ta - a_)))) < .22); r_ = tr[m_].max() if m_.any() else .15
            bv.append((a_, zc, r_))
    bv = np.array(bv).reshape(6, N, 3); bv[..., 2] = (bv[..., 2] + np.roll(bv[..., 2], 1, 1) + np.roll(bv[..., 2], -1, 1)) / 3 + .008
    bv[0, :, 2] -= .006; bv[-1, :, 2] -= .006
    bp = np.stack([cx + np.sin(bv[..., 0]) * bv[..., 2], cy - np.cos(bv[..., 0]) * bv[..., 2], bv[..., 1]], -1).reshape(-1, 3)
    bfc = np.array([(i * N + j, i * N + (j + 1) % N, (i + 1) * N + (j + 1) % N, (i + 1) * N + j) for i in range(5) for j in range(N)])
    bu = np.array([[(j / N * 4, i / 5), ((j + 1) / N * 4, i / 5), ((j + 1) / N * 4, (i + 1) / 5), (j / N * 4, (i + 1) / 5)] for i in range(5) for j in range(N)])
    belt = rigid(bp, bfc, bu, 'spine'); belt.w[:, NAMES.index('spine')] = .45; belt.w[:, NAMES.index('hips')] = .55
    yy, xx = np.mgrid[0:128, 0:256]; bt = np.ones((128, 256, 3)) * ([30, 20, 24] if FOX else [22, 26, 40]); bt *= (1 + .18 * up.noise3(np.stack([xx / 5, yy / 5, xx * 0.], -1), 2))[..., None]
    tr_ = (np.abs(yy - 12) < 5) | (np.abs(yy - 115) < 5); bt[tr_] = [176, 30, 42] if FOX else [170, 150, 96]
    md = np.hypot((xx - 128) / 1.0, yy - 64); orn = ((md < 34) & (md > 28)) | (md < 9) | ((np.abs(np.sin(np.arctan2(yy - 64, xx - 128) * 4)) > .86) & (md < 28)); bt[orn] = [178, 158, 104]
    matB = bl.material('belt', img=save('belt', bt), rough=.45, metal=.15)
    fy = cy - bv[2, N // 2, 2]
    fv, ff, fu = lathe([(.0005, -.006), (.026, -.006), (.030, 0), (.026, .008), (.018, .010), (.0005, .012)], 24, (cx, fy - .004, waist), np.array(Matrix.Rotation(math.pi / 2, 3, 'X')))
    buckle = rigid(fv, ff, fu, 'spine'); buckle.w[:] = belt.w[0]
    matJ = bl.material('jade', (.16, .52, .40), .18)
    side = np.array([cx + .115, cy - .075, waist - .14]); jv, jf, ju = lathe([(.010, -.004), (.026, -.004), (.026, .004), (.010, .004), (.010, -.004)], 22, side, np.array(Matrix.Rotation(math.pi / 2, 3, 'X') @ Matrix.Rotation(.0, 3, 'Z')))
    jade = rigid(jv, jf, ju, 'hips')
    cv, cf, cu_ = lathe([(.0022, 0), (.0022, .085), (.004, .09)], 6, side + [0, 0, .024]); cord = rigid(cv, cf, cu_, 'hips')
    tv, tf, tu = lathe([(.0125, -.13), (.010, -.06), (.007, -.035), (.004, -.028)], 12, side + [0, 0, 0]); tass = rigid(tv, tf, tu, 'hips')
    matT = bl.material('tassel', (.45, .02, .035) if FOX else (.05, .09, .26), .8, double=True)
matBt = bl.material('boots', (.028, .03, .04), .5)
# boot shafts under the robe
shafts = []
for s in 'LR':
    a_, b_ = HD(f'lowerleg01.{s}'), HD(f'foot.{s}'); ax = (a_ - b_) / np.linalg.norm(a_ - b_); q = np.array(Vector((0, 0, 1)).rotation_difference(Vector(ax)).to_matrix())
    sv, sf, su = lathe([(.054, -.05), (.050, .02), (.052, .10), (.062, .22), (.066, .30), (.062, .305)], 18, b_, q); m_ = rigid(sv, sf, su, f'shin.{s}'); shafts.append(m_)
if not ROBED: shafts = []

lg = np.isin(dom, [NAMES.index(b) for b in ('hips', 'thigh.L', 'thigh.R', 'shin.L', 'shin.R')]) & (V[:, 2] < waist)
pants = M(V, bf, buv, W).keep(lg[bf].all(1)); pants.v = pants.v + pants.normals() * .009
matP = bl.material('trousers', (.035, .045, .085), .85)

# ------------------------------------------------------------------ cloth and hair chains
CH = []                                                                          # (name, parent bone, points)
NS, SEG = 8, 4
if ROBED:
    sk = robe.v[(robe.v[:, 2] < hipz + .05) & ~sleeveV]; ska = np.arctan2(sk[:, 0] - cx, -(sk[:, 1] - cy)); skr = np.hypot(sk[:, 0] - cx, sk[:, 1] - cy)
    zs = np.linspace(hipz + .03, .09, SEG + 1); chain_ang = (np.arange(NS) + .5) * 2 * np.pi / NS - np.pi
    for k, a_ in enumerate(chain_ang):
        pts = []
        for zc in zs:
            m_ = (np.abs(sk[:, 2] - zc) < .06) & (np.abs(np.angle(np.exp(1j * (ska - a_)))) < .35); r_ = skr[m_].mean(); pts.append([cx + np.sin(a_) * r_, cy - np.cos(a_) * r_, zc])
        CH.append((f'skirt{k}', 'hips', np.array(pts)))
    hb = hair.v[back & (hair.v[:, 2] < nape)]; hz0, hz1 = nape, hair.v[:, 2].min() + .02
    for k, x_ in enumerate((-.055, 0, .055)):
        pts = []
        for zc in np.linspace(hz0, hz1, 5):
            m_ = (np.abs(hb[:, 2] - zc) < .06) & (np.abs(hb[:, 0] - x_) < .05); pts.append([x_ * (1 - .2 * (hz0 - zc)), hb[m_, 1].mean() if m_.any() else pts[-1][1], zc])
        CH.append((f'hair{k}', 'head', np.array(pts)))
LOCKS = FOX
if LOCKS:
    hfr = hair.v[~back & (hair.v[:, 2] < nape)]
    for s, sg in (('L', 1), ('R', -1)):
        pts = []
        for zc in np.linspace(hz0, hfr[:, 2].min() + .02, 4):
            m_ = (np.abs(hfr[:, 2] - zc) < .07) & (hfr[:, 0] * sg > 0); pts.append(hfr[m_].mean(0) * [1, 1, 0] + [0, 0, zc] if m_.any() else pts[-1] - np.array([0, 0, .1]))
        CH.append((f'lock{s}', 'head', np.array(pts)))
if ROBED:
    for s, sg in (('L', 1), ('R', -1)):
        a_, b_ = HD(f'lowerarm01.{s}'), HD(f'wrist.{s}'); ps = robe.v[sleeveV & (robe.v[:, 0] * sg > 0)]; ax = (b_ - a_) / np.linalg.norm(b_ - a_)
        low = ps[np.argsort(ps[:, 2])[:25]].mean(0); top = a_ + ax * ((low - a_) @ ax) * .92; CH.append((f'sleeve{s}', f'forearm.{s}', np.array([top, top * .45 + low * .55, low])))
if FOX:
    base = np.array([0, HD('spine05')[1] + .135, hipz + .10])
    for i in range(9):
        a_ = math.radians(-100 + 25 * i); row = (i % 2) * .5; e_ = .98 - .10 * abs(i - 4) / 4; fan = np.array([math.sin(a_), 0, math.cos(a_)]); pts = [base + fan * [.03, 1, .03]]
        for t in (.28, .55, .80, 1.0): cu = .26 * t**3; pts.append(base + fan * e_ * (.90 * t + .02) + np.array([math.cos(a_) * cu * np.sign(a_ + 1e-3), .40 * math.sin(t * 2.2) + .10 * row * t, abs(math.sin(a_)) * cu * .5 - .05 * t]))
        CH.append((f'tail{i}', 'hips', np.array(pts)))
for n, p, pts in CH:
    for i in range(len(pts) - 1): bones.append((f'{n}_{i}', p if i == 0 else f'{n}_{i - 1}', pts[i], pts[i + 1])); NAMES.append(f'{n}_{i}')
ix = NAMES.index


def seg_weights(tt, n):
    """Position 0..n along a chain -> smooth weights over its n segments."""
    c = np.clip(tt, 0, n - 1e-6) - .5; o = np.zeros((len(tt), n)); i = np.floor(c).astype(int); f = c - i
    for d_, w_ in ((0, 1 - f), (1, f)):
        k = np.clip(i + d_, 0, n - 1); o[np.arange(len(tt)), k] += w_
    return o


def skirt_weights(m, smask):
    z_ = m.v[:, 2]; a_ = np.arctan2(m.v[:, 0] - cx, -(m.v[:, 1] - cy)); k = sm(hipz + .05, hipz - .12, z_) * ~smask
    tt = np.clip((zs[0] - z_) / (zs[0] - zs[-1]), 0, 1) * SEG; sw = seg_weights(tt, SEG); g = ((a_ + np.pi) / (2 * np.pi) * NS - .5) % NS; i0 = np.floor(g).astype(int) % NS; f = g - np.floor(g)
    n = np.zeros_like(m.w)
    for s_ in range(SEG):
        for q in range(NS):
            c_ = ix(f'skirt{q}_{s_}'); n[:, c_] += sw[:, s_] * ((i0 == q) * (1 - f) + (((i0 + 1) % NS) == q) * f)
    b_ = m.w.copy(); h_ = np.zeros_like(b_); h_[:, ix('hips')] = 1
    t2 = sm(waist + .02, hipz, z_)[:, None] * (~smask)[:, None]; b_ = b_ * (1 - t2) + h_ * t2
    m.w = b_ * (1 - k[:, None]) + n * k[:, None]


if ROBED:
    sleeveV = robe.w[:, [ix(b) for b in ('upperarm.L', 'forearm.L', 'hand.L', 'upperarm.R', 'forearm.R', 'hand.R')]].sum(1) > .5; skirt_weights(robe, sleeveV); skirt_weights(lay, np.zeros(len(lay.v), bool))
if ROBED:
    for s, sg in (('L', 1), ('R', -1)):
        pts = CH[[c[0] for c in CH].index(f'sleeve{s}')][2]; d_ = pts[2] - pts[0]; t_ = ((robe.v - pts[0]) @ d_) / (d_ @ d_); on_ = sleeveV & (robe.v[:, 0] * sg > 0)
        k = sm(.12, .75, t_) * on_; sw = seg_weights(np.clip(t_, 0, 1) * 2, 2)
        n = np.zeros_like(robe.w); n[:, ix(f'sleeve{s}_0')] = sw[:, 0]; n[:, ix(f'sleeve{s}_1')] = sw[:, 1]; robe.w = robe.w * (1 - k[:, None]) + n * k[:, None]
    hw = np.zeros_like(hair.w); hw[:, ix('head')] = 1; k = sm(nape + .03, nape - .09, hair.v[:, 2])
    n = np.zeros_like(hw); tt = np.clip((hz0 - hair.v[:, 2]) / (hz0 - hz1), 0, 1); sb = seg_weights(tt * 4, 4)
    lx = np.clip(hair.v[:, 0] / .055 + 1, 0, 2)
    for q in range(3):
        for s_ in range(4): n[:, ix(f'hair{q}_{s_}')] += sb[:, s_] * np.clip(1 - np.abs(lx - q), 0, 1) * back
    if LOCKS: sf_ = seg_weights(np.clip((hz0 - hair.v[:, 2]) / (hz0 - hfr[:, 2].min() - .02), 0, 1) * 3, 3)
    for s, sg in (('L', 1), ('R', -1)) if LOCKS else ():
        for s_ in range(3): n[:, ix(f'lock{s}_{s_}')] += sf_[:, s_] * ~back * (hair.v[:, 0] * sg > 0)
    n[(n.sum(1) < .5), ix('head')] = 1
    hair.w = hw * (1 - k[:, None]) + n * k[:, None]
else: hair.w = np.zeros_like(hair.w); hair.w[:, ix('head')] = 1

EXTRA = []


def torus(R_, r_, c, normal, n=28, m=8, sx=1.0):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False); p = np.linspace(0, 2 * np.pi, m, endpoint=False); T_, P_ = np.meshgrid(t, p, indexing='ij'); v = np.stack([(R_ * sx + r_ * np.cos(P_)) * np.cos(T_), (R_ + r_ * np.cos(P_)) * np.sin(T_), r_ * np.sin(P_)], -1).reshape(-1, 3)
    f = np.array([(i * m + j, ((i + 1) % n) * m + j, ((i + 1) % n) * m + (j + 1) % m, i * m + (j + 1) % m) for i in range(n) for j in range(m)]); return v @ np.array(anim.swing((0, 0, 1), normal)).T + c, f, np.zeros((len(f), 4, 2))


def rod(a, b, r_, n=6):
    a, b = np.array(a, float), np.array(b, float); L_ = np.linalg.norm(b - a); v, f, u = lathe([(1e-4, 0), (r_, 0), (r_, L_), (1e-4, L_)], n); return v @ np.array(anim.swing((0, 0, 1), (b - a) / L_)).T + a, f, u


if CHAR == 'cultivator':
    cuffs = []
    for s in 'LR':
        a_, b_ = HD(f'lowerarm01.{s}'), HD(f'wrist.{s}'); d_ = b_ - a_; L_ = np.linalg.norm(d_); prof = [(.0600, .40 * L_), (.0625, .42 * L_), (.0585, .60 * L_), (.0525, .80 * L_), (.0480, .97 * L_), (.0460, .985 * L_), (.043, .97 * L_)]
        v, f, u = lathe(prof, 26, a_, np.array(anim.swing((0, 0, 1), d_ / L_))); cuffs.append(rigid(v, f, u * [3, 1], f'forearm.{s}'))
    EXTRA.append(('Bracers', join('c', *cuffs), matB))
if CHAR == 'scholar':
    G_ = []
    for sg in (1, -1):
        e_ = HD('eye.L') * [sg, 1, 1] + np.array([.002 * sg, -.030, -.003]); G_.append(rigid(*torus(.0225, .0009, e_, (.10 * sg, -1, .06), 36, 6, 1.12), 'head')); hinge = e_ + [.0255 * sg, .003, .007]; G_.append(rigid(*rod(hinge, [sg * (np.abs(V[(np.abs(V[:, 2] - e_[2]) < .012) & (dom == NAMES.index('head')), 0]).max() + .002), HD('head')[1] + .012, e_[2] + .010], .0009), 'head'))
    G_.append(rigid(*rod(HD('eye.L') * [1, 1, 1] + [-.0215, -.033, .002], HD('eye.R') + [.0215, -.033, .002], .0009), 'head')); EXTRA.append(('Glasses', join('g', *G_), bl.material('wire', (.62, .56, .48), .25, 1.0)))
    b_ = HD('wrist.L'); d_ = HD('lowerarm01.L') - b_; d_ /= np.linalg.norm(d_); EXTRA.append(('Watch', rigid(*torus(.030, .0045, b_ + d_ * .030, d_, 24, 6), 'forearm.L'), bl.material('watch', (.03, .03, .035), .3, .6)))
if FOX:
    from sdf import Sculpt
    ex, ez = .062, crown[2] - .012; sc = Sculpt((-.17, hd[1] - .07, ez - .06), (.17, hd[1] + .11, ez + .17), .0032); a_, b_ = np.array([ex, hd[1] + .012, ez - .012]), np.array([ex + .040, hd[1] + .006, ez + .118])
    sc.sym(sc.cone, a_, b_, .040, .004, k=.004, squash=(1, 2.4)); sc.sym(sc.cone, a_ + [0, -.018, .012], b_ + [-.003, -.010, -.018], .029, .003, k=.004, squash=(1, 1.7), op='cut'); ears = []
    for sg in (1, -1):
        h2 = Sculpt.__new__(Sculpt); h2.__dict__ = dict(sc.__dict__); h2.d = sc.d.copy(); mid = sc.n[0] // 2; h2.d[(slice(0, mid) if sg > 0 else slice(mid, None))] = 1.; v, f = h2.mesh([1600])[0]; v = v.astype(float); f4 = np.concatenate([f, len(v) + np.arange(len(f))[:, None]], 1); ears.append((np.concatenate([v, (v[f[:, 2]] + v[f[:, 0]]) / 2]), f4))
    earM = join('e', *[rigid(v, f, np.zeros((len(f), 4, 2)), 'head') for v, f in ears]); n_ = earM.normals(); inner_ = sm(.25, .7, -n_[:, 1]) * sm(ez + .10, ez + .03, earM.v[:, 2]); t_ = sm(ez + .01, ez + .10, earM.v[:, 2])[:, None]
    col = (np.array([.80, .70, .68]) * (1 - t_) + np.array([.72, .13, .14]) * t_) * (1 - inner_[:, None]) + np.array([.92, .88, .87]) * inner_[:, None]; earUV = np.zeros((len(earM.f), 4, 2)); vc = col[earM.f].mean(1); pal = np.zeros((64, 64, 3)); pal[:] = np.linspace([.80, .70, .68], [.72, .13, .14], 64)[None]; pal[32:] = np.array([.92, .88, .87])
    earM.uv = np.stack([np.clip(t_[earM.f][..., 0], .02, .98), np.where(inner_[earM.f] > .5, .25, .75)], -1); EXTRA.append(('Ears', earM, bl.material('earFur', img=save('ears', pal**(1 / 2.2) * 255), rough=.85, double=True)))
    red, gold, white_ = [], [], []

    def flower(c, n, r_, bag, petals=6):
        q = np.array(anim.swing((0, 0, 1), n))
        for i in range(petals):
            a_ = i * 2 * np.pi / petals; gx, gy = np.meshgrid(np.linspace(0, 1, 6), np.linspace(-1, 1, 5), indexing='ij'); w_ = np.sin(np.pi * np.clip(gx * .86 + .10, 0, 1))**.7 * .40; px = gx * np.cos(a_) - gy * w_ * np.sin(a_); py = gx * np.sin(a_) + gy * w_ * np.cos(a_); pz = .30 * gx**2 - .16 * (gy**2) * w_ + .05 * (i % 2)
            v = np.stack([px, py, pz], -1).reshape(-1, 3) * r_ @ q.T + c; f = np.array([(k * 5 + j, (k + 1) * 5 + j, (k + 1) * 5 + j + 1, k * 5 + j + 1) for k in range(5) for j in range(4)]); bag.append((v, f, np.zeros((len(f), 4, 2))))
        v, f, u = lathe([(1e-4, .0), (.22, .04), (.26, .16), (.16, .28), (1e-4, .32)], 10); gold.append((v * r_ @ q.T + c, f, u))
    for sg in (1, -1):
        o_ = np.array([sg * .094, hd[1] - .012, ez - .052]); nn = (sg, -.55, .12); flower(o_, nn, .034, red); flower(o_ + [sg * .004, .034, -.030], (sg, -.2, 0), .022, white_, 5); flower(o_ + [sg * .000, -.022, -.034], (sg, -.6, -.1), .018, red, 5)
        for k_, (dy, L_) in enumerate(((-.010, .085), (.024, .125))):
            t0 = o_ + [sg * .010, dy, -.030]; red.append(rod(t0, t0 - [0, 0, L_], .0014)); bv, bf_, bu_ = lathe([(1e-4, .004), (.006, .003), (.0085, -.004), (.0115, -.020), (.0135, -.024), (.0125, -.0255), (1e-4, -.022)], 14); gold.append((bv + t0 - [0, 0, L_ * .55], bf_, bu_)); tv_, tf_, tu_ = lathe([(1e-4, 0), (.0045, -.002), (.0060, -.016), (.0080, -.052), (.0070, -.055)], 10); red.append((tv_ + t0 - [0, 0, L_], tf_, tu_))
    flower(np.array([cx, fy - .012, waist]), (0, -1, .05), .052, gold, 6); flower(np.array([0, V[(np.abs(V[:, 0]) < .02) & (np.abs(V[:, 2] - HD('neck01')[2]) < .02), 1].min() - .012, HD('neck01')[2] - .006]), (0, -1, .3), .017, gold, 5)
    for sg in (1, -1):  # bow loops + ribbons at the belt
        for k_ in range(2):
            c_ = np.array([sg * (.060 + .012 * k_), fy - .004, waist + .012 - .03 * k_]); red.append(torus(.030, .010, c_, (.15 * sg, -1, .2), 20, 6, 1.5))
        gx = np.linspace(0, 1, 8); rb = np.array([[sg * (.012 + .055 * t + (.020 if e else -.020) * (1 + .3 * t)), fy - .012 - .035 * t, waist - .01 - .34 * t] for t in gx for e in (0, 1)]); red.append((rb, np.array([(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(7)]), np.zeros((7, 4, 2))))
    hb_ = lambda bag, bone='head': [rigid(*x, bone) for x in bag]; onBelt = lambda x: x[0][:, 2].mean() < waist + .10
    pick = lambda bag: join('p', *[rigid(*x, 'spine' if onBelt(x) else ('head' if x[0][:, 2].mean() > HD('neck02')[2] - .22 and abs(x[0][:, 0].mean()) > .05 else 'neck')) for x in bag])
    EXTRA += [('OrnamentRed', pick(red), bl.material('silkRed', (.42, .012, .022), .42, double=True)), ('OrnamentGold', pick(gold), bl.material('gold', (.75, .52, .22), .28, 1.0, double=True)), ('OrnamentWhite', pick(white_), bl.material('petal', (.85, .72, .72), .6, double=True))]
    from scipy.interpolate import CubicSpline
    pv, pf_, pu_, pw, n0 = [], [], [], [], 0; ang_ = np.linspace(0, 2 * np.pi, 16, endpoint=False)
    for i in range(9):
        pts = [c for c in CH if c[0] == f'tail{i}'][0][2]; cs = CubicSpline(np.linspace(0, 1, len(pts)), pts); tt = np.linspace(0, 1, 28); c = cs(tt); d = cs(tt, 1); d /= np.linalg.norm(d, axis=1, keepdims=True); r_ = .016 + .112 * np.clip(np.sin(np.pi * tt**.92), 0, 1)**.9 * (1 - .2 * tt); r_ *= np.where(tt > .78, 1 - .92 * (np.clip(tt - .78, 0, 1) / .22)**1.5, 1); r_[-1] = .002; s_ = np.cross(d, [0, 1, 0]); s_ /= np.linalg.norm(s_, axis=1, keepdims=True); b_ = np.cross(d, s_)
        v = (c[:, None] + (s_[:, None] * np.cos(ang_)[None, :, None] + b_[:, None] * np.sin(ang_)[None, :, None]) * (r_[:, None] * (1 + .08 * np.sin(ang_ * 3 + i)[None]))[..., None]).reshape(-1, 3); pv.append(v); pf_.append(np.array([(a * 16 + j, a * 16 + (j + 1) % 16, (a + 1) * 16 + (j + 1) % 16, (a + 1) * 16 + j) for a in range(27) for j in range(16)]) + n0); n0 += len(v)
        pu_.append(np.array([[(j / 16, a / 27), ((j + 1) / 16, a / 27), ((j + 1) / 16, (a + 1) / 27), (j / 16, (a + 1) / 27)] for a in range(27) for j in range(16)], float)); w = np.zeros((len(v), 200)); sw = seg_weights(np.repeat(tt, 16) * 4, 4)
        for q in range(4): w[:, ix(f'tail{i}_{q}')] = sw[:, q]
        pw.append(w)
    yy, xx = np.mgrid[0:512, 0:512]; T_ = 1 - yy / 511.; st = up.fbm3(np.stack([np.sin(xx / 512 * 2 * np.pi) * 16, np.cos(xx / 512 * 2 * np.pi) * 16, T_ * 7], -1), 4, 8); k = sm(.62, .90, T_ + st * .12)[..., None]
    EXTRA.append(('Tails', M(np.concatenate(pv), np.concatenate(pf_), np.concatenate(pu_), np.concatenate(pw)), bl.material('furTail', img=save('tail', (np.array([242, 238, 237.]) * (1 - k) + np.array([222, 78, 102.]) * k) * (1 + .22 * st)[..., None]), rough=.85)))

# ------------------------------------------------------------------ assemble in Blender

arm_d = bpy.data.armatures.new('Rig'); arm = bpy.data.objects.new(CHAR.capitalize(), arm_d); bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for n_, p_, a_, b_ in bones:
    e = arm_d.edit_bones.new(n_); e.head = a_; e.tail = b_ if np.linalg.norm(np.subtract(b_, a_)) > 1e-3 else np.add(a_, [0, 0, .02]); e.parent = arm_d.edit_bones.get(p_) if p_ else None
for n_ in ('swordBack', 'swordHand'):
    e = arm_d.edit_bones.new(n_)
    if n_ == 'swordBack':
        # hilt over the right shoulder, blade down to the left hip
        a_ = np.array([-.175, cy + .175, HD('neck01')[2] + .10]); d_ = np.array([.50, .06, -.86]); e.head = a_; e.tail = a_ + d_ / np.linalg.norm(d_) * .2; e.parent = arm_d.edit_bones['chest']
    else:
        w_, k_ = HD('wrist.R'), HD('finger3-1.R'); t_ = HD('finger1-3.R'); f_ = (k_ - w_) / np.linalg.norm(k_ - w_); side_ = t_ - w_; side_ -= f_ * (side_ @ f_); side_ /= np.linalg.norm(side_)
        palm = np.cross(f_, side_); a_ = w_ + f_ * .075 + palm * (-.028); e.head = a_; e.tail = a_ + side_ * .2; e.parent = arm_d.edit_bones['hand.R']
bpy.ops.object.mode_set(mode='OBJECT')
objs = []


def add(name, m, mat, tris=True):
    o = bl.mesh(name, m.v, m.f, m.uv.reshape(-1, 2), mat); o.parent = arm
    mod = o.modifiers.new('a', 'ARMATURE'); mod.object = arm
    w = m.w[:, :len(NAMES)].copy(); idx = np.argsort(-w, 1)[:, :4]; top = np.take_along_axis(w, idx, 1); top /= top.sum(1, keepdims=True) + 1e-12
    for b in np.unique(idx[top > .004]):
        g = o.vertex_groups.new(name=NAMES[b])
        for c_ in range(4):
            s_ = np.where((idx[:, c_] == b) & (top[:, c_] > .004))[0]
            for i in s_: g.add([int(i)], float(top[i, c_]), 'REPLACE')
    objs.append(o); return o


add('Skin', body, matS)
if ROBED: add('Inner', inner, matI); add('Trousers', pants, matP)
add('Eyes', eyes, bl.material('eyes', img=TEX + 'eyes_darkbrown.png', rough=.15, alpha='MASK'))
br = np.asarray(Image.open(TEX + 'eyebrows_eyebrow001.png').convert('RGBA').resize((256, 256)), float); br[..., :3] *= .35; Image.fromarray(br.astype('u1')).save(f'{WORK}/brow.png')
add('Brows', brow, bl.material('brow', img=f'{WORK}/brow.png', alpha='BLEND', double=True)); ls = Image.open(TEX + 'eyelashes_eyelashes01.png').convert('RGBA').resize((256, 256)); ls.save(f'{WORK}/lash.png')
add('Lashes', lash, bl.material('lash', img=f'{WORK}/lash.png', alpha='BLEND', double=True))
if ROBED:
    if FOX: knot2 = [M(knot.v * [1, 1, 1] + [dx, .030 + dy, dz], knot.f, knot.uv, knot.w) for dx, dy, dz in ((-.030, .012, -.022), (.030, .012, -.022), (0, .030, -.050))]; add('Hair', join('h', hair, knot, *knot2), matH)
    else: add('Hair', join('h', hair, knot), matH); add('HairCap', cap, matC); add('Metal', join('m', ring, pin, buckle), matG)
    add('Robe', robe, matR); add('Coat', lay, matN); add('Mantle', man, matM); add('Belt', belt, matB); add('Jade', jade, matJ); add('Cord', join('c', cord, tass), matT)
else: add('Hair', hair, matH); add('Shirt', shirt, matR); add('Slacks', slacks, matN)
add('Boots', join('b', shoe, *shafts), matBt)
for n_, m_, mt_ in EXTRA: add(n_, m_, mt_)
print('tris', sum(len(o.data.polygons) for o in objs) * 2, 'bones', len(arm_d.bones))
if MODE == 'rest':
    bl.render(f'{WORK}/rest.png', [(0, 4), (180, 4), (145, 8), (18, 2, .95, (0, -.05, 1.68))], target=(0, 0, .95), dist=4.1, size=(520, 860), samples=14); sys.exit()

# ------------------------------------------------------------------ animation
src = Src(SRC); C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]]); B2G = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]])
from srcanim import ortho
MAP = {'hips': 'Hips', 'spine': 'Torso', 'chest': 'Chest', 'neck': 'Neck', 'head': 'Head'}
for s in 'LR':
    MAP.update({f'clavicle.{s}': f'Shoulder.{s}', f'upperarm.{s}': f'UpperArm.{s}', f'forearm.{s}': f'LowerArm.{s}', f'hand.{s}': f'Wrist.{s}', f'thigh.{s}': f'UpperLeg.{s}', f'shin.{s}': f'LowerLeg.{s}', f'foot.{s}': f'Foot.{s}'})
bindR = {j: B2G @ ortho(src.bind[j]) for j in src.joints}; bindP = {j: B2G @ src.bind[j][:3, 3] for j in src.joints}
CHILD = {'UpperArm': 'LowerArm', 'LowerArm': 'Wrist', 'UpperLeg': 'LowerLeg', 'LowerLeg': 'Foot'}
order = anim.hierarchy(arm); restM = {b.name: np.array(b.matrix_local.to_3x3()) for b in arm.data.bones}
align = {}
for b, j in MAP.items():
    stem = j[:-2]
    if stem in CHILD:
        d_ = C @ (bindP[CHILD[stem] + j[-2:]] - bindP[j]); k_ = {'UpperArm': 'forearm', 'LowerArm': 'hand', 'UpperLeg': 'shin', 'LowerLeg': 'foot'}[stem] + j[-2:]
        align[b] = np.array(anim.swing(anim.rest_dir(arm, b, k_), d_))
for s in 'LR': align[f'hand.{s}'] = align[f'forearm.{s}']
srcLeg = np.linalg.norm(bindP['UpperLeg.L'] - bindP['LowerLeg.L']) + np.linalg.norm(bindP['LowerLeg.L'] - bindP['Foot.L'])
s0 = src.world({}); unit = np.linalg.norm(s0['UpperLeg.L'][:3, 3] - s0['LowerLeg.L'][:3, 3]) / np.linalg.norm(bindP['UpperLeg.L'] - bindP['LowerLeg.L'])
myLeg = np.linalg.norm(HD('upperleg01.L') - HD('lowerleg01.L')) + np.linalg.norm(HD('lowerleg01.L') - HD('foot.L')); SCL = myLeg / (srcLeg * unit)
keyb = [b for b in order if not any(b.startswith(p) for p in ('skirt', 'hair', 'lock', 'sleeve', 'tail', 'sword', 'root'))]
hip0 = Vector(HD('spine05')); mm = lambda a: Matrix(a.tolist())
FIST = {}


def curl(side, amt):
    """Finger curl as local rotation around the hand's side axis."""
    return amt


def fingers(Wm, amount):
    for s in 'LR':
        a_ = amount if np.isscalar(amount) else amount['LR'.index(s)]
        R_h = Wm[f'hand.{s}'] @ restM[f'hand.{s}'].T
        f_ = np.array(anim.rest_dir(arm, f'fingers1.{s}')); t_ = np.array(arm.data.bones[f'thumb2.{s}'].tail_local - arm.data.bones[f'hand.{s}'].head_local); t_ -= f_ * (t_ @ f_); t_ /= np.linalg.norm(t_)
        axis = t_ if s == 'R' else -t_
        for b_, g_ in (('fingers1', 1.25), ('fingers2', 2.6)):
            q_ = np.array(Matrix.Rotation(a_ * g_, 3, Vector(axis))); Wm[f'{b_}.{s}'] = R_h @ q_ @ restM[f'{b_}.{s}']


def foot_low():
    bpy.context.view_layer.update(); return min(min((arm.pose.bones[f'{b_}.{s}'].tail.z - (HD('toe2-2.' + s)[2]) for b_ in ('toe',)), default=0) for s in 'LR'), min(arm.pose.bones[f'foot.{s}'].head.z - HD(f'foot.{s}')[2] for s in 'LR')


def ground(actname, n):
    """Shift the clip so the planted foot touches the ground."""
    lows = []
    for f_ in range(n + 1): bpy.context.scene.frame_set(f_); lows.append(min(foot_low()))
    return np.array(lows)


clips = {}


def retarget(name, clip, curlv=.35, fps=30, still=False, arm_out=0.0, tstart=0, tend=None):
    tr_ = src.tracks(clip); dur = (tend or src.duration(clip)) - tstart; n = max(2, round(dur * fps)); act = anim.new_action(arm, name, n)
    for pb in arm.pose.bones: pb['_q'] = None if False else tuple(pb.rotation_quaternion)
    H0 = C @ s0['Hips'][:3, 3]
    for f_ in range(n + 1):
        P = src.sample(tr_, tstart + dur * f_ / n); Wm = {}
        for b, j in MAP.items():
            D_ = C @ (P[j][0] @ bindR[j].T) @ C.T; Wm[b] = D_ @ align.get(b, np.eye(3)) @ restM[b]
        fingers(Wm, curlv)
        hp = C @ P['Hips'][1]; loc = [hp[0] * SCL, (hp[1] + .056) * SCL if not still else 0, hp[2] * SCL - hip0.z]
        anim.set_pose(arm, order, {k_: mm(v_) for k_, v_ in Wm.items()}, 'hips', loc); anim.key(arm, keyb, f_, 'hips')
    lows = ground(name, n); fix = np.percentile(lows, 12)
    for fc in fcurves(act):
        if fc.data_path.endswith('["hips"].location'):
            ax_ = np.array(arm.data.bones['hips'].matrix_local.to_3x3().inverted() @ Vector((0, 0, -fix)))[fc.array_index]
            for k_ in fc.keyframe_points: k_.co.y += ax_
    clips[name] = n


def fcurves(act):
    if hasattr(act, 'fcurves') and act.fcurves is not None: return list(act.fcurves)
    return [fc for l in act.layers for st in l.strips for cb in st.channelbags for fc in cb.fcurves]


R = lambda ax, d: np.array(Matrix.Rotation(math.radians(d), 3, ax))
LIMB = {'upperarm': 'forearm', 'forearm': 'hand', 'thigh': 'shin', 'shin': 'foot', 'foot': 'toe'}


def authored(name, keys, fps=30, curlv=.35):
    """keys: [(time, {bone: direction | ('rot', matrix)}, hips offset)]. Directions are in body space: +x left, -y forward, +z up."""
    n = round(keys[-1][0] * fps); act = anim.new_action(arm, name, n)
    for t_, pose, off_ in keys:
        T_ = pose.get('torso', np.eye(3)); Wm = {'hips': pose.get('hips', T_) @ restM['hips'], 'spine': T_ @ restM['spine'], 'chest': pose.get('chest', T_) @ restM['chest']}
        Wm['neck'] = pose.get('neck', T_) @ restM['neck']; Wm['head'] = pose.get('head', np.eye(3)) @ restM['head']
        for s in 'LR':
            Wm[f'clavicle.{s}'] = pose.get('chest', T_) @ restM[f'clavicle.{s}']
            for b, c_ in LIMB.items():
                d_ = pose.get(f'{b}.{s}')
                if d_ is None: continue
                Wm[f'{b}.{s}'] = np.array(anim.swing(anim.rest_dir(arm, f'{b}.{s}', f'{c_}.{s}'), Vector(d_).normalized())) @ restM[f'{b}.{s}']
            if f'hand.{s}' in pose: Wm[f'hand.{s}'] = np.array(anim.swing(anim.rest_dir(arm, f'hand.{s}', f'fingers1.{s}'), Vector(pose[f'hand.{s}']).normalized())) @ restM[f'hand.{s}']
            else: Wm[f'hand.{s}'] = Wm[f'forearm.{s}'] @ restM[f'forearm.{s}'].T @ restM[f'hand.{s}']
        fingers(Wm, pose.get('curl', curlv))
        anim.set_pose(arm, order, {k_: mm(v_) for k_, v_ in Wm.items()}, 'hips', off_); anim.key(arm, keyb, round(t_ * fps), 'hips')
    clips[name] = n


def lr(**k):
    o = {}
    for b, d_ in k.items(): o[f'{b}.L'] = d_; o[f'{b}.R'] = (-d_[0], d_[1], d_[2])
    return o


retarget('idle', 'Idle_Neutral'); retarget('walk', 'Walk'); retarget('run', 'Run'); retarget('combat', 'Idle_Sword', (.35, 1)); retarget('slash', 'Sword_Slash', (.35, 1))
retarget('hit', 'HitRecieve'); retarget('death', 'Death'); retarget('roll', 'Roll'); retarget('interact', 'Interact')
arms_rest = lr(upperarm=(.30, .05, -1), forearm=(.18, -.25, -1))
j0 = {**lr(thigh=(.10, -.35, -1), shin=(.02, .55, -1), foot=(.1, -1, -.6), upperarm=(.75, .15, -.75), forearm=(.45, -.55, -.5)), 'torso': R('X', 10)}
j1 = {**lr(thigh=(.12, -.75, -.8), shin=(.02, .75, -.9), foot=(.1, -.7, -.9), upperarm=(1, .05, -.10), forearm=(.8, -.45, .25)), 'torso': R('X', 4), 'thigh.R': (-.1, .10, -1), 'shin.R': (0, .7, -.8)}
authored('jump', [(0, j0, (0, 0, -.06)), (.16, j1, (0, 0, 0)), (.5, {**j1, 'thigh.L': (.12, -.6, -.9)}, (0, 0, 0))])
f0 = {**lr(thigh=(.16, -.35, -1), shin=(.02, .45, -1), foot=(.1, -.6, -.9), upperarm=(1, .2, .15), forearm=(.85, -.2, .35)), 'torso': R('X', 6), 'thigh.R': (-.14, .12, -1)}
f1 = {**f0, **lr(upperarm=(1, .28, .28), forearm=(.85, -.1, .5)), 'thigh.R': (-.14, .05, -1)}
authored('fall', [(0, f0, (0, 0, 0)), (.4, f1, (0, 0, .01)), (.8, f0, (0, 0, 0))])
fl0 = {**{'thigh.L': (.10, -.42, -1), 'shin.L': (.04, .30, -1), 'foot.L': (.35, -1, -.12), 'thigh.R': (-.16, .38, -1), 'shin.R': (-.08, .55, -1), 'foot.R': (-.8, -.7, -.12)},
       'upperarm.L': (.75, .30, -.75), 'forearm.L': (.55, -.10, -.65), 'upperarm.R': (-.55, .50, -.80), 'forearm.R': (-.10, .60, -.55), 'torso': R('X', 9) @ R('Z', -16), 'head': R('Z', 4)}
fl1 = {**fl0, 'upperarm.L': (.80, .28, -.66), 'forearm.L': (.6, -.12, -.55), 'torso': R('X', 11) @ R('Z', -16)}
authored('fly', [(0, fl0, (0, 0, -.085)), (1.1, fl1, (0, 0, -.105)), (2.2, fl0, (0, 0, -.085))])
me0 = {**lr(thigh=(.80, -.72, -.10), shin=(-.92, -.10, -.16), foot=(-.8, -.45, .05), upperarm=(.42, -.18, -1), forearm=(.10, -1, -.30), hand=(-.1, -1, .05)), 'torso': R('X', 2), 'curl': .25}
me1 = {**me0, 'torso': R('X', 0), 'head': R('X', -2)}; mh = -(hip0.z - .15)
authored('meditate', [(0, me0, (0, 0, mh)), (1.8, me1, (0, 0, mh + .006)), (3.6, me0, (0, 0, mh))])
T_ = R('X', 78); sA = {'torso': T_, 'hips': R('X', 80), 'neck': R('X', 40), 'head': R('X', 22)}; so = (0, 0, -.12)
s1 = {**sA, **lr(upperarm=(.12, -1, .10), forearm=(.05, -1, .05), thigh=(.12, .9, -.25), shin=(.05, 1, -.1), foot=(.05, 1, -.3))}
s2 = {**sA, **lr(upperarm=(1, -.2, -.15), forearm=(.55, -.5, -.6), thigh=(.55, .1, -.75), shin=(.2, 1, .1), foot=(.4, .8, .2))}
s3 = {**sA, **lr(upperarm=(.35, .4, -.6), forearm=(-.15, -.85, -.35), thigh=(.35, .75, -.35), shin=(.1, 1, -.05), foot=(.05, 1, -.3))}
authored('swim', [(0, s1, so), (.45, s2, so), (.8, s3, so), (1.25, s1, so)])
w1 = {**lr(upperarm=(.85, -.35, -.35), forearm=(.45, -.75, .05), thigh=(.18, -.35, -1), shin=(.05, .45, -1), foot=(.1, -.3, -1)), 'torso': R('X', 8), 'thigh.R': (-.18, .15, -1)}
w2 = {**w1, **lr(upperarm=(.8, -.45, -.5), forearm=(-.05, -1, -.1)), 'thigh.L': (.18, .15, -1), 'thigh.R': (-.18, -.35, -1)}
authored('tread', [(0, w1, (0, 0, 0)), (.7, w2, (0, 0, .02)), (1.4, w1, (0, 0, 0))])
c1 = {'torso': R('X', 6), 'head': R('X', -14), 'upperarm.L': (.35, -.45, .9), 'forearm.L': (.05, -.5, 1), 'upperarm.R': (-.6, -.6, .05), 'forearm.R': (-.05, -.6, .85),
      'thigh.L': (.45, -.45, -.8), 'shin.L': (0, .15, -1), 'foot.L': (.2, -.9, -.2), 'thigh.R': (-.5, -.85, -.1), 'shin.R': (-.05, .30, -1), 'foot.R': (-.2, -.9, -.2), 'curl': .7}
flip = lambda p: {(k_[:-1] + ('R' if k_[-1] == 'L' else 'L') if k_[-2:] in ('.L', '.R') else k_): ((-v_[0], v_[1], v_[2]) if k_[-2:] in ('.L', '.R') else v_) for k_, v_ in p.items()}
authored('climb', [(0, c1, (0, 0, 0)), (.45, flip(c1), (0, 0, 0)), (.9, c1, (0, 0, 0))])
ca0 = {**arms_rest, **lr(thigh=(.12, -.1, -1), shin=(.02, .15, -1)), 'curl': .15}
ca1 = {**ca0, 'torso': R('Z', 22) @ R('X', -4), 'upperarm.R': (-.55, .35, -.35), 'forearm.R': (-.35, -.2, .9), 'upperarm.L': (.35, -.9, -.1), 'forearm.L': (.0, -1, .15), 'thigh.R': (-.2, .3, -1), 'shin.R': (-.05, .35, -1), 'thigh.L': (.15, -.4, -1)}
ca2 = {**ca1, 'torso': R('Z', -24) @ R('X', 8), 'upperarm.R': (-.15, -1, .02), 'forearm.R': (.05, -1, .08), 'upperarm.L': (.6, .4, -.7), 'forearm.L': (.35, .1, -.8)}
authored('cast', [(0, ca0, (0, 0, 0)), (.18, ca1, (0, .02, -.03)), (.32, ca2, (0, -.05, -.05)), (.5, ca2, (0, -.05, -.05)), (.8, ca0, (0, 0, 0))])
up_ = {**ca0, **lr(upperarm=(.65, -.25, .75), forearm=(.15, -.25, 1)), 'torso': R('X', -6), 'head': R('X', -14)}; dn_ = {**ca0, **lr(upperarm=(.8, -.35, -.35), forearm=(.6, -.6, -.45)), 'torso': R('X', 14)}
authored('burst', [(0, ca0, (0, 0, 0)), (.25, up_, (0, 0, .01)), (.42, dn_, (0, 0, -.10)), (.65, dn_, (0, 0, -.10)), (1.0, ca0, (0, 0, 0))])
a0_ = {**ca0, 'torso': R('Z', 34) @ R('X', 6), 'upperarm.R': (.35, -.75, .30), 'forearm.R': (.8, -.1, .35), 'upperarm.L': (.7, .35, -.6), 'forearm.L': (.5, -.2, -.6), 'thigh.R': (-.15, -.45, -1), 'shin.R': (-.02, .35, -1), 'thigh.L': (.15, .32, -1), 'shin.L': (.03, .45, -1), 'curl': (.35, 1)}
a1_ = {**a0_, 'torso': R('Z', -42) @ R('X', 10), 'upperarm.R': (-.95, -.25, .10), 'forearm.R': (-1, .15, .05), 'upperarm.L': (.6, .5, -.55)}
authored('slash2', [(0, a0_, (0, .02, -.05)), (.12, a0_, (0, .02, -.05)), (.24, a1_, (0, -.06, -.07)), (.42, a1_, (0, -.06, -.07)), (.7, {**a1_, 'torso': R('Z', -20)}, (0, -.02, -.03))])
o0 = {**ca0, 'torso': R('X', -12), 'upperarm.R': (-.35, .15, 1), 'forearm.R': (-.05, .75, .65), 'upperarm.L': (.30, -.35, .85), 'forearm.L': (-.2, .3, .8), 'thigh.L': (.12, -.55, -1), 'shin.L': (.02, .3, -1), 'thigh.R': (-.15, .3, -1), 'shin.R': (-.03, .4, -1), 'curl': (.6, 1)}
o1 = {**o0, 'torso': R('X', 34), 'head': R('X', 10), 'upperarm.R': (-.10, -.9, -.45), 'forearm.R': (.10, -.85, -.6), 'upperarm.L': (.3, -.5, -.8), 'forearm.L': (-.2, -.8, -.4), 'thigh.L': (.15, -.85, -.8), 'shin.L': (.02, .2, -1)}
authored('slash3', [(0, o0, (0, .03, -.02)), (.2, o0, (0, .05, 0)), (.33, o1, (0, -.10, -.16)), (.55, o1, (0, -.10, -.16)), (.9, {**ca0, 'torso': R('X', 6)}, (0, 0, 0))])
print('clips', clips)

if PREVIEW:
    from PIL import Image as I
    ims = []
    for n_, f_, az in (('idle', 10, 160), ('walk', 8, 110), ('run', 5, 110), ('slash', 14, 40), ('fly', 0, 130), ('meditate', 0, 20), ('swim', 10, 110), ('climb', 0, 150), ('jump', 8, 60), ('cast', 11, 60), ('slash2', 8, 30), ('slash3', 11, 80)):
        arm.animation_data.action = bpy.data.actions[n_]
        if hasattr(arm.animation_data, 'action_slot') and bpy.data.actions[n_].slots: arm.animation_data.action_slot = bpy.data.actions[n_].slots[0]
        bpy.context.scene.frame_set(f_); bl.render(f'{WORK}/a.png', [(az, 6)], target=(0, 0, .9), dist=4.6, size=(300, 440), samples=6); ims.append(I.open(f'{WORK}/a.png').copy())
    w_ = I.new('RGB', (1800, 880)); [w_.paste(im, (i % 6 * 300, i // 6 * 440)) for i, im in enumerate(ims)]; w_.save(f'{WORK}/anims.png')
arm.animation_data.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
bl.export(OUT, [arm] + objs, anim=True)
print('size', os.path.getsize(OUT))
