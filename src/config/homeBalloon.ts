/**
 * A small surprise on the Home screen: now and then a tooth drifts past the Earth in a hot-air balloon, and around
 * the holidays it wears a red hat. For show only: no words, no sound, nothing to tap, nothing saved.
 * The same numbers as native-apple's `HomeBalloon.swift` (compared by tests/homeBalloon.test.ts).
 */
export const HOME_BALLOON = {
  /** Seconds after Home opens until the first one sets off, from one to the next, and how long one takes to pass. */
  firstSec: 6,
  everySec: 60,
  crossSec: 26,
  /** The balloon's two colours. */
  colors: [0xf0675c, 0xffd9a0],
  /** From the bottom of the basket to the top of the balloon, in Earth radii. */
  height: 0.62,
  /** The way past the Earth, in Earth radii from its middle: to the right, up, and towards the player. */
  from: [2.1, -0.28, 1.15],
  to: [-2.1, 0.3, 1.15],
  /** How far it rises and sinks on the way (Earth radii), how far it leans (radians), and the seconds of one such sway. */
  bob: 0.035,
  sway: 0.06,
  swaySec: 7,
  /** Where on its way (0 to 1) it stands still under Reduce Motion: beside the Earth, not over it. */
  stillAt: 0.16,
} as const;

/** How far along its way the balloon is, 0 to 1, or -1 while none is out. `sec`: since Home opened. */
export function homeBalloonAt(sec: number, reducedMotion: boolean): number {
  if (reducedMotion) return HOME_BALLOON.stillAt;
  if (sec < HOME_BALLOON.firstSec) return -1;
  const since = (sec - HOME_BALLOON.firstSec) % HOME_BALLOON.everySec;
  return since < HOME_BALLOON.crossSec ? since / HOME_BALLOON.crossSec : -1;
}

/** Whether the tooth wears its red hat: 1 December to 6 January. `month` 1 to 12. */
export function homeBalloonHat(month: number, day: number): boolean {
  return month === 12 || (month === 1 && day <= 6);
}
