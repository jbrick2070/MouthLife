// Unified WebXR input router for MouthLife VR (Sprint B2).
// Classifies session.inputSources in strict order (transient-pointer -> hand -> usable controller),
// maps active inputs into pooled VirtualPads (drive & tool), pooled UiRays (up to 4, leading hand first),
// and pooled GripPoses with zero per-frame heap allocations. Pure (no three.js, no DOM).

import type { HapticPadLike } from '../haptics';
import type { Vec3 } from '../rig';
import { isUsableController, type InputSourceLike } from '../xrSupport';
import type { Mat4, Ray } from './aim';
import type { Vec2 } from './mapping';
import { buttonDown, XR_BUTTON, type PadButtonLike, type PadLike } from './QuestInput';

export type RayHand = 'left' | 'right' | 'none';
export type InputModality = 'controllers' | 'hands' | 'gaze' | 'none';
export type ClassifiedSourceKind = 'transient-pointer' | 'hand' | 'controller' | 'ignored';

export interface UiRay {
  id: number;
  hand: RayHand;
  origin: Vec3;
  direction: Vec3;
  selecting: boolean;
}

export interface GripPose {
  position: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  /** Column-major 4x4 matrix in the XR reference space (metres), copied in-place. */
  refMatrix: Float32Array;
}

export interface RoutedInput {
  drive: PadLike | null;          // the hand that steers (left by default)
  tool: PadLike | null;           // the hand that cleans (right by default)
  hapticDrive: HapticPadLike | null;
  hapticTool: HapticPadLike | null;
  rays: UiRay[];                  // at most 4, pooled
  grips: { drive: GripPose | null; tool: GripPose | null };
  modality: InputModality;
}

/** Minimal slice of an XRInputSource read by the router (allows pure fakes in vitest). */
export interface RouterInputSourceLike extends InputSourceLike {
  readonly targetRayMode?: string;
  readonly targetRaySpace?: unknown;
  readonly gripSpace?: unknown;
  readonly gamepad?: (PadLike & HapticPadLike & { readonly mapping: string }) | null;
}

