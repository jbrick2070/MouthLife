"""Models the toothbrush head of the VR cab by script and paints its picture (`vr_cab_brush_head`, docs/vr-assets.md).

blender --background --factory-startup --disable-autoexec --python scripts/quest/makeBrushHead.py -- --out <dir>

It writes vr_cab_brush_head.glb and .png; convert() of scripts/quest/convertProps.mjs packs the first into the app's
.mlp, and `cwebp -q 88 -m 6` the second into its .webp.

The shapes are distance functions, so every edge is smooth by construction and each corner of the game model takes
the exact direction of the true surface. The model itself is laid out by hand: rings that follow the outline, so the
silhouette stays round where the pilot sees it. Metres. Blender axes: x right, y forward (away from the pilot), z up;
the origin is the middle of the bristle field on the head's underside. glTF gets x right, y up, -z forward.
"""
import argparse
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

parser = argparse.ArgumentParser()
parser.add_argument("--out", type=Path, required=True)
parser.add_argument("--size", type=int, default=512)
parser.add_argument("--around", type=int, default=84)
parser.add_argument("--look", type=int, default=0, help="1: also render two pictures of it")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
args.out.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------- the shapes, as distance functions
HALF_W, HALF_D, CORNER = 0.292, 0.163, 0.126    # the white plate's outline (the rubber adds the rest)
NECK_HALF = 0.048                                # the neck's radius
NECK_Z = 0.046                                   # the neck's axis above the underside
NECK_END = -0.292                                # where the collar's middle sits
RUB_OFF, RUB_Z, RUB_W, RUB_H = -0.003, 0.029, 0.0275, 0.0255
PAD_Y, PAD_W, PAD_D, PAD_R, PAD_UP = 0.016, 0.152, 0.086, 0.056, 0.0065
RIDGES = ((-0.046, 0.094), (0.0, 0.106), (0.046, 0.094))
RIDGE_R, RIDGE_BOW = 0.0125, -0.22


def rounded_box2(x, y, hx, hy, r):
    qx, qy = np.abs(x) - (hx - r), np.abs(y) - (hy - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def plan(x, y):
    """The whole outline seen from above: the plate and the shoulder that flares out of the neck."""
    plate = rounded_box2(x, y, HALF_W, HALF_D, CORNER)
    neck = rounded_box2(x, y + 0.24, NECK_HALF, 0.17, 0.04)
    return smin(plate, neck, 0.15)


def body(x, y, z):
    """The pearl back: a domed pillow that runs into a round neck."""
    e = np.clip(1 - (x / 0.40) ** 2 - (y / 0.30) ** 2, 0, 1)
    crown = 0.022 * e * e * (3 - 2 * e)
    d2 = plan(x, y) + 0.006
    r = 0.040
    top = 0.078 + crown
    wx, wz = d2 + r, np.abs(z - (top * 0.5 + 0.004)) - (top * 0.5 - 0.004) + r
    slab = np.minimum(np.maximum(wx, wz), 0) + np.hypot(np.maximum(wx, 0), np.maximum(wz, 0)) - r
    return slab


def slim(y):
    """How full the bumper is: whole round the plate, slim by the time it slips under the collar."""
    t = np.clip((y + 0.275) / 0.125, 0, 1)
    return 0.30 + 0.70 * t * t * (3 - 2 * t)


def rubber(x, y, z):
    """The teal bumper: a soft round strip along the whole outline, ending under the collar."""
    d2 = plan(x, y) - RUB_OFF
    f = slim(y)
    d = (np.sqrt((d2 / (RUB_W * f)) ** 2 + ((z - RUB_Z) / (RUB_H * (0.55 + 0.45 * f))) ** 2) - 1) * RUB_H * f
    return np.maximum(d, -(y + 0.300))


def pad_plate(x, y, z):
    """The tongue cleaner's soft plate, a rubber pad that follows the back's dome."""
    shape = rounded_box2(x, y - PAD_Y, PAD_W, PAD_D, PAD_R)
    r = 0.004
    qx, qz = shape + r, body(x, y, z) - PAD_UP + r
    return np.minimum(np.maximum(qx, qz), 0) + np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) - r


