"""Jade Spirit Valley terrain: ridged-noise base -> hydraulic + thermal erosion -> river carving -> masks.

Outputs (public/world/jade-valley):
  h_{x}_{z}.bin   uint16 height tiles, 512 m each, 257x257 @ 2 m (shared borders)
  coarse.bin      uint16 height, 1025x1025 @ 4 m
  masks.webp      R=moisture/flow G=ambient occlusion B=path/clearing A unused, 1024x1024
  meta.json       ranges, river polyline, landmarks
"""
import json, os, sys
import numpy as np
from numba import njit, prange
from scipy import ndimage as ndi
from scipy.interpolate import CubicSpline
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), '../../public/world/jade-valley')
SIZE, RES = 4096.0, 2049
CELL = SIZE / (RES - 1)
HMIN, HMAX = -500.0, 1100.0
rng = np.random.default_rng(1188)

ax = np.linspace(-SIZE / 2, SIZE / 2, RES)
X, Z = np.meshgrid(ax, ax)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def perlin(x, y, seed):
    r = np.random.default_rng(seed)
    ang = r.random((256, 256)) * 2 * np.pi
    gx, gy = np.cos(ang), np.sin(ang)
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    xf, yf = x - xi, y - yi
    u = xf**3 * (xf * (xf * 6 - 15) + 10)
    v = yf**3 * (yf * (yf * 6 - 15) + 10)

    def g(ix, iy, dx, dy):
        return gx[iy & 255, ix & 255] * dx + gy[iy & 255, ix & 255] * dy
    a = g(xi, yi, xf, yf); b = g(xi + 1, yi, xf - 1, yf)
    c = g(xi, yi + 1, xf, yf - 1); d = g(xi + 1, yi + 1, xf - 1, yf - 1)
    return (a + u * (b - a)) * (1 - v) + (c + u * (d - c)) * v * 1.0


def fbm(x, y, f, octv, seed, gain=.5):
    s, a, n = 0, 1, 0
    for i in range(octv):
        s = s + a * perlin(x * f, y * f, seed + i); n += a; a *= gain; f *= 2.03
    return s / n


def ridged(x, y, f, octv, seed, gain=.5):
    s, a, n, prev = 0, 1, 0, 1
    for i in range(octv):
        r = 1 - np.abs(perlin(x * f, y * f, seed + i)) * 1.9
        r = np.clip(r, 0, 1)**2
        s = s + a * r * prev; prev = np.clip(r * 1.4, 0, 1); n += a; a *= gain; f *= 2.07
    return s / n


# --- river course: pool under Celestial Peak, winds south through the plateaus, leaves over the rim ---
WAY = np.array([[40, -905], [10, -800], [-60, -660], [10, -500], [130, -360], [175, -200], [120, -40], [95, 130],
                [150, 310], [235, 470], [270, 650], [200, 840], [110, 1010], [130, 1220], [70, 1420], [60, 1650], [50, 1900], [50, 2100]], float)
seg = np.r_[0, np.cumsum(np.hypot(*np.diff(WAY, axis=0).T))]
cs = CubicSpline(seg, WAY)
rs = np.linspace(0, seg[-1], 700)
river = cs(rs)
river[:, 0] += 7 * np.sin(rs / 60) + 4 * np.sin(rs / 31 + 1)
rt = rs / seg[-1]
zr = river[:, 1]
pool = np.exp(-((zr + 850) / 90)**2)
lake = np.exp(-((zr - 90) / 165)**2)
width = 25 + 13 * smooth(0, .4, rt) + 24 * pool + 88 * lake
LAKE = np.abs(zr - 90) < 300
level = 62 - 30 * rt
for at, drop in ((.16, 5), (.27, 5), (.545, 4), (.70, 4), (.86, 8)):
    level -= drop * smooth(at - .006, at + .006, rt)
level[LAKE] = np.linspace(level[LAKE].mean() + .1, level[LAKE].mean() - .1, LAKE.sum())
level = np.minimum.accumulate(level)


