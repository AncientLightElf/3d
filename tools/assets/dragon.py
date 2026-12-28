"""Azure dragon, modelled straight along +Y (nose at y=0, tail at y=LEN); the runtime bends it along a flight path in the vertex shader.
usage: python dragon.py <out.glb> <workdir>   vertex colour: rgb = albedo, a = luminous mask"""
import sys
import numpy as np
import bpy
import bl
import uvpaint as up
from PIL import Image
from sdf import Sculpt

OUT, WORK = sys.argv[1:3]; LEN = 62.
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
R = lambda y: np.interp(y, [4.2, 6, 10, 18, 26, 40, 52, 59, 62], [.80, .92, 1.18, 1.52, 1.55, 1.18, .66, .28, .06])
parts = []

# body tube with belly plates
n, m = 260, 28; y = np.linspace(4.2, LEN, n); t = np.linspace(0, 2 * np.pi, m + 1); yy, tt = np.meshgrid(y, t, indexing='ij'); r = R(yy); sect = 1 + .10 * np.sin(tt)**3 * (np.sin(tt) > 0) - .05 * np.cos(tt * 2)
v = np.stack([np.cos(tt) * r * sect * .92, yy, np.sin(tt) * r * sect * 1.06], -1); f = [(i * (m + 1) + j, (i + 1) * (m + 1) + j, (i + 1) * (m + 1) + j + 1, i * (m + 1) + j + 1) for i in range(n - 1) for j in range(m)]
belly = sm(-.35, -.75, np.sin(tt)); ridge = sm(.80, .97, np.sin(tt)); fr = np.clip(yy / LEN, 0, 1); col = np.array([.10, .30, .42]) * (1 - belly[..., None]) + np.array([.78, .84, .80]) * belly[..., None]; col = col * (1 - ridge[..., None] * .5) + np.array([.62, .84, .90]) * ridge[..., None] * .5; col *= (.88 + .24 * up.fbm3(v * 1.3, 2, 3))[..., None]
parts.append(('body', v.reshape(-1, 3), f, np.stack([tt / 2 / np.pi * 14, yy * 1.15], -1).reshape(-1, 2), np.dstack([col, .18 + .5 * ridge]).reshape(-1, 4)))

# head
s = Sculpt((-1.7, -1.0, -1.5), (1.7, 6.2, 2.2), .055); H = lambda *p: np.array(p, float)
s.cone(H(0, 6, 0), H(0, 4.0, .16), .92, .86, .1); s.ball(H(0, 3.35, .28), (.95, 1.15, .74), .3); s.cone(H(0, 3.0, .22), H(0, .95, .02), .62, .46, .25, squash=(2, 1.15)); s.ball(H(0, .72, .12), (.50, .42, .34), .15)
s.sym(s.ball, H(.27, .58, .34), .20, k=.10); s.sym(s.ball, H(.29, .33, .36), .085, k=.06, op='cut'); s.sym(s.cone, H(.52, 3.5, .78), H(.56, 2.35, .72), .24, .13, k=.12); s.sym(s.ball, H(.60, 2.72, .46), .27, k=.08, op='cut')
s.sym(s.cone, H(.66, 3.7, -.10), H(.40, 2.0, -.22), .42, .16, k=.2); s.cone(H(0, 3.7, -.62), H(0, 1.05, -1.02), .50, .27, .12, squash=(2, 1.5)); s.sym(s.cone, H(.42, 3.4, -.55), H(.22, 1.2, -.98), .22, .16, k=.12); s.cone(H(0, 2.55, -.38), H(0, .55, -.50), .40, .32, .06, squash=(2, 2.6), op='cut'); s.sym(s.cone, H(.42, 2.4, -.42), H(.42, .85, -.42), .15, .12, k=.05, op='cut')
for i in range(3): s.sym(s.cone, H(.86, 3.6 + i * .32, .3 - i * .42), H(1.25 - i * .05, 4.7 + i * .25, .45 - i * .62), .20, .03, k=.10)
s.displace(lambda p: .020 * up.noise3(p * 7, 1) + .012 * np.abs(up.noise3(p * 14, 2)))
v, f = s.mesh([9000], 3)[0]; f4 = np.concatenate([f, len(v) + np.arange(len(f))[:, None]], 1); v = np.concatenate([v, (v[f[:, 2]] + v[f[:, 0]]) / 2]).astype(float); mouth = sm(.10, -.05, np.abs(v[:, 2] + .45)) * sm(.50, .35, np.abs(v[:, 0])) * (v[:, 1] < 2.6); under = sm(-.55, -.9, v[:, 2]) * (1 - mouth)
c = np.array([.11, .33, .45]) * np.ones((len(v), 1)); c = c * (1 - under[:, None]) + np.array([.76, .83, .80]) * under[:, None]; top = sm(.35, .85, v[:, 2]) * sm(2.4, 1.2, v[:, 1]); c = c * (1 - .5 * top[:, None]) + np.array([.6, .8, .85]) * .5 * top[:, None]; c = c * (1 - mouth[:, None]) + np.array([.42, .09, .10]) * mouth[:, None]
parts.append(('body', v, f4, np.stack([np.arctan2(v[:, 2], v[:, 0]) / 6.283 * 14, v[:, 1] * 1.6], 1), np.concatenate([c, .12 + .3 * top[:, None]], 1)))


