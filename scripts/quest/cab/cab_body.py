"""Builds vr_cab_body: HYDRA-1's moulded dash, sills and nose for the Quest edition, and their picture.

    blender -b --factory-startup -P scripts/quest/cab/cab_body.py -- <out dir> [--preview]

Writes vr_cab_body.mlp (the model, in cab metres: the eye at the origin, +x right, +y up, -z ahead) and
vr_cab_body.png (1024 x 1024; `cwebp -q 90` makes the shipped vr_cab_body.webp). Nothing is downloaded:
every shape below is made from numbers, and those that must match the game are the numbers in
src/quest/cockpit/cabParts.ts and cabControls.ts.

How it fits together:
  * Every surface is a grid of points (`grid`), usually turned on an axis (`lathe`), swept along a path
    (`tube`) or a flat plate with a soft edge (`plate`). The right half is built; the left is its mirror
    and reads the same part of the picture.
  * Colour lives in the vertices. The picture only darkens it: seams, grips, vents, stitches, screws, the
    ship's name, and the shade in the corners, which Cycles bakes. So a colour edge is always crisp, and
    small things cost no triangles: a whole city shares the budget, and the cab has about 9,000 an eye.
  * One byte a vertex says which part it belongs to (PARTS below, the same list as CAB_BODY_PARTS in
    src/quest/cockpit/cabBodyModel.ts), so a hand ray that meets the model still names the part.
"""
import math
import os
import struct
import sys

import bpy
import numpy as np

ATLAS = 1024
GUTTER = 3
WHITE_PX = 28  # the white corner (bottom right) that the cab's code-made pieces read

# Part name and paint (gloss paint, satin metal, rubber). Keep in step with CAB_BODY_PARTS.
PARTS = [
    ('cab-dash', 'gloss'), ('cab-dash', 'rubber'), ('cab-dash-trim', 'satin'), ('cab-grip', 'rubber'),
    ('cab-stick-boot', 'rubber'), ('cab-lever-boot', 'rubber'),
    ('cab-sill', 'gloss'), ('cab-sill-trim', 'satin'), ('cab-sill-trim', 'rubber'),
    ('cab-nose', 'gloss'), ('cab-nose', 'satin'),
]

# HYDRA-1's own colours (HYDRA_COLORS), and the boom's coral.
HULL, KEEL, TRIM, STRUT = 0x1E40AF, 0x172554, 0x67E8F9, 0x334155
CORAL, PLATE, LEATHER, PAD, PANE = 0xFF8A5C, 0xE8FBFF, 0x1597B0, 0x334155, 0x4CC3E0

# The numbers of cabParts.ts and cabControls.ts.
TOP, FRONT, CREST, BACK = -0.5, -0.44, -0.41, -0.26
FALL = 0.15
FOOT, HEAD = np.array([0.53, -0.5, -0.41]), np.array([0.5, 0.4, -0.3])
STICK = np.array([0.4, -0.5, -0.34])
BUTTONS = [np.array([0.23, -0.488, -0.31]), np.array([0.14, -0.488, -0.31])]


def surface_y(z):
    """The dash's top at depth z: it falls a little toward the seat, then runs level."""
    return TOP - FALL * np.clip(np.asarray(z, float) - CREST, 0, BACK - CREST)


# ---- the picture: tiles painted in metres ----------------------------------------------------------