@njit(parallel=True, cache=True)
def river_field(X, Z, river, width, level):
    n, m = X.shape
    D = np.empty((n, m)); W = np.empty((n, m)); L = np.empty((n, m)); T = np.empty((n, m))
    for i in prange(n):
        for j in range(m):
            best, bi = 1e18, 0
            for k in range(0, len(river), 4):
                d = (X[i, j] - river[k, 0])**2 + (Z[i, j] - river[k, 1])**2
                if d < best: best, bi = d, k
            for k in range(max(0, bi - 4), min(len(river), bi + 5)):
                d = (X[i, j] - river[k, 0])**2 + (Z[i, j] - river[k, 1])**2
                if d < best: best, bi = d, k
            D[i, j] = np.sqrt(best); W[i, j] = width[bi]; L[i, j] = level[bi]; T[i, j] = bi / len(river)
    return D, W, L, T


CACHE = os.environ.get('TERRAIN_CACHE')
if CACHE and os.path.exists(CACHE + '_r.npz'): D, W, L, T = np.load(CACHE + '_r.npz')['a']
else:
    D, W, L, T = river_field(X, Z, river, width, level)
    if CACHE: np.savez(CACHE + '_r.npz', a=np.stack([D, W, L, T]))

# land datum: river level without its rapids steps, so they do not print across the valley
Lr = ndi.zoom(ndi.gaussian_filter(L[::8, ::8], 5, mode='nearest'), (RES / L[::8, ::8].shape[0],) * 2, order=1)
bl_ = smooth(8, 70, D - W)
Ld = L * (1 - bl_) + Lr * bl_

# --- macro shape: valley floor + authored flat-topped plateaus + ridged ranges ---
wx = X + 120 * fbm(X, Z, 1 / 700, 4, 10); wz = Z + 120 * fbm(X, Z, 1 / 700, 4, 20)
r1 = ridged(wx, wz, 1 / 900, 7, 40, .44)
r2 = ridged(wx + 400, wz, 1 / 380, 6, 60, .44)
n1 = fbm(X, Z, 1 / 95, 4, 81); n2 = fbm(X, Z, 1 / 26, 4, 85); n3 = fbm(X, Z, 1 / 240, 4, 88)
floor = Ld + 2.5 + 26 * smooth(20, 330, D) + 17 * (n3 + .3) * smooth(10, 120, D) + 4 * n1
ranges = smooth(620, 1080, np.hypot((X - 40) * 1.12, (Z - 60) * .84) + 190 * n3)
ranges = ranges * (1 - .93 * smooth(560, 330, np.hypot(X - 40, Z + 1210)))
H = floor + ranges * (80 + 430 * r1**1.1 + 150 * r2)
# x, z, radius, top height, edge softness (m)
PLATEAUS = [
    (-45, 800, 128, 104, 15), (-205, 905, 170, 128, 22), (-135, 688, 62, 119, 9),      # overlook, shelf behind, tiger rock
    (425, 150, 178, 104, 14), (560, 60, 170, 136, 18),                                  # east terrace + upper court
    (-235, 215, 118, 142, 13), (-360, 110, 170, 178, 18),                               # west pagoda bluff
    (-170, -235, 118, 98, 13), (395, -330, 165, 168, 16), (560, -520, 190, 236, 20),
    (-420, -430, 190, 214, 18), (-250, -720, 120, 178, 14), (240, -760, 110, 150, 13),
    (-560, 560, 210, 262, 26), (-640, 250, 190, 318, 24), (610, 600, 190, 196, 22), (640, 930, 200, 228, 24),
    (40, -1210, 330, 226, 22), (40, -1235, 215, 372, 20), (52, -1255, 118, 520, 16),    # Celestial Peak tiers
    (-420, -1160, 180, 300, 22), (520, -1080, 200, 342, 22), (-820, -640, 240, 420, 30), (880, -260, 230, 380, 30),
]
cliff = np.zeros_like(H); tops = np.zeros_like(H)
for i, (px, pz, pr, ph, soft) in enumerate(PLATEAUS):
    a = np.arctan2(Z - pz, X - px)
    lobes = .13 * np.sin(a * 3 + i * 2.1) + .08 * np.sin(a * 5 + i * 1.3)
    d = np.hypot(X - px, Z - pz) - pr * (1 + lobes) + 34 * n1 + 13 * n2
    t = smooth(soft, -soft * .35, d)
    # stepped ledges on the way down
    t = .72 * t + .20 * smooth(soft * 2.4, soft * 1.5, d) + .08 * smooth(soft * 4, soft * 2.8, d)
    top = ph + 7 * n3 + 3 * n1 + 5 * smooth(0, -pr, d)
    new = H + np.maximum(top - H, 0) * t
    cliff = np.maximum(cliff, (new - H > 6) * smooth(0, .15, t) * smooth(1, .9, t))
    tops = np.maximum(tops, smooth(.93, 1, t) * (top > H)); H = new
