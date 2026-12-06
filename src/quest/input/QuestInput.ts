// The Quest's input (docs/quest-plan.md §3.4, docs/quest-cockpit.md §3): handed controllers in a
// session, the keyboard in the preview, turned into the web game's SessionInputCommand. Pure (no DOM,
// no WebXR types), so vitest can drive it. Each render frame main.ts calls sampleFrame() once and then
// takeViewActions() (snap turns and the map button); each fixed sim step calls command().
//
// The web game's actions (InputManager / controlBindings): scrub (held), floss, surge (the rinse:
// `fireRinseRequested`, which the sim fires only with a full meter) and scan (Disclose). On the
// controllers (xr-standard mapping): right trigger scrubs; A flosses; B surges; left trigger or X
// discloses; Y goes to the map room (the table) and back; the left thumbstick (axes 2 and 3) moves.
// In the cab the left grip held drives at Full and the right thumbstick snap-turns.
//
// Two views steer differently:
// - the cab: forward is the cab's heading (the player's own, turned only by snap turns); sideways is at
//   60 %; the speed tier sets the stick's magnitude, with a start and stop ramp (mapping.ts);
// - the table: forward is the bearing from the head to the board, latched while the stick is pushed
//   (Q2), at the stick's own magnitude.
//
// Presses latch: a press waits through frames with no sim step and is taken by exactly one step.
// Held input (stick, scrub, grip) is read fresh every frame, so it ends the frame a source is lost; a
// source that comes back with a button already down does not count as a new press. After a view
// change every held control must come back to rest before it acts again (holdUntilNeutral).

import type { SessionInputCommand } from '../../engine/sim/WorldSession';
import { QUEST_FIXED_DT } from '../loop';
import { CAB_METRES_PER_UNIT, type Vec3 } from '../rig';
import { CAB_SPEED_MPS, cabStick, deadZoned, DriveRamp, driveMagnitude, SnapStick, StickSteer, type Move, type SpeedTier, type Vec2 } from './mapping';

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
/** Presses main.ts takes once per render frame (they act on the view, not the sim). */
type ViewPress = 'map' | 'snapLeft' | 'snapRight';
type AnyPress = PressAction | ViewPress;

export type View = 'cab' | 'table';

/** The keyboard's state for one frame (preview): a move vector and button levels. */
export interface KeyLevels {
  /** Unit or zero vector, x right, y down (as a stick). */
  stickX: number;
  stickY: number;
  scrub: boolean;
  floss: boolean;
  surge: boolean;
  scan: boolean;
  /** Full speed held (the cab). */
  full?: boolean;
  snapLeft?: boolean;
  snapRight?: boolean;
  map?: boolean;
}

export interface InputSample {
  left: PadLike | null;
  right: PadLike | null;
  keys: KeyLevels | null;
  /** The head (or the preview camera) in cartridge units; null when the headset gave no pose. */
  head: Vec3 | null;
  /** The board's centre, cartridge units. */
  boardCentre: Vec3;
  /** Where the right controller points on the board (it turns HYDRA-1 at rest), or null. */
  aim: Vec2 | null;
  /**
   * The aim a floss press uses, when it differs from `aim` (the cab: only an aim whose zip the reticle
   * showed; null otherwise, so the sim's smart aim decides). Defaults to `aim`.
   */
  flossAim?: Vec2 | null;
  /** Where the reticle showed `flossAim`'s zip landing (latched with it when A goes down), or null. */
  flossDest?: Vec2 | null;
  /** The cab's heading (sim convention, radians); used in the cab view. */
  cabHeading?: number;
}

/** xr-standard button indices. */
export const XR_BUTTON = { trigger: 0, squeeze: 1, thumbstick: 3, primary: 4, secondary: 5 } as const;

/** Which controller buttons fire which press (both Disclose bindings on the left hand; Y is the map). */
const PAD_PRESSES: Record<'left' | 'right', Partial<Record<AnyPress, readonly number[]>>> = {
  left: { scan: [XR_BUTTON.trigger, XR_BUTTON.primary], map: [XR_BUTTON.secondary] },
  right: { floss: [XR_BUTTON.primary], surge: [XR_BUTTON.secondary] },
};
const PRESS_ACTIONS: readonly PressAction[] = ['floss', 'surge', 'scan'];
const VIEW_PRESSES: readonly ViewPress[] = ['map', 'snapLeft', 'snapRight'];

/** The held controls that must come back to rest after a view change. */
export type HeldControl = 'move' | 'snap' | 'scrub' | 'full';
const HELD_CONTROLS: readonly HeldControl[] = ['move', 'snap', 'scrub', 'full'];

/** A button reads as down when pressed or past half way (GamepadInput's `down`). */
export function buttonDown(pad: PadLike | null, index: number): boolean {
  const b = pad?.buttons[index];
  return !!b && (b.pressed || b.value > 0.5);
}

