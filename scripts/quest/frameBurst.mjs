// The Quest smoke's catch-up check (G1 fix round): a frame may take only the sim steps its own real time
// owes. Shared by scripts/quest/smoke.mjs and tests/questFrameBurst.test.ts.

/** The sim's fixed step, ms (src/quest/loop.ts QUEST_FIXED_DT). */
export const FIXED_STEP_MS = 1000 / 60;

/**
 * The frames of a run (from the frame log: { steps, timeMs }) that took more sim steps than their real
 * time owes. A frame's real time is the gap between its timestamp and the frame before's; the loop
 * carries less than one step between frames, so a frame of dt owes at most ceil(dt / step) + 1 steps.
 * The first frame has no gap to measure and is not judged here.
 */
export function burstFrames(frames) {
  const out = [];
  for (let i = 1; i < frames.length; i++) {
    const dtMs = frames[i].timeMs - frames[i - 1].timeMs;
    const owed = Math.ceil(dtMs / FIXED_STEP_MS - 1e-9) + 1;
    if (frames[i].steps > owed) out.push({ i, steps: frames[i].steps, dtMs, owed });
  }
  return out;
}
