// How the Quest's sticks and keys steer HYDRA-1 (docs/quest-plan.md §3.4). Pure, so vitest can check
// it. All positions are in cartridge units (three.js world: x east, z south, y up); the rig carries the
// player, so a head position read through the rig is already in this frame.
//
// "Forward" is the horizontal bearing from the head to the board's centre, latched when the stick
// leaves its dead zone and held until it comes back, so glancing aside while driving never steers.

import { ACID_POOL_SLOW_MULT, PROBE_MOVE_SPEED, PROBE_SWEEP_SPEED_THRESHOLD } from '../../config/gameConfig';
import { applyStickDeadzone } from '../../engine/GamepadInput';
import type { Vec3 } from '../rig';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Move {
  moveX: number;
  moveZ: number;
}

/** Facing north (−z): the flat game's view, and the fallback when no bearing can be had. */
export const NORTH: Readonly<Vec2> = { x: 0, z: -1 };

/** The unit horizontal direction from `from` to `to`, or null when they stand (almost) one above the other. */
export function horizontalBearing(from: Vec3, to: Vec3): Vec2 | null {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  if (!(len > 1e-6)) return null;
  return { x: dx / len, z: dz / len };
}

/**
 * A stick (x right, y down, as the gamepad reports it; already past its dead zone) turned into a
 * move along `forward`: pushing up drives along forward, pushing right drives to its right.
 */
export function mapStick(stick: { x: number; y: number }, forward: Vec2, out?: Move): Move {
  // The right of a facing (fx, fz) in x-east, z-south: facing north (0, -1), right is east (1, 0).
  const rx = -forward.z;
  const rz = forward.x;
  const up = -stick.y;
  const moveX = rx * stick.x + forward.x * up;
  const moveZ = rz * stick.x + forward.z * up;
  if (out) {
    out.moveX = moveX;
    out.moveZ = moveZ;
    return out;
  }
  return { moveX, moveZ };
}

/** The shared radial dead zone of the web game's sticks (GamepadInput applyStickDeadzone, 0.18). */
export function deadZoned(x: number, y: number, out?: { x: number; y: number }): { x: number; y: number } {
  if (x === 0 && y === 0) {
    if (out) {
      out.x = 0;
      out.y = 0;
      return out;
    }
    return { x: 0, y: 0 };
  }
  const res = applyStickDeadzone(x, y);
  if (out) {
    out.x = res.x;
    out.y = res.y;
    return out;
  }
  return res;
}

/** Latches the forward bearing while the stick is pushed (see the top of this file). */
export class StickSteer {
  private forward: Vec2 | null = null;
  private readonly forwardScratch: Vec2 = { x: NORTH.x, z: NORTH.z };
  private readonly moveScratch: Move = { moveX: 0, moveZ: 0 };
  /** The last bearing used, for a head straight over the board's centre. */
  private readonly last: Vec2 = { x: NORTH.x, z: NORTH.z };

  /** The latched forward, or null while the stick rests. */
  get latched(): Readonly<Vec2> | null {
    return this.forward;
  }

  /**
   * `stick`: after the dead zone. `head` and `centre`: cartridge units; `head` may be null when the
   * headset gives no pose this frame (the last bearing is used then).
   */
  update(stick: { x: number; y: number }, head: Vec3 | null, centre: Vec3, out?: Move): Move {
    const target = out ?? this.moveScratch;
    if (stick.x === 0 && stick.y === 0) {
      this.forward = null;
      target.moveX = 0;
      target.moveZ = 0;
      return target;
    }
    if (!this.forward) {
      let fx = this.last.x;
      let fz = this.last.z;
      if (head) {
        const dx = centre.x - head.x;
        const dz = centre.z - head.z;
        const len = Math.hypot(dx, dz);
        if (len > 1e-6) {
          fx = dx / len;
          fz = dz / len;
        }
      }
      this.forwardScratch.x = fx;
      this.forwardScratch.z = fz;
      this.forward = this.forwardScratch;
      this.last.x = fx;
      this.last.z = fz;
    }
    return mapStick(stick, this.forward, target);
  }

  /** Lets go: the next push latches a fresh bearing. */
  release(): void {
    this.forward = null;
  }
}