def hash2(ix, iy, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 144269) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def noise(s, t, cell, seed=0):
    x, y = s / cell, t / cell
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = x - ix, y - iy
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = hash2(ix, iy, seed), hash2(ix + 1, iy, seed)
    c, d = hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed)
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def smooth(a, b, x):
    k = np.clip((x - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


def ground(s, t, level=0.86, seed=0):
    """A painted ground: broad soft patches and a fine grain, a little under full so light marks can show."""
    return level + 0.05 * (noise(s, t, 0.045, seed) - 0.5) + 0.03 * (noise(s, t, 0.0035, seed + 1) - 0.5)


def groove(m, d, w=0.0011, depth=0.5):
    """A panel seam at distance d: a dark line with a thin lit lip beside it."""
    m = m * (1 - depth * np.exp(-(d / w) ** 2))
    return np.minimum(1, m + 0.1 * np.exp(-((np.abs(d) - 2.1 * w) / (0.7 * w)) ** 2))


def box(s, t, cx, cy, hw, hh, r):
    """The signed distance to a rounded rectangle (metres, negative inside)."""
    x, y = np.abs(s - cx) - hw + r, np.abs(t - cy) - hh + r
    return np.hypot(np.maximum(x, 0), np.maximum(y, 0)) + np.minimum(np.maximum(x, y), 0) - r


def bolt(m, s, t, x, y, r):
    """A painted screw: a dark ring, a lit head and its slot."""
    d = np.hypot(s - x, t - y)
    m = m * (1 - 0.55 * np.exp(-((d - r) / (0.28 * r)) ** 2))
    head = smooth(r * 0.92, r * 0.78, d)
    m = m * (1 - head) + head * np.clip(0.9 - 9 * (t - y), 0.68, 1)
    slot = smooth(r * 0.2, r * 0.1, np.abs((s - x) * 0.8 + (t - y) * 0.6)) * smooth(r * 0.72, r * 0.6, d)
    return m * (1 - 0.6 * slot)


def seg(s, t, a, b):
    ax, ay, bx, by = *a, *b
    k = np.clip(((s - ax) * (bx - ax) + (t - ay) * (by - ay)) / max(1e-12, (bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
    return np.hypot(s - ax - k * (bx - ax), t - ay - k * (by - ay))


class Tile:
    """A rectangle of the picture, w x h metres; a tall one lies on its side in the picture (it packs better)."""
    def __init__(self, name, w, h, ppm, paint):
        self.name, self.w, self.h, self.ppm, self.paint = name, w, h, ppm, paint
        self.turned = h > w
        long, short = max(w, h), min(w, h)
        self.pw, self.ph = max(8, int(round(long * ppm))), max(8, int(round(short * ppm)))
        self.x = self.y = 0

    def uv(self, st):
        """Picture coordinates (0..1, v down) of points in the tile's metres."""
        a, b = np.clip(st[..., 0] / self.w, 0, 1), np.clip(st[..., 1] / self.h, 0, 1)
        if self.turned:
            a, b = b, a
        return np.stack([(self.x + a * self.pw) / ATLAS, (self.y + b * self.ph) / ATLAS], -1)


TILES = {}


def tile(name, w, h, ppm, paint=None):
    if name not in TILES:
        TILES[name] = Tile(name, w, h, ppm, paint or (lambda s, t: ground(s, t)))
    return TILES[name]


def pack():
    """Shelf packing, tallest first; the white corner stays free."""
    x, y, row = GUTTER, GUTTER, 0
    order = sorted(TILES.values(), key=lambda k: (-k.ph, -k.pw))
    left = list(order)
    while left:
        room = ATLAS - GUTTER - x
        limit = ATLAS - GUTTER - y
        pick = next((k for k in left if k.pw <= room and (row == 0 or k.ph <= row) and k.ph <= limit and not (x + k.pw > ATLAS - WHITE_PX - GUTTER and y + k.ph > ATLAS - WHITE_PX - GUTTER)), None)
        if pick is None:
            if row == 0:
                raise SystemExit(f'the picture is full: {[(k.name, k.pw, k.ph) for k in left]} do not fit')
            x, y, row = GUTTER, y + row + 2 * GUTTER, 0
            continue
        pick.x, pick.y = x, y
        row = max(row, pick.ph)
        x += pick.pw + 2 * GUTTER
        left.remove(pick)
    used = sum(k.pw * k.ph for k in order) / ATLAS ** 2
    print(f'picture: {len(order)} tiles, {used * 100:.0f}% used, lowest row ends at {y + row}')


def paint_all():
    img = np.ones((ATLAS, ATLAS, 3))
    for k in TILES.values():
        g = GUTTER
        a, b = np.meshgrid((np.arange(-g, k.pw + g) + 0.5) / k.pw, (np.arange(-g, k.ph + g) + 0.5) / k.ph)
        s, t = (b, a) if k.turned else (a, b)
        m = np.asarray(k.paint(s * k.w, t * k.h), float)
        if m.ndim == 2:
            m = np.repeat(m[..., None], 3, 2)
        img[k.y - g:k.y + k.ph + g, k.x - g:k.x + k.pw + g] = np.clip(m, 0, 1)
    return img


# ---- the shapes ------------------------------------------------------------------------------------

class Surf:
    """One placed grid of points: its corners in cab metres, its picture tile, colour and part."""
    def __init__(self, part, color, P, st, tl, out, group, base):
        self.part, self.color, self.P, self.st, self.tile, self.group, self.base = part, color, P, st, tl, group, base
        nv, nu = P.shape[:2]
        i, j = np.meshgrid(np.arange(nv - 1), np.arange(nu - 1), indexing='ij')
        a, b, c, d = i * nu + j, i * nu + j + 1, (i + 1) * nu + j + 1, (i + 1) * nu + j
        tri = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
        v = P.reshape(-1, 3)
        fn = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
        keep = np.linalg.norm(fn, axis=1) > 2e-10
        tri, fn = tri[keep], fn[keep]
        if isinstance(out, str):  # 'ring': away from the middle of each row
            mid = P.mean(1)
            centre = v[tri].mean(1)
            row = (tri[:, 0] // nu).clip(0, nv - 2)
            side = np.einsum('ij,ij->i', fn, centre - (mid[row] + mid[row + 1]) / 2).sum()
        else:
            side = (fn @ np.asarray(out, float)).sum()
        self.v = v
        self.turn(tri, fn, side < 0)

    def face(self, from_):
        """Turns the surface away from these points (one for each of its own)."""
        d = self.v - from_.reshape(-1, 3)
        side = np.einsum('ij,ij->i', self.fn, d[self.tri[:, 0]] + d[self.tri[:, 1]] + d[self.tri[:, 2]]).sum()
        self.turn(self.tri, self.fn, side < 0)

    def turn(self, tri, fn, over):
        if over:
            tri, fn = tri[:, [0, 2, 1]], -fn
        self.tri, self.fn = tri, fn
        n = np.zeros_like(self.v)
        for k in range(3):
            np.add.at(n, tri[:, k], fn)
        self.n = n


SURFS = []


def grid(part, color, P, st, tl, out='ring', group=None, both=True):
    """Adds a grid of points; `both` adds its mirror on the left, reading the same tile."""
    if isinstance(part, str):
        raise TypeError(part)
    P, st = np.asarray(P, float), np.asarray(st, float)
    SURFS.append(Surf(part, color, P, st, tl, out, group, True))
    if both:
        M = P * np.array([-1, 1, 1])
        o = out if isinstance(out, str) else np.asarray(out, float) * np.array([-1, 1, 1])
        SURFS.append(Surf(part, color, M, st, tl, o, group and group + "'", False))


def P_(name, kind):
    return PARTS.index((name, kind))


def basis(d, ref=(0, 1, 0)):
    d = np.asarray(d, float) / np.linalg.norm(d)
    ref = np.asarray(ref, float)
    if abs(d @ ref) > 0.95:
        ref = np.array([1.0, 0, 0])
    e1 = np.cross(ref, d)
    e1 /= np.linalg.norm(e1)
    return e1, np.cross(d, e1), d


def lathe(part, color, origin, axis, profile, segs, tl=None, both=True, group=None, ppm=500, paint=None, name=None, arc=(0, 2 * math.pi), ref=(0, 1, 0)):
    """Turns (height, radius) pairs round an axis. The tile runs round (s) and along the profile (t)."""
    e1, e2, d = basis(axis, ref)
    prof = np.asarray(profile, float)
    ang = np.linspace(arc[0], arc[1], segs + 1)
    ring = np.cos(ang)[:, None] * e1 + np.sin(ang)[:, None] * e2
    P = np.asarray(origin, float) + prof[:, 0, None, None] * d + prof[:, 1, None, None] * ring[None]
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))])
    rmax = prof[:, 1].max()
    w = (arc[1] - arc[0]) * rmax
    if tl is None:
        tl = tile(name, w, run[-1], ppm, paint)
    st = np.stack(np.broadcast_arrays((ang - arc[0]) * rmax, run[:, None]), -1)
    # Away from the axis, or out of an end that is flatter than it is long.
    grid(part, color, P, st * np.array([tl.w / w, tl.h / run[-1]]), tl, 'ring', group, both)
    return tl


def tube(part, color, path, radius, segs, tl=None, both=True, ppm=500, paint=None, name=None, arc=(0, 2 * math.pi)):
    """A round bar along a path; `radius` may vary along it. s runs round (0 faces the seat, a quarter turn is up), t along."""
    path = np.asarray(path, float)
    n = len(path)
    radius = np.broadcast_to(np.asarray(radius, float), (n,))
    tan = np.gradient(path, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    ang = np.linspace(*arc, segs + 1)
    P = np.zeros((n, segs + 1, 3))
    for i in range(n):
        side = np.cross(tan[i], (0, 1, 0))
        side /= np.linalg.norm(side)
        u = np.cross(side, tan[i])
        P[i] = path[i] + radius[i] * (np.cos(ang)[:, None] * side + np.sin(ang)[:, None] * u)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    w = (arc[1] - arc[0]) * radius.max()
    if tl is None:
        tl = tile(name, w, run[-1], ppm, paint)
    st = np.stack(np.broadcast_arrays((ang - arc[0]) / (arc[1] - arc[0]) * tl.w, (run / run[-1] * tl.h)[:, None]), -1)
    SURFS_FROM = len(SURFS)
    grid(part, color, P, st, tl, 'ring', None, both)
    if arc[1] - arc[0] < 2 * math.pi - 0.01:
        # An open arc has no middle of its own: it faces away from the path.
        for k in range(SURFS_FROM, len(SURFS)):
            SURFS[k].face(np.repeat((path * (1 if k == SURFS_FROM else np.array([-1, 1, 1])))[:, None], segs + 1, 1))
    return tl


def outline(w, d, r, inset, k=4):
    """A rounded rectangle's points, once round and closed (x, z)."""
    pts = []
    for q, (sx, sz) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for a in np.linspace(q * math.pi / 2, (q + 1) * math.pi / 2, k):
            pts.append((sx * (w / 2 - r) + math.cos(a) * max(r - inset, 1e-4), sz * (d / 2 - r) + math.sin(a) * max(r - inset, 1e-4)))
    pts.append(pts[0])
    return np.array(pts)


def frame_on(x, y, z, tilt=0.0):
    """A frame (origin, x, up, z) lying on the dash, its up leaning to the seat by `tilt`."""
    c, s = math.cos(tilt), math.sin(tilt)
    return np.array([x, y, z], float), np.array([1.0, 0, 0]), np.array([0, c, s]), np.array([0, -s, c])


def plate(part, color, fr, w, d, r, h, tl, at=(0, 0), bevel=0.0012, k=3, both=True, sink=0.003):
    """A plate with round corners and one soft edge on a frame; its tile is seen flat, `at` its corner (metres)."""
    o, ex, ey, ez = fr
    P, st = [], []
    for inset, y in [(0, -sink), (bevel, h)]:
        p = outline(w, d, r, inset, k)
        P.append(o + p[:, :1] * ex + y * ey + p[:, 1:] * ez)
        st.append(p)
    # The top closes on the plate's long middle line, so a long plate has no needle triangles.
    p = outline(w, d, r, 0, k)
    half, long = max(0.0, (w - d) / 2), max(0.0, (d - w) / 2)
    mid = np.stack([np.clip(p[:, 0], -half, half), np.clip(p[:, 1], -long, long)], -1)
    P.append(o + mid[:, :1] * ex + h * ey + mid[:, 1:] * ez)
    st.append(mid)
    st = np.asarray(st) + np.array([w / 2, d / 2]) + np.asarray(at)
    grid(part, color, P, st, tl, ey, None, both)


def ribbon(part, color, path, across, name, ppm=260, paint=None):
    """A flat strip along a path, `across` (one vector a point) wide."""
    path, across = np.asarray(path, float), np.asarray(across, float)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    w = float(np.linalg.norm(across, axis=1).max())
    tl = tile(name, w, run[-1], ppm, paint)
    P = np.stack([path - across / 2, path + across / 2], 1)
    st = np.stack(np.broadcast_arrays(np.array([0, w])[None], run[:, None]), -1)
    return P, st, tl


# ---- the dash --------------------------------------------------------------------------------------

LETTERS = {
    'H': [[(0, 0), (0, 1)], [(1, 0), (1, 1)], [(0, .5), (1, .5)]],
    'Y': [[(0, 1), (.5, .48), (1, 1)], [(.5, .48), (.5, 0)]],
    'D': [[(0, 0), (0, 1), (.45, 1), (.74, .92), (.93, .74), (1, .5), (.93, .26), (.74, .08), (.45, 0), (0, 0)]],
    'R': [[(0, 0), (0, 1), (.6, 1), (.86, .95), (1, .82), (1, .65), (.86, .52), (.6, .47), (0, .47)], [(.52, .47), (1, 0)]],
    'A': [[(0, 0), (.5, 1), (1, 0)], [(.19, .36), (.81, .36)]],
    '-': [[(.12, .5), (.88, .5)]],
    '1': [[(.24, .78), (.58, 1), (.58, 0)], [(.22, 0), (.94, 0)]],
}

# The padded edge runs along the dash's near side, round the corner and back along the sill.
ARC_R, ARC_X, ARC_Z, LINE_Z = 0.12, 0.455, -0.142, -0.262
SIDE_X = ARC_X + ARC_R


def rim_path(n_flat, n_arc, n_side, back=0.395):
    pts = [(x, LINE_Z) for x in np.linspace(0, ARC_X, n_flat)]
    pts += [(ARC_X + ARC_R * math.sin(a), ARC_Z - ARC_R * math.cos(a)) for a in np.linspace(0, math.pi / 2, n_arc)[1:]]
    pts += [(SIDE_X, z) for z in np.linspace(ARC_Z, back, n_side)[1:]]
    return np.array(pts)


def build_dash():
    dash, trim, matt = P_('cab-dash', 'gloss'), P_('cab-dash-trim', 'satin'), P_('cab-dash', 'rubber')
    tilt = math.atan(FALL)

    def top_paint(s, t):
        m = ground(s, t, 0.85, 3)
        for x in (0.2965, 0.4535):
            m = groove(m, s - x)
        # Worn by gloves along the grips: the ground rubbed back to clean paint.
        w = np.exp(-((t - 0.056) / 0.007) ** 2) * smooth(0.42, 0.62, noise(s, t, 0.02, 9) * 0.6 + noise(s, t, 0.004, 10) * 0.4)
        m = np.maximum(m, 0.85 + 0.15 * w)
        # A dark seat and tick marks round the stick and the lever.
        dx, dy = s - STICK[0], t - (STICK[2] - CREST)
        r, a = np.hypot(dx, dy), np.arctan2(dy, dx)
        m = m * (1 - 0.6 * smooth(0.0492, 0.0482, r))
        step = 2 * math.pi / 24
        tick = smooth(0.0011, 0.0006, np.abs((a / step - np.round(a / step)) * step * r)) * smooth(0.0535, 0.0543, r) * smooth(0.0605, 0.0597, r)
        m = m * (1 - 0.6 * tick)
        return groove(m, t - 0.0505, 0.0009, 0.35)

    # The top between the crest and the padded edge: flat up to the corner, then round it.
    main = tile('dash-top', ARC_X, LINE_Z - CREST, 1350, top_paint)
    Z, X = np.meshgrid(np.array([CREST, -0.398, -0.274, LINE_Z]), np.array([0, ARC_X]), indexing='ij')
    grid(dash, HULL, np.stack([X, surface_y(Z), Z], -1), np.stack([X, Z - CREST], -1), main, (0, 1, 0), 'dash')

    def wing_paint(s, t):
        m = ground(s, t, 0.85, 5)
        m = groove(m, s - 0.0015)
        m = groove(m, box(s, t, 0.066, 0.083, 0.041, 0.05, 0.016), 0.0009, 0.4)
        for px, py in [(0.031, 0.040), (0.101, 0.040), (0.101, 0.126)]:
            m = bolt(m, s, t, px, py, 0.0036)
        # A round vent with five slats, let into the plate.
        d = np.hypot(s - 0.066, t - 0.081)
        slat = 0.16 + 0.6 * smooth(0.0010, 0.0022, np.abs(((t - 0.081 + 0.0033) % 0.0066) - 0.0033))
        m = np.where(d < 0.0205, slat, m)
        m = m * (1 - 0.75 * np.exp(-((d - 0.0212) / 0.0009) ** 2))
        return np.minimum(1, m + 0.13 * np.exp(-((d - 0.0236) / 0.0011) ** 2))
    wing = tile('dash-wing', ARC_R + 0.004, ARC_Z - CREST, 1100, wing_paint)
    a = np.linspace(0, math.pi / 2, 7)
    wx, wz = ARC_X + ARC_R * np.sin(a), ARC_Z - ARC_R * np.cos(a)
    f = np.array([0, 0.09, 0.55, 1.0])[:, None]
    Z = CREST + (wz - CREST)[None] * f
    X = np.broadcast_to(wx, Z.shape)
    grid(dash, HULL, np.stack([X, surface_y(Z), Z], -1), np.stack([X - ARC_X, Z - CREST], -1), wing, (0, 1, 0), 'dash')

    # The front under the crest, and the underside below the padded edge.
    prof = np.array([(CREST, TOP), (-0.432, -0.508), (FRONT, -0.527), (-0.433, -0.554), (-0.40, -0.566)])
    X, _ = np.meshgrid(np.array([0, SIDE_X]), prof[:, 0])
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))])
    front = tile('dash-front', SIDE_X, run[-1], 420, lambda s, t: groove(groove(ground(s, t, 0.84, 8), s % 0.16 - 0.08), t - 0.05))
    grid(dash, HULL, np.stack([X, np.broadcast_to(prof[:, 1, None], X.shape), np.broadcast_to(prof[:, 0, None], X.shape)], -1), np.stack([X, np.broadcast_to(run[:, None], X.shape)], -1), front, (0, 0, -1), 'dash')
    path = rim_path(2, 7, 1)
    d = np.gradient(path, axis=0)
    inward = np.stack([-d[:, 1], d[:, 0]], -1) / np.linalg.norm(d, axis=1, keepdims=True)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    lip = tile('dash-lip', run[-1], 0.04, 420, lambda s, t: ground(s, t, 0.8, 11))
    rows = [path + inward * i for i in (-0.004, -0.022)]
    P = np.stack([np.stack([q[:, 0], np.full(len(q), y), q[:, 1]], -1) for q, y in zip(rows, (-0.53, -0.566))])
    grid(dash, HULL, P, np.stack(np.broadcast_arrays(run[None], np.array([0, 0.04])[:, None]), -1), lip, (0, 0, 1))

    # The crest: a round aqua bumper, its top where the old trim strip's was.
    y, z = -0.5005, -0.4125
    tube(trim, TRIM, [(0, y, z), (0.553, y, z), (0.567, y, z)], [0.012, 0.012, 0.0005], 8, ppm=700, name='crest', paint=lambda s, t: groove(ground(s, t, 0.9, 13), (t % 0.1415) - 0.07, 0.0012, 0.45), arc=(math.radians(-60), math.radians(235)))

    # Rubber grips behind the crest: ribbed pads with cut corners, worn on the near side. Only a top and the
    # wall toward the seat; the shade baked round them does the rest.
    pitch, W, D, H, cut = 0.0622, 0.0564, 0.0345, 0.0036, 0.0055

    def grip_paint(s, t):
        m = ground(s, t, 0.7, 17)
        m = m * (0.45 + 0.55 * smooth(0.0005, 0.0013, np.abs((t % 0.0069) - 0.00345)))
        m = np.minimum(1, m + 0.4 * smooth(0.018, 0.033, t) * smooth(0.3, 0.65, noise(s, t, 0.012, 19)))
        x = s - np.floor(s / pitch) * pitch
        d = np.maximum(box(x, t, W / 2, D / 2, W / 2, D / 2, 0.0001), (np.abs(x - W / 2) + np.abs(t - D / 2) - (W + D) / 2 + cut) * 0.7071)
        return np.minimum(1, m + 0.3 * smooth(-0.0024, -0.0012, d))
    pads = 8
    strip = tile('grips', pads * pitch, D, 1500, grip_paint)
    zc = -0.3795
    for k in range(pads + 1):
        xc = 0.0315 + k * pitch
        if abs(xc - 0.531) < 0.03:
            continue  # the pillar's socket stands here
        o, ex, ey, ez = frame_on(xc, float(surface_y(zc)), zc, tilt)
        far = np.array([(-W / 2 + cut, -D / 2), (W / 2 - cut, -D / 2)])
        near = np.array([(-W / 2 + cut, D / 2), (W / 2 - cut, D / 2)])
        left, right = np.array([(-W / 2, -D / 2 + cut), (-W / 2, D / 2 - cut)]), np.array([(W / 2, -D / 2 + cut), (W / 2, D / 2 - cut)])
        # Three bands across x: the cut left end, the middle, the cut right end.
        rows = np.array([[left[0], left[1]], [far[0], near[0]], [far[1], near[1]], [right[0], right[1]]])
        at = np.array([(k % pads) * pitch + W / 2, D / 2])
        grid(P_('cab-grip', 'rubber'), PAD, o + rows[..., :1] * ex + H * ey + rows[..., 1:] * ez, rows + at, strip, ey)
        wall = np.stack([o + near[:, :1] * ex + y * ey + (near[:, 1:] + e) * ez for y, e in ((-0.001, 0.0012), (H, 0.0))])
        grid(P_('cab-grip', 'rubber'), PAD, wall, np.stack([near + at, near + at - np.array([0, 0.002])]), strip, ez)

    # A dark matt plate under each pair of buttons, with an aqua line round it.
    plain = tile('plain', 0.02, 0.02, 600, lambda s, t: np.full_like(s, 0.95))

    def pair_paint(s, t):
        m = ground(s, t, 0.8, 23)
        for x in (0.011, 0.172):
            m = bolt(m, s, t, x, 0.0635, 0.0036)
        return m
    pair = tile('pair', 0.183, 0.072, 1100, pair_paint)
    zc = -0.3185
    fr = frame_on(0.185, float(surface_y(zc)), zc, tilt)
    plate(trim, TRIM, fr, 0.189, 0.078, 0.0195, 0.0022, plain, bevel=0.0003)
    plate(matt, KEEL, fr, 0.183, 0.072, 0.0165, 0.0034, pair)

    # The ship's name on a light plate in the middle. Gloss: the satin's wide shine lies over the ink and greys it.
    W, D = 0.158, 0.043
    L = dict(w=0.0152, h=0.0235, r=0.0023, step=0.0203)

    def name_paint(s, t):
        m = ground(s, t, 0.95, 29)
        dist = np.full_like(s, 9.0)
        x0 = W / 2 - (6 * L['step'] + L['w']) / 2
        for k, ch in enumerate('HYDRA-1'):
            for line in LETTERS[ch]:
                # The far edge of the plate is t = 0, so a letter's top is its lowest t.
                p = [(x0 + k * L['step'] + u * L['w'], D / 2 + (0.5 - v) * L['h']) for u, v in line]
                for a_, b_ in zip(p, p[1:]):
                    dist = np.minimum(dist, seg(s, t, a_, b_))
        ink = smooth(L['r'] + 0.0002, L['r'] - 0.0002, dist)
        edge = box(s, t, W / 2, D / 2, W / 2 - 0.0035, D / 2 - 0.0035, 0.009)
        ink = np.maximum(ink, 0.75 * smooth(0.0007, 0.0003, np.abs(edge)))
        navy = np.array([0.10, 0.17, 0.36])
        return m[..., None] * (1 - ink[..., None]) + navy * ink[..., None]
    name = tile('name', W, D, 2300, name_paint)
    fr = frame_on(0, float(surface_y(zc)), zc, tilt)
    plate(trim, TRIM, fr, W + 0.006, D + 0.006, 0.0135, 0.0024, plain, bevel=0.0003, both=False)
    plate(dash, PLATE, fr, W, D, 0.0115, 0.0036, name, both=False)

    # An aqua ring and a folded rubber boot under the stick and the lever.
    c, up = np.array([STICK[0], 0, STICK[2]]), (0, 1, 0)
    lathe(trim, TRIM, c, up, [(-0.5075, 0.0428), (-0.4975, 0.0402), (-0.5005, 0.0352)], 18, name='boot-ring', ppm=500, paint=lambda s, t: ground(s, t, 0.92, 32))
    first = len(SURFS)
    lathe(P_('cab-lever-boot', 'rubber'), STRUT, c, up, [(-0.503, 0.0362), (-0.4965, 0.0352), (-0.4925, 0.0272), (-0.4902, 0.0288), (-0.4862, 0.0222), (-0.4842, 0.0236), (-0.4796, 0.016)], 13, name='boot', ppm=500, paint=lambda s, t: ground(s, t, 0.86, 33))
    SURFS[first + 1].part = P_('cab-stick-boot', 'rubber')

    # The sockets the pillars stand in, each with a coral ring.
    u = (HEAD - FOOT) / np.linalg.norm(HEAD - FOOT)
    lathe(dash, HULL, FOOT, u, [(-0.03, 0.037), (0.016, 0.0345), (0.034, 0.0252), (0.047, 0.0228)], 12, name='foot', ppm=420, paint=lambda s, t: groove(ground(s, t, 0.88, 93), t - 0.042, 0.0012))
    lathe(trim, CORAL, FOOT, u, [(0.044, 0.0232), (0.047, 0.0248), (0.0545, 0.0248), (0.0565, 0.0176)], 12, name='foot-ring', ppm=300)