def horn(pts, r0, col, glow=.1, sides=8, name='horn'):
    pts = np.array(pts, float); k = len(pts); d = unit(np.gradient(pts, axis=0)); a = unit(np.cross(d, [.3, .1, 1.])); b = np.cross(d, a); t = np.linspace(0, 2 * np.pi, sides, endpoint=False); rr = r0 * (1 - np.linspace(0, 1, k)**1.4 * .96); v = (pts[:, None] + (a[:, None] * np.cos(t)[None, :, None] + b[:, None] * np.sin(t)[None, :, None]) * rr[:, None, None]).reshape(-1, 3)
    parts.append((name, v, [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(k - 1) for j in range(sides)], np.zeros((len(v), 2)), np.tile([*col, glow], (len(v), 1))))


bez = lambda p, n: np.array([sum(c * w for c, w in zip(np.array(p, float), ((1 - x)**3, 3 * x * (1 - x)**2, 3 * x * x * (1 - x), x**3))) for x in np.linspace(0, 1, n)])
rib = []
def ribbon(pts, width, col0, col1, glow, up_=(0, 0, 1)):
    pts = np.array(pts, float); k = len(pts); d = unit(np.gradient(pts, axis=0)); sd = unit(np.cross(d, up_)) if abs(d[0] @ np.array(up_)) < .95 else np.tile([1., 0, 0], (k, 1)); x = np.linspace(0, 1, k); w = width * np.sin(np.pi * np.clip(x * .85 + .12, 0, 1))**.8 * (1 - x**3 * .9); v = np.stack([pts - sd * w[:, None], pts + d * 0 + np.cross(sd, d) * w[:, None] * .35, pts + sd * w[:, None]], 1).reshape(-1, 3); c = np.array(col0) * (1 - x[:, None]) + np.array(col1) * x[:, None]
    parts.append(('mane', v, [(i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3) for i in range(k - 1) for j in (0, 1)], np.zeros((k * 3, 2)), np.concatenate([np.repeat(c, 3, 0), np.repeat(glow * (.35 + .65 * x), 3)[:, None]], 1)))