def ridge(k):
    dy, half = RIDGES[k]

    def fn(x, y, z):
        yc = PAD_Y + dy + RIDGE_BOW * x * x
        along = np.maximum(np.abs(x) - half, 0)
        up = body(x, y, z) - PAD_UP + 0.002
        return np.sqrt((y - yc) ** 2 + along ** 2 + up ** 2) - RIDGE_R
    return fn


def collar(x, y, z):
    """The coral ring where the neck enters, with a soft lip."""
    radial = np.hypot(x, z - NECK_Z)
    r = 0.010
    qx, qy = np.abs(radial - 0.0505) - 0.0145 + r, np.abs(y - NECK_END) - 0.0265 + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def underside(x, y, z):
    return np.maximum(plan(x, y) + 0.010, np.abs(z - 0.012) - 0.010)


def everything(x, y, z):
    d = np.minimum(body(x, y, z), rubber(x, y, z))
    d = np.minimum(d, pad_plate(x, y, z))
    for k in range(3):
        d = np.minimum(d, ridge(k)(x, y, z))
    return np.minimum(d, collar(x, y, z))


def gradient(fn, p, e=4e-4):
    g = np.stack([fn(*(p + d).T) - fn(*(p - d).T) for d in np.eye(3) * e], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def gradient2(p, e=4e-4):
    x, y = p.T
    g = np.stack([plan(x + e, y) - plan(x - e, y), plan(x, y + e) - plan(x, y - e)], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def top_of(fn, x, y, hi=0.14, lo=0.02):
    """The height of a solid's upper surface over (x, y)."""
    a, b = np.full_like(x, hi), np.full_like(x, lo)
    steps = np.linspace(hi, lo, 121)
    found = np.full_like(x, lo)
    done = np.zeros(len(x), bool)
    for s in steps:
        hit = (fn(x, y, np.full_like(x, s)) < 0) & ~done
        found[hit] = s
        done |= hit
    a, b = found + (hi - lo) / 120, found.copy()
    for _ in range(24):
        m = (a + b) / 2
        inside = fn(x, y, m) < 0
        b = np.where(inside, m, b)
        a = np.where(inside, a, m)
    return (a + b) / 2


# ---------------------------------------------------------------- the outline, evenly walked and mirrored
def outline(count):
    """`count` points on plan == 0 going round from the middle of the neck's end, left and right mirrored."""
    angle = np.linspace(math.pi / 2, -math.pi / 2, 4001)   # front middle, over the right side, to the neck's end
    radius = np.full_like(angle, 0.0)
    for r in np.linspace(0.6, 0.02, 581):
        inside = (plan(r * np.cos(angle), r * np.sin(angle)) < 0) & (radius == 0)
        radius[inside] = r
    lo, hi = radius.copy(), radius + 0.001
    for _ in range(24):
        m = (lo + hi) / 2
        inside = plan(m * np.cos(angle), m * np.sin(angle)) < 0
        lo, hi = np.where(inside, m, lo), np.where(inside, hi, m)
    p = np.stack([lo * np.cos(angle), lo * np.sin(angle)], 1)
    stop = np.nonzero(p[:, 1] < NECK_END)[0]
    end = stop[np.nonzero(stop > 2000)[0][0]]
    p = p[:end + 1]
    seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
    t = np.diff(p, axis=0) / seg[:, None]
    bend = np.concatenate([[0], np.arccos(np.clip((t[1:] * t[:-1]).sum(1), -1, 1))])
    # more corners where the outline turns
    weight = seg + 0.075 * bend
    walk = np.concatenate([[0], np.cumsum(weight)])
    want = np.linspace(0, walk[-1], count // 2 + 1)
    half = np.stack([np.interp(want, walk, p[:, a]) for a in (0, 1)], 1)
    half[0, 0] = 0
    left = half[::-1][:-1] * [-1, 1]
    return np.concatenate([left, half])   # an open line from the neck's left side round the front to its right side


def offset_points(base, offset):
    """The outline's points moved in or out until plan == offset (or as deep as the middle line lets them)."""
    p = base.copy()
    for _ in range(400):
        d = plan(*p.T) - offset
        move = np.clip(d, -0.002, 0.002)
        if np.abs(move).max() < 1e-6:
            break
        q = p - gradient2(p) * move[:, None]
        # past the middle line the way back points the other way: stay on it
        crossed = np.sign(q[:, 0]) * np.sign(base[:, 0]) < 0
        q[crossed, 0] = 0
        better = (np.abs(plan(*q.T) - offset) <= np.abs(d) + 1e-9)
        p = np.where(better[:, None], q, p)
        if not better.any():
            break
    p[:, 1] = np.maximum(p[:, 1], NECK_END)
    return p


verts, norms, uvs, faces, tags = [], [], [], [], []
PART = {"body": 0, "rubber": 1, "pad": 2, "collar": 3, "socket": 4, "under": 5, "ridge": 6}
SIZE = args.size


def push(p, n, uv):
    start = sum(len(v) for v in verts)
    verts.append(np.asarray(p, float))
    norms.append(np.asarray(n, float))
    uvs.append(np.asarray(uv, float))
    return start


def strip(a, b, count, part, closed=False, flip=False):
    for j in range(count - (0 if closed else 1)):
        k = (j + 1) % count
        q = [(a + j, a + k, b + k), (a + j, b + k, b + j)]
        for t in q:
            faces.append(t[::-1] if flip else t)
            tags.append(part)


# The picture's plan (pixels of a 512 sheet): the back seen from above fills the top; strips below it.
S = 800.0
TOP_X, TOP_Y = 256.0, 6 + (HALF_D + 0.022) * S


def uv_top(x, y):
    return np.stack([(TOP_X + x * S) / 512, 1 - (TOP_Y - y * S) / 512], 1)


base_line = outline(args.around)
n2 = gradient2(base_line)
COUNT = len(base_line)

# -- the pearl back: rings from the rubber's edge up over the round shoulder to the middle line
rings = [(-0.0062, 0.044), (-0.0090, None), (-0.0155, None), (-0.0260, None), (-0.0430, None)]
prev = None
ref = offset_points(base_line, -0.043)
last_p3 = None
stretch = {}
ring_points = []
for off, z in rings:
    p2 = offset_points(base_line, off)
    zz = np.full(COUNT, z) if z is not None else top_of(body, p2[:, 0], p2[:, 1])
    ring_points.append(np.column_stack([p2, zz]))
# the picture is unrolled a little at the round shoulder, so its steep part gets its own pixels
k_ref = 4
unroll = np.zeros((len(rings), COUNT))
for k in range(k_ref - 1, -1, -1):
    unroll[k] = unroll[k + 1] + np.linalg.norm(ring_points[k] - ring_points[k + 1], axis=1)
nr = gradient2(ref)
starts = []
for k, p in enumerate(ring_points):
    if k < k_ref:
        flat = ref + nr * np.minimum(unroll[k], 0.066)[:, None] * 0.94
        flat[:, 1] = np.maximum(flat[:, 1], NECK_END - 0.004)
    else:
        flat = p[:, :2]
    starts.append(push(p, gradient(body, p), uv_top(flat[:, 0], flat[:, 1])))
for a, b in zip(starts, starts[1:]):
    strip(a, b, COUNT, PART["body"], flip=True)
# inside the round shoulder: one flat filling (no seam down the middle), with a few corners of its own so it follows the dome
rim = ring_points[-1][:, :2]
inner = [q for q in offset_points(base_line, -0.085)[::3] if plan(*q) < -0.070]
inner += [q for q in offset_points(base_line, -0.125)[::5] if plan(*q) < -0.112]
inner += [(0.0, y) for y in np.linspace(-0.255, -0.105, 5)] + [(x, 0.0) for x in np.linspace(-0.14, 0.14, 7)]
flat = [Vector(q) for q in rim] + [Vector(q) for q in inner]
loop = [(j, (j + 1) % len(rim)) for j in range(len(rim))]
out_v, _, out_f, orig, _, _ = delaunay_2d_cdt(flat, loop, [], 1, 1e-5)
p2 = np.array([tuple(v) for v in out_v])
p = np.column_stack([p2, top_of(body, p2[:, 0], p2[:, 1])])
a = push(p, gradient(body, p), uv_top(p2[:, 0], p2[:, 1]))
for f in out_f:
    middle = p2[list(f)].mean(0)
    # nothing is drawn under the rubber pad
    if all(rounded_box2(p2[i, 0], p2[i, 1] - PAD_Y, PAD_W, PAD_D, PAD_R) < -0.006 for i in f):
        continue
    faces.append(tuple(a + i for i in f))
    tags.append(PART["body"])

# -- the teal bumper: a round strip, its two halves share one row of the picture (they mirror each other)
walk = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(base_line, axis=0), axis=1))])
row = np.abs(walk - walk[-1] / 2) / (walk[-1] / 2)
angles = np.radians([-58, -14, 26, 66, 106, 150])
starts = []
for k, a in enumerate(angles):
    full = slim(base_line[:, 1])
    p2 = offset_points(base_line, RUB_OFF + RUB_W * full * math.sin(a))
    p = np.column_stack([p2, RUB_Z + RUB_H * (0.55 + 0.45 * full) * math.cos(a)])
    uv = np.column_stack([(8 + row * 496) / 512, np.full(COUNT, 1 - (400 + 6 + 48 * k / (len(angles) - 1)) / 512)])
    starts.append(push(p, gradient(rubber, p), uv))
