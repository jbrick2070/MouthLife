import * as THREE from 'three';
import { readControlSettings, writeScrubWhileMoving, writeScrubWithLeftShift } from './controls/controlBindings';
import { isAutoScrubbing } from './controls/controlMerge';
import { triggerNativeHaptic } from './nativePlatform';
import { ScenePointerOwner } from './pointerOwner';
import type { SessionInputCommand } from './sim/WorldSession';
import type { AppMode, Vec2 } from './types';

import { capGamepadMovement, GAMEPAD_IDLE, GamepadInput, type GamepadSnapshot } from './GamepadInput';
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

export class InputManager {
  private keysDown = new Set<string>();
  private mouseLeftHeld = false;
  /** Mouse button bitmask from the last mouse event (1 = left, 2 = right). */
  private mouseButtons = 0;
  private cursorNdc = new THREE.Vector2(0, 0);
  private hasCursorMoved = false;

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

  // Edge-triggered one-shot requests
  private pendingFloss = false;
  private readonly gamepad = new GamepadInput();
  private windowFocused = true;
  private pageVisible = true;
  private nativeAppActive = true;
  private nativeGamepadWindowFocused: boolean;
  private rawPadState: GamepadSnapshot = GAMEPAD_IDLE;
  private padState: Pick<GamepadSnapshot, 'moveX' | 'moveZ' | 'aimX' | 'aimZ' | 'scrubHeld'> = GAMEPAD_IDLE;
  private padStickLatched = false;
  private padDpadLatched = false;
  private padAimLatched = false;
  private padScrubLatched = false;
  private pauseMenuDirectionHeld = false;
  private pauseMenuWasCovered = false;
  private dispatchingGamepadPause = false;
  private pendingPadFloss = false;
  private pendingPadRinse = false;
  private pendingPadDisclose = false;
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
   * "Scrub automatically while moving" (mouthlife.controls.v1, scrubMode "auto"): a setting, not
   * held input, so letting go of input (`releaseAllInput`) never turns it off. Not the thumb
   * stick's `autoScrub` parameter (`setVirtualMove`), which is its own rule.
   */
  private scrubWhileMoving = false;
  /**
   * "Also scrub with Left Shift" (kbm.scrub lists k:225; opt-in only, never a default): a held
   * ShiftLeft scrubs. A setting, kept through every let-go like the one above.
   */
  private scrubWithLeftShift = false;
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
    const controls = readControlSettings();
    this.scrubWhileMoving = controls.scrubWhileMoving;
    this.scrubWithLeftShift = controls.scrubWithLeftShift;
    this.bindEvents();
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

  /** Settings' and the pause card's "Scrub automatically while moving". */
  isScrubWhileMoving(): boolean {
    return this.scrubWhileMoving;
  }

  /** Turns auto-scrub on or off at once, and stores the choice (read-modify-write). */
  setScrubWhileMoving(on: boolean): void {
    this.scrubWhileMoving = on;
    writeScrubWhileMoving(on);
  }

  /** Settings' and the pause card's "Also scrub with Left Shift". */
  isScrubWithLeftShift(): boolean {
    return this.scrubWithLeftShift;
  }

  /** Adds or removes Left Shift at once, and stores the choice (read-modify-write). */
  setScrubWithLeftShift(on: boolean): void {
    this.scrubWithLeftShift = on;
    writeScrubWithLeftShift(on);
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
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    return { x: (clientX / w) * 2 - 1, y: -(clientY / h) * 2 + 1 };
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.onUserGesture?.();
      if (e.isTrusted !== false) this.keyboardSeen = true;
      if (this.inStage()) this.lastGameplayInputKind = 'kbm';
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || isModalDialogOpen()) return;

      const code = e.code;
      if (code === 'Space' && target?.closest('button, a, [role="button"]')) return;

