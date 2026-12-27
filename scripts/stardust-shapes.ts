/**
 * The shapes the GPU stardust gathers into (Sprint 11), one table for both editions.
 *
 *   npx vite-node scripts/stardust-shapes.ts --write  writes src/config/stardustShapes.ts and
 *                                                      native-apple/.../Config/StardustShapes.swift
 *   npx vite-node scripts/stardust-shapes.ts --check  fails if either is out of date
 *
 * Each city's sign (`@emblem` in its drawing) becomes a bold outline of STARDUST_SHAPE_POINTS
 * points: the drawing is painted onto a grid in its own order (a later piece covers an earlier
 * one), and the points sit where one colour meets another or the night, so a maple leaf, a
 * fleur-de-lis or a clock face reads even with a few dozen motes. The ending's smile and the
 * constellation that links the five cities' stars are drawn here too. Every list is ordered
 * farthest-point first, so any first n points are spread over the whole shape: a phone on the
 * Low tier uses the first 48, Medium the first 64, Ultra all 96. Colours are sRGB; a dark piece
 * (Ghana's black star, the clock's face) is drawn gold, as the sign in sparks is.
 *
 * Both editions carry the same numbers and the same checksum (tests/stardustSim.test.ts and
 * StardustSimTests.swift).
 *
 *   npx vite-node scripts/stardust-shapes.ts --pins   writes tests/fixtures/stardustSim.json: the
 *                                                      numbers both editions' twin tests pin (seeds,
 *                                                      layouts, every force, the touch rule, cues,
 *                                                      reference steps, the clock and the tier rule).
 *                                                      Only after a deliberate change to the spec.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SKYLINE_HOST_IDS, cityArtForHost } from '../src/config/citySkylines';
import type { SkylinePiece } from '../src/config/citySkylineGeometry';
import * as SS from '../src/config/stardustSim';

export const SHAPES_TS_PATH = join(process.cwd(), 'src', 'config', 'stardustShapes.ts');
export const PINS_PATH = join(process.cwd(), 'tests', 'fixtures', 'stardustSim.json');
export const SHAPES_SWIFT_PATH = join(process.cwd(), 'native-apple', 'Sources', 'MouthLifeCore', 'Config', 'StardustShapes.swift');

/** Points per shape (the Ultra tier's count; lower tiers take the first ones). */
export const SHAPE_POINTS = 96;
/** The grid the signs are painted on, over -1.05..1.05 each way. */
const GRID = 120;
const SPAN = 1.05;
/** The ending's constellation: one star per city, in campaign order, in that city's wormhole colour. */
const CONSTELLATION_STARS = [
  { x: -0.86, y: -0.18, color: 0xf87171 },
  { x: -0.44, y: 0.26, color: 0xc084fc },
  { x: 0.0, y: 0.46, color: 0xf472b6 },
  { x: 0.44, y: 0.26, color: 0xfbbf24 },
  { x: 0.86, y: -0.18, color: 0x67e8f9 },
];
const STARLIGHT = 0xc9eeff;
const WHITE = 0xffffff;
const GOLD = 0xfde047;

interface Pt {
  x: number;
  y: number;
  color: number;
}

function luma(color: number): number {
  return (0.2126 * ((color >> 16) & 255) + 0.7152 * ((color >> 8) & 255) + 0.0722 * (color & 255)) / 255;
}

