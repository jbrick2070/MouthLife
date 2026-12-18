// The Quest's fixed-step loop (docs/quest-plan.md §3.3). ClockController runs on window rAF and
// `document.visibilitychange`, neither of which runs inside an immersive session, so the Quest keeps
// its own accumulator, fed by the timestamps three.js passes to the animation loop (the XR frame's
// while presenting, window rAF's in the preview). Same numbers as ClockController.tickFrame: a 1/60 s
// step, a frame's time clamped to 100 ms, at most 8 steps a frame and the rest dropped (no spiral).
// tests/questLoop.test.ts holds the parity check against ClockController's source.

/** The web game's fixed step (ClockController FIXED_DT). Kept here so the Quest never imports the clock. */
export const QUEST_FIXED_DT = 1 / 60;
/** A frame's time is clamped to this (ClockController MAX_FRAME_DELTA_SEC). */
export const QUEST_MAX_FRAME_DELTA_SEC = 0.1;
/** At most this many steps a frame; reaching it drops what is left (ClockController's subSteps < 8). */
export const QUEST_MAX_STEPS_PER_FRAME = 8;

export interface LoopFrame {
  /** Sim steps taken this frame. */
  steps: number;
  /** How far this frame sits between the last two steps, in [0, 1): for beginRenderInterpolation. */
  alpha: number;
  /** The frame's time after the clamp, seconds (0 on the first frame and while paused). */
  frameDt: number;
}

export class FixedStepLoop {
  private accumulatorSec = 0;
  private lastMs: number | null = null;
  private paused = false;
  private readonly frameOut: LoopFrame = { steps: 0, alpha: 0, frameDt: 0 };

  get isPaused(): boolean {
    return this.paused;
  }

  /**
   * Advances to `timeMs` (the animation loop's timestamp) and calls `step(QUEST_FIXED_DT)` once per
   * whole step due. While paused nothing is stepped and the clock stands still. Returns a reused object.
   */
  frame(timeMs: number, step: (dt: number) => void): LoopFrame {
    const out = this.frameOut;
    if (this.paused) {
      out.steps = 0;
      out.alpha = 0;
      out.frameDt = 0;
      return out;
    }
    const raw = this.lastMs === null ? 0 : Math.max(0, (timeMs - this.lastMs) / 1000);
    this.lastMs = timeMs;
    const frameDt = Number.isFinite(raw) ? Math.min(raw, QUEST_MAX_FRAME_DELTA_SEC) : 0;
    this.accumulatorSec += frameDt;
    let steps = 0;
    while (this.accumulatorSec >= QUEST_FIXED_DT && steps < QUEST_MAX_STEPS_PER_FRAME) {
      step(QUEST_FIXED_DT);
      this.accumulatorSec -= QUEST_FIXED_DT;
      steps++;
    }
    if (steps >= QUEST_MAX_STEPS_PER_FRAME) this.accumulatorSec = 0;
    // The loop above leaves less than one step behind, so alpha < 1; the clamp guards rounding.
    const alpha = Math.min(Math.max(this.accumulatorSec / QUEST_FIXED_DT, 0), 1 - 1e-9);
    out.steps = steps;
    out.alpha = alpha;
    out.frameDt = frameDt;
    return out;
  }

  /** Stops the clock: no steps until resume(). */
  pause(): void {
    this.paused = true;
  }

  /** Starts again from zero elapsed: the time spent paused (or since the last frame) never counts. */
  resume(): void {
    this.paused = false;
    this.restart();
  }

  /**
   * Forgets the last timestamp and the part step owed, so the next frame counts from zero. Used when
   * the timestamps change source (a session starting or ending swaps window rAF for the XR frame).
   */
  restart(): void {
    this.lastMs = null;
    this.accumulatorSec = 0;
  }
}

/**
 * Reports only the first failure in a consecutive run of failing frames so an animation loop
 * does not flood `report(err)` at 72 Hz; resets as soon as a frame succeeds.
 */
export class FrameErrorGate {
  private failing = false;
  private suppressedCount = 0;

  onSuccess(): void {
    this.failing = false;
    this.suppressedCount = 0;
  }

  /** Returns `true` only on the first error of a failing streak. */
  onError(): boolean {
    if (this.failing) {
      this.suppressedCount++;
      return false;
    }
    this.failing = true;
    return true;
  }

  get suppressed(): number {
    return this.suppressedCount;
  }
}
