#!/usr/bin/env python3
"""Paints Toronto's stadium and CN Tower into the city's picture: both came from their models in one pale grey.

As in paint_city_hall.py, the model's picture coordinates say which pixels are which part, so every colour is chosen
from where that spot stands on the building. The soft shade in the corners (under ledges, beside ribs) is worked out
from the shape itself, by Blender's Cycles. The alpha is the window light (0.5 + 0.5 x glow), as ride_atlas.py stores it;
a vivid colour with light shines in its own colour, as signs do. Nothing is read from the old paint, so it can run again.

    blender -b --factory-startup -P scripts/quest/paint_toronto_landmarks.py -- src/quest/assets/ride
    blender -b --factory-startup -P scripts/quest/paint_toronto_landmarks.py -- src/assets/models/cities
"""
import json
import os
import struct
import subprocess
import sys
import tempfile

import bpy
import numpy as np

folder = sys.argv[sys.argv.index('--') + 1]
N = 2048
# where the two models' tiles start in the atlas, and their size; nothing outside them changes
TILES = {'cn_tower': (1024, 0), 'stadium': (1536, 0)}
TILE = 512
FINE = 4            # painted this many times finer, then averaged, so thin lines stay smooth
T = TILE * FINE


def kit_model(path, name):
    """Positions, normals, picture coordinates and triangles of a full copy, from the packed kit."""
    data = open(path, 'rb').read()
    listed = struct.unpack_from('<I', data, 4)[0]
    base = (8 + listed + 3) // 4 * 4
    entry = next(e for e in json.loads(data[8:8 + listed]) if e['name'] == name)
    m = data[base + entry['offset']:base + entry['offset'] + entry['bytes']]
    n, count, _, flags = struct.unpack_from('<IIII', m, 8)
    low = np.array(struct.unpack_from('<3f', m, 24))
    high = np.array(struct.unpack_from('<3f', m, 36))
    p = low + np.frombuffer(m, '<u2', n * 3, 48).reshape(n, 3) / 65535 * (high - low)
    normals = np.frombuffer(m, np.int8, n * 3, 48 + n * 6).reshape(n, 3) / 127
    uv = np.frombuffer(m, '<u2', n * 2, 48 + n * 12).reshape(n, 2) / 65535
    body = 48 + n * 12 + n * 4 + (n if flags & 1 else 0)
    return p, normals, uv, np.frombuffer(m, '<u2', count, body + body % 2).reshape(-1, 3)


def spots(name, p, normals, uv, triangles):
    """For every fine pixel of the tile that the model uses: where it stands and which way it faces."""
    pos = np.zeros((T, T, 3)); nor = np.zeros((T, T, 3)); have = np.zeros((T, T), bool)
    for tri in triangles:
        a, b, c = (uv[tri] * N - TILES[name]) * FINE
        d = (b[1]-c[1])*(a[0]-c[0]) + (c[0]-b[0])*(a[1]-c[1])
        if abs(d) < 1e-9: continue
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        xs, ys = np.meshgrid(np.arange(max(0, x0), min(T, x1+1)) + 0.5, np.arange(max(0, y0), min(T, y1+1)) + 0.5)
        w0 = ((b[1]-c[1])*(xs-c[0]) + (c[0]-b[0])*(ys-c[1])) / d
        w1 = ((c[1]-a[1])*(xs-c[0]) + (a[0]-c[0])*(ys-c[1])) / d
        w2 = 1 - w0 - w1
        m = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        if not m.any(): continue
        yy, xx = ys[m].astype(int), xs[m].astype(int)
        W = np.stack([w0[m], w1[m], w2[m]], 1)
        pos[yy, xx] = W @ p[tri]; nor[yy, xx] = W @ normals[tri]; have[yy, xx] = True
    return pos, nor / np.maximum(1e-6, np.linalg.norm(nor, axis=2, keepdims=True)), have


