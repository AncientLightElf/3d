"""Shared animation set: retargets the CC0 source clips and authors the rest for any rig that uses the game's bone names."""
import math
import bpy, numpy as np
from mathutils import Matrix, Vector
import anim
import moves
from srcanim import Src, ortho


def author(arm, HD, source, prop=None, kit=None, weapon=None, slide=0):
    """HD(joint) -> rest position. `prop(clip, pose)` may add world orientations for held items. `kit` names the fighting style from moves.py, `weapon` its bone; `slide` moves the grip along it outside the sculpted idle pose."""
    src = Src(source); C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]]); B2G = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]])
    MAP = {'hips': 'Hips', 'spine': 'Torso', 'chest': 'Chest', 'neck': 'Neck', 'head': 'Head'}
    for s in 'LR':
        MAP.update({f'clavicle.{s}': f'Shoulder.{s}', f'upperarm.{s}': f'UpperArm.{s}', f'forearm.{s}': f'LowerArm.{s}', f'hand.{s}': f'Wrist.{s}', f'thigh.{s}': f'UpperLeg.{s}', f'shin.{s}': f'LowerLeg.{s}', f'foot.{s}': f'Foot.{s}'})
    bindR = {j: B2G @ ortho(src.bind[j]) for j in src.joints}; bindP = {j: B2G @ src.bind[j][:3, 3] for j in src.joints}
    CHILD = {'UpperArm': 'LowerArm', 'LowerArm': 'Wrist', 'UpperLeg': 'LowerLeg', 'LowerLeg': 'Foot'}
    order = anim.hierarchy(arm); restM = {b.name: np.array(b.matrix_local.to_3x3()) for b in arm.data.bones}
    align = {}
    for b, j in MAP.items():
        stem = j[:-2]
        if stem in CHILD:
            d_ = C @ (bindP[CHILD[stem] + j[-2:]] - bindP[j]); k_ = {'UpperArm': 'forearm', 'LowerArm': 'hand', 'UpperLeg': 'shin', 'LowerLeg': 'foot'}[stem] + j[-2:]
            align[b] = np.array(anim.swing(anim.rest_dir(arm, b, k_), d_))
    for s in 'LR': align[f'hand.{s}'] = align[f'forearm.{s}']
    srcLeg = np.linalg.norm(bindP['UpperLeg.L'] - bindP['LowerLeg.L']) + np.linalg.norm(bindP['LowerLeg.L'] - bindP['Foot.L'])
    s0 = src.world({}); unit = np.linalg.norm(s0['UpperLeg.L'][:3, 3] - s0['LowerLeg.L'][:3, 3]) / np.linalg.norm(bindP['UpperLeg.L'] - bindP['LowerLeg.L'])
    myLeg = np.linalg.norm(HD('upperleg01.L') - HD('lowerleg01.L')) + np.linalg.norm(HD('lowerleg01.L') - HD('foot.L')); SCL = myLeg / (srcLeg * unit)
    keyb = [b for b in order if not any(b.startswith(p) for p in ('skirt', 'hair', 'lock', 'sleeve', 'drape', 'tail', 'sword', 'root'))]
    hip0 = Vector(HD('spine05')); mm = lambda a: Matrix(a.tolist())
    SIZE = myLeg / .80

    def curl(side, amt):
        """Finger curl as local rotation around the hand's side axis."""
        return amt

    def fingers(Wm, amount):
        for s in 'LR':
            a_ = amount if np.isscalar(amount) else amount['LR'.index(s)]
            R_h = Wm[f'hand.{s}'] @ restM[f'hand.{s}'].T
            f_ = np.array(anim.rest_dir(arm, f'fingers1.{s}')); t_ = np.array(arm.data.bones[f'thumb2.{s}'].tail_local - arm.data.bones[f'hand.{s}'].head_local); t_ -= f_ * (t_ @ f_); t_ /= np.linalg.norm(t_)
            axis = t_ if s == 'R' else -t_
            for b_, g_ in (('fingers1', 1.25), ('fingers2', 2.6)):
                q_ = np.array(Matrix.Rotation(a_ * g_, 3, Vector(axis))); Wm[f'{b_}.{s}'] = R_h @ q_ @ restM[f'{b_}.{s}']

    def foot_low():
        bpy.context.view_layer.update(); return min(min((arm.pose.bones[f'{b_}.{s}'].tail.z - (HD('toe2-2.' + s)[2]) for b_ in ('toe',)), default=0) for s in 'LR'), min(arm.pose.bones[f'foot.{s}'].head.z - HD(f'foot.{s}')[2] for s in 'LR')

    def ground(actname, n):
        """Shift the clip so the planted foot touches the ground."""
        lows = []
        for f_ in range(n + 1): bpy.context.scene.frame_set(f_); lows.append(min(foot_low()))
        return np.array(lows)

    clips = {}

    def key(name, frame):
        anim.key(arm, keyb, frame, 'hips')
        if slide: B = arm.pose.bones[weapon]; B.location = B.rotation_quaternion @ Vector((0, 0 if name == 'idle' else slide, 0)); B.keyframe_insert('location', frame=frame)

    def retarget(name, clip, curlv=.35, fps=30, still=False, arm_out=0.0, tstart=0, tend=None):
        tr_ = src.tracks(clip); dur = (tend or src.duration(clip)) - tstart; n = max(2, round(dur * fps)); act = anim.new_action(arm, name, n)
        for pb in arm.pose.bones: pb['_q'] = None if False else tuple(pb.rotation_quaternion)
        H0 = C @ s0['Hips'][:3, 3]
        for f_ in range(n + 1):
            P = src.sample(tr_, tstart + dur * f_ / n); Wm = {}
            for b, j in MAP.items():
                D_ = C @ (P[j][0] @ bindR[j].T) @ C.T; Wm[b] = D_ @ align.get(b, np.eye(3)) @ restM[b]
            fingers(Wm, curlv); prop and prop(name, Wm, restM)
            hp = C @ P['Hips'][1]; loc = [hp[0] * SCL, (hp[1] + .056) * SCL if not still else 0, hp[2] * SCL - hip0.z]
            anim.set_pose(arm, order, {k_: mm(v_) for k_, v_ in Wm.items()}, 'hips', loc); key(name, f_)
        lows = ground(name, n); fix = np.percentile(lows, 12)
        for fc in fcurves(act):
            if fc.data_path.endswith('["hips"].location'):
                ax_ = np.array(arm.data.bones['hips'].matrix_local.to_3x3().inverted() @ Vector((0, 0, -fix)))[fc.array_index]
                for k_ in fc.keyframe_points: k_.co.y += ax_
        clips[name] = n

    def fcurves(act):
        if hasattr(act, 'fcurves') and act.fcurves is not None: return list(act.fcurves)
        return [fc for l in act.layers for st in l.strips for cb in st.channelbags for fc in cb.fcurves]

    R = lambda ax, d: np.array(Matrix.Rotation(math.radians(d), 3, ax))
    LIMB = {'upperarm': 'forearm', 'forearm': 'hand', 'thigh': 'shin', 'shin': 'foot', 'foot': 'toe'}

    def build(name, pose, curlv):
        """World orientation of every bone for one key pose."""
        T_ = pose.get('torso', np.eye(3)); Wm = {'hips': pose.get('hips', T_) @ restM['hips'], 'spine': T_ @ restM['spine'], 'chest': pose.get('chest', T_) @ restM['chest']}
        Wm['neck'] = pose.get('neck', T_) @ restM['neck']; Wm['head'] = pose.get('head', np.eye(3)) @ restM['head']
        for s in 'LR':
            Wm[f'clavicle.{s}'] = pose.get('chest', T_) @ restM[f'clavicle.{s}']
            for b, c_ in LIMB.items():
                d_ = pose.get(f'{b}.{s}')
                if d_ is None: continue
                Wm[f'{b}.{s}'] = np.array(anim.swing(anim.rest_dir(arm, f'{b}.{s}', f'{c_}.{s}'), Vector(d_).normalized())) @ restM[f'{b}.{s}']
            if f'hand.{s}' in pose: Wm[f'hand.{s}'] = np.array(anim.swing(anim.rest_dir(arm, f'hand.{s}', f'fingers1.{s}'), Vector(pose[f'hand.{s}']).normalized())) @ restM[f'hand.{s}']
            else: Wm[f'hand.{s}'] = Wm[f'forearm.{s}'] @ restM[f'forearm.{s}'].T @ restM[f'hand.{s}']
        fingers(Wm, pose.get('curl', curlv))
        if 'held' in pose and weapon: Wm[weapon] = np.array(anim.swing(anim.rest_dir(arm, weapon), Vector(pose['held']).normalized())) @ restM[weapon]
        elif prop: prop(name, Wm, restM, pose)
        return {k_: mm(v_) for k_, v_ in Wm.items()}

    def authored(name, keys, fps=30, curlv=.35):
        """keys: [(time, {bone: direction | matrix}, hips offset)]. Directions are in body space: +x left, -y forward, +z up."""
        n = round(keys[-1][0] * fps); anim.new_action(arm, name, n)
        for t_, pose, off_ in keys: anim.set_pose(arm, order, build(name, pose, curlv), 'hips', off_); key(name, round(t_ * fps))
        clips[name] = n

    def lowest():
        """Height of the lowest part of the body above the ground."""
        bpy.context.view_layer.update(); B = arm.pose.bones; z = [B['head'].tail.z - .02]
        for s in 'LR': z += [B[f'foot.{s}'].head.z - HD(f'foot.{s}')[2], B[f'toe.{s}'].tail.z - HD(f'toe2-2.{s}')[2], B[f'shin.{s}'].head.z - .055 * SIZE, B[f'hand.{s}'].tail.z - .03 * SIZE]
        return min(z)

    def styled(name, keys, fps=30):
        """Like authored, but the third value is the clearance above the ground; None keeps the hips in place."""
        n = round(keys[-1][0] * fps); anim.new_action(arm, name, n)
        for t_, pose, lift in keys:
            W_ = build(name, pose, .5); anim.set_pose(arm, order, W_, 'hips', (0, 0, 0)); off_ = (0, 0, 0 if lift is None else lift * SIZE - lowest())
            anim.set_pose(arm, order, W_, 'hips', off_); key(name, round(t_ * fps))
        clips[name] = n

    def lr(**k):
        o = {}
        for b, d_ in k.items(): o[f'{b}.L'] = d_; o[f'{b}.R'] = (-d_[0], d_[1], d_[2])
        return o

    retarget('idle', 'Idle_Neutral'); retarget('walk', 'Walk'); retarget('run', 'Run'); retarget('combat', 'Idle_Sword', (.35, 1)); retarget('slash', 'Sword_Slash', (.35, 1))
    retarget('hit', 'HitRecieve'); retarget('death', 'Death'); retarget('roll', 'Roll'); retarget('interact', 'Interact')
    arms_rest = lr(upperarm=(.30, .05, -1), forearm=(.18, -.25, -1))
    j0 = {**lr(thigh=(.10, -.35, -1), shin=(.02, .55, -1), foot=(.1, -1, -.6), upperarm=(.75, .15, -.75), forearm=(.45, -.55, -.5)), 'torso': R('X', 10)}
    j1 = {**lr(thigh=(.12, -.75, -.8), shin=(.02, .75, -.9), foot=(.1, -.7, -.9), upperarm=(1, .05, -.10), forearm=(.8, -.45, .25)), 'torso': R('X', 4), 'thigh.R': (-.1, .10, -1), 'shin.R': (0, .7, -.8)}
    authored('jump', [(0, j0, (0, 0, -.06)), (.16, j1, (0, 0, 0)), (.5, {**j1, 'thigh.L': (.12, -.6, -.9)}, (0, 0, 0))])
    f0 = {**lr(thigh=(.16, -.35, -1), shin=(.02, .45, -1), foot=(.1, -.6, -.9), upperarm=(1, .2, .15), forearm=(.85, -.2, .35)), 'torso': R('X', 6), 'thigh.R': (-.14, .12, -1)}
    f1 = {**f0, **lr(upperarm=(1, .28, .28), forearm=(.85, -.1, .5)), 'thigh.R': (-.14, .05, -1)}
    authored('fall', [(0, f0, (0, 0, 0)), (.4, f1, (0, 0, .01)), (.8, f0, (0, 0, 0))])
    fl0 = {**{'thigh.L': (.10, -.42, -1), 'shin.L': (.04, .30, -1), 'foot.L': (.35, -1, -.12), 'thigh.R': (-.16, .38, -1), 'shin.R': (-.08, .55, -1), 'foot.R': (-.8, -.7, -.12)},
           'upperarm.L': (.75, .30, -.75), 'forearm.L': (.55, -.10, -.65), 'upperarm.R': (-.55, .50, -.80), 'forearm.R': (-.10, .60, -.55), 'torso': R('X', 9) @ R('Z', -16), 'head': R('Z', 4)}
    fl1 = {**fl0, 'upperarm.L': (.80, .28, -.66), 'forearm.L': (.6, -.12, -.55), 'torso': R('X', 11) @ R('Z', -16)}
    authored('fly', [(0, fl0, (0, 0, -.085)), (1.1, fl1, (0, 0, -.105)), (2.2, fl0, (0, 0, -.085))])
    me0 = {**lr(thigh=(.80, -.72, -.10), shin=(-.92, -.10, -.16), foot=(-.8, -.45, .05), upperarm=(.42, -.18, -1), forearm=(.10, -1, -.30), hand=(-.1, -1, .05)), 'torso': R('X', 2), 'curl': .25}
    me1 = {**me0, 'torso': R('X', 0), 'head': R('X', -2)}; mh = -(hip0.z - .15)
    authored('meditate', [(0, me0, (0, 0, mh)), (1.8, me1, (0, 0, mh + .006)), (3.6, me0, (0, 0, mh))])
    T_ = R('X', 78); sA = {'torso': T_, 'hips': R('X', 80), 'neck': R('X', 40), 'head': R('X', 22)}; so = (0, 0, -.12)
    s1 = {**sA, **lr(upperarm=(.12, -1, .10), forearm=(.05, -1, .05), thigh=(.12, .9, -.25), shin=(.05, 1, -.1), foot=(.05, 1, -.3))}
    s2 = {**sA, **lr(upperarm=(1, -.2, -.15), forearm=(.55, -.5, -.6), thigh=(.55, .1, -.75), shin=(.2, 1, .1), foot=(.4, .8, .2))}
    s3 = {**sA, **lr(upperarm=(.35, .4, -.6), forearm=(-.15, -.85, -.35), thigh=(.35, .75, -.35), shin=(.1, 1, -.05), foot=(.05, 1, -.3))}
    authored('swim', [(0, s1, so), (.45, s2, so), (.8, s3, so), (1.25, s1, so)])
    w1 = {**lr(upperarm=(.85, -.35, -.35), forearm=(.45, -.75, .05), thigh=(.18, -.35, -1), shin=(.05, .45, -1), foot=(.1, -.3, -1)), 'torso': R('X', 8), 'thigh.R': (-.18, .15, -1)}
    w2 = {**w1, **lr(upperarm=(.8, -.45, -.5), forearm=(-.05, -1, -.1)), 'thigh.L': (.18, .15, -1), 'thigh.R': (-.18, -.35, -1)}
    authored('tread', [(0, w1, (0, 0, 0)), (.7, w2, (0, 0, .02)), (1.4, w1, (0, 0, 0))])
    c1 = {'torso': R('X', 6), 'head': R('X', -14), 'upperarm.L': (.35, -.45, .9), 'forearm.L': (.05, -.5, 1), 'upperarm.R': (-.6, -.6, .05), 'forearm.R': (-.05, -.6, .85),
          'thigh.L': (.45, -.45, -.8), 'shin.L': (0, .15, -1), 'foot.L': (.2, -.9, -.2), 'thigh.R': (-.5, -.85, -.1), 'shin.R': (-.05, .30, -1), 'foot.R': (-.2, -.9, -.2), 'curl': .7}
    flip = lambda p: {(k_[:-1] + ('R' if k_[-1] == 'L' else 'L') if k_[-2:] in ('.L', '.R') else k_): ((-v_[0], v_[1], v_[2]) if k_[-2:] in ('.L', '.R') else v_) for k_, v_ in p.items()}
    authored('climb', [(0, c1, (0, 0, 0)), (.45, flip(c1), (0, 0, 0)), (.9, c1, (0, 0, 0))])
    ca0 = {**arms_rest, **lr(thigh=(.12, -.1, -1), shin=(.02, .15, -1)), 'curl': .15}
    ca1 = {**ca0, 'torso': R('Z', 22) @ R('X', -4), 'upperarm.R': (-.55, .35, -.35), 'forearm.R': (-.35, -.2, .9), 'upperarm.L': (.35, -.9, -.1), 'forearm.L': (.0, -1, .15), 'thigh.R': (-.2, .3, -1), 'shin.R': (-.05, .35, -1), 'thigh.L': (.15, -.4, -1)}
    ca2 = {**ca1, 'torso': R('Z', -24) @ R('X', 8), 'upperarm.R': (-.15, -1, .02), 'forearm.R': (.05, -1, .08), 'upperarm.L': (.6, .4, -.7), 'forearm.L': (.35, .1, -.8)}
    authored('cast', [(0, ca0, (0, 0, 0)), (.18, ca1, (0, .02, -.03)), (.32, ca2, (0, -.05, -.05)), (.5, ca2, (0, -.05, -.05)), (.8, ca0, (0, 0, 0))])
    up_ = {**ca0, **lr(upperarm=(.65, -.25, .75), forearm=(.15, -.25, 1)), 'torso': R('X', -6), 'head': R('X', -14)}; dn_ = {**ca0, **lr(upperarm=(.8, -.35, -.35), forearm=(.6, -.6, -.45)), 'torso': R('X', 14)}
    authored('burst', [(0, ca0, (0, 0, 0)), (.25, up_, (0, 0, .01)), (.42, dn_, (0, 0, -.10)), (.65, dn_, (0, 0, -.10)), (1.0, ca0, (0, 0, 0))])
    a0_ = {**ca0, 'torso': R('Z', 34) @ R('X', 6), 'upperarm.R': (.35, -.75, .30), 'forearm.R': (.8, -.1, .35), 'upperarm.L': (.7, .35, -.6), 'forearm.L': (.5, -.2, -.6), 'thigh.R': (-.15, -.45, -1), 'shin.R': (-.02, .35, -1), 'thigh.L': (.15, .32, -1), 'shin.L': (.03, .45, -1), 'curl': (.35, 1)}
    a1_ = {**a0_, 'torso': R('Z', -42) @ R('X', 10), 'upperarm.R': (-.95, -.25, .10), 'forearm.R': (-1, .15, .05), 'upperarm.L': (.6, .5, -.55)}
    authored('slash2', [(0, a0_, (0, .02, -.05)), (.12, a0_, (0, .02, -.05)), (.24, a1_, (0, -.06, -.07)), (.42, a1_, (0, -.06, -.07)), (.7, {**a1_, 'torso': R('Z', -20)}, (0, -.02, -.03))])
    o0 = {**ca0, 'torso': R('X', -12), 'upperarm.R': (-.35, .15, 1), 'forearm.R': (-.05, .75, .65), 'upperarm.L': (.30, -.35, .85), 'forearm.L': (-.2, .3, .8), 'thigh.L': (.12, -.55, -1), 'shin.L': (.02, .3, -1), 'thigh.R': (-.15, .3, -1), 'shin.R': (-.03, .4, -1), 'curl': (.6, 1)}
    o1 = {**o0, 'torso': R('X', 34), 'head': R('X', 10), 'upperarm.R': (-.10, -.9, -.45), 'forearm.R': (.10, -.85, -.6), 'upperarm.L': (.3, -.5, -.8), 'forearm.L': (-.2, -.8, -.4), 'thigh.L': (.15, -.85, -.8), 'shin.L': (.02, .2, -1)}
    authored('slash3', [(0, o0, (0, .03, -.02)), (.2, o0, (0, .05, 0)), (.33, o1, (0, -.10, -.16)), (.55, o1, (0, -.10, -.16)), (.9, {**ca0, 'torso': R('X', 6)}, (0, 0, 0))])
    b0 = {'torso': R('Z', -62), 'hips': R('Z', -50), 'head': R('Z', -6), 'upperarm.L': (.12, -1, .02), 'forearm.L': (.05, -1, .03), 'hand.L': (0, -1, 0), 'upperarm.R': (.25, -.9, -.05), 'forearm.R': (.35, -.9, .02),
          'thigh.L': (.10, -.40, -1), 'shin.L': (.02, .20, -1), 'foot.L': (.1, -1, -.2), 'thigh.R': (-.10, .35, -1), 'shin.R': (-.03, .30, -1), 'foot.R': (-.7, -.6, -.2), 'curl': (.9, .5)}
    b1 = {**b0, 'torso': R('Z', -72), 'upperarm.R': (-.25, .90, .20), 'forearm.R': (.25, -1, .12)}; b2 = {**b1, 'forearm.R': (-.15, -.30, .60), 'curl': (.9, .1)}; bo = (0, 0, -.04)
    authored('shoot', [(0, b0, bo), (.20, b1, bo), (.34, b1, bo), (.39, b2, bo), (.60, b2, bo), (.85, b0, bo)])
    lg = {'thigh.L': (.15, -.55, -1), 'shin.L': (.02, .35, -1), 'thigh.R': (-.18, .20, -1), 'shin.R': (-.03, .45, -1)}
    p0 = {**ca0, **lg, 'torso': R('X', -12), 'head': R('X', 4), 'upperarm.R': (-.18, -.10, 1), 'forearm.R': (.20, .55, .75), 'upperarm.L': (.16, -.20, 1), 'forearm.L': (-.25, .45, .80), 'curl': 1}
    p1 = {**p0, 'torso': R('X', 32), 'head': R('X', 12), 'upperarm.R': (-.10, -.90, -.50), 'forearm.R': (.14, -.95, -.40), 'upperarm.L': (.12, -.95, -.45), 'forearm.L': (-.18, -.95, -.35)}
    authored('mine', [(0, p1, (0, -.04, -.10)), (.34, p0, (0, .02, -.02)), (.48, p0, (0, .03, 0)), (.60, p1, (0, -.06, -.12)), (.80, p1, (0, -.06, -.12)), (.95, p1, (0, -.04, -.10))])
    t0 = {**ca0, **lg, 'torso': R('Z', -30), 'upperarm.R': (-.55, .75, -.25), 'forearm.R': (-.10, -.70, .10), 'upperarm.L': (.25, -.95, .05), 'forearm.L': (-.1, -1, .15), 'curl': (.3, 1)}
    t1 = {**t0, 'torso': R('Z', 38) @ R('X', 12), 'upperarm.R': (-.05, -1, .05), 'forearm.R': (.02, -1, .05), 'upperarm.L': (.65, .55, -.45), 'forearm.L': (.5, .4, -.5), 'thigh.L': (.12, -.95, -.75), 'shin.L': (.02, .10, -1), 'thigh.R': (-.15, .65, -1), 'shin.R': (-.03, .55, -.9)}
    authored('thrust', [(0, t0, (0, .03, -.05)), (.12, t0, (0, .05, -.06)), (.22, t1, (0, -.16, -.17)), (.48, t1, (0, -.16, -.17)), (.75, ca0, (0, 0, 0))])
    s0_ = {**ca0, **lg, 'torso': R('X', -8), 'head': R('X', -18), 'upperarm.R': (-.22, -.15, 1), 'forearm.R': (-.02, -.12, 1), 'upperarm.L': (.75, .15, -.55), 'forearm.L': (.70, -.35, -.15), 'curl': (.2, .6)}
    authored('skyward', [(0, ca0, (0, 0, 0)), (.25, s0_, (0, 0, -.03)), (.85, {**s0_, 'torso': R('X', -11)}, (0, 0, -.02)), (1.05, {**t1, 'curl': (.3, .8)}, (0, -.08, -.13)), (1.35, {**t1, 'curl': (.3, .8)}, (0, -.08, -.13)), (1.6, ca0, (0, 0, 0))])
    w0_ = {**ca0, **lg, **lr(upperarm=(1, -.10, .10), forearm=(1, -.15, .10)), 'torso': R('X', 6), 'curl': (.4, 1)}
    authored('spin', [(0, w0_, (0, 0, -.07)), (.3, {**w0_, 'torso': R('X', 10)}, (0, 0, -.10)), (.6, w0_, (0, 0, -.07))])
    if kit:
        for name, keys in moves.kit(kit).items(): styled(name, keys)
    return clips
