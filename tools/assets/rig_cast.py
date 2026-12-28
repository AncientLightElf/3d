"""Rigs the cast of supplied Sketchfab models. Geometry and textures stay as supplied; only touching surfaces that move apart are separated.
usage: python rig_cast.py <name> <mesh prefix> <adventurer.glb> <out.glb> <workdir> [rest|preview|anims]"""
import math
import sys
import numpy as np
import scan
from scan import chain, limb, seg, sm
from mathutils import Matrix, Vector

NAME, TEX, SRC, OUT, WORK = sys.argv[1:6]; MODE = sys.argv[6] if len(sys.argv) > 6 else 'anims'
V0, F, UV, col, e = scan.load(TEX + '.npz', TEX); HILT = 0
if NAME == 'wyrm':
    # the fist hides the middle of the hilt in the scan; the held sword needs it once it turns
    k = 8; a = np.arange(k) * 2 * np.pi / k; ring = np.stack([-.2 + .0125 * np.cos(a), -.052 + .0125 * np.sin(a)], 1); HILT = 2 * k; o_ = len(V0); q = np.arange(k); q1 = (q + 1) % k
    src = np.where((np.abs(V0[:, 0] + .2) < .02) & (V0[:, 2] > .86) & (V0[:, 2] < .90))[0]; f_ = np.where(np.isin(F, src).all(1))[0][:1]; uv = UV[f_[0]].mean(0) if len(f_) else UV[np.isin(F, src).any(1)][0, 0]
    V0 = np.r_[V0, np.c_[ring, np.full(k, .725)], np.c_[ring, np.full(k, .875)]]; nf = o_ + np.r_[np.c_[q, q1, q1 + k], np.c_[q, q1 + k, q + k]]; F = np.r_[F, nf]; UV = np.r_[UV, np.broadcast_to(uv, (len(nf), 3, 2))]; col = np.r_[col, np.full((HILT, 3), .08)]
    e = np.r_[e, np.unique(np.sort(np.r_[nf[:, [0, 1]], nf[:, [1, 2]], nf[:, [2, 0]]], 1), axis=0)]
X, Y, Z = V0.T; n = len(V0); lum = col.mean(1)
A = lambda *p: np.array(p, float)
bones, CH, w, NAMES = [], [], None, []
ARM = ('clavicle', 'upperarm', 'forearm', 'hand', 'fingers1', 'fingers2', 'tip'); THUMB = ('thumb1', 'thumb2', 'thumbt'); LEG = ('thigh', 'shin', 'foot', 'toe', 'toet'); TRUNK = ('hips', 'spine', 'chest', 'neck', 'head', 'top')

