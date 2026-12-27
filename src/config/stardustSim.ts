/**
 * The stardust as a GPU particle simulation (Sprint 11): one shared, seeded spec for both editions.
 *
 * The Starlight Sparkle's stardust (cityFinale.ts, STARDUST) swims on closed-form loops. Where the
 * device can, it now lives on the GPU instead (WebGL2 ping-pong textures on the web and in the
 * Android app, Metal compute in the Apple app): the motes drift in slow cosmic currents in a loose
 * shell round the tooth (never through it), part round a finger, follow a slow drag as a ribbon,
 * scatter at a tap and swim back, puff out as a piece seats, gather into the city's sign at the
 * prize, and into a smile and a constellation of the five cities' stars in the ending. The
 * closed-form swarm stays as the fallback everywhere this cannot run.
 *
 * Everything here is plain arithmetic: the emitters and their frames, the stand-ins for the tooth's
 * surface (ellipsoids fitted to the crown, its cusps and its roots), every force, the seed of every
 * mote, the fixed 1/60 s step and the CPU reference step, which only the tests run (the GPU kernels
 * in FinaleStardustGpu.ts and StardustSim.swift's Metal source carry the same law). The Swift twin
 * is native-apple/Sources/MouthLifeCore/Config/StardustSim.swift; tests/stardustSim.test.ts and
 * StardustSimTests.swift pin the same numbers.
 *
 * Space: the simulation runs in the molar's own units and axes (x, y across the chewing surface, z
 * up out of it; finale3d.ts), so the swarm's node takes the molar's pose. Each mote is stored
 * relative to its emitter (a cusp, the held prize, the tooth, the sign), in that emitter's units, so
 * a school rides with its piece; the tooth's surface, the touch and the shapes act in molar units.
 */
import {
  CAMPAIGN_PIECES,
  ENDING_TIMES,
  FINALE_TIMES,
  PIECE_HELD,
  PIECE_RADIUS,
  PRIZE_MOLAR,
  STARDUST,
  endingMolarPlace,
  endingPiece,
  finaleHash,
  finaleMolar,
  finalePiece,
  smooth01,
  stardustJoin,
  stardustPuff,
  type MolarFinish,
} from './cityFinale';
import { STAGE, endingCamera3D, finaleCamera3D, molarCuspTop, type CameraShot, type Vec3 } from './finale3d';
import { STARDUST_SHAPES, STARDUST_SHAPE_POINTS } from './stardustShapes';

export type StardustTier = 'ultra' | 'medium' | 'low';
export type StardustSegment = 'city' | 'ending';

/** How a mote swims round its emitter: a sphere round the emitter's middle, or a shell at a clearance from the tooth. */
export interface StardustRole {
  /** 0: a sphere of radius r round the emitter; 1: a shell r out from the tooth's surface. */
  kind: 0 | 1;
  rMin: number;
  rMax: number;
  /** Target swimming speed (emitter units a second): close motes fast, wide ones slow. */
  sMin: number;
  sMax: number;
  size: number;
  alpha: number;
}

/** The roles, by index (STARDUST_ROLE). Sizes and brightness follow the closed-form kinds. */
export const STARDUST_ROLES: readonly StardustRole[] = [
  { kind: 0, rMin: 0.32, rMax: 0.72, sMin: 0.5, sMax: 1.4, size: 1, alpha: 1 },
  { kind: 0, rMin: 0.32, rMax: 0.52, sMin: 0.2, sMax: 0.45, size: 0.75, alpha: 0.45 },
  { kind: 1, rMin: 0.3, rMax: 0.9, sMin: 0.6, sMax: 1.6, size: 1.15, alpha: 1 },
  { kind: 1, rMin: 0.3, rMax: 0.9, sMin: 0.6, sMax: 1.6, size: 1, alpha: 0.6 },
  { kind: 0, rMin: 0.06, rMax: 0.22, sMin: 0.3, sMax: 0.8, size: 1.1, alpha: 1 },
];
export const STARDUST_ROLE = { pristine: 0, polished: 1, tooth: 2, toothMixed: 3, shape: 4 } as const;

/** The emitters: five cusps (0..4, campaign order), the held prize, the whole tooth, the sign. */
export const STARDUST_EMITTER = { prize: 5, tooth: 6, shape: 7, count: 8 } as const;

/** One ellipsoid standing for part of the tooth: centre and half-axes in molar units. */
export interface StardustProxy {
  c: Vec3;
  r: Vec3;
}

/**
 * The simulation's numbers, the same in both editions. The tooth's stand-ins were fitted to the
 * crown mesh (prizeMolarMesh) and the roots (molarRootMesh): every vertex lies within 0.06 of
 * them, and the keep-out margin is wider than that, so no mote ever crosses the enamel.
 */
export const STARDUST_SIM = {
  /** Fixed step (seconds); at most this many a frame, the rest of a long gap dropped. */
  dt: 1 / 60,
  maxSteps: 2,
  /** Starting caps per tier (Polished / Pristine per piece, the finished tooth, the sign's points). */
  tiers: {
    ultra: { polished: 8, pristine: 48, tooth: 320, shape: 96 },
    medium: { polished: 4, pristine: 24, tooth: 160, shape: 64 },
    low: { polished: 2, pristine: 12, tooth: 80, shape: 48 },
  },
  /** A finished tooth of mixed finishes has a smaller swarm (as the closed form's 90 of 160). */
  toothMixedShare: 0.5625,
  /** Shell spring (per s²) toward the mote's radius or clearance, and its damping across the shell (per s). */
  shellK: 5,
  shellDamping: 1.6,
  /** Swimming: how fast a mote takes up its target speed round its axis (per s). */
  orbitK: 1.6,
  /** Velocity damping (per s) and the speed limit (molar units a second). */
  damping: 0.7,
  maxSpeed: 4,
  /** About one mote in five swims the other way; axes tilt up to half this either way (radians). */
  counterShare: 0.2,
  tilt: 0.9,
  /**
   * The currents: the curl of a vector potential made of sines, two octaves, so neighbouring motes
   * drift together and the flow never piles up (it has no divergence). amp: molar units per s².
   */
  curl: {
    amp: [0.6, 0.14],
    freq: [1.3, 2.9],
    rate: [0.35, 0.6],
    phase: [
      [0, 1.7, 2.1, 0.6, 4.2, 3.3],
      [0.9, 2.6, 5.1, 1.4, 3.7, 0.2],
    ],
  },
  /**
   * Touch, in molar units round the finger's ray: motes within repelRadius are pushed off it (the
   * finger parts the stardust), those within dragRadius take up its speed (a slow drag pulls a
   * ribbon), a tap pushes everything within burstRadius out for burstTime. Every falloff is
   * (1 - (r/R)²)², the finger's speed is capped at maxSpeed, the push at maxAccel. A touch counts
   * only if it lands within `gate` of the tooth's middle.
   */
  touch: {
    repelRadius: 0.5,
    repel: 10,
    dragRadius: 0.95,
    drag: 4.5,
    maxSpeed: 3,
    burstRadius: 1.7,
    burst: 14,
    burstTime: 0.2,
    maxAccel: 24,
    gate: 2.6,
    /** How much of each new finger velocity sample is taken (the rest is the last one). */
    smoothing: 0.5,
  },
  /** A seat (a piece clicking in, the prize taken, the tooth snapping together): an outward kick (emitter units a second). */
  seat: 1.8,
  /** The shape spring (per s²) and its damping (per s): critically damped, about half a second to form. */
  morphK: 42,
  morphDamping: 13,
  /** Keep-out: no closer than margin to the tooth's stand-ins, corrected at most maxCorrection a step. */
  keepOutMargin: 0.1,
  /**
   * Within this much of the margin, a mote pulled toward its place in a shape through the tooth is
   * steered along the surface instead (round it, never through it).
   */
  slideBand: 0.3,
  keepOutMaxCorrection: 0.08,
  /** No mote ever strays further than this from its emitter (emitter units). */
  maxRadius: 3.4,
  /** The tooth's swarm swims round this point (molar units), as the closed form's. */
  toothCenter: [PRIZE_MOLAR.bodyCenter.x, PRIZE_MOLAR.bodyCenter.y, -0.3] as Vec3,
  /** The tooth's stand-ins: the crown, a lobe under each cusp, and one round both roots (so no mote is caught between them). */
  proxies: [
    { c: [0.05, 0, -0.3], r: [1.14, 0.89, 0.53] },
    { c: [-0.56, -0.3, -0.02], r: [0.42, 0.42, 0.4] },
    { c: [-0.44, 0.4, -0.02], r: [0.42, 0.42, 0.4] },
    { c: [0.06, -0.4, -0.02], r: [0.42, 0.42, 0.4] },
    { c: [0.36, 0.42, -0.02], r: [0.42, 0.42, 0.4] },
    { c: [0.7, -0.08, -0.02], r: [0.42, 0.42, 0.4] },
    { c: [0.06, 0.01, -1.08], r: [0.86, 0.34, 0.66] },
  ] as readonly StardustProxy[],
  /**
   * Where a shape stands: how far toward the camera from its anchor and how big (molar units per
   * emblem unit). The sign stands a little behind the held prize and reaches well past its glow, so
   * the piece stays clean in front and the sign reads round it.
   */
  shapeDepth: { emblem: -0.4, smile: 1.35, constellation: 1.0 },
  shapeScale: { emblem: 1.25, smile: 0.75, constellation: 0.95 },
  /**
   * How far up the screen the ending's shapes sit from the tooth's middle (molar units): the smile
   * across the front of the tooth, where its own face then appears; the constellation arching
   * over it, in front of the city bubbles.
   */
  shapeLift: { smile: -0.2, constellation: 0.95 },
  /** A target shared by several motes (more motes than points) is spread this far (emblem units). */
  shapeJitter: 0.035,
  /** How much a mote's colour turns to its shape's while the shape is formed, and how much bigger it grows. */
  shapeTint: 0.6,
  shapeGrow: 0.25,
} as const;

