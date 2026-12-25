"""Finish the saliva spring for Quest VR: a raw Meshy model plus parts built here.

The raw model gives the shape and the colours; this script cuts away what never shows, adds the parts that
must be exact (the water), brings it down to its triangle count and bakes the raw surface into one picture:
its colour, darkened in the creases, and its fine relief as a normal map.

  blender --background --factory-startup --disable-autoexec --python scripts/quest/monuments.py -- \
    spring --input <raw vr_spring.glb> --out <dir>

Writes vr_spring.glb (the basin) and vr_spring_water.glb with one shared colour picture (in the basin's GLB)
and vr_spring_normal.png. Then scripts/quest/convertProps.mjs packs them (docs/vr-assets.md).
"""
import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

parser = argparse.ArgumentParser()
parser.add_argument("what", choices=["spring"])
parser.add_argument("--input", type=Path, required=True)
parser.add_argument("--out", type=Path, required=True)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
args.out.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("world")
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"


def only(*objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def triangles(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def join(objects, name):
    only(*objects)
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    return o


def copy(o, name):
    c = o.copy()
    c.data = o.data.copy()
    c.name = name
    scene.collection.objects.link(c)
    return c


def load_raw(scale, shift):
    """The raw model, x across, z up, facing -y, scaled and moved into the app's own units."""
    bpy.ops.import_scene.gltf(filepath=str(args.input.expanduser().resolve()))
    parts = [o for o in scene.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]
    bpy.context.view_layer.update()
    for o in parts:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
        o.data.transform(Matrix.Translation(shift) @ Matrix.Diagonal((*scale, 1)) @ world)
    raw = join(parts, "raw")
    for o in list(scene.objects):
        if o != raw:
            bpy.data.objects.remove(o)
    return raw


def cut(o, gone):
    """Removes the faces whose middle `gone(x, y, z)` (arrays) picks."""
    mesh = o.data
    n = len(mesh.polygons)
    middle = np.empty(n * 3, np.float32)
    mesh.polygons.foreach_get("center", middle)
    middle = middle.reshape(-1, 3)
    pick = gone(middle[:, 0], middle[:, 1], middle[:, 2])
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(pick)[0]], context="FACES")
    bm.to_mesh(mesh)
    bm.free()


def lighter(o, name, count):
    """A copy with at most `count` triangles."""
    c = copy(o, name)
    only(c)
    if c.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=2e-4)
    bpy.ops.object.mode_set(mode="OBJECT")
    for goal in (120_000, count):
        now = triangles(c)
        if now > goal:
            m = c.modifiers.new("less", "DECIMATE")
            m.ratio = goal / now
            m.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=m.name)
    return c


def flat_material(name, colour=None):
    """A material that bakes as its colour alone: one sRGB colour, or the mesh's "Col" attribute."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    glow = tree.nodes.new("ShaderNodeEmission")
    if colour is None:
        attribute = tree.nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Col"
        tree.links.new(attribute.outputs["Color"], glow.inputs["Color"])
    else:
        glow.inputs["Color"].default_value = (*linear(colour), 1)
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    tree.links.new(glow.outputs["Emission"], out.inputs["Surface"])
    return m


def raw_as_flat(o):
    """The raw model's picture as emission, so its metal parts do not bake black."""
    for m in o.data.materials:
        tree = m.node_tree
        shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
        glow = tree.nodes.new("ShaderNodeEmission")
        tree.links.new(shader.inputs["Base Color"].links[0].from_socket, glow.inputs["Color"])
        tree.links.new(glow.outputs["Emission"], out.inputs["Surface"])


def linear(rgb):
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in rgb)


