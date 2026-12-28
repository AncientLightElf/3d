"""Signed-distance sculpting: smooth-blended primitives -> marching cubes -> decimated mesh."""
import numpy as np
import fast_simplification as fs
from skimage.measure import marching_cubes


class Sculpt:
    def __init__(s, lo, hi, cell):
        s.lo, s.cell = np.array(lo, float), cell
        s.n = np.ceil((np.array(hi) - s.lo) / cell).astype(int) + 1
        s.d = np.full(s.n, 10., 'f4')

    def _box(s, lo, hi, pad):
        a = np.clip(np.floor((np.array(lo) - pad - s.lo) / s.cell).astype(int), 0, s.n); b = np.clip(np.ceil((np.array(hi) + pad - s.lo) / s.cell).astype(int) + 1, 0, s.n)
        g = [s.lo[i] + np.arange(a[i], b[i]) * s.cell for i in range(3)]
        return tuple(slice(a[i], b[i]) for i in range(3)), np.stack(np.meshgrid(*g, indexing='ij'), -1).astype('f4')

    def _blend(s, sl, v, k, op):
        d = s.d[sl]
        if op == 'cut':
            h = np.clip(.5 - .5 * (d + v) / k, 0, 1); s.d[sl] = d * (1 - h) - v * h + k * h * (1 - h)
        else:
            h = np.clip(.5 + .5 * (d - v) / k, 0, 1); s.d[sl] = d * (1 - h) + v * h - k * h * (1 - h)

    def cone(s, a, b, ra, rb, k=.03, squash=None, op='add'):
        """Round cone a->b. squash=(axis, factor) flattens the section along a world axis."""
        a, b = np.array(a, float), np.array(b, float); r = max(ra, rb)
        sl, p = s._box(np.minimum(a, b), np.maximum(a, b), r * (1.6 if squash else 1) + k * 2 + s.cell * 2)
        if squash:
            ax, f = squash; p = p.copy(); ab = b - a
            t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1); c = a[ax] + ab[ax] * t; p[..., ax] = c + (p[..., ax] - c) * f
        ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab + 1e-12), 0, 1)
        v = np.linalg.norm(p - (a + t[..., None] * ab), axis=-1) - (ra + (rb - ra) * t)
        s._blend(sl, v, k, op)

    def ball(s, c, r, k=.03, R=None, op='add'):
        c = np.array(c, float); r = np.broadcast_to(np.array(r, float), 3); m = r.max()
        sl, p = s._box(c - m, c + m, k * 2 + s.cell * 2); q = p - c
        if R is not None: q = q @ np.asarray(R)
        k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1) + 1e-9
        s._blend(sl, k0 * (k0 - 1) / k1, k, op)

    def sym(s, fn, *pts, **k):
        """Apply a primitive on both sides (mirrors x of the point arguments)."""
        fl = lambda a: [-a[0], a[1], a[2]] if hasattr(a, '__len__') else a
        fn(*pts, **k); k2 = dict(k)
        if k2.get('R') is not None: M = np.diag([-1, 1, 1]); k2['R'] = M @ np.asarray(k2['R']) @ M
        n = {'cone': 2, 'ball': 1}[fn.__name__]; fn(*[fl(a) for a in pts[:n]], *pts[n:], **k2)

    def displace(s, fn, band=.06):
        m = np.abs(s.d) < band; i = np.argwhere(m); s.d[m] += fn(s.lo + i * s.cell)

    def mesh(s, tris, smooth=6):
        v, f, _, _ = marching_cubes(s.d, 0); v = v * s.cell + s.lo; f = f[:, ::-1]
        import trimesh
        m = trimesh.Trimesh(v, f, process=True); c = m.split(only_watertight=False)
        if len(c) > 1: m = max(c, key=lambda x: len(x.faces))
        trimesh.smoothing.filter_taubin(m, iterations=smooth)
        out = []; k = float(np.ptp(m.vertices, axis=0).max())
        for i, t in enumerate(np.atleast_1d(tris)):
            vv, ff = fs.simplify(np.asarray(m.vertices / k, 'f4'), np.asarray(m.faces, 'i4'), target_count=int(min(t, len(m.faces) - 1)), agg=3 if i == 0 else 8); out.append((vv * k, ff))
        return out
