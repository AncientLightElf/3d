"""Fighting styles: class clips authored on top of the shared set. Directions are in body space: +x left, -y forward, +z up."""
import math
import numpy as np
from mathutils import Matrix

R = lambda ax, d: np.array(Matrix.Rotation(math.radians(d), 3, ax))
TRUNK = ('hips', 'torso', 'chest', 'neck', 'head')


def lr(**k):
    o = {}
    for b, d in k.items(): o[f'{b}.L'] = d; o[f'{b}.R'] = (-d[0], d[1], d[2])
    return o


def turn(p, M):
    """The same pose with the whole body rotated."""
    o = {k: (M @ np.asarray(v, float) if k in TRUNK or k == 'held' or k[-2:] in ('.L', '.R') else v) for k, v in p.items()}
    o['turned'] = M @ np.asarray(p.get('turned', np.eye(3))); o['torso'] = M @ np.asarray(p.get('torso', np.eye(3))); o['head'] = M @ np.asarray(p.get('head', np.eye(3))); return o


STAND = {**lr(thigh=(.12, -.10, -1), shin=(.02, .15, -1), foot=(.15, -1, -.35), upperarm=(.32, .05, -1), forearm=(.15, -.35, -1)), 'curl': (.6, 1)}
LEAD = {'thigh.L': (.15, -.62, -1), 'shin.L': (.02, .32, -1), 'thigh.R': (-.22, .38, -1), 'shin.R': (-.05, .52, -1), 'foot.R': (-.5, -1, -.35)}   # left foot forward
REAR = {'thigh.R': (-.15, -.62, -1), 'shin.R': (-.02, .32, -1), 'thigh.L': (.22, .38, -1), 'shin.L': (.05, .52, -1), 'foot.L': (.5, -1, -.35)}   # right foot forward
DEEP = {'thigh.R': (-.15, -1, -.62), 'shin.R': (-.02, .12, -1), 'thigh.L': (.25, .75, -.85), 'shin.L': (.05, .85, -.65), 'foot.L': (.4, -.6, -.9)}  # lunge on the right foot
SQUAT = lr(thigh=(.75, -.75, -.45), shin=(-.10, .30, -1), foot=(.45, -1, -.3))
TUCK = lr(thigh=(.15, -1, .10), shin=(.02, .75, -.75), foot=(.1, -.5, -1))
FIST = {'curl': 1}


def P(*parts, **k):
    o = {}
    for p in parts: o.update(p)
    o.update({q.replace('_', '.') if q[-2:] in ('_L', '_R') else q: v for q, v in k.items()}); return o


def common():
    r0 = P(STAND, lr(thigh=(.80, -.78, -.30), shin=(.10, .20, -1), foot=(.35, -1, -.25), upperarm=(.25, -.60, -.75), forearm=(-.12, -1, -.05)), torso=R('X', 10), curl=.8)
    return {'ride': [(0, r0, None), (.9, P(r0, torso=R('X', 14)), None), (1.8, r0, None)]}