def mesh_from(name, verts, faces, colours=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    if colours is not None:
        layer = mesh.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", np.asarray([(*linear(c), 1) for c in colours], np.float32).ravel())
    o = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(o)
    return o


def smooth(o, angle=180):
    only(o)
    bpy.ops.object.shade_smooth()
    if angle < 180:
        o.data.set_sharp_from_angle(angle=math.radians(angle))


def pixels(image):
    a = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(a)
    return a.reshape(-1, 4)


def bake(low, high, size, reach, shade):
    """Bakes `high` onto `low`: returns the colour picture (darkened in the creases) and the normal map."""
    target = bpy.data.materials.new("target")
    target.use_nodes = True
    node = target.node_tree.nodes.new("ShaderNodeTexImage")
    target.node_tree.nodes.active = node
    kept = [p.material_index for p in low.data.polygons]
    low.data.materials.clear()
    low.data.materials.append(target)
    for p in low.data.polygons:
        p.material_index = 0
    b = scene.render.bake
    b.use_selected_to_active = True
    b.cage_extrusion = reach
    b.max_ray_distance = reach * 2.5
    b.margin = 6
    b.normal_space = "TANGENT"
    scene.world.light_settings.distance = reach * 9
    images = {}
    for kind, samples in (("EMIT", 4), ("AO", 48), ("NORMAL", 4)):
        image = bpy.data.images.new(f"{low.name}-{kind}", size, size, alpha=False, float_buffer=kind != "EMIT")
        if kind != "EMIT":
            image.colorspace_settings.name = "Non-Color"
        node.image = image
        scene.cycles.samples = samples
        only(low, high)
        bpy.ops.object.bake(type=kind)
        images[kind] = image
    colour = pixels(images["EMIT"])
    crease = pixels(images["AO"])[:, :1]
    colour[:, :3] = shade(colour[:, :3], np.clip(crease, 0, 1))
    images["EMIT"].pixels.foreach_set(np.clip(colour, 0, 1).ravel())
    images["EMIT"].update()
    for p, i in zip(low.data.polygons, kept):
        p.material_index = i
    return images["EMIT"], images["NORMAL"]


def save_png(image, path):
    plain = bpy.data.images.new(path.stem, *image.size, alpha=False)
    plain.colorspace_settings.name = image.colorspace_settings.name
    plain.pixels.foreach_set(pixels(image).ravel())
    plain.filepath_raw = str(path.resolve())
    plain.file_format = "PNG"
    plain.save()
    return plain


def paint_material(name, image):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF")
    node = m.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    m.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.5
    return m


def export(o, name):
    o.name = name
    only(o)
    bpy.ops.export_scene.gltf(filepath=str((args.out / f"{name}.glb").resolve()), export_format="GLB", export_yup=True,
                              export_animations=False, export_tangents=False, use_selection=True, export_vertex_color="NONE")
    box = [min(v.co[k] for v in o.data.vertices) for k in range(3)] + [max(v.co[k] for v in o.data.vertices) for k in range(3)]
    print(f"MADE {name}: {triangles(o)} triangles, x {box[0]:.3f}..{box[3]:.3f}, height {box[2]:.3f}..{box[5]:.3f}, z {-box[4]:.3f}..{-box[1]:.3f}")


def part_of(o, index, name):
    """The faces of one material slot as an object of their own."""
    c = copy(o, name)
    bm = bmesh.new()
    bm.from_mesh(c.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != index], context="FACES")
    bm.to_mesh(c.data)
    bm.free()
    return c


