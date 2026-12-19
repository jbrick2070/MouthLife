# Runs on iDream (scripts/quest/relief.sh sends it there): Tatami's tilt and height pictures of one surface become one
# 512 x 512 tile, red and green the tilt, blue the height, as plaque_film.png is. Writes one new file.
#   python pack_relief.py <normal.png> <height.png> <out.png>
import sys
import numpy as np
from PIL import Image

N = 512
normal_path, height_path, out_path = sys.argv[1:4]


def small(a):
    """Down to N x N with the edges wrapped, so the tile still meets itself."""
    pad = a.shape[0] // 8
    a = np.pad(a, pad, mode="wrap")
    size = round(N * a.shape[0] / (a.shape[0] - 2 * pad))
    im = Image.fromarray(a.astype(np.float32), "F").resize((size, size), Image.LANCZOS)
    cut = (size - N) // 2
    return np.asarray(im)[cut:cut + N, cut:cut + N]


def grad(a, axis):
    return (np.roll(a, -1, axis) - np.roll(a, 1, axis)) / 2


def seam(a):
    """The step across the tile's edges against the usual step between neighbours: near 1 is a clean tile."""
    across = np.abs(a[0] - a[-1]).mean() + np.abs(a[:, 0] - a[:, -1]).mean()
    usual = np.abs(np.diff(a, axis=0)).mean() + np.abs(np.diff(a, axis=1)).mean()
    return across / max(usual, 1e-6)


rgb = np.asarray(Image.open(normal_path).convert("RGB"), dtype=np.float32) / 255 * 2 - 1
h = np.asarray(Image.open(height_path), dtype=np.float32)
if h.ndim == 3:
    h = h[..., 0]
x, y, height = small(rgb[..., 0]), small(rgb[..., 1]), small(h)
# The picture as a whole may lean; a tile must not.
x, y = x - x.mean(), y - y.mean()
low, high = np.percentile(height, [0.5, 99.5])
height = np.clip((height - low) / max(high - low, 1e-6), 0, 1)
cx = np.corrcoef(x.ravel(), grad(height, 1).ravel())[0, 1]
cy = np.corrcoef(y.ravel(), grad(height, 0).ravel())[0, 1]
out = np.stack([x * 0.5 + 0.5, y * 0.5 + 0.5, height], axis=-1)
Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB").save(out_path)
print(f"tilt {np.hypot(x, y).mean():.3f} mean; seams: red {seam(x):.2f}, green {seam(y):.2f}, height {seam(height):.2f}; "
      f"tilt against the height's slope: red {cx:+.2f}, green {cy:+.2f}")