/**
 * When the stardust takes shape: the city's sign as the probe takes the prize (the fanfare; it lets
 * go just before the piece flies to its socket, and streams after it), the
 * smile as the last scene opens (it hands over to the tooth's own face), and the constellation of
 * the five cities' stars before the goodbye. Seconds from the start of the city's show or the ending.
 */
export const STARDUST_SHAPE_CUES = {
  emblem: { start: FINALE_TIMES.meet, rise: 0.45, hold: 1.0, fall: 0.55 },
  smile: { start: ENDING_TIMES.finaleStart + 0.4, rise: 0.6, hold: 1.3, fall: 0.6 },
  constellation: { start: 65.4, rise: 0.8, hold: 2.0, fall: 0.8 },
} as const;

/** The shapes, by their row in STARDUST_SHAPES: one sign per city, then these. */
export const STARDUST_SHAPE = { smile: STARDUST_SHAPES.length - 2, constellation: STARDUST_SHAPES.length - 1 } as const;

/** The touch counts from when the tooth's swarm has gathered until just before the ending fades. */
export const STARDUST_TOUCH_WINDOW = { from: ENDING_TIMES.snap + 1.4, to: ENDING_TIMES.end - 0.8 } as const;

/**
 * The kill switch: after a short warm-up, two pauses over 50 ms within one 10 s window of a visible
 * stretch, or 2% late frames in a 10 s window, put the rest of that show back on the closed-form swarm. A gap over
 * breakSec (a hidden tab, the app in the background) ends a stretch without counting.
 */
export const STARDUST_KILL_SWITCH = {
  stallSec: 0.05,
  stalls: 2,
  lateFactor: 1.6,
  lateShare: 0.02,
  windowSec: 10,
  minFrames: 60,
  warmupSec: 0.3,
  breakSec: 1.0,
} as const;

// ------------------------------------------------------------------ small vector helpers (no allocation)

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Whether a cue at `cue` falls in the step from t0 (exclusive) to t1 (inclusive). */
export function stardustCrossed(cue: number, t0: number, t1: number): boolean {
  return cue > t0 && cue <= t1;
}

// ------------------------------------------------------------------ seeds

/**
 * Mote `index` of emitter `emitter` in show `show` (0 a city's, 1 the ending) of city `city`: a
 * wrapping 32-bit hash, the same integer steps in Swift. A tier with fewer motes keeps the first
 * ones, so its motes are the same as a richer tier's.
 */
