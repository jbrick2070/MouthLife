import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import {
  createFlossPullResult,
  createGestureHand,
  createGestureHead,
  FlossPull,
  HAND_MEMORY_SEC,
  HandGestures,
  HandTrail,
  PourTilt,
  StrokeBrush,
  writeGestureHand,
  writeGestureHead,
  type GestureHand,
} from '../src/quest/input/gestures';
import { flossOffered } from '../src/quest/cockpit/reticle';
import { FlossStrand } from '../src/quest/cockpit/flossStrand';
import { QuestInput, XR_BUTTON } from '../src/quest/input/QuestInput';
import { wireBursts } from '../src/quest/stage/bursts';
import { resetTuning, TUNING } from '../src/quest/tuning';

afterEach(() => {
  resetTuning();
});

function makeMatrix(x: number, y: number, z: number, upX = 0, upY = 1, upZ = 0): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1;
  m[4] = upX;
  m[5] = upY;
  m[6] = upZ;
  m[10] = 1;
  m[12] = x;
  m[13] = y;
  m[14] = z;
  m[15] = 1;
  return m;
}

interface TraceResult {
  strokes: number;
  peakSpeed: number;
  endSpeed: number;
  maxSwayM: number;
  maxAgeSec: number;
}

function runTrace(
  hz: number,
  durationSec: number,
  sampleAt: (t: number, out: GestureHand) => { held: boolean; blocked?: boolean },
): TraceResult {
  const brush = new StrokeBrush();
  const hand = createGestureHand();
  const dt = 1 / hz;
  const steps = Math.round(durationSec * hz);
  let strokes = 0;
  let peakSpeed = 0;
  let maxSwayM = 0;
  let maxAgeSec = 0;

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const { held, blocked = false } = sampleAt(t, hand);
    brush.step(dt, t, hand, held, blocked);
    while (brush.takeStroke()) strokes++;
    if (brush.brushSpeed > peakSpeed) peakSpeed = brush.brushSpeed;
    const swayLen = Math.hypot(brush.sway.x, brush.sway.y, brush.sway.z);
    if (swayLen > maxSwayM) maxSwayM = swayLen;
    const age = brush.trail.oldestAge(t);
    if (age > maxAgeSec) maxAgeSec = age;
  }

  return { strokes, peakSpeed, endSpeed: brush.brushSpeed, maxSwayM, maxAgeSec };
}

describe('F2: HandTrail memory cap (Rule 6) & writeGestureHand', () => {
  it('never retains any sample older than HAND_MEMORY_SEC (1 s)', () => {
    const trail = new HandTrail();
    for (let i = 0; i <= 300; i++) {
      const t = i / 90;
      trail.push(t, Math.sin(t), 0, -0.3);
      expect(trail.oldestAge(t)).toBeLessThanOrEqual(HAND_MEMORY_SEC + 1e-9);
      for (let j = 0; j < trail.length; j++) {
        expect(t - trail.timeAt(j)).toBeLessThanOrEqual(HAND_MEMORY_SEC + 1e-9);
      }
    }
    expect(trail.length).toBeGreaterThan(80);
    expect(trail.length).toBeLessThanOrEqual(trail.capacity);

    // Rule 6: pruned slots and cleared arrays are zeroed in RAM (no lingering hand positions).
    const raw = trail as unknown as {
      ts: Float64Array;
      xs: Float64Array;
      ys: Float64Array;
      zs: Float64Array;
      cabXs: Float64Array;
      cabYs: Float64Array;
      cabZs: Float64Array;
    };
    trail.prune(300 / 90 + 0.5);
    expect(trail.length).toBeLessThan(80);
    expect(trail.length).toBeGreaterThan(0);
    // Prune everything (> 1 s past newest sample).
    trail.prune(300 / 90 + 2);
    expect(trail.length).toBe(0);
    for (const arr of [raw.ts, raw.xs, raw.ys, raw.zs, raw.cabXs, raw.cabYs, raw.cabZs]) {
      for (let i = 0; i < arr.length; i++) expect(arr[i]).toBe(0);
    }

    // clear() zeroes all populated slots and is a no-op when empty.
    trail.push(1.0, 0.2, -0.3, -0.4, 0.5, -0.6, -0.7);
    trail.clear();
    expect(trail.length).toBe(0);
    for (const arr of [raw.ts, raw.xs, raw.ys, raw.zs, raw.cabXs, raw.cabYs, raw.cabZs]) {
      for (let i = 0; i < arr.length; i++) expect(arr[i]).toBe(0);
    }
    const fillSpy = vi.spyOn(raw.ts, 'fill');
    trail.clear();
    expect(fillSpy).not.toHaveBeenCalled();
    fillSpy.mockRestore();
  });

  it('converts reference-space matrices into cab-frame metres by subtracting calib and turning by -calib.yaw', () => {
    const out = createGestureHand();
    // Player calibrated at (1, 1.5, 2) facing -X (yaw = +pi/2): a hand 0.4 m in front along -X lands at (0, -0.2, -0.4) in cab space.
    const mat = makeMatrix(0.6, 1.3, 2.0, 0, Math.cos(Math.PI / 3), Math.sin(Math.PI / 3));
    writeGestureHand(out, mat, true, { x: 1, y: 1.5, z: 2, yaw: Math.PI / 2 });
    expect(out.present).toBe(true);
    expect(out.closed).toBe(true);
    expect(out.x).toBeCloseTo(0, 6);
    expect(out.y).toBeCloseTo(-0.2, 6);
    expect(out.z).toBeCloseTo(-0.4, 6);
    expect(out.tiltDeg).toBeCloseTo(60, 4);

    // Null or invalid pose clears present cleanly.
    writeGestureHand(out, null, true, { x: 0, y: 0, z: 0, yaw: 0 });
    expect(out.present).toBe(false);
    expect(out.closed).toBe(false);
  });

  it('accepts D2 tracked-hand joint poses when no 4x4 grip matrix is present', () => {
    const out = createGestureHand();
    writeGestureHand(
      out,
      { valid: true, position: { x: 0.2, y: 1.2, z: -0.3 }, up: { x: 0, y: 0, z: 1 } },
      false,
      { x: 0, y: 1.5, z: 0, yaw: 0 },
    );
    expect(out.present).toBe(true);
    expect(out.x).toBeCloseTo(0.2, 6);
    expect(out.y).toBeCloseTo(-0.3, 6);
    expect(out.z).toBeCloseTo(-0.3, 6);
    expect(out.tiltDeg).toBeCloseTo(90, 4);
  });
});

