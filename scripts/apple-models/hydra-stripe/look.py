import bpy, sys, math, mathutils
out = sys.argv[sys.argv.index("--")+1]
src = sys.argv[sys.argv.index("--")+2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.usd_import(filepath=src)
import os
tex=sys.argv[sys.argv.index('--')+3] if len(sys.argv)>sys.argv.index('--')+3 else None
if tex:
    for im in bpy.data.images:
        if 'normal' not in im.name and im.source=='FILE': im.filepath=tex; im.reload()
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
lo=mathutils.Vector((1e9,)*3); hi=-lo
for o in meshes:
    for c in o.bound_box:
        w=o.matrix_world@mathutils.Vector(c); lo=mathutils.Vector(map(min,lo,w)); hi=mathutils.Vector(map(max,hi,w))
    print("MESH",o.name,len(o.data.polygons),[m.name for m in o.data.materials],[uv.name for uv in o.data.uv_layers])
print("BOUNDS",tuple(lo),tuple(hi))
sc=bpy.context.scene
sc.render.engine='BLENDER_WORKBENCH'
sc.display.shading.light='FLAT'; sc.display.shading.color_type='TEXTURE'
sc.render.resolution_x=900; sc.render.resolution_y=700
sc.world=bpy.data.worlds.new("w"); sc.world.color=(0.15,0.15,0.15)
c=(lo+hi)/2; size=max(hi-lo)
cam=bpy.data.objects.new("cam",bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=size*1.15
views={"top":((0.001,0,1),0),"side":((0,-1,0),0),"front":((-1,0,0),0),"back":((1,0,0),0),"angle":((-0.6,-0.8,0.9),0)}
for name,(d,_) in views.items():
    d=mathutils.Vector(d).normalized()
    cam.location=c+d*size*3
    cam.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=f"{out}/view-{name}.png"
    bpy.ops.render.render(write_still=True)
