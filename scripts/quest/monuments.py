"""Finish the street's monuments for Quest VR: a raw Meshy model plus parts built here.

The raw model gives the shape and the colours; this script cuts away what never shows, adds the parts that
must be exact (the spring's water, the gate's star socket and ribbon), brings it down to its triangle count
and bakes the raw surface into one picture: its colour, darkened in the creases.

  blender --background --factory-startup --disable-autoexec --python scripts/quest/monuments.py -- \
    spring --input <raw vr_spring.glb> --out <dir>
    gate --input <raw vr_gate.glb> --out <dir>

spring writes vr_spring.glb (the basin) and vr_spring_water.glb with one shared colour picture (in the
basin's GLB) and vr_spring_normal.png; gate writes district_gate.glb, its ribbon marked by red vertex
colours. Then scripts/quest/convertProps.mjs packs them (docs/vr-assets.md).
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
parser.add_argument("what", choices=["spring", "gate"])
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


def bake(pairs, size, reach, depth, shade, space="TANGENT"):
    """Bakes each (low, high) pair onto one picture: returns the colour, made by `shade` from the raw colour,
    the creases and the normals, and the normal map."""
    target = bpy.data.materials.new("target")
    target.use_nodes = True
    node = target.node_tree.nodes.new("ShaderNodeTexImage")
    target.node_tree.nodes.active = node
    kept = []
    for low, _ in pairs:
        kept.append(([p.material_index for p in low.data.polygons], list(low.data.materials)))
        low.data.materials.clear()
        low.data.materials.append(target)
        for p in low.data.polygons:
            p.material_index = 0
    b = scene.render.bake
    b.use_selected_to_active = True
    b.cage_extrusion = reach
    b.max_ray_distance = depth
    b.margin = 6
    b.normal_space = space
    scene.world.light_settings.distance = reach * 9
    images = {}
    for kind, samples in (("EMIT", 4), ("AO", 48), ("NORMAL", 4)):
        image = bpy.data.images.new(f"bake-{kind}", size, size, alpha=False, float_buffer=kind != "EMIT")
        if kind != "EMIT":
            image.colorspace_settings.name = "Non-Color"
        node.image = image
        scene.cycles.samples = samples
        for i, (low, high) in enumerate(pairs):
            b.use_clear = i == 0
            only(low, high)
            bpy.ops.object.bake(type=kind)
        images[kind] = image
    colour = pixels(images["EMIT"])
    crease = pixels(images["AO"])[:, :1]
    colour[:, :3] = shade(colour[:, :3], np.clip(crease, 0, 1), pixels(images["NORMAL"])[:, :3] * 2 - 1)
    images["EMIT"].pixels.foreach_set(np.clip(colour, 0, 1).ravel())
    images["EMIT"].update()
    for (low, _), (faces, materials) in zip(pairs, kept):
        low.data.materials.clear()
        for m in materials:
            low.data.materials.append(m)
        for p, i in zip(low.data.polygons, faces):
            p.material_index = i
    return images["EMIT"], images["NORMAL"]


def fill_gaps(image, seen):
    """Carries the colours on into the empty places between the parts, so no edge blurs into grey from afar."""
    size = image.size[0]
    colour = pixels(image).reshape(size, size, 4)
    known = seen.reshape(size, size, 1).astype(np.float32)
    levels = [(colour[..., :3] * known, known)]
    while levels[-1][1].shape[0] > 1:
        c, k = (a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).sum((1, 3)) for a in levels[-1])
        levels.append((c / np.maximum(k, 1), np.minimum(k, 1)))
    whole = levels[-1][0]
    for c, k in reversed(levels[:-1]):
        whole = whole.repeat(2, 0).repeat(2, 1)
        whole = np.where(k > 0, c / np.maximum(k, 1e-6), whole)
    colour[..., :3] = np.where(known > 0, colour[..., :3], whole)
    image.pixels.foreach_set(colour.ravel())
    image.update()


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


def export(o, name, colours="NONE"):
    o.name = name
    only(o)
    bpy.ops.export_scene.gltf(filepath=str((args.out / f"{name}.glb").resolve()), export_format="GLB", export_yup=True,
                              export_animations=False, export_tangents=False, use_selection=True, export_vertex_color=colours)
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

    def shade(colour, crease, _normal):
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

    colour, normal = bake([(low, high)], 512, 0.022, 0.055, shade)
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


def ramp(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def simpler(line, off):
    """The corners of a polyline that keep it within `off` of the whole (Douglas-Peucker)."""
    if len(line) < 3:
        return line
    a, b = np.array(line[0]), np.array(line[-1])
    way = (b - a) / max(1e-9, np.linalg.norm(b - a))
    away = [abs(way[0] * (q[1] - a[1]) - way[1] * (q[0] - a[0])) for q in line]
    k = int(np.argmax(away))
    return [line[0], line[-1]] if away[k] <= off else simpler(line[: k + 1], off)[:-1] + simpler(line[k:], off)


def sheet(name, wide, tall, shape, where, out):
    """A grid of `wide` x `tall` cells: shape(i, j) is a corner's place, where(i, j) its place on the picture.

    out(x, y, z) is the way its outside looks: the faces are turned to it, so none is culled in the game and
    the bake's rays start outside.
    """
    verts, uvs, faces = [], [], []
    for i in range(wide + 1):
        for j in range(tall + 1):
            verts.append(tuple(float(v) for v in shape(i, j)))
            uvs.append(tuple(float(v) for v in where(i, j)))
    for i in range(wide):
        for j in range(tall):
            a, b = i * (tall + 1) + j, (i + 1) * (tall + 1) + j
            faces.append((a, a + 1, b + 1, b))
    o = mesh_from(name, verts, faces)
    o.data.update()
    if sum(p.area * p.normal.dot(out(*p.center)) for p in o.data.polygons) < 0:
        o.data.flip_normals()
    layer = o.data.uv_layers.new(name="UVMap")
    for loop in o.data.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    return o


def gate():
    """An arch of blue enamel and gold on two fluted ivory pillars, a socket for the star and a ribbon.

    The raw arch is nudged to the old gate's footprint (pillars at x 1.31, foot radius 0.53) and its middle
    raised so the socket's centre is the star's (propPlacement.ts GATE_STAR). What ships is a clean shell
    turned and swept along the raw model's own outlines, so its edges are round for few triangles; the raw
    relief is in the picture. Only the left half is baked; the right one is its mirror image.
    """
    k = 1.9433  # the raw arch, 1.904 wide, to 3.70
    star_y, front, rear = 3.3, 0.335, -0.235
    raw = load_raw((k, k, k), (0, 0, 0.9368 * k))
    raw_as_flat(raw)
    n = len(raw.data.vertices)
    co = np.empty(n * 3, np.float32)
    raw.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    across, up = np.abs(co[:, 0]), co[:, 2].copy()
    pillar = 1 - ramp(1.85, 2.25, up)
    co[:, 0] = np.sign(co[:, 0]) * (across + pillar * (1.31 + (across - 1.289) * 0.945 - across))
    co[:, 1] *= 1 - 0.055 * pillar
    co[:, 2] = up + 0.17 * (1 - ramp(0.51, 1.55, across)) * ramp(2.0, 2.4, up)
    raw.data.vertices.foreach_set("co", co.ravel())
    raw.data.update()

    # The raw model's outlines: the pillar's radius up its height, the arch's inner and outer edge round its half circle.
    top = 1.945  # the capital's top
    left = co[co[:, 0] < 0]
    post = left[left[:, 2] < top]
    radius = np.hypot(post[:, 0] + 1.31, post[:, 1])
    outline = [(0.0, 0.525)]
    for low_z in np.linspace(0.0, top, 72)[:-1]:
        here = radius[(post[:, 2] >= low_z) & (post[:, 2] < low_z + top / 71)]
        if len(here) > 40:
            outline.append((low_z + top / 142, float(np.quantile(here, 0.97))))
    outline.append((top, outline[-1][1] - 0.02))
    profile = simpler(outline, 0.011)
    bow = left[(left[:, 2] > top + 0.02) & (np.hypot(left[:, 0], left[:, 2] - star_y) > 0.53)]
    turn = np.arctan2(bow[:, 2] - top, -bow[:, 0])
    reach = np.hypot(bow[:, 0], bow[:, 2] - top)
    angles, inner, outer = [], [], []
    for a in np.linspace(0.04, math.pi / 2, 46)[:-1]:
        here = reach[(turn >= a) & (turn < a + 0.035)]
        if len(here) > 40:
            angles.append(a + 0.017)
            inner.append(float(np.quantile(here, 0.01)))
            outer.append(float(np.quantile(here, 0.99)))
    angles = np.array(angles)
    seen = angles < 1.24  # beyond it the socket hides the outer edge
    inside = np.polynomial.Polynomial.fit(angles, inner, 5)
    rim = np.polynomial.Polynomial.fit(angles[seen], np.array(outer)[seen], 3)
    outside = lambda a: rim(min(a, 1.24))
    print("PILLAR", [(round(z, 3), round(r, 3)) for z, r in profile])
    print("ARCH", [(round(float(a), 2), round(float(inside(a)), 3), round(float(outside(a)), 3)) for a in np.linspace(0, math.pi / 2, 9)])

    # Meshy's own medallion goes: a drum of the exact size takes its place.
    cut(raw, lambda x, y, z: np.hypot(x, z - star_y) < 0.49)

    gold, blue, cloth = (0.86, 0.60, 0.18), (0.05, 0.13, 0.55), (0.80, 0.80, 0.80)
    # Where each part lies on the picture (left, bottom, right, top): the pillar and the arch get the most of it.
    spots = {
        "post": (0.005, 0.005, 0.56, 0.56), "drum": (0.575, 0.005, 0.995, 0.56),
        "front": (0.005, 0.575, 0.62, 0.78), "back": (0.005, 0.79, 0.62, 0.995),
        "over": (0.635, 0.575, 0.70, 0.995), "under": (0.71, 0.575, 0.775, 0.995),
        "swag": (0.79, 0.575, 0.995, 0.76), "knot": (0.79, 0.775, 0.885, 0.805), "knot2": (0.90, 0.775, 0.995, 0.805),
        "tail": (0.79, 0.82, 0.885, 0.995), "tail2": (0.90, 0.82, 0.995, 0.995),
    }

    def on(name, u, v):
        x0, y0, x1, y1 = spots[name.split("-")[1]]
        return x0 + (x1 - x0) * u, y0 + (y1 - y0) * v

    # The fine parts the picture is baked from go on past the middle, so the bake has no gap at the mirror line.
    def drum(name, turns, corners, sweep=math.pi):
        """The star's socket: a blue disc in a gold ring, front and back, turned round the y axis (its left half)."""
        length = np.cumsum([0] + [math.dist(p[:2], q[:2]) for p, q in zip(corners, corners[1:])])

        def shape(i, j):
            a = -math.pi / 2 - sweep * i / turns
            r, z = corners[j][:2]
            return r * math.cos(a), -z, star_y + r * math.sin(a)

        o = sheet(name, turns, len(corners) - 1, shape, lambda i, j: on(name, i / turns, length[j] / length[-1]), lambda x, y, z: Vector((x, y - 0.05, z - star_y)))
        return o, [c[2] for _ in range(turns + 1) for c in corners] if len(corners[0]) > 2 else None

    def ring_profile(steps):
        out = [(0.001, front, blue), (0.25, front, blue), (0.372, front, blue), (0.374, front, gold)]
        for i in range(steps + 1):
            a = math.pi * (1 - i / steps)
            out.append((0.45 + 0.072 * math.cos(a), front + 0.02 + 0.06 * math.sin(a), gold))
        out += [(0.522, front - 0.12, gold), (0.506, front - 0.14, blue), (0.506, rear + 0.14, blue), (0.522, rear + 0.12, gold)]
        for i in range(steps + 1):
            a = math.pi * i / steps
            out.append((0.45 + 0.072 * math.cos(a), rear - 0.02 - 0.06 * math.sin(a), gold))
        return out + [(0.374, rear, gold), (0.372, rear, blue), (0.25, rear, blue), (0.001, rear, blue)]

    def swag(name, columns, rows, past=0.0):
        """The ribbon across the opening: it sags between the arch's two feet and gathers into folds."""

        def shape(i, j):
            u, v = -1 + (1 + past) * i / columns, j / rows  # the left half, from the arch in to the middle
            slack = 1 - u * u
            fold = math.sin(math.pi * (0.35 + 3.0 * v + 0.35 * u * u))
            return 0.74 * u, -0.02 - 0.06 * fold * (0.55 + 0.45 * slack) - 0.05 * v, 2.47 - 0.18 * slack - (0.14 + 0.19 * slack) * v

        return sheet(name, columns, rows, shape, lambda i, j: on(name, j / rows, i / columns), lambda x, y, z: Vector((0, -1, 0)))

    def tail(name, columns, rows, side):
        """The ribbon's loose end beside the arch's foot, cut to a swallow's tail; one in front, one behind."""

        def shape(i, j):
            u, v = i / columns, j / rows
            notch = 0.07 * (1 - abs(2 * u - 1)) * v
            depth = 0.235 + 0.03 * math.cos(2 * math.pi * u) + 0.02 * math.sin(5 * v)
            return -0.745 + (u - 0.5) * (0.11 + 0.11 * v) + 0.02 * math.sin(4 * v), -side * depth, 2.5 - 0.54 * v + notch

        return sheet(name, columns, rows, shape, lambda i, j: on(name, i / columns, 1 - j / rows), lambda x, y, z: Vector((0, -side, 0)))

    def knot(name, turns, rows, side):
        """The gold stud the ribbon hangs from."""

        def shape(i, j):
            a, b = 2 * math.pi * i / turns, math.pi / 2 * j / rows
            return -0.745 + 0.08 * math.cos(b) * math.cos(a), -side * (0.2 + 0.09 * math.sin(b)), 2.5 + 0.08 * math.cos(b) * math.sin(a)

        return sheet(name, turns, rows, shape, lambda i, j: on(name, i / turns, j / rows), lambda x, y, z: Vector((x + 0.745, y + side * 0.2, z - 2.5)))

    def coloured(o, colours, sharp=180):
        layer = o.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", np.asarray([(*linear(c), 1) for c in colours], np.float32).ravel())
        o.data.materials.append(flat_material(o.name))
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        smooth(o, sharp)
        return o

    high = join([raw, coloured(*drum("h-drum", 192, ring_profile(16), math.tau), 40)], "high")
    high_silk = []
    for o, c in ((swag("h-swag", 120, 90, 0.1), cloth), (tail("h-tail", 24, 60, 1), cloth), (tail("h-tail2", 24, 60, -1), cloth), (knot("h-knot", 48, 16, 1), gold), (knot("h-knot2", 48, 16, -1), gold)):
        high_silk.append(coloured(o, [c] * len(o.data.vertices)))
    high_silk = join(high_silk, "high-silk")

    # The shell. The pillar is turned along its outline, the arch swept along its two edges.
    rings = np.cumsum([0] + [math.dist(p, q) for p, q in zip(profile, profile[1:])])
    around = 18
    post = sheet("l-post", around, len(profile) - 1, lambda i, j: (-1.31 + profile[j][1] * math.cos(2 * math.pi * i / around), profile[j][1] * math.sin(2 * math.pi * i / around), profile[j][0]),
                 lambda i, j: on("l-post", i / around, rings[j] / rings[-1]), lambda x, y, z: Vector((x + 1.31, y, 0)))
    deep, steps = 0.206, 15
    bend = [math.pi / 2 * i / steps for i in range(steps + 1)]
    along = np.cumsum([0] + [0.5 * (inside(a) + outside(a)) * math.pi / 2 / steps for a in bend[1:]])
    lip = 0.055

    def band(name, section, out):
        """A strip along the arch: each corner of its section is (from the inner edge 0 to the outer 1, off that edge, depth)."""
        widths = np.cumsum([0] + [math.dist((p[0] * 0.62 + p[1], p[2]), (q[0] * 0.62 + q[1], q[2])) for p, q in zip(section, section[1:])])

        def shape(i, j):
            a, (w, off, depth) = bend[i], section[j]
            r = inside(a) * (1 - w) + outside(a) * w + off
            return -r * math.cos(a), -depth, top - 0.01 + r * math.sin(a)

        tall = name in ("l-over", "l-under")  # these two strips stand upright on the picture
        where = lambda i, j: on(name, *((widths[j] / widths[-1], along[i] / along[-1]) if tall else (along[i] / along[-1], widths[j] / widths[-1])))
        return sheet(name, steps, len(section) - 1, shape, where, out)

    edge = 0.6 * deep
    arch = [
        band("l-front", [(0, 0, edge), (0, lip, deep), (1, -lip, deep), (1, 0, edge)], lambda x, y, z: Vector((0, -1, 0))),
        band("l-back", [(0, 0, -edge), (0, lip, -deep), (1, -lip, -deep), (1, 0, -edge)], lambda x, y, z: Vector((0, 1, 0))),
        band("l-under", [(0, 0, -edge), (0, 0, edge)], lambda x, y, z: Vector((-x, 0, top - z))),
        band("l-over", [(1, 0, edge), (1, 0, -edge)], lambda x, y, z: Vector((x, 0, z - top))),
    ]
    line = [(0.001, front), (0.378, front), (0.42, front + 0.075), (0.482, front + 0.075), (0.522, front),
            (0.522, rear), (0.482, rear - 0.075), (0.42, rear - 0.075), (0.378, rear), (0.001, rear)]
    socket, _ = drum("l-drum", 12, line)
    silk = [swag("l-swag", 9, 6), tail("l-tail", 2, 3, 1), tail("l-tail2", 2, 3, -1)]
    studs = [knot("l-knot", 6, 2, 1), knot("l-knot2", 6, 2, -1)]
    for o in [post, *arch, socket, *silk, *studs]:
        only(o)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.dissolve_degenerate(threshold=0.004)
        bpy.ops.mesh.quads_convert_to_tris()
        bpy.ops.object.mode_set(mode="OBJECT")
        o.data.materials.append(bpy.data.materials.new("silk" if o in silk else "rest"))
    # One smooth surface over the arch's four strips and its lips, flat faces kept flat.
    bow = join(arch, "l-arch")
    for o, sharp in ((post, 50), (bow, 62), (socket, 50), *((q, 180) for q in silk + studs)):
        smooth(o, sharp)
    stone, drape = join([post, bow, socket], "stone"), join([*silk, *studs], "drape")

    def shade(colour, crease, normal):
        """Each material in the game's own colours, lit softly from above so the relief shows without a normal map."""
        red, green, blue_ = colour[:, 0:1], colour[:, 1:2], colour[:, 2:3]
        of = lambda *c: np.array([c], np.float32)
        above = normal[:, 2:3]
        towards = np.abs(normal[:, 1:2])
        dark = 0.58 + 0.42 * crease ** 1.2
        # What is neither the cloth's plain grey, nor pale, nor teal, nor yellow is blue: a mixed pixel on an
        # edge between gold and blue goes to one of the two and never comes out pale.
        is_silk = (np.abs(red - blue_) < 0.03) & (red > 0.5)
        is_ivory = ramp(0.45, 0.6, blue_) * ramp(0.7, 0.85, red)
        is_leaf = ramp(0.12, 0.26, np.minimum(green, blue_) - red) * (1 - is_ivory)
        is_gold = ramp(0.0, 0.1, red - blue_) * (1 - is_ivory) * (1 - is_leaf)
        sheen = ramp(-0.55, 0.95, 0.72 * above + 0.32 * towards)
        metal = of(0.60, 0.36, 0.09) * (1 - sheen) + of(1.0, 0.83, 0.42) * sheen
        enamel = of(0.05, 0.30, 0.84) * (0.78 + 0.3 * ramp(-0.4, 1.0, above))
        leaf = of(0.12, 0.78, 0.70) * (0.84 + 0.26 * ramp(-0.4, 1.0, above))
        ivory = of(0.90, 0.86, 0.79) * (0.80 + 0.2 * ramp(-0.6, 0.8, above + 0.3))
        folds = of(0.86, 0.88, 0.88) * (0.62 + 0.42 * ramp(-0.6, 0.7, above + 0.4 * towards))
        out = ivory * is_ivory + leaf * is_leaf + metal * is_gold + enamel * (1 - is_ivory - is_leaf - is_gold)
        out = np.where(is_silk, folds, out)
        return np.clip(out * dark, 0, 0.92)

    colour, normal = bake([(stone, high), (drape, high_silk)], 1024, 0.045, 0.24, shade, "OBJECT")
    bpy.data.objects.remove(high)
    bpy.data.objects.remove(high_silk)
    low = join([stone, drape], "district_gate")
    ribbon = [low.data.materials[p.material_index].name.startswith("silk") for p in low.data.polygons]
    fill_gaps(colour, pixels(normal)[:, :3].max(1) > 0.01)
    # The disc behind the star is one plain enamel, a little darker towards its ring, painted straight onto the
    # picture: baked, its two halves taper to nothing at the middle.
    paint = pixels(colour).reshape(1024, 1024, 4)
    x0, y0, x1, y1 = (round(v * 1024) for v in spots["drum"])
    share = 0.377 / sum(math.dist(p, q) for p, q in zip(line, line[1:]))
    v = (np.arange(y0, y1) + 0.5 - y0) / (y1 - y0)
    out = np.minimum(v, 1 - v) / share  # 0 at the disc's middle, 1 at its ring
    middle = (x0 + x1) // 2
    tone = np.median(paint[y0:y1][(out > 0.3) & (out < 0.7)][:, middle - 20 : middle + 20, :3], axis=(0, 1))
    for row in np.nonzero(out < 0.985)[0]:
        paint[y0 + row, x0 - 4 : x1 + 4, :3] = tone * (1 - 0.3 * ramp(0.72, 1.0, out[row]))
    colour.pixels.foreach_set(paint.ravel())
    colour.update()
    picture = save_png(colour, args.out / "district_gate.png")
    layer = low.data.color_attributes.new("Cloth", "FLOAT_COLOR", "POINT")
    marked = np.zeros((len(low.data.vertices), 4), np.float32)
    marked[:, 3] = 1
    for p, on in zip(low.data.polygons, ribbon):
        if on:
            marked[list(p.vertices), 0] = 1
    layer.data.foreach_set("color", marked.ravel())
    low.data.materials.clear()
    low.data.materials.append(paint_material("district_gate", picture))
    for p in low.data.polygons:
        p.material_index = 0
    # What ends at the mirror line ends exactly on it, or a hair's gap would show between the halves.
    for vertex in low.data.vertices:
        if abs(vertex.co.x) < 0.004:
            vertex.co.x = 0
    other = copy(low, "other")
    other.data.transform(Matrix.Diagonal((-1, 1, 1, 1)))
    other.data.flip_normals()
    whole = join([low, other], "district_gate")
    export(whole, "district_gate", "ACTIVE")


{"spring": spring, "gate": gate}[args.what]()
