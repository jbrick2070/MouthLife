import { afterEach, describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { DEFAULT_COMFORT_PREFS } from '../src/quest/comfortPrefs';
import { XR_BUTTON } from '../src/quest/input/QuestInput';
import {
  HAND_JOINT_NAMES,
  HAND_JOINTS,
  HandTracker,
  JOINT_INDEX_TIP,
  JOINT_MIDDLE_METACARPAL,
  JOINT_MIDDLE_PROXIMAL,
  JOINT_MIDDLE_TIP,
  JOINT_PINKY_TIP,
  JOINT_RING_TIP,
  JOINT_THUMB_TIP,
  JOINT_WRIST,
  type HandJointName,
} from '../src/quest/input/hands';
import {
  classifyInputSource,
  InputRouter,
  selectCardRay,
  type RouterFrameLike,
  type RouterInputSourceLike,
} from '../src/quest/input/router';
import type { OverlayHit } from '../src/quest/panel/OverlayCard';
import { OverlayController } from '../src/quest/panel/overlayController';
import { applyTuneSearch, resetTuning, TUNING } from '../src/quest/tuning';

const IDENTITY_MAT = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);

/** 70x rig scale matching Quest tabletop view — verifies hand metrics stay in XR ref metres, before rig scale. */
const SCALED_RIG_MAT = new Float32Array([
  70, 0, 0, 0,
  0, 70, 0, 0,
  0, 0, 70, 0,
  32, 0, 16, 1,
]);

function makeJointMap(): Map<HandJointName, { idx: number }> {
  const m = new Map<HandJointName, { idx: number }>();
  for (let i = 0; i < HAND_JOINTS; i++) {
    m.set(HAND_JOINT_NAMES[i], { idx: i });
  }
  return m;
}

interface JointSpec {
  pos: [number, number, number];
  /** Optional custom orthonormal basis columns [right, up, back(+Z)]. Defaults to identity (palm faces -Y). */
  basis?: [[number, number, number], [number, number, number], [number, number, number]];
}

interface SyntheticHandSpec {
  wrist: [number, number, number];
  middleMeta?: [number, number, number];
  middleProx?: [number, number, number];
  thumbTip: [number, number, number];
  indexTip: [number, number, number];
  middleTip?: [number, number, number];
  ringTip?: [number, number, number];
  pinkyTip?: [number, number, number];
  /** Palm outward normal (-Y of wrist/metacarpal). Defaults to (0, -1, 0) (facing down). */
  palmNormal?: [number, number, number];
}

