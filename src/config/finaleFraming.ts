/**
 * A city's ending on tall and very wide screens: the framing, and the show drawn to fill it.
 *
 * The camera path, the timeline and the 2D layout are shared with the Apple app number for number
 * (finale3d.ts, pinned by the checksum) and stay as they are. A wide, low city cannot fill a phone
 * held upright, so the shared lens opens to about 72-76 degrees there and the extra height is sky.
 * During the climb and the ring of teeth this tightens the lens and moves the picture, so the mountain
 * and the ring fill the screen; the fireworks, the city's sign and the prize grow into the empty sky
 * (owner 2026-12-18: the endings "should be full frame").
 *
 * The checked twin of native-apple/Sources/MouthLifeCore/Config/FinaleFraming.swift:
 * tests/finaleFraming.test.ts reads the numbers out of the Swift file and compares. Pure functions, no
 * three.js; FinaleStage3D.ts draws with them. The grand ending and its credits keep the shared framing.
 */
import { ENDING_TIMES, FINALE_TIMES, smooth01 } from './cityFinale';
import { EMBLEM_WORLD, coinFormWorld, skylineWorld, type CameraShot, type EmblemInstance, type Vec3 } from './finale3d';
import type { SkylinePiece } from './citySkylineGeometry';

/**
 * `zoom` > 1 narrows the lens about the screen's centre; `lift` moves the picture up by that share of
 * the screen's height (the camera aims lower).
 */
export interface FramingAdjust {
  zoom: number;
  lift: number;
}

export const FRAMING = {
  none: { zoom: 1, lift: 0 },
  /**
   * The flight along the city until its sign goes up, upright: the city stood in the bottom third under an empty sky
   * (owner 2026-12-29: "it needs to be more full frame"). Its buildings fill the middle, the fireworks the sky over them.
   */
  heroUpright: { zoom: 1.7, lift: 0.18 },
  /** Before that, where no flight opens the show: the ship lights the city from over its roofs, and both are in the picture. */
  waveUpright: { zoom: 1.2, lift: 0.1 },
  /** ...closer still until the fireworks start (`SKY_OPENS`): there is nothing in the sky before them. */
  quietUpright: { zoom: 2.2, lift: 0.3 },
  /** The sign and the coin, upright: across most of the width, a little above the middle. */
  signUpright: { zoom: 1.4, lift: 0.17 },
  /** The prize the coin lands on, upright: it is wide already, so only higher. */
  prizeUpright: { zoom: 1.04, lift: 0.17 },
  /**
   * The climb (the mountain rises from `molarEnd`): upright, a little tighter and the picture lifted so the
   * summit sits about a quarter of the way down instead of 42%. Tighter than this and the lowest ledges'
   * medals are cut by the sides of the screen.
   */
  climbUpright: { zoom: 1.12, lift: 0.2 },
  /** The ring of teeth (from `portalOpen`): upright it spans about 85% of the width, about 40% down. */
  ringUpright: { zoom: 1.45, lift: -0.08 },
  /** The ring on a phone held sideways (wider than 1.9:1): it filled about a fifth of the width. */
  ringWide: { zoom: 1.7, lift: 0 },
  /** The ring on other sideways screens (a tablet, a computer). */
  ringSideways: { zoom: 1.45, lift: 0 },
  /** The grand ending's visit to each city, upright: the city larger and higher, under the finished tooth. */
  creditsUpright: { zoom: 1.7, lift: 0.1 },
  /**
   * A phone held sideways during the emblem and the prize (14-19.5 s): the city stood half under the
   * bottom edge, so the picture moves up by about two world units.
   */
  prizeWide: { zoom: 1, lift: 0.1 },
} as const satisfies Record<string, FramingAdjust>;

/** How long each change of framing takes with motion (seconds); under Reduce Motion it cuts. */
export const FRAMING_EASE = 0.8;
/** With motion the climb's framing starts this long before the mountain rises. */
const CLIMB_LEAD = 0.4;

/** The ship has lit the city and leaves the picture between these show times. */
export const SHIP_LEAVES = [5.2, 6.6] as const;
/** The first fireworks burst between these show times. */
export const SKY_OPENS = [8, 9.2] as const;
/** The coin is seen whole before the prize comes in under it. */
export const PRIZE_LAG = 0.3;

/** That much of a framing. */
function share(of: Readonly<FramingAdjust>, k: number): FramingAdjust {
  return { zoom: 1 + (of.zoom - 1) * k, lift: of.lift * k };
}

