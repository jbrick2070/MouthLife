// I3: Flow — a quiet, non-punitive brushing chain.
// Grows by 1 for each `flowStepSec` (1.0 s) of active plaque removal, survives a gap up to
// `flowGapSec` (1.5 s), and ends softly past that with zero score impact and zero bad sound.
// Imports nothing from scoring. Zero allocations per step.

import { TUNING } from './tuning';

export type FlowEvent = 'grew' | 'ended' | null;

/** Pure zero-alloc decision: bubble count to pop on a Flow step (0 under Reduce Motion). */
export function flowBubbleCount(event: FlowEvent, reducedMotion: boolean): number {
  return !reducedMotion && event === 'grew' ? 4 : 0;
}

/** Pure zero-alloc decision: music warmth level to forward (0 under Reduce Motion). */
export function flowAudioWarmth(warmth01: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : warmth01;
}

export class FlowChain {
  private len = 0;
  private best = 0;
  private cleanAccSec = 0;
  private gapSec = 0;
  private warmth = 0;

  /** Current active chain length (0 when idle). */
  get length(): number {
    return this.len;
  }

  /** Longest chain achieved in the current run. */
  get longest(): number {
    return this.best;
  }

  /** Smooth warmth level in [0, 1] easing toward `min(1, length / flowWarmFullSteps)`. */
  get warmth01(): number {
    return this.warmth;
  }

  /** Ends the live chain and clears warmth on pause while keeping `longest` for the run. */
  endChain(): void {
    this.len = 0;
    this.cleanAccSec = 0;
    this.gapSec = 0;
    this.warmth = 0;
  }

  /** Clears current chain, longest record, and warmth (call on city mount / restart). */
  reset(): void {
    this.len = 0;
    this.best = 0;
    this.cleanAccSec = 0;
    this.gapSec = 0;
    this.warmth = 0;
  }

  /**
   * Advances the chain by `dt` seconds.
   * `cleaning` is true when plaque came off on this step (`newlyCleaned > 0`).
   */
  step(dt: number, cleaning: boolean): FlowEvent {
    const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const stepTarget = Math.max(0.05, TUNING.flowStepSec.value);
    const gapLimit = Math.max(0.05, TUNING.flowGapSec.value);
    let event: FlowEvent = null;

    if (cleaning) {
      this.gapSec = 0;
      this.cleanAccSec += stepDt;
      while (this.cleanAccSec + 1e-9 >= stepTarget) {
        this.cleanAccSec -= stepTarget;
        this.len++;
        if (this.len > this.best) this.best = this.len;
        event = 'grew';
      }
    } else if (this.len > 0 || this.cleanAccSec > 0) {
      this.gapSec += stepDt;
      if (this.gapSec > gapLimit + 1e-9) {
        const hadChain = this.len > 0;
        this.len = 0;
        this.cleanAccSec = 0;
        this.gapSec = 0;
        if (hadChain) event = 'ended';
      }
    }

    const fullSteps = Math.max(1, TUNING.flowWarmFullSteps.value);
    const easeSec = Math.max(0.05, TUNING.flowWarmEaseSec.value);
    const targetWarmth = Math.min(1, this.len / fullSteps);
    const k = stepDt > 0 ? 1 - Math.exp(-stepDt / easeSec) : 0;
    this.warmth += (targetWarmth - this.warmth) * k;
    if (this.warmth < 1e-4 && targetWarmth === 0) this.warmth = 0;
    return event;
  }
}