# ---- the padded edge, the sills --------------------------------------------------------------------

def build_rim_and_sills():
    pad, trim, sill = P_('cab-sill-trim', 'rubber'), P_('cab-sill-trim', 'satin'), P_('cab-sill', 'gloss')
    bend = 0.455 + ARC_R * math.pi / 2
    dense = rim_path(24, 24, 60)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(dense, axis=0), axis=1))])
    total = run[-1]
    seams = np.concatenate([np.linspace(0, 0.455, 5), [(0.455 + bend) / 2], np.linspace(bend, total, 6)])

    def at(d):
        x, z = np.interp(d, run, dense[:, 0]), np.interp(d, run, dense[:, 1])
        k = smooth(0.40, bend, d)
        return np.stack([x, -0.5325 * (1 - k) + -0.5125 * k, z], -1)
    # Each cushion is full in its middle and drawn in at its seams.
    ts, rs = [], []
    for a, b in zip(seams, seams[1:]):
        for f, r in ([(0, 0.0125), (0.12, 0.0154), (0.5, 0.0158), (0.88, 0.0154)] if 0.44 < (a + b) / 2 < 0.655 else [(0, 0.0125), (0.1, 0.0156), (0.9, 0.0156)]):
            ts.append(a + (b - a) * f)
            rs.append(r)
    ts, rs = np.array(ts + [total]), rs + [0.0125]
    lo, hi = math.radians(-75), math.radians(165)

    def pad_paint(s, t):
        m = ground(s, t, 0.86, 41)
        for q in seams:
            m = m * (1 - 0.55 * np.exp(-((t - q) / 0.0016) ** 2))
            for o in (-0.0055, 0.0055):  # stitches beside each seam
                st = smooth(0.0011, 0.0006, np.abs(t - q - o)) * smooth(0.0016, 0.0011, np.abs((s % 0.0052) - 0.0026))
                m = np.minimum(1, m + 0.3 * st)
        # Rubbed on top.
        top = np.exp(-((lo + s / 0.0158 - math.pi / 2) / 0.6) ** 2) * smooth(0.45, 0.75, noise(s, t, 0.03, 43))
        return np.minimum(1, m + 0.1 * top)
    tube(pad, LEATHER, at(ts), rs, 6, ppm=850, name='pad', paint=pad_paint, arc=(lo, hi))

    # A coral cord along the pad's near side: flat, turned to the seat.
    ds = np.concatenate([[0, 0.455], np.linspace(0.455, bend, 7)[1:], [total]])
    c = at(ds)
    tan = np.gradient(c, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    side = np.cross(tan, (0, 1, 0))
    c = c + side * 0.0161 + np.array([0, 0.0042, 0])
    across = np.array([0, 0.0064, 0]) - side * 0.0017
    P, st, tl = ribbon(trim, CORAL, c, across, 'cord', 420, lambda s, t: 0.84 + 0.16 * smooth(0.2, 0.5, np.abs(((t + s) / 0.007) % 1 - 0.5) * 2))
    first = len(SURFS)
    grid(trim, CORAL, P, st, tl, (0, 1, 0))
    for k in (0, 1):
        SURFS[first + k].face(np.repeat((at(ds) * (np.array([-1, 1, 1]) if k else 1))[:, None], 2, 1))

    # The sill's moulded body: rounded over the top and down the inside, closed at the back.
    prof = np.array([(0.5785, -0.521), (0.5835, -0.5095), (0.597, -0.5055), (0.645, -0.5055), (0.6595, -0.5105), (0.6665, -0.528), (0.6625, -0.592), (0.645, -0.613), (0.6, -0.613), (0.5835, -0.597), (0.5785, -0.565), (0.5785, -0.521)])
    zs, sc = np.array([-0.425, -0.41, 0.385, 0.3985, 0.40]), np.array([0.6, 1, 1, 0.86, 0.0])
    mid = np.array([0.621, -0.56])
    P = np.stack([np.stack([mid[0] + (prof[:, 0] - mid[0]) * s, mid[1] + (prof[:, 1] - mid[1]) * s, np.full(len(prof), z)], -1) for z, s in zip(zs, sc)])
    seglen = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))])

    def sill_paint(s, t):
        m = ground(s, t, 0.85, 51)
        for q in (0.2, 0.43, 0.65):
            m = groove(m, t - q)
        inner = seglen[-1] - 0.03  # the side that faces the seat
        for q in (0.315, 0.54):
            m = groove(m, box(s, t, inner, q, 0.018, 0.085, 0.01), 0.001, 0.45)
            for e in (-0.073, 0.073):
                m = bolt(m, s, t, inner, q + e, 0.0045)
            slot = np.abs(((t - q) % 0.0125) - 0.00625)
            hole = smooth(0.0021, 0.0013, slot) * (np.abs(t - q) < 0.052) * smooth(0.0122, 0.0112, np.abs(s - inner))
            m = m * (1 - 0.72 * hole)
        return m
    st = np.stack(np.broadcast_arrays(seglen[None], (zs - zs[0])[:, None]), -1)
    grid(sill, HULL, P, st, tile('sill', seglen[-1], zs[-1] - zs[0], 720, sill_paint), 'ring')

    # Armrests with rows of round studs, and an aqua rail along the outer edge.
    def arm_paint(s, t):
        m = ground(s, t, 0.7, 57)
        d = np.hypot((s % 0.0095) - 0.00475, (t % 0.0095) - 0.00475)
        m = m * (1 - 0.5 * np.exp(-((d - 0.0031) / 0.0009) ** 2)) + 0.18 * smooth(0.0028, 0.0016, d)
        m = np.minimum(1, m + 0.22 * smooth(0.5, 0.8, noise(s, t, 0.035, 58)))
        edge = box(s, t, 0.022, 0.1125, 0.022, 0.1125, 0.014)
        return np.where(edge > -0.0036, np.minimum(1, 0.82 + 0.1 * noise(s, t, 0.01, 59)), m)
    arm = tile('armrest', 0.044, 0.225, 1000, arm_paint)
    for z in (-0.262, -0.0265, 0.209):
        plate(pad, PAD, frame_on(0.6165, -0.5055, z), 0.044, 0.225, 0.014, 0.0058, arm, bevel=0.0034)
    y, x = -0.5085, 0.6555
    tube(trim, TRIM, [(x, y, -0.412), (x, y, -0.404), (x, y, 0.391), (x, y, 0.398)], [0.001, 0.0062, 0.0062, 0.001], 6, ppm=320, name='rail', paint=lambda s, t: groove(ground(s, t, 0.92, 59), (t % 0.16) - 0.08, 0.0014, 0.4))