def corner_shade(name, p, normals, uv, triangles, reach):
    """How open each spot is to the sky, 0 to 1 (Cycles' ambient occlusion), standing on the ground."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 128; scene.cycles.seed = 1
    for ob in list(bpy.data.objects): bpy.data.objects.remove(ob)
    if not scene.world: scene.world = bpy.data.worlds.new('w')
    scene.world.light_settings.distance = reach
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], triangles.tolist())
    loops = triangles.reshape(-1)
    mesh.uv_layers.new().data.foreach_set('uv', np.stack([uv[loops, 0], 1 - uv[loops, 1]], 1).astype(np.float32).ravel())
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.normals_split_custom_set_from_vertices(np.stack([normals[:, 0], -normals[:, 2], normals[:, 1]], 1).tolist())
    ob = bpy.data.objects.new(name, mesh); scene.collection.objects.link(ob)
    bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0, -0.002))
    image = bpy.data.images.new(name, N, N, float_buffer=True)
    material = bpy.data.materials.new(name); material.use_nodes = True
    node = material.node_tree.nodes.new('ShaderNodeTexImage'); node.image = image; material.node_tree.nodes.active = node
    mesh.materials.append(material)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='AO', margin=2, use_clear=True)
    got = np.empty(N * N * 4, np.float32); image.pixels.foreach_get(got)
    return np.clip(got.reshape(N, N, 4)[::-1, :, 0], 0, 1)


def noise(a, b, k=0.0):
    return np.abs(np.sin(a*127.1 + b*311.7 + k) * 43758.5453) % 1.0


def cell(v, step):
    k = v / step
    return np.floor(k), k - np.floor(k)


def turn(deg, centre, step):
    """Degrees from the nearest of the marks at `centre`, `centre + step`, and so on."""
    return (deg - centre + step/2) % step - step/2


class Paint:
    def __init__(self, have):
        self.rgb = np.zeros((T, T, 3)); self.glow = np.zeros((T, T)); self.have = have

    def fill(self, mask, rgb, glow=0.0):
        mask = mask & self.have
        self.rgb[mask] = np.broadcast_to(np.asarray(rgb, float), (T, T, 3))[mask]
        self.glow[mask] = np.broadcast_to(glow, (T, T))[mask]


def shaded(tone, rgb):
    return tone[..., None] * np.asarray(rgb, float)


def paint_stadium(pos, nor, have):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    r = np.hypot(x, z); deg = np.degrees(np.arctan2(x, z)); up = nor[..., 1]
    out = Paint(have)
    grain = 0.96 + 0.08*noise(np.floor(x*160), np.floor(z*160), np.floor(y*160))
    # piers stand every 15 degrees; every second one runs on over the roof as a rib
    pier = (np.abs(turn(deg, 0, 15))*np.pi/180*r < 0.019) & (r > 0.436)
    rib = np.abs(turn(deg, 15, 30))*np.pi/180*r < 0.019

    # the ground floor: brick, course by course
    course, cy = cell(y, 0.0115); brick, bx = cell(deg + 2.0*np.mod(course, 2), 4.0)
    tone = 0.86 + 0.28*noise(course, brick)
    out.fill(have, shaded(tone, [150, 82, 62]))
    out.fill(y > 0.262, [40, 66, 100])  # gaps between the parts above
    out.fill((cy < 0.16) | (bx < 0.05), [112, 74, 62])
    # the entrances: cream stone, and warm light in the doorways behind them
    out.fill((y < 0.165) & (r > 0.440), shaded(grain, [186, 170, 142]))
    # the wide step round the building
    slab, sx = cell(deg, 7.5)
    out.fill(y < 0.055, shaded(0.92 + 0.16*noise(slab, np.floor(r*22)), [84, 94, 112]))
    out.fill((y < 0.055) & (up > 0.5) & (sx < 0.04), [62, 70, 86])
    out.fill((y >= 0.035) & (y < 0.055) & (r > 0.462) & (up < 0.6), [150, 158, 170])
    door = turn(deg, 0, 60)
    out.fill((y > 0.055) & (y < 0.118) & (r < 0.440) & (np.abs(door) < 5.2) & (np.abs(door) > 0.5) & (up < 0.5), [255, 214, 130], 0.85)

    # two ledges in maple red hold the long row of windows
    out.fill((y > 0.150) & (y < 0.262), [40, 58, 86])
    pane, px = cell(deg, 5.0)
    lit = noise(pane, 3.0)
    glass = (y > 0.182) & (y < 0.236) & (np.abs(up) < 0.6) & (px > 0.14) & (px < 0.86)
    out.fill(glass, np.stack([250 - 14*lit, 214 - 26*lit, 138 - 34*lit], -1), 0.62 + 0.38*lit)
    out.fill(((y > 0.148) & (y < 0.178)) | ((y > 0.240) & (y < 0.266)), shaded(grain, [172, 44, 46]))

    # the upper wall: deep blue panels between cream piers, with a paler rail along the top
    panel, ax = cell(deg, 3.75); row, ay = cell(y - 0.266, 0.030)
    high = (y >= 0.266) & (y < 0.385) & (r > 0.395)
    out.fill(high, shaded(0.88 + 0.24*noise(panel, row, 1.0), [58, 98, 142]))
    out.fill(high & ((ax < 0.10) | (ay < 0.12)), [38, 66, 102])
    out.fill(high & (y > 0.330) & (r > 0.432), shaded(grain, [122, 156, 184]))
    out.fill((y > 0.266) & (y < 0.392) & pier, shaded(grain, [198, 184, 158]))
    out.fill(pier & (y > 0.345) & (y < 0.366) & (np.abs(up) < 0.4) & (r > 0.446), [255, 206, 116], 0.9)

    # the roof: twelve sails in two blues, seamed ring by ring, fading paler to the crown, under cream ribs
    roof = (y >= 0.372) & (r < 0.424)
    sail = np.floor((deg - 15) / 30); ring, ry = cell(r, 0.062)
    pale = np.clip(1.15 - r/0.42, 0, 1)[..., None]
    light = np.array([124, 166, 192]) * (1 - pale) + np.array([166, 196, 210]) * pale
    deep = np.array([50, 100, 144]) * (1 - pale) + np.array([90, 140, 176]) * pale
    sails = np.where(np.mod(sail, 2)[..., None] == 0, light, deep) * (0.95 + 0.10*noise(ring, sail*3 + np.floor(turn(deg, 0, 30)/10 + 0.5)))[..., None]
    out.fill(roof, sails)
    out.fill(roof & ((ry < 0.07) | (np.abs(turn(deg, 5, 10))*np.pi/180*r < 0.0020)), sails * 0.72)
    out.fill((y >= 0.372) & rib & (r < 0.47) & (r > 0.09), shaded(grain, [204, 190, 164]))
    out.fill((y > 0.40) & (r <= 0.098), shaded(grain, [204, 190, 164]))
    out.fill((y > 0.40) & (r < 0.080), [172, 44, 46])
    # its underside is never seen
    out.fill((up < -0.85) & (y < 0.02), [40, 44, 54])
    return out


def paint_tower(pos, nor, have):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    up = nor[..., 1]; r = np.hypot(x, z); deg = np.degrees(np.arctan2(x, z))
    sz = z - 0.020  # the shaft stands a little forward of the model's middle
    sr = np.hypot(x, sz); sdeg = np.degrees(np.arctan2(x, sz))
    out = Paint(have)
    grain = 0.97 + 0.06*noise(np.floor(x*220), np.floor(z*220), np.floor(y*220))

    # the shaft and its three legs: warm concrete poured ring by ring, darker towards the water
    pour, py = cell(y, 0.040)
    tone = (0.74 + 0.34*np.clip(y/0.6, 0, 1)) * (0.96 + 0.08*noise(pour, 2.0)) * grain
    out.fill(have, shaded(tone, [176, 158, 134]))
    out.fill((py < 0.055) & (np.abs(up) < 0.7) & (y < 0.6), shaded(tone, [132, 117, 100]))
    # a dark channel up each flat side between the legs, with a line of red light in it, as the tower wears at night
    side = np.abs(np.sin(np.radians(turn(sdeg, 0, 120)))) * sr
    facing = np.abs(turn(sdeg, 0, 120)) < 40
    out.fill(facing & (side < 0.0120) & (y > 0.150) & (y < 0.592), shaded(tone, [82, 90, 112]))
    out.fill(facing & (side < 0.0038) & (y > 0.170) & (y < 0.578), [236, 52, 46], 0.85)
    # the feet
    out.fill(y < 0.034, shaded(grain, [96, 100, 112]))

    out.fill(y > 0.640, [70, 84, 108])  # gaps between the rings above
    # the pod: blue below, a row of windows, a maple-red roof
    ring = r > 0.076
    out.fill((y > 0.585) & (y < 0.640) & ring, shaded(grain, [150, 162, 178]))
    out.fill((y > 0.640) & (y < 0.6635) & ring, shaded(grain, [30, 92, 160]))
    out.fill((y > 0.6635) & (y < 0.6925) & ring, [38, 54, 82])
    pane, px = cell(deg, 12.0); lit = noise(pane, 5.0)
    out.fill((y > 0.667) & (y < 0.689) & ring & (np.abs(up) < 0.6) & (px > 0.13) & (px < 0.87), np.stack([252 - 12*lit, 216 - 24*lit, 142 - 34*lit], -1), 0.66 + 0.34*lit)
    out.fill((y > 0.6925) & (y < 0.7230) & ring, shaded(grain, [178, 42, 46]))
    seam, qx = cell(deg, 15.0)
    out.fill((y > 0.700) & (up > 0.6) & (qx < 0.08) & ring, [128, 32, 40])
    out.fill((y >= 0.7230) & (y < 0.748), shaded(grain, [120, 134, 154]))
    # the neck and the two rings of the upper deck
    out.fill((y >= 0.748) & (y < 0.785), shaded(grain, [168, 152, 130]))
    out.fill((y >= 0.785) & (y < 0.850) & (r > 0.045), shaded(grain, [40, 104, 168]))
    out.fill((y >= 0.785) & (y < 0.850) & (r <= 0.045), shaded(grain, [94, 108, 130]))
    # the mast: red and cream bands, a red lamp at the top
    band = np.floor((y - 0.850) / 0.0235)
    mast = (y >= 0.850) & (r < 0.05)
    out.fill(mast, np.where(np.mod(band, 2)[..., None] == 0, [208, 200, 186], [186, 44, 46]) * grain[..., None])
    out.fill(y > 0.968, [255, 44, 40], 0.9)
    return out


kit = os.path.join(folder, 'toronto.mlk')
webp = os.path.join(folder, 'toronto.webp')
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', webp, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], check=True, capture_output=True).stdout
img = np.frombuffer(raw, np.uint8).reshape(N, N, 4).astype(np.float32)
for name, painter, reach in (('stadium', paint_stadium, 0.12), ('cn_tower', paint_tower, 0.07)):
    model = kit_model(kit, name)
    pos, nor, have = spots(name, *model)
    out = painter(pos, nor, have)
    x0, y0 = TILES[name]
    open_sky = corner_shade(name, *model, reach)[y0:y0 + TILE, x0:x0 + TILE]
    shade = np.repeat(np.repeat(0.42 + 0.58*open_sky, FINE, 0), FINE, 1)
    # lamps and windows keep their light; everything else takes the corners' shade
    fine = np.dstack([out.rgb * np.where(out.glow > 0, 1, shade)[..., None], 255*(0.5 + 0.5*out.glow)])
    blocks = lambda v: v.reshape(TILE, FINE, TILE, FINE, -1).sum((1, 3))
    share = blocks(have.astype(float))
    new = blocks(fine * have[..., None]) / np.maximum(1, share)
    # carry the colours past each island, so no old colour shows at its seams or in the far copies
    done = share[..., 0] > 0
    for _ in range(8):
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(done, step, axis)
            add = near & ~done
            new[add] = np.roll(new, step, axis)[add]
            done |= add
    img[y0:y0 + TILE, x0:x0 + TILE][done] = new[done]
    print('painted', name, int(have.sum()))
# rounded, not cut off: a wall's alpha of 127.5 must be stored as 128, since less than one half means shade
with tempfile.TemporaryDirectory() as tmp:
    png = os.path.join(tmp, 'toronto.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{N}x{N}', '-i', '-', png], input=np.rint(img.clip(0, 255)).astype(np.uint8).tobytes(), check=True)
    # no -sharp_yuv: on a picture that was a WebP already it moves every other model's colours three times as far
    subprocess.run(['cwebp', '-quiet', '-q', '90', '-m', '6', '-exact', '-metadata', 'none', png, '-o', webp], check=True)
