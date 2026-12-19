import * as THREE from 'three';

/**
 * The hot-air balloons over Accra's ending: twelve gores in the balloon's two colours with a checked band round the
 * middle, the burner's glow in the mouth, four ropes and a wicker basket. One shape for the web, Android, Windows and
 * the Apple apps: the same numbers as native-apple's `FinaleBalloonShape.swift` (compared by tests/finaleModels.test.ts).
 */
export const BALLOON_PROFILE: readonly (readonly [number, number])[] = [
  [0, 0.98], [0.26, 0.94], [0.52, 0.81], [0.71, 0.58], [0.8, 0.28], [0.8, 0], [0.71, -0.28], [0.54, -0.54], [0.36, -0.76], [0.24, -0.92],
];
export const BALLOON_GORES = 12;
export const BALLOON_STEPS = 3;
/** How far a gore is drawn in at its seams. */
export const BALLOON_SEAM = 0.09;
/** The rings whose gores swap colours. */
export const BALLOON_BAND = [4, 6] as const;

/** What a corner is painted with: 0 and 1 the balloon's own two colours, then the glow, the ropes, the basket and its rim. */
export const BALLOON_PAINTS: readonly number[] = [0, 0, 0xffd98a, 0xe2e8f0, 0xa16a3a, 0x5b3a1e];

export interface BalloonCorner {
  at: readonly [number, number, number];
  normal: readonly [number, number, number];
  paint: number;
}

/** Every corner of every triangle, in order. */
export function finaleBalloonShape(): BalloonCorner[] {
  const out: BalloonCorner[] = [];
  const rings = BALLOON_PROFILE.length;
  const skin = (ring: number, gore: number, step: number, paint: number): BalloonCorner => {
    const [r, y] = BALLOON_PROFILE[ring];
    const [r0, y0] = BALLOON_PROFILE[Math.max(0, ring - 1)];
    const [r1, y1] = BALLOON_PROFILE[Math.min(rings - 1, ring + 1)];
    const u = step / BALLOON_STEPS;
    const a = ((gore + u) / BALLOON_GORES) * 2 * Math.PI;
    const puff = 1 - BALLOON_SEAM * (1 - Math.sin(Math.PI * u));
    const lean = (BALLOON_SEAM * Math.PI * Math.cos(Math.PI * u) * BALLOON_GORES) / (2 * Math.PI) / puff;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const side = y0 - y1;
    const up = ring === 0 ? 1 : r1 - r0;
    const flat = ring === 0 ? 0 : side;
    const n = [cos * flat + sin * flat * lean, up, sin * flat - cos * flat * lean];
    const len = Math.hypot(n[0], n[1], n[2]);
    return { at: [cos * r * puff, y, sin * r * puff], normal: [n[0] / len, n[1] / len, n[2] / len], paint };
  };
  for (let ring = 0; ring < rings - 1; ring++) {
    const swap = ring >= BALLOON_BAND[0] && ring < BALLOON_BAND[1] ? 1 : 0;
    for (let gore = 0; gore < BALLOON_GORES; gore++) {
      const paint = (gore + swap) % 2;
      for (let step = 0; step < BALLOON_STEPS; step++) {
        const [a, b, c, d] = [skin(ring, gore, step, paint), skin(ring, gore, step + 1, paint), skin(ring + 1, gore, step + 1, paint), skin(ring + 1, gore, step, paint)];
        if (ring > 0) out.push(a, b, c);
        out.push(a, c, d);
      }
    }
  }
  const flatFace = (corners: readonly (readonly [number, number, number])[], normal: readonly [number, number, number], paint: number): void => {
    for (let i = 1; i < corners.length - 1; i++) for (const at of [corners[0], corners[i], corners[i + 1]]) out.push({ at, normal, paint });
  };
  // the burner's glow in the mouth
  const [mouth, mouthY] = BALLOON_PROFILE[rings - 1];
  flatFace(Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * 2 * Math.PI;
    return [Math.cos(a) * mouth * 0.95, mouthY + 0.02, Math.sin(a) * mouth * 0.95] as const;
  }), [0, -1, 0], 2);
  /** A four-sided piece from one square to another: the basket, its rim and (thin) a rope. */
  const post = (low: readonly [number, number, number], lowHalf: number, high: readonly [number, number, number], highHalf: number, paint: number): void => {
    const square = (c: readonly [number, number, number], h: number) => [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, z]) => [c[0] + x, c[1], c[2] + z] as const);
    const [lo, hi] = [square(low, lowHalf), square(high, highHalf)];
    const sides = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]] as const;
    sides.forEach((normal, i) => flatFace([lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]], normal, paint));
    flatFace(lo, [0, -1, 0], paint);
    flatFace(hi, [0, 1, 0], paint);
  };
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) post([x * 0.18, -1.26, z * 0.18], 0.012, [x * 0.15, -0.9, z * 0.15], 0.012, 3);
  post([0, -1.56, 0], 0.16, [0, -1.28, 0], 0.2, 4);
  post([0, -1.29, 0], 0.225, [0, -1.23, 0], 0.225, 5);
  return out;
}

/** One balloon in its two colours. */
export function finaleBalloonGeometry(color: number, color2: number): THREE.BufferGeometry {
  const corners = finaleBalloonShape();
  const paints = BALLOON_PAINTS.map((hex, i) => new THREE.Color(i === 0 ? color : i === 1 ? color2 : hex));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap((c) => [...c.at]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(corners.flatMap((c) => [...c.normal]), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(corners.flatMap((c) => paints[c.paint].toArray()), 3));
  return g;
}
