"""Rigs a static four-legged scan (facing -Y, height 1) and authors its clips by formula. The mesh and its textures stay as supplied.
usage: python rig_beast.py <name> <mesh prefix> <out.glb>"""
import math
import os
import sys
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import bl
import scan
from scan import chain, seg, sm

NAME, TEX, OUT = sys.argv[1:4]
# side-view markers (y, z): spine from hips to nose, tail, the leg tops and the size in metres
BEASTS = {
    'bear': dict(size=1.25, hip=.36, shoulder=-.38, z=.75, neck=(-.55, .78), head=(-.78, .80), nose=(-1.05, .72), tail=[(.48, .78), (.56, .70)], top=.55, split=-.16),
    'lioness': dict(size=1.12, hip=.55, shoulder=-.16, z=.78, neck=(-.30, .78), head=(-.55, .82), nose=(-.84, .70), tail=[(.80, .78), (1.08, .58), (1.38, .60), (1.44, .86)], top=.58),
    'hyena': dict(size=1.05, hip=.34, shoulder=-.22, z=.70, neck=(-.38, .78), head=(-.62, .80), nose=(-.88, .68), tail=[(.47, .65), (.60, .65), (.73, .74)], top=.54),
    'alligator': dict(size=.95, hip=1.25, shoulder=.22, z=.50, neck=(-.02, .55), head=(-.22, .62), nose=(-.85, .75), tail=[(1.55, .42), (2.05, .24), (2.7, .17), (3.4, .05)], top=.36),
    'buffalo': dict(size=1.6, hip=.30, shoulder=-.40, z=.70, neck=(-.62, .72), head=(-.84, .80), nose=(-1.18, .70), tail=[(.45, .86), (.50, .65), (.49, .46)], top=.48),
    'moose': dict(size=2.3, hip=.18, shoulder=-.28, z=.55, neck=(-.42, .60), head=(-.54, .68), nose=(-.74, .60), tail=[(.25, .57), (.27, .52)], top=.45),
    'wolf2': dict(size=1.05, hip=.32, shoulder=-.22, z=.65, neck=(-.38, .70), head=(-.55, .74), nose=(-.78, .66), tail=[(.48, .62), (.60, .42), (.72, .22)], top=.48),
}
C = BEASTS[NAME]; LOW = NAME == 'alligator'; HOOF = NAME in ('buffalo', 'moose')
V, F, UV, col, e = scan.load(TEX + '.npz', TEX); X, Y, Z = V.T; n = len(V); A = lambda *p: np.array(p, float)
used = np.zeros(n, bool); used[F.ravel()] = True


def cx(y):
    m = used & (np.abs(Y - y) < .06) & (Z > C['top'] + (.02 if LOW else .06)); return (X[m].min() + X[m].max()) / 2 if m.sum() > 20 else 0.


P = lambda q: A(cx(q[0]), *q)
hip, sho = P((C['hip'], C['z'])), P((C['shoulder'], C['z'])); mid = P(((C['hip'] * .55 + C['shoulder'] * .45), C['z'])); neck, head = P(C['neck']), P(C['head']); nm = np.abs(Y - C['nose'][0]) < .06; nose = A(np.median(X[nm]) if nm.any() else head[0], *C['nose'])
bones = [('root', None, None, None), ('hips', 'root', hip, mid), ('spine', 'hips', mid, sho), ('chest', 'spine', sho, neck), ('neck', 'chest', neck, head), ('head', 'neck', head, nose)]
tail = [A(np.median(X[used & (np.abs(Y - y) < .05) & (np.abs(Z - z) < .12)]) if (used & (np.abs(Y - y) < .05) & (np.abs(Z - z) < .12)).any() else 0, y, z) for y, z in C['tail']]
for i in range(len(tail) - 1): bones.append((f'rump{i}', 'hips' if i == 0 else f'rump{i - 1}', tail[i], tail[i + 1]))

