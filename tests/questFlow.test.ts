import { describe, expect, it } from 'vitest';
import { flowAudioWarmth, flowBubbleCount, FlowChain } from '../src/quest/flow';
import { TUNING } from '../src/quest/tuning';

describe('I3: Flow brushing chain', () => {
  it('grows once per flowStepSec of active plaque removal and tracks longest', () => {
    const flow = new FlowChain();
    expect(flow.length).toBe(0);
    expect(flow.longest).toBe(0);
    expect(flow.warmth01).toBe(0);

    // 0.5 s is not yet a full step.
    expect(flow.step(0.5, true)).toBeNull();
    expect(flow.length).toBe(0);

    // Crossing 1.0 s emits 'grew' and increments length + longest.
    expect(flow.step(0.5, true)).toBe('grew');
    expect(flow.length).toBe(1);
    expect(flow.longest).toBe(1);
    expect(flow.warmth01).toBeGreaterThan(0);

    // Three more full steps -> length 4.
    expect(flow.step(1.0, true)).toBe('grew');
    expect(flow.step(1.0, true)).toBe('grew');
    expect(flow.step(1.0, true)).toBe('grew');
    expect(flow.length).toBe(4);
    expect(flow.longest).toBe(4);
  });

  it('survives a 1.5 s gap and ends softly at 1.51 s without losing longest', () => {
    const flow = new FlowChain();
    flow.step(TUNING.flowStepSec.value, true);
    flow.step(TUNING.flowStepSec.value, true);
    expect(flow.length).toBe(2);

    // Exactly at flowGapSec (1.5 s): survives!
    expect(flow.step(1.5, false)).toBeNull();
    expect(flow.length).toBe(2);

    // 1.51 s total without cleaning: ends softly!
    expect(flow.step(0.01, false)).toBe('ended');
    expect(flow.length).toBe(0);
    expect(flow.longest).toBe(2);

    // Continued idle returns null (does not re-emit 'ended').
    expect(flow.step(1.0, false)).toBeNull();
  });

  it('eases warmth01 smoothly toward 1 at full chain length and resets cleanly', () => {
    const flow = new FlowChain();
    for (let i = 0; i < TUNING.flowWarmFullSteps.value * 2; i++) {
      flow.step(TUNING.flowStepSec.value, true);
    }
    expect(flow.warmth01).toBeGreaterThan(0.95);
    expect(flow.warmth01).toBeLessThanOrEqual(1);

    flow.reset();
    expect(flow.length).toBe(0);
    expect(flow.longest).toBe(0);
    expect(flow.warmth01).toBe(0);
  });

  it('preserves longest across endChain() on pause while clearing active chain and warmth', () => {
    const flow = new FlowChain();
    flow.step(TUNING.flowStepSec.value, true);
    flow.step(TUNING.flowStepSec.value, true);
    flow.step(TUNING.flowStepSec.value, true);
    expect(flow.length).toBe(3);
    expect(flow.longest).toBe(3);
    expect(flow.warmth01).toBeGreaterThan(0);

    flow.endChain();
    expect(flow.length).toBe(0);
    expect(flow.warmth01).toBe(0);
    expect(flow.longest).toBe(3);

    // Resuming with a shorter chain keeps longest = 3.
    flow.step(TUNING.flowStepSec.value, true);
    expect(flow.length).toBe(1);
    expect(flow.longest).toBe(3);
  });

  it('suppresses bubbles and audio warmth under Reduce Motion while keeping count', () => {
    const flow = new FlowChain();
    const ev = flow.step(TUNING.flowStepSec.value, true);
    expect(ev).toBe('grew');
    expect(flow.length).toBe(1);
    expect(flow.longest).toBe(1);
    expect(flowBubbleCount(ev, false)).toBe(4);
    expect(flowBubbleCount(ev, true)).toBe(0);
    expect(flowAudioWarmth(flow.warmth01, false)).toBeGreaterThan(0);
    expect(flowAudioWarmth(flow.warmth01, true)).toBe(0);
  });
});