for sg in (-1, 1):
    X = np.array([sg, 1, 1.]); horn(bez([(.42, 3.7, .85), (.62, 4.5, 1.7), (.95, 5.7, 1.7), (1.05, 6.9, 2.9)], 12) * X, .19, (.80, .74, .58)); horn(bez([(.80, 5.2, 1.72), (1.05, 5.5, 2.0), (1.35, 5.7, 2.3), (1.45, 6.2, 2.75)], 7) * X, .10, (.80, .74, .58)); horn(bez([(.92, 5.9, 2.0), (1.2, 6.4, 2.0), (1.5, 6.8, 2.1), (1.65, 7.3, 2.4)], 7) * X, .07, (.80, .74, .58))
    horn(bez([(.42, .75, .10), (2.2, -.4, .5), (2.4, 2.4, -1.0), (3.6, 5.2, .2)], 26) * X, .075, (.75, .92, .95), .8, 6, 'mane'); horn(bez([(.30, 1.2, -1.05), (.6, 1.0, -2.0), (.8, 2.5, -2.4), (1.2, 3.8, -2.2)], 14) * X, .05, (.8, .92, .95), .6, 5, 'mane')
    for a, b_ in ((.9, 0), (1.5, 1), (2.1, 2)): horn([(sg * .36, a, -.38), (sg * .37, a - .06, -.58), (sg * .36, a - .10, -.72 + .06 * b_)], .07, (.92, .90, .82), .05, 6)
    ev, ef = None, None; th, ph = np.meshgrid(np.linspace(0, np.pi, 9), np.linspace(0, 2 * np.pi, 13), indexing='ij'); q = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], -1).reshape(-1, 3) * .185 + np.array([sg * .60, 2.74, .48]); parts.append(('eye', q, [(i * 13 + j, (i + 1) * 13 + j, (i + 1) * 13 + j + 1, i * 13 + j + 1) for i in range(8) for j in range(12)], np.zeros((len(q), 2)), np.tile([1., .82, .35, 1.], (len(q), 1))))
rg = np.random.default_rng(5)
for i in range(74):   # head and neck mane
    a = rg.uniform(-.25, np.pi + .25); y0 = rg.uniform(3.5, 7.2); r0 = .72 + .25 * rg.random(); p0 = np.array([np.cos(a) * r0 * .95, y0, np.sin(a) * r0 + .08]); o = np.array([np.cos(a), 0, np.sin(a)]); L = rg.uniform(1.8, 4.0); ribbon(bez([p0, p0 + o * L * .35 + [0, L * .25, 0], p0 + o * L * .42 + [0, L * .7, 0], p0 + o * L * (.30 + .3 * rg.random()) + [0, L * 1.05, 0]], 9), rg.uniform(.13, .24), (.20, .52, .64), (.82, .97, 1.), .8, o + [.01, .02, 0])
for y0 in np.arange(7, 60, .62):   # dorsal crest
    r0 = R(y0); k = .55 + .9 * np.sin(np.pi * (y0 - 5) / 58)**.6; o = np.array([rg.normal(0, .10), 0, 1.]); p0 = np.array([0, y0, r0 * 1.04]); ribbon(bez([p0, p0 + o * k * .6 + [0, .15, 0], p0 + o * k * 1.0 + [0, .7, 0], p0 + o * k * 1.05 + [0, 1.5 + k * .4, 0]], 7), .20 * k + .08, (.22, .55, .66), (.80, .97, 1.), .75, (1, 0, 0))
for i in range(30):   # tail plume
    a = rg.random() * 6.283; o = np.array([np.cos(a), 0, np.sin(a)]); p0 = np.array([0, rg.uniform(57.5, 61.5), 0]); L = rg.uniform(3, 6.5); ribbon(bez([p0, p0 + o * L * .22 + [0, L * .2, 0], p0 + o * L * .34 + [0, L * .6, 0], p0 + o * L * .16 + [0, L, 0]], 10), rg.uniform(.16, .30), (.25, .58, .70), (.88, 1., 1.), .9, o + [.01, .02, 0])