# ---- the nose --------------------------------------------------------------------------------------

NOSE = dict(z=-0.28, a=0.345, c=0.42, y=-0.9, h=0.105, p=2.5)


def nose_at(zeta, f, lift=0.0):
    """The nose's skin: zeta -1 (front tip) to 1 (rear), f 0 (middle) to 1 (its rim), a soft-cornered dome."""
    N = NOSE
    w = np.maximum(0, 1 - np.abs(zeta) ** N['p']) ** (1 / N['p'])
    a = f * math.pi / 2
    x = N['a'] * w * np.sin(a) ** 0.92
    y = N['y'] + (N['h'] + lift) * w * np.cos(a) ** 0.72
    return np.stack(np.broadcast_arrays(x, y, N['z'] + N['c'] * zeta), -1)


def build_nose():
    hull, satin = P_('cab-nose', 'gloss'), P_('cab-nose', 'satin')
    zeta = np.sin(np.linspace(-math.pi / 2, math.pi / 2, 15))
    zeta[0], zeta[-1] = -0.9995, 0.9995
    f_line, f_cord = 0.115, 0.135

    def zone(part, color, fs, lift, tl):
        Z, F = np.meshgrid(zeta, fs, indexing='ij')
        st = np.stack([(F - fs[0]) / (fs[-1] - fs[0]) * tl.w, (Z + 1) / 2 * tl.h], -1)
        grid(part, color, nose_at(Z, F, lift), st, tl, (0, 1, 0))

    def side(s, t):
        m = ground(s, t, 0.86, 81)
        for q in (0.17, 0.42, 0.62):
            m = groove(m, t - q, 0.0016)
        m = groove(m, s - 0.255, 0.0016)
        for k in range(28):
            m = bolt(m, s, t, 0.275, 0.018 + k * 0.03, 0.0046)
        # Cooling slots beside the hatch.
        for q in (0.49, 0.515, 0.54):
            m = m * (1 - 0.7 * smooth(0.0045, 0.003, seg(s, t, (0.085, q), (0.16, q))))
        return m
    zone(hull, HULL, np.array([f_cord, 0.32, 0.51, 0.7, 0.87, 1.0]), 0.0, tile('nose-side', 0.30, 0.84, 560, side))
    # A raised aqua spine down the middle with a coral line each side.
    zone(satin, TRIM, np.array([0.0, f_line]), 0.0075, tile('nose-spine', 0.055, 0.84, 480, lambda s, t: groove(ground(s, t, 0.88, 83), (t % 0.105) - 0.0525, 0.0014, 0.4)))
    zone(satin, CORAL, np.array([f_line, f_cord]), 0.0046, tile('nose-cord', 0.01, 0.84, 300, lambda s, t: ground(s, t, 0.92, 85)))
    # A rub rail round the rim.
    zr = np.sin(np.linspace(-math.pi / 2, math.pi / 2, 15))
    P = nose_at(np.clip(zr, -0.9995, 0.9995), np.ones(15))
    P[:, 1] = NOSE['y'] + 0.004
    P[0, 0] = P[-1, 0] = 0
    tube(satin, TRIM, P, 0.0105, 4, ppm=240, name='nose-rail', paint=lambda s, t: ground(s, t, 0.9, 87), arc=(math.radians(-10), math.radians(190)))

    def bolted(seed, count, radius, at_t, first=0.5):
        """A dark flange with a ring of painted bolts: s runs round it at `radius`, t inward."""
        def p(s, t):
            m = ground(s, t, 0.86, seed)
            for k in range(count):
                m = bolt(m, s, t, (k + first) * 2 * math.pi / count * radius, at_t, 0.0052)
            return m
        return p

    # The turret the boom turns in: its root is 0.062 wide and leans with the aim, so the collar is open and round.
    o = np.array([0, float(nose_at(np.array((-0.32 - NOSE['z']) / NOSE['c']), np.array(0.0), 0.0075)[1]), -0.32])
    up = (0, 1, -0.06)
    lathe(hull, KEEL, o, up, [(-0.022, 0.108), (0.006, 0.105), (0.0105, 0.088)], 22, name='turret-base', ppm=560, both=False, paint=bolted(111, 8, 0.108, 0.0375))
    lathe(satin, TRIM, o, up, [(0.0095, 0.0905), (0.0195, 0.0865), (0.0195, 0.079), (0.0125, 0.0745)], 22, name='turret-ring', ppm=480, both=False, paint=lambda s, t: ground(s, t, 0.92, 112))
    lathe(hull, KEEL, o, up, [(0.0145, 0.0755), (0.0035, 0.06), (0.003, 0.0)], 16, name='turret-cup', ppm=330, both=False, paint=lambda s, t: ground(s, t, 0.62, 113))

    # A round hatch with a porthole, on the hood between the pilot's knees.
    c = nose_at(np.array((-0.045 - NOSE['z']) / NOSE['c']), np.array(0.0), 0.0075)
    n = np.array([0, 1.0, 0.16])
    n /= np.linalg.norm(n)
    o = c - 0.002 * n
    lathe(hull, KEEL, o, n, [(-0.022, 0.092), (0.005, 0.0905), (0.0085, 0.074)], 22, name='hatch-base', ppm=560, both=False, paint=bolted(88, 8, 0.092, 0.0362))
    lathe(satin, TRIM, o, n, [(0.0075, 0.0755), (0.0165, 0.0715), (0.0165, 0.064), (0.008, 0.0565)], 22, name='hatch-ring', ppm=480, both=False, paint=lambda s, t: ground(s, t, 0.92, 89))

    def pane(s, t):
        x, y = s - 0.0575, t - 0.0575
        r = np.hypot(x, y)
        m = 0.4 + 0.24 * smooth(0.06, 0.0, np.hypot(x - 0.014, y - 0.02))
        arc = np.exp(-((r - 0.041) / 0.0042) ** 2) * smooth(0.55, 0.2, np.abs(np.arctan2(y, x) + 2.3))
        arc2 = np.exp(-((r - 0.031) / 0.0022) ** 2) * smooth(0.35, 0.1, np.abs(np.arctan2(y, x) + 2.3))
        m = np.minimum(1, m + 0.6 * arc + 0.35 * arc2)
        return m * (1 - 0.45 * smooth(0.046, 0.0575, r))
    ex = np.array([1.0, 0, 0])
    ez = np.cross(ex, n)
    ang = np.linspace(0, 2 * math.pi, 19)
    ring = np.stack([np.cos(ang), np.sin(ang)], -1)
    P, st = [], []
    for r, h in ((0.0585, 0.0085), (0.036, 0.0135), (0.0, 0.0155)):
        P.append(o + r * ring[:, :1] * ex + h * n + r * ring[:, 1:] * ez)
        st.append(0.0575 + min(r, 0.0575) * ring)
    grid(hull, PANE, P, st, tile('pane', 0.115, 0.115, 1000, pane), n, None, both=False)


