"""Timber architecture: pavilion, halls, pagodas, gate, bridges, stone lantern. Tiled sweeping roofs, brackets, lattice walls, railings.
usage: python arch.py <tex dir (textures.py output)> <meta.json> <out.glb> <workdir> [preview]"""
import json
import sys
import numpy as np
from PIL import Image
import bpy
import bl

TEX, META, OUT, WORK = sys.argv[1:5]
PI = np.pi; rot = lambda a: np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1.]])
UVK = {'wood': 1.4, 'planks': 2.2, 'stone': 2.6, 'lacquer': 1.4, 'tile': 1.8, 'lattice': 1., 'gold': 1., 'glow': 1., 'ridge': 1.}


class B:
    """Geometry accumulator per material; quads only."""
    def __init__(s): s.p = {}
    def add(s, mat, v, f, u): s.p.setdefault(mat, []).append((np.asarray(v, float), np.asarray(f), np.asarray(u, float)))
    def box(s, mat, c, d, a=0., tilt=None, uv=None):
        d = np.array(d, float) / 2; R = rot(a) if tilt is None else rot(a) @ tilt; V, F, U, k = [], [], [], uv or UVK[mat]
        for ax in range(3):
            for sg in (-1, 1):
                i, j = (ax + 1) % 3, (ax + 2) % 3
                q = np.zeros((4, 3)); q[:, ax] = sg * d[ax]; q[:, i] = np.array([-1, 1, 1, -1]) * d[i] * sg; q[:, j] = np.array([-1, -1, 1, 1]) * d[j]; l = (i, j) if d[i] >= d[j] else (j, i)
                if ax != 2 and mat in ('stone', 'lattice'): l = (j, i) if i == 2 else (i, j)
                U.append(np.stack([q[:, l[0]], q[:, l[1]]], 1) / k + (np.array(c)[[0, 1]].sum() * .37 if mat != 'stone' else 0)); F.append(np.arange(4) + len(V) * 4); V.append(q)
        s.add(mat, np.concatenate(V) @ R.T + c, F, np.concatenate(U))
    def lathe(s, mat, c, prof, n=12, squash=1.):
        t = np.linspace(0, 2 * PI, n + 1); pr = np.array(prof, float); v = np.stack([pr[:, :1] * np.cos(t), pr[:, :1] * np.sin(t) * squash, np.repeat(pr[:, 1:], n + 1, 1)], -1).reshape(-1, 3) + c; m = n + 1; k = UVK[mat]; circ = max(1, round(2 * PI * pr[:, 0].max() / k))
        s.add(mat, v, [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(len(pr) - 1) for j in range(n)], np.stack([np.tile(t / 2 / PI * circ, len(pr)), np.repeat(pr[:, 1] / k, m)], 1))
    def col(s, mat, c, r, h, n=12): s.lathe(mat, c, [(r, 0), (r, h)], n)
    def beam(s, mat, a, b, w, h): a, b = np.array(a, float), np.array(b, float); d = b - a; L = np.linalg.norm(d); x = d / L; y = np.cross([0, 0, 1], x); y /= np.linalg.norm(y); s.box(mat, (a + b) / 2, (L, w, h), 0, np.stack([x, y, np.cross(x, y)], 1))
    def pipe(s, mat, pts, r, n=7):
        pts = np.array(pts, float); r = np.broadcast_to(r, len(pts)); d = np.gradient(pts, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); a = np.cross(d, [0, 0, 1]); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(d, a); t = np.linspace(0, 2 * PI, n + 1); v = pts[:, None] + (a[:, None] * np.cos(t)[None, :, None] + b[:, None] * np.sin(t)[None, :, None]) * r[:, None, None]; m = n + 1
        s.add(mat, v.reshape(-1, 3), [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(len(pts) - 1) for j in range(n)], np.stack([np.tile(t / 6.28, len(pts)), np.repeat(np.arange(len(pts)) * .5, m)], 1))
    def put(s, o, c, a=0.):
        for m, l in o.p.items():
            for v, f, u in l: s.add(m, v @ rot(a).T + c, f, u)


