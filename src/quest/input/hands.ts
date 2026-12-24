// WebXR tracked-hand joint reader, One-Euro smoother, and gesture recogniser (Sprint D2 [H]).
// Reads all 25 standard WebXR hand joints in one `frame.fillPoses` call into a fixed Float32Array
// with zero per-frame heap allocations, measures pinch/grab/palm-to-head in XR reference-space
// metres (before rig scale), smooths only the 8 key joints with a One-Euro filter, holds brief
// tracking drops up to `handLostLetGoSec` (0.15 s) while fading `gloveAlpha`, lets go after
// 0.15 s, and raises `justReturned` for one frame when a lost hand comes back.
// Privacy (Rule 2): joint poses live in RAM for the current frame only and are never stored or sent.

import type { Vec3 } from '../rig';
import { TUNING } from '../tuning';

/** Standard WebXR Hand Input Level 1 joint count. */
export const HAND_JOINTS = 25;

/** Exact WebXR Hand Input Level 1 joint names in spec order (indices 0..24). */
export const HAND_JOINT_NAMES = [
  'wrist',                          // 0
  'thumb-metacarpal',               // 1
  'thumb-phalanx-proximal',         // 2
  'thumb-phalanx-distal',           // 3
  'thumb-tip',                      // 4
  'index-finger-metacarpal',        // 5
  'index-finger-phalanx-proximal',  // 6
  'index-finger-phalanx-intermediate', // 7
  'index-finger-phalanx-distal',    // 8
  'index-finger-tip',               // 9
  'middle-finger-metacarpal',       // 10
  'middle-finger-phalanx-proximal', // 11
  'middle-finger-phalanx-intermediate', // 12
  'middle-finger-phalanx-distal',   // 13
  'middle-finger-tip',              // 14
  'ring-finger-metacarpal',         // 15
  'ring-finger-phalanx-proximal',   // 16
  'ring-finger-phalanx-intermediate', // 17
  'ring-finger-phalanx-distal',     // 18
  'ring-finger-tip',                // 19
  'pinky-finger-metacarpal',        // 20
  'pinky-finger-phalanx-proximal',  // 21
  'pinky-finger-phalanx-intermediate', // 22
  'pinky-finger-phalanx-distal',    // 23
  'pinky-finger-tip',               // 24
] as const;

export type HandJointName = (typeof HAND_JOINT_NAMES)[number];

export const JOINT_WRIST = 0;
export const JOINT_THUMB_TIP = 4;
export const JOINT_INDEX_TIP = 9;
export const JOINT_MIDDLE_METACARPAL = 10;
export const JOINT_MIDDLE_PROXIMAL = 11;
export const JOINT_MIDDLE_TIP = 14;
export const JOINT_RING_TIP = 19;
export const JOINT_PINKY_TIP = 24;

const KEY_JOINTS = [
  JOINT_WRIST,
  JOINT_THUMB_TIP,
  JOINT_INDEX_TIP,
  JOINT_MIDDLE_METACARPAL,
  JOINT_MIDDLE_PROXIMAL,
  JOINT_MIDDLE_TIP,
  JOINT_RING_TIP,
  JOINT_PINKY_TIP,
] as const;

/** How far the palm centre lies along the wrist-to-metacarpal-base line, when the knuckle is unseen. */
const PALM_FROM_WRIST_RATIO = 1.8;
/** Glove fade-in duration when a hand returns after fading out, seconds. */
const GLOVE_FADE_IN_SEC = 0.08;
/** Standard Casiez et al. derivative low-pass cutoff, Hz. */
const ONE_EURO_DERIV_CUTOFF_HZ = 1.0;

/** Joint pose in XR reference-space metres (before rig scale). */
export interface HandJointPose {
  position: Vec3;
  /** Distal direction (-Z column of the WebXR joint transform). */
  forward: Vec3;
  /** +X column of the WebXR joint transform. */
  right: Vec3;
  /** Dorsal direction (+Y column; palm normal is -up). */
  up: Vec3;
  valid: boolean;
}

