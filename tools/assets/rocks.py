"""Boulders, cliff buttresses, spires and floating islands: displaced signed-distance sculpts, decimated to LODs, AO in vertex colour.
usage: python rocks.py <out.glb> [preview.png]   (runtime applies a triplanar rock material, no textures here)"""
import sys
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy import ndimage as ndi
import uvpaint as up
from sdf import Sculpt

sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def facets(P, seed, n, r, soft):
    """Convex polyhedral hull distance from random planes; gives fractured rock faces."""
    rg = np.random.default_rng(seed); d = np.full(P.shape[:-1], -9.)
    for _ in range(n):
        v = rg.normal(size=3); v /= np.linalg.norm(v); d = np.maximum(d, P @ v - rg.uniform(.72, 1.0) * r)
    return d


def bed(P, period, tilt, seed): return (P[..., 2] + P[..., 0] * tilt[0] + P[..., 1] * tilt[1] + up.noise3(P * (.45 / period), seed) * period * .55 + up.noise3(P * (.13 / period), seed + 2) * period * 1.6) / period


def strata(P, seed, period, tilt=(.12, .07)):
    """Horizontal ledges: alternating hard/soft beds with noisy boundaries."""
    t = bed(P, period, tilt, seed); f = t - np.floor(t); i = np.floor(t).astype(int); rg = np.random.default_rng(seed); h = rg.random(512)[i % 512]; soft = np.clip(.5 + up.noise3(P * (.55 / period) + 5, seed + 4) * 1.1, 0, 1)
    return (h - .35) * sm(0, .10, f) * sm(1, .80, f) * (.4 + .9 * soft) - sm(.07, 0, np.minimum(f, 1 - f)) * .45 * soft


def joints(P, seed, period):
    """Vertical fracture grooves, offset from bed to bed so blocks interlock."""
    q = P.copy(); i = np.floor(bed(P, period * .9, (.12, .07), seed)).astype(int); o = np.random.default_rng(seed + 3).random((512, 2)); q[..., 0] += o[i % 512, 0] * period; q[..., 1] += o[i % 512, 1] * period; q[..., 0] += up.noise3(P * [.5 / period, .5 / period, .16 / period], seed) * period * .8; q[..., 1] += up.noise3(P * [.5 / period, .5 / period, .16 / period] + 7, seed + 1) * period * .8
    a = np.abs(np.sin(q[..., 0] * np.pi / period)); b = np.abs(np.sin(q[..., 1] * np.pi / period)); return -sm(.24, 0, np.minimum(a, b))