HUMANS = {
    'fenwillow': dict(height=1.70, trunk=[(0, -.035, .53), (0, -.045, .60), (0, -.045, .68), (0, .015, .80), (0, .012, .845), (0, .01, .965)],
        armL=[(.022, .01, .785), (.082, .02, .772), (.158, .015, .668), (.095, -.055, .622), (.062, -.075, .615), (.048, -.09, .610), (.035, -.10, .605)], thumbL=[(.075, -.075, .630), (.060, -.09, .635), (.05, -.10, .638)],
        armR=[(-.022, .01, .785), (-.082, .025, .772), (-.118, -.005, .660), (-.152, -.055, .735), (-.168, -.078, .765), (-.178, -.10, .775), (-.170, -.11, .785)], thumbR=[(-.160, -.07, .770), (-.162, -.085, .785), (-.165, -.095, .795)],
        legL=[(.060, -.040, .505), (.045, -.035, .325), (.032, -.008, .085), (.012, -.060, .025), (.005, -.095, .015)], legR=[(-.062, -.025, .505), (-.080, -.095, .330), (-.052, .015, .095), (-.062, -.020, .020), (-.066, -.048, .010)]),
    'krovath': dict(height=1.95, trunk=[(-.03, -.045, .47), (-.03, -.04, .55), (-.03, -.015, .64), (-.025, 0, .78), (-.02, -.05, .83), (-.02, -.08, .95)],
        armL=[(.03, 0, .76), (.13, -.01, .755), (.215, -.012, .60), (.262, -.045, .47), (.262, -.065, .42), (.25, -.08, .385), (.225, -.09, .355)], thumbL=[(.235, -.07, .44), (.21, -.08, .42), (.195, -.085, .40)],
        armR=[(-.085, .01, .76), (-.175, .035, .755), (-.215, .11, .60), (-.28, .10, .48), (-.28, .10, .42), (-.265, .10, .385), (-.24, .10, .355)], thumbR=[(-.25, .08, .44), (-.225, .075, .42), (-.212, .07, .40)],
        legL=[(.06, -.05, .44), (.115, -.06, .25), (.145, -.02, .07), (.16, -.10, .025), (.17, -.145, .015)], legR=[(-.11, -.01, .44), (-.13, .03, .25), (-.14, .09, .075), (-.18, .04, .025), (-.205, .005, .015)]),
    'wyrm': dict(height=2.05, trunk=[(0, -.07, .50), (0, -.07, .58), (.01, -.05, .66), (.03, -.045, .80), (.035, -.06, .84), (.035, -.06, .93)],
        armL=[(.05, -.05, .79), (.12, -.07, .775), (.19, -.135, .62), (.165, -.18, .52), (.155, -.19, .48), (.150, -.195, .46), (.145, -.20, .44)], thumbL=[(.14, -.19, .50), (.13, -.20, .48), (.125, -.20, .465)],
        armR=[(-.01, -.045, .79), (-.07, -.04, .785), (-.13, -.045, .735), (-.185, -.045, .765), (-.20, -.05, .80), (-.205, -.06, .815), (-.20, -.07, .825)], thumbR=[(-.195, -.06, .79), (-.19, -.07, .81), (-.19, -.075, .82)],
        legL=[(.05, -.07, .48), (.105, -.14, .31), (.145, -.11, .075), (.155, -.19, .02), (.155, -.24, .012)], legR=[(-.05, -.05, .48), (-.07, -.02, .31), (-.10, .015, .07), (-.14, -.02, .02), (-.16, -.045, .012)]),
    'darkelf': dict(height=1.72, trunk=[(.01, -.02, .55), (.01, -.03, .61), (.01, -.03, .69), (.01, .005, .815), (.01, -.005, .85), (.01, 0, .97)],
        armL=[(.03, .005, .80), (.085, .03, .785), (.135, .055, .665), (.168, .05, .545), (.182, .045, .51), (.192, .04, .492), (.20, .035, .475)], thumbL=[(.158, .035, .525), (.152, .03, .51), (.15, .025, .50)],
        armR=[(-.02, .005, .80), (-.07, .02, .785), (-.108, .0, .665), (-.158, -.045, .555), (-.168, -.055, .515), (-.176, -.06, .497), (-.182, -.065, .48)], thumbR=[(-.145, -.055, .53), (-.14, -.06, .515), (-.138, -.065, .505)],
        legL=[(.052, -.01, .53), (.003, .025, .31), (-.045, .06, .09), (-.05, .02, .025), (-.052, 0, .012)], legR=[(-.035, -.055, .53), (.012, -.10, .31), (.052, -.125, .09), (.064, -.16, .025), (.068, -.182, .012)]),
    'thragmor': dict(height=2.6, trunk=[(.035, .09, .47), (.04, .09, .56), (.035, .09, .67), (.005, .04, .84), (0, -.01, .88), (0, -.04, .99)],
        armL=[(.07, .06, .83), (.235, .01, .79), (.285, -.045, .62), (.32, -.105, .475), (.305, -.12, .43), (.285, -.12, .405), (.265, -.12, .39)], thumbL=[(.275, -.13, .45), (.26, -.135, .43), (.255, -.14, .41)],
        armR=[(-.04, .10, .83), (-.155, .185, .79), (-.215, .26, .635), (-.262, .215, .515), (-.25, .18, .455), (-.24, .17, .435), (-.23, .16, .42)], thumbR=[(-.225, .19, .47), (-.21, .18, .45), (-.205, .17, .44)],
        legL=[(.115, .04, .43), (.185, -.03, .25), (.195, .01, .08), (.20, -.09, .035), (.205, -.15, .02)], legR=[(-.05, .13, .43), (-.105, .20, .25), (-.11, .235, .08), (-.135, .17, .035), (-.15, .13, .02)]),
    'durnhelm': dict(height=1.45, trunk=[(.005, .01, .45), (0, 0, .53), (0, 0, .64), (0, -.01, .80), (0, -.04, .845), (0, -.04, .95)],
        armL=[(.04, .01, .77), (.15, .02, .76), (.205, .01, .62), (.24, -.07, .465), (.225, -.09, .425), (.21, -.095, .405), (.20, -.10, .39)], thumbL=[(.205, -.09, .44), (.19, -.10, .42), (.185, -.10, .41)],
        armR=[(-.04, .01, .77), (-.14, .02, .76), (-.165, .05, .615), (-.225, -.08, .655), (-.225, -.125, .685), (-.215, -.155, .69), (-.20, -.16, .685)], thumbR=[(-.20, -.12, .70), (-.195, -.14, .705), (-.19, -.15, .70)],
        legL=[(.07, -.01, .42), (.135, -.09, .26), (.155, -.045, .10), (.175, -.11, .025), (.185, -.15, .012)], legR=[(-.07, .01, .42), (-.115, -.02, .26), (-.10, .09, .10), (-.125, .045, .025), (-.145, .015, .012)]),
    'ogre': dict(height=3.0, trunk=[(0, .06, .42), (0, .05, .52), (0, .06, .66), (0, .05, .84), (0, .01, .88), (0, -.03, .99)],
        armL=[(.06, .08, .82), (.24, .13, .79), (.385, .11, .585), (.48, .045, .42), (.505, .01, .35), (.51, 0, .30), (.49, -.01, .245)], thumbL=[(.44, -.01, .40), (.42, -.045, .36), (.418, -.05, .31)],
        armR=[(-.06, .08, .82), (-.24, .13, .79), (-.385, .11, .585), (-.48, .045, .42), (-.505, .01, .35), (-.51, 0, .30), (-.49, -.01, .245)], thumbR=[(-.44, -.01, .40), (-.42, -.045, .36), (-.418, -.05, .31)],
        legL=[(.10, .01, .37), (.11, .005, .235), (.11, .05, .09), (.115, -.03, .03), (.118, -.08, .015)], legR=[(-.10, .01, .37), (-.11, .005, .235), (-.11, .05, .09), (-.115, -.03, .03), (-.118, -.08, .015)]),
}


def add_chain(nm, parent, pts):
    for i in range(len(pts) - 1): bones.append((f'{nm}_{i}', parent if i == 0 else f'{nm}_{i - 1}', A(*pts[i]), A(*pts[i + 1])))


def finish():
    """Allocates the weight matrix once every bone is known."""
    global w, NAMES; NAMES = [b[0] for b in bones]; w = np.zeros((n, len(bones)))


ix = lambda k: NAMES.index(k)


def put(mask, cols, val): w[np.ix_(np.where(mask)[0], [ix(c) for c in cols])] = val


def mix(k, other):
    """Blends towards another weight matrix by the per-vertex factor k."""
    global w; w = w * (1 - k[:, None]) + other * k[:, None]


def columns(names, m, gate, along, sharp):
    """Weights for parallel chains: `gate` is (n, chains) distance, `along` the chain coordinate in 0..m."""
    g = np.exp(-(gate / sharp)**2) + 1e-9; g /= g.sum(1, keepdims=True); c = chain(along, m); o = np.zeros((n, len(bones)))
    for k, nm in enumerate(names):
        for i in range(m): o[:, ix(f'{nm}_{i}')] = c[:, i] * g[:, k]
    return o