def occluders():
    """Things the game draws itself that still shade the model: the buttons' pods and the pillars. (vertices, faces)"""
    vs, fs = [], []

    def drum(o, n, rows, k=24):
        e1, e2, d = basis(n)
        base = len(vs)
        a = np.linspace(0, 2 * math.pi, k + 1)[:-1]
        for h, r in rows:
            vs.extend(list(o + h * d + r * (np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2)))
        for i in range(len(rows) - 1):
            fs.extend([(base + i * k + j, base + i * k + (j + 1) % k, base + (i + 1) * k + (j + 1) % k, base + (i + 1) * k + j) for j in range(k)])
        fs.append(tuple(base + (len(rows) - 1) * k + j for j in range(k)))
    for sx in (1, -1):
        for c in BUTTONS:
            o = c * np.array([sx, 1, 1])
            drum(o, -o, ((-0.056, 0.041), (-0.0075, 0.0388), (-0.006, 0.0376), (0.003, 0.033)))
        foot, head = FOOT * np.array([sx, 1, 1]), HEAD * np.array([sx, 1, 1])
        drum(foot, head - foot, ((0.0, 0.018), (0.3, 0.018)), 12)
    return vs, fs


# ---- joining, baking, writing ----------------------------------------------------------------------

def join():
    """All surfaces in one list of vertices, normals smoothed over touching edges of the same group."""
    v = np.concatenate([s.P.reshape(-1, 3) for s in SURFS])
    n = np.concatenate([s.n for s in SURFS])
    uv = np.concatenate([s.tile.uv(s.st).reshape(-1, 2) for s in SURFS])
    size = [s.P.shape[0] * s.P.shape[1] for s in SURFS]
    off = np.concatenate([[0], np.cumsum(size)])
    tri = np.concatenate([s.tri + o for s, o in zip(SURFS, off)])
    sid = np.repeat(np.arange(len(SURFS)), size)
    groups = {}
    key = np.array([groups.setdefault(s.group or f'#{i}', len(groups)) for i, s in enumerate(SURFS)])[sid]
    q = np.round(v / 2e-6).astype(np.int64)
    _, inv = np.unique(np.column_stack([key, q]), axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    total = np.zeros((inv.max() + 1, 3))
    np.add.at(total, inv, n)
    n = total[inv]
    n /= np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True))
    col = np.array([[(s.color >> 16) & 255, (s.color >> 8) & 255, s.color & 255] for s in SURFS], np.uint8)[sid]
    part = np.array([s.part for s in SURFS], np.uint8)[sid]
    base = np.array([s.base for s in SURFS])[sid]
    return dict(v=v, n=n, uv=uv, tri=tri, col=col, part=part, base=base)


