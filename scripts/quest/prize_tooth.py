"""Cuts Home's prize tooth, a lower first molar with five cusps, from its untouched original.

blender --background --factory-startup --disable-autoexec --python scripts/quest/prize_tooth.py -- \
    --input <raw tooth_prize model.glb> --out assets-src/vr/models/tooth_prize.glb
node scripts/quest/packHomeTooth.mjs

The original (Meshy, 1.2 million triangles) is kept offline; see docs/vr-assets.md. Two things are put right here:
it came out a quarter too thin from cheek to tongue, where a real one is almost as deep as it is wide, and its small
fifth cusp stood in the middle of the back edge instead of on the cheek's side of it. Its grooves are hair-thin
cracks at the bottom, finer than the cut can hold, so they are rounded out first. The cut keeps that smooth shape's
own normals.

The finished tooth is 1 tall and stands on y = 0 in glTF's axes: the cheek side faces +z with its three rounded
cusps, the small fifth one at +x (the back of the mouth); the two pointed ones on the tongue side are at -z.
"""
import argparse
import sys
from pathlib import Path

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

TRIANGLES = 2500
DEEP = 0.68
"""Cheek to tongue, with the height as 1."""
FIFTH = 0.07
"""How far the fifth cusp is moved toward the cheek."""
VOXEL = 0.005
ROUNDS = 12
"""The grooves are rounded out over about this many voxels."""

parser = argparse.ArgumentParser()
parser.add_argument("--input", type=Path, required=True)
parser.add_argument("--out", type=Path, required=True)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def original():
    """Its corners (z up, 1 tall, foot at 0, cheek to -y as Blender turns glTF), one to a place, and its triangles."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.input.expanduser().resolve()))
    ob = next(o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("Icosphere"))
    me = ob.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    m = np.array(ob.matrix_world)
    co = (m[:3, :3] @ co.reshape(-1, 3).T).T + m[:3, 3]
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", tri)
    _, first, inv = np.unique(np.round(co * 1e5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    co, tri = co[first], inv.reshape(-1)[tri].reshape(-1, 3)
    tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    lo, hi = co.min(0), co.max(0)
    co = (co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) / (hi[2] - lo[2])
    co[:, 1] *= DEEP / np.ptp(co[:, 1])
    # The back corner of the crown leans to the cheek; its neighbours and the cheek's own outline stay.
    x, cheek, z = co[:, 0], -co[:, 1], co[:, 2]
    co[:, 1] -= FIFTH * smooth(0.09, 0.24, x) * smooth(0.5, 0.82, z) * smooth(-0.24, -0.02, cheek) * (1 - smooth(0.03, 0.27, cheek))
    return co, tri


def corner_normals(co, tri):
    a, b, c = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]
    f = np.cross(b - a, c - a)
    n = np.zeros_like(co)
    for k in range(3):
        np.add.at(n, tri[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-20)


def object_of(co, tri):
    me = bpy.data.meshes.new("tooth_prize")
    me.from_pydata(co.tolist(), [], tri.tolist())
    ob = bpy.data.objects.new("tooth_prize", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    return ob


def change(ob, kind, **settings):
    mod = ob.modifiers.new("m", kind)
    for key, value in settings.items():
        setattr(mod, key, value)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def arrays(ob):
    me = ob.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", tri)
    return co.reshape(-1, 3), tri.reshape(-1, 3)


co, tri = original()
print(f"PRIZE original {len(tri)} triangles, {np.ptp(co, axis=0).round(3)}")
ob = object_of(co, tri)
change(ob, "REMESH", mode="VOXEL", voxel_size=VOXEL)
change(ob, "SMOOTH", factor=0.5, iterations=ROUNDS)
co, tri = arrays(ob)
lo, hi = co.min(0), co.max(0)
co = (co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) / (hi[2] - lo[2])
ob.data.vertices.foreach_set("co", co.reshape(-1))
normals = corner_normals(co, tri)
change(ob, "DECIMATE", ratio=TRIANGLES / len(tri), use_collapse_triangulate=True)
me = ob.data
tree = BVHTree.FromPolygons(co.tolist(), tri.tolist())
smooth_normals, far = [], []
for v in me.vertices:
    spot, _, face, off = tree.find_nearest(v.co)
    w = mathutils.interpolate.poly_3d_calc([mathutils.Vector(co[k]) for k in tri[face]], spot)
    smooth_normals.append(mathutils.Vector(sum(normals[k] * s for k, s in zip(tri[face], w))).normalized())
    far.append(off)
print(f"PRIZE {len(arrays(ob)[1])} triangles, no corner farther than {max(far):.4f} of the height from the smooth shape")
for p in me.polygons:
    p.use_smooth = True
me.normals_split_custom_set_from_vertices(smooth_normals)
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()), export_format="GLB", export_yup=True, use_selection=True,
                          export_materials="NONE", export_texcoords=False, export_animations=False, export_tangents=False)