# the four feet, then each leg traced upwards from its foot
f = np.where(used & (Z < (.10 if LOW else .06)) & ((Y < 1.7) if LOW else (Y < 9)))[0]; split = C.get('split', .7 if LOW else (Y[f].min() + Y[f].max()) / 2); legs = {}
for side, m in (('F', Y[f] < split), ('H', Y[f] >= split)):
    q = f[m]; c = np.stack([V[q[X[q].argmin()], :2], V[q[X[q].argmax()], :2]])
    for _ in range(20): k = ((V[q, None, :2] - c)**2).sum(2).argmin(1); c = np.stack([V[q[k == i], :2].mean(0) for i in (0, 1)])
    for s, i in (('R', c[:, 0].argmin()), ('L', c[:, 0].argmax())):
        p = c[i]; line = [A(*p, .02)]; reach = .16 if LOW else .10
        for z in np.arange(.05, C['top'] * .82, .03):
            g = used & (np.abs(Z - z) < .02) & (np.hypot(X - p[0], Y - p[1]) < reach)
            if g.sum() > 3: p = p * .3 + V[g, :2].mean(0) * .7
            line.append(A(*p, z))
        line = np.array(line); at = lambda t: line[np.abs(line[:, 2] - t * C['top']).argmin()]; base = sho if side == 'F' else hip; w_ = X[used & (np.abs(Y - base[1]) < .05) & (Z > C['top'])]; half = (w_.max() - w_.min()) / 2
        top = A(base[0] + (1 if s == 'L' else -1) * half * .55, base[1], C['top'] * 1.05); legs[side + s] = [top, at(.56), at(.22), line[0]]
for k, (a, b, c, d) in legs.items(): bones += [(f'upper.{k}', 'chest' if k[0] == 'F' else 'hips', a, b), (f'lower.{k}', f'upper.{k}', b, c), (f'foot.{k}', f'lower.{k}', c, d if np.linalg.norm(d - c) > .03 else c + A(0, -.05, -.05))]
NAMES = [b[0] for b in bones]; ix = NAMES.index; B = {b[0]: b for b in bones}
print(NAME, {k: [tuple(p.round(2)) for p in v] for k, v in legs.items()})

near = lambda a, b, r, ok=True: np.where((seg(V, a, b)[0] < r) & used & ok)[0]
seeds = {'trunk': np.r_[near(hip, sho, .10 if not LOW else .16, Z > C['top']), near(sho, neck, .1, Z > C['top']), near(neck, head, .09), near(head, nose, .08), np.where(used & (Z > C['top'] * 1.45))[0]]}
seeds['trunk'] = np.r_[seeds['trunk'], np.concatenate([near(tail[i], tail[i + 1], .05 if not LOW else .15, True) for i in range(len(tail) - 1)])]
for k, (a, b, c, d) in legs.items(): seeds[k] = np.r_[near(b, c, .05), near(c, d, .06), near(a * .3 + b * .7, b, .05)]
lab = scan.label(V, e, np.ones(len(e)), seeds); w = np.zeros((n, len(bones)))
line = [hip, mid, sho, neck, head, nose]; dd = np.stack([seg(V, a, b)[0] for a, b in zip(line[:-1], line[1:])], 1); tt = np.stack([seg(V, a, b)[1] for a, b in zip(line[:-1], line[1:])], 1); i = dd.argmin(1); t = i + tt[np.arange(n), i]
c = chain(t, 5); [w.__setitem__((slice(None), ix(b)), c[:, j]) for j, b in enumerate(('hips', 'spine', 'chest', 'neck', 'head'))]
td = np.min([seg(V, a, b)[0] for a, b in zip(tail[:-1], tail[1:])], 0); arc = np.interp(Y if len(tail) > 2 or LOW else -Z, [p[1] if len(tail) > 2 or LOW else -p[2] for p in tail], np.arange(len(tail)))
if NAME in ('lioness', 'buffalo', 'wolf2'): q = np.stack([seg(V, a, b)[0] for a, b in zip(tail[:-1], tail[1:])], 1); qt = np.stack([seg(V, a, b)[1] for a, b in zip(tail[:-1], tail[1:])], 1); j = q.argmin(1); arc = j + qt[np.arange(n), j]
k = (td < (.45 if LOW else .12)) * sm(tail[0][1] - .02, tail[0][1] + (.35 if LOW else .06), Y) * (lab == 'trunk'); o = np.zeros_like(w); cc = chain(arc, len(tail) - 1)
for j in range(len(tail) - 1): o[:, ix(f'rump{j}')] = cc[:, j]
w = w * (1 - k[:, None]) + o * k[:, None]
for k, (a, b, c_, d) in legs.items():
    m = lab == k; hinge = lambda j, p, q, r: sm(-r, r, (V - j) @ ((p - q) / np.linalg.norm(p - q)))
    lo, ft = hinge(b, c_, a, .05), hinge(c_, d, b, .03); o = np.zeros_like(w); o[:, ix(f'upper.{k}')] = 1 - lo; o[:, ix(f'lower.{k}')] = lo * (1 - ft); o[:, ix(f'foot.{k}')] = lo * ft
    g = m * sm(C['top'] * 1.18, C['top'] * .80, Z); g = np.maximum(g, (lab == 'trunk') * sm(.20, .05, seg(V, a, a * .5 + b * .5)[0]) * sm(C['top'] * 1.5, C['top'] * .9, Z) * .7); w = w * (1 - g[:, None]) + o * g[:, None]
