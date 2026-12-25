"""Cuts the playable mouth's teeth and gum ridge from their untouched originals, close and far copies.

blender --background --factory-startup --disable-autoexec --python scripts/quest/mouth_shapes.py -- \
    --src <dir with the raw mouth__<name>.glb files> --out <work dir>
node scripts/quest/convertRide.mjs <work dir> teeth src/quest/assets/mouth

The originals (Meshy, 1.2 to 1.6 million triangles each) are archived offline; see docs/vr-assets.md. Every cut
keeps its original's own smooth normals and carries a baked shade in its vertex colours: how much sky each corner
sees past its own cusps, its neighbours and the gum it stands in. A tooth's close and far copies fill one box
exactly, so the game can swap them in place.

The ridge is a repeating tile, one tooth long, measured from the original: its pits are filled and its rim rolls
up against each neck and climbs between two teeth. It runs EXTRA tiles past its five teeth at both ends, where
it lies exactly in the next ridge, so ridges join without a seam and the corners of the arch close.
"""
import argparse
import sys
from pathlib import Path

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

# How the shapes stand in the street (src/quest/stage/mouthModels.ts, ARCH): units.
RIDGE_LONG, PITCH, GUM_FOOT, TOOTH_FOOT, WIDE = 23.3, 0.188 * 23.3, -2.4, -0.85, 4.66
TALL = {"tooth_incisor": 5.6, "tooth_canine": 6.0, "tooth_premolar": 5.3, "tooth_molar": 4.9}
DEEP = {"tooth_incisor": 2.7, "tooth_canine": 3.3, "tooth_premolar": 3.6, "tooth_molar": 4.1}
GUM_DEEP, GUM_TALL = 6.2, 3.1
EXTRA = 0.7
# Triangles: close, far.
TEETH = {"tooth_incisor": (1300, 200), "tooth_canine": (1300, 200), "tooth_premolar": (1400, 220), "tooth_molar": (1600, 280)}
CROWNS = {"crown_molar": ("tooth_molar", 560, 200), "crown_premolar": ("tooth_premolar", 460, 180)}
GUM = (1500, 520)
# The part of a tooth never seen: under the gum, or under the street for a crown (a share of its height).
BURIED = {"tooth": 0.13, "crown": 0.17}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def original(src, name):
    """An original's corners (the longest side one unit, foot at 0, +z up), one corner a place, and its triangles."""
    fresh()
    bpy.ops.import_scene.gltf(filepath=str(src / f"mouth__{name}.glb"))
    ob = next(o for o in bpy.data.objects if o.type == "MESH")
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
    return (co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) / max(hi - lo), tri


def corner_normals(co, tri):
    a, b, c = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]
    f = np.cross(b - a, c - a)
    n = np.zeros_like(co)
    for k in range(3):
        np.add.at(n, tri[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-20)


def object_of(co, tri):
    me = bpy.data.meshes.new("cut")
    me.vertices.add(len(co))
    me.vertices.foreach_set("co", co.astype(np.float32).reshape(-1))
    me.loops.add(len(tri) * 3)
    me.loops.foreach_set("vertex_index", tri.reshape(-1).astype(np.int32))
    me.polygons.add(len(tri))
    me.polygons.foreach_set("loop_start", np.arange(0, len(tri) * 3, 3, dtype=np.int32))
    me.update(calc_edges=True)
    ob = bpy.data.objects.new("cut", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    return ob


def cut(co, tri, target, above=None):
    """Collapses a shape at its street size to `target` triangles; `above`: what stands under this height goes first."""
    fresh()
    ob = object_of(co, tri)
    if above is not None:
        import bmesh

        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, above), plane_no=(0, 0, 1), clear_inner=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.to_mesh(ob.data)
        bm.free()
    mod = ob.modifiers.new("d", "DECIMATE")
    mod.ratio = target / len(ob.data.polygons)
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="d")
    me = ob.data
    me.calc_loop_triangles()
    out = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", out)
    f = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", f)
    return out.reshape(-1, 3), f.reshape(-1, 3)


def tree_of(parts):
    co, tri, at = [], [], 0
    for c, t in parts:
        co.append(c)
        tri.append(t + at)
        at += len(c)
    return BVHTree.FromPolygons(np.concatenate(co).tolist(), np.concatenate(tri).tolist())


def dressed(co, tree, src_co, src_n, src_tri):
    """The original's smooth normal at each corner of a cut."""
    n = np.empty_like(co)
    for i, c in enumerate(co):
        p, _, f, _ = tree.find_nearest(mathutils.Vector(c))
        t = src_tri[f]
        w = mathutils.interpolate.poly_3d_calc([mathutils.Vector(src_co[k]) for k in t], p)
        v = sum(src_n[k] * w[j] for j, k in enumerate(t))
        n[i] = v / max(np.linalg.norm(v), 1e-9)
    return n