# layered-sandstone banding on steep ground
band = 23 + 5 * n3
q = H / band; fr = q - np.floor(q)
g = np.gradient(H, CELL); sl = np.hypot(*g)
H = H + ((np.floor(q) + smooth(.22, .78, fr)) * band - H) * .6 * smooth(.7, 1.6, sl)
wall = cliff
H0 = H.copy()


@njit(cache=True)
def erode(h, cell, drops, seed, hard):
    np.random.seed(seed)
    n, m = h.shape
    radius = 3
    bx, by, bw = [], [], []
    for y in range(-radius, radius + 1):
        for x in range(-radius, radius + 1):
            d = np.sqrt(x * x + y * y)
            if d < radius: bx.append(x); by.append(y); bw.append(1 - d / radius)
    s = sum(bw); bw = [w / s for w in bw]
    flow = np.zeros_like(h)
    for _ in range(drops):
        px, py = np.random.random() * (m - 2), np.random.random() * (n - 2)
        dx = dy = 0.0; sp, water, sed = 1.0, 1.0, 0.0
        for life in range(70):
            ix, iy = int(px), int(py); u, v = px - ix, py - iy
            a, b, c, d = h[iy, ix], h[iy, ix + 1], h[iy + 1, ix], h[iy + 1, ix + 1]
            gx = (b - a) * (1 - v) + (d - c) * v; gy = (c - a) * (1 - u) + (d - b) * u
            h0 = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v
            dx = dx * .08 - gx * .92; dy = dy * .08 - gy * .92
            l = np.sqrt(dx * dx + dy * dy)
            if l < 1e-9: break
            dx /= l; dy /= l; nx, ny = px + dx, py + dy
            if nx < 0 or ny < 0 or nx >= m - 2 or ny >= n - 2: break
            jx, jy = int(nx), int(ny); p, q = nx - jx, ny - jy
            h1 = h[jy, jx] * (1 - p) * (1 - q) + h[jy, jx + 1] * p * (1 - q) + h[jy + 1, jx] * (1 - p) * q + h[jy + 1, jx + 1] * p * q
            dh = h1 - h0
            cap = max(-dh / cell, .012) * sp * water * 4.0
            flow[iy, ix] += water
            if sed > cap or dh > 0:
                dep = min(dh, sed) if dh > 0 else (sed - cap) * .28
                sed -= dep
                h[iy, ix] += dep * (1 - u) * (1 - v); h[iy, ix + 1] += dep * u * (1 - v)
                h[iy + 1, ix] += dep * (1 - u) * v; h[iy + 1, ix + 1] += dep * u * v
            else:
                ero = min((cap - sed) * .32, -dh) * hard
                for k in range(len(bw)):
                    yy, xx = iy + by[k], ix + bx[k]
                    if 0 <= yy < n and 0 <= xx < m:
                        h[yy, xx] -= ero * bw[k]
                sed += ero
            sp = np.sqrt(max(0.0, sp * sp - dh * .9)); sp = min(sp, 9.0)
            water *= .985; px, py = nx, ny
    return flow


