/**
 * The cities' signs for the finale's solid badges, coins and circling signs: one clean outline to a shape, and
 * round things round. The skyline drawings' own signs (`@emblem`) are made of a few overlapping pieces and
 * twenty-sided circles: fine while they are small and flat, but a raised edge shows every seam and corner. So a sign
 * is drawn twice on purpose; the stardust and the flat show keep to `@emblem`. After changing either, run
 * `npx vite-node scripts/solid-signs.ts --write`: it writes the numbers that this file's tests and its Swift twin's
 * (SolidSigns.swift) both read, and a changed `@emblem` fails here until its solid sign has been looked at.
 */
import * as THREE from 'three';
import type { SkylinePiece } from '../../../config/citySkylineGeometry';

type Point = readonly [number, number];

/** How finely round things are cut, in degrees. */
const ROUND_DEG = 6;

/** Tips and notches of the maple leaf's right half, from the stem up to the top point; the left half mirrors them. */
const LEAF: readonly Point[] = [
  [0, -0.36], [0.3, -0.5], [0.36, -0.4], [0.68, -0.47], [0.56, -0.28], [0.68, -0.2], [0.36, -0.02],
  [0.82, -0.04], [0.76, 0.12], [0.98, 0.24], [0.78, 0.32], [0.86, 0.6], [0.6, 0.46], [0.52, 0.56], [0.27, 0.22],
  [0.46, 0.62], [0.31, 0.62], [0.3, 0.84], [0.16, 0.78], [0, 1],
];
/** How far the leaf's edges curve in between a tip and a notch, as a share of their length. */
const LEAF_BEND = 0.1;
/** The leaf's five veins, from its foot toward the lobes. */
const VEINS: readonly Point[] = [[0, 0.84], [0.7, 0.42], [-0.7, 0.42], [0.5, -0.36], [-0.5, -0.36]];

/** The fleur-de-lis: outlines as cubic curves, a start point and then three points to a curve. */
const FLEUR_PETAL: readonly Point[] = [
  [0, 1], [0.06, 0.82], [0.28, 0.66], [0.28, 0.4], [0.28, 0.18], [0.13, 0.06], [0.11, -0.14],
  [0.04, -0.14], [-0.04, -0.14], [-0.11, -0.14], [-0.13, 0.06], [-0.28, 0.18], [-0.28, 0.4], [-0.28, 0.66], [-0.06, 0.82], [0, 1],
];
const FLEUR_SIDE: readonly Point[] = [
  [0.15, -0.14], [0.18, 0.08], [0.3, 0.52], [0.6, 0.52], [0.82, 0.52], [0.95, 0.35], [0.95, 0.14],
  [0.95, -0.04], [0.83, -0.14], [0.71, -0.12], [0.59, -0.1], [0.56, 0.03], [0.64, 0.09], [0.69, 0.13], [0.74, 0.14], [0.73, 0.2],
  [0.72, 0.27], [0.64, 0.29], [0.58, 0.27], [0.45, 0.23], [0.37, 0.04], [0.35, -0.14],
];
const FLEUR_TAIL: readonly Point[] = [
  [-0.1, -0.28], [-0.03, -0.28], [0.03, -0.28], [0.1, -0.28], [0.11, -0.46], [0.19, -0.58], [0, -0.92],
  [-0.19, -0.58], [-0.11, -0.46], [-0.1, -0.28],
];
const FLEUR_FOOT: readonly Point[] = [
  [0.15, -0.28], [0.22, -0.28], [0.28, -0.28], [0.35, -0.28], [0.36, -0.42], [0.43, -0.49], [0.57, -0.47],
  [0.54, -0.66], [0.33, -0.72], [0.23, -0.56], [0.18, -0.48], [0.16, -0.4], [0.15, -0.28],
];

const mirrored = (points: readonly Point[]): Point[] => points.map(([x, y]) => [-x, y] as const);

/** A closed outline from cubic curves. */
function curves(p: readonly Point[], steps = 8): Point[] {
  const out: Point[] = [];
  for (let i = 0; i + 3 < p.length; i += 3) {
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const u = 1 - t;
      const at = (k: 0 | 1): number =>
        u * u * u * p[i][k] + 3 * u * u * t * p[i + 1][k] + 3 * u * t * t * p[i + 2][k] + t * t * t * p[i + 3][k];
      out.push([at(0), at(1)]);
    }
  }
  const [last, first] = [p[p.length - 1], p[0]];
  if (Math.hypot(last[0] - first[0], last[1] - first[1]) > 1e-6) out.push(last);
  return out;
}