export function stardustSeed(show: number, city: number, emitter: number, index: number): number {
  let h = Math.imul((show + 1) | 0, 0x9e3779b1) >>> 0;
  h = (h ^ Math.imul((city + 11) | 0, 0x85ebca77)) >>> 0;
  h = (h ^ Math.imul((emitter + 29) | 0, 0xc2b2ae3d)) >>> 0;
  h = (h ^ Math.imul((index + 1) | 0, 0x27d4eb2f)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** The n-th repeatable number in [0, 1) of a mote's seed. */
export function stardustRandom(seed: number, n: number): number {
  return finaleHash(seed | 0, 9001 + n);
}

// ------------------------------------------------------------------ the layout of a show's stardust

/** Every mote of a show part, built once (struct of arrays, so a GPU buffer is a straight copy). */
export interface StardustLayout {
  segment: StardustSegment;
  count: number;
  /** Per emitter: its role (-1: none), when it seats (-1: never), whether the tooth keeps its motes out, how far out its motes start before it seats. */
  roles: Int32Array;
  seats: Float64Array;
  keepOut: Int32Array;
  initSpread: Float64Array;
  /** Per emitter: the emitter its motes join (-1: none) and when. */
  joinOf: Int32Array;
  joinCueOf: Float64Array;
  /** The emitter whose motes take shape, and the two shapes (rows of STARDUST_SHAPES). */
  morphEmitter: number;
  shapes: [number, number];
  /** Per mote: its emitter, the one it joins (-1: none) and when, its seed's numbers and looks. */
  home: Int32Array;
  join: Int32Array;
  joinCue: Float64Array;
  seed: Uint32Array;
  /** Where in its range of radius and speed (0..1); its speed factor (negative: the other way). */
  u1: Float64Array;
  speed: Float64Array;
  /** Its axis (unit, molar units), and where round it it starts (radians). */
  axis: Float64Array;
  phase: Float64Array;
  size: Float64Array;
  alpha: Float64Array;
  tint: Int32Array;
  twinkle: Float64Array;
  /** Its place in each shape (emblem units) and that place's colour (sRGB). */
  shape0: Float64Array;
  shape1: Float64Array;
  shapeColor0: Uint32Array;
  shapeColor1: Uint32Array;
}

function roleForFinish(finish: MolarFinish | undefined): number {
  return finish === 'pristine' ? STARDUST_ROLE.pristine : finish === 'polished' ? STARDUST_ROLE.polished : -1;
}

function schoolCount(role: number, tier: StardustTier): number {
  const caps = STARDUST_SIM.tiers[tier];
  return role === STARDUST_ROLE.pristine ? caps.pristine : role === STARDUST_ROLE.polished ? caps.polished : 0;
}

/** When cusp i's piece seats in the ending. */
export function stardustEndingSeat(i: number): number {
  return ENDING_TIMES.firstPiece + i * ENDING_TIMES.pieceGap + ENDING_TIMES.pieceFlight;
}

/**
 * The stardust of one part of a show at a tier. A city's part: a school round each Pristine or
 * Polished piece already in the tooth, the prize's school (which joins its cusp as the piece clicks
 * in) and the sign's motes. The ending: each piece's school, all of which join the tooth's swarm as
 * it snaps together, and the rest of the swarm, within the tooth's cap.
 */
export function stardustLayout(segment: StardustSegment, worldIndex: number, finishes: readonly MolarFinish[], tier: StardustTier, signIndex?: number): StardustLayout {
  const E = STARDUST_EMITTER;
  const roles = new Int32Array(E.count).fill(-1);
  const seats = new Float64Array(E.count).fill(-1);
  const keepOut = new Int32Array(E.count);
  const initSpread = new Float64Array(E.count).fill(1);
  const wi = clamp(Math.round(worldIndex), 0, CAMPAIGN_PIECES - 1);
  // emitter, count, the emitter it joins and when, in buffer order
  const groups: { emitter: number; count: number; join: number; joinCue: number }[] = [];
  let shapes: [number, number];
  let morphEmitter: number;
  const show = segment === 'city' ? 0 : 1;
  const city = segment === 'city' ? wi : 0;
  if (segment === 'city') {
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const role = roleForFinish(finishes[i]);
      roles[i] = role;
      keepOut[i] = 1;
      if (i === wi) {
        // this city's piece clicks in at slot: the prize's school joins it then, with a puff
        seats[i] = FINALE_TIMES.slot;
        continue;
      }
      groups.push({ emitter: i, count: schoolCount(role, tier), join: -1, joinCue: -1 });
    }
    const prizeRole = roleForFinish(finishes[wi]);
    roles[E.prize] = prizeRole;
    seats[E.prize] = FINALE_TIMES.meet;
    initSpread[E.prize] = 0.3;
    groups.push({ emitter: E.prize, count: schoolCount(prizeRole, tier), join: wi, joinCue: FINALE_TIMES.slot });
    roles[E.shape] = STARDUST_ROLE.shape;
    groups.push({ emitter: E.shape, count: STARDUST_SIM.tiers[tier].shape, join: -1, joinCue: -1 });
    // A bonus show uses its own emblem on a host team's five-piece prize.
    const sign = signIndex !== undefined && Number.isInteger(signIndex) && signIndex >= 0 && signIndex < STARDUST_SHAPE.smile ? signIndex : wi;
    shapes = [sign, sign];
    morphEmitter = E.shape;
  } else {
    const snap = ENDING_TIMES.snap;
    let used = 0;
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const role = roleForFinish(finishes[i]);
      roles[i] = role;
      seats[i] = stardustEndingSeat(i);
      keepOut[i] = 1;
      initSpread[i] = 0.3;
      const n = schoolCount(role, tier);
      used += n;
      groups.push({ emitter: i, count: n, join: E.tooth, joinCue: snap });
    }
    const allPristine = finishes.length === CAMPAIGN_PIECES && finishes.every((f) => f === 'pristine');
    const total = Math.round(STARDUST_SIM.tiers[tier].tooth * (allPristine ? 1 : STARDUST_SIM.toothMixedShare));
    roles[E.tooth] = allPristine ? STARDUST_ROLE.tooth : STARDUST_ROLE.toothMixed;
    seats[E.tooth] = snap;
    keepOut[E.tooth] = 1;
    initSpread[E.tooth] = 0.15;
    groups.push({ emitter: E.tooth, count: Math.max(0, total - used), join: -1, joinCue: -1 });
    shapes = [STARDUST_SHAPE.smile, STARDUST_SHAPE.constellation];
    morphEmitter = E.tooth;
  }
  const count = groups.reduce((n, g) => n + g.count, 0);
  const joinOf = new Int32Array(E.count).fill(-1);
  const joinCueOf = new Float64Array(E.count).fill(-1);
  for (const g of groups) {
    joinOf[g.emitter] = g.join;
    joinCueOf[g.emitter] = g.joinCue;
  }
  const L: StardustLayout = {
    segment,
    count,
    roles,
    seats,
    keepOut,
    initSpread,
    joinOf,
    joinCueOf,
    morphEmitter,
    shapes,
    home: new Int32Array(count),
    join: new Int32Array(count),
    joinCue: new Float64Array(count),
    seed: new Uint32Array(count),
    u1: new Float64Array(count),
    speed: new Float64Array(count),
    axis: new Float64Array(count * 3),
    phase: new Float64Array(count),
    size: new Float64Array(count),
    alpha: new Float64Array(count),
    tint: new Int32Array(count),
    twinkle: new Float64Array(count),
    shape0: new Float64Array(count * 2),
    shape1: new Float64Array(count * 2),
    shapeColor0: new Uint32Array(count),
    shapeColor1: new Uint32Array(count),
  };
  const S = STARDUST_SIM;
  let k = 0;
  let ordinal = 0;
  for (const g of groups) {
    for (let j = 0; j < g.count; j++, k++) {
      const seed = stardustSeed(show, city, g.emitter, j);
      const u = (n: number): number => stardustRandom(seed, n);
      const role = STARDUST_ROLES[roles[g.emitter]];
      L.home[k] = g.emitter;
      L.join[k] = g.join;
      L.joinCue[k] = g.joinCue;
      L.seed[k] = seed;
      L.u1[k] = u(1);
      L.speed[k] = (0.85 + 0.3 * u(2)) * (u(3) < S.counterShare ? -1 : 1);
      const tx = (u(4) - 0.5) * S.tilt;
      const ty = (u(5) - 0.5) * S.tilt;
      // the molar's z axis turned about x by tx, then about y by ty
      L.axis[k * 3] = Math.cos(tx) * Math.sin(ty);
      L.axis[k * 3 + 1] = -Math.sin(tx);
      L.axis[k * 3 + 2] = Math.cos(tx) * Math.cos(ty);
      L.phase[k] = Math.PI * 2 * u(6);
      L.size[k] = role.size * (0.6 + 0.8 * u(7));
      L.alpha[k] = role.alpha;
      const pick = u(8);
      const cuts = STARDUST.tintCuts;
      L.tint[k] = pick < cuts[0] ? 0 : pick < cuts[1] ? 1 : pick < cuts[2] ? 2 : 3;
      L.twinkle[k] = Math.PI * 2 * u(9);
      // the motes that take shape share the points out in order (a tier with fewer takes the first)
      const final = g.join >= 0 ? g.join : g.emitter;
      if (final === morphEmitter) {
        const n = STARDUST_SHAPE_POINTS;
        const q = ordinal % n;
        const extra = ordinal >= n ? S.shapeJitter : 0;
        const a = Math.PI * 2 * u(10);
        const r = extra * (0.5 + 0.5 * u(11));
        for (const [which, out, colors] of [
          [0, L.shape0, L.shapeColor0],
          [1, L.shape1, L.shapeColor1],
        ] as const) {
          const table = STARDUST_SHAPES[shapes[which]];
          out[k * 2] = table[q * 3] + r * Math.cos(a);
          out[k * 2 + 1] = table[q * 3 + 1] + r * Math.sin(a);
          colors[k] = table[q * 3 + 2];
        }
        ordinal++;
      }
    }
  }
  return L;
}

/**
 * What the GPU is told for the step from t0: for each emitter, whether its seat is crossed in this
 * step (out[e]) and whether its motes have joined their next emitter by the step's end (out[8 + e]),
 * each 0 or 1. Decided here in double precision, exactly as the CPU reference decides it, so a cue
 * that falls on a step's edge is crossed on the same step by every edition and every GPU.
 */
export function stardustStepFlags(L: StardustLayout, t0: number, out: Float64Array): Float64Array {
  const t1 = t0 + STARDUST_SIM.dt;
  for (let e = 0; e < STARDUST_EMITTER.count; e++) {
    out[e] = stardustCrossed(L.seats[e], t0, t1) ? 1 : 0;
    out[STARDUST_EMITTER.count + e] = L.joinOf[e] >= 0 && L.joinCueOf[e] <= t1 ? 1 : 0;
  }
  return out;
}

/** The emitter a mote belongs to at time t (it joins another at its join cue). */
export function stardustEmitterAt(L: StardustLayout, k: number, t: number): number {
  return L.join[k] >= 0 && L.joinCue[k] <= t ? L.join[k] : L.home[k];
}

// ------------------------------------------------------------------ the tooth's surface

/**
 * Distance (molar units, negative inside) from q to the nearest stand-in of the tooth, and the
 * outward normal there: out[0] = distance, out[1..3] = normal. Each ellipsoid uses the cheap bound
 * k0 (k0 - 1) / k1 (k0 = |q/r|, k1 = |q/r²|); at a centre the normal is +z.
 */
