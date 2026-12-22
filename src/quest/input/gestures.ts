// Quest VR hand gestures (Sprint F2–F4; docs/vr-sprint-plan.md).
// Pure (no DOM, no three.js, zero per-frame heap allocations).
// Rule 6: `HandTrail` is the ONLY place hand positions are kept, and drops every sample older than
// `HAND_MEMORY_SEC` (1 s) on every push and prune. All stroke rules are strictly in physical metres
// and seconds (never frame counts) so 72 Hz and 90 Hz headsets behave identically.

import { wrapAngle, type CabCalibration, type Vec3 } from '../rig';
import { TUNING } from '../tuning';

/** Maximum time any hand position is ever retained in RAM (Rule 6). */
export const HAND_MEMORY_SEC = 1;

const TRAIL_CAP = 128;
const REV_CONFIRM_MAX_M = 0.008;
const CIRCLE_CHORD_M = 0.006;
const CIRCLE_TAIL_MIN_M = 0.003;
const SWAY_TIME_CONSTANT_SEC = 0.06;
const SPEED_RISE_TIME_CONSTANT_SEC = 0.08;
const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

/** Live head pose in cab-frame metres and yaw (relative to calibration), so leaning or turning never counts as a stroke. */
export interface GestureHead {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export function createGestureHead(): GestureHead {
  return { x: 0, y: 0, z: 0, yaw: 0 };
}

/**
 * Extracts the live head position and yaw in the calibrated cab frame from a 4x4 XR reference-space
 * viewer matrix. Returns `out` when valid or `null` when unavailable. Zero allocations.
 */
export function writeGestureHead(
  out: GestureHead,
  viewerRefMatrix: ArrayLike<number> | null | undefined,
  calib: Readonly<CabCalibration>,
): GestureHead | null {
  if (!viewerRefMatrix || viewerRefMatrix.length < 15) return null;
  const rx = viewerRefMatrix[12];
  const ry = viewerRefMatrix[13];
  const rz = viewerRefMatrix[14];
  const bx = viewerRefMatrix[8];
  const bz = viewerRefMatrix[10];
  if (
    !Number.isFinite(rx) ||
    !Number.isFinite(ry) ||
    !Number.isFinite(rz) ||
    !Number.isFinite(bx) ||
    !Number.isFinite(bz)
  ) {
    return null;
  }
  const dx = rx - calib.x;
  const dy = ry - calib.y;
  const dz = rz - calib.z;
  const c = Math.cos(calib.yaw);
  const s = Math.sin(calib.yaw);
  out.x = c * dx - s * dz;
  out.y = dy;
  out.z = s * dx + c * dz;
  // Viewer forward in reference space is (-bx, -bz), so yawOf(fwd) = atan2(bx, bz).
  const refYaw = Math.hypot(bx, bz) > 1e-6 ? Math.atan2(bx, bz) : calib.yaw;
  out.yaw = wrapAngle(refYaw - calib.yaw);
  return out;
}

/** One hand's pose in the cab's own frame (metres, calibrated eye at origin, forward -z). */
export interface GestureHand {
  present: boolean;
  closed: boolean;
  x: number;
  y: number;
  z: number;
  /** Angle of the hand's local +Y up axis from vertical (+Y), degrees in [0, 180]. */
  tiltDeg: number;
}

/** Optional D2 tracked-hand palm/wrist pose slice (when a hand has no 4x4 grip matrix). */
export interface GestureJointPoseLike {
  readonly valid: boolean;
  readonly position: Readonly<Vec3>;
  readonly up: Readonly<Vec3>;
}

export function createGestureHand(): GestureHand {
  return { present: false, closed: false, x: 0, y: 0, z: 0, tiltDeg: 0 };
}

function clearGestureHand(out: GestureHand): GestureHand {
  out.present = false;
  out.closed = false;
  out.x = 0;
  out.y = 0;
  out.z = 0;
  out.tiltDeg = 0;
  return out;
}

function tiltDegFromUp(ux: number, uy: number, uz: number): number {
  const len = Math.hypot(ux, uy, uz);
  if (len < 1e-6) return 0;
  const c = Math.max(-1, Math.min(1, uy / len));
  return Math.acos(c) * RAD_TO_DEG;
}

/**
 * Converts a controller's column-major 4x4 XR reference-space matrix (metres) — or a D2 tracked-hand
 * joint pose (`{ valid, position, up }`) — into cab-frame metres by subtracting `calib`'s position
 * and rotating by `-calib.yaw` about +Y. Zero allocations.
 */
export function writeGestureHand(
  out: GestureHand,
  refPose: ArrayLike<number> | GestureJointPoseLike | null | undefined,
  closed: boolean,
  calib: Readonly<CabCalibration>,
): GestureHand {
  if (!refPose) return clearGestureHand(out);
  let rx: number;
  let ry: number;
  let rz: number;
  let ux: number;
  let uy: number;
  let uz: number;
  if ('valid' in refPose) {
    if (!refPose.valid) return clearGestureHand(out);
    rx = refPose.position.x;
    ry = refPose.position.y;
    rz = refPose.position.z;
    ux = refPose.up.x;
    uy = refPose.up.y;
    uz = refPose.up.z;
  } else {
    if (refPose.length < 15) return clearGestureHand(out);
    rx = refPose[12];
    ry = refPose[13];
    rz = refPose[14];
    ux = refPose[4];
    uy = refPose[5];
    uz = refPose[6];
  }
  if (
    !Number.isFinite(rx) ||
    !Number.isFinite(ry) ||
    !Number.isFinite(rz) ||
    !Number.isFinite(ux) ||
    !Number.isFinite(uy) ||
    !Number.isFinite(uz)
  ) {
    return clearGestureHand(out);
  }
  const dx = rx - calib.x;
  const dy = ry - calib.y;
  const dz = rz - calib.z;
  const c = Math.cos(calib.yaw);
  const s = Math.sin(calib.yaw);
  // Ry(-calib.yaw) maps reference-space deltas into the calibrated cab frame (matches refPointToCab).
  out.present = true;
  out.closed = closed;
  out.x = c * dx - s * dz;
  out.y = dy;
  out.z = s * dx + c * dz;
  out.tiltDeg = tiltDegFromUp(ux, uy, uz);
  return out;
}

/**
 * Fixed ring of 128 hand positions over arrays allocated once: each sample as the stroke rules read it
 * (relative to the head when there is one) and where the hand was in the cab's own frame.
 * Drops every sample older than `HAND_MEMORY_SEC` (1 s) on every push and prune (Rule 6).
 */
export class HandTrail {
  private readonly ts = new Float64Array(TRAIL_CAP);
  private readonly xs = new Float64Array(TRAIL_CAP);
  private readonly ys = new Float64Array(TRAIL_CAP);
  private readonly zs = new Float64Array(TRAIL_CAP);
  private readonly cabXs = new Float64Array(TRAIL_CAP);
  private readonly cabYs = new Float64Array(TRAIL_CAP);
  private readonly cabZs = new Float64Array(TRAIL_CAP);
  private head = 0;
  private tail = 0;
  private count = 0;

