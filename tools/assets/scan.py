"""Shared steps for rigging static character scans: loading, geodesic part labels, weights, Blender build, clip export."""
import os
import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
import bl
from clips import author

PAR = {'clavicle': 'chest', 'upperarm': 'clavicle', 'forearm': 'upperarm', 'hand': 'forearm', 'fingers1': 'hand', 'fingers2': 'fingers1', 'thumb1': 'hand', 'thumb2': 'thumb1', 'thigh': 'hips', 'shin': 'thigh', 'foot': 'shin', 'toe': 'foot'}
END = {'clavicle': 'upperarm', 'upperarm': 'forearm', 'forearm': 'hand', 'hand': 'fingers1', 'fingers1': 'fingers2', 'fingers2': 'tip', 'thumb1': 'thumb2', 'thumb2': 'thumbt', 'thigh': 'shin', 'shin': 'foot', 'foot': 'toe', 'toe': 'toet'}
HDM = {'spine05': 'hips', 'upperleg01': 'thigh', 'lowerleg01': 'shin', 'foot': 'foot', 'toe2-2': 'toet'}
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def seg(p, a, b):
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(p - a - t[:, None] * (b - a), axis=1), t


def poly_dist(p, line): return np.min([seg(p, a, b)[0] for a, b in zip(line[:-1], line[1:])], 0)


def chain(tt, m):
    """Linear weights of m chained bones for chain coordinates tt in 0..m."""
    c = np.clip(tt, 0, m - 1e-6) - .5; o = np.zeros((len(tt), m)); i = np.floor(c).astype(int); f = c - i
    for k, g in ((0, 1 - f), (1, f)): o[np.arange(len(tt)), np.clip(i + k, 0, m - 1)] += g
    return o


def limb(p, J, joints, blend):
    """Hard nearest segment along a limb with soft hinges at the joints."""
    o = np.zeros((len(p), len(joints) - 1)); up_ = np.ones(len(p))
    for k in range(len(joints) - 2):
        a, b, c = (J[j] for j in joints[k:k + 3]); h = (b - a) / np.linalg.norm(b - a) + (c - b) / np.linalg.norm(c - b); h /= np.linalg.norm(h); s_ = sm(-blend[k], blend[k], (p - b) @ h); o[:, k] = up_ * (1 - s_); up_ = up_ * s_
    o[:, -1] = up_; return o


def load(mesh, tex):
    """Vertices, faces, corner UVs, vertex colours and unique edges."""
    d = np.load(mesh); V, F, UV = d['V'], d['F'], d['UV']; rgb = np.asarray(Image.open(tex + '_color.png').convert('RGB').resize((2048, 2048)), float) / 255
    uc = np.clip(np.stack([(1 - UV[..., 1]) * 2048, UV[..., 0] * 2048], -1).astype(int), 0, 2047); fc = rgb[uc[..., 0], uc[..., 1]]; col = np.zeros((len(V), 3))
    for k in range(3): np.add.at(col, F[:, k], fc[:, k])
    col /= np.bincount(F.ravel(), minlength=len(V))[:, None]
    return V, F, UV, col, np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)


def label(V, e, cost, seeds):
    """Names the geodesically nearest seed set for every vertex."""
    n = len(V); W = (np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1) + 1e-5) * cost; G = csr_matrix((np.r_[W, W], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n))
    return np.array(list(seeds))[np.stack([dijkstra(G, indices=s, min_only=True) for s in seeds.values()], 1).argmin(1)]


def islands(lab, e, name):
    """Mask of the vertices labelled `name` that are not connected to its largest piece."""
    m = lab == name; k = e[m[e].all(1)]; _, c = connected_components(coo_matrix((np.ones(len(k)), (k[:, 0], k[:, 1])), (len(lab),) * 2)); return m & (c != np.bincount(c[m]).argmax())


def tidy(lab, e, names, share=.2):
    """Gives small patches of a label to whatever surrounds them; separate pieces of the mesh stay."""
    lab = lab.copy(); out = e[lab[e[:, 0]] != lab[e[:, 1]]]
    for name in names:
        m = lab == name
        if not m.any(): continue
        k = e[m[e].all(1)]; c = connected_components(coo_matrix((np.ones(len(k)), (k[:, 0], k[:, 1])), (len(lab),) * 2))[1]; size = np.bincount(c[m]); big = size.max(); a = np.r_[out, out[:, ::-1]]; a = a[m[a[:, 0]] & ~m[a[:, 1]]]
        for i in np.unique(c[a[:, 0]]):
            if size[i] < big * share: v, q = np.unique(lab[a[c[a[:, 0]] == i, 1]], return_counts=True); lab[m & (c == i)] = v[q.argmax()]
    return lab


def skeleton(J):
    b = [('root', None, None, None), ('hips', 'root', J['hips'], J['spine']), ('spine', 'hips', J['spine'], J['chest']), ('chest', 'spine', J['chest'], J['neck']), ('neck', 'chest', J['neck'], J['head']), ('head', 'neck', J['head'], J['top'])]
    return b + [(f'{k}.{s}', p if p in ('chest', 'hips') else f'{p}.{s}', J[f'{k}.{s}'], J[f'{END[k]}.{s}']) for s in 'LR' for k, p in PAR.items()]