function inTriangle(px: number, py: number, t: readonly number[], i: number): boolean {
  const ax = t[i];
  const ay = t[i + 1];
  const bx = t[i + 2];
  const by = t[i + 3];
  const cx = t[i + 4];
  const cy = t[i + 5];
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

/** Farthest-point order: the first point, then each next one as far as possible from those before. */
function farthestFirst(candidates: Pt[], seeds: Pt[], count: number): Pt[] {
  const out: Pt[] = [...seeds];
  const best = new Float64Array(candidates.length).fill(Infinity);
  const update = (p: Pt): void => {
    for (let i = 0; i < candidates.length; i++) {
      const d = Math.hypot(candidates[i].x - p.x, candidates[i].y - p.y);
      if (d < best[i]) best[i] = d;
    }
  };
  if (out.length === 0) {
    // start at the top of the shape (then the left), so the order never depends on the list's
    let first = 0;
    for (let i = 1; i < candidates.length; i++) {
      const a = candidates[i];
      const b = candidates[first];
      if (a.y > b.y + 1e-9 || (Math.abs(a.y - b.y) <= 1e-9 && a.x < b.x)) first = i;
    }
    out.push(candidates[first]);
  }
  for (const p of out) update(p);
  while (out.length < count) {
    let pick = -1;
    for (let i = 0; i < candidates.length; i++) if (pick < 0 || best[i] > best[pick] + 1e-12) pick = i;
    if (pick < 0) break;
    out.push(candidates[pick]);
    update(candidates[pick]);
  }
  return out;
}

/** A city's sign as a bold outline: where one painted colour meets another, or the night. */
export function emblemShape(emblem: readonly SkylinePiece[]): Pt[] {
  const label = new Int32Array(GRID * GRID).fill(-1);
  const colors: number[] = [];
  const cell = (2 * SPAN) / GRID;
  emblem.forEach((piece) => {
    const c = luma(piece.color) < 0.12 ? GOLD : piece.color;
    let id = colors.indexOf(c);
    if (id < 0) {
      id = colors.length;
      colors.push(c);
    }
    for (let gy = 0; gy < GRID; gy++) {
      const py = -SPAN + (gy + 0.5) * cell;
      for (let gx = 0; gx < GRID; gx++) {
        const px = -SPAN + (gx + 0.5) * cell;
        for (let i = 0; i + 5 < piece.tris.length; i += 6) {
          if (inTriangle(px, py, piece.tris, i)) {
            label[gy * GRID + gx] = id;
            break;
          }
        }
      }
    }
  });
  const edges: Pt[] = [];
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const l = label[gy * GRID + gx];
      if (l < 0) continue;
      let edge = false;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = gx + dx;
        const ny = gy + dy;
        const n = nx < 0 || ny < 0 || nx >= GRID || ny >= GRID ? -1 : label[ny * GRID + nx];
        if (n !== l) edge = true;
      }
      if (edge) edges.push({ x: -SPAN + (gx + 0.5) * cell, y: -SPAN + (gy + 0.5) * cell, color: colors[l] });
    }
  }
  return farthestFirst(edges, [], SHAPE_POINTS);
}

/** The ending's smile: a wide, thick grin with two eyes, in starlight. */
export function smileShape(): Pt[] {
  const c: Pt[] = [];
  for (let i = 0; i <= 240; i++) {
    const a = ((200 + (140 * i) / 240) * Math.PI) / 180;
    // the grin is thickest in the middle and tapers at the corners
    const mid = Math.sin((Math.PI * i) / 240);
    for (const r of [0.86, 0.86 - 0.18 * mid]) c.push({ x: r * Math.cos(a), y: 0.12 + r * Math.sin(a), color: i % 3 === 0 ? WHITE : STARLIGHT });
  }
  for (const ex of [-0.36, 0.36]) {
    for (let k = 0; k < 40; k++) {
      const a = (Math.PI * 2 * k) / 40;
      for (const r of [0.05, 0.11]) c.push({ x: ex + r * Math.cos(a), y: 0.46 + r * 1.3 * Math.sin(a), color: WHITE });
    }
  }
  return farthestFirst(c, [], SHAPE_POINTS);
}

/** Five stars, one per city in campaign order, linked by a dotted line of starlight. */
export function constellationShape(): Pt[] {
  const c: Pt[] = [];
  const S = CONSTELLATION_STARS;
  for (const s of S) {
    // a four-pointed sparkle: rays out from the middle
    for (let k = 0; k < 4; k++) {
      const a = (Math.PI / 2) * k;
      for (let j = 1; j <= 6; j++) c.push({ x: s.x + Math.cos(a) * 0.024 * j, y: s.y + Math.sin(a) * 0.024 * j, color: s.color });
    }
  }
  for (let i = 0; i + 1 < S.length; i++) {
    for (let j = 1; j < 40; j++) {
      const u = j / 40;
      c.push({ x: S[i].x + (S[i + 1].x - S[i].x) * u, y: S[i].y + (S[i + 1].y - S[i].y) * u, color: STARLIGHT });
    }
  }
  return farthestFirst(
    c,
    S.map((s) => ({ x: s.x, y: s.y, color: WHITE })),
    SHAPE_POINTS
  );
}