export function stardustProxy(x: number, y: number, z: number, out: number[] | Float64Array): number[] | Float64Array {
  let best = Infinity;
  out[0] = Infinity;
  out[1] = 0;
  out[2] = 0;
  out[3] = 1;
  for (const p of STARDUST_SIM.proxies) {
    const qx = x - p.c[0];
    const qy = y - p.c[1];
    const qz = z - p.c[2];
    const ax = qx / p.r[0];
    const ay = qy / p.r[1];
    const az = qz / p.r[2];
    const bx = ax / p.r[0];
    const by = ay / p.r[1];
    const bz = az / p.r[2];
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    let d: number;
    let nx = 0;
    let ny = 0;
    let nz = 1;
    if (k1 < 1e-6) {
      d = -Math.min(p.r[0], p.r[1], p.r[2]);
    } else {
      d = (k0 * (k0 - 1)) / k1;
      nx = bx / k1;
      ny = by / k1;
      nz = bz / k1;
    }
    if (d < best) {
      best = d;
      out[0] = d;
      out[1] = nx;
      out[2] = ny;
      out[3] = nz;
    }
  }
  return out;
}

// ------------------------------------------------------------------ the currents

/**
 * The currents at q and time t (molar units per s²): the curl of the potential
 * ψ = A (sin(F y + W t + φ0) + cos(F z + φ1), sin(F z + W t + φ2) + cos(F x + φ3),
 *        sin(F x + W t + φ4) + cos(F y + φ5)), summed over the octaves, written out by hand.
 */
export function stardustCurl(x: number, y: number, z: number, t: number, out: number[] | Float64Array): number[] | Float64Array {
  const C = STARDUST_SIM.curl;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let o = 0; o < 2; o++) {
    const af = C.amp[o] * C.freq[o];
    const f = C.freq[o];
    const w = C.rate[o] * t;
    const ph = C.phase[o];
    cx += af * (-Math.sin(f * y + ph[5]) - Math.cos(f * z + w + ph[2]));
    cy += af * (-Math.sin(f * z + ph[1]) - Math.cos(f * x + w + ph[4]));
    cz += af * (-Math.sin(f * x + ph[3]) - Math.cos(f * y + w + ph[0]));
  }
  out[0] = cx;
  out[1] = cy;
  out[2] = cz;
  return out;
}

// ------------------------------------------------------------------ frames, brightness and shapes

/** The molar's pose: where it is in the world, how big (world units per molar unit) and how it is turned (rotation = Rx(pitch) Ry(yaw)). */
export interface StardustPose {
  position: Vec3;
  scale: number;
  pitch: number;
  yaw: number;
}

/**
 * The molar's pose at time t of a part, as both renderers place it (not during the ending's credits,
 * where it rides with the camera; the shapes never form then).
 */
export function stardustMolarPose(segment: StardustSegment, t: number, reducedMotion: boolean, out?: StardustPose): StardustPose {
  const o = out ?? { position: [0, 0, 0], scale: 1, pitch: 0, yaw: 0 };
  let cx: number;
  let cy: number;
  let scale: number;
  let turn: boolean;
  let tilt = 0;
  if (segment === 'city') {
    const m = finaleMolar(t, reducedMotion);
    cx = m.x;
    cy = m.y;
    scale = PRIZE_MOLAR.scale * m.scale;
    turn = t < FINALE_TIMES.molarEnd;
  } else {
    const p = endingMolarPlace(t, reducedMotion);
    cx = p.x;
    cy = p.y;
    scale = p.scale;
    turn = true;
    tilt = smooth01((t - (ENDING_TIMES.face - 1.4)) / 1.2);
  }
  // stageWorld(cx, cy, 0.3), written in place
  o.position[0] = STAGE.origin[0] + cx * STAGE.unit;
  o.position[1] = STAGE.origin[1] + cy * STAGE.unit;
  o.position[2] = STAGE.origin[2] + 0.3;
  o.scale = scale * STAGE.unit;
  o.pitch = -1.08 - 0.25 * tilt;
  o.yaw = (turn && !reducedMotion ? Math.sin(t * 0.6) * 0.38 : 0) * (1 - tilt);
  return o;
}

/** A world point (or, with `direction`, a world direction) in the molar's own units and axes. */
export function stardustToLocal(pose: StardustPose, x: number, y: number, z: number, direction: boolean, out: number[] | Float64Array): number[] | Float64Array {
  let dx = x;
  let dy = y;
  let dz = z;
  if (!direction) {
    dx = (x - pose.position[0]) / pose.scale;
    dy = (y - pose.position[1]) / pose.scale;
    dz = (z - pose.position[2]) / pose.scale;
  }
  // undo Rx(pitch), then Ry(yaw)
  const cp = Math.cos(pose.pitch);
  const sp = Math.sin(pose.pitch);
  const y1 = dy * cp + dz * sp;
  const z1 = -dy * sp + dz * cp;
  const cyw = Math.cos(pose.yaw);
  const syw = Math.sin(pose.yaw);
  out[0] = dx * cyw - z1 * syw;
  out[1] = y1;
  out[2] = dx * syw + z1 * cyw;
  return out;
}

/** Where emitter e is (molar units) and how big its units are, at time t: out[e*4 .. e*4+3] = x, y, z, scale. */
/** The cusps' tops never move: worked out once. */
const CUSP_TOPS: readonly Vec3[] = Array.from({ length: CAMPAIGN_PIECES }, (_, i) => molarCuspTop(i));

function setFrame(out: Float64Array, e: number, x: number, y: number, z: number, s: number): void {
  out[e * 4] = x;
  out[e * 4 + 1] = y;
  out[e * 4 + 2] = z;
  out[e * 4 + 3] = s;
}

export function stardustEmitterFrames(segment: StardustSegment, t: number, worldIndex: number, reducedMotion: boolean, out: Float64Array): Float64Array {
  const E = STARDUST_EMITTER;
  const set = setFrame;
  for (let i = 0; i < CAMPAIGN_PIECES; i++) {
    const top = CUSP_TOPS[i];
    set(out, i, top[0], top[1], top[2] + STARDUST.cuspLift, 1);
  }
  const tc = STARDUST_SIM.toothCenter;
  set(out, E.tooth, tc[0], tc[1], tc[2], 1);
  const wi = clamp(Math.round(worldIndex), 0, CAMPAIGN_PIECES - 1);
  if (segment === 'city') {
    const piece = finalePiece(t, wi, reducedMotion);
    if (piece.visible) {
      const pose = stardustMolarPose('city', t, reducedMotion, POSE_TMP);
      const o = STAGE.origin;
      stardustToLocal(pose, o[0] + piece.x * STAGE.unit, o[1] + piece.y * STAGE.unit, o[2] + 0.8, false, LOCAL_TMP);
      const s = (PIECE_RADIUS * piece.scale * STAGE.unit) / (PRIZE_MOLAR.cuspRadius * 0.88) / pose.scale;
      set(out, E.prize, LOCAL_TMP[0], LOCAL_TMP[1], LOCAL_TMP[2], Math.max(0.05, s));
    } else if (t >= FINALE_TIMES.slot) {
      set(out, E.prize, out[wi * 4], out[wi * 4 + 1], out[wi * 4 + 2], 1);
    } else {
      set(out, E.prize, 0, 0.8, 0.4, 1);
    }
  } else {
    set(out, E.prize, tc[0], tc[1], tc[2], 1);
  }
  set(out, E.shape, out[E.prize * 4], out[E.prize * 4 + 1], out[E.prize * 4 + 2], out[E.prize * 4 + 3]);
  return out;
}

const POSE_TMP: StardustPose = { position: [0, 0, 0], scale: 1, pitch: 0, yaw: 0 };
const SHAPE_POSE_TMP: StardustPose = { position: [0, 0, 0], scale: 1, pitch: 0, yaw: 0 };
const LOCAL_TMP = [0, 0, 0];

/** How formed a shape is (0..1) at time t: it rises, holds, then lets go. */
export function stardustMorphAmount(cue: { start: number; rise: number; hold: number; fall: number }, t: number): number {
  if (t <= cue.start) return 0;
  if (t < cue.start + cue.rise) return smooth01((t - cue.start) / cue.rise);
  const letGo = cue.start + cue.rise + cue.hold;
  if (t < letGo) return 1;
  return 1 - smooth01((t - letGo) / cue.fall);
}

