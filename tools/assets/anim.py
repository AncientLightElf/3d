"""Retargeting and keyframing helpers (world-space rotation transfer between armatures)."""
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector


def new_action(arm, name, frames, loc_bones=()):
    a = bpy.data.actions.new(name); arm.animation_data_create(); arm.animation_data.action = a
    a.use_fake_user = True
    return a


def set_pose(arm, order, world_rot, root=None, root_loc=None):
    """world_rot: bone -> armature-space orientation (Matrix 3x3). Missing bones inherit their rest relation to the parent."""
    W = {}
    for b in order:
        pb = arm.pose.bones[b]; rest = pb.bone.matrix_local.to_3x3(); par = pb.parent
        if par: base = W[par.name] @ par.bone.matrix_local.to_3x3().inverted() @ rest
        else: base = rest
        R = world_rot.get(b, base); W[b] = R
        pb.rotation_mode = 'QUATERNION'
        q = (base.inverted() @ R).to_quaternion()
        if pb.get('_q') is not None and Quaternion(pb['_q']).dot(q) < 0: q.negate()
        pb.rotation_quaternion = q; pb['_q'] = tuple(q)
        if b == root and root_loc is not None: pb.location = rest.inverted() @ Vector(root_loc)
    return W


def key(arm, bones, frame, root=None):
    for b in bones:
        arm.pose.bones[b].keyframe_insert('rotation_quaternion', frame=frame)
    if root: arm.pose.bones[root].keyframe_insert('location', frame=frame)


def hierarchy(arm):
    o = []
    def go(b):
        o.append(b.name)
        for c in b.children: go(c)
    for b in arm.data.bones:
        if not b.parent: go(b)
    return o


def rest_dir(arm, a, b=None):
    B = arm.data.bones
    return ((B[b].head_local if b else B[a].tail_local) - B[a].head_local).normalized()


def swing(a, b):
    return Vector(a).rotation_difference(Vector(b)).to_matrix()