/** Every shape in table order: the city signs (SKYLINE_HOST_IDS order), the smile, the constellation. */
export function stardustShapeTable(): number[][] {
  const out: number[][] = [];
  for (const host of SKYLINE_HOST_IDS) out.push(flatten(emblemShape(cityArtForHost(host)?.emblem ?? [])));
  out.push(flatten(smileShape()));
  out.push(flatten(constellationShape()));
  return out;
}

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function flatten(points: Pt[]): number[] {
  const flat: number[] = [];
  for (const p of points) flat.push(round3(p.x), round3(p.y), p.color);
  return flat;
}

/** One integer for the whole table (both editions compute it the same way). */
export function shapeTableChecksum(table: readonly (readonly number[])[]): number {
  let h = 2166136261;
  for (const shape of table) {
    for (let i = 0; i < shape.length; i++) {
      const v = i % 3 === 2 ? shape[i] : Math.round(shape[i] * 1000);
      h = Math.imul(h ^ (v & 0xffff), 16777619) >>> 0;
      h = Math.imul(h ^ ((v >>> 16) & 0xffff), 16777619) >>> 0;
    }
  }
  return h >>> 0;
}

const NAMES = ['toronto', 'newOrleans', 'tokyo', 'accra', 'aurora', 'geyserReef', 'lanternCanals', 'prismVault', 'smile', 'constellation'];

function hex(c: number): string {
  return '0x' + c.toString(16).padStart(6, '0');
}

function rows(shape: readonly number[]): string {
  const lines: string[] = [];
  for (let i = 0; i < shape.length; i += 12) {
    const parts: string[] = [];
    for (let j = i; j < Math.min(shape.length, i + 12); j += 3) parts.push(`${shape[j]}, ${shape[j + 1]}, ${hex(shape[j + 2])}`);
    lines.push(`    ${parts.join(', ')},`);
  }
  return lines.join('\n');
}

export function renderShapesTs(table: readonly (readonly number[])[]): string {
  const sum = shapeTableChecksum(table);
  return `// Generated by scripts/stardust-shapes.ts from the city drawings (@emblem). Do not edit:
// run \`npx vite-node scripts/stardust-shapes.ts --write\` after a sign changes.
// Each shape is ${SHAPE_POINTS} points (x, y, sRGB colour), farthest-point first, in emblem units (about -1..1).

/** Points per shape; a tier with fewer motes uses the first ones. */
export const STARDUST_SHAPE_POINTS = ${SHAPE_POINTS};

/** Checksum over the whole table (the Swift twin pins the same number). */
export const STARDUST_SHAPES_CHECKSUM = ${sum};

/** The shapes in table order: the city signs in SKYLINE_HOST_IDS order, then the smile and the constellation. */
export const STARDUST_SHAPES: readonly (readonly number[])[] = [
${table.map((s, i) => `  // ${NAMES[i]}\n  [\n${rows(s).replace(/^ {4}/gm, '    ')}\n  ],`).join('\n')}
];
`;
}

export function renderShapesSwift(table: readonly (readonly number[])[]): string {
  const sum = shapeTableChecksum(table);
  return `// Generated by scripts/stardust-shapes.ts from the city drawings (@emblem). Do not edit:
// run \`npx vite-node scripts/stardust-shapes.ts --write\` after a sign changes.
// Each shape is ${SHAPE_POINTS} points (x, y, sRGB colour), farthest-point first, in emblem units (about -1..1).

