#!/usr/bin/env python3
"""Repaints City Hall's walls in Toronto's picture: blank concrete and ragged cyan strips became panels and windows.

The model's picture coordinates say which pixels are its walls, and its surface says which way each one faces:
the towers' inner faces get rows of windows, their outer faces ribbed panels with slits, the podium one band.
The alpha is the window light (0.5 + 0.5 x glow), as ride_atlas.py stores it. Run once, on a picture that has
not been repainted: run again after ride_atlas.py and convertRide.mjs make the city anew.

    <Blender's python, for numpy> scripts/quest/paint_city_hall.py src/quest/assets/ride
    <Blender's python, for numpy> scripts/quest/paint_city_hall.py src/assets/models/cities
"""
import json
import os
import struct
import subprocess
import sys
import tempfile

import numpy as np


def city_hall(path):
    """Positions, normals, picture coordinates and triangles of the full copy, from the packed kit."""
    data = open(path, 'rb').read()
    listed = struct.unpack_from('<I', data, 4)[0]
    base = (8 + listed + 3) // 4 * 4
    entry = next(e for e in json.loads(data[8:8 + listed]) if e['name'] == 'city_hall')
    m = data[base + entry['offset']:base + entry['offset'] + entry['bytes']]
    n, count, _, flags = struct.unpack_from('<IIII', m, 8)
    low = np.array(struct.unpack_from('<3f', m, 24))
    high = np.array(struct.unpack_from('<3f', m, 36))
    p = low + np.frombuffer(m, '<u2', n * 3, 48).reshape(n, 3) / 65535 * (high - low)
    normals = np.frombuffer(m, np.int8, n * 3, 48 + n * 6).reshape(n, 3) / 127
    uv = np.frombuffer(m, '<u2', n * 2, 48 + n * 12).reshape(n, 2) / 65535
    body = 48 + n * 12 + n * 4 + (n if flags & 1 else 0)
    triangles = np.frombuffer(m, '<u2', count, body + body % 2).reshape(-1, 3)
    return p, normals, uv, triangles


folder = sys.argv[1]
N = 2048
P, VN, UV, I = city_hall(os.path.join(folder, 'toronto.mlk'))
UV = UV * N
webp = os.path.join(folder, 'toronto.webp')
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', webp, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], check=True, capture_output=True).stdout
img = np.frombuffer(raw, np.uint8).reshape(N, N, 4).astype(np.float32)
pos = np.zeros((N, N, 3)); nor = np.zeros((N, N, 3)); have = np.zeros((N, N), bool)
for tri in I:
    a, b, c = UV[tri]
    d = (b[1]-c[1])*(a[0]-c[0]) + (c[0]-b[0])*(a[1]-c[1])
    if abs(d) < 1e-9: continue
    x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
    xs, ys = np.meshgrid(np.arange(max(0, x0), min(N, x1+1)) + 0.5, np.arange(max(0, y0), min(N, y1+1)) + 0.5)
    w0 = ((b[1]-c[1])*(xs-c[0]) + (c[0]-b[0])*(ys-c[1])) / d
    w1 = ((c[1]-a[1])*(xs-c[0]) + (a[0]-c[0])*(ys-c[1])) / d
    w2 = 1 - w0 - w1
    m = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
    if not m.any(): continue
    yy, xx = ys[m].astype(int), xs[m].astype(int)
    W = np.stack([w0[m], w1[m], w2[m]], 1)
    pos[yy, xx] = W @ P[tri]; nor[yy, xx] = W @ VN[tri]; have[yy, xx] = True
nor /= np.maximum(1e-6, np.linalg.norm(nor, axis=2, keepdims=True))
x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
ang = np.arctan2(x, z)
r = np.hypot(x, z)
wall = have & (np.abs(nor[..., 1]) < 0.55)
# the towers' inner faces look back at the middle: glass; their outer faces are ribbed concrete
inner = wall & ((nor[..., 0]*x + nor[..., 2]*z) < -0.05*r) & (y > 0.10)
outer = wall & ~inner & (y > 0.10)
low = wall & (y <= 0.10)

def cell(v, step):
    k = v / step
    return np.floor(k), k - np.floor(k)
floor, fy = cell(y, 0.040)
bay, bx = cell(ang, np.radians(7.5))
rib, rx = cell(ang, np.radians(11.25))
rnd = np.abs(np.sin(floor*127.1 + bay*311.7) * 43758.5453) % 1.0
tone = np.abs(np.sin(floor*269.5 + rib*183.3) * 43758.5453) % 1.0

out = img.copy()
def fill(mask, rgb, glow=0.0):
    rgb = np.broadcast_to(np.asarray(rgb, np.float32), (N, N, 3))
    out[..., :3][mask] = rgb[mask]
    out[..., 3][mask] = 255*(0.5 + 0.5*(np.broadcast_to(glow, (N, N))[mask]))

# concrete, panel by panel, with a joint at every floor pair and between the ribs
concrete = np.stack([186 + tone*18, 184 + tone*18, 178 + tone*18], -1)
fill(outer, concrete)
fill(outer & ((fy < 0.07) & (np.mod(floor, 2) == 0)), [150, 149, 146])
fill(outer & ((rx < 0.10) | (rx > 0.90)), [142, 141, 139])
fill(outer & (rx > 0.10) & (rx < 0.20), [214, 212, 206])
slit = outer & (rx > 0.46) & (rx < 0.60) & (fy > 0.22) & (fy < 0.78)
fill(slit, [72, 104, 118], np.where(rnd > 0.55, 0.85, 0.15))
# glass: a row of windows to each floor, white sills and mullions between
fill(inner, [196, 200, 200])
pane = inner & (fy > 0.24) & (fy < 0.90) & (bx > 0.10) & (bx < 0.92)
glass = np.stack([64 + rnd*34, 112 + rnd*34, 132 + rnd*30], -1)
fill(pane, glass, np.where(rnd > 0.42, 0.55 + 0.45*((rnd*7) % 1.0), 0.08))
fill(pane & (fy > 0.80), [110, 150, 166], 0.08)
# the podium and the council chamber: stone with one band of tall windows
fill(low, [178, 176, 170])
lb, lx = cell(ang, np.radians(4.0))
fill(low & (y > 0.03) & (y < 0.078) & (lx > 0.25) & (lx < 0.80), [70, 100, 114], 0.6)
# flat tops: a little less white, so the roofs do not burn
top = have & (np.abs(nor[..., 1]) >= 0.55)
out[..., :3][top] *= 0.86

# carry the colours a few pixels past each island, so no old colour shows at its seams
done = have.copy()
for _ in range(4):
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        near = np.roll(done, (dy, dx), (0, 1))
        add = near & ~done
        if not add.any(): continue
        out[add] = np.roll(out, (dy, dx), (0, 1))[add]
        done |= add
# City Hall's quarter of the atlas only: the other models keep every pixel (np.roll wraps round the edges)
out[1024:] = img[1024:]
out[:, 1024:] = img[:, 1024:]
print('painted', int(have.sum()), 'glass', int(inner.sum()), 'concrete', int(outer.sum()), 'low', int(low.sum()))
# rounded, not cut off: a wall's alpha of 127.5 must be stored as 128, since less than one half means shade
with tempfile.TemporaryDirectory() as tmp:
    png = os.path.join(tmp, 'toronto.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{N}x{N}', '-i', '-', png], input=np.rint(out.clip(0, 255)).astype(np.uint8).tobytes(), check=True)
    subprocess.run(['cwebp', '-quiet', '-q', '86', '-m', '6', '-sharp_yuv', '-exact', '-metadata', 'none', png, '-o', webp], check=True)
