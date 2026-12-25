// Unified WebXR input router for MouthLife VR (Sprint B2).
// Classifies session.inputSources in strict order (transient-pointer -> hand -> usable controller),
// maps active inputs into pooled VirtualPads (drive & tool), pooled UiRays (up to 4, leading hand first),
// and pooled GripPoses with zero per-frame heap allocations. Pure (no three.js, no DOM).

import type { GlovePose } from '../cockpit/gloveFingers';
import type { HandPref } from '../comfortPrefs';
import type { HapticPadLike } from '../haptics';
import type { CabCalibration, Vec3 } from '../rig';
import { TUNING } from '../tuning';
import { isUsableController, type InputSourceLike } from '../xrSupport';
import type { Mat4, Ray } from './aim';
import {
  createGrabResult,
  createGrabState,
  createStickTwistState,
  createToolPinchResult,
  createToolPinchState,
  refDirToCab,
  refPointToCab,
  releaseGrab,
  resetStickTwistState,
  resetToolPinchState,
  stepGrab,
  stepStickTwist,
  stepToolHandPinch,
  type GrabResult,
  type GrabState,
  type StickTwistState,
  type ToolPinchResult,
  type ToolPinchState,
} from './grabStick';
import { HandTracker, type HandFrameLike, type HandState } from './hands';
import type { Vec2 } from './mapping';
import { buttonDown, SETTINGS_HOLD_SEC, XR_BUTTON, type PadButtonLike, type PadLike } from './QuestInput';

export type RayHand = 'left' | 'right' | 'none';
export type InputModality = 'controllers' | 'hands' | 'gaze' | 'none';
export type ClassifiedSourceKind = 'transient-pointer' | 'hand' | 'controller' | 'ignored';

export interface UiRay {
  id: number;
  hand: RayHand;
  /** Which physical controller can confirm on this ray. Bare-hand and gaze rays have none. */
  controller?: 'tool' | 'drive';
  origin: Vec3;
  direction: Vec3;
  selecting: boolean;
  /** Sprint 07: True only on the rising frame of this specific source's trigger, pinch, or card release pulse. */
  justSelected: boolean;
}

export interface GripPose {
  position: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  /** Column-major 4x4 matrix in the XR reference space (metres), copied in-place. */
  refMatrix: Float32Array;
}

export interface RouterPrefs {
  hand: HandPref;
  oneHanded: boolean;
}

export interface RoutedGlovePose {
  visible: boolean;
  snapped: boolean;
  alpha: number;
  /** What the glove's fingers do while it holds no control. Only for the eye: grabbing never reads it. */
  fingers: GlovePose;
  /** True for a controller's grip, false for a tracked palm. */
  controller: boolean;
  readonly position: Vec3;
  readonly forward: Vec3;
  readonly up: Vec3;
}

export interface RoutedGrabState {
  stickHeld: boolean;
  leverHeld: boolean;
  stickNotch: boolean;
  leverNotch: boolean;
  /** D5: Stick-hand roll twist turn axis (-1 left, 0 neutral, +1 right) written to `tool.axes[2]`. */
  twistAxis: number;
  readonly driveGlove: RoutedGlovePose;
  readonly toolGlove: RoutedGlovePose;
}

export interface RoutedInput {
  drive: PadLike | null;          // the hand that steers (left by default; right when left-handed; virtual drive in one-handed)
  tool: PadLike | null;           // the hand that cleans (right by default; left when left-handed; virtual tool in one-handed)
  hapticDrive: HapticPadLike | null;
  hapticTool: HapticPadLike | null;
  rays: UiRay[];                  // at most 4, pooled
  grips: { drive: GripPose | null; tool: GripPose | null };
  modality: InputModality;
  /** True for one frame when one-handed B/Y hold reaches SETTINGS_HOLD_SEC in city play (never uses drive.thumbstick). */
  pauseRequest: boolean;
  /** Number of usable controllers sampled this frame (0, 1, or 2). */
  controllerCount: number;
  /** Sprint 06: True only when a physical controller gamepad backs `drive` (never for neutral hand pads). */
  hasDriveController: boolean;
  /** Sprint 08: True when bare-hand table steering has a current valid non-yielding palm ready to drive. */
  canSteerAtTable: boolean;
  /** Physical hand of the active single controller (in one-handed mode, or when exactly 1 controller is present). */
  soloHand: 'left' | 'right' | null;
  /** Per-hand tracked joint and gesture state updated in-place every frame (D2). */
  readonly hands: { readonly left: HandState; readonly right: HandState };
  /** True while either tracked hand is pinching and its palm is not yielding to the Quest system gesture. */
  handSelect: boolean;
  /** True for one frame when a transient-pointer (look-and-pinch) confirmed card pinch releases. */
  cardReleasePulse: boolean;
  /** Sprint 07: True when a trigger/pinch rising edge arrived without an emitted ray for its initiating source. */
  triggerEdgeMissingRay: boolean;
  /** D4: Virtual stick/lever grab state, notch flags, and separate cab-frame glove poses (pooled). */
  readonly grab: RoutedGrabState;
}

/** Minimal slice of an XRInputSource read by the router (allows pure fakes in vitest). */
export interface RouterInputSourceLike extends InputSourceLike {
  readonly targetRayMode?: string;
  readonly targetRaySpace?: unknown;
  readonly gripSpace?: unknown;
  readonly gamepad?: (PadLike & HapticPadLike & { readonly mapping: string }) | null;
}

/** Minimal slice of an XRFrame read by the router (allows pure fakes in vitest). */
export interface RouterFrameLike extends HandFrameLike {
  getPose(space: unknown, baseSpace: unknown): { readonly transform: { readonly matrix: ArrayLike<number> } } | null | undefined;
}

interface MutablePadButton extends PadButtonLike {
  pressed: boolean;
  value: number;
}

const VIRTUAL_AXIS_COUNT = 4;
const VIRTUAL_BUTTON_COUNT = 6;
export const MAX_UI_RAYS = 4;

/** Reusable xr-standard virtual gamepad updated in-place each frame. */
export class VirtualPad implements PadLike {
  readonly axes: number[] = [0, 0, 0, 0];
  readonly buttons: MutablePadButton[] = Array.from({ length: VIRTUAL_BUTTON_COUNT }, () => ({
    pressed: false,
    value: 0,
  }));

  reset(): void {
    for (let i = 0; i < VIRTUAL_AXIS_COUNT; i++) this.axes[i] = 0;
    for (let i = 0; i < VIRTUAL_BUTTON_COUNT; i++) {
      const b = this.buttons[i];
      b.pressed = false;
      b.value = 0;
    }
  }

  copyFromGamepad(pad: PadLike): void {
    const srcAxes = pad.axes;
    for (let i = 0; i < VIRTUAL_AXIS_COUNT; i++) {
      const v = srcAxes[i];
      this.axes[i] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    }
    const srcButtons = pad.buttons;
    for (let i = 0; i < VIRTUAL_BUTTON_COUNT; i++) {
      const sb = srcButtons[i];
      const dst = this.buttons[i];
      if (sb) {
        dst.pressed = Boolean(sb.pressed);
        dst.value = typeof sb.value === 'number' && Number.isFinite(sb.value) ? sb.value : dst.pressed ? 1 : 0;
      } else {
        dst.pressed = false;
        dst.value = 0;
      }
    }
  }
}

export type OneHandedButtonMode = 'idle' | 'plain' | 'chord' | 'passthrough' | 'suppressed';

export interface OneHandedState {
  hadSource: boolean;
  fullLatched: boolean;
  prevStickClick: boolean;
  suppressStickClick: boolean;
  primaryMode: 'idle' | 'plain' | 'chord' | 'suppressed';
  secondaryMode: OneHandedButtonMode;
  secondaryHoldSec: number;
  secondaryPauseFired: boolean;
}

export function createOneHandedState(): OneHandedState {
  return {
    hadSource: false,
    fullLatched: false,
    prevStickClick: false,
    suppressStickClick: false,
    primaryMode: 'idle',
    secondaryMode: 'idle',
    secondaryHoldSec: 0,
    secondaryPauseFired: false,
  };
}

export function resetOneHandedState(state: OneHandedState): void {
  state.hadSource = false;
  state.fullLatched = false;
  state.prevStickClick = false;
  state.suppressStickClick = false;
  state.primaryMode = 'idle';
  state.secondaryMode = 'idle';
  state.secondaryHoldSec = 0;
  state.secondaryPauseFired = false;
}

/**
 * Pure one-handed controller mapper (D1). Fills both pooled virtual pads (`drive` & `tool`) from a
 * single physical controller with zero heap allocations:
 * - Stick: Drive; Grip + Stick sideways: Turn (`tool.axes[2]`).
 * - Trigger: Scrub / UI select (`tool.trigger`).
 * - A/X: Floss (`tool.primary`); Grip + A/X: Dye Scan (`drive.primary`). Latched on press so chords never double-fire.
 * - B/Y in city play: Grip + B/Y = Map (`drive.secondary`); tap release < 0.65 s = one-frame Surge (`tool.secondary`);
 *   hold >= 0.65 s = returns `true` once (`pauseRequest`), regardless of stick tilt (never sets `drive.thumbstick`).
 * - B/Y outside city play (flights & cards): goes straight through to `tool.secondary` so "Hold B to skip" sees it held;
 *   a press carried over from city play stays suppressed until released.
 * - Stick click: latches Full speed (`drive.squeeze`) on/off; never sets `drive.thumbstick`.
 */
