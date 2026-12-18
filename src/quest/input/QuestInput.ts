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
import {
  cabDrive,
  CAB_SPEED_MPS,
  deadZoned,
  DriveRamp,
  driveMagnitude,
  smoothTurnInput,
  SNAP_REARM,
  SnapStick,
  SpeedCapRamp,
  StickSteer,
  type Move,
  type SpeedTier,
  type Vec2,
} from './mapping';
import type { FullSpeedPref, TurnMode } from '../comfortPrefs';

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
/** Presses main.ts takes once per render frame (they act on the view or cab settings, not the sim). */
type ViewPress = 'map' | 'snapLeft' | 'snapRight' | 'menu';
type AnyPress = PressAction | ViewPress;

/** Holding the left thumbstick click centered for this long (seconds) opens the in-VR Pause card. */
export const SETTINGS_HOLD_SEC = 0.65;
export const PAUSE_HOLD_SEC = SETTINGS_HOLD_SEC;
/** Maximum left thumbstick tilt allowed while holding the left stick click to open Pause (prevents misfires while driving). */
export const SETTINGS_HOLD_MAX_TILT = 0.2;
export const PAUSE_HOLD_MAX_TILT = SETTINGS_HOLD_MAX_TILT;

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
  left?: PadLike | null;
  right?: PadLike | null;
  /** Virtual drive pad from InputRouter (alias for `left`). */
  drive?: PadLike | null;
  /** Virtual tool pad from InputRouter (alias for `right`). */
  tool?: PadLike | null;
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
  /** Render-frame delta (seconds), used for snap hold-repeat and deliberate settings hold. */
  dt?: number;
}

/** xr-standard button indices. */
export const XR_BUTTON = { trigger: 0, squeeze: 1, thumbstick: 3, primary: 4, secondary: 5 } as const;

/**
 * Which controller buttons fire which press:
 * - Left: trigger or X discloses; Y opens/closes Map Room (Table).
 * - Right: A flosses; B surges.
 * Both thumbstick clicks are intentionally unbound from instant actions so pushing hard while turning
 * or steering can never accidentally mute the game.
 */