w = scan.relax(w, e, np.zeros(n, bool))
# claws, eyes and whiskers are loose pieces: they follow the skin next to them
comp = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)))[1]; size = np.bincount(comp)
if size.max() > n * .5:
    big = np.where(comp == size.argmax())[0]; from scipy.spatial import cKDTree; tree = cKDTree(V[big])
    for q in np.unique(comp[used]):
        if q != size.argmax(): m = np.where(comp == q)[0]; w[m] = w[big[tree.query(V[m].mean(0))[1]]]

S = C['size']; bl.reset(); arm_d = bpy.data.armatures.new('Rig'); arm = bpy.data.objects.new(NAME, arm_d); bpy.context.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for nm_, p, a, b in bones:
    eb = arm_d.edit_bones.new(nm_); eb.head, eb.tail = ((0, 0, 0), (0, 0, .15)) if a is None else (a * S, b * S); eb.parent = arm_d.edit_bones.get(p) if p else None
bpy.ops.object.mode_set(mode='OBJECT'); u, inv = np.unique(F, return_inverse=True); tex = {k: f'{TEX}_{k}.png' for k in ('color', 'normal', 'orm') if os.path.exists(f'{TEX}_{k}.png')}
ob = bl.mesh('Body', V[u] * S, inv.reshape(-1, 3), UV.reshape(-1, 2), bl.material('hide', img=tex['color'], normal=tex.get('normal'), orm=tex.get('orm'), rough=.8)); ob.parent = arm; ob.modifiers.new('a', 'ARMATURE').object = arm; ww = w[u]
id4 = np.argsort(-ww, 1)[:, :4]; t4 = np.take_along_axis(ww, id4, 1); t4 /= t4.sum(1, keepdims=True)
for b in np.unique(id4[t4 > .004]):
    g = ob.vertex_groups.new(name=NAMES[b])
    for c in range(4):
        for i in np.where((id4[:, c] == b) & (t4[:, c] > .004))[0]: g.add([int(i)], float(t4[i, c]), 'REPLACE')

# --- clips: every pose is a set of rotations about the model axes, then the body drops until a foot touches the ground
PH = {'FL': 0, 'HR': .05, 'FR': .5, 'HL': .55}; GAL = {'FL': .05, 'FR': .17, 'HL': .55, 'HR': .66}; TR = math.tau; sin, cos = math.sin, math.cos
R3 = lambda x=0, y=0, z=0: Quaternion((0, 0, 1), z) @ Quaternion((0, 1, 0), y) @ Quaternion((1, 0, 0), x)
fix = {}
for k, (a, b, c, d) in legs.items(): v = Vector(d - a); s = 1 if k[1] == 'L' else -1; fix[k] = Quaternion().slerp(v.rotation_difference(Vector((s * (.35 if LOW else .06) * v.length, v.length * (.02 if k[0] == 'F' else .10), -v.length))), 0 if LOW else .8)


def leg(p, k, swing, flex, splay=0):
    """swing > 0 moves the foot forward; flex folds the leg."""
    f = 1 if k[0] == 'F' else -1; p[f'upper.{k}'] = R3(-swing - flex * (.25 if f > 0 else .55), 0, splay) @ fix[k]; p[f'lower.{k}'] = R3(flex * (1.0 if f > 0 else 1.05)); p[f'foot.{k}'] = R3(flex * .5 if f > 0 else -flex * .45)