/** Which shape is forming at time t of a part (0 or 1 in the layout's shapes) and how far (0: none). */
export function stardustMorph(segment: StardustSegment, t: number, out: { amount: number; shape: number } = { amount: 0, shape: 0 }): { amount: number; shape: number } {
  const C = STARDUST_SHAPE_CUES;
  if (segment === 'city') {
    out.shape = 0;
    out.amount = stardustMorphAmount(C.emblem, t);
  } else if (t < C.constellation.start) {
    out.shape = 0;
    out.amount = stardustMorphAmount(C.smile, t);
  } else {
    out.shape = 1;
    out.amount = stardustMorphAmount(C.constellation, t);
  }
  return out;
}

/** The middle of a shape's hold: where it is placed under Reduce Motion (it never moves then). */
function holdMiddle(cue: { start: number; rise: number; hold: number }): number {
  return cue.start + cue.rise + cue.hold / 2;
}

/**
 * Where the forming shape stands, in molar units: its middle and its right and up axes (each as
 * long as one emblem unit), facing the camera. It follows the scripted camera shot and the molar's
 * pose at time t; under Reduce Motion it is placed once, as at the middle of its hold.
 * out = [cx, cy, cz, rx, ry, rz, ux, uy, uz].
 */
export function stardustShapeFrame(segment: StardustSegment, t: number, reducedMotion: boolean, out: Float64Array): Float64Array {
  const C = STARDUST_SHAPE_CUES;
  const S = STARDUST_SIM;
  let at = t;
  let which: 'emblem' | 'smile' | 'constellation' = 'emblem';
  if (segment === 'ending') which = t < C.constellation.start ? 'smile' : 'constellation';
  if (reducedMotion) at = holdMiddle(C[which]);
  const shot = segment === 'city' ? finaleCamera3D(at, reducedMotion, SHOT_TMP) : endingCamera3D(at, reducedMotion, SHOT_TMP);
  const pose = stardustMolarPose(segment, at, reducedMotion, SHAPE_POSE_TMP);
  // the shot's axes in the world, then in the molar's units
  let fx = shot.target[0] - shot.pos[0];
  let fy = shot.target[1] - shot.pos[1];
  let fz = shot.target[2] - shot.pos[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // right = forward × up(0, 1, 0); up = right × forward
  let rx = -fz;
  const ry = 0;
  let rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  const R = stardustToLocal(pose, rx, ry, rz, true, R_TMP);
  const U = stardustToLocal(pose, ux, uy, uz, true, U_TMP);
  const F = stardustToLocal(pose, -fx, -fy, -fz, true, F_TMP);
  let ax: number;
  let ay: number;
  let az: number;
  if (which === 'emblem') {
    // where the probe holds the prize up: the sign stays there as the piece flies on
    const o = STAGE.origin;
    stardustToLocal(pose, o[0] + PIECE_HELD.x * STAGE.unit, o[1] + PIECE_HELD.y * STAGE.unit, o[2] + 0.8, false, ANCHOR_TMP);
    ax = ANCHOR_TMP[0];
    ay = ANCHOR_TMP[1];
    az = ANCHOR_TMP[2];
  } else {
    const lift = S.shapeLift[which];
    ax = S.toothCenter[0] + U[0] * lift;
    ay = S.toothCenter[1] + U[1] * lift;
    az = S.toothCenter[2] + U[2] * lift;
  }
  // the sign keeps its size on screen as the molar pops in under it (its units would shrink)
  const keep = which === 'emblem' ? (PRIZE_MOLAR.scale * STAGE.unit) / pose.scale : 1;
  const depth = S.shapeDepth[which] * keep;
  const scale = S.shapeScale[which] * keep;
  out[0] = ax + F[0] * depth;
  out[1] = ay + F[1] * depth;
  out[2] = az + F[2] * depth;
  out[3] = R[0] * scale;
  out[4] = R[1] * scale;
  out[5] = R[2] * scale;
  out[6] = U[0] * scale;
  out[7] = U[1] * scale;
  out[8] = U[2] * scale;
  return out;
}

/**
 * How fast the forming shape's frame moves (molar units a second, the same layout as
 * stardustShapeFrame): the molar turns under the camera, so a shape's places drift; the shape spring
 * follows them with this, rather than trailing behind.
 */
export function stardustShapeFrameVelocity(segment: StardustSegment, t: number, reducedMotion: boolean, out: Float64Array): Float64Array {
  if (reducedMotion) {
    out.fill(0);
    return out;
  }
  const dt = STARDUST_SIM.dt;
  stardustShapeFrame(segment, t + dt, false, VEL_TMP);
  stardustShapeFrame(segment, t, false, out);
  for (let i = 0; i < 9; i++) out[i] = (VEL_TMP[i] - out[i]) / dt;
  return out;
}

const VEL_TMP = new Float64Array(9);
const R_TMP = [0, 0, 0];
const U_TMP = [0, 0, 0];
const F_TMP = [0, 0, 0];
const ANCHOR_TMP = [0, 0, 0];
const SHOT_TMP: CameraShot = { pos: [0, 0, 0], target: [0, 0, 0], fov: 0 };

/** The sign's motes show while the sign is up: in as it starts, out as it lets go. */
export function stardustShapeAlpha(t: number): number {
  const c = STARDUST_SHAPE_CUES.emblem;
  const letGo = c.start + c.rise + c.hold;
  return smooth01((t - c.start) / 0.12) * (1 - smooth01((t - letGo - 0.1) / (c.fall - 0.1)));
}

/**
 * How bright each emitter's motes are at time t (before each mote's own brightness and twinkle):
 * out[e]. They follow the same fades as the closed-form swarm: a school fades in as its piece seats
 * and with the molar; in the ending the schools stay lit as they join the swarm.
 */
export function stardustEmitterAlphas(segment: StardustSegment, t: number, worldIndex: number, finishes: readonly MolarFinish[], reducedMotion: boolean, out: Float64Array): Float64Array {
  const E = STARDUST_EMITTER;
  out.fill(0);
  const wi = clamp(Math.round(worldIndex), 0, CAMPAIGN_PIECES - 1);
  if (segment === 'city') {
    const molar = finaleMolar(t, reducedMotion).alpha;
    for (let i = 0; i < CAMPAIGN_PIECES; i++) if (i !== wi && finishes[i] !== 'empty' && finishes[i] !== undefined) out[i] = molar;
    const piece = finalePiece(t, wi, reducedMotion);
    out[E.prize] = t < FINALE_TIMES.slot ? stardustPuff(t - FINALE_TIMES.meet, reducedMotion, PUFF_TMP).alpha * (piece.visible ? piece.alpha : 0) : molar;
    out[E.shape] = stardustShapeAlpha(t);
  } else {
    const place = endingMolarPlace(t, reducedMotion).alpha;
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      if (!endingPiece(i, t, reducedMotion).arrived) continue;
      out[i] = stardustPuff(t - stardustEndingSeat(i), reducedMotion, PUFF_TMP).alpha * place;
    }
    out[E.tooth] = stardustJoin(t, reducedMotion, JOIN_TMP).tooth * place;
  }
  return out;
}

const PUFF_TMP = { spread: 0, alpha: 0 };
const JOIN_TMP = { cusps: 0, tooth: 0, spread: 0 };

/**
 * Reduce Motion: the motes never move, so a shape cross-fades in place instead of forming: below
 * half way the motes fade out where they rest, above it they fade in at their places in the shape.
 * The sign's own motes rest unseen. Returns the brightness at rest and in the shape.
 */
export function stardustStillBlend(amount: number, homeIsShape: boolean): { rest: number; shape: number } {
  return { rest: homeIsShape ? 0 : Math.max(0, 1 - 2 * amount), shape: Math.max(0, 2 * amount - 1) };
}

// ------------------------------------------------------------------ touch

/** The camera as both renderers have it: where it is, its unit axes, tan of half its vertical angle, and the screen in points. */
export interface StardustCamera {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  tanHalf: number;
  width: number;
  height: number;
}