const PAD_PRESSES: Record<'left' | 'right', Partial<Record<AnyPress, readonly number[]>>> = {
  left: { scan: [XR_BUTTON.trigger, XR_BUTTON.primary], map: [XR_BUTTON.secondary] },
  right: { floss: [XR_BUTTON.primary], surge: [XR_BUTTON.secondary] },
};
const PRESS_ACTIONS: readonly PressAction[] = ['floss', 'surge', 'scan'];
const VIEW_PRESSES: readonly ViewPress[] = ['map', 'snapLeft', 'snapRight', 'menu'];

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
  private readonly capRamp = new SpeedCapRamp();
  private readonly snapStick = new SnapStick();
  private tightSpace = false;
  private view: View = 'table';
  private stick = { x: 0, y: 0 };
  private heading = 0;
  private move: Move = { moveX: 0, moveZ: 0 };
  /** The cab's last pushed move (direction and tier magnitude), for the stop ramp. */
  private lastDrive: Move = { moveX: 0, moveZ: 0 };
  private full = false;
  private fullSpeedMode: FullSpeedPref = 'hold';
  private fullToggled = false;
  private prevLeftFullDown = false;
  private prevKeyFullDown = false;
  private scrub = false;
  private aim: Vec2 | null = null;
  private flossAim: Vec2 | null = null;
  private flossDest: Vec2 | null = null;
  /** The floss press waiting for a step: the aim and destination of the frame it went down on. */
  private flossLatch: { aim: Vec2 | null; dest: Vec2 | null } | null = null;
  /** The destination the last command's floss press was latched with (null: no press, or no reticle). */
  firedFlossDest: Vec2 | null = null;
  private readonly pending: Record<AnyPress, boolean> = { floss: false, surge: false, scan: false, map: false, snapLeft: false, snapRight: false, menu: false };
  private smoothTurn = 0;
  private menuHoldSec = 0;
  private menuHoldFired = false;
  turnMode: TurnMode = 'snap30';
  /** Each source's last levels per binding ("action:index"), or null while the source is absent. */
  private readonly prev: Record<Source, Map<string, boolean> | null> = { left: null, right: null, keys: null };
  /** Double-buffered Maps per source so sampleFrame allocates zero Maps per frame. */
  private readonly levelBuffers: Record<Source, [Map<string, boolean>, Map<string, boolean>]> = {
    left: [new Map(), new Map()],
    right: [new Map(), new Map()],
    keys: [new Map(), new Map()],
  };
  private readonly levelBufParity: Record<Source, 0 | 1> = { left: 0, right: 0, keys: 0 };
  /**
   * Held controls waiting to come back to rest per source (after a view change, pause resume, or re-entry).
   * Tracking per source keeps a controller that is initially absent blocked until it actually appears and
   * returns to neutral, while letting present sources unblock independently.
   */
  private readonly blockedBySource: { left: Set<'move' | 'full'>; right: Set<'scrub' | 'snap'>; keys: Set<HeldControl> } = {
    left: new Set(),
    right: new Set(),
    keys: new Set(),
  };
  /** True while holdUntilNeutral() has not yet seen any present input source at all. */
  private neutralAwaitingAnySource = false;
  /** Which sources were present on the most recent sampleFrame (for reporting neutralWait). */
  private lastPresent: Record<Source, boolean> = { left: false, right: false, keys: false };
  private paused = false;
  readonly drive: DriveSettings = { base: 'cruise', metresPerUnit: CAB_METRES_PER_UNIT };

  get currentFullSpeedMode(): FullSpeedPref {
    return this.fullSpeedMode;
  }

  /** Sets whether Full speed requires holding grip/Shift (`'hold'`) or toggles on press (`'toggle'`). */
  setFullSpeedMode(mode: FullSpeedPref): void {
    if (mode === this.fullSpeedMode) return;
    this.fullSpeedMode = mode;
    if (mode === 'hold') {
      this.fullToggled = false;
    } else {
      this.fullToggled = this.full;
      this.prevLeftFullDown = true;
      this.prevKeyFullDown = true;
    }
  }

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

  /** Q3c.3: whether HYDRA-1 is currently inside a tight-space cap zone. */
  get isTightSpace(): boolean {
    return this.tightSpace;
  }

  /** Q3c.3: tight-space cap transition level (0 = Full uncapped, 1 = capped at Cruise). */
  get capLevel(): number {
    return this.capRamp.level;
  }

  /** Q3c.3: true while Full is requested in the cab and eased/capped by a tight space (drives the amber pip). */
  get speedCapped(): boolean {
    return this.view === 'cab' && this.full && (this.tightSpace || this.capRamp.level > 1e-4);
  }

  /** Q3c.3: requested cab speed (m/s) after tight-space easing (Gentle and Cruise are unaffected). */
  get effectiveSpeedMps(): number {
    if (!this.full) return CAB_SPEED_MPS[this.drive.base];
    return CAB_SPEED_MPS.full + (CAB_SPEED_MPS.cruise - CAB_SPEED_MPS.full) * this.capRamp.level;
  }

  /** Q3c.3: updates whether HYDRA-1 is in a tight space (fed once per sim step from TightSpaceDetector). */
  setTightSpace(capped: boolean): void {
    this.tightSpace = capped;
  }

  /** Q3c.3: snaps the tight-space cap transition to settled state (city mount or teleport setup). */
  resetTightSpace(capped = false): void {
    this.tightSpace = capped;
    this.capRamp.set(capped);
  }

  /** Held controls still waiting to come back to rest, in a fixed order. */
  get neutralWait(): HeldControl[] {
    if (this.neutralAwaitingAnySource) return [...HELD_CONTROLS];
    const active = new Set<HeldControl>();
    if (this.lastPresent.left) for (const c of this.blockedBySource.left) active.add(c);
    if (this.lastPresent.right) for (const c of this.blockedBySource.right) active.add(c);
    if (this.lastPresent.keys) for (const c of this.blockedBySource.keys) active.add(c);
    return HELD_CONTROLS.filter((c) => active.has(c));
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
   * After a view change, pause resume, or session re-entry: let go, and make every held control (stick,
   * triggers, grip, snap) come back to rest before it acts again — including controllers that are absent
   * on the first frame back and appear later already held. Buttons already down are never new presses
   * (releaseAll's baseline).
   */
  holdUntilNeutral(): void {
    this.releaseAll();
    this.blockedBySource.left.add('move');
    this.blockedBySource.left.add('full');
    this.blockedBySource.right.add('scrub');
    this.blockedBySource.right.add('snap');
    for (const c of HELD_CONTROLS) this.blockedBySource.keys.add(c);
    this.neutralAwaitingAnySource = true;
    this.snapStick.disarm();
  }

  /** Reads one frame of input. Ignored while paused. */
  sampleFrame(s: InputSample): void {
    if (this.paused) return;
    const leftPad = s.drive !== undefined ? s.drive : (s.left ?? null);
    const rightPad = s.tool !== undefined ? s.tool : (s.right ?? null);
    const flossWaiting = this.pending.floss;

    this.lastPresent.left = leftPad !== null;
    this.lastPresent.right = rightPad !== null;
    this.lastPresent.keys = s.keys !== null;
    if (leftPad !== null || rightPad !== null || s.keys !== null) this.neutralAwaitingAnySource = false;

    // Held: read fresh per present source; a control waiting for rest clears only when its own source is
    // present AND at rest, so an absent controller that appears later already held stays gated.
    const leftStick = thumbstick(leftPad);
    const leftMoveRaw = leftStick.x !== 0 || leftStick.y !== 0;
    const leftFullRaw = buttonDown(leftPad, XR_BUTTON.squeeze);
    if (leftPad !== null) {
      if (!leftMoveRaw) this.blockedBySource.left.delete('move');
      if (!leftFullRaw) this.blockedBySource.left.delete('full');
    }

    const snapX = rightPad?.axes[2] ?? 0;
    const snapY = rightPad?.axes[3] ?? 0;
    const rightScrubRaw = buttonDown(rightPad, XR_BUTTON.trigger);
    const rightSnapRaw = Math.abs(snapX) >= SNAP_REARM;
    if (rightPad !== null) {
      if (!rightScrubRaw) this.blockedBySource.right.delete('scrub');
      if (!rightSnapRaw) this.blockedBySource.right.delete('snap');
    }

    // Intentional in-VR Settings gesture: hold centered left thumbstick click for SETTINGS_HOLD_SEC.
    const frameDt = s.dt && s.dt > 0 ? s.dt : 0;
    const leftClickDown = buttonDown(leftPad, XR_BUTTON.thumbstick);
    const leftTilt = leftPad ? Math.hypot(leftPad.axes[2] ?? 0, leftPad.axes[3] ?? 0) : 0;
    if (leftClickDown && leftTilt < SETTINGS_HOLD_MAX_TILT) {
      if (!this.menuHoldFired && frameDt > 0) {
        this.menuHoldSec += frameDt;
        if (this.menuHoldSec >= SETTINGS_HOLD_SEC) {
          this.pending.menu = true;
          this.menuHoldFired = true;
        }
      }
    } else {
      this.menuHoldSec = 0;
      if (leftPad !== null && !leftClickDown) this.menuHoldFired = false;
    }

    const keyMoveRaw = !!s.keys && (s.keys.stickX !== 0 || s.keys.stickY !== 0);
    const keyScrubRaw = s.keys?.scrub ?? false;
    const keyFullRaw = s.keys?.full ?? false;
    const keySnapRaw = (s.keys?.snapLeft ?? false) || (s.keys?.snapRight ?? false);
    if (s.keys !== null) {
      if (!keyMoveRaw) this.blockedBySource.keys.delete('move');
      if (!keyScrubRaw) this.blockedBySource.keys.delete('scrub');
      if (!keyFullRaw) this.blockedBySource.keys.delete('full');
      if (!keySnapRaw) this.blockedBySource.keys.delete('snap');
    }

    // Presses: a rising edge on any binding of any present source (checked after neutral-gate updates so
    // keyboard snap keys stay gated until both Z and C have returned to neutral).
    this.edges('left', leftPad ? this.padLevels('left', leftPad) : null);
    this.edges('right', rightPad ? this.padLevels('right', rightPad) : null);
    this.edges('keys', s.keys ? this.keyLevels(s.keys) : null);

    const leftStickLive = leftPad !== null && !this.blockedBySource.left.has('move') ? leftStick : { x: 0, y: 0 };
    const keyStickLive = s.keys !== null && !this.blockedBySource.keys.has('move') ? { x: s.keys.stickX, y: s.keys.stickY } : { x: 0, y: 0 };
    const stick = leftStickLive.x !== 0 || leftStickLive.y !== 0 ? leftStickLive : keyStickLive;

    const leftFullLive = leftPad !== null && leftFullRaw && !this.blockedBySource.left.has('full');
    const keyFullLive = s.keys !== null && keyFullRaw && !this.blockedBySource.keys.has('full');
    const rightScrubLive = rightPad !== null && rightScrubRaw && !this.blockedBySource.right.has('scrub');
    const keyScrubLive = s.keys !== null && keyScrubRaw && !this.blockedBySource.keys.has('scrub');

    this.scrub = rightScrubLive || keyScrubLive;
    this.stick = stick;
    this.aim = s.aim ? { x: s.aim.x, z: s.aim.z } : null;
    const flossAim = s.flossAim === undefined ? s.aim : s.flossAim;
    this.flossAim = flossAim ? { x: flossAim.x, z: flossAim.z } : null;
    this.flossDest = s.flossDest ? { x: s.flossDest.x, z: s.flossDest.z } : null;
    // A floss press keeps the aim (and the reticle's destination) of the frame it went down on, however
    // many frames pass before a step takes it.
    if (this.pending.floss && !flossWaiting) this.flossLatch = { aim: this.flossAim, dest: this.flossDest };
    if (this.view === 'cab') {
      if (this.fullSpeedMode === 'toggle') {
        if (leftPad === null) {
          this.prevLeftFullDown = true;
        } else {
          if (leftFullRaw && !this.prevLeftFullDown && !this.blockedBySource.left.has('full')) {
            this.fullToggled = !this.fullToggled;
          }
          this.prevLeftFullDown = leftFullRaw;
        }
        if (s.keys === null) {
          this.prevKeyFullDown = true;
        } else {
          if (keyFullRaw && !this.prevKeyFullDown && !this.blockedBySource.keys.has('full')) {
            this.fullToggled = !this.fullToggled;
          }
          this.prevKeyFullDown = keyFullRaw;
        }
        this.full = this.fullToggled;
      } else {
        this.fullToggled = false;
        this.prevLeftFullDown = leftFullRaw;
        this.prevKeyFullDown = keyFullRaw;
        this.full = leftFullLive || keyFullLive;
      }
      this.heading = s.cabHeading ?? this.heading;
      this.steer.release();
      // Right stick: snap turns with hold-repeat (default) or smooth turn, gated on controller presence and neutral return.
      const rightReady = rightPad !== null && !this.blockedBySource.right.has('snap');
      if (this.turnMode === 'smooth') {
        this.smoothTurn = rightReady ? smoothTurnInput(snapX, snapY) : 0;
        this.snapStick.disarm();
      } else {
        this.smoothTurn = 0;
        const snap = rightReady ? this.snapStick.update(snapX, frameDt, snapY) : 0;
        if (snap < 0) this.pending.snapLeft = true;
        if (snap > 0) this.pending.snapRight = true;
      }
    } else {
      this.full = false;
      this.fullToggled = false;
      this.prevLeftFullDown = true;
      this.prevKeyFullDown = true;
      this.smoothTurn = 0;
      this.move = this.steer.update(this.stick, s.head, s.boardCentre);
    }
  }

  /** This frame's view actions, each taken once: snap turn, smooth turn rate [-1..1], map and settings menu. */
  takeViewActions(): { snap: -1 | 0 | 1; smoothTurn: number; map: boolean; menu: boolean } {
    const { snapLeft, snapRight, map, menu } = this.pending;
    const snap: -1 | 0 | 1 = this.view !== 'cab' || snapLeft === snapRight ? 0 : snapRight ? 1 : -1;
    const smoothTurn = this.view === 'cab' ? this.smoothTurn : 0;
    for (const p of VIEW_PRESSES) this.pending[p] = false;
    return { snap, smoothTurn, map, menu };
  }

  /** The command for one sim step (`dt` seconds): presses are taken by the first step that reads them. */
  command(dt: number = QUEST_FIXED_DT): SessionInputCommand {
    let move = this.move;
    if (this.view === 'cab') {
      // Q3c.3: advance the tight-space cap transition independently of the start/stop ramp.
      this.capRamp.step(this.tightSpace, dt);
      const pushed = this.stick.x !== 0 || this.stick.y !== 0;
      if (pushed) {
        const k = driveMagnitude(this.effectiveSpeedMps, this.drive.metresPerUnit);
        this.lastDrive = cabDrive(this.stick, this.heading, k);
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
    this.fullToggled = false;
    this.prevLeftFullDown = true;
    this.prevKeyFullDown = true;
    this.smoothTurn = 0;
    // A stick click still down when input comes back is not a new hold: it has to be let go first, or the
    // Settings card it opened would open again as soon as B closes it.
    this.menuHoldSec = 0;
    this.menuHoldFired = true;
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

  private nextLevelMap(source: Source): Map<string, boolean> {
    const parity = this.levelBufParity[source];
    this.levelBufParity[source] = parity === 0 ? 1 : 0;
    const map = this.levelBuffers[source][parity];
    map.clear();
    return map;
  }

  private padLevels(hand: 'left' | 'right', pad: PadLike): Map<string, boolean> {
    const out = this.nextLevelMap(hand);
    const bindings = PAD_PRESSES[hand];
    for (const action in bindings) {
      const indices = bindings[action as AnyPress];
      if (!indices) continue;
      for (let j = 0; j < indices.length; j++) {
        const i = indices[j];
        out.set(`${action}:${i}`, buttonDown(pad, i));
      }
    }
    return out;
  }

  private keyLevels(k: KeyLevels): Map<string, boolean> {
    const out = this.nextLevelMap('keys');
    out.set('floss:k', k.floss);
    out.set('surge:k', k.surge);
    out.set('scan:k', k.scan);
    out.set('map:k', k.map ?? false);
    out.set('snapLeft:k', k.snapLeft ?? false);
    out.set('snapRight:k', k.snapRight ?? false);
    return out;
  }

  /** Marks a press for every binding that went from up to down since the source's last sample. */
  private edges(source: Source, levels: Map<string, boolean> | null): void {
    const before = this.prev[source];
    this.prev[source] = levels;
    // A source that has just appeared (or reappeared) only sets its baseline.
    if (!levels || !before) return;
    const blockKeySnap = source === 'keys' && this.blockedBySource.keys.has('snap');
    for (const [key, down] of levels) {
      if (down && before.get(key) === false) {
        const action = key.slice(0, key.indexOf(':')) as AnyPress;
        if (blockKeySnap && (action === 'snapLeft' || action === 'snapRight')) continue;
        this.pending[action] = true;
      }
    }
  }
}
