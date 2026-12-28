"""Sculpts the temple ornaments (seated Buddha, guardian lion, incense burner, demon idol) as untextured meshes with baked occlusion.
usage: python props.py <out.glb> [preview.png]"""
import math
import sys
from operator import call
import bpy  # noqa: F401  (provides mathutils)
import numpy as np
import trimesh
from sdf import Sculpt

V = lambda *a: np.array(a, float); sin, cos, pi = math.sin, math.cos, math.pi


def lotus_base(s, r, z0, layers=2, n=16, k=.05):
    s.ball([0, 0, z0], (r * .86, r * .86, .52), k)
    for l in range(layers):
        for i in range(n):
            a = (i + .5 * l) / n * 2 * pi; d = V(cos(a), sin(a), 0); up = 1 if l else -1
            R = np.stack([V(-sin(a), cos(a), 0), d, V(0, 0, 1)], 1); s.ball(d * r * .84 + V(0, 0, z0 + .10 + up * .24), (r * .175, .15, .36), .02, R @ np.array([[1, 0, 0], [0, cos(.3 * up), -sin(.3 * up)], [0, sin(.3 * up), cos(.3 * up)]]))


def buddha():
    """5.4 units tall with its throne, facing -Y."""
    s = Sculpt((-2.6, -2.4, -.1), (2.6, 2.4, 5.7), .036); lotus_base(s, 2.05, .62)
    s.ball([0, 0, .10], (1.85, 1.85, .20), .04)
    s.d = np.roll(s.d, -4, 2); s.d[:, :, -4:] = 10; s.ball([0, .10, 1.35], (1.02, .78, .52), .12)                                     # seat
    s.sym(s.cone, [.55, -.10, 1.28], [1.52, -.62, 1.17], .44, .33, .14)                    # thighs
    s.cone([1.42, -.72, 1.13], [-.52, -1.02, 1.18], .29, .20, .10); s.cone([-1.42, -.72, 1.13], [.52, -.92, 1.02], .29, .20, .10)   # crossed shins
    s.cone([-.48, -1.05, 1.27], [-.86, -.86, 1.30], .14, .10, .06); s.cone([0, .06, 1.5], [0, .02, 2.55], .70, .72, .2, squash=(1, 1.25)); s.ball([0, 0, 2.72], (.98, .52, .42), .16)  # torso, chest
    s.sym(s.ball, [.86, 0, 2.80], (.32, .33, .32), .14); s.sym(s.cone, [1.00, .0, 2.70], [1.18, -.10, 1.92], .27, .25, .10); s.sym(s.cone, [1.18, -.12, 1.92], [.44, -.86, 1.60], .23, .15, .10)
    s.cone([.42, -.90, 1.60], [-.34, -.96, 1.56], .13, .11, .06); s.cone([-.40, -.86, 1.66], [.34, -.90, 1.67], .12, .10, .05); s.sym(s.cone, [.16, -.92, 1.68], [.02, -.90, 1.82], .065, .05, .03)  # hands in meditation
    s.cone([0, 0, 2.95], [0, -.04, 3.45], .30, .28, .10); s.ball([0, -.10, 3.86], (.50, .52, .62), .10); s.ball([0, -.22, 3.60], (.40, .38, .34), .12)   # neck, head, cheeks
    s.sym(s.cone, [.505, -.02, 3.98], [.50, -.04, 3.42], .085, .10, .03, squash=(0, 1.7)); s.cone([0, -.60, 3.98], [0, -.665, 3.77], .036, .056, .05); s.sym(s.ball, [.05, -.62, 3.755], (.04, .045, .035), .025)   # ears, nose
    s.sym(s.ball, [.20, -.555, 3.93], (.125, .06, .055), .02); s.sym(s.cone, [.09, -.60, 4.07], [.33, -.51, 4.06], .024, .016, .03); s.sym(s.cone, [.085, -.622, 3.905], [.31, -.545, 3.915], .010, .008, .012, op='cut')
    s.ball([0, -.60, 3.565], (.135, .05, .035), .025); s.ball([0, -.59, 3.50], (.105, .05, .035), .025); s.cone([-.13, -.635, 3.537], [.13, -.635, 3.537], .011, .011, .012, op='cut'); s.ball([0, -.625, 4.17], .035, .012)
    s.ball([0, .02, 4.40], (.30, .32, .26), .06)                                          # crown of the head
    ga = pi * (3 - math.sqrt(5))
    for i in range(170):                                                                   # snail-shell curls
        z = 1 - i / 169 * 1.25; r = math.sqrt(max(0, 1 - z * z)); a = i * ga; p = V(cos(a) * r * .515, sin(a) * r * .535 - .09, 3.90 + z * .62)
        if p[2] < 4.10 - .10 * abs(p[0]) and p[1] < -.12: continue
        if p[2] < 3.62 or (abs(p[0]) > .40 and p[2] < 4.0 and p[1] < .12): continue
        s.ball(p, .062, .012)
    for i in range(46):
        z = 1 - i / 45 * .95; r = math.sqrt(max(0, 1 - z * z)); a = i * ga; s.ball([cos(a) * r * .31, .02 + sin(a) * r * .33, 4.42 + z * .26], .052, .012)
    for i in range(7):                                                                     # folds of the robe
        t = i / 6; pts = [V(x := .74 - t * .16 - u * (1.22 - .2 * t), -.565 * math.sqrt(max(.05, 1 - (x / .98)**2)) - .035, 2.98 - .16 * t - u * (.52 + .55 * t) - .10 * sin(u * pi)) for u in np.linspace(0, .70, 7)]; [s.cone(p, q, .030, .030, .03) for p, q in zip(pts[:-1], pts[1:])]
    for q in (-1, 1):
        for i in range(5): t = i / 4; s.cone([q * (.62 + .20 * t), -.50 - .16 * t, 1.62 - .1 * t], [q * (1.32 + .1 * t), -.92 + .30 * t, 1.36 - .2 * t], .02, .03, .04)
        for i in range(4): t = i / 3; s.cone([q * (1.0 + .26 * t), -.26 - .05 * i, 2.45 - .28 * t], [q * (1.36 - .1 * t), .05, 2.28 - .30 * t], .022, .018, .035)
    m = s.mesh(42000, 3); return m