ngon = lambda n, r, a0: np.array([[np.cos(a0 + i * 2 * PI / n) * r, np.sin(a0 + i * 2 * PI / n) * r] for i in range(n)])
rect = lambda w, d: np.array([[w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]])


def roof(b, outer, inner, z, H, lift, det, rafters=True):
    """Sweeping tiled roof between an outer eave polygon and an inner polygon (ridge, apex or upper storey)."""
    n = len(outer); S_, T_ = (20, 9) if det else (8, 4); s = np.linspace(0, 1, S_ + 1); t = np.linspace(0, 1, T_ + 1); sg, tg = np.meshgrid(s, t); cen = outer.mean(0)
    for i in range(n):
        o0, o1, i0, i1 = outer[i], outer[(i + 1) % n], inner[i], inner[(i + 1) % n]; L = np.linalg.norm(o1 - o0); c = np.abs(2 * sg - 1); up_ = lift * c**4.5 * (1 - tg)**2; ext = 1 + .055 * c**4 * (1 - tg)
        ou = o0 + (o1 - o0) * sg[..., None]; ou = cen + (ou - cen) * ext[..., None]; p = ou * (1 - tg[..., None]) + (i0 + (i1 - i0) * sg[..., None]) * tg[..., None]; hz = z + H * (.50 * tg + .50 * tg**2.0) + up_; v = np.dstack([p, hz]); run = np.linalg.norm((i0 + i1 - o0 - o1) / 2); sl = np.hypot(run, H)
        u = np.stack([((p - o0) @ ((o1 - o0) / L)) / UVK['tile'], tg * sl / UVK['tile']], -1); m = S_ + 1; F = [(a * m + j, a * m + j + 1, (a + 1) * m + j + 1, (a + 1) * m + j) for a in range(T_) for j in range(S_)]; b.add('tile', v.reshape(-1, 3), F, u.reshape(-1, 2))
        w = v - [0, 0, .20]; b.add('planks', w.reshape(-1, 3), [f[::-1] for f in F], u.reshape(-1, 2)); e = np.concatenate([w[0], v[0]]); b.add('ridge', e, [(j, j + 1, m + j + 1, m + j) for j in range(S_)], np.stack([np.tile(s * L, 2), np.repeat([0, 1], m)], 1))
        b.pipe('ridge', [v[k, 0] + [0, 0, .10] for k in range(T_, -1, -1)] + [v[0, 0] + np.append((v[0, 0] - v[1, 0])[:2] * .35, .34 * lift + .22)], np.append(np.full(T_ + 1, .15), .05), 7 if det else 4)
        if det:
            nrm = np.array([(o1 - o0)[1], -(o1 - o0)[0]]) / L
            for k in range(int(L / .30)): q = (k + .5) * .30; x = q / L; cc = abs(2 * x - 1); pz = z + lift * cc**4.5; pp = cen + (o0 + (o1 - o0) * x - cen) * (1 + .055 * cc**4); b.lathe('ridge', np.append(pp + nrm * .02, pz - .05), [(.085, -.06), (.085, .10), (.001, .12)], 6)
            if rafters:
                for k in range(int(L / .55)): x = (k + .5) / int(L / .55); a = np.array([np.interp(x, s, v[0][:, c_]) for c_ in range(3)]); e_ = np.array([np.interp(x, s, v[min(4, T_)][:, c_]) for c_ in range(3)]); b.beam('wood', a + (e_ - a) * .04 - [0, 0, .28], a + (e_ - a) * .95 - [0, 0, .28], .11, .13)
    r0 = np.array(inner)
    if np.linalg.norm(r0[0] - r0[1]) > .5 or np.linalg.norm(r0[1] - r0[2]) > .5:
        far = max(((a, c) for a in r0 for c in r0), key=lambda q: np.linalg.norm(q[0] - q[1])); return far


