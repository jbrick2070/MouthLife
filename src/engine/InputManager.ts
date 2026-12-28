import * as THREE from 'three';
import { clientToCanvasNdc, readCanvasViewport } from './canvasViewport';
import {
  type BindingClass,
  CONTROL_ACTIONS,
  CONTROLS_DEFAULTS_VERSION,
  CONTROLS_STORAGE_KEY,
  controlDefaults,
  type BindingTable,
  type ControlActionName,
  type ControlChanges,
  effectiveTable,
  type FlossMode,
  type PadGlyphs,
  hidFromCode,
  hidToken,
  parseControlModel,
  parseControlSettings,
  readControlsRaw,
  type ScrubMode,
  type SurgeMode,
  withControlChanges,
  withScrubModeChoice,
  withScrubWhileMoving,
  withScrubWithLeftShift,
} from './controls/controlBindings';
import { ControlMailbox, type ControlMailboxState, emptyMailbox } from './controls/controlMailbox';
import { emptyMergeState, isAutoScrubbing, mergeCommand } from './controls/controlMerge';
import { type AnalogLevels, ControlResolver, type ImmediateAction, type ResolverSettings } from './controls/controlResolver';
import type { LegendInputs } from './controls/controlLegend';
import { webKeyLabels } from './controls/webKeyLabels';
import { rightClickFallsBackToFloss } from './rightClickFloss';
import { triggerNativeHaptic } from './nativePlatform';
import { readVibrationEnabled } from './comfortPrefs';
import { ScenePointerOwner } from './pointerOwner';
import type { SessionInputCommand } from './sim/WorldSession';
import type { AppMode, Vec2 } from './types';

import { GAMEPAD_IDLE, GamepadInput, type GamepadSnapshot } from './GamepadInput';
import { readPauseMenuGamepad, type PauseMenuGamepadCommand } from './pauseMenuGamepad';
export type CanvasPointerPhase = 'down' | 'move' | 'up';
export type PointerSteerPref = 'auto' | 'on' | 'off';

/**
 * Pure policy helper: in 'auto' mode (no explicit user override), touch/pen pointers steer
 * HYDRA-1 directly across the tooth arch while mouse left-click scrubs in place without yanking.
 */
export function resolvePointerSteerForType(pref: PointerSteerPref, pointerType: string): boolean {
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return pointerType !== 'mouse';
}

/** Steering helper: converts a ground-plane target into a -1..1 move vector with arrival easing. */
export function computePointerSteer(
  probePos: Vec2,
  target: Vec2,
  deadZone = 0.55,
  fullSpeedDist = 2.4
): { moveX: number; moveZ: number } {
  const dx = target.x - probePos.x;
  const dz = target.z - probePos.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= deadZone) return { moveX: 0, moveZ: 0 };
  const mag = Math.min(1, (dist - deadZone) / Math.max(0.01, fullSpeedDist - deadZone) + 0.25);
  return { moveX: (dx / dist) * mag, moveZ: (dz / dist) * mag };
}

/** True when two taps land close together in time and space (double-tap detector). */
export function isDoubleTap(
  prev: { t: number; x: number; y: number } | null,
  now: { t: number; x: number; y: number },
  maxMs = 320,
  maxDistPx = 44
): boolean {
  if (!prev) return false;
  const dt = now.t - prev.t;
  return dt > 0 && dt <= maxMs && Math.hypot(now.x - prev.x, now.y - prev.y) <= maxDistPx;
}

/**
 * Exponential steering response with the same feel as a 40% blend at 60 Hz.
 */
export function smoothSteerVector(
  prev: { moveX: number; moveZ: number },
  next: { moveX: number; moveZ: number },
  dt: number
): { moveX: number; moveZ: number } {
  const k = -Math.expm1(Math.log(0.6) * 60 * Math.max(0, dt));
  const moveX = prev.moveX + (next.moveX - prev.moveX) * k;
  const moveZ = prev.moveZ + (next.moveZ - prev.moveZ) * k;
  return { moveX, moveZ };
}

/** True when a modal dialog (`role="dialog" aria-modal="true"`) is currently open and visible. */
export function isModalDialogOpen(
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): boolean {
  if (!doc) return false;
  const zeroLayoutDom = (doc.documentElement?.clientWidth ?? 0) === 0;
  return Array.from(doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')).some(
    (d) => {
      if (d.getClientRects().length > 0) return true;
      if (!zeroLayoutDom) return false;
      for (let cur: HTMLElement | null = d; cur; cur = cur.parentElement) {
        if (cur.hidden || cur.style.display === 'none') return false;
      }
      return true;
    }
  );
}

const STEER_PREF_KEY = 'mouthlife.pointerSteer';
/** How far ahead of the probe a stick or a drag from the Floss ring aims. */
const FLOSS_AIM_LENGTH = 4.5;
/**
 * The canvas pointers' input epoch (see `ScenePointerOwner`). It never moves here: the page lets
 * go by dropping its owners (`releaseAllInput`), where the native view is left behind by
 * its controller's `pointerEpoch`.
 */
const POINTER_EPOCH = 0;

/**
 * The browser's controllers, or none. A page whose Permissions Policy disallows gamepads gets an
 * exception from `getGamepads()` every call; without this guard that stopped every frame, the
 * game and the brushing timer with it (H07).
 */
export function readGamepads(): ReadonlyArray<Gamepad | null> {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  try {
    return navigator.getGamepads() ?? [];
  } catch {
    return [];
  }
}

/** A KeyboardEvent.code as a controls token (`k:<HID usage>`), or null for a key the table cannot name. */
function keyToken(code: string): string | null {
  const hid = hidFromCode(code);
  return hid === null ? null : hidToken(hid);
}

/** Modifier keys (Control, Shift, Alt, Meta on both sides) keep their browser default even when bound. */
const MODIFIER_TOKENS: ReadonlySet<string> = new Set([224, 225, 226, 227, 228, 229, 230, 231].map(hidToken));
/** The arrow keys, for the legend scheme (§2.10). */
const ARROW_TOKENS: ReadonlySet<string> = new Set([79, 80, 81, 82].map(hidToken));
const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const STAGE_ACTIONS: ReadonlySet<string> = new Set(CONTROL_ACTIONS.filter((a) => a.scope === 'stage').map((a) => a.name));
/** The mouse buttons other than the left one, as `buttons` bits and tokens (DESIGN §2.3: m:3 and m:4 are refused on the web). */
const MOUSE_BUTTON_TOKENS: ReadonlyArray<readonly [number, string]> = [[2, 'm:2'], [4, 'm:1']];
/** `PointerEvent.button` to its `buttons` bit, for the buttons above. */
const MOUSE_BUTTON_BIT: Readonly<Record<number, number>> = { 1: 4, 2: 2 };
const padToken = (i: number): string => `p:${i}`;

export class InputManager {
  private mouseLeftHeld = false;
  /** Mouse button bitmask from the last mouse event (1 = left, 2 = right). */
  private mouseButtons = 0;
  private cursorNdc = new THREE.Vector2(0, 0);
  /** Only a fresh mouse move or canvas press restores aim after steering by touch. */
  private mouseAimActive = false;
  private cursorOnCanvas = false;