// ---- The cab (docs/quest-cockpit.md §2, §3) ----
//
// In the cab, forward is the cab's heading, which only the player turns (snap turns): the head can look
// anywhere and HYDRA-1 still drives along the cab. Sideways is slower than forward or back. Speeds are
// physical (metres a second at the cab's scale) and reach the sim as stick magnitude, capped at the
// sim's own top speed (PROBE_MOVE_SPEED units a second, the magnitude 1 the sim clamps to).
//
// Expected travel per second of held stick after the ramp (forward; sideways is max(60%, CAB_MIN_LATERAL_CMD)
// so sideways sweeps in acid stay >= PROBE_SWEEP_SPEED_THRESHOLD * 1.1 = 1.65 u/s at every tier and scale):
//
//   tier     m/s    0.8 m/unit            1.0 m/unit            1.25 m/unit
//   Gentle   3.5    4.38 u/s (3.5 m/s)    3.50 u/s (3.5 m/s)    2.80 u/s (3.5 m/s)
//   Cruise   4.5    5.63 u/s (4.5 m/s)    4.50 u/s (4.5 m/s)    3.60 u/s (4.5 m/s)
//   Full     9.2    9.20 u/s (7.36 m/s,   9.20 u/s (9.2 m/s)    7.36 u/s (9.2 m/s)
//                   saturated at the sim's top speed)

/** Sideways stick travel counts this much (forward and back count in full), subject to the acid sweep floor below. */
export const CAB_STRAFE = 0.6;

/**
 * Q3c.2 (owner decision): moving sideways in an acid pool must stay at least 10% above the sim's
 * moving-sweep threshold (PROBE_SWEEP_SPEED_THRESHOLD * 1.1 = 1.65 u/s) at every tier and scale,
 * derived directly from the imported sim constants.
 */
export const CAB_ACID_SWEEP_MARGIN = 1.1;
export const CAB_MIN_LATERAL_CMD =
  (PROBE_SWEEP_SPEED_THRESHOLD * CAB_ACID_SWEEP_MARGIN) / (PROBE_MOVE_SPEED * ACID_POOL_SLOW_MULT);

export type SpeedTier = 'gentle' | 'cruise' | 'full';

/** The tiers' speeds, metres a second at the cab's scale. */
export const CAB_SPEED_MPS: Readonly<Record<SpeedTier, number>> = { gentle: 3.5, cruise: 4.5, full: 9.2 };

/** Seconds from rest to full speed (the stick's magnitude ramps up linearly). */
export const CAB_RAMP_UP_SEC = 0.2;
/** Seconds from full speed to a stop once the stick is let go (no coasting beyond it). */
export const CAB_RAMP_DOWN_SEC = 0.1;

/** The stick magnitude that drives at `mps` metres a second, capped at the sim's top speed (1). */
export function driveMagnitude(mps: number, metresPerUnit: number): number {
  return Math.min(1, mps / (metresPerUnit * PROBE_MOVE_SPEED));
}

/**
 * The lateral command magnitude for a cab drive whose forward magnitude is `forwardK`: the greater of
 * `CAB_STRAFE * forwardK` and the acid-clearing floor `CAB_MIN_LATERAL_CMD`.
 */
export function cabLateralMagnitude(forwardK: number): number {
  return Math.max(CAB_STRAFE * forwardK, CAB_MIN_LATERAL_CMD);
}

/**
 * Q3c.2: cab stick (past its dead zone) turned into a sim move command before the drive ramp.
 * Forward uses `forwardK`; sideways uses `lateralK` (at least `CAB_MIN_LATERAL_CMD`), both scaled by
 * analog deflection so neutral stays exact zero and diagonals stay smooth.
 */
export function cabDrive(
  stick: { x: number; y: number },
  headingRad: number,
  forwardK: number,
  lateralK = cabLateralMagnitude(forwardK),
  out?: Move,
): Move {
  if (stick.x === 0 && stick.y === 0) {
    if (out) {
      out.moveX = 0;
      out.moveZ = 0;
      return out;
    }
    return { moveX: 0, moveZ: 0 };
  }
  const fx = Math.cos(headingRad);
  const fz = Math.sin(headingRad);
  const rx = -fz;
  const rz = fx;
  const sx = stick.x * lateralK;
  const up = -(stick.y * forwardK);
  const moveX = rx * sx + fx * up;
  const moveZ = rz * sx + fz * up;
  if (out) {
    out.moveX = moveX;
    out.moveZ = moveZ;
    return out;
  }
  return { moveX, moveZ };
}