/** Per-hand tracked gesture and pose snapshot updated in-place every frame. */
export interface HandState {
  readonly hand: 'left' | 'right';
  tracked: boolean;
  pinching: boolean;
  grabbing: boolean;
  /** True while the palm faces the player's head within `palmToHeadDeg` (Quest system gesture). */
  palmYield: boolean;
  /** True when the current pinch began while `palmYield` was active; clears on pinch release. */
  pinchBlockedByYield: boolean;
  /** 0..1 visual fade for the hand glove (fades out over `handLostLetGoSec` on tracking loss). */
  gloveAlpha: number;
  /** True for one frame when a hand returns after having lost tracking past `handLostLetGoSec`. */
  justReturned: boolean;
  readonly indexTip: HandJointPose;
  readonly thumbTip: HandJointPose;
  readonly palm: HandJointPose;
  readonly wrist: HandJointPose;
}

/** Minimal XRHand map/array interface accepted by `HandTracker.update`. */
export interface HandMapLike {
  get?(joint: HandJointName): unknown;
  readonly length?: number;
  readonly [index: number]: unknown;
}

/** Minimal XRInputSource slice read by `HandTracker.update`. */
export interface HandSourceLike {
  readonly handedness?: string;
  readonly hand?: unknown;
}

/** Minimal XRFrame slice read by `HandTracker.update`. */
export interface HandFrameLike {
  getPose?(space: unknown, baseSpace: unknown): { readonly transform: { readonly matrix: ArrayLike<number> } } | null | undefined;
  fillPoses?(spaces: readonly unknown[], baseSpace: unknown, transforms: Float32Array): boolean;
  getJointPose?(joint: unknown, baseSpace: unknown): { readonly transform: { readonly matrix: ArrayLike<number> } } | null | undefined;
}

function oneEuroAlpha(cutoffHz: number, dt: number): number {
  const safeCutoff = Math.max(0.05, cutoffHz);
  const tau = 1 / (2 * Math.PI * safeCutoff);
  return 1 / (1 + tau / dt);
}

/** Zero-allocation 3D One-Euro filter (Casiez et al. 2012) for one hand joint position. */
export class OneEuroVec3 {
  private x = 0;
  private y = 0;
  private z = 0;
  private dx = 0;
  private dy = 0;
  private dz = 0;
  private initialized = false;

  reset(): void {
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.dx = 0;
    this.dy = 0;
    this.dz = 0;
    this.initialized = false;
  }

  filter(rx: number, ry: number, rz: number, dt: number, minCutoffHz: number, beta: number, out: Vec3): void {
    if (!this.initialized || !(dt > 0)) {
      this.x = rx;
      this.y = ry;
      this.z = rz;
      this.dx = 0;
      this.dy = 0;
      this.dz = 0;
      this.initialized = true;
      out.x = rx;
      out.y = ry;
      out.z = rz;
      return;
    }
    const alphaD = oneEuroAlpha(ONE_EURO_DERIV_CUTOFF_HZ, dt);
    const rawDx = (rx - this.x) / dt;
    const rawDy = (ry - this.y) / dt;
    const rawDz = (rz - this.z) / dt;
    this.dx += alphaD * (rawDx - this.dx);
    this.dy += alphaD * (rawDy - this.dy);
    this.dz += alphaD * (rawDz - this.dz);

    const speed = Math.hypot(this.dx, this.dy, this.dz);
    const cutoff = Math.max(0.05, minCutoffHz + beta * speed);
    const alpha = oneEuroAlpha(cutoff, dt);
    this.x += alpha * (rx - this.x);
    this.y += alpha * (ry - this.y);
    this.z += alpha * (rz - this.z);
    out.x = this.x;
    out.y = this.y;
    out.z = this.z;
  }
}

