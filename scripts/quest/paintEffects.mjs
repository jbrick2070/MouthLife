// Paints the VR edition's two effect pictures from plain arithmetic, so they are the project's own art and
// the same bytes on every machine:
//   node scripts/quest/paintEffects.mjs surge <out.png>    the Surge wave's strip (src/quest/stage/surgeWave.ts)
//   cwebp -exact -alpha_q 90 -q 88 -sharp_yuv <out.png> -o src/quest/assets/street/surge_strip.webp
//   node scripts/quest/paintEffects.mjs sparks <out.png>   what sparks look like (src/quest/stage/sparkShapes.ts)
//   cwebp -exact -alpha_q 95 -q 90 -sharp_yuv <out.png> -o src/quest/assets/street/spark_shapes.webp
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

/** A steady pseudo-random number in [0, 1) for two whole numbers and a seed. */
function hash(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const wrap = (i, n) => ((i % n) + n) % n;

/** Smooth noise in [0, 1] that repeats every `px` cells across. */
function noise(x, y, px, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const at = (i, j) => hash(wrap(ix + i, px), iy + j, seed);
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v);
}
function fbm(x, y, px, seed, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x, y, px, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
    px *= 2;
  }
  return sum / norm;
}

/** Cell pattern that repeats every `px` cells across: the distances to the nearest and second nearest cell points. */
function cells(x, y, px, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i;
      const cy = iy + j;
      const dx = cx + 0.15 + 0.7 * hash(wrap(cx, px), cy, seed) - x;
      const dy = cy + 0.15 + 0.7 * hash(wrap(cx, px), cy, seed + 5) - y;
      const d = Math.hypot(dx, dy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) f2 = d;
    }
  }
  return [f1, f2];
}

