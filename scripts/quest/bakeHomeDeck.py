"""Blender's half of bakeHomeDeck.mjs: paints the deck's plates and renders them from straight above,
lit by the lamp, the globe, the teal edge and the sky, with the furniture casting its shadows unseen."""
import argparse
import json
import math
import sys

import bpy
import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument("--shapes", required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--size", type=int, default=1024)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
data = json.load(open(args.shapes))
D, HALF, LAMP = data["about"]["deck"], data["about"]["half"], data["about"]["lamp"]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def linear(rgb):
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (v / 255 for v in rgb)]


# --- the paint and its fine relief, drawn from above (row 0 is the far edge) -------------------------------
N = 2048
rng = np.random.default_rng(7)
rows, cols = np.mgrid[0:N, 0:N].astype(np.float32)
X = (cols + 0.5) / N * 2 * HALF - HALF
Z = (rows + 0.5) / N * 2 * HALF - HALF
R = np.hypot(X, Z)
A = np.mod(np.arctan2(X, -Z), 2 * math.pi)


def soft_noise(cells):
    """Smooth random blotches, `cells` across."""
    grid = rng.random((cells + 1, cells + 1), dtype=np.float32)
    u, v = cols / N * cells, rows / N * cells
    i, j = u.astype(int), v.astype(int)
    fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    top = grid[j, i] * (1 - fu) + grid[j, i + 1] * fu
    low = grid[j + 1, i] * (1 - fu) + grid[j + 1, i + 1] * fu
    return top * (1 - fv) + low * fv - 0.5


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# Brushed round the ring: fine lines along the circle that fade in and out.
lines = rng.random((1100, 41), dtype=np.float32)
lines[:, 40] = lines[:, 0]
ri = np.clip((R / 0.0019).astype(int), 0, 1099)
af = A / (2 * math.pi) * 40
ai = np.clip(af.astype(int), 0, 39)
brushed = lines[ri, ai] * (1 - (af - ai)) + lines[ri, ai + 1] * (af - ai) - 0.5

tone = np.ones_like(R)
relief = np.zeros_like(R)
inner = R < D["midR"]
count = np.where(inner, 8, 16)
turn = np.where(inner, 0.5, 0.0)
place = np.mod(A / (2 * math.pi) * count - turn, count)
plate = place.astype(int)
r0 = np.where(inner, D["innerR"], D["midR"])
r1 = np.where(inner, D["midR"], D["outerR"])
half_w = (r1 - r0) / 2
across = np.abs(R - (r0 + r1) / 2)
half_l = math.pi / count * R
along_signed = (place - plate - 0.5) * 2 * math.pi / count * R
along = np.abs(along_signed)
tone *= (0.86 + 0.28 * rng.random((2, 16)))[inner.astype(int), plate]


def inset(margin, corner):
    """How far inside a plate's rounded outline drawn `margin` in from its edge (negative outside)."""
    dx, dy = along - (half_l - margin - corner), across - (half_w - margin - corner)
    return corner - np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) - np.minimum(np.maximum(dx, dy), 0)


def cut(distance, width):
    """A narrow groove where `distance` crosses 0."""
    global tone, relief
    line = 1 - step(width * 0.5, width * 0.5 + 0.0025, np.abs(distance))
    relief = relief - 0.0022 * line
    tone = tone * (1 - 0.5 * line)


panel = inset(0.05, 0.03)
cut(panel, 0.0045)
tone *= 1 + 0.12 * step(0.0, 0.004, panel)
# Every other outer plate has a grip pattern, the rest a small hatch.
grip = (~inner) & (plate % 2 == 0)
u, v = along_signed + (R - D["midR"]), along_signed - (R - D["midR"])
cell = 0.062
cu, cv = np.mod(u, cell) - cell / 2, np.mod(v, cell) - cell / 2
odd = (np.floor(u / cell) + np.floor(v / cell)).astype(int) % 2 == 0
bar = np.where(odd, np.hypot(np.maximum(np.abs(cu) - 0.014, 0), cv), np.hypot(np.maximum(np.abs(cv) - 0.014, 0), cu))
bars = (1 - step(0.004, 0.0075, bar)) * step(0.018, 0.03, panel) * grip
relief += 0.002 * bars
tone *= 1 + 0.35 * bars
middle = np.abs(R - (D["midR"] + D["outerR"]) / 2)
plain_plate = (~inner) & ~grip
cut(np.where(plain_plate, np.maximum(np.abs(along_signed) - 0.1, middle - 0.075), 1.0), 0.004)
# A screw in each corner of every plate, and one in each corner of a hatch.
d = np.hypot(along - (half_l - 0.026), across - (half_w - 0.026))
screw, ring = 1 - step(0.0065, 0.009, d), 1 - step(0.0015, 0.004, np.abs(d - 0.0105))
relief += 0.0012 * screw - 0.0015 * ring
tone *= (1 + 0.55 * screw) * (1 - 0.45 * ring)
d = np.hypot(np.abs(along_signed) - 0.084, middle - 0.059)
tone *= 1 + 0.5 * (1 - step(0.004, 0.0065, d)) * plain_plate
tone *= 1 + 0.16 * brushed + 0.16 * soft_noise(7) + 0.1 * soft_noise(23)

on_plates = (R > D["innerR"] - 0.004) & (R < D["outerR"] + 0.003)
paint = np.where(on_plates[..., None], np.array(linear((58, 68, 88)), np.float32) * tone[..., None],
                 np.array(linear((122, 132, 146)), np.float32) * (1 + 0.1 * brushed)[..., None])


