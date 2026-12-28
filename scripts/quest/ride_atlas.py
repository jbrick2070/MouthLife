"""Packs one city's finished ride models into a single picture and gives each a light far copy.

blender --background --factory-startup --disable-autoexec --python scripts/quest/ride_atlas.py -- \
    --src <dirs with <name>/out/<name>.glb> --out <work dir> --city toronto

The picture is 2048 square: one big tile (1024) for the hero, eleven middling
(512) and four small (256). Four-landmark cities use three big tiles and four middling ones. Its alpha is
the window light, stored as 0.5 + 0.5 x glow so no pixel is ever fully see-through (WebP would drop its
colour). Each model is written twice, <name>.glb and <name>_far.glb, its UVs already in its tile.
scripts/quest/convertRide.mjs turns the result into the shipped files. --only <name> writes that one model's
two copies, in its usual tile, and no picture. Tokyo's pagoda then gets its finial from pagoda_top.py.
"""
import argparse
import sys
from pathlib import Path

import bpy
import numpy as np

# name, window light ("warm", "cool", "both", "neon": any strong bright colour, "none"), far triangles.
# Each city lists its big-tile hero first, then up to eleven middling tiles, then up to four small ones.
SHARED = [("tooth_citizen", "none", 300), ("tooth_hero", "none", 300)]
CITIES = {
    "geyser_reef": (
        [("gr_crown", "warm", 1000), ("gr_lodge", "warm", 850), ("gr_skiff", "none", 620)],
        [("gr_vents", "none", 620), ("gold_star", "none", 200), *SHARED],
        [],
    ),
    "prism_vault": (
        [("pv_gate", "neon", 1000), ("pv_lens", "cool", 820), ("pv_ferry", "neon", 640)],
        [("pv_spire", "cool", 620), ("gold_star", "none", 200), *SHARED],
        [],
    ),
    "lantern_canals": (
        [("lc_college", "warm", 1250), ("lc_row", "warm", 880), ("lc_bridge", "warm", 1150)],
        [("lc_skipjack", "none", 780), ("gold_star", "none", 200), *SHARED],
        [],
    ),
    "toronto": (
        [("city_hall", "cool", 1400)],
        [("cn_tower", "warm", 1000), ("stadium", "warm", 900), ("bank_tower", "cool", 700), ("brick_tower", "warm", 800),
         ("glass_tower", "cool", 800), ("row_house", "warm", 800), ("streetcar", "warm", 500), ("maple_tree", "none", 500),
         ("toronto_watertower", "none", 700), *SHARED],
        [("sailboat", "none", 300), ("tooth_boat", "none", 400), ("maple_leaf", "none", 250), ("ac_balloon", "neon", 400)],
    ),
    "new_orleans": (
        [("no_cathedral", "warm", 1300)],
        [("no_townhouse", "warm", 1000), ("no_townhouse_teal", "warm", 1000), ("no_shotgun", "warm", 600),
         ("no_superdome", "none", 700), ("no_oak", "none", 600), ("no_bridge", "none", 1200), ("no_trumpet", "none", 500),
         ("neworleans_riverboat", "warm", 1000), *SHARED],
        [("tooth_boat", "none", 400), ("ac_balloon", "neon", 400)],
    ),
    "tokyo": (
        [("tk_tower", "warm", 2000)],
        [("tk_pagoda", "warm", 1000), ("tk_neon_a", "neon", 800), ("tk_neon_b", "neon", 700), ("tk_clock", "neon", 600),
         ("tk_cherry", "none", 600), ("tk_bullet", "cool", 400), ("ch_deco", "warm", 800), ("ch_clock", "none", 800),
         ("tokyo_vending", "neon", 500), *SHARED],
        [("tooth_boat", "none", 400), ("blossom", "none", 300), ("ac_balloon", "neon", 400)],
    ),
    "accra": (
        [("ac_gate", "none", 1000)],
        [("ac_lighthouse", "warm", 700), ("ac_memorial", "none", 600), ("ac_palm", "none", 500), ("ac_miswak", "none", 500),
         ("ac_red_rocks", "none", 500), ("ac_lodge", "warm", 900), ("ac_balloon", "neon", 500), ("accra_canoe", "none", 500), *SHARED],
        [("tooth_boat", "none", 400), ("gold_star", "none", 200)],
    ),
    "orbit_aurora": (
        [("au_skylab", "none", 1300)],
        [("au_module", "warm", 700), ("au_wing", "none", 600), ("au_cupola", "cool", 600), ("au_astronaut", "none", 800),
         ("aurora_satellite", "warm", 900), *SHARED],
        [("gold_star", "none", 200)],
    ),
}
# The Grand Ending: the best of all five cities round one lagoon.
CITIES["grand"] = (
    [("tk_tower", "warm", 1800)],
    [("cn_tower", "warm", 1000), ("no_cathedral", "warm", 1300), ("ac_gate", "none", 1000), ("au_skylab", "none", 1300),
     ("row_house", "warm", 800), ("no_townhouse", "warm", 900), ("tk_neon_b", "neon", 700), ("ac_lodge", "warm", 800),
     ("bank_tower", "cool", 700), *SHARED],
    [("tooth_boat", "none", 400), ("gold_star", "none", 200), ("ac_balloon", "neon", 400), ("ac_palm", "none", 450)],
)
# The playable mouth's teeth and gums: shape only, the game shades them (no picture ships).
CITIES["mouth"] = ([], [("tooth_incisor", "none", 200), ("tooth_canine", "none", 200), ("tooth_premolar", "none", 220), ("tooth_molar", "none", 290), ("gum_ridge", "none", 440)], [])
SIZE = 2048
# x, y (from the top), side
MIDDLE = [(1024, 0), (1536, 0), (1024, 512), (1536, 512)] + [(512 * i, y) for y in (1024, 1536) for i in range(4)]
BIG_TILES = [(0, 0, 1024)]
MIDDLE_TILES = [(x, y, 512) for x, y in MIDDLE[:11]]
SMALL_TILES = [(1536 + 256 * (i % 2), 1536 + 256 * (i // 2), 256) for i in range(4)]

parser = argparse.ArgumentParser()
parser.add_argument("--src", type=Path, required=True, nargs="+")
parser.add_argument("--out", type=Path, required=True)
parser.add_argument("--city", choices=sorted(CITIES), required=True)
parser.add_argument("--only")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
args.out.mkdir(parents=True, exist_ok=True)


def ramp(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


# Houses whose walls or trims are as warm and bright as a lit pane: they glowed whole, like lanterns. Each gets a
# limit of its own, on top of the shared ones (which stay as they are: the brick tower's windows need them).
PANES = {
    "no_shotgun": lambda glow, r, b: opened(glow * ramp(b, 0.46, 0.54)),  # yellow walls, cream panes
    "no_townhouse": lambda glow, r, b: glow * ramp(r - b, 0.15, 0.21),  # beige trims, amber panes
    "no_townhouse_teal": lambda glow, r, b: glow * ramp(r - b, 0.17, 0.23),  # cream trims, amber panes
}


def opened(glow):
    """Drops lines thinner than three pixels: where a yellow wall meets white trim the blend is cream too."""
    for pick in (np.min, np.max):
        pad = np.pad(glow, 1, mode="edge")
        glow = pick([pad[1 + y:pad.shape[0] - 1 + y, 1 + x:pad.shape[1] - 1 + x] for y in (-1, 0, 1) for x in (-1, 0, 1)], axis=0)
    return glow


def window_light(rgb, kind, name=""):
    """How much each pixel is a lit window, from its display colour."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    warm = ramp(r - b, 0.06, 0.16) * ramp(np.minimum(r, g), 0.45, 0.62) * ramp(0.28 - (r - g), 0.0, 0.10)
    cool = ramp(b - r, 0.05, 0.14) * ramp(b, 0.22, 0.42)
    top, low = rgb[..., :3].max(axis=-1), rgb[..., :3].min(axis=-1)
    neon = np.maximum(ramp(top - low, 0.32, 0.5) * ramp(top, 0.6, 0.8), warm)
    glow = {"neon": neon, "warm": warm, "cool": cool, "both": np.maximum(warm, cool), "none": warm * 0}[kind]
    return PANES[name](glow, r, b) if name in PANES else glow


def shrink(pixels, side):
    step = pixels.shape[0] // side
    if step <= 1:
        return pixels
    return pixels.reshape(side, step, side, step, 4).mean(axis=(1, 3))


atlas = np.zeros((SIZE, SIZE, 4), dtype=np.float32)
atlas[..., 3] = 0.5
swatch = None
big, middle, small = CITIES[args.city]
assert len(middle) <= len(MIDDLE_TILES) and len(small) <= len(SMALL_TILES)
if len(big) == 3:
    # The shared portal tooth must still occupy a full 512 tile for its painted crown.
    assert len(middle) == 4 and not small
    jobs = [*zip(big, [(0, 0, 1024), (1024, 0, 1024), (0, 1024, 1024)]),
            *zip(middle, [(x, y, 512) for y in (1024, 1536) for x in (1024, 1536)])]
else:
    assert len(big) <= 1
    jobs = [*zip(big, BIG_TILES), *zip(middle, MIDDLE_TILES), *zip(small, SMALL_TILES)]
for (name, kind, far), (tx, ty, side) in jobs:
    if args.only and name != args.only:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sources = (p for d in args.src for p in (d / name / "out" / f"{name}.glb", d / f"{name}.glb"))
    bpy.ops.import_scene.gltf(filepath=str(next(p for p in sources if p.exists())))
    obj = next(o for o in bpy.context.scene.objects if o.type == "MESH" and not o.name.startswith("Icosphere"))
    image = next(n.image for n in obj.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
    w, h = image.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(buf)
    tile = shrink(buf.reshape(h, w, 4), side)  # Blender's rows run from the bottom
    tile[..., 3] = 0.5 + 0.5 * window_light(tile, kind, name)
    bottom = SIZE - ty - side
    atlas[bottom:bottom + side, tx:tx + side] = tile

    uv = obj.data.uv_layers[0].data
    co = np.empty(len(uv) * 2, dtype=np.float32)
    uv.foreach_get("uv", co)
    co = np.clip(co.reshape(-1, 2), 0, 1) * side + np.array([tx, bottom])
    uv.foreach_set("uv", (co / SIZE).ravel().astype(np.float32))

    swatch = bpy.data.images.new("swatch", 4, 4)
    swatch.file_format = "PNG"
    swatch.pack()
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = swatch
    material.node_tree.links.new(node.outputs["Color"], material.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    obj.data.materials.clear()
    obj.data.materials.append(material)
    obj.parent = None
    bpy.context.view_layer.objects.active = obj
    for other in list(bpy.context.scene.objects):
        if other != obj:
            bpy.data.objects.remove(other)
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    def save(file_name):
        bpy.ops.export_scene.gltf(filepath=str(args.out / file_name), export_format="GLB", export_yup=True,
                                  export_animations=False, export_tangents=False, use_selection=True)
        obj.data.calc_loop_triangles()
        print(f"RIDE {file_name} {len(obj.data.loop_triangles)} triangles, window share {float((tile[..., 3] > 0.75).mean()):.3f}")

    save(f"{name}.glb")
    obj.data.calc_loop_triangles()
    # The file splits corners at every texture seam; joined again, the thinning keeps the surface closed.
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.data.calc_loop_triangles()
    thin = obj.modifiers.new("far", "DECIMATE")
    thin.ratio = min(1.0, far / len(obj.data.loop_triangles))
    thin.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="far")
    save(f"{name}_far.glb")

if args.only:
    sys.exit()
bpy.ops.wm.read_factory_settings(use_empty=True)
out = bpy.data.images.new("atlas", SIZE, SIZE, alpha=True)
out.alpha_mode = "CHANNEL_PACKED"
out.pixels.foreach_set(atlas.ravel())
out.file_format = "PNG"
out.filepath_raw = str(args.out / f"{args.city}_atlas.png")
out.save()
print("RIDE atlas saved")
