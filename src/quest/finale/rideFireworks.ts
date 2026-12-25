// The fireworks of the ending's flight, as the sparks the flight's one spark draw is filled with. A rocket
// climbs from the water with a trail behind it, then opens as a round ball, a tilted ring, a slow golden
// willow, or a shape drawn in sparks that faces the route: a five-pointed star, or a tooth.
//
// Pure numbers (no three.js, no DOM). The spark shader (rideShaders.ts, SPARK_VERT) moves every spark from
// `from` along `go`, slowing down and falling, and stretches it into a streak.

import { finaleHash } from '../../config/cityFinale';

export type FireworkKind = 'ball' | 'ring' | 'willow' | 'star' | 'tooth';

/** What each of the nine fireworks opens as, in the order of BURSTS. */
export const FIREWORKS: readonly FireworkKind[] = ['ball', 'ring', 'willow', 'ball', 'star', 'willow', 'ring', 'tooth', 'star'];

/** The sparks one firework opens into. */
export const SPARKS_EACH = 110;
/** Its rocket: how long it climbs, from where (just over the water), and the sparks it leaves on the way. */
export const ROCKET = { climbSec: 0.9, fromY: 2, trail: 14 } as const;
/** No spark lives longer than this. */
export const SPARK_LIFE_MAX = 3;

/** What a spark does beyond flying out and falling: the whole part of the shader's `aLife.w`. */
const MARK = { plain: 0, willow: 1, drawn: 2 } as const;

export interface FireworkSpark {
  readonly from: readonly [number, number, number];
  readonly go: readonly [number, number, number];
  readonly birth: number;
  readonly life: number;
  readonly size: number;
  /** MARK plus a share of one, which sets where in the twinkle the spark is. */
  readonly mark: number;
  /** Its colour as it opens and as it fades, each with its strength. */
  readonly first: readonly [hex: number, gain: number];
  readonly last: readonly [hex: number, gain: number];
}

/** How far a spark has flown after `age` seconds, as a share of its speed: the shader's own slowing. */
const flown = (age: number): number => (1 - Math.exp(-2.6 * age)) / 2.6;
/** How fast a plain spark falls: metres for every second squared (the shader's too). */
const FALL = 0.75;

/** The colours a set really has: its whites stay out, so a dense young burst never burns out to white. */
export function colouredOf(hexes: readonly number[]): number[] {
  return hexes.filter((hex) => {
    const [r, g, b] = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    return Math.max(r, g, b) - Math.min(r, g, b) > 40;
  });
}

const STAR: readonly (readonly [number, number])[] = Array.from({ length: 10 }, (_v, i) => {
  const r = i % 2 ? 0.42 : 1;
  const a = Math.PI / 2 + (i * Math.PI) / 5;
  return [Math.cos(a) * r, Math.sin(a) * r] as const;
});
/** A molar from the front: two cusps, a waist, two roots. The right half; the left mirrors it. */
const TOOTH_HALF: readonly (readonly [number, number])[] = [
  [0, 0.62], [0.2, 0.78], [0.46, 0.84], [0.7, 0.68], [0.78, 0.36], [0.7, 0.02], [0.62, -0.34], [0.55, -0.72], [0.42, -0.94], [0.28, -0.82], [0.2, -0.46], [0, -0.22],
];
const TOOTH: readonly (readonly [number, number])[] = [...TOOTH_HALF, ...TOOTH_HALF.slice(1, -1).reverse().map(([x, y]) => [-x, y] as const)];

/** `count` points spread evenly along a closed outline. */
function along(outline: readonly (readonly [number, number])[], count: number): [number, number][] {
  const lengths = outline.map(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    return Math.hypot(nx - x, ny - y);
  });
  const all = lengths.reduce((a, b) => a + b, 0);
  const out: [number, number][] = [];
  let edge = 0;
  let before = 0;
  for (let i = 0; i < count; i++) {
    const at = (i / count) * all;
    while (before + lengths[edge] < at) before += lengths[edge++];
    const [ax, ay] = outline[edge];
    const [bx, by] = outline[(edge + 1) % outline.length];
    const f = (at - before) / lengths[edge];
    out.push([ax + (bx - ax) * f, ay + (by - ay) * f]);
  }
  return out;
}

