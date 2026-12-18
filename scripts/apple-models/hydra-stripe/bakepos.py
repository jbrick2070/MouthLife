import bpy, sys, numpy as np
a=sys.argv[sys.argv.index("--")+1:]; src, out = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.usd_import(filepath=src)
o=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
for x in bpy.context.scene.objects: x.select_set(False)
bpy.context.view_layer.objects.active=o; o.select_set(True)
N=2048
img=bpy.data.images.new("pos",N,N,float_buffer=True,alpha=True)
img.colorspace_settings.name='Non-Color'
mat=o.data.materials[0]; nt=mat.node_tree
geo=nt.nodes.new('ShaderNodeNewGeometry'); em=nt.nodes.new('ShaderNodeEmission')
outn=[n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'][0]
nt.links.new(geo.outputs['Position'],em.inputs['Color']); nt.links.new(em.outputs['Emission'],outn.inputs['Surface'])
tex=nt.nodes.new('ShaderNodeTexImage'); tex.image=img; nt.nodes.active=tex
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=1; sc.cycles.device='CPU'
sc.render.bake.margin=3; sc.render.bake.margin_type='EXTEND'
bpy.ops.object.bake(type='EMIT')
p=np.array(img.pixels[:],dtype=np.float32).reshape(N,N,4)[::-1]  # top row first, like the PNG
# mark baked texels: bake again with a constant 1 to find coverage
img2=bpy.data.images.new("cov",N,N,float_buffer=True,alpha=True); img2.colorspace_settings.name='Non-Color'
em.inputs['Color'].default_value=(1,1,1,1); nt.links.remove(em.inputs['Color'].links[0]); tex.image=img2
sc.render.bake.margin=0
bpy.ops.object.bake(type='EMIT')
cov=np.array(img2.pixels[:],dtype=np.float32).reshape(N,N,4)[::-1][...,0]
np.save(out+"/pos.npy",p[...,:3]); np.save(out+"/cov.npy",cov)
print("BAKED", p[...,:3].min(axis=(0,1)), p[...,:3].max(axis=(0,1)), (cov>0.5).mean())