def lion():
    """1.5 units tall guardian on a plinth, facing -Y."""
    s = Sculpt((-.6, -.85, -.02), (.6, .8, 1.62), .0125)
    for z, r in ((.06, .52), (.24, .43), (.40, .50)): s.cone([-r * .5, 0, z], [r * .5, 0, z], .10, .10, .03); s.ball([0, 0, z], (r, r * 1.22, .085), .04)
    s.ball([0, 0, .24], (.42, .52, .20), .04)
    s.cone([0, .30, .66], [0, -.12, 1.0], .22, .23, .08); s.sym(s.ball, [.20, .28, .60], (.14, .23, .17), .06); s.sym(s.cone, [.24, .20, .50], [.24, -.08, .49], .07, .075, .04); s.sym(s.cone, [.15, -.16, .95], [.17, -.30, .54], .10, .075, .05); s.sym(s.ball, [.17, -.36, .50], (.09, .12, .065), .03)
    s.ball([0, -.26, 1.22], (.24, .25, .23), .06); s.ball([0, -.46, 1.15], (.17, .14, .12), .05); s.ball([0, -.50, 1.055], (.12, .10, .05), .03); s.ball([0, -.57, 1.10], (.12, .06, .018), .012, op='cut'); s.ball([0, -.59, 1.21], (.07, .045, .04), .02)
    s.sym(s.ball, [.105, -.45, 1.29], (.052, .05, .05), .012); s.sym(s.cone, [.04, -.49, 1.35], [.18, -.40, 1.37], .025, .03, .02); s.sym(s.cone, [.20, -.20, 1.36], [.27, -.16, 1.46], .05, .025, .03)
    for ring, (n, r, y, k) in enumerate(((13, .25, -.20, .062), (15, .29, -.09, .066), (13, .27, .02, .066), (9, .20, .10, .06))):
        for i in range(n): a = (i + .5 * (ring % 2)) / n * 2 * pi; s.ball([cos(a) * r, y, 1.18 + sin(a) * r * 1.02], k, .018)
    s.cone([0, .44, .62], [0, .60, .92], .07, .09, .04)
    for i in range(5): a = i / 5 * 2 * pi; s.cone([0, .58, .92], [cos(a) * .12, .62, 1.10 + sin(a) * .10], .07, .035, .03)
    s.ball([-.17, -.44, .52], .105, .012); return s.mesh(15000, 3)


def burner():
    """1.7 units tall bronze incense burner."""
    s = Sculpt((-.85, -.85, -.02), (.85, .85, 1.95), .0145); s.ball([0, 0, .82], (.62, .62, .40), .03); s.cone([0, 0, 1.02], [0, 0, 1.13], .56, .60, .03); s.cone([0, 0, 1.22], [0, 0, 1.60], .47, .47, .02, op='cut'); s.ball([0, 0, 1.24], (.45, .45, .2), .03, op='cut')
    for i in range(3): a = i / 3 * 2 * pi + pi / 2; d = V(cos(a), sin(a), 0); s.cone(d * .42 + V(0, 0, .62), d * .58 + V(0, 0, .30), .13, .08, .05); s.cone(d * .58 + V(0, 0, .30), d * .54 + V(0, 0, .05), .08, .10, .04)
    for q in (-1, 1): s.cone([q * .56, 0, 1.06], [q * .72, 0, 1.38], .05, .05, .03); s.cone([q * .72, -.13, 1.40], [q * .72, .13, 1.40], .05, .05, .03); s.cone([q * .55, 0, 1.42], [q * .72, 0, 1.40], .045, .045, .03)
    for i in range(24): a = i / 24 * 2 * pi; s.ball([cos(a) * .615, sin(a) * .615, .92], .028, .01)
    for i in range(12): a = i / 12 * 2 * pi; s.ball([cos(a) * .60, sin(a) * .60, .76], (.06, .06, .075), .02)
    return s.mesh(9000, 2)


