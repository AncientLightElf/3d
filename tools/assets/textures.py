"""Packs CC0 photo textures (Poly Haven / ambientCG) into the terrain layer maps and building textures.
usage: python -I textures.py <aframe-enviropacks/package/asset> <ez-tree/package> <out dir>
Layer maps: *_a.webp = albedo.rgb + height, *_n.webp = normal.xy, roughness (b), ao (a)."""
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ENV, EZ, OUT = sys.argv[1:4]; N = 1024; os.makedirs(OUT, exist_ok=True)
lin = lambda x: np.asarray(x, float) / 255


def load(p, n=N, mode='RGB'): return lin(Image.open(p).convert(mode).resize((n, n), Image.LANCZOS))
def blur(a, s): return ndi.gaussian_filter(a, (s, s) + (0,) * (a.ndim - 2), mode='wrap')
def norm01(a): lo, hi = np.percentile(a, (1, 99)); return np.clip((a - lo) / (hi - lo), 0, 1)
def lum(a): return a @ np.array([.3, .59, .11])


def flatten(a, s=90, k=.85):
    """Removes large-scale brightness/hue blobs so the layer tiles without visible repetition."""
    m = a.mean((0, 1)); return np.clip(a * ((1 - k) + k * m / np.maximum(blur(a, s), .02)), 0, 1)


def tint(a, target, sat=1.0, con=1.0):
    g = lum(a)[..., None]; a = g + (a - g) * sat; m = a.mean((0, 1)); a = (a - m) * con + m
    return np.clip(a * (np.array(target) / np.maximum(a.mean((0, 1)), .01)), 0, 1)


def nrm(h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.stack([-dx, dy, np.ones_like(h)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)


def fbm(seed, base, octaves=5, n=N):
    out, amp = np.zeros((n, n)), 1.
    for o in range(octaves):
        f = base * 2**o
        if f >= n // 2: break
        g = np.random.default_rng(seed + o).standard_normal((f, f)); out += amp * ndi.zoom(g, n / f, order=3, mode='grid-wrap', grid_mode=True); amp *= .5
    return out / out.std()


def pack(name, alb, h, n, rough, ao):
    a = np.dstack([alb, np.clip(h, 0, 1)]); b = np.dstack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, np.clip(rough, 0, 1), np.clip(ao, 0, 1)])
    for s, x, q in (('a', a, 84), ('n', b, 88)): Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype('u1'), 'RGBA').save(f'{OUT}/{name}_{s}.webp', quality=q, alpha_quality=85, method=5, exact=True)


def photo(d, stem, n=N):
    p = f'{ENV}/{d}/{stem}_'; f = lambda k: next((p + k + e for e in ('_2k.jpg',) if os.path.exists(p + k + e)), None)
    nor = f('nor') or f('nor_gl'); c = load(f('diff'), n); nm = load(nor, n) * 2 - 1; r = load(f('rough'), n, 'L') if f('rough') else np.full((n, n), .85); ao = load(f('ao'), n, 'L') if f('ao') else np.ones((n, n))
    return c, nm / np.linalg.norm(nm, axis=-1, keepdims=True), r, ao


def scaled(a, k):
    """Tile the source k times into one layer for higher texel density."""
    n = a.shape[0] // k; im = np.stack([np.asarray(Image.fromarray(a[..., c].astype('f4')).resize((n, n), Image.LANCZOS)) for c in range(a.shape[2])], -1) if a.ndim == 3 else np.asarray(Image.fromarray(a.astype('f4')).resize((n, n), Image.LANCZOS))
    return np.tile(im, (k, k) + (1,) * (a.ndim - 2))


def add_n(a, b, k=1.):
    n = np.dstack([a[..., :2] + b[..., :2] * k, a[..., 2:]]); return n / np.linalg.norm(n, axis=-1, keepdims=True)


rock, rn, rr, rao = photo('rock_05_2k_jpg', 'rock_05'); moss, mn, mr, mao = photo('mossy_rock_2k_jpg', 'mossy_rock'); sand, sn, sr, sao = photo('sandstone_cracks_2k_jpg', 'sandstone_cracks')
soil, fn, fr, fao = photo('forrest_ground_03_2k_jpg', 'forrest_ground_03'); aer, an, ar, aao = photo('aerial_grass_rock_2k_jpg', 'aerial_grass_rock')
grass = load(f'{EZ}/src/app/public/grass.jpg'); dirt = load(f'{EZ}/src/app/public/dirt_color.jpg'); dn = load(f'{EZ}/src/app/public/dirt_normal.jpg') * 2 - 1

# 0 grass sward: photo turf + clumps
g = flatten(grass, 60); cl = fbm(1, 24, 4); h = norm01(blur(lum(g), .8) + cl * .02); c = tint(g, (.205, .255, .095), 1.25, 1.35) * (1 + .13 * cl[..., None] * np.array([1.2, 1, .6])); pack('grass', c, h, nrm(h, 2.2), .92 - .1 * h, .55 + .45 * h)
# 1 forest floor: dark soil with needles and litter
rg = np.random.default_rng(3); lit = Image.new('L', (N * 2, N * 2), 0)
from PIL import ImageDraw
d = ImageDraw.Draw(lit)
for _ in range(15000):
    x, y = rg.random(2) * N * 2; t = rg.random() * 6.28; l = rg.uniform(14, 40); v = int(rg.integers(110, 255))
    for ox in (-2 * N, 0, 2 * N): 
        for oy in (-2 * N, 0, 2 * N):
            if -60 < x + ox < 2 * N + 60 and -60 < y + oy < 2 * N + 60: d.line([(x + ox, y + oy), (x + ox + np.cos(t) * l, y + oy + np.sin(t) * l)], fill=v, width=2)
