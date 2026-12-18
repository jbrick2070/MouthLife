// Unified WebXR input router for MouthLife VR (Sprint B2).
// Classifies session.inputSources in strict order (transient-pointer -> hand -> usable controller),
// maps active inputs into pooled VirtualPads (drive & tool), pooled UiRays (up to 4, leading hand first),
// and pooled GripPoses with zero per-frame heap allocations. Pure (no three.js, no DOM).

import type { HapticPadLike } from '../haptics';
import type { Vec3 } from '../rig';
import { isUsableController, type InputSourceLike } from '../xrSupport';
import type { Mat4 } from './aim';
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

function writeWorldOrigin(rigWorld: Mat4, pose: Mat4, out: Vec3): void {
  const px = pose[12];
  const py = pose[13];
  const pz = pose[14];
  out.x = rigWorld[0] * px + rigWorld[4] * py + rigWorld[8] * pz + rigWorld[12];
  out.y = rigWorld[1] * px + rigWorld[5] * py + rigWorld[9] * pz + rigWorld[13];
  out.z = rigWorld[2] * px + rigWorld[6] * py + rigWorld[10] * pz + rigWorld[14];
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
  ): { rec: SourceRecord; risingEdge: boolean } {
    let rec = this.records.get(source as object);
    if (!rec) {
      rec = {
        id: this.nextId++,
        lastHand: hand,
        prevSelecting: selecting,
        lastSeenFrame: frameSeq,
      };
      this.records.set(source as object, rec);
      // A brand-new source seen with trigger pulled counts as pulling its trigger; at rest does not.
      return { rec, risingEdge: selecting };
    }
    const changedHand = rec.lastHand !== hand;
    rec.lastHand = hand;
    rec.lastSeenFrame = frameSeq;
    if (changedHand) {
      // If a source switched handedness mid-hold, adopt its current trigger state without a false edge.
      rec.prevSelecting = selecting;
      return { rec, risingEdge: false };
    }
    const risingEdge = selecting && !rec.prevSelecting;
    rec.prevSelecting = selecting;
    return { rec, risingEdge };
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

    let leftSource: RouterInputSourceLike | null = null;
    let leftRayPose: ArrayLike<number> | null = null;
    let rightSource: RouterInputSourceLike | null = null;
    let rightRayPose: ArrayLike<number> | null = null;

    let hasController = false;
    let hasHand = false;
    let hasTransient = false;

    for (const source of sources) {
      if (!source) continue;
      const kind = classifyInputSource(source);
      if (kind === 'transient-pointer') {
        hasTransient = true;
        continue;
      }
      if (kind === 'hand') {
        hasHand = true;
        continue;
      }
      if (kind !== 'controller') continue;

      hasController = true;
      const rayPose =
        frame && space && source.targetRaySpace
          ? frame.getPose(source.targetRaySpace, space)?.transform.matrix ?? null
          : null;

      if (source.handedness === 'left') {
        // Two sources for one hand: keep the first usable source unless it lacks a pose and a sibling has one.
        if (leftSource === null || (leftRayPose === null && rayPose !== null)) {
          leftSource = source;
          leftRayPose = rayPose;
        }
      } else if (source.handedness === 'right') {
        if (rightSource === null || (rightRayPose === null && rayPose !== null)) {
          rightSource = source;
          rightRayPose = rayPose;
        }
      }
    }

    if (hasController) this.out.modality = 'controllers';
    else if (hasHand) this.out.modality = 'hands';
    else if (hasTransient) this.out.modality = 'gaze';
    else this.out.modality = 'none';

    if (!hasController) return this.out;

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
      const res = this.getOrUpdateRecord(leftSource, 'left', leftSelecting, seq);
      leftRec = res.rec;
      leftEdge = res.risingEdge;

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
      const res = this.getOrUpdateRecord(rightSource, 'right', rightSelecting, seq);
      rightRec = res.rec;
      rightEdge = res.risingEdge;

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

    let poolIdx = 0;
    const emitRay = (
      hand: 'left' | 'right',
      rec: SourceRecord | null,
      pose: ArrayLike<number> | null,
      selecting: boolean,
    ): UiRay | null => {
      if (!rec || !pose || poolIdx >= MAX_UI_RAYS) return null;
      const slot = this.rayPool[poolIdx++];
      slot.id = rec.id;
      slot.hand = hand;
      writeWorldOrigin(rigWorld, pose, slot.origin);
      writeWorldAxis(rigWorld, -pose[8], -pose[9], -pose[10], slot.direction);
      slot.selecting = selecting;
      this.activeRays.push(slot);
      return slot;
    };

    // Emit the leading hand's ray first (rays[0]) so UI consumers naturally prioritize the leading pointer.
    if (this.leadHand === 'left') {
      emitRay('left', leftRec, leftRayPose, leftSelecting);
      this.currentToolRay = emitRay('right', rightRec, rightRayPose, rightSelecting);
    } else {
      this.currentToolRay = emitRay('right', rightRec, rightRayPose, rightSelecting);
      emitRay('left', leftRec, leftRayPose, leftSelecting);
    }

    return this.out;
  }
}
