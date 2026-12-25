"""Writes the mouth's 3D teeth for the web game and the Apple app from their full-detail Meshy originals.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/web-models/exportTeeth.py -- <folder with the raw GLBs>

The originals (docs/vr-assets.md names each one) are kept on the owner's PC, not in the repository. Each tooth is cut to
a set triangle count and gets its shade (grooves, neck) baked from the full-detail shape into its vertex colours.
Out: src/assets/models/teeth/<name>.mlp (read by src/engine/render/models/modelFile.ts) and the same bytes in
native-apple/MouthLifeApp/AppleModels/teeth. +y up, the cut foot at y 0, one unit tall, the lip side facing +z.
"""
import math
import os
import shutil
import struct
import sys

import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'src/assets/models/teeth')
APPLE = os.path.join(ROOT, 'native-apple/MouthLifeApp/AppleModels/teeth')
CONVERTER_VERSION = 1
TEETH = {'incisor': ('mouth__tooth_incisor', 1700), 'canine': ('mouth__tooth_canine', 1700),
         'premolar': ('mouth__tooth_premolar', 1900), 'molar': ('mouth__tooth_molar', 2400)}
# the stage stands about sixty of them at once, small: light copies
STAGE = {'incisor': 360, 'canine': 360, 'premolar': 420, 'molar': 520}
SOURCE = sys.argv[sys.argv.index('--') + 1]


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    whole.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return whole


def light_copy(whole, triangles):
    copy = whole.copy()
    copy.data = whole.data.copy()
    copy.hide_render = False
    bpy.context.scene.collection.objects.link(copy)
    bpy.ops.object.select_all(action='DESELECT')
    copy.select_set(True)
    bpy.context.view_layer.objects.active = copy
    # the picture's seams split the mesh: welded, it cuts down evenly and its shading has no lines
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode='OBJECT')
    copy.data.calc_loop_triangles()
    cut = copy.modifiers.new('cut', 'DECIMATE')
    cut.ratio = triangles / len(copy.data.loop_triangles)
    bpy.ops.object.modifier_apply(modifier='cut')
    bpy.ops.object.shade_smooth()
    return copy


def bake_shade(whole, light):
    """The full-detail shape's ambient shade, kept a vertex at a time on the light copy."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 64
    light.data.attributes.new('shade', 'FLOAT_COLOR', 'POINT')
    light.data.color_attributes.active_color = light.data.color_attributes['shade']
    whole.hide_render = True
    size = max(light.dimensions)
    world = scene.world or bpy.data.worlds.new('w')
    scene.world = world
    world.light_settings.distance = size * 0.35
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    return [c.color[0] for c in light.data.color_attributes['shade'].data]


def write(name, light, shade):
    mesh = light.data
    mesh.calc_loop_triangles()
    at = [(v.co.x, v.co.z, -v.co.y) for v in mesh.vertices]
    turned = [(v.normal.x, v.normal.z, -v.normal.y) for v in mesh.vertices]
    lo = [min(p[i] for p in at) for i in range(3)]
    hi = [max(p[i] for p in at) for i in range(3)]
    k = 1 / (hi[1] - lo[1])
    middle = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
    at = [tuple((p[i] - middle[i]) * k for i in range(3)) for p in at]
    lo, hi = [(lo[i] - middle[i]) * k for i in range(3)], [(hi[i] - middle[i]) * k for i in range(3)]
    n = len(at)
    indices = [i for t in mesh.loop_triangles for i in t.vertices]
    # A folded triangle faces away from its own corners' normals; its baked shade comes out black, a sliver in the
    # game. Refused here: move the corner (or cut to another triangle count) and export again.
    for t in mesh.loop_triangles:
        a, b, c = (at[i] for i in t.vertices)
        u, w = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
        face = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
        if sum(face[i] * sum(turned[v][i] for v in t.vertices) for i in range(3)) < 0:
            raise SystemExit(f'TOOTH {name}: triangle {t.index} is folded, nothing written for it')
    out = bytearray(b'MLP1')
    out += struct.pack('<5I6f', CONVERTER_VERSION, n, len(indices), 1, 0, *lo, *hi)
    for p in at:
        out += struct.pack('<3H', *(max(0, min(65535, round((p[i] - lo[i]) / (hi[i] - lo[i]) * 65535))) for i in range(3)))
    for v in turned:
        length = math.sqrt(sum(c * c for c in v)) or 1
        out += struct.pack('<3b', *(max(-127, min(127, round(c / length * 127))) for c in v))
    for s in shade:
        # sRGB bytes, as the readers expect: they turn them back into the linear share
        s = max(0.0, min(1.0, s))
        byte = round(255 * (12.92 * s if s <= 0.0031308 else 1.055 * s ** (1 / 2.4) - 0.055))
        out += bytes((byte, byte, byte))
    out += b'\0' * (len(out) % 2)
    out += struct.pack(f'<{len(indices)}H', *indices)
    path = os.path.join(OUT, f'{name}.mlp')
    with open(path, 'wb') as f:
        f.write(out)
    shutil.copyfile(path, os.path.join(APPLE, f'{name}.mlp'))
    print(f'TOOTH {name} {n} vertices, {len(indices) // 3} triangles, {len(out)} bytes, '
          f'{[round(v, 3) for v in lo]} to {[round(v, 3) for v in hi]}, shade {min(shade):.2f} to {max(shade):.2f}')


os.makedirs(OUT, exist_ok=True)
os.makedirs(APPLE, exist_ok=True)
for tooth, (source, count) in TEETH.items():
    full = load(os.path.join(SOURCE, f'{source}.glb'))
    copy = light_copy(full, count)
    write(tooth, copy, bake_shade(full, copy))
    if tooth in STAGE:
        copy.hide_render = True
        copy = light_copy(full, STAGE[tooth])
        write(f'{tooth}_stage', copy, bake_shade(full, copy))
sys.stdout.flush()