lit = lin(lit.resize((N, N), Image.LANCZOS)); c = tint(flatten(dirt), (.155, .12, .078), 1.1, 1.2); c = c * (1 - lit[..., None] * .7) + np.array([.31, .22, .125]) * lit[..., None] * .7
mo = np.clip(fbm(9, 10, 5) * .6 - .1, 0, 1)[..., None]; c = c * (1 - mo * .65) + tint(g, (.15, .19, .06), 1.2) * mo * .65; h = norm01(lum(flatten(dirt)) * .6 + lit * .5 + mo[..., 0] * .15); pack('forest', c, h, add_n(nrm(h, 2.2), dn, .5), .95 - .1 * lit, .6 + .4 * h)
# 2 cliff rock: grey limestone made of three photo scans at two scales
base = flatten(moss, 120, .7); gr = lum(base)[..., None]; c1 = gr + (base - gr) * .16; crack = norm01(-lum(flatten(sand, 40)) + .0)[..., None]; rk = lum(flatten(rock, 80))[..., None]
c = tint(c1 * .75 + rk * .45, (.40, .405, .395), 1.0, 1.25); strat = fbm(5, 4, 6); c = c * (1 - .38 * crack**2.2) * (1 + .07 * strat[..., None]) * np.array([1.0, .995, .97]); h = norm01(lum(c1) + .3 * lum(rock) - .35 * crack[..., 0]**2 + strat * .03)
pack('rock', c, h, add_n(add_n(mn, sn, .9), rn, .5), .80 + .12 * mr, mao * sao * (1 - .3 * crack[..., 0]**2))
# 3 mossy rock
c = tint(flatten(moss, 120, .6), (.215, .225, .13), 1.15, 1.15); h = norm01(lum(moss)); pack('moss', c, h, mn, .8 + .15 * mr, mao)
# 4 river gravel: voronoi pebbles tinted from the rock photos
k = 3400; pt = rg.random((k, 2)); from scipy.spatial import cKDTree
r_ = rg.uniform(.6, 1.4, k); t = cKDTree(pt, boxsize=1); yy, xx = np.mgrid[0:N, 0:N] / N; q = np.stack([xx, yy], -1).reshape(-1, 2) + np.stack([blur(rg.standard_normal((N, N)), 3) * .02, blur(rg.standard_normal((N, N)), 3) * .02], -1).reshape(-1, 2); dd, ii = t.query(q % 1, k=2); e = ((dd[:, 1] - dd[:, 0]) / (dd[:, 1] + dd[:, 0])).reshape(N, N); id_ = ii[:, 0].reshape(N, N)
dome = np.clip(e * 2.6, 0, 1)**.5; hh = dome * (.55 + .45 * r_[id_] / 1.4); pc = rg.normal(0, 1, (k, 3)) * [.03, .028, .03] + rg.normal(0, .075, (k, 1)) + [.385, .365, .33]; c = pc[id_] * (.75 + .5 * rk) * (.30 + .70 * dome[..., None]); pack('gravel', c, hh, add_n(nrm(blur(hh, .8), 6), rn, .4), .62 + .25 * (1 - dome), .35 + .65 * dome)
# 5 trodden path: packed soil with embedded stones
s = np.clip(fbm(21, 40, 3) - .75, 0, 1); s = np.clip(s * 2.2, 0, 1); c = tint(flatten(soil), (.335, .27, .19), .85, 1.2); c = c * (1 - s[..., None] * .7) + tint(flatten(rock), (.38, .36, .33), .4) * s[..., None] * .7; h = norm01(lum(flatten(soil)) + s * .3); pack('path', c, h, add_n(fn, nrm(s, 2)), .9 - .1 * s, fao)

# building textures
def out(name, c, q=84): Image.fromarray((np.clip(c, 0, 1) * 255 + .5).astype('u1')).save(f'{OUT}/{name}.webp', quality=q, method=5)
def save_n(name, n, r): out(name + '_n', n * .5 + .5, 88); out(name + '_r', np.dstack([np.ones_like(r), r, np.zeros_like(r)]))
A = f'{ENV}/'; M = 512
w = load(A + 'Wood027_2K-JPG/Wood027_2K_Color.jpg', M); out('wood', tint(w, (.30, .175, .105), .95, 1.1)); save_n('wood', load(A + 'Wood027_2K-JPG/Wood027_2K_Normal.jpg', M) * 2 - 1, .55 + .3 * load(A + 'Wood027_2K-JPG/Wood027_2K_Roughness.jpg', M, 'L'))
p, pn, pr, _ = photo('brown_planks_04_2k_jpg', 'brown_planks_04', M); out('planks', tint(p, (.33, .235, .16), 1.0, 1.15)); save_n('planks', pn, pr)
s_, s_n, s_r, _ = photo('rock_05_2k_jpg', 'rock_05', M); bx, by = xx[::2, ::2] * 4, yy[::2, ::2] * 8; row = np.floor(by).astype(int); bx = bx + (row % 2) * .5; ex = np.minimum(bx % 1, 1 - bx % 1) * 2; ey = np.minimum(by % 1, 1 - by % 1); jj = np.clip(np.minimum(ex, ey) / .07, 0, 1); br = np.random.default_rng(4).normal(1, .09, (8, 8))[row % 8, np.floor(bx).astype(int) % 4]
out('stone', tint(flatten(s_, 40), (.47, .465, .44), .35, 1.1) * (br * (.45 + .55 * jj))[..., None]); save_n('stone', add_n(nrm(jj, 2.0), s_n, .7), .82 + .1 * (1 - jj))