@njit(parallel=True, cache=True)
def thermal(h, cell, talus, it):
    n, m = h.shape
    for _ in range(it):
        o = h.copy()
        for i in prange(1, n - 1):
            for j in range(1, m - 1):
                s = 0.0
                for a, b in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                    d = o[i + a, j + b] - o[i, j]; t = talus[i, j] * cell
                    if d > t: s += (d - t) * .2
                    elif d < -t: s += (d + t) * .2
                h[i, j] = o[i, j] + s
    return h


if CACHE and os.path.exists(CACHE + '_e.npz'): H, flow = np.load(CACHE + '_e.npz')['a']
else:
    flow = np.zeros_like(H)
    low = H[::2, ::2].copy()
    f1 = erode(low, CELL * 2, 700_000, 3, .8)
    H += ndi.zoom(low - H[::2, ::2], (RES / low.shape[0],) * 2, order=1)
    flow += ndi.zoom(f1, (RES / low.shape[0],) * 2, order=1)
    talus = 1.1 + 2.2 * smooth(.2, .9, r1 + .5 * r2) + 7 * wall
    H = thermal(H, CELL, talus, 8)
    if CACHE: np.savez(CACHE + '_e.npz', a=np.stack([H, flow]))

# plateau rim: beyond ~1600 m the land breaks off into the cloud sea
rad = np.hypot(X, Z * .93)
rim = smooth(1560, 1760, rad + 330 * fbm(X, Z, 1 / 330, 4, 120) + 40 * ridged(X, Z, 1 / 90, 3, 125))
H = H * (1 - rim) + (-440 + 30 * fbm(X, Z, 1 / 200, 3, 130)) * rim

# --- carve river after erosion so the bed stays exact ---
bank = W + 16
lakeD = np.exp(-((Z - 90) / 150)**2)
bed = L - 1.0 - (2.6 + 5 * lakeD) * (1 - smooth(0, 1, D / W))
shore = L + .35 + (D - W) * .10
c = smooth(W, bank, D)
carved = np.where(D < W, bed, np.minimum(shore, 1e9))
inside = np.where(D < W * 1.0, 1, 1 - c)
# wooded islets in the lake
isl = np.zeros_like(H)
for ix, iz, ir, ih in ((78, 62, 40, 9), (140, 176, 30, 7), (28, 196, 24, 11)):
    isl = np.maximum(isl, smooth(ir * 1.25, ir * .55, np.hypot(X - ix, Z - iz) + 9 * n1 + 5 * n2) * (ih + 9.5))
H = H * (1 - inside) + carved * inside
near = smooth(W + 50, W + 12, D) * (1 - .8 * cliff)
H = H * (1 - near * .55) + np.minimum(H, L + 3 + (D - W) * .10) * near * .55
H = np.where(D < W, np.minimum(H, bed) + isl, H)

# --- landmarks: flattened sites ---
sites = {'spawn': (-18, 722, 7), 'pavilion': (55, 838, 17), 'tigerRidge': (-128, 672, 13), 'eastHall': (412, 150, 34), 'eastTower': (335, 95, 11),
         'eastCourt': (520, 210, 22), 'upperHall': (585, 55, 26), 'westPagoda': (-225, 205, 17), 'westHall': (-290, 250, 20), 'westGate': (-330, 95, 14),
         'midPavilion': (-140, -230, 14), 'northHall': (400, -330, 24), 'northTower': (555, -520, 18), 'farPavilion': (-410, -430, 20),
         'celestial': (52, -1255, 34), 'celestialGate': (60, -1080, 18), 'herbTerrace': (-255, 960, 30), 'wolfDen': (330, 850, 24), 'islet': (78, 62, 9),
         'spiritSpring': (-60, 905, 14)}
marks = {}
clear = np.zeros_like(H)
paved = {'herbTerrace': .3, 'wolfDen': .3, 'tigerRidge': .15, 'spawn': .55}
for k, (sx, sz, r) in sites.items():
    d = np.hypot(X - sx, Z - sz)
    y = float(np.median(H[d < r * .8]))
    y = max(y, float(L[d < r].max()) + 1.5)
    w = smooth(r * 1.7, r, d)
    H = H * (1 - w) + y * w
    clear = np.maximum(clear, smooth(r * 1.3, r * .75, d) * paved.get(k, .9))
    marks[k] = [sx, round(y, 2), sz, r]