def human(cfg):
    J = {k: A(*v) for k, v in zip(TRUNK, cfg['trunk'])}
    for s in 'LR':
        for ks, key in ((ARM, 'arm'), (THUMB, 'thumb'), (LEG, 'leg')): J.update({f'{k}.{s}': A(*v) for k, v in zip(ks, cfg[key + s])})
    T = lambda p: np.asarray(p, float) * cfg['height']; bones.extend(scan.skeleton(J)); H = NAME
    near = lambda a, b, r, extra=True: np.where((seg(V0, J[a], J[b])[0] < r) & extra)[0]
    prop = np.zeros(n, bool); prop2 = np.zeros((2, n), bool); staff = H in ('fenwillow', 'durnhelm'); free = np.zeros(n, bool); hair = np.zeros(n, bool); cost = np.ones(len(e)); GRIP = None
    if H == 'fenwillow':
        rod = seg(V0, A(-.1765, -.0865, 1.0), A(-.142, -.066, 0))[0]; fist = np.linalg.norm(V0 - J['fingers1.R'], axis=1) < .045
        prop = (rod < .0245) & (X < -.115) & ~(fist & ((col[:, 0] - col[:, 2] > .12) | (rod > .0125))); GRIP = (A(-.170, -.082, .77), A(-.1755, -.0855, .95))
        green = (col[:, 1] > col[:, 0] * 1.05); blond = (col[:, 0] > .42) & (col[:, 0] - col[:, 2] > .19) & (col[:, 1] - col[:, 2] > .085)
        hair = (Z > .60) & ~green & ~prop & ((Y > .055) & (Z < .86) | (Z > .905) | blond & ((Z > .82) | (np.abs(X) > .045) & (Y < -.02) & (Z > .62) & (np.abs(X) < .125) | (np.abs(X) > .10) & (Y > .02)))
    if H == 'wyrm':
        prop = (X < -.10) & (Y < .012) & (Y > -.095) & (Z < .745) & (np.abs(X + .2) < np.where(Z > .60, .135, .062 * np.clip(Z / .13, .12, 1))) | (np.abs(X + .2) < np.where(Z > .90, .05, .021)) & (np.abs(Y + .05) < .05) & (Z > .815); prop[-HILT:] = True; GRIP = (A(-.2, -.052, .795), A(-.2, -.052, .5))
    if H == 'durnhelm':
        rod = seg(V0, A(-.245, -.16, 1.0), A(-.232, -.155, .76))[0], seg(V0, A(-.232, -.155, .76), A(-.14, -.105, 0))[0]; fist = (np.linalg.norm(V0 - A(-.215, -.14, .685), axis=1) < .05) & (col[:, 0] - col[:, 2] > .10)
        prop = ((rod[0] < .03) | (Z > .78) & (X < -.17) & (Y < -.095) | (rod[1] < .036) & (Z < .78)) & (Y < -.075) & ~fist & (X < -.115); GRIP = (A(-.222, -.145, .70), A(-.236, -.155, .90))
        hair = (Y > .098) & (Z > .02) & (np.abs(X) < .165) & ((Z > .15) | (np.abs(X) < .035))
    if H == 'thragmor':
        prop2[0] = (Y < -.165) & (X > .06) & (Z < .52) & (Z > .17) | (Y < -.10) & (X < .27) & (X > .06) & (Z < .40) & (Z > .19) & (Y < -.19 + .0 * X)
        prop2[1] = (X < -.245) & (Z < .49) & (Y < .115) | (seg(V0, A(-.05, .40, .565), A(-.235, .20, .46))[0] < .034) & (Y > .235) & (Z < .59)
    if H == 'darkelf':
        for k, sg in enumerate((1, -1)): prop2[k] = (X * sg > .165) & (Z < .492) & (seg(V0, A(.18 * sg, (.035, -.06)[k], .50), A(.275 * sg, (-.005, -.118)[k], .375))[0] < .05)
    held = prop | prop2.any(0)
    for m_, c_ in ((prop, 200), (prop2.any(0), 60), (hair, 40)): cost = cost * np.where(m_[e[:, 0]] != m_[e[:, 1]], c_, 1)
    ok = ~held & ~hair; r = dict(krovath=.040, thragmor=.055, ogre=.06, durnhelm=.040, darkelf=.026).get(H, .030)
    P = {'torso': np.r_[near('hips', 'spine', r * 2, ok), near('spine', 'chest', r * 2.2, ok), near('chest', 'neck', r * 1.8, ok)], 'head': np.r_[near('head', 'top', r * 1.6, ~prop)]}
    for s in 'LR':
        P[f'arm{s}'] = np.r_[near(f'upperarm.{s}', f'forearm.{s}', r, ok), near(f'forearm.{s}', f'hand.{s}', r, ok), near(f'hand.{s}', f'tip.{s}', r * .8, ok)]
        P[f'leg{s}'] = np.r_[near(f'thigh.{s}', f'shin.{s}', r * 1.5, ok & (Z < J[f'thigh.{s}'][2] - .05)), near(f'shin.{s}', f'foot.{s}', r * 1.4, ok), near(f'foot.{s}', f'toet.{s}', r * 1.2, ok)]
    if H == 'wyrm': P['cape'] = np.where(ok & ((Y > .06) & (Z < .72) | (np.abs(X) > .24) & (Z < .5) | (Z < .40) & (np.abs(X - .02) > .17)))[0]
    if H == 'darkelf': P['cape'] = np.where(ok & (Z < .52) & ((np.abs(X) > .095) & (np.abs(X) < .165) & (Z < .47) | (Y > .105)))[0]; P['torso'] = np.r_[P['torso'], np.where((Z > .66) & (Z < .83) & (Y > .075))[0]]
    P = {k: v for k, v in P.items() if len(v)}; lab = scan.label(V0, e, cost, P); lab[prop] = 'prop'
    for k, s in enumerate('LR'): lab[prop2[k]] = f'held{s}'
    if H == 'fenwillow': lab[hair] = 'hair'; lab[np.isin(lab, ['armL', 'armR']) & green] = 'torso'; lab[np.isin(lab, ['legL', 'legR']) & (Z > .53)] = 'torso'; lab[np.isin(lab, ['armL']) & (X < .075) & (Z < .60)] = 'torso'
    if H == 'krovath': lab[np.isin(lab, ['legL', 'legR']) & (Z > .46)] = 'torso'
    if H == 'wyrm': lab[np.isin(lab, ['legL', 'legR']) & (Z > .50)] = 'torso'
    if H == 'darkelf': lab[(lab == 'cape') & (Z > .60)] = 'torso'; lab[np.isin(lab, ['legL', 'legR']) & (Z > .57)] = 'torso'
    if H == 'durnhelm': lab[hair] = 'hair'; lab[np.isin(lab, ['legL', 'legR']) & (Z > .42)] = 'torso'
    if H == 'thragmor': lab[np.isin(lab, ['legL', 'legR']) & (Z > .46)] = 'torso'
    if H == 'ogre': lab[np.isin(lab, ['legL', 'legR']) & (Z > .38)] = 'torso'
    for s in 'LR':
        far = np.min([seg(V0, J[f'{a_}.{s}'], J[f'{b_}.{s}'])[0] for a_, b_ in zip(ARM[1:-1], ARM[2:])], 0); lab[(lab == f'arm{s}') & (far > dict(fenwillow=np.where(Z < .64, .030, .044), krovath=.12, wyrm=.13, darkelf=.036, thragmor=.13, ogre=.2, durnhelm=.085)[H])] = 'torso'
    print({str(k): int((lab == k).sum()) for k in np.unique(lab)})
    # secondary chains
    if H == 'fenwillow':
        COL = (-.075, -.025, .025, .075); HZ = np.linspace(.86, .615, 5)
        for k, x in enumerate(COL): add_chain(f'hair{k}', 'head', [(x * (.7 + .3 * i / 4), .045 + .012 * i, z) for i, z in enumerate(HZ)])
        for s, x in (('L', .055), ('R', -.075)): add_chain(f'lock{s}', 'head', [(x * .95, -.030, .86), (x, -.050, .78), (x, -.085, .71), (x * 1.05, -.100, .645)])
    if H == 'krovath':
        add_chain('skirt0', 'hips', [(-.03, -.13, .42), (-.03, -.125, .30), (-.03, -.12, .17)]); add_chain('skirt1', 'hips', [(-.02, .06, .44), (-.02, .075, .32), (-.02, .085, .20)])
    if H == 'wyrm':
        CAP = [(-.33, .02, .03), (-.16, .19, .02), (.02, .25, .02), (.20, .22, .02), (.36, .05, .03)]
        for k, p in enumerate(CAP): top = A(np.clip(p[0] * .32, -.07, .13), .03 + p[1] * .12, .76); add_chain(f'drape{k}', 'chest', [tuple(top + (A(*p) - top) * t) for t in (0, .28, .52, .76, 1)])
        add_chain('skirt0', 'hips', [(-.015, -.16, .50), (-.015, -.165, .32), (-.015, -.17, .14)])
    if H == 'darkelf':
        CAP = [(-.145, .06, .18), (-.10, .10, .28), (0, .15, .30), (.075, .17, .20), (.11, .08, .33)]
        for k, p in enumerate(CAP): top = A(p[0] * .75, .055, .56); add_chain(f'drape{k}', 'hips', [tuple(top + (A(*p) - top) * t) for t in (0, .36, .70, 1)])
        add_chain('lockR', 'chest', [(-.055, -.075, .78), (-.06, -.095, .70), (-.075, -.11, .62), (-.07, -.115, .55)])
    if H == 'durnhelm':
        for k, x in enumerate((-.09, 0, .09)): add_chain(f'hair{k}', 'chest', [(x, .11, .80), (x, .14, .62), (x, .15, .44), (x, .155, .26), (x * .6, .15, .06)])
        add_chain('skirt0', 'hips', [(-.01, -.10, .43), (-.01, -.105, .28), (-.005, -.10, .12)])
    if H == 'thragmor': add_chain('skirt0', 'hips', [(.0, -.05, .45), (0, -.05, .33), (0, -.04, .20)]); add_chain('skirt1', 'hips', [(.07, .24, .46), (.07, .25, .32), (.06, .24, .16)])
    if GRIP: bones.append(('held', 'hand.R', *GRIP))
    finish()
    z0, z1, z2 = J['hips'][2], J['spine'][2], J['chest'][2]; m = lab == 'torso'; a, b = sm(z0 + .02, z1 + .03, Z), sm(z1 + .02, z2 + .03, Z); put(m, ['hips', 'spine', 'chest'], np.stack([1 - a, a * (1 - b), a * b], 1)[m])
    nz, hz = J['neck'][2], J['head'][2]; m = np.isin(lab, ['head', 'hair']); k = sm(nz + .3 * (hz - nz), hz + .005, Z) if H != 'krovath' else sm(.02, -.045, Y) * sm(.72, .78, Z)
    put(m, ['neck', 'head'], np.stack([1 - k, k], 1)[m])
    c = (lab == 'torso') & (Z > nz - .012) & (np.abs(X - J['neck'][0]) < .045); k = sm(nz - .012, nz + .02, Z) * c * (.8 if H != 'krovath' else .5); o = np.zeros_like(w); o[:, ix('neck')] = 1; mix(k, o)
    for s in 'LR':
        m = lab == f'arm{s}'; put(m, [f'{b_}.{s}' for b_ in ARM[:-1]], limb(V0[m], J, [f'{b_}.{s}' for b_ in ARM], tuple(x * dict(krovath=1.6, thragmor=1.8, ogre=2.4, durnhelm=1.5).get(H, 1) for x in (.024, .024, .014, .009, .008))))
        dt = seg(V0, J[f'thumb1.{s}'], J[f'thumbt.{s}'])[0]; t_ = m & (dt < .012) & (dt < seg(V0, J[f'fingers1.{s}'], J[f'tip.{s}'])[0]); w[t_] = 0; w[t_, ix(f'thumb1.{s}')] = 1
        if H in ('darkelf', 'thragmor'):  # both hands stay closed around their weapons
            q = [ix(f'{b_}.{s}') for b_ in ('fingers1', 'fingers2', 'thumb1', 'thumb2')]; w[:, ix(f'hand.{s}')] += w[:, q].sum(1); w[:, q] = 0; h_ = lab == f'held{s}'; w[h_] = 0; w[h_, ix(f'hand.{s}')] = 1
        m = lab == f'leg{s}'; put(m, [f'{b_}.{s}' for b_ in LEG[:-1]], limb(V0[m], J, [f'{b_}.{s}' for b_ in LEG], (.034, .022, .014)))
        tz = J[f'thigh.{s}'][2]; k = sm(tz - .07, tz + .03, Z) * m; o = np.zeros_like(w); o[:, ix('hips')] = 1; mix(k, o)
        # flesh around the hip joint follows the thigh a little, so bends stay round
        sg = 1 if s == 'L' else -1; k = (lab == 'torso') * sm(tz + .06, tz - .03, Z) * sm(-.005, .03, (X - J['hips'][0]) * sg) * .65; o = np.zeros_like(w); o[:, ix(f'thigh.{s}')] = 1; mix(k, o)
        if H == 'fenwillow': k = (lab == 'torso') * green * sm(.055, .12, X * sg) * sm(.60, .70, Z) * .75; o = np.zeros_like(w); o[:, ix(f'upperarm.{s}')] = 1; mix(k, o)
    if H == 'fenwillow':
        back = hair & (Y > .015) & (Z < .88); along = np.interp(-Z, -HZ, np.arange(5.)); mix(back * sm(.87, .80, Z), columns([f'hair{k}' for k in range(4)], 4, np.abs(X[:, None] - A(*COL)), along, .032))
        fr = hair & ~back & (Z < .86); along = np.interp(-Z, [-.86, -.78, -.71, -.645], np.arange(4.)); mix(fr * sm(.86, .80, Z), columns(['lockL', 'lockR'], 3, np.stack([np.where(X > 0, 0, 1), np.where(X > 0, 1, 0)], 1), along, .3))
    if H == 'krovath':
        for nm, m in (('skirt0', (Y < -.09) & (np.abs(X + .03) < .095)), ('skirt1', (Y > .035) & (np.abs(X + .02) < .085))): mix((m & np.isin(lab, ['torso', 'legL', 'legR'])) * sm(.43, .36, Z), columns([nm], 2, np.zeros((n, 1)), np.interp(-Z, [-.43, -.30, -.17], [0, 1, 2.]), 1))
    if H == 'wyrm':
        cm = lab == 'cape'; P_ = np.stack([seg(V0, *(b_[2] for b_ in bones if b_[0] in (f'drape{k}_0', f'drape{k}_3')))[0] for k in range(5)], 1); mix(cm.astype(float), columns([f'drape{k}' for k in range(5)], 4, P_, np.interp(-Z, -np.linspace(.76, .02, 5), np.arange(5.)), .085))
        mix(((np.isin(lab, ['torso', 'legL', 'legR'])) & (np.abs(X + .015) < .055) & (Y < -.125) & (Z < .52)) * sm(.52, .44, Z), columns(['skirt0'], 2, np.zeros((n, 1)), np.interp(-Z, [-.5, -.32, -.14], [0, 1, 2.]), 1))
    if H == 'darkelf':
        cm = lab == 'cape'; P_ = np.stack([seg(V0, *(b_[2] for b_ in bones if b_[0] in (f'drape{k}_0', f'drape{k}_2')))[0] for k in range(5)], 1); mix(cm * sm(.59, .52, Z), columns([f'drape{k}' for k in range(5)], 3, P_, np.interp(-Z, [-.58, -.45, -.32, -.20], np.arange(4.)), .05))
        for s, sg in (('L', 1), ('R', -1)): k = (lab == 'torso') * sm(.055, .10, X * sg) * (Z > .64) * (Z < .81) * .6; o = np.zeros_like(w); o[:, ix(f'upperarm.{s}')] = 1; mix(k, o)
        k = (lum > .42) & (col.max(1) - col.min(1) < .10) & (X < -.03) & (X > -.115) & (Y < -.055) & (Z < .80) & (Z > .53) & (lab == 'torso'); mix(k * sm(.79, .74, Z), columns(['lockR'], 3, np.zeros((n, 1)), np.interp(-Z, [-.78, -.70, -.62, -.55], np.arange(4.)), 1))
    if H == 'durnhelm':
        mix(hair * sm(.80, .72, Z), columns(['hair0', 'hair1', 'hair2'], 4, np.abs(X[:, None] - A(-.09, 0, .09)), np.interp(-Z, [-.80, -.62, -.44, -.26, -.06], np.arange(5.)), .05))
        mix((np.isin(lab, ['torso', 'legL', 'legR']) & (Y < -.06) & (np.abs(X + .01) < .075)) * sm(.44, .37, Z), columns(['skirt0'], 2, np.zeros((n, 1)), np.interp(-Z, [-.43, -.28, -.12], [0, 1, 2.]), 1))
    if H == 'thragmor':
        for nm, m in (('skirt0', (Y < .02) & (np.abs(X) < .10)), ('skirt1', (Y > .17) & (np.abs(X - .07) < .13))): mix((m & np.isin(lab, ['torso', 'legL', 'legR'])) * sm(.47, .40, Z), columns([nm], 2, np.zeros((n, 1)), np.interp(-Z, [-.46, -.32, -.18], [0, 1, 2.]), 1))
    if GRIP: w[prop] = 0; w[prop, ix('held')] = 1
    w[w.sum(1) < 1e-6, ix('hips')] = 1
    # separate parts that move apart: hands on hips, hair on shoulders, held weapons
    gr = np.select([lab == 'prop', lab == 'hair', lab == 'cape', lab == 'armL', lab == 'armR', lab == 'heldL', lab == 'heldR'], [5, 3, 4, 1, 2, 1, 2], 0); armpit = min(J['upperarm.L'][2], J['upperarm.R'][2]) - dict(fenwillow=.045, krovath=.125, wyrm=.10, darkelf=.06, thragmor=.13, ogre=1, durnhelm=.13)[H]

    def severed(a, b):
        d = gr[a] != gr[b]; pr = (gr[a] == 5) | (gr[b] == 5); hh = (gr[a] == 3) | (gr[b] == 3); cp = (gr[a] == 4) | (gr[b] == 4)
        if H == 'durnhelm': hh &= np.isin(gr[a], (1, 2)) | np.isin(gr[b], (1, 2)); d = d & ~((gr[a] == 3) ^ (gr[b] == 3)) | d & hh
        return d & (pr | hh & (Z[a] < J['head'][2] - .03) | cp & (Z[a] < .42) | ~pr & ~hh & ~cp & (Z[a] < armpit))
    legs = lambda f: np.isin(lab, ['legL'])[f].any(1) & np.isin(lab, ['legR'])[f].any(1) & (Z[f].mean(1) < min(J['thigh.L'][2], J['thigh.R'][2]) - .03)
    keep = ~(severed(F[:, 0], F[:, 1]) | severed(F[:, 1], F[:, 2]) | severed(F[:, 2], F[:, 0]) | legs(F))
    if H == 'ogre': c_ = V0[F].mean(1); keep &= ~((np.abs(c_[:, 0]) < .05) & (c_[:, 2] < .37) & (c_[:, 2] > .22) & (c_[:, 1] > -.06) & (c_[:, 1] < .15) & (UV[..., 0].mean(1) > .667) & (np.linalg.norm(c_[:, :2] - [0, .05], axis=1) < .09))
    print('cut', int((~keep).sum()))
    W = scan.relax(w, e[~severed(e[:, 0], e[:, 1])], prop); TILT = {'run': 30, 'swim': 75, 'fall': 25, 'jump': 25, 'walk': 10, 'roll': 60, 'cast': 35, 'thrust': 80, 'slash': 60, 'slash2': 70, 'slash3': 90}

    def hold(clip, Wm, rest):
        """The staff keeps its own upright orientation; a sword leads the forearm when it is used."""
        if clip == 'idle' or staff and clip in ('walk', 'fly', 'interact'):  # the pose the model was sculpted in
            B = Wm['chest'] @ rest['chest'].T
            for b_ in rest:
                if b_[-2:] in ('.L', '.R') and b_[:-2] in ARM + THUMB and (clip == 'idle' or b_[-1] == 'R'): Wm[b_] = B @ rest[b_]
            Wm['held'] = B @ rest['held']; return
        h = Wm['chest'] @ rest['chest'].T; yaw = Matrix.Rotation(math.atan2(h[1, 0], h[0, 0]), 3, 'Z')
        if staff: Wm['held'] = np.array(yaw @ Matrix.Rotation(math.radians(TILT.get(clip, 5)), 3, 'X')) @ rest['held']; return
        fore = Vector(Wm['forearm.R'][:, 1]); up = Vector((0, 0, 1)); d = (fore + up * .35).normalized() if clip in ('slash', 'slash2', 'slash3', 'thrust', 'combat', 'skyward', 'spin', 'cast') else (yaw @ Vector((-.35, .55 if clip == 'run' else -.35, -1))).normalized()
        Wm['held'] = np.array(Vector(rest['held'][:, 1]).rotation_difference(d).to_matrix()) @ rest['held']
    scan.build(NAME.title(), V0, F[keep], UV[keep], W, bones, T, J, {'Body': (np.ones(int(keep.sum()), bool), True)}, TEX, SRC, OUT, WORK, MODE, hold if GRIP else None)