function basisForPalmNormal(normal: [number, number, number]): [[number, number, number], [number, number, number], [number, number, number]] {
  const nLen = Math.hypot(normal[0], normal[1], normal[2]) || 1;
  // WebXR dorsal +Y is opposite of palm outward normal.
  const uy = [-normal[0] / nLen, -normal[1] / nLen, -normal[2] / nLen] as [number, number, number];
  const ref: [number, number, number] = Math.abs(uy[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  // right = normalize(uy x ref)
  let rx = uy[1] * ref[2] - uy[2] * ref[1];
  let ry = uy[2] * ref[0] - uy[0] * ref[2];
  let rz = uy[0] * ref[1] - uy[1] * ref[0];
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen; ry /= rLen; rz /= rLen;
  // back (+Z) = rx x uy
  const bx = ry * uy[2] - rz * uy[1];
  const by = rz * uy[0] - rx * uy[2];
  const bz = rx * uy[1] - ry * uy[0];
  return [[rx, ry, rz], uy, [bx, by, bz]];
}

function writeMat(out: Float32Array, offset: number, spec: JointSpec): void {
  const [[rx, ry, rz], [ux, uy, uz], [bx, by, bz]] = spec.basis ?? [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  out[offset + 0] = rx; out[offset + 1] = ry; out[offset + 2] = rz; out[offset + 3] = 0;
  out[offset + 4] = ux; out[offset + 5] = uy; out[offset + 6] = uz; out[offset + 7] = 0;
  out[offset + 8] = bx; out[offset + 9] = by; out[offset + 10] = bz; out[offset + 11] = 0;
  out[offset + 12] = spec.pos[0];
  out[offset + 13] = spec.pos[1];
  out[offset + 14] = spec.pos[2];
  out[offset + 15] = 1;
}

function buildHandTransforms(spec: SyntheticHandSpec): Float32Array {
  const arr = new Float32Array(HAND_JOINTS * 16);
  const basis = spec.palmNormal ? basisForPalmNormal(spec.palmNormal) : undefined;
  const w = spec.wrist;
  // The metacarpal's base sits by the wrist and its far end is the knuckle, as on a real hand.
  const mm: [number, number, number] = spec.middleMeta ?? [w[0], w[1], w[2] - 0.025];
  const mp: [number, number, number] = spec.middleProx ?? [w[0], w[1], w[2] - 0.09];
  const openMid: [number, number, number] = spec.middleTip ?? [w[0], w[1], w[2] - 0.16];
  const openRing: [number, number, number] = spec.ringTip ?? [w[0] + 0.02, w[1], w[2] - 0.15];
  const openPinky: [number, number, number] = spec.pinkyTip ?? [w[0] + 0.04, w[1], w[2] - 0.14];

  for (let i = 0; i < HAND_JOINTS; i++) {
    writeMat(arr, i * 16, { pos: w, basis });
  }
  writeMat(arr, JOINT_WRIST * 16, { pos: w, basis });
  writeMat(arr, JOINT_THUMB_TIP * 16, { pos: spec.thumbTip, basis });
  writeMat(arr, JOINT_INDEX_TIP * 16, { pos: spec.indexTip, basis });
  writeMat(arr, JOINT_MIDDLE_METACARPAL * 16, { pos: mm, basis });
  writeMat(arr, JOINT_MIDDLE_PROXIMAL * 16, { pos: mp, basis });
  writeMat(arr, JOINT_MIDDLE_TIP * 16, { pos: openMid, basis });
  writeMat(arr, JOINT_RING_TIP * 16, { pos: openRing, basis });
  writeMat(arr, JOINT_PINKY_TIP * 16, { pos: openPinky, basis });
  return arr;
}

function makeFakeHandFrame(opts: {
  handPoses: Map<unknown, Float32Array | null>;
  rayPoses?: Map<unknown, Float32Array | null>;
}): { frame: RouterFrameLike; fillPosesCalls: number; seenBuffers: Set<Float32Array> } {
  const seenBuffers = new Set<Float32Array>();
  const holder = { fillPosesCalls: 0, seenBuffers, frame: null as unknown as RouterFrameLike };
  holder.frame = {
    getPose(space: unknown) {
      const m = opts.rayPoses?.get(space) ?? null;
      return m ? { transform: { matrix: m } } : null;
    },
    fillPoses(spaces: readonly unknown[], _baseSpace: unknown, transforms: Float32Array) {
      holder.fillPosesCalls++;
      seenBuffers.add(transforms);
      const first = spaces[0];
      const src = opts.handPoses.get(first) ?? null;
      if (!src) {
        transforms.fill(NaN);
        return false;
      }
      transforms.set(src);
      return true;
    },
  };
  return holder;
}

function rayMatrix(x: number, y: number, z: number): Float32Array {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]);
}

function makeGamepad(pressed?: Record<number, boolean>) {
  return {
    mapping: 'xr-standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 6 }, (_, i) => ({
      pressed: Boolean(pressed?.[i]),
      value: pressed?.[i] ? 1 : 0,
    })),
    hapticActuators: [{ pulse: () => Promise.resolve(true) }],
  };
}

afterEach(() => {
  resetTuning();
});

