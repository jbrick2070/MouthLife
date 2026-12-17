import { describe, expect, it } from 'vitest';
import { PROBE_MOVE_SPEED } from '../src/config/gameConfig';
import { MAP_FADE_SEC, ViewSwitch } from '../src/quest/cockpit/viewSwitch';
import { CAB_RAMP_DOWN_SEC, CAB_RAMP_UP_SEC, CAB_SPEED_MPS, CAB_STRAFE, driveMagnitude, SnapStick } from '../src/quest/input/mapping';
import { QuestInput, XR_BUTTON, type InputSample, type PadLike } from '../src/quest/input/QuestInput';
import { QUEST_FIXED_DT } from '../src/quest/loop';

// Quest slice Q3a (docs/quest-cockpit.md §2, §4): driving from the cab. The left stick steers along the
// cab's heading whatever the head does, sideways at 60%; Cruise (or Gentle) and Full on the grip, as
// metres a second at the cab's scale, ramping up over 0.2 s and stopping within 0.1 s; the right stick
// snaps once a flick; and across a map switch every held control comes back to rest before it acts.

const pad = (axes: number[], pressed: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});
const NONE = pad([0, 0, 0, 0]);
const centre = { x: 32, y: 0, z: 16 };

/** One frame of controllers: left stick, right stick x, and which buttons are down on each hand. */
function sample(o: { stick?: [number, number]; snapX?: number; left?: number[]; right?: number[]; heading?: number; head?: { x: number; y: number; z: number } } = {}): InputSample {
  const [sx, sy] = o.stick ?? [0, 0];
  return {
    left: pad([0, 0, sx, sy], o.left ?? []),
    right: pad([0, 0, o.snapX ?? 0, 0], o.right ?? []),
    keys: null,
    // The head looks wherever it likes; the cab ignores it.
    head: o.head ?? { x: 10, y: 1, z: 30 },
    boardCentre: centre,
    aim: null,
    cabHeading: o.heading ?? 0,
  };
}

function cabInput(base: 'cruise' | 'gentle' = 'cruise', metresPerUnit = 1): QuestInput {
  const input = new QuestInput();
  input.drive.base = base;
  input.drive.metresPerUnit = metresPerUnit;
  input.setView('cab');
  return input;
}

/** Runs `steps` sim steps with the same frame of input; returns the last command's move. */
function run(input: QuestInput, s: InputSample, steps: number): { x: number; z: number } {
  let m = { x: 0, z: 0 };
  for (let i = 0; i < steps; i++) {
    input.sampleFrame(s);
    const c = input.command(QUEST_FIXED_DT);
    m = { x: c.moveX, z: c.moveZ };
  }
  return m;
}

const STEPS_RAMP = Math.round(CAB_RAMP_UP_SEC / QUEST_FIXED_DT);