/**
 * A finger at screen point (sx, sy) as a ray in the molar's units: out = [ox, oy, oz, dx, dy, dz,
 * hx, hy, hz, inside], where h is where it meets the plane through the tooth's middle facing the
 * camera and `inside` (1 or 0) says whether that is within the touch gate of the tooth's middle.
 */
export function stardustTouchRay(sx: number, sy: number, cam: StardustCamera, pose: StardustPose, out: Float64Array): Float64Array {
  const aspect = cam.width / Math.max(1, cam.height);
  const nx = ((2 * sx) / Math.max(1, cam.width) - 1) * cam.tanHalf * aspect;
  const ny = (1 - (2 * sy) / Math.max(1, cam.height)) * cam.tanHalf;
  let dx = cam.forward[0] + cam.right[0] * nx + cam.up[0] * ny;
  let dy = cam.forward[1] + cam.right[1] * nx + cam.up[1] * ny;
  let dz = cam.forward[2] + cam.right[2] * nx + cam.up[2] * ny;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl;
  dy /= dl;
  dz /= dl;
  stardustToLocal(pose, cam.pos[0], cam.pos[1], cam.pos[2], false, LOCAL_TMP);
  out[0] = LOCAL_TMP[0];
  out[1] = LOCAL_TMP[1];
  out[2] = LOCAL_TMP[2];
  stardustToLocal(pose, dx, dy, dz, true, LOCAL_TMP);
  out[3] = LOCAL_TMP[0];
  out[4] = LOCAL_TMP[1];
  out[5] = LOCAL_TMP[2];
  // the plane through the tooth's middle, facing the camera (its normal: the camera's forward)
  stardustToLocal(pose, cam.forward[0], cam.forward[1], cam.forward[2], true, LOCAL_TMP);
  const c = STARDUST_SIM.toothCenter;
  const denom = out[3] * LOCAL_TMP[0] + out[4] * LOCAL_TMP[1] + out[5] * LOCAL_TMP[2];
  const s = Math.abs(denom) < 1e-6 ? 0 : ((c[0] - out[0]) * LOCAL_TMP[0] + (c[1] - out[1]) * LOCAL_TMP[1] + (c[2] - out[2]) * LOCAL_TMP[2]) / denom;
  out[6] = out[0] + out[3] * s;
  out[7] = out[1] + out[4] * s;
  out[8] = out[2] + out[5] * s;
  out[9] = s > 0 && Math.hypot(out[6] - c[0], out[7] - c[1], out[8] - c[2]) <= STARDUST_SIM.touch.gate ? 1 : 0;
  return out;
}

/**
 * The finger's velocity in molar units a second, from its last two plane points `dt` apart: each
 * new sample is blended in (touch.smoothing) and the result is capped at touch.maxSpeed. A first
 * sample (or dt of 0) gives no velocity. out = [vx, vy, vz].
 */
export function stardustTouchVelocity(prev: ArrayLike<number>, lastHit: ArrayLike<number>, hit: ArrayLike<number>, dt: number, first: boolean, out: number[] | Float64Array): number[] | Float64Array {
  const T = STARDUST_SIM.touch;
  if (first || dt <= 1e-4) {
    out[0] = first ? 0 : prev[0];
    out[1] = first ? 0 : prev[1];
    out[2] = first ? 0 : prev[2];
    return out;
  }
  let vx = prev[0] + ((hit[0] - lastHit[0]) / dt - prev[0]) * T.smoothing;
  let vy = prev[1] + ((hit[1] - lastHit[1]) / dt - prev[1]) * T.smoothing;
  let vz = prev[2] + ((hit[2] - lastHit[2]) / dt - prev[2]) * T.smoothing;
  const sp = Math.hypot(vx, vy, vz);
  if (sp > T.maxSpeed) {
    vx *= T.maxSpeed / sp;
    vy *= T.maxSpeed / sp;
    vz *= T.maxSpeed / sp;
  }
  out[0] = vx;
  out[1] = vy;
  out[2] = vz;
  return out;
}

/**
 * How strong a tap's burst is at step time t (1 as it lands, fading to 0 over touch.burstTime; 0
 * before and after). Decided in double precision on the CPU in every edition: the GPU is handed
 * this number, never the tap's time, so every edition bursts on the same steps.
 */
export function stardustTapBurst(t: number, tapAt: number): number {
  const age = t - tapAt;
  return age >= 0 && age < STARDUST_SIM.touch.burstTime ? 1 - age / STARDUST_SIM.touch.burstTime : 0;
}

/**
 * The finger's push on a mote at q (molar units) moving at w (molar units a second): the touch
 * record is [ox, oy, oz, active, dx, dy, dz, tapAt, vx, vy, vz, 0]; t is the step's time. out = accel.
 */
export function stardustTouchAccel(qx: number, qy: number, qz: number, wx: number, wy: number, wz: number, touch: ArrayLike<number>, t: number, out: number[] | Float64Array): number[] | Float64Array {
  const T = STARDUST_SIM.touch;
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  const active = touch[3] > 0.5;
  const burst = stardustTapBurst(t, touch[7]);
  if (!active && burst <= 0) return out;
  const px = qx - touch[0];
  const py = qy - touch[1];
  const pz = qz - touch[2];
  const along = px * touch[4] + py * touch[5] + pz * touch[6];
  const rx = px - touch[4] * along;
  const ry = py - touch[5] * along;
  const rz = pz - touch[6] * along;
  const r = Math.sqrt(rx * rx + ry * ry + rz * rz);
  const inv = r > 1e-5 ? 1 / r : 0;
  let ax = 0;
  let ay = 0;
  let az = 0;
  if (active) {
    if (r < T.repelRadius) {
      const f = 1 - (r / T.repelRadius) * (r / T.repelRadius);
      const k = T.repel * f * f * inv;
      ax += rx * k;
      ay += ry * k;
      az += rz * k;
    }
    if (r < T.dragRadius) {
      const f = 1 - (r / T.dragRadius) * (r / T.dragRadius);
      const k = T.drag * f * f;
      ax += (touch[8] - wx) * k;
      ay += (touch[9] - wy) * k;
      az += (touch[10] - wz) * k;
    }
  }
  if (burst > 0 && r < T.burstRadius) {
    const f = 1 - (r / T.burstRadius) * (r / T.burstRadius);
    const k = T.burst * burst * f * f * inv;
    ax += rx * k;
    ay += ry * k;
    az += rz * k;
  }
  const a = Math.sqrt(ax * ax + ay * ay + az * az);
  const cap = a > T.maxAccel ? T.maxAccel / a : 1;
  out[0] = ax * cap;
  out[1] = ay * cap;
  out[2] = az * cap;
  return out;
}

// ------------------------------------------------------------------ the CPU reference step (tests only)

/**
 * What a step needs besides the motes: its start time, the emitters' frames (stardustEmitterFrames),
 * the shape forming (amount, which), where it stands and how fast that moves (stardustShapeFrame,
 * stardustShapeFrameVelocity), and the touch record.
 */
export interface StardustEnv {
  t0: number;
  emitters: Float64Array;
  morph: number;
  shape: number;
  shapeFrame: Float64Array;
  /** stardustShapeFrameVelocity at t0. */
  shapeVel: Float64Array;
  touch: Float64Array;
}

/** A state record per mote: [px, py, pz, emitter, vx, vy, vz, 0], position and velocity in its emitter's units. */
export const STARDUST_STATE_STRIDE = 8;

/**
 * The resting pose at time t: each mote on its sphere or shell (closer in if its emitter has not
 * seated yet), swimming at its target speed round its axis. Under Reduce Motion this is the still
 * pose the motes keep. state: STARDUST_STATE_STRIDE numbers per mote.
 */
