import { describe, expect, it } from 'vitest';
import { FixedStepLoop, QUEST_FIXED_DT } from '../src/quest/loop';
// @ts-expect-error: a plain .mjs module shared with the smoke script, no types.
import { burstFrames, FIXED_STEP_MS } from '../scripts/quest/frameBurst.mjs';

// G1 fix round: the smoke's "back in focus" check judges each frame by its own real time (the gap
// between XR frame timestamps), not by a fixed cap. These run the real loop on made-up timestamps.

type Frame = { steps: number; timeMs: number };

/** Runs the loop over `gaps` (ms between frames) from `startMs`, logging each frame. */
function drive(loop: FixedStepLoop, startMs: number, gaps: number[]): Frame[] {
  const out: Frame[] = [];
  let t = startMs;
  for (const g of gaps) {
    t += g;
    out.push({ steps: loop.frame(t, () => {}).steps, timeMs: t });
  }
  return out;
}

describe('the catch-up rule (frames take only the steps their time owes)', () => {
  it('uses the loop\'s own step', () => {
    expect(FIXED_STEP_MS).toBeCloseTo(QUEST_FIXED_DT * 1000, 9);
  });

  it('passes steady 30 fps frames, jitter, and a lone slow host frame of 66 ms (4 steps)', () => {
    const loop = new FixedStepLoop();
    const gaps = [0, ...Array.from({ length: 40 }, (_, i) => 33.3 + (i % 3) * 2 - 2), 66.7, ...Array(20).fill(33.3)];
    const frames = drive(loop, 1000, gaps);
    expect(Math.max(...frames.map((f) => f.steps))).toBe(4);
    expect(burstFrames(frames)).toEqual([]);
  });

  it('after a pause, a resume that restarts the clock takes 0 steps on the first frame back and no burst', () => {
    const loop = new FixedStepLoop();
    const before = drive(loop, 1000, [0, ...Array(10).fill(33.3)]);
    loop.pause();
    const paused = drive(loop, before[before.length - 1].timeMs, Array(30).fill(33.3));
    loop.resume();
    const back = drive(loop, paused[paused.length - 1].timeMs, Array(30).fill(33.3));
    expect(back[0].steps).toBe(0);
    expect(burstFrames([paused[paused.length - 1], ...back])).toEqual([]);
  });

  it('catches a burst: a resume that counts the paused time back in steps a frame far past its 33 ms', () => {
    const loop = new FixedStepLoop();
    const before = drive(loop, 1000, [0, ...Array(10).fill(33.3)]);
    loop.pause();
    const paused = drive(loop, before[before.length - 1].timeMs, Array(30).fill(33.3));
    // A broken resume: unpaused, but the last timestamp and the part step are kept from before the pause.
    (loop as unknown as { paused: boolean }).paused = false;
    const back = drive(loop, paused[paused.length - 1].timeMs, Array(30).fill(33.3));
    expect(back[0].steps).toBeGreaterThan(3);
    const burst = burstFrames([paused[paused.length - 1], ...back]);
    expect(burst.length).toBe(1);
    expect(burst[0].i).toBe(1);
    expect(burst[0].owed).toBe(3);
  });
});