describe('D2: HandTracker joints, pinch, grab, palm-to-head yield, One-Euro, and tracking loss', () => {
  it('reads all 25 joints via one fillPoses call into one reused Float32Array and recognises pinch with hysteresis', () => {
    expect(HAND_JOINTS).toBe(25);
    expect(HAND_JOINT_NAMES).toHaveLength(25);
    expect(HAND_JOINT_NAMES[JOINT_WRIST]).toBe('wrist');
    expect(HAND_JOINT_NAMES[JOINT_THUMB_TIP]).toBe('thumb-tip');
    expect(HAND_JOINT_NAMES[JOINT_INDEX_TIP]).toBe('index-finger-tip');
    expect(HAND_JOINT_NAMES[JOINT_MIDDLE_METACARPAL]).toBe('middle-finger-metacarpal');
    expect(HAND_JOINT_NAMES[JOINT_MIDDLE_TIP]).toBe('middle-finger-tip');
    expect(HAND_JOINT_NAMES[JOINT_RING_TIP]).toBe('ring-finger-tip');
    expect(HAND_JOINT_NAMES[JOINT_PINKY_TIP]).toBe('pinky-finger-tip');

    const tracker = new HandTracker();
    const handMap = makeJointMap();
    const wristSpace = handMap.get('wrist')!;
    const source = { handedness: 'right', hand: handMap };
    const space = {};
    const head = { x: 0, y: 1.6, z: 0 };

    const handPoses = new Map<unknown, Float32Array | null>();
    const fake = makeFakeHandFrame({ handPoses });

    const stepWithGapCm = (gapCm: number, steps = 20) => {
      const gapM = gapCm * 0.01;
      handPoses.set(
        wristSpace,
        buildHandTransforms({
          wrist: [0.2, 1.2, -0.4],
          thumbTip: [0.2, 1.2, -0.5],
          indexTip: [0.2, 1.2 + gapM, -0.5],
        }),
      );
      let st = tracker.getState('right');
      for (let i = 0; i < steps; i++) {
        st = tracker.update('right', source, fake.frame, space, head, 1 / 72);
      }
      return st;
    };

    // Open at 5 cm -> not pinching.
    let st = stepWithGapCm(5.0, 1);
    expect(st.tracked).toBe(true);
    expect(st.pinching).toBe(false);
    expect(st.gloveAlpha).toBe(1);
    expect(fake.fillPosesCalls).toBe(1);

    // Close to 1.2 cm (< 1.5 cm) -> pinching!
    st = stepWithGapCm(1.2, 25);
    expect(st.pinching).toBe(true);

    // Open partway to 2.2 cm (between 1.5 cm and 3.0 cm) -> hysteresis keeps pinch closed.
    st = stepWithGapCm(2.2, 25);
    expect(st.pinching).toBe(true);

    // Open past 3.2 cm (> 3.0 cm) -> pinch releases.
    st = stepWithGapCm(3.2, 25);
    expect(st.pinching).toBe(false);

    // Single pre-allocated Float32Array(25 * 16) reused across all calls.
    expect(fake.seenBuffers.size).toBe(1);
    const [buf] = [...fake.seenBuffers];
    expect(buf.length).toBe(HAND_JOINTS * 16);
  });

  it('recognises grab from middle/ring/pinky tips near palm centre with 6 cm / 8 cm hysteresis', () => {
    const tracker = new HandTracker();
    const handMap = makeJointMap();
    const wristSpace = handMap.get('wrist')!;
    const source = { handedness: 'left', hand: handMap };
    const space = {};
    const head = { x: 0, y: 1.6, z: 0 };

    const handPoses = new Map<unknown, Float32Array | null>();
    const fake = makeFakeHandFrame({ handPoses });

    // Palm centre is midway between middleMeta (0, 1.2, -0.425) and its knuckle (0, 1.2, -0.495) => (0, 1.2, -0.46).
    const stepGrab = (dMidCm: number, dRingCm: number, dPinkyCm: number, steps = 25) => {
      handPoses.set(
        wristSpace,
        buildHandTransforms({
          wrist: [0, 1.2, -0.4],
          middleMeta: [0, 1.2, -0.425],
          middleProx: [0, 1.2, -0.495],
          thumbTip: [0.05, 1.2, -0.48],
          indexTip: [-0.03, 1.2, -0.54],
          middleTip: [0, 1.2 - dMidCm * 0.01, -0.46],
          ringTip: [0, 1.2 - dRingCm * 0.01, -0.46],
          pinkyTip: [0, 1.2 - dPinkyCm * 0.01, -0.46],
        }),
      );
      let st = tracker.getState('left');
      for (let i = 0; i < steps; i++) {
        st = tracker.update('left', source, fake.frame, space, head, 1 / 72);
      }
      return st;
    };

    // Fingers extended (11 cm) -> not grabbing.
    expect(stepGrab(11, 11, 11, 1).grabbing).toBe(false);

    // Only 2 of 3 curled (pinky still 10 cm away) -> not grabbing.
    expect(stepGrab(4.5, 4.5, 10, 25).grabbing).toBe(false);

    // All 3 curled within 5 cm (< 6 cm) -> grabbing!
    expect(stepGrab(4.5, 5.0, 5.2, 25).grabbing).toBe(true);

    // Relax slightly to 7 cm (between 6 cm and 8 cm) -> hysteresis holds grab.
    expect(stepGrab(7.0, 7.0, 7.0, 25).grabbing).toBe(true);

    // Open one finger past 8.5 cm (> 8 cm) -> grab releases.
    expect(stepGrab(7.0, 8.6, 7.0, 25).grabbing).toBe(false);
  });

  it('yields pinches to the Quest system gesture while palm faces the head within 45 deg', () => {
    const router = new InputRouter();
    const handMap = makeJointMap();
    const wristSpace = handMap.get('wrist')!;
    const raySpace = { tag: 'hand-ray' };
    const source: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: raySpace,
      hand: handMap,
      profiles: ['oculus-hand', 'generic-hand'],
    };
    const space = {};
    const head = { x: 0, y: 1.6, z: 0 };

    // Hand at (0, 1.3, -0.3): vector from palm (0, 1.3, -0.36) to head (0, 1.6, 0) is ~(0, 0.64, 0.77).
    const palmFacingHead: [number, number, number] = [0, 0.66, 0.75];
    const palmFacingAway: [number, number, number] = [0, -1, 0];

    const handPoses = new Map<unknown, Float32Array | null>();
    const rayPoses = new Map<unknown, Float32Array | null>([[raySpace, rayMatrix(0, 1.3, -0.3)]]);
    const fake = makeFakeHandFrame({ handPoses, rayPoses });

    // Pinching with palm facing head -> palmYield true, handSelect false, ray.selecting false!
    handPoses.set(
      wristSpace,
      buildHandTransforms({
        wrist: [0, 1.3, -0.3],
        thumbTip: [0, 1.3, -0.4],
        indexTip: [0, 1.308, -0.4], // 0.8 cm pinch
        palmNormal: palmFacingHead,
      }),
    );
    router.beginFrame(1 / 72, true, head);
    // Use 70x SCALED_RIG_MAT to verify pinch & palm angle are measured in ref metres, before rig scale.
    const rYield = router.sample([source], fake.frame, space, SCALED_RIG_MAT);
    expect(rYield.modality).toBe('hands');
    expect(rYield.hands.right.pinching).toBe(true);
    expect(rYield.hands.right.palmYield).toBe(true);
    expect(rYield.handSelect).toBe(false);
    expect(rYield.rays).toHaveLength(1);
    expect(rYield.rays[0].selecting).toBe(false);

    // Turning palm away while STILL holding a pinch that started under palmYield stays blocked until release!
    handPoses.set(
      wristSpace,
      buildHandTransforms({
        wrist: [0, 1.3, -0.3],
        thumbTip: [0, 1.3, -0.4],
        indexTip: [0, 1.308, -0.4],
        palmNormal: palmFacingAway,
      }),
    );
    router.beginFrame(1 / 72, true, head);
    const rStillBlocked = router.sample([source], fake.frame, space, SCALED_RIG_MAT);
    expect(rStillBlocked.hands.right.pinching).toBe(true);
    expect(rStillBlocked.hands.right.palmYield).toBe(false);
    expect(rStillBlocked.hands.right.pinchBlockedByYield).toBe(true);
    expect(rStillBlocked.handSelect).toBe(false);

    // Release pinch, then start a fresh pinch with palm facing away -> handSelect true!
    handPoses.set(
      wristSpace,
      buildHandTransforms({
        wrist: [0, 1.3, -0.3],
        thumbTip: [0, 1.3, -0.4],
        indexTip: [0, 1.35, -0.4],
        palmNormal: palmFacingAway,
      }),
    );
    for (let i = 0; i < 18; i++) {
      router.beginFrame(1 / 72, true, head);
      router.sample([source], fake.frame, space, SCALED_RIG_MAT);
    }
    handPoses.set(
      wristSpace,
      buildHandTransforms({
        wrist: [0, 1.3, -0.3],
        thumbTip: [0, 1.3, -0.4],
        indexTip: [0, 1.308, -0.4],
        palmNormal: palmFacingAway,
      }),
    );
    let rActive = router.clear();
    for (let i = 0; i < 18; i++) {
      router.beginFrame(1 / 72, true, head);
      rActive = router.sample([source], fake.frame, space, SCALED_RIG_MAT);
    }
    expect(rActive.hands.right.pinching).toBe(true);
    expect(rActive.hands.right.palmYield).toBe(false);
    expect(rActive.hands.right.pinchBlockedByYield).toBe(false);
    expect(rActive.handSelect).toBe(true);
    expect(rActive.rays[0].selecting).toBe(true);
    // D5: in city play, an unyielded tool-hand pinch populates tool.trigger (scrub); drive stays null until stick is grabbed.
    expect(rActive.drive).toBeNull();
    expect(rActive.tool).not.toBeNull();
    expect(rActive.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);
  });

  it('smooths joint jitter with One-Euro filter and holds lost tracking for 0.15 s before letting go and cueing return', () => {
    const tracker = new HandTracker();
    const handMap = makeJointMap();
    const wristSpace = handMap.get('wrist')!;
    const source = { handedness: 'right', hand: handMap };
    const space = {};
    const head = { x: 0, y: 1.6, z: 0 };

    const handPoses = new Map<unknown, Float32Array | null>();
    const fake = makeFakeHandFrame({ handPoses });

    // Establish baseline and feed alternating +-4 mm high-frequency jitter -> One-Euro attenuates jitter.
    let maxFilteredErr = 0;
    for (let i = 0; i < 30; i++) {
      const jitter = i === 0 ? 0 : (i % 2 === 0 ? 0.004 : -0.004);
      handPoses.set(
        wristSpace,
        buildHandTransforms({
          wrist: [0.1, 1.2, -0.35],
          thumbTip: [0.1, 1.2, -0.45],
          indexTip: [0.1 + jitter, 1.205, -0.45],
        }),
      );
      const st = tracker.update('right', source, fake.frame, space, head, 1 / 72);
      if (i > 5) maxFilteredErr = Math.max(maxFilteredErr, Math.abs(st.indexTip.position.x - 0.1));
    }
    expect(maxFilteredErr).toBeLessThan(0.002); // > 50% jitter attenuation at rest

    // Hand is pinching now. Lose tracking for 0.075 s (< 0.15 s) -> still holds pinch while glove fades ~50%.
    handPoses.set(wristSpace, null);
    const midLoss = tracker.update('right', source, fake.frame, space, head, 0.075);
    expect(midLoss.tracked).toBe(false);
    expect(midLoss.pinching).toBe(true);
    expect(midLoss.gloveAlpha).toBeCloseTo(0.5, 2);
    expect(midLoss.justReturned).toBe(false);

    // Lose tracking past 0.15 s -> lets go, gloveAlpha drops to 0.
    const fullLoss = tracker.update('right', source, fake.frame, space, head, 0.08);
    expect(fullLoss.tracked).toBe(false);
    expect(fullLoss.pinching).toBe(false);
    expect(fullLoss.grabbing).toBe(false);
    expect(fullLoss.gloveAlpha).toBe(0);
    expect(fullLoss.indexTip.valid).toBe(false);

    // Tracking returns at a brand-new position -> justReturned fires for ONE frame, filter snaps cleanly, glove fades back in.
    handPoses.set(
      wristSpace,
      buildHandTransforms({
        wrist: [-0.25, 1.35, -0.4],
        thumbTip: [-0.25, 1.35, -0.5],
        indexTip: [-0.25, 1.4, -0.5],
      }),
    );
    const returned1 = tracker.update('right', source, fake.frame, space, head, 0.04);
    expect(returned1.tracked).toBe(true);
    expect(returned1.justReturned).toBe(true);
    expect(returned1.indexTip.position.x).toBeCloseTo(-0.25, 4); // snapped cleanly, no lag from old 0.1 position
    expect(returned1.gloveAlpha).toBeCloseTo(0.5, 2);

    const returned2 = tracker.update('right', source, fake.frame, space, head, 0.05);
    expect(returned2.justReturned).toBe(false);
    expect(returned2.gloveAlpha).toBe(1);
  });

  it('honours ?tune overrides for pinch/grab thresholds', () => {
    expect(applyTuneSearch('?tune=pinchCloseCm:2.5,pinchOpenCm:4.0')).toBeNull();
    expect(TUNING.pinchCloseCm.value).toBe(2.5);
    expect(TUNING.pinchOpenCm.value).toBe(4.0);

    const tracker = new HandTracker();
    const handMap = makeJointMap();
    const wristSpace = handMap.get('wrist')!;
    const source = { handedness: 'right', hand: handMap };
    const handPoses = new Map<unknown, Float32Array | null>([
      [
        wristSpace,
        buildHandTransforms({
          wrist: [0, 1.2, -0.4],
          thumbTip: [0, 1.2, -0.5],
          indexTip: [0, 1.22, -0.5], // 2.0 cm: open under default 1.5 cm, closed under tuned 2.5 cm!
        }),
      ],
    ]);
    const fake = makeFakeHandFrame({ handPoses });
    const st = tracker.update('right', source, fake.frame, {}, { x: 0, y: 1.6, z: 0 }, 1 / 72);
    expect(st.pinching).toBe(true);
  });
});