def to_blender(p):
    p = np.asarray(p, float)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def blender_mesh(name, v, tri, uv=None, col=None, n=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_blender(v).tolist(), [], np.asarray(tri).tolist())
    if uv is not None:
        layer = me.uv_layers.new(name='UV')
        loops = np.asarray(tri).reshape(-1)
        data = uv[loops].copy()
        data[:, 1] = 1 - data[:, 1]
        layer.data.foreach_set('uv', data.reshape(-1).astype(np.float32))
    if col is not None:
        a = me.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
        a.data.foreach_set('color_srgb', np.column_stack([col / 255, np.ones(len(col))]).reshape(-1).astype(np.float32))
    if n is not None:
        me.normals_split_custom_set_from_vertices(to_blender(n).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def device():
    """Cycles on the processor: a graphics chip first compiles its kernels for minutes, longer than this bake takes."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 6


def bake_shade(M):
    """How open each point of the picture's surface is: a fine bake for creases times a broad one."""
    base = M['base'][M['tri'][:, 0]]
    own = blender_mesh('bake', M['v'], M['tri'][base], uv=M['uv'])
    blender_mesh('rest', M['v'], M['tri'][~base])
    vs, fs = occluders()
    me = bpy.data.meshes.new('occ')
    me.from_pydata(to_blender(np.array(vs)).tolist(), [], fs)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('occ', me))
    device()
    sc = bpy.context.scene
    sc.cycles.samples = 12
    sc.render.bake.margin = 6
    out = np.ones((ATLAS, ATLAS))
    for reach, power in ((0.014, 0.75), (0.09, 0.85)):
        img = bpy.data.images.new(f'ao{reach}', ATLAS, ATLAS, float_buffer=True)
        img.generated_color = (1, 1, 1, 1)
        mat = bpy.data.materials.new('ao')
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples = 8
        ao.inputs['Distance'].default_value = reach
        em = nt.nodes.new('ShaderNodeEmission')
        o = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(ao.outputs['AO'], em.inputs['Color'])
        nt.links.new(em.outputs['Emission'], o.inputs['Surface'])
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.nodes.active = tex
        own.data.materials.clear()
        own.data.materials.append(mat)
        bpy.ops.object.select_all(action='DESELECT')
        own.select_set(True)
        bpy.context.view_layer.objects.active = own
        bpy.ops.object.bake(type='EMIT', use_clear=False)
        px = np.array(img.pixels[:], np.float32).reshape(ATLAS, ATLAS, 4)[::-1, :, 0]
        out *= np.clip(px, 0.02, 1) ** power
    # A light blur takes the bake's grain out.
    for ax in (0, 1):
        out = (np.roll(out, 1, ax) + 2 * out + np.roll(out, -1, ax)) / 4
    return out