def hat(x, z):
    fx, fz = (x + SIZE / 2) / CELL, (z + SIZE / 2) / CELL
    return float(ndi.map_coordinates(H, [[fz], [fx]], order=1)[0])


# bridges: valley crossing south of the lake, islet links across the lake
bridges = []
for (ax_, az_), (bx_, bz_) in (((190, 268), (74, 352)), ((40, 52), (-50, 22)), ((112, 72), (230, 96))):
    ends = []
    dx, dz = bx_ - ax_, bz_ - az_; ln = np.hypot(dx, dz)
    mid = np.array([(ax_ + bx_) / 2, (az_ + bz_) / 2]); u = np.array([dx, dz]) / ln
    lv = float(L[int((mid[1] + SIZE / 2) / CELL), int((mid[0] + SIZE / 2) / CELL)])
    for sgn in (-1, 1):
        t = 4.0
        while t < 120 and hat(*(mid + u * sgn * t)) < lv + 1.6: t += 1
        ends.append(mid + u * sgn * (t + 1.5))
    y = lv + 3.2
    for e in ends:
        d = np.hypot(X - e[0], Z - e[1]); w = smooth(11, 4, d); H = H * (1 - w) + (y - .15) * w
        clear = np.maximum(clear, smooth(5, 2, d))
    bridges.append([*[round(float(v), 2) for v in (*ends[0], *ends[1])], round(y, 2)])


def road(pts, wide=2.6):
    """Least-cost trail between waypoints: avoids water and steep ground."""
    from skimage.graph import route_through_array
    global H, clear
    st = 4; h = H[::st, ::st]; gg = np.gradient(h, CELL * st); slope = np.hypot(*gg)
    wet = (D < W + 3)[::st, ::st] & (isl[::st, ::st] < 8.5)
    cost = 1 + 60 * slope**2 + 4000 * wet
    full = []
    for (ax_, az_), (bx_, bz_) in zip(pts[:-1], pts[1:]):
        f = lambda x, z: (int(round((z + SIZE / 2) / CELL / st)), int(round((x + SIZE / 2) / CELL / st)))
        p, _ = route_through_array(cost, f(ax_, az_), f(bx_, bz_), fully_connected=True, geometric=True)
        full += p
    p = np.array(full, float) * st * CELL - SIZE / 2
    p = ndi.gaussian_filter1d(p, 2.2, axis=0, mode='nearest')
    hp = ndi.map_coordinates(H, [(p[:, 0] + SIZE / 2) / CELL, (p[:, 1] + SIZE / 2) / CELL], order=1)
    hp = ndi.gaussian_filter1d(hp, 2.5, mode='nearest')
    n = len(p); f = np.linspace(0, n - 1, n * 6); P = np.stack([np.interp(f, np.arange(n), p[:, k]) for k in (0, 1)], 1); HP = np.interp(f, np.arange(n), hp)
    best = np.full_like(H, 1e9); by = np.zeros_like(H); s = 7
    for (z0, x0), y0 in zip(P, HP):
        i0 = int(round((z0 + SIZE / 2) / CELL)); j0 = int(round((x0 + SIZE / 2) / CELL)); q_ = np.s_[i0 - s:i0 + s + 1, j0 - s:j0 + s + 1]
        d = np.hypot(X[q_] - x0, Z[q_] - z0); m = d < best[q_]; best[q_] = np.where(m, d, best[q_]); by[q_] = np.where(m, y0, by[q_])
    w = smooth(9, wide, best) * ((D > W + .5) | (isl > 8.5))
    H = H * (1 - w) + by * w
    clear = np.maximum(clear, smooth(wide + .7, wide - .9, best + 1.1 * n2))


