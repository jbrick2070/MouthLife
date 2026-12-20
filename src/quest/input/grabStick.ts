// Pure virtual drive-stick and scrub-lever hand-grab maths (Sprint D4 [H]).
// Zero three.js, zero DOM, zero per-frame heap allocations.
// All positions are in the cab's own frame (metres, origin at calibrated seat eye, forward -z),
// so leaning never shifts the grab origin or tilt centre.
// - Closing a controller grip or tracked-hand grab within `stickGrabCm` (10 cm) of the control's
//   grip point latches onto it and records the hand's grab origin.
// - Horizontal hand travel from the grab origin within `stickDeadZoneCm` (1 cm) gives 0 tilt;
//   travel at `stickFullTiltCm` (6 cm) gives full tilt (+x right, -z forward => tiltY = -1).
// - Letting go, losing tracking, opening a card, or recentering releases and centres the stick.
// - Emits one-frame haptic notch flags on grab, entering full tilt (with hysteresis), and release.

import type { CabCalibration, Vec3 } from '../rig';
import { TUNING } from '../tuning';
import { HAND_MEMORY_SEC } from './gestures';

export interface GrabState {
  held: boolean;
  /** Integrated horizontal stick offset from the grab point (metres); no original hand position is kept (Rule 6). */
  offsetX: number;
  offsetZ: number;
  /** Most recent hand horizontal coordinates used for delta integration; refreshed every frame and zeroed on release. */
  prevX: number;
  prevZ: number;
  prevAgeSec: number;
  wasFullTilt: boolean;
  prevClosed: boolean;
}

export interface GrabResult {
  held: boolean;
  /** Horizontal right tilt in [-1, 1] (matches xr-standard thumbstick axes[2]). */
  tiltX: number;
  /** Horizontal forward/back tilt in [-1, 1] (-1 = forward -z, matches thumbstick axes[3]). */
  tiltY: number;
  justGrabbed: boolean;
  justHitFullTilt: boolean;
  justReleased: boolean;
  /** True on any frame a haptic notch should fire (grab, full tilt, or release). */
  notch: boolean;
}

export function createGrabState(): GrabState {
  return {
    held: false,
    offsetX: 0,
    offsetZ: 0,
    prevX: 0,
    prevZ: 0,
    prevAgeSec: 0,
    wasFullTilt: false,
    prevClosed: false,
  };
}

export function createGrabResult(): GrabResult {
  return {
    held: false,
    tiltX: 0,
    tiltY: 0,
    justGrabbed: false,
    justHitFullTilt: false,
    justReleased: false,
    notch: false,
  };
}

function clearGrabHold(state: GrabState): void {
  state.held = false;
  state.offsetX = 0;
  state.offsetZ = 0;
  state.prevX = 0;
  state.prevZ = 0;
  state.prevAgeSec = 0;
  state.wasFullTilt = false;
}

/** Releases an active hold immediately (card open, recenter, tracking loss, session end). */
export function releaseGrab(state: GrabState, suppressUntilOpen = true): boolean {
  const wasHeld = state.held;
  clearGrabHold(state);
  state.prevClosed = suppressUntilOpen;
  return wasHeld;
}

/** Converts an XR reference-space point (metres) to cab-frame metres using the seat calibration. */
export function refPointToCab(refPos: Readonly<Vec3>, calib: Readonly<CabCalibration>, out: Vec3): Vec3 {
  const dx = refPos.x - calib.x;
  const dy = refPos.y - calib.y;
  const dz = refPos.z - calib.z;
  const c = Math.cos(calib.yaw);
  const s = Math.sin(calib.yaw);
  // Cab-local applies Ry(-calib.yaw): x' = cos(y)*dx - sin(y)*dz, z' = sin(y)*dx + cos(y)*dz.
  out.x = c * dx - s * dz;
  out.y = dy;
  out.z = s * dx + c * dz;
  return out;
}

/** Converts an XR reference-space direction vector to cab-frame direction using `calibYaw`. */
export function refDirToCab(refDir: Readonly<Vec3>, calibYaw: number, out: Vec3): Vec3 {
  const c = Math.cos(calibYaw);
  const s = Math.sin(calibYaw);
  out.x = c * refDir.x - s * refDir.z;
  out.y = refDir.y;
  out.z = s * refDir.x + c * refDir.z;
  return out;
}