def statue(height, build_weights):
    """Characters animated by code: a trunk with a turning head plus spring chains."""
    build_weights(); T = lambda p: np.asarray(p, float) * height
    scan.build(NAME.title(), V0, F, UV, scan.relax(w, e, np.zeros(n, bool)), bones, T, None, {'Body': (np.ones(len(F), bool), True)}, TEX, SRC, OUT, WORK, 'rest' if MODE == 'rest' else 'static')


def trunk(pts):
    J = [A(*p) for p in pts]; bones.append(('root', None, None, None)); par = 'root'
    for i, k in enumerate(TRUNK[:-1]): bones.append((k, par, J[i], J[i + 1])); par = k


def stack(levels, z):
    """Blends hips, spine, chest, neck and head at the given heights."""
    o = np.zeros((n, len(bones))); up_ = np.ones(n)
    for k, (a, b) in zip(TRUNK[:-2], levels): s_ = sm(a, b, z); o[:, ix(k)] = up_ * (1 - s_); up_ = up_ * s_
    o[:, ix('head')] = up_; return o


def paladin():
    global w; trunk([(0, .06, .52), (0, .06, .60), (0, .06, .70), (0, .055, .84), (0, .045, .87), (0, .04, .99)]); bones.append(('axe', 'root', A(0, -.125, .60), A(0, -.125, .1)))
    SK = [(-.10, -.03), (0, -.035), (.10, -.03), (.12, .12), (0, .14), (-.12, .12)]
    for k, (x, y) in enumerate(SK): add_chain(f'skirt{k}', 'hips', [(x, y, .46), (x * 1.15, y * 1.1, .32), (x * 1.3, y * 1.15, .18)])
    add_chain('drape0', 'chest', [(.15, .06, .78), (.175, .07, .66), (.18, .07, .52)]); finish(); w = stack([(.55, .62), (.62, .74), (.84, .86), (.86, .875)], Z)
    red = (col[:, 0] > .38) & (col[:, 0] - col[:, 2] > .02) | (lum > .55); cl = red & (Z < .46) & (Z > .12) & ((Y > .03) | (np.abs(X) < .10)) & (Y > -.07)
    mix(cl * sm(.46, .38, Z), columns([f'skirt{k}' for k in range(6)], 2, np.stack([np.hypot(X - x * 1.2, Y - y) for x, y in SK], 1), np.interp(-Z, [-.46, -.32, -.18], [0, 1, 2.]), .06))
    mix(((X > .14) & (Z < .80) & (Z > .46) & (Y > 0)) * sm(.80, .72, Z), columns(['drape0'], 2, np.zeros((n, 1)), np.interp(-Z, [-.78, -.66, -.52], [0, 1, 2.]), 1))
    o = np.zeros_like(w); o[:, ix('axe')] = 1; mix(((Y < -.09) & (Z < .64) | (Y < -.075) & (Z < .20)).astype(float), o); hands = (Y < -.045) & (Z > .58) & (Z < .74); mix(hands * .85, o)


