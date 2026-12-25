// Paints the VR edition's effect pictures from plain arithmetic, so they are the project's own art and the
// same bytes on every machine:
//   node scripts/quest/paintEffects.mjs surge <out.png>    the Surge wave's strip (src/quest/stage/surgeWave.ts)
//   cwebp -exact -alpha_q 90 -q 88 -sharp_yuv <out.png> -o src/quest/assets/street/surge_strip.webp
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

const [what, file] = process.argv.slice(2);
if (what === 'surge' && file) writeFileSync(file, surgeStrip());
else {
  console.error('usage: node scripts/quest/paintEffects.mjs surge <out.png>');
  process.exit(1);
}
