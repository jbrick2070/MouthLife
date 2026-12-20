"""Decimate a raw Meshy GLB and bake 512x512 colour + tangent-space normal maps for Quest VR (G4).

Usage:
  blender --background --factory-startup --disable-autoexec --python scripts/quest/bakeNormals.py -- \
    --input /tmp/g4-bake/germ_raw.glb --out /tmp/g4-bake --name vr_germ_light \
    --tris 900 --size 512 --min -0.55 -0.55 -0.258 --max 0.55 0.55 0.258
"""
import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

parser = argparse.ArgumentParser()
parser.add_argument("--input", type=Path, required=True)
parser.add_argument("--out", type=Path, required=True)
parser.add_argument("--name", required=True)
parser.add_argument("--tris", type=int, required=True)
parser.add_argument("--size", type=int, default=512)
parser.add_argument("--min", type=float, nargs=3, required=True, metavar=("X", "Y", "Z"))
parser.add_argument("--max", type=float, nargs=3, required=True, metavar=("X", "Y", "Z"))
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
args.out.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def only(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_mod(obj, kind, **settings):
    only(obj)
    mod = obj.modifiers.new(kind, kind)
    for k, v in settings.items():
        setattr(mod, k, v)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def tri_count(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


# Import high-res raw GLB and join meshes.
bpy.ops.import_scene.gltf(filepath=str(args.input.expanduser().resolve()))
meshes = [o for o in scene.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]
bpy.context.view_layer.update()
for o in meshes:
    world = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = world
only(meshes[0])
for o in meshes:
    o.select_set(True)
if len(meshes) > 1:
    bpy.ops.object.join()
high = bpy.context.view_layer.objects.active
for o in list(scene.objects):
    if o != high:
        bpy.data.objects.remove(o)
high.data.transform(high.matrix_world)
high.matrix_world = Matrix.Identity(4)

# Fit high-res mesh to exact target glTF bounds (glTF (x,y,z) <-> Blender (x,-z,y)).
gx0, gy0, gz0 = args.min
gx1, gy1, gz1 = args.max
b_target_min = Vector((gx0, -gz1, gy0))
b_target_max = Vector((gx1, -gz0, gy1))
b_target_size = b_target_max - b_target_min
b_target_center = (b_target_min + b_target_max) * 0.5

pts = [v.co for v in high.data.vertices]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
cur_size = hi - lo
cur_center = (lo + hi) * 0.5
scale = min(
    b_target_size.x / max(1e-5, cur_size.x),
    b_target_size.y / max(1e-5, cur_size.y),
    b_target_size.z / max(1e-5, cur_size.z),
)
# Scale uniformly around center, then align bottom to target bottom.
mat = (
    Matrix.Translation((b_target_center.x, b_target_center.y, b_target_min.z))
    @ Matrix.Scale(scale, 4)
    @ Matrix.Translation((-cur_center.x, -cur_center.y, -lo.z))
)
high.data.transform(mat)
high.data.update()
extent = max(b_target_size.x, b_target_size.y, b_target_size.z)

# Clone & decimate to target triangle count.
low = high.copy()
low.data = high.data.copy()
low.name = args.name
scene.collection.objects.link(low)
only(low)
bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=max(1e-5, extent * 2e-4))
bpy.ops.object.mode_set(mode="OBJECT")

cur_tris = tri_count(low)
if cur_tris > 120_000:
    apply_mod(low, "DECIMATE", ratio=120_000 / cur_tris)
    cur_tris = tri_count(low)
if cur_tris > args.tris:
    apply_mod(low, "DECIMATE", ratio=min(1.0, args.tris / cur_tris), use_collapse_triangulate=True)

only(low)
bpy.ops.object.shade_smooth()
while low.data.uv_layers:
    low.data.uv_layers.remove(low.data.uv_layers[0])
low.data.uv_layers.new(name="UVMap")
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
bpy.ops.object.mode_set(mode="OBJECT")

# Route high-res base colour to emission so metallic/dark parts bake flat.
for mat_h in high.data.materials:
    if not mat_h or not mat_h.use_nodes:
        continue
    tree = mat_h.node_tree
    shader = next((n for n in tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    output = next((n for n in tree.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if shader and output and shader.inputs["Base Color"].links:
        src = shader.inputs["Base Color"].links[0].from_socket
        emit = tree.nodes.new("ShaderNodeEmission")
        tree.links.new(src, emit.inputs["Color"])
        tree.links.new(emit.outputs["Emission"], output.inputs["Surface"])

# Prepare target material & bake images.
color_img = bpy.data.images.new(f"{args.name}_color", args.size, args.size, alpha=False)
normal_img = bpy.data.images.new(f"{args.name}_normal", args.size, args.size, alpha=False)
normal_img.colorspace_settings.name = "Non-Color"

bake_mat = bpy.data.materials.new(args.name)
bake_mat.use_nodes = True
btree = bake_mat.node_tree
bsdf = btree.nodes.get("Principled BSDF")
tex_node = btree.nodes.new("ShaderNodeTexImage")
low.data.materials.clear()
low.data.materials.append(bake_mat)

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 4
scene.render.bake.use_selected_to_active = True
scene.render.bake.cage_extrusion = extent * 0.03
scene.render.bake.max_ray_distance = extent * 0.08
scene.render.bake.margin = 6

# Bake albedo via EMIT.
tex_node.image = color_img
btree.nodes.active = tex_node
only(low)
high.select_set(True)
bpy.ops.object.bake(type="EMIT")
color_img.filepath_raw = str((args.out / f"{args.name}.png").resolve())
color_img.file_format = "PNG"
color_img.save()

# Bake tangent-space normal map.
tex_node.image = normal_img
btree.nodes.active = tex_node
scene.render.bake.normal_space = "TANGENT"
only(low)
high.select_set(True)
bpy.ops.object.bake(type="NORMAL")
normal_img.filepath_raw = str((args.out / f"{args.name}_normal.png").resolve())
normal_img.file_format = "PNG"
normal_img.save()

# Wire colour image for glTF export.
tex_node.image = color_img
color_img.pack()
if bsdf:
    btree.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.55

bpy.data.objects.remove(high)
low.name = args.name
only(low)
glb_out = (args.out / f"{args.name}.glb").resolve()
bpy.ops.export_scene.gltf(
    filepath=str(glb_out),
    export_format="GLB",
    export_yup=True,
    export_animations=False,
    export_tangents=False,
    use_selection=True,
)
print(f"BAKED {args.name}: tris={tri_count(low)} extent={extent:.3f} glb={glb_out}")
