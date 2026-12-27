import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { molarRootMesh, prizeMolarMesh } from '../src/config/finale3d';
import {
  STARDUST_EMITTER,
  STARDUST_KILL_SWITCH,
  STARDUST_SIM,
  STARDUST_STATE_STRIDE,
  createStardustKillSwitch,
  stardustAdvance,
  stardustCrossed,
  stardustCurl,
  stardustEmitterFrames,
  stardustInit,
  stardustKillSwitchFrame,
  stardustLayout,
  stardustMorph,
  stardustProxy,
  stardustShapeFrame,
  stardustShapeFrameVelocity,
  stardustStep,
  stardustStillBlend,
  type StardustEnv,
  type StardustLayout,
  type StardustSegment,
} from '../src/config/stardustSim';
import { STARDUST_SHAPES, STARDUST_SHAPES_CHECKSUM, STARDUST_SHAPE_POINTS } from '../src/config/stardustShapes';
import { shapeTableChecksum, stardustPins, stardustShapeTable } from '../scripts/stardust-shapes';
import type { MolarFinish } from '../src/config/cityFinale';

const ROOT = join(__dirname, '..');
const PINS = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/stardustSim.json'), 'utf8')) as Record<string, unknown>;
const ALL: MolarFinish[] = ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'];
const MIXED: MolarFinish[] = ['pristine', 'polished', 'clean', 'pristine', 'pristine'];

/** Every number in `got` within `tol` of `want`, at any depth. */
function closeDeep(got: unknown, want: unknown, tol: number, path = ''): void {
  if (typeof want === 'number') {
    expect(typeof got, path).toBe('number');
    expect(Math.abs((got as number) - want), `${path}: ${got} vs ${want}`).toBeLessThanOrEqual(tol);
    return;
  }
  if (want === null || typeof want !== 'object') {
    expect(got, path).toEqual(want);
    return;
  }
  if (Array.isArray(want)) {
    expect(Array.isArray(got), path).toBe(true);
    expect((got as unknown[]).length, path).toBe(want.length);
    want.forEach((w, i) => closeDeep((got as unknown[])[i], w, tol, `${path}[${i}]`));
    return;
  }
  for (const key of Object.keys(want)) closeDeep((got as Record<string, unknown>)[key], (want as Record<string, unknown>)[key], tol, `${path}.${key}`);
}

/** Runs a part of a show on the CPU reference from `from` for `n` steps (no touch unless given). */
function run(L: StardustLayout, segment: StardustSegment, worldIndex: number, from: number, n: number, onStep?: (t: number, env: StardustEnv, state: Float64Array) => void): Float64Array {
  const state = new Float64Array(L.count * STARDUST_STATE_STRIDE);
  stardustInit(L, from, state);
  const env: StardustEnv = {
    t0: from,
    emitters: new Float64Array(STARDUST_EMITTER.count * 4),
    morph: 0,
    shape: 0,
    shapeFrame: new Float64Array(9),
    shapeVel: new Float64Array(9),
    touch: new Float64Array([0, 0, 0, 0, 0, 0, 1, -100, 0, 0, 0, 0]),
  };
  const m = { amount: 0, shape: 0 };
  for (let i = 0; i < n; i++) {
    const t = from + i * STARDUST_SIM.dt;
    env.t0 = t;
    stardustEmitterFrames(segment, t, worldIndex, false, env.emitters);
    stardustMorph(segment, t, m);
    env.morph = m.amount;
    env.shape = m.shape;
    stardustShapeFrame(segment, t, false, env.shapeFrame);
    stardustShapeFrameVelocity(segment, t, false, env.shapeVel);
    onStep?.(t, env, state);
    stardustStep(L, state, env);
  }
  return state;
}

function moteInMolar(state: Float64Array, emitters: Float64Array, k: number): [number, number, number] {
  const o = k * STARDUST_STATE_STRIDE;
  const e = state[o + 3];
  const s = emitters[e * 4 + 3];
  return [emitters[e * 4] + state[o] * s, emitters[e * 4 + 1] + state[o + 1] * s, emitters[e * 4 + 2] + state[o + 2] * s];
}