/**
 * The start and stop ramp, advanced once per sim step: 0 at rest, 1 at speed. It rises over
 * CAB_RAMP_UP_SEC while the stick is pushed and falls over CAB_RAMP_DOWN_SEC once it is let go.
 */
export class DriveRamp {
  level = 0;

  step(pushed: boolean, dt: number): number {
    this.level = pushed ? Math.min(1, this.level + dt / CAB_RAMP_UP_SEC) : Math.max(0, this.level - dt / CAB_RAMP_DOWN_SEC);
    return this.level;
  }

  stop(): void {
    this.level = 0;
  }
}

/**
 * Q3c.3: fixed-step tight-space cap transition, separate from DriveRamp so Full eases smoothly down to
 * Cruise on entry (CAB_RAMP_DOWN_SEC = 0.1 s) and back up to Full on exit (CAB_RAMP_UP_SEC = 0.2 s)
 * while the stick and grip stay held. 0 = uncapped Full, 1 = capped at Cruise.
 */
export class SpeedCapRamp {
  level = 0;

  step(capped: boolean, dt: number): number {
    this.level = capped ? Math.min(1, this.level + dt / CAB_RAMP_DOWN_SEC) : Math.max(0, this.level - dt / CAB_RAMP_UP_SEC);
    return this.level;
  }

  set(capped: boolean): void {
    this.level = capped ? 1 : 0;
  }
}

/** A snap turn's stick: a flick past this fires immediately... */
export const SNAP_FLICK = 0.6;
/** ...and the stick must come back inside this to re-arm a fresh flick. */
export const SNAP_REARM = 0.25;
/** Holding the right stick past SNAP_FLICK repeats a snap turn at this cadence (seconds). */
export const SNAP_REPEAT_SEC = 0.4;
/** Horizontal stick deflection must exceed vertical deflection by this factor so diagonals don't accidentally turn. */
export const SNAP_AXIS_DOMINANCE = 1.5;

/**
 * Turns the right stick's (x, y) into snap turns: one immediately on flick, repeating smoothly while
 * held when frame `dt > 0` is provided, and rejecting diagonal pushes where `|x| < 1.5 * |y|`.
 */
export class SnapStick {
  private armed = true;
  private heldDir: -1 | 0 | 1 = 0;
  private repeatLeftSec = 0;

  /** −1 (left), 1 (right) or 0 for this frame's stick (x, y) and frame delta `dt` (seconds). */
  update(x: number, dt = 0, y = 0): -1 | 0 | 1 {
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    if (ax < SNAP_REARM) {
      this.armed = true;
      this.heldDir = 0;
      this.repeatLeftSec = 0;
      return 0;
    }
    const dominant = ax >= ay * SNAP_AXIS_DOMINANCE;
    if (!dominant || ax < SNAP_FLICK) {
      // Do not clear heldDir on brief diagonal jitter while held, so snap repeat stays smooth when straightened.
      if (!this.armed && ax < SNAP_FLICK) {
        this.heldDir = 0;
        this.repeatLeftSec = 0;
      }
      return 0;
    }
    const dir: -1 | 1 = x > 0 ? 1 : -1;
    if (this.armed || (this.heldDir !== 0 && dir !== this.heldDir)) {
      this.armed = false;
      this.heldDir = dir;
      this.repeatLeftSec = SNAP_REPEAT_SEC;
      return dir;
    }
    if (this.heldDir !== 0 && dt > 0) {
      this.repeatLeftSec -= dt;
      if (this.repeatLeftSec <= 1e-9) {
        this.repeatLeftSec = SNAP_REPEAT_SEC;
        return this.heldDir;
      }
    }
    return 0;
  }

  /** The stick must come back to the middle before it can snap again. */
  disarm(): void {
    this.armed = false;
    this.heldDir = 0;
    this.repeatLeftSec = 0;
  }

  get isArmed(): boolean {
    return this.armed;
  }
}

/**
 * Smooth-turn right stick reading in [-1, 1], dead-zoned and rejected when vertical deflection
 * dominates (`|x| < SNAP_AXIS_DOMINANCE * |y|`).
 */
export function smoothTurnInput(x: number, y = 0): number {
  const dz = deadZoned(x, y);
  const ax = Math.abs(dz.x);
  if (ax < 1e-6) return 0;
  if (ax < Math.abs(dz.y) * SNAP_AXIS_DOMINANCE) return 0;
  return Math.max(-1, Math.min(1, dz.x));
}
