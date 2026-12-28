"""prep.py in out tris rot : joins all meshes, rotates about Z, scales height to 1 (feet 0), decimates, saves npz + pngs."""
import json,struct,sys,io,time
import bpy,numpy as np
from mathutils import Matrix
from PIL import Image
src,out,tris,rot=sys.argv[1],sys.argv[2],int(sys.argv[3]),float(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src,merge_vertices=True)
obs=[o for o in bpy.data.objects if o.type=='MESH']
for o in obs: o.data.transform(Matrix.Rotation(np.radians(rot),4,'Z')@o.matrix_world); o.parent=None; o.matrix_world=Matrix()
for o in bpy.data.objects: o.select_set(o in obs)
bpy.context.view_layer.objects.active=obs[0]
if len(obs)>1: bpy.ops.object.join()
o=bpy.context.view_layer.objects.active; print('uv',[u.name for u in o.data.uv_layers],'mats',[m.name for m in o.data.materials])
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-6); bpy.ops.object.mode_set(mode='OBJECT')
n=len(o.data.polygons)
if tris<n:
    m=o.modifiers.new('d','DECIMATE'); m.ratio=tris/n; bpy.ops.object.modifier_apply(modifier='d')
me=o.data; me.calc_loop_triangles()
V=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',V); V=V.reshape(-1,3); h=np.ptp(V[:,2]); V=(V-[0,0,V[:,2].min()])/h
F=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('vertices',F); L=np.empty(len(F),int); me.loop_triangles.foreach_get('loops',L); U=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',U)
mi=np.empty(len(me.polygons),int); me.polygons.foreach_get('material_index',mi); pi=np.empty(len(me.loop_triangles),int); me.loop_triangles.foreach_get('polygon_index',pi)
np.savez(out+'.npz',V=V,F=F.reshape(-1,3),UV=U.reshape(-1,2)[L].reshape(-1,3,2),M=mi[pi])
print('tris',n,'->',len(F)//3,'verts',len(V),'box',V.min(0).round(3),V.max(0).round(3))
b=open(src,'rb').read(); l=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+l]); B=b[28+l:]
for k,m in enumerate(j['materials']):
    P=m.get('pbrMetallicRoughness',{}); print(k,json.dumps({a:b for a,b in m.items() if a not in('name',)})[:500])
    for n_,t in (('color',P.get('baseColorTexture')),('orm',P.get('metallicRoughnessTexture')),('normal',m.get('normalTexture')),('emit',m.get('emissiveTexture'))):
        if t is None: continue
        v=j['bufferViews'][j['images'][j['textures'][t['index']]['source']]['bufferView']]; q=v.get('byteOffset',0); im=Image.open(io.BytesIO(B[q:q+v['byteLength']])); print('  ',n_,im.size,im.mode); im.convert('RGB').save(f"{out}{'' if k==0 else k}_{n_}.png")
if len(j['materials']) == 2:  # one atlas for models with a small second material (eyes)
    U = U.reshape(-1, 2)[L].reshape(-1, 3, 2); U = U - np.floor(U.mean((1,), keepdims=True)); U[..., 0] = U[..., 0] * .5 + .5 * mi[pi][:, None]
    np.savez(out + '.npz', V=V, F=F.reshape(-1, 3), UV=U, M=mi[pi]); W = Image.new('RGB', (2048, 1024))
    for k in (0, 1): W.paste(Image.open(f"{out}{k or ''}_color.png").resize((1024, 1024)), (1024 * k, 0))
    W.save(f'{out}_color.png')