describe('GPU stardust: the shared spec (the Swift twin pins the same numbers: StardustSimTests)', () => {
  it('pins seeds, layouts, every force, the touch rule, cues, reference steps, the clock and the tier rule (tests/fixtures/stardustSim.json)', () => {
    const got = JSON.parse(JSON.stringify(stardustPins())) as Record<string, unknown>;
    expect(Object.keys(got).sort()).toEqual(Object.keys(PINS).sort());
    for (const key of Object.keys(PINS)) {
      // the reference steps run hundreds of steps: a looser tolerance than the one-step numbers
      closeDeep(got[key], PINS[key], key.startsWith('step') ? 1e-7 : 1e-10, key);
    }
  });

  it('gives a tier fewer motes but the same first ones, within the starting caps', () => {
    expect(PINS.cityCounts).toEqual([248, 140, 86]);
    expect(PINS.endingCounts).toEqual([320, 160, 80]);
    const ultra = stardustLayout('ending', 0, ALL, 'ultra');
    const low = stardustLayout('ending', 0, ALL, 'low');
    // a cusp's school: Low's 12 motes are Ultra's first 12
    for (let j = 0; j < 12; j++) {
      expect(low.seed[j]).toBe(ultra.seed[j]);
      expect(low.u1[j]).toBe(ultra.u1[j]);
    }
    // the finished tooth's cap holds the schools that join it
    expect(ultra.count).toBe(STARDUST_SIM.tiers.ultra.tooth);
    expect(stardustLayout('ending', 0, MIXED, 'medium').count).toBe(Math.round(160 * STARDUST_SIM.toothMixedShare));
  });

  it('carries one table of shapes, the same in both editions (run npx vite-node scripts/stardust-shapes.ts --write)', () => {
    expect(STARDUST_SHAPES.length).toBe(10);
    for (const shape of STARDUST_SHAPES) expect(shape.length).toBe(STARDUST_SHAPE_POINTS * 3);
    expect(shapeTableChecksum(STARDUST_SHAPES)).toBe(STARDUST_SHAPES_CHECKSUM);
    expect(shapeTableChecksum(stardustShapeTable())).toBe(STARDUST_SHAPES_CHECKSUM);
    expect(STARDUST_SHAPES_CHECKSUM).toBe(2410165311);
    const cli = join(ROOT, 'node_modules', 'vite-node', 'vite-node.mjs');
    const res = spawnSync(process.execPath, [cli, 'scripts/stardust-shapes.ts', '--check'], { cwd: ROOT, encoding: 'utf8' });
    expect(res.status, res.stderr).toBe(0);
  });

  it('stages bonus signs on the host ledges without moving the five prize emitters', () => {
    for (const [sign, slot] of [[5, 3], [6, 1], [7, 4]]) {
      const base = stardustLayout('city', slot, ALL, 'low');
      const bonus = stardustLayout('city', slot, ALL, 'low', sign);
      expect(bonus.shapes).toEqual([sign, sign]);
      expect(bonus.join).toEqual(base.join);
      expect(bonus.shapeColor0).not.toEqual(base.shapeColor0);
    }
  });

  it('spreads any first points of a shape over the whole shape (a Low tier still reads)', () => {
    for (const shape of STARDUST_SHAPES) {
      // the first 48 points reach out to most of the shape's extent
      let w = 0;
      let wAll = 0;
      for (let i = 0; i < STARDUST_SHAPE_POINTS; i++) {
        const r = Math.hypot(shape[i * 3], shape[i * 3 + 1]);
        if (i < 48) w = Math.max(w, r);
        wAll = Math.max(wAll, r);
      }
      expect(w / wAll).toBeGreaterThan(0.9);
    }
  });

  it('stands the tooth in for itself: every vertex of its crown and roots within 0.06 of the ellipsoids', () => {
    const d = [0, 0, 0, 0];
    for (const mesh of [prizeMolarMesh(), molarRootMesh(-1), molarRootMesh(1)]) {
      const p = mesh.positions;
      for (let i = 0; i < p.length; i += 3) {
        stardustProxy(p[i], p[i + 1], p[i + 2], d);
        expect(d[0]).toBeLessThan(0.06);
      }
    }
    // and the keep-out margin is wider than that, so a mote never touches the enamel
    expect(STARDUST_SIM.keepOutMargin).toBeGreaterThan(0.06);
  });

  it('makes currents without sources or sinks (the curl has no divergence)', () => {
    const h = 1e-4;
    const a = [0, 0, 0];
    const b = [0, 0, 0];
    for (const [x, y, z, t] of [
      [0.3, -0.2, 0.5, 3.7],
      [1.2, 0.9, -0.4, 61],
      [-1.5, 0.1, 0.8, 20],
    ]) {
      let div = 0;
      for (let axis = 0; axis < 3; axis++) {
        const p = [x, y, z];
        p[axis] += h;
        stardustCurl(p[0], p[1], p[2], t, a);
        p[axis] -= 2 * h;
        stardustCurl(p[0], p[1], p[2], t, b);
        div += (a[axis] - b[axis]) / (2 * h);
      }
      expect(Math.abs(div)).toBeLessThan(1e-6);
    }
  });

  it('crosses a cue once: after the step before it, up to and including the step it falls in', () => {
    expect(stardustCrossed(21, 21 - 1 / 60, 21)).toBe(true);
    expect(stardustCrossed(21, 21, 21 + 1 / 60)).toBe(false);
    expect(stardustCrossed(-1, 0, 1 / 60)).toBe(false);
  });
});