/** Moves `out` towards `to` by `k`; a whole step lands exactly on `to`. */
function mixInto(out: FramingAdjust, to: FramingAdjust, k: number): void {
  if (k <= 0) return;
  if (k >= 1) {
    out.zoom = to.zoom;
    out.lift = to.lift;
    return;
  }
  out.zoom += (to.zoom - out.zoom) * k;
  out.lift += (to.lift - out.lift) * k;
}

/** The framing of a city's ending at show time `t` on a screen `aspect` (width / height) wide. */
export function cityFraming(t: number, aspect: number, reducedMotion: boolean, out: FramingAdjust = { zoom: 1, lift: 0 }): FramingAdjust {
  const T = FINALE_TIMES;
  const upright = aspect < 1;
  const wide = aspect > 1.9;
  // Each stage eases in over FRAMING_EASE seconds from the time it starts; under Reduce Motion it cuts
  // at that time instead, as the still shots do.
  const step = (at: number): number => (reducedMotion ? (t >= at ? 1 : 0) : smooth01((t - at) / FRAMING_EASE));
  const climbIn = step(T.molarEnd - (reducedMotion ? 0 : CLIMB_LEAD));
  const opens = reducedMotion ? (t >= SKY_OPENS[0] ? 1 : 0) : smooth01((t - SKY_OPENS[0]) / (SKY_OPENS[1] - SKY_OPENS[0]));
  const tall = tallness(aspect);
  out.zoom = FRAMING.none.zoom;
  out.lift = FRAMING.none.lift;
  if (tall > 0) {
    mixInto(out, share(FRAMING.waveUpright, tall), 1);
    // (under Reduce Motion there is no ship)
    mixInto(out, share(FRAMING.quietUpright, tall), reducedMotion ? 1 : smooth01((t - SHIP_LEAVES[0]) / (SHIP_LEAVES[1] - SHIP_LEAVES[0])));
    mixInto(out, share(FRAMING.heroUpright, tall), opens);
  }
  // the prize framing: from the emblem rocket's climb to the molar (with motion it hands over to the climb)
  if (wide) mixInto(out, FRAMING.prizeWide, step(T.showEnd) * (1 - climbIn));
  if (tall > 0) {
    mixInto(out, share(FRAMING.signUpright, tall), step(T.showEnd));
    mixInto(out, share(FRAMING.prizeUpright, tall), step(T.meet + PRIZE_LAG));
  }
  // the climb: as the mountain rises
  mixInto(out, upright ? FRAMING.climbUpright : FRAMING.none, climbIn);
  // the ring: as the camera lifts off the mountain to the portal
  mixInto(out, upright ? FRAMING.ringUpright : wide ? FRAMING.ringWide : FRAMING.ringSideways, step(T.portalOpen));
  return out;
}

/** The grand ending's framing at its time `t`: tighter while it visits each city on an upright screen. */
export function endingFraming(t: number, aspect: number): FramingAdjust {
  const E = ENDING_TIMES;
  return t >= E.creditsStart && t < E.finaleStart ? share(FRAMING.creditsUpright, tallness(aspect)) : FRAMING.none;
}

/** Over those cities on an upright screen: the tooth this much larger and higher, and the city's name higher (stage units). */
export const CREDITS_UPRIGHT = { molarGrow: 0.5, molarUp: 0.5, nameUp: 0.26 } as const;

// ------------------------------------------------------------------ the lens

/** The widest the lens opens on a tall screen (degrees up and down). */
export const MAX_VFOV = 76;

/** Where the camera stands, what it looks at, and its vertical angle (degrees). */
export interface FinaleLens {
  pos: Vec3;
  target: Vec3;
  fov: number;
}

/**
 * A shot of the shared camera path on a screen of `w` x `h`, with the framing applied. Same as
 * FinaleLens in the Apple app's CityFinaleScene.swift; everything on screen (the 3D scene, its sparks,
 * the window onto the next city, where a finger lands) goes through this one lens.
 */
