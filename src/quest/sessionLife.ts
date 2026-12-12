// Q3c.1: session lifecycle, pause gating and recenter comfort fade (docs/quest-cockpit.md §6, Q3c).
// Pure state machines (no DOM, no three.js, no WebXR globals), so vitest can drive every transition:
// - XR visibility ('visible-blurred' and 'hidden') and lost tracking pause the run. A visible
//   frame with a viewer pose is required before play resumes.
// - Ending a session parks the run in its own exited-paused state (the desktop preview keeps rendering
//   while the run stands still through exit, failed requestSession attempts, and setup of the next
//   session). It resumes only once a new session is ready, visible, and has delivered a viewer pose.
// - System recenter (XRReferenceSpace 'reset') covers the instant origin shift with a 150 ms comfort
//   fade (same MAP_FADE_SEC duration as Y, without swapping views).

import { MAP_FADE_SEC } from './cockpit/viewSwitch';
import type { View } from './input/QuestInput';
import { describeError, idleStatus, type QuestMode, type XRSupport } from './xrSupport';

export type SessionVisibility = 'visible' | 'visible-blurred' | 'hidden';

export type PauseReason = 'visibility' | 'starting' | 'exited' | 'awaiting-pose';

/** The dash/panel line shown while the XR session is visible-blurred (system overlay / menu). */
export const BLURRED_PAUSE_LINE = 'Paused';

/**
 * Which view a re-entered (or newly started) session uses:
 * - Passthrough (`immersive-ar`) always uses the table (existing policy until Q6).
 * - Reduce Motion always opens at the table.
 * - Normal VR preserves the player's current view (cab stays cab; table after Y stays table).
 */
export function reentryView(current: View, reducedMotion: boolean, mode: QuestMode): View {
  if (mode === 'immersive-ar' || reducedMotion) return 'table';
  return current;
}

/** 2D status line when a live run is parked after session exit (with or without a failed re-entry error). */
export function exitedStatus(support: XRSupport, error: unknown = null): string {
  if (error !== null) return `Run paused. ${describeError(error)}`;
  if (support.vr && support.ar) return 'Run paused. Choose Enter VR or Passthrough to resume.';
  if (support.vr) return 'Run paused. Choose Enter VR to resume.';
  if (support.ar) return 'Run paused. Choose Passthrough to resume.';
  return `Run paused. ${idleStatus(support)}`;
}

export interface SessionLifeSnapshot {
  readonly presenting: boolean;
  readonly starting: boolean;
  readonly exited: boolean;
  readonly awaitingPose: boolean;
  readonly visibility: SessionVisibility;
  readonly paused: boolean;
  readonly blurred: boolean;
  readonly reasons: readonly PauseReason[];
}

/**
 * Tracks why the Quest run should be paused across desktop preview, XR session startup, XR visibility
 * loss, session exit, refused re-entry, and return with a live viewer pose.
 */
export class SessionLife {
  private presenting = false;
  private starting = false;
  private exited = false;
  private awaitingPose = false;
  private presentedPose = false;
  private visibility: SessionVisibility = 'visible';

  get isPresenting(): boolean {
    return this.presenting;
  }

  get isStarting(): boolean {
    return this.starting;
  }

  get isExited(): boolean {
    return this.exited;
  }

  get isAwaitingPose(): boolean {
    return this.awaitingPose;
  }

  get visibilityState(): SessionVisibility {
    return this.visibility;
  }

  /** True when the run must be parked (no sim steps, held input cleared). */
  get isPaused(): boolean {
    return this.starting || this.exited || this.awaitingPose || (this.presenting && this.visibility !== 'visible');
  }

  /** True while an active XR session is visible-blurred (system menu / universal overlay). */
  get isBlurred(): boolean {
    return this.presenting && this.visibility === 'visible-blurred';
  }

  /** Text shown on the dash/panel while blurred, or null otherwise. */
  get pauseNotice(): string | null {
    return this.isBlurred ? BLURRED_PAUSE_LINE : null;
  }

  /** Enter VR / Passthrough clicked: pause while requesting and setting up the session. */
  onStartRequest(): void {
    this.starting = true;
    this.awaitingPose = false;
  }

  /** `requestSession` resolved: session exists, waiting for setup + first visible pose frame. */
  onSessionCreated(initialVisibility: SessionVisibility = 'visible'): void {
    this.presenting = true;
    this.visibility = initialVisibility;
    this.awaitingPose = true;
    this.presentedPose = false;
  }