describe('the cab drive', () => {
  it('steers along the cab heading, whatever the head is looking at', () => {
    for (const heading of [0, Math.PI / 2, -2.2]) {
      // Looking hard sideways, or behind: the head's position and bearing play no part in the cab.
      for (const head of [{ x: 0, y: 1, z: 0 }, { x: 60, y: 1, z: 2 }]) {
        const input = cabInput();
        const m = run(input, sample({ stick: [0, -1], heading, head }), STEPS_RAMP + 2);
        const len = Math.hypot(m.x, m.z);
        expect(m.x / len).toBeCloseTo(Math.cos(heading), 9);
        expect(m.z / len).toBeCloseTo(Math.sin(heading), 9);
        expect(input.latchedForward).toBeNull(); // the table's head-to-board latch is not used
      }
    }
  });

  it('sideways is 60% of forward, to the cab\'s right', () => {
    const input = cabInput();
    const f = run(input, sample({ stick: [0, -1] }), STEPS_RAMP + 2);
    const r = run(cabInput(), sample({ stick: [1, 0] }), STEPS_RAMP + 2);
    // Facing east, the right is south (+z).
    expect(r.x).toBeCloseTo(0, 9);
    expect(r.z).toBeCloseTo(CAB_STRAFE * f.x, 9);
  });

  it('Cruise, Gentle and Full (grip) are metres a second at the scale, capped at the sim\'s top speed', () => {
    for (const mpu of [0.8, 1.0, 1.25]) {
      const cruise = run(cabInput('cruise', mpu), sample({ stick: [0, -1] }), STEPS_RAMP + 2);
      const gentle = run(cabInput('gentle', mpu), sample({ stick: [0, -1] }), STEPS_RAMP + 2);
      const full = run(cabInput('cruise', mpu), sample({ stick: [0, -1], left: [XR_BUTTON.squeeze] }), STEPS_RAMP + 2);
      expect(cruise.x).toBeCloseTo(CAB_SPEED_MPS.cruise / (mpu * PROBE_MOVE_SPEED), 9);
      expect(gentle.x).toBeCloseTo(CAB_SPEED_MPS.gentle / (mpu * PROBE_MOVE_SPEED), 9);
      expect(full.x).toBeCloseTo(Math.min(1, CAB_SPEED_MPS.full / (mpu * PROBE_MOVE_SPEED)), 9);
      // At 0.8 m a unit Full saturates at the sim's top speed: 9.2 units/s = 7.36 m/s.
      if (mpu === 0.8) expect(full.x * PROBE_MOVE_SPEED * mpu).toBeCloseTo(7.36, 9);
      expect(driveMagnitude(CAB_SPEED_MPS.full, mpu)).toBeLessThanOrEqual(1);
    }
  });

  it('ramps up over 0.2 s, stops within 0.1 s, and never coasts', () => {
    const input = cabInput();
    const top = CAB_SPEED_MPS.cruise / PROBE_MOVE_SPEED;
    const levels: number[] = [];
    for (let i = 0; i < STEPS_RAMP + 3; i++) {
      input.sampleFrame(sample({ stick: [0, -1] }));
      levels.push(input.command().moveX / top);
    }
    expect(levels[0]).toBeCloseTo(QUEST_FIXED_DT / CAB_RAMP_UP_SEC, 9);
    expect(levels[Math.round(STEPS_RAMP / 2) - 1]).toBeCloseTo(0.5, 9);
    expect(levels[STEPS_RAMP - 1]).toBeCloseTo(1, 9);
    // Let go: down to nothing within 0.1 s, still along the last heading (no swerve), then nothing.
    const down: number[] = [];
    for (let i = 0; i < 10; i++) {
      input.sampleFrame(sample());
      const c = input.command();
      expect(c.moveZ).toBeCloseTo(0, 12);
      down.push(c.moveX / top);
    }
    const steps = Math.round(CAB_RAMP_DOWN_SEC / QUEST_FIXED_DT);
    expect(down[steps - 1]).toBeCloseTo(0, 9);
    expect(down.slice(steps).every((d) => d === 0)).toBe(true);
    for (let i = 1; i < down.length; i++) expect(down[i]).toBeLessThanOrEqual(down[i - 1]);
  });

  it('the right stick snaps on flick, repeats cleanly while held with dt, rejects diagonals, and re-arms on return', () => {
    const snap = new SnapStick();
    expect([0.2, 0.4, 0.59].map((x) => snap.update(x))).toEqual([0, 0, 0]);
    // Diagonal push (|x| < 1.5 * |y|) is rejected.
    expect(snap.update(0.7, 0.016, 0.6)).toBe(0);
    expect(snap.update(0.65)).toBe(1);
    // Without dt (or before repeat interval), held stick does not spam snaps.
    expect([1, 1, 0.9, 0.5].map((x) => snap.update(x))).toEqual([0, 0, 0, 0]);
    expect(snap.update(0.1)).toBe(0);
    expect(snap.update(-0.8)).toBe(-1);
    // Holding past SNAP_REPEAT_SEC (0.4 s) repeats smoothly.
    expect(snap.update(-0.9, 0.2, 0)).toBe(0);
    expect(snap.update(-0.9, 0.22, 0)).toBe(-1);

    const input = cabInput();
    const take = (x: number) => {
      input.sampleFrame(sample({ snapX: x }));
      return input.takeViewActions().snap;
    };
    expect([take(0.9), take(1), take(1), take(0), take(-1), take(-1)]).toEqual([1, 0, 0, 0, -1, 0]);
    // The snap stick never drives: the move stays still.
    expect(input.command().moveX).toBe(0);
  });
});

