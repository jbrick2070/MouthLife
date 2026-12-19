import { afterEach, describe, expect, it } from 'vitest';
import {
  createGestureHand,
  createGestureHead,
  HAND_MEMORY_SEC,
  HandGestures,
  HandTrail,
  StrokeBrush,
  writeGestureHand,
  writeGestureHead,
  type GestureHand,
} from '../src/quest/input/gestures';
import { QuestInput } from '../src/quest/input/QuestInput';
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
});