export function finaleLens(
  shot: Readonly<CameraShot>,
  w: number,
  h: number,
  framing: Readonly<FramingAdjust> = FRAMING.none,
  out: FinaleLens = { pos: [0, 0, 0], target: [0, 0, 0], fov: 0 }
): FinaleLens {
  const rad = Math.PI / 360;
  const aspect = w / Math.max(1, h);
  // Keep the 16:9 horizontal framing on tall screens by opening the vertical angle. There, keep only the
  // middle of the 16:9 width in shot (42% on a phone held upright), so the city and the stage fill the
  // height instead of leaving empty sky and water.
  const coverage = aspect >= 1 ? 1 : Math.min(1, Math.max(0.42, 0.42 + (0.58 * (aspect - 0.45)) / 0.55));
  const hTan = Math.tan(shot.fov * rad) * (16 / 9) * coverage;
  const wanted = aspect < 16 / 9 ? Math.max(shot.fov, Math.atan(Math.min(2.4, hTan / aspect)) / rad) : shot.fov;
  const opened = Math.min(MAX_VFOV, wanted);
  const openedTan = Math.tan(opened * rad);
  // past the widest angle, step back along the view instead, keeping the same width in shot
  const back = Math.tan(wanted * rad) / openedTan;
  for (let i = 0; i < 3; i++) {
    out.pos[i] = shot.target[i] + (shot.pos[i] - shot.target[i]) * back;
    out.target[i] = shot.target[i];
  }
  const tanHalf = openedTan / Math.max(0.2, framing.zoom);
  out.fov = framing.zoom === 1 ? opened : Math.atan(tanHalf) / rad;
  // On a tall screen the opened angle shows mostly empty water; aim a little higher so the sky (where the
  // fireworks are) takes the space instead.
  if (aspect < 1) {
    const dist = Math.hypot(out.target[0] - out.pos[0], out.target[1] - out.pos[1], out.target[2] - out.pos[2]);
    out.target[1] += dist * Math.tan((opened - shot.fov) * 0.4 * rad);
  }
  if (framing.lift !== 0) {
    // move the picture up by `lift` of the screen's height: aim that much lower, square to the view, at
    // the target's distance
    const fx = out.target[0] - out.pos[0];
    const fy = out.target[1] - out.pos[1];
    const fz = out.target[2] - out.pos[2];
    const dist = Math.hypot(fx, fy, fz) || 1;
    const flat = Math.hypot(fx, fz) || 1;
    const drop = dist * 2 * tanHalf * framing.lift;
    // the camera's own up: (right) x (forward), with right level
    out.target[0] += ((fx * fy) / (flat * dist)) * drop;
    out.target[1] -= (flat / dist) * drop;
    out.target[2] += ((fz * fy) / (flat * dist)) * drop;
  }
  return out;
}

// ------------------------------------------------------------------ the show on a tall screen

/** How tall the screen is, 0 (square or wider) to 1 (a phone held upright, 0.45:1 or taller). */
export function tallness(aspect: number): number {
  return Math.min(1, Math.max(0, (1 - aspect) / 0.55));
}

// ------------------------------------------------------------------ the city's hero shot

/**
 * From the shared path a whole skyline is a thin strip under an empty sky, most of all on a phone held upright. So
 * until the sign goes up the camera flies close along the city instead: beside the ship as it lights the buildings,
 * then slowly back past them all, lit, with the fireworks over them, and on to the middle for the sign (owner
 * 2026-12-18: "give them their hero moment", "a full view of the buildings", on every platform). It circles the point
 * the skyline bends round, so each building is seen straight on and whatever burns behind the city stays in the picture.
 *
 * Each key: show time; where along the skyline it looks (0..64); the lens, as in the shared path; then how far in front
 * of the city the camera stands, its height and the height it looks at, on a phone held upright and on a wide screen.
 */
export const HERO_KEYS: readonly (readonly number[])[] = [
  [0.0, 42, 46, 27, 5, 6.6, 30, 5, 6],
  [1.2, 20, 46, 22, 3, 5.6, 24, 3.4, 5.2],
  [2.5, 2.5, 45, 18, 2.2, 5, 18.5, 2.2, 4.6],
  [4.75, 30.5, 45, 17, 2.2, 4.6, 18, 2.2, 4.6],
  [7.0, 53, 45, 18, 2.3, 5.5, 22, 2.4, 5.1],
  [7.7, 51.5, 45, 17.5, 2.2, 5.7, 20.5, 2.2, 5],
  [12.0, 13, 45, 17.5, 2.2, 5.7, 20, 2.2, 5],
  [14.0, 32, 50, 32, 10, 15, 32, 10, 15],
];
/** The hero shot hands over to the shared path between these times. */
export const HERO_OUT = [13.7, 14] as const;
/** Under Reduce Motion the camera holds still and cuts along the city instead: [from, where it looks]. */
export const HERO_STILLS: readonly (readonly [number, number])[] = [
  [0, 32],
  [8, 12],
  [9.9, 32],
  [11.8, 52],
];
/** ...standing as the keys have it at this time. */
export const HERO_STILL_AT = 10;