export function stardustInit(L: StardustLayout, t: number, state: Float64Array): Float64Array {
  const S = STARDUST_SIM;
  const tc = S.toothCenter;
  const d4 = [0, 0, 0, 0];
  for (let k = 0; k < L.count; k++) {
    const e = stardustEmitterAt(L, k, t);
    const role = STARDUST_ROLES[Math.max(0, L.roles[e])];
    const spread = L.seats[e] > t ? L.initSpread[e] : 1;
    const R = role.rMin + (role.rMax - role.rMin) * L.u1[k];
    const ax = L.axis[k * 3];
    const ay = L.axis[k * 3 + 1];
    const az = L.axis[k * 3 + 2];
    // b1: x with its part along the axis taken out; b2 = axis × b1
    let b1x = 1 - ax * ax;
    let b1y = -ax * ay;
    let b1z = -ax * az;
    const bl = Math.hypot(b1x, b1y, b1z) || 1;
    b1x /= bl;
    b1y /= bl;
    b1z /= bl;
    const b2x = ay * b1z - az * b1y;
    const b2y = az * b1x - ax * b1z;
    const b2z = ax * b1y - ay * b1x;
    const c = Math.cos(L.phase[k]);
    const s = Math.sin(L.phase[k]);
    const dx = c * b1x + s * b2x;
    const dy = c * b1y + s * b2y;
    const dz = c * b1z + s * b2z;
    let r: number;
    if (role.kind === 0) {
      r = R * spread;
    } else {
      // out along d from the tooth's middle until the clearance is reached
      const want = R * spread;
      let lo = 0;
      let hi = 4;
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        stardustProxy(tc[0] + dx * mid, tc[1] + dy * mid, tc[2] + dz * mid, d4);
        if (d4[0] < want) lo = mid;
        else hi = mid;
      }
      r = (lo + hi) / 2;
    }
    const o = k * STARDUST_STATE_STRIDE;
    state[o] = dx * r;
    state[o + 1] = dy * r;
    state[o + 2] = dz * r;
    state[o + 3] = e;
    // tangent = axis × d, at the target speed
    const sp = (role.sMax - (role.sMax - role.sMin) * L.u1[k]) * L.speed[k];
    state[o + 4] = (ay * dz - az * dy) * sp;
    state[o + 5] = (az * dx - ax * dz) * sp;
    state[o + 6] = (ax * dy - ay * dx) * sp;
    state[o + 7] = 0;
  }
  return state;
}

const STEP_TMP = { d: [0, 0, 0, 0], curl: [0, 0, 0], touch: [0, 0, 0] };

/**
 * One fixed step for motes [from, to): the same law, in the same order, as the GPU kernels.
 *  1. the mote changes emitter at its join cue (re-expressed in the new emitter's units);
 *  2. a seat cue crossed in this step kicks it outward;
 *  3. forces: shell spring and damping across the shell, swimming round its axis, the currents,
 *     damping, the finger (molar units, then in the emitter's), blended toward the shape spring
 *     (which follows its place as it moves, and is steered round the tooth rather than through it)
 *     while a shape forms (for the emitter that takes shape);
 *  4. v += a dt (capped at maxSpeed in molar units), p += v dt;
 *  5. pushed back out of the tooth (at most maxCorrection) with any inward speed removed, and kept
 *     within maxRadius of the emitter.
 */
export function stardustStep(L: StardustLayout, state: Float64Array, env: StardustEnv, from = 0, to = L.count): void {
  const S = STARDUST_SIM;
  const dt = S.dt;
  const t0 = env.t0;
  const t1 = t0 + dt;
  const d4 = STEP_TMP.d;
  const curl = STEP_TMP.curl;
  const touch = STEP_TMP.touch;
  const em = env.emitters;
  for (let k = from; k < to; k++) {
    const o = k * STARDUST_STATE_STRIDE;
    let px = state[o];
    let py = state[o + 1];
    let pz = state[o + 2];
    let vx = state[o + 4];
    let vy = state[o + 5];
    let vz = state[o + 6];
    let e = state[o + 3] | 0;
    // 1. a join: re-express in the new emitter's units
    const want = stardustEmitterAt(L, k, t1);
    if (want !== e) {
      const s0 = em[e * 4 + 3];
      const s1 = em[want * 4 + 3];
      px = (em[e * 4] + s0 * px - em[want * 4]) / s1;
      py = (em[e * 4 + 1] + s0 * py - em[want * 4 + 1]) / s1;
      pz = (em[e * 4 + 2] + s0 * pz - em[want * 4 + 2]) / s1;
      vx *= s0 / s1;
      vy *= s0 / s1;
      vz *= s0 / s1;
      e = want;
    }
    const cx = em[e * 4];
    const cy = em[e * 4 + 1];
    const cz = em[e * 4 + 2];
    const sc = em[e * 4 + 3];
    const role = STARDUST_ROLES[Math.max(0, L.roles[e])];
    const qx = cx + sc * px;
    const qy = cy + sc * py;
    const qz = cz + sc * pz;
    const R = role.rMin + (role.rMax - role.rMin) * L.u1[k];
    // the shell: its outward normal n and how far off the wanted radius the mote is (emitter units)
    let nx: number;
    let ny: number;
    let nz: number;
    let off: number;
    // the tooth's surface near the mote (for a shell round the tooth, or to steer a shape round it)
    const nearTooth = role.kind === 1 || L.keepOut[e] === 1;
    if (nearTooth) stardustProxy(qx, qy, qz, d4);
    if (role.kind === 0) {
      const d = Math.sqrt(px * px + py * py + pz * pz);
      if (d > 1e-6) {
        nx = px / d;
        ny = py / d;
        nz = pz / d;
      } else {
        nx = 1;
        ny = 0;
        nz = 0;
      }
      off = d - R;
    } else {
      nx = d4[1];
      ny = d4[2];
      nz = d4[3];
      off = (d4[0] - R) / sc;
    }
    // 2. a seat: kicked outward
    if (stardustCrossed(L.seats[e], t0, t1)) {
      vx += S.seat * nx;
      vy += S.seat * ny;
      vz += S.seat * nz;
    }
    // 3. forces (emitter units per s²)
    const vn = vx * nx + vy * ny + vz * nz;
    let ax = -S.shellK * off * nx - S.shellDamping * vn * nx;
    let ay = -S.shellK * off * ny - S.shellDamping * vn * ny;
    let az = -S.shellK * off * nz - S.shellDamping * vn * nz;
    const axx = L.axis[k * 3];
    const axy = L.axis[k * 3 + 1];
    const axz = L.axis[k * 3 + 2];
    let tx = axy * nz - axz * ny;
    let ty = axz * nx - axx * nz;
    let tz = axx * ny - axy * nx;
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    const swims = tl > 1e-3;
    if (swims) {
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const target = (role.sMax - (role.sMax - role.sMin) * L.u1[k]) * L.speed[k];
      const k2 = S.orbitK * (target - (vx * tx + vy * ty + vz * tz));
      ax += k2 * tx;
      ay += k2 * ty;
      az += k2 * tz;
    }
    stardustCurl(qx, qy, qz, t0, curl);
    ax += curl[0] - S.damping * vx;
    ay += curl[1] - S.damping * vy;
    az += curl[2] - S.damping * vz;
    stardustTouchAccel(qx, qy, qz, vx * sc, vy * sc, vz * sc, env.touch, t0, touch);
    ax += touch[0] / sc;
    ay += touch[1] / sc;
    az += touch[2] / sc;
    if (e === L.morphEmitter && env.morph > 0) {
      const sh = env.shape === 1 ? L.shape1 : L.shape0;
      const sx = sh[k * 2];
      const sy = sh[k * 2 + 1];
      const f = env.shapeFrame;
      const gx = f[0] + sx * f[3] + sy * f[6];
      const gy = f[1] + sx * f[4] + sy * f[7];
      const gz = f[2] + sx * f[5] + sy * f[8];
      const fv = env.shapeVel;
      const gvx = fv[0] + sx * fv[3] + sy * fv[6];
      const gvy = fv[1] + sx * fv[4] + sy * fv[7];
      const gvz = fv[2] + sx * fv[5] + sy * fv[8];
      const m = env.morph;
      let mx = (S.morphK * (gx - qx) + S.morphDamping * (gvx - vx * sc)) / sc;
      let my = (S.morphK * (gy - qy) + S.morphDamping * (gvy - vy * sc)) / sc;
      let mz = (S.morphK * (gz - qz) + S.morphDamping * (gvz - vz * sc)) / sc;
      // pulled into the tooth: steered along its surface instead, as strongly (round the side if
      // the place is straight through it)
      if (L.keepOut[e] === 1 && d4[0] < S.keepOutMargin + S.slideBand) {
        const inward = mx * d4[1] + my * d4[2] + mz * d4[3];
        if (inward < 0) {
          const mag = Math.sqrt(mx * mx + my * my + mz * mz);
          let sx2 = mx - inward * d4[1];
          let sy2 = my - inward * d4[2];
          let sz2 = mz - inward * d4[3];
          const sl = Math.sqrt(sx2 * sx2 + sy2 * sy2 + sz2 * sz2);
          if (sl > 1e-4) {
            sx2 *= mag / sl;
            sy2 *= mag / sl;
            sz2 *= mag / sl;
          } else if (swims) {
            sx2 = tx * mag;
            sy2 = ty * mag;
            sz2 = tz * mag;
          }
          mx = sx2;
          my = sy2;
          mz = sz2;
        }
      }
      ax = ax * (1 - m) + mx * m;
      ay = ay * (1 - m) + my * m;
      az = az * (1 - m) + mz * m;
    }
    // 4. integrate
    vx += ax * dt;
    vy += ay * dt;
    vz += az * dt;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz) * sc;
    if (speed > S.maxSpeed) {
      const k3 = S.maxSpeed / speed;
      vx *= k3;
      vy *= k3;
      vz *= k3;
    }
    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;
    // 5. out of the tooth, and never too far
    if (L.keepOut[e] === 1) {
      const wx = cx + sc * px;
      const wy = cy + sc * py;
      const wz = cz + sc * pz;
      stardustProxy(wx, wy, wz, d4);
      if (d4[0] < S.keepOutMargin) {
        const corr = Math.min(S.keepOutMargin - d4[0], S.keepOutMaxCorrection);
        px = (wx + d4[1] * corr - cx) / sc;
        py = (wy + d4[2] * corr - cy) / sc;
        pz = (wz + d4[3] * corr - cz) / sc;
        const inward = vx * d4[1] + vy * d4[2] + vz * d4[3];
        if (inward < 0) {
          vx -= inward * d4[1];
          vy -= inward * d4[2];
          vz -= inward * d4[3];
        }
      }
    }
    const r = Math.sqrt(px * px + py * py + pz * pz);
    if (r > S.maxRadius) {
      const k4 = S.maxRadius / r;
      px *= k4;
      py *= k4;
      pz *= k4;
      const out = (vx * px + vy * py + vz * pz) / S.maxRadius;
      if (out > 0) {
        vx -= (out * px) / S.maxRadius;
        vy -= (out * py) / S.maxRadius;
        vz -= (out * pz) / S.maxRadius;
      }
    }
    state[o] = px;
    state[o + 1] = py;
    state[o + 2] = pz;
    state[o + 3] = e;
    state[o + 4] = vx;
    state[o + 5] = vy;
    state[o + 6] = vz;
  }
}