/** A thumbstick (xr-standard axes 2 and 3), past the shared radial dead zone. */
export function thumbstick(pad: PadLike | null): { x: number; y: number } {
  if (!pad) return { x: 0, y: 0 };
  return deadZoned(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
}

type Source = 'left' | 'right' | 'keys';

export interface DriveSettings {
  /** The speed while the grip is not held: Cruise, or Gentle as a comfort option. */
  base: Exclude<SpeedTier, 'full'>;
  /** Metres per cartridge unit in the cab. */
  metresPerUnit: number;
}

export class QuestInput {
  private readonly steer = new StickSteer();
  private readonly ramp = new DriveRamp();
  private readonly snapStick = new SnapStick();
  private view: View = 'table';
  private stick = { x: 0, y: 0 };
  private heading = 0;
  private move: Move = { moveX: 0, moveZ: 0 };
  /** The cab's last pushed move (direction and tier magnitude), for the stop ramp. */
  private lastDrive: Move = { moveX: 0, moveZ: 0 };
  private full = false;
  private scrub = false;
  private aim: Vec2 | null = null;
  private flossAim: Vec2 | null = null;
  private flossDest: Vec2 | null = null;
  /** The floss press waiting for a step: the aim and destination of the frame it went down on. */
  private flossLatch: { aim: Vec2 | null; dest: Vec2 | null } | null = null;
  /** The destination the last command's floss press was latched with (null: no press, or no reticle). */
  firedFlossDest: Vec2 | null = null;
  private readonly pending: Record<AnyPress, boolean> = { floss: false, surge: false, scan: false, map: false, snapLeft: false, snapRight: false };
  /** Each source's last levels per binding ("action:index"), or null while the source is absent. */
  private readonly prev: Record<Source, Map<string, boolean> | null> = { left: null, right: null, keys: null };
  /** Held controls waiting to come back to rest before they act (after a view change). */
  private readonly blocked = new Set<HeldControl>();
  private paused = false;
  readonly drive: DriveSettings = { base: 'cruise', metresPerUnit: CAB_METRES_PER_UNIT };

  get isPaused(): boolean {
    return this.paused;
  }

  get currentView(): View {
    return this.view;
  }

  /** Scrub is held this frame. */
  get scrubHeld(): boolean {
    return this.scrub;
  }

  /** The drive stick as read this frame (at rest while it waits to come back to rest, or its source is gone). */
  get stickHeld(): Readonly<{ x: number; y: number }> {
    return this.stick;
  }

  /** Where the right controller's ray met the board this frame, or null. */
  get aimPoint(): Readonly<Vec2> | null {
    return this.aim;
  }

  /** The aim a floss press would use this frame, or null (the sim's smart aim). */
  get flossAimPoint(): Readonly<Vec2> | null {
    return this.flossAim;
  }

  /** The bearing latched for the stick (null while it rests). */
  get latchedForward(): Readonly<Vec2> | null {
    return this.steer.latched;
  }

  /** The cab's speed tier this frame. */
  get speedTier(): SpeedTier {
    return this.full ? 'full' : this.drive.base;
  }

  /** The start and stop ramp (0 at rest, 1 at speed). */
  get rampLevel(): number {
    return this.ramp.level;
  }

  /** Held controls still waiting to come back to rest, in a fixed order. */
  get neutralWait(): HeldControl[] {
    return HELD_CONTROLS.filter((c) => this.blocked.has(c));
  }

  /** Which way the sticks steer. Changing it lets go of everything held. */
  setView(view: View): void {
    if (view === this.view) return;
    this.view = view;
    this.releaseAll();
  }

  /** The cab turned (a snap): the stick steers along the new heading from now on. */
  setCabHeading(headingRad: number): void {
    this.heading = headingRad;
  }

  /**
   * After a view change: let go, and make every held control (stick, triggers, grip, snap) come back to
   * rest before it acts again. Buttons already down are never new presses (releaseAll's baseline).
   */
  holdUntilNeutral(): void {
    this.releaseAll();
    for (const c of HELD_CONTROLS) this.blocked.add(c);
    this.snapStick.disarm();
  }

  /** Reads one frame of input. Ignored while paused. */
  sampleFrame(s: InputSample): void {
    if (this.paused) return;
    const flossWaiting = this.pending.floss;
    // Presses: a rising edge on any binding of any present source.
    this.edges('left', s.left ? this.padLevels('left', s.left) : null);
    this.edges('right', s.right ? this.padLevels('right', s.right) : null);
    this.edges('keys', s.keys ? keyPressLevels(s.keys) : null);

    // Held: read fresh, so a lost source holds nothing.
    let stick = thumbstick(s.left);
    if (stick.x === 0 && stick.y === 0 && s.keys) stick = { x: s.keys.stickX, y: s.keys.stickY };
    const snapX = s.right?.axes[2] ?? 0;
    const raw: Record<HeldControl, boolean> = {
      move: stick.x !== 0 || stick.y !== 0,
      scrub: buttonDown(s.right, XR_BUTTON.trigger) || (s.keys?.scrub ?? false),
      full: buttonDown(s.left, XR_BUTTON.squeeze) || (s.keys?.full ?? false),
      snap: Math.abs(snapX) >= 0.3,
    };
    // A control waiting for rest counts as at rest until it gets there.
    for (const c of HELD_CONTROLS) if (this.blocked.has(c) && !raw[c]) this.blocked.delete(c);
    const live = (c: HeldControl) => raw[c] && !this.blocked.has(c);

    this.scrub = live('scrub');
    this.stick = live('move') ? stick : { x: 0, y: 0 };
    this.aim = s.aim ? { x: s.aim.x, z: s.aim.z } : null;
    const flossAim = s.flossAim === undefined ? s.aim : s.flossAim;
    this.flossAim = flossAim ? { x: flossAim.x, z: flossAim.z } : null;
    this.flossDest = s.flossDest ? { x: s.flossDest.x, z: s.flossDest.z } : null;
    // A floss press keeps the aim (and the reticle's destination) of the frame it went down on, however
    // many frames pass before a step takes it.
    if (this.pending.floss && !flossWaiting) this.flossLatch = { aim: this.flossAim, dest: this.flossDest };
    if (this.view === 'cab') {
      this.full = live('full');
      this.heading = s.cabHeading ?? this.heading;
      this.steer.release();
      // The right stick snaps once per flick (SnapStick keeps its own come-back-to-rest rule).
      const snap = this.blocked.has('snap') ? 0 : this.snapStick.update(snapX);
      if (snap < 0) this.pending.snapLeft = true;
      if (snap > 0) this.pending.snapRight = true;
    } else {
      this.full = false;
      this.move = this.steer.update(this.stick, s.head, s.boardCentre);
    }
  }

  /** This frame's view actions, each taken once: a snap turn (−1, 0, 1; the cab only) and the map button. */
  takeViewActions(): { snap: -1 | 0 | 1; map: boolean } {
    const { snapLeft, snapRight, map } = this.pending;
    const snap: -1 | 0 | 1 = this.view !== 'cab' || snapLeft === snapRight ? 0 : snapRight ? 1 : -1;
    for (const p of VIEW_PRESSES) this.pending[p] = false;
    return { snap, map };
  }

  /** The command for one sim step (`dt` seconds): presses are taken by the first step that reads them. */
  command(dt: number = QUEST_FIXED_DT): SessionInputCommand {
    let move = this.move;
    if (this.view === 'cab') {
      const pushed = this.stick.x !== 0 || this.stick.y !== 0;
      if (pushed) {
        const m = cabStick(this.stick, this.heading);
        const k = driveMagnitude(CAB_SPEED_MPS[this.speedTier], this.drive.metresPerUnit);
        this.lastDrive = { moveX: m.moveX * k, moveZ: m.moveZ * k };
      }
      const r = this.ramp.step(pushed, dt);
      move = { moveX: this.lastDrive.moveX * r, moveZ: this.lastDrive.moveZ * r };
    }
    const latch = this.pending.floss ? (this.flossLatch ?? { aim: this.flossAim, dest: this.flossDest }) : null;
    const aim = latch ? latch.aim : this.aim;
    this.firedFlossDest = latch?.aim && latch.dest ? { ...latch.dest } : null;
    if (latch) this.flossLatch = null;
    const cmd: SessionInputCommand = {
      moveX: move.moveX,
      moveZ: move.moveZ,
      scrubHeld: this.scrub,
      aimWorldPos: aim ? { x: aim.x, z: aim.z } : null,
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

  /** Lets go of everything (held input, waiting presses, the latched bearing, the ramp). */
  releaseAll(): void {
    this.move = { moveX: 0, moveZ: 0 };
    this.lastDrive = { moveX: 0, moveZ: 0 };
    this.stick = { x: 0, y: 0 };
    this.ramp.stop();
    this.scrub = false;
    this.full = false;
    this.aim = null;
    this.flossAim = null;
    this.flossDest = null;
    this.flossLatch = null;
    this.firedFlossDest = null;
    this.steer.release();
    for (const a of [...PRESS_ACTIONS, ...VIEW_PRESSES]) this.pending[a] = false;
    // Buttons still down when input comes back are not new presses.
    this.prev.left = this.prev.right = this.prev.keys = null;
  }

  private padLevels(hand: 'left' | 'right', pad: PadLike): Map<string, boolean> {
    const out = new Map<string, boolean>();
    for (const [action, indices] of Object.entries(PAD_PRESSES[hand]) as Array<[AnyPress, readonly number[]]>) {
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
      if (down && before.get(key) === false) this.pending[key.slice(0, key.indexOf(':')) as AnyPress] = true;
    }
  }
}

function keyPressLevels(k: KeyLevels): Map<string, boolean> {
  return new Map([
    ['floss:k', k.floss],
    ['surge:k', k.surge],
    ['scan:k', k.scan],
    ['map:k', k.map ?? false],
    ['snapLeft:k', k.snapLeft ?? false],
    ['snapRight:k', k.snapRight ?? false],
  ]);
}