def save_png(path, img):
    im = bpy.data.images.new('out', ATLAS, ATLAS)
    px = np.ones((ATLAS, ATLAS, 4), np.float32)
    px[..., :3] = img[::-1]
    im.pixels.foreach_set(px.reshape(-1))
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    return im


def write_mlp(path, M):
    used = np.unique(M['tri'])
    new = np.full(len(M['v']), -1)
    new[used] = np.arange(len(used))
    v, n, uv, col, part = (M[k][used] for k in ('v', 'n', 'uv', 'col', 'part'))
    # Triangles in part order, so each part is one run of them.
    tri = new[M['tri']]
    tri = tri[np.argsort(part[tri[:, 0]], kind='stable')]
    lo, hi = v.min(0), v.max(0)
    q = np.round((v - lo) / (hi - lo) * 65535).astype('<u2')
    body = q.tobytes() + np.round(np.clip(n, -1, 1) * 127).astype(np.int8).tobytes() + col.tobytes()
    body += np.round(np.clip(uv, 0, 1) * 65535).astype('<u2').tobytes() + part.tobytes()
    if len(body) % 2:
        body += b'\0'
    assert len(v) < 65536
    head = b'MLP1' + struct.pack('<5I6f', 1, len(v), tri.size, 1, 3, *lo, *hi)
    with open(path, 'wb') as f:
        f.write(head + body + tri.astype('<u2').tobytes())
    print(f'model: {len(tri)} triangles, {len(v)} vertices, {os.path.getsize(path)} bytes')
    for i, (name, kind) in enumerate(PARTS):
        k = int((part[tri[:, 0]] == i).sum())
        if k:
            print(f'  {name} ({kind}): {k}')