export function mapOneHanded(
  raw: PadLike | null,
  state: OneHandedState,
  dt: number,
  inCityPlay: boolean,
  drive: VirtualPad,
  tool: VirtualPad,
): boolean {
  drive.reset();
  tool.reset();
  if (!raw) {
    resetOneHandedState(state);
    return false;
  }

  const rawX = typeof raw.axes[2] === 'number' && Number.isFinite(raw.axes[2]) ? raw.axes[2] : 0;
  const rawY = typeof raw.axes[3] === 'number' && Number.isFinite(raw.axes[3]) ? raw.axes[3] : 0;
  const grip = buttonDown(raw, XR_BUTTON.squeeze);
  const rawTrigger = buttonDown(raw, XR_BUTTON.trigger);
  const rawTrigBtn = raw.buttons[XR_BUTTON.trigger];
  const trigValue =
    rawTrigBtn && typeof rawTrigBtn.value === 'number' && Number.isFinite(rawTrigBtn.value)
      ? rawTrigBtn.value
      : rawTrigger
        ? 1
        : 0;
  const rawStickClick = buttonDown(raw, XR_BUTTON.thumbstick);
  const rawPrimary = buttonDown(raw, XR_BUTTON.primary);
  const rawSecondary = buttonDown(raw, XR_BUTTON.secondary);
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;

  if (!state.hadSource) {
    state.hadSource = true;
    if (rawPrimary) state.primaryMode = 'suppressed';
    if (rawSecondary) state.secondaryMode = 'suppressed';
    if (rawStickClick) {
      state.suppressStickClick = true;
      state.prevStickClick = true;
    }
  }

  // Stick: Drive without grip; Turn sideways with grip held.
  if (grip) {
    tool.axes[2] = rawX;
    tool.axes[3] = 0;
  } else {
    drive.axes[2] = rawX;
    drive.axes[3] = rawY;
  }

  // Trigger: Scrub / UI select.
  tool.buttons[XR_BUTTON.trigger].pressed = rawTrigger;
  tool.buttons[XR_BUTTON.trigger].value = trigValue;
  // Squeeze on virtual tool pad lets one-handed pull-to-floss detect a closed hand without triggering drive Full speed.
  tool.buttons[XR_BUTTON.squeeze].pressed = grip;
  tool.buttons[XR_BUTTON.squeeze].value = grip ? 1 : 0;

  // Primary (A or X): Floss plain, Dye Scan when gripped (latched per press so releasing grip mid-press never double-fires).
  if (!rawPrimary) {
    state.primaryMode = 'idle';
  } else {
    if (state.primaryMode === 'idle') {
      state.primaryMode = grip ? 'chord' : 'plain';
    }
    if (state.primaryMode === 'chord') {
      drive.buttons[XR_BUTTON.primary].pressed = true;
      drive.buttons[XR_BUTTON.primary].value = 1;
    } else if (state.primaryMode === 'plain') {
      tool.buttons[XR_BUTTON.primary].pressed = true;
      tool.buttons[XR_BUTTON.primary].value = 1;
    }
  }

  // Secondary (B or Y): direct passthrough in flights/cards; in city play: Grip+B/Y = Map, tap < 0.65 s = Surge on release, hold >= 0.65 s = Pause.
  let pauseRequest = false;
  if (!inCityPlay) {
    state.secondaryHoldSec = 0;
    state.secondaryPauseFired = false;
    if (!rawSecondary) {
      state.secondaryMode = 'idle';
    } else {
      // A press that began in city play (a Surge tap or the Map chord) is not a held "skip" when a
      // flight or card starts under it: it waits for release, as a flight's press does on the way back.
      if (state.secondaryMode === 'plain' || state.secondaryMode === 'chord') state.secondaryMode = 'suppressed';
      if (state.secondaryMode !== 'suppressed') {
        state.secondaryMode = 'passthrough';
        tool.buttons[XR_BUTTON.secondary].pressed = true;
        tool.buttons[XR_BUTTON.secondary].value = 1;
      }
    }
  } else if (!rawSecondary) {
    if (state.secondaryMode === 'plain' && !state.secondaryPauseFired) {
      tool.buttons[XR_BUTTON.secondary].pressed = true;
      tool.buttons[XR_BUTTON.secondary].value = 1;
    }
    state.secondaryMode = 'idle';
    state.secondaryHoldSec = 0;
    state.secondaryPauseFired = false;
  } else {
    if (state.secondaryMode === 'passthrough') {
      state.secondaryMode = 'suppressed';
      state.secondaryHoldSec = 0;
      state.secondaryPauseFired = false;
    } else if (state.secondaryMode === 'idle') {
      state.secondaryMode = grip ? 'chord' : 'plain';
      state.secondaryHoldSec = 0;
      state.secondaryPauseFired = false;
    }
    if (state.secondaryMode === 'chord') {
      drive.buttons[XR_BUTTON.secondary].pressed = true;
      drive.buttons[XR_BUTTON.secondary].value = 1;
    } else if (state.secondaryMode === 'plain') {
      state.secondaryHoldSec += safeDt;
      if (!state.secondaryPauseFired && state.secondaryHoldSec >= SETTINGS_HOLD_SEC - 1e-9) {
        state.secondaryPauseFired = true;
        state.secondaryMode = 'suppressed';
        pauseRequest = true;
      }
    }
  }

  // Stick click: toggle Full speed latch (`drive.squeeze`); never forward `drive.thumbstick`.
  if (!rawStickClick) {
    state.suppressStickClick = false;
    state.prevStickClick = false;
  } else {
    if (!state.prevStickClick && !state.suppressStickClick) {
      state.fullLatched = !state.fullLatched;
    }
    state.prevStickClick = true;
  }
  if (state.fullLatched) {
    drive.buttons[XR_BUTTON.squeeze].pressed = true;
    drive.buttons[XR_BUTTON.squeeze].value = 1;
  }

  return pauseRequest;
}

/**
 * Classifies an XRInputSource in the exact B2 order:
 * 1. `transient-pointer` first (Vision Pro look-and-pinch)
 * 2. `source.hand` second (WebXR hand tracking)
 * 3. `gamepad` third — strictly filtered by `isUsableController`, so a Quest tracked hand that
 *    exposes a gamepad without `source.hand` (when `hand-tracking` was not requested or refused)
 *    is never mistaken for a controller.
 */
export function classifyInputSource(source: RouterInputSourceLike): ClassifiedSourceKind {
  if (source.targetRayMode === 'transient-pointer') return 'transient-pointer';
  if (source.hand) return 'hand';
  if (isUsableController(source)) return 'controller';
  return 'ignored';
}

export function writeWorldOrigin(rigWorld: Mat4, pose: Mat4, out: Vec3): Vec3 {
  const px = pose[12];
  const py = pose[13];
  const pz = pose[14];
  out.x = rigWorld[0] * px + rigWorld[4] * py + rigWorld[8] * pz + rigWorld[12];
  out.y = rigWorld[1] * px + rigWorld[5] * py + rigWorld[9] * pz + rigWorld[13];
  out.z = rigWorld[2] * px + rigWorld[6] * py + rigWorld[10] * pz + rigWorld[14];
  return out;
}

/** Computes board-plane intersection from an already-transformed world/cartridge ray into `out` (matches `aimOnBoard`). */
export function aimOnBoardFromRay(
  ray: Ray | null,
  planeY: number,
  worldWidth: number,
  worldDepth: number,
  out: Vec2,
): Vec2 | null {
  if (!ray) return null;
  const dy = ray.direction.y;
  if (Math.abs(dy) < 1e-9) return null;
  const t = (planeY - ray.origin.y) / dy;
  if (!(t > 0)) return null;
  const hx = ray.origin.x + ray.direction.x * t;
  const hz = ray.origin.z + ray.direction.z * t;
  if (hx < 0 || hz < 0 || hx > worldWidth || hz > worldDepth) return null;
  out.x = hx;
  out.z = hz;
  return out;
}

/**
 * Picks the UI ray for card pointing: leading hand (`rays[0]`) first; when `cardOpen` is true and the
 * leading hand is neither pulling its trigger nor hitting the card, falls back to another hitting ray
 * so either hand can hover before pulling its trigger.
 */
export function selectCardRay(
  rays: readonly UiRay[],
  cardOpen: boolean,
  hitsCard: (ray: UiRay) => boolean,
): UiRay | null {
  const n = rays.length;
  if (n === 0) return null;
  const lead = rays[0];
  if (n === 1 || lead.selecting || !cardOpen) return lead;
  if (hitsCard(lead)) return lead;
  for (let i = 1; i < n; i++) {
    if (hitsCard(rays[i])) return rays[i];
  }
  return lead;
}

function writeWorldAxis(rigWorld: Mat4, dx: number, dy: number, dz: number, out: Vec3): void {
  const x = rigWorld[0] * dx + rigWorld[4] * dy + rigWorld[8] * dz;
  const y = rigWorld[1] * dx + rigWorld[5] * dy + rigWorld[9] * dz;
  const z = rigWorld[2] * dx + rigWorld[6] * dy + rigWorld[10] * dz;
  const len = Math.hypot(x, y, z) || 1;
  out.x = x / len || 0;
  out.y = y / len || 0;
  out.z = z / len || 0;
}