  get capacity(): number {
    return TRAIL_CAP;
  }

  get length(): number {
    return this.count;
  }

  prune(nowSec: number): void {
    while (this.count > 0) {
      const age = nowSec - this.ts[this.tail];
      if (age > HAND_MEMORY_SEC || age < -1e-6) {
        const idx = this.tail;
        this.ts[idx] = 0;
        this.xs[idx] = 0;
        this.ys[idx] = 0;
        this.zs[idx] = 0;
        this.cabXs[idx] = 0;
        this.cabYs[idx] = 0;
        this.cabZs[idx] = 0;
        this.tail = (idx + 1) % TRAIL_CAP;
        this.count--;
      } else {
        break;
      }
    }
  }

  push(nowSec: number, x: number, y: number, z: number, cabX = x, cabY = y, cabZ = z): void {
    this.prune(nowSec);
    if (this.count === TRAIL_CAP) {
      this.tail = (this.tail + 1) % TRAIL_CAP;
      this.count--;
    }
    this.ts[this.head] = nowSec;
    this.xs[this.head] = x;
    this.ys[this.head] = y;
    this.zs[this.head] = z;
    this.cabXs[this.head] = cabX;
    this.cabYs[this.head] = cabY;
    this.cabZs[this.head] = cabZ;
    this.head = (this.head + 1) % TRAIL_CAP;
    this.count++;
  }

  /** Sample index `0` is oldest retained; `length - 1` is newest. */
  timeAt(index: number): number {
    return this.ts[(this.tail + index) % TRAIL_CAP];
  }

  xAt(index: number): number {
    return this.xs[(this.tail + index) % TRAIL_CAP];
  }

  yAt(index: number): number {
    return this.ys[(this.tail + index) % TRAIL_CAP];
  }

  zAt(index: number): number {
    return this.zs[(this.tail + index) % TRAIL_CAP];
  }

  cabXAt(index: number): number {
    return this.cabXs[(this.tail + index) % TRAIL_CAP];
  }

  cabYAt(index: number): number {
    return this.cabYs[(this.tail + index) % TRAIL_CAP];
  }

  cabZAt(index: number): number {
    return this.cabZs[(this.tail + index) % TRAIL_CAP];
  }