describe('F2: StrokeBrush six traces at 72 Hz and 90 Hz', () => {
  it('1. steady back-and-forth reaches fullBrushSpeed with identical stroke count at 72 Hz and 90 Hz', () => {
    const steady = (t: number, h: GestureHand) => {
      h.present = true;
      h.closed = false;
      h.x = 0.06 * Math.sin(2 * Math.PI * 1.0 * t); // 12 cm peak-to-peak, 2 reversals/s
      h.y = -0.35;
      h.z = -0.35;
      h.tiltDeg = 0;
      return { held: true };
    };
    const r72 = runTrace(72, 2.5, steady);
    const r90 = runTrace(90, 2.5, steady);
    expect(r72.strokes).toBe(5);
    expect(r90.strokes).toBe(r72.strokes);
    expect(r72.peakSpeed).toBeCloseTo(TUNING.fullBrushSpeed.value, 1);
    expect(r90.peakSpeed).toBeCloseTo(TUNING.fullBrushSpeed.value, 1);
    expect(r72.maxSwayM).toBeGreaterThan(0.01);
    expect(r72.maxSwayM).toBeLessThanOrEqual(TUNING.boomSwayMaxM.value + 1e-6);
    expect(r72.maxAgeSec).toBeLessThanOrEqual(HAND_MEMORY_SEC + 1e-9);
    expect(r90.maxAgeSec).toBeLessThanOrEqual(HAND_MEMORY_SEC + 1e-9);
  });

  it('2. shaky fast motion is capped at steady fullBrushSpeed (never faster), and tiny tremor counts 0 strokes', () => {
    const fastShake = (t: number, h: GestureHand) => {
      h.present = true;
      h.closed = false;
      h.x = 0.05 * Math.sin(2 * Math.PI * 3.0 * t); // 6 reversals/s
      h.y = -0.35;
      h.z = -0.35;
      h.tiltDeg = 0;
      return { held: true };
    };
    const f72 = runTrace(72, 2.0, fastShake);
    const f90 = runTrace(90, 2.0, fastShake);
    expect(f72.strokes).toBe(f90.strokes);
    expect(f72.strokes).toBeGreaterThanOrEqual(10);
    expect(f72.peakSpeed).toBeLessThanOrEqual(TUNING.fullBrushSpeed.value + 1e-6);
    expect(f90.peakSpeed).toBeLessThanOrEqual(TUNING.fullBrushSpeed.value + 1e-6);

    const tinyTremor = (t: number, h: GestureHand) => {
      h.present = true;
      h.closed = false;
      h.x = 0.012 * Math.sin(2 * Math.PI * 8.0 * t); // 2.4 cm peak-to-peak < 4 cm
      h.y = -0.35;
      h.z = -0.35;
      h.tiltDeg = 0;
      return { held: true };
    };
    expect(runTrace(72, 2.0, tinyTremor).strokes).toBe(0);
    expect(runTrace(90, 2.0, tinyTremor).strokes).toBe(0);
    expect(runTrace(72, 2.0, tinyTremor).peakSpeed).toBe(0);
  });

  it('3. slow brushing gives proportionally lower speed and identical stroke count at 72 Hz and 90 Hz', () => {
    const slow = (t: number, h: GestureHand) => {
      h.present = true;
      h.closed = false;
      h.x = 0.07 * Math.sin(2 * Math.PI * 0.5 * t); // 1 reversal/s (half full cadence)
      h.y = -0.35;
      h.z = -0.35;
      h.tiltDeg = 0;
      return { held: true };
    };
    const s72 = runTrace(72, 3.0, slow);
    const s90 = runTrace(90, 3.0, slow);
    expect(s72.strokes).toBe(3);
    expect(s90.strokes).toBe(s72.strokes);
    expect(s72.peakSpeed).toBeGreaterThan(0.5);
    expect(s72.peakSpeed).toBeLessThan(TUNING.fullBrushSpeed.value * 0.75);
    expect(s90.peakSpeed).toBeCloseTo(s72.peakSpeed, 1);
  });

  it('4. circular brushing counts 180-degree arcs cleanly and matches at 72 Hz and 90 Hz', () => {
    const circle = (t: number, h: GestureHand) => {
      h.present = true;
      h.closed = false;
      const r = 0.05; // half-circle = 15.7 cm >= 12 cm
      const ang = 2 * Math.PI * 1.15 * t; // ~0.435 s per 180 deg (< 0.5 s window)
      h.x = r * Math.cos(ang);
      h.y = -0.35 + r * Math.sin(ang);
      h.z = -0.35;
      h.tiltDeg = 0;
      return { held: true };
    };
    const c72 = runTrace(72, 2.5, circle);
    const c90 = runTrace(90, 2.5, circle);
    expect(c72.strokes).toBeGreaterThanOrEqual(4);
    expect(c90.strokes).toBe(c72.strokes);
    expect(c72.peakSpeed).toBeCloseTo(TUNING.fullBrushSpeed.value, 1);
    expect(c90.peakSpeed).toBeCloseTo(TUNING.fullBrushSpeed.value, 1);
  });

  it('5. holding still (and single non-reversing reach) produces 0 strokes and 0 brushSpeed', () => {
    const still = (_t: number, h: GestureHand) => {
      h.present = true;
      h.closed = false;
      h.x = 0.25;
      h.y = -0.35;
      h.z = -0.35;
      h.tiltDeg = 0;
      return { held: true };
    };
    const r72 = runTrace(72, 2.0, still);
    const r90 = runTrace(90, 2.0, still);
    expect(r72.strokes).toBe(0);
    expect(r90.strokes).toBe(0);
    expect(r72.peakSpeed).toBe(0);
    expect(r90.peakSpeed).toBe(0);

    const reachOnce = (t: number, h: GestureHand) => {
      h.present = true;
      h.closed = false;
      h.x = Math.min(0.2, 0.1 * t);
      h.y = -0.35;
      h.z = -0.35;
      h.tiltDeg = 0;
      return { held: true };
    };
    expect(runTrace(72, 2.0, reachOnce).strokes).toBe(0);
    expect(runTrace(90, 2.0, reachOnce).strokes).toBe(0);
  });

  it('6. dropped tracking never synthesises a ghost stroke and eases brushSpeed to 0 over brushEaseOutSec', () => {
    const drop = (t: number, h: GestureHand) => {
      if (t >= 1.2 && t < 1.8) {
        h.present = false;
        h.x = 0;
        h.y = 0;
        h.z = 0;
        return { held: true };
      }
      h.present = true;
      h.closed = false;
      // Jump 25 cm when tracking returns at 1.8 s and hold still: must NOT trigger a stroke.
      h.x = t < 1.2 ? 0.06 * Math.sin(2 * Math.PI * 1.0 * t) : 0.25;
      h.y = -0.35;
      h.z = -0.35;
      h.tiltDeg = 0;
      return { held: true };
    };
    const d72 = runTrace(72, 2.4, drop);
    const d90 = runTrace(90, 2.4, drop);
    expect(d72.strokes).toBe(2);
    expect(d90.strokes).toBe(d72.strokes);
    expect(d72.endSpeed).toBe(0);
    expect(d90.endSpeed).toBe(0);
  });

  it('eases brushSpeed to 0 over brushEaseOutSec when stopping, clamps boom sway, and resets via HandGestures', () => {
    const gestures = new HandGestures();
    const h = createGestureHand();
    h.present = true;
    h.y = -0.35;
    h.z = -0.35;
    const dt = 1 / 72;
    for (let i = 0; i <= 108; i++) {
      const t = i * dt;
      h.x = 0.06 * Math.sin(2 * Math.PI * 1.0 * t);
      gestures.brush.step(dt, t, h, true, false);
    }
    expect(gestures.brush.brushSpeed).toBeGreaterThan(1.5);
    // Stop moving for 0.6 s (> STILL_STOP_SEC + brushEaseOutSec): speed returns to exact 0.
    const stopX = h.x;
    for (let i = 1; i <= 45; i++) {
      const t = 1.5 + i * dt;
      h.x = stopX;
      gestures.brush.step(dt, t, h, true, false);
    }
    expect(gestures.brush.brushSpeed).toBe(0);

    // Extreme swing is clamped to boomSwayMaxM (0.35 m).
    h.x = 0;
    gestures.brush.step(dt, 2.5, h, true, false);
    h.x = 1.5;
    for (let i = 1; i <= 30; i++) {
      gestures.brush.step(dt, 2.5 + i * dt, h, true, false);
    }
    expect(Math.hypot(gestures.brush.sway.x, gestures.brush.sway.y, gestures.brush.sway.z)).toBeLessThanOrEqual(
      TUNING.boomSwayMaxM.value + 1e-6,
    );

    gestures.reset();
    expect(gestures.brush.brushSpeed).toBe(0);
    expect(gestures.brush.sway).toEqual({ x: 0, y: 0, z: 0 });
    expect(gestures.brush.trail.length).toBe(0);
  });

  it('QuestInput omits brushSpeed when 0 and forwards it when positive', () => {
    const input = new QuestInput();
    input.setView('cab');
    const baseSample = {
      drive: null,
      tool: null,
      keys: null,
      head: { x: 0, y: 1.5, z: 0 },
      boardCentre: { x: 32, y: 0, z: 16 },
      aim: null,
      cabHeading: 0,
      dt: 1 / 72,
    };
    input.sampleFrame({ ...baseSample, brushSpeed: 0 });
    const zeroCmd = input.command(1 / 60);
    expect('brushSpeed' in zeroCmd).toBe(false);

    input.sampleFrame({ ...baseSample, brushSpeed: 2.0 });
    const activeCmd = input.command(1 / 60);
    expect(activeCmd.brushSpeed).toBe(2.0);
  });

  it('leaning or turning the body with the hand carried along never counts as a brush stroke', () => {
    const calib = { x: 0, y: 1.5, z: 0, yaw: 0 };
    const dt = 1 / 72;

    // Lean forward and back 15 cm (well below LEAN_FADE_START_M = 0.4 m) with hand rigidly offset from head.
    const leanBrush = new StrokeBrush();
    const hand = createGestureHand();
    const head = createGestureHead();
    let leanStrokes = 0;
    for (let i = 0; i <= 180; i++) {
      const t = i * dt;
      const leanZ = 0.15 * Math.sin(2 * Math.PI * 1.0 * t);
      const headMat = makeMatrix(0, 1.5, leanZ);
      const handMat = makeMatrix(0.2, 1.15, leanZ - 0.35);
      writeGestureHead(head, headMat, calib);
      writeGestureHand(hand, handMat, false, calib);
      leanBrush.step(dt, t, hand, true, false, head);
      while (leanBrush.takeStroke()) leanStrokes++;
    }
    expect(leanStrokes).toBe(0);
    expect(leanBrush.brushSpeed).toBe(0);

    // Turn head and torso ±45 deg at 1 Hz with hand rigidly orbiting at 0.35 m in front of body.
    const turnBrush = new StrokeBrush();
    let turnStrokes = 0;
    for (let i = 0; i <= 180; i++) {
      const t = i * dt;
      const yaw = (Math.PI / 4) * Math.sin(2 * Math.PI * 1.0 * t);
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      // Column-major Y-rotation matrix: forward (-Z) = (-sin(yaw), 0, -cos(yaw)), so col2 = (+sin, 0, +cos).
      const headMat = makeMatrix(0, 1.5, 0);
      headMat[0] = c;
      headMat[2] = -s;
      headMat[8] = s;
      headMat[10] = c;
      // Hand held fixed at body-local (0.15, -0.35, -0.35) rotated by Ry(yaw).
      const hx = c * 0.15 + s * -0.35;
      const hz = -s * 0.15 + c * -0.35;
      const handMat = makeMatrix(hx, 1.15, hz);
      writeGestureHead(head, headMat, calib);
      writeGestureHand(hand, handMat, false, calib);
      turnBrush.step(dt, t, hand, true, false, head);
      while (turnBrush.takeStroke()) turnStrokes++;
    }
    expect(turnStrokes).toBe(0);
    expect(turnBrush.brushSpeed).toBe(0);
  });

  it('turning or leaning only the head, with the hand held still, is no stroke and does not swing the boom', () => {
    for (const hz of [72, 90]) {
      const heads: Record<string, (t: number) => { x: number; y: number; z: number; yaw: number }> = {
        'looks left and right': (t) => ({ x: 0, y: 0, z: 0, yaw: (Math.PI / 6) * Math.sin(2 * Math.PI * t) }),
        'leans in and out': (t) => ({ x: 0, y: 0, z: 0.15 * Math.sin(2 * Math.PI * t), yaw: 0 }),
        'rolls round': (t) => ({ x: 0.06 * Math.cos(7.2 * t), y: 0.06 * Math.sin(7.2 * t), z: 0, yaw: 0 }),
      };
      for (const [what, headAt] of Object.entries(heads)) {
        const brush = new StrokeBrush();
        const hand = handAt(0.1, -0.35, -0.35, false);
        let strokes = 0;
        let sway = 0;
        let speed = 0;
        for (let i = 0; i <= 3 * hz; i++) {
          brush.step(1 / hz, i / hz, hand, true, false, headAt(i / hz));
          while (brush.takeStroke()) strokes++;
          sway = Math.max(sway, Math.hypot(brush.sway.x, brush.sway.y, brush.sway.z));
          speed = Math.max(speed, brush.brushSpeed);
        }
        expect({ what, hz, strokes, speed, still: sway < 1e-9 }).toEqual({ what, hz, strokes: 0, speed: 0, still: true });
      }
    }
  });

  it('brushing while looking round counts the same strokes as brushing while looking ahead', () => {
    const count = (hz: number, yawAt: (t: number) => number): number => {
      const brush = new StrokeBrush();
      const hand = handAt(0, -0.35, -0.35, false);
      let strokes = 0;
      for (let i = 0; i <= 4 * hz; i++) {
        const t = i / hz;
        hand.x = 0.07 * Math.sin(2 * Math.PI * t);
        brush.step(1 / hz, t, hand, true, false, { x: 0, y: 0, z: 0, yaw: yawAt(t) });
        while (brush.takeStroke()) strokes++;
      }
      return strokes;
    };
    for (const hz of [72, 90]) {
      const ahead = count(hz, () => 0);
      expect(ahead).toBe(8);
      expect(Math.abs(count(hz, (t) => 0.35 * Math.sin(2 * Math.PI * 0.2 * t)) - ahead)).toBeLessThanOrEqual(1);
    }
  });

  it('a hand that brushes after a look to the side is heard from its first strokes', () => {
    const brush = new StrokeBrush();
    const hand = handAt(0, -0.35, -0.35, false);
    let strokes = 0;
    for (let i = 0; i <= 72 * 2.5; i++) {
      const t = i / 72;
      // Half a second of looking left and back, then brushing at two reversals a second.
      const yaw = t < 0.5 ? 0.4 * Math.sin(2 * Math.PI * t) : 0;
      hand.x = t < 0.5 ? 0 : 0.06 * Math.sin(2 * Math.PI * (t - 0.5));
      brush.step(1 / 72, t, hand, true, false, { x: 0, y: 0, z: 0, yaw });
      while (brush.takeStroke()) strokes++;
    }
    expect(strokes).toBeGreaterThanOrEqual(3);
  });

  it('keeps the boom sway in the cab frame when the head is turned', () => {
    const brush = new StrokeBrush();
    const head = { x: 0, y: 0, z: 0, yaw: Math.PI / 2 }; // looking 90 deg left (-X)
    const hand = createGestureHand();
    hand.present = true;
    const dt = 1 / 72;
    // Brush along cab -Z (which is +X right in the turned head's frame): sway must stay along cab Z, not cab X!
    for (let i = 0; i <= 36; i++) {
      const t = i * dt;
      hand.x = -0.35;
      hand.y = -0.35;
      hand.z = i < 18 ? 0 : -0.1;
      brush.step(dt, t, hand, true, false, head);
    }
    expect(brush.sway.z).toBeLessThan(-0.02);
    expect(Math.abs(brush.sway.x)).toBeLessThan(1e-4);
  });
});

