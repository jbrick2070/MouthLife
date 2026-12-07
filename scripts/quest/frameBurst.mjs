// The Quest smoke's catch-up check (G1 fix rounds): frames may take only the sim steps their own real
// time owes. Shared by scripts/quest/smoke.mjs and tests/questFrameBurst.test.ts.
//
// Why the bounds hold (src/quest/loop.ts, FixedStepLoop.frame): let `a` be the accumulator a frame starts
// with and dt' its time after the clamp, dt' = min(dt, 100 ms) <= dt (0 on the first frame after
// restart()). The while loop runs while the accumulator is at least one step and fewer than 8 steps
// are taken. If it stops on the first condition the accumulator is left below one step; if it stops at
// 8 steps the accumulator is set to 0. Either way every frame ends, and so the next one starts, with
// 0 <= a < step. pause() steps nothing and keeps `a`; resume() and restart() set `a` to 0 (and dt' of
// the next frame to 0). So:
//  - one frame: steps * step <= a + dt' < step + dt, so steps < dt / step + 1: steps <= ceil(dt / step)
//    (just dt / step when that is a whole number);
//  - any run of consecutive frames: each step takes one step off the accumulator and nothing else adds to
//    it but dt' (the cap and restart() only take away), so sum(steps) * step <= a_start + sum(dt) <
//    step + sum(dt): sum(steps) <= ceil(sum(dt) / step), which is at most floor(sum(dt) / step) + 1.
// A burst that spreads one extra step over two or three frames can pass each frame's bound by rounding
// (25 ms owes ceil(1.5) = 2 steps a frame, but three such frames owe 5, not 6); the run's bound catches it.

/** The sim's fixed step, ms (src/quest/loop.ts QUEST_FIXED_DT). */
export const FIXED_STEP_MS = 1000 / 60;

/**
 * The most steps `dtMs` of real time can owe the loop: the largest whole number below dtMs / step + 1.
 * The 1e-6 step (16 ns) only absorbs float rounding between the loop's sums and these.
 */
export const owedSteps = (dtMs) => Math.floor(dtMs / FIXED_STEP_MS + 1 - 1e-6);

/**
 * The frames of a run (from the frame log: { steps, timeMs }) that took more sim steps than their real
 * time owes. A frame's real time is the gap between its timestamp and the frame before's. The first
 * frame has no gap to measure and is not judged here.
 */
export function burstFrames(frames) {
  const out = [];
  for (let i = 1; i < frames.length; i++) {
    const dtMs = frames[i].timeMs - frames[i - 1].timeMs;
    const owed = owedSteps(dtMs);
    if (frames[i].steps > owed) out.push({ i, steps: frames[i].steps, dtMs, owed });
  }
  return out;
}

/**
 * The run of consecutive frames (after the first, whose gap is unknown) that took the most steps over
 * what their summed real time owes, or null when no run takes more: { from, to (frame indices, both
 * judged), steps, dtMs, owed }.
 */
export function burstRun(frames) {
  let worst = null;
  for (let i = 1; i < frames.length; i++) {
    let steps = 0;
    for (let j = i; j < frames.length; j++) {
      steps += frames[j].steps;
      const dtMs = frames[j].timeMs - frames[i - 1].timeMs;
      const owed = owedSteps(dtMs);
      if (steps - owed > (worst ? worst.steps - worst.owed : 0)) worst = { from: i, to: j, steps, dtMs, owed };
    }
  }
  return worst;
}