function png(width, height, rgba) {
  const crcTable = Array.from({ length: 256 }, (_v, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    let c = 0xffffffff;
    for (const b of body) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * The Surge's strip: across, one repeat of the ring; from the bottom row up, the wave's back from its foot
 * (a thin sheet of water with a lacy edge) to the crest at `crestV`, then the foam lip that stands above it.
 * Colours are the display's own; nothing is pure white.
 */
const SURGE = { w: 1024, h: 512, crestV: 0.84, tileM: 2.1, backM: 1.38, lipM: 0.16 };
function surgeStrip() {
  const { w, h, crestV, tileM, backM, lipM } = SURGE;
  const out = new Uint8Array(w * h * 4);
  const FOAM_LIGHT = hex(0xd2ecee);
  const FOAM_MID = hex(0xa9d4e2);
  const FOAM_DARK = hex(0x7b98d2);
  const wrapX = (d) => d - tileM * Math.round(d / tileM);
  /** The crest rises and dips along the ring (metres). */
  const swell = (u) => 0.055 * (fbm(u * 6, 3.3, 6, 11, 2) - 0.5) * 2;
  // The lip: round foam puffs, big ones in clusters on the crest, smaller ones crowding between and over them.
  const puffs = [];
  const add = (n, seed, y0, ySpan, r0, rSpan) => {
    for (let i = 0; i < n; i++) {
      const u = (i + 0.1 + 0.8 * hash(i, seed, 3)) / n;
      puffs.push({ x: u * tileM, y: backM + y0 + ySpan * hash(i, seed + 1, 3) + swell(u), r: r0 + rSpan * hash(i, seed + 2, 3) ** 1.6, lift: hash(i, seed + 3, 3) * 0.02 });
    }
  };
  add(17, 1, -0.018, 0.03, 0.036, 0.046);
  add(34, 11, -0.012, 0.055, 0.02, 0.026);
  add(46, 21, 0.012, 0.062, 0.011, 0.017);
  const drops = [];
  for (let i = 0; i < 34; i++) {
    const u = (i + hash(i, 7, 3)) / 34;
    drops.push({ x: u * tileM, y: backM + 0.07 + 0.08 * hash(i, 8, 3) ** 1.3 + swell(u) * 0.6, r: 0.004 + 0.009 * hash(i, 9, 3) ** 2 });
  }
  /** The water leans and bends as it climbs, so no line runs dead straight. */
  const flow = (u, Y) => u + (0.16 * (fbm(u * 4, Y * 1.6, 4, 21) - 0.5) + 0.05 * (fbm(u * 12, Y * 3, 12, 22) - 0.5)) * (1 - 0.65 * (Y / backM));
  /** Foam on the back, 0 to 1: nearly whole under the lip, opening into round holes and then a thin net as it trails down. */
  const foamAt = (u, Y) => {
    const s = Y / backM;
    const uw = flow(u, Y);
    const start = 0.3 + 0.62 * smooth(0.3, 0.7, fbm(uw * 9, 1.7, 9, 43, 3));
    const dens = clamp01((s - start) / Math.max(0.05, 1.02 - start));
    const d = dens ** 1.25;
    if (d <= 0.001) return 0;
    const wob = 0.3 * (noise(uw * 40, Y * 12, 40, 44) - 0.5);
    const [f1] = cells(uw * 24 + wob, Y * 6 + wob, 24, 42);
    const [g1] = cells(uw * 58 + wob, Y * 17 + wob, 58, 45);
    const hole = mix(0.74, 0.13, d ** 0.7);
    const big = smooth(hole - 0.05, hole + 0.07, f1);
    const small = smooth(0.2, 0.34, g1 + 0.24 * d);
    return big * small * smooth(0, 0.12, d);
  };
  for (let py = 0; py < h; py++) {
    const v = (h - 0.5 - py) / h;
    const Y = v <= crestV ? (v / crestV) * backM : backM + ((v - crestV) / (1 - crestV)) * lipM;
    for (let px = 0; px < w; px++) {
      const u = (px + 0.5) / w;
      const X = u * tileM;
      const s = Y / backM;
      const uw = flow(u, Y);
      // The body: violet at the foot, teal up the back, bright aqua where the crest is thin.
      let c = mix3(hex(0x4427a0), hex(0x233fae), smooth(0.04, 0.3, s));
      c = mix3(c, hex(0x0a76ac), smooth(0.24, 0.56, s));
      c = mix3(c, hex(0x12b8ba), smooth(0.52, 0.8, s));
      c = mix3(c, hex(0x7deedc), smooth(0.78, 0.98, s) * 0.85);
      // Long glassy ribs up the back.
      const rib = fbm(uw * 22, Y * 1.1, 22, 31, 3);
      const fine = 1 - Math.abs(2 * noise(uw * 46, Y * 1.5, 46, 33) - 1);
      const lift = (smooth(0.42, 0.78, rib) - 0.35) * 0.42 + (fine ** 3 - 0.2) * 0.12;
      c = mix3(c, hex(0x222a88), smooth(0.62, 0.3, rib) * 0.34 * (1 - smooth(0.8, 1, s)));
      c = c.map((k) => k * (1 + lift * (0.55 + 0.6 * s)));
      // Light broken by the surface above: a net of thin bright lines, stretched along the flow.
      const nx = uw * 15 + 1.1 * (fbm(uw * 12, Y * 4, 12, 35, 3) - 0.5);
      const [n1, n2] = cells(nx, Y * 3.4 + 1.1 * (fbm(uw * 12, Y * 4, 12, 36, 3) - 0.5), 15, 37);
      const some = smooth(0.34, 0.66, fbm(uw * 10, Y * 2.2, 10, 38, 2));
      const net = smooth(0.05 + 0.1 * some, 0.0, n2 - n1) * (0.2 + 0.8 * some);
      c = mix3(c, mix3(hex(0x7f8cf4), hex(0x7ff2e8), smooth(0.1, 0.65, s)), net * 0.46 * (1 - 0.6 * smooth(0.75, 1, s)));
      // Foam trailing down from the lip, with its own small shadow on the water under it.
      const onBack = Y <= backM + 0.09;
      const foam = onBack ? foamAt(u, Y) : 0;
      const over = onBack ? foamAt(u - 0.004, Y + 0.02) : 0;
      c = mix3(c, hex(0x1a4f9c), clamp01(over - foam) * 0.5);
      const tone = mix3(FOAM_MID, FOAM_LIGHT, clamp01(0.35 + 0.65 * smooth(0.35, 1, s) + 0.5 * (noise(uw * 70, Y * 30, 70, 61) - 0.5)));
      c = mix3(c, tone, foam * (0.7 + 0.22 * smooth(0.3, 0.9, s)));
      // The lip's puffs, each lit from the upper left; where two meet, the seam sinks into shade.
      let lip = 0;
      let best = -1;
      let second = -1;
      let shade = 0;
      for (const p of puffs) {
        const dx = wrapX(X - p.x);
        const dy = Y - p.y;
        if (Math.abs(dx) > p.r * 1.2 || Math.abs(dy) > p.r * 1.2) continue;
        const wob = 1 + 0.16 * (noise((u + p.r) * 80, Y * 36, 80, 71) - 0.5);
        const d = Math.hypot(dx, dy) / (p.r * wob);
        if (d >= 1.08) continue;
        const dome = Math.sqrt(Math.max(0, 1 - d * d));
        const height = dome * p.r + p.lift + (0.06 - p.r) * 0.4;
        lip = Math.max(lip, smooth(1.08, 0.9, d));
        if (height > best) {
          second = best;
          best = height;
          shade = clamp01(0.46 + 0.4 * (dy / p.r) - 0.26 * (dx / p.r) + 0.2 * dome);
        } else if (height > second) second = height;
      }
      const seam = second > 0 ? smooth(0.012, 0, best - second) : 0;
      shade *= 1 - 0.45 * seam;
      // Its shadow on the back just under it.
      let under = 0;
      if (s < 1.03) for (const p of puffs) {
        if (p.r < 0.034) continue;
        under = Math.max(under, smooth(1.15, 0.45, Math.hypot(wrapX(X - p.x + 0.01), Y - p.y + 0.042) / (p.r * 1.2)));
      }
      c = mix3(c, hex(0x2a66b4), under * 0.5);
      const lipTone = shade > 0.5 ? mix3(FOAM_MID, FOAM_LIGHT, smooth(0.5, 0.8, shade)) : mix3(FOAM_DARK, FOAM_MID, smooth(0.1, 0.5, shade));
      c = mix3(c, lipTone, lip);
      // The foot is the edge of a sheet of water: it ends sharply, in a thin line of small foam.
      const reach = Y - 0.03 - 0.19 * fbm(u * 16, 7.7, 16, 81, 4);
      const edge = smooth(0, 0.014, reach);
      const [e1] = cells(u * 88, Y * 40, 88, 82);
      const hem = edge * smooth(0.05, 0.018, reach) * smooth(0.12, 0.3, e1 + 0.12);
      c = mix3(c, FOAM_LIGHT, hem * 0.8);
      c = mix3(c, FOAM_MID, edge * smooth(0.12, 0.05, reach) * 0.3);
      // The water's top rises and dips under the foam, so no straight line shows between two puffs.
      const top = backM + 0.022 + swell(u) + 0.03 * (fbm(u * 30, 5.1, 30, 91, 2) - 0.5);
      const body = Math.max(edge * (0.72 + 0.27 * smooth(0, 0.22, reach)), foam * smooth(0, 0.05, Y - 0.01) * 0.92) * smooth(top + 0.006, top - 0.006, Y);
      let alpha = Math.max(body, lip);
      for (const p of drops) {
        const dx = wrapX(X - p.x);
        const dy = Y - p.y;
        const d = Math.hypot(dx, dy) / p.r;
        if (d >= 1.3) continue;
        const cover = smooth(1.3, 0.8, d);
        if (cover > alpha) {
          alpha = cover;
          c = mix3(FOAM_DARK, FOAM_LIGHT, clamp01(0.6 + 0.4 * (dy / p.r) - 0.3 * (dx / p.r)));
        }
      }
      // Under a clear texel lies the foam's own colour, so the smaller mip levels never bleed a dark edge.
      if (alpha < 0.02 && Y > backM) c = FOAM_MID;
      const k = (py * w + px) * 4;
      for (let i = 0; i < 3; i++) out[k + i] = Math.round(clamp01(c[i] / 255) * 255);
      out[k + 3] = Math.round(clamp01(alpha) * 255);
    }
  }
  return png(w, h, out);
}

/**
 * The spark shapes: 512 px square, two foam clumps of 256 px above eight cells of 128 px. Every shape is lit
 * from above and a little from the left, and keeps clear of its cell's edge so the smaller mip levels do not mix
 * two shapes. The foam wears its own cool greys; the rest is painted in greys that take the event's colour.
 * Each painter gets x and y in -1..1 (y up) and answers [red, green, blue, cover] in 0..1.
 */
const LIGHT = [-0.36, 0.74, 0.57];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const grey = (v) => [v, v, v];
const unit = (h) => hex(h).map((v) => v / 255);

/** A clump of foam: big bubbles below, smaller ones crowding over and round them, and its own soft shadow. */
function foamClump(seed) {
  const balls = [];
  const add = (n, k, rx, y0, y1, r0, r1, z) => {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.15 + 0.7 * hash(i, k, seed)) / n;
      const x = (t * 2 - 1) * rx;
      const top = mix(y0, y1, 1 - (x / 0.95) ** 2);
      const y = mix(y0, top, hash(i, k + 1, seed));
      balls.push({ x, y, r: mix(r0, r1, hash(i, k + 2, seed)), z: z - y * 0.45 + 0.1 * hash(i, k + 3, seed) });
    }
  };
  add(4, 1, 0.46, -0.3, 0.16, 0.34, 0.42, 0);
  add(8, 11, 0.64, -0.4, 0.42, 0.17, 0.26, 0.14);
  add(13, 21, 0.74, -0.46, 0.6, 0.07, 0.12, 0.24);
  add(12, 31, 0.78, -0.48, 0.68, 0.035, 0.06, 0.3);
  const DARK = unit(0x7f9cc9);
  const MID = unit(0xbdd3e4);
  const PALE = unit(0xe0ecf0);
  return (x, y) => {
    let best = -9;
    let second = -9;
    let n = null;
    for (const b of balls) {
      const dx = (x - b.x) / b.r;
      const dy = (y - b.y) / b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 1) continue;
      const nz = Math.sqrt(1 - d2);
      const h = b.z + nz * b.r;
      if (h > best) {
        second = best;
        best = h;
        n = [dx, dy, nz];
      } else if (h > second) second = h;
    }
    if (!n) {
      // Its shadow on the ground, so it sits there and does not hover.
      const d = Math.hypot(x / 0.86, (y + 0.5) / 0.26);
      return [...unit(0x26345e), 0.42 * smooth(1, 0.35, d)];
    }
    const pores = smooth(0.1, 0.3, cells(x * 13 + 40, y * 13 + 40, 9999, seed + 7)[0]);
    // The whole clump is lit as one soft heap first, and each bubble a little on its own.
    const heap = smooth(-0.6, 0.5, y - 0.25 * x);
    let l = 0.16 + 0.34 * heap + 0.44 * Math.max(0, dot3(n, LIGHT)) + 0.08 * n[2];
    l *= 1 - 0.3 * smooth(0.09, 0, best - second);
    l *= mix(0.93, 1, pores);
    let c = l < 0.5 ? mix3(DARK, MID, smooth(0.12, 0.5, l)) : mix3(MID, PALE, smooth(0.5, 0.84, l));
    // Light off the wet ground under it.
    c = mix3(c, unit(0x86d8dc), 0.3 * smooth(0.1, -0.55, y) * Math.max(0, -n[1]));
    return [...c, 1];
  };
}

