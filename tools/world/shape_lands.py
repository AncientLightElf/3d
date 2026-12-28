"""Sculpts the territories (demon caldera, dwarf cavern, sect terraces, camps) into the generated valley and adds them to meta.json.
usage: python shape_lands.py <pristine world dir> <output dir>   (the input is what gen_terrain.py wrote)"""
import json
import os
import shutil
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SRC, OUT = sys.argv[1:3]
m = json.load(open(f'{SRC}/meta.json')); T, N, LO, HI = m['tiles'], m['tileRes'] - 1, m['hMin'], m['hMax']; R = T * N + 1; CELL = m['size'] / (R - 1)
if 'lava' in m: sys.exit('already shaped: pass the pristine output of gen_terrain.py')
H = np.zeros((R, R))
for j in range(T):
    for i in range(T): H[j * N:(j + 1) * N + 1, i * N:(i + 1) * N + 1] = np.fromfile(f'{SRC}/h_{i}_{j}.bin', '<u2').reshape(N + 1, N + 1) / 65535 * (HI - LO) + LO
Z, X = np.mgrid[0:R, 0:R] * CELL - m['size'] / 2
masks = np.asarray(Image.open(f'{SRC}/masks.webp').convert('RGB')).astype(float) / 255; M = masks.shape[0]; mz, mx = (np.mgrid[0:M, 0:M] + .5) * m['size'] / M - m['size'] / 2
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); mix = lambda a, b, t: a + (b - a) * t
rng = np.random.default_rng(77)


def noise(scale, octaves=4):
    out, amp = 0, 1.
    for o in range(octaves):
        k = int(m['size'] / scale * 2**o) + 3; g = rng.standard_normal((k, k)); out = out + amp * ndi.map_coordinates(g, [(Z + 2048) / scale * 2**o + .3, (X + 2048) / scale * 2**o + .3], order=3, mode='nearest'); amp *= .5
    return out / 1.9


def box(x, z, r): i0, i1 = (int(np.clip((v + 2048) / CELL, 0, R - 1)) for v in (x - r, x + r + CELL)); j0, j1 = (int(np.clip((v + 2048) / CELL, 0, R - 1)) for v in (z - r, z + r + CELL)); return np.s_[j0:j1 + 1, i0:i1 + 1]


def clearing(x, z, r, k=1.): d = np.hypot(mx - x, mz - z); masks[..., 2] = np.maximum(masks[..., 2], k * smooth(r, r * .72, d))


def road(pts, w):
    for (x0, z0), (x1, z1) in zip(pts[:-1], pts[1:]):
        dx, dz = x1 - x0, z1 - z0; t = np.clip(((mx - x0) * dx + (mz - z0) * dz) / (dx * dx + dz * dz), 0, 1); d = np.hypot(mx - x0 - dx * t, mz - z0 - dz * t); masks[..., 2] = np.maximum(masks[..., 2], smooth(w, w * .5, d))


def pad(name, x, z, r, blend=34, keep=.12, y=None, mark=None, clear=0):
    """Levels a terrace while keeping a trace of the old relief; steep banks fade out over `blend` metres."""
    s = box(x, z, r + blend); d = np.hypot(X[s] - x, Z[s] - z); h = H[s]; y = float(np.median(h[d < r])) if y is None else y; k = smooth(r + blend, r, d); H[s] = mix(h, y + (h - y) * keep * smooth(0, r, d), k)
    if clear: clearing(x, z, clear)
    m['landmarks'][name] = [x, round(y, 2), z, mark or round(r * .8)]; return y


n1, n2, n3 = noise(46), noise(120), noise(15, 3)
# sect terraces
pad('swordSect', 412, 150, 48, y=117, clear=26); pad('qingyun', 880, -380, 62, clear=30); pad('buddha', -367, -120, 60, clear=30); pad('hehuan', 400, 385, 58, clear=20)
# hunting grounds
pad('ogreCamp', 644, 630, 42, keep=.25, clear=20); pad('dinoValley', 165, -640, 46, keep=.4, blend=26); pad('savanna', -107, 370, 58, keep=.45); pad('bearWood', 392, -620, 44, keep=.4); pad('mooseMeadow', -120, -370, 46, keep=.4); pad('boarHill', -230, 1130, 40, keep=.35); pad('wolfPeak', -360, -620, 42, keep=.35, clear=14); pad('thornGrove', -620, -370, 48, keep=.25, clear=16)
pad('nagaMarsh', 150, -285, 30, blend=16, keep=.5, y=51.6)
ty = pad('worldTree', -610, 380, 66, keep=.3, mark=58, clear=24); s = box(-610, 380, 40); d = np.hypot(X[s] + 610, Z[s] - 380); H[s] += 3.2 * smooth(40, 8, d)

