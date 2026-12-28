"""Decimates a single-mesh GLB for the rig_*.py scripts and extracts its PBR textures.
usage: python -I decimate.py <in.glb> <out prefix> <triangles> <degrees about the vertical axis>   (the result must face -Y)"""
import json
import struct
import sys
import time
import bpy
import numpy as np
from mathutils import Matrix
src, out, tris, rot = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4]); t=time.time()
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src,merge_vertices=True)
o=[o for o in bpy.data.objects if o.type=='MESH'][0]; bpy.context.view_layer.objects.active=o; o.select_set(True)
o.data.transform(Matrix.Rotation(np.radians(rot),4,'Z')@o.matrix_world); o.parent=None; o.matrix_world=Matrix()
n=len(o.data.polygons); m=o.modifiers.new('d','DECIMATE'); m.ratio=tris/n; bpy.ops.object.modifier_apply(modifier='d'); me=o.data; me.calc_loop_triangles()
print('tris',n,'->',len(me.polygons),round(time.time()-t))
V=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',V); F=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('vertices',F); L=np.empty(len(F),int); me.loop_triangles.foreach_get('loops',L); U=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',U)
N=np.empty(len(me.loops)*3); me.corner_normals.foreach_get('vector',N)
np.savez(out + '.npz', V=V.reshape(-1,3),F=F.reshape(-1,3),UV=U.reshape(-1,2)[L].reshape(-1,3,2),N=N.reshape(-1,3)[L].reshape(-1,3,3))

b = open(src, 'rb').read(); l = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + l]); B = b[28 + l:]
b=open(sys.argv[1],'rb').read(); l=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+l]); B=b[28+l:]
m=j['materials'][0]; T=lambda t:j['images'][j['textures'][t['index']]['source']]
for n,t in (('color',m['pbrMetallicRoughness']['baseColorTexture']),('orm',m['pbrMetallicRoughness']['metallicRoughnessTexture']),('normal',m['normalTexture'])):
    v=j['bufferViews'][T(t)['bufferView']]; o=v.get('byteOffset',0); open(f'{out}_{n}.png','wb').write(B[o:o+v['byteLength']])