def ridge(b, a, c, z, det):
    a, c = np.append(a, z), np.append(c, z); d = (c - a) / np.linalg.norm(c - a); b.beam('ridge', a - d * .2 + [0, 0, .20], c + d * .2 + [0, 0, .20], .30, .52); b.beam('ridge', a - d * .3 + [0, 0, .50], c + d * .3 + [0, 0, .50], .38, .10)
    for p, s in ((a, -1), (c, 1)): b.pipe('ridge', [p + d * s * (.15 + .5 * x) + [0, 0, .35 + 1.0 * x**.6 + .35 * x**3] - d * s * .75 * x**2.4 for x in np.linspace(0, 1, 7)], [.24, .22, .19, .16, .12, .08, .03], 7 if det else 4)


def finial(b, z, k=1.): b.lathe('gold', [0, 0, z], np.array([(.42, -.15), (.46, .05), (.22, .18), (.18, .30), (.34, .48), (.38, .66), (.28, .86), (.10, 1.0), (.09, 1.25), (.17, 1.36), (.14, 1.5), (.03, 1.75), (.001, 2.0)]) * k, 12)


def bracket(b, c, a, k=1.):
    R = rot(a)
    for i, (w, h) in enumerate(((.42, 0), (.78, .20), (1.15, .40))): b.box('wood', c + np.array([0, 0, h * k + .08 * k]), (.24 * k, w * k, .15 * k), a); b.box('wood', c + np.array([0, 0, h * k + .08 * k]) + R @ [w * .28 * k, 0, 0], (w * .62 * k, .17 * k, .15 * k), a)


def rail(b, a, c, z, det, h=.95, mat='wood'):
    a, c = np.append(a, z), np.append(c, z); L = np.linalg.norm(c - a); d = (c - a) / L; n = max(1, round(L / 1.9))
    for k in range(n + 1): p = a + d * L * k / n; b.box(mat, p + [0, 0, h * .55], (.15, .15, h * 1.1), np.arctan2(d[1], d[0])); b.lathe('gold' if det else mat, p + [0, 0, h * 1.1], [(.08, 0), (.10, .05), (.05, .12), (.001, .16)], 6)
    for q, t in ((h * .95, .10), (h * .62, .06), (h * .16, .08)): b.beam(mat, a + [0, 0, q], c + [0, 0, q], t, t)
    if det:
        for k in range(int(L / .32)): p = a + d * (k + .5) * L / int(L / .32); b.box(mat, p + [0, 0, h * .40], (.045, .045, h * .46), np.arctan2(d[1], d[0]))


def plinth(b, poly, z0, z1, steps=()):
    """Stone platform going well below grade so it always meets the terrain."""
    n = len(poly); cen = poly.mean(0); up_ = cen + (poly - cen) * 1.035
    for i in range(n):
        for q, a, c in ((poly, z0, z1 - .22), (up_, z1 - .22, z1)):
            p0, p1 = q[i], q[(i + 1) % n]; L = np.linalg.norm(p1 - p0); b.add('stone', [[*p0, a], [*p1, a], [*p1, c], [*p0, c]], [(0, 1, 2, 3)], np.array([[0, a], [L, a], [L, c], [0, c]]) / UVK['stone'])
    k = len(up_); c = np.append(cen, z1); V = [np.append(p, z1) for p in up_] + [c]; F = [(i, (i + 1) % k, k, k) for i in range(k)]; 
    for i in range(k): m_ = (V[i] + V[(i + 1) % k]) / 2; b.add('stone', [V[i], m_, V[(i + 1) % k], c], [(0, 1, 2, 3)], np.array([q[:2] for q in (V[i], m_, V[(i + 1) % k], c)]) / UVK['stone'])
    for (x, y), a, w, drop in steps:
        x, y = cen + (np.array([x, y]) - cen) * 1.035
        ns = int(drop / .19) + 1; d = np.array([np.cos(a), np.sin(a), 0])
        for j in range(ns): b.box('stone', np.array([x, y, z1 - .19 * (j + 1) - .4 + .095]) + d * (.36 * j + .18), (.36, w, .8), a)
        for sg in (-1, 1): sd = np.array([-np.sin(a), np.cos(a), 0]) * sg * (w / 2 + .22); p = np.array([x, y, 0]) + sd; b.beam('stone', p + [0, 0, z1 - .12], p + d * .36 * ns + [0, 0, z1 - .12 - .19 * ns], .36, .5)