  oldestAge(nowSec: number): number {
    return this.count > 0 ? nowSec - this.ts[this.tail] : 0;
  }

  clear(): void {
    if (this.count === 0) {
      this.head = 0;
      this.tail = 0;
      return;
    }
    this.ts.fill(0);
    this.xs.fill(0);
    this.ys.fill(0);
    this.zs.fill(0);
    this.cabXs.fill(0);
    this.cabYs.fill(0);
    this.cabZs.fill(0);
    this.head = 0;
    this.tail = 0;
    this.count = 0;
  }
}

export interface ResettableGesture {
  reset(): void;
}

/**
 * F2: Detects linear back-and-forth and circular hand brush strokes in cab space while trigger/pinch
 * is held, outputting `brushSpeed` (capped at `fullBrushSpeed` at `>= fullBrushStrokesPerSec`),
 * `takeStroke()` events for haptics/foam, and `sway` (up to `boomSwayMaxM`) for the cockpit boom.
 */
export class StrokeBrush implements ResettableGesture {
  readonly trail = new HandTrail();
  readonly sway: Vec3 = { x: 0, y: 0, z: 0 };
  private speed = 0;
  private cadenceHz = 0;
  private lastStrokeSec = -Infinity;
  private strokeEpochSec = -Infinity;
  private stillSec = 0;
  private pendingStrokes = 0;

  get brushSpeed(): number {
    return this.speed;
  }

  /** Consumes one detected good stroke (true if at least one stroke was queued since the last call). */
  takeStroke(): boolean {
    if (this.pendingStrokes <= 0) return false;
    this.pendingStrokes--;
    return true;
  }

  step(
    dt: number,
    nowSec: number,
    tool: Readonly<GestureHand>,
    held: boolean,
    blocked: boolean,
    head?: Readonly<GestureHead> | null,
  ): void {
    const safeDt = dt > 0 && Number.isFinite(dt) ? dt : 0;
    const fullRate = Math.max(0.1, TUNING.fullBrushStrokesPerSec.value);
    const fullSpeed = Math.max(0, TUNING.fullBrushSpeed.value);
    const easeOutSec = Math.max(0.05, TUNING.brushEaseOutSec.value);
    const swayMax = Math.max(0, TUNING.boomSwayMaxM.value);

    if (!tool.present || !held || blocked) {
      this.trail.clear();
      this.strokeEpochSec = nowSec;
      this.stillSec = 0;
      this.cadenceHz = 0;
      this.easeSpeedTo(0, safeDt, fullSpeed, easeOutSec);
      this.easeSwayTo(0, 0, 0, safeDt);
      return;
    }

    // Express the tool hand relative to the live head pose (position & yaw) when available so
    // rocking, leaning, or turning the body never fabricates brush strokes. The cab-frame place goes in
    // beside it: a stroke has to move the hand in both, so turning only the head is no stroke either.
    let sx = tool.x;
    let sy = tool.y;
    let sz = tool.z;
    if (head) {
      const dx = tool.x - head.x;
      const dy = tool.y - head.y;
      const dz = tool.z - head.z;
      const c = Math.cos(head.yaw);
      const s = Math.sin(head.yaw);
      sx = c * dx - s * dz;
      sy = dy;
      sz = s * dx + c * dz;
    }

    this.trail.push(nowSec, sx, sy, sz, tool.x, tool.y, tool.z);
    if (this.strokeEpochSec < nowSec - HAND_MEMORY_SEC || this.strokeEpochSec > nowSec) {
      this.strokeEpochSec = this.trail.timeAt(0);
    }

    // Track whether the hand has come to rest over the recent ~60 ms window.
    const recentSpeed = this.recentHandSpeed(nowSec);
    if (recentSpeed < TUNING.brushStillSpeedMps.value) {
      this.stillSec += safeDt;
    } else {
      this.stillSec = 0;
    }

    // Detect linear reversal or circular 180-degree stroke strictly in metres & seconds.
    const detected = this.detectStroke(nowSec);
    if (detected) {
      this.pendingStrokes++;
      const gap = nowSec - this.lastStrokeSec;
      if (this.lastStrokeSec > -Infinity && gap > 0 && gap <= 1.5) {
        const instRate = Math.min(fullRate, 1 / Math.max(0.05, gap));
        this.cadenceHz = this.cadenceHz > 0 ? this.cadenceHz * 0.35 + instRate * 0.65 : instRate;
      } else {
        this.cadenceHz = Math.min(fullRate, 1);
      }
      this.lastStrokeSec = nowSec;
    }

    // Active brushing drives brushSpeed proportional to cadence (capped at fullBrushSpeed);
    // stopping or letting too long pass without a stroke eases brushSpeed cleanly to 0 over brushEaseOutSec.
    const expectedGap = this.cadenceHz > 0 ? 1 / Math.max(0.5, this.cadenceHz) : 0;
    const activeWindow = Math.min(1.15, expectedGap * 1.15);
    const active =
      this.cadenceHz > 0 &&
      this.stillSec < TUNING.brushStillStopSec.value &&
      nowSec - this.lastStrokeSec <= activeWindow;

    const targetSpeed = active ? Math.min(fullSpeed, (this.cadenceHz / fullRate) * fullSpeed) : 0;
    this.easeSpeedTo(targetSpeed, safeDt, fullSpeed, easeOutSec);

    // Boom sway follows the hand's motion in the cab (clamped to boomSwayMaxM), never more than it moved
    // relative to the head: neither a turned head nor a leaning body swings the boom. It keeps zero
    // positions outside HandTrail and gently re-centres when the hand holds still.
    const n = this.trail.length;
    if (n > 0 && swayMax > 0) {
      let mx = 0;
      let my = 0;
      let mz = 0;
      let cabMx = 0;
      let cabMy = 0;
      let cabMz = 0;
      for (let i = 0; i < n; i++) {
        mx += this.trail.xAt(i);
        my += this.trail.yAt(i);
        mz += this.trail.zAt(i);
        cabMx += this.trail.cabXAt(i);
        cabMy += this.trail.cabYAt(i);
        cabMz += this.trail.cabZAt(i);
      }
      const inv = 1 / n;
      let ox = tool.x - cabMx * inv;
      let oy = tool.y - cabMy * inv;
      let oz = tool.z - cabMz * inv;
      const cabLen = Math.hypot(ox, oy, oz);
      const headLen = Math.hypot(sx - mx * inv, sy - my * inv, sz - mz * inv);
      const gain = TUNING.boomSwayGain.value * (cabLen > headLen ? headLen / cabLen : 1);
      ox *= gain;
      oy *= gain;
      oz *= gain;
      const len = Math.hypot(ox, oy, oz);
      if (len > swayMax) {
        const s = swayMax / len;
        ox *= s;
        oy *= s;
        oz *= s;
      }
      this.easeSwayTo(ox, oy, oz, safeDt);
    } else {
      this.easeSwayTo(0, 0, 0, safeDt);
    }
  }

