// Where the cab sits from frame to frame (docs/quest-cockpit.md §2): on HYDRA-1's interpolated position,
// except across a Floss Zip or a big knock-back, which the cab never slides through. Those blink: the
// view closes, the cab moves while it is closed, and the view opens again at the resolved position.
// The heading and head tracking are untouched (the blink is a head-locked fade; only the seat moves).
// Pure, so vitest can drive it with sim steps and render frames.
//
// - A zip: the view starts closing on the step the zip starts and stays closed until the zip lands;
//   the seat moves on the first frame after a fully closed frame has been shown, then the view opens.
// - A knock-back (a germ's bump, `mutans:bumped`): the cab slides with it unless it carries the seat
//   more than KNOCK_BLINK_M. What counts is how far the knock carried HYDRA-1 along the knock's own
//   direction (from the germ to HYDRA-1) beyond what the player's own drive asked for that way, summed
//   over the knock's PROBE_KNOCKBACK_SEC: a wall that stops HYDRA-1 or a Full drive alone adds nothing.
//   Past the threshold the seat holds where it is, the view closes, and the seat moves once the knock
//   is over. (With the sim's 8.5 units/s impulse a knock alone carries about 1.1 units, under 1.5 m at
//   all three cab scales, so in play today it slides.)

import { PROBE_KNOCKBACK_SEC, PROBE_MOVE_SPEED } from '../../config/gameConfig';
import { CAB_METRES_PER_UNIT } from '../rig';

export interface XZ {
  x: number;
  z: number;
}

/** A knock-back that carries the seat further than this (metres) blinks instead of sliding. */
export const KNOCK_BLINK_M = 1.5;
/** How long the view takes to close and to open for a blink, seconds. */
export const BLINK_CLOSE_SEC = 0.09;
export const BLINK_OPEN_SEC = 0.15;

export type BlinkPhase = 'open' | 'closing' | 'closed' | 'opening';
export type BlinkReason = 'zip' | 'knock';

/** One sim step as the cab sees it. */
export interface CabStep {
  /** HYDRA-1 before and after the step (the sim's own pose, cartridge units). */
  before: XZ;
  after: XZ;
  /** The step's move command (the sim clamps it to length 1). */
  commanded: XZ;
  /** A zip is live after the step. */
  zipping: boolean;
  /** Where the germ was that bumped HYDRA-1 this step (`mutans:bumped`), or null. */
  bumpedBy: XZ | null;
  dt: number;
}

export interface CabArrival {
  reason: BlinkReason;
  x: number;
  z: number;
}

export interface CabFrame {
  seat: XZ;
  /** How closed the view is for the blink (0 open, 1 closed). */
  level: number;
  /** The seat moved to a resolved position this frame (the view is closed). */
  arrived: CabArrival | null;
}

export class CabMotion {
  private seat: XZ | null = null;
  phase: BlinkPhase = 'open';
  level = 0;
  reason: BlinkReason | null = null;
  /** The blink's cause is over (the zip landed, the knock ended): the seat may move once closed. */
  private resolved = false;
  /** The last frame returned showed the view fully closed. */
  private closedShown = false;
  private wasZipping = false;
  private knock: { dir: XZ; leftSec: number; shift: number } | null = null;
  /** The last knock's counted displacement, metres (for the hook and tests). */
  lastKnockM = 0;

  constructor(private readonly metresPerUnit = CAB_METRES_PER_UNIT) {}

  /** Current seat position (world XZ), or null before enter()/place(). */
  get currentSeat(): XZ | null {
    return this.seat ? { ...this.seat } : null;
  }

  /** Seats the cab on HYDRA-1 (a city starts, or the player comes back from the table). Mid-zip, it waits closed. */
  enter(probe: XZ, zipping: boolean): void {
    this.seat = { x: probe.x, z: probe.z };
    this.knock = null;
    this.wasZipping = zipping;
    this.closedShown = false;
    if (zipping) {
      this.phase = 'closed';
      this.level = 1;
      this.reason = 'zip';
      this.resolved = false;
    } else {
      this.phase = 'open';
      this.level = 0;
      this.reason = null;
    }
  }

  /** Puts the seat on a point with nothing in flight (a test placing HYDRA-1). */
  place(probe: XZ): void {
    this.enter(probe, false);
  }

  /** Reads one sim step (call after WorldSession.step). */
  onStep(s: CabStep): void {
    if (s.zipping && !this.wasZipping) this.close('zip');
    if (!s.zipping && this.wasZipping && this.reason === 'zip') this.resolved = true;
    this.wasZipping = s.zipping;

    const k = this.knock;
    if (k) {
      const ax = s.after.x - s.before.x;
      const az = s.after.z - s.before.z;
      const along = ax * k.dir.x + az * k.dir.z;
      const asked = Math.max(0, (s.commanded.x * k.dir.x + s.commanded.z * k.dir.z) * clampLen(s.commanded) * PROBE_MOVE_SPEED * s.dt);
      k.shift += Math.max(0, along - asked);
      k.leftSec -= s.dt;
      this.lastKnockM = k.shift * this.metresPerUnit;
      if (this.lastKnockM > KNOCK_BLINK_M && this.phase === 'open') this.close('knock');
      if (k.leftSec <= 1e-9) {
        this.knock = null;
        if (this.reason === 'knock') this.resolved = true;
      }
    }
    if (s.bumpedBy) {
      const dx = s.after.x - s.bumpedBy.x;
      const dz = s.after.z - s.bumpedBy.z;
      const len = Math.hypot(dx, dz);
      // The impulse starts on the next step and lasts PROBE_KNOCKBACK_SEC of steps.
      if (len > 1e-6) this.knock = { dir: { x: dx / len, z: dz / len }, leftSec: PROBE_KNOCKBACK_SEC, shift: 0 };
    }
  }

  /** One render frame: `probe` is HYDRA-1's interpolated position. */
  frame(dt: number, probe: XZ): CabFrame {
    if (!this.seat) this.seat = { x: probe.x, z: probe.z };
    let arrived: CabArrival | null = null;
    switch (this.phase) {
      case 'closing':
        this.level = Math.min(1, this.level + dt / BLINK_CLOSE_SEC);
        if (this.level >= 1) this.phase = 'closed';
        break;
      case 'closed':
        // A fully closed frame has been drawn and the cause is over: move now, still closed.
        if (this.closedShown && this.resolved) {
          this.seat = { x: probe.x, z: probe.z };
          arrived = { reason: this.reason ?? 'zip', x: probe.x, z: probe.z };
          this.phase = 'opening';
          this.reason = null;
        }
        break;
      case 'opening':
        this.level = Math.max(0, this.level - dt / BLINK_OPEN_SEC);
        this.seat = { x: probe.x, z: probe.z };
        if (this.level <= 0) this.phase = 'open';
        break;
      default:
        this.seat = { x: probe.x, z: probe.z };
    }
    this.closedShown = this.level >= 1;
    return { seat: { ...this.seat }, level: this.level, arrived };
  }

  private close(reason: BlinkReason): void {
    this.reason = reason;
    this.resolved = false;
    if (this.phase === 'open' || this.phase === 'opening') this.phase = 'closing';
  }
}

function clampLen(v: XZ): number {
  // The sim normalises a move longer than 1; `asked` above multiplies the direction by the length it
  // keeps (so a unit direction times this is the commanded fraction of top speed).
  const len = Math.hypot(v.x, v.z);
  return len > 1 ? 1 / len : 1;
}