function handAt(x: number, y: number, z: number, closed: boolean, present = true): GestureHand {
  return { present, closed, x, y, z, tiltDeg: 0 };
}

describe('F3: Pull the floss (FlossPull, flossOffered, QuestInput latch, FlossStrand)', () => {
  it('flossOffered is true only when reticle is shown or guidance is ready/glide', () => {
    expect(flossOffered(null, null)).toBe(false);
    expect(flossOffered({ shown: false }, { kind: 'approach' })).toBe(false);
    expect(flossOffered({ shown: false }, { kind: 'recharge' })).toBe(false);
    expect(flossOffered({ shown: true }, null)).toBe(true);
    expect(flossOffered({ shown: false }, { kind: 'ready' })).toBe(true);
    expect(flossOffered({ shown: false }, { kind: 'glide' })).toBe(true);
  });

  it('fires on a fast two-handed pull apart within 1.2 s and releases the stick only when the other hand closes within 20 cm while offered', () => {
    const pull = new FlossPull();
    const out = createFlossPullResult();

    // Not offered: closing hands within 12 cm does nothing and never drops the stick.
    pull.step(1 / 72, 0.0, handAt(-0.06, -0.3, -0.35, true), handAt(0.06, -0.3, -0.35, true), false, 'drive', out);
    expect(out.event).toBe('none');
    expect(out.letGoOfStick).toBe(false);

    // Offered, hands too far apart (30 cm > 20 cm): does nothing and keeps the stick.
    pull.step(1 / 72, 0.1, handAt(-0.15, -0.3, -0.35, true), handAt(0.15, -0.3, -0.35, true), true, 'drive', out);
    expect(out.event).toBe('none');
    expect(out.letGoOfStick).toBe(false);

    // Offered, both hands closed within 10 cm while drive holds the stick -> begins & lets go of stick!
    pull.step(1 / 72, 0.2, handAt(-0.05, -0.3, -0.35, true), handAt(0.05, -0.3, -0.35, true), true, 'drive', out);
    expect(out.event).toBe('began');
    expect(out.letGoOfStick).toBe(true);
    expect(pull.isPulling).toBe(true);

    // Pull halfway apart (+12 cm -> total 22 cm): progress ~0.48, not fired yet.
    pull.step(1 / 72, 0.35, handAt(-0.11, -0.3, -0.35, true), handAt(0.11, -0.3, -0.35, true), true, 'none', out);
    expect(out.event).toBe('none');
    expect(out.progress).toBeGreaterThan(0.4);
    expect(out.progress).toBeLessThan(0.6);

    // Pull full 26 cm apart (+26 cm >= 25 cm, total 36 cm) at t=0.55 s (< 1.2 s) -> fires once!
    pull.step(1 / 72, 0.55, handAt(-0.18, -0.3, -0.35, true), handAt(0.18, -0.3, -0.35, true), true, 'none', out);
    expect(out.event).toBe('fired');
    expect(out.progress).toBe(1);
    expect(pull.isPulling).toBe(false);

    // Staying closed does not re-fire until hands open.
    pull.step(1 / 72, 0.6, handAt(-0.05, -0.3, -0.35, true), handAt(0.05, -0.3, -0.35, true), true, 'none', out);
    expect(out.event).toBe('none');
  });

  it('cancels cleanly on slow pulls (> 1.2 s), crossed hands, lost hands, or gap no longer offered', () => {
    const pull = new FlossPull();
    const out = createFlossPullResult();

    // Slow pull (> 1.2 s) cancels without firing.
    pull.step(1 / 72, 0.0, handAt(-0.05, -0.3, -0.35, true), handAt(0.05, -0.3, -0.35, true), true, 'none', out);
    expect(out.event).toBe('began');
    pull.step(1 / 72, 1.25, handAt(-0.2, -0.3, -0.35, true), handAt(0.2, -0.3, -0.35, true), true, 'none', out);
    expect(out.event).toBe('cancelled');
    expect(pull.isPulling).toBe(false);

    // Reopen to rearm, then cross hands past each other -> cancels!
    pull.step(1 / 72, 1.3, handAt(-0.05, -0.3, -0.35, false), handAt(0.05, -0.3, -0.35, false), true, 'none', out);
    pull.step(1 / 72, 1.4, handAt(-0.05, -0.3, -0.35, true), handAt(0.05, -0.3, -0.35, true), true, 'none', out);
    expect(out.event).toBe('began');
    // Hands swap left/right (drive goes to +0.20, tool goes to -0.20 -> distance 40 cm, reversed direction!)
    pull.step(1 / 72, 1.6, handAt(0.2, -0.3, -0.35, true), handAt(-0.2, -0.3, -0.35, true), true, 'none', out);
    expect(out.event).toBe('cancelled');

    // Reopen, begin, then lose tracking on one hand -> cancels!
    pull.step(1 / 72, 1.7, handAt(-0.05, -0.3, -0.35, false), handAt(0.05, -0.3, -0.35, false), true, 'none', out);
    pull.step(1 / 72, 1.8, handAt(-0.05, -0.3, -0.35, true), handAt(0.05, -0.3, -0.35, true), true, 'none', out);
    expect(out.event).toBe('began');
    pull.step(1 / 72, 1.9, handAt(-0.1, -0.3, -0.35, true, false), handAt(0.1, -0.3, -0.35, true, true), true, 'none', out);
    expect(out.event).toBe('cancelled');
  });

  it('supports one-handed close and 20 cm pull back toward the player', () => {
    const pull = new FlossPull();
    const out = createFlossPullResult();
    const absent = handAt(0, 0, 0, false, false);
    const internals = pull as unknown as {
      startSec: number;
      startDist: number;
      startDirX: number;
      startDirY: number;
      startDirZ: number;
      startCabProj: number;
      startCabDirX: number;
      startCabDirY: number;
      startCabDirZ: number;
    };

    // Prime an open hand first so squeeze is a fresh close.
    pull.step(1 / 72, 0.0, absent, handAt(0.1, -0.2, -0.5, false), true, 'none', out);
    pull.step(1 / 72, 0.05, absent, handAt(0.1, -0.2, -0.5, true), true, 'none', out);
    expect(out.event).toBe('began');
    // Pull 22 cm closer along the same ray toward origin (dist ~0.548 -> ~0.30).
    pull.step(1 / 72, 0.35, absent, handAt(0.055, -0.11, -0.27, true), true, 'none', out);
    expect(out.event).toBe('fired');
    expect(out.progress).toBe(1);
    // Start fields are zeroed immediately on fire.
    expect(internals.startSec).toBe(0);
    expect(internals.startDist).toBe(0);
    expect(internals.startDirX).toBe(0);
    expect(internals.startDirY).toBe(0);
    expect(internals.startDirZ).toBe(0);
    expect(internals.startCabProj).toBe(0);
    expect(internals.startCabDirX).toBe(0);
    expect(internals.startCabDirY).toBe(0);
    expect(internals.startCabDirZ).toBe(0);

    // Release and start again, then cancel: start fields must also be zeroed.
    pull.step(1 / 72, 0.4, absent, handAt(0.1, -0.2, -0.5, false), true, 'none', out);
    pull.step(1 / 72, 0.45, absent, handAt(0.1, -0.2, -0.5, true), true, 'none', out);
    expect(out.event).toBe('began');
    pull.step(1 / 72, 0.5, absent, handAt(0.1, -0.2, -0.5, true), false, 'none', out);
    expect(out.event).toBe('cancelled');
    expect(internals.startSec).toBe(0);
    expect(internals.startDist).toBe(0);
    expect(internals.startDirX).toBe(0);
    expect(internals.startDirY).toBe(0);
    expect(internals.startDirZ).toBe(0);
    expect(internals.startCabProj).toBe(0);
    expect(internals.startCabDirX).toBe(0);
    expect(internals.startCabDirY).toBe(0);
    expect(internals.startCabDirZ).toBe(0);
  });

  it('one-handed pull requires motion in both head and cab frames and never steals an already-held Full speed squeeze', () => {
    const absent = handAt(0, 0, 0, false, false);
    const out = createFlossPullResult();

    // 1. Leaning head toward a still hand never fires.
    const p1 = new FlossPull();
    const head0 = { x: 0, y: 0, z: 0, yaw: 0 };
    p1.step(1 / 72, 0, absent, handAt(0, -0.1, -0.5, false), true, 'none', out, head0);
    p1.step(1 / 72, 0.05, absent, handAt(0, -0.1, -0.5, true), true, 'none', out, head0);
    expect(out.event).toBe('began');
    p1.step(1 / 72, 0.3, absent, handAt(0, -0.1, -0.5, true), true, 'none', out, { x: 0, y: 0, z: -0.25, yaw: 0 });
    expect(out.event).toBe('none');
    expect(out.progress).toBe(0);

    // 2. Moving head and hand together back toward player never fires.
    const p2 = new FlossPull();
    p2.step(1 / 72, 0, absent, handAt(0, -0.1, -0.5, false), true, 'none', out, head0);
    p2.step(1 / 72, 0.05, absent, handAt(0, -0.1, -0.5, true), true, 'none', out, head0);
    expect(out.event).toBe('began');
    p2.step(1 / 72, 0.3, absent, handAt(0, -0.1, -0.25, true), true, 'none', out, { x: 0, y: 0, z: 0.25, yaw: 0 });
    expect(out.event).toBe('none');
    expect(out.progress).toBe(0);

    // 3. Pulling the hand toward a turned head fires cleanly.
    const p3 = new FlossPull();
    const turnedHead = { x: 0.05, y: 0, z: 0, yaw: 0.25 };
    p3.step(1 / 72, 0, absent, handAt(0.05, -0.1, -0.55, false), true, 'none', out, turnedHead);
    p3.step(1 / 72, 0.05, absent, handAt(0.05, -0.1, -0.55, true), true, 'none', out, turnedHead);
    expect(out.event).toBe('began');
    p3.step(1 / 72, 0.3, absent, handAt(0.05, -0.1, -0.30, true), true, 'none', out, turnedHead);
    expect(out.event).toBe('fired');

    // 4. Holding squeeze for Full speed before a gap becomes offered does NOT start a floss pull.
    const p4 = new FlossPull();
    p4.step(1 / 72, 0, absent, handAt(0, -0.1, -0.5, true), false, 'none', out, head0);
    expect(out.event).toBe('none');
    p4.step(1 / 72, 0.05, absent, handAt(0, -0.1, -0.5, true), true, 'none', out, head0);
    expect(out.event).toBe('none');
    expect(p4.isPulling).toBe(false);
    expect(p4.holdsFullSpeedOff).toBe(false);
  });

  it('QuestInput toggle Full speed ignores suppressed squeeze edges during floss pull', () => {
    const input = new QuestInput();
    input.setView('cab');
    input.setFullSpeedMode('toggle');
    const squeezePad = {
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 6 }, (_, i) => ({ pressed: i === XR_BUTTON.squeeze, value: i === XR_BUTTON.squeeze ? 1 : 0 })),
    };
    const releasedPad = {
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })),
    };
    const base = {
      drive: releasedPad,
      tool: null,
      keys: null,
      head: { x: 0, y: 1.5, z: 0 },
      boardCentre: { x: 32, y: 0, z: 16 },
      aim: { x: 31, z: 10.5 },
      cabHeading: 0,
      dt: 1 / 72,
    };
    input.sampleFrame({ ...base, suppressFullSpeed: false });
    // Squeeze while suppressed (floss pull owns the squeeze): toggle must NOT latch on!
    input.sampleFrame({ ...base, drive: squeezePad, suppressFullSpeed: true });
    expect(input.speedTier).toBe('cruise');
    input.sampleFrame({ ...base, drive: releasedPad, suppressFullSpeed: false });
    expect(input.speedTier).toBe('cruise');
  });

  it('QuestInput latches beginFlossGesture aim/dest through fireFlossGesture and keeps Full speed off until squeeze releases (hold & toggle)', () => {
    for (const fullMode of ['hold', 'toggle'] as const) {
      const input = new QuestInput();
      input.setView('cab');
      input.setFullSpeedMode(fullMode);
      const squeezePad = {
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 6 }, (_, i) => ({ pressed: i === XR_BUTTON.squeeze, value: i === XR_BUTTON.squeeze ? 1 : 0 })),
      };
      const releasedPad = {
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })),
      };
      const base = {
        drive: squeezePad,
        tool: null,
        keys: null,
        head: { x: 0, y: 1.5, z: 0 },
        boardCentre: { x: 32, y: 0, z: 16 },
        aim: { x: 31, z: 10.5 },
        flossAim: { x: 31, z: 10.5 },
        flossDest: { x: 33.8, z: 10.5 },
        cabHeading: 0,
        dt: 1 / 72,
      };

      // Begin pull while left squeeze is held: Full speed stays off.
      input.sampleFrame({ ...base, suppressFullSpeed: true });
      expect(input.speedTier).toBe('cruise');
      input.beginFlossGesture();

      // Hand moves away during the pull so current aim becomes null; pull fires while squeeze is STILL held.
      input.sampleFrame({ ...base, aim: null, flossAim: null, flossDest: null, suppressFullSpeed: true });
      input.fireFlossGesture();
      const cmd = input.command(1 / 60);
      expect(cmd.fireFlossRequested).toBe(true);
      expect(cmd.aimWorldPos).toEqual({ x: 31, z: 10.5 });
      expect(input.firedFlossDest).toEqual({ x: 33.8, z: 10.5 });

      // Frames AFTER fired with squeeze still down (even if suppressFullSpeed drops): Full speed MUST stay off!
      input.sampleFrame({ ...base, drive: squeezePad, suppressFullSpeed: false });
      expect(input.speedTier).toBe('cruise');
      input.sampleFrame({ ...base, drive: squeezePad, suppressFullSpeed: false });
      expect(input.speedTier).toBe('cruise');

      // Release squeeze cleanly, then press again: Full speed works normally again.
      input.sampleFrame({ ...base, drive: releasedPad, suppressFullSpeed: false });
      expect(input.speedTier).toBe('cruise');
      input.sampleFrame({ ...base, drive: squeezePad, suppressFullSpeed: false });
      expect(input.speedTier).toBe('full');

      // Cancel clears latched aim without firing.
      input.sampleFrame(base);
      input.beginFlossGesture();
      input.cancelFlossGesture();
      const afterCancel = input.command(1 / 60);
      expect(afterCancel.fireFlossRequested).toBe(false);
    }
  });

  it('FlossStrand stays within <= 2 draw calls and <= 1,000 triangles and cleans up after snap', () => {
    const strand = new FlossStrand();
    let meshCount = 0;
    let totalTris = 0;
    strand.group.traverse((o) => {
      const m = o as { isMesh?: boolean; geometry?: { index?: { count: number } | null } };
      if (m.isMesh && m.geometry?.index) {
        meshCount++;
        totalTris += m.geometry.index.count / 3;
      }
    });
    expect(meshCount).toBeLessThanOrEqual(2);
    expect(totalTris).toBeLessThanOrEqual(1000);

    strand.show({ x: -0.05, y: -0.3, z: -0.35 }, { x: 0.05, y: -0.3, z: -0.35 }, 0.5);
    expect(strand.isVisible).toBe(true);
    strand.snap();
    expect(strand.isSnapping).toBe(true);
    strand.update(0.25, false);
    expect(strand.isVisible).toBe(false);
    expect(strand.isSnapping).toBe(false);
    strand.dispose();
  });
});