function createGripPose(): GripPose {
  return {
    position: { x: 0, y: 0, z: 0 },
    forward: { x: 0, y: 0, z: -1 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    refMatrix: new Float32Array(16),
  };
}

function writeGripPose(rigWorld: Mat4, pose: Mat4, out: GripPose): void {
  for (let i = 0; i < 16; i++) out.refMatrix[i] = pose[i] ?? 0;
  writeWorldOrigin(rigWorld, pose, out.position);
  writeWorldAxis(rigWorld, -pose[8], -pose[9], -pose[10], out.forward);
  writeWorldAxis(rigWorld, pose[0], pose[1], pose[2], out.right);
  writeWorldAxis(rigWorld, pose[4], pose[5], pose[6], out.up);
}

interface SourceRecord {
  id: number;
  lastHand: RayHand;
  prevSelecting: boolean;
}

function createRoutedGlovePose(): RoutedGlovePose {
  return {
    visible: false,
    snapped: false,
    alpha: 0,
    fingers: 'open',
    controller: false,
    position: { x: 0, y: 0, z: 0 },
    forward: { x: 0, y: 0, z: -1 },
    up: { x: 0, y: 1, z: 0 },
  };
}

/** A tracked index fingertip this far from the middle of the palm is stretched out, metres. */
const INDEX_OUT_M = 0.075;

/** What a glove's fingers do: closed with its own controller's grip or trigger, and on a tracked hand what that hand does. */
function gloveFingersFor(controller: boolean, closed: boolean, trigger: boolean, hand: HandState): GlovePose {
  if (controller) return closed || trigger ? 'grip' : 'open';
  if (hand.pinching) return 'hold';
  if (!closed) return 'open';
  const tip = hand.indexTip.position;
  const palm = hand.palm.position;
  const out = hand.indexTip.valid && Math.hypot(tip.x - palm.x, tip.y - palm.y, tip.z - palm.z) > INDEX_OUT_M;
  return out ? 'point' : 'grip';
}

function clearRoutedGlovePose(g: RoutedGlovePose): void {
  g.visible = false;
  g.snapped = false;
  g.alpha = 0;
  g.position.x = g.position.y = g.position.z = 0;
}

export type PinchKind = 'card' | 'gap' | 'free';

/**
 * J1: Look-and-pinch state machine for WebXR `transient-pointer` sources (Vision Pro).
 * - Decided once at `selectstart` via `classify(ray)`.
 * - `'card'`: fires one trigger pulse on `select`+`selectend` release; never steers even if card closes mid-pinch.
 * - `'gap'`: tap shorter than `pinchTapMaxSec` with hand travel under `pinchMoveCm` fires floss on release.
 * - `'free'`: steers once hand moves `>= pinchMoveCm` and brushes while held.
 * - Second simultaneous pinch only brushes (never steals steering).
 * - Cancelled pinch (`selectend` with no prior `select`) clears cleanly with zero actions.
 * - Clears start positions immediately on release / reset (Rule 6).
 */
export class PinchGesture {
  private primary: object | null = null;
  private secondary: object | null = null;
  private kind: PinchKind = 'free';
  private startSec = 0;
  // Rule 6: track incremental hand displacement (`offset` + current-frame `prev`), never keeping a fixed start coordinate over a long hold.
  private offsetX = 0;
  private offsetY = 0;
  private offsetZ = 0;
  private prevX = 0;
  private prevY = 0;
  private prevZ = 0;
  private hasPrev = false;
  private sawSelect = false;
  private steering = false;
  private maxTravelM = 0;

  private rayValid = false;
  private readonly rayOrigin: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly rayDir: Vec3 = { x: 0, y: 0, z: -1 };

  stickX = 0;
  stickY = 0;
  brush = false;
  flossPulse = false;
  cardReleasePulse = false;

  get isActive(): boolean {
    return this.primary !== null || this.secondary !== null;
  }

  get hasRay(): boolean {
    return this.rayValid;
  }

  get activeRayOrigin(): Readonly<Vec3> {
    return this.rayOrigin;
  }

  get activeRayDirection(): Readonly<Vec3> {
    return this.rayDir;
  }

  get primarySource(): object | null {
    return this.primary;
  }

  onSelectStart(
    source: object,
    pose: ArrayLike<number> | null,
    rigWorld: Mat4,
    handPos: Readonly<Vec3> | null,
    tSec: number,
    classify: (ray: { readonly origin: Vec3; readonly direction: Vec3 } | null) => PinchKind,
  ): void {
    if (this.primary === null) {
      this.primary = source;
      this.startSec = tSec;
      this.sawSelect = false;
      this.steering = false;
      this.maxTravelM = 0;
      this.stickX = 0;
      this.stickY = 0;
      this.cardReleasePulse = false;
      this.flossPulse = false;
      if (pose) {
        writeWorldOrigin(rigWorld, pose, this.rayOrigin);
        writeWorldAxis(rigWorld, -(pose[8] ?? 0), -(pose[9] ?? 0), -(pose[10] ?? 1), this.rayDir);
        this.rayValid = true;
      } else {
        this.rayValid = false;
      }
      this.offsetX = 0;
      this.offsetY = 0;
      this.offsetZ = 0;
      if (handPos && Number.isFinite(handPos.x) && Number.isFinite(handPos.y) && Number.isFinite(handPos.z)) {
        this.prevX = handPos.x;
        this.prevY = handPos.y;
        this.prevZ = handPos.z;
        this.hasPrev = true;
      } else if (pose && Number.isFinite(pose[12] ?? NaN) && Number.isFinite(pose[13] ?? NaN) && Number.isFinite(pose[14] ?? NaN)) {
        this.prevX = pose[12]!;
        this.prevY = pose[13]!;
        this.prevZ = pose[14]!;
        this.hasPrev = true;
      } else {
        this.prevX = 0;
        this.prevY = 0;
        this.prevZ = 0;
        this.hasPrev = false;
      }
      this.kind = classify(this.rayValid ? { origin: this.rayOrigin, direction: this.rayDir } : null);
      this.brush = this.kind === 'free';
    } else if (this.secondary === null && source !== this.primary) {
      // Second hand's pinch only brushes; never steals steering or cancels primary.
      this.secondary = source;
      this.brush = true;
    }
  }

  onSelect(source: object): void {
    if (source === this.primary) this.sawSelect = true;
  }

  private expireRay(nowSec: number): void {
    if (!this.rayValid || nowSec - this.startSec < 1) return;
    this.rayValid = false;
    this.rayOrigin.x = this.rayOrigin.y = this.rayOrigin.z = 0;
    this.rayDir.x = this.rayDir.y = 0;
    this.rayDir.z = -1;
  }

  onSelectEnd(source: object, tSec: number): void {
    if (source === this.secondary) {
      this.secondary = null;
      this.brush = this.primary !== null && this.kind === 'free';
      return;
    }
    if (source !== this.primary) return;

    this.expireRay(tSec);
    const dur = Math.max(0, tSec - this.startSec);
    const moveM = TUNING.pinchMoveCm.value / 100;
    const tapMax = TUNING.pinchTapMaxSec.value;
    if (this.sawSelect) {
      if (this.kind === 'card' && this.rayValid) {
        this.cardReleasePulse = true;
      } else if (this.kind === 'gap' && dur <= tapMax && this.maxTravelM < moveM) {
        this.flossPulse = true;
      }
    }
    this.primary = null;
    this.kind = 'free';
    this.sawSelect = false;
    this.steering = false;
    this.stickX = 0;
    this.stickY = 0;
    this.maxTravelM = 0;
    this.offsetX = this.offsetY = this.offsetZ = 0;
    this.prevX = this.prevY = this.prevZ = 0;
    this.hasPrev = false;
    if (!this.cardReleasePulse && !this.flossPulse) {
      this.rayValid = false;
      this.rayOrigin.x = this.rayOrigin.y = this.rayOrigin.z = 0;
      this.rayDir.x = this.rayDir.y = 0;
      this.rayDir.z = -1;
    }
    this.brush = this.secondary !== null;
  }

  frame(handPos: Readonly<Vec3> | null, tSec: number, calibYaw = 0): void {
    if (!this.primary) {
      this.stickX = 0;
      this.stickY = 0;
      this.brush = this.secondary !== null;
      return;
    }
    this.expireRay(tSec);
    if (handPos && Number.isFinite(handPos.x) && Number.isFinite(handPos.y) && Number.isFinite(handPos.z)) {
      if (this.hasPrev) {
        this.offsetX += handPos.x - this.prevX;
        this.offsetY += handPos.y - this.prevY;
        this.offsetZ += handPos.z - this.prevZ;
      }
      this.prevX = handPos.x;
      this.prevY = handPos.y;
      this.prevZ = handPos.z;
      this.hasPrev = true;
    } else {
      // Rule 6: clear retained hand position immediately when tracking disappears.
      this.prevX = 0;
      this.prevY = 0;
      this.prevZ = 0;
      this.hasPrev = false;
    }
    const c = Math.cos(-calibYaw);
    const s = Math.sin(-calibYaw);
    const dx = this.offsetX * c + this.offsetZ * s;
    const dy = this.offsetY;
    const dz = -this.offsetX * s + this.offsetZ * c;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > this.maxTravelM) this.maxTravelM = dist;

    if (this.kind !== 'free') {
      // Card or gap pinch never steers (even if a card closes mid-pinch).
      this.stickX = 0;
      this.stickY = 0;
      this.brush = this.secondary !== null;
      return;
    }
    const moveM = TUNING.pinchMoveCm.value / 100;
    if (!this.steering && dist >= moveM) this.steering = true;
    if (this.steering) {
      const fullM = Math.max(moveM + 0.01, 0.06);
      this.stickX = Math.max(-1, Math.min(1, dx / fullM));
      this.stickY = Math.max(-1, Math.min(1, dz / fullM));
    } else {
      this.stickX = 0;
      this.stickY = 0;
    }
    this.brush = true;
  }

  expire(nowSec: number): void {
    this.expireRay(nowSec);
    if (!this.rayValid && this.primary === null) {
      this.cardReleasePulse = false;
    }
  }

  consumePulses(): void {
    const hadPulse = this.flossPulse || this.cardReleasePulse;
    this.flossPulse = false;
    this.cardReleasePulse = false;
    if (hadPulse && this.primary === null) {
      this.rayValid = false;
      this.rayOrigin.x = this.rayOrigin.y = this.rayOrigin.z = 0;
      this.rayDir.x = this.rayDir.y = 0;
      this.rayDir.z = -1;
    }
  }

  reset(): void {
    this.primary = null;
    this.secondary = null;
    this.kind = 'free';
    this.startSec = 0;
    this.offsetX = this.offsetY = this.offsetZ = 0;
    this.prevX = this.prevY = this.prevZ = 0;
    this.hasPrev = false;
    this.sawSelect = false;
    this.steering = false;
    this.maxTravelM = 0;
    this.rayValid = false;
    this.rayOrigin.x = this.rayOrigin.y = this.rayOrigin.z = 0;
    this.rayDir.x = this.rayDir.y = 0;
    this.rayDir.z = -1;
    this.stickX = 0;
    this.stickY = 0;
    this.brush = false;
    this.flossPulse = false;
    this.cardReleasePulse = false;
  }
}

export class InputRouter {
  private readonly drivePad = new VirtualPad();
  private readonly toolPad = new VirtualPad();
  private readonly driveGrip = createGripPose();
  private readonly toolGrip = createGripPose();
  private readonly rayPool: UiRay[] = Array.from({ length: MAX_UI_RAYS }, () => ({
    id: 0,
    hand: 'none' as RayHand,
    origin: { x: 0, y: 0, z: 0 },
    direction: { x: 0, y: 0, z: -1 },
    selecting: false,
    justSelected: false,
  }));
  private readonly activeRays: UiRay[] = [];
  private readonly gripsOut: { drive: GripPose | null; tool: GripPose | null } = {
    drive: null,
    tool: null,
  };
  private readonly handTracker = new HandTracker();
  private readonly handsOut: { readonly left: HandState; readonly right: HandState } = {
    left: this.handTracker.getState('left'),
    right: this.handTracker.getState('right'),
  };
  private readonly grabOut: RoutedGrabState = {
    stickHeld: false,
    leverHeld: false,
    stickNotch: false,
    leverNotch: false,
    twistAxis: 0,
    driveGlove: createRoutedGlovePose(),
    toolGlove: createRoutedGlovePose(),
  };
  private readonly out: RoutedInput = {
    drive: null,
    tool: null,
    hapticDrive: null,
    hapticTool: null,
    rays: this.activeRays,
    grips: this.gripsOut,
    modality: 'none',
    pauseRequest: false,
    controllerCount: 0,
    hasDriveController: false,
    canSteerAtTable: false,
    soloHand: null,
    hands: this.handsOut,
    handSelect: false,
    cardReleasePulse: false,
    triggerEdgeMissingRay: false,
    grab: this.grabOut,
  };

  private readonly prefs: RouterPrefs = { hand: 'right', oneHanded: false };
  private readonly oneHandedState: OneHandedState = createOneHandedState();
  private lastOneHandedSource: RouterInputSourceLike | null = null;
  private frameDt = 0;
  private sampleNowSec: number | null = null;
  private inCityPlay = true;
  private readonly headRefScratch: Vec3 = { x: 0, y: 0, z: 0 };
  private hasHeadRef = false;