/** The colours firework `k` opens in: its own and the one at its heart (a willow is always gold). */
export function fireworkColours(k: number, hexes: readonly number[]): { outer: number; inner: number } {
  if (FIREWORKS[k % FIREWORKS.length] === 'willow') return { outer: 0xffd98a, inner: 0xff9a3c };
  const own = colouredOf(hexes);
  return { outer: own[k % own.length], inner: own[(k * 2 + 1) % own.length] };
}

/** Every spark of firework `k`: its rocket, the rocket's trail, and what it opens into. */
export function fireworkSparks(k: number, burst: { t: number; x: number; y: number; z: number; size: number }, hexes: readonly number[]): FireworkSpark[] {
  const kind = FIREWORKS[k % FIREWORKS.length];
  const { outer, inner } = fireworkColours(k, hexes);
  const h = (i: number, n: number) => finaleHash(i + k * 200, n);
  const out: FireworkSpark[] = [];

  const up = ROCKET.climbSec;
  const speed = (burst.y - ROCKET.fromY + FALL * up * up) / flown(up);
  out.push({ from: [burst.x, ROCKET.fromY, burst.z], go: [0, speed, 0], birth: burst.t - up, life: up * 1.3, size: 1.1, mark: 0.5, first: [0xffe2a8, 0.9], last: [0xffb45c, 0.6] });
  for (let q = 1; q <= ROCKET.trail; q++) {
    const at = (up * q) / (ROCKET.trail + 1);
    out.push({
      from: [burst.x + (h(q, 7) - 0.5) * 0.5, ROCKET.fromY + speed * flown(at) - FALL * at * at, burst.z + (h(q, 8) - 0.5) * 0.5],
      go: [(h(q, 9) - 0.5) * 1.2, -1.5, 0],
      birth: burst.t - up + at,
      life: 0.55,
      size: 0.8,
      mark: h(q, 10) * 0.99,
      first: [0xffc070, 0.55],
      last: [0xff7a30, 0.3],
    });
  }

  const drawn = kind === 'star' ? along(STAR, SPARKS_EACH) : kind === 'tooth' ? along(TOOTH, SPARKS_EACH) : null;
  for (let i = 0; i < SPARKS_EACH; i++) {
    const share = h(i, 4) * 0.99;
    if (drawn) {
      const v = burst.size * 2.9;
      const [x, y] = drawn[i];
      out.push({ from: [burst.x, burst.y, burst.z], go: [x * v, y * v, (h(i, 5) - 0.5) * 0.06 * v], birth: burst.t, life: 2.3 + 0.5 * h(i, 3), size: 1.05, mark: MARK.drawn + share, first: [outer, 0.62], last: [outer, 0.4] });
      continue;
    }
    // Spread evenly over a ball, a little uneven, as a real shell opens.
    const y = 1 - (2 * (i + 0.5)) / SPARKS_EACH;
    const r = Math.sqrt(1 - y * y);
    const turn = i * 2.399963 + k + (h(i, 5) - 0.5) * 0.5;
    let go: [number, number, number] = [Math.cos(turn) * r, y + (h(i, 6) - 0.5) * 0.14, Math.sin(turn) * r];
    let v = burst.size * 2.6 * (0.9 + 0.2 * h(i, 2));
    const life = 2.1 + 0.9 * h(i, 3);
    if (kind === 'willow') {
      out.push({ from: [burst.x, burst.y, burst.z], go: [go[0] * v * 0.8, go[1] * v * 0.8, go[2] * v * 0.8], birth: burst.t, life: 2.6 + 0.4 * h(i, 3), size: 0.95, mark: MARK.willow + share, first: [outer, 0.95], last: [inner, 0.6] });
      continue;
    }
    const core = i % 3 === 0;
    if (core) v *= kind === 'ring' ? 0.42 : 0.5;
    else if (kind === 'ring') {
      const a = (i / SPARKS_EACH) * Math.PI * 2;
      const lean = 0.45 * (k % 2 ? 1 : -1);
      go = [Math.cos(a), Math.sin(a) * Math.cos(lean), Math.sin(a) * Math.sin(lean)];
      v = burst.size * 2.7;
    }
    out.push({
      from: [burst.x, burst.y, burst.z],
      go: [go[0] * v, go[1] * v, go[2] * v],
      birth: burst.t,
      life,
      size: core ? 1.4 : 1.1,
      mark: MARK.plain + share,
      first: [core ? inner : outer, 0.8],
      last: [core ? outer : inner, 0.6],
    });
  }
  return out;
}