def wag(p, t, amp, lift=0, waves=1.0):
    m = len(tail) - 1
    for i in range(m): p[f'rump{i}'] = R3(-lift / m, 0, sin(t * TR - i * .8 * waves) * amp)


def pose(clip, t):
    p, up, turn = {}, 0., None; b = sin(t * TR)
    if clip in ('idle', 'combat'):
        c = clip == 'combat'; [leg(p, k, 0, .10 if c else .02) for k in legs]; p['chest'] = R3(b * .012 + (.05 if c else 0)); p['neck'] = R3((.10 if c else 0) + b * .02, 0, sin(t * TR) * (.05 if c else .16)); p['head'] = R3(-.05 if c else b * .03, 0, sin(t * TR + .5) * .08); wag(p, t, .22 if LOW else .16)
    elif clip in ('walk', 'run'):
        r = clip == 'run'; ph = (GAL if r and not LOW else PH); amp = (.62 if r else .34) * (.8 if LOW else 1)
        for k in legs:
            q = (t + ph[k]) % 1 * TR; leg(p, k, sin(q) * amp + (.06 if r else 0), max(0, cos(q))**1.3 * (1.05 if r else .62), sin(q) * .5 * (1 if k[1] == 'L' else -1) if LOW else 0)
        g = sin(t * TR + .6)
        if r and not LOW: p['hips'] = R3(-g * .13); p['spine'] = R3(g * .17); p['chest'] = R3(g * .06); p['neck'] = R3(-g * .10 + (.12 if not HOOF else .05)); p['head'] = R3(g * .04 - .08); up = max(0, sin(t * TR + 2.2)) * .06
        else: p['spine'] = R3(0, 0, sin(t * TR) * (.10 if LOW else .035)); p['chest'] = R3(0, 0, -sin(t * TR) * (.08 if LOW else .02)); p['neck'] = R3(sin(2 * t * TR) * .035); p['head'] = R3(-sin(2 * t * TR) * .02)
        wag(p, t, (.30 if LOW else .14), .35 if r and not LOW else 0)
    elif clip == 'swim':
        [leg(p, k, -1.0, .2) for k in legs]; p['hips'] = R3(0, 0, sin(t * TR) * .10); p['spine'] = R3(0, 0, -sin(t * TR) * .10); p['neck'] = R3(0, 0, sin(t * TR + 1) * .08); wag(p, t, .38)
    elif clip == 'slash':  # rear back, then lunge with the jaws
        a = sm(0, .32, t) - sm(.32, .48, t); h = sm(.34, .50, t) - sm(.62, 1, t)
        for k in legs: leg(p, k, (-.25 * h if k[0] == 'H' else .28 * h) - a * .10, .10 + a * .35 * (k[0] == 'H') + h * .1)
        p['hips'] = R3(-a * .10 + h * .05); p['chest'] = R3(-a * .16 + h * .16, 0, a * .25 - h * .2 if LOW else 0); s = .9 if HOOF else -.5
        p['neck'] = R3(a * .45 - h * .35 if HOOF else -a * .5 + h * .45, 0, a * .5 - h * .6 if LOW else a * .12); p['head'] = R3(a * .25 - h * .5 if HOOF else -a * .3 + h * .25, 0, a * .35 - h * .4 if LOW else 0); wag(p, t, .2, .2)
    elif clip == 'mine':  # rises on the hind legs and slams down
        a = sm(0, .42, t) - sm(.46, .60, t); h = sm(.52, .62, t) - sm(.75, 1, t)
        for k in legs: leg(p, k, (a * .75 if k[0] == 'F' else a * (.0 if LOW else .55)), (.75 * a if k[0] == 'F' else .30 * a) + h * .45)
        tilt = .18 if LOW else .62; p['hips'] = R3(-a * tilt); p['spine'] = R3(-a * tilt * .3 + h * .1); p['neck'] = R3(a * .25 + h * .25); p['head'] = R3(a * .2); wag(p, t, .3)
        for k in ('HL', 'HR'): p[f'upper.{k}'] = R3(a * tilt * .8) @ p[f'upper.{k}']
    elif clip == 'thrust':
        a = sm(0, .3, t) - sm(.3, .42, t); h = sm(.32, .45, t) - sm(.75, 1, t); q = max(0, t - .35) * 14
        for k in legs: leg(p, k, sin(q + PH[k] * TR) * .55 * h, .3 * a + max(0, cos(q + PH[k] * TR)) * .7 * h)
        p['neck'] = R3(a * .2 + h * .35); p['head'] = R3(h * (.35 if HOOF else -.1)); p['chest'] = R3(a * .1); wag(p, t, .15, .3)
    elif clip == 'hit':
        a = sin(min(1, t * 1.6) * math.pi); [leg(p, k, -.12 * a, .14 * a) for k in legs]; p['chest'] = R3(-.10 * a, 0, .16 * a); p['neck'] = R3(-.25 * a, 0, .35 * a); p['head'] = R3(-.15 * a, 0, .2 * a); wag(p, t, .3)
    elif clip == 'death':
        a = sm(0, .55, t); [leg(p, k, (.3 if k[0] == 'F' else -.3) * a, .55 * a) for k in legs]; p['neck'] = R3(.25 * a); p['head'] = R3(.1 * a); turn = R3(0, a * (math.pi if LOW else 1.45), 0); wag(p, t, .15 * (1 - a))
    return p, up, turn