def sword():
    grip = {'upperarm.R': (.30, -.80, -.55), 'forearm.R': (.88, -.30, -.30), 'upperarm.L': (.45, .30, -1), 'forearm.L': (-.05, -.60, -.75), 'held': (.42, .88, -.22), 'curl': (.9, 1)}
    seal = {'upperarm.L': (.75, .45, -.45), 'forearm.L': (.45, .55, .30)}   # free hand sweeps behind
    k = {}
    c0, c1 = P(STAND, REAR, grip, torso=R('Z', 34) @ R('X', 16), head=R('Z', 6)), P(STAND, DEEP, grip, torso=R('Z', 42) @ R('X', 24), head=R('Z', 6))
    out = P(STAND, DEEP, seal, torso=R('Z', -46) @ R('X', 10), upperarm_R=(-.92, -.38, .16), forearm_R=(-1, -.12, .16), held=(-.86, .42, .24))
    k['draw'] = [(0, c0, 0), (.13, c1, 0), (.20, P(STAND, DEEP, seal, torso=R('Z', -6) @ R('X', 16), upperarm_R=(-.05, -1, .02), forearm_R=(-.10, -1, .06), held=(.55, -.85, .04)), 0), (.27, out, 0), (.46, P(out, torso=R('Z', -50) @ R('X', 10)), 0), (.72, P(STAND, REAR, upperarm_R=(-.45, -.15, -1), forearm_R=(-.35, -.35, -1), held=(-.35, -.60, -.72)), 0)]
    low = P(STAND, REAR, upperarm_R=(-.62, -.30, -.80), forearm_R=(-.60, -.45, -.65), held=(-.42, -.70, -.58), torso=R('Z', -14))
    k['sheathe'] = [(0, P(STAND, held=(-.42, -.50, -.76)), 0), (.22, P(low, held=(-.90, -.10, .42), torso=R('Z', -22)), 0), (.34, P(low, held=(-.55, -.62, -.56)), 0),
                    (.62, P(STAND, REAR, upperarm_R=(.12, -1, -.15), forearm_R=(.55, -.80, .10), upperarm_L=(.45, .30, -1), forearm_L=(-.10, -.75, -.60), held=(.62, .74, .12), torso=R('Z', 14), head=R('X', 10) @ R('Z', 14), curl=(.9, 1)), 0),
                    (.95, P(STAND, grip, torso=R('Z', 16) @ R('X', 5), head=R('X', 10) @ R('Z', 10)), 0), (1.12, P(STAND, grip, torso=R('Z', 16)), 0), (1.4, STAND, 0)]
    hi = P(STAND, LEAD, seal, torso=R('Z', -36) @ R('X', -6), upperarm_R=(-.55, .10, .85), forearm_R=(-.25, .35, .90), held=(-.35, .70, .62), head=R('Z', -4))
    lo = P(STAND, DEEP, seal, torso=R('Z', 40) @ R('X', 22), upperarm_R=(.35, -.85, -.50), forearm_R=(.60, -.65, -.55), held=(.72, -.20, -.66), head=R('X', 6))
    mid = P(STAND, DEEP, seal, torso=R('Z', 4) @ R('X', 14), upperarm_R=(-.10, -1, .05), forearm_R=(.02, -1, -.02), held=(.05, -.98, .18))
    k['cut1'] = [(0, hi, 0), (.12, hi, 0), (.19, mid, 0), (.25, lo, 0), (.44, P(lo, torso=R('Z', 46) @ R('X', 22)), 0), (.62, P(STAND, REAR, held=(-.3, -.7, -.6)), 0)]
    k['cut2'] = [(0, lo, 0), (.10, P(lo, torso=R('Z', 48) @ R('X', 26)), 0), (.17, P(mid, held=(.35, -.92, -.10)), 0), (.24, P(hi, DEEP, torso=R('Z', -46) @ R('X', -4), held=(-.66, -.10, .74)), 0), (.44, P(hi, DEEP, torso=R('Z', -52) @ R('X', -6), held=(-.60, .25, .74)), 0), (.62, P(STAND, REAR, held=(-.3, -.7, -.6)), 0)]
    s0 = P(STAND, REAR, torso=R('Z', -44) @ R('X', 4), upperarm_R=(-.45, .80, -.10), forearm_R=(.10, -.80, .25), upperarm_L=(.10, -1, .10), forearm_L=(-.10, -1, .22), held=(.10, -.99, -.05))
    s1 = P(STAND, DEEP, torso=R('Z', 36) @ R('X', 16), upperarm_R=(-.02, -1, .05), forearm_R=(.03, -1, .03), upperarm_L=(.70, .60, -.25), forearm_L=(.45, .85, .10), held=(.02, -1, .02))
    k['stab'] = [(0, s0, 0), (.13, P(s0, torso=R('Z', -50) @ R('X', 2)), 0), (.21, s1, 0), (.42, s1, 0), (.62, P(STAND, REAR, held=(-.3, -.7, -.6)), 0)]
    fl = []
    for i in range(5): a, z = i * .16, (.16, -.10, .30, -.28, .05)[i]; fl += [(a, P(s0, DEEP, torso=R('Z', -30) @ R('X', 10), held=(.08, -.99, z * .4)), 0), (a + .07, P(s1, upperarm_R=(-.02, -1, z), forearm_R=(.03, -1, z), held=(.02, -1, z)), 0)]
    k['flurry'] = fl + [(.90, s1, 0), (1.15, P(STAND, REAR, held=(-.3, -.7, -.6)), 0)]
    wide = P(STAND, REAR, torso=R('X', 8), upperarm_R=(-1, -.25, .05), forearm_R=(-1, -.15, .02), upperarm_L=(.9, .30, .15), forearm_L=(.9, .10, .45), held=(-.95, -.28, 0), head=R('Z', 0))
    k['whirl'] = [(0, turn(P(wide, SQUAT), R('Z', 70)), 0)] + [(.10 + i * .055, turn(wide, R('Z', 70 - 72 * i)), .05 if 1 < i < 5 else 0) for i in range(1, 7)] + [(.60, turn(P(wide, DEEP), R('Z', -400)), 0), (.80, turn(P(STAND, REAR, held=(-.3, -.7, -.6)), R('Z', -360)), 0)]
    r1 = P(STAND, lr(thigh=(.12, -.45, -1), shin=(.02, .75, -.8), foot=(.1, -.3, -1)), seal, torso=R('Z', -30) @ R('X', -14), upperarm_R=(-.30, -.20, 1), forearm_R=(-.15, -.05, 1), held=(-.18, -.12, .97), head=R('X', -14))
    k['rise'] = [(0, P(lo, held=(.45, .60, -.66)), 0), (.14, P(lo, torso=R('Z', 50) @ R('X', 34), held=(.35, .70, -.60)), 0), (.21, P(mid, held=(.12, -.92, -.35)), .1), (.30, r1, .75), (.46, r1, .95), (.70, P(STAND, SQUAT, held=(-.5, -.5, -.6), torso=R('X', 14)), 0), (.95, P(STAND, held=(-.42, -.50, -.76)), 0)]
    p0 = P(STAND, TUCK, lr(upperarm=(.20, -.45, 1), forearm=(-.22, -.10, 1)), torso=R('X', -10), held=(0, .25, .97), head=R('X', 14))
    p1 = P(STAND, thigh_L=(.35, -1, -.10), shin_L=(-.05, .05, -1), thigh_R=(-.30, .15, -1), shin_R=(-.10, 1, -.15), foot_R=(-.1, .5, -1), torso=R('X', 34), **{q.replace('.', '_'): v for q, v in lr(upperarm=(.15, -1, -.45), forearm=(-.20, -.75, -.75)).items()}, held=(0, -.38, -.92), head=R('X', 6), curl=1)
    k['plunge'] = [(0, P(STAND, SQUAT, torso=R('X', 16), held=(-.4, -.5, -.7)), 0), (.22, p0, 1.3), (.42, P(p0, held=(0, -.10, .99)), 1.7), (.56, p1, 0), (.90, p1, 0), (1.2, P(STAND, held=(-.42, -.50, -.76)), 0)]
    return k