  // Virtual mobile thumb controls
  private virtualMoveX = 0;
  private virtualMoveZ = 0;
  private virtualScrubHeld = false;
  private lastPointerType = '';
  private touchSeen = false;
  /** A key was pressed this visit (the Controls screen's "No keyboard detected" line and toast). */
  private keyboardSeen = false;
  /** The last input used in a stage: the Controls screen opens on it. */
  private lastGameplayInputKind: 'touch' | 'kbm' | 'pad' | null = null;
  private virtualFlossAim: Vec2 | null = null;
  private virtualFlossSmartAim = false;

  // Edge-triggered one-shot requests from the pointer, touch and the HUD (the base command)
  private pendingFloss = false;
  private readonly gamepad = new GamepadInput();
  private windowFocused = true;
  private pageVisible = true;
  private nativeAppActive = true;
  private nativeGamepadWindowFocused: boolean;
  private rawPadState: GamepadSnapshot = GAMEPAD_IDLE;
  /** The controller's analog levels in play: the stick after its dead zone and the right stick's aim. */
  private padState: Pick<GamepadSnapshot, 'stickX' | 'stickZ' | 'aimX' | 'aimZ'> = GAMEPAD_IDLE;
  /** A stick still pushed at a let-go counts again once it has been seen at rest (buttons: the resolver). */
  private padStickLatched = false;
  private padAimLatched = false;
  /** The standard buttons the resolver was last told about (bit i is `p:i`). */
  private padMask = 0;
  private readonly padDownScratch: string[] = [];
  private pauseMenuDirectionHeld = false;
  private pauseMenuWasCovered = false;
  private dispatchingGamepadPause = false;
  /** The sample being played pressed a button the table gives to Pause. */
  private padPausePressed = false;
  private padGestureMs = Number.NEGATIVE_INFINITY;
  /**
   * Keys, mouse buttons and the controller go through the controls table (DESIGN §2.5–2.8): the
   * resolver turns presses of physical tokens into actions, and each fixed step takes what it
   * published from the one mailbox. The stored settings stay as text so Ship 1's toggles can be
   * written by read-modify-write and take effect at once.
   */
  private controlsRaw: string | null = null;
  /** The legend scheme's inputs (§2.10): the last move was an arrow; a mouse button or drag, when. */
  private lastMoveWasArrow = false;
  private lastPointerMs: number | null = null;
  private table!: BindingTable;
  /** Right-click Flosses by itself (the tables leave it unbound, as today's defaults do). */
  private rightClickFallback = false;
  private resolver!: ControlResolver;
  private readonly mailbox = new ControlMailbox();
  private readonly mergeState = emptyMergeState();
  /** The mailbox as the merge reads it this step (the stick is left out while pointer steering wins). */
  private readonly mergeView: ControlMailboxState = emptyMailbox();
  /** The last toggleAutoScrub press, for the HUD's toast that names the way back (§2.7). */
  private autoScrubToggled: { on: boolean; token: string } | null = null;
  /** A press of the Controls action (controlsOverlay), by the input it came from, for the HUD to open the screen. */
  private controlsOverlayRequest: 'kbm' | 'pad' | null = null;
  /** Called when Start requests the Pause card during gameplay. */
  onPauseRequested: (() => void) | null = null;
  onPauseMenuCommand: ((command: PauseMenuGamepadCommand) => void) | null = null;
  onCosmicIntroGamepadSample: ((sample: GamepadSnapshot) => void) | null = null;
  onHomeGamepadSample: ((sample: GamepadSnapshot) => void) | null = null;
  onArcadeFinaleGamepadSample: ((sample: GamepadSnapshot) => void) | null = null;
  onMissionReportGamepadSample: ((sample: GamepadSnapshot) => void) | null = null;
  /**
   * A screen over everything (the Controls screen) takes the controller first: when it returns
   * true, gameplay and every menu under it stay neutral, and the menu under it treats its first
   * sample after the screen closes as a baseline.
   */
  onOverlayGamepadSample: ((sample: GamepadSnapshot) => boolean) | null = null;
  private pendingRinse = false;
  private pendingDisclose = false;