/** Column `c` of the hero shot's keys at show time `t`: a smooth curve through them (as the shared camera's). */
function heroKey(t: number, c: number): number {
  const keys = HERO_KEYS;
  const last = keys.length - 1;
  if (t <= keys[0][0]) return keys[0][c];
  if (t >= keys[last][0]) return keys[last][c];
  let i = 0;
  while (i < last - 1 && t >= keys[i + 1][0]) i++;
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const dt = k2[0] - k1[0];
  const s = (t - k1[0]) / dt;
  const m1 = i === 0 ? 0 : ((k2[c] - keys[i - 1][c]) / (k2[0] - keys[i - 1][0])) * dt;
  const m2 = i + 1 === last ? 0 : ((keys[i + 2][c] - k1[c]) / (keys[i + 2][0] - k1[0])) * dt;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * k1[c] + (s3 - 2 * s2 + s) * m1 + (3 * s2 - 2 * s3) * k2[c] + (s3 - s2) * m2;
}

/** Where along the skyline (0..64) the hero shot looks at show time `t`. */
export function heroLooksAt(t: number, reducedMotion: boolean): number {
  if (!reducedMotion) return heroKey(t, 1);
  let x = HERO_STILLS[0][1];
  for (const [at, to] of HERO_STILLS) if (t >= at) x = to;
  return x;
}

/** How much of the hero shot there is: all of it until the sign. */
export function heroShare(t: number, reducedMotion: boolean): number {
  if (reducedMotion) return t >= FINALE_TIMES.showEnd ? 0 : 1;
  return 1 - smooth01((t - HERO_OUT[0]) / (HERO_OUT[1] - HERO_OUT[0]));
}

/** The shared path's `shot` moved to the hero shot, by its share, in place. */
export function heroShot(shot: CameraShot, t: number, aspect: number, reducedMotion: boolean): CameraShot {
  const k = heroShare(t, reducedMotion);
  if (k <= 0) return shot;
  const tall = tallness(aspect);
  const at = reducedMotion ? HERO_STILL_AT : t;
  const key = (c: number): number => heroKey(at, c + 3) + (heroKey(at, c) - heroKey(at, c + 3)) * tall;
  const x = heroLooksAt(t, reducedMotion);
  const pos = skylineWorld(x, key(4), 0, -key(3));
  const target = skylineWorld(x, key(5), 0);
  for (let i = 0; i < 3; i++) {
    shot.pos[i] += (pos[i] - shot.pos[i]) * k;
    shot.target[i] += (target[i] - shot.target[i]) * k;
  }
  shot.fov += (heroKey(at, 2) - shot.fov) * k;
  return shot;
}

/**
 * The show in the hero shot's sky, on a wide screen and on a phone held upright. The shared bursts were 3-4 units
 * across and hugged the roofs; these burn `back` units behind the city, so they pass slowly as the camera flies by.
 */
export const HERO_SKY = {
  back: 26,
  /** A burst's height: this plus its own in the shared show. */
  rise: [6, 6.5],
  /** How far to the side of where the camera looks a burst at the skyline's end goes off (drawing units). */
  spread: [24, 5.5],
  /** How much larger bursts are drawn, shells that bloom into the emblem again, and how much thicker the sparks. */
  burst: [2, 1.8],
  shape: [1.5, 1.3],
  spark: [1.5, 2.1],
} as const;

/** One of those pairs of numbers on a screen of this `tall`ness. */
export function heroSky(of: 'rise' | 'spread' | 'burst' | 'shape' | 'spark', tall: number): number {
  const [wide, upright] = HERO_SKY[of];
  return wide + (upright - wide) * tall;
}

/** Where along the skyline something over `x` is in the hero shot's sky at show time `at`. */
export function heroSkyX(x: number, at: number, tall: number, reducedMotion: boolean, emblemTime?: number): number {
  const launch = heroLooksAt(at, reducedMotion) + ((x - 32) / 32) * heroSky('spread', tall);
  if (emblemTime === undefined || tall <= 0) return launch;
  // A HYDRA-II emblem lasts across the pan (or a cut under Reduce Motion). Ease its drift
  // near a phone's edges and follow the handoff to the centered shot. Preserve the rocket's aim.
  const t = Math.max(at, emblemTime);
  const center = 32 + (heroLooksAt(t, reducedMotion) - 32) * heroShare(t, reducedMotion);
  const offset = launch - center;
  return launch + (4.2 * Math.tanh(offset / 4.2) - offset) * smooth01(tall);
}