def monk():
    G = P(STAND, LEAD, FIST, upperarm_L=(.25, -.75, -.60), forearm_L=(-.10, -.75, .70), upperarm_R=(-.35, -.25, -.90), forearm_R=(.05, -.80, .55), torso=R('Z', -18) @ R('X', 6))
    k = {}
    k['jab'] = [(0, G, 0), (.08, P(G, torso=R('Z', 10) @ R('X', 6), upperarm_L=(.45, .30, -.75), forearm_L=(.05, -.95, .25)), 0), (.16, P(G, DEEP, thigh_L=LEAD['thigh.L'], shin_L=LEAD['shin.L'], foot_L=(.1, -1, -.35), thigh_R=(-.2, .6, -1), shin_R=(-.05, .6, -.8), torso=R('Z', -38) @ R('X', 10), upperarm_L=(.02, -1, .08), forearm_L=(-.02, -1, .06)), 0), (.28, P(G, torso=R('Z', -36) @ R('X', 10), upperarm_L=(.02, -1, .08), forearm_L=(-.02, -1, .06)), 0), (.44, G, 0)]
    k['cross'] = [(0, P(G, torso=R('Z', -40) @ R('X', 6), upperarm_R=(-.45, .60, -.55), forearm_R=(-.05, -.85, .30)), 0), (.10, P(G, torso=R('Z', -44) @ R('X', 6), upperarm_R=(-.45, .70, -.45), forearm_R=(-.05, -.85, .30)), 0), (.18, P(G, LEAD, thigh_L=(.12, -.95, -.75), shin_L=(.02, .15, -1), torso=R('Z', 44) @ R('X', 14), upperarm_R=(.02, -1, .06), forearm_R=(.04, -1, .06), upperarm_L=(.5, .2, -.7), forearm_L=(-.15, -.6, .8)), 0), (.32, P(G, thigh_L=(.12, -.95, -.75), shin_L=(.02, .15, -1), torso=R('Z', 46) @ R('X', 14), upperarm_R=(.02, -1, .06), forearm_R=(.04, -1, .06), upperarm_L=(.5, .2, -.7), forearm_L=(-.15, -.6, .8)), 0), (.50, G, 0)]
    pw, ps = lr(upperarm=(.55, .35, -.65), forearm=(-.15, -.80, .15)), lr(upperarm=(.12, -1, .02), forearm=(-.10, -1, .05), hand=(0, -.35, 1))
    k['palm'] = [(0, P(G, pw, torso=R('X', -4), curl=.1), 0), (.18, P(G, SQUAT, pw, torso=R('X', -8), curl=.1), 0), (.27, P(G, DEEP, ps, torso=R('X', 16), curl=0), 0), (.50, P(G, DEEP, ps, torso=R('X', 18), curl=0), 0), (.72, G, 0)]
    arms = {'upperarm.L': (.45, -.55, -.55), 'forearm.L': (-.25, -.70, .75), 'upperarm.R': (-.75, .45, -.45), 'forearm.R': (-.45, -.30, .50)}
    ch = P(G, arms, thigh_L=(.10, .05, -1), shin_L=(.02, .15, -1), thigh_R=(-.75, -.75, .15), shin_R=(-.10, .85, -.35), foot_R=(-.1, .5, -.8), torso=R('Z', -10) @ R('X', -10))
    kk = P(ch, thigh_R=(-.25, -1, .55), shin_R=(.15, -1, .62), foot_R=(.45, -.75, .75), torso=R('Z', 34) @ R('X', -26), head=R('Z', 10))
    k['kick1'] = [(0, P(G, arms), 0), (.13, turn(ch, R('Z', -20)), .02), (.23, turn(kk, R('Z', 10)), .04), (.38, turn(kk, R('Z', 34)), .04), (.62, G, 0)]
    sd = P(G, arms, thigh_R=(-.05, .10, -1), shin_R=(-.02, .20, -1), thigh_L=(.05, -1, .15), shin_L=(-.05, .60, -.65), foot_L=(.1, .1, -1), torso=R('Z', -60) @ R('X', -4), head=R('Z', -4))
    se = P(sd, thigh_L=(-.02, -1, .25), shin_L=(0, -1, .28), foot_L=(.30, -.35, .90), torso=R('Z', -78) @ R('Y', -26))
    k['kick2'] = [(0, G, 0), (.14, sd, .02), (.22, P(se, foot_L=(.4, -.5, .8)), .02), (.40, se, .02), (.62, G, 0)]
    low = P(G, thigh_L=(.35, -.95, -.05), shin_L=(-.10, .55, -.85), foot_L=(.1, -1, -.25), thigh_R=(-1, -.05, -.22), shin_R=(-1, -.02, -.24), foot_R=(-.4, -.85, .15), torso=R('X', 42), upperarm_L=(.35, -.45, -.85), forearm_L=(.10, -.35, -1), hand_L=(.3, -.8, -.3), upperarm_R=(-.8, .55, .15), forearm_R=(-.7, .55, .35), head=R('X', -6), curl=(.1, 1))
    k['sweepkick'] = [(0, P(G, SQUAT, torso=R('X', 20)), 0), (.12, turn(low, R('Z', -40)), 0)] + [(.12 + i * .055, turn(low, R('Z', -40 + 70 * i)), 0) for i in range(1, 7)] + [(.66, turn(P(G, SQUAT), R('Z', 360)), 0), (.85, turn(G, R('Z', 360)), 0)]
    ball = P(STAND, TUCK, lr(upperarm=(.30, -.90, -.30), forearm=(-.25, -.70, -.55)), torso=R('X', 28), head=R('X', 24), curl=.9)
    snap = P(ball, thigh_R=(-.10, -1, .35), shin_R=(-.02, -1, .40), foot_R=(0, -1, .6), thigh_L=(.15, -.45, -.8), shin_L=(.02, .80, -.5))
    k['flipkick'] = [(0, P(STAND, SQUAT, torso=R('X', 18), **{'curl': 1}), 0), (.14, P(snap, torso=R('X', -20)), .35), (.24, turn(snap, R('X', -70)), .75), (.34, turn(ball, R('X', -150)), 1.0), (.44, turn(ball, R('X', -240)), .85), (.54, turn(ball, R('X', -320)), .45), (.64, turn(P(STAND, SQUAT, torso=R('X', 22), curl=1), R('X', -360)), 0), (.90, turn(G, R('X', -360)), 0)]
    k['somersault'] = [(0, P(STAND, SQUAT, torso=R('X', 24), curl=1), 0), (.12, turn(ball, R('X', 40)), .55)] + [(.12 + i * .07, turn(ball, R('X', 40 + 64 * i)), (.9, 1.15, 1.1, .8, .4)[i - 1]) for i in range(1, 5)] + [(.50, turn(P(ball, thigh_R=(-.1, -1, -.15), shin_R=(0, -1, -.2), foot_R=(0, -.6, .8)), R('X', 330)), .35), (.58, turn(P(STAND, DEEP, FIST, torso=R('X', 26), upperarm_L=(.8, .3, -.2), forearm_L=(.7, .1, .4), upperarm_R=(-.8, .3, -.2), forearm_R=(-.7, .1, .4)), R('X', 360)), 0), (.76, turn(P(STAND, DEEP, FIST, torso=R('X', 22)), R('X', 360)), 0), (.98, turn(G, R('X', 360)), 0)]
    # staff work
    hold = P(STAND, LEAD, upperarm_R=(-.25, -.95, .10), forearm_R=(.15, -1, .15), upperarm_L=(.45, -.70, -.30), forearm_L=(-.35, -.85, .15), torso=R('X', 6), curl=1)
    prop = lambda i, h=hold: P(h, held=R('Y', 45 * i) @ np.array([0, -.08, 1]))
    k['parry'] = [(i * .075, prop(i), 0) for i in range(9)]
    k['block'] = [(0, P(hold, SQUAT, held=(.35, -.10, .93)), 0), (.10, P(hold, SQUAT, upperarm_R=(-.25, -.9, .45), forearm_R=(.10, -.7, .75), held=(.98, -.05, .18), torso=R('X', -6)), 0), (.40, P(hold, SQUAT, upperarm_R=(-.25, -.9, .45), forearm_R=(.10, -.7, .75), held=(.98, -.05, .18), torso=R('X', -4)), 0), (.60, P(hold, held=(.1, 0, 1)), 0)]
    up = P(STAND, SQUAT, upperarm_R=(-.30, -.10, 1), forearm_R=(.10, -.10, 1), upperarm_L=(.65, -.35, .55), forearm_L=(-.30, -.20, .95), torso=R('X', -6), head=R('X', -10), curl=1)
    tw = [(i * .055, P(turn(up, R('Z', 45 * i)), held=R('Z', 110 * i) @ np.array([0, -1, .08])), .04 if 1 < i < 8 else 0) for i in range(9)]
    st = P(STAND, DEEP, torso=R('Z', 34) @ R('X', 28), upperarm_R=(-.05, -1, -.30), forearm_R=(.05, -1, -.35), upperarm_L=(.20, -.90, -.40), forearm_L=(-.35, -.85, -.35), held=(.05, -.94, -.34), curl=1)
    k['staffspin'] = tw + [(.52, turn(P(up, held=(0, .55, .85)), R('Z', 360)), 0), (.62, turn(st, R('Z', 360)), 0), (.88, turn(st, R('Z', 360)), 0), (1.1, turn(P(STAND, LEAD, held=(-.05, 0, 1)), R('Z', 360)), 0)]
    a0 = P(STAND, LEAD, torso=R('Z', -50) @ R('X', 4), upperarm_R=(-.85, .35, .10), forearm_R=(-.80, -.10, .45), upperarm_L=(-.10, -.90, .10), forearm_L=(-.65, -.60, .20), held=(-.80, .55, .20), curl=1)
    a1 = P(STAND, DEEP, torso=R('Z', 52) @ R('X', 10), upperarm_R=(.35, -.95, -.02), forearm_R=(.75, -.65, .02), upperarm_L=(.85, -.05, -.25), forearm_L=(.40, -.80, .10), held=(.92, -.38, .05), curl=1)
    k['staff1'] = [(0, a0, 0), (.12, P(a0, torso=R('Z', -58)), 0), (.19, P(st, held=(-.10, -.99, .05), torso=R('Z', 0) @ R('X', 8)), 0), (.25, a1, 0), (.44, a1, 0), (.64, P(STAND, LEAD, held=(-.05, 0, 1)), 0)]
    # planted staff: the body swings round it feet first
    pole = P(STAND, upperarm_R=(-.10, -1, .30), forearm_R=(.05, -1, .10), upperarm_L=(.15, -1, .05), forearm_L=(-.15, -1, -.10), curl=1)
    fly = P(pole, thigh_R=(-.15, -.35, -1), shin_R=(-.05, -.25, -1), foot_R=(-.1, -.8, -.6), thigh_L=(.15, .10, -1), shin_L=(.05, .55, -.85), foot_L=(.1, -.3, -1))
    k['vault'] = [(0, P(pole, REAR, torso=R('X', 8), held=(0, -.35, .94)), 0), (.16, P(pole, SQUAT, torso=R('X', 16), held=(0, -.12, .99)), 0), (.30, P(turn(P(fly, upperarm_R=(-.3, -.6, .9), forearm_R=(-.05, -.6, .8)), R('Z', -30) @ R('X', -48)), held=(0, 0, 1)), .85)] + \
        [(.30 + i * .08, P(turn(fly, R('Z', -30 + 78 * i) @ R('X', -78)), held=(0, 0, 1)), 1.05) for i in range(1, 6)] + [(.82, P(turn(P(STAND, SQUAT, torso=R('X', 26), curl=1), R('Z', 360)), held=(-.4, 0, .9)), 0), (1.1, turn(P(STAND, LEAD, held=(-.05, 0, 1)), R('Z', 360)), 0)]
    return k


