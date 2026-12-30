#!/usr/bin/env python3
"""Paints the landmarks that came from their models in one pale or flat colour, where the endings fly close by them.

As in paint_city_hall.py, the model's picture coordinates say which pixels are which part, so every colour is chosen
from where that spot stands on the building. The soft shade in the corners (under ledges, beside ribs) is worked out
from the shape itself, by Blender's Cycles. The alpha is the window light (0.5 + 0.5 x glow), as ride_atlas.py stores it;
a vivid colour with light shines in its own colour, as signs do. Only Tokyo's round tower keeps some of its old paint
(its signs and windows), so run that one on a picture that has not been repainted; the others can run again.

    blender -b --factory-startup -P scripts/quest/paint_landmarks.py -- toronto src/quest/assets/ride
    blender -b --factory-startup -P scripts/quest/paint_landmarks.py -- toronto src/assets/models/cities

Cities: toronto, new_orleans, accra, tokyo.
"""
import json
import os
import struct
import subprocess
import sys
import tempfile

import bpy
import numpy as np

city, folder = sys.argv[sys.argv.index('--') + 1:][:2]
N = 2048
# each of these models has a square tile of the atlas to itself; nothing outside it changes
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


def spots(corner, p, normals, uv, triangles):
    """For every fine pixel of the tile that the model uses: where it stands and which way it faces."""
    pos = np.zeros((T, T, 3)); nor = np.zeros((T, T, 3)); have = np.zeros((T, T), bool)
    for tri in triangles:
        a, b, c = (uv[tri] * N - corner) * FINE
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


def paint_stadium(pos, nor, have, old):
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


def paint_tower(pos, nor, have, old):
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


def ramp(v, stops):
    """A colour for each value of `v`, straight between the (value, colour) stops."""
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [s[1][k] for s in stops]) for k in range(3)], -1)


def paint_trumpet(pos, nor, have, old):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    up = nor[..., 1]
    out = Paint(have)
    # polished brass: the sky, a bright low sun and the dark ground, as a round pipe mirrors them
    lean = up + 0.16*nor[..., 2] - 0.10*nor[..., 0]
    brass = [(-1.0, (120, 62, 16)), (-0.55, (168, 98, 26)), (-0.18, (96, 48, 12)), (0.02, (128, 70, 18)), (0.22, (226, 164, 54)),
             (0.42, (255, 226, 132)), (0.60, (240, 180, 66)), (0.85, (206, 140, 40)), (1.0, (222, 160, 56))]
    out.fill(have, ramp(lean, brass))
    # inside the bell: deep and warm
    inside = (x < -0.36) & (nor[..., 0] < -0.10)
    deep = np.clip((-0.36 - x)/0.14, 0, 1)
    out.fill(inside, ramp(deep, [(0, (66, 30, 8)), (0.6, (148, 84, 22)), (1, (214, 150, 50))]))
    out.fill((x < -0.486), [250, 214, 118])
    # rings where the pipes join, and round the three valves
    for at in (-0.300, -0.150, 0.235, 0.330):
        out.fill((np.abs(x - at) < 0.006) & (y > 0.20), [255, 232, 160])
        out.fill((np.abs(x - at - 0.010) < 0.004) & (y > 0.20), [96, 50, 14])
    valve = (x > -0.055) & (x < 0.160) & (z > -0.075) & (z < 0.005)
    for at in (0.030, 0.300, 0.335):
        out.fill(valve & (np.abs(y - at) < 0.006) & (np.abs(up) < 0.6), [255, 236, 170])
        out.fill(valve & (np.abs(y - at + 0.011) < 0.004) & (np.abs(up) < 0.6), [92, 48, 14])
    # silver stems with pearl buttons, and a silver mouthpiece
    silver = [(-1.0, (70, 78, 96)), (-0.1, (104, 112, 132)), (0.35, (226, 232, 240)), (0.7, (168, 178, 196)), (1.0, (190, 198, 212))]
    out.fill(valve & (y > 0.343), ramp(lean, silver))
    out.fill(valve & (y > 0.374) & (up > 0.6), [232, 226, 236])
    out.fill(x > 0.415, ramp(lean, silver))
    return out