def storey(b, w, d, z, h, nx, ny, det, walls=True, door=True, r=.21):
    xs, ys = np.linspace(-w / 2, w / 2, nx + 1), np.linspace(-d / 2, d / 2, ny + 1); per = [(x, y) for x in xs for y in ys if abs(abs(x) - w / 2) < 1e-6 or abs(abs(y) - d / 2) < 1e-6]
    for x, y in per:
        b.col('lacquer', [x, y, z], r, h, 12 if det else 6); b.lathe('stone', [x, y, z], [(r * 1.7, 0), (r * 1.7, .12), (r * 1.25, .24), (r, .25)], 10 if det else 6)
        if det: a = np.arctan2(np.sign(y) * (abs(abs(y) - d / 2) < 1e-6), np.sign(x) * (abs(abs(x) - w / 2) < 1e-6)); bracket(b, np.array([x, y, z + h]), a)
    for y in (-d / 2, d / 2):
        for q, t in ((h - .18, .36), (h - .75, .18)): b.beam('wood', [-w / 2 - .4, y, z + q], [w / 2 + .4, y, z + q], .20, t)
    for x in (-w / 2, w / 2):
        for q, t in ((h - .18, .36), (h - .75, .18)): b.beam('wood', [x, -d / 2 - .4, z + q], [x, d / 2 + .4, z + q], .20, t)
    if walls:
        def bay(p0, p1, op):
            p0, p1 = np.array(p0), np.array(p1); L = np.linalg.norm(p1 - p0) - 2 * r; c = (p0 + p1) / 2; a = np.arctan2(*(p1 - p0)[::-1]); q = np.append(c, 0)
            if op: return
            b.box('wood', q + [0, 0, z + .45], (L, .14, .9), a); H = h - .85 - .9; k = max(1, round(L / 1.05)); x = np.linspace(-L / 2, L / 2, k + 1); dr = np.array([np.cos(a), np.sin(a), 0])
            for i in range(k): m = q + dr * (x[i] + x[i + 1]) / 2 + [0, 0, z + .9 + H / 2]; w_ = L / k; n_ = np.array([-dr[1], dr[0], 0]); e = dr * w_ / 2; g = np.array([0, 0, H / 2]); [b.add('lattice', [m + n_ * o * .05 - e * o - g, m + n_ * o * .05 + e * o - g, m + n_ * o * .05 + e * o + g, m + n_ * o * .05 - e * o + g], [(3, 2, 1, 0)], [[0, 0], [1, 0], [1, H / w_], [0, H / w_]]) for o in (1, -1)]
            for xx in x: b.box('wood', q + dr * xx + [0, 0, z + .9 + H / 2], (.09, .15, H), a)
        for i in range(nx): op = door and i == nx // 2; bay((xs[i], -d / 2), (xs[i + 1], -d / 2), op); bay((xs[i], d / 2), (xs[i + 1], d / 2), False)
        for i in range(ny): bay((-w / 2, ys[i]), (-w / 2, ys[i + 1]), False); bay((w / 2, ys[i]), (w / 2, ys[i + 1]), False)


def lantern_hang(b, c, det): b.lathe('glow', c, [(.10, -.42), (.17, -.34), (.19, -.16), (.17, 0), (.10, .06)], 10 if det else 6); b.lathe('wood', c, [(.12, -.46), (.12, -.42)], 6); b.lathe('gold', c, [(.12, .06), (.02, .14), (.015, .5)], 6)