  // Companion / Showcase drag-to-orbit state
  private orbitPointerId: number | null = null;
  private lastOrbitX = 0;
  private lastOrbitY = 0;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);
  private hitVec3 = new THREE.Vector3();

  private onUserGesture: (() => void) | null = null;
  private onOrbitDrag: ((dYaw: number, dPitch: number) => void) | null = null;
  private onCanvasPointer:
    | ((phase: CanvasPointerPhase, clientX: number, clientY: number, ndcX: number, ndcY: number) => boolean)
    | null = null;
  private currentModeGetter: () => AppMode = () => 'HUB';
  /** True while a stage sits on its Pause card: action presses then count for nothing (M12). */
  private gameplayPausedGetter: () => boolean = () => false;
  private pauseMenuCoveredGetter: () => boolean = () => false;
  private arcadeFinaleActiveGetter: () => boolean = () => false;

  // Direct touch-the-teeth pointer (HUB / REPORT) — consumes the gesture instead of orbiting
  private touchPointerId: number | null = null;

  // Optional drag/click-to-steer on the 3D tooth surface (ARCADE / PULP_RESCUE)
  // Defaults to 'auto': ON for touch/pen, OFF for desktop mouse unless explicitly toggled.
  private steerPref: PointerSteerPref = 'auto';
  /**
   * The pointer that steers and scrubs (the rule and its tests: `ScenePointerOwner`, the same in
   * the native app). A second finger neither takes over nor double-taps while it is really down.
   */
  private readonly steerOwner = new ScenePointerOwner();
  /**
   * The pointers that went down and have not lifted: the touches on the screen, as far as a page
   * is told. A hidden page may never be told of a lift, so `releaseAllInput` empties it.
   */
  private readonly livePointers = new Set<number>();
  private steerNdc = new THREE.Vector2(0, 0);
  private steerSmooth = { moveX: 0, moveZ: 0 };
  private steerTarget: Vec2 | null = null;
  // Canvas double-taps still need one touch owner when drag-to-steer is Off.
  private readonly flossTapOwner = new ScenePointerOwner();
  private lastTap: { t: number; x: number; y: number } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, requireNativeGamepadWindowFocus = false) {
    this.nativeGamepadWindowFocused = !requireNativeGamepadWindowFocus;
    if (typeof document !== 'undefined') {
      this.windowFocused = typeof document.hasFocus !== 'function' || document.hasFocus();
      this.pageVisible = document.visibilityState !== 'hidden';
    }
    try {
      const stored = window.localStorage.getItem(STEER_PREF_KEY);
      if (stored === '1') this.steerPref = 'on';
      else if (stored === '0') this.steerPref = 'off';
    } catch {
      /* storage unavailable — keep 'auto' default */
    }
    this.controlsRaw = readControlsRaw();
    this.table = this.controlTable();
    this.rightClickFallback = rightClickFallsBackToFloss(this.table, this.defaultsTable());
    this.resolver = new ControlResolver(this.table, this.controlSettings());
    this.gamepad.setSwapSticks(this.getSwapSticks());
    this.bindEvents();
    // The layout's key labels (2.3c), asked again whenever the window gets focus.
    void webKeyLabels.refresh(typeof navigator === 'undefined' ? undefined : navigator);
  }

  private get steerPointerId(): number | null {
    return this.steerOwner.key;
  }

  setHooks(params: {
    onUserGesture: () => void;
    onOrbitDrag: (dYaw: number, dPitch: number) => void;
    getMode: () => AppMode;
    isGameplayPaused?: () => boolean;
    isPauseMenuCovered?: () => boolean;
    isArcadeFinaleActive?: () => boolean;
    onCanvasPointer?: (
      phase: CanvasPointerPhase,
      clientX: number,
      clientY: number,
      ndcX: number,
      ndcY: number
    ) => boolean;
  }): void {
    this.onUserGesture = params.onUserGesture;
    this.onOrbitDrag = params.onOrbitDrag;
    this.currentModeGetter = params.getMode;
    this.gameplayPausedGetter = params.isGameplayPaused ?? (() => false);
    this.pauseMenuCoveredGetter = params.isPauseMenuCovered ?? (() => false);
    this.arcadeFinaleActiveGetter = params.isArcadeFinaleActive ?? (() => false);
    this.onCanvasPointer = params.onCanvasPointer ?? null;
  }

  isPointerSteerEnabled(): boolean {
    if (this.steerPref === 'on') return true;
    if (this.steerPref === 'off') return false;
    return Boolean(
      typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
    );
  }

  getPointerSteerPreference(): PointerSteerPref {
    return this.steerPref;
  }

  setPointerSteerEnabled(enabled: boolean): void {
    this.steerPref = enabled ? 'on' : 'off';
    if (!enabled) this.steerOwner.releaseAll();
    try {
      window.localStorage.setItem(STEER_PREF_KEY, enabled ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  /** The table in force: the defaults this version plays with, then the stored overrides. */
  private controlTable(): BindingTable {
    return effectiveTable(parseControlModel(this.controlsRaw), 'web', CONTROLS_DEFAULTS_VERSION);
  }

  /** The defaults in force (today's until 2.12, then the stored preset's), which say what may never be empty. */
  getDefaultsTable(): BindingTable {
    return this.defaultsTable();
  }

  private defaultsTable(): BindingTable {
    return controlDefaults(CONTROLS_DEFAULTS_VERSION === 'v2' ? parseControlModel(this.controlsRaw).preset : 'legacy', 'web');
  }

  /**
   * The hold options from the stored model (§2.7). "Scrub automatically while moving" is scrubMode
   * auto: a setting, not held input, so no let-go turns it off. Surge "Fire when full" acts only while
   * SURGE_AUTOFIRE_AVAILABLE (the resolver reads it through surgeModeInForce).
   */
  private controlSettings(): ResolverSettings {
    const model = parseControlModel(this.controlsRaw);
    return { scrubMode: model.scrubMode, padScrubMode: model.padScrubMode, flossMode: model.flossMode, surgeMode: model.surgeMode };
  }

  /**
   * Writes the controls key by read-modify-write against what storage holds now (another tab may have
   * changed it), or against this visit's value when storage cannot be read. When storage cannot keep
   * it, the change still holds for this visit.
   */
  private writeControls(change: (raw: string | null) => string): void {
    let storage: Pick<Storage, 'getItem' | 'setItem'> | null = null;
    try {
      storage = typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      storage = null;
    }
    let base = this.controlsRaw;
    try {
      if (storage) base = storage.getItem(CONTROLS_STORAGE_KEY);
    } catch {
      base = this.controlsRaw;
    }
    const next = change(base);
    try {
      storage?.setItem(CONTROLS_STORAGE_KEY, next);
    } catch {
      /* kept for this visit only */
    }
    this.controlsRaw = next;
  }

  /** A setting changed: the new table and hold options take effect at once, keeping what is held. */
  private retableControls(): void {
    this.table = this.controlTable();
    this.rightClickFallback = rightClickFallsBackToFloss(this.table, this.defaultsTable());
    this.resolver.retable(this.table, this.controlSettings());
    this.gamepad.setSwapSticks(this.getSwapSticks());
  }

  /** The table in force (main.ts's global keys read Mute and Full screen from it). */
  getControlTable(): BindingTable {
    return this.table;
  }

  /** What a physical key (`KeyboardEvent.code`) is bound to, or null (the HUD's pause keys). */
  keyAction(code: string): ControlActionName | null {
    const token = keyToken(code);
    return token ? this.resolver.action(token) : null;
  }

  /** Settings' and the pause card's "Scrub automatically while moving" (the keyboard and mouse mode). */
  isScrubWhileMoving(): boolean {
    return this.resolver.scrubMode === 'auto';
  }

  /** The controller's auto-scrub is on (DESIGN-212 §2.2a: RB, or the Controller section's Scrub row). */
  isPadScrubWhileMoving(): boolean {
    return this.resolver.padScrubMode === 'auto';
  }

  /**
   * Turns auto-scrub on or off at once, and stores the choice (read-modify-write). Turning it on keeps
   * the mode it leaves in scrubModeBeforeAuto, so turning it off again goes back to Tap on, tap off.
   */
  setScrubWhileMoving(on: boolean): void {
    this.writeControls((raw) => {
      const before = parseControlModel(raw).scrubMode;
      const next = withScrubWhileMoving(raw, on);
      return on && before !== 'auto' ? withControlChanges(next, { scrubModeBeforeAuto: before }) : next;
    });
    this.retableControls();
  }

  /** "How buttons work": Scrub, for the Keyboard & Mouse section (`kbm`) or the Controller section (`pad`). */
  getScrubMode(cls: BindingClass = 'kbm'): ScrubMode {
    return cls === 'pad' ? this.resolver.padScrubMode : this.resolver.scrubMode;
  }

  /**
   * Sets Scrub (Hold, Tap on, tap off, Automatic) for a class at once and stores it (marked as chosen);
   * leaving a mode for auto keeps it to go back to. The mode already in force writes nothing, so it is
   * not marked as chosen (twin: `ControlsRemap.setScrubMode`).
   */
  setScrubMode(mode: ScrubMode, cls: BindingClass = 'kbm'): void {
    if (this.getScrubMode(cls) === mode) return;
    this.writeControls((raw) => withScrubModeChoice(raw, mode, cls, CONTROLS_DEFAULTS_VERSION));
    this.retableControls();
  }

  /** "How buttons work": Floss. */
  getFlossMode(): FlossMode {
    return parseControlModel(this.controlsRaw).flossMode;
  }

  setFlossMode(mode: FlossMode): void {
    this.storeChanges({ flossMode: mode });
  }

  /** "How buttons work": Surge (as stored; "Fire when full" acts only while it is available). */
  getSurgeMode(): SurgeMode {
    return parseControlModel(this.controlsRaw).surgeMode;
  }

  setSurgeMode(mode: SurgeMode): void {
    this.storeChanges({ surgeMode: mode });
  }

  /** Stores a change to the hold options and applies it at once, keeping what is held. */
  private storeChanges(changes: ControlChanges): void {
    this.writeControls((raw) => withControlChanges(raw, changes));
    this.retableControls();
  }

  /** "Tap on, tap off" is on: the HUD's "Scrub on" pill. */
  isScrubToggleOn(): boolean {
    return this.resolver.scrubMode === 'toggle' && this.resolver.levels().scrubHeld;
  }

  /** The last toggleAutoScrub press (the new state and the token pressed), once; the HUD shows its toast. */
  takeAutoScrubToggle(): { on: boolean; token: string } | null {
    const t = this.autoScrubToggled;
    this.autoScrubToggled = null;
    return t;
  }

  /**
   * The immediate actions a press returned (§2.5). toggleAutoScrub stores the flipped mode and resets
   * only scrub (never a let-go, F5); pause, Mute and Full screen are acted on where they always were
   * (the HUD's and main's key handlers, the controller's poll), and the Controls action is
   * handed to the HUD (takeControlsOverlayRequest).
   */
  private actOn(actions: readonly ImmediateAction[], token: string): void {
    if (actions.includes('pause') && token.startsWith('p:')) this.padPausePressed = true;
    if (actions.includes('controlsOverlay')) this.controlsOverlayRequest = token.startsWith('p:') ? 'pad' : 'kbm';
    if (!actions.includes('toggleAutoScrub')) return;
    // DESIGN-212 §2.2a: RB (a p: token) toggles the controller's mode; a key or mouse button bound to it, the keyboard's.
    const cls: BindingClass = token.startsWith('p:') ? 'pad' : 'kbm';
    let mode: ScrubMode = this.getScrubMode(cls);
    this.writeControls((raw) => {
      const r = this.resolver.toggleAutoScrub(raw, CONTROLS_DEFAULTS_VERSION, cls);
      mode = r.scrubMode;
      return r.raw;
    });
    this.autoScrubToggled = { on: mode === 'auto', token };
  }

  /** The last press of the Controls action (the input it came from), once: the HUD pauses and opens the screen. */
  takeControlsOverlayRequest(): 'kbm' | 'pad' | null {
    const r = this.controlsOverlayRequest;
    this.controlsOverlayRequest = null;
    return r;
  }

  /**
   * A change from the Controls screen (remap rows, resets, Button names), stored by read-modify-write.
   * The new table takes effect at once through setTable, which lets go: a key held through the change
   * counts again only once pressed again (§5.5; the game is paused or not in a stage then).
   */
  applyControlChanges(changes: ControlChanges): void {
    this.writeControls((raw) => withControlChanges(raw, changes));
    this.table = this.controlTable();
    this.rightClickFallback = rightClickFallsBackToFloss(this.table, this.defaultsTable());
    this.resolver.setTable(this.table, this.controlSettings());
    this.gamepad.setSwapSticks(this.getSwapSticks());
  }

  /** The stored Swap sticks choice: the right stick moves and the left aims. */
  getSwapSticks(): boolean {
    return parseControlModel(this.controlsRaw).swapSticks;
  }

  /** The stored "Button names" choice (K10). */
  getPadGlyphs(): PadGlyphs {
    return parseControlModel(this.controlsRaw).padGlyphs;
  }

  /** Settings' and the pause card's "Also scrub with Left Shift" (kbm.scrub lists k:225; opt-in only). */
  isScrubWithLeftShift(): boolean {
    return parseControlSettings(this.controlsRaw).scrubWithLeftShift;
  }

  /** Adds or removes Left Shift at once, and stores the choice (read-modify-write). */
  setScrubWithLeftShift(on: boolean): void {
    this.writeControls((raw) => withScrubWithLeftShift(raw, on));
    this.retableControls();
  }

  /** Ground-plane point the active pointer is steering toward (null when not steering). */
  getSteerTarget(): Vec2 | null {
    return this.steerPointerId !== null ? this.steerTarget : null;
  }

  /** True while a mouse/touch is actively steering HYDRA-1 across the tooth surface. */
  isPointerSteering(): boolean {
    return this.steerPointerId !== null;
  }

  /** True while a finger or mouse is down turning the 3D view (an orbit drag). */
  isOrbitDragging(): boolean {
    return this.orbitPointerId !== null;
  }

  private toNdc(clientX: number, clientY: number): { x: number; y: number } {
    return clientToCanvasNdc(clientX, clientY, readCanvasViewport(this.canvas));
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.onUserGesture?.();
      if (e.isTrusted !== false) this.keyboardSeen = true;
      if (this.inStage()) this.lastGameplayInputKind = 'kbm';
      // Any key press may teach a label for its key (F17: never with Shift, Alt or AltGraph down).
      webKeyLabels.learn(e);
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || isModalDialogOpen()) return;

      const code = e.code;
      if ((code === 'Space' || code === 'Enter') && target?.closest('button, a, [role="button"]')) return;

      if (!this.inStage()) return;
      const token = keyToken(code);
      if (!token) return;
      const action = this.resolver.action(token);
      // A bound stage key does nothing else in play (no page scroll, no Firefox Quick Find), even
      // when paused or repeating; a modifier key keeps its default (Shift+Tab, say).
      if (action && STAGE_ACTIONS.has(action) && !MODIFIER_TOKENS.has(token)) e.preventDefault();
      // A repeat is not a press: after an interruption a key still down is pressed again first.
      // Pause acts from the HUD and the global keys from main.ts, which ask the same table.
      if (action === 'moveUp' || action === 'moveDown' || action === 'moveLeft' || action === 'moveRight') this.lastMoveWasArrow = ARROW_TOKENS.has(token);
      this.resolver.setPaused(this.gameplayPausedGetter());
      this.actOn(this.resolver.press(token, 'dom', !e.repeat), token);
    });

    window.addEventListener('keyup', (e) => {
      // macOS browsers send no keyup for a key let go of while Command is down, so it would stay held.
      if (e.key === 'Meta') this.resolver.letGoLane('dom');
      const token = keyToken(e.code);
      if (token) this.resolver.release(token, 'dom');
    });

    // A new size or orientation lets go of the keys and the controller (A19; the finger and the
    // thumb stick are left alone): a held key or button counts again only once pressed again.
    window.addEventListener('resize', () => this.letGoControls());
    if (typeof window !== 'undefined') window.screen?.orientation?.addEventListener?.('change', () => this.letGoControls());

    // A touch laptop (a Surface, say) often reports its trackpad as the main pointer, and a page
    // cannot tell tablet mode from laptop mode; the first real touch says it all.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') this.touchSeen = true;
        if (this.inStage()) this.lastGameplayInputKind = e.pointerType === 'mouse' ? 'kbm' : 'touch';
        if (e.pointerType === 'mouse' && this.inStage()) this.lastPointerMs = nowMs();
        this.livePointers.add(e.pointerId);
      },
      { capture: true, passive: true }
    );

    // The window lost focus, or the page was hidden (which may come with no loss of focus and no
    // "finger lifted"): a key-up or a pointer-up from now on may never arrive.
    window.addEventListener('blur', () => {
      this.windowFocused = false;
      this.suspendInput();
    });
    window.addEventListener('focus', () => {
      this.windowFocused = true;
      void webKeyLabels.refresh(typeof navigator === 'undefined' ? undefined : navigator);
    });
    window.addEventListener('gamepaddisconnected', ({ gamepad }) => {
      if (!this.gamepad.disconnect(gamepad.index, gamepad.id)) return;
      // Fixed steps run before the next render poll. Drop the old controller levels here.
      this.clearGamepadSnapshot();
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.pageVisible = document.visibilityState !== 'hidden';
        if (!this.pageVisible) this.suspendInput();
      });
    }

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // Double-click with a mouse flosses, as How to Play teaches and as in the Mac app. Touch has its
    // own double-tap above, so a touch-made dblclick is ignored.
    this.canvas.addEventListener('dblclick', () => {
      const mode = this.currentModeGetter();
      if ((mode !== 'ARCADE' && mode !== 'PULP_RESCUE') || this.lastPointerType !== 'mouse') return;
      this.pendingFloss = true;
      this.virtualFlossAim = null;
      this.virtualFlossSmartAim = true;
    });

    // Captured drags still target the canvas. A pointer parked on a control
    // must not turn HYDRA-II away from the opening it just cut in the glass.
    this.canvas.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') this.cursorOnCanvas = true;
    });
    this.canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.cursorOnCanvas = false;
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') this.cursorOnCanvas = true;
      this.onUserGesture?.();
      const mode = this.currentModeGetter();

      if (mode === 'ARCADE' || mode === 'PULP_RESCUE') {
        const isMouse = e.pointerType === 'mouse';
        if (!isMouse && this.steerOwner.holds(e.pointerId, this.livePointers, POINTER_EPOCH)) return;
        // Double-tap anywhere on the tooth: auto-aimed Floss (snaps to the nearest alley mouth).
        // A mouse double-click does the same through the browser's own dblclick, so it
        // follows the player's double-click speed.
        this.lastPointerType = e.pointerType;
        const recordTap = isMouse || (
          !this.gameplayPausedGetter() &&
          this.flossTapOwner.began(e.pointerId, this.livePointers, POINTER_EPOCH)
        );
        if (recordTap) {
          const tapNow = { t: performance.now(), x: e.clientX, y: e.clientY };
          if (!isMouse && isDoubleTap(this.lastTap, tapNow)) {
            this.pendingFloss = true;
            this.virtualFlossAim = null;
            this.virtualFlossSmartAim = true;
            this.lastTap = null;
          } else {
            this.lastTap = tapNow;
          }
        }
        const shouldSteer = resolvePointerSteerForType(this.steerPref, e.pointerType);
        if (isMouse) {
          this.updateCursorNdc(e.clientX, e.clientY);
          const prev = this.mouseButtons;
          this.mouseButtons = e.buttons | (MOUSE_BUTTON_BIT[e.button] ?? 0);
          if (e.button === 0) {
            this.mouseLeftHeld = true;
            if (shouldSteer) {
              this.steerOwner.take(e.pointerId, POINTER_EPOCH);
              this.steerNdc.copy(this.cursorNdc);
            }
          }
          this.mouseButtonsChanged(prev, this.mouseButtons, true);
        } else if (shouldSteer) {
          // One-thumb touch / pen: touch the tooth surface to sweep HYDRA-1 there while scrubbing
          this.steerOwner.take(e.pointerId, POINTER_EPOCH);
          this.mouseAimActive = false;
          this.steerNdc.copy(this.toNdc(e.clientX, e.clientY));
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        }
      } else {
        const ndc = this.toNdc(e.clientX, e.clientY);
        const consumed = this.onCanvasPointer?.('down', e.clientX, e.clientY, ndc.x, ndc.y) ?? false;
        if (consumed) {
          // Rubbing / tapping the 3D teeth (or picking a globe city) instead of orbiting
          this.touchPointerId = e.pointerId;
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        } else {
          // Drag-to-orbit Companion teeth gums or Cosmic showcase!
          this.orbitPointerId = e.pointerId;
          this.lastOrbitX = e.clientX;
          this.lastOrbitY = e.clientY;
          // keep the drag even when the finger slides over the story card
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        this.updateCursorNdc(e.clientX, e.clientY);
        // A second mouse button pressed or released while another is held arrives as a
        // pointermove (not pointerdown/up), so chords are read from the button bitmask.
        const prev = this.mouseButtons;
        this.mouseButtons = e.buttons;
        const mode = this.currentModeGetter();
        const inPlay = mode === 'ARCADE' || mode === 'PULP_RESCUE';
        const overCanvas = e.target === this.canvas;
        this.cursorOnCanvas = overCanvas;
        // e.g. right-click Floss while still holding left to scrub
        this.mouseButtonsChanged(prev, e.buttons, inPlay && overCanvas);
        if ((e.buttons & 1) !== 0 && (prev & 1) === 0 && inPlay && overCanvas) {
          this.mouseLeftHeld = true; // left pressed while right is still down
        }
        if ((e.buttons & 1) === 0 && this.mouseLeftHeld) {
          this.mouseLeftHeld = false; // left released while right is still down
          this.steerOwner.ended([e.pointerId]);
        }
      }
      if (this.steerPointerId === e.pointerId) {
        const ndc = this.toNdc(e.clientX, e.clientY);
        this.steerNdc.set(ndc.x, ndc.y);
      }
      if (this.touchPointerId === e.pointerId) {
        const ndc = this.toNdc(e.clientX, e.clientY);
        this.onCanvasPointer?.('move', e.clientX, e.clientY, ndc.x, ndc.y);
      }
      if (this.orbitPointerId === e.pointerId) {
        const dx = e.clientX - this.lastOrbitX;
        const dy = e.clientY - this.lastOrbitY;
        this.lastOrbitX = e.clientX;
        this.lastOrbitY = e.clientY;
        this.onOrbitDrag?.(-dx * 0.007, dy * 0.005);
      }
    });

    const endPointer = (e: PointerEvent) => {
      // A lost capture is not a lifted finger: only an up or a cancel takes it off the screen.
      if (e.type !== 'lostpointercapture') {
        this.livePointers.delete(e.pointerId);
        this.flossTapOwner.ended([e.pointerId]);
      }
      if (e.pointerType === 'mouse') {
        const prev = this.mouseButtons;
        this.mouseButtons = e.buttons;
        this.mouseButtonsChanged(prev, e.buttons, false);
        if ((e.buttons & 1) === 0) this.mouseLeftHeld = false;
      }
      this.steerOwner.ended([e.pointerId]);
      if (this.touchPointerId === e.pointerId) {
        this.touchPointerId = null;
        const ndc = this.toNdc(e.clientX, e.clientY);
        this.onCanvasPointer?.('up', e.clientX, e.clientY, ndc.x, ndc.y);
      }
      if (this.orbitPointerId === e.pointerId) {
        this.orbitPointerId = null;
      }
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('lostpointercapture', endPointer);
  }

  /**
   * Releases held keys, pointers and virtual controls, and drops any Floss, Surge or Scan waiting
   * for the next step. A hidden page, lost focus, pause, screen change or Android background
   * transition may interrupt a keyup or pointerup. A fresh press after the interruption starts
   * input again, just as touch does in the native app (`resetStageInput`, the 3D view's `letGo`).
   */
  releaseAllInput(): void {
    this.resolver.letGo();
    this.mergeState.zipConsumedHold = false;
    this.mouseLeftHeld = false;
    this.mouseButtons = 0;
    this.steerOwner.releaseAll();
    this.flossTapOwner.releaseAll();
    this.livePointers.clear();
    this.orbitPointerId = null;
    if (this.touchPointerId !== null) {
      this.touchPointerId = null;
      // The rub ends as if the finger had lifted; where it was does not matter for that.
      this.onCanvasPointer?.('up', 0, 0, 0, 0);
    }
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
    this.virtualScrubHeld = false;
    this.clearPendingAbilities();
    this.virtualFlossAim = null;
    this.virtualFlossSmartAim = false;
    this.lastTap = null;
  }

  /**
   * The mouse buttons other than the left one went down or up: they go to the resolver on the
   * mouse lane. A press counts only in play over the canvas. While the tables leave right-click
   * unbound and the defaults give it no slot (today's), it keeps its fixed Floss (the m:2 gap,
   * 2.2g-b); the defaults that list it (2.12) end that with no edit here.
   */
  private mouseButtonsChanged(prev: number, next: number, pressAllowed: boolean): void {
    for (const [bit, token] of MOUSE_BUTTON_TOKENS) {
      if ((next & bit) !== 0 && (prev & bit) === 0) {
        if (!pressAllowed) continue;
        this.resolver.setPaused(this.gameplayPausedGetter());
        this.actOn(this.resolver.press(token, 'mouse', true), token);
        if (token === 'm:2' && this.rightClickFallback) this.pendingFloss = true;
      } else if ((next & bit) === 0 && (prev & bit) !== 0) {
        this.resolver.release(token, 'mouse');
      }
    }
  }

  /** Every let-go of the keys and the controller that leaves the pointer alone (resize, orientation). */
  private letGoControls(): void {
    this.resolver.letGo();
    this.mergeState.zipConsumedHold = false;
    this.latchAnalogPad(this.rawPadState);
    this.padState = GAMEPAD_IDLE;
  }

  private updateCursorNdc(clientX: number, clientY: number): void {
    this.mouseAimActive = true;
    const vp = readCanvasViewport(this.canvas);
    const w = Math.max(1, vp.width);
    const h = Math.max(1, vp.height);
    this.cursorNdc.x = ((clientX - vp.left) / w) * 2 - 1;
    this.cursorNdc.y = -((clientY - vp.top) / h) * 2 + 1;
  }

  // Mobile Virtual Thumb Deck Controls
  setVirtualMove(dx: number, dz: number, autoScrub = true): void {
    this.onUserGesture?.();
    this.virtualMoveX = dx;
    this.virtualMoveZ = dz;
    this.virtualScrubHeld = autoScrub && Math.hypot(dx, dz) > 0.06;
  }

  /**
   * The on-screen thumbstick, as in the native app (`setVirtualStick`): a direction from where the
   * thumb landed, and scrubbing for as long as it is held, even resting still in the middle.
   */
  setVirtualStick(moveX: number, moveZ: number, held: boolean): void {
    // the press is the gesture; the moves after it need not set the whole sound mix again
    if (held && !this.virtualScrubHeld) {
      if (this.lastGameplayInputKind === 'touch') this.mouseAimActive = false;
      this.onUserGesture?.();
    }
    this.virtualMoveX = moveX;
    this.virtualMoveZ = moveZ;
    this.virtualScrubHeld = held;
  }

  hasSeenKeyboard(): boolean {
    return this.keyboardSeen;
  }

  /** The last input used in a stage (keys and mouse count as one), or null. */
  getLastGameplayInput(): 'touch' | 'kbm' | 'pad' | null {
    return this.lastGameplayInputKind;
  }

  private inStage(): boolean {
    const mode = this.currentModeGetter();
    return mode === 'ARCADE' || mode === 'PULP_RESCUE';
  }

  /** The screen has been touched since the page opened (the thumbstick then appears there too). */
  hasSeenTouch(): boolean {
    return this.touchSeen;
  }

  /** A touch screen (the thumbstick is shown there). */
  isCoarsePointer(): boolean {
    return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);
  }

  setVirtualScrubHeld(held: boolean): void {
    this.onUserGesture?.();
    this.virtualScrubHeld = held;
  }

  triggerVirtualFloss(aimWorldOffset?: Vec2 | null): void {
    this.onUserGesture?.();
    this.virtualFlossAim = aimWorldOffset ?? null;
    this.virtualFlossSmartAim = !aimWorldOffset;
    this.pendingFloss = true;
  }

  triggerVirtualRinse(): void {
    this.onUserGesture?.();
    this.pendingRinse = true;
  }

  triggerVirtualDisclose(): void {
    this.onUserGesture?.();
    this.pendingDisclose = true;
  }

  /** The Android activity can go inactive while the WebView is still visible and focused. */
  setNativeAppActive(active: boolean): void {
    this.nativeAppActive = active;
    if (!active) this.suspendInput();
  }

  /** Android may give another window focus while the activity and WebView remain active. */
  setNativeGamepadWindowFocused(focused: boolean): void {
    if (this.nativeGamepadWindowFocused === focused) return;
    this.nativeGamepadWindowFocused = focused;
    if (!focused) this.suspendGamepad();
  }

  /** The base command's waiting Floss, Surge and Scan (pointer, touch and HUD). */
  private clearPendingAbilities(): void {
    this.pendingFloss = false;
    this.pendingRinse = false;
    this.pendingDisclose = false;
  }

  /** The controller went away: its holds end; a Floss, Surge or Scan it already asked for still fires. */
  private clearGamepadSnapshot(): void {
    this.rawPadState = GAMEPAD_IDLE;
    this.padState = GAMEPAD_IDLE;
    for (let i = 0; i < 16; i++) if ((this.padMask & (1 << i)) !== 0) this.resolver.release(padToken(i), 'pad');
    this.resolver.clearPadLatch();
    this.padMask = 0;
  }

  private suspendGamepad(): void {
    // The next fixed step can run before there is another opportunity to poll the controller.
    this.rawPadState = GAMEPAD_IDLE;
    this.padState = GAMEPAD_IDLE;
    this.resolver.letGoLane('pad');
    this.gamepad.suspend();
  }

  private suspendInput(): void {
    this.cursorOnCanvas = false;
    this.suspendGamepad();
    this.releaseAllInput();
  }

  private gamepadInForeground(): boolean {
    return this.windowFocused && this.pageVisible && this.nativeAppActive && this.nativeGamepadWindowFocused;
  }

  /**
   * Read the game controller. Call once per rendered frame (also while paused, so Start can unpause).
   */
  pollGamepad(): void {
    if (!this.gamepadInForeground()) return;
    this.applyGamepadSnapshot(this.gamepad.poll(readGamepads()));
  }

  /** End gameplay input before any fixed step can run on either side of the Pause card. */
  pauseGamepadGameplay(): void {
    // A key or touch can open or close the card between polls. Record the current held buttons
    // without dispatching them, so Resume cannot turn a just-held B into Scan or A into scrub.
    if (!this.dispatchingGamepadPause && this.gamepadInForeground() && typeof navigator !== 'undefined'
        && typeof navigator.getGamepads === 'function') {
      this.rawPadState = this.gamepad.poll(readGamepads());
    }
    this.clearGamepadGameplay();
  }

  /** A new screen or dive must never inherit a held or just-pressed controller action. */
  resetGamepadForScreenChange(): void {
    this.clearGamepadGameplay();
    this.gamepad.requireBaseline();
  }

  private clearGamepadGameplay(): void {
    this.padLaneOff(this.rawPadState);
    this.pauseMenuDirectionHeld = readPauseMenuGamepad(true, this.rawPadState).directionHeld;
  }

  /** A controller press or stick push counts as a gesture (it may start the audio): each press, and twice a second while held. */
  private padGesture(snap: GamepadSnapshot): void {
    const now = nowMs();
    if (!snap.anyInput) this.padGestureMs = Number.NEGATIVE_INFINITY;
    else if (
      snap.confirmPressed || snap.backPressed || snap.flossPressed || snap.rinsePressed || snap.pausePressed ||
      now - this.padGestureMs >= 500
    ) {
      this.padGestureMs = now;
      this.onUserGesture?.();
    }
  }

  private dispatchGamepadPause(command?: PauseMenuGamepadCommand): void {
    this.dispatchingGamepadPause = true;
    try {
      if (command) this.onPauseMenuCommand?.(command);
      else this.onPauseRequested?.();
    } finally {
      this.dispatchingGamepadPause = false;
    }
  }

  private latchAnalogPad(snap: GamepadSnapshot): void {
    this.padStickLatched ||= snap.stickX !== 0 || snap.stickZ !== 0;
    this.padAimLatched ||= snap.aimX !== 0 || snap.aimZ !== 0;
  }

  /**
   * The controller does not play this sample (a screen over it, a menu, Pause, a baseline): what it
   * holds is let go and counts again only once released, the edges only it asked for are dropped,
   * and the sticks wait for rest.
   */
  private padLaneOff(snap: GamepadSnapshot): void {
    // A button seen up arms again, including one let go of while nobody was listening.
    for (let i = 0; i < 16; i++) if ((snap.buttons & (1 << i)) === 0) this.resolver.release(padToken(i), 'pad');
    this.resolver.letGoLane('pad');
    const down = this.padDownScratch;
    down.length = 0;
    for (let i = 0; i < 16; i++) if ((snap.buttons & (1 << i)) !== 0) down.push(padToken(i));
    this.resolver.baseline('pad', down);
    this.padMask = snap.buttons;
    this.latchAnalogPad(snap);
    this.padState = GAMEPAD_IDLE;
  }

  /**
   * The controller plays this sample: buttons that went down are pressed, then those that went up
   * are released, so a hand-off within one sample (A to RT, X to RB) stays one hold. A sample that
   * opens Pause keeps its holds but not its edges. Returns whether it asks for Pause: a press of a
   * button the table gives to Pause, or Start while the table gives it to nothing else.
   */
  private padLaneLive(snap: GamepadSnapshot): boolean {
    this.padPausePressed = false;
    const prev = this.padMask;
    const next = snap.buttons;
    this.resolver.setPaused(false);
    for (let i = 0; i < 16; i++) {
      const bit = 1 << i;
      if ((next & bit) !== 0 && (prev & bit) === 0) this.actOn(this.resolver.press(padToken(i), 'pad', true), padToken(i));
    }
    for (let i = 0; i < 16; i++) {
      const bit = 1 << i;
      if ((next & bit) === 0 && (prev & bit) !== 0) this.resolver.release(padToken(i), 'pad');
    }
    this.padMask = next;
    const startAction = this.resolver.action(padToken(9));
    const pauses = this.padPausePressed || (snap.pausePressed && (!startAction || startAction === 'pause'));
    if (pauses) this.resolver.dropEdges('pad');
    this.padState = {
      stickX: this.padStickLatched ? 0 : snap.stickX,
      stickZ: this.padStickLatched ? 0 : snap.stickZ,
      aimX: this.padAimLatched ? 0 : snap.aimX,
      aimZ: this.padAimLatched ? 0 : snap.aimZ,
    };
    return pauses;
  }

  /** Split out so tests can feed a snapshot without a real controller. */
  applyGamepadSnapshot(snap: GamepadSnapshot): void {
    if (!this.gamepadInForeground()) return;
    this.rawPadState = snap;
    // A stick rearms on a sampled rest. A disconnected controller supplies an idle sample.
    this.padStickLatched &&= snap.stickX !== 0 || snap.stickZ !== 0;
    this.padAimLatched &&= snap.aimX !== 0 || snap.aimZ !== 0;

    if (this.onOverlayGamepadSample?.(snap)) {
      // Buttons held on the screen must be let go before they act in the game or menu below.
      this.padLaneOff(snap);
      this.pauseMenuWasCovered = true;
      this.pauseMenuDirectionHeld = readPauseMenuGamepad(true, snap).directionHeld;
      this.padGesture(snap);
      return;
    }

    const mode = this.currentModeGetter();
    if (snap.anyInput && (mode === 'ARCADE' || mode === 'PULP_RESCUE')) this.lastGameplayInputKind = 'pad';
    if (mode === 'ARCADE' && this.arcadeFinaleActiveGetter()) {
      // Keep polling the owned controller for edge history and the next screen's release latches.
      this.padLaneOff(snap);
      this.padGesture(snap);
      this.onArcadeFinaleGamepadSample?.(snap);
      return;
    }
    if (mode === 'COSMIC_INTRO' || mode === 'HUB' || mode === 'REPORT') {
      this.padLaneOff(snap);
      this.padGesture(snap);
      const onMenuSample = mode === 'HUB' ? this.onHomeGamepadSample
        : mode === 'REPORT' ? this.onMissionReportGamepadSample : this.onCosmicIntroGamepadSample;
      onMenuSample?.(snap);
      return;
    }

    // While the card owns input, gameplay stays neutral while button history keeps advancing.
    const paused = this.gameplayPausedGetter();
    const pauseMenuCovered = this.pauseMenuCoveredGetter();
    const pauseMenuUncovered = this.pauseMenuWasCovered && !pauseMenuCovered;
    this.pauseMenuWasCovered = pauseMenuCovered;
    // A held control may have exposed the controller or been pressed while the app was away; only a
    // stage plays the controller (the 2-Min Brush reads Start alone).
    let pauses = snap.pausePressed;
    if (paused || snap.baseline || (mode !== 'ARCADE' && mode !== 'PULP_RESCUE')) this.padLaneOff(snap);
    else pauses = this.padLaneLive(snap);
    if (paused) {
      this.clearPendingAbilities();
      // Track held inputs behind the topmost overlay. Its dismissal is not a fresh menu press.
      const menuSample = pauseMenuUncovered ? { ...snap, baseline: true } : snap;
      const menu = readPauseMenuGamepad(this.pauseMenuDirectionHeld, menuSample);
      this.pauseMenuDirectionHeld = menu.directionHeld;
      this.padGesture(snap);
      if (!pauseMenuCovered && menu.command) {
        if (this.onPauseMenuCommand) this.dispatchGamepadPause(menu.command);
        else if (snap.pausePressed) this.dispatchGamepadPause();
      }
      return;
    }
    if (!snap.connected) return;
    this.padGesture(snap);
    // Pause can synchronously open the card. Menu actions from this sample stay in gameplay.
    if (!pauseMenuCovered && !pauseMenuUncovered && pauses) this.dispatchGamepadPause();
  }

  isGamepadConnected(): boolean {
    return this.rawPadState.connected;
  }

  /** What the legend scheme reads (§2.10): pad, then arrows, then a recent mouse, else WASD. */
  legendInputs(now: number = nowMs()): LegendInputs {
    return { lastGameplayFromPad: this.lastGameplayInputKind === 'pad', lastMoveWasArrow: this.lastMoveWasArrow, lastPointerMs: this.lastPointerMs, nowMs: now };
  }

  /** The connected controller's `Gamepad.id` and mapping, or null. */
  getGamepadInfo(): { id: string; mapping: string } | null {
    return this.rawPadState.connected ? this.gamepad.ownerInfo() : null;
  }

  /**
   * Controller rumble and subtle phone haptics for hits, big moments and the 2-Min Brush's cues.
   * Nothing at all while Settings' Vibration is off (Less Camera Motion no longer decides this).
   */
  rumble(strength01: number, durationMs: number): void {
    if (!readVibrationEnabled()) return;
    this.gamepad.rumble(strength01, durationMs);
    triggerNativeHaptic(strength01, durationMs);
  }

  /** The controller's analog levels as the resolver hands them on. */
  private analog(): AnalogLevels {
    const p = this.padState;
    return { stickX: p.stickX, stickZ: p.stickZ, aimX: p.aimX, aimZ: p.aimZ, aimLive: p.aimX !== 0 || p.aimZ !== 0 };
  }

  /** Scrubbing held by the pointer, a finger or the thumb stick (the table's keys and buttons are the resolver's). */
  private baseScrub(): boolean {
    return this.mouseLeftHeld || this.virtualScrubHeld || this.steerPointerId !== null;
  }

  /**
   * The move before pointer steering, by precedence (DESIGN §2.8): keys and the D-pad when they
   * move, else the controller stick, else the thumb stick. Pointer steering takes over only when
   * this is near zero.
   */
  private laneMove(mb: Pick<ControlMailboxState, 'moveX' | 'moveZ' | 'stickX' | 'stickZ'>): { moveX: number; moveZ: number } {
    if (mb.moveX !== 0 || mb.moveZ !== 0) return { moveX: mb.moveX, moveZ: mb.moveZ };
    if (mb.stickX !== 0 || mb.stickZ !== 0) return { moveX: mb.stickX, moveZ: mb.stickZ };
    return { moveX: this.virtualMoveX, moveZ: this.virtualMoveZ };
  }

  /** The brush is scrubbing: held, or moving with auto-scrub on (the foam and scrub sound follow this). */
  isScrubInputActive(): boolean {
    const levels = this.resolver.levels(this.analog());
    if (this.baseScrub() || levels.scrubHeld) return true;
    const { moveX, moveZ } = this.laneMove(levels);
    return isAutoScrubbing(levels.scrubWhileMoving, moveX, moveZ);
  }

  sampleSessionCommand(
    camera: THREE.Camera,
    probePos: Vec2,
    probeY: number,
    gatedByTransition: boolean,
    dt: number,
    session?: { zipActive: boolean; surgeAutoReady: boolean; canvasAimOnly?: boolean }
  ): SessionInputCommand {
    // The input and the fixed step share this thread: publish right before the step takes.
    this.resolver.publish(this.mailbox, this.analog());
    const mb = this.mailbox.take();
    if (gatedByTransition) {
      // A gated step is neutral, and what was waiting for it is dropped with it.
      this.clearPendingAbilities();
      this.virtualFlossAim = null;
      this.virtualFlossSmartAim = false;
      return {
        moveX: 0,
        moveZ: 0,
        scrubHeld: false,
        aimWorldPos: null,
        fireFlossRequested: false,
        fireRinseRequested: false,
        fireDiscloseRequested: false,
      };
    }

    Object.assign(this.mergeView, mb);
    const lane = this.laneMove(mb);
    let moveX = this.virtualMoveX;
    let moveZ = this.virtualMoveZ;

    // Drag/click-to-steer: sweep HYDRA-1 toward the touched tooth surface (keys, sticks and the thumb pad win)
    if (this.steerPointerId !== null && Math.hypot(lane.moveX, lane.moveZ) < 0.05) {
      this.groundPlane.constant = -probeY;
      this.raycaster.setFromCamera(this.steerNdc, camera);
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.hitVec3)) {
        this.steerTarget = { x: this.hitVec3.x, z: this.hitVec3.z };
        const steer = smoothSteerVector(
          this.steerSmooth,
          computePointerSteer(probePos, this.steerTarget),
          dt
        );
        this.steerSmooth = steer;
        moveX = steer.moveX;
        moveZ = steer.moveZ;
        // A stick resting inside the steering threshold does not hold the pointer back.
        this.mergeView.stickX = 0;
        this.mergeView.stickZ = 0;
      }
    } else {
      this.steerSmooth = { moveX: 0, moveZ: 0 };
    }

    // Touch steering retires a parked cursor. An already held mouse button
    // still aims until it lifts, then the finger owns aim again.
    const mouseAims = this.mouseAimActive || this.mouseButtons !== 0;
    let aimWorldPos: Vec2 | null = null;
    if (mb.aimX !== 0 || mb.aimZ !== 0) {
      // Right stick aims the floss from the probe outward.
      aimWorldPos = {
        x: probePos.x + mb.aimX * FLOSS_AIM_LENGTH,
        z: probePos.z + mb.aimZ * FLOSS_AIM_LENGTH,
      };
    } else if (this.virtualFlossAim) {
      aimWorldPos = {
        x: probePos.x + this.virtualFlossAim.x * FLOSS_AIM_LENGTH,
        z: probePos.z + this.virtualFlossAim.z * FLOSS_AIM_LENGTH,
      };
    } else if (!this.virtualFlossSmartAim && mouseAims && (!session?.canvasAimOnly || this.cursorOnCanvas)) {
      this.groundPlane.constant = -probeY;
      this.raycaster.setFromCamera(this.cursorNdc, camera);
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.hitVec3)) {
        aimWorldPos = { x: this.hitVec3.x, z: this.hitVec3.z };
      }
    } else if (!this.virtualFlossSmartAim && this.steerPointerId !== null && this.steerTarget) {
      aimWorldPos = { x: this.steerTarget.x, z: this.steerTarget.z };
    }

    // The base (thumb stick or pointer, finger, HUD buttons) merged with the controls lanes: keys
    // and the D-pad win, then the stick; scrub is held or auto-scrub on the final move.
    const cmd: SessionInputCommand = mergeCommand(
      {
        moveX,
        moveZ,
        scrubHeld: this.baseScrub(),
        aimWorldPos,
        fireFlossRequested: this.pendingFloss,
        fireRinseRequested: this.pendingRinse,
        fireDiscloseRequested: this.pendingDisclose,
      },
      this.mergeView,
      // The session's own zip (a held Floss zips once, F13) and whether its Surge meter filled in play
      // (auto-fire never fires a meter that starts full; without the session's word it fires nothing).
      { probe: probePos, flossLength: FLOSS_AIM_LENGTH, zipActive: session?.zipActive ?? false, surgeAutoReady: session?.surgeAutoReady ?? false },
      this.mergeState
    );

    this.clearPendingAbilities();
    this.virtualFlossAim = null;
    this.virtualFlossSmartAim = false;

    return cmd;
  }
}