  // D4 + D5: Cab-frame virtual stick/lever grab, twist turn, and tool-hand pinch state (all pooled, zero allocs).
  private hasCabCalib = false;
  private cabGrabEnabled = false;
  private gapOffered = false;
  // Sprint 08: Table-only bare-hand grab & one-handed gesture latch state (all pooled, zero allocs).
  private tableGrabEnabled = false;
  private tableUiBlockedDrive = false;
  private tableUiBlockedTool = false;
  private readonly tableCalibScratch: CabCalibration = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly tablePalmLocalScratch: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly tableDriveGrabState: GrabState = createGrabState();
  private readonly tableDriveGrabRes: GrabResult = createGrabResult();
  private tableOneHandSide: 'left' | 'right' | null = null;
  private tableOneHandLatch: 'none' | 'grab' | 'pinch' = 'none';
  private readonly cabCalibScratch: CabCalibration = { x: 0, y: 1.2, z: 0, yaw: 0 };
  private readonly stickPivotCab: Vec3 = { x: -0.4, y: -0.392, z: -0.34 };
  private readonly leverPivotCab: Vec3 = { x: 0.4, y: -0.378, z: -0.34 };
  private readonly stickGrabState: GrabState = createGrabState();
  private readonly leverGrabState: GrabState = createGrabState();
  private readonly stickGrabRes: GrabResult = createGrabResult();
  private readonly leverGrabRes: GrabResult = createGrabResult();
  private readonly stickTwistState: StickTwistState = createStickTwistState();
  private readonly toolPinchState: ToolPinchState = createToolPinchState();
  private readonly toolPinchRes: ToolPinchResult = createToolPinchResult();
  private readonly refPosScratch: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly refFwdScratch: Vec3 = { x: 0, y: 0, z: -1 };
  private readonly refUpScratch: Vec3 = { x: 0, y: 1, z: 0 };
  private readonly leftCabPos: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly leftCabFwd: Vec3 = { x: 0, y: 0, z: -1 };
  private readonly leftCabUp: Vec3 = { x: 0, y: 1, z: 0 };
  private readonly rightCabPos: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly rightCabFwd: Vec3 = { x: 0, y: 0, z: -1 };
  private readonly rightCabUp: Vec3 = { x: 0, y: 1, z: 0 };
  private leftPoseValid = false;
  private leftPoseAlpha = 0;
  private leftPoseClosed = false;
  private rightPoseValid = false;
  private rightPoseAlpha = 0;
  private rightPoseClosed = false;

  private readonly records = new WeakMap<object, SourceRecord>();
  private nextId = 1;
  private leadHand: 'left' | 'right' = 'right';
  private currentToolRay: UiRay | null = null;
  private lastRisingEdge = false;

  // Per-sample scratch slots reset inside sample() so indexed and iterable paths allocate zero closures/tuples.
  private candLeft: RouterInputSourceLike | null = null;
  private candLeftPose: ArrayLike<number> | null = null;
  private candRight: RouterInputSourceLike | null = null;
  private candRightPose: ArrayLike<number> | null = null;
  private candHandLeft: RouterInputSourceLike | null = null;
  private candHandLeftPose: ArrayLike<number> | null = null;
  private candHandRight: RouterInputSourceLike | null = null;
  private candHandRightPose: ArrayLike<number> | null = null;
  private seenController = false;
  private seenHand = false;
  private seenTransient = false;
  private candTransient: RouterInputSourceLike | null = null;
  private candTransientPose: ArrayLike<number> | null = null;
  readonly pinch = new PinchGesture();

  /** Updates handedness (`'right'` | `'left'`) and one-handed controller routing. */
  setPrefs(next: Readonly<RouterPrefs>): void {
    const handChanged = next.hand !== this.prefs.hand;
    const modeChanged = next.oneHanded !== this.prefs.oneHanded;
    if (!handChanged && !modeChanged) return;
    this.prefs.hand = next.hand;
    this.prefs.oneHanded = next.oneHanded;
    if (handChanged) {
      this.leadHand = this.prefs.hand;
    }
    this.releaseLatches();
    this.lastOneHandedSource = null;
  }

  /** Current router preferences (`hand` and `oneHanded`). */
  getPrefs(): Readonly<RouterPrefs> {
    return this.prefs;
  }

  /** Sets per-frame timing, city-play context, and optional head pose in XR ref metres before calling `sample(...)`. */
  beginFrame(dt: number, inCityPlay: boolean, headRef?: Readonly<Vec3> | null, nowSec?: number): void {
    this.frameDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.sampleNowSec = typeof nowSec === 'number' && Number.isFinite(nowSec) ? nowSec : null;
    this.inCityPlay = inCityPlay;
    if (headRef) {
      this.headRefScratch.x = headRef.x;
      this.headRefScratch.y = headRef.y;
      this.headRefScratch.z = headRef.z;
      this.hasHeadRef = true;
    } else {
      this.headRefScratch.x = 0;
      this.headRefScratch.y = 0;
      this.headRefScratch.z = 0;
      this.hasHeadRef = false;
    }
  }

  /** Sets cab-frame calibration, stick/lever grip pivots, and gap-offered flag for D4/D5 hand play (call before `sample`). */
  setCabGrab(
    enabled: boolean,
    calib?: Readonly<CabCalibration> | null,
    stickPivot?: Readonly<Vec3> | null,
    leverPivot?: Readonly<Vec3> | null,
    gapOffered = false,
  ): void {
    this.hasCabCalib = Boolean(calib);
    this.cabGrabEnabled = enabled && Boolean(calib);
    this.gapOffered = gapOffered;
    if (calib) {
      this.cabCalibScratch.x = calib.x;
      this.cabCalibScratch.y = calib.y;
      this.cabCalibScratch.z = calib.z;
      this.cabCalibScratch.yaw = calib.yaw;
    }
    if (stickPivot) {
      this.stickPivotCab.x = stickPivot.x;
      this.stickPivotCab.y = stickPivot.y;
      this.stickPivotCab.z = stickPivot.z;
    }
    if (leverPivot) {
      this.leverPivotCab.x = leverPivot.x;
      this.leverPivotCab.y = leverPivot.y;
      this.leverPivotCab.z = leverPivot.z;
    }
    if (!this.cabGrabEnabled) {
      releaseGrab(this.stickGrabState, true);
      releaseGrab(this.leverGrabState, true);
      resetStickTwistState(this.stickTwistState);
    }
  }

  /** Sprint 08: Enables bare-hand steering/tool mapping at the calibrated table with per-role UI blocking (zero allocations). */
  setTableGrab(enabled: boolean, calibYaw = 0, uiBlockedDrive = false, uiBlockedTool = uiBlockedDrive): void {
    this.tableGrabEnabled = enabled;
    this.tableUiBlockedDrive = uiBlockedDrive;
    this.tableUiBlockedTool = uiBlockedTool;
    this.tableCalibScratch.yaw = Number.isFinite(calibYaw) ? calibYaw : 0;
    if (!enabled || uiBlockedDrive) {
      releaseGrab(this.tableDriveGrabState, true);
      if (!enabled) {
        this.tableOneHandSide = null;
        this.tableOneHandLatch = 'none';
      }
    }
    if (!enabled || uiBlockedTool) {
      resetToolPinchState(this.toolPinchState);
    }
  }

  /** F3: Releases the virtual drive-stick grab (e.g. when both hands close together to pull floss). */
  releaseStickGrab(): boolean {
    resetStickTwistState(this.stickTwistState);
    const released = releaseGrab(this.stickGrabState, true);
    if (released) {
      this.grabOut.stickHeld = false;
      this.grabOut.driveGlove.snapped = false;
    }
    return released;
  }

  /** Zeroes the cached headset reference-space pose (called on pause/blur/session reset). */
  clearHeadPose(): void {
    this.headRefScratch.x = 0;
    this.headRefScratch.y = 0;
    this.headRefScratch.z = 0;
    this.hasHeadRef = false;
  }

  /** Clears one-handed latches, releases virtual stick/lever grabs, and suppresses held buttons until released. */
  releaseLatches(): void {
    const s = this.oneHandedState;
    s.fullLatched = false;
    s.secondaryHoldSec = 0;
    s.secondaryPauseFired = false;
    if (s.primaryMode !== 'idle') s.primaryMode = 'suppressed';
    if (s.secondaryMode !== 'idle') s.secondaryMode = 'suppressed';
    if (s.prevStickClick) s.suppressStickClick = true;
    releaseGrab(this.stickGrabState, true);
    releaseGrab(this.leverGrabState, true);
    releaseGrab(this.tableDriveGrabState, true);
    this.tableOneHandSide = null;
    this.tableOneHandLatch = 'none';
    resetStickTwistState(this.stickTwistState);
    resetToolPinchState(this.toolPinchState);
    this.clearHeadPose();
    this.pinch.reset();
    this.out.pauseRequest = false;
    this.out.cardReleasePulse = false;
  }

  /** Which hand currently leads UI pointing (the last hand to pull its trigger; tool hand by default). */
  get leadingHand(): 'left' | 'right' {
    return this.leadHand;
  }

  /** The active ray of the tool hand (right by default, left when left-handed), used for floss / street aim regardless of UI leadership. */
  get toolRay(): UiRay | null {
    return this.currentToolRay;
  }

  /** Resets the pooled RoutedInput when not presenting or while rig calibration is pending. */
  clear(): RoutedInput {
    for (let i = 0; i < this.rayPool.length; i++) {
      const r = this.rayPool[i];
      r.origin.x = r.origin.y = r.origin.z = 0;
      r.direction.x = r.direction.y = 0;
      r.direction.z = -1;
      r.selecting = false;
      r.justSelected = false;
    }
    this.driveGrip.refMatrix.fill(0);
    this.toolGrip.refMatrix.fill(0);
    const dg = this.driveGrip.position;
    const tg = this.toolGrip.position;
    dg.x = dg.y = dg.z = tg.x = tg.y = tg.z = 0;
    const rs = this.refPosScratch;
    const lc = this.leftCabPos;
    const rc = this.rightCabPos;
    rs.x = rs.y = rs.z = lc.x = lc.y = lc.z = rc.x = rc.y = rc.z = 0;
    this.candLeftPose = this.candRightPose = null;
    this.candHandLeftPose = this.candHandRightPose = null;
    this.candTransientPose = null;
    this.activeRays.length = 0;
    this.gripsOut.drive = null;
    this.gripsOut.tool = null;
    this.out.drive = null;
    this.out.tool = null;
    this.out.hapticDrive = null;
    this.out.hapticTool = null;
    this.out.modality = 'none';
    this.out.pauseRequest = false;
    this.out.controllerCount = 0;
    this.out.hasDriveController = false;
    this.out.canSteerAtTable = false;
    this.out.soloHand = null;
    this.out.handSelect = false;
    this.out.cardReleasePulse = false;
    this.out.triggerEdgeMissingRay = false;
    this.handsOut.left.justReturned = false;
    this.handsOut.right.justReturned = false;
    this.grabOut.stickHeld = false;
    this.grabOut.leverHeld = false;
    this.grabOut.stickNotch = false;
    this.grabOut.leverNotch = false;
    this.grabOut.twistAxis = 0;
    clearRoutedGlovePose(this.grabOut.driveGlove);
    clearRoutedGlovePose(this.grabOut.toolGlove);
    this.currentToolRay = null;
    return this.out;
  }