def idol():
    """5 units tall horned demon bust on a pillar, facing -Y."""
    s = Sculpt((-1.7, -1.6, -.05), (1.7, 1.4, 5.3), .035)
    for z, r in ((.15, 1.05), (.55, .85), (1.7, .72), (2.2, .95)): s.ball([0, 0, z], (r, r, .32), .12)
    s.cone([0, 0, .2], [0, 0, 2.2], .74, .66, .12); s.ball([0, 0, 2.68], (.86, .60, .50), .12); s.sym(s.ball, [.80, 0, 2.86], (.34, .36, .30), .08); s.sym(s.ball, [.34, -.40, 2.74], (.34, .22, .24), .05); s.sym(s.cone, [.95, -.02, 3.0], [1.22, .05, 3.42], .14, .03, .06)
    s.ball([0, -.12, 3.55], (.52, .56, .62), .10); s.ball([0, -.48, 3.28], (.34, .28, .24), .08); s.sym(s.cone, [.08, -.68, 3.80], [.44, -.46, 3.98], .085, .06, .05); s.sym(s.ball, [.22, -.64, 3.66], (.12, .10, .06), .03, op='cut'); s.cone([0, -.66, 3.68], [0, -.80, 3.46], .06, .10, .05)
    s.ball([0, -.74, 3.20], (.27, .16, .07), .03, op='cut'); s.sym(s.cone, [.17, -.70, 3.16], [.20, -.78, 3.40], .045, .012, .012); s.sym(s.cone, [.10, -.72, 3.30], [.10, -.78, 3.16], .035, .01, .01)
    pts = [V(.36, -.05, 3.95), V(.82, .10, 4.22), V(1.12, .02, 4.62), V(1.05, -.25, 5.10)]
    for a, b, ra, rb in zip(pts[:-1], pts[1:], (.17, .14, .085), (.14, .085, .015)): s.sym(s.cone, a, b, ra, rb, .05)
    for i in range(9): a = (i / 8 - .5) * 2.6 + pi / 2; s.cone([cos(a) * .42, sin(a) * .40 - .05, 3.85], [cos(a) * .66, sin(a) * .62 + .12, 4.25 + .12 * (i % 2)], .10, .02, .04)
    for i in range(6): t = i / 5; s.cone([-.62 + .1 * t, -.50, 2.80 - .13 * i], [.62 - .1 * t, -.50, 2.80 - .13 * i], .03, .03, .04)
    return s.mesh(22000, 3)


def bake(m):
    """Vertex occlusion by hemisphere rays."""
    n = m.vertex_normals; rng = np.random.default_rng(3); size = np.ptp(m.vertices, 0).max(); acc = np.zeros(len(m.vertices)); K = 32; from mathutils.bvhtree import BVHTree; tree = BVHTree.FromPolygons(m.vertices.tolist(), m.faces.tolist())
    for _ in range(K):
        d = rng.standard_normal(n.shape) + n * 1.2; d /= np.linalg.norm(d, axis=1, keepdims=True); d[(d * n).sum(1) < 0] *= -1; acc += [tree.ray_cast(o, q)[0] is None for o, q in zip((m.vertices + n * size * .003).tolist(), d.tolist())]
    a = np.clip(acc / K, 0, 1); a = np.clip((a - .15) / .8, .08, 1); return a


if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    jobs = dict(buddha=buddha, lion=lion, burner=burner, idol=idol)
    with ProcessPoolExecutor(4) as ex: res = dict(zip(jobs, ex.map(call, jobs.values())))
    scene = trimesh.Scene()
    for k, r in res.items():
        r = r[0] if isinstance(r, list) else r; v, f = (r.vertices, r.faces) if hasattr(r, 'vertices') else (r[0], r[1]); v = np.asarray(v); q = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
        m = trimesh.Trimesh(q, np.asarray(f)[:, ::-1], process=False); a = bake(m); c = np.stack([a, a, a, np.ones_like(a)], 1); m.visual = trimesh.visual.ColorVisuals(m, vertex_colors=(c * 255).astype('u1')); scene.add_geometry(m, node_name=k, geom_name=k); print(k, len(m.faces), m.bounds.round(2).tolist())
    scene.export(sys.argv[1], include_normals=True)