for a, b in zip(starts, starts[1:]):
    strip(a, b, COUNT, PART["rubber"])

# -- the tongue cleaner: its plate and three ridges
N = 48
t = np.linspace(0, 2 * math.pi, 2881)
ray = np.zeros(len(t))
for r in np.linspace(0.2, 0.01, 400):
    ray[(rounded_box2(np.cos(t) * r, np.sin(t) * r, PAD_W, PAD_D, PAD_R) < 0) & (ray == 0)] = r
q = np.stack([np.cos(t) * ray, np.sin(t) * ray], 1)
seg = np.linalg.norm(np.diff(q, axis=0), axis=1)
corner = (np.abs(q[:-1, 0]) > PAD_W - PAD_R) & (np.abs(q[:-1, 1]) > PAD_D - PAD_R)
walked = np.concatenate([[0], np.cumsum(seg * np.where(corner, 2.6, 1.0))])
t = np.interp(np.linspace(0, walked[-1], N, endpoint=False), walked, t)


def pad_outline(inset):
    d = np.stack([np.cos(t), np.sin(t)], 1)
    lo, hi = np.zeros(N), np.full(N, 0.3)
    for _ in range(40):
        m = (lo + hi) / 2
        inside = rounded_box2(d[:, 0] * m, d[:, 1] * m, PAD_W, PAD_D, PAD_R) < -inset
        lo, hi = np.where(inside, m, lo), np.where(inside, hi, m)
    return d * lo[:, None] + [0, PAD_Y]