  /** Resets session-level pointer leadership, hand tracker, grabs, and latches when starting or ending a session. */
  resetSession(): void {
    this.leadHand = this.prefs.hand;
    resetOneHandedState(this.oneHandedState);
    releaseGrab(this.stickGrabState, false);
    releaseGrab(this.leverGrabState, false);
    releaseGrab(this.tableDriveGrabState, false);
    this.tableGrabEnabled = false;
    this.tableUiBlockedDrive = false;
    this.tableUiBlockedTool = false;
    this.tableOneHandSide = null;
    this.tableOneHandLatch = 'none';
    resetStickTwistState(this.stickTwistState);
    resetToolPinchState(this.toolPinchState);
    this.hasCabCalib = false;
    this.cabGrabEnabled = false;
    this.gapOffered = false;
    this.handTracker.reset();
    this.lastOneHandedSource = null;
    this.clearHeadPose();
    this.pinch.reset();
    this.clear();
  }

  private resolvePhysicalHandCab(
    side: 'left' | 'right',
    ctrlGripMat: ArrayLike<number> | null,
    ctrlSqueeze: boolean,
    handState: HandState,
  ): void {
    const posOut = side === 'left' ? this.leftCabPos : this.rightCabPos;
    const fwdOut = side === 'left' ? this.leftCabFwd : this.rightCabFwd;
    const upOut = side === 'left' ? this.leftCabUp : this.rightCabUp;
    let valid = false;
    let alpha = 0;
    let closed = false;

    if (ctrlGripMat) {
      this.refPosScratch.x = ctrlGripMat[12] ?? 0;
      this.refPosScratch.y = ctrlGripMat[13] ?? 0;
      this.refPosScratch.z = ctrlGripMat[14] ?? 0;
      this.refFwdScratch.x = -(ctrlGripMat[8] ?? 0);
      this.refFwdScratch.y = -(ctrlGripMat[9] ?? 0);
      this.refFwdScratch.z = -(ctrlGripMat[10] ?? -1);
      this.refUpScratch.x = ctrlGripMat[4] ?? 0;
      this.refUpScratch.y = ctrlGripMat[5] ?? 1;
      this.refUpScratch.z = ctrlGripMat[6] ?? 0;
      refPointToCab(this.refPosScratch, this.cabCalibScratch, posOut);
      refDirToCab(this.refFwdScratch, this.cabCalibScratch.yaw, fwdOut);
      refDirToCab(this.refUpScratch, this.cabCalibScratch.yaw, upOut);
      valid = true;
      alpha = 1;
      closed = ctrlSqueeze;
    } else if (handState.palm.valid && handState.gloveAlpha > 0.01) {
      refPointToCab(handState.palm.position, this.cabCalibScratch, posOut);
      refDirToCab(handState.palm.forward, this.cabCalibScratch.yaw, fwdOut);
      refDirToCab(handState.palm.up, this.cabCalibScratch.yaw, upOut);
      valid = true;
      alpha = handState.gloveAlpha;
      closed = handState.grabbing;
    }

    if (side === 'left') {
      this.leftPoseValid = valid;
      this.leftPoseAlpha = alpha;
      this.leftPoseClosed = closed;
    } else {
      this.rightPoseValid = valid;
      this.rightPoseAlpha = alpha;
      this.rightPoseClosed = closed;
    }
  }

  private updateCabGrabsAndGloves(
    leftHandState: HandState,
    rightHandState: HandState,
    leftCtrlMat: ArrayLike<number> | null,
    leftCtrlSqueeze: boolean,
    leftCtrlTrigger: boolean,
    rightCtrlMat: ArrayLike<number> | null,
    rightCtrlSqueeze: boolean,
    rightCtrlTrigger: boolean,
    inOneHandedMode: boolean,
  ): void {
    const driveIsLeft = this.prefs.hand !== 'left';
    const driveHasCtrl = driveIsLeft ? leftCtrlMat !== null : rightCtrlMat !== null;
    const toolHasCtrl = driveIsLeft ? rightCtrlMat !== null : leftCtrlMat !== null;
    const driveHandState = driveIsLeft ? leftHandState : rightHandState;
    const toolHandState = driveIsLeft ? rightHandState : leftHandState;

    const driveHandActive = driveHandState.tracked || (driveHandState.palm.valid && driveHandState.gloveAlpha > 0.01);
    const toolHandActive = toolHandState.tracked || (toolHandState.palm.valid && toolHandState.gloveAlpha > 0.01);

    // Sprint 08: Strict current tracked palm readiness for table steering (no faded poses, yields to system gestures).
    const leftTableReady =
      leftHandState.tracked && leftHandState.palm.valid && !leftHandState.palmYield && !leftHandState.pinchBlockedByYield;
    const rightTableReady =
      rightHandState.tracked && rightHandState.palm.valid && !rightHandState.palmYield && !rightHandState.pinchBlockedByYield;

    let effDriveHandState = driveHandState;
    let effToolHandState = toolHandState;
    let tableDriveReady = false;
    let tableToolReady = false;
    let suppressToolForGrab = false;
    let suppressGrabForPinch = false;

    if (this.inCityPlay && this.tableGrabEnabled && !this.hasCabCalib) {
      if (this.prefs.oneHanded) {
        const prefSide = this.prefs.hand;
        const altSide: 'left' | 'right' = prefSide === 'left' ? 'right' : 'left';
        const prefReady = prefSide === 'left' ? leftTableReady : rightTableReady;
        const altReady = altSide === 'left' ? leftTableReady : rightTableReady;
        if (this.tableOneHandSide !== null && this.tableOneHandLatch !== 'none') {
          const latchedReady = this.tableOneHandSide === 'left' ? leftTableReady : rightTableReady;
          if (!latchedReady) {
            this.tableOneHandSide = null;
            this.tableOneHandLatch = 'none';
          }
        }
        if (this.tableOneHandSide === null || this.tableOneHandLatch === 'none') {
          if (prefReady) this.tableOneHandSide = prefSide;
          else if (altReady) this.tableOneHandSide = altSide;
          else this.tableOneHandSide = null;
        }
        const chosen = this.tableOneHandSide;
        if (chosen !== null) {
          const chosenHand = chosen === 'left' ? leftHandState : rightHandState;
          effDriveHandState = chosenHand;
          effToolHandState = chosenHand;
          tableDriveReady = !driveHasCtrl && !this.out.hasDriveController;
          tableToolReady = !toolHasCtrl && !this.out.hapticTool && !this.out.hasDriveController;
          if (this.tableUiBlockedDrive || this.tableUiBlockedTool || (!chosenHand.grabbing && !chosenHand.pinching)) {
            this.tableOneHandLatch = 'none';
          } else if (this.tableOneHandLatch === 'none') {
            this.tableOneHandLatch = chosenHand.grabbing ? 'grab' : 'pinch';
          }
          if (this.tableOneHandLatch === 'grab') suppressToolForGrab = true;
          if (this.tableOneHandLatch === 'pinch') suppressGrabForPinch = true;
        } else {
          this.tableOneHandLatch = 'none';
        }
      } else {
        this.tableOneHandSide = null;
        this.tableOneHandLatch = 'none';
        tableDriveReady = !driveHasCtrl && !this.out.hasDriveController && (driveIsLeft ? leftTableReady : rightTableReady);
        tableToolReady = !toolHasCtrl && !this.out.hapticTool && (driveIsLeft ? rightTableReady : leftTableReady);
      }

      if (tableDriveReady) {
        this.out.canSteerAtTable = true;
        if (!this.out.drive) {
          this.drivePad.reset();
          this.out.drive = this.drivePad;
        }
        if (!this.tableUiBlockedDrive && !suppressGrabForPinch) {
          refPointToCab(effDriveHandState.palm.position, this.tableCalibScratch, this.tablePalmLocalScratch);
          const tRes = stepGrab(
            this.tableDriveGrabState,
            this.tablePalmLocalScratch,
            effDriveHandState.grabbing,
            this.tablePalmLocalScratch,
            this.frameDt,
            this.tableDriveGrabRes,
          );
          this.drivePad.axes[2] = tRes.tiltX;
          this.drivePad.axes[3] = tRes.tiltY;
        } else {
          releaseGrab(this.tableDriveGrabState, true);
        }
      } else {
        releaseGrab(this.tableDriveGrabState, true);
      }
    } else if (!this.hasCabCalib) {
      releaseGrab(this.tableDriveGrabState, true);
      this.tableOneHandSide = null;
      this.tableOneHandLatch = 'none';
    }

    // D5: When tracked hands are active during city play, expose neutral virtual pads even while
    // open/relaxed so QuestInput.holdUntilNeutral() unlocks cleanly instead of locking out the
    // player's first pinch or stick grab after resume/remount.
    if (this.inCityPlay && !driveHasCtrl && driveHandActive && !this.out.drive) {
      this.drivePad.reset();
      this.out.drive = this.drivePad;
    }
    if (this.inCityPlay && !toolHasCtrl && (toolHandActive || driveHandActive) && !this.out.tool) {
      this.toolPad.reset();
      this.out.tool = this.toolPad;
    }

    // D5 / Sprint 08: Tool hand pinch maps to Scrub (held) and Floss (quick pinch < quickPinchSec near an offered gap)
    // during city play whenever no controller occupies the tool hand and palm isn't yielding to Quest's system gesture.
    const toolPinchAllowed =
      this.inCityPlay &&
      !toolHasCtrl &&
      !this.tableUiBlockedTool &&
      !suppressToolForGrab &&
      (this.tableGrabEnabled && !this.hasCabCalib ? tableToolReady : toolHandActive) &&
      !effToolHandState.palmYield &&
      !effToolHandState.pinchBlockedByYield;
    if (toolPinchAllowed) {
      const pRes = stepToolHandPinch(
        this.toolPinchState,
        effToolHandState.pinching,
        this.gapOffered,
        this.frameDt,
        this.toolPinchRes,
      );
      if (pRes.scrub || pRes.floss) {
        if (!this.out.tool) {
          this.toolPad.reset();
          this.out.tool = this.toolPad;
        }
        if (pRes.scrub) {
          this.toolPad.buttons[XR_BUTTON.trigger].pressed = true;
          this.toolPad.buttons[XR_BUTTON.trigger].value = 1;
        }
        if (pRes.floss) {
          this.toolPad.buttons[XR_BUTTON.primary].pressed = true;
          this.toolPad.buttons[XR_BUTTON.primary].value = 1;
        }
      }
    } else {
      resetToolPinchState(this.toolPinchState);
    }

    if (!this.hasCabCalib) return;

    this.resolvePhysicalHandCab('left', leftCtrlMat, leftCtrlSqueeze, leftHandState);
    this.resolvePhysicalHandCab('right', rightCtrlMat, rightCtrlSqueeze, rightHandState);

    const driveValid = driveIsLeft ? this.leftPoseValid : this.rightPoseValid;
    const drivePos = driveIsLeft ? this.leftCabPos : this.rightCabPos;
    const driveFwd = driveIsLeft ? this.leftCabFwd : this.rightCabFwd;
    const driveUp = driveIsLeft ? this.leftCabUp : this.rightCabUp;
    const driveAlpha = driveIsLeft ? this.leftPoseAlpha : this.rightPoseAlpha;
    const driveClosed = driveIsLeft ? this.leftPoseClosed : this.rightPoseClosed;

    const toolValid = driveIsLeft ? this.rightPoseValid : this.leftPoseValid;
    const toolPos = driveIsLeft ? this.rightCabPos : this.leftCabPos;
    const toolFwd = driveIsLeft ? this.rightCabFwd : this.leftCabFwd;
    const toolUp = driveIsLeft ? this.rightCabUp : this.leftCabUp;
    const toolAlpha = driveIsLeft ? this.rightPoseAlpha : this.leftPoseAlpha;
    const toolClosed = driveIsLeft ? this.rightPoseClosed : this.leftPoseClosed;

    if (this.cabGrabEnabled) {
      const sRes = stepGrab(
        this.stickGrabState,
        driveValid ? drivePos : null,
        driveClosed,
        this.stickPivotCab,
        this.frameDt,
        this.stickGrabRes,
      );
      const lRes = stepGrab(
        this.leverGrabState,
        toolValid ? toolPos : null,
        toolClosed,
        this.leverPivotCab,
        this.frameDt,
        this.leverGrabRes,
      );
      const twistAxis = stepStickTwist(
        this.stickTwistState,
        driveValid ? driveFwd : null,
        driveValid ? driveUp : null,
        sRes.held,
      );
      this.grabOut.stickHeld = sRes.held;
      this.grabOut.leverHeld = lRes.held;
      this.grabOut.stickNotch = sRes.notch;
      this.grabOut.leverNotch = lRes.notch;
      this.grabOut.twistAxis = twistAxis;

      if (sRes.held) {
        if (!this.out.drive) {
          this.drivePad.reset();
          this.out.drive = this.drivePad;
        }
        // Expose a neutral tool pad while holding the stick so QuestInput clears any snap hold
        // even when the tool hand is lowered and untwisted.
        if (!this.out.tool) {
          this.toolPad.reset();
          this.out.tool = this.toolPad;
        }
        // Held stick replaces thumbstick steering (never adds to it).
        this.drivePad.axes[2] = sRes.tiltX;
        this.drivePad.axes[3] = sRes.tiltY;
        if (!inOneHandedMode) {
          this.drivePad.buttons[XR_BUTTON.squeeze].pressed = false;
          this.drivePad.buttons[XR_BUTTON.squeeze].value = 0;
        } else {
          this.toolPad.axes[2] = 0;
        }
      }

      if (twistAxis !== 0) {
        if (!this.out.tool) {
          this.toolPad.reset();
          this.out.tool = this.toolPad;
        }
        if (Math.abs(this.toolPad.axes[2]) < 0.15) {
          this.toolPad.axes[2] = twistAxis;
        }
      }

      if (lRes.held) {
        if (!this.out.tool) {
          this.toolPad.reset();
          this.out.tool = this.toolPad;
        }
        this.toolPad.buttons[XR_BUTTON.trigger].pressed = true;
        this.toolPad.buttons[XR_BUTTON.trigger].value = 1;
      }
    } else {
      // Keep prevClosed synced when open so releasing while a card is up re-arms grabbing cleanly.
      if (!driveClosed) this.stickGrabState.prevClosed = false;
      if (!toolClosed) this.leverGrabState.prevClosed = false;
      resetStickTwistState(this.stickTwistState);
      this.grabOut.stickHeld = false;
      this.grabOut.leverHeld = false;
      this.grabOut.stickNotch = false;
      this.grabOut.leverNotch = false;
      this.grabOut.twistAxis = 0;
    }

    const dg = this.grabOut.driveGlove;
    if (driveValid) {
      dg.visible = true;
      dg.snapped = this.grabOut.stickHeld;
      dg.alpha = driveAlpha;
      dg.controller = driveHasCtrl;
      dg.fingers = gloveFingersFor(driveHasCtrl, driveClosed, driveIsLeft ? leftCtrlTrigger : rightCtrlTrigger, driveHandState);
      dg.position.x = drivePos.x;
      dg.position.y = drivePos.y;
      dg.position.z = drivePos.z;
      dg.forward.x = driveFwd.x;
      dg.forward.y = driveFwd.y;
      dg.forward.z = driveFwd.z;
      dg.up.x = driveUp.x;
      dg.up.y = driveUp.y;
      dg.up.z = driveUp.z;
    } else {
      clearRoutedGlovePose(dg);
    }

    const tg = this.grabOut.toolGlove;
    if (toolValid) {
      tg.visible = true;
      tg.snapped = this.grabOut.leverHeld;
      tg.alpha = toolAlpha;
      tg.controller = toolHasCtrl;
      tg.fingers = gloveFingersFor(toolHasCtrl, toolClosed, driveIsLeft ? rightCtrlTrigger : leftCtrlTrigger, toolHandState);
      tg.position.x = toolPos.x;
      tg.position.y = toolPos.y;
      tg.position.z = toolPos.z;
      tg.forward.x = toolFwd.x;
      tg.forward.y = toolFwd.y;
      tg.forward.z = toolFwd.z;
      tg.up.x = toolUp.x;
      tg.up.y = toolUp.y;
      tg.up.z = toolUp.z;
    } else {
      clearRoutedGlovePose(tg);
    }
  }