      const mode = this.currentModeGetter();
      if (mode !== 'ARCADE' && mode !== 'PULP_RESCUE') return;
      if (code === 'KeyR') e.preventDefault();
      // After an interruption, a key that is still down must be released and pressed again.
      if (e.repeat || this.gameplayPausedGetter()) return;
      this.keysDown.add(code);
      if (code === 'KeyE') {
        this.pendingFloss = true;
      } else if (code === 'KeyQ') {
        this.pendingRinse = true;
      } else if (code === 'KeyR') {
        this.pendingDisclose = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    // A touch laptop (a Surface, say) often reports its trackpad as the main pointer, and a page
    // cannot tell tablet mode from laptop mode; the first real touch says it all.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') this.touchSeen = true;
        if (this.inStage()) this.lastGameplayInputKind = e.pointerType === 'mouse' ? 'kbm' : 'touch';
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
    window.addEventListener('focus', () => { this.windowFocused = true; });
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

    this.canvas.addEventListener('pointerdown', (e) => {
      this.onUserGesture?.();
      const mode = this.currentModeGetter();
      this.updateCursorNdc(e.clientX, e.clientY);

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
          this.mouseButtons = e.buttons;
          if (e.button === 0) {
            this.mouseLeftHeld = true;
            if (shouldSteer) {
              this.steerOwner.take(e.pointerId, POINTER_EPOCH);
              this.steerNdc.copy(this.cursorNdc);
            }
          } else if (e.button === 2) {
            this.pendingFloss = true;
          }
        } else if (shouldSteer) {
          // One-thumb touch / pen: touch the tooth surface to sweep HYDRA-1 there while scrubbing
          this.steerOwner.take(e.pointerId, POINTER_EPOCH);
          this.steerNdc.copy(this.cursorNdc);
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
        this.hasCursorMoved = true;
        // A second mouse button pressed or released while another is held arrives as a
        // pointermove (not pointerdown/up), so chords are read from the button bitmask.
        const prev = this.mouseButtons;
        this.mouseButtons = e.buttons;
        const mode = this.currentModeGetter();
        const inPlay = mode === 'ARCADE' || mode === 'PULP_RESCUE';
        const overCanvas = e.target === this.canvas;
        if ((e.buttons & 2) !== 0 && (prev & 2) === 0 && inPlay && overCanvas) {
          this.pendingFloss = true; // right-click floss while still holding left to scrub
        }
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
        this.mouseButtons = e.buttons;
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
    this.keysDown.clear();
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

  private updateCursorNdc(clientX: number, clientY: number): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.cursorNdc.x = (clientX / w) * 2 - 1;
    this.cursorNdc.y = -(clientY / h) * 2 + 1;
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
    if (held) this.onUserGesture?.();
    this.virtualMoveX = moveX;
    this.virtualMoveZ = moveZ;
    this.virtualScrubHeld = held;
  }

  /** The screen has been touched since the page opened (the thumbstick then appears there too). */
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

  private clearPendingPadAbilities(): void {
    this.pendingPadFloss = false;
    this.pendingPadRinse = false;
    this.pendingPadDisclose = false;
  }

  private clearPendingAbilities(): void {
    this.pendingFloss = false;
    this.pendingRinse = false;
    this.pendingDisclose = false;
    this.clearPendingPadAbilities();
  }

  private clearGamepadSnapshot(): void {
    this.rawPadState = GAMEPAD_IDLE;
    this.padState = GAMEPAD_IDLE;
  }

  private suspendGamepad(): void {
    // The next fixed step can run before there is another opportunity to poll the controller.
    this.clearGamepadSnapshot();
    this.clearPendingPadAbilities();
    this.gamepad.suspend();
  }

  private suspendInput(): void {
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
    this.latchHeldGamepadControls(this.rawPadState);
    this.pauseMenuDirectionHeld = readPauseMenuGamepad(true, this.rawPadState).directionHeld;
    this.padState = GAMEPAD_IDLE;
    this.clearPendingPadAbilities();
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

  private latchHeldGamepadControls(snap: GamepadSnapshot): void {
    this.padStickLatched ||= snap.stickX !== 0 || snap.stickZ !== 0;
    this.padDpadLatched ||= snap.dpadHeld;
    this.padAimLatched ||= snap.aimX !== 0 || snap.aimZ !== 0;
    this.padScrubLatched ||= snap.scrubHeld;
  }

  /** Split out so tests can feed a snapshot without a real controller. */
  applyGamepadSnapshot(snap: GamepadSnapshot): void {
    if (!this.gamepadInForeground()) return;
    this.rawPadState = snap;
    // An input rearms on a sampled release. A disconnected controller supplies an idle sample.
    this.padStickLatched &&= snap.stickX !== 0 || snap.stickZ !== 0;
    this.padDpadLatched &&= snap.dpadHeld;
    this.padAimLatched &&= snap.aimX !== 0 || snap.aimZ !== 0;
    this.padScrubLatched &&= snap.scrubHeld;

    if (this.onOverlayGamepadSample?.(snap)) {
      // Buttons held on the screen must be let go before they act in the game or menu below.
      this.latchHeldGamepadControls(snap);
      this.padState = GAMEPAD_IDLE;
      this.clearPendingPadAbilities();
      this.pauseMenuWasCovered = true;
      this.pauseMenuDirectionHeld = readPauseMenuGamepad(true, snap).directionHeld;
      if (snap.anyInput) this.onUserGesture?.();
      return;
    }

    const mode = this.currentModeGetter();
    if (snap.anyInput && (mode === 'ARCADE' || mode === 'PULP_RESCUE')) this.lastGameplayInputKind = 'pad';
    if (mode === 'ARCADE' && this.arcadeFinaleActiveGetter()) {
      // Keep polling the owned controller for edge history and the next screen's release latches.
      this.padState = GAMEPAD_IDLE;
      this.clearPendingPadAbilities();
      if (snap.anyInput) this.onUserGesture?.();
      this.onArcadeFinaleGamepadSample?.(snap);
      return;
    }
    if (mode === 'COSMIC_INTRO' || mode === 'HUB' || mode === 'REPORT') {
      this.padState = GAMEPAD_IDLE;
      this.clearPendingPadAbilities();
      if (snap.anyInput) this.onUserGesture?.();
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
    // A held control may have exposed the controller or been pressed while the app was away.
    if (paused || snap.baseline) this.latchHeldGamepadControls(snap);
    if (paused) {
      this.padState = GAMEPAD_IDLE;
      this.clearPendingAbilities();
    } else if (this.padStickLatched || this.padDpadLatched || this.padAimLatched || this.padScrubLatched) {
      const move = capGamepadMovement(
        (this.padStickLatched ? 0 : snap.stickX) + (this.padDpadLatched ? 0 : snap.dpadX),
        (this.padStickLatched ? 0 : snap.stickZ) + (this.padDpadLatched ? 0 : snap.dpadZ)
      );
      this.padState = {
        ...move,
        aimX: this.padAimLatched ? 0 : snap.aimX,
        aimZ: this.padAimLatched ? 0 : snap.aimZ,
        scrubHeld: !this.padScrubLatched && snap.scrubHeld,
      };
    } else {
      this.padState = snap;
    }
    if (paused) {
      // Track held inputs behind the topmost overlay. Its dismissal is not a fresh menu press.
      const menuSample = pauseMenuUncovered ? { ...snap, baseline: true } : snap;
      const menu = readPauseMenuGamepad(this.pauseMenuDirectionHeld, menuSample);
      this.pauseMenuDirectionHeld = menu.directionHeld;
      if (snap.anyInput) this.onUserGesture?.();
      if (!pauseMenuCovered && menu.command) {
        if (this.onPauseMenuCommand) this.dispatchGamepadPause(menu.command);
        else if (snap.pausePressed) this.dispatchGamepadPause();
      }
      return;
    }
    if (!snap.connected) return;
    if (snap.anyInput) this.onUserGesture?.();
    if ((mode === 'ARCADE' || mode === 'PULP_RESCUE') && !snap.pausePressed) {
      if (snap.flossPressed) this.pendingPadFloss = true;
      if (snap.rinsePressed) this.pendingPadRinse = true;
      if (snap.scanPressed) this.pendingPadDisclose = true;
    }
    // Start can synchronously open the card. Menu actions from this sample stay in gameplay.
    if (!pauseMenuCovered && !pauseMenuUncovered && snap.pausePressed) this.dispatchGamepadPause();
  }

  isGamepadConnected(): boolean {
    return this.rawPadState.connected;
  }

  /** The connected controller's `Gamepad.id` and mapping, or null. */
  getGamepadInfo(): { id: string; mapping: string } | null {
    return this.rawPadState.connected ? this.gamepad.ownerInfo() : null;
  }

  /** Controller rumble and subtle phone haptics for hits and big moments. */
  rumble(strength01: number, durationMs: number): void {
    this.gamepad.rumble(strength01, durationMs);
    triggerNativeHaptic(strength01, durationMs);
  }

  /** Scrubbing held by a button, key, finger or pointer (not auto-scrub). */
  private isHeldScrubActive(): boolean {
    return (
      this.padState.scrubHeld ||
      this.mouseLeftHeld ||
      this.keysDown.has('Space') ||
      (this.scrubWithLeftShift && this.keysDown.has('ShiftLeft')) ||
      this.virtualScrubHeld ||
      this.steerPointerId !== null
    );
  }

  /**
   * The move from the thumb stick, the keys and the controller, summed before the session clamps
   * it. Pointer steering replaces it only when this is near zero, and steering always scrubs, so
   * this is the final move as far as auto-scrub is concerned (twin: `MacStageInput.apply`).
   */
  private laneMove(): { moveX: number; moveZ: number } {
    let moveX = this.virtualMoveX;
    let moveZ = this.virtualMoveZ;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) moveX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) moveX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) moveZ -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) moveZ += 1;
    moveX += this.padState.moveX;
    moveZ += this.padState.moveZ;
    return { moveX, moveZ };
  }

