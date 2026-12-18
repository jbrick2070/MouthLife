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
import { FINALE_TIMES, smooth01 } from './cityFinale';
import { EMBLEM_WORLD, coinFormWorld, type CameraShot, type EmblemInstance, type Vec3 } from './finale3d';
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
  out.zoom = FRAMING.none.zoom;
  out.lift = FRAMING.none.lift;
  // the prize framing: from the emblem rocket's climb to the molar (with motion it hands over to the climb)
  mixInto(out, wide ? FRAMING.prizeWide : FRAMING.none, step(T.showEnd) * (1 - climbIn));
  // the climb: as the mountain rises
  mixInto(out, upright ? FRAMING.climbUpright : FRAMING.none, climbIn);
  // the ring: as the camera lifts off the mountain to the portal
  mixInto(out, upright ? FRAMING.ringUpright : wide ? FRAMING.ringWide : FRAMING.ringSideways, step(T.portalOpen));
  return out;
}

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

/** How far up the bursts move on a phone held upright (world units). */
export const BURST_LIFT = 11;

/**
 * Where a firework bursts on a screen of this `tall`ness: upright the shared bursts were 3-4 units across
 * in a view about 66 tall and hugged the horizon, so they are drawn in towards the middle and lifted into
 * the empty sky...
 */
export function tallBurst(center: Readonly<Vec3>, tall: number, out: Vec3 = [0, 0, 0]): Vec3 {
  out[0] = center[0] * (1 - 0.4 * tall);
  out[1] = center[1] + BURST_LIFT * tall;
  out[2] = center[2];
  return out;
}

/** ...and drawn up to twice the size. */
export function tallBurstScale(tall: number): number {
  return 1 + tall;
}

/**
 * The height of a rocket at `y` on its shared climb from `ground` to a burst at `burstY`, moved to climb to
 * the tall screen's burst instead: the same share of the way up from where it starts.
 */
export function tallRocketY(y: number, ground: number, burstY: number, tall: number): number {
  const rise = burstY - ground;
  const share = rise > 0.01 ? (y - ground) / rise : 1;
  return ground + (burstY + BURST_LIFT * tall - ground) * share;
}

/** The city's sign is drawn this much larger than the shared one (55-60% of the width upright)... */
export function signBoost(aspect: number): number {
  return 1 + 0.8 * tallness(aspect);
}

/** ...the prize coin this much... */
export function coinBoost(aspect: number): number {
  return 1 + 0.6 * tallness(aspect);
}

/** ...and the mountain's ledges and their coins this much. */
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