  reset(): void {
    this.trail.clear();
    this.speed = 0;
    this.cadenceHz = 0;
    this.lastStrokeSec = -Infinity;
    this.strokeEpochSec = -Infinity;
    this.stillSec = 0;
    this.pendingStrokes = 0;
    this.sway.x = 0;
    this.sway.y = 0;
    this.sway.z = 0;
  }

  /** How far the hand got in the cab's own frame between two samples, metres. */
  private cabMove(from: number, to: number): number {
    const t = this.trail;
    return Math.hypot(t.cabXAt(to) - t.cabXAt(from), t.cabYAt(to) - t.cabYAt(from), t.cabZAt(to) - t.cabZAt(from));
  }

  private recentHandSpeed(nowSec: number): number {
    const n = this.trail.length;
    if (n < 2) return 0;
    const lastIdx = n - 1;
    const lx = this.trail.xAt(lastIdx);
    const ly = this.trail.yAt(lastIdx);
    const lz = this.trail.zAt(lastIdx);
    for (let i = lastIdx - 1; i >= 0; i--) {
      const dt = nowSec - this.trail.timeAt(i);
      if (dt >= 0.06 || i === 0) {
        if (dt < 1e-4) return 0;
        return Math.min(Math.hypot(lx - this.trail.xAt(i), ly - this.trail.yAt(i), lz - this.trail.zAt(i)), this.cabMove(i, lastIdx)) / dt;
      }
    }
    return 0;
  }