def relax(w, es, hold):
    """Smooths weights along the given edges; denser meshes take more steps to cover the same distance."""
    n = len(w); steps = round(7 * (n / 35000)**.5); A = coo_matrix((np.ones(2 * len(es)), (np.r_[es[:, 0], es[:, 1]], np.r_[es[:, 1], es[:, 0]])), (n, n)).tocsr(); dg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]
    for _ in range(steps): w = np.where(hold[:, None], w, .5 * w + .5 * (A @ w) / dg)
    return w / w.sum(1, keepdims=True)


def build(name, V, F, UV, w, bones, T, J, parts, tex_in, src, out, work, mode, prop=None, kit=None, weapon=None, slide=0, custom=None):
    """Creates the armature and skinned meshes, authors the clips and exports. parts: {mesh name: (face mask, double sided)}; mode: rest | preview | anims | static (no clips)."""
    os.makedirs(work, exist_ok=True); bl.reset(); arm_d = bpy.data.armatures.new('Rig'); arm = bpy.data.objects.new(name, arm_d); bpy.context.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for nm, p, a, b in bones:
        eb = arm_d.edit_bones.new(nm); eb.head, eb.tail = ((0, 0, 0), (0, 0, .15)) if a is None else (T(a), T(b)); eb.parent = arm_d.edit_bones.get(p) if p else None
    bpy.ops.object.mode_set(mode='OBJECT'); objs = []; tex = {}
    for k in ('color', 'normal', 'orm', 'emit'):
        if os.path.exists(f'{tex_in}_{k}.png'): tex[k] = f'{work}/{k}.png'; Image.open(f'{tex_in}_{k}.png').convert('RGB').save(tex[k])
    for nm, (fm, double) in parts.items():
        f = F[fm]; u, inv = np.unique(f, return_inverse=True); o = bl.mesh(nm, T(V[u]), inv.reshape(-1, 3), UV[fm].reshape(-1, 2), bl.material(nm.lower(), img=tex['color'], normal=tex.get('normal'), orm=tex.get('orm'), emit=tex.get('emit'), double=double)); o.parent = arm; md = o.modifiers.new('a', 'ARMATURE'); md.object = arm
        ww = w[u]; id4 = np.argsort(-ww, 1)[:, :4]; t4 = np.take_along_axis(ww, id4, 1); t4 /= t4.sum(1, keepdims=True)
        for b in np.unique(id4[t4 > .004]):
            g = o.vertex_groups.new(name=bones[b][0])
            for c in range(4):
                for i in np.where((id4[:, c] == b) & (t4[:, c] > .004))[0]: g.add([int(i)], float(t4[i, c]), 'REPLACE')
        objs.append(o)
    print('tris', len(F), 'bones', len(bones))
    if mode == 'rest':
        pal = np.random.default_rng(3).random((len(bones), 3)); bl.mesh('W', T(V) + [1.4, 0, 0], F, None, bl.material('w', vcol=True), colors=np.c_[w @ pal, np.ones(len(V))]); bl.render(f'{work}/rest.png', [(0, 4), (180, 4), (90, 4)], target=(.7, 0, .9), dist=5.4, size=(900, 860), samples=10); return
    if mode == 'static': bl.export(out, [arm] + objs, anim=False, apply=False); print('size', os.path.getsize(out)); return
    HD = lambda q: T(J[HDM[q.split('.')[0]] + (q[-2:] if q[-2:] in ('.L', '.R') else '')]); print('clips', len(custom(arm, HD) if custom else author(arm, HD, src, prop, kit, weapon, slide)))
    if mode == 'preview':
        ims = []
        for n_, f_, az in (('idle', 10, 20), ('idle', 10, 200), ('walk', 8, 60), ('walk', 24, 60), ('run', 5, 110), ('run', 14, 60), ('jump', 8, 30), ('fall', 6, 160), ('swim', 10, 110), ('tread', 6, 20)):
            a = bpy.data.actions[n_]; arm.animation_data.action = a
            if hasattr(arm.animation_data, 'action_slot') and a.slots: arm.animation_data.action_slot = a.slots[0]
            bpy.context.scene.frame_set(f_); bl.render(f'{work}/a.png', [(az, 6)], target=(0, 0, .85), dist=4.8, size=(400, 520), samples=6); ims.append(Image.open(f'{work}/a.png').copy())
        sheet = Image.new('RGB', (2000, 1040)); [sheet.paste(im, (i % 5 * 400, i // 5 * 520)) for i, im in enumerate(ims)]; sheet.save(f'{work}/anims.png')
    arm.animation_data.action = None
    for pb in arm.pose.bones: pb.matrix_basis = Matrix()
    bl.export(out, [arm] + objs, anim=True); print('size', os.path.getsize(out))