for y0, k in ((16., 1.), (38., .92)):   # legs with claws, trailing in flight
    for sg in (-1, 1):
        X = np.array([sg, 1, 1.]); s = Sculpt((-.4, y0 - 2.5, -4.8), (4.2, y0 + 5.4, 1.2), .085); r0 = R(y0); A, B_, C, D = H(r0 * .55, y0, -r0 * .35), H(r0 + .95 * k, y0 + .9 * k, -r0 * .75 - .5), H(r0 + .55 * k, y0 + 2.8 * k, -r0 - .8 * k), H(r0 + .75 * k, y0 + 3.5 * k, -r0 - 1.2 * k); s.cone(A, B_, .82 * k, .46 * k, .2); s.cone(B_, C, .46 * k, .25 * k, .15); s.cone(C, D, .25 * k, .30 * k, .1); tips = []
        for j, a in enumerate((-.7, -.23, .23, .7, 2.9)): e = D + np.array([np.sin(a) * .7, np.cos(a) * .75, -.18]) * k; g_ = e + np.array([np.sin(a) * .35, np.cos(a) * .40, -.28]) * k; s.cone(D, e, .17 * k, .13 * k, .07); s.cone(e, g_, .13 * k, .10 * k, .05); tips.append((e, g_, a))
        v, f = s.mesh([1500], 3)[0]; f4 = np.concatenate([f, len(v) + np.arange(len(f))[:, None]], 1); v = np.concatenate([v, (v[f[:, 2]] + v[f[:, 0]]) / 2]).astype(float) * X; f4 = f4[:, ::-1] if sg < 0 else f4; parts.append(('body', v, f4, np.stack([np.abs(v[:, 0]) * 1.6 + v[:, 2], v[:, 1] * 1.6], 1), np.tile([.12, .35, .47, .15], (len(v), 1))))
        for e, g_, a in tips: horn(np.array([g_, g_ + np.array([np.sin(a) * .16, np.cos(a) * .18, -.16]) * k, g_ + np.array([np.sin(a) * .18, np.cos(a) * .16, -.42]) * k]) * X, .085 * k, (.90, .88, .78), .1, 6)
        for q in range(5): p0 = (B_ + [0, .1 * q, .1]) * X; o = np.array([sg * .5, .4, .2 - .1 * q]); ribbon(bez([p0, p0 + o * .7 + [0, .4, 0], p0 + o + [0, 1.3, 0], p0 + o * .9 + [0, 2.4, 0]], 7), .16, (.25, .58, .70), (.85, 1., 1.), .8)

n = 256; q = np.mgrid[0:n, 0:n] / n * 4; v_, u_ = q; best = np.zeros((n, n)); 
for j in range(-1, 6):
    for i in range(-1, 6): cx, cy = i + .5 * (j % 2), j * 1.0; dx, dy = u_ - cx - .0, v_ - cy; d = np.hypot(dx * 1.15, dy * .92); h = np.clip(1 - d, 0, 1) * (.62 + .38 * np.clip(dy + .6, 0, 1.2)); best = np.maximum(best, h)
for ax in (0, 1): pass
dx = (np.roll(best, -1, 1) - np.roll(best, 1, 1)) * 14; dy = (np.roll(best, -1, 0) - np.roll(best, 1, 0)) * 14; nm = unit(np.stack([-dx, dy, np.ones_like(dx)], -1)); Image.fromarray(((nm * .5 + .5) * 255).astype('u1')).save(f'{WORK}/scale_n.png')
bl.reset(); mats = {'body': bl.material('scales', rough=.38, metal=.15, vcol=True, normal=f'{WORK}/scale_n.png'), 'horn': bl.material('horn', rough=.4, vcol=True), 'mane': bl.material('mane', rough=.55, vcol=True, double=True), 'eye': bl.material('eye', rough=.2, vcol=True)}; objs = []
for k in mats:
    V, F, U, C, c0 = [], [], [], [], 0
    for name, v, f, u, c in parts:
        if name == k: V.append(v); F.append(np.asarray(f) + c0); U.append(u); C.append(c); c0 += len(v)
    V, F, U, C = map(np.concatenate, (V, F, U, C)); objs.append(bl.mesh(f'dragon_{k}', V, F, U[F.ravel()], mats[k], colors=C)); print(k, len(F) * 2)
bl.export(OUT, objs, vcol='MATERIAL')
bl.render(f'{WORK}/dragon.png', [(-75, 14, 100, (0, 32, 0)), (-38, 10, 19, (0, 4.2, .4))], size=(950, 520), lens=50, samples=14)