  private getOrUpdateRecord(
    source: RouterInputSourceLike,
    hand: 'left' | 'right',
    selecting: boolean,
  ): SourceRecord {
    let rec = this.records.get(source as object);
    if (!rec) {
      rec = {
        id: this.nextId++,
        lastHand: hand,
        prevSelecting: selecting,
      };
      this.records.set(source as object, rec);
      this.lastRisingEdge = selecting;
      return rec;
    }
    const changedHand = rec.lastHand !== hand;
    rec.lastHand = hand;
    if (changedHand) {
      rec.prevSelecting = selecting;
      this.lastRisingEdge = false;
      return rec;
    }
    this.lastRisingEdge = selecting && !rec.prevSelecting;
    rec.prevSelecting = selecting;
    return rec;
  }

  private emitRaySlot(
    hand: 'left' | 'right' | 'none',
    rec: SourceRecord | null,
    pose: ArrayLike<number> | null,
    rigWorld: Mat4,
    selecting: boolean,
    justSelected = false,
    controller?: UiRay['controller'],
  ): UiRay | null {
    const poolIdx = this.activeRays.length;
    if (!rec || !pose || poolIdx >= MAX_UI_RAYS) return null;
    const slot = this.rayPool[poolIdx];
    slot.id = rec.id;
    slot.hand = hand;
    writeWorldOrigin(rigWorld, pose, slot.origin);
    writeWorldAxis(rigWorld, -pose[8], -pose[9], -pose[10], slot.direction);
    slot.selecting = selecting;
    slot.justSelected = justSelected;
    slot.controller = controller;
    this.activeRays.push(slot);
    return slot;
  }

  private considerSource(
    source: RouterInputSourceLike | undefined | null,
    frame: RouterFrameLike | null,
    space: unknown,
  ): void {
    if (!source) return;
    const kind = classifyInputSource(source);
    if (kind === 'transient-pointer') {
      this.seenTransient = true;
      const rayPose =
        frame && space && source.targetRaySpace
          ? frame.getPose(source.targetRaySpace, space)?.transform.matrix ?? null
          : null;
      if (this.candTransient === null || (this.candTransientPose === null && rayPose !== null)) {
        this.candTransient = source;
        this.candTransientPose = rayPose;
      }
      return;
    }
    if (kind === 'hand') {
      this.seenHand = true;
      const rayPose =
        frame && space && source.targetRaySpace
          ? frame.getPose(source.targetRaySpace, space)?.transform.matrix ?? null
          : null;
      if (source.handedness === 'left') {
        if (this.candHandLeft === null || (this.candHandLeftPose === null && rayPose !== null)) {
          this.candHandLeft = source;
          this.candHandLeftPose = rayPose;
        }
      } else if (source.handedness === 'right') {
        if (this.candHandRight === null || (this.candHandRightPose === null && rayPose !== null)) {
          this.candHandRight = source;
          this.candHandRightPose = rayPose;
        }
      }
      return;
    }
    if (kind !== 'controller') return;

    this.seenController = true;
    const rayPose =
      frame && space && source.targetRaySpace
        ? frame.getPose(source.targetRaySpace, space)?.transform.matrix ?? null
        : null;

    if (source.handedness === 'left') {
      if (this.candLeft === null || (this.candLeftPose === null && rayPose !== null)) {
        this.candLeft = source;
        this.candLeftPose = rayPose;
      }
    } else if (source.handedness === 'right') {
      if (this.candRight === null || (this.candRightPose === null && rayPose !== null)) {
        this.candRight = source;
        this.candRightPose = rayPose;
      }
    }
  }