  private detectStroke(nowSec: number): boolean {
    const n = this.trail.length;
    if (n < 2) return false;
    let startIdx = 0;
    while (startIdx < n && this.trail.timeAt(startIdx) < this.strokeEpochSec - 1e-9) {
      startIdx++;
    }
    if (n - startIdx < 2) return false;

    const strokeMinM = TUNING.strokeCm.value * 0.01;
    const reverseDot = TUNING.strokeReverseDot.value;
    const revConfirmM = Math.min(REV_CONFIRM_MAX_M, strokeMinM * 0.25);

    // 1. Linear reversal: farthest point `peak` from epoch start >= strokeCm, followed by travel back
    //    from `peak` to latest >= revConfirmM with dot(leg, back) < strokeReverseDot.
    const ax = this.trail.xAt(startIdx);
    const ay = this.trail.yAt(startIdx);
    const az = this.trail.zAt(startIdx);
    let peakIdx = startIdx;
    let peakDistSq = 0;
    for (let i = startIdx + 1; i < n; i++) {
      const dx = this.trail.xAt(i) - ax;
      const dy = this.trail.yAt(i) - ay;
      const dz = this.trail.zAt(i) - az;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq >= peakDistSq) {
        peakDistSq = dSq;
        peakIdx = i;
      }
    }
    const peakDist = Math.sqrt(peakDistSq);
    if (peakDist >= strokeMinM && peakIdx < n - 1) {
      const px = this.trail.xAt(peakIdx);
      const py = this.trail.yAt(peakIdx);
      const pz = this.trail.zAt(peakIdx);
      const bx = this.trail.xAt(n - 1) - px;
      const by = this.trail.yAt(n - 1) - py;
      const bz = this.trail.zAt(n - 1) - pz;
      const backDist = Math.hypot(bx, by, bz);
      if (backDist >= revConfirmM) {
        const lx = px - ax;
        const ly = py - ay;
        const lz = pz - az;
        const dot = (lx * bx + ly * by + lz * bz) / (peakDist * backDist);
        if (dot < reverseDot) {
          // The head turned or leaned and the hand did not: start afresh from that turn, with no stroke.
          const moved = this.cabMove(startIdx, peakIdx) >= strokeMinM;
          if (!moved || this.cabMove(peakIdx, n - 1) >= revConfirmM * 0.5) {
            this.strokeEpochSec = this.trail.timeAt(peakIdx);
            return moved;
          }
        }
      }
    }

    // 2. Circular stroke: >= circleStrokeCm of path turning >= circleTurnDeg in one consistent sense
    //    (vector-summed axis-weighted turn cancels zig-zag jitter) within circleWindowSec.
    const circleWindow = TUNING.circleWindowSec.value;
    const circleMinM = TUNING.circleStrokeCm.value * 0.01;
    const circleTurnRad = TUNING.circleTurnDeg.value * DEG_TO_RAD;
    const minCircleT = Math.max(this.strokeEpochSec, nowSec - circleWindow);
    let cStart = startIdx;
    while (cStart < n && this.trail.timeAt(cStart) < minCircleT - 1e-9) {
      cStart++;
    }
    if (n - cStart < 3) return false;

    let vx = this.trail.xAt(cStart);
    let vy = this.trail.yAt(cStart);
    let vz = this.trail.zAt(cStart);
    let hasPrevDir = false;
    let prevUx = 0;
    let prevUy = 0;
    let prevUz = 0;
    let pathLen = 0;
    let cabPathLen = 0;
    let vertex = cStart;
    let turnX = 0;
    let turnY = 0;
    let turnZ = 0;

    for (let i = cStart + 1; i < n; i++) {
      const sx = this.trail.xAt(i) - vx;
      const sy = this.trail.yAt(i) - vy;
      const sz = this.trail.zAt(i) - vz;
      const segLen = Math.hypot(sx, sy, sz);
      const isLast = i === n - 1;
      if (segLen < CIRCLE_CHORD_M && !(isLast && segLen >= CIRCLE_TAIL_MIN_M)) continue;
      const inv = 1 / segLen;
      const ux = sx * inv;
      const uy = sy * inv;
      const uz = sz * inv;
      pathLen += segLen;
      cabPathLen += this.cabMove(vertex, i);
      vertex = i;
      if (hasPrevDir) {
        const cx = prevUy * uz - prevUz * uy;
        const cy = prevUz * ux - prevUx * uz;
        const cz = prevUx * uy - prevUy * ux;
        const sinA = Math.hypot(cx, cy, cz);
        const cosA = prevUx * ux + prevUy * uy + prevUz * uz;
        if (sinA > 1e-6) {
          const angle = Math.atan2(sinA, cosA);
          const scale = angle / sinA;
          turnX += cx * scale;
          turnY += cy * scale;
          turnZ += cz * scale;
        }
      }
      prevUx = ux;
      prevUy = uy;
      prevUz = uz;
      hasPrevDir = true;
      vx = this.trail.xAt(i);
      vy = this.trail.yAt(i);
      vz = this.trail.zAt(i);
    }

    if (pathLen >= circleMinM && cabPathLen >= circleMinM * 0.5 && Math.hypot(turnX, turnY, turnZ) >= circleTurnRad) {
      this.strokeEpochSec = nowSec;
      return true;
    }
    return false;
  }

  private easeSpeedTo(target: number, dt: number, fullSpeed: number, easeOutSec: number): void {
    if (dt <= 0) return;
    if (target >= this.speed) {
      const k = 1 - Math.exp(-dt / SPEED_RISE_TIME_CONSTANT_SEC);
      this.speed += (target - this.speed) * k;
      if (Math.abs(target - this.speed) < 1e-4) this.speed = target;
    } else {
      const drop = (Math.max(0.5, fullSpeed) / easeOutSec) * dt;
      this.speed = Math.max(target, this.speed - drop);
    }
  }