/** A soap bubble: a bright rim that turns from mint to pink, a window of light, nearly clear in the middle. */
function bubble(x, y) {
  const r = Math.hypot(x, y) / 0.86;
  if (r >= 1.04) return [0.7, 0.8, 0.85, 0];
  const a = Math.atan2(y, x);
  const hue = 0.5 + 0.5 * Math.sin(a * 2 + 0.8);
  const rim = smooth(0.7, 0.93, r) * smooth(1.03, 0.97, r);
  const line = smooth(0.89, 0.94, r) * smooth(1.03, 0.985, r);
  let c = mix3(mix3(unit(0x9cf0e0), unit(0xf3b4e4), hue), grey(0.86), 0.35);
  c = mix3(mix3(c, grey(0.56), 0.45), c, line);
  const win = smooth(0.13, 0.03, Math.abs(Math.hypot(x, y) - 0.6)) * smooth(0.62, 0.3, Math.abs(a - 2.2));
  const low = smooth(0.09, 0.02, Math.abs(Math.hypot(x, y) - 0.66)) * smooth(0.4, 0.12, Math.abs(a + 0.9)) * 0.7;
  c = mix3(c, grey(1), Math.max(win, low));
  return [...c, Math.max(0.16 * smooth(1.02, 0.96, r), rim * 0.62, line * 0.95, win, low * 0.8)];
}