  /**
   * Samples all XR input sources for one frame into the pooled RoutedInput.
   * Coordinates in `rays` and `grips` are transformed through `rigWorld` into cartridge/world space.
   */
  sample(
    sources: Iterable<RouterInputSourceLike> | null | undefined,
    frame: RouterFrameLike | null,
    space: unknown,
    rigWorld: Mat4,
  ): RoutedInput {
    this.clear();
    if (this.sampleNowSec !== null) this.pinch.expire(this.sampleNowSec);
    if (!sources) {
      this.pinch.consumePulses();
      return this.out;
    }

    this.candLeft = null;
    this.candLeftPose = null;
    this.candRight = null;
    this.candRightPose = null;
    this.candHandLeft = null;
    this.candHandLeftPose = null;
    this.candHandRight = null;
    this.candHandRightPose = null;
    this.seenController = false;
    this.seenHand = false;
    this.seenTransient = false;
    this.candTransient = null;
    this.candTransientPose = null;

    // Index XRInputSourceArray directly by length to avoid allocating an iterator per frame;
    // fall back to Iterable protocol for custom non-indexed iterables in tests.
    const arrayLike = sources as unknown as { readonly length?: number; readonly [i: number]: RouterInputSourceLike };
    if (typeof arrayLike.length === 'number') {
      const len = arrayLike.length;
      for (let i = 0; i < len; i++) {
        this.considerSource(arrayLike[i], frame, space);
      }
    } else {
      for (const source of sources) {
        this.considerSource(source, frame, space);
      }
    }

    if (this.seenController) this.out.modality = 'controllers';
    else if (this.seenHand) this.out.modality = 'hands';
    else if (this.seenTransient || this.pinch.isActive || this.pinch.flossPulse || this.pinch.cardReleasePulse) this.out.modality = 'gaze';
    else this.out.modality = 'none';

    // A look-and-pinch release pulse is fired and cleared by the gaze-only branch below. A frame that
    // lists a controller or a tracked hand never reaches that branch, so the pulse is dropped here
    // with the gaze ray kept for it: left armed, it would fire as a stale press on some later
    // gaze-only frame, and hold a gaze-derived ray past its one second (Rule 6).
    if (this.seenController || this.seenHand) this.pinch.consumePulses();

    const leftSource = this.candLeft as RouterInputSourceLike | null;
    const leftRayPose = this.candLeftPose as ArrayLike<number> | null;
    const rightSource = this.candRight as RouterInputSourceLike | null;
    const rightRayPose = this.candRightPose as ArrayLike<number> | null;
    const leftHandSource = this.candHandLeft as RouterInputSourceLike | null;
    const leftHandRayPose = this.candHandLeftPose as ArrayLike<number> | null;
    const rightHandSource = this.candHandRight as RouterInputSourceLike | null;
    const rightHandRayPose = this.candHandRightPose as ArrayLike<number> | null;
    this.candLeft = null;
    this.candLeftPose = null;
    this.candRight = null;
    this.candRightPose = null;
    this.candHandLeft = null;
    this.candHandLeftPose = null;
    this.candHandRight = null;
    this.candHandRightPose = null;

    // D2: Read tracked hands every frame, with or without controllers present, so switching mid-run or
    // using both at once keeps joint smoothing, loss fade-outs, and pinch rays seamless.
    const headRef = this.hasHeadRef ? this.headRefScratch : null;
    const leftHandState = this.handTracker.update('left', leftHandSource, frame, space, headRef, this.frameDt);
    const rightHandState = this.handTracker.update('right', rightHandSource, frame, space, headRef, this.frameDt);
    if (this.seenController) {
      // Wipe a hand's kept joints and filters immediately when the player switches that side to a controller (Rule 6).
      if (!leftHandSource && leftSource?.gamepad) this.handTracker.clearHand('left');
      if (!rightHandSource && rightSource?.gamepad) this.handTracker.clearHand('right');
    }
    const leftHandSelecting =
      leftHandState.pinching && !leftHandState.palmYield && !leftHandState.pinchBlockedByYield;
    const rightHandSelecting =
      rightHandState.pinching && !rightHandState.palmYield && !rightHandState.pinchBlockedByYield;
    this.out.handSelect = leftHandSelecting || rightHandSelecting;

    let leftHandRec: SourceRecord | null = null;
    let rightHandRec: SourceRecord | null = null;
    let leftHandEdge = false;
    let rightHandEdge = false;
    if (leftHandSource && leftHandState.tracked) {
      leftHandRec = this.getOrUpdateRecord(leftHandSource, 'left', leftHandSelecting);
      leftHandEdge = this.lastRisingEdge;
    }
    if (rightHandSource && rightHandState.tracked) {
      rightHandRec = this.getOrUpdateRecord(rightHandSource, 'right', rightHandSelecting);
      rightHandEdge = this.lastRisingEdge;
    }

    const leftIsTool = this.prefs.hand === 'left';
    const toolHandEdge = leftIsTool ? leftHandEdge : rightHandEdge;
    const driveHandEdge = leftIsTool ? rightHandEdge : leftHandEdge;

    if (!this.seenController) {
      if (this.prefs.oneHanded) {
        mapOneHanded(null, this.oneHandedState, this.frameDt, this.inCityPlay, this.drivePad, this.toolPad);
        this.lastOneHandedSource = null;
      }
      if (toolHandEdge) this.leadHand = leftIsTool ? 'left' : 'right';
      else if (driveHandEdge) this.leadHand = leftIsTool ? 'right' : 'left';
      if (!this.seenController && !this.seenHand && (this.seenTransient || this.pinch.isActive || this.pinch.flossPulse || this.pinch.cardReleasePulse)) {
        const transSource = this.candTransient;
        const transPose = this.candTransientPose;
        this.candTransient = null;
        this.candTransientPose = null;
        // Emit one UI ray for transient-pointer (no hover assumed).
        // Prefer the captured start ray while a pinch is active or firing its release pulse so release hits the target started on.
        if (this.pinch.hasRay && (this.pinch.isActive || this.pinch.flossPulse || this.pinch.cardReleasePulse) && this.activeRays.length < MAX_UI_RAYS) {
          const slot = this.rayPool[this.activeRays.length];
          slot.id = 0;
          slot.hand = 'none';
          slot.origin.x = this.pinch.activeRayOrigin.x;
          slot.origin.y = this.pinch.activeRayOrigin.y;
          slot.origin.z = this.pinch.activeRayOrigin.z;
          slot.direction.x = this.pinch.activeRayDirection.x;
          slot.direction.y = this.pinch.activeRayDirection.y;
          slot.direction.z = this.pinch.activeRayDirection.z;
          slot.selecting = this.pinch.isActive;
          slot.justSelected = this.pinch.cardReleasePulse;
          slot.controller = undefined;
          this.activeRays.push(slot);
          this.currentToolRay = slot;
        } else if (transSource && transPose) {
          const tRec = this.getOrUpdateRecord(transSource, 'right', this.pinch.isActive);
          this.currentToolRay = this.emitRaySlot('none', tRec, transPose, rigWorld, this.pinch.isActive, false);
        } else if (this.pinch.cardReleasePulse) {
          this.out.triggerEdgeMissingRay = true;
        }
        // Populate pooled pads ONLY while a pinch gesture is active or firing a release pulse.
        const anyDrive = this.pinch.stickX !== 0 || this.pinch.stickY !== 0;
        const anyTool = this.pinch.brush || this.pinch.flossPulse || this.pinch.cardReleasePulse;
        if (anyDrive || anyTool) {
          this.drivePad.reset();
          this.toolPad.reset();
          this.drivePad.axes[2] = this.pinch.stickX;
          this.drivePad.axes[3] = this.pinch.stickY;
          const trigOn = this.pinch.brush || this.pinch.cardReleasePulse;
          this.toolPad.buttons[XR_BUTTON.trigger].pressed = trigOn;
          this.toolPad.buttons[XR_BUTTON.trigger].value = trigOn ? 1 : 0;
          this.toolPad.buttons[XR_BUTTON.primary].pressed = this.pinch.flossPulse;
          this.toolPad.buttons[XR_BUTTON.primary].value = this.pinch.flossPulse ? 1 : 0;
          this.out.drive = this.drivePad;
          this.out.tool = this.toolPad;
          this.out.handSelect = this.pinch.cardReleasePulse;
          this.out.cardReleasePulse = this.pinch.cardReleasePulse;
        }
        this.pinch.consumePulses();
        return this.out;
      }
      // Sprint 07: Always consume any masked gaze card/gap pulse when a tracked hand wins this frame.
      this.pinch.consumePulses();
      if ((leftHandEdge && !leftHandRayPose) || (rightHandEdge && !rightHandRayPose)) {
        this.out.triggerEdgeMissingRay = true;
      }
      if (this.leadHand === 'left') {
        const leftRay = this.emitRaySlot('left', leftHandRec, leftHandRayPose, rigWorld, leftHandSelecting, leftHandEdge);
        const rightRay = this.emitRaySlot('right', rightHandRec, rightHandRayPose, rigWorld, rightHandSelecting, rightHandEdge);
        this.currentToolRay = leftIsTool ? leftRay : rightRay;
      } else {
        const rightRay = this.emitRaySlot('right', rightHandRec, rightHandRayPose, rigWorld, rightHandSelecting, rightHandEdge);
        const leftRay = this.emitRaySlot('left', leftHandRec, leftHandRayPose, rigWorld, leftHandSelecting, leftHandEdge);
        this.currentToolRay = leftIsTool ? leftRay : rightRay;
      }
      this.updateCabGrabsAndGloves(leftHandState, rightHandState, null, false, false, null, false, false, false);
      return this.out;
    }

    // Sprint 07: Always consume any masked gaze card/gap pulse when a controller wins this frame.
    this.pinch.consumePulses();

    const leftPresent = Boolean(leftSource && leftSource.gamepad);
    const rightPresent = Boolean(rightSource && rightSource.gamepad);
    const controllerCount = (leftPresent ? 1 : 0) + (rightPresent ? 1 : 0);
    this.out.controllerCount = controllerCount;

    if (this.prefs.oneHanded) {
      // One-handed: use whichever controller is present; when both are present, use prefs.hand.
      let activeSource: RouterInputSourceLike | null = null;
      let activeRayPose: ArrayLike<number> | null = null;
      let activeHand: 'left' | 'right' | null = null;
      if (this.prefs.hand === 'left') {
        if (leftPresent) {
          activeSource = leftSource;
          activeRayPose = leftRayPose;
          activeHand = 'left';
        } else if (rightPresent) {
          activeSource = rightSource;
          activeRayPose = rightRayPose;
          activeHand = 'right';
        }
      } else {
        if (rightPresent) {
          activeSource = rightSource;
          activeRayPose = rightRayPose;
          activeHand = 'right';
        } else if (leftPresent) {
          activeSource = leftSource;
          activeRayPose = leftRayPose;
          activeHand = 'left';
        }
      }

      if (!activeSource || !activeSource.gamepad || !activeHand) {
        mapOneHanded(null, this.oneHandedState, this.frameDt, this.inCityPlay, this.drivePad, this.toolPad);
        this.lastOneHandedSource = null;
        if (this.leadHand === 'left') {
          this.emitRaySlot('left', leftHandRec, leftHandRayPose, rigWorld, leftHandSelecting, leftHandEdge);
          this.emitRaySlot('right', rightHandRec, rightHandRayPose, rigWorld, rightHandSelecting, rightHandEdge);
        } else {
          this.emitRaySlot('right', rightHandRec, rightHandRayPose, rigWorld, rightHandSelecting, rightHandEdge);
          this.emitRaySlot('left', leftHandRec, leftHandRayPose, rigWorld, leftHandSelecting, leftHandEdge);
        }
        if ((leftHandEdge && !leftHandRayPose) || (rightHandEdge && !rightHandRayPose)) {
          this.out.triggerEdgeMissingRay = true;
        }
        this.updateCabGrabsAndGloves(leftHandState, rightHandState, null, false, false, null, false, false, true);
        return this.out;
      }

      if (this.lastOneHandedSource !== activeSource) {
        resetOneHandedState(this.oneHandedState);
        this.lastOneHandedSource = activeSource;
      }

      this.out.soloHand = activeHand;
      this.out.pauseRequest = mapOneHanded(
        activeSource.gamepad,
        this.oneHandedState,
        this.frameDt,
        this.inCityPlay,
        this.drivePad,
        this.toolPad,
      );
      this.out.drive = this.drivePad;
      this.out.hasDriveController = true;
      this.out.tool = this.toolPad;
      this.out.hapticDrive = activeSource.gamepad;
      this.out.hapticTool = activeSource.gamepad;

      const selecting = buttonDown(this.toolPad, XR_BUTTON.trigger);
      const rec = this.getOrUpdateRecord(activeSource, activeHand, selecting);
      const activeEdge = this.lastRisingEdge;
      const gripPose =
        frame && space && activeSource.gripSpace
          ? frame.getPose(activeSource.gripSpace, space)?.transform.matrix ?? null
          : null;
      if (gripPose) {
        writeGripPose(rigWorld, gripPose, this.toolGrip);
        writeGripPose(rigWorld, gripPose, this.driveGrip);
        this.gripsOut.tool = this.toolGrip;
        this.gripsOut.drive = this.driveGrip;
      }
      if (activeEdge) this.leadHand = activeHand;
      else if (toolHandEdge) this.leadHand = leftIsTool ? 'left' : 'right';
      else if (driveHandEdge) this.leadHand = leftIsTool ? 'right' : 'left';
      else if (!leftHandRec && !rightHandRec) this.leadHand = activeHand;

      if ((activeEdge && !activeRayPose) || (leftHandEdge && !leftHandRayPose) || (rightHandEdge && !rightHandRayPose)) {
        this.out.triggerEdgeMissingRay = true;
      }
      if (this.leadHand === activeHand) {
        this.currentToolRay = this.emitRaySlot(activeHand, rec, activeRayPose, rigWorld, selecting, activeEdge, 'tool');
        this.emitRaySlot('left', leftHandRec, leftHandRayPose, rigWorld, leftHandSelecting, leftHandEdge);
        this.emitRaySlot('right', rightHandRec, rightHandRayPose, rigWorld, rightHandSelecting, rightHandEdge);
      } else {
        if (this.leadHand === 'left') {
          this.emitRaySlot('left', leftHandRec, leftHandRayPose, rigWorld, leftHandSelecting, leftHandEdge);
          this.currentToolRay = this.emitRaySlot(activeHand, rec, activeRayPose, rigWorld, selecting, activeEdge, 'tool');
          this.emitRaySlot('right', rightHandRec, rightHandRayPose, rigWorld, rightHandSelecting, rightHandEdge);
        } else {
          this.emitRaySlot('right', rightHandRec, rightHandRayPose, rigWorld, rightHandSelecting, rightHandEdge);
          this.currentToolRay = this.emitRaySlot(activeHand, rec, activeRayPose, rigWorld, selecting, activeEdge, 'tool');
          this.emitRaySlot('left', leftHandRec, leftHandRayPose, rigWorld, leftHandSelecting, leftHandEdge);
        }
      }
      const activeSqueeze = buttonDown(activeSource.gamepad, XR_BUTTON.squeeze);
      this.updateCabGrabsAndGloves(
        leftHandState,
        rightHandState,
        activeHand === 'left' ? gripPose : null,
        activeHand === 'left' ? activeSqueeze : false,
        activeHand === 'left' ? selecting : false,
        activeHand === 'right' ? gripPose : null,
        activeHand === 'right' ? activeSqueeze : false,
        activeHand === 'right' ? selecting : false,
        true,
      );
      return this.out;
    }

    // Two-handed: tool is prefs.hand ('right' by default, 'left' when left-handed), drive is the other hand.
    if (controllerCount === 1) {
      this.out.soloHand = leftPresent ? 'left' : 'right';
    }
    const driveHand: 'left' | 'right' = leftIsTool ? 'right' : 'left';
    const toolHand: 'left' | 'right' = leftIsTool ? 'left' : 'right';
    const driveSource = leftIsTool ? rightSource : leftSource;
    const driveRayPose = leftIsTool ? rightRayPose : leftRayPose;
    const toolSource = leftIsTool ? leftSource : rightSource;
    const toolRayPose = leftIsTool ? leftRayPose : rightRayPose;

    let driveSelecting = false;
    let toolSelecting = false;
    let driveRec: SourceRecord | null = null;
    let toolRec: SourceRecord | null = null;
    let driveEdge = false;
    let toolEdge = false;

    let driveGripMat: ArrayLike<number> | null = null;
    let driveSqueeze = false;
    let toolGripMat: ArrayLike<number> | null = null;
    let toolSqueeze = false;

    if (driveSource && driveSource.gamepad) {
      this.drivePad.copyFromGamepad(driveSource.gamepad);
      this.out.drive = this.drivePad;
      this.out.hasDriveController = true;
      this.out.hapticDrive = driveSource.gamepad;
      driveSelecting = buttonDown(this.drivePad, XR_BUTTON.trigger);
      driveSqueeze = buttonDown(this.drivePad, XR_BUTTON.squeeze);
      driveRec = this.getOrUpdateRecord(driveSource, driveHand, driveSelecting);
      driveEdge = this.lastRisingEdge;

      const gripPose =
        frame && space && driveSource.gripSpace
          ? frame.getPose(driveSource.gripSpace, space)?.transform.matrix ?? null
          : null;
      if (gripPose) {
        driveGripMat = gripPose;
        writeGripPose(rigWorld, gripPose, this.driveGrip);
        this.gripsOut.drive = this.driveGrip;
      }
    }

    if (toolSource && toolSource.gamepad) {
      this.toolPad.copyFromGamepad(toolSource.gamepad);
      this.out.tool = this.toolPad;
      this.out.hapticTool = toolSource.gamepad;
      toolSelecting = buttonDown(this.toolPad, XR_BUTTON.trigger);
      toolSqueeze = buttonDown(this.toolPad, XR_BUTTON.squeeze);
      toolRec = this.getOrUpdateRecord(toolSource, toolHand, toolSelecting);
      toolEdge = this.lastRisingEdge;

      const gripPose =
        frame && space && toolSource.gripSpace
          ? frame.getPose(toolSource.gripSpace, space)?.transform.matrix ?? null
          : null;
      if (gripPose) {
        toolGripMat = gripPose;
        writeGripPose(rigWorld, gripPose, this.toolGrip);
        this.gripsOut.tool = this.toolGrip;
      }
    }

    // Last hand to pull its trigger or pinch leads UI pointing (on a tie, tool hand wins).
    if (toolEdge || toolHandEdge) this.leadHand = toolHand;
    else if (driveEdge || driveHandEdge) this.leadHand = driveHand;

    const leadHandRec = this.leadHand === 'left' ? leftHandRec : rightHandRec;
    const leadHandPose = this.leadHand === 'left' ? leftHandRayPose : rightHandRayPose;
    const leadHandSel = this.leadHand === 'left' ? leftHandSelecting : rightHandSelecting;
    const leadHandEdge = this.leadHand === 'left' ? leftHandEdge : rightHandEdge;
    const otherSide: 'left' | 'right' = this.leadHand === 'left' ? 'right' : 'left';
    const otherHandRec = otherSide === 'left' ? leftHandRec : rightHandRec;
    const otherHandPose = otherSide === 'left' ? leftHandRayPose : rightHandRayPose;
    const otherHandSel = otherSide === 'left' ? leftHandSelecting : rightHandSelecting;
    const otherHandEdge = otherSide === 'left' ? leftHandEdge : rightHandEdge;

    if (
      (driveEdge && !driveRayPose) ||
      (toolEdge && !toolRayPose) ||
      (leftHandEdge && !leftHandRayPose) ||
      (rightHandEdge && !rightHandRayPose)
    ) {
      this.out.triggerEdgeMissingRay = true;
    }

    if (this.leadHand === driveHand) {
      this.emitRaySlot(driveHand, driveRec, driveRayPose, rigWorld, driveSelecting, driveEdge, 'drive');
      this.emitRaySlot(this.leadHand, leadHandRec, leadHandPose, rigWorld, leadHandSel, leadHandEdge);
      const toolCtrlRay = this.emitRaySlot(toolHand, toolRec, toolRayPose, rigWorld, toolSelecting, toolEdge, 'tool');
      const otherHandRay = this.emitRaySlot(otherSide, otherHandRec, otherHandPose, rigWorld, otherHandSel, otherHandEdge);
      this.currentToolRay = toolCtrlRay ?? (otherSide === toolHand ? otherHandRay : null);
    } else {
      const toolCtrlRay = this.emitRaySlot(toolHand, toolRec, toolRayPose, rigWorld, toolSelecting, toolEdge, 'tool');
      const leadHandRay = this.emitRaySlot(this.leadHand, leadHandRec, leadHandPose, rigWorld, leadHandSel, leadHandEdge);
      this.emitRaySlot(driveHand, driveRec, driveRayPose, rigWorld, driveSelecting, driveEdge, 'drive');
      this.emitRaySlot(otherSide, otherHandRec, otherHandPose, rigWorld, otherHandSel, otherHandEdge);
      this.currentToolRay = toolCtrlRay ?? (this.leadHand === toolHand ? leadHandRay : null);
    }

    this.updateCabGrabsAndGloves(
      leftHandState,
      rightHandState,
      leftIsTool ? toolGripMat : driveGripMat,
      leftIsTool ? toolSqueeze : driveSqueeze,
      leftIsTool ? toolSelecting : driveSelecting,
      leftIsTool ? driveGripMat : toolGripMat,
      leftIsTool ? driveSqueeze : toolSqueeze,
      leftIsTool ? driveSelecting : toolSelecting,
      false,
    );

    return this.out;
  }
}