def paint_superdome(pos, nor, have, old):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    r = np.hypot(x, z); deg = np.degrees(np.arctan2(x, z)); up = nor[..., 1]
    out = Paint(have)
    grain = 0.96 + 0.08*noise(np.floor(x*160), np.floor(z*160), np.floor(y*160))
    slab, sx = cell(deg, 6.0)
    # the terrace: warm stone slabs, and steps with a pale edge
    out.fill(have, shaded(grain * (0.92 + 0.16*noise(slab, np.floor(r*24))), [134, 112, 96]))
    out.fill((up > 0.6) & (y < 0.062) & (sx < 0.05), [98, 82, 74])
    out.fill((y > 0.030) & (y < 0.062) & (r > 0.440) & (up < 0.5), shaded(grain, [172, 148, 122]))
    # the ground floor: warm light between the columns, under a cream ledge
    pane, px = cell(deg, 5.0); lit = noise(pane, 4.0)
    out.fill((y >= 0.056) & (y < 0.106), shaded(grain, [182, 156, 122]))
    out.fill((y > 0.052) & (y < 0.074) & (np.abs(up) < 0.6) & (r < 0.432) & (px > 0.16) & (px < 0.84), np.stack([252 - 12*lit, 208 - 22*lit, 128 - 30*lit], -1), 0.55 + 0.4*lit)
    # the leaning wall: bronze panels, with the light lines the dome wears for Mardi Gras between them
    panel, ax = cell(deg, 9.0)
    wall = (y >= 0.106) & (y < 0.236) & (r > 0.335)
    rise = np.clip((y - 0.106)/0.13, 0, 1)
    bronze = np.array([112, 70, 48]) * (1 - rise[..., None]) + np.array([170, 116, 72]) * rise[..., None]
    out.fill(wall, bronze * (0.90 + 0.20*noise(panel, 7.0))[..., None])
    out.fill(wall & (np.abs(ax - 0.5) < 0.035), bronze * 0.62)
    line = wall & ((ax < 0.10) | (ax > 0.90)) & (y > 0.114) & (y < 0.226) & (np.abs(up) < 0.75)
    which = np.mod(np.floor(deg/9.0 + 0.5), 3)
    colours = np.select([which[..., None] == 0, which[..., None] == 1], [np.array([150, 62, 240]), np.array([250, 184, 36])], np.array([36, 186, 104]))
    out.fill(wall & ((ax < 0.16) | (ax > 0.84)), [58, 38, 40])
    out.fill(line, colours, 0.85)
    # the rim and the roof: sixteen sails of champagne gold round a pale crown
    out.fill((y >= 0.228) & (r > 0.318), shaded(grain, [204, 178, 134]))
    roof = (y >= 0.236) & (r <= 0.334)
    sail = np.floor(deg / 22.5); ring, ry = cell(r, 0.058)
    pale = np.clip(1.1 - r/0.33, 0, 1)[..., None]
    light = np.array([188, 150, 98]) * (1 - pale) + np.array([214, 186, 138]) * pale
    deep = np.array([148, 104, 66]) * (1 - pale) + np.array([184, 144, 96]) * pale
    sails = np.where(np.mod(sail, 2)[..., None] == 0, light, deep) * (0.95 + 0.10*noise(ring, sail))[..., None]
    out.fill(roof, sails)
    out.fill(roof & ((ry < 0.07) | (np.abs(turn(deg, 0, 22.5))*np.pi/180*r < 0.0035)), sails * 0.70)
    out.fill((y > 0.30) & (r < 0.086), shaded(grain, [92, 56, 128]))
    out.fill((y > 0.30) & (r < 0.070), shaded(grain, [214, 190, 146]))
    out.fill((up < -0.85) & (y < 0.02), [44, 38, 40])
    return out


def paint_memorial(pos, nor, have, old):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    r = np.hypot(x, z); deg = np.degrees(np.arctan2(x, z)); up = nor[..., 1]
    out = Paint(have)
    # marble: long soft veins that wander with the height
    wave = np.sin(x*31 + 4.0*np.sin(y*17 + z*9)) * np.sin(z*27 + 3.0*np.sin(y*23 + x*11))
    vein = np.clip(1 - np.abs(np.sin(y*19 + x*13 + z*15 + 2.2*wave))*7, 0, 1)
    block, by = cell(y, 0.072)
    marble = np.array([206, 184, 150]) * (0.95 + 0.07*wave)[..., None] * (1 - 0.20*vein)[..., None] * (0.95 + 0.08*noise(block, 3.0))[..., None]
    out.fill(have, marble)
    out.fill((y > 0.12) & (by < 0.045) & (np.abs(up) < 0.7), marble * 0.72)
    # the outer face of each of the wings: a bronze channel, as its carved border already frames
    wings = 6
    first = 0.0
    side = np.abs(np.sin(np.radians(turn(deg, first, 360/wings)))) * r
    outward = (nor[..., 0]*x + nor[..., 2]*z) > 0.35*np.maximum(1e-6, r)
    bronze = ramp(up + 0.3*nor[..., 2], [(-0.6, (104, 60, 24)), (0.0, (146, 90, 34)), (0.35, (212, 154, 66)), (0.8, (178, 118, 46))])
    out.fill((y > 0.185) & (y < 0.700) & outward & (side < 0.030), bronze)
    # under the arches the bronze shows warm
    inward = (nor[..., 0]*x + nor[..., 2]*z) < -0.35*np.maximum(1e-6, r)
    out.fill((y > 0.12) & (y < 0.60) & (inward | (up < -0.45)), shaded(0.96 + 0.08*wave, [164, 106, 54]))
    out.fill(y > 0.706, bronze)
    # the round steps: dark granite with pale treads, and a line of light under each edge
    step = (y < 0.108)
    out.fill(step, shaded(0.94 + 0.12*noise(np.floor(x*150), np.floor(z*150)), [92, 72, 66]))
    out.fill(step & (up > 0.6), marble * 0.84)
    for foot in (0.034, 0.066, 0.098):
        out.fill(step & (np.abs(up) < 0.5) & (np.abs(y - foot) < 0.0042) & (r > 0.38), [255, 200, 112], 0.8)
    # the floor: rings of red, gold and green stone round the wings, with a dark star of paving between
    floor = (y > 0.088) & (y < 0.135) & (up > 0.7)
    out.fill(floor, marble * 0.90)
    tile, tx = cell(deg, 7.5)
    for at, tone in ((0.398, (150, 42, 36)), (0.383, (206, 152, 50)), (0.368, (38, 104, 66))):
        out.fill(floor & (np.abs(r - at) < 0.0062), tone)
    out.fill(floor & (r < 0.355) & (tx < 0.05), marble * 0.70)
    out.fill(floor & (r < 0.150), shaded(0.95 + 0.05*wave, [58, 96, 104]))
    out.fill((up < -0.85) & (y < 0.02), [44, 40, 40])
    return out