def archer():
    B = {'upperarm.L': (.12, -1, .02), 'forearm.L': (.05, -1, .03), 'hand.L': (0, -1, 0), 'upperarm.R': (-.25, .90, .20), 'forearm.R': (.25, -1, .12), 'curl': (.9, 1)}; rel = {'forearm.R': (-.15, -.30, .60), 'curl': (.9, .1)}
    legs = {'thigh.L': (.10, -.45, -1), 'shin.L': (.02, .22, -1), 'foot.L': (.1, -1, -.25), 'thigh.R': (-.15, .40, -1), 'shin.R': (-.03, .35, -1), 'foot.R': (-.8, -.6, -.3)}; side = {'torso': R('Z', -70), 'hips': R('Z', -50), 'head': R('Z', -6)}; k = {}
    kn = P(STAND, B, side, thigh_L=(.15, -1, -.08), shin_L=(0, .02, -1), foot_L=(.1, -1, -.25), thigh_R=(-.25, .10, -1), shin_R=(-.10, 1, -.12), foot_R=(-.1, .4, -1))
    k['kneelshot'] = [(0, P(STAND, legs, side, B, upperarm_R=(.25, -.9, -.05), forearm_R=(.35, -.9, .02)), 0), (.18, P(kn, upperarm_R=(.25, -.9, -.05), forearm_R=(.35, -.9, .02)), 0), (.42, kn, 0), (.62, kn, 0), (.67, P(kn, rel), 0), (.90, P(kn, rel), 0), (1.15, STAND, 0)]
    ball = P(STAND, TUCK, torso=R('X', 20), head=R('X', 10), **{q.replace('.', '_'): v for q, v in lr(upperarm=(.55, -.5, -.5), forearm=(.1, -.8, -.4)).items()})
    aim = P(STAND, B, side, TUCK, thigh_R=(-.2, .1, -1), shin_R=(-.05, .8, -.5))
    k['backshot'] = [(0, P(STAND, SQUAT, torso=R('X', 20)), 0), (.12, turn(ball, R('X', -50)), .5), (.21, turn(ball, R('X', -140)), .95), (.30, turn(ball, R('X', -230)), 1.15), (.39, turn(P(ball, B), R('X', -330)), 1.15), (.48, turn(aim, R('X', -360)), 1.1), (.60, turn(aim, R('X', -360)), .95), (.64, turn(P(aim, rel), R('X', -360)), .85), (.82, turn(P(STAND, SQUAT, torso=R('X', 18)), R('X', -360)), 0), (1.02, turn(STAND, R('X', -360)), 0)]
    k['evade'] = [(0, P(STAND, SQUAT, torso=R('X', 14)), 0), (.10, turn(P(ball, lr(upperarm=(.3, -.4, .9), forearm=(.1, -.2, 1))), R('X', -60)), .35), (.20, turn(P(ball, lr(upperarm=(.2, -.2, 1), forearm=(.05, 0, 1), thigh=(.3, -.3, -1), shin=(.1, .3, -1))), R('X', -165)), .75), (.30, turn(ball, R('X', -270)), .55), (.42, turn(P(STAND, SQUAT, torso=R('X', 24)), R('X', -360)), 0), (.60, turn(STAND, R('X', -360)), 0)]
    s = {'upperarm.L': (.10, -.55, .85), 'forearm.L': (-.60, .05, .75), 'hand.L': (-.8, .3, .4)}; e = {'upperarm.L': (.95, -.45, -.10), 'forearm.L': (1, -.10, -.10), 'hand.L': (1, 0, -.1)}
    k['bowhit'] = [(0, P(STAND, LEAD, s, torso=R('Z', -44) @ R('X', 4), curl=(1, .8)), 0), (.10, P(STAND, LEAD, s, torso=R('Z', -52), curl=(1, .8)), 0), (.17, P(STAND, DEEP, upperarm_L=(.2, -1, 0), forearm_L=(.1, -1, 0), torso=R('Z', 0) @ R('X', 10), curl=(1, .8)), 0), (.23, P(STAND, DEEP, e, torso=R('Z', 44) @ R('X', 8), curl=(1, .8)), 0), (.40, P(STAND, DEEP, e, torso=R('Z', 48) @ R('X', 8), curl=(1, .8)), 0), (.60, STAND, 0)]
    m = monk(); k['kick2'] = m['kick2']; k['flipkick'] = m['flipkick']
    ju = P(STAND, B, side, thigh_L=(.35, -.9, -.4), shin_L=(.05, .4, -.9), thigh_R=(-.35, .8, -.5), shin_R=(-.1, .9, .1))
    k['spinshot'] = [(0, P(STAND, SQUAT, torso=R('X', 16)), 0), (.14, turn(ju, R('Z', 90)), .7), (.24, turn(ju, R('Z', 200)), 1.1), (.34, turn(ju, R('Z', 310)), 1.3), (.44, turn(ju, R('Z', 360)), 1.35), (.90, turn(P(ju, rel), R('Z', 360)), 1.15), (1.08, turn(P(STAND, SQUAT, torso=R('X', 18)), R('Z', 360)), 0), (1.3, turn(STAND, R('Z', 360)), 0)]
    return k


