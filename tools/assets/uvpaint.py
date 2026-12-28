"""Rasterises per-corner attributes into UV space so textures can be painted from rest-pose 3D positions."""
import numpy as np
from numba import njit
from scipy import ndimage as ndi


@njit(cache=True)
def _raster(uv, at, size, out, mask):
    for t in range(uv.shape[0]):
        a, b, c = uv[t, 0], uv[t, 1], uv[t, 2]
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        x0, x1 = int(max(0, min(a[0], b[0], c[0]) - 1)), int(min(size - 1, max(a[0], b[0], c[0]) + 1))
        y0, y1 = int(max(0, min(a[1], b[1], c[1]) - 1)), int(min(size - 1, max(a[1], b[1], c[1]) + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + .5, y + .5
                u = ((px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1])) / d
                v = ((b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1])) / d
                w = 1 - u - v
                if u < -.02 or v < -.02 or w < -.02: continue
                for k in range(at.shape[2]): out[y, x, k] = at[t, 0, k] * w + at[t, 1, k] * u + at[t, 2, k] * v
                mask[y, x] = 1


def tris(faces):
    """n-gons -> fan triangles, returned as (triangle corner indices)."""
    out, c = [], 0
    for f in faces:
        n = len(f)
        for i in range(1, n - 1): out.append((c, c + i, c + i + 1))
        c += n
    return np.array(out)


def bake(uv, attr, size):
    """uv: (T,3,2) in 0..1 (v up), attr: (T,3,K). Returns image (H,W,K) dilated past seams, and the mask."""
    p = uv.astype('f8').copy(); p[..., 1] = 1 - p[..., 1]; p *= size
    out = np.zeros((size, size, attr.shape[2])); m = np.zeros((size, size), 'u1')
    _raster(p, attr.astype('f8'), size, out, m)
    i = ndi.distance_transform_edt(m == 0, return_distances=False, return_indices=True)
    return out[i[0], i[1]], m


def noise3(p, seed=0):
    """Value noise on (...,3) points, range -1..1."""
    r = np.random.default_rng(seed).random((64, 64, 64)) * 2 - 1
    i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f)
    s = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                s = s + w * r[(i[..., 0] + a) & 63, (i[..., 1] + b) & 63, (i[..., 2] + c) & 63]
    return s


def fbm3(p, octv=4, seed=0, gain=.5):
    s, a, n = 0, 1, 0
    for i in range(octv): s = s + a * noise3(p, seed + i); n += a; a *= gain; p = p * 2.03 + 7.1
    return s / n


def normal_from_height(h, strength):
    gy, gx = np.gradient(h); n = np.stack([-gx * strength, gy * strength, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * .5 + .5) * 255).astype('u1')


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
