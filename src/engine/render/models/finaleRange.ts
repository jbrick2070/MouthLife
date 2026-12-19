import { finaleHash } from '../../../config/cityFinale';

/**
 * The mountains of Accra's ending: Pikes Peak between two lower peaks, with snow, forest at the foot, pines, the cog
 * railway with its train, and the summit house with its beacon. They stand behind the skyline in place of the drawing's
 * flat ones, which the hero shot comes close to. The same numbers as native-apple's `FinaleRange.swift` (compared by
 * tests/finaleModels.test.ts).
 */
export interface RangeCorner {
  /** On the drawing, and how far behind it. */
  x: number;
  y: number;
  back: number;
  color: number;
  shade: number;
  light: boolean;
}

/** Each peak: its middle, height, half width, how far back its top is and how far its foot comes forward. */
export const RANGE_PEAKS: readonly (readonly [number, number, number, number, number])[] = [
  [53, 6.7, 8.6, 4.5, 4.3],
  [46, 4.2, 5.6, 3.5, 3.2],
  [64, 4.9, 6.2, 3.5, 3.3],
];
export const RANGE_FROM = 40;
export const RANGE_TO = 70.5;
export const RANGE_FRONT = 0.5;
export const RANGE_STEP = 0.5;
export const RANGE_ROWS = 9;
/** The light on them: from the left, above and in front. */
const LIGHT = [-0.56, 0.6, 0.57] as const;
/** The railway: from the lodge up to the summit house. */
export const RANGE_TRACK = [60.4, 1.5, 53.7, 4.2] as const;

type V = readonly [number, number, number];

const trackAt = (s: number): readonly [number, number] => [
  RANGE_TRACK[0] + (RANGE_TRACK[2] - RANGE_TRACK[0]) * s,
  RANGE_TRACK[1] + (RANGE_TRACK[3] - RANGE_TRACK[1]) * s,
];

/** How high the smooth mountains are there. */
export function rangeHeight(x: number, back: number): number {
  let h = 0;
  for (const [cx, top, half, behind, forward] of RANGE_PEAKS) {
    const far = Math.hypot((x - cx) / half, (back - behind) / forward);
    h = Math.max(h, top * (1 - Math.pow(far, 0.92)));
  }
  return h;
}