def on_skin(p2, up):
    """Points at a height over the pearl skin."""
    lifted = lambda x, y, z: body(x, y, z) - up
    return np.column_stack([p2, top_of(lifted, p2[:, 0], p2[:, 1])])


starts = []
for inset, up in ((0.0, -0.0025), (0.0, PAD_UP - 0.004), (0.0012, PAD_UP - 0.0012), (0.004, PAD_UP), (0.045, PAD_UP)):
    p = on_skin(pad_outline(inset), up)
    grow = 0.004 if up < 0 else 0
    centre = p[:, :2] - [0, PAD_Y]
    flat = p[:, :2] + centre / np.linalg.norm(centre, axis=1, keepdims=True) * grow
    n = gradient(pad_plate, p) if up > 0 else gradient(pad_plate, on_skin(pad_outline(0.0), 0.0015))
    starts.append(push(p, n, uv_top(flat[:, 0], flat[:, 1])))
for a, b in zip(starts, starts[1:]):
    strip(a, b, N, PART["pad"], closed=True)
mid = on_skin(np.array([[0.0, PAD_Y]]), PAD_UP)
c = push(mid, gradient(pad_plate, mid), uv_top(mid[:, 0], mid[:, 1]))
for j in range(N):
    faces.append((starts[-1] + j, starts[-1] + (j + 1) % N, c))
    tags.append(PART["pad"])