  /** The brush is scrubbing: held, or moving with auto-scrub on (the foam and scrub sound follow this). */
  isScrubInputActive(): boolean {
    if (this.isHeldScrubActive()) return true;
    const { moveX, moveZ } = this.laneMove();
    return isAutoScrubbing(this.scrubWhileMoving, moveX, moveZ);
  }

  sampleSessionCommand(
    camera: THREE.Camera,
    probePos: Vec2,
    probeY: number,
    gatedByTransition: boolean,
    dt: number
  ): SessionInputCommand {
    if (gatedByTransition) {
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

    let { moveX, moveZ } = this.laneMove();

    // Drag/click-to-steer: sweep HYDRA-1 toward the touched tooth surface (keys & thumb pad win)
    if (this.steerPointerId !== null && Math.hypot(moveX, moveZ) < 0.05) {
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
      }
    } else {
      this.steerSmooth = { moveX: 0, moveZ: 0 };
    }

    let aimWorldPos: Vec2 | null = null;
    if (this.padState.aimX !== 0 || this.padState.aimZ !== 0) {
      // Right stick aims the floss from the probe outward.
      aimWorldPos = {
        x: probePos.x + this.padState.aimX * 4.5,
        z: probePos.z + this.padState.aimZ * 4.5,
      };
    } else if (this.virtualFlossAim) {
      aimWorldPos = {
        x: probePos.x + this.virtualFlossAim.x * 4.5,
        z: probePos.z + this.virtualFlossAim.z * 4.5,
      };
    } else if (!this.virtualFlossSmartAim && this.hasCursorMoved) {
      this.groundPlane.constant = -probeY;
      this.raycaster.setFromCamera(this.cursorNdc, camera);
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.hitVec3)) {
        aimWorldPos = { x: this.hitVec3.x, z: this.hitVec3.z };
      }
    } else if (!this.virtualFlossSmartAim && this.steerPointerId !== null && this.steerTarget) {
      aimWorldPos = { x: this.steerTarget.x, z: this.steerTarget.z };
    }

    const cmd: SessionInputCommand = {
      moveX,
      moveZ,
      // held scrub, or auto-scrub on the final move (after steering replaced a still lane move)
      scrubHeld: this.isHeldScrubActive() || isAutoScrubbing(this.scrubWhileMoving, moveX, moveZ),
      aimWorldPos,
      fireFlossRequested: this.pendingFloss || this.pendingPadFloss,
      fireRinseRequested: this.pendingRinse || this.pendingPadRinse,
      fireDiscloseRequested: this.pendingDisclose || this.pendingPadDisclose,
    };

    this.clearPendingAbilities();
    this.virtualFlossAim = null;
    this.virtualFlossSmartAim = false;

    return cmd;
  }
}