function tiltedHand(x: number, y: number, z: number, tiltDeg: number, present = true): GestureHand {
  return { present, closed: false, x, y, z, tiltDeg };
}

describe('F4: Pour the rinse (PourTilt, QuestInput.pressSurge, side waves + calm end)', () => {
  it('never fires when meter is empty, when blocked (scrub/stick/card), or when hands are too far apart', () => {
    const pour = new PourTilt();
    const a = tiltedHand(-0.08, -0.3, -0.35, 70);
    const b = tiltedHand(0.08, -0.3, -0.35, 70);
    // Empty meter over 1 s: never fires.
    for (let i = 0; i < 72; i++) expect(pour.step(1 / 72, a, b, false, false, false)).toBe(false);
    // Full meter, blocked (brushing / holding stick / card open): never fires.
    for (let i = 0; i < 72; i++) expect(pour.step(1 / 72, a, b, true, false, true)).toBe(false);
    // Full meter, unblocked, but hands 32 cm apart (> 25 cm): never fires.
    const farA = tiltedHand(-0.16, -0.3, -0.35, 70);
    const farB = tiltedHand(0.16, -0.3, -0.35, 70);
    for (let i = 0; i < 72; i++) expect(pour.step(1 / 72, farA, farB, true, false, false)).toBe(false);
  });

  it('fires fireRinseRequested exactly once after 0.4 s tipped >= 60 deg, requiring a level pose to re-arm, and supports one-handed pour', () => {
    const pour = new PourTilt();
    const input = new QuestInput();
    input.setView('cab');
    const a = tiltedHand(-0.08, -0.3, -0.35, 68);
    const b = tiltedHand(0.08, -0.3, -0.35, 65);
    const dt = 1 / 72;
    let fires = 0;
    for (let i = 0; i < 60; i++) {
      if (pour.step(dt, a, b, true, false, false)) {
        fires++;
        input.pressSurge();
      }
    }
    expect(fires).toBe(1);
    expect(input.command(1 / 60).fireRinseRequested).toBe(true);
    expect(input.command(1 / 60).fireRinseRequested).toBe(false);

    // Staying tipped does NOT fire again even over another full second.
    for (let i = 0; i < 72; i++) {
      expect(pour.step(dt, a, b, true, false, false)).toBe(false);
    }

    // Returning to a level pose re-arms cleanly, then tipping 0.4 s fires once more.
    const levelA = tiltedHand(-0.08, -0.3, -0.35, 10);
    const levelB = tiltedHand(0.08, -0.3, -0.35, 10);
    expect(pour.step(dt, levelA, levelB, true, false, false)).toBe(false);
    let secondFires = 0;
    for (let i = 0; i < 40; i++) {
      if (pour.step(dt, a, b, true, false, false)) secondFires++;
    }
    expect(secondFires).toBe(1);

    // One-handed pour: single hand tipped >= 60 deg for 0.4 s fires once.
    pour.reset();
    const absent = tiltedHand(0, 0, 0, 0, false);
    let oneHandFires = 0;
    for (let i = 0; i < 45; i++) {
      if (pour.step(dt, absent, b, true, true, false)) oneHandFires++;
    }
    expect(oneHandFires).toBe(1);
  });

  it.each([false, true])('keeps Surge and seal spray to scale and the particle pool fixed (in cab: %s)', (inCab) => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
    const fx = new EntityBatchRenderer();
    const poolBefore = (fx as unknown as { particles: unknown[] }).particles.length;
    const spy = vi.spyOn(fx, 'spawnBurst');
    const off = wireBursts(bus, fx, session, { inCab: () => inCab, heading: () => 0 });

    bus.emit('rinse:surged', { origin: { x: 10, z: 16 }, cellsSealed: 10 });

    expect(spy).toHaveBeenCalledTimes(4);
    const calls = spy.mock.calls.map((c) => c[0]);
    // Calm end burst: slow (0.8) and long (1.6).
    const calm = calls.find((c) => c.speed === 0.8 && c.life === 1.6);
    expect(calm).toBeDefined();
    // Side waves offset cleanly to both left and right of origin.
    const sideWaves = calls.filter((c) => c.speed === 4.8);
    expect(sideWaves).toHaveLength(2);
    const centre = calls.find((c) => c.speed === 6.2);
    expect(centre).toBeDefined();
    expect(sideWaves.map((c) => c.size)).toEqual([0.34, 0.34]);
    expect(centre?.size ?? 1).toBe(inCab ? 0.34 : 1);
    expect(Math.hypot(sideWaves[0].x - sideWaves[1].x, sideWaves[0].z - sideWaves[1].z)).toBeGreaterThan(2.5);
    spy.mockClear();
    bus.emit('district:sealed', { districtIdx: 0, districtName: 'D1', worldCleanRatio: 0.5 });
    expect(spy).toHaveBeenCalledTimes(inCab ? 2 : 1);
    const seal = spy.mock.calls.find(([burst]) => burst.count === 36);
    expect(seal).toBeDefined();
    expect(seal?.[0].size ?? 1).toBe(inCab ? 0.34 : 1);
    if (inCab) expect(spy).toHaveBeenCalledWith(expect.objectContaining({ colorHex: 0xfacc15, count: 24 }));

    // Particle pool never grows!
    const poolAfter = (fx as unknown as { particles: unknown[] }).particles.length;
    expect(poolAfter).toBe(poolBefore);

    off();
    spy.mockRestore();
    fx.dispose();
  });
});