  private easeSwayTo(tx: number, ty: number, tz: number, dt: number): void {
    if (dt <= 0) return;
    const k = 1 - Math.exp(-dt / SWAY_TIME_CONSTANT_SEC);
    this.sway.x += (tx - this.sway.x) * k;
    this.sway.y += (ty - this.sway.y) * k;
    this.sway.z += (tz - this.sway.z) * k;
    if (Math.abs(this.sway.x) < 1e-5 && tx === 0) this.sway.x = 0;
    if (Math.abs(this.sway.y) < 1e-5 && ty === 0) this.sway.y = 0;
    if (Math.abs(this.sway.z) < 1e-5 && tz === 0) this.sway.z = 0;
  }
}

export type FlossPullEvent = 'none' | 'began' | 'fired' | 'cancelled';
export type StickHolder = 'drive' | 'tool' | 'none';

export interface FlossPullResult {
  event: FlossPullEvent;
  /** Pull stretch progress in [0, 1]. */
  progress: number;
  /** True on the frame a stick-holding hand should let go so a two-handed floss pull can begin. */
  letGoOfStick: boolean;
}

export function createFlossPullResult(): FlossPullResult {
  return { event: 'none', progress: 0, letGoOfStick: false };
}

/**
 * F3: Detects a two-handed pull-apart (or one-handed pull-back) floss gesture when a gap is offered.
 * Rule 6: keeps NO hand positions of its own — only start time, start scalar distance/projection, and
 * start unit direction (all zeroed on fire, cancel, and reset), compared directly against the live
 * hands each frame. Zero per-frame allocations.
 */
export class FlossPull implements ResettableGesture {
  private active = false;
  private mode: 'two' | 'one' | 'none' = 'none';
  private oneHandSide: 'drive' | 'tool' | 'none' = 'none';
  private startSec = 0;
  private startDist = 0;
  private startDirX = 0;
  private startDirY = 0;
  private startDirZ = 0;
  private startCabProj = 0;
  private startCabDirX = 0;
  private startCabDirY = 0;
  private startCabDirZ = 0;
  private hasDir = false;
  private rearmNeeded = false;
  private prevOneClosed = false;

  get isPulling(): boolean {
    return this.active;
  }

  /** True from `'began'` until both hands release after `'fired'`/`'cancelled'`, keeping left-squeeze Full speed off. */
  get holdsFullSpeedOff(): boolean {
    return this.active || this.rearmNeeded;
  }

  get activeMode(): 'two' | 'one' | 'none' {
    return this.active ? this.mode : 'none';
  }