def sky_seen(co, n, tree, rays=128, reach=3.2):
    """How much open sky each corner sees within `reach` units (cosine weighted), 0..1."""
    rng = np.random.default_rng(1)
    u = rng.random((rays, 2))
    r, p = np.sqrt(u[:, 0]), 2 * np.pi * u[:, 1]
    local = np.stack([r * np.cos(p), r * np.sin(p), np.sqrt(1 - u[:, 0])], 1)
    out = np.empty(len(co))
    for i in range(len(co)):
        z = n[i]
        x = np.cross([0, 0, 1.0] if abs(z[2]) < 0.9 else [1.0, 0, 0], z)
        x /= np.linalg.norm(x)
        dirs = local @ np.stack([x, np.cross(z, x), z])
        start = mathutils.Vector(co[i] + z * 0.02)
        hit = 0.0
        for d in dirs:
            found = tree.ray_cast(start, mathutils.Vector(d), reach)
            if found[0] is not None:
                hit += 1 - (found[3] / reach) ** 2
        out[i] = 1 - hit / rays
    return out


def fitted(co, lo, hi):
    a, b = co.min(0), co.max(0)
    return (co - a) / (b - a) * (hi - lo) + lo


def save(out, name, co, n, tri, shade):
    """One GLB: +y up on export, normals and shade a corner, no picture."""
    fresh()
    ob = object_of(co, tri)
    me = ob.data
    me.polygons.foreach_set("use_smooth", np.ones(len(tri), dtype=bool))
    me.normals_split_custom_set_from_vertices([tuple(v) for v in n])
    colour = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    rgba = np.ones((len(co), 4), dtype=np.float32)
    rgba[:, :3] = np.clip(shade, 0, 1)[:, None]
    colour.data.foreach_set("color", rgba.reshape(-1))
    me.color_attributes.active_color = colour
    bpy.ops.export_scene.gltf(filepath=str(out / f"{name}.glb"), export_format="GLB", use_selection=True, export_normals=True, export_texcoords=False,
                              export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_yup=True)
    print(f"SHAPE {name}: {len(tri)} triangles, {len(co)} corners, box {co.min(0).round(3)} {co.max(0).round(3)}, shade {shade.min():.2f}..{shade.max():.2f}, mean {shade.mean():.2f}", flush=True)