  /** `beginXrSession` finished: setup is done; still awaiting a visible frame with a viewer pose. */
  onSessionReady(): void {
    this.starting = false;
  }

  /** `requestSession` or session setup rejected before an active session ran: keep `exited` as it was. */
  onStartFailed(): void {
    this.starting = false;
    this.presenting = false;
    this.awaitingPose = false;
    this.visibility = 'visible';
  }

  /** XR session `visibilitychange`. */
  onVisibilityChange(state: SessionVisibility): void {
    if (!this.presenting) return;
    if (state === 'visible' && this.visibility !== 'visible') this.awaitingPose = true;
    this.visibility = state;
  }

  /**
   * Called each presenting XR frame with whether it has a usable viewer pose.
   * Returns true on a tracking pause or resume so the clock and input can switch before stepping.
   */
  onPresentingFrame(hasPose: boolean): boolean {
    if (!this.presenting || this.starting || this.visibility !== 'visible') return false;
    const awaitingPose = !hasPose;
    if (this.awaitingPose === awaitingPose) return false;
    this.awaitingPose = awaitingPose;
    if (hasPose) {
      this.presentedPose = true;
      this.exited = false;
    }
    return true;
  }

  /**
   * XR session ended: keep the live run parked in its own exited state while preview renders. A
   * session that ended before its first visible posed frame (setup failed, or it ended while still
   * starting) never ran, so it is a failed start: `exited` stays as it was, as in `onStartFailed`.
   */
  onSessionEnd(): void {
    this.exited = this.exited || (this.presenting && this.presentedPose);
    this.presenting = false;
    this.starting = false;
    this.awaitingPose = false;
    this.visibility = 'visible';
  }

  /** A brand-new city or run started in desktop preview (not in a session): clear parked-exit state. */
  onNewRun(): void {
    if (!this.presenting && !this.starting) this.exited = false;
  }
}

/**
 * Comfort fade for reference-space recenter: covers the instant origin jump at level 1 for at least one
 * drawn frame, then fades open to 0 over MAP_FADE_SEC (150 ms), without touching ViewSwitch.
 */
export class RecenterFade {
  phase: 'idle' | 'closed' | 'in' = 'idle';
  level = 0;
  private closedShown = false;

  get active(): boolean {
    return this.phase !== 'idle';
  }

  /** Called when the reference space fires 'reset'. */
  trigger(): void {
    this.phase = 'closed';
    this.level = 1;
    this.closedShown = false;
  }

  /** Clears any active fade (new city or session end). */
  reset(): void {
    this.phase = 'idle';
    this.level = 0;
    this.closedShown = false;
  }

  /**
   * Advances one render frame (`dt` seconds) and returns the fade level in [0, 1].
   * While `calibrated` is false (e.g. a tracking gap returning null viewer pose after 'reset'), the fade
   * stays closed at 1 so the jump is never exposed before the newly calibrated pose has been drawn once.
   */
  frame(dt: number, calibrated = true): number {
    if (this.phase === 'closed') {
      if (!calibrated) {
        this.level = 1;
        this.closedShown = false;
      } else if (this.closedShown) {
        this.phase = 'in';
        this.level = Math.max(0, 1 - Math.max(0, dt) / MAP_FADE_SEC);
        if (this.level <= 0) this.phase = 'idle';
      } else {
        this.level = 1;
        this.closedShown = true;
      }
    } else if (this.phase === 'in') {
      this.level = Math.max(0, this.level - Math.max(0, dt) / MAP_FADE_SEC);
      if (this.level <= 0) this.phase = 'idle';
    }
    return this.level;
  }
}

/** Test/diagnostic helper (tree-shaken from shipping builds when only called under `if (TEST_HOOKS)`). */
export function sessionLifePauseReasons(life: SessionLife): PauseReason[] {
  const out: PauseReason[] = [];
  if (life.isStarting) out.push('starting');
  if (life.isExited) out.push('exited');
  if (life.isAwaitingPose) out.push('awaiting-pose');
  if (life.isPresenting && life.visibilityState !== 'visible') out.push('visibility');
  return out;
}

/** Test/diagnostic snapshot (tree-shaken from shipping builds when only called under `if (TEST_HOOKS)`). */
export function sessionLifeSnapshot(life: SessionLife): SessionLifeSnapshot {
  return {
    presenting: life.isPresenting,
    starting: life.isStarting,
    exited: life.isExited,
    awaitingPose: life.isAwaitingPose,
    visibility: life.visibilityState,
    paused: life.isPaused,
    blurred: life.isBlurred,
    reasons: sessionLifePauseReasons(life),
  };
}