function createJointPose(): HandJointPose {
  return {
    position: { x: 0, y: 0, z: 0 },
    forward: { x: 0, y: 0, z: -1 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    valid: false,
  };
}

function clearJointPose(pose: HandJointPose): void {
  pose.position.x = 0;
  pose.position.y = 0;
  pose.position.z = 0;
  pose.forward.x = 0;
  pose.forward.y = 0;
  pose.forward.z = -1;
  pose.right.x = 1;
  pose.right.y = 0;
  pose.right.z = 0;
  pose.up.x = 0;
  pose.up.y = 1;
  pose.up.z = 0;
  pose.valid = false;
}

function writeNormalized(x: number, y: number, z: number, fx: number, fy: number, fz: number, out: Vec3): void {
  const len = Math.hypot(x, y, z);
  if (len > 1e-6) {
    out.x = x / len;
    out.y = y / len;
    out.z = z / len;
  } else {
    out.x = fx;
    out.y = fy;
    out.z = fz;
  }
}

function writeJointAxes(transforms: Float32Array, jointIdx: number, out: HandJointPose): void {
  const o = jointIdx * 16;
  writeNormalized(transforms[o], transforms[o + 1], transforms[o + 2], 1, 0, 0, out.right);
  writeNormalized(transforms[o + 4], transforms[o + 5], transforms[o + 6], 0, 1, 0, out.up);
  writeNormalized(-transforms[o + 8], -transforms[o + 9], -transforms[o + 10], 0, 0, -1, out.forward);
}

function jointValid(transforms: Float32Array, jointIdx: number): boolean {
  const o = jointIdx * 16;
  return Number.isFinite(transforms[o + 12]) && Number.isFinite(transforms[o + 13]) && Number.isFinite(transforms[o + 14]);
}

function dist3(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

interface PerHandSlot {
  readonly state: HandState;
  readonly jointSpaces: unknown[];
  cachedHandObj: unknown;
  cachedSpacesReady: boolean;
  readonly fWrist: OneEuroVec3;
  readonly fThumbTip: OneEuroVec3;
  readonly fIndexTip: OneEuroVec3;
  readonly fMiddleMeta: OneEuroVec3;
  readonly fMiddleProx: OneEuroVec3;
  readonly fMiddleTip: OneEuroVec3;
  readonly fRingTip: OneEuroVec3;
  readonly fPinkyTip: OneEuroVec3;
  readonly middleMetaPos: Vec3;
  readonly middleProxPos: Vec3;
  readonly middleTipPos: Vec3;
  readonly ringTipPos: Vec3;
  readonly pinkyTipPos: Vec3;
  middleMetaUnseenSec: number;
  middleProxUnseenSec: number;
  middleTipUnseenSec: number;
  ringTipUnseenSec: number;
  pinkyTipUnseenSec: number;
  everTracked: boolean;
  wasTracked: boolean;
  wasLost: boolean;
  lostSec: number;
}

function createPerHandSlot(hand: 'left' | 'right'): PerHandSlot {
  return {
    state: {
      hand,
      tracked: false,
      pinching: false,
      grabbing: false,
      palmYield: false,
      pinchBlockedByYield: false,
      gloveAlpha: 0,
      justReturned: false,
      indexTip: createJointPose(),
      thumbTip: createJointPose(),
      palm: createJointPose(),
      wrist: createJointPose(),
    },
    jointSpaces: new Array<unknown>(HAND_JOINTS),
    cachedHandObj: null,
    cachedSpacesReady: false,
    fWrist: new OneEuroVec3(),
    fThumbTip: new OneEuroVec3(),
    fIndexTip: new OneEuroVec3(),
    fMiddleMeta: new OneEuroVec3(),
    fMiddleProx: new OneEuroVec3(),
    fMiddleTip: new OneEuroVec3(),
    fRingTip: new OneEuroVec3(),
    fPinkyTip: new OneEuroVec3(),
    middleMetaPos: { x: 0, y: 0, z: 0 },
    middleProxPos: { x: 0, y: 0, z: 0 },
    middleTipPos: { x: 0, y: 0, z: 0 },
    ringTipPos: { x: 0, y: 0, z: 0 },
    pinkyTipPos: { x: 0, y: 0, z: 0 },
    middleMetaUnseenSec: 0,
    middleProxUnseenSec: 0,
    middleTipUnseenSec: 0,
    ringTipUnseenSec: 0,
    pinkyTipUnseenSec: 0,
    everTracked: false,
    wasTracked: false,
    wasLost: false,
    lostSec: 0,
  };
}

function clearVec3(v: Vec3): void {
  v.x = 0;
  v.y = 0;
  v.z = 0;
}

function clearSlotScratchPos(slot: PerHandSlot): void {
  clearVec3(slot.middleMetaPos);
  clearVec3(slot.middleProxPos);
  clearVec3(slot.middleTipPos);
  clearVec3(slot.ringTipPos);
  clearVec3(slot.pinkyTipPos);
  slot.middleMetaUnseenSec = 0;
  slot.middleProxUnseenSec = 0;
  slot.middleTipUnseenSec = 0;
  slot.ringTipUnseenSec = 0;
  slot.pinkyTipUnseenSec = 0;
}

/** Maximum time an individual unseen finger position/filter is kept while the hand stays tracked (Rule 6). */
const FINGER_MEMORY_SEC = 1.0;

function resetSlotFilters(slot: PerHandSlot): void {
  slot.fWrist.reset();
  slot.fThumbTip.reset();
  slot.fIndexTip.reset();
  slot.fMiddleMeta.reset();
  slot.fMiddleProx.reset();
  slot.fMiddleTip.reset();
  slot.fRingTip.reset();
  slot.fPinkyTip.reset();
}

function clearSlotPoses(state: HandState): void {
  clearJointPose(state.indexTip);
  clearJointPose(state.thumbTip);
  clearJointPose(state.palm);
  clearJointPose(state.wrist);
}

/**
 * Reads WebXR tracked-hand joints into a single pre-allocated `Float32Array(25 * 16)`, smooths the
 * 8 gesture/pose joints with a One-Euro filter, and outputs pooled per-hand `HandState` snapshots.
 */
export class HandTracker {
  private readonly transforms = new Float32Array(HAND_JOINTS * 16);
  private readonly leftSlot = createPerHandSlot('left');
  private readonly rightSlot = createPerHandSlot('right');

  getState(hand: 'left' | 'right'): HandState {
    return hand === 'left' ? this.leftSlot.state : this.rightSlot.state;
  }

  /** Clears both hands' state, filters, and joint buffer (called on session start/end). */
  reset(): void {
    this.transforms.fill(0);
    this.resetSlot(this.leftSlot);
    this.resetSlot(this.rightSlot);
  }

  /** Clears one hand's joints, fingertip positions, and One-Euro filters immediately (e.g. switched to controller). */
  clearHand(hand: 'left' | 'right'): void {
    this.transforms.fill(0);
    this.resetSlot(hand === 'left' ? this.leftSlot : this.rightSlot);
  }

  private resetSlot(slot: PerHandSlot): void {
    slot.cachedHandObj = null;
    slot.cachedSpacesReady = false;
    slot.jointSpaces.fill(undefined);
    resetSlotFilters(slot);
    clearSlotScratchPos(slot);
    slot.everTracked = false;
    slot.wasTracked = false;
    slot.wasLost = false;
    slot.lostSec = 0;
    const st = slot.state;
    st.tracked = false;
    st.pinching = false;
    st.grabbing = false;
    st.palmYield = false;
    st.pinchBlockedByYield = false;
    st.gloveAlpha = 0;
    st.justReturned = false;
    clearSlotPoses(st);
  }

  private populateJointSpaces(slot: PerHandSlot, rawHand: unknown): boolean {
    if (!rawHand || typeof rawHand !== 'object') {
      slot.cachedHandObj = null;
      slot.cachedSpacesReady = false;
      return false;
    }
    if (slot.cachedHandObj === rawHand && slot.cachedSpacesReady) {
      return true;
    }
    const handMap = rawHand as HandMapLike;
    let count = 0;
    if (typeof handMap.get === 'function') {
      for (let i = 0; i < HAND_JOINTS; i++) {
        const sp = handMap.get(HAND_JOINT_NAMES[i]);
        slot.jointSpaces[i] = sp;
        if (sp !== undefined && sp !== null) count++;
      }
    } else if (typeof handMap.length === 'number') {
      for (let i = 0; i < HAND_JOINTS; i++) {
        const sp = i < handMap.length ? handMap[i] : undefined;
        slot.jointSpaces[i] = sp;
        if (sp !== undefined && sp !== null) count++;
      }
    } else {
      slot.cachedHandObj = null;
      slot.cachedSpacesReady = false;
      return false;
    }
    slot.cachedHandObj = rawHand;
    slot.cachedSpacesReady = count === HAND_JOINTS;
    return count > 0;
  }

  private sampleTransforms(slot: PerHandSlot, frame: HandFrameLike, space: unknown): boolean {
    const t = this.transforms;
    if (slot.cachedSpacesReady && typeof frame.fillPoses === 'function') {
      t.fill(NaN);
      try {
        frame.fillPoses(slot.jointSpaces, space, t);
      } catch {
        t.fill(NaN);
        return false;
      }
      return jointValid(t, JOINT_WRIST) && jointValid(t, JOINT_THUMB_TIP) && jointValid(t, JOINT_INDEX_TIP);
    }

    // Fallback when a partial mock/frame lacks fillPoses: read only the 8 key joints into `transforms` (zero closures).
    t.fill(NaN);
    const hasGetJointPose = typeof frame.getJointPose === 'function';
    const hasGetPose = !hasGetJointPose && typeof frame.getPose === 'function';
    if (!hasGetJointPose && !hasGetPose) return false;
    for (let k = 0; k < KEY_JOINTS.length; k++) {
      const idx = KEY_JOINTS[k];
      const sp = slot.jointSpaces[idx];
      if (!sp) continue;
      const pose = hasGetJointPose ? frame.getJointPose!(sp, space) : frame.getPose!(sp, space);
      const mat = pose?.transform?.matrix;
      if (!mat) continue;
      const o = idx * 16;
      for (let c = 0; c < 16; c++) t[o + c] = mat[c] ?? NaN;
    }
    return jointValid(t, JOINT_WRIST) && jointValid(t, JOINT_THUMB_TIP) && jointValid(t, JOINT_INDEX_TIP);
  }

  /**
   * Updates one hand (`'left'` or `'right'`) for the current frame.
   * Coordinates in `headRef` and all output poses are in XR reference-space metres (before rig scale).
   */
  update(
    hand: 'left' | 'right',
    source: HandSourceLike | null | undefined,
    frame: HandFrameLike | null,
    space: unknown,
    headRef: Readonly<Vec3> | null,
    dt: number,
  ): HandState {
    const slot = hand === 'left' ? this.leftSlot : this.rightSlot;
    const st = slot.state;
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    st.justReturned = false;

    const tracked =
      Boolean(source?.hand && frame && space) &&
      this.populateJointSpaces(slot, source!.hand) &&
      this.sampleTransforms(slot, frame!, space);

    if (!tracked) {
      this.transforms.fill(0);
      slot.wasTracked = false;
      st.tracked = false;
      if (!slot.everTracked) {
        st.pinching = false;
        st.grabbing = false;
        st.palmYield = false;
        st.pinchBlockedByYield = false;
        st.gloveAlpha = 0;
        resetSlotFilters(slot);
        clearSlotScratchPos(slot);
        clearSlotPoses(st);
        return st;
      }
      slot.lostSec += safeDt;
      const letGoSec = TUNING.handLostLetGoSec.value;
      if (slot.lostSec >= letGoSec) {
        st.pinching = false;
        st.grabbing = false;
        st.palmYield = false;
        st.pinchBlockedByYield = false;
        st.gloveAlpha = 0;
        slot.wasLost = true;
        resetSlotFilters(slot);
        clearSlotScratchPos(slot);
        clearSlotPoses(st);
      } else {
        st.gloveAlpha = letGoSec > 0 ? Math.max(0, 1 - slot.lostSec / letGoSec) : 0;
      }
      return st;
    }

    const firstEver = !slot.everTracked;
    if (!slot.wasTracked) {
      resetSlotFilters(slot);
      if (slot.wasLost) {
        st.justReturned = true;
        slot.wasLost = false;
      }
    }
    slot.everTracked = true;
    slot.wasTracked = true;
    slot.lostSec = 0;
    st.tracked = true;
    if (firstEver || !(safeDt > 0)) {
      st.gloveAlpha = 1;
    } else {
      st.gloveAlpha = Math.min(1, st.gloveAlpha + safeDt / GLOVE_FADE_IN_SEC);
    }

    const t = this.transforms;
    const minCutoff = TUNING.oneEuroMinCutoffHz.value;
    const beta = TUNING.oneEuroBeta.value;

    const ow = JOINT_WRIST * 16;
    slot.fWrist.filter(t[ow + 12], t[ow + 13], t[ow + 14], safeDt, minCutoff, beta, st.wrist.position);
    writeJointAxes(t, JOINT_WRIST, st.wrist);
    st.wrist.valid = true;

    const ot = JOINT_THUMB_TIP * 16;
    slot.fThumbTip.filter(t[ot + 12], t[ot + 13], t[ot + 14], safeDt, minCutoff, beta, st.thumbTip.position);
    writeJointAxes(t, JOINT_THUMB_TIP, st.thumbTip);
    st.thumbTip.valid = true;

    const oi = JOINT_INDEX_TIP * 16;
    slot.fIndexTip.filter(t[oi + 12], t[oi + 13], t[oi + 14], safeDt, minCutoff, beta, st.indexTip.position);
    writeJointAxes(t, JOINT_INDEX_TIP, st.indexTip);
    st.indexTip.valid = true;

    // The palm centre is halfway between the middle finger's metacarpal base (10, by the wrist) and its
    // knuckle (11): where a closed hand holds things, and where a controller's grip sits.
    const hasMiddleMeta = jointValid(t, JOINT_MIDDLE_METACARPAL);
    if (hasMiddleMeta) {
      slot.middleMetaUnseenSec = 0;
      const omm = JOINT_MIDDLE_METACARPAL * 16;
      slot.fMiddleMeta.filter(t[omm + 12], t[omm + 13], t[omm + 14], safeDt, minCutoff, beta, slot.middleMetaPos);
    } else {
      slot.middleMetaUnseenSec += safeDt;
      if (slot.middleMetaUnseenSec >= FINGER_MEMORY_SEC) {
        clearVec3(slot.middleMetaPos);
        slot.fMiddleMeta.reset();
      }
    }
    const hasMiddleProx = jointValid(t, JOINT_MIDDLE_PROXIMAL);
    if (hasMiddleProx) {
      slot.middleProxUnseenSec = 0;
      const omp = JOINT_MIDDLE_PROXIMAL * 16;
      slot.fMiddleProx.filter(t[omp + 12], t[omp + 13], t[omp + 14], safeDt, minCutoff, beta, slot.middleProxPos);
    } else {
      slot.middleProxUnseenSec += safeDt;
      if (slot.middleProxUnseenSec >= FINGER_MEMORY_SEC) {
        clearVec3(slot.middleProxPos);
        slot.fMiddleProx.reset();
      }
    }
    const w = st.wrist.position;
    const mm = slot.middleMetaPos;
    const mp = slot.middleProxPos;
    if (hasMiddleMeta && hasMiddleProx) {
      st.palm.position.x = (mm.x + mp.x) * 0.5;
      st.palm.position.y = (mm.y + mp.y) * 0.5;
      st.palm.position.z = (mm.z + mp.z) * 0.5;
    } else {
      const k = hasMiddleMeta ? PALM_FROM_WRIST_RATIO : 0;
      st.palm.position.x = w.x + (mm.x - w.x) * k;
      st.palm.position.y = w.y + (mm.y - w.y) * k;
      st.palm.position.z = w.z + (mm.z - w.z) * k;
    }
    writeJointAxes(t, hasMiddleMeta ? JOINT_MIDDLE_METACARPAL : JOINT_WRIST, st.palm);
    st.palm.valid = true;

    // Pinch hysteresis: thumb tip (joint 4) to index tip (joint 9), metres.
    const prevPinching = st.pinching;
    const pinchDistM = dist3(st.thumbTip.position, st.indexTip.position);
    const pinchCloseM = TUNING.pinchCloseCm.value * 0.01;
    const pinchOpenM = TUNING.pinchOpenCm.value * 0.01;
    if (!st.pinching && pinchDistM <= pinchCloseM) {
      st.pinching = true;
    } else if (st.pinching && pinchDistM >= pinchOpenM) {
      st.pinching = false;
    }

    // Grab hysteresis: middle (14), ring (19), and pinky (24) fingertips near the palm centre.
    // Each unseen finger zeros its kept position and One-Euro filter after 1 s (Rule 6).
    const hasMid = jointValid(t, JOINT_MIDDLE_TIP);
    const hasRing = jointValid(t, JOINT_RING_TIP);
    const hasPinky = jointValid(t, JOINT_PINKY_TIP);
    if (hasMid) {
      slot.middleTipUnseenSec = 0;
      const om = JOINT_MIDDLE_TIP * 16;
      slot.fMiddleTip.filter(t[om + 12], t[om + 13], t[om + 14], safeDt, minCutoff, beta, slot.middleTipPos);
    } else {
      slot.middleTipUnseenSec += safeDt;
      if (slot.middleTipUnseenSec >= FINGER_MEMORY_SEC) {
        clearVec3(slot.middleTipPos);
        slot.fMiddleTip.reset();
      }
    }
    if (hasRing) {
      slot.ringTipUnseenSec = 0;
      const or = JOINT_RING_TIP * 16;
      slot.fRingTip.filter(t[or + 12], t[or + 13], t[or + 14], safeDt, minCutoff, beta, slot.ringTipPos);
    } else {
      slot.ringTipUnseenSec += safeDt;
      if (slot.ringTipUnseenSec >= FINGER_MEMORY_SEC) {
        clearVec3(slot.ringTipPos);
        slot.fRingTip.reset();
      }
    }
    if (hasPinky) {
      slot.pinkyTipUnseenSec = 0;
      const op = JOINT_PINKY_TIP * 16;
      slot.fPinkyTip.filter(t[op + 12], t[op + 13], t[op + 14], safeDt, minCutoff, beta, slot.pinkyTipPos);
    } else {
      slot.pinkyTipUnseenSec += safeDt;
      if (slot.pinkyTipUnseenSec >= FINGER_MEMORY_SEC) {
        clearVec3(slot.pinkyTipPos);
        slot.fPinkyTip.reset();
      }
    }
    if (hasMid && hasRing && hasPinky) {
      const maxTipDistM = Math.max(
        dist3(slot.middleTipPos, st.palm.position),
        dist3(slot.ringTipPos, st.palm.position),
        dist3(slot.pinkyTipPos, st.palm.position),
      );
      const grabCloseM = TUNING.grabCloseCm.value * 0.01;
      const grabOpenM = TUNING.grabOpenCm.value * 0.01;
      if (!st.grabbing && maxTipDistM <= grabCloseM) {
        st.grabbing = true;
      } else if (st.grabbing && maxTipDistM >= grabOpenM) {
        st.grabbing = false;
      }
    } else {
      st.grabbing = false;
    }

    // Raw joint transforms never stay in RAM past the current frame (Rule 6).
    this.transforms.fill(0);

    // Quest system gesture yield: while the palm outward normal (-up) faces the head within `palmToHeadDeg`,
    // pinches do nothing in the game.
    if (headRef) {
      const toHeadX = headRef.x - st.palm.position.x;
      const toHeadY = headRef.y - st.palm.position.y;
      const toHeadZ = headRef.z - st.palm.position.z;
      const toHeadLen = Math.hypot(toHeadX, toHeadY, toHeadZ);
      if (toHeadLen > 1e-5) {
        const palmNx = -st.palm.up.x;
        const palmNy = -st.palm.up.y;
        const palmNz = -st.palm.up.z;
        const cosAngle = (palmNx * toHeadX + palmNy * toHeadY + palmNz * toHeadZ) / toHeadLen;
        const minCos = Math.cos((TUNING.palmToHeadDeg.value * Math.PI) / 180);
        st.palmYield = cosAngle >= minCos;
      } else {
        st.palmYield = false;
      }
    } else {
      st.palmYield = false;
    }

    // If a pinch starts under Quest's palm-to-head system gesture, keep it suppressed until released.
    if (!st.pinching) {
      st.pinchBlockedByYield = false;
    } else if (!prevPinching && st.palmYield) {
      st.pinchBlockedByYield = true;
    }

    return st;
  }
}