def nyxarion():
    global w; trunk([(.07, -.09, .43), (.07, -.09, .51), (.07, -.08, .59), (.075, -.08, .70), (.075, -.09, .725), (.075, -.09, .82)])
    bones.append(('halo', 'chest', A(.17, .13, .67), A(.17, .13, .80))); bones.append(('upperarm.R', 'chest', A(-.005, -.05, .66), A(-.05, 0, .53))); bones.append(('scythe', 'upperarm.R', A(-.08, -.02, .42), A(-.3, -.11, .15))); bones.append(('upperarm.L', 'chest', A(.165, -.06, .66), A(.2, -.15, .42)))
    for k, (x, y) in enumerate(((.02, .03), (.09, .05), (.16, .03))): add_chain(f'hair{k}', 'head', [(x, -.02, .75), (x * 1.1, y, .66), (x * 1.2, y + .02, .57), (x * 1.3, y + .02, .49)])
    CP = [(-.15, -.16, .08), (0, .06, .10), (.13, .12, .08), (.28, .14, .10), (.44, .15, .10)]
    for k, p in enumerate(CP): top = A(.07 + (p[0] - .07) * .28, -.03 + p[1] * .1, .46); add_chain(f'drape{k}', 'hips', [tuple(top + (A(*p) - top) * t) for t in (0, .33, .66, 1)])
    finish(); w = stack([(.45, .53), (.53, .62), (.69, .715), (.715, .735)], Z); from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    comp = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)))[1]; halo = comp != np.bincount(comp).argmax()
    white = (lum > .33) & (col.max(1) - col.min(1) < .12) & (Y > -.05) & (Z > .46); purple = (col[:, 2] > col[:, 1] * 1.25) & (Z < .46)
    mix((white & ~halo) * sm(.76, .68, Z), columns(['hair0', 'hair1', 'hair2'], 3, np.stack([np.abs(X - x * 1.15) for x in (.02, .09, .16)], 1), np.interp(-Z, [-.75, -.66, -.57, -.49], np.arange(4.)), .04))
    rod = seg(V0, A(-.075, -.03, .42), A(-.3, -.11, .16))[0]; sc = ~halo & ((X < -.215) | (X < -.095) & (Z < .40) & ((rod < .03) | (Y < -.05) & (Z < .10) & (X < -.11)) | (X < -.09) & (Z > .43) & (Z < .54) & (X < -.10))
    cape = ~halo & ~sc & (Z < .44) & ((Y > 0) | purple | (X < -.09) | (X > .27)); mix(cape * sm(.45, .36, Z), columns([f'drape{k}' for k in range(5)], 3, np.stack([seg(V0, bones[ix(f'drape{k}_0')][2], bones[ix(f'drape{k}_2')][3])[0] for k in range(5)], 1), np.interp(-Z, [-.46, -.34, -.22, -.09], np.arange(4.)), .07))
    for s, a, b, m in (('R', J_[0], J_[1], (X < .0)), ('L', J_[2], J_[3], (X > .165))): o = np.zeros_like(w); o[:, ix(f'upperarm.{s}')] = 1; d = seg(V0, a, b)[0]; mix((m & ~halo & ~cape & ~white & (Z > .36) & (Z < .70)) * sm(.075, .045, d), o)
    for m, k in ((halo, 'halo'), (sc, 'scythe')): w[m] = 0; w[m, ix(k)] = 1