order = [b[0] for b in bones]; rest = {b.name: b.matrix_local.copy() for b in arm_d.bones}; feet = [f'foot.{k}' for k in legs]
hang = {f'foot.{k}': (Vector(legs[k][3] * S) - rest[f'foot.{k}'].translation) for k in legs}; ground0 = {k: float(legs[k[5:]][3][2]) * S for k in feet}
girth = np.ptp(X[used & (np.abs(Y - hip[1]) < .1) & (Z > C['top'])]) * S / 2; belly = C['z'] * S
CLIPS = {'idle': (3.0, 1), 'combat': (1.6, 1), 'walk': (1.15 if not LOW else 1.5, 1), 'run': (.56 if not HOOF else .66, 1), 'slash': (1.0, 0), 'mine': (1.5, 0), 'thrust': (1.2, 0), 'hit': (.55, 0), 'death': (1.6, 0)}
if LOW: CLIPS['swim'] = (1.6, 1)
for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
ad = arm.animation_data_create()
for clip, (dur, loop) in CLIPS.items():
    act = bpy.data.actions.new(clip); act.use_fake_user = True; ad.action = act; m = max(8, round(dur * 20)); prev = {}
    for i in range(m + 1):
        p, up, turn = pose(clip, i / m); fr = i / m * dur * 30; Q, H = {}, {}
        for b in order[1:]:
            par = B[b][1]; r = rest[b].translation; Q[b] = (Q[par] if par in Q else Quaternion()) @ p.get(b, Quaternion()); H[b] = r.copy() if par == 'root' else H[par] + Q[par] @ (r - rest[par].translation)
        low = min((H[k] + Q[k] @ hang[k]).z - ground0[k] for k in feet)
        for b in order[1:]:
            pb = arm.pose.bones[b]; R = rest[b].to_quaternion(); q = R.inverted() @ p.get(b, Quaternion()) @ R; q = q if prev.get(b) is None or prev[b].dot(q) >= 0 else -q; prev[b] = q.copy(); pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=fr)
        rb = arm.pose.bones['root']; R0 = rest['root'].to_quaternion(); lift = Vector((0, 0, -low + up * S)); q = Quaternion()
        if clip == 'swim': lift = Vector((0, 0, 0))
        if turn is not None: k = min(1, i / m / .55); q = turn; pivot = Vector((0, 0, belly)); lift = Vector((0, 0, (girth * .85 - belly) * k * k)) + pivot - turn @ pivot
        rb.rotation_quaternion = R0.inverted() @ q @ R0; rb.location = R0.inverted() @ lift; rb.keyframe_insert('rotation_quaternion', frame=fr); rb.keyframe_insert('location', frame=fr)
ad.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
bl.export(OUT, [arm, ob], anim=True); print('size', os.path.getsize(OUT), 'tris', len(F))