def spring():
    """A basin like a worn crown, sunk in the street to its widest part, and the water that turns in it."""
    size = 1.026  # the raw basin's radius, 0.955, to 0.98: the plain ring's outer edge was 0.99
    top = 0.35  # the rim over the street
    raw = load_raw((size, size, size), (0, 0, top - 0.325 * size))
    raw_as_flat(raw)
    radius, level = 0.83, 0.255
    # Gone: the bowl's floor, always under the water, and the foot's underside.
    cut(raw, lambda x, y, z: ((np.hypot(x, y) < 0.74) & (z > -0.1) & (z < level - 0.05)) | ((np.hypot(x, y) < 0.66) & (z < -0.2)))

    rng = random.Random(7)
    bubbles = [(rng.uniform(0.42, 0.68), 2 * math.pi * (k + rng.uniform(0, 0.6)) / 6, rng.uniform(0.032, 0.06)) for k in range(6)]
    bubbles += [(0.13, 0.4, 0.062), (0.15, 2.3, 0.05), (0.12, 4.4, 0.055)]
    ease = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, (v - a) / (b - a))))
    mix = lambda a, b, t: tuple(p + (q - p) * t for p, q in zip(a, b))
    deep, middle, crest, foam = (0.06, 0.58, 0.68), (0.20, 0.80, 0.84), (0.68, 0.95, 0.93), (0.80, 0.94, 0.91)

    def height(r):
        """The water welling up in the middle, over the rim, and the low dome round it."""
        u = r / radius
        return level + 0.022 * (1 - u * u) + 0.27 * (1 - ease(0.03, 0.30, r)) + 0.014 * math.exp(-(((r - 0.37) / 0.05) ** 2))

    def water(turns, rings):
        """The water's surface: the well in the middle, three arms wound round it, froth along the wall."""
        verts, colours, faces = [], [], []
        for i, r in enumerate(rings):
            for k in range(turns if i else 1):
                a = 2 * math.pi * k / turns
                u = r / radius
                arm = (0.5 + 0.5 * math.cos(3 * a + 8.5 * u)) ** 2.2
                live = ease(0.34, 0.5, u) * (1 - ease(0.86, 1.0, u))
                c = mix(mix(deep, middle, 0.25 + 0.75 * arm), crest, 0.85 * ease(0.62, 0.98, arm) * live)
                fall = 1 - ease(0.20, 0.32, r)
                c = mix(c, mix(middle, crest, 0.25 + 0.6 * (0.5 + 0.5 * math.cos(9 * a + 5 * r)) + 0.3 * (1 - r / 0.2)), fall)
                c = mix(c, foam, 0.75 * math.exp(-(((r - 0.33 - 0.012 * math.sin(7 * a)) / 0.035) ** 2)))
                edge = ease(0.86, 0.95, u + 0.018 * math.sin(11 * a) + 0.012 * math.sin(23 * a + 1))
                verts.append((r * math.cos(a), r * math.sin(a), height(r) + 0.026 * arm * live))
                colours.append(mix(c, foam, 0.8 * edge))
        at = lambda i, k: 0 if i == 0 else 1 + (i - 1) * turns + k % turns
        for i in range(len(rings) - 1):
            for k in range(turns):
                if i == 0:
                    faces.append((0, at(1, k), at(1, k + 1)))
                else:
                    faces.append((at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)))
        return verts, faces, colours

    def bubble(turns, rows):
        verts, colours, faces = [], [], []
        for r, a, size in bubbles:
            base = len(verts)
            z = height(r) + 0.004
            for j in range(rows + 1):
                up = math.pi / 2 * j / rows
                for k in range(turns if j < rows else 1):
                    b = 2 * math.pi * k / turns
                    verts.append((r * math.cos(a) + size * math.cos(up) * math.cos(b), r * math.sin(a) + size * math.cos(up) * math.sin(b), z + 0.85 * size * math.sin(up)))
                    colours.append(mix(middle, foam, 0.25 + 0.75 * math.sin(up) ** 1.5))
            for j in range(rows):
                for k in range(turns):
                    p, q = base + j * turns + k, base + j * turns + (k + 1) % turns
                    if j == rows - 1:
                        faces.append((p, q, base + rows * turns))
                    else:
                        faces.append((p, q, q + turns, p + turns))
        return verts, faces, colours

    fine = [radius * i / 90 for i in range(91)]
    high_water = join([mesh_from("w", *water(180, fine)), mesh_from("b", *bubble(32, 10))], "high-water")
    high_water.data.materials.append(flat_material("water"))
    smooth(high_water)
    basin = lighter(raw, "basin", 1060)
    low_water = join([mesh_from("lw", *water(18, [0, 0.07, 0.13, 0.19, 0.25, 0.32, 0.40, 0.52, 0.67, radius])), mesh_from("lb", *bubble(6, 2))], "low-water")
    smooth(basin)
    smooth(low_water, 60)
    while low_water.data.color_attributes:
        low_water.data.color_attributes.remove(low_water.data.color_attributes[0])
    basin.data.materials.clear()
    basin.data.materials.append(bpy.data.materials.new("basin"))
    low_water.data.materials.append(bpy.data.materials.new("low-water"))
    low = join([basin, low_water], "vr_spring")
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    low.data.uv_layers.new(name="UVMap")
    only(low)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.quads_convert_to_tris()
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.015)
    bpy.ops.object.mode_set(mode="OBJECT")
    high = join([raw, high_water], "high")

    def shade(colour, crease):
        """Ivory held under white, gold warm, both darker in the folds; the water keeps its own colours."""
        wet = (colour[:, 2:3] > colour[:, 0:1] * 1.15).astype(np.float32)
        spread = colour.max(1, keepdims=True) - colour.min(1, keepdims=True)
        gold = np.clip((spread - 0.42) / 0.12, 0, 1) * (1 - wet)
        ivory = np.array([[0.93, 0.90, 0.84]], np.float32)
        # The model's own yellow smudges go: an enamel bowl in this game is clean.
        enamel = np.clip(ivory * (0.45 + 0.55 * colour.max(1, keepdims=True) / 0.88), 0, 0.91)
        metal = np.clip(colour * np.array([[1.04, 0.98, 0.66]], np.float32), 0, 0.92)
        dry = enamel * (1 - gold) + metal * gold
        dark = 0.58 + 0.42 * crease ** 1.2
        return dry * (1 - wet) * dark * np.array([[1.0, 1.0, 1.0]], np.float32) + colour * wet * (0.78 + 0.22 * crease)

    colour, normal = bake(low, high, 512, 0.022, shade)
    bpy.data.objects.remove(high)
    # The foot goes down far enough to stand in the street on its steepest slope.
    for v in low.data.vertices:
        if v.co.z < -0.27:
            v.co.z = -0.8
    picture = save_png(colour, args.out / "vr_spring.png")
    save_png(normal, args.out / "vr_spring_normal.png")
    for index, name in ((0, "vr_spring"), (1, "vr_spring_water")):
        piece = part_of(low, index, f"{name}-piece")
        piece.data.materials.clear()
        piece.data.materials.append(paint_material(name, picture))
        if index:  # the water's own zero is its level, so the app can flatten it there
            piece.data.transform(Matrix.Translation((0, 0, -level)))
        export(piece, name)


{"spring": spring}[args.what]()