def build(spec):
    name, kind, seed, dims, cell, tris = spec; dims = np.array(dims, float); lo, hi = -dims * [1, 1, 1] * .5 - cell * 5, dims * .5 + cell * 5; s = Sculpt(lo, hi, cell); g = [s.lo[i] + np.arange(s.n[i]) * cell for i in range(3)]
    P = np.stack(np.meshgrid(*g, indexing='ij'), -1); m = dims.min(); rg = np.random.default_rng(seed); W = np.stack([up.fbm3(P * (2.2 / m) + 11 * i, 3, seed + i) for i in range(3)], -1); Q = P + W * m * .10
    if kind == 'boulder':
        d = facets(Q / dims * 2, seed, 22, .92, .1) * m * .5; d += joints(Q, seed, m * .62) * m * -.012 - strata(Q, seed, m * .3) * m * .018
    elif kind == 'cliff':
        q = Q / dims * 2; box = np.maximum(np.maximum(np.abs(q[..., 0]) - .80 + .13 * q[..., 2] + .10 * np.sin(q[..., 2] * 5 + seed), np.abs(q[..., 1]) - .72 + .16 * q[..., 2]), np.abs(q[..., 2]) - .93) * m * .5
        d = np.maximum(box, facets(q, seed, 14, 1.12, .1) * m * .5); d -= strata(Q, seed, dims[2] * .085) * m * .085; d -= joints(Q, seed, m * .42) * m * -.0 ; d += -joints(Q, seed, m * .42) * m * .075
    elif kind == 'spire':
        z = np.clip(P[..., 2] / dims[2] + .5, 0, 1); rad = (.86 - .52 * z**1.3 + .10 * np.sin(z * 9 + seed)) * sm(1.0, .955, z)**.5; r = np.hypot(Q[..., 0] / dims[0] * 2, Q[..., 1] / dims[1] * 2); d = (r - rad) * m * .5; d = np.maximum(d, np.abs(P[..., 2]) - dims[2] * .49); d -= strata(Q, seed, dims[2] * .055) * m * .05; d += -joints(Q, seed, m * .36) * m * .07
    else:  # island: flat grassy crown, tapering ragged root with stalactite lobes
        top = dims[2] * .30; z = np.clip((top - P[..., 2]) / (dims[2] * .78), 0, 1); a = np.arctan2(Q[..., 1], Q[..., 0]); lob = 1 + .16 * np.sin(a * 3 + seed) + .09 * np.sin(a * 5 + seed * 2.1); r = np.hypot(Q[..., 0] / dims[0] * 2, Q[..., 1] / dims[1] * 2) / lob
        d = (r - .80 * (1 - z**.85)**.80) * m * .5 * .8
        for i in range(9):
            t = rg.random() * 6.28; k = rg.uniform(.1, .48); c = np.array([np.cos(t) * k * dims[0] / 2, np.sin(t) * k * dims[1] / 2]); l = rg.uniform(.35, .95) * (1 - k); zz = np.clip((top - P[..., 2]) / (dims[2] * .78 * l), 0, 1.4); dd = np.hypot(Q[..., 0] - c[0], Q[..., 1] - c[1]) - m * .17 * (1 - zz)**1; h = np.clip(.5 + .5 * (d - dd) / (m * .05), 0, 1); d = d * (1 - h) + dd * h - m * .05 * h * (1 - h)
        crown = top + up.fbm3(P * [3 / m, 3 / m, 0], 3, seed) * m * .035 + (1 - np.clip(r, 0, 1)**2) * m * .05; d = np.maximum(d, P[..., 2] - crown); side = sm(top, top - m * .08, P[..., 2]); d -= strata(Q, seed, dims[2] * .06) * m * .04 * side; d += -joints(Q, seed, m * .22) * m * .045 * side
    d += up.fbm3(P * (9 / m), 4, seed + 9) * m * .018; s.d = d.astype('f4'); inside = ndi.gaussian_filter((s.d < 0).astype('f4'), 5 if min(s.n) > 60 else 3); out = []
    for v, f in s.mesh(tris, 2):
        if np.einsum('ij,ij->', v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])) < 0: f = f[:, ::-1]
        n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        for k in range(3): np.add.at(n, f[:, k], fn)
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; ao = np.clip(1.55 - ndi.map_coordinates(inside, ((v + n * cell * 1.5 - s.lo) / cell).T, order=1, mode='nearest') * 2.0, .25, 1); out.append((v, f, ao))
    return name, out


SPECS = [('boulder0', 'boulder', 3, (2.4, 2.0, 1.7), .042, (1500, 300)), ('boulder1', 'boulder', 8, (3.2, 2.2, 1.5), .05, (1500, 300)), ('boulder2', 'boulder', 14, (2.0, 2.0, 2.4), .042, (1500, 300)), ('slab0', 'boulder', 21, (4.4, 3.2, 1.0), .05, (1500, 300)),
         ('cliff0', 'cliff', 5, (22, 13, 34), .36, (6000, 1400, 360)), ('cliff1', 'cliff', 12, (30, 14, 26), .38, (6000, 1400, 360)), ('cliff2', 'cliff', 19, (15, 12, 44), .36, (6000, 1400, 360)),
         ('spire0', 'spire', 7, (20, 17, 60), .42, (6000, 1400, 320)), ('spire1', 'spire', 16, (26, 22, 85), .55, (6000, 1400, 320)),
         ('island0', 'island', 4, (90, 74, 78), .95, (12000, 2400, 700)), ('island1', 'island', 11, (60, 54, 66), .75, (9000, 1800, 600)), ('island2', 'island', 23, (36, 30, 44), .48, (6000, 1200, 500))]

if __name__ == '__main__':
    import bpy
    import bl
    with ProcessPoolExecutor(4) as ex: res = list(ex.map(build, SPECS))
    bl.reset(); mat = bl.material('rock', (.5, .5, .5), .9, vcol=True); objs = []
    for name, lods in res:
        for i, (v, f, ao) in enumerate(lods): o = bl.mesh(f'{name}_lod{i}', v, f, None, mat, colors=np.stack([ao, ao, ao, np.ones_like(ao)], 1)); objs.append(o)
        print(name, [len(x[1]) for x in lods])
    bl.export(sys.argv[1], objs, vcol='MATERIAL')
    if len(sys.argv) > 2:
        x = 0
        for o in objs:
            lod0 = o.name.endswith('0') and 'lod0' in o.name; o.hide_render = not lod0
            if lod0: k = 2 / max(o.dimensions); o.scale = (k,) * 3; o.location = ((x % 6) * 2.3, 0, -(x // 6) * 2.3); x += 1
        bl.render(sys.argv[2], [(8, 10, 21)], size=(1500, 620), target=(5.75, 0, -1.1), lens=50, samples=12)