J_ = (A(-.005, -.05, .66), A(-.075, -.02, .42), A(.18, -.06, .66), A(.205, -.15, .42))


def shirayume():
    global w; trunk([(.02, .04, .24), (0, -.02, .38), (0, -.08, .50), (-.02, -.20, .62), (-.03, -.27, .66), (-.05, -.36, .82)])
    TIPS = [(-.05, .42, .95), (.17, .42, .93), (-.38, .40, .80), (.48, .42, .62), (-.52, .46, .60), (.46, .44, .42), (-.52, .42, .30), (.40, .30, .22)]; root = A(.02, .17, .36)
    for k, t in enumerate(TIPS):
        t = A(*t); mid = root + (t - root) * .5 + A(0, .06, -.05 if t[2] > .5 else -.02); q = [(1 - u)**2 * root + 2 * u * (1 - u) * mid + u * u * t for u in (0, .25, .5, .75, 1)]; add_chain(f'tail{k}', 'hips', [tuple(p) for p in q])
    for k, x in enumerate((-.13, -.02, .10)): add_chain(f'hair{k}', 'head', [(x, -.25, .77), (x, -.12, .70), (x, -.01, .62), (x, .08, .54)])
    finish(); k = sm(-.17, -.235, Y) * sm(.52, .60, Z) * (X < .10) * (X > -.24); body = np.zeros_like(w); t = sm(.46, .56, Z); s_ = sm(.32, .42, Z); body[:, ix('hips')] = 1 - s_; body[:, ix('spine')] = s_ * (1 - t); body[:, ix('chest')] = s_ * t; w = body
    o = np.zeros_like(w); o[:, ix('head')] = 1; fa = (X > .12) & (Y > -.42) & (Z < .64); mix(k * ~fa, o)
    fur = (Y > .16) & (Z > .10) & ~((Y < .26) & (Z < .24) & (np.abs(X) < .3)); D = np.stack([np.min([seg(V0, b[2], b[3])[0] for b in bones if b[0].startswith(f'tail{q}_')], 0) for q in range(8)], 1); L = np.zeros((n, 8))
    for q in range(8):
        bs = [b for b in bones if b[0].startswith(f'tail{q}_')]; dd = np.stack([seg(V0, b[2], b[3])[0] for b in bs], 1); tt = np.stack([seg(V0, b[2], b[3])[1] for b in bs], 1); i = dd.argmin(1); L[:, q] = i + tt[np.arange(n), i]
    g = np.exp(-(D / .055)**2) + 1e-9; g /= g.sum(1, keepdims=True); o = np.zeros_like(w)
    for q in range(8):
        c = chain(L[:, q], 4)
        for i in range(4): o[:, ix(f'tail{q}_{i}')] = c[:, i] * g[:, q]
    mix(fur * sm(.16, .24, Y), o); hr = (lum > .50) & (Y > -.24) & (Y < .16) & (Z > .50); mix(hr * sm(-.24, -.14, Y), columns(['hair0', 'hair1', 'hair2'], 3, np.stack([np.abs(X - x) for x in (-.13, -.02, .10)], 1), np.interp(Y, [-.25, -.12, -.01, .08], np.arange(4.)), .05))