def pavilion(det):
    b = B(); n = 6; a0 = PI / 6; plinth(b, ngon(n, 6.2, a0), -3, .9, [((np.cos(a) * 5.45, np.sin(a) * 5.45), a, 2.6, 1.6) for a in (-PI / 2, PI / 2)]); P = ngon(n, 4.6, a0); z, h = .9, 4.0
    for i, p in enumerate(P):
        q = P[(i + 1) % n]; a = np.arctan2(p[1], p[0]); b.col('lacquer', [*p, z], .22, h, 14 if det else 6); b.lathe('stone', [*p, z], [(.38, 0), (.38, .14), (.27, .26), (.22, .27)], 12)
        for g, t in ((h - .2, .38), (h - .8, .18)): b.beam('wood', [*p, z + g], [*q, z + g], .2, t)
        if det:
            bracket(b, np.array([*p, z + h]), a); m = (p + q) / 2; bracket(b, np.array([*m, z + h]), np.arctan2(m[1], m[0]), .8)
            for k in range(9): f = (k + .5) / 9; c = p + (q - p) * f; b.box('wood', [*c, z + h - .5], (.05, .05, .42), np.arctan2(*(q - p)[::-1]))
        if i not in (1, 4): rail(b, p, q, z, det, .55); b.beam('wood', [*(p * .95), z + .50], [*(q * .95), z + .50], .46, .07)
        lantern_hang(b, np.array([*(p * 1.32), z + h + .05]), det)
    roof(b, ngon(n, 7.3, a0), ngon(n, 2.6, a0), z + h + .55, 1.9, 1.05, det)
    Q = ngon(n, 2.7, a0)
    for i in range(n): b.col('lacquer', [*(Q[i] * .9), z + h + 2.0], .15, 1.7, 8 if det else 5); b.beam('wood', [*(Q[i] * .9), z + h + 3.5], [*(Q[(i + 1) % n] * .9), z + h + 3.5], .16, .3); p0, p1 = Q[i] * .86, Q[(i + 1) % n] * .86; b.add('lattice', [[*p0, z + h + 2.2], [*p1, z + h + 2.2], [*p1, z + h + 3.4], [*p0, z + h + 3.4]], [(0, 1, 2, 3)], [[0, 0], [2, 0], [2, 1.2], [0, 1.2]])
    roof(b, ngon(n, 4.6, a0), ngon(n, .15, a0), z + h + 3.7, 2.6, .85, det); finial(b, z + h + 6.35, 1.0); b.lathe('stone', [0, 0, z], [(.75, 0), (.55, .12), (.42, .3), (.42, .62), (.95, .70), (.95, .82), (.001, .82)], 14)
    for i in range(4): a = i * PI / 2 + .78; b.lathe('stone', [np.cos(a) * 1.7, np.sin(a) * 1.7, z], [(.24, 0), (.32, .2), (.28, .44), (.001, .44)], 10)
    return b


def hall(det, w=17., d=10.5, two=True, nx=5, ny=3):
    b = B(); plinth(b, rect(w + 6, d + 6), -5, 1.6, [((0, -(d + 6) / 2), -PI / 2, 5., 3.2), ((0, (d + 6) / 2), PI / 2, 3., 3.2)]); z, h = 1.6, 4.4; storey(b, w, d, z, h, nx, ny, det)
    c = rect(w + 5.4, d + 5.4)
    for i in range(4):
        p, q = c[i], c[(i + 1) % 4]
        if i in (1, 3): m = (p + q) / 2; u = (q - p) / np.linalg.norm(q - p); rail(b, p, m - u * 2.7, z, det); rail(b, m + u * 2.7, q, z, det)
        else: rail(b, p, q, z, det)
    if two:
        W, D = w * .74, d * .70; roof(b, rect(w + 4.6, d + 4.6), rect(W + .5, D + .5), z + h + .55, 1.9, 1.15, det); z2 = z + h + 2.3; k = rect(W + 1.7, D + 1.7); b.box('planks', [0, 0, z2 - .02], (W + 2.0, D + 2.0, .16)); [rail(b, k[i], k[(i + 1) % 4], z2, det, .8) for i in range(4)]; storey(b, W, D, z2, 3.1, max(3, nx - 2), 2, det, door=False, r=.18); w_, d_, zt = W, D, z2 + 3.1
    else: w_, d_, zt = w, d, z + h
    far = roof(b, rect(w_ + 4.4, d_ + 4.4), rect(max(w_ - d_ * .62, 1.), .05), zt + .5, d_ * .42 + 1.2, 1.2, det); ridge(b, *far, zt + .5 + d_ * .42 + 1.2, det)
    for x in (-w / 2 + 1, w / 2 - 1): lantern_hang(b, np.array([x, -d / 2 - 1.1, z + h - .1]), det)
    return b


