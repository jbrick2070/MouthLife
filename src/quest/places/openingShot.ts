// The opening's first seconds, from one clock: in the dark the star lights up, its light runs out over the sky,
// atoms leave its disc, and the crystal grows as they reach it. Plain numbers, so it is tested without a headset.
// Every rise here takes the better part of a second: nothing may ever read as a flash.

import { ALL_LIT } from '../stage/cabSky';

/** Seconds on the shot's clock. */
export const SHOT = {
  /** The dark it always starts with: a headset fades in over its first moments, and the star must not light up behind that. */
  holdSec: 0.4,
  /** How long the opening waits, still dark, for a sky that is loading. */
  waitSec: 1.5,
  darkSec: 0.3,
  /** The first atom leaves the star once it is well alight. */
  atomsSec: 0.9,
  /** All of the sky is lit and the crystal is full size. */
  endSec: 4.7,
} as const;

export interface OpeningLook {
  /** How far the star's light has come over the sky (cabSky.ts, `setFront`). */
  front: number;
  /** How much of it falls on the crystal and the player's gloves, 0 to 1. */
  crystalLight: number;
  /** The crystal's size, 1 when it is whole. */
  crystalSize: number;
  /** The story card's strength, 0 to 1: the words come after the light. */
  card: number;
  /** True once atoms may leave the star. */
  atoms: boolean;
}

const rise = (sec: number, from: number, to: number): number => {
  const u = Math.max(0, Math.min(1, (sec - from) / (to - from)));
  return u * u * (3 - 2 * u);
};

export function openingLook(sec: number, out: OpeningLook): OpeningLook {
  const s = Math.max(0, sec - SHOT.darkSec);
  out.front = sec >= SHOT.endSec ? ALL_LIT : (0.75 * s * s) / (s + 0.5);
  out.crystalLight = rise(sec, 0.35, 1.7);
  out.crystalSize = 0.55 + 0.45 * rise(sec, 1.2, SHOT.endSec);
  out.card = rise(sec, 0.6, 1.4);
  out.atoms = sec >= SHOT.atomsSec;
  return out;
}

export class OpeningShot {
  readonly look: OpeningLook = { front: 0, crystalLight: 0, crystalSize: 1, card: 0, atoms: false };
  private waited = 0;
  private running = false;
  private at = 0;

  /** Seconds since the star began to light up. */
  get sec(): number {
    return this.at;
  }
  /** False while it still waits in the dark, with Reduce Motion only for its sky. */
  get started(): boolean {
    return this.running;
  }

  begin(): void {
    this.waited = 0;
    this.running = false;
    this.at = 0;
    openingLook(0, this.look);
  }

  /** Once a frame. `skyReady`: the sky has loaded, never will, or is not shown. Reduce Motion goes straight to the end. */
  step(dt: number, skyReady: boolean, reducedMotion: boolean): OpeningLook {
    const step = Math.max(0, Math.min(0.05, dt));
    if (reducedMotion) {
      this.waited += step;
      this.running ||= skyReady || this.waited >= SHOT.waitSec;
      this.at = SHOT.endSec;
    } else if (this.running) {
      this.at = Math.min(SHOT.endSec, this.at + step);
    } else {
      this.waited += step;
      this.running = this.waited >= (skyReady ? SHOT.holdSec : SHOT.waitSec) - 1e-9;
    }
    return openingLook(this.at, this.look);
  }
}