def lance():
    k = {}
    a = P(STAND, LEAD, torso=R('Z', -48) @ R('X', 4), upperarm_R=(-.55, .75, -.10), forearm_R=(-.05, -.90, .05), upperarm_L=(-.05, -1, -.10), forearm_L=(-.30, -.95, .05), held=(.10, -.99, .06), curl=1, head=R('Z', -4))
    b = P(STAND, DEEP, torso=R('Z', 34) @ R('X', 18), upperarm_R=(-.05, -1, .02), forearm_R=(.05, -1, .05), upperarm_L=(.45, -.75, -.45), forearm_L=(-.40, -.90, .10), held=(.02, -1, .05), curl=1)
    end = P(STAND, LEAD, held=(-.05, 0, 1))
    k['pierce'] = [(0, a, 0), (.12, P(a, torso=R('Z', -54)), 0), (.20, b, 0), (.40, b, 0), (.60, end, 0)]
    f = []
    for i in range(4): z = (.10, -.18, .28, .02)[i]; f += [(i * .17, P(a, DEEP, torso=R('Z', -30) @ R('X', 10), held=(.08, -.99, z * .6)), 0), (i * .17 + .08, P(b, upperarm_R=(-.05, -1, z), forearm_R=(.05, -1, z), held=(.02, -1, z)), 0)]
    k['pierce3'] = f + [(.80, b, 0), (1.05, end, 0)]
    m = monk(); k['arc'] = m['staff1']; k['twirl'] = m['staffspin']; k['parry'] = m['parry']; k['vault'] = m['vault']; k['kick2'] = m['kick2']
    dn = P(STAND, TUCK, torso=R('X', 34), head=R('X', 10), upperarm_R=(-.25, -.55, .75), forearm_R=(.10, -.75, -.40), upperarm_L=(.30, -.80, .10), forearm_L=(-.30, -.55, -.60), held=(0, -.42, -.90), curl=1)
    land = P(STAND, thigh_L=(.35, -1, -.10), shin_L=(-.05, .05, -1), thigh_R=(-.30, .15, -1), shin_R=(-.10, 1, -.15), foot_R=(-.1, .5, -1), torso=R('X', 30), upperarm_R=(-.15, -.85, .20), forearm_R=(.10, -.85, -.25), upperarm_L=(.25, -.85, -.35), forearm_L=(-.30, -.70, -.45), held=(0, -.50, -.86), curl=1)
    k['leap'] = [(0, P(STAND, SQUAT, torso=R('X', 22), held=(0, .2, .95)), 0), (.14, P(STAND, SQUAT, torso=R('X', 28), held=(0, .3, .9)), 0), (.36, P(dn, torso=R('X', -8), upperarm_R=(-.35, .10, 1), forearm_R=(-.05, -.30, .9), held=(0, -.95, .25)), 2.6), (.62, P(dn, held=(0, -.60, -.75)), 3.3), (.80, land, 0), (1.12, land, 0), (1.4, end, 0)]
    return k


