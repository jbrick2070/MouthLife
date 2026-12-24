// The palm centre and the grab, tried on hand poses recorded on a Quest (they ship with the emulator).
import { describe, expect, it } from 'vitest';
import { pinchHandPose } from '../node_modules/iwer/lib/device/configs/hand/pinch.js';
import { pointHandPose } from '../node_modules/iwer/lib/device/configs/hand/point.js';
import { relaxedHandPose } from '../node_modules/iwer/lib/device/configs/hand/relaxed.js';
import {
  HAND_JOINT_NAMES,
  HandTracker,
  JOINT_MIDDLE_METACARPAL,
  JOINT_MIDDLE_PROXIMAL,
  JOINT_WRIST,
} from '../src/quest/input/hands';

type Pose = { jointTransforms: Record<string, { offsetMatrix: ArrayLike<number> }> };

/** The recordings are of a left hand; a right hand is its mirror image in x. */
const MIRROR = [1, -1, -1, 0, -1, 1, 1, 0, -1, 1, 1, 0, -1, 1, 1, 1];

function transformsOf(pose: Pose, hand: 'left' | 'right'): Float32Array {
  const out = new Float32Array(HAND_JOINT_NAMES.length * 16);
  HAND_JOINT_NAMES.forEach((name, i) => {
    const m = pose.jointTransforms[name].offsetMatrix;
    for (let c = 0; c < 16; c++) out[i * 16 + c] = m[c] * (hand === 'right' ? MIRROR[c] : 1);
  });
  return out;
}

const joints = { get: (name: string) => ({ name }) };

function track(tracker: HandTracker, hand: 'left' | 'right', transforms: Float32Array, dt = 1 / 72) {
  const frame = {
    fillPoses(_spaces: readonly unknown[], _base: unknown, out: Float32Array) {
      out.set(transforms);
      return true;
    },
  };
  return tracker.update(hand, { handedness: hand, hand: joints }, frame, {}, null, dt);
}

const at = (t: Float32Array, joint: number) => [t[joint * 16 + 12], t[joint * 16 + 13], t[joint * 16 + 14]];
const apart = (p: { x: number; y: number; z: number }, q: number[]) => Math.hypot(p.x - q[0], p.y - q[1], p.z - q[2]);
const without = (t: Float32Array, ...missing: number[]) => {
  const out = t.slice();
  for (const j of missing) out.fill(NaN, j * 16, j * 16 + 16);
  return out;
};

describe('recorded Quest hand poses', () => {
  for (const hand of ['left', 'right'] as const) {
    for (const [name, pose, grabs] of [
      ['point', pointHandPose, true],
      ['relaxed', relaxedHandPose, false],
      ['pinch', pinchHandPose, false],
    ] as const) {
      it(`${hand} ${name}: ${grabs ? 'grabs' : 'does not grab'}, palm centre in the palm`, () => {
        const t = transformsOf(pose as unknown as Pose, hand);
        const st = track(new HandTracker(), hand, t);
        expect(st.grabbing).toBe(grabs);
        const a = at(t, JOINT_MIDDLE_METACARPAL);
        const b = at(t, JOINT_MIDDLE_PROXIMAL);
        expect(apart(st.palm.position, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2])).toBeLessThan(0.01);
      });
    }
  }

  it('keeps the palm in place while the knuckle is unseen, and falls back to the wrist with both unseen', () => {
    const t = transformsOf(relaxedHandPose as unknown as Pose, 'left');
    const tracker = new HandTracker();
    const seen = { ...track(tracker, 'left', t).palm.position };
    const unseen = track(tracker, 'left', without(t, JOINT_MIDDLE_PROXIMAL));
    // The stand-in is within 1.5 cm of the true centre on the recorded poses, against almost 5 cm for the old wrist-side point.
    expect(apart(unseen.palm.position, [seen.x, seen.y, seen.z])).toBeLessThan(0.015);
    const lost = track(tracker, 'left', without(t, JOINT_MIDDLE_PROXIMAL, JOINT_MIDDLE_METACARPAL));
    expect(apart(lost.palm.position, at(t, JOINT_WRIST))).toBeLessThan(1e-6);
  });

  it('forgets an unseen knuckle after a second', () => {
    const t = transformsOf(relaxedHandPose as unknown as Pose, 'left');
    const tracker = new HandTracker();
    const slot = (tracker as unknown as { leftSlot: { middleProxPos: { x: number; y: number; z: number } } }).leftSlot;
    track(tracker, 'left', t);
    track(tracker, 'left', without(t, JOINT_MIDDLE_PROXIMAL));
    expect(slot.middleProxPos.z).not.toBe(0);
    track(tracker, 'left', without(t, JOINT_MIDDLE_PROXIMAL), 1.05);
    expect(slot.middleProxPos).toEqual({ x: 0, y: 0, z: 0 });
  });
});