describe('D2: Switching between hands and controllers, both at once, and pinching a card', () => {
  it('handles mid-run controller <-> hand switching and both at once while preserving B2 source order', () => {
    const router = new InputRouter();
    const space = {};
    const head = { x: 0, y: 1.6, z: 0 };

    const leftCtrlRay = { tag: 'ctrl-L' };
    const rightHandRay = { tag: 'hand-R' };
    const handMap = makeJointMap();
    const wristSpace = handMap.get('wrist')!;

    const leftCtrl: RouterInputSourceLike = {
      handedness: 'left',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: leftCtrlRay,
      gamepad: makeGamepad(),
      profiles: ['oculus-touch-v3'],
    };
    const rightHand: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: rightHandRay,
      hand: handMap,
      profiles: ['oculus-hand', 'generic-hand'],
    };
    const transient: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'transient-pointer',
      hand: handMap,
      gamepad: makeGamepad(),
    };
    expect(classifyInputSource(transient)).toBe('transient-pointer');
    expect(classifyInputSource(rightHand)).toBe('hand');
    expect(classifyInputSource(leftCtrl)).toBe('controller');

    const handPoses = new Map<unknown, Float32Array | null>([
      [
        wristSpace,
        buildHandTransforms({
          wrist: [0.2, 1.2, -0.35],
          thumbTip: [0.2, 1.2, -0.45],
          indexTip: [0.2, 1.206, -0.45], // 0.6 cm pinch
        }),
      ],
    ]);
    const rayPoses = new Map<unknown, Float32Array | null>([
      [leftCtrlRay, rayMatrix(-0.2, 1.2, -0.35)],
      [rightHandRay, rayMatrix(0.2, 1.2, -0.35)],
    ]);
    const fake = makeFakeHandFrame({ handPoses, rayPoses });

    // Both at once: left controller + right tracked hand pinching!
    router.beginFrame(1 / 72, false, head);
    const both = router.sample([transient, leftCtrl, rightHand], fake.frame, space, IDENTITY_MAT);
    expect(both.modality).toBe('controllers');
    expect(both.drive).not.toBeNull();
    expect(both.tool).toBeNull();
    expect(both.hands.right.pinching).toBe(true);
    expect(both.handSelect).toBe(true);
    expect(router.leadingHand).toBe('right');
    expect(both.rays).toHaveLength(2);
    expect(both.rays[0].hand).toBe('right');
    expect(both.rays[0].selecting).toBe(true);
    expect(both.rays[1].hand).toBe('left');
    expect(both.rays[1].selecting).toBe(false);

    // Switch mid-run to hands only -> pads clear, right hand ray stays live & selecting.
    router.beginFrame(1 / 72, false, head);
    const handsOnly = router.sample([rightHand], fake.frame, space, IDENTITY_MAT);
    expect(handsOnly.modality).toBe('hands');
    expect(handsOnly.drive).toBeNull();
    expect(handsOnly.tool).toBeNull();
    expect(handsOnly.handSelect).toBe(true);
    expect(handsOnly.rays).toHaveLength(1);
    expect(handsOnly.rays[0].hand).toBe('right');

    // Switch back to controller only -> hand lets go after 0.15 s, controller resumes cleanly.
    router.beginFrame(0.2, false, head);
    const ctrlOnly = router.sample([leftCtrl], fake.frame, space, IDENTITY_MAT);
    expect(ctrlOnly.modality).toBe('controllers');
    expect(ctrlOnly.hands.right.tracked).toBe(false);
    expect(ctrlOnly.hands.right.pinching).toBe(false);
    expect(ctrlOnly.handSelect).toBe(false);
  });

  it('presses a card button when a tracked hand pinches while pointing at it (and ignores pinch under palmYield)', () => {
    const router = new InputRouter();
    const space = {};
    const head = { x: 0, y: 1.6, z: 0 };
    const handMap = makeJointMap();
    const wristSpace = handMap.get('wrist')!;
    const raySpace = { tag: 'hand-ray' };
    const rightHand: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: raySpace,
      hand: handMap,
      profiles: ['oculus-hand', 'generic-hand'],
    };

    let resumed = 0;
    let cardOpen = false;
    const hitOnResume: OverlayHit = { u: 0.5, v: 0.35, buttonIndex: 0 };
    const cardPort = {
      showVictory() { cardOpen = true; },
      showPause() { cardOpen = true; },
      showSettings() { cardOpen = true; },
      showCities() { cardOpen = true; },
      hide() { cardOpen = false; },
      hitTest(ray: unknown): OverlayHit | null {
        return cardOpen && ray ? hitOnResume : null;
      },
    };
    const save = createDefaultSave(1_700_000_000_000);
    let prefs = { ...DEFAULT_COMFORT_PREFS };
    const ctrl = new OverlayController({
      card: cardPort,
      getPlayableCities: () => [{ id: 'world_1', label: '1. Toronto' }],
      getFallbackCityId: () => 'world_1',
      getCurrentCity: () => ({ id: 'world_1', title: 'Toronto', museumMode: false }),
      getSave: () => save,
      getComfortPrefs: () => prefs,
      applyComfortPrefs: (p) => { prefs = { ...p }; },
      getStageLook: () => 'classic',
      toggleAndSaveStageLook: () => undefined,
      isMuted: () => false,
      setMuted: () => undefined,
      getMolarFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'],
      rebuildVictoryModel: () => null,
      isInSanctuary: () => false,
      attachOverlayToActiveView: () => undefined,
      startCityTransition: () => true,
      beginReplayFinale: () => false,
      exitFinaleKeepVictory: () => false,
      pressViewToggle: () => undefined,
      holdInputNeutral: () => undefined,
      pulseUiTap: () => undefined,
      onStateChange: () => { if (!ctrl.isOpen) resumed++; },
    });

    ctrl.openPause(0.2, true);
    expect(ctrl.mode).toBe('pause');

    const handPoses = new Map<unknown, Float32Array | null>();
    const rayPoses = new Map<unknown, Float32Array | null>([[raySpace, rayMatrix(0, 1.3, -0.3)]]);
    const fake = makeFakeHandFrame({ handPoses, rayPoses });

    const stepCard = (gapCm: number, palmNormal: [number, number, number], frames = 12, dt = 1 / 72) => {
      handPoses.set(
        wristSpace,
        buildHandTransforms({
          wrist: [0, 1.3, -0.3],
          thumbTip: [0, 1.3, -0.4],
          indexTip: [0, 1.3 + gapCm * 0.01, -0.4],
          palmNormal,
        }),
      );
      let routed = router.clear();
      for (let i = 0; i < frames; i++) {
        router.beginFrame(dt, false, head);
        routed = router.sample([rightHand], fake.frame, space, IDENTITY_MAT);
        const ray = selectCardRay(routed.rays, ctrl.isOpen, (r) => cardPort.hitTest(r) !== null);
        ctrl.step({
          dt,
          presenting: true,
          away: false,
          reducedMotion: false,
          levels: { a: false, b: false, x: false, y: false, trigger: routed.handSelect, stickY: 0, stickX: 0 },
          ray,
        });
      }
      return routed;
    };

    // Wait out arming delay (0.25 s) with open hand.
    stepCard(5.0, [0, -1, 0], 20);
    expect(ctrl.mode).toBe('pause');

    // Pinch while palm faces head -> Quest system gesture yields, Pause stays open!
    const yielded = stepCard(0.8, [0, 0.66, 0.75], 18);
    expect(yielded.hands.right.pinching).toBe(true);
    expect(yielded.hands.right.palmYield).toBe(true);
    expect(yielded.handSelect).toBe(false);
    expect(ctrl.mode).toBe('pause');

    // Release pinch, turn palm away, then pinch -> presses Resume (buttonIndex 0) and closes Pause card!
    stepCard(5.0, [0, -1, 0], 18);
    const pressed = stepCard(0.8, [0, -1, 0], 18);
    expect(pressed.handSelect).toBe(true);
    expect(ctrl.mode).toBe('none');
    expect(resumed).toBe(1);
  });

  it('Rule 6: zeroes transforms, fingertip positions, and One-Euro filters on hand loss, controller switch, and 1 s unseen finger', () => {
    const tracker = new HandTracker();
    const space = {};
    const head = { x: 0, y: 1.6, z: 0 };
    const handMap = makeJointMap();
    const wristSpace = handMap.get('wrist')!;
    const handSrc: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: {},
      hand: handMap,
    };

    const makeFilterCheck = (f: unknown) => {
      const ff = f as { x: number; y: number; z: number; dx: number; dy: number; dz: number; initialized: boolean };
      expect(ff.x).toBe(0);
      expect(ff.y).toBe(0);
      expect(ff.z).toBe(0);
      expect(ff.dx).toBe(0);
      expect(ff.dy).toBe(0);
      expect(ff.dz).toBe(0);
      expect(ff.initialized).toBe(false);
    };

    const fullMat = buildHandTransforms({
      wrist: [0.1, 1.2, -0.3],
      thumbTip: [0.12, 1.25, -0.38],
      indexTip: [0.08, 1.28, -0.4],
      middleTip: [0.1, 1.26, -0.42],
      ringTip: [0.13, 1.24, -0.41],
      pinkyTip: [0.16, 1.22, -0.39],
    });
    const frameFull: RouterFrameLike = {
      getPose: () => null,
      fillPoses: (_spaces, _base, out) => {
        out.set(fullMat);
        return true;
      },
    };
    const raw = tracker as unknown as {
      transforms: Float32Array;
      rightSlot: {
        fWrist: unknown; fThumbTip: unknown; fIndexTip: unknown;
        fMiddleMeta: unknown; fMiddleProx: unknown; fMiddleTip: unknown; fRingTip: unknown; fPinkyTip: unknown;
        middleMetaPos: { x: number; y: number; z: number };
        middleProxPos: { x: number; y: number; z: number };
        middleTipPos: { x: number; y: number; z: number };
        ringTipPos: { x: number; y: number; z: number };
        pinkyTipPos: { x: number; y: number; z: number };
      };
    };

    // Track for a few frames so all 8 filters are initialized and non-zero.
    for (let i = 0; i < 4; i++) {
      tracker.update('right', handSrc, frameFull, space, head, 1 / 72);
    }
    // transforms buffer is wiped at end of every update.
    for (let i = 0; i < raw.transforms.length; i++) expect(raw.transforms[i]).toBe(0);
    expect(raw.rightSlot.ringTipPos.z).not.toBe(0);

    // 1. Hand lost for >= handLostLetGoSec: all filters & scratch positions zeroed.
    tracker.update('right', null, frameFull, space, head, TUNING.handLostLetGoSec.value + 0.01);
    for (const f of [
      raw.rightSlot.fWrist, raw.rightSlot.fThumbTip, raw.rightSlot.fIndexTip,
      raw.rightSlot.fMiddleMeta, raw.rightSlot.fMiddleProx, raw.rightSlot.fMiddleTip, raw.rightSlot.fRingTip, raw.rightSlot.fPinkyTip,
    ]) makeFilterCheck(f);
    for (const p of [
      raw.rightSlot.middleMetaPos, raw.rightSlot.middleProxPos, raw.rightSlot.middleTipPos,
      raw.rightSlot.ringTipPos, raw.rightSlot.pinkyTipPos,
    ]) expect(p).toEqual({ x: 0, y: 0, z: 0 });

    // 2. Track again, then hide only ring-tip (joint 19) for >= 1 s while hand stays tracked.
    for (let i = 0; i < 4; i++) tracker.update('right', handSrc, frameFull, space, head, 1 / 72);
    expect(raw.rightSlot.ringTipPos.z).not.toBe(0);
    const missingRingMat = new Float32Array(fullMat);
    missingRingMat[JOINT_RING_TIP * 16 + 12] = NaN;
    missingRingMat[JOINT_RING_TIP * 16 + 13] = NaN;
    missingRingMat[JOINT_RING_TIP * 16 + 14] = NaN;
    const frameMissingRing: RouterFrameLike = {
      getPose: () => null,
      fillPoses: (_spaces, _base, out) => {
        out.set(missingRingMat);
        return true;
      },
    };
    tracker.update('right', handSrc, frameMissingRing, space, head, 1.05);
    expect(raw.rightSlot.ringTipPos).toEqual({ x: 0, y: 0, z: 0 });
    makeFilterCheck(raw.rightSlot.fRingTip);
    expect(raw.rightSlot.middleTipPos.z).not.toBe(0);

    // 3. Switching to a controller on the same side via InputRouter clears kept hand joints/filters immediately.
    const router = new InputRouter();
    const routerTracker = (router as unknown as { handTracker: HandTracker }).handTracker;
    const routerRaw = routerTracker as unknown as typeof raw;
    const handPoses = new Map<unknown, Float32Array | null>([[wristSpace, fullMat]]);
    const handFake = makeFakeHandFrame({ handPoses, rayPoses: new Map() });
    router.beginFrame(1 / 72, false, head);
    router.sample([handSrc], handFake.frame, space, IDENTITY_MAT);
    expect(routerRaw.rightSlot.middleTipPos.z).not.toBe(0);

    const rightCtrl: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: {},
      gripSpace: {},
      gamepad: {
        mapping: 'xr-standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })),
      },
    };
    router.beginFrame(1 / 72, false, head);
    router.sample([rightCtrl], handFake.frame, space, IDENTITY_MAT);
    for (const f of [
      routerRaw.rightSlot.fWrist, routerRaw.rightSlot.fThumbTip, routerRaw.rightSlot.fIndexTip,
      routerRaw.rightSlot.fMiddleMeta, routerRaw.rightSlot.fMiddleProx, routerRaw.rightSlot.fMiddleTip, routerRaw.rightSlot.fRingTip, routerRaw.rightSlot.fPinkyTip,
    ]) makeFilterCheck(f);
    expect(routerRaw.rightSlot.middleTipPos).toEqual({ x: 0, y: 0, z: 0 });
  });
});
