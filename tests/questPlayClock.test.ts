import { describe, expect, it } from 'vitest';
import type { SessionInputCommand } from '../src/engine/sim/WorldSession';
import { XR_BUTTON, type InputSample, type PadLike } from '../src/quest/input/QuestInput';
import { PlayClock } from '../src/quest/playClock';

// The run's clock and input together (src/quest/playClock.ts), as main.ts drives them: a session
// losing focus pauses both, and coming back starts from zero with nothing held.

const pad = (axes: number[] = [0, 0, 0, 0], down: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
});
const CENTRE = { x: 32, y: 0, z: 16 };
const HEAD = { x: 32, y: 20, z: 60 };
const sample = (left: PadLike, right: PadLike): InputSample => ({ left, right, keys: null, head: HEAD, boardCentre: CENTRE, aim: null });
/** Stick pushed up, right trigger (scrub) held. */
const DRIVING = sample(pad([0, 0, 0, -1]), pad([0, 0, 0, 0], [XR_BUTTON.trigger]));
const RESTING = sample(pad(), pad());

/** One frame as main.ts runs it: sample, then step, taking each step's command. */
function frame(clock: PlayClock, timeMs: number, s: InputSample): SessionInputCommand[] {
  clock.sample(s);
  const cmds: SessionInputCommand[] = [];
  clock.frame(timeMs, (_dt, take) => cmds.push(take()));
  return cmds;
}

describe('PlayClock: pause and resume', () => {
  it('pausing stops the steps and lets go of the stick, the trigger and the latched bearing', () => {
    const clock = new PlayClock();
    frame(clock, 0, DRIVING);
    const driving = frame(clock, 1000 / 60 + 0.5, DRIVING);
    expect(driving).toHaveLength(1);
    expect(driving[0]).toMatchObject({ moveZ: -1, scrubHeld: true });
    expect(clock.input.latchedForward).not.toBeNull();

    clock.setPaused(true);
    expect(clock.isPaused).toBe(true);
    expect(clock.input.scrubHeld).toBe(false);
    expect(clock.input.latchedForward).toBeNull();
    // The stick and trigger still held, a press made, seconds passing: nothing steps.
    for (let i = 1; i <= 120; i++) {
      expect(frame(clock, 1000 + i * 50, sample(pad([0, 0, 0, -1], [XR_BUTTON.trigger]), pad([0, 0, 0, 0], [XR_BUTTON.trigger, XR_BUTTON.primary])))).toEqual([]);
    }
    expect(clock.input.scrubHeld).toBe(false);
  });

  it('resuming counts from zero: no burst of steps and no time jump, then steps at the fixed rate', () => {
    const clock = new PlayClock();
    frame(clock, 0, RESTING);
    frame(clock, 1000 / 120, RESTING); // half a step owed
    clock.setPaused(true);
    frame(clock, 500, RESTING);
    clock.setPaused(false);
    expect(frame(clock, 60_000, RESTING)).toEqual([]); // a minute later: the first frame back only sets the clock
    let steps = 0;
    for (let i = 1; i <= 72; i++) steps += frame(clock, 60_000 + (i * 1000) / 72, RESTING).length;
    expect(steps).toBeGreaterThanOrEqual(59);
    expect(steps).toBeLessThanOrEqual(60);
  });

  it('a press made, or a button held, through the pause is not a press afterwards', () => {
    const clock = new PlayClock();
    frame(clock, 0, RESTING);
    // A press lands on a frame with no step, then the session pauses before any step takes it.
    frame(clock, 5, sample(pad(), pad([0, 0, 0, 0], [XR_BUTTON.primary])));
    clock.setPaused(true);
    frame(clock, 100, sample(pad(), pad([0, 0, 0, 0], [XR_BUTTON.primary])));
    clock.setPaused(false);
    const after: SessionInputCommand[] = [];
    for (let i = 0; i < 10; i++) after.push(...frame(clock, 200 + i * 20, sample(pad(), pad([0, 0, 0, 0], [XR_BUTTON.primary]))));
    expect(after.length).toBeGreaterThan(0);
    expect(after.some((c) => c.fireFlossRequested)).toBe(false);
    // Let go and press again: that is a press.
    frame(clock, 420, RESTING);
    const again = [...frame(clock, 440, sample(pad(), pad([0, 0, 0, 0], [XR_BUTTON.primary]))), ...frame(clock, 460, RESTING)];
    expect(again.filter((c) => c.fireFlossRequested)).toHaveLength(1);
  });

  it('asking for the same state twice does nothing (one resume undoes a double pause)', () => {
    const clock = new PlayClock();
    clock.setPaused(true);
    clock.setPaused(true);
    clock.setPaused(false);
    expect(clock.isPaused).toBe(false);
    expect(clock.input.isPaused).toBe(false);
    frame(clock, 0, DRIVING);
    expect(frame(clock, 17, DRIVING)).toHaveLength(1);
    clock.setPaused(false); // not paused: no restart, the clock keeps its place
    expect(frame(clock, 34, DRIVING)).toHaveLength(1);
  });

  it('a step that does not take its command leaves the press waiting for the next', () => {
    const clock = new PlayClock();
    frame(clock, 0, RESTING);
    clock.sample(sample(pad(), pad([0, 0, 0, 0], [XR_BUTTON.secondary])));
    let skipped = 0;
    clock.frame(17, () => skipped++);
    expect(skipped).toBe(1);
    expect(frame(clock, 34, sample(pad(), pad([0, 0, 0, 0], [XR_BUTTON.secondary])))[0]).toMatchObject({ fireRinseRequested: true });
  });

  it('setPaused(false, true) blocks a held trigger until neutral, while setPaused(false, false) lets a pure prewarm resume pass it through', () => {
    const hardPause = new PlayClock();
    frame(hardPause, 0, RESTING);
    hardPause.setPaused(true);
    hardPause.setPaused(false, true);
    frame(hardPause, 100, DRIVING);
    expect(frame(hardPause, 120, DRIVING)[0]).toMatchObject({ scrubHeld: false });

    const prewarmPause = new PlayClock();
    frame(prewarmPause, 0, RESTING);
    prewarmPause.setPaused(true);
    prewarmPause.setPaused(false, false);
    frame(prewarmPause, 100, DRIVING);
    expect(frame(prewarmPause, 120, DRIVING)[0]).toMatchObject({ scrubHeld: true });
  });
});
