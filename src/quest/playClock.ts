// The run's clock and input together (docs/quest-plan.md §3.3, §3.4). A headset session that loses
// focus (the system menu, the headset taken off) pauses both: no sim steps, held input let go, waiting
// presses dropped; on return the clock counts from zero (no burst of steps, no time jump) and a button
// still held is not a new press. Pure, so tests/questPlayClock.test.ts drives it.

import type { SessionInputCommand } from '../engine/sim/WorldSession';
import { QuestInput, type InputSample } from './input/QuestInput';
import { FixedStepLoop, QUEST_FIXED_DT, type LoopFrame } from './loop';

export class PlayClock {
  readonly loop = new FixedStepLoop();
  readonly input = new QuestInput();
  private activeStep: ((dt: number, take: (out?: SessionInputCommand) => SessionInputCommand) => void) | null = null;
  private readonly boundTake = (out?: SessionInputCommand): SessionInputCommand => this.input.command(QUEST_FIXED_DT, out);
  private readonly boundStep = (dt: number): void => {
    this.activeStep?.(dt, this.boundTake);
  };

  get isPaused(): boolean {
    return this.loop.isPaused;
  }

  /** Pauses or resumes the clock and the input together; asking twice for the same state does nothing. */
  setPaused(paused: boolean, holdNeutralOnResume = true): void {
    if (paused === this.loop.isPaused) return;
    if (paused) {
      this.loop.pause();
      this.input.pause();
    } else {
      this.loop.resume();
      this.input.resume();
      // Q3c.1: coming back from hard pause requires every held control to return to neutral before acting.
      // Pure prewarm completion on an already-active run opts out so newly pressed triggers are not locked out.
      if (holdNeutralOnResume) this.input.holdUntilNeutral();
    }
  }

  /** A new run or a new time source: count from zero and hold nothing. */
  restart(): void {
    this.loop.restart();
    this.input.releaseAll();
  }

  /** Reads this frame's input (ignored while paused). */
  sample(s: InputSample): void {
    this.input.sampleFrame(s);
  }

  /**
   * Advances to `timeMs` and calls `step` once per fixed step due. `take(out?)` hands out the step's
   * command, consuming its presses (writing into `out` when provided); a step that does not call it
   * leaves the presses waiting.
   */
  frame(timeMs: number, step: (dt: number, take: (out?: SessionInputCommand) => SessionInputCommand) => void): LoopFrame {
    this.activeStep = step;
    try {
      return this.loop.frame(timeMs, this.boundStep);
    } finally {
      this.activeStep = null;
    }
  }
}