/** The place in the hero shot's sky of something over the city at `x`, `y` (drawing units) at show time `at`. */
export function heroSkyAt(x: number, y: number, at: number, tall: number, reducedMotion: boolean, emblemTime?: number): Vec3 {
  return skylineWorld(heroSkyX(x, at, tall, reducedMotion, emblemTime), y + heroSky('rise', tall), 0, HERO_SKY.back);
}

/**
 * The height of a rocket at `y` on its shared climb from `ground` to a burst at `burstY`, moved to climb to
 * `toY` instead: the same share of the way up from where it starts.
 */
export function rocketTo(y: number, ground: number, burstY: number, toY: number): number {
  const rise = burstY - ground;
  const share = rise > 0.01 ? (y - ground) / rise : 1;
  return ground + (toY - ground) * share;
}

/** The city's sign is drawn this much larger than the shared one (55-60% of the width upright)... */
export const SIGN_BOOST = 1.8;
/** ...the prize coin this much... */
export const COIN_BOOST = 1.6;
/** ...and on a tall screen the mountain's ledges and their coins up to this much. */
export function ledgeBoost(aspect: number): number {
  return 1 + 0.5 * tallness(aspect);
}

/** Whether city `index`'s ending has an aurora in its sky: Toronto (0) and Orbit Aurora (4). */
export function hasAurora(index: number): boolean {
  return index === 0 || index === 4;
}

/**
 * How strong that aurora is at show time `t`: over the show, fainter from the sign on, and rising again
 * behind the summit for the climb.
 */
export function cityAurora(index: number, t: number, reducedMotion: boolean): number {
  if (!hasAurora(index)) return 0;
  const T = FINALE_TIMES;
  const show = smooth01((t - T.waveEnd) / 1.2) * (t < T.showEnd ? 1.3 : 0.7);
  const climb = 0.45 * smooth01((t - T.molarEnd) / 1);
  return (show + climb) * (reducedMotion ? 0.6 : 1);
}

// ------------------------------------------------------------------ the city's sign

/**
 * The sign at the emblem burst: the city's emblem alone, large and facing the camera (a slow sway), then
 * folding into the coin as the shared fractal does (that fractal of copies read as a blocky column on a
 * phone). Under Reduce Motion it is still and at full size, and only fades in and out: draw `alpha` as
 * opacity, never as size. Null when there is no sign.
 */
export function signEmblem(
  t: number,
  reducedMotion: boolean,
  boost: number,
  out: EmblemInstance = { x: 0, y: 0, z: 0, roll: 0, yaw: 0, scale: 0, alpha: 0, level: 0, glint: 0 }
): EmblemInstance | null {
  const T = FINALE_TIMES;
  const gatherDone = T.emblemEnd + 0.6 * (T.gatherEnd - T.emblemEnd);
  if (t < T.emblemBurst || t >= gatherDone) return null;
  const age = t - T.emblemBurst;
  const grow = reducedMotion ? smooth01((age - 0.1) / 0.4) : backOut(age / 0.45);
  if (grow <= 0) return null;
  let x = EMBLEM_WORLD.center[0];
  let y = EMBLEM_WORLD.center[1];
  let z = EMBLEM_WORLD.center[2];
  let scale = EMBLEM_WORLD.unit * boost * (reducedMotion ? 1 : grow);
  let alpha = reducedMotion ? grow : 1;
  if (t >= T.emblemEnd) {
    const g = (t - T.emblemEnd) / (gatherDone - T.emblemEnd);
    if (reducedMotion) {
      alpha *= 1 - smooth01(g);
    } else {
      const e = g * g * g;
      const coin = coinFormWorld();
      x += (coin[0] - x) * e;
      y += (coin[1] - y) * e;
      z += (coin[2] - z) * e;
      scale *= 1 - e;
    }
  }
  out.x = x;
  out.y = y;
  out.z = z;
  out.roll = 0;
  out.yaw = reducedMotion ? 0 : 0.22 * Math.sin(age * 1.3);
  out.scale = scale;
  out.alpha = alpha;
  out.level = 0;
  out.glint = reducedMotion ? 0 : smooth01(age / 0.08) * Math.exp(-Math.max(0, age - 0.05) / 0.18);
  return out;
}

/** Overshoots a little and settles (finale3d.ts's pop). */
function backOut(x: number): number {
  const u = Math.min(1, Math.max(0, x)) - 1;
  return 1 + 2.7 * u * u * u + 1.7 * u * u;
}