describe('GPU stardust: what the player sees, on the CPU reference', () => {
  it('keeps every mote out of the tooth after every step of the whole ending, finite and within reach', () => {
    const L = stardustLayout('ending', 0, ALL, 'medium');
    const d = [0, 0, 0, 0];
    let worst = Infinity;
    let far = 0;
    // each callback sees the state the previous step left (the first: the resting pose)
    const state = run(L, 'ending', 0, 0, 72 * 60, (t, env, s) => {
      if (t === 0) return;
      for (let k = 0; k < L.count; k++) {
        const q = moteInMolar(s, env.emitters, k);
        stardustProxy(q[0], q[1], q[2], d);
        worst = Math.min(worst, d[0]);
        far = Math.max(far, Math.hypot(s[k * STARDUST_STATE_STRIDE], s[k * STARDUST_STATE_STRIDE + 1], s[k * STARDUST_STATE_STRIDE + 2]));
      }
    });
    for (const v of state) expect(Number.isFinite(v)).toBe(true);
    // never inside the enamel (a mote resting inside the margin is pushed out by its first step)
    expect(worst).toBeGreaterThan(0);
    expect(far).toBeLessThanOrEqual(STARDUST_SIM.maxRadius + 1e-9);
  });

  it("gathers into the city's sign at the prize, holds it, and lets go", () => {
    for (let city = 0; city < 5; city++) {
      const L = stardustLayout('city', city, ALL, 'low');
      let missHold = 0;
      let shapeHold = 0;
      let missAfter = 0;
      run(L, 'city', city, 17.0, 4 * 60, (t, env, s) => {
        const near = (at: number): boolean => Math.abs(t - at) < STARDUST_SIM.dt / 2;
        if (!near(19.4) && !near(20.6)) return;
        const offs: number[][] = [];
        for (let k = 0; k < L.count; k++) {
          if (L.home[k] !== STARDUST_EMITTER.shape) continue;
          const q = moteInMolar(s, env.emitters, k);
          const f = env.shapeFrame;
          const g = [0, 1, 2].map((i) => f[i] + L.shape0[k * 2] * f[3 + i] + L.shape0[k * 2 + 1] * f[6 + i]);
          offs.push([q[0] - g[0], q[1] - g[1], q[2] - g[2]]);
        }
        const mean = [0, 1, 2].map((i) => offs.reduce((a, o) => a + o[i], 0) / offs.length);
        const miss = offs.reduce((a, o) => a + Math.hypot(o[0], o[1], o[2]), 0) / offs.length;
        if (near(19.4)) {
          missHold = miss;
          // the shape itself (leaving out the whole sign trailing a little as the molar turns)
          shapeHold = offs.reduce((a, o) => a + Math.hypot(o[0] - mean[0], o[1] - mean[1], o[2] - mean[2]), 0) / offs.length;
        } else missAfter = miss;
      });
      // formed to within a twelfth of an emblem unit (0.75 molar units), its shape crisper still,
      // then let go
      expect(missHold).toBeLessThan(0.06);
      expect(shapeHold).toBeLessThan(0.02);
      expect(missAfter).toBeGreaterThan(0.2);
    }
  });

  it('forms the smile and the constellation of the five cities in the ending', () => {
    const L = stardustLayout('ending', 0, ALL, 'ultra');
    const miss: Record<string, number> = {};
    run(L, 'ending', 0, 50, 18 * 60, (t, env, s) => {
      for (const [name, at] of [
        ['smile', 54.0],
        ['constellation', 67.6],
      ] as const) {
        if (Math.abs(t - at) >= STARDUST_SIM.dt / 2) continue;
        const sh = name === 'smile' ? L.shape0 : L.shape1;
        const misses: number[] = [];
        for (let k = 0; k < L.count; k++) {
          const q = moteInMolar(s, env.emitters, k);
          const f = env.shapeFrame;
          const g = [0, 1, 2].map((i) => f[i] + sh[k * 2] * f[3 + i] + sh[k * 2 + 1] * f[6 + i]);
          misses.push(Math.hypot(q[0] - g[0], q[1] - g[1], q[2] - g[2]));
        }
        misses.sort((a, b) => a - b);
        miss[name] = misses[Math.floor(misses.length * 0.5)];
        miss[`${name}90`] = misses[Math.floor(misses.length * 0.9)];
      }
    });
    // half the motes on their places, nine in ten close (a few that started behind the tooth are
    // still swimming round it, never through it)
    expect(miss.smile).toBeLessThan(0.05);
    expect(miss.smile90).toBeLessThan(0.35);
    expect(miss.constellation).toBeLessThan(0.05);
    expect(miss.constellation90).toBeLessThan(0.15);
  });

  it('parts round a finger and pulls a ribbon after a slow drag, then swims back', () => {
    const L = stardustLayout('ending', 0, ALL, 'medium');
    const from = 40;
    // the finger: a ray straight down the molar's -y (toward the viewer), at the tooth's side
    const nearRay = (s: Float64Array, env: StardustEnv, x: number): number => {
      let n = 0;
      for (let k = 0; k < L.count; k++) {
        const q = moteInMolar(s, env.emitters, k);
        if (Math.hypot(q[0] - x, q[2] - -0.3) < 0.35) n++;
      }
      return n;
    };
    let before = 0;
    let during = 0;
    let after = 0;
    let dragX = 0;
    run(L, 'ending', 0, from, 9 * 60, (t, env, s) => {
      const x = 1.55 + (t > from + 2 && t < from + 4 ? (t - from - 2) * 0.4 : t >= from + 4 ? 0.8 : 0);
      if (t >= from + 1 && t < from + 4) env.touch.set([x, 3, -0.3, 1, 0, -1, 0, from + 1, t > from + 2 ? 0.4 : 0, 0, 0, 0]);
      else env.touch.set([0, 0, 0, 0, 0, 0, 1, from + 1, 0, 0, 0, 0]);
      if (Math.abs(t - (from + 0.99)) < STARDUST_SIM.dt / 2) before = nearRay(s, env, 1.55);
      if (Math.abs(t - (from + 1.9)) < STARDUST_SIM.dt / 2) during = nearRay(s, env, 1.55);
      if (Math.abs(t - (from + 3.95)) < STARDUST_SIM.dt / 2) {
        // motes dragged along: the swarm's middle on the finger's side has moved with it
        let sx = 0;
        let n = 0;
        for (let k = 0; k < L.count; k++) {
          const q = moteInMolar(s, env.emitters, k);
          if (q[0] > 1.2 && Math.abs(q[2] + 0.3) < 0.9) {
            sx += q[0];
            n++;
          }
        }
        dragX = n ? sx / n : 0;
      }
      if (Math.abs(t - (from + 8.9)) < STARDUST_SIM.dt / 2) after = nearRay(s, env, 1.55);
    });
    expect(before).toBeGreaterThan(0);
    expect(during).toBeLessThan(before);
    expect(dragX).toBeGreaterThan(1.75);
    expect(after).toBeGreaterThan(0);
  });

  it('holds still under Reduce Motion (no steps), and cross-fades shapes in place', () => {
    const adv = stardustAdvance(3, 9, true);
    expect(adv.steps).toBe(0);
    expect(adv.alpha).toBe(1);
    expect(stardustStillBlend(0, false)).toEqual({ rest: 1, shape: 0 });
    expect(stardustStillBlend(0.25, false)).toEqual({ rest: 0.5, shape: 0 });
    expect(stardustStillBlend(1, false)).toEqual({ rest: 0, shape: 1 });
    // the sign's own motes never show at rest
    expect(stardustStillBlend(0, true).rest).toBe(0);
    // the still pose is the seeded resting pose, the same every time
    const L = stardustLayout('ending', 0, ALL, 'low');
    const a = stardustInit(L, 60, new Float64Array(L.count * STARDUST_STATE_STRIDE));
    const b = stardustInit(L, 60, new Float64Array(L.count * STARDUST_STATE_STRIDE));
    expect(Array.from(a)).toEqual(Array.from(b));
    // and the shapes stand where they would at the middle of their hold, whatever the time
    const f1 = stardustShapeFrame('ending', 52.5, true, new Float64Array(9));
    const f2 = stardustShapeFrame('ending', 54.6, true, new Float64Array(9));
    expect(Array.from(f1)).toEqual(Array.from(f2));
  });

  it("rests the ending's motes straight from the seed at any start time (the pose a Skip starts from), the schools already joined after the snap", () => {
    const L = stardustLayout('ending', 0, ALL, 'low');
    const s = stardustInit(L, 10, new Float64Array(L.count * STARDUST_STATE_STRIDE));
    for (let k = 0; k < L.count; k++) expect(s[k * STARDUST_STATE_STRIDE + 3]).toBe(STARDUST_EMITTER.tooth);
    const early = stardustInit(L, 0, new Float64Array(L.count * STARDUST_STATE_STRIDE));
    expect(early[3]).toBe(L.home[0]);
  });

  it('runs at most two fixed steps a frame, drops the rest of a long gap, and moves every frame at 120 Hz', () => {
    expect(stardustAdvance(0, 1 / 60, false)).toEqual({ steps: 1, simT: 0, alpha: 0 });
    const a = stardustAdvance(0, 1 / 120, false);
    expect(a.steps).toBe(0);
    expect(a.alpha).toBeCloseTo(0.5, 9);
    const gap = stardustAdvance(0, 0.5, false);
    expect(gap.steps).toBe(2);
    expect(gap.simT).toBeCloseTo(0.5 - 2 / 60, 9);
  });
});