/** Rounds two distances into one soft shape. */
const melt = (a, b, k) => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return mix(b, a, h) - k * h * (1 - h);
};
/** A soft, wet body from a signed distance: how it faces, and how far inside its edge a point lies. */
function bulge(shape, x, y, depth) {
  const height = (px, py) => {
    const t = clamp01(-shape(px, py) / depth);
    return depth * Math.sqrt(Math.max(0, 1 - (1 - t) ** 2));
  };
  const e = 0.012;
  const gx = (height(x + e, y) - height(x - e, y)) / (2 * e);
  const gy = (height(x, y + e) - height(x, y - e)) / (2 * e);
  const k = 1 / Math.hypot(gx, gy, 1);
  return [-gx * k, -gy * k, k];
}

/** A drop of jelly: a wobbly lump with a smaller one breaking off, dark at its rim, glowing where light leaves it. */
function jelly(x, y) {
  const shape = (px, py) => {
    const wob = 0.03 * Math.sin(3 * Math.atan2(py + 0.1, px + 0.1) + 0.6);
    return Math.min(
      melt(Math.hypot(px + 0.1, (py + 0.12) * 1.08) - 0.56 - wob, Math.hypot(px - 0.42, py - 0.32) - 0.25, 0.3),
      Math.hypot(px + 0.5, py - 0.63) - 0.12,
    );
  };
  const d = shape(x, y);
  const n = bulge(shape, x, y, 0.42);
  const inside = clamp01(-d / 0.42);
  let l = 0.64 + 0.16 * Math.max(0, dot3(n, LIGHT)) + 0.3 * Math.max(0, -n[1]) * smooth(0, 0.35, inside);
  l *= mix(0.6, 1, smooth(0.0, 0.14, -d));
  const spot = smooth(0.9, 0.975, dot3(n, LIGHT)) * smooth(0.05, 0.14, -d);
  const c = mix3([l * 0.98, l, l * 0.94], grey(1), spot);
  return [...c, smooth(0.012, -0.012, d) * mix(0.96, 0.86, smooth(0.1, 0.4, -d))];
}