/** The maple leaf's outline, counterclockwise. */
export function mapleLeafOutline(): Point[] {
  const full = [...LEAF, ...mirrored(LEAF.slice(1, -1)).reverse()];
  return full.flatMap(([ax, ay], i) => {
    const [bx, by] = full[(i + 1) % full.length];
    const cx = (ax + bx) / 2 - (by - ay) * LEAF_BEND;
    const cy = (ay + by) / 2 + (bx - ax) * LEAF_BEND;
    return [0, 0.25, 0.5, 0.75].map((t): Point => {
      const u = 1 - t;
      return [u * u * ax + 2 * t * u * cx + t * t * bx, u * u * ay + 2 * t * u * cy + t * t * by];
    });
  });
}

/** Points along a circle from one angle to another, in degrees, both ends included. */
function round(cx: number, cy: number, r: number, from = 0, to = 360 - ROUND_DEG): Point[] {
  const n = Math.max(1, Math.round(Math.abs(to - from) / ROUND_DEG));
  return Array.from({ length: n + 1 }, (_, i): Point => {
    const a = THREE.MathUtils.degToRad(from + ((to - from) * i) / n);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}

const band = (r: number, thick: number, from: number, to: number): Point[] => [...round(0, 0, r, from, to), ...round(0, 0, r - thick, to, from)];

function star(cx: number, cy: number, r: number): Point[] {
  return Array.from({ length: 10 }, (_, i): Point => {
    const a = THREE.MathUtils.degToRad(90 + i * 36);
    const reach = i % 2 === 0 ? r : r * 0.42;
    return [cx + Math.cos(a) * reach, cy + Math.sin(a) * reach];
  });
}

function hand(x: number, y: number, wide: number): Point[] {
  const len = Math.hypot(x, y);
  const [nx, ny] = [(-y / len) * wide * 0.5, (x / len) * wide * 0.5];
  return [[nx, ny], [-nx, -ny], [x - nx, y - ny], [x + nx, y + ny]];
}

/** The crescent: the right half of a disc, with half of a narrower one taken out, turned to face left. */
function crescent(): Point[] {
  // short of the points, where the shape would be narrower than its raised edge, with a small round end
  const edge = (wide: number): Point[] => round(0, 0, 0.9, -78, 78).map(([x, y]) => [0.1 - x * wide, -y] as const);
  const end = (y: number): Point => [0.1 - 0.13, y];
  return [...edge(1), end(-0.905), ...edge(0.5).reverse(), end(0.905)];
}

/** One flat shape of a sign: its colour and its closed outline. */
export type SignShape = readonly [color: number, outline: readonly Point[]];

const DRAWINGS: readonly (() => readonly SignShape[])[] = [
  // Toronto: the maple leaf on its stem
  () => [[0xb91c1c, [[-0.032, -0.3], [-0.045, -0.98], [0.075, -0.98], [0.032, -0.3]]], [0xdc2626, mapleLeafOutline()]],
  // New Orleans: the fleur-de-lis (a touch of difference between the golds keeps each petal's edge)
  () => [
    [0xdfa70a, curves(FLEUR_SIDE)], [0xdfa70b, curves(mirrored(FLEUR_SIDE))],
    [0xdfa70c, curves(FLEUR_FOOT)], [0xdfa70d, curves(mirrored(FLEUR_FOOT))],
    [0xeab308, curves(FLEUR_PETAL)], [0xeab309, curves(FLEUR_TAIL)],
    [0xca8a04, [[-0.44, -0.29], [0.44, -0.29], [0.44, -0.13], [-0.44, -0.13]]],
  ],
  // Neo-Tokyo: the neon acid clock, safe side and acid side
  () => [
    [0xf472b6, round(0, 0, 0.98)], [0x1e1b4b, round(0, 0, 0.84)],
    [0x34d399, band(0.74, 0.12, -90, 90)], [0xf59e0b, band(0.74, 0.12, 90, 270)],
    ...[0, 90, 180, 270].map((a) => [0xf8fafc, round(0.49 * Math.cos((a * Math.PI) / 180), 0.49 * Math.sin((a * Math.PI) / 180), 0.06)] as const),
    [0xf1f5f9, hand(0, 0.4, 0.09)], [0xf1f5f9, hand(0.32, -0.185, 0.09)], [0xfde047, round(0, 0, 0.1)],
  ],
  // Accra & Colorado Springs: Ghana's black star in a ring of red, gold and green
  () => [
    [0xdc2626, band(0.98, 0.14, 90, 210)], [0xfbbf24, band(0.98, 0.14, 210, 330)], [0x16a34a, band(0.98, 0.14, 330, 450)],
    [0xfbbf25, star(0, 0.02, 0.86)], [0x0f172a, star(0, 0.02, 0.7)],
  ],
  // Station Aurora: a crescent Moon and stars
  () => [[0xe2e8f0, crescent()], [0xfde047, star(0.42, 0.22, 0.3)], [0x93c5fd, star(0.5, -0.36, 0.16)], [0xf8fafc, round(0.18, 0.62, 0.05)]],
  // Geyser Reef: the drop and two rings on the water.
  () => [
    [0x18b7b1, [...round(0, 0.12, 0.53, 180, 360), [0, 1]]], [0xe0fff9, round(-0.15, 0.08, 0.19)],
    [0x0e758a, band(0.77, 0.16, 208, 332)], [0xfa925b, band(1, 0.13, 226, 314)],
  ],
  // Lantern Canals: bronze caps and a silk tassel.
  () => [
    [0xd74737, round(0, 0.11, 0.71)], [0xffa839, round(0, 0.11, 0.52)],
    [0xfff1a1, [[-0.16, -0.47], [0.16, -0.47], [0.16, 0.69], [-0.16, 0.69]]],
    [0x843650, [[-0.39, 0.69], [0.39, 0.69], [0.39, 0.88], [-0.39, 0.88]]],
    [0x843650, [[-0.39, -0.66], [0.39, -0.66], [0.39, -0.47], [-0.39, -0.47]]],
    [0xe16538, [[-0.22, -0.98], [0.22, -0.98], [0.09, -0.66], [-0.09, -0.66]]],
  ],
  // Prism Vault: the edges of the six facets meet exactly at the equator.
  () => [
    [0x61d9f9, [[-0.87, 0], [0, 1], [-0.31, 0]]], [0xd7fbff, [[-0.31, 0], [0, 1], [0.31, 0]]],
    [0xf298ff, [[0.31, 0], [0, 1], [0.87, 0]]], [0x4851b8, [[-0.87, 0], [-0.31, 0], [0, -1]]],
    [0x338cdf, [[-0.31, 0], [0.31, 0], [0, -1]]], [0x8b58cc, [[0.31, 0], [0.87, 0], [0, -1]]],
  ],
];

/** The shapes of the sign of the city at `index`, back to front; empty for any other. */
export const signShapes = (index: number): readonly SignShape[] => DRAWINGS[index]?.() ?? [];

/** The sign of the city at `index`, as pieces like the skyline drawing's; `drawn` (that drawing's sign) for any other. */
export function solidSign(index: number, drawn: readonly SkylinePiece[]): readonly SkylinePiece[] {
  const like = drawn[0];
  const shapes = signShapes(index);
  if (!like || shapes.length === 0) return drawn;
  return shapes.map(([color, outline]) => ({
    ...like,
    color,
    tris: THREE.ShapeUtils.triangulateShape(outline.map(([x, y]) => new THREE.Vector2(x, y)), []).flatMap((t) => t.flatMap((i) => [...outline[i]])),
  }));
}

/** Fine gold lines on a sign's face (the leaf's veins), three points to a triangle. */
export function signLines(index: number): number[] {
  if (index !== 0) return [];
  const [fx, fy] = [0, -0.34];
  return VEINS.flatMap(([x, y]) => {
    const len = Math.hypot(x - fx, y - fy);
    const nx = (-(y - fy) / len) * 0.017;
    const ny = ((x - fx) / len) * 0.017;
    const [ex, ey] = [nx * 0.3, ny * 0.3];
    return [fx - nx, fy - ny, x - ex, y - ey, x + ex, y + ey, fx - nx, fy - ny, x + ex, y + ey, fx + nx, fy + ny];
  });
}