def pagoda(det, tiers=5, w=8.4):
    b = B(); plinth(b, rect(w + 5, w + 5), -6, 1.8, [((0, -(w + 5) / 2), -PI / 2, 3.4, 3.4)]); z = 1.8; k = rect(w + 4.4, w + 4.4)
    for i in range(4):
        p, q = k[i], k[(i + 1) % 4]
        if i == 3: m = (p + q) / 2; u = (q - p) / np.linalg.norm(q - p); rail(b, p, m - u * 1.9, z, det); rail(b, m + u * 1.9, q, z, det)
        else: rail(b, p, q, z, det)
    for t in range(tiers):
        W = w * (1 - .115 * t); h = 3.7 - .28 * t; storey(b, W, W, z, h, 3, 3, det and t < 3, door=t == 0, r=.19 - .012 * t); W2 = w * (1 - .115 * (t + 1))
        if t < tiers - 1:
            roof(b, rect(W + 3.5, W + 3.5), rect(W2 + .4, W2 + .4), z + h + .45, 1.25, .95, det, t < 3); z += h + 1.75; q = rect(W2 + 1.25, W2 + 1.25); b.box('planks', [0, 0, z - .06], (W2 + 1.5, W2 + 1.5, .14)); [rail(b, q[i], q[(i + 1) % 4], z, det and t < 2, .7) for i in range(4)]
        else: roof(b, rect(W + 3.6, W + 3.6), rect(.1, .1), z + h + .45, 3.0, 1.0, det); finial(b, z + h + 3.5, 1.5)
    return b


def gate(det):
    b = B(); plinth(b, rect(11.5, 4.6), -4, .5, [((0, -2.3), -PI / 2, 4.6, 1.2), ((0, 2.3), PI / 2, 4.6, 1.2)]); z = .5
    for x, h in ((-4.4, 4.6), (-2.3, 6.0), (2.3, 6.0), (4.4, 4.6)): b.col('lacquer', [x, 0, z], .27, h, 14 if det else 6); b.lathe('stone', [x, 0, z], [(.62, 0), (.62, .3), (.45, .8), (.28, .9)], 10); [b.beam('wood', [x, s * 1.3, z + .1], [x, s * .15, z + 2.2], .16, .16) for s in (-1, 1)]
    for x0, x1, h in ((-4.9, -2.3, 4.2), (2.3, 4.9, 4.2), (-2.8, 2.8, 5.6), (-2.8, 2.8, 4.7)): b.beam('wood', [x0, 0, z + h], [x1, 0, z + h], .26, .40)
    b.box('lattice', [0, 0, z + 5.15], (4.3, .06, .5))
    for x in (-2.3, 0, 2.3): bracket(b, np.array([x, 0, z + 6.0]), PI / 2, .9); bracket(b, np.array([x, 0, z + 6.0]), -PI / 2, .9)
    f = roof(b, rect(7.4, 3.6), rect(5.2, .05), z + 6.5, 1.5, .85, det); ridge(b, *f, z + 8.0, det)
    for s in (-1, 1): r_ = rect(3.6, 3.0) + [s * 3.75, 0]; q = rect(2.0, .05) + [s * 3.75, 0]; f = roof(b, r_, q, z + 4.6, 1.1, .6, det); ridge(b, *f, z + 5.7, det); lantern_hang(b, np.array([s * 3.35, 0, z + 3.9]), det)
    return b


def lantern(det):
    b = B(); b.lathe('stone', [0, 0, 0], [(.42, -.6), (.42, .12), (.30, .22), (.16, .30), (.14, .95), (.20, 1.05), (.36, 1.15), (.36, 1.24)], 8); b.lathe('glow', [0, 0, 1.24], [(.20, 0), (.20, .36)], 8)
    for i in range(4): a = i * PI / 2 + PI / 4; b.box('stone', [np.cos(a) * .25, np.sin(a) * .25, 1.42], (.09, .09, .38), a)
    b.lathe('stone', [0, 0, 1.6], [(.52, .0), (.54, .06), (.30, .22), (.12, .32), (.10, .40), (.14, .48), (.001, .62)], 8); return b