/** A drop of water flying up the picture: round head, drawn-out tail; clear in the middle, bright along one side. */
function waterDrop(x, y) {
  const half = (py) => {
    if (py >= 0.3) return Math.sqrt(Math.max(0, 0.42 ** 2 - (py - 0.3) ** 2));
    const t = clamp01((0.3 - py) / 1.14);
    return 0.42 * (1 - t * t) * (1 - 0.42 * t);
  };
  const shape = (px, py) => {
    if (py > 0.72) return Math.hypot(px, py - 0.3) - 0.42;
    if (py < -0.84) return Math.hypot(px, py + 0.84);
    return (Math.abs(px) - half(py)) * 0.92;
  };
  const d = shape(x, y);
  const n = bulge(shape, x, y, 0.36);
  const inside = clamp01(-d / 0.3);
  let l = mix(0.5, 0.78, smooth(0, 0.6, inside));
  l += 0.34 * Math.max(0, -n[1] * 0.7 + n[0] * 0.5) * smooth(0.06, 0.4, inside);
  const spot = Math.max(smooth(0.86, 0.95, dot3(n, LIGHT)) * smooth(0.03, 0.08, -d), smooth(0.07, 0.03, Math.abs(x + 0.13)) * smooth(-0.62, -0.1, y) * smooth(0.32, 0.12, y) * smooth(0.02, 0.06, -d) * 0.8);
  const c = mix3([l * 0.94, l, l * 1.03], grey(1), spot);
  return [...c, smooth(0.012, -0.012, d) * mix(0.95, 0.72, smooth(0.3, 0.9, inside))];
}

