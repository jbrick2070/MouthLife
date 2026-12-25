// The cab's comfort layer (docs/quest-cockpit.md §2): a vignette while moving (medium, tighter at
// Full), and the view fading when the player leans out of the seat. Pure numbers; CabShell draws them.

/** Leaning further than this from the calibrated eye (metres) starts to fade the view... */
export const LEAN_FADE_START_M = 0.4;
/** ...and by this far it is closed. */
export const LEAN_FADE_FULL_M = 0.55;

/** How closed the view is (0..1) for the head this far from the calibrated eye, metres. */
export function leanFade(distM: number): number {
  return Math.min(1, Math.max(0, (distM - LEAN_FADE_START_M) / (LEAN_FADE_FULL_M - LEAN_FADE_START_M)));
}

/** The vignette's clear half-angle (degrees from the view's centre) at medium and at its tightest. */
export const VIGNETTE_MEDIUM_DEG = 45;
export const VIGNETTE_TIGHT_DEG = 32;
/** The vignette eases toward its target with this time constant, seconds. */
export const VIGNETTE_TIME_CONSTANT_SEC = 0.2;

/**
 * The vignette's strength for a speed (metres a second): 0 at rest, 0.5 (medium) once moving at a
 * walking pace or more, rising to 1 (tight) from Cruise to Full.
 */
export function vignetteTarget(speedMps: number, cruiseMps: number, fullMps: number): number {
  if (speedMps <= 0.3) return 0;
  if (speedMps < 1.5) return (0.5 * (speedMps - 0.3)) / 1.2;
  if (speedMps <= cruiseMps || fullMps <= cruiseMps) return 0.5;
  return 0.5 + 0.5 * Math.min(1, (speedMps - cruiseMps) / (fullMps - cruiseMps));
}

/**
 * Comfort-edge target strength (0..1) shaped by the player's `vignette` setting (`off` | `normal` | `strong`).
 * `normal` matches `vignetteTarget` + smooth-turn edge verbatim; `off` disables the edge completely;
 * `strong` keeps 0 while parked and narrows the clear cone more aggressively while moving or turning.
 */
export function comfortVignetteTarget(
  pref: 'off' | 'normal' | 'strong',
  speedMps: number,
  cruiseMps: number,
  fullMps: number,
  smoothTurnRate = 0,
): number {
  if (pref === 'off') return 0;
  const base = Math.max(vignetteTarget(speedMps, cruiseMps, fullMps), smoothTurnRate * 0.42);
  if (pref === 'normal') return base;
  if (base <= 0) return 0;
  return Math.min(1, Math.max(base * 1.4, base + 0.32));
}

/** The ending's flight: below this share of its top speed the comfort edge stays open. */
export const FLIGHT_EDGE_FROM = 0.75;

/**
 * The comfort edge in the ending's flight (0..1). The cockpit's frame stands still round the player all the
 * way, so `normal` keeps the view open and closes only over the fastest quarter, as tight at the top speed
 * as it always was. `strong` is for players who asked for more: it closes from the start, as in driving.
 */
export function flightVignetteTarget(pref: 'off' | 'normal' | 'strong', speedMps: number, topMps: number): number {
  if (pref !== 'normal') return comfortVignetteTarget(pref, speedMps, topMps * 0.35, topMps);
  const from = topMps * FLIGHT_EDGE_FROM;
  const over = Math.min(1, Math.max(0, (speedMps - from) / (topMps - from)));
  return over * over;
}

/** The clear half-angle (degrees) for a strength: medium at 0.5, tight at 1; nothing drawn at 0. */
export function vignetteInnerDeg(strength: number): number {
  const s = Math.min(1, Math.max(0, strength));
  return s <= 0.5 ? VIGNETTE_MEDIUM_DEG + (1 - s / 0.5) * 15 : VIGNETTE_MEDIUM_DEG + ((s - 0.5) / 0.5) * (VIGNETTE_TIGHT_DEG - VIGNETTE_MEDIUM_DEG);
}

/**
 * The vignette overlay's smoothstep edges for a clear half-angle (degrees): the tangents of the inner edge
 * (capped at 80°) and the outer edge (18° further, capped at 88°). The inner is always the smaller.
 * Pass `out` on hot paths to avoid allocating a tuple per frame.
 */
export function vignetteTans(innerDeg: number, out: [number, number] = [0, 0]): [number, number] {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  out[0] = Math.tan(rad(Math.min(80, innerDeg)));
  out[1] = Math.tan(rad(Math.min(88, innerDeg + 18)));
  return out;
}

/** One frame of easing a value toward a target. */
export function ease(current: number, target: number, dt: number, timeConstantSec: number): number {
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / timeConstantSec));
}