def dagger():
    k = {}; G = P(STAND, SQUAT, thigh_L=(.35, -.85, -.75), shin_L=(0, .35, -1), thigh_R=(-.40, .25, -1), shin_R=(-.05, .60, -.9), torso=R('X', 20), upperarm_L=(.35, -.65, -.65), forearm_L=(-.15, -.85, .35), upperarm_R=(-.45, .10, -.85), forearm_R=(-.05, -.85, .20), head=R('X', 2), curl=1)
    ra, rb = {'upperarm.R': (-.85, .20, .45), 'forearm.R': (-.60, -.25, .75)}, {'upperarm.R': (.35, -.90, -.25), 'forearm.R': (.90, -.35, -.25)}; la, lb = {k_[:-1] + 'L': (-v[0], v[1], v[2]) for k_, v in ra.items()}, {k_[:-1] + 'L': (-v[0], v[1], v[2]) for k_, v in rb.items()}
    k['dag1'] = [(0, P(G, ra, torso=R('Z', -36) @ R('X', 10)), 0), (.08, P(G, ra, torso=R('Z', -42) @ R('X', 10)), 0), (.16, P(G, DEEP, rb, torso=R('Z', 40) @ R('X', 22)), 0), (.28, P(G, DEEP, rb, torso=R('Z', 44) @ R('X', 22)), 0), (.44, G, 0)]
    k['dag2'] = [(0, P(G, la, torso=R('Z', 36) @ R('X', 10)), 0), (.08, P(G, la, torso=R('Z', 42) @ R('X', 10)), 0), (.16, P(G, LEAD, lb, torso=R('Z', -40) @ R('X', 22)), 0), (.28, P(G, LEAD, lb, torso=R('Z', -44) @ R('X', 22)), 0), (.44, G, 0)]
    k['dagx'] = [(0, P(G, ra, la, torso=R('X', -8)), 0), (.14, P(G, ra, la, torso=R('X', -12)), .12), (.24, P(G, DEEP, rb, lb, torso=R('X', 30)), 0), (.42, P(G, DEEP, rb, lb, torso=R('X', 32)), 0), (.64, G, 0)]
    T = P(STAND, torso=R('X', 14), **{q.replace('.', '_'): v for q, v in lr(upperarm=(1, -.1, 0), forearm=(1, -.2, .05)).items()}, thigh_L=(.3, -.6, -.9), shin_L=(0, .5, -.9), thigh_R=(-.3, .2, -1), shin_R=(-.05, .8, -.7), curl=1)
    k['dagspin'] = [(0, P(G, torso=R('Z', 40) @ R('X', 24)), 0)] + [(.06 + i * .05, turn(T, R('Z', 40 - 80 * i)), (0, .25, .5, .6, .6, .5, .3, .1, 0, 0)[i]) for i in range(1, 10)] + [(.62, turn(P(G, SQUAT), R('Z', -720)), 0), (.80, turn(G, R('Z', -720)), 0)]
    s0, s1 = lr(upperarm=(.45, -.25, 1), forearm=(-.10, .35, .95)), lr(upperarm=(.25, -.95, -.35), forearm=(-.15, -.75, -.75))
    k['stabdown'] = [(0, P(G, s0, SQUAT, torso=R('X', 4)), 0), (.16, P(STAND, TUCK, s0, torso=R('X', -8), curl=1), .8), (.26, P(STAND, TUCK, s0, torso=R('X', 4), curl=1), .75), (.36, P(G, DEEP, s1, torso=R('X', 42)), 0), (.60, P(G, DEEP, s1, torso=R('X', 44)), 0), (.85, G, 0)]
    k['throw'] = [(0, P(G, rb, lb, torso=R('X', 16)), 0), (.14, P(G, rb, lb, torso=R('X', 22)), 0), (.24, P(G, lr(upperarm=(.85, -.55, .10), forearm=(.80, -.60, .10)), torso=R('X', 2), curl=.2), 0), (.45, P(G, lr(upperarm=(.85, -.55, .10), forearm=(.80, -.60, .10)), torso=R('X', 4), curl=.2), 0), (.65, G, 0)]
    k['vanish'] = [(0, G, 0), (.16, P(G, SQUAT, rb, lb, torso=R('X', 40)), 0), (.45, P(G, SQUAT, rb, lb, torso=R('X', 42)), 0), (.65, G, 0)]
    m = archer(); k['evade'] = m['evade']; return k