describe('GPU stardust: the kill switch', () => {
  const frames = (k: ReturnType<typeof createStardustKillSwitch>, gaps: number[], start = 0): number => {
    let t = start;
    let latchedAt = -1;
    gaps.forEach((g, i) => {
      t += g;
      if (stardustKillSwitchFrame(k, g, t, true) && latchedAt < 0) latchedAt = i;
    });
    return latchedAt;
  };

  it('leaves a steady 60 or 120 alone', () => {
    for (const hz of [60, 120]) {
      const k = createStardustKillSwitch();
      expect(frames(k, Array(hz * 30).fill(1 / hz))).toBe(-1);
      expect(k.latched).toBe(false);
    }
  });

  it('latches after two pauses over 50 ms in one visible stretch', () => {
    const k = createStardustKillSwitch();
    const gaps = [...Array(60).fill(1 / 60), 0.07, ...Array(60).fill(1 / 60), 0.06, ...Array(60).fill(1 / 60)];
    expect(frames(k, gaps)).toBe(121);
    expect(k.reason).toBe('stalls');
  });

  it('forgets a pause once the stardust leaves the screen, and never counts a hidden tab', () => {
    const k = createStardustKillSwitch();
    frames(k, [...Array(60).fill(1 / 60), 0.07, ...Array(30).fill(1 / 60)]);
    stardustKillSwitchFrame(k, 1 / 60, 3, false);
    expect(frames(k, [...Array(60).fill(1 / 60), 0.07, ...Array(30).fill(1 / 60)], 3)).toBe(-1);
    // a 4 s gap (the tab was hidden) is a break, not a stall
    expect(frames(k, [...Array(60).fill(1 / 60), 4, ...Array(60).fill(1 / 60), 0.07], 10)).toBe(-1);
    expect(k.latched).toBe(false);
  });

  it('counts two pauses only within one 10 s window: two hiccups far apart never latch', () => {
    const k = createStardustKillSwitch();
    const gaps = [...Array(60).fill(1 / 60), 0.07, ...Array(15 * 60).fill(1 / 60), 0.06, ...Array(60).fill(1 / 60)];
    expect(frames(k, gaps)).toBe(-1);
    expect(k.latched).toBe(false);
    const near = createStardustKillSwitch();
    expect(frames(near, [...Array(60).fill(1 / 60), 0.07, ...Array(2 * 60).fill(1 / 60), 0.06])).toBe(181);
  });

  it('latches at 2% late frames in a 10 s window', () => {
    const k = createStardustKillSwitch();
    // every 40th frame misses a refresh: 2.5% late, no stall
    const gaps: number[] = [];
    for (let i = 0; i < 60 * 12; i++) gaps.push(i % 40 === 39 ? 2 / 60 : 1 / 60);
    expect(frames(k, gaps)).toBeGreaterThan(0);
    expect(k.reason).toBe('late');
    expect(STARDUST_KILL_SWITCH.lateShare).toBe(0.02);
  });
});
