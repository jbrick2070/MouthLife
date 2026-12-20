import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HAND_MEMORY_SEC, HandTrail } from '../src/quest/input/gestures';
import { createGrabState, stepGrab } from '../src/quest/input/grabStick';

/**
 * J2: Privacy and gesture isolation guard (§16.5 J2 / Rule 6).
 * - Gesture and input files never touch storage or the network.
 * - HandTrail zeroes its internal typed arrays after HAND_MEMORY_SEC (1 s).
 * - grabStick.ts retains no origin coordinates after release or a stale frame gap (> 1 s).
 */
const FORBIDDEN_PATTERNS = [
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'fetch(',
  'XMLHttpRequest',
  'sendBeacon',
  'WebSocket',
  'prefixedStorage',
];

describe('J2: Gesture code isolation & Rule 6 memory bounds', () => {
  it('contains no storage or network calls in src/quest/input/ or src/quest/flow.ts', () => {
    const inputDir = join(process.cwd(), 'src/quest/input');
    const files = readdirSync(inputDir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => join(inputDir, f));
    files.push(join(process.cwd(), 'src/quest/flow.ts'));

    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const pat of FORBIDDEN_PATTERNS) {
        expect(text.includes(pat), `${file} must not reference ${pat}`).toBe(false);
      }
    }
  });

  it('HandTrail zeroes internal arrays after HAND_MEMORY_SEC (1 s) without pushes', () => {
    const trail = new HandTrail();
    trail.push(10.0, 0.12, 1.34, -0.56, 0.2, 0.3, 0.4);
    trail.push(10.2, 0.22, 1.44, -0.66, 0.5, 0.6, 0.7);
    expect(trail.length).toBe(2);

    trail.prune(10.2 + HAND_MEMORY_SEC + 0.05);
    expect(trail.length).toBe(0);

    const internal = trail as unknown as {
      ts: Float64Array;
      xs: Float64Array;
      ys: Float64Array;
      zs: Float64Array;
      cabXs: Float64Array;
      cabYs: Float64Array;
      cabZs: Float64Array;
    };
    for (const arr of [internal.ts, internal.xs, internal.ys, internal.zs, internal.cabXs, internal.cabYs, internal.cabZs]) {
      for (let i = 0; i < arr.length; i++) {
        expect(arr[i]).toBe(0);
      }
    }
  });

  it('grabStick clears kept coordinates on release or frame gap exceeding HAND_MEMORY_SEC', () => {
    const state = createGrabState();
    const pivot = { x: 0.2, y: 0.9, z: -0.35 };
    const grabPos = { x: 0.21, y: 0.91, z: -0.34 };
    const out = { held: false, tiltX: 0, tiltY: 0, justGrabbed: false, justReleased: false, justHitFullTilt: false, notch: false };

    // Grab the stick.
    stepGrab(state, grabPos, true, pivot, 1 / 72, out);
    expect(state.held).toBe(true);

    // Move it to store non-zero offsets and prev coords.
    stepGrab(state, { x: 0.26, y: 0.91, z: -0.38 }, true, pivot, 1 / 72, out);
    expect(state.offsetX).not.toBe(0);
    expect(state.prevX).not.toBe(0);

    // Stale gap (> 1 s) while still holding: releases and zeroes all kept coordinates.
    stepGrab(state, { x: 0.26, y: 0.91, z: -0.38 }, true, pivot, HAND_MEMORY_SEC + 0.05, out);
    expect(state.held).toBe(false);
    expect(state.offsetX).toBe(0);
    expect(state.offsetZ).toBe(0);
    expect(state.prevX).toBe(0);
    expect(state.prevZ).toBe(0);
  });
});