def image(name, rgb, colour):
    img = bpy.data.images.new(name, N, N, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709" if colour else "Non-Color"
    out = np.ones((N, N, 4), np.float32)
    out[..., :3] = rgb
    img.pixels.foreach_set(out[::-1].ravel())
    img.update()
    return img


def material(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out = t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(build(t).outputs[0], out.inputs["Surface"])
    return m


def painted(t):
    geo = t.nodes.new("ShaderNodeNewGeometry")
    mapping = t.nodes.new("ShaderNodeVectorMath")
    mapping.operation = "MULTIPLY_ADD"
    mapping.inputs[1].default_value = (0.5 / HALF, 0.5 / HALF, 0)
    mapping.inputs[2].default_value = (0.5, 0.5 + D["centreZ"] / (2 * HALF), 0)
    t.links.new(geo.outputs["Position"], mapping.inputs[0])
    colour, height = t.nodes.new("ShaderNodeTexImage"), t.nodes.new("ShaderNodeTexImage")
    colour.image, height.image = image("paint", paint, True), image("relief", relief[..., None] + 0.01, False)
    bump = t.nodes.new("ShaderNodeBump")
    bump.inputs["Distance"].default_value = 1.0
    bump.inputs["Strength"].default_value = 1.0
    for n in (colour, height):
        t.links.new(mapping.outputs[0], n.inputs[0])
    t.links.new(height.outputs[0], bump.inputs["Height"])
    diffuse = t.nodes.new("ShaderNodeBsdfDiffuse")
    t.links.new(colour.outputs[0], diffuse.inputs["Color"])
    t.links.new(bump.outputs[0], diffuse.inputs["Normal"])
    return diffuse


def glow(rgb, strength):
    def build(t):
        e = t.nodes.new("ShaderNodeEmission")
        e.inputs[0].default_value = (*rgb, 1)
        e.inputs[1].default_value = strength
        return e
    return build


def plain(rgb):
    def build(t):
        diffuse = t.nodes.new("ShaderNodeBsdfDiffuse")
        diffuse.inputs[0].default_value = (*rgb, 1)
        return diffuse
    return build


deck_paint = material("deck", painted)
teal = material("teal", glow((0.05, 0.80, 0.62), 34.0))
furniture = material("furniture", plain((0.45, 0.5, 0.52)))


def add(name, shape, mat, seen):
    # Three's y up to Blender's z up.
    p = np.array(shape["positions"], np.float32).reshape(-1, 3)
    p = np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
    faces = np.array(shape["indices"], np.int32).reshape(-1, 3)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(p.tolist(), [], faces.tolist())
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    ob.visible_camera = seen
    scene.collection.objects.link(ob)


for name, shape in data["shapes"].items():
    add(name, shape, deck_paint if name in ("plates", "rims") else teal if name == "light" else furniture,
        name in ("plates", "rims", "light"))


def ball(name, at, r, rgb, strength):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r, location=(at[0], -at[2], at[1]))
    ob = bpy.context.object
    ob.name = name
    ob.data.materials.append(material(name, glow(rgb, strength)))
    ob.visible_camera = False


ball("lamp", LAMP["pos"], LAMP["r"], (1.0, 0.50, 0.17), 34.0)
ball("globe", (0, 1.4, -0.8), 0.32, (0.16, 0.45, 1.0), 7.0)
# The Earth's own light comes up through the window and catches the frame.
ball("earth", (0, -1.6, D["centreZ"]), 1.2, (0.16, 0.42, 0.9), 1.6)

world = bpy.data.worlds.new("sky")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.66, 0.80, 1.0, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.42
scene.world = world

cam = bpy.data.cameras.new("above")
cam.type = "ORTHO"
cam.ortho_scale = 2 * HALF
eye = bpy.data.objects.new("above", cam)
eye.location = (0, -D["centreZ"], 5)
scene.collection.objects.link(eye)
scene.camera = eye

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for dev in prefs.devices:
        dev.use = dev.type == "METAL"
    scene.cycles.device = "GPU"
except TypeError:
    scene.cycles.device = "CPU"
scene.cycles.samples = 192
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.cycles.sample_clamp_indirect = 10
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = args.size
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = args.out
bpy.ops.render.render(write_still=True)

# The window and the corners hold no floor: a dark that does not bleed into the rims, and the two patches.
S = args.size
img = bpy.data.images.load(args.out)
img.alpha_mode = "CHANNEL_PACKED"
px = np.empty(S * S * 4, np.float32)
img.pixels.foreach_get(px)
px = px.reshape(S, S, 4)[::-1].copy()
rows, cols = np.mgrid[0:S, 0:S].astype(np.float32)
x, z = (cols + 0.5) / S * 2 * HALF - HALF, (rows + 0.5) / S * 2 * HALF - HALF
px[(np.hypot(x, z) < D["windowR"] + 0.002) | (px[..., 3] < 0.5), :3] = np.array((30, 38, 52), np.float32) / 255
r = np.hypot(x, z)
px[(r > D["outerR"] + 0.016) & (r < D["outerR"] + 0.04), :3] = np.array((74, 214, 186), np.float32) / 255
px[np.hypot(x + 0.12, z) < 0.09, :3] = np.array((128, 255, 232), np.float32) / 255
px[np.hypot(x - 0.12, z) < 0.09, :3] = 1.0
px[..., 3] = 1
out = bpy.data.images.new("out", S, S)
out.pixels.foreach_set(px[::-1].ravel())
out.filepath_raw = args.out
out.file_format = "PNG"
out.save()