  step(
    _dt: number,
    nowSec: number,
    drive: Readonly<GestureHand>,
    tool: Readonly<GestureHand>,
    offered: boolean,
    stickHolder: StickHolder,
    out: FlossPullResult = createFlossPullResult(),
    head?: Readonly<GestureHead> | null,
  ): FlossPullResult {
    out.event = 'none';
    out.progress = 0;
    out.letGoOfStick = false;

    const startMaxM = TUNING.flossHandsStartCm.value * 0.01;
    const pullApartM = TUNING.flossPullApartCm.value * 0.01;
    const maxSec = TUNING.flossPullMaxSec.value;
    const oneHandPullM = TUNING.flossOneHandPullCm.value * 0.01;
    const oneHandPushCancelM = TUNING.flossOneHandPushCancelCm.value * 0.01;
    const dirLockM = TUNING.flossDirLockCm.value * 0.01;
    const crossCheckM = TUNING.flossCrossCheckCm.value * 0.01;

    const twoPresent = drive.present && tool.present;
    const onePresent = drive.present !== tool.present;
    let freshOneClose = false;
    if (onePresent) {
      const oneClosed = (tool.present ? tool : drive).closed;
      freshOneClose = oneClosed && !this.prevOneClosed;
      this.prevOneClosed = oneClosed;
    } else {
      // With both hands present (or neither) no one-hand pull can begin, but a hand that is closed now
      // is remembered: if the other hand then drops out of tracking, the one that is left was closed
      // already and has to open before its close can start a pull.
      this.prevOneClosed = (drive.present && drive.closed) || (tool.present && tool.closed);
    }

    // Require releasing the closed grip before a fresh pull can begin after a fire or cancel.
    if (this.rearmNeeded) {
      const stillClosed = (drive.present && drive.closed) || (tool.present && tool.closed);
      if (!stillClosed) {
        this.rearmNeeded = false;
      } else {
        return out;
      }
    }

    if (!this.active) {
      if (!offered) return out;
      if (twoPresent && drive.closed && tool.closed) {
        const dx = tool.x - drive.x;
        const dy = tool.y - drive.y;
        const dz = tool.z - drive.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist <= startMaxM) {
          this.active = true;
          this.mode = 'two';
          this.oneHandSide = 'none';
          this.startSec = nowSec;
          this.startDist = dist;
          if (dist >= dirLockM) {
            this.startDirX = dx / dist;
            this.startDirY = dy / dist;
            this.startDirZ = dz / dist;
            this.hasDir = true;
          } else {
            this.startDirX = 0;
            this.startDirY = 0;
            this.startDirZ = 0;
            this.hasDir = false;
          }
          this.startCabProj = 0;
          this.startCabDirX = 0;
          this.startCabDirY = 0;
          this.startCabDirZ = 0;
          out.event = 'began';
          out.progress = 0;
          out.letGoOfStick = stickHolder !== 'none';
          return out;
        }
      } else if (onePresent) {
        const side: 'drive' | 'tool' = tool.present ? 'tool' : 'drive';
        const h = side === 'tool' ? tool : drive;
        if (freshOneClose && stickHolder !== side) {
          let hx = h.x;
          let hy = h.y;
          let hz = h.z;
          let cdx = h.x;
          let cdy = h.y;
          let cdz = h.z;
          if (head) {
            cdx = h.x - head.x;
            cdy = h.y - head.y;
            cdz = h.z - head.z;
            const c = Math.cos(head.yaw);
            const s = Math.sin(head.yaw);
            hx = c * cdx - s * cdz;
            hy = cdy;
            hz = s * cdx + c * cdz;
          }
          const headDist = Math.hypot(hx, hy, hz);
          const cabLen = Math.hypot(cdx, cdy, cdz);
          if (headDist >= oneHandPullM * 0.5 && cabLen >= 1e-6) {
            this.active = true;
            this.mode = 'one';
            this.oneHandSide = side;
            this.startSec = nowSec;
            this.startDist = headDist;
            this.startDirX = hx / headDist;
            this.startDirY = hy / headDist;
            this.startDirZ = hz / headDist;
            this.startCabDirX = cdx / cabLen;
            this.startCabDirY = cdy / cabLen;
            this.startCabDirZ = cdz / cabLen;
            this.startCabProj = h.x * this.startCabDirX + h.y * this.startCabDirY + h.z * this.startCabDirZ;
            this.hasDir = true;
            out.event = 'began';
            out.progress = 0;
            out.letGoOfStick = false;
            return out;
          }
        }
      }
      return out;
    }

    // Active pull: enforce offered state and time window.
    if (!offered || nowSec - this.startSec > maxSec || nowSec < this.startSec - 1e-6) {
      this.cancel(out);
      return out;
    }

    if (this.mode === 'two') {
      if (!drive.present || !tool.present || !drive.closed || !tool.closed) {
        this.cancel(out);
        return out;
      }
      const dx = tool.x - drive.x;
      const dy = tool.y - drive.y;
      const dz = tool.z - drive.z;
      const dist = Math.hypot(dx, dy, dz);
      if (!this.hasDir && dist >= dirLockM) {
        this.startDirX = dx / dist;
        this.startDirY = dy / dist;
        this.startDirZ = dz / dist;
        this.hasDir = true;
      }
      if (this.hasDir && dist >= crossCheckM) {
        const dot = (dx * this.startDirX + dy * this.startDirY + dz * this.startDirZ) / dist;
        if (dot <= 0) {
          // Hands crossed past each other: cancel cleanly without firing.
          this.cancel(out);
          return out;
        }
      }
      const delta = dist - this.startDist;
      out.progress = Math.max(0, Math.min(1, delta / Math.max(1e-4, pullApartM)));
      if (delta >= pullApartM) {
        this.active = false;
        this.mode = 'none';
        this.oneHandSide = 'none';
        this.clearStart();
        this.rearmNeeded = true;
        out.event = 'fired';
        out.progress = 1;
      }
      return out;
    }