def ring(nm, count, top, bottom, parent, m):
    """A closed ring of cloth chains; `top` and `bottom` are (cx, cy, rx, ry, z)."""
    out = []
    for k in range(count):
        a = k / count * 2 * math.pi; P_ = [A(c[0] + math.sin(a) * c[2], c[1] - math.cos(a) * c[3], c[4]) for c in (top, bottom)]; add_chain(f'{nm}{k}', parent, [tuple(P_[0] + (P_[1] - P_[0]) * i / m) for i in range(m + 1)]); out.append(P_)
    return out


def exorcist():
    global w; trunk([(.04, -.06, .55), (.045, -.07, .63), (.055, -.07, .71), (.045, -.03, .855), (.045, -.04, .885), (.045, -.03, .985)]); HX = (-.20, -.09, .02, .12, .22); HZ = (.84, .68, .52, .36, .22)
    for k, x in enumerate(HX): add_chain(f'hair{k}', 'head', [(.045 + (x - .045) * min(1, .35 + i * .3), .05 + .03 * i, z) for i, z in enumerate(HZ)])
    RG = ring('skirt', 6, (.04, -.05, .07, .07, .52), (.03, -.05, .14, .10, .14), 'hips', 3); finish(); w = stack([(.56, .64), (.64, .74), (.84, .865), (.865, .885)], Z)
    pale = (lum > .30) & (col.max(1) - col.min(1) < .14); spear = seg(V0, A(-.26, -.20, 1), A(-.095, -.08, 0))[0] < .035; hr = pale & ~spear & (Y > .035) & (Z < .88) & (Z > .10) & ((Z > .5) | (Y > .075) | (np.abs(X - .03) > .13))
    mix(hr * sm(.88, .78, Z), columns([f'hair{k}' for k in range(5)], 4, np.abs(X[:, None] - A(*HX)), np.interp(-Z, [-z for z in HZ], np.arange(5.)), .06))
    cl = pale & ~hr & ~spear & (Z < .54) & (Z > .05) & ((col[:, 0] - col[:, 2] < .075)); mix(cl * sm(.54, .44, Z), columns([f'skirt{k}' for k in range(6)], 3, np.stack([seg(V0, a_, b_)[0] for a_, b_ in RG], 1), np.interp(-Z, [-.52, -.39, -.27, -.14], np.arange(4.)), .05))