/**
 * Advances one virtual stick/lever grab state in cab-frame metres.
 * Pass `out` in hot loops for zero allocations.
 */
export function stepGrab(
  state: GrabState,
  handPos: Readonly<Vec3> | null,
  gripClosed: boolean,
  stickPivot: Readonly<Vec3>,
  dt: number,
  out: GrabResult = createGrabResult(),
): GrabResult {
  out.justGrabbed = false;
  out.justHitFullTilt = false;
  out.justReleased = false;
  out.notch = false;

  if (
    !handPos ||
    !Number.isFinite(handPos.x) ||
    !Number.isFinite(handPos.y) ||
    !Number.isFinite(handPos.z)
  ) {
    if (state.held) {
      out.justReleased = true;
      out.notch = true;
    }
    clearGrabHold(state);
    state.prevClosed = false;
    out.held = false;
    out.tiltX = 0;
    out.tiltY = 0;
    return out;
  }

  if (!state.held) {
    if (gripClosed && !state.prevClosed) {
      const dist = Math.hypot(handPos.x - stickPivot.x, handPos.y - stickPivot.y, handPos.z - stickPivot.z);
      const grabM = TUNING.stickGrabCm.value * 0.01;
      if (dist <= grabM) {
        state.held = true;
        state.offsetX = 0;
        state.offsetZ = 0;
        state.prevX = handPos.x;
        state.prevZ = handPos.z;
        state.prevAgeSec = 0;
        state.wasFullTilt = false;
        out.justGrabbed = true;
        out.notch = true;
      }
    }
    state.prevClosed = gripClosed;
    out.held = state.held;
    out.tiltX = 0;
    out.tiltY = 0;
    return out;
  }

  // Currently held: releasing grip/grab or stale frame gap (> 1 s, Rule 6) centres and clears the stick.
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  if (!gripClosed || safeDt > HAND_MEMORY_SEC || state.prevAgeSec + safeDt > HAND_MEMORY_SEC) {
    clearGrabHold(state);
    state.prevClosed = gripClosed;
    out.held = false;
    out.tiltX = 0;
    out.tiltY = 0;
    out.justReleased = true;
    out.notch = true;
    return out;
  }

  state.prevClosed = true;
  out.held = true;

  state.offsetX += handPos.x - state.prevX;
  state.offsetZ += handPos.z - state.prevZ;
  state.prevX = handPos.x;
  state.prevZ = handPos.z;
  state.prevAgeSec = 0;

  const dx = state.offsetX;
  const dz = state.offsetZ;
  const mag = Math.hypot(dx, dz);
  const deadM = TUNING.stickDeadZoneCm.value * 0.01;
  const fullM = Math.max(deadM + 0.005, TUNING.stickFullTiltCm.value * 0.01);

  if (mag <= deadM + 1e-9) {
    out.tiltX = 0;
    out.tiltY = 0;
    state.wasFullTilt = false;
    return out;
  }

  const norm = Math.min(1, (mag - deadM) / (fullM - deadM));
  out.tiltX = (dx / mag) * norm;
  out.tiltY = (dz / mag) * norm;

  if (!state.wasFullTilt && norm >= 1 - 1e-6) {
    state.wasFullTilt = true;
    out.justHitFullTilt = true;
    out.notch = true;
  } else if (state.wasFullTilt && norm < TUNING.stickFullTiltRearm.value) {
    state.wasFullTilt = false;
  }
  return out;
}

// ---- D5: Stick roll twist (turns the cab) & tool-hand pinch (scrub / quick-pinch floss) ----

export interface StickTwistState {
  active: boolean;
  up0X: number;
  up0Y: number;
  up0Z: number;
  right0X: number;
  right0Y: number;
  right0Z: number;
}

export function createStickTwistState(): StickTwistState {
  return {
    active: false,
    up0X: 0,
    up0Y: 1,
    up0Z: 0,
    right0X: 1,
    right0Y: 0,
    right0Z: 0,
  };
}

export function resetStickTwistState(state: StickTwistState): void {
  state.active = false;
  state.up0X = 0;
  state.up0Y = 1;
  state.up0Z = 0;
  state.right0X = 1;
  state.right0Y = 0;
  state.right0Z = 0;
}