B = bridges
road([(-18, 722), (-20, 800), (42, 838)]); road([(-20, 800), (-60, 890), (-255, 960)])
road([(-20, 800), (B[0][2], B[0][3])]); road([(B[0][2], B[0][3]), (B[1][2], B[1][3]), (-140, -218)]); road([(B[1][2], B[1][3]), (-225, 222)]); road([(-225, 222), (-290, 240)])
road([(B[1][0], B[1][1]), (B[2][0], B[2][1])], 2.0)
road([(B[0][0], B[0][1]), (412, 185)]); road([(B[2][2], B[2][3]), (335, 108), (412, 185), (520, 230), (585, 85)]); road([(B[0][0], B[0][1]), (330, 850)])
road([(400, -300), (B[2][2], B[2][3])]); road([(-140, -245), (-410, -410)]); road([(400, -350), (60, -1062)])

# waterfalls: pour off plateau lips toward the nearest water; record lip + foot
falls = []
for name, x0, z0, x1, z1, wd in (('east', 330, 175, 150, 160, 24), ('eastSide', 345, 60, 190, 20, 9), ('west', -170, 190, 20, 165, 15), ('mid', -95, -230, 100, -240, 12),
                                 ('north', 290, -330, 150, -330, 20), ('north2', 480, -470, 330, -430, 14), ('nw', -330, -400, -180, -350, 13), ('peakL', -20, -1190, -110, -960, 16),
                                 ('peakM', 62, -1190, 50, -930, 26), ('peakR', 130, -1200, 220, -960, 14), ('nw2', -230, -680, -90, -640, 11), ('sw', -470, 560, -300, 540, 13)):
    n = 160; t = np.linspace(0, 1, n); xs, zs = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
    hs = np.array([hat(a_, b_) for a_, b_ in zip(xs, zs)])
    g_ = -np.gradient(hs, np.hypot(xs[1] - xs[0], zs[1] - zs[0]))
    k0 = next((i for i in range(2, n - 6) if g_[i:i + 3].min() > .55), None)
    if k0 is None: print('no fall', name); continue
    k0 = max(k0 - 2, 0)
    ix_ = ((xs + SIZE / 2) / CELL).astype(int); iz_ = ((zs + SIZE / 2) / CELL).astype(int)
    k1 = next((i for i in range(k0 + 4, n) if D[iz_[i], ix_[i]] < W[iz_[i], ix_[i]] - 3), n - 1)
    d = np.array([x1 - x0, z1 - z0]) / np.hypot(x1 - x0, z1 - z0); s_ = np.array([-d[1], d[0]])
    al = (X - x0) * d[0] + (Z - z0) * d[1]; ac = np.abs((X - x0) * s_[0] + (Z - z0) * s_[1])
    ln = np.hypot(x1 - x0, z1 - z0); a0, a1 = t[k0] * ln, t[k1] * ln
    along = np.clip((al - a0) / max(a1 - a0, 1), 0, 1)
    # one bed profile down the whole course: monotone, so the water never climbs
    prof = np.minimum.accumulate(np.array([hat(x0 + d[0] * a_, z0 + d[1] * a_) for a_ in np.linspace(a0 - 3, a1, 160)]))
    wet = L[iz_[k1], ix_[k1]]; prof = np.maximum(prof, wet - .6)
    bedf = np.interp(along, np.linspace(0, 1, 160), prof)
    ch = smooth(wd * .5 + 7, wd * .5 - 1.5, ac + 2.5 * n2) * smooth(-30, -18, al - a0) * (al < a1 + 4)
    H = np.where(D < W, H, H * (1 - ch) + (np.minimum(H, bedf) - 1.5 * smooth(-30, -8, al - a0)) * ch)
    lip = float(prof[0]) - .55
    pts = []
    for u_ in np.linspace(0, 1, 60):
        a_ = a0 - 3 + (a1 - a0 + 3) * u_
        pts.append([round(float(x0 + d[0] * a_), 2), round(max(float(np.interp(u_, np.linspace(0, 1, 160), prof)) - .55, float(wet) + .05), 2), round(float(z0 + d[1] * a_), 2)])
    falls.append({'name': name, 'width': wd, 'lip': round(lip, 2), 'dir': [round(float(v), 4) for v in d], 'pts': pts})