def vaelshira():
    global w; trunk([(0, .17, .36), (0, .12, .47), (0, .05, .60), (0, -.04, .79), (0, -.08, .83), (0, -.10, .97)]); add_chain('hair0', 'head', [(.02, .02, .965), (.02, .08, .92), (.02, .11, .84), (.02, .11, .76)]); finish()
    w = stack([(.40, .50), (.52, .64), (.78, .815), (.81, .84)], Z); mix(((lum > .33) & (Y > .005) & (Z > .72)) * sm(.0, .06, Y), columns(['hair0'], 3, np.zeros((n, 1)), np.interp(-Z, [-.965, -.92, -.84, -.76], np.arange(4.)), 1))


def morvessa():
    global w; trunk([(0, 0, .48), (0, 0, .57), (0, -.01, .68), (.02, -.03, .82), (.02, -.05, .855), (.02, -.05, .97)]); RG = ring('skirt', 8, (0, 0, .11, .10, .46), (0, .02, .20, .19, .02), 'hips', 3); finish()
    w = stack([(.50, .58), (.58, .70), (.80, .83), (.83, .855)], Z); mix(sm(.48, .36, Z), columns([f'skirt{k}' for k in range(8)], 3, np.stack([seg(V0, a_, b_)[0] for a_, b_ in RG], 1), np.interp(-Z, [-.46, -.32, -.17, -.02], np.arange(4.)), .07))


if NAME in HUMANS: human(HUMANS[NAME])
else: statue({'paladin': 1.98, 'nyxarion': 3.3, 'shirayume': 1.42, 'exorcist': 1.70, 'vaelshira': 1.10, 'morvessa': 2.3}[NAME], globals()[NAME])