def bridge(det, L, arch):
    """Timber arch bridge along +x (0..L), deck z follows a shallow arch; stone piers descend to the river bed."""
    b = B(); n = int(L / 2); x = np.linspace(-3, L + 3, n + 1); zf = lambda x: arch * np.sin(np.clip(x / L, 0, 1) * PI)**.9 + .25; W = 4.2; p = np.stack([x, zf(x)], 1)
    for i in range(n):
        a, c = p[i], p[i + 1]; b.beam('planks', [a[0], 0, a[1]], [c[0] + .02, 0, c[1]], W, .16)
        for y in (-W / 2 + .2, 0, W / 2 - .2): b.beam('wood', [a[0], y, a[1] - .28], [c[0], y, c[1] - .28], .28, .42)
        for y in (-W / 2 + .1, W / 2 - .1):
            for q, t in ((1.05, .13), (.62, .07), (.24, .07)): b.beam('lacquer', [a[0], y, a[1] + q], [c[0], y, c[1] + q], t, t)
            b.box('lacquer', [a[0], y, a[1] + .60], (.17, .17, 1.25)); b.lathe('gold', [a[0], y, a[1] + 1.22], [(.09, 0), (.12, .06), (.06, .15), (.001, .2)], 7)
            if det: [b.box('lacquer', [a[0] + (c[0] - a[0]) * k / 4, y, a[1] + (c[1] - a[1]) * k / 4 + .43], (.05, .05, .4)) for k in (1, 2, 3)]
    np_ = max(2, round(L / 15))
    for i in range(1, np_): X = L * i / np_; z = zf(X) - .5; b.box('stone', [X, 0, z - 7.5], (2.0, W * .85, 15)); b.box('stone', [X, 0, z - .1], (2.6, W * 1.05, .5)); [b.beam('wood', [X, y, z - 2.6], [X + s * 4.2, y, zf(X + s * 4.2) - .5], .26, .30) for s in (-1, 1) for y in (-1.5, 1.5)]
    return b


# ------------------------------------------------------------------ materials
def procedural():
    n = 512; y, x = np.mgrid[0:n, 0:n] / n; c = 6; r = 6; u = (x * c) % 1; v = (y * r) % 1; cover = np.sqrt(np.clip(1 - ((u - .5) / .30)**2, 0, 1)); pan = .32 * ((u - .5) * 2)**2; h = np.where(np.abs(u - .5) < .30, .35 + .65 * cover, pan) + .16 * v; id_ = np.random.default_rng(2).normal(0, 1, (r, c))[(y * r).astype(int) % r, (x * c).astype(int) % c]; edge = np.exp(-(1 - v) * 22)
    ph = np.asarray(Image.open(f'{TEX}/stone.webp').convert('L').resize((n, n)), float) / 255; sh = (.35 + .65 * np.clip(h, 0, 1)) * (1 - .55 * edge) * (1 + .10 * id_) * (.80 + .5 * ph); base = np.array([.215, .262, .285]); moss = np.clip(.75 - h * 1.1 + (ph - .4) * .8, 0, 1)[..., None] * .35; col = sh[..., None] * base * 1.25 * (1 - moss) + np.array([.15, .19, .08]) * moss
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 9; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 9; nm = np.stack([-dx, dy, np.ones_like(h)], -1); nm /= np.linalg.norm(nm, axis=-1, keepdims=True); sv = lambda a, f: (Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).save(f'{WORK}/{f}.png'), f'{WORK}/{f}.png')[1]
    out = {'tile': (sv(col, 'tile'), sv(nm * .5 + .5, 'tile_n'))}; m = 256; y, x = np.mgrid[0:m, 0:m] / m; g = np.zeros((m, m)); 
    for k in range(9): g = np.maximum(g, (np.abs(x - k / 8) < .016)); g = np.maximum(g, (np.abs(y - k / 8) < .016))
    g = np.maximum(g, ((np.abs(np.abs(x - .5) + np.abs(y - .5) - .30) < .018))); wd = np.asarray(Image.open(f'{TEX}/wood.webp').convert('RGB').resize((m, m)), float) / 255; pap = np.array([.72, .62, .45]) * (.92 + .1 * np.random.default_rng(1).random((m, m)))[..., None]; g = g[..., None]; out['lattice'] = (sv(pap * (1 - g) + wd * .8 * g, 'lattice'), sv(np.array([1., .62, .27]) * (1 - g), 'lattice_e')); return out


