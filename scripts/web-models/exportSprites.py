"""Writes the web game's HYDRA-1, germ, sugar crystal and colony from the Apple app's own usdz files.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/web-models/exportSprites.py

Append `-- --compact-hydra` to export only the Low hull for HYDRA-II.

For each model, src/assets/models/<name>.mlp (the mesh, see src/engine/render/models/modelFile.ts), <name>.webp (its
colours) and <name>_normal.webp (its baked detail). The meshes come out placed as the app places them
(HydraModel.swift, SpriteModels.swift), so the game draws them without any further turning or scaling:
  hydra1  in the ship's own space, facing +x
  germ    a wheel round its own middle, its axle along z
  sugar, colony  standing on y 0, round x 0 and z 0
Needs `cwebp` (brew install webp). Running it twice writes the same files.
"""
import math
import os
import struct
import subprocess
import sys
import tempfile
import zipfile

import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SOURCE = os.path.join(ROOT, 'native-apple/MouthLifeApp/AppleModels')
OUT = os.path.join(ROOT, 'src/assets/models')
CONVERTER_VERSION = 1
HYDRA = {'length': 2.15, 'centre_x': 0.16, 'bottom_y': -0.62}
LARGEST = {'germ': 1.1, 'sugar': 1.75, 'colony': 2.1}


def corners(name, compact=False):
    """Every triangle corner as (position, normal, uv), y up, v down from the picture's top."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.usd_import(filepath=os.path.join(SOURCE, f'{name}.usdz'))
    found = []
    for obj in bpy.data.objects:
        if obj.type != 'MESH':
            continue
        if compact:
            # Keep the painted UVs and panel normals on the original hull. Only one ship
            # is in view, but it can fill most of a phone screen at 2x.
            modifier = obj.modifiers.new('Low hull', 'DECIMATE')
            modifier.ratio = 0.30
            modifier.use_collapse_triangulate = True
            obj = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = obj.data
        mesh.calc_loop_triangles()
        uv = mesh.uv_layers.active.data
        normals = mesh.corner_normals
        place = obj.matrix_world
        turn = place.to_3x3().inverted().transposed()
        for tri in mesh.loop_triangles:
            for loop in tri.loops:
                p = place @ mesh.vertices[mesh.loops[loop].vertex_index].co
                n = (turn @ normals[loop].vector).normalized()
                t = uv[loop].uv
                found.append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), (t.x, 1 - t.y)))
    return found


def bounds(found):
    return [min(c[0][i] for c in found) for i in range(3)], [max(c[0][i] for c in found) for i in range(3)]


def placed(name, found):
    lo, hi = bounds(found)
    if name == 'hydra1':
        found = [((-p[0], p[1], -p[2]), (-n[0], n[1], -n[2]), t) for p, n, t in found]
    elif name == 'germ' and hi[0] - lo[0] < hi[2] - lo[2]:
        found = [((p[2], p[1], -p[0]), (n[2], n[1], -n[0]), t) for p, n, t in found]
    lo, hi = bounds(found)
    side = [hi[i] - lo[i] for i in range(3)]
    if name == 'hydra1':
        scale = HYDRA['length'] / side[0]
        move = [HYDRA['centre_x'], HYDRA['bottom_y'], 0]
    else:
        scale = LARGEST[name] / max(side)
        move = [0, -LARGEST[name] / 2 if name == 'germ' else 0, 0]
    base = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
    return [(tuple((p[i] - base[i]) * scale + move[i] for i in range(3)), n, t) for p, n, t in found]


def compact_hull():
    # Collapsing edges moves the outermost vertices. Fit back to the original
    # dimensions so the wings, light and feet line up at either quality level.
    base, top = bounds(placed('hydra1', corners('hydra1')))
    light = placed('hydra1', corners('hydra1', compact=True))
    lo, hi = bounds(light)
    scale = [(top[i] - base[i]) / (hi[i] - lo[i]) for i in range(3)]
    return [(tuple(base[i] + (p[i] - lo[i]) * scale[i] for i in range(3)),
             tuple(n[i] / scale[i] for i in range(3)), t) for p, n, t in light]


def write_mesh(name, found):
    lo, hi = bounds(found)
    assert all(-1e-4 <= v <= 1 + 1e-4 for c in found for v in c[2]), f'{name}: a uv outside the picture'

    def q(corner):
        p, n, t = corner
        length = math.sqrt(sum(v * v for v in n)) or 1
        return (
            tuple(max(0, min(65535, round((p[i] - lo[i]) / (hi[i] - lo[i]) * 65535))) for i in range(3)),
            tuple(max(-127, min(127, round(v / length * 127))) for v in n),
            tuple(max(0, min(65535, round(v * 65535))) for v in t),
        )

    seen, vertices, indices = {}, [], []
    for corner in found:
        key = q(corner)
        at = seen.get(key)
        if at is None:
            at = seen[key] = len(vertices)
            vertices.append(key)
        indices.append(at)
    # a triangle that collapsed when its corners were rounded draws nothing
    indices = [i for t in range(0, len(indices), 3) if len(set(indices[t:t + 3])) == 3 for i in indices[t:t + 3]]
    assert len(vertices) <= 65536, f'{name}: {len(vertices)} vertices'
    n = len(vertices)
    out = bytearray(b'MLP1')
    out += struct.pack('<5I6f', CONVERTER_VERSION, n, len(indices), 1, 2, *lo, *hi)
    for v in vertices:
        out += struct.pack('<3H', *v[0])
    for v in vertices:
        out += struct.pack('<3b', *v[1])
    out += b'\xff' * (n * 3)  # white: the colour is in the picture
    for v in vertices:
        out += struct.pack('<2H', *v[2])
    out += b'\0' * (len(out) % 2)
    out += struct.pack(f'<{len(indices)}H', *indices)
    path = os.path.join(OUT, f'{name}.mlp')
    with open(path, 'wb') as f:
        f.write(out)
    print(f'{name}.mlp {n} vertices, {len(indices) // 3} triangles, {len(out)} bytes, {[round(v, 3) for v in lo]} to {[round(v, 3) for v in hi]}')


def write_pictures(name, compact=False):
    with zipfile.ZipFile(os.path.join(SOURCE, f'{name}.usdz')) as z, tempfile.TemporaryDirectory() as tmp:
        for entry in z.namelist():
            if not entry.endswith('.png'):
                continue
            normal = '_normal' in entry
            png = z.extract(entry, tmp)
            stem = name + '_light' if compact else name
            out = os.path.join(OUT, f'{stem}{"_normal" if normal else ""}.webp')
            # a normal picture is directions: less loss, and no sharpening of its colour planes
            quality = ['-q', '92', '-m', '6', '-sharp_yuv'] if normal else ['-q', '88', '-m', '6', '-sharp_yuv']
            if compact:
                quality += ['-resize', '768', '768']
            subprocess.run(['cwebp', '-quiet', *quality, '-noalpha', '-metadata', 'none', png, '-o', out], check=True)
            print(f'{os.path.basename(out)} {os.path.getsize(out)} bytes')


os.makedirs(OUT, exist_ok=True)
if '--compact-hydra' in sys.argv:
    write_mesh('hydra1_light', compact_hull())
    write_pictures('hydra1', compact=True)
else:
    for model in ('hydra1', 'germ', 'sugar', 'colony'):
        write_mesh(model, placed(model, corners(model)))
        write_pictures(model)
sys.stdout.flush()