/** Minimal slice of an XRFrame read by the router (allows pure fakes in vitest). */
export interface RouterFrameLike {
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
  lastSeenFrame: number;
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
  }));
  private readonly activeRays: UiRay[] = [];
  private readonly gripsOut: { drive: GripPose | null; tool: GripPose | null } = {
    drive: null,
    tool: null,
  };
  private readonly out: RoutedInput = {
    drive: null,
    tool: null,
    hapticDrive: null,
    hapticTool: null,
    rays: this.activeRays,
    grips: this.gripsOut,
    modality: 'none',
  };

  private readonly records = new WeakMap<object, SourceRecord>();
  private nextId = 1;
  private frameSeq = 0;
  private leadHand: 'left' | 'right' = 'right';
  private currentToolRay: UiRay | null = null;
  private lastRisingEdge = false;

  // Per-sample scratch slots reset inside sample() so indexed and iterable paths allocate zero closures/tuples.
  private candLeft: RouterInputSourceLike | null = null;
  private candLeftPose: ArrayLike<number> | null = null;
  private candRight: RouterInputSourceLike | null = null;
  private candRightPose: ArrayLike<number> | null = null;
  private seenController = false;
  private seenHand = false;
  private seenTransient = false;

  /** Which hand currently leads UI pointing (the last hand to pull its trigger; right by default). */
  get leadingHand(): 'left' | 'right' {
    return this.leadHand;
  }

  /** The active ray of the tool hand (right by default), used for floss / street aim regardless of UI leadership. */
  get toolRay(): UiRay | null {
    return this.currentToolRay;
  }

  /** Resets the pooled RoutedInput when not presenting or while rig calibration is pending. */
  clear(): RoutedInput {
    this.activeRays.length = 0;
    this.gripsOut.drive = null;
    this.gripsOut.tool = null;
    this.out.drive = null;
    this.out.tool = null;
    this.out.hapticDrive = null;
    this.out.hapticTool = null;
    this.out.modality = 'none';
    this.currentToolRay = null;
    return this.out;
  }

  /** Resets session-level pointer leadership when starting or ending a session. */
  resetSession(): void {
    this.leadHand = 'right';
    this.clear();
  }

  private getOrUpdateRecord(
    source: RouterInputSourceLike,
    hand: 'left' | 'right',
    selecting: boolean,
    frameSeq: number,
  ): SourceRecord {
    let rec = this.records.get(source as object);
    if (!rec) {
      rec = {
        id: this.nextId++,
        lastHand: hand,
        prevSelecting: selecting,
        lastSeenFrame: frameSeq,
      };
      this.records.set(source as object, rec);
      this.lastRisingEdge = selecting;
      return rec;
    }
    const changedHand = rec.lastHand !== hand;
    rec.lastHand = hand;
    rec.lastSeenFrame = frameSeq;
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
    hand: 'left' | 'right',
    rec: SourceRecord | null,
    pose: ArrayLike<number> | null,
    rigWorld: Mat4,
    selecting: boolean,
  ): UiRay | null {
    const poolIdx = this.activeRays.length;
    if (!rec || !pose || poolIdx >= MAX_UI_RAYS) return null;
    const slot = this.rayPool[poolIdx];
    slot.id = rec.id;
    slot.hand = hand;
    writeWorldOrigin(rigWorld, pose, slot.origin);
    writeWorldAxis(rigWorld, -pose[8], -pose[9], -pose[10], slot.direction);
    slot.selecting = selecting;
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
      return;
    }
    if (kind === 'hand') {
      this.seenHand = true;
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
    if (!sources) return this.out;
    const seq = ++this.frameSeq;

    this.candLeft = null;
    this.candLeftPose = null;
    this.candRight = null;
    this.candRightPose = null;
    this.seenController = false;
    this.seenHand = false;
    this.seenTransient = false;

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
    else if (this.seenTransient) this.out.modality = 'gaze';
    else this.out.modality = 'none';

    const leftSource = this.candLeft as RouterInputSourceLike | null;
    const leftRayPose = this.candLeftPose as ArrayLike<number> | null;
    const rightSource = this.candRight as RouterInputSourceLike | null;
    const rightRayPose = this.candRightPose as ArrayLike<number> | null;
    this.candLeft = null;
    this.candLeftPose = null;
    this.candRight = null;
    this.candRightPose = null;

    if (!this.seenController) return this.out;

    let leftSelecting = false;
    let rightSelecting = false;
    let leftRec: SourceRecord | null = null;
    let rightRec: SourceRecord | null = null;
    let leftEdge = false;
    let rightEdge = false;

    if (leftSource && leftSource.gamepad) {
      this.drivePad.copyFromGamepad(leftSource.gamepad);
      this.out.drive = this.drivePad;
      this.out.hapticDrive = leftSource.gamepad;
      leftSelecting = buttonDown(this.drivePad, XR_BUTTON.trigger);
      leftRec = this.getOrUpdateRecord(leftSource, 'left', leftSelecting, seq);
      leftEdge = this.lastRisingEdge;

      const gripPose =
        frame && space && leftSource.gripSpace
          ? frame.getPose(leftSource.gripSpace, space)?.transform.matrix ?? null
          : null;
      if (gripPose) {
        writeGripPose(rigWorld, gripPose, this.driveGrip);
        this.gripsOut.drive = this.driveGrip;
      }
    }

    if (rightSource && rightSource.gamepad) {
      this.toolPad.copyFromGamepad(rightSource.gamepad);
      this.out.tool = this.toolPad;
      this.out.hapticTool = rightSource.gamepad;
      rightSelecting = buttonDown(this.toolPad, XR_BUTTON.trigger);
      rightRec = this.getOrUpdateRecord(rightSource, 'right', rightSelecting, seq);
      rightEdge = this.lastRisingEdge;

      const gripPose =
        frame && space && rightSource.gripSpace
          ? frame.getPose(rightSource.gripSpace, space)?.transform.matrix ?? null
          : null;
      if (gripPose) {
        writeGripPose(rigWorld, gripPose, this.toolGrip);
        this.gripsOut.tool = this.toolGrip;
      }
    }

    // Last hand to pull its trigger leads UI pointing (if both pull on the exact same frame, tool/right wins).
    if (rightEdge) this.leadHand = 'right';
    else if (leftEdge) this.leadHand = 'left';

    if (this.leadHand === 'left') {
      this.emitRaySlot('left', leftRec, leftRayPose, rigWorld, leftSelecting);
      this.currentToolRay = this.emitRaySlot('right', rightRec, rightRayPose, rigWorld, rightSelecting);
    } else {
      this.currentToolRay = this.emitRaySlot('right', rightRec, rightRayPose, rigWorld, rightSelecting);
      this.emitRaySlot('left', leftRec, leftRayPose, rigWorld, leftSelecting);
    }

    return this.out;
  }
}
