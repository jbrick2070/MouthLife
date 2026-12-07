import { describe, expect, it } from 'vitest';
import { FixedStepLoop, QUEST_FIXED_DT } from '../src/quest/loop';
// @ts-expect-error: a plain .mjs module shared with the smoke script, no types.
import { burstFrames, burstRun, FIXED_STEP_MS, owedSteps } from '../scripts/quest/frameBurst.mjs';

// G1 fix rounds: the smoke's "back in focus" check judges each frame, and every run of frames, by its own
// real time (the gaps between XR frame timestamps), not by a fixed cap. These run the real loop on made-up
// timestamps; scripts/quest/frameBurst.mjs proves the bounds from src/quest/loop.ts.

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
    expect(burstRun(frames)).toBeNull();
  });

  it('owes ceil(dt / step) a frame (dt / step on a whole number)', () => {
    expect(owedSteps(FIXED_STEP_MS * 2)).toBe(2);
    expect(owedSteps(FIXED_STEP_MS * 2 + 0.01)).toBe(3);
    expect(owedSteps(33.3)).toBe(2);
    expect(owedSteps(25)).toBe(2);
    expect(owedSteps(0)).toBe(0);
  });

  it('holds both bounds for the real loop over random gaps, the clamp and the 8-step cap included', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let run = 0; run < 20; run++) {
      const loop = new FixedStepLoop();
      const gaps = [0, ...Array.from({ length: 200 }, () => (rand() < 0.05 ? 90 + rand() * 200 : 5 + rand() * 40))];
      const frames = drive(loop, 1000 + run, gaps);
      expect(burstFrames(frames)).toEqual([]);
      expect(burstRun(frames)).toBeNull();
    }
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
    expect(burstRun([paused[paused.length - 1], ...back])).toBeNull();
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
    expect(burst[0].owed).toBe(2);
    expect(burstRun([paused[paused.length - 1], ...back])).not.toBeNull();
  });

  it('catches a burst spread over frames: one step more than owed in each of three 33 ms frames', () => {
    const frames: Frame[] = [{ steps: 2, timeMs: 1000 }, { steps: 3, timeMs: 1033.3 }, { steps: 3, timeMs: 1066.6 }, { steps: 3, timeMs: 1099.9 }, { steps: 2, timeMs: 1133.2 }];
    expect(burstFrames(frames).map((b: { i: number }) => b.i)).toEqual([1, 2, 3]);
    const run = burstRun(frames);
    expect(run).not.toBeNull();
    expect(run).toMatchObject({ from: 1, to: 3, steps: 9, owed: 6 });
  });

  it('catches one extra step spread over three 27 ms frames, which each frame\'s own bound and each pair\'s let through', () => {
    // 27 ms owes ceil(1.62) = 2 steps a frame and 54 ms ceil(3.24) = 4 a pair, so 2 + 2 + 2 passes frame by
    // frame and pair by pair; 81 ms owes ceil(4.86) = 5 together.
    const frames: Frame[] = [{ steps: 1, timeMs: 1000 }, { steps: 2, timeMs: 1027 }, { steps: 2, timeMs: 1054 }, { steps: 2, timeMs: 1081 }];
    expect(burstFrames(frames)).toEqual([]);
    expect(burstRun(frames.slice(0, 3))).toBeNull();
    expect(burstRun(frames.slice(1))).toBeNull();
    expect(burstRun(frames)).toEqual({ from: 1, to: 3, steps: 6, dtMs: 81, owed: 5 });
  });
});