def gum_tile(src, across=96, along=48):
    """One tooth's length of the ridge as rings of points (street units, foot at 0), alike at both ends."""
    co, tri = original(src, "gum_ridge")
    w = np.array([RIDGE_LONG, GUM_DEEP / (co[:, 1].max() * 2), GUM_TALL / co[:, 2].max()])
    tree = BVHTree.FromPolygons((co * w).tolist(), tri.tolist())
    half = np.linspace(0, PITCH / 2, along // 2 + 1)
    turn = np.linspace(np.radians(-6), np.radians(186), across)
    middle = 0.35
    ring = np.empty((len(half), across, 2))
    for i, u in enumerate(half):
        between = u / (PITCH / 2)
        crest = 2.95 + 0.62 * smooth(0.5, 1.0, between)
        neck = 1.78 - 0.45 * smooth(0.45, 1.0, between)
        for j, a in enumerate(turn):
            d = np.array([np.cos(a), np.sin(a)])
            # The original's side, the mean of the middle tooth's four quarters.
            far = []
            for sx in (u, -u):
                for sy in (1, -1):
                    end = mathutils.Vector((sx, sy * d[0] * 6, middle + d[1] * 6))
                    aim = mathutils.Vector((0, -sy * d[0], -d[1]))
                    hit = tree.ray_cast(end, aim)
                    far.append(6 - hit[3] if hit[0] is not None else 0)
            raw = float(np.mean(far))
            # The filled top: full height as far out as a neck reaches, then a round shoulder.
            r = np.linspace(0, 5, 600)
            y, z = np.abs(d[0]) * r, middle + d[1] * r
            top = crest - np.clip((y - neck) / 0.8, 0, None) ** 2
            under = r[(z < top) & (y < neck + 1.7)]
            fill = float(under.max()) if len(under) else 0
            k = 0.5
            h = np.clip(0.5 + 0.5 * (fill - raw) / k, 0, 1)
            best = raw * (1 - h) + fill * h + k * h * (1 - h)
            ring[i, j] = d * best + [0, middle]
    # Mirrored to a whole tile, then eased so no crease is left (it repeats, so the ends stay alike).
    tile = np.concatenate([ring[::-1], ring[1:]])[:-1]
    for _ in range(10):
        tile = (np.roll(tile, 1, 0) + np.roll(tile, -1, 0) + 2 * tile) / 4
        mid = (tile[:, :-2] + tile[:, 2:] + 2 * tile[:, 1:-1]) / 4
        tile[:, 1:-1] = mid
    return tile


def gum(src):
    """The whole ridge from its tile: corners, triangles, normals (street units; the middle tooth at x = 0)."""
    tile = gum_tile(src)
    rows, across = tile.shape[:2]
    step = PITCH / rows
    first, last = -int(round((2.5 + EXTRA) * rows)), int(round((2.5 + EXTRA) * rows))
    ids = np.arange(first, last + 1)
    pts = np.empty((len(ids), across, 3))
    pts[:, :, 0] = (ids * step)[:, None]
    # Row 0 of the tile is half way between two teeth.
    pts[:, :, 1:] = tile[(ids + rows // 2) % rows]
    du = np.empty_like(pts)
    wide = np.concatenate([pts[1:2] - [2 * step, 0, 0], pts, pts[-2:-1] + [2 * step, 0, 0]])
    wide[0, :, 1:] = tile[(ids[0] - 1 + rows // 2) % rows]
    wide[-1, :, 1:] = tile[(ids[-1] + 1 + rows // 2) % rows]
    du = wide[2:] - wide[:-2]
    dv = np.gradient(pts, axis=1)
    n = np.cross(du, dv)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    a = np.arange(len(ids) * across).reshape(len(ids), across)
    q = np.stack([a[:-1, :-1], a[1:, :-1], a[1:, 1:], a[:-1, 1:]], -1).reshape(-1, 4)
    tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    co, n = pts.reshape(-1, 3), n.reshape(-1, 3)
    # Outward: the top's normals look up.
    if n[np.argmax(co[:, 2])][2] < 0:
        n = -n
    face = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]])
    if (face * n[tri[:, 0]]).sum() < 0:
        tri = tri[:, [0, 2, 1]]
    return co, tri, n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--gum-only", action="store_true")
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
    a.out.mkdir(parents=True, exist_ok=True)

    g_co, g_tri, g_n = gum(a.src)
    g_tree = BVHTree.FromPolygons(g_co.tolist(), g_tri.tolist())
    # The gum line on a tooth's face, over the ridge's foot.
    line = max(p[2] for p in g_co if abs(p[0]) < 0.1 and abs(abs(p[1]) - 1.75) < 0.15)
    for kind, target in zip(("", "_far"), GUM):
        co, tri = cut(g_co, g_tri, target)
        co = fitted(co, g_co.min(0), g_co.max(0))
        n = dressed(co, g_tree, g_co, g_n, g_tri)
        # The flanks turn away from the sky; the game's own shader darkens the gum round each neck.
        shade = 0.30 + 0.70 * smooth(-0.1, 0.95, n[:, 2])
        scale = np.array([RIDGE_LONG, GUM_DEEP / 0.39, GUM_TALL / 0.256])
        save(a.out, f"gum_ridge{kind}", co / scale, n * scale / np.linalg.norm(n * scale, axis=1, keepdims=True), tri, shade)

    for name in () if a.gum_only else TEETH:
        o_co, o_tri = original(a.src, name)
        size = o_co.max(0) - o_co.min(0)
        world = np.array([WIDE / size[0], DEEP[name] / size[1], TALL[name] / size[2]])
        s_co = o_co * world
        s_n = corner_normals(s_co, o_tri)
        tree = BVHTree.FromPolygons(s_co.tolist(), o_tri.tolist())
        jobs = [(name, TEETH[name], BURIED["tooth"])] + [(k, v[1:], BURIED["crown"]) for k, v in CROWNS.items() if v[0] == name]
        for shape, targets, buried in jobs:
            low = buried * TALL[name]
            lo, hi = s_co.min(0), s_co.max(0)
            lo = np.array([lo[0], lo[1], low])
            for kind, target in zip(("", "_far"), targets):
                co, tri = cut(s_co, o_tri, target, low)
                co = fitted(co, lo, hi)
                n = dressed(co, tree, s_co, s_n, o_tri)
                parts = [(co, tri)] + [(co + [dx, 0, 0], tri) for dx in (-WIDE * 0.94, WIDE * 0.94)]
                seen = sky_seen(co, n, tree_of(parts))
                if shape == name:
                    over = co[:, 2] + TOOTH_FOOT - (GUM_FOOT + line)
                    seen *= 0.30 + 0.70 * smooth(-0.3, 1.5, over)
                save(a.out, shape + kind, co / world, n * world / np.linalg.norm(n * world, axis=1, keepdims=True), tri, seen)
    print(f"SHAPE the gum line stands {line:.2f} over the ridge's foot; the ridge's box is {np.ptp(g_co, axis=0).round(3)} units", flush=True)


main()