for k, (dy, half) in enumerate(RIDGES):
    fn = ridge(k)
    across = np.radians([-86, -45, 0, 45, 86])
    xs = np.linspace(-half, half, 10)
    starts = []

    def ridge_ring(x0, end):
        """A row of points over the ridge at x0; `end` leans it out into the round tip (radians)."""
        out = []
        for a in across:
            lean = math.cos(a) * math.sin(end) if end else 0
            xx = x0 + RIDGE_R * lean
            yy = PAD_Y + dy + RIDGE_BOW * xx * xx + RIDGE_R * math.sin(a)
            up = PAD_UP - 0.002 + RIDGE_R * math.cos(a) * math.cos(end)
            out.append((xx, yy, up))
        return np.array(out)

    rows = [ridge_ring(-half, -math.radians(80)), ridge_ring(-half, -math.radians(42))]
    rows += [ridge_ring(x, 0) for x in xs]
    rows += [ridge_ring(half, math.radians(42)), ridge_ring(half, math.radians(80))]
    for r in rows:
        p = np.concatenate([on_skin(r[i:i + 1, :2], r[i, 2]) for i in range(len(r))])
        starts.append(push(p, gradient(fn, p), uv_top(p[:, 0], p[:, 1])))
    for a, b in zip(starts, starts[1:]):
        strip(a, b, len(across), PART["ridge"], flip=True)

# -- the coral collar and the dark socket the arm slides into
N = 30
ang = np.linspace(0, 2 * math.pi, N + 1)
r0, r1, h = 0.036, 0.065, 0.0265
profile = [(r0, h - 0.003), (r0 + 0.006, h), (r1 - 0.009, h), (r1 - 0.0028, h - 0.0030), (r1, h - 0.0100), (r1, -h + 0.0100), (r1 - 0.0028, -h + 0.0030), (r1 - 0.009, -h), (r0 + 0.006, -h), (r0, -h + 0.004)]
length = np.concatenate([[0], np.cumsum([math.dist(a, b) for a, b in zip(profile, profile[1:])])])
starts = []
for (r, dy), s in zip(profile, length):
    p = np.column_stack([np.sin(ang) * r, np.full(N + 1, NECK_END + dy), NECK_Z + np.cos(ang) * r])
    uv = np.column_stack([(8 + ang / (2 * math.pi) * 330) / 512, np.full(N + 1, 1 - (466 + 40 * s / length[-1]) / 512)])
    starts.append(push(p, gradient(collar, p), uv))
for a, b in zip(starts, starts[1:]):
    strip(a, b, N + 1, PART["collar"])
starts = []
for r, dy in ((r0 + 0.001, -h + 0.004), (r0 - 0.003, -h + 0.018), (0.0, -h + 0.020)):
    p = np.column_stack([np.sin(ang) * r, np.full(N + 1, NECK_END + dy), NECK_Z + np.cos(ang) * r])
    uv = np.column_stack([(372 + np.sin(ang) * r * 500) / 512, 1 - (486 + np.cos(ang) * r * 500) / 512])
    starts.append(push(p, np.tile([0, -1, 0], (N + 1, 1)), uv))
for a, b in zip(starts, starts[1:]):
    strip(a, b, N + 1, PART["socket"])

# -- the underside the bristles grow from (one flat face, dark teal)
p2 = offset_points(base_line, -0.012)[::3]
p = np.column_stack([p2, np.full(len(p2), 0.004)])
a = push(p, np.tile([0, 0, -1], (len(p2), 1)), np.tile([[440 / 512, 1 - 486 / 512]], (len(p2), 1)))
c = push([[0, -0.03, 0.004]], [[0, 0, -1]], [[440 / 512, 1 - 486 / 512]])
for j in range(len(p2) - 1):
    faces.append((a + j, a + j + 1, c))
    tags.append(PART["under"])

V, NRM, UV = np.concatenate(verts), np.concatenate(norms), np.concatenate(uvs)
F, T = np.array(faces), np.array(tags)
# drop the empty triangles of the middle line, and make every face look the way its corners do
edge = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
area = np.linalg.norm(edge, axis=1) / 2
keep = area > 2e-7
F, T, edge = F[keep], T[keep], edge[keep]
back = (edge * NRM[F].sum(1)).sum(1) < 0
F[back] = F[back][:, ::-1]
print("PARTS", {k: int((T == v).sum()) for k, v in PART.items()}, "turned", int(back.sum()), "total", len(F))