/** Every corner of every triangle, in order. */
export function finaleRangeCorners(): RangeCorner[] {
  const out: RangeCorner[] = [];
  /** A flat face, lit by the way it faces. `back` grows away from the camera. */
  const face = (points: readonly V[], color: number, light = false, gloom = 0.46): void => {
    const [a, b, c] = points;
    const u = [b[0] - a[0], b[1] - a[1], a[2] - b[2]];
    const v = [c[0] - a[0], c[1] - a[1], a[2] - c[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.max(1e-9, Math.hypot(n[0], n[1], n[2]));
    // every face we see is turned to us or upwards
    const turn = n[2] + 0.35 * n[1] < 0 ? -1 : 1;
    const lit = Math.max(0, (turn * (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])) / len);
    const shade = light ? 1 : gloom + (1.04 - gloom) * lit;
    for (let i = 1; i < points.length - 1; i++) for (const p of [points[0], points[i], points[i + 1]]) out.push({ x: p[0], y: p[1], back: p[2], color, shade, light });
  };

  const cols = Math.round((RANGE_TO - RANGE_FROM) / RANGE_STEP);
  const ground = (col: number, row: number): V => {
    const rough = (seed: number): number => finaleHash(col * 31 + row, seed) - 0.5;
    const back = RANGE_FRONT + row * RANGE_STEP;
    const x = RANGE_FROM + col * RANGE_STEP;
    if (row === 0 || col === 0 || col === cols) return [x, -0.05, back];
    const h = rangeHeight(x, back);
    // the rocks are smoothed under the railway, and at the tops
    let free = 1;
    for (let s = 0; s <= 8; s++) {
      const at = trackAt(s / 8);
      free = Math.min(free, Math.hypot(x - at[0], back - at[1]) / 0.9);
    }
    for (const [cx, , , behind] of RANGE_PEAKS) free = Math.min(free, Math.hypot(x - cx, back - behind) / 0.6);
    const wild = h <= 0 ? 0 : free * Math.min(1, h / 1.2);
    return [x + 0.34 * RANGE_STEP * rough(901) * wild, Math.max(-0.05, h + 0.62 * rough(902) * wild), back + 0.34 * RANGE_STEP * rough(903) * wild];
  };
  const paint = (a: V, b: V, c: V, seed: number): number => {
    const y = (a[1] + b[1] + c[1]) / 3;
    const x = (a[0] + b[0] + c[0]) / 3;
    const chance = finaleHash(seed, 904);
    const top = x > 49.5 && x < 58.5 ? 6.7 : 4.5;
    if (y > top * 0.66 + 0.7 * (chance - 0.5)) return chance > 0.5 ? 0xf8fafc : 0xe6edf7;
    if (y < 0.95 + 0.8 * (chance - 0.5)) return chance > 0.5 ? 0x2b6a45 : 0x24593c;
    return [0x7b88b8, 0x6b78aa, 0x8a93bb, 0x7580a6][Math.floor(chance * 4) % 4];
  };
  for (let row = 0; row < RANGE_ROWS; row++) {
    for (let col = 0; col < cols; col++) {
      const [a, b, c, d] = [ground(col, row), ground(col + 1, row), ground(col + 1, row + 1), ground(col, row + 1)];
      if (Math.max(a[1], b[1], c[1], d[1]) <= 0) continue;
      const seed = row * 400 + col * 2;
      // the fold alternates, so no grid shows
      if ((row + col) % 2 === 0) {
        face([a, b, c], paint(a, b, c, seed));
        face([a, c, d], paint(a, c, d, seed + 1));
      } else {
        face([a, b, d], paint(a, b, d, seed));
        face([b, c, d], paint(b, c, d, seed + 1));
      }
    }
  }

  // the pines at the foot
  for (let i = 0; i < 26; i++) {
    const x = 40.8 + i * 1.12 + 0.6 * (finaleHash(i, 911) - 0.5);
    const back = 0.55 + 1.5 * finaleHash(i, 912);
    const tall = 1.15 + 0.75 * finaleHash(i, 913);
    const foot = Math.max(-0.05, rangeHeight(x, back) - 0.15);
    if (foot > 1.9) continue;
    const green = [0x1c6b3c, 0x17592f, 0x237a47][Math.floor(finaleHash(i, 914) * 3) % 3];
    for (let tier = 0; tier < 3; tier++) {
      const low = foot + tall * (0.1 + 0.26 * tier);
      const high = foot + tall * Math.min(1, 0.52 + 0.26 * tier);
      const wide = tall * (0.27 - 0.065 * tier);
      for (let k = 0; k < 6; k++) {
        const [p, q] = [(k / 6) * 2 * Math.PI + i, ((k + 1) / 6) * 2 * Math.PI + i];
        face([[x + Math.cos(p) * wide, low, back + Math.sin(p) * wide], [x + Math.cos(q) * wide, low, back + Math.sin(q) * wide], [x, high, back]], green, false, 0.4);
      }
    }
  }

  /** An upright box along a line on the drawing: its two ends (the middle of its foot), height and depth. */
  const box = (from: V, to: V, height: number, deep: number, color: number, roof: number): void => {
    const f = deep / 2;
    const front: V[] = [[from[0], from[1], from[2] - f], [to[0], to[1], to[2] - f], [to[0], to[1] + height, to[2] - f], [from[0], from[1] + height, from[2] - f]];
    const rear: V[] = front.map((p) => [p[0], p[1], p[2] + deep] as const);
    face(front, color, false, 0.7);
    face([front[3], front[2], rear[2], rear[3]], roof, false, 0.7);
    face([front[0], front[3], rear[3], rear[0]], color, false, 0.6);
    face([front[1], front[2], rear[2], rear[1]], color, false, 0.6);
  };
  /** A lit window on a box's front: its share of the box from its start to its end, and its height. */
  const window = (from: V, to: V, deep: number, a: number, b: number, low: number, high: number, color: number): void => {
    const at = (s: number, up: number): V => [from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s + up, from[2] + (to[2] - from[2]) * s - deep / 2 - 0.015];
    face([at(a, low), at(b, low), at(b, high), at(a, high)], color, true);
  };
  const onTrack = (s: number, up: number): V => {
    const [x, back] = trackAt(s);
    return [x, Math.max(0, rangeHeight(x, back)) + up, back];
  };
  // the railway on its bed, and its two cars
  for (let i = 0; i < 16; i++) box(onTrack(i / 16, 0.02), onTrack((i + 1) / 16, 0.02), 0.13, 0.5, 0x8f9bb0, 0xcbd5e1);
  for (const s of [0.36, 0.53]) {
    const [from, to] = [onTrack(s, 0.18), onTrack(s + 0.145, 0.18)];
    box(from, to, 0.5, 0.42, 0xdc2626, 0xf1f5f9);
    for (const w of [0.1, 0.4, 0.7]) window(from, to, 0.42, w, w + 0.2, 0.2, 0.4, 0xfde047);
  }
  // the summit house and its beacon
  const [cx, top, , behind] = RANGE_PEAKS[0];
  const [west, east]: V[] = [[cx - 0.75, top - 0.32, behind - 0.1], [cx + 0.75, top - 0.32, behind - 0.1]];
  box(west, east, 0.5, 0.7, 0xe2e8f0, 0x94a3b8);
  for (const w of [0.08, 0.3, 0.52, 0.74]) window(west, east, 0.7, w, w + 0.16, 0.14, 0.36, 0xfde047);
  box([cx - 0.03, top + 0.18, behind], [cx + 0.03, top + 0.18, behind], 0.6, 0.06, 0xe2e8f0, 0xe2e8f0);
  const lamp: V = [cx, top + 0.88, behind - 0.05];
  for (let k = 0; k < 10; k++) {
    const [p, q] = [(k / 10) * 2 * Math.PI, ((k + 1) / 10) * 2 * Math.PI];
    face([lamp, [lamp[0] + 0.15 * Math.cos(p), lamp[1] + 0.15 * Math.sin(p), lamp[2]], [lamp[0] + 0.15 * Math.cos(q), lamp[1] + 0.15 * Math.sin(q), lamp[2]]], 0xf87171, true);
  }
  return out;
}