def preview(M, img, folder):
    """The model from the seat's eye, lit softly, to judge it before it goes into the game."""
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    sc = bpy.context.scene
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = 'Standard'
    rough = {'gloss': (0.16, 0.0), 'satin': (0.32, 0.25), 'rubber': (0.62, 0.0)}
    kinds = np.array([k for _, k in PARTS])[M['part'][M['tri'][:, 0]]]
    for kind, (r, metal) in rough.items():
        ob = blender_mesh(kind, M['v'], M['tri'][kinds == kind], uv=M['uv'], col=M['col'], n=M['n'])
        mat = bpy.data.materials.new(kind)
        mat.use_nodes = True
        nt = mat.node_tree
        b = nt.nodes['Principled BSDF']
        b.inputs['Roughness'].default_value = r
        b.inputs['Metallic'].default_value = metal
        vc = nt.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Color'
        tx = nt.nodes.new('ShaderNodeTexImage')
        tx.image = img
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        mx.blend_type = 'MULTIPLY'
        mx.inputs[0].default_value = 1
        nt.links.new(vc.outputs['Color'], mx.inputs[6])
        nt.links.new(tx.outputs['Color'], mx.inputs[7])
        nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        ob.data.materials.append(mat)
    vs, fs = occluders()
    me = bpy.data.meshes.new('occ')
    me.from_pydata(to_blender(np.array(vs)).tolist(), [], fs)
    ob = bpy.data.objects.new('occ', me)
    sc.collection.objects.link(ob)
    dark = bpy.data.materials.new('dark')
    dark.diffuse_color = (0.02, 0.03, 0.05, 1)
    dark.use_nodes = True
    dark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.06, 0.4, 0.7, 1)
    me.materials.append(dark)
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.68, 0.85, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.55
    for loc, e, size in (((-1.2, 1.0, 1.6), 45, 1.2), ((1.6, -0.6, 1.4), 16, 1.6)):
        li = bpy.data.lights.new('l', 'AREA')
        li.energy, li.size = e, size
        lo = bpy.data.objects.new('l', li)
        lo.location = loc
        d = np.array([0, 0.3, -0.5]) - np.array(loc)
        lo.rotation_euler = __import__('mathutils').Vector(d).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(lo)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle = math.radians(88)
    cam.data.clip_start = 0.01
    sc.render.resolution_x, sc.render.resolution_y = 1280, 800
    views = {'down': ((0, 0, 0), 0, -33), 'dash': ((0, -0.1, -0.02), 0, -55), 'knees': ((0, 0, 0), 0, -70), 'side': ((0, 0, 0), 62, -38), 'up': ((0, 0, 0), 25, 22), 'front': ((0, -0.2, -0.42), 0, -62)}
    only = [a.split('=')[1].split(',') for a in sys.argv if a.startswith('--views=')]
    for name, (at, yaw, pitch) in views.items():
        if only and name not in only[0]:
            continue
        cam.location = to_blender(np.array(at, float))
        cam.rotation_euler = (math.radians(90 + pitch), 0, math.radians(-yaw))
        sc.render.filepath = os.path.join(folder, f'preview-{name}.png')
        bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    folder = os.path.abspath(args[0])
    os.makedirs(folder, exist_ok=True)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    build_dash()
    build_rim_and_sills()
    build_nose()
    pack()
    M = join()
    print(f"{len(M['tri'])} triangles")
    img = paint_all()
    if '--no-bake' not in args:
        shade = bake_shade(M)
        # The shade is tinted deep blue, never black: a corner of a painted hull keeps its colour.
        tint = np.array([0.82, 0.92, 1.0])
        img *= shade[..., None] ** (1 / 2.2 * (2 - tint))
    img[-WHITE_PX:, -WHITE_PX:] = 1
    png = os.path.join(folder, 'vr_cab_body.png')
    im = save_png(png, img)
    write_mlp(os.path.join(folder, 'vr_cab_body.mlp'), M)
    if '--preview' in args:
        preview(M, im, folder)


main()