# ---------------------------------------------------------------- the picture
BIG = SIZE * 3
pos = np.zeros((BIG, BIG, 3))
nor = np.zeros((BIG, BIG, 3))
who = -np.ones((BIG, BIG), int)
for f, part in zip(F, T):
    q = UV[f] * BIG
    lo = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0)
    hi = np.minimum(np.ceil(q.max(0)).astype(int) + 1, BIG - 1)
    gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
    px, py = gx + 0.5, gy + 0.5
    (x0, y0), (x1, y1), (x2, y2) = q
    det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if abs(det) < 1e-9:
        continue
    a = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / det
    b = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / det
    c = 1 - a - b
    ok = (a >= -0.001) & (b >= -0.001) & (c >= -0.001)
    w = np.stack([a[ok], b[ok], c[ok]], 1)
    pos[gy[ok], gx[ok]] = w @ V[f]
    nor[gy[ok], gx[ok]] = w @ NRM[f]
    who[gy[ok], gx[ok]] = part


def lin(h):
    c = np.array([((h >> s) & 255) / 255 for s in (16, 8, 0)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


mask = who >= 0
P, N3, W = pos[mask], nor[mask], who[mask]
N3 /= np.maximum(np.linalg.norm(N3, axis=1, keepdims=True), 1e-9)
# soft shade from the shapes themselves: how much closer the nearest surface is than open air would be
def ridges(x, y, z):
    return np.minimum(np.minimum(ridge(0)(x, y, z), ridge(1)(x, y, z)), ridge(2)(x, y, z))


SOLIDS = {"body": body, "rubber": rubber, "pad": pad_plate, "ridge": ridges, "collar": collar}
shade = np.zeros(len(P))
for i, weight in ((1, 0.34), (2, 0.26), (3, 0.19), (4, 0.13), (5, 0.08)):
    h = 0.0050 * i ** 1.35
    q = P + N3 * h
    for name, number in PART.items():
        me = W == number
        if not me.any():
            continue
        near = np.full(me.sum(), 1.0)
        for other, solid in SOLIDS.items():
            if other != name:
                near = np.minimum(near, solid(*q[me].T))
        shade[me] += weight * np.clip(1 - near / h, 0, 1)
shade[W == PART["socket"]] = 0.4
# bright, worn-soft edges: where the solid is thin behind the surface
q = P - N3 * 0.007
sharp = np.clip(everything(*q.T) / 0.007 + 1, 0, 1)

colour = np.zeros((len(P), 3))
sel = W == PART["body"]
# pearl: a cool blue-white that warms toward rose on one side and mint on the other, never plain white
x, y, z = P[sel].T
pearl = np.tile(lin(0xF0F4F8), (sel.sum(), 1))
rose, mint = lin(0xF8EDF1), lin(0xE5F5F4)
turn = np.clip(0.5 + 1.5 * x + 0.9 * y, 0, 1)[:, None]
tint = rose * (1 - turn) + mint * turn
pearl = pearl * 0.45 + tint * 0.55
# a thin cyan light band on the neck, just before the collar: the arm's own glowing ring, repeated
band = np.exp(-((y - (NECK_END + 0.046)) / 0.0062) ** 4)[:, None]
pearl = pearl * (1 - band) + lin(0x4FE3F2) * band
colour[sel] = pearl
sel = W == PART["rubber"]
low_down = np.clip((RUB_Z + 0.012 - P[sel][:, 2]) / 0.05, 0, 1)[:, None]
colour[sel] = lin(0x14AE9C) * (1 - low_down) + lin(0x0B7F78) * low_down
sel = (W == PART["pad"]) | (W == PART["ridge"])
lift = np.clip((body(*P[sel].T) - PAD_UP) / 0.0105, 0, 1)[:, None]
colour[sel] = lin(0x0FA392) * (1 - lift) + lin(0x34CDB9) * lift
colour[W == PART["collar"]] = lin(0xFF8A70)
colour[W == PART["socket"]] = lin(0x17233B)
colour[W == PART["under"]] = lin(0x0A5F5A)

dark = np.clip(shade * 1.15, 0, 1)[:, None]
colour = colour * (1 - dark * np.array([0.70, 0.60, 0.52]))
lighter = np.select([W == PART["body"], W == PART["rubber"], W == PART["socket"]], [0.04, 0.05, 0.0], 0.16)
colour = colour + (1 - colour) * (sharp * lighter)[:, None]
picture = np.zeros((BIG, BIG, 3))
picture[mask] = colour
# let the colours run past the pieces' edges, so nothing bleeds in from the gaps between them
filled = mask.copy()
for _ in range(30):
    grown = np.zeros_like(picture)
    votes = np.zeros((BIG, BIG))
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        near = np.roll(filled, (dy, dx), (0, 1))
        grown += np.roll(picture, (dy, dx), (0, 1)) * near[..., None]
        votes += near
    new = ~filled & (votes > 0)
    picture[new] = grown[new] / votes[new][:, None]
    filled |= new
picture[~filled] = lin(0x7FB9B8)
small = picture.reshape(SIZE, 3, SIZE, 3, 3).mean((1, 3))
encoded = np.where(small <= 0.0031308, small * 12.92, 1.055 * np.power(np.maximum(small, 1e-9), 1 / 2.4) - 0.055)

# ---------------------------------------------------------------- into Blender, out as GLB
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
image = bpy.data.images.new("vr_cab_brush_head", SIZE, SIZE, alpha=False)
rgba = np.ones((SIZE, SIZE, 4), dtype=np.float32)
rgba[..., :3] = encoded
image.pixels.foreach_set(rgba.ravel())
image.file_format = "PNG"
image.filepath_raw = str(args.out / "vr_cab_brush_head.png")
image.save()
image.pack()

mesh = bpy.data.meshes.new("vr_cab_brush_head")
mesh.from_pydata(V.tolist(), [], F.tolist())
mesh.uv_layers.new(name="UVMap")
mesh.uv_layers[0].uv.foreach_set("vector", UV[F.ravel()].astype(np.float32).ravel())
for poly in mesh.polygons:
    poly.use_smooth = True
mesh.normals_split_custom_set_from_vertices([tuple(v) for v in NRM / np.maximum(np.linalg.norm(NRM, axis=1, keepdims=True), 1e-9)])
obj = bpy.data.objects.new("vr_cab_brush_head", mesh)
scene.collection.objects.link(obj)
paint = bpy.data.materials.new("vr_cab_brush_head")
paint.use_nodes = True
tree = paint.node_tree
texture = tree.nodes.new("ShaderNodeTexImage")
texture.image = image
principled = tree.nodes.get("Principled BSDF")
principled.inputs["Roughness"].default_value = 0.35
tree.links.new(texture.outputs["Color"], principled.inputs["Base Color"])
mesh.materials.append(paint)
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
lo, hi = V.min(0), V.max(0)
print("HEAD tris", len(F), "verts", len(V), "size", np.round(hi - lo, 4), "from", np.round(lo, 4), "to", np.round(hi, 4))
bpy.ops.export_scene.gltf(filepath=str(args.out / "vr_cab_brush_head.glb"), export_format="GLB", export_yup=True,
                          export_animations=False, export_tangents=False, use_selection=True)

if args.look:
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 40
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.42, 0.5, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.0
    sun.rotation_euler = (math.radians(35), math.radians(-25), 0)
    scene.collection.objects.link(sun)
    scene.render.resolution_x, scene.render.resolution_y = 1100, 760
    scene.view_settings.view_transform = "Standard"
    camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    for name, eye, at, fov in (("pilot", (0, -1.40, 0.95), (0, -0.04, 0.03), 32), ("threequarter", (0.62, -0.75, 0.55), (0, -0.05, 0.03), 42)):
        camera.location = eye
        camera.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        camera.data.angle = math.radians(fov)
        scene.render.filepath = str(args.out / f"look-{name}.png")
        bpy.ops.render.render(write_still=True)
