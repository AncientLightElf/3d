"""Clips for the fox spirit, who prowls on all fours: a trunk posed by rotations plus hands and feet placed by two-bone IK, all as offsets from the sculpted crouch."""
import math
import numpy as np
from mathutils import Matrix, Vector
import anim

R = lambda ax, d: np.array(Matrix.Rotation(math.radians(d), 3, ax)); I = np.eye(3); V = lambda *p: np.array(p, float)
TRUNK = ('hips', 'spine', 'chest', 'neck', 'head'); LIMBS = {'hand': ('chest', 'clavicle', 'upperarm', 'forearm', 'hand'), 'foot': ('hips', None, 'thigh', 'shin', 'foot')}


def swing(a, b): return np.array(Vector(a).rotation_difference(Vector(b)).to_matrix())


def author(arm, H):
    """H(joint) -> rest position in metres."""
    order = anim.hierarchy(arm); rest = {b.name: np.array(b.matrix_local.to_3x3()) for b in arm.data.bones}; P = {b.name: np.array(b.head_local) for b in arm.data.bones}; clips = {}
    keyb = [b for b in order if b in TRUNK or b[-2:] in ('.L', '.R')]
    HOME = {f'{k}{s}': P[f'{k}.{s}'] for k in ('hand', 'foot') for s in 'LR'}
    GROUND = {**HOME, 'handL': HOME['handR'] * [-1, 1, 1] + V(.10, .03, 0), 'footR': V(-.10, .16, .11), 'footL': V(.30, .04, .10)}

    def solve(p):
        D = {}; pos = {}; prev = I; at = P['hips'] + p.get('move', V(0, 0, 0)); last = 'hips'
        for b in TRUNK: at = at + prev @ (P[b] - P[last]); prev = prev @ p.get(b, I); D[b] = prev; pos[b] = at; last = b
        for k, (root, girdle, a, b, c) in LIMBS.items():
            for s in 'LR':
                A, B, C = (f'{x}.{s}' for x in (a, b, c)); base = D[root]; S = pos[root] + base @ (P[A] - P[root]); goal = p.get(f'{k}{s}', HOME[f'{k}{s}'])
                if girdle: D[f'{girdle}.{s}'] = base
                l1, l2 = np.linalg.norm(P[B] - P[A]), np.linalg.norm(P[C] - P[B]); d = goal - S; L = np.clip(np.linalg.norm(d), abs(l1 - l2) * 1.05, (l1 + l2) * .995); u = d / np.linalg.norm(d)
                ax0 = P[C] - P[A]; ax0 /= np.linalg.norm(ax0); pole0 = P[B] - P[A]; pole0 -= ax0 * (pole0 @ ax0); q = swing(base @ ax0, u) @ base; pole = p.get(f'{b}{s}', q @ pole0); pole = pole - u * (pole @ u); pole /= np.linalg.norm(pole) + 1e-9
                ca = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L); K = S + u * l1 * ca + pole * l1 * math.sqrt(max(0, 1 - ca * ca)); E = S + u * L
                D[A] = swing(q @ (P[B] - P[A]), K - S) @ q; D[B] = swing(D[A] @ (P[C] - P[B]), E - K) @ D[A]
                D[C] = p.get(f'{k}turn{s}', I if f'{k}{s}' not in p or p.get('flat') else D[B])
                if k == 'hand':
                    f = D[C] @ (P[f'fingers1.{s}'] - P[C]); side = np.cross(f, D[C] @ V(0, 0, 1)); side /= np.linalg.norm(side) + 1e-9; amt = p.get(f'claw{s}', p.get('claw', 0))
                    for b_, g in (('fingers1', 1), ('fingers2', 2.1), ('thumb1', .6), ('thumb2', 1.2)): D[f'{b_}.{s}'] = np.array(Matrix.Rotation(-amt * g, 3, Vector(side))) @ D[C]
                else: D[f'toe.{s}'] = D[C]
        return {b: Matrix((D[b] @ rest[b]).tolist()) for b in D}

    def clip(name, keys, fps=30):
        anim.new_action(arm, name, round(keys[-1][0] * fps))
        for t, p in keys: anim.set_pose(arm, order, solve(p), 'hips', p.get('move', V(0, 0, 0))); anim.key(arm, keyb, round(t * fps), 'hips')
        clips[name] = round(keys[-1][0] * fps)

    up = lambda **k: {'flat': True, **k}
    # breathing in the sculpted crouch
    idle = [{}, up(move=V(0, .008, -.012), chest=R('X', 1.5), neck=R('X', -1.5), head=R('Z', 5), handL=HOME['handL'] + V(0, -.01, -.02), clawL=.12), up(move=V(0, 0, .004), head=R('Z', -4), handL=HOME['handL'] + V(0, 0, .008))]
    clip('idle', [(0, idle[0]), (1.1, idle[1]), (2.3, idle[2]), (3.4, idle[0])])
    low = dict(hips=R('X', 4), chest=R('X', 6), neck=R('X', -8), head=R('X', -4))

    def gait(name, dur, phases, reach, lift, move, bend, n=8, trunk=low, claw=.15):
        """A cyclic gait: every limb swings through the air for `air` of the cycle and slides back for the rest."""
        keys = []
        for i in range(n + 1):
            t = i / n; p = up(claw=claw, **{k: v for k, v in trunk.items()}); a = 2 * math.pi * t; p['move'] = V(0, 0, 0) + move(a)
            for b, m in bend(a).items(): p[b] = m @ p.get(b, I)
            for k, (ph, air) in phases.items():
                u = (t + ph) % 1; g = GROUND[k]
                if u < air: s = u / air; y = reach * (1 - 2 * (.5 - .5 * math.cos(math.pi * s))); z = lift * math.sin(math.pi * s); tip = math.sin(math.pi * s)
                else: y = reach * (-1 + 2 * (u - air) / (1 - air)); z = 0; tip = 0
                p[k] = g + V(0, y, z); hand = k.startswith('hand'); p[k[:4] + 'turn' + k[4:]] = R('X', (28 if hand else 34) * tip) @ (R('X', -14) if k == 'handL' else I)
            keys.append((t * dur, p))
        clip(name, keys)

    gait('walk', 1.0, {'handR': (0, .38), 'footL': (.02, .38), 'handL': (.5, .38), 'footR': (.52, .38)}, .13, .09, lambda a: V(.012 * math.sin(a), -.02, .085 + .014 * math.cos(2 * a)), lambda a: {'hips': R('Z', 5 * math.sin(a)) @ R('Y', 3 * math.cos(a)), 'chest': R('Z', -8 * math.sin(a)), 'head': R('Z', 4 * math.sin(a)) @ R('X', 2 * math.cos(2 * a))})
    gait('run', .56, {'handR': (0, .46), 'handL': (.10, .46), 'footL': (.50, .46), 'footR': (.60, .46)}, .30, .15, lambda a: V(0, -.04, .13 + .065 * math.cos(a)), lambda a: {'hips': R('X', 13 * math.sin(a)), 'spine': R('X', -9 * math.cos(a)), 'chest': R('X', -11 * math.sin(a)), 'neck': R('X', 4 * math.cos(a)), 'head': R('X', -5 * math.sin(a))}, n=10)
    gait('swim', 1.1, {'handR': (0, .5), 'handL': (.5, .5), 'footL': (.25, .5), 'footR': (.75, .5)}, .16, .12, lambda a: V(0, 0, .10 + .015 * math.cos(2 * a)), lambda a: {'chest': R('Z', 7 * math.sin(a)), 'hips': R('Z', -5 * math.sin(a))}, trunk=dict(hips=R('X', 8), chest=R('X', 4), neck=R('X', -10), head=R('X', -8)))
    gait('tread', 1.4, {'handR': (0, .5), 'handL': (.5, .5), 'footL': (.5, .5), 'footR': (0, .5)}, .09, .10, lambda a: V(0, 0, .10 + .012 * math.cos(2 * a)), lambda a: {'chest': R('Z', 4 * math.sin(a))}, trunk=dict(hips=R('X', -8), chest=R('X', -2), neck=R('X', -4), head=R('X', -2)))

    g = lambda k, *d: GROUND[k] + V(*(d or (0, 0, 0))); hang = dict(footL=g('footL', 0, .22, .12), footR=g('footR', 0, .22, .10), footturnL=R('X', 50), footturnR=R('X', 30))
    j0 = up(move=V(0, .05, .04), hips=R('X', -14), chest=R('X', -6), handR=g('handR', 0, -.02, .10), handL=g('handL', 0, -.02, .10), footL=g('footL'), footR=g('footR'))
    j1 = up(move=V(0, -.04, .20), hips=R('X', -20), chest=R('X', -8), neck=R('X', 8), handR=g('handR', 0, -.10, .36), handL=g('handL', 0, -.12, .36), handturnR=R('X', 24), handturnL=R('X', 10), **hang)
    clip('jump', [(0, j0), (.16, j1), (.5, {**j1, 'handR': g('handR', 0, -.08, .30), 'handL': g('handL', 0, -.10, .30)})])
    f0 = up(move=V(0, 0, .17), hips=R('X', 10), chest=R('X', 2), neck=R('X', -10), handR=g('handR', 0, -.05, .16), handL=g('handL', 0, -.05, .18), handturnR=R('X', 12), **hang)
    clip('fall', [(0, f0), (.4, {**f0, 'hips': R('X', 7), 'handR': g('handR', 0, -.07, .19), 'handL': g('handL', 0, -.03, .16)}), (.8, f0)])
    dash = up(move=V(0, -.10, -.02), hips=R('X', 6), chest=R('X', 12), neck=R('X', -14), handR=g('handR', 0, -.16, .05), handL=g('handL', 0, -.12, .07), footL=g('footL', 0, .26, .10), footR=g('footR', 0, .24, .06), footturnL=R('X', 40))
    clip('roll', [(0, up(move=V(0, .06, -.04), hips=R('X', -4))), (.12, dash), (.34, {**dash, 'move': V(0, -.12, .02), 'hips': R('Y', 14) @ R('X', 6)}), (.56, up(move=V(0, .02, -.03))), (.72, {})])
    clip('evade', [(0, up(move=V(0, -.03, -.06), hips=R('X', 6))), (.14, {**j1, 'hips': R('X', -26)}), (.34, {**f0, 'move': V(0, .05, .20)}), (.55, up(move=V(0, .04, -.05))), (.7, {})])
    sit = up(move=V(0, .02, -.03), hips=R('X', -6), spine=R('X', -4), chest=R('X', 2), neck=R('X', 6), head=R('X', 12), handL=V(.20, -.50, .66), clawL=.1)
    clip('meditate', [(0, sit), (1.8, {**sit, 'move': V(0, .02, -.018), 'chest': R('X', 0)}), (3.6, sit)])
    clip('ride', [(0, idle[0]), (1.0, idle[1]), (2.0, idle[0])]); clip('fly', [(0, idle[0]), (1.0, idle[1]), (2.0, idle[0])])
    clip('hit', [(0, {}), (.10, up(move=V(.02, .07, -.03), hips=R('X', -6) @ R('Z', 8), chest=R('X', -8), head=R('Z', 22) @ R('X', 6), claw=.4)), (.26, up(move=V(.01, .04, -.02), chest=R('X', -4), head=R('Z', 10))), (.45, {})])
    dead = up(move=V(.10, 0, -.17), hips=R('Y', 24) @ R('X', 8), spine=R('Y', 10), chest=R('Y', 14) @ R('X', 16), neck=R('X', 16), head=R('Y', 24) @ R('X', 12), handR=g('handR', -.04, -.10, 0), handL=V(.36, -.46, .10), claw=.35)
    clip('death', [(0, {}), (.25, up(move=V(0, .04, .02), hips=R('X', -10), chest=R('X', -10), head=R('X', -12), claw=.5)), (.7, {**dead, 'move': V(.06, 0, -.10)}), (.95, dead), (1.4, dead)])
    clip('interact', [(0, {}), (.35, up(move=V(0, -.05, -.04), chest=R('X', 8), handL=V(.17, -.66, .34), clawL=.2)), (.7, up(move=V(0, -.05, -.04), chest=R('X', 8), handL=V(.15, -.62, .30), clawL=.8)), (1.1, {})])

    # claws: a paw is raised, rakes across and settles
    hi = lambda s: V(.42 * s, -.38, 1.12); far = lambda s: V(-.10 * s, -.86, .52); end = lambda s: V(-.36 * s, -.52, .30); rear = dict(move=V(0, .02, .10), hips=R('X', -16), chest=R('X', -8), footL=g('footL'), footR=g('footR'))
    rake = lambda h, s, t: [(0, {}), (.13 * t, up(**{**rear, 'chest': R('Z', -20 * s) @ R('X', -6)}, head=R('Z', 14 * s), **{h: hi(s), h[:4] + 'turn' + h[4:]: R('X', -60), 'claw' + h[4:]: -.15})),
        (.24 * t, up(move=V(0, -.12, .03), hips=R('X', 2), chest=R('Z', 14 * s) @ R('X', 10), head=R('X', -8), footL=g('footL'), footR=g('footR'), **{h: far(s), h[:4] + 'turn' + h[4:]: R('X', 0), 'claw' + h[4:]: .35})),
        (.33 * t, up(move=V(0, -.14, -.01), hips=R('X', 4), chest=R('Z', 28 * s) @ R('X', 14), head=R('Z', -12 * s) @ R('X', -10), footL=g('footL'), footR=g('footR'), **{h: end(s), h[:4] + 'turn' + h[4:]: R('X', 34), 'claw' + h[4:]: .55})), (.62 * t, {})]
    clip('claw1', rake('handR', -1, 1)); clip('claw2', rake('handL', 1, 1)); clip('combat', [(0, idle[0]), (.7, idle[1]), (1.4, idle[0])])
    both = lambda f, **k: up(handL=f(1), handR=f(-1), **k); open_ = {**rear, 'move': V(0, .05, .17), 'hips': R('X', -26), 'chest': R('X', -14)}; press = dict(move=V(0, -.16, -.01), hips=R('X', 6), chest=R('X', 18), head=R('X', -14), footL=g('footL'), footR=g('footR'))
    tl = dict(handturnL=R('X', -50), handturnR=R('X', -50)); tr = dict(handturnL=R('X', 20), handturnR=R('X', 30))
    clip('claw3', [(0, {}), (.18, both(hi, claw=-.15, **open_, **tl)), (.24, both(hi, claw=-.15, **open_, **tl)), (.36, both(far, claw=.3, **press)), (.44, both(end, claw=.6, **{**press, 'move': V(0, -.18, -.04)}, **tr)), (.8, {})])
    # a paw shoots out, closes and crushes
    lunge = {**press, 'move': V(0, -.24, .03), 'hips': R('X', 0), 'chest': R('Z', -16) @ R('X', 8)}; hold = V(.02, -1.02, .74); crush = lambda c, d: up(**lunge, handL=hold + V(0, d, 0), handturnL=R('X', -34), clawL=c)
    clip('grab', [(0, {}), (.16, up(**rear, handL=V(.40, -.10, .86), handturnL=R('X', -40), clawL=-.25)), (.30, crush(-.25, 0)), (.42, crush(.30, 0)), (.60, crush(.42, .04)), (.76, crush(.34, .02)), (.92, crush(.75, .06)), (1.18, crush(.80, .06)), (1.5, {})])
    # tails do the striking: she only braces under them
    brace = up(move=V(0, -.05, -.05), hips=R('X', 16), spine=R('X', 6), chest=R('X', 6), neck=R('X', -16), head=R('X', -10), handL=g('handL', .04, -.04, 0), handturnL=R('X', -14), footL=g('footL'), footR=g('footR')); lift = {**brace, 'move': V(0, .07, .06), 'hips': R('X', -12), 'chest': R('X', -8), 'neck': R('X', 8)}
    clip('slam', [(0, {}), (.32, lift), (.46, lift), (.60, brace), (.90, brace), (1.25, {})]); clip('lash', [(0, {}), (.14, lift), (.26, brace), (.44, brace), (.62, {})])
    clip('sting', [(0, {}), (.16, lift), (.26, brace), (.40, {**brace, 'move': V(.02, -.02, -.03)}), (.50, brace), (.64, {**brace, 'move': V(-.02, -.02, -.03)}), (.74, brace), (1.1, {})])
    # rage: she rears up, arms wide, and howls
    howl = up(move=V(0, .08, .20), hips=R('X', -34), spine=R('X', -8), chest=R('X', -8), neck=R('X', 2), head=R('X', -10), handL=V(.72, -.12, .92), handR=V(-.70, -.12, .86), handturnL=R('X', -20), handturnR=R('X', -20), claw=.25, footL=g('footL'), footR=g('footR'))
    clip('rage', [(0, {}), (.35, up(move=V(0, -.04, -.09), hips=R('X', 10), chest=R('X', 14), neck=R('X', 14), head=R('X', 20), claw=.6, handL=V(.24, -.46, .30))), (.60, howl), (.80, {**howl, 'head': R('X', -15) @ R('Z', 6)}), (1.0, {**howl, 'head': R('X', -11) @ R('Z', -6)}), (1.25, howl), (1.7, {})])
    dig = lambda d: up(move=V(0, -.05, .02 - d * .06), chest=R('X', 4 + 12 * d), hips=R('X', -6 + 8 * d), neck=R('X', -8), footL=g('footL'), footR=g('footR'), handL=V(.14, -.70 + .12 * d, .86 - .52 * d), handturnL=R('X', -40 + 50 * d), clawL=.1 + .4 * d)
    clip('mine', [(0, dig(1)), (.30, dig(0)), (.42, dig(0)), (.56, dig(1)), (.76, dig(1)), (.95, dig(1))])
    wall = dict(move=V(0, .05, .28), hips=R('X', -46), spine=R('X', -8), chest=R('X', -4), neck=R('X', 10)); cl = lambda a, b: up(**wall, handL=V(.24, -.52, 1.10 + a), handR=V(-.22, -.52, 1.10 + b), handturnL=R('X', -70), handturnR=R('X', -70), footL=V(.26, -.34, .20 + b), footR=V(-.18, -.34, .20 + a), footturnL=R('X', -60), footturnR=R('X', -60), claw=.5)
    clip('climb', [(0, cl(.12, -.12)), (.4, cl(-.12, .12)), (.8, cl(.12, -.12))])
    return clips