/// The shapes the GPU stardust gathers into: the web's STARDUST_SHAPES, number for number.
public enum StardustShapes {
    /// Points per shape; a tier with fewer motes uses the first ones.
    public static let points = ${SHAPE_POINTS}
    /// Checksum over the whole table (the web pins the same number).
    public static let checksum: UInt32 = ${sum}
    /// The shapes in table order: the city signs in SKYLINE_HOST_IDS order, then the smile and the constellation.
    public static let table: [[Double]] = [
${table.map((s, i) => `        // ${NAMES[i]}\n        [\n${rows(s).replace(/^ {4}/gm, '            ')}\n        ],`).join('\n')}
    ]
}
`;
}

/** The numbers both editions' twin tests compare against (rounded to 12 places). */
export function stardustPins(): Record<string, unknown> {
  const r = (v: number): number => +v.toFixed(12);
  const mixed = ['pristine','polished','clean','pristine','pristine'] as any;
  const all = ['pristine','pristine','pristine','pristine','pristine'] as any;
  const out: any = {};
  out.seeds = [SS.stardustSeed(0,2,5,0), SS.stardustSeed(1,0,6,319), SS.stardustSeed(0,4,7,95)];
  out.random = r(SS.stardustRandom(out.seeds[0], 1));
  const Lc = SS.stardustLayout('city', 3, mixed, 'ultra');
  out.cityCounts = (['ultra','medium','low'] as const).map(t => SS.stardustLayout('city', 3, mixed, t).count);
  out.endingCounts = (['ultra','medium','low'] as const).map(t => SS.stardustLayout('ending', 0, all, t).count);
  out.endingMixed = (['ultra','medium','low'] as const).map(t => SS.stardustLayout('ending', 0, mixed, t).count);
  // city layout: mote 0 (cusp 0 pristine), first prize mote, first shape mote
  const firstOf = (L: SS.StardustLayout, e: number) => { for (let k=0;k<L.count;k++) if (L.home[k]===e) return k; return -1; };
  const desc = (L: SS.StardustLayout, k: number) => ({ k, home: L.home[k], join: L.join[k], joinCue: L.joinCue[k], u1: r(L.u1[k]), speed: r(L.speed[k]), axis: [r(L.axis[k*3]), r(L.axis[k*3+1]), r(L.axis[k*3+2])], phase: r(L.phase[k]), size: r(L.size[k]), tint: L.tint[k], twinkle: r(L.twinkle[k]), shape0: [r(L.shape0[k*2]), r(L.shape0[k*2+1])], c0: L.shapeColor0[k] });
  out.cityMotes = [desc(Lc, 0), desc(Lc, firstOf(Lc, 5)), desc(Lc, firstOf(Lc, 7) + 5)];
  const Le = SS.stardustLayout('ending', 0, all, 'ultra');
  out.endingMotes = [desc(Le, 3), desc(Le, firstOf(Le, 6) + 7), desc(Le, 300)];
  out.endingShape1 = [r(Le.shape1[300*2]), r(Le.shape1[300*2+1]), Le.shapeColor1[300]];
  const d4 = [0,0,0,0];
  out.proxy = [[0,0,0],[1.5,0.2,-0.3],[0.06,0.01,-1.9],[-0.56,-0.3,0.5]].map(p => { SS.stardustProxy(p[0],p[1],p[2],d4); return d4.map(r); });
  const c3 = [0,0,0];
  out.curl = [[0.3,-0.2,0.5,3.7],[1.2,0.9,-0.4,61.0]].map(p => SS.stardustCurl(p[0],p[1],p[2],p[3],c3).map(r));
  const em = new Float64Array(32);
  out.framesCity = Array.from(SS.stardustEmitterFrames('city', 18.5, 2, false, em)).map(r);
  out.framesCity20 = Array.from(SS.stardustEmitterFrames('city', 20.0, 2, false, em)).slice(20, 24).map(r);
  out.framesCityRm = Array.from(SS.stardustEmitterFrames('city', 18.5, 2, true, em)).slice(20, 24).map(r);
  const al = new Float64Array(8);
  out.alphas = [['city',18.05],['city',19.0],['city',21.5],['ending',3.0],['ending',8.6],['ending',60]].map(([s,t]) => Array.from(SS.stardustEmitterAlphas(s as any, t as number, 2, mixed, false, al)).map(r));
  out.alphasRm = Array.from(SS.stardustEmitterAlphas('ending', 8.6, 2, mixed, true, al)).map(r);
  const mo = {amount:0, shape:0};
  out.morph = [['city',18.2],['city',19.0],['city',19.9],['ending',52.7],['ending',54.6],['ending',66.0],['ending',68.8]].map(([s,t]) => { SS.stardustMorph(s as any, t as number, mo); return [r(mo.amount), mo.shape]; });
  const fr = new Float64Array(9);
  out.shapeFrame = [['city',18.7,false],['ending',53.5,false],['ending',67,false],['city',18.7,true],['ending',53.5,true]].map(([s,t,rm]) => Array.from(SS.stardustShapeFrame(s as any, t as number, rm as boolean, fr)).map(r));
  const pose = SS.stardustMolarPose('ending', 60, false);
  out.pose = [pose.position.map(r), r(pose.scale), r(pose.pitch), r(pose.yaw)];
  const cam: SS.StardustCamera = { pos: [1, 10, 24], right: [1, 0, 0], up: [0, 0.98, -0.198997487421324], forward: [0, -0.198997487421324, -0.98], tanHalf: 0.42, width: 390, height: 844 };
  const tr = new Float64Array(10);
  out.touchRay = [[195, 420],[20, 100]].map(([x,y]) => Array.from(SS.stardustTouchRay(x, y, cam, pose, tr)).map(r));
  const v3 = [0,0,0];
  out.touchVel = [Array.from(SS.stardustTouchVelocity([0,0,0],[0,0,0],[0.1,0.05,0],1/60,false,v3)).map(r), Array.from(SS.stardustTouchVelocity([1,0,0],[0,0,0],[0.01,0,0],1/60,false,v3)).map(r), Array.from(SS.stardustTouchVelocity([1,0,0],[0,0,0],[0.5,0,0],0,true,v3)).map(r)];
  const touch = new Float64Array([0,0,3, 1, 0,0,-1, 5.0, 1.5,0,0, 0]);
  out.touchAcc = [[0.2,0,0,0,0,0,5.1],[0.7,0.1,0,0,0,0,9],[0.05,0,0,0,0,0,5.05],[1.2,0,0,0,0,0,5.1]].map(p => Array.from(SS.stardustTouchAccel(p[0],p[1],p[2],p[3],p[4],p[5],touch,p[6],v3)).map(r));
  const touchOff = new Float64Array([0,0,3, 0, 0,0,-1, 5.0, 1.5,0,0, 0]);
  out.touchAccOff = [Array.from(SS.stardustTouchAccel(0.2,0,0,0,0,0,touchOff,5.1,v3)).map(r), Array.from(SS.stardustTouchAccel(0.2,0,0,0,0,0,touchOff,5.3,v3)).map(r)];
  // init + reference steps
  const stE = new Float64Array(Le.count * 8); SS.stardustInit(Le, 0, stE);
  out.initEnding = [0, 50, 200, 319].map(k => Array.from(stE.slice(k*8, k*8+8)).map(r));
  const stE10 = new Float64Array(Le.count * 8); SS.stardustInit(Le, 10, stE10);
  out.initEnding10 = [0, 200].map(k => Array.from(stE10.slice(k*8, k*8+8)).map(r));
  const stC = new Float64Array(Lc.count * 8); SS.stardustInit(Lc, 17.5, stC);
  out.initCity = [0, firstOf(Lc,5), firstOf(Lc,7)].map(k => Array.from(stC.slice(k*8, k*8+8)).map(r));
  // reference steps: city 17.5 → 21.5 (prize puff at meet, emblem morph, join at slot) — 240 steps
  function runSteps(L: SS.StardustLayout, seg: any, wi: number, st: Float64Array, from: number, n: number, touchFn?: (t: number, tt: Float64Array) => void) {
    const env: SS.StardustEnv = { t0: from, emitters: new Float64Array(32), morph: 0, shape: 0, shapeFrame: new Float64Array(9), shapeVel: new Float64Array(9), touch: new Float64Array([0,0,0,0, 0,0,1,-100, 0,0,0,0]) };
    const m = {amount:0, shape:0};
    for (let i = 0; i < n; i++) {
      const t = from + i * SS.STARDUST_SIM.dt;
      env.t0 = t; SS.stardustEmitterFrames(seg, t, wi, false, env.emitters); SS.stardustMorph(seg, t, m); env.morph = m.amount; env.shape = m.shape; SS.stardustShapeFrame(seg, t, false, env.shapeFrame); SS.stardustShapeFrameVelocity(seg, t, false, env.shapeVel);
      touchFn?.(t, env.touch);
      SS.stardustStep(L, st, env);
    }
  }
  runSteps(Lc, 'city', 3, stC, 17.5, 240);
  out.stepCity = [0, firstOf(Lc,5), firstOf(Lc,7), firstOf(Lc,7)+40].map(k => Array.from(stC.slice(k*8, k*8+8)).map(r));
  // ending 7.5 → 9.5 across the snap, with a finger down from 8.6 and a tap
  runSteps(Le, 'ending', 0, stE, 0, 0);
  const stE2 = new Float64Array(Le.count * 8); SS.stardustInit(Le, 7.5, stE2);
  runSteps(Le, 'ending', 0, stE2, 7.5, 120, (t, tt) => { if (t >= 8.6) { tt.set([0.06, -3, -0.3, 1, 0, 1, 0, 8.6, 0.8, 0, 0.3, 0]); } });
  out.stepEnding = [0, 60, 250, 319].map(k => Array.from(stE2.slice(k*8, k*8+8)).map(r));
  const adv = {steps:0, simT:0, alpha:0};
  out.advance = [[0, 1/60],[0, 1/120],[1/120, 2/120],[0, 0.5],[0, 1/60, 1],[2, 1.9]].map(([a,b,rm]) => { SS.stardustAdvance(a, b, !!rm, adv); return [adv.steps, r(adv.simT), r(adv.alpha)]; });
  out.renderPos = SS.stardustRenderPos([1,2,3],[0.6,-1.2,0.3],0.25,[0,0,0]).map(r);
  out.tier = [['ultra',0,false,'ultra'],['ultra',0,true,'ultra'],['ultra',1,false,'medium'],['medium',0,false,'low'],['ultra',2,false,'ultra'],['low',0,false,null]].map(([b,h,l,c]) => SS.stardustTier(b as any, h as number, l as boolean, c as any));
  return out;
}

// Runs only when asked to with --write, --check or --pins, so a test can import this file safely.
if (process.argv.includes('--pins')) {
  writeFileSync(PINS_PATH, JSON.stringify(stardustPins(), null, 1) + '\n');
  console.log(`wrote ${PINS_PATH}`);
}
const write = process.argv.includes('--write');
const check = process.argv.includes('--check');
if (write || check) {
  const table = stardustShapeTable();
  const ts = renderShapesTs(table);
  const swift = renderShapesSwift(table);
  if (check) {
    const stale: string[] = [];
    if (readFileSync(SHAPES_TS_PATH, 'utf8') !== ts) stale.push('src/config/stardustShapes.ts');
    if (readFileSync(SHAPES_SWIFT_PATH, 'utf8') !== swift) stale.push('StardustShapes.swift');
    if (stale.length) {
      console.error(`${stale.join(' and ')} out of date. Run: npx vite-node scripts/stardust-shapes.ts --write`);
      process.exit(1);
    }
    console.log('stardust shapes up to date');
  } else {
    writeFileSync(SHAPES_TS_PATH, ts);
    writeFileSync(SHAPES_SWIFT_PATH, swift);
    console.log(`wrote ${SHAPES_TS_PATH} and ${SHAPES_SWIFT_PATH} (checksum ${shapeTableChecksum(table)})`);
  }
}