def heavy():
    k = {}; end = P(STAND, LEAD, held=(-.45, -.55, -.70), curl=1)
    u0 = P(STAND, LEAD, torso=R('Z', -8) @ R('X', -16), upperarm_R=(-.28, -.05, 1), forearm_R=(.10, .60, .70), upperarm_L=(.30, -.20, 1), forearm_L=(-.30, .45, .80), held=(.05, .80, .45), head=R('X', 4), curl=1)
    u1 = P(STAND, DEEP, torso=R('X', 40), upperarm_R=(-.12, -.90, -.45), forearm_R=(.14, -.90, -.45), upperarm_L=(.15, -.92, -.42), forearm_L=(-.20, -.90, -.40), held=(0, -.92, -.38), head=R('X', 12), curl=1)
    k['chop'] = [(0, u0, 0), (.26, P(u0, torso=R('Z', -8) @ R('X', -22)), .05), (.36, P(u1, torso=R('X', 12), upperarm_R=(-.12, -1, .40), forearm_R=(.10, -.8, .6), upperarm_L=(.15, -1, .40), forearm_L=(-.15, -.8, .6), held=(0, -.70, .70)), .10), (.43, u1, 0), (.68, u1, 0), (.98, end, 0)]
    c0 = P(STAND, LEAD, torso=R('Z', -56) @ R('X', 4), upperarm_R=(-.80, .45, .05), forearm_R=(-.60, .35, .55), upperarm_L=(-.30, -.90, .05), forearm_L=(-.75, -.45, .25), held=(-.55, .80, .25), curl=1, head=R('Z', -8))
    c1 = P(STAND, DEEP, torso=R('Z', 56) @ R('X', 14), upperarm_R=(.35, -.95, -.05), forearm_R=(.80, -.60, -.05), upperarm_L=(.80, -.20, -.25), forearm_L=(.65, -.70, -.05), held=(.95, -.10, -.10), curl=1, head=R('Z', 6))
    cm = P(STAND, DEEP, torso=R('X', 12), upperarm_R=(-.25, -1, 0), forearm_R=(-.05, -1, 0), upperarm_L=(.25, -1, 0), forearm_L=(-.10, -1, 0), held=(-.15, -.99, 0), curl=1)
    k['cleave'] = [(0, c0, 0), (.22, P(c0, torso=R('Z', -66) @ R('X', 4)), 0), (.31, cm, 0), (.39, c1, 0), (.62, P(c1, torso=R('Z', 62) @ R('X', 14)), 0), (.90, end, 0)]
    k['cleave2'] = [(0, c1, 0), (.20, P(c1, torso=R('Z', 64) @ R('X', 14)), 0), (.29, P(cm, held=(.15, -.99, .1)), 0), (.37, P(c0, REAR, torso=R('Z', -58), held=(-.90, .20, .35)), 0), (.60, P(c0, REAR, torso=R('Z', -64), held=(-.85, .35, .35)), 0), (.88, end, 0)]
    w = P(STAND, REAR, torso=R('X', 10), upperarm_R=(-.55, -.85, 0), forearm_R=(-.45, -.90, 0), upperarm_L=(-.05, -1, 0), forearm_L=(-.50, -.85, 0), held=(-.55, -.84, .02), curl=1)
    k['spin'] = [(0, turn(P(w, SQUAT), R('Z', 60)), 0)] + [(.10 + i * .06, turn(w, R('Z', 60 - 72 * i)), .04 if i % 3 else 0) for i in range(1, 11)] + [(.84, turn(P(w, DEEP), R('Z', -700)), 0), (1.1, turn(end, R('Z', -720)), 0)]
    a1 = P(u0, TUCK, torso=R('X', -14)); k['leap'] = [(0, P(STAND, SQUAT, torso=R('X', 26), held=(-.3, .3, -.8), curl=1), 0), (.14, P(STAND, SQUAT, torso=R('X', 32), held=(-.3, .3, -.8), curl=1), 0), (.34, a1, 1.7), (.54, P(a1, torso=R('X', -20)), 2.1), (.70, u1, 0), (1.02, u1, 0), (1.3, end, 0)]
    g = P(STAND, SQUAT, torso=R('Z', -26) @ R('X', 10), upperarm_L=(.20, -.90, .10), forearm_L=(-.75, -.35, .55), upperarm_R=(-.60, .45, -.60), forearm_R=(-.35, -.35, -.60), held=(-.55, -.50, -.60), head=R('X', 4), curl=1)
    k['guard'] = [(0, g, 0), (.6, P(g, torso=R('Z', -26) @ R('X', 13)), 0), (1.2, g, 0)]
    k['bash'] = [(0, g, 0), (.16, P(g, REAR, torso=R('Z', 34) @ R('X', 4), upperarm_L=(.70, .30, -.30), forearm_L=(-.35, -.70, .50)), 0), (.26, P(g, DEEP, thigh_L=(.15, -1, -.62), shin_L=(.02, .12, -1), foot_L=(.1, -1, -.3), thigh_R=(-.25, .75, -.85), shin_R=(-.05, .85, -.65), torso=R('Z', -48) @ R('X', 18), upperarm_L=(.05, -1, .10), forearm_L=(-.70, -.55, .45)), 0), (.50, P(g, LEAD, torso=R('Z', -50) @ R('X', 18), upperarm_L=(.05, -1, .10), forearm_L=(-.70, -.55, .45)), 0), (.75, end, 0)]
    r0, r1 = P(STAND, SQUAT, torso=R('X', 30), head=R('X', 14), curl=1, held=(-.6, -.2, -.7), **{q.replace('.', '_'): v for q, v in lr(upperarm=(.35, -.55, -.75), forearm=(-.35, -.75, .15)).items()}), P(STAND, SQUAT, torso=R('X', -18), head=R('X', -26), curl=1, held=(-.90, -.20, .35), **{q.replace('.', '_'): v for q, v in lr(upperarm=(1, .30, -.05), forearm=(.75, -.10, .70)).items()})
    k['roar'] = [(0, STAND | {'held': (-.45, -.55, -.70)}, 0), (.22, r0, 0), (.40, r1, 0), (.60, P(r1, torso=R('X', -21)), 0), (.95, r1, 0), (1.25, end, 0)]
    k['stomp'] = [(0, end, 0), (.24, P(end, thigh_R=(-.35, -1, .25), shin_R=(-.05, .25, -1), foot_R=(-.1, -1, -.1), thigh_L=(.10, .05, -1), shin_L=(.02, .10, -1), torso=R('X', -10), **{q.replace('.', '_'): v for q, v in lr(upperarm=(.9, .1, .2), forearm=(.7, -.3, .6)).items()}, held=(-.8, .1, .6)), .03), (.36, P(end, SQUAT, torso=R('X', 28), held=(-.7, -.5, -.4)), 0), (.64, P(end, SQUAT, torso=R('X', 30), held=(-.7, -.5, -.4)), 0), (.92, end, 0)]
    k['raise'] = [(0, end, 0), (.24, P(STAND, torso=R('X', -10), head=R('X', -16), upperarm_R=(-.30, -.25, 1), forearm_R=(-.05, -.20, 1), upperarm_L=(.80, -.10, .10), forearm_L=(.65, -.40, .60), held=(0, -.10, 1), curl=(.1, 1)), 0), (.80, P(STAND, torso=R('X', -13), head=R('X', -18), upperarm_R=(-.30, -.25, 1), forearm_R=(-.05, -.20, 1), upperarm_L=(.80, -.10, .20), forearm_L=(.65, -.40, .70), held=(0, -.10, 1), curl=(.1, 1)), .03), (1.1, end, 0)]
    return k


