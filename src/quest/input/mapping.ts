// How the Quest's sticks and keys steer HYDRA-1 (docs/quest-plan.md §3.4). Pure, so vitest can check
// it. All positions are in cartridge units (three.js world: x east, z south, y up); the rig carries the
// player, so a head position read through the rig is already in this frame.
//
// "Forward" is the horizontal bearing from the head to the board's centre, latched when the stick
// leaves its dead zone and held until it comes back, so glancing aside while driving never steers.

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
export function mapStick(stick: { x: number; y: number }, forward: Vec2): Move {
  // The right of a facing (fx, fz) in x-east, z-south: facing north (0, -1), right is east (1, 0).
  const rx = -forward.z;
  const rz = forward.x;
  const up = -stick.y;
  return { moveX: rx * stick.x + forward.x * up, moveZ: rz * stick.x + forward.z * up };
}

/** The shared radial dead zone of the web game's sticks (GamepadInput applyStickDeadzone, 0.18). */
export function deadZoned(x: number, y: number): { x: number; y: number } {
  return applyStickDeadzone(x, y);
}

/** Latches the forward bearing while the stick is pushed (see the top of this file). */
export class StickSteer {
  private forward: Vec2 | null = null;
  /** The last bearing used, for a head straight over the board's centre. */
  private last: Vec2 = { ...NORTH };

  /** The latched forward, or null while the stick rests. */
  get latched(): Readonly<Vec2> | null {
    return this.forward;
  }

  /**
   * `stick`: after the dead zone. `head` and `centre`: cartridge units; `head` may be null when the
   * headset gives no pose this frame (the last bearing is used then).
   */
  update(stick: { x: number; y: number }, head: Vec3 | null, centre: Vec3): Move {
    if (stick.x === 0 && stick.y === 0) {
      this.forward = null;
      return { moveX: 0, moveZ: 0 };
    }
    if (!this.forward) {
      this.forward = (head && horizontalBearing(head, centre)) ?? { ...this.last };
      this.last = { ...this.forward };
    }
    return mapStick(stick, this.forward);
  }

  /** Lets go: the next push latches a fresh bearing. */
  release(): void {
    this.forward = null;
  }
}