// ------------------------------------------------------------------ the shells that bloom into the emblem

/** Every third shell blooms into the city's emblem (the others stay as the shared show's lower fill). */
export function isShapedBurst(index: number): boolean {
  return index % 3 === 2;
}

/** Seconds from a shaped shell's bloom to its last spark fading. */
export const SHAPED_BURST_LIFE = 2.4;

/** A shaped shell climbs and blooms this share of a burst's way out from the middle, so it stays on screen. */
export const SHAPED_BURST_DRAW_IN = 0.5;

/** Where along the city a shell of the hero shot's sky climbs and blooms: for drawing it, and for its light on the city. */
export function heroBurstX(x: number, shaped: boolean): number {
  return shaped ? 32 + (x - 32) * SHAPED_BURST_DRAW_IN : x;
}

/** A shaped shell at one moment: how far its sparks have flown (and their tails), how far they droop. */
export interface ShapedBurstState {
  fade: number;
  fly: number;
  lag: number;
  droop: number;
  /** How bright the flash is at its middle as it opens. */
  core: number;
}

/**
 * Its sparks fly out to points along the emblem's outline, hold the shape, droop, then fade. `still`
 * (Reduce Motion): the shape fades in fully formed and out again. False when there is nothing to draw.
 */
export function shapedBurst(age: number, still: boolean, out: ShapedBurstState): boolean {
  if (age < 0 || age >= SHAPED_BURST_LIFE) return false;
  if (still) {
    out.fade = Math.sin((Math.PI * age) / SHAPED_BURST_LIFE);
    out.fly = out.lag = 1;
    out.droop = out.core = 0;
    return true;
  }
  out.fade = 1 - smooth01((age - 1.3) / 1);
  out.fly = 1 - Math.pow(1 - Math.min(1, age / 0.42), 3);
  out.lag = 1 - Math.pow(1 - Math.min(1, Math.max(0, age - 0.07) / 0.42), 3);
  out.droop = 0.3 * Math.pow(Math.max(0, age - 0.5), 2);
  out.core = age < 0.28 ? 0.5 * smooth01(age / 0.025) * Math.exp(-age / 0.08) : 0;
  return true;
}

/** Edges used by only one triangle of a shape: its outline, as [x1, y1, x2, y2]. */
export function boundaryEdges(tris: readonly number[]): [number, number, number, number][] {
  const key = (x: number, y: number): string => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
  const count = new Map<string, { n: number; e: [number, number, number, number] }>();
  for (let i = 0; i + 5 < tris.length; i += 6) {
    const v = [
      [tris[i], tris[i + 1]],
      [tris[i + 2], tris[i + 3]],
      [tris[i + 4], tris[i + 5]],
    ];
    for (let k = 0; k < 3; k++) {
      const a = v[k];
      const b = v[(k + 1) % 3];
      const ka = key(a[0], a[1]);
      const kb = key(b[0], b[1]);
      if (ka === kb) continue;
      const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const hit = count.get(id);
      if (hit) hit.n++;
      else count.set(id, { n: 1, e: [a[0], a[1], b[0], b[1]] });
    }
  }
  const out: [number, number, number, number][] = [];
  for (const { n, e } of count.values()) if (n === 1) out.push(e);
  return out;
}

/**
 * A city's emblem as about `count` evenly spaced points along its outline (x, y pairs), scaled to fit
 * -1..1. Worked out once, while the scene is built.
 */
export function emblemOutline(emblem: readonly SkylinePiece[], count = 90): Float32Array {
  // the outline of all the pieces together: seams between pieces cancel out
  const edges = boundaryEdges(emblem.flatMap((p) => p.tris));
  let total = 0;
  for (const [x1, y1, x2, y2] of edges) total += Math.hypot(x2 - x1, y2 - y1);
  if (total <= 0) return new Float32Array(0);
  const points: number[] = [];
  const gap = total / count;
  let carry = gap / 2;
  let reach = 1e-6;
  for (const [x1, y1, x2, y2] of edges) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    let d = carry;
    for (; d < len; d += gap) {
      const x = x1 + ((x2 - x1) * d) / len;
      const y = y1 + ((y2 - y1) * d) / len;
      points.push(x, y);
      reach = Math.max(reach, Math.abs(x), Math.abs(y));
    }
    carry = d - len;
  }
  return Float32Array.from(points, (v) => v / reach);
}