def sorcery():
    k = {}; F = lr(thigh=(.10, -.25, -1), shin=(.03, .55, -1), foot=(.1, -.45, -1))
    w0, w1 = lr(upperarm=(.45, -.45, -.65), forearm=(-.25, -.85, .35), hand=(-.1, -.4, 1)), lr(upperarm=(.95, -.25, .30), forearm=(.70, -.45, .85), hand=(.3, -.5, 1))
    k['wide'] = [(0, P(STAND, w0, curl=.2), 0), (.25, P(STAND, F, w0, torso=R('X', 8), curl=.2), .10), (.55, P(STAND, F, w1, torso=R('X', -10), head=R('X', -8), curl=0), .40), (1.10, P(STAND, F, w1, torso=R('X', -12), head=R('X', -10), curl=0), .45), (1.45, P(STAND, w0, curl=.2), 0)]
    g0 = P(STAND, LEAD, torso=R('Z', 26), upperarm_R=(-.10, -1, .15), forearm_R=(.05, -1, .25), hand_R=(0, -.6, .8), upperarm_L=(.5, .1, -.8), forearm_L=(.1, -.6, -.3), curl=0)
    k['grasp'] = [(0, P(STAND, w0), 0), (.20, g0, 0), (.46, g0, 0), (.58, P(g0, forearm_R=(.10, -.75, .65), curl=1, torso=R('Z', 18) @ R('X', -6)), 0), (.90, P(g0, forearm_R=(.10, -.75, .65), curl=1, torso=R('Z', 16) @ R('X', -8)), 0), (1.15, STAND, 0)]
    c0 = P(STAND, LEAD, torso=R('Z', -34) @ R('X', 2), upperarm_L=(.10, -1, .05), forearm_L=(0, -1, .20), hand_L=(0, -.7, .7), upperarm_R=(-.60, .55, -.20), forearm_R=(-.25, -.30, .85), curl=.1)
    c1 = P(STAND, DEEP, torso=R('Z', 36) @ R('X', 12), upperarm_R=(-.05, -1, .05), forearm_R=(.02, -1, .10), hand_R=(0, -.7, .7), upperarm_L=(.70, .30, -.50), forearm_L=(.55, -.05, .40), curl=.1)
    k['hex1'] = [(0, c0, 0), (.12, c0, 0), (.22, c1, 0), (.40, c1, 0), (.62, STAND, 0)]
    c2 = P(c0, LEAD, upperarm_L=(.05, -1, .10), forearm_L=(0, -1, .15), torso=R('Z', -40) @ R('X', 10))
    k['hex2'] = [(0, P(c1, upperarm_L=(.60, .55, -.20), forearm_L=(.25, -.30, .85)), 0), (.12, c1, 0), (.22, c2, 0), (.40, P(c2, torso=R('Z', -44) @ R('X', 10)), 0), (.62, STAND, 0)]
    return k


KITS = {'sword': (sword,), 'monk': (monk,), 'archer': (archer,), 'lance': (lance,), 'dagger': (dagger,), 'heavy': (heavy,), 'warden': (heavy, sorcery), 'sorcery': (sorcery,)}


def kit(name):
    o = common()
    for f in KITS[name]: o.update(f())
    return o