/** A star with five rounded points, cut like a badge: each point has a lit and a shaded side. */
function star(x, y) {
  const R = 0.8;
  const r = 0.43 * R;
  const step = (Math.PI * 2) / 5;
  const a = Math.atan2(x, y);
  const k = Math.round(a / step);
  const local = a - k * step;
  const len = Math.hypot(x, y);
  // One half of one point, folded: from its tip to the notch beside it.
  const px = Math.abs(Math.sin(local)) * len;
  const py = Math.cos(local) * len;
  const nx = Math.sin(step / 2) * r;
  const ny = Math.cos(step / 2) * r;
  const ex = nx;
  const ey = ny - R;
  const cross = (px * ey - (py - R) * ex) / Math.hypot(ex, ey);
  const t = clamp01((px * ex + (py - R) * ey) / (ex * ex + ey * ey));
  const seg = Math.hypot(px - ex * t, py - R - ey * t);
  const d = (cross > 0 ? -seg : seg) - 0.07;
  // Which way this half's slope looks (its outward normal in the picture).
  const side = Math.sign(local) || 1;
  const na = k * step + side * (Math.PI / 2 - Math.atan2(nx, R - ny));
  const facing = Math.sin(na) * LIGHT[0] + Math.cos(na) * LIGHT[1];
  let l = 0.74 + 0.24 * facing;
  l = mix(l, 0.9, smooth(0.2, 0, len) * 0.5);
  // A darker edge, so it reads on a bright street too.
  l *= mix(0.6, 1, smooth(0.015, 0.075, -d));
  l = Math.min(l, 0.94);
  return [l, l * 0.985, l * 0.93, smooth(0.012, -0.012, d)];
}

/** A flake of biofilm: a torn, curled chip with a thick lower edge and small pits. */
function flake(x, y) {
  const corners = [[-0.72, 0.18], [-0.38, 0.64], [0.16, 0.5], [0.66, 0.62], [0.78, 0.02], [0.4, -0.44], [-0.08, -0.36], [-0.5, -0.6]];
  const poly = (px, py) => {
    let d = 9;
    let inside = false;
    for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
      const [ax, ay] = corners[j];
      const [bx, by] = corners[i];
      const ex = bx - ax;
      const ey = by - ay;
      const t = clamp01(((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey));
      d = Math.min(d, Math.hypot(px - ax - ex * t, py - ay - ey * t));
      if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
    }
    return (inside ? -d : d) - 0.05 + 0.05 * (noise(px * 6 + 20, py * 6 + 20, 9999, 5) - 0.5);
  };
  const top = poly(x, y);
  const under = poly(x + 0.03, y + 0.13);
  const d = Math.min(top, under);
  if (top > 0.004) return [0.34, 0.33, 0.36, smooth(0.012, -0.012, d)];
  const curl = 0.5 + 0.5 * Math.sin(x * 2.6 + y * 1.4 + 0.6);
  let l = 0.56 + 0.26 * curl + 0.16 * smooth(0.12, 0.02, -top) * smooth(-0.3, 0.5, y - x * 0.4);
  l *= 1 - 0.28 * smooth(0.3, 0.12, cells(x * 4 + 30, y * 4 + 30, 9999, 9)[0]);
  l *= mix(0.86, 1, noise(x * 14 + 30, y * 14 + 30, 9999, 3));
  return [l, l * 0.99, l * 0.96, smooth(0.012, -0.012, d)];
}

/** The soft round mote the cab has always drawn. */
function softDot(x, y) {
  const r2 = x * x + y * y;
  const near = Math.max(0, 1 - r2 / 0.86 ** 2);
  // 0.74 in linear light is a tint's own colour (sparkShapes.ts multiplies by 1.35); its middle is brighter.
  const l = 1.055 * (0.74 + 0.26 * near) ** (1 / 2.4) - 0.055;
  return [l, l, l, near ** 1.5 * 0.9];
}

