import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FixedStepLoop, QUEST_FIXED_DT, QUEST_MAX_FRAME_DELTA_SEC, QUEST_MAX_STEPS_PER_FRAME } from '../src/quest/loop';

// The Quest's fixed-step loop (src/quest/loop.ts): the web game's step, clamp and step ceiling, fed by
// the animation loop's timestamps.

/** Runs one frame and returns how many steps it took (and the frame's alpha). */
function frameAt(loop: FixedStepLoop, timeMs: number): { steps: number; alpha: number; frameDt: number; dts: number[] } {
  const dts: number[] = [];
  const f = loop.frame(timeMs, (dt) => dts.push(dt));
  expect(f.steps).toBe(dts.length);
  return { ...f, dts };
}

describe('Quest fixed-step loop', () => {
  it('matches ClockController: the same step, frame clamp and step ceiling (source parity)', () => {
    const src = readFileSync(new URL('../src/engine/ClockController.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/export const FIXED_DT = 1 \/ 60;/);
    expect(src).toMatch(/const MAX_FRAME_DELTA_SEC = 0\.1;/);
    expect(src).toMatch(/subSteps < 8\)/);
    expect(src).toMatch(/if \(subSteps >= 8\) \{\s*this\.accumulatorSec = 0;/);
    expect(QUEST_FIXED_DT).toBe(1 / 60);
    expect(QUEST_MAX_FRAME_DELTA_SEC).toBe(0.1);
    expect(QUEST_MAX_STEPS_PER_FRAME).toBe(8);
  });

  it('does not import the clock (nor, through it, the native platform module)', () => {
    const src = readFileSync(new URL('../src/quest/loop.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/^import /m);
  });

  it('steps at the fixed step: nothing on the first frame, then whole steps as time passes', () => {
    const loop = new FixedStepLoop();
    expect(frameAt(loop, 1000).steps).toBe(0); // the first frame only sets the clock
    // 72 Hz: 13.9 ms a frame, so most frames take one step and some none.
    let total = 0;
    let time = 1000;
    for (let i = 0; i < 72; i++) {
      time += 1000 / 72;
      const f = frameAt(loop, time);
      expect(f.dts.every((dt) => dt === QUEST_FIXED_DT)).toBe(true);
      expect(f.steps).toBeLessThanOrEqual(1);
      total += f.steps;
    }
    // One second of frames is 60 steps (give or take the part step still owed).
    expect(total).toBeGreaterThanOrEqual(59);
    expect(total).toBeLessThanOrEqual(60);
  });

  it('a 120 Hz frame often takes no step: the sim waits, the frame still draws', () => {
    const loop = new FixedStepLoop();
    frameAt(loop, 0);
    const steps = [1, 2, 3, 4].map((i) => frameAt(loop, (i * 1000) / 120).steps);
    expect(steps).toEqual([0, 1, 0, 1]);
  });

  it('clamps a long frame to 100 ms (six steps), and a long gap never spirals', () => {
    const loop = new FixedStepLoop();
    frameAt(loop, 0);
    const long = frameAt(loop, 250);
    expect(long.frameDt).toBe(QUEST_MAX_FRAME_DELTA_SEC);
    expect(long.steps).toBe(6); // 0.1 s / (1/60 s)
    // A minute-long gap (the headset taken off) still counts as 100 ms.
    const gap = frameAt(loop, 60_250);
    expect(gap.frameDt).toBe(QUEST_MAX_FRAME_DELTA_SEC);
    expect(gap.steps).toBeLessThanOrEqual(QUEST_MAX_STEPS_PER_FRAME);
    // The next normal frame is normal.
    expect(frameAt(loop, 60_250 + 1000 / 72).steps).toBeLessThanOrEqual(1);
  });

  it('takes at most 7 steps a frame: the 100 ms clamp keeps it under the 8-step ceiling, which is never reached (as on the web)', () => {
    const loop = new FixedStepLoop();
    frameAt(loop, 0);
    // Build up an owed part step just short of one, then clamped 100 ms frames: 6 steps, or 7 with the
    // part step; the ceiling (and the reset behind it, kept for parity with ClockController) never fires.
    let time = 0;
    for (let i = 0; i < 20; i++) {
      time += 16.6;
      frameAt(loop, time);
    }
    let most = 0;
    for (let i = 0; i < 50; i++) {
      time += 100 + i;
      const f = frameAt(loop, time);
      most = Math.max(most, f.steps);
      expect(f.alpha).toBeGreaterThanOrEqual(0);
      expect(f.alpha).toBeLessThan(1);
    }
    expect(most).toBeGreaterThanOrEqual(6);
    expect(most).toBeLessThanOrEqual(7);
    expect(most).toBeLessThan(QUEST_MAX_STEPS_PER_FRAME);
  });

  it('alpha is the part step owed, in [0, 1)', () => {
    const loop = new FixedStepLoop();
    frameAt(loop, 0);
    const half = frameAt(loop, 1000 / 120);
    expect(half.steps).toBe(0);
    expect(half.alpha).toBeCloseTo(0.5, 6);
    let time = 1000 / 120;
    for (let i = 0; i < 500; i++) {
      time += 3 + ((i * 7) % 23);
      const f = frameAt(loop, time);
      expect(f.alpha).toBeGreaterThanOrEqual(0);
      expect(f.alpha).toBeLessThan(1);
    }
  });

  it('pause stops the clock; resume starts from zero elapsed (no jump)', () => {
    const loop = new FixedStepLoop();
    frameAt(loop, 0);
    frameAt(loop, 1000 / 120); // half a step owed
    loop.pause();
    expect(loop.isPaused).toBe(true);
    expect(frameAt(loop, 5000)).toMatchObject({ steps: 0, alpha: 0, frameDt: 0 });
    loop.resume();
    expect(loop.isPaused).toBe(false);
    // The first frame back counts from zero, and the half step owed before the pause is gone.
    expect(frameAt(loop, 9000)).toMatchObject({ steps: 0, frameDt: 0, alpha: 0 });
    expect(frameAt(loop, 9017).steps).toBe(1);
  });

  it('restart (a session starting or ending swaps the clock) counts the next frame from zero', () => {
    const loop = new FixedStepLoop();
    frameAt(loop, 10_000);
    frameAt(loop, 10_016);
    loop.restart();
    // XR timestamps start from their own origin: going back in time must not step or go negative.
    expect(frameAt(loop, 12)).toMatchObject({ steps: 0, frameDt: 0 });
    expect(frameAt(loop, 29).steps).toBe(1);
  });

  it('ignores a timestamp that goes backwards or is not a number', () => {
    const loop = new FixedStepLoop();
    frameAt(loop, 500);
    expect(frameAt(loop, 400)).toMatchObject({ steps: 0, frameDt: 0 });
    expect(frameAt(loop, Number.NaN)).toMatchObject({ steps: 0, frameDt: 0 });
  });
});
