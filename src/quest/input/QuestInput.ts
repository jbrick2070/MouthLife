// The Quest's input (docs/quest-plan.md §3.4): handed controllers in a session, the keyboard in the
// preview, turned into the web game's SessionInputCommand. Pure (no DOM, no WebXR types), so vitest can
// drive it. Each render frame main.ts calls sampleFrame() once; each fixed sim step calls command().
//
// The web game's actions (InputManager / controlBindings): scrub (held), floss, surge (the rinse:
// `fireRinseRequested`, which the sim fires only with a full meter) and scan (Disclose). On the
// controllers (xr-standard mapping): right trigger scrubs; A flosses; B surges; left trigger or X
// discloses; the left thumbstick (axes 2 and 3) moves. Floss needs no aim point: with none, the sim's
// smart aim picks the nearest gap mouth or target, as on a phone; the right controller's ray, when it
// meets the board, aims it (and turns HYDRA-1 at rest, as the web's mouse cursor does).
//
// Presses latch: a press waits through frames with no sim step and is taken by exactly one step.
// Held input (stick, scrub) is read fresh every frame, so it ends the frame a source is lost; a source
// that comes back with a button already down does not count as a new press.

import type { SessionInputCommand } from '../../engine/sim/WorldSession';
import type { Vec3 } from '../rig';
import { deadZoned, StickSteer, type Move, type Vec2 } from './mapping';

export interface PadButtonLike {
  readonly pressed: boolean;
  readonly value: number;
}

/** The slice of a Gamepad the Quest reads. */
export interface PadLike {
  readonly axes: readonly number[];
  readonly buttons: readonly PadButtonLike[];
}

export type PressAction = 'floss' | 'surge' | 'scan';

/** The keyboard's state for one frame (preview): a move vector and button levels. */
export interface KeyLevels {
  /** Unit or zero vector, x right, y down (as a stick). */
  stickX: number;
  stickY: number;
  scrub: boolean;
  floss: boolean;
  surge: boolean;
  scan: boolean;
}

export interface InputSample {
  left: PadLike | null;
  right: PadLike | null;
  keys: KeyLevels | null;
  /** The head (or the preview camera) in cartridge units; null when the headset gave no pose. */
  head: Vec3 | null;
  /** The board's centre, cartridge units. */
  boardCentre: Vec3;
  /** Where the right controller's ray meets the board, or null. */
  aim: Vec2 | null;
}

/** xr-standard button indices. */
export const XR_BUTTON = { trigger: 0, squeeze: 1, thumbstick: 3, primary: 4, secondary: 5 } as const;

/** Which controller buttons fire which press (both Disclose bindings on the left hand). */
const PAD_PRESSES: Record<'left' | 'right', Partial<Record<PressAction, readonly number[]>>> = {
  left: { scan: [XR_BUTTON.trigger, XR_BUTTON.primary] },
  right: { floss: [XR_BUTTON.primary], surge: [XR_BUTTON.secondary] },
};
const PRESS_ACTIONS: readonly PressAction[] = ['floss', 'surge', 'scan'];

/** A button reads as down when pressed or past half way (GamepadInput's `down`). */
export function buttonDown(pad: PadLike | null, index: number): boolean {
  const b = pad?.buttons[index];
  return !!b && (b.pressed || b.value > 0.5);
}