H = np.clip(H, HMIN + 1, HMAX - 1)


# --- horizon-based ambient occlusion on the coarse grid ---
@njit(parallel=True, cache=True)
def ao(h, cell):
    n, m = h.shape; out = np.empty((n, m), np.float32)
    dirs = 12
    for i in prange(n):
        for j in range(m):
            s = 0.0
            for d in range(dirs):
                a = d * 2 * np.pi / dirs; ca, sa = np.cos(a), np.sin(a); mx = 0.0; r = 1.5
                while r < 60:
                    x, y = int(j + ca * r), int(i + sa * r)
                    if x < 0 or y < 0 or x >= m or y >= n: break
                    t = (h[y, x] - h[i, j]) / (r * cell)
                    if t > mx: mx = t
                    r *= 1.35
                s += 1 - mx / np.sqrt(1 + mx * mx)
            out[i, j] = s / dirs
    return out


hc = H[::2, ::2]
A = ao(H[:-1:2, :-1:2], CELL * 2)
fl = np.log1p(ndi.gaussian_filter(flow, 1.0)); fl /= np.percentile(fl, 99.7)
moist = np.clip(.5 * np.clip(fl, 0, 1) + .55 * smooth(W + 60, W, D), 0, 1)
pack = np.stack([moist[:-1:2, :-1:2], np.clip(A, 0, 1), clear[:-1:2, :-1:2]], -1)

os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    os.remove(os.path.join(OUT, f))
enc = lambda a: np.round((a - HMIN) / (HMAX - HMIN) * 65535).astype('<u2')
E = enc(H)
tiles = 8; tn = 256
for tz in range(tiles):
    for tx in range(tiles):
        E[tz * tn:(tz + 1) * tn + 1, tx * tn:(tx + 1) * tn + 1].tofile(f'{OUT}/h_{tx}_{tz}.bin')
E[::2, ::2].tofile(f'{OUT}/coarse.bin')
Image.fromarray((pack * 255).astype('u1')).save(f'{OUT}/masks.webp', lossless=False, quality=92, method=6)
keep = slice(0, None, 4)
json.dump({'size': SIZE, 'tiles': tiles, 'tileSize': SIZE / tiles, 'tileRes': tn + 1, 'coarseRes': (RES - 1) // 2 + 1,
           'hMin': HMIN, 'hMax': HMAX,
           'river': [[round(float(v), 2) for v in (*river[i], level[i], width[i])] for i in range(0, 700, 4)],
           'falls': falls, 'bridges': bridges,
           'landmarks': {**marks, 'mine': [-154, 77.2, 610, 15], 'demonCamp': [-76, 69, 546, 18]}}, open(f'{OUT}/meta.json', 'w'))
np.save(sys.argv[1] if len(sys.argv) > 1 else '/tmp/h.npy', H.astype('f4'))

# preview
ls = np.gradient(H, CELL); nx, nz = -ls[1], -ls[0]; ny = 1 / np.sqrt(1 + nx**2 + nz**2)
lit = np.clip((nx * -.6 + nz * -.3 + .6) * ny / .9, 0, 1)
slope = 1 - ny
col = np.where((slope > .28)[..., None], [150, 140, 125], [70, 100, 50]).astype(float)
col[D < W] = [60, 130, 150]; col[(clear > .5) & (D >= W)] = [190, 160, 110]
col[rim > .9] = [220, 225, 230]
im = col * (.25 + lit[..., None] * .95)
Image.fromarray(np.clip(im, 0, 255).astype('u1')[::2, ::2]).save((sys.argv[2] if len(sys.argv) > 2 else '/tmp/prev.png'))
print('H', H.min(), H.max(), json.dumps(marks)); print(bridges); print([(f['name'], f['lip'], f['pts'][-1]) for f in falls])