describe('the map switch', () => {
  it('fades out over 150 ms, switches on the frame after a fully closed one, and fades in', () => {
    const v = new ViewSwitch('cab');
    expect(v.press()).toBe(true);
    expect(v.press()).toBe(false); // already under way
    const dt = 1 / 72;
    const out: Array<string | null> = [];
    let closedAt = -1;
    for (let f = 0; f < 40; f++) {
      const sw = v.frame(dt);
      out.push(sw);
      if (closedAt < 0 && v.level >= 1) closedAt = f;
      if (sw) {
        expect(v.level).toBe(1); // still fully closed on the switch frame
        expect(f).toBe(closedAt + 1);
      }
    }
    expect(out.filter(Boolean)).toEqual(['table']);
    expect(closedAt * dt).toBeGreaterThanOrEqual(MAP_FADE_SEC - dt - 1e-9);
    expect(v.view).toBe('table');
    expect(v.phase).toBe('idle');
    expect(v.level).toBe(0);
  });

  for (const [from, to] of [
    ['cab', 'table'],
    ['table', 'cab'],
  ] as const) {
    it(`${from} → ${to}: stick, scrub, grip and snap held across it wait for rest; held A is not a new press`, () => {
      const input = new QuestInput();
      input.setView(from);
      const heldAll = sample({ stick: [0, -1], snapX: 1, left: [XR_BUTTON.squeeze], right: [XR_BUTTON.trigger, XR_BUTTON.primary] });
      run(input, heldAll, 20);
      input.takeViewActions();
      // Y: the switch starts (main.ts holds the controls then and again at the switch).
      input.holdUntilNeutral();
      input.setView(to);
      input.holdUntilNeutral();
      expect(input.neutralWait.sort()).toEqual(['full', 'move', 'scrub', 'snap']);
      for (let i = 0; i < 30; i++) {
        input.sampleFrame(heldAll);
        expect(input.takeViewActions().snap).toBe(0);
        const c = input.command();
        expect([c.moveX, c.moveZ, c.scrubHeld, c.fireFlossRequested]).toEqual([0, 0, false, false]);
      }
      expect(input.speedTier).not.toBe('full');
      // Let go of the stick only: it comes back; the rest still wait.
      input.sampleFrame(sample({ snapX: 1, left: [XR_BUTTON.squeeze], right: [XR_BUTTON.trigger, XR_BUTTON.primary] }));
      expect(input.neutralWait.sort()).toEqual(['full', 'scrub', 'snap']);
      // Everything to rest, then pushed afresh: each acts again.
      input.sampleFrame(sample());
      expect(input.neutralWait).toEqual([]);
      const fresh = sample({ stick: [0, -1], snapX: 1, left: [XR_BUTTON.squeeze], right: [XR_BUTTON.trigger, XR_BUTTON.primary] });
      input.sampleFrame(fresh);
      expect(input.takeViewActions().snap).toBe(to === 'cab' ? 1 : 0);
      const c = input.command();
      expect(c.scrubHeld).toBe(true);
      expect(c.fireFlossRequested).toBe(true); // A pressed afresh
      expect(Math.hypot(c.moveX, c.moveZ)).toBeGreaterThan(0);
      if (to === 'cab') expect(input.speedTier).toBe('full');
    });
  }

  it('a held left stick click opens Settings once: closing the card with it still down does not open it again', () => {
    const input = cabInput();
    const click = (down: boolean) => sample({ left: down ? [3] : [] });
    const opened = (down: boolean, sec: number) => {
      let n = 0;
      for (let i = 0; i < sec * 72; i++) {
        input.sampleFrame({ ...click(down), dt: 1 / 72 });
        if (input.takeViewActions().menu) n++;
      }
      return n;
    };
    opened(false, 0.2);
    expect(opened(true, 1)).toBe(1);
    input.pause();
    input.resume();
    expect(opened(true, 3)).toBe(0);
    opened(false, 0.2);
    expect(opened(true, 1)).toBe(1);
  });

  it('a Y press is a view action taken once, never a sim press', () => {
    const input = new QuestInput();
    input.setView('cab');
    input.sampleFrame(sample());
    input.sampleFrame({ ...sample(), left: pad([0, 0, 0, 0], [XR_BUTTON.secondary]), right: NONE });
    const c = input.command();
    expect([c.fireFlossRequested, c.fireRinseRequested, c.fireDiscloseRequested]).toEqual([false, false, false]);
    expect(input.takeViewActions().map).toBe(true);
    expect(input.takeViewActions().map).toBe(false);
  });
});