# the demon realm: a basalt basin with lava lakes around an obsidian island
cx, cz, r, lava = 894, 1127, 255, 268.; s = box(cx, cz, r + 40); x, z = X[s] - cx, Z[s] - cz; d = np.hypot(x, z); a = np.arctan2(x, z); wob = n2[s] * 16; k = smooth(r + 22, r - 38, d + wob)
floor = 274 + 3.4 * n1[s] + 1.1 * n3[s]; pool = smooth(.10, .42, n1[s] * .75 + n2[s] * .5 + .35 * np.cos((d - 128) / 34)) * smooth(58, 70, d) * smooth(222, 196, d + wob); floor = mix(floor, 262, pool)
ringed = smooth(9, 5, np.abs(d - 150 - n2[s] * 6)); ways = np.max([smooth(9, 5, np.abs(x * np.cos(q) - z * np.sin(q))) * (x * np.sin(q) + z * np.cos(q) > -5) for q in (-1.9, .2, 2.35)], 0) * smooth(236, 215, d); path = np.maximum(ringed, ways); floor = mix(floor, 273 + .4 * n3[s], path); moat = smooth(74, 68, d) * smooth(48, 54, d) * (1 - ways); floor = mix(floor, 262, moat); floor = mix(floor, 280 + .15 * n3[s], smooth(52, 42, d))
H[s] = mix(H[s], floor, k); H[s] += k * smooth(r - 70, r - 20, d + wob) * 9 * np.abs(n1[s]); m['lava'] = [cx, cz, r, lava]
m['landmarks'].update(lavaHeart=[cx, 280, cz, 48], demonGate=[round(cx + 196 * np.sin(-1.9), 1), 273, round(cz + 196 * np.cos(-1.9), 1), 16], krovathPit=[round(cx + 150 * np.sin(.2), 1), 273, round(cz + 150 * np.cos(.2), 1), 18], wyrmPit=[round(cx + 150 * np.sin(2.35), 1), 273, round(cz + 150 * np.cos(2.35), 1), 18])
for q in ('krovathPit', 'wyrmPit', 'demonGate'):
    px, py, pz, pr = m['landmarks'][q]; s2 = box(px, pz, 34); d2 = np.hypot(X[s2] - px, Z[s2] - pz); H[s2] = mix(H[s2], py + .3 * n3[s2], smooth(28, 18, d2))

# the dwarf cavern: the hill keeps its old surface as a lid over a carved hall
gx, gz, fy, rr, half, ang = -220, 300, 82.9, 36, 6.5, np.radians(15); s = box(gx + 20, gz + 40, 100); x, z = X[s] - gx, Z[s] - gz; along = x * np.sin(ang) + z * np.cos(ang); across = x * np.cos(ang) - z * np.sin(ang); d = np.hypot(x, z); old = H[s].copy()
hall = rr + 2.5 * n1[s] - d; hallway = np.minimum(half + .5 * n3[s] - np.abs(across), np.minimum(along, 92 - along)); inside = np.maximum(hall, hallway); carve = smooth(-3.2, 0, inside); lvl = fy + .25 * n3[s] + .5 * smooth(20, 34, d)
H[s] = np.where(old > lvl, mix(old, lvl, carve), mix(old, lvl, smooth(-8, 0, hallway)))
j0, i0 = s[0].start, s[1].start; lid = np.where(old - H[s] > .05, old, H[s]); m['landmarks']['dwarfCave'] = [gx, fy, gz, 40]
m['cave'] = dict(x=gx, y=fy, z=gz, r=rr, half=half, yaw=round(float(ang), 4), mouth=68, col=i0, row=j0, cols=lid.shape[1], rows=lid.shape[0], cell=CELL)
clearing(gx + np.sin(ang) * 84, gz + np.cos(ang) * 84, 12)

# trails from the valley floor
road([(-18, 722), (-60, 600), (-120, 470), (-150, 400), (-198, 384)], 5); road([(412, 200), (430, 290), (400, 385)], 5)
H = np.clip(H, LO + 1, HI - 1); enc = lambda a: np.round((a - LO) / (HI - LO) * 65535).astype('<u2'); E = enc(H)


def ao(h, cell):
    out = np.zeros_like(h)
    for q in range(12):
        a, mx_, r_ = q * np.pi / 6, np.zeros_like(h), 1.5
        while r_ < 60:
            mx_ = np.maximum(mx_, (ndi.shift(h, (-np.sin(a) * r_, -np.cos(a) * r_), order=0, mode='nearest') - h) / (r_ * cell)); r_ *= 1.6
        out += 1 - mx_ / np.sqrt(1 + mx_**2)
    return out / 12


for x, z, r_ in ((cx, cz, 300), (gx + 20, gz + 40, 110), (-610, 380, 110), (880, -380, 110), (-367, -120, 110), (400, 385, 110)):
    c = M / m['size']; i0, i1, j0, j1 = (int(np.clip((v + 2048) * c, 0, M)) for v in (x - r_ - 60, x + r_ + 60, z - r_ - 60, z + r_ + 60)); A = ao(H[:-1:2, :-1:2][j0:j1, i0:i1], CELL * 2); p = 14; masks[j0 + p:j1 - p, i0 + p:i1 - p, 1] = A[p:-p, p:-p]
for k, x, z, r_ in (('lizardGorge', 440, -1040, 32), ('titanShore', 0, -455, 30), ('stormPeak', -1004, 1120, 38), ('kongWood', -604, 608, 26)): m['landmarks'][k] = [x, round(float(H[round((z + 2048) / CELL), round((x + 2048) / CELL)]), 2), z, r_]
if os.path.abspath(OUT) != os.path.abspath(SRC): shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for j in range(T):
    for i in range(T): E[j * N:(j + 1) * N + 1, i * N:(i + 1) * N + 1].tofile(f'{OUT}/h_{i}_{j}.bin')
E[::2, ::2].tofile(f'{OUT}/coarse.bin'); enc(lid).tofile(f'{OUT}/cave.bin')
Image.fromarray((np.clip(masks, 0, 1) * 255).astype('u1')).save(f'{OUT}/masks.webp', lossless=False, quality=92, method=6); json.dump(m, open(f'{OUT}/meta.json', 'w')); print(json.dumps({k: v for k, v in m['landmarks'].items() if k in ('worldTree', 'lavaHeart', 'demonGate', 'krovathPit', 'wyrmPit', 'dwarfCave', 'qingyun', 'buddha', 'hehuan', 'thornGrove', 'nagaMarsh')}), m['cave'])
