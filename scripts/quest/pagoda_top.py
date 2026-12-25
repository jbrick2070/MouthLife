"""Gives Tokyo's pagoda a clean finial: stacked golden rings on a bowl, with a jewel on top.

The generated spire was a lump whose pale beige ride_atlas.py took for a lit window, so it glowed like
melting wax, and the thinning took it off the far copy altogether. This cuts it off the two packed copies and turns a new one of the same height, painted from
colours the city's picture already has, so the picture and every other model stay as they are:

  blender --background --factory-startup --disable-autoexec --python scripts/quest/ride_atlas.py -- \\
    --src <dirs> --out <work dir> --city tokyo --only tk_pagoda
  blender --background --factory-startup --disable-autoexec --python scripts/quest/pagoda_top.py -- <work dir>
  node scripts/quest/convertRide.mjs <work dir> tokyo --only tk_pagoda
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

work = Path(sys.argv[sys.argv.index("--") + 1])
CUT, TOP = 0.726, 0.9999  # where the top roof ends, and the model's height
# Flat spots of Tokyo's 2048 picture (x, y from its top left): the blossom's gold, the balloon basket's brown.
GOLD, BRASS = (1932, 1652), (1749, 1960)


def outline(foot, rings):
    """The finial from the roof up: (height, radius), each ring a sharp rim between two notches, low on the
    ring, so that from the street its golden top shows more than its underside."""
    out = [(0.690, foot), (0.738, 0.9 * foot), (0.741, 0.031), (0.755, 0.026), (0.763, 0.011), (0.774, 0.028), (0.779, 0.011)]
    step = 0.135 / rings
    for i in range(rings):
        t = i / max(1, rings - 1)
        out += [(0.779 + step * (i + 0.3), 0.0290 - 0.0070 * t), (0.779 + step * (i + 1), 0.0105 - 0.0025 * t)]
    return out + [(0.926, 0.0175), (0.953, 0.0050), (0.963, 0.0125), (0.978, 0.0050), (0.984, 0.0100), (TOP, 0.0)]


def finial(name, foot, around, rings):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(work / f"{name}.glb"))
    tower = next(o for o in bpy.context.scene.objects if o.type == "MESH" and not o.name.startswith("Icosphere"))
    for other in list(bpy.context.scene.objects):
        if other != tower:
            bpy.data.objects.remove(other)
    bpy.context.view_layer.objects.active = tower
    tower.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mesh = tower.data
    before = len(mesh.polygons)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > CUT], context="FACES")
    layer = bm.loops.layers.uv.active
    line = outline(foot, rings)
    for (z0, r0), (z1, r1) in zip(line, line[1:]):
        # What faces down is brown, the rest gold.
        slope = (r0 - r1) / math.hypot(z1 - z0, r0 - r1)
        x, y = GOLD if slope > -0.3 else BRASS
        turns = [2 * math.pi * (i + 0.5) / around for i in range(around)]
        lower = [bm.verts.new((r0 * math.cos(a), r0 * math.sin(a), z0)) for a in turns]
        upper = [bm.verts.new((r1 * math.cos(a), r1 * math.sin(a), z1)) for a in turns] if r1 > 0 else [bm.verts.new((0, 0, z1))]
        for i in range(around):
            j = (i + 1) % around
            for corners in ([lower[i], lower[j], upper[j]], [lower[i], upper[j], upper[i]]) if r1 > 0 else ([lower[i], lower[j], upper[0]],):
                face = bm.faces.new(corners)
                face.smooth = True
                for loop in face.loops:
                    loop[layer].uv = (x / 2048, 1 - y / 2048)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    bpy.ops.export_scene.gltf(filepath=str(work / f"{name}.glb"), export_format="GLB", export_yup=True,
                              export_animations=False, export_tangents=False, use_selection=True)
    print(f"PAGODA {name}: {before} triangles, now {len(mesh.polygons)}; height {max(v.co.z for v in mesh.vertices):.4f}")


finial("tk_pagoda", 0.044, 8, 6)
finial("tk_pagoda_far", 0.033, 6, 3)