bl.reset(); png = lambda n: (Image.open(f'{TEX}/{n}.webp').save(f'{WORK}/{n}.png'), f'{WORK}/{n}.png')[1]; px = procedural()
w_ = np.asarray(Image.open(f'{TEX}/wood.webp'), float) / 255; g_ = (w_ @ [.3, .59, .11]) / .19; Image.fromarray((np.clip(np.array([.29, .085, .055]) * (.65 + .35 * g_[..., None]), 0, 1) * 255).astype('u1')).save(f'{WORK}/lacquer.png')
M = {k: bl.material(k, img=png(k), normal=png(k + '_n'), orm=png(k + '_r')) for k in ('wood', 'planks', 'stone')}
M |= {'lacquer': bl.material('lacquer', img=f'{WORK}/lacquer.png', normal=f'{WORK}/wood_n.png', rough=.42), 'tile': bl.material('tile', img=px['tile'][0], normal=px['tile'][1], rough=.72), 'lattice': bl.material('lattice', img=px['lattice'][0], rough=.8), 'gold': bl.material('gold', (.62, .42, .16), .35, 1.), 'glow': bl.material('glow', (1., .72, .38), .6, emit=(1., .55, .2)), 'ridge': bl.material('ridge', (.105, .125, .135), .75)}
meta = json.load(open(META)); br = [np.hypot(q[2] - q[0], q[3] - q[1]) for q in meta['bridges']]
SPEC = {'pavilion': pavilion, 'hall': hall, 'hallS': lambda d: hall(d, 11, 8, False, 3, 2), 'pagoda': pagoda, 'pagodaS': lambda d: pagoda(d, 3, 7.), 'gate': gate, 'lantern': lantern, **{f'bridge{i}': (lambda d, L=L: bridge(d, L, L * .045)) for i, L in enumerate(br)}}
objs = []
for name, fn in SPEC.items():
    for lod, det in ((0, True), (1, False)):
        g, t = fn(det), 0
        for mat, parts in g.p.items():
            k, V, F, U = 0, [], [], []
            for v, f, u in parts: V.append(v); F.append(np.asarray(f) + k); U.append(u[np.asarray(f)].reshape(-1, 2)); k += len(v)
            F = np.concatenate(F); smooth = mat in ('tile', 'lacquer', 'gold', 'ridge', 'glow'); o = bl.mesh(f'{name}_{mat}_lod{lod}', np.concatenate(V), F, np.concatenate(U), M[mat], smooth=smooth); t += len(F) * 2
            if smooth: o.data.set_sharp_from_angle(angle=.9)
            objs.append(o)
        print(name, lod, t)
bl.export(OUT, objs, vcol='NONE')
if len(sys.argv) > 5:
    x = 0
    for o in objs: o.hide_render = not o.name.endswith('0') or 'bridge2' in o.name or 'bridge0' in o.name
    for name, dx, y in (('pavilion', 16, 0), ('hall', 24, 0), ('hallS', 20, 0), ('pagoda', 18, 0), ('pagodaS', 15, 0), ('gate', 10, 0), ('lantern', 1, 0), ('bridge1', 0, -45)):
        for o in objs:
            if o.name.split('_')[0] == name: o.location = (x if name != 'bridge1' else 10, -y if name != 'bridge1' else -30, 0)
        x += dx
    bl.render(f'{WORK}/arch.png', [(-18, 12, 150)], size=(1900, 640), target=(46, 0, 7), lens=50, samples=14); bl.render(f'{WORK}/arch2.png', [(-25, 4, 30, (0, 0, 5)), (-25, 5, 42, (16, 0, 6))], size=(800, 600), lens=45, samples=14)