def paint_round_tower(pos, nor, have, old):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    back = z + 0.033  # the porch in front puts the drum behind the model's middle
    r = np.hypot(x, back); deg = np.degrees(np.arctan2(x, back)); up = nor[..., 1]
    out = Paint(have)
    # the signs, their frames and the windows keep their paint and their light
    out.rgb[...] = old[..., :3]; out.glow[...] = np.clip(old[..., 3]/255*2 - 1, 0, 1)
    vivid = old[..., :3].max(-1) - old[..., :3].min(-1)
    bare = (vivid < 34) & (old[..., :3].min(-1) > 128)
    rise = np.clip(y, 0, 1)[..., None]
    plum = np.array([68, 64, 106]) * (1 - rise) + np.array([106, 110, 158]) * rise
    bay, bx = cell(deg, 5.0); row, by = cell(y, 0.034)
    out.fill(bare, plum * (0.94 + 0.12*noise(bay, row))[..., None])
    out.fill(bare & (np.abs(up) < 0.6) & (r > 0.29) & ((bx < 0.05) | (by < 0.06)), plum * 0.74)
    # some of the blue panes are lit rooms
    glass = (vivid >= 34) & (old[..., 2] > old[..., 0] + 24) & (old[..., 1] > old[..., 0]) & (y > 0.2)
    room = noise(np.floor((deg + 22.5)/45), np.floor((y - 0.235)/0.150), 2.0)
    out.fill(glass & (room > 0.45), [255, 206, 124], 0.72)
    # neon rings: rose under the big ledge, cyan along the roof's edge
    ledge = bare & (np.abs(up) < 0.55)
    out.fill(ledge & (r > 0.358) & (y > 0.150) & (y < 0.208), [66, 48, 104])
    out.fill(ledge & (r > 0.358) & (np.abs(y - 0.179) < 0.0085), [255, 64, 158], 0.85)
    out.fill(ledge & (r > 0.330) & (y > 0.820) & (y < 0.900), [60, 56, 112])
    out.fill(ledge & (r > 0.330) & (np.abs(y - 0.862) < 0.0085), [54, 214, 240], 0.85)
    # the roof: dark tiles, pale machines
    top = (y > 0.80) & (r < 0.315)
    out.fill(bare & top & (up > 0.6), [96, 96, 132])
    out.fill((y > 0.90) & bare & (r < 0.31), shaded(0.95 + 0.1*noise(np.floor(deg/20), np.floor(y*40)), [132, 134, 164]))
    return out


PAINTERS = {
    'toronto': (('stadium', paint_stadium, 0.12), ('cn_tower', paint_tower, 0.07)),
    'new_orleans': (('no_trumpet', paint_trumpet, 0.05), ('no_superdome', paint_superdome, 0.10)),
    'accra': (('ac_memorial', paint_memorial, 0.16),),
    'tokyo': (('tk_neon_b', paint_round_tower, 0.10),),
}
kit = os.path.join(folder, city + '.mlk')
webp = os.path.join(folder, city + '.webp')
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', webp, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], check=True, capture_output=True).stdout
img = np.frombuffer(raw, np.uint8).reshape(N, N, 4).astype(np.float32)
for name, painter, reach in PAINTERS[city]:
    model = kit_model(kit, name)
    x0, y0 = (int(v) for v in np.floor(model[2].min(0) * N / TILE) * TILE)
    assert (model[2].max(0) * N <= (x0 + TILE, y0 + TILE)).all(), name + ' does not keep to one tile'
    pos, nor, have = spots((x0, y0), *model)
    old = np.repeat(np.repeat(img[y0:y0 + TILE, x0:x0 + TILE], FINE, 0), FINE, 1)
    out = painter(pos, nor, have, old)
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
    png = os.path.join(tmp, 'city.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{N}x{N}', '-i', '-', png], input=np.rint(img.clip(0, 255)).astype(np.uint8).tobytes(), check=True)
    # no -sharp_yuv: on a picture that was a WebP already it moves every other model's colours three times as far
    subprocess.run(['cwebp', '-quiet', '-q', '90', '-m', '6', '-exact', '-metadata', 'none', png, '-o', webp], check=True)