/**
 * Measures roll of the held stick hand relative to the orientation it had when grabbed (cab frame).
 * Returns -1 (turn left), 0 (within `stickTwistDeg`), or +1 (turn right) with zero allocations.
 */
export function stepStickTwist(
  state: StickTwistState,
  handFwd: Readonly<Vec3> | null,
  handUp: Readonly<Vec3> | null,
  held: boolean,
): number {
  if (!held || !handFwd || !handUp) {
    resetStickTwistState(state);
    return 0;
  }
  const uLen = Math.hypot(handUp.x, handUp.y, handUp.z);
  const fLen = Math.hypot(handFwd.x, handFwd.y, handFwd.z);
  if (uLen < 1e-5 || fLen < 1e-5) {
    resetStickTwistState(state);
    return 0;
  }
  const ux = handUp.x / uLen;
  const uy = handUp.y / uLen;
  const uz = handUp.z / uLen;

  if (!state.active) {
    const fx = handFwd.x / fLen;
    const fy = handFwd.y / fLen;
    const fz = handFwd.z / fLen;
    // right0 = normalize(forward0 x up0): in right-handed (+X right, +Y up, -Z fwd), (0,0,-1) x (0,1,0) = (+1,0,0).
    let rx = fy * uz - fz * uy;
    let ry = fz * ux - fx * uz;
    let rz = fx * uy - fy * ux;
    const rLen = Math.hypot(rx, ry, rz);
    if (rLen < 1e-5) {
      rx = 1;
      ry = 0;
      rz = 0;
    } else {
      rx /= rLen;
      ry /= rLen;
      rz /= rLen;
    }
    state.up0X = ux;
    state.up0Y = uy;
    state.up0Z = uz;
    state.right0X = rx;
    state.right0Y = ry;
    state.right0Z = rz;
    state.active = true;
    return 0;
  }

  // Project current dorsal up onto the grab-start (up0, right0) roll plane.
  const dotUp = ux * state.up0X + uy * state.up0Y + uz * state.up0Z;
  const dotRight = ux * state.right0X + uy * state.right0Y + uz * state.right0Z;
  const rollDeg = Math.atan2(dotRight, dotUp) * (180 / Math.PI);
  const threshold = TUNING.stickTwistDeg.value;
  if (rollDeg >= threshold) return 1;
  if (rollDeg <= -threshold) return -1;
  return 0;
}

export interface ToolPinchState {
  wasPinching: boolean;
  holdSec: number;
}

export interface ToolPinchResult {
  scrub: boolean;
  floss: boolean;
}

export function createToolPinchState(): ToolPinchState {
  return { wasPinching: false, holdSec: 0 };
}

export function createToolPinchResult(): ToolPinchResult {
  return { scrub: false, floss: false };
}

export function resetToolPinchState(state: ToolPinchState): void {
  state.wasPinching = false;
  state.holdSec = 0;
}

/**
 * Tool-hand pinch mapper (D5):
 * - Holding pinch scrubs (`scrub = true`); when a gap is offered, holds back `scrub` until
 *   `holdSec` exceeds `quickPinchSec` (0.25 s) so a quick pinch fires Floss cleanly without a scrub blip.
 * - Releasing a quick pinch (<= `quickPinchSec`, 0.25 s) while a gap is offered fires Floss once (`floss = true`).
 */
export function stepToolHandPinch(
  state: ToolPinchState,
  pinching: boolean,
  gapOffered: boolean,
  dt: number,
  out: ToolPinchResult = createToolPinchResult(),
): ToolPinchResult {
  out.scrub = false;
  out.floss = false;
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;

  if (pinching) {
    if (!state.wasPinching) {
      state.wasPinching = true;
      state.holdSec = 0;
    }
    state.holdSec += safeDt;
    out.scrub = !gapOffered || state.holdSec > TUNING.quickPinchSec.value + 1e-9;
    return out;
  }

  if (state.wasPinching) {
    if (gapOffered && state.holdSec <= TUNING.quickPinchSec.value + 1e-9) {
      out.floss = true;
    }
    state.wasPinching = false;
    state.holdSec = 0;
  }
  return out;
}