/** The left thumbstick (xr-standard axes 2 and 3), past the shared radial dead zone. */
export function thumbstick(pad: PadLike | null): { x: number; y: number } {
  if (!pad) return { x: 0, y: 0 };
  return deadZoned(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
}

type Source = 'left' | 'right' | 'keys';

export class QuestInput {
  private readonly steer = new StickSteer();
  private move: Move = { moveX: 0, moveZ: 0 };
  private scrub = false;
  private aim: Vec2 | null = null;
  private readonly pending: Record<PressAction, boolean> = { floss: false, surge: false, scan: false };
  /** Each source's last levels per binding ("action:index"), or null while the source is absent. */
  private readonly prev: Record<Source, Map<string, boolean> | null> = { left: null, right: null, keys: null };
  private paused = false;

  get isPaused(): boolean {
    return this.paused;
  }

  /** Scrub is held this frame. */
  get scrubHeld(): boolean {
    return this.scrub;
  }

  /** Where the right controller's ray met the board this frame, or null. */
  get aimPoint(): Readonly<Vec2> | null {
    return this.aim;
  }

  /** The bearing latched for the stick (null while it rests). */
  get latchedForward(): Readonly<Vec2> | null {
    return this.steer.latched;
  }

  /** Reads one frame of input. Ignored while paused. */
  sampleFrame(s: InputSample): void {
    if (this.paused) return;
    // Presses: a rising edge on any binding of any present source.
    this.edges('left', s.left ? this.padLevels('left', s.left) : null);
    this.edges('right', s.right ? this.padLevels('right', s.right) : null);
    this.edges('keys', s.keys ? keyPressLevels(s.keys) : null);

    // Held: read fresh, so a lost source holds nothing.
    this.scrub = buttonDown(s.right, XR_BUTTON.trigger) || (s.keys?.scrub ?? false);
    let stick = thumbstick(s.left);
    if (stick.x === 0 && stick.y === 0 && s.keys) stick = { x: s.keys.stickX, y: s.keys.stickY };
    this.move = this.steer.update(stick, s.head, s.boardCentre);
    this.aim = s.aim ? { x: s.aim.x, z: s.aim.z } : null;
  }

  /** The command for one sim step: presses are taken by the first step that reads them. */
  command(): SessionInputCommand {
    const cmd: SessionInputCommand = {
      moveX: this.move.moveX,
      moveZ: this.move.moveZ,
      scrubHeld: this.scrub,
      aimWorldPos: this.aim ? { x: this.aim.x, z: this.aim.z } : null,
      fireFlossRequested: this.pending.floss,
      fireRinseRequested: this.pending.surge,
      fireDiscloseRequested: this.pending.scan,
    };
    for (const a of PRESS_ACTIONS) this.pending[a] = false;
    return cmd;
  }

  /** The session paused: let go of everything, drop waiting presses, read nothing until resume(). */
  pause(): void {
    this.paused = true;
    this.releaseAll();
  }

  resume(): void {
    this.paused = false;
  }

  /** Lets go of everything (held input, waiting presses, the latched bearing). */
  releaseAll(): void {
    this.move = { moveX: 0, moveZ: 0 };
    this.scrub = false;
    this.aim = null;
    this.steer.release();
    for (const a of PRESS_ACTIONS) this.pending[a] = false;
    // Buttons still down when input comes back are not new presses.
    this.prev.left = this.prev.right = this.prev.keys = null;
  }

  private padLevels(hand: 'left' | 'right', pad: PadLike): Map<string, boolean> {
    const out = new Map<string, boolean>();
    for (const [action, indices] of Object.entries(PAD_PRESSES[hand]) as Array<[PressAction, readonly number[]]>) {
      for (const i of indices) out.set(`${action}:${i}`, buttonDown(pad, i));
    }
    return out;
  }

  /** Marks a press for every binding that went from up to down since the source's last sample. */
  private edges(source: Source, levels: Map<string, boolean> | null): void {
    const before = this.prev[source];
    this.prev[source] = levels;
    // A source that has just appeared (or reappeared) only sets its baseline.
    if (!levels || !before) return;
    for (const [key, down] of levels) {
      if (down && before.get(key) === false) this.pending[key.slice(0, key.indexOf(':')) as PressAction] = true;
    }
  }
}

function keyPressLevels(k: KeyLevels): Map<string, boolean> {
  return new Map([
    ['floss:k', k.floss],
    ['surge:k', k.surge],
    ['scan:k', k.scan],
  ]);
}
