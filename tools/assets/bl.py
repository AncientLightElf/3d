"""Small bpy helpers shared by the asset scripts."""
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.fps = 30
    w = bpy.data.worlds.new('w'); s.world = w
    return s


def mesh(name, verts, faces, uvs=None, mat=None, smooth=True, colors=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    if uvs is not None:
        l = me.uv_layers.new(name='UVMap')
        l.data.foreach_set('uv', np.asarray(uvs, 'f4').ravel())
    if colors is not None:
        c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.asarray(colors, 'f4').ravel())
    me.validate(); me.update()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    return o


def material(name, color=(1, 1, 1), rough=.6, metal=0, img=None, normal=None, orm=None, alpha=None, double=False, nstrength=1.0, vcol=False, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    m.use_backface_culling = not double

    def tex(path, data=False):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = path if isinstance(path, bpy.types.Image) else bpy.data.images.load(path)
        if data: t.image.colorspace_settings.name = 'Non-Color'
        return t
    if img:
        t = tex(img); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alpha == 'MASK':
            g = nt.nodes.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .4
            nt.links.new(t.outputs['Alpha'], g.inputs[0]); nt.links.new(g.outputs[0], b.inputs['Alpha'])
        elif alpha:
            nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    elif vcol:
        c = nt.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'Color'; nt.links.new(c.outputs['Color'], b.inputs['Base Color'])
    if normal:
        t = tex(normal, True); n = nt.nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value = nstrength
        nt.links.new(t.outputs['Color'], n.inputs['Color']); nt.links.new(n.outputs['Normal'], b.inputs['Normal'])
    if orm:
        t = tex(orm, True); s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs['Color'], s.inputs['Color'])
        nt.links.new(s.outputs['Green'], b.inputs['Roughness']); nt.links.new(s.outputs['Blue'], b.inputs['Metallic'])
    if isinstance(emit, str):
        t = tex(emit); nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
    elif emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1
    return m


def render(path, views, size=(600, 900), target=(0, 0, .9), dist=3.2, lens=60, samples=20, bg=(.55, .62, .7), sun=3.2, sun_rot=(50, 0, 35)):
    """Renders each (azimuth, elevation[, dist[, target]]) view and tiles them side by side."""
    from PIL import Image
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.max_bounces = 4
    s.view_settings.view_transform = 'AgX'; s.render.film_transparent = False
    s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (*bg, 1); s.world.node_tree.nodes['Background'].inputs[1].default_value = .8
    s.render.resolution_x, s.render.resolution_y = size
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = sun; l.angle = .03
    lo = bpy.data.objects.new('sun', l); lo.rotation_euler = [math.radians(a) for a in sun_rot]; bpy.context.collection.objects.link(lo)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.lens = lens; cam.data.clip_end = 5000
    bpy.context.collection.objects.link(cam); s.camera = cam
    ims = []
    for i, v in enumerate(views):
        az, el = math.radians(v[0]), math.radians(v[1]); d = v[2] if len(v) > 2 else dist; t = Vector(v[3] if len(v) > 3 else target)
        p = t + Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * d
        cam.matrix_world = Matrix.Translation(p) @ (t - p).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
        s.render.filepath = f'{path}.{i}.png'; bpy.ops.render.render(write_still=True)
        ims.append(Image.open(s.render.filepath).convert('RGB'))
    w = Image.new('RGB', (sum(i.width for i in ims), ims[0].height)); x = 0
    for i in ims: w.paste(i, (x, 0)); x += i.width
    w.save(path)
    for o in (lo, cam): bpy.data.objects.remove(o)


def export(path, objs, anim=False, **k):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=not anim and k.pop('apply', True),
                              export_animations=anim, export_animation_mode='ACTIONS', export_skins=True, export_def_bones=False,
                              export_image_format=k.pop('image', 'AUTO'), export_vertex_color=k.pop('vcol', 'ACTIVE'), **k)
