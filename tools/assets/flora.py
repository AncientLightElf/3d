"""Trees and shrubs: branch skeletons with photo-textured leaf cards (textures: @dgreenheck/ez-tree, MIT).
usage: python flora.py <ez-tree/package/src/lib/assets> <out.glb> <workdir> [preview]
Vertex colour: r = wind weight, g = ambient occlusion, b = per-card random."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import bpy
import bl

SRC, OUT, WORK = sys.argv[1:4]; UP = np.array([0, 0, 1.])
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


class Mesh:
    def __init__(s): s.v, s.f, s.u, s.c, s.n, s.k = [], [], [], [], [], 0
    def add(s, v, f, u, c, n): s.v.append(v); s.f.append(np.asarray(f) + s.k); s.u.append(u); s.c.append(c); s.n.append(n); s.k += len(v)
    def done(s): return [np.concatenate(x) for x in (s.v, s.f, s.u, s.c, s.n)]


def tube(m, pts, r, sides, height, flex=0.):
    pts, r = np.asarray(pts, float), np.asarray(r, float); d = unit(np.gradient(pts, axis=0)); a = unit(np.cross(d, UP if abs(d[0] @ UP) < .9 else [1, 0, 0])); b = np.cross(d, a); t = np.linspace(0, 2 * np.pi, sides + 1); n = a[:, None] * np.cos(t)[None, :, None] + b[:, None] * np.sin(t)[None, :, None]
    v = pts[:, None] + n * r[:, None, None]; L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]); rep = max(1, round(2 * np.pi * r[0] / 1.1)); u = np.stack(np.broadcast_arrays(np.linspace(0, rep, sides + 1)[None], (L / 1.6)[:, None]), -1); k = sides + 1
    f = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(len(pts) - 1) for j in range(sides)]; w = np.clip(pts[:, 2] / height, 0, 1)**1.6 * .6 + flex * np.linspace(0, .3, len(pts)); c = np.stack(np.broadcast_arrays(w[:, None], .8, .5, 1.), -1)
    m.add(v.reshape(-1, 3), f, u.reshape(-1, 2), np.broadcast_to(c, v.shape[:2] + (4,)).reshape(-1, 4), n.reshape(-1, 3))


def curve(rg, a, d, L, n, wob, lift=0.):
    p, out = np.array(a, float), [np.array(a, float)]
    for _ in range(n): d = unit(d + rg.normal(0, wob, 3) + UP * lift / n); p = p + d * L / n; out.append(p)
    return np.array(out), d


def card(m, p, d, up, size, height, centre, rad, rg, bend=.18, aspect=1.):
    """Leaf sprig quad from p along d; bent across its width, normals puffed away from the clump centre."""
    s = unit(np.cross(d, up)); nn = np.cross(s, d); h = size * aspect * .5; g = [(x, y) for y in (0, 1) for x in (-1, 0, 1)]; v = np.array([p + d * size * (y - .06) + s * h * x + nn * (bend * size * (abs(x) * -.8 + .25) + -.12 * size * y * y) for x, y in g]); u = np.array([((x + 1) / 2, y) for x, y in g]); q = v - centre
    ao = np.clip(.35 + .75 * np.linalg.norm(q / rad, axis=1), .32, 1) * np.clip(.80 + .3 * q[:, 2] / rad[2], .5, 1); n = unit(unit(q / rad**1.0) * .75 + nn * .35 + UP * .30); w = np.clip(v[:, 2] / height, 0, 1)**1.6 * .6 + .4 * u[:, 1]; c = np.stack([w, ao, np.full(6, rg.random()), np.ones(6)], 1); m.add(v, [(0, 1, 4, 3), (1, 2, 5, 4)], u, c, n)


def pine(seed, H, lean, detail, flat=1.):
    """Wind-shaped mountain pine: bare lower trunk, tiered horizontal pads."""
    rg = np.random.default_rng(seed); w, l = Mesh(), Mesh(); az0 = rg.random() * 6.28; tr, _ = curve(rg, (0, 0, -.4), unit(np.array([np.cos(az0) * lean, np.sin(az0) * lean, 1])), H, 12, .075, .25 * lean * 4); R = H * .030; rad = R * (1 - np.linspace(0, 1, 13)**1.2 * .86); rad[0] *= 1.6; tube(w, tr, rad, 10 if detail else 5, H)
    nb = int(H * 1.25); pads = []
    for i in range(nb):
        t = .34 + .66 * (i + .4 * rg.random()) / nb; k = t * 12; p = tr[int(min(k, 11))] + (tr[int(min(k, 11)) + 1] - tr[int(min(k, 11))]) * (k % 1 if k < 12 else 1); a = az0 + i * 2.4 + rg.normal(0, .3); L = H * (.36 * (1 - t)**.65 + .085) * rg.uniform(.75, 1.2); b, _ = curve(rg, p, unit(np.array([np.cos(a), np.sin(a), .10 + .35 * t])), L, 5, .13, -.05); rb = R * .36 * (1 - t * .55); tube(w, b, rb * (1 - np.linspace(0, 1, 6) * .8), 6 if detail else 3, H, .3)
        for q, s in ((b[3], .8), (b[5], 1.)) if L > H * .16 else ((b[5], 1.),): pads.append((q, (.55 + L * .27) * s))
        if detail:
            for q in (b[2], b[3], b[4]):
                a2 = a + rg.choice([-1, 1]) * rg.uniform(.5, 1.1); c2, _ = curve(rg, q, unit(np.array([np.cos(a2), np.sin(a2), .2])), L * .34, 3, .12); tube(w, c2, rb * .4 * np.array([1, .8, .5, .25]), 4, H, .4); pads.append((c2[-1], .40 + L * .15))
    pads.append((tr[-1], .5 + H * .035))
    for c, r in pads:
        n = int((9 + 15 * r) * (1 if detail else .42)); ra = np.array([r, r, r * .34 * flat]); sz = .78 if detail else 1.35
        for _ in range(n): a = rg.random() * 6.28; q = np.sqrt(rg.random()) * .85; o = np.array([np.cos(a) * q, np.sin(a) * q, rg.uniform(-.5, .8) * (1 - q * .7)]) * ra; d = unit(np.array([np.cos(a), np.sin(a), rg.uniform(.15, .9)]) + rg.normal(0, .25, 3)); card(l, c + o, d, UP + rg.normal(0, .25, 3), sz * rg.uniform(.75, 1.25), H, c - [0, 0, ra[2] * .8], ra * 1.15, rg, .14)
    return w, l


def fir(seed, H, detail):
    rg = np.random.default_rng(seed); w, l = Mesh(), Mesh(); tr, _ = curve(rg, (0, 0, -.4), UP, H, 10, .012); R = H * .019; tube(w, tr, R * (1.02 - np.linspace(0, 1, 11)), 8 if detail else 4, H); n = int(H * (4.6 if detail else 2.8))
    for i in range(n):
        t = .13 + .86 * i / n; p = np.array([np.interp(t * 10, range(11), tr[:, k]) for k in range(3)]); a = i * 2.4 + rg.normal(0, .25); L = H * .21 * (1 - t)**.8 * rg.uniform(.7, 1.15) + .30; dr = np.array([np.cos(a), np.sin(a), -.30 + .75 * t]); b, _ = curve(rg, p, unit(dr), L, 4, .05, .22)
        if detail or i % 2: tube(w, b, R * .22 * (1 - t * .6) * np.array([1, .8, .6, .4, .15]), 4 if detail else 3, H, .4)
        k = max(3, int(L * (4.2 if detail else 1.8)))
        for j in range(k):
            s = (j + .7) / k; q = np.array([np.interp(s * 4, range(5), b[:, c]) for c in range(3)]); sd = rg.choice([-1, 1]) * rg.uniform(.2, 1.0) * (1.1 - s); d = unit(unit(b[-1] - b[0]) + sd * unit(np.cross(b[-1] - b[0], UP)) - UP * .12); card(l, q, d, UP + rg.normal(0, .55, 3), (1.45 if detail else 2.3) * rg.uniform(.8, 1.2) * (.50 + .5 * (1 - t)), H, np.array([p[0], p[1], q[2] - .7]), np.array([L, L, 1.3]) * .95 + .2, rg, .20)
    return w, l


def broad(seed, H, spread, detail, aspect=.95, sz=.95, dens=1., lean=.08):
    """Broadleaf: forked trunk, three branch orders, foliage in overlapping clumps."""
    rg = np.random.default_rng(seed); w, l = Mesh(), Mesh(); az = rg.random() * 6.28; tr, d0 = curve(rg, (0, 0, -.4), unit(np.array([np.cos(az) * lean, np.sin(az) * lean, 1])), H * .52, 7, .075); R = H * .031; rad = R * (1 - np.linspace(0, 1, 8) * .42); rad[0] *= 1.55; tube(w, tr, rad, 11 if detail else 5, H); clumps = []; nb = 8
    for i in range(nb):
        t = .45 + .55 * i / (nb - 1); p = np.array([np.interp(t * 7, range(8), tr[:, k]) for k in range(3)]); a = az + i * 2.4 + rg.normal(0, .25); el = .35 + 1.0 * t + rg.normal(0, .12); L = H * spread * rg.uniform(.8, 1.15) * (1.12 - .35 * t); b, d = curve(rg, p, unit(np.array([np.cos(a), np.sin(a), el * .9])), L, 5, .12, .15); rb = R * .46 * (1.1 - .3 * t); tube(w, b, rb * (1 - np.linspace(0, 1, 6) * .72), 7 if detail else 3, H, .2); clumps.append((b[-1], H * .125 * rg.uniform(.9, 1.25)))
        for q in (b[2], b[3], b[4]):
            a2 = rg.normal(0, .7, 3) + d; c2, _ = curve(rg, q, unit(a2 * [1, 1, .7] + UP * .15), L * .52, 3, .14)
            if detail: tube(w, c2, rb * .42 * np.array([1, .75, .5, .25]), 4, H, .35)
            clumps.append((c2[-1], H * .108 * rg.uniform(.8, 1.2)))
    top = np.mean([c for c, _ in clumps], 0); R0 = np.array([H * spread * .78, H * spread * .78, H * .25]); gold = 2.39996
    for i in range(15): z = 1 - 1.45 * (i + .5) / 15; r_ = np.sqrt(max(0, 1 - z * z)); clumps.append((top + np.array([r_ * np.cos(i * gold), r_ * np.sin(i * gold), z]) * R0 * rg.uniform(.75, 1.05), H * .13 * rg.uniform(.85, 1.2)))
    cc = np.mean([c for c, _ in clumps], 0); ext = np.max(np.abs(np.array([c for c, _ in clumps]) - cc), 0) + H * .12
    for c, r in clumps:
        for _ in range(int(19 * dens * (1 if detail else .38))):
            o = unit(rg.normal(size=3)) * rg.random()**.4; o[2] *= .72; q = c + o * r; d = unit(o * [1, 1, .6] + rg.normal(0, .35, 3) + UP * .05); up = unit(o + UP * .6 + rg.normal(0, .3, 3)); cen = c * .45 + cc * .55 - [0, 0, r * .4]; card(l, q, d, up, sz * H / 11 * (1 if detail else 1.75) * rg.uniform(.75, 1.2), H, cen, np.maximum(ext * .55 + r * .5, .1), rg, .16, aspect)
    return w, l


def shrub(seed, H, detail, sz=.55):
    rg = np.random.default_rng(seed); w, l = Mesh(), Mesh(); c = np.array([0, 0, H * .30]); ra = np.array([H * .75, H * .75, H * .62])
    for i in range(5): a = i * 1.26 + rg.random(); b, _ = curve(rg, (0, 0, -.1), unit(np.array([np.cos(a) * .7, np.sin(a) * .7, 1])), H * .8, 3, .1); tube(w, b, H * .022 * np.array([1, .8, .55, .25]), 4 if detail else 3, H, .4)
    for _ in range(int(62 if detail else 22)): o = unit(rg.normal(size=3)) * rg.uniform(.45, 1); o[2] = abs(o[2]); d = unit(o + rg.normal(0, .3, 3) + UP * .3); card(l, c + o * ra * .72, d, UP + o * .6 + rg.normal(0, .3, 3), sz * (1 if detail else 1.5) * rg.uniform(.75, 1.2), H, c, ra, rg, .16)
    return w, l


# ------------------------------------------------------------------ leaf textures
def leaf(src, out, fn=lambda c, r: c):
    im = np.asarray(Image.open(f'{SRC}/leaves/{src}_color.png').convert('RGBA').resize((512, 512), Image.LANCZOS), float) / 255; a = im[..., 3]; i = ndi.distance_transform_edt(a < .75, return_distances=False, return_indices=True); c = im[..., :3][i[0], i[1]]; c = np.clip(fn(c, np.random.default_rng(1)), 0, 1); Image.fromarray((np.dstack([c, np.clip(a * 1.25, 0, 1)]) * 255).astype('u1')).save(f'{WORK}/{out}.png'); return bl.material(out, img=f'{WORK}/{out}.png', alpha='MASK', rough=.62, double=True)


def bark(n): return bl.material(f'bark_{n}', img=f'{SRC}/bark/{n}_color_1k.jpg', normal=f'{SRC}/bark/{n}_normal_1k.jpg', rough=.9)


g = lambda c: c @ np.array([.3, .59, .11])
mix = lambda c, sat, mul: (g(c)[..., None] + (c - g(c)[..., None]) * sat) * np.array(mul)
bl.reset()
L = {'pine': leaf('pine', 'leaf_pine', lambda c, r: mix(c, .78, (.62, .74, .72))), 'fir': leaf('pine', 'leaf_fir', lambda c, r: mix(c, .62, (.45, .60, .60))), 'oak': leaf('oak', 'leaf_oak', lambda c, r: mix(c, .85, (.78, .80, .62))), 'ash': leaf('ash', 'leaf_ash', lambda c, r: mix(c, .85, (.80, .85, .62))),
     'maple': leaf('aspen', 'leaf_maple', lambda c, r: np.clip(g(c)[..., None], .05, 1)**1.15 * np.array([1.28, .27, .13]) + .02)}
B = {k: bark(k) for k in ('pine', 'oak', 'willow')}
SPEC = [('pineA', lambda d: pine(3, 11, .16, d), 'pine', 'pine'), ('pineB', lambda d: pine(9, 8.5, .34, d), 'pine', 'pine'), ('pineC', lambda d: pine(21, 14, .10, d), 'pine', 'pine'), ('bonsai', lambda d: pine(5, 4.6, .62, d, .8), 'pine', 'pine'),
        ('firA', lambda d: fir(2, 19, d), 'pine', 'fir'), ('firB', lambda d: fir(7, 14, d), 'pine', 'fir'), ('oakA', lambda d: broad(4, 13, .34, d), 'oak', 'oak'), ('ashA', lambda d: broad(11, 11, .30, d, 1., 1.0), 'willow', 'ash'), ('ashB', lambda d: broad(18, 15, .30, d, 1., .95), 'willow', 'ash'),
        ('mapleA', lambda d: broad(6, 8.5, .40, d, .85, .95, 1.15, .22), 'willow', 'maple'), ('mapleB', lambda d: broad(13, 6.5, .42, d, .85, 1.0, 1.1, .30), 'willow', 'maple'), ('shrubA', lambda d: shrub(2, 1.3, d), 'willow', 'ash'), ('shrubB', lambda d: shrub(5, 1.0, d, .5), 'willow', 'oak')]
objs = []
for name, fn, bk, lf in SPEC:
    for lod, det in ((0, True), (1, False)):
        t = 0
        for part, me, mat in zip(('wood', 'leaf'), fn(det), (B[bk], L[lf])):
            v, f, u, c, n = me.done(); o = bl.mesh(f'{name}_{part}_lod{lod}', v, f, u[f.ravel()], mat, colors=c); o.data.normals_split_custom_set_from_vertices([tuple(x) for x in n]); objs.append(o); t += len(f) * 2
        print(name, lod, t)
bl.export(OUT, objs, vcol='ACTIVE')
if len(sys.argv) > 4:
    from collections import OrderedDict
    for lod in (0, 1):
        for o in objs: o.hide_render = not o.name.endswith(str(lod))
        x = 0
        for name, *_ in SPEC:
            for p in ('wood', 'leaf'): bpy.data.objects[f'{name}_{p}_lod{lod}'].location = (x, 0, 0)
            x += 9.5 if 'shrub' not in name else 4
        bl.render(f'{WORK}/flora{lod}.png', [(10, 6, 130)], size=(1700, 340), target=(x / 2 - 4, 0, 8), lens=36, samples=8)
