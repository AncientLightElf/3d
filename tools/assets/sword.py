"""Spirit sword: diamond-section blade, cloud guard, wrapped grip. Origin at the guard, blade along +Z (glTF +Y)."""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bl
OUT, WORK = sys.argv[1:3]; bl.reset(); os.makedirs(WORK, exist_ok=True)
from PIL import Image
import uvpaint as up
n = 26; t = np.linspace(0, 1, n); L = .88
w = .021 * (1 - .22 * t) * np.where(t > .93, np.sqrt(np.clip((1 - t) / .07, 0, 1)), 1); th = .0042 * (1 - .4 * t) * np.where(t > .93, np.clip((1 - t) / .07, .05, 1), 1)
ring = lambda i: [(-w[i], 0, 0), (-w[i] * .28, -th[i], 0), (-w[i] * .10, -th[i] * .55, 0), (w[i] * .10, -th[i] * .55, 0), (w[i] * .28, -th[i], 0), (w[i], 0, 0), (w[i] * .28, th[i], 0), (w[i] * .10, th[i] * .55, 0), (-w[i] * .10, th[i] * .55, 0), (-w[i] * .28, th[i], 0)]
v, f, uv = [], [], []
for i in range(n): v += [(x, y, .012 + L * t[i]) for x, y, _ in ring(i)]
for i in range(n - 1):
    for j in range(10): f.append((i * 10 + j, i * 10 + (j + 1) % 10, (i + 1) * 10 + (j + 1) % 10, (i + 1) * 10 + j)); uv += [(j / 10, t[i]), ((j + 1) / 10, t[i]), ((j + 1) / 10, t[i + 1]), (j / 10, t[i + 1])]
blade = bl.mesh('Blade', v, f, uv, bl.material('blade', (.62, .74, .92), .18, .9), smooth=False)


def rev(prof, sx, sy, seg=20):
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False); vv = [(r * sx * math.cos(q), r * sy * math.sin(q), z) for r, z in prof for q in a]; k = len(prof)
    ff = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(k - 1) for j in range(seg)]
    return vv, ff, [c for i in range(k - 1) for j in range(seg) for c in ((j / seg, i / k), ((j + 1) / seg, i / k), ((j + 1) / seg, (i + 1) / k), (j / seg, (i + 1) / k))]


gold = bl.material('swordGold', (.62, .47, .22), .32, 1.0); dark = bl.material('grip', (.035, .045, .075), .62)
gv, gf, gu = rev([(.0005, -.016), (.7, -.014), (1, -.004), (1, .004), (.72, .016), (.0005, .02)], .052, .014, 32); gv = [(x * (1 + .10 * math.cos(4 * math.atan2(y * 3.7, x))), y, z + .012 * (abs(x) / .052)**2) for x, y, z in gv]
objs = [blade, bl.mesh('Guard', gv, gf, gu, gold)]
gz = np.linspace(-.014, -.215, 60); wrap = .0125 + .0013 * np.sin(np.arange(60) * 1.57); objs.append(bl.mesh('Grip', *rev([(r, z) for r, z in zip(wrap[::-1], gz[::-1])], 1.05, .82), dark))
objs.append(bl.mesh('Pommel', *rev([(.0005, -.252), (.013, -.248), (.019, -.236), (.018, -.224), (.013, -.214)], 1, .8), gold))
for z in (-.03, -.2): objs.append(bl.mesh('Ring', *rev([(.0125, z - .006), (.0155, z - .003), (.0155, z + .003), (.0125, z + .006)], 1.05, .85), gold))
gem = bl.mesh('Gem', *rev([(.0005, -.0075), (.0075, 0), (.0005, .0075)], 1, 2.2, 12), bl.material('gem', (.2, .6, 1), .1, emit=(.3, .7, 1.6))); gem.location = (0, 0, .001); objs.append(gem)
for o in objs: o.select_set(True)
if len(sys.argv) > 3: bl.render(f'{WORK}/sword.png', [(20, 5)], target=(0, 0, .3), dist=2.2, size=(400, 900), samples=12)
bl.export(OUT, objs)