    // One-handed pull back toward the player: requires travel in BOTH head-relative and cab frames,
    // so leaning or turning only the head never fires a floss cast.
    const h = this.oneHandSide === 'tool' ? tool : drive;
    if (!h.present || !h.closed) {
      this.cancel(out);
      return out;
    }
    let hx = h.x;
    let hy = h.y;
    let hz = h.z;
    if (head) {
      const cdx = h.x - head.x;
      const cdy = h.y - head.y;
      const cdz = h.z - head.z;
      const c = Math.cos(head.yaw);
      const s = Math.sin(head.yaw);
      hx = c * cdx - s * cdz;
      hy = cdy;
      hz = s * cdx + c * cdz;
    }
    const headDist = Math.hypot(hx, hy, hz);
    if (headDist > this.startDist + oneHandPushCancelM) {
      this.cancel(out);
      return out;
    }
    if (headDist >= crossCheckM) {
      const dot = (hx * this.startDirX + hy * this.startDirY + hz * this.startDirZ) / headDist;
      if (dot <= 0) {
        this.cancel(out);
        return out;
      }
    }
    const headPulled = this.startDist - headDist;
    const cabPulled = this.startCabProj - (h.x * this.startCabDirX + h.y * this.startCabDirY + h.z * this.startCabDirZ);
    const pulled = Math.min(headPulled, cabPulled);
    out.progress = Math.max(0, Math.min(1, pulled / Math.max(1e-4, oneHandPullM)));
    if (pulled >= oneHandPullM) {
      this.active = false;
      this.mode = 'none';
      this.oneHandSide = 'none';
      this.clearStart();
      this.rearmNeeded = true;
      out.event = 'fired';
      out.progress = 1;
    }
    return out;
  }

  reset(): void {
    this.active = false;
    this.mode = 'none';
    this.oneHandSide = 'none';
    this.clearStart();
    this.rearmNeeded = false;
    this.prevOneClosed = false;
  }

  private clearStart(): void {
    this.startSec = 0;
    this.startDist = 0;
    this.startDirX = 0;
    this.startDirY = 0;
    this.startDirZ = 0;
    this.startCabProj = 0;
    this.startCabDirX = 0;
    this.startCabDirY = 0;
    this.startCabDirZ = 0;
    this.hasDir = false;
  }

  private cancel(out: FlossPullResult): void {
    this.active = false;
    this.mode = 'none';
    this.oneHandSide = 'none';
    this.clearStart();
    this.rearmNeeded = true;
    out.event = 'cancelled';
    out.progress = 0;
  }
}

/**
 * F4: Detects tipping both hands (within `pourHandsMaxCm`) — or the single active hand in
 * one-handed play — past `pourTiltDeg` for `pourHoldSec` while the Surge meter is full.
 * Fires once and requires a level pose before it can fire again. Zero allocations; stores no poses.
 */
export class PourTilt implements ResettableGesture {
  private holdElapsedSec = 0;
  private rearmNeeded = false;

  step(
    dt: number,
    a: Readonly<GestureHand>,
    b: Readonly<GestureHand>,
    meterFull: boolean,
    oneHanded: boolean,
    blocked: boolean,
  ): boolean {
    const safeDt = dt > 0 && Number.isFinite(dt) ? dt : 0;
    const maxDistM = TUNING.pourHandsMaxCm.value * 0.01;
    const tiltMinDeg = TUNING.pourTiltDeg.value;
    const holdSec = Math.max(0.05, TUNING.pourHoldSec.value);
    const levelMaxDeg = Math.min(TUNING.pourLevelRearmDeg.value, tiltMinDeg * 0.6);

    if (this.rearmNeeded) {
      let isLevel: boolean;
      if (oneHanded) {
        const h = b.present ? b : a;
        isLevel = !h.present || h.tiltDeg <= levelMaxDeg;
      } else {
        isLevel = !a.present || !b.present || (a.tiltDeg <= levelMaxDeg && b.tiltDeg <= levelMaxDeg);
      }
      if (isLevel) {
        this.rearmNeeded = false;
      }
      this.holdElapsedSec = 0;
      return false;
    }

    if (!meterFull || blocked) {
      this.holdElapsedSec = 0;
      return false;
    }

    let pouring = false;
    if (oneHanded) {
      const h = b.present ? b : a;
      pouring = h.present && h.tiltDeg >= tiltMinDeg;
    } else if (a.present && b.present) {
      const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      pouring = dist <= maxDistM && a.tiltDeg >= tiltMinDeg && b.tiltDeg >= tiltMinDeg;
    }

    if (pouring) {
      this.holdElapsedSec += safeDt;
      if (this.holdElapsedSec >= holdSec) {
        this.holdElapsedSec = 0;
        this.rearmNeeded = true;
        return true;
      }
    } else {
      this.holdElapsedSec = 0;
    }
    return false;
  }

  reset(): void {
    this.holdElapsedSec = 0;
    this.rearmNeeded = false;
  }
}

/** Coordinates all hand gesture detectors so pause, city mount, and view changes reset every part cleanly. */
export class HandGestures {
  readonly brush = new StrokeBrush();
  readonly floss = new FlossPull();
  readonly pour = new PourTilt();
  private readonly parts: ResettableGesture[];

  constructor() {
    this.parts = [this.brush, this.floss, this.pour];
  }

  reset(): void {
    for (let i = 0; i < this.parts.length; i++) {
      this.parts[i].reset();
    }
  }
}