// ------------------------------------------------------------------ the clock

/**
 * How many fixed steps a frame at show time `now` runs, given the simulation's time `simT`: at most
 * maxSteps, the rest of a long gap dropped (never caught up). `alpha` is how far the frame is into
 * the next step: the drawing shows p + v dt (alpha - 1), between the last two steps, so a 120 Hz
 * display moves every frame on a 60 Hz simulation. Reduce Motion never steps.
 */
export function stardustAdvance(
  simT: number,
  now: number,
  reducedMotion: boolean,
  out: { steps: number; simT: number; alpha: number } = { steps: 0, simT: 0, alpha: 0 }
): { steps: number; simT: number; alpha: number } {
  const dt = STARDUST_SIM.dt;
  if (reducedMotion || now <= simT) {
    out.steps = 0;
    out.simT = simT;
    out.alpha = reducedMotion ? 1 : 0;
    return out;
  }
  let start = simT;
  let n = Math.floor((now - simT) / dt + 1e-6);
  if (n > STARDUST_SIM.maxSteps) {
    start = simT + (n - STARDUST_SIM.maxSteps) * dt;
    n = STARDUST_SIM.maxSteps;
  }
  out.steps = n;
  out.simT = start;
  out.alpha = clamp((now - (start + n * dt)) / dt, 0, 1);
  return out;
}

/** Where a mote is drawn between the last two steps (emitter units): p + v dt (alpha - 1). */
export function stardustRenderPos(p: ArrayLike<number>, v: ArrayLike<number>, alpha: number, out: number[] | Float64Array): number[] | Float64Array {
  const k = STARDUST_SIM.dt * (alpha - 1);
  out[0] = p[0] + v[0] * k;
  out[1] = p[1] + v[1] * k;
  out[2] = p[2] + v[2] * k;
  return out;
}

// ------------------------------------------------------------------ the tier, and the kill switch

const TIER_ORDER: readonly StardustTier[] = ['low', 'medium', 'ultra'];

/**
 * The stardust's tier for a show, chosen once as it starts and kept to its end: the game's quality
 * tier (on the Apple app, QualityGovernor's from heat and Low Power Mode), at most Medium in Low
 * Power Mode, at most what the device class allows; null (the closed-form swarm) once the device is
 * hot (`heat` 2 serious, 3 critical) or GPU stardust is unsupported (`deviceCap` null).
 */
export function stardustTier(base: 'low' | 'medium' | 'ultra', heat: number, lowPower: boolean, deviceCap: StardustTier | null): StardustTier | null {
  if (deviceCap === null || heat >= 2) return null;
  let i = TIER_ORDER.indexOf(base);
  if (lowPower) i = Math.min(i, 1);
  i = Math.min(i, TIER_ORDER.indexOf(deviceCap));
  return TIER_ORDER[Math.max(0, i)];
}

/** The kill switch's record, made once per show. */
export interface StardustKillSwitch {
  latched: boolean;
  reason: '' | 'stalls' | 'late';
  stretchStart: number;
  stalls: number;
  windowStart: number;
  frames: number;
  late: number;
  usualGap: number;
}

export function createStardustKillSwitch(): StardustKillSwitch {
  return { latched: false, reason: '', stretchStart: -1, stalls: 0, windowStart: -1, frames: 0, late: 0, usualGap: 0 };
}

/**
 * One frame `gapSec` after the last, at `nowSec`, with the GPU stardust on screen (`visible`) or
 * not. Returns true on the frame the switch latches. The usual gap is the shortest seen in the
 * warm-up (the display's own rate), then follows the frames slowly, as FrameMeter's does.
 */
export function stardustKillSwitchFrame(k: StardustKillSwitch, gapSec: number, nowSec: number, visible: boolean): boolean {
  const K = STARDUST_KILL_SWITCH;
  if (k.latched) return false;
  if (!visible || gapSec >= K.breakSec || gapSec <= 0) {
    k.stretchStart = -1;
    k.stalls = 0;
    k.windowStart = -1;
    return false;
  }
  if (k.stretchStart < 0) {
    k.stretchStart = nowSec;
    k.windowStart = nowSec;
    k.frames = 0;
    k.late = 0;
    k.usualGap = 0;
    return false;
  }
  if (nowSec - k.stretchStart < K.warmupSec) {
    k.usualGap = k.usualGap === 0 ? gapSec : Math.min(k.usualGap, gapSec);
    k.windowStart = nowSec;
    return false;
  }
  if (k.usualGap === 0) k.usualGap = gapSec;
  k.frames++;
  if (gapSec > k.usualGap * K.lateFactor) k.late++;
  if (gapSec > K.stallSec) k.stalls++;
  k.usualGap += (Math.min(gapSec, k.usualGap * 2) - k.usualGap) * 0.02;
  if (k.stalls >= K.stalls) {
    k.latched = true;
    k.reason = 'stalls';
    return true;
  }
  if (nowSec - k.windowStart >= K.windowSec) {
    if (k.frames >= K.minFrames && k.late / k.frames >= K.lateShare) {
      k.latched = true;
      k.reason = 'late';
      return true;
    }
    k.windowStart = nowSec;
    k.frames = 0;
    k.late = 0;
    // two pauses count only within one window: an old hiccup is forgotten as the window rolls
    k.stalls = 0;
  }
  return false;
}
