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

/** Release hysteresis for the full-tilt haptic notch so hovering near 6 cm does not chatter. */
const FULL_TILT_REARM_NORM = 0.85;

export interface GrabState {
  held: boolean;
  originX: number;
  originY: number;
  originZ: number;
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
    originX: 0,
    originY: 0,
    originZ: 0,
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

/** Releases an active hold immediately (card open, recenter, tracking loss, session end). */
export function releaseGrab(state: GrabState, suppressUntilOpen = true): boolean {
  const wasHeld = state.held;
  state.held = false;
  state.wasFullTilt = false;
  if (suppressUntilOpen) {
    state.prevClosed = true;
  } else {
    state.prevClosed = false;
  }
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
  _dt: number,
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
    state.held = false;
    state.wasFullTilt = false;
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
        state.originX = handPos.x;
        state.originY = handPos.y;
        state.originZ = handPos.z;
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

  // Currently held: releasing grip/grab centres the stick and fires the release notch.
  if (!gripClosed) {
    state.held = false;
    state.wasFullTilt = false;
    state.prevClosed = false;
    out.held = false;
    out.tiltX = 0;
    out.tiltY = 0;
    out.justReleased = true;
    out.notch = true;
    return out;
  }

  state.prevClosed = true;
  out.held = true;

  const dx = handPos.x - state.originX;
  const dz = handPos.z - state.originZ;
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
  } else if (state.wasFullTilt && norm < FULL_TILT_REARM_NORM) {
    state.wasFullTilt = false;
  }
  return out;
}