/** A six-sided chip of crystal, cut flat on top. */
function crystal(x, y) {
  const tall = y * 0.82;
  const hexa = (px, py, r) => {
    let d = -9;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6 + 0.16;
      d = Math.max(d, px * Math.cos(a) + py * Math.sin(a) - r);
    }
    return d;
  };
  const d = hexa(x, tall, 0.62) - 0.03;
  const top = hexa(x, tall - 0.06, 0.33);
  let l;
  if (top < 0) {
    l = 0.84;
    const band = Math.abs(x * 0.8 + tall * 0.6 - 0.04);
    if (band < 0.075) l = 1;
  } else {
    let k = 0;
    let far = -9;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6 + 0.16;
      const v = x * Math.cos(a) + (tall - 0.04) * Math.sin(a);
      if (v > far) {
        far = v;
        k = a;
      }
    }
    l = 0.6 + 0.32 * (Math.cos(k) * LIGHT[0] + Math.sin(k) * LIGHT[1]);
  }
  l *= mix(0.62, 1, smooth(0.0, 0.05, -d));
  l = mix(l, 0.95, smooth(0.03, 0.0, Math.abs(top)) * 0.55);
  return [l * 0.97, l, Math.min(1, l * 1.02), smooth(0.012, -0.012, d) * 0.95];
}

/** A little cube of sugar: three grainy faces. */
function sugar(x, y) {
  const c30 = Math.cos(Math.PI / 6);
  const R = 0.78;
  let d = -9;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    d = Math.max(d, x * Math.cos(a) + y * Math.sin(a) - R * c30);
  }
  // The three faces meet in the middle: above both slopes is the top, else left or right.
  const slope = Math.abs(x) * Math.tan(Math.PI / 6);
  const topFace = y > slope;
  let l = topFace ? 0.86 : x < 0 ? 0.68 : 0.47;
  const grain = hash(Math.floor(x * 15 + 60), Math.floor(y * 15 + 60), 5);
  l += (grain - 0.5) * 0.16 + (grain > 0.93 ? 0.14 : 0);
  const seam = Math.min(Math.abs(y - slope) * c30, y < 0 ? Math.abs(x) : 9);
  l = mix(l, 0.93, smooth(0.045, 0.01, seam) * 0.6);
  l *= mix(0.62, 1, smooth(0.0, 0.05, -d));
  return [l, l * 0.99, l * 0.97, smooth(0.012, -0.012, d)];
}

function sparkShapes() {
  const size = 512;
  const out = new Uint8Array(size * size * 4);
  const FINE = 4;
  const cell = (cx, cy, cs, paint) => {
    for (let j = 0; j < cs; j++) {
      for (let i = 0; i < cs; i++) {
        let a = 0;
        const c = [0, 0, 0];
        const plain = [0, 0, 0];
        for (let s = 0; s < FINE * FINE; s++) {
          const x = ((i + ((s % FINE) + 0.5) / FINE) / cs) * 2 - 1;
          const y = 1 - ((j + (Math.floor(s / FINE) + 0.5) / FINE) / cs) * 2;
          const v = paint(x, y);
          a += v[3];
          for (let k = 0; k < 3; k++) {
            c[k] += v[k] * v[3];
            plain[k] += v[k];
          }
        }
        const o = ((cy + j) * size + cx + i) * 4;
        // Under a clear texel lies the shape's own colour, so no mip level bleeds a dark edge.
        for (let k = 0; k < 3; k++) out[o + k] = Math.round(clamp01(a > 0.01 ? c[k] / a : plain[k] / (FINE * FINE)) * 255);
        out[o + 3] = Math.round(clamp01(a / (FINE * FINE)) * 255);
      }
    }
  };
  cell(0, 0, 256, foamClump(3));
  cell(256, 0, 256, foamClump(8));
  [bubble, jelly, waterDrop, star, flake, softDot, crystal, sugar].forEach((paint, i) => cell((i % 4) * 128, 256 + Math.floor(i / 4) * 128, 128, paint));
  return png(size, size, out);
}

const PAINT = { surge: surgeStrip, sparks: sparkShapes };
const [what, file] = process.argv.slice(2);
if (PAINT[what] && file) writeFileSync(file, PAINT[what]());
else {
  console.error('usage: node scripts/quest/paintEffects.mjs surge|sparks <out.png>');
  process.exit(1);
}
