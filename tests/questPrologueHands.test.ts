// Taking the intro's crystal with real hand joints and controllers, sampled by the router as main.ts does.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { pinchHandPose } from '../node_modules/iwer/lib/device/configs/hand/pinch.js';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { XR_BUTTON } from '../src/quest/input/QuestInput';
import { HAND_JOINT_NAMES, JOINT_INDEX_TIP, JOINT_THUMB_TIP } from '../src/quest/input/hands';
import { InputRouter, type RouterFrameLike, type RouterInputSourceLike } from '../src/quest/input/router';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import { createPrologueHand, fillPrologueHand } from '../src/quest/places/prologueModel';
import { PrologueWorld, type PrologueHandPose, type PrologueStepContext } from '../src/quest/places/PrologueWorld';

function makeStubCanvas() {
  const ctx = {
    clearRect: () => undefined,
    fillRect: () => undefined,
    strokeRect: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arcTo: () => undefined,
    arc: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    fill: () => undefined,
    stroke: () => undefined,
    fillText: () => undefined,
    measureText: (s: string) => ({ width: s.length * 14 }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
  };
  return { width: 896, height: 548, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

const before = { document: (globalThis as { document?: unknown }).document, window: (globalThis as { window?: unknown }).window, fetch: globalThis.fetch };
beforeAll(() => {
  Object.assign(globalThis, {
    document: { createElement: makeStubCanvas },
    window: { innerWidth: 1280, innerHeight: 720 },
    fetch: vi.fn().mockResolvedValue({ ok: false, status: 404 }),
  });
});
afterAll(() => {
  Object.assign(globalThis, before);
});

type Ray = PrologueStepContext['rays'][number];
const IDENTITY = new THREE.Matrix4().elements;

function world(reduced: () => boolean) {
  const pw = new PrologueWorld({
    place: new PlaceSession({
      gameplayScene: new THREE.Scene(),
      rig: new THREE.Group(),
      room: new THREE.Group(),
      cabFrame: new THREE.Group(),
      comfortOverlay: new THREE.Mesh(),
      xrCamera: new THREE.PerspectiveCamera(),
    }),
    paint: new CabPaint(),
    getReach: () => 'normal',
    isReducedMotion: reduced,
    isPassthrough: () => false,
    onComplete: () => undefined,
    pulseUiTap: () => undefined,
  });
  expect(pw.begin()).toBe(true);
  const step = (over: Partial<PrologueStepContext> = {}) =>
    pw.step({
      dt: 1 / 72, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: false,
      confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null, ...over,
    });
  for (let i = 0; i < 20; i++) step();
  return { pw, step };
}

const centre = (pw: PrologueWorld) => new THREE.Vector3().copy(pw.crystalWorldCentre()! as THREE.Vector3);

/** A hand pose `off` from the crystal, turned by `turn`. */
function handAt(p: THREE.Vector3, turn: THREE.Quaternion, held = true, tracked = true): PrologueHandPose {
  const axis = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(turn);
  return { pos: p, held, tracked, axes: { right: axis(1, 0, 0), up: axis(0, 1, 0), forward: axis(0, 0, -1) } };
}

function nextRay(pw: PrologueWorld, hand: 'left' | 'right', selecting: boolean): Ray {
  const target = new THREE.Vector3().copy(pw.buttonWorldCentre('next')! as THREE.Vector3);
  const origin = new THREE.Vector3(0, 1.3, 0);
  return { hand, selecting, origin, direction: target.sub(origin).normalize() };
}

const awayRay = (hand: 'left' | 'right', selecting: boolean): Ray => ({
  hand, selecting, origin: { x: 0, y: 1.3, z: 0 }, direction: { x: 0, y: -1, z: 0 },
});

describe('taking the crystal with a pinch', () => {
  it('takes it between the fingertips, well in front of the palm, and not by the palm alone', () => {
    const { pw, step } = world(() => false);
    const c = centre(pw);
    const matrices = HAND_JOINT_NAMES.map((n) => [...(pinchHandPose as unknown as { jointTransforms: Record<string, { offsetMatrix: number[] }> }).jointTransforms[n].offsetMatrix]);
    const tips = [12, 13, 14].map((i) => (matrices[JOINT_THUMB_TIP][i] + matrices[JOINT_INDEX_TIP][i]) / 2);
    const transforms = new Float32Array(matrices.length * 16);
    matrices.forEach((m, j) => {
      m[12] += c.x - tips[0];
      m[13] += c.y - tips[1];
      m[14] += c.z - tips[2];
      transforms.set(m, j * 16);
    });
    const frame: RouterFrameLike = {
      getPose: () => null,
      fillPoses: (_s, _b, out) => (out.set(transforms), true),
    };
    const source: RouterInputSourceLike = { handedness: 'left', targetRayMode: 'tracked-pointer', hand: { get: (n: string) => ({ n }) } };
    const router = new InputRouter();
    router.beginFrame(1 / 72, false, null);
    const routed = router.sample([source], frame, {}, IDENTITY);
    const hand = fillPrologueHand('left', routed, router.getPrefs(), createPrologueHand())!;
    expect(hand.held).toBe(true);
    expect(c.distanceTo(hand.pos as THREE.Vector3)).toBeGreaterThan(0.08);
    step({ leftHand: { ...hand, reach: null, held: false } });
    step({ leftHand: { ...hand, reach: null } });
    expect(pw.crystalHeldBy).toBeNull();
    step({ leftHand: { ...hand, held: false } });
    const was = centre(pw);
    step({ leftHand: hand });
    expect(pw.crystalHeldBy).toBe('left');
    // Taken where it floats, not snapped back to the palm.
    expect(centre(pw).distanceTo(was)).toBeLessThan(0.001);
    pw.exit();
  });

  it('offers the fingertips also when the other fingers are curled, as in a fist', () => {
    const routed = new InputRouter().sample([], { getPose: () => null }, {}, IDENTITY);
    const hand = routed.hands.right;
    Object.assign(hand, { tracked: true, pinching: true, grabbing: true });
    Object.assign(hand.thumbTip.position, { x: 0.1, y: 1, z: -0.4 });
    Object.assign(hand.indexTip.position, { x: 0.12, y: 1, z: -0.4 });
    const out = fillPrologueHand('right', routed, new InputRouter().getPrefs(), createPrologueHand())!;
    expect(out.reach?.x).toBeCloseTo(0.11, 6);
  });

  for (const reduced of [false, true]) {
    it(`does not move it on the frame it is taken or passed${reduced ? ', under Reduce Motion' : ''}`, () => {
      let still = reduced;
      const { pw, step } = world(() => still);
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, -0.7, 0.2));
      const other = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 1.1, 0.5));
      const right = centre(pw).add(new THREE.Vector3(0.06, -0.04, 0.03));
      let was = centre(pw);
      const stays = () => {
        expect(centre(pw).distanceTo(was)).toBeLessThan(0.001);
        was = centre(pw);
      };
      step({ rightHand: handAt(right, turn) });
      expect(pw.crystalHeldBy).toBe('right');
      stays();
      step({ rightHand: handAt(right, turn) });
      stays();
      // The hand moves 5 cm and the crystal goes with it.
      right.x += 0.05;
      step({ rightHand: handAt(right, turn) });
      expect(centre(pw).x - was.x).toBeCloseTo(0.05, 4);
      was = centre(pw);
      const left = centre(pw).add(new THREE.Vector3(-0.04, -0.04, 0.03));
      step({ rightHand: handAt(right, turn), leftHand: handAt(left, other) });
      expect(pw.crystalHeldBy).toBe('left');
      stays();
      // Reduce Motion switched, and a controller taking over from the tracked hand.
      still = !still;
      step({ leftHand: handAt(left, other) });
      stays();
      step({ leftHand: handAt(left.clone().add(new THREE.Vector3(0.03, 0.02, 0)), turn, true, false) });
      stays();
      pw.exit();
    });
  }
});

describe('the card while the crystal is held', () => {
  it('ignores the taking hand whose ray rests on Next, and lets the other hand press it', () => {
    const { pw, step } = world(() => true);
    const pos = centre(pw);
    const held = (): PrologueHandPose => ({ pos, held: true, tracked: true });
    step({ rays: [nextRay(pw, 'right', false), awayRay('left', false)] });
    step({ rightHand: held(), selectPressed: true, rays: [nextRay(pw, 'right', true), awayRay('left', false)] });
    expect(pw.crystalHeldBy).toBe('right');
    expect(pw.beatIndex).toBe(0);
    // The holding hand keeps the joint level high; the other hand's press is still its own.
    step({ rightHand: held(), selectPressed: true, rays: [awayRay('right', true), nextRay(pw, 'left', false)] });
    step({ rightHand: held(), selectPressed: true, rays: [awayRay('right', true), nextRay(pw, 'left', true)] });
    expect(pw.beatIndex).toBe(1);
    pw.exit();
  });

  it('does not press what the other hand only points at, when this hand takes or passes the crystal', () => {
    const { pw, step } = world(() => true);
    const pos = centre(pw);
    const held: PrologueHandPose = { pos, held: true, tracked: true };
    step({ rays: [nextRay(pw, 'left', false), awayRay('right', false)] });
    step({ rightHand: held, selectPressed: true, rays: [nextRay(pw, 'left', false), awayRay('right', true)] });
    expect(pw.crystalHeldBy).toBe('right');
    expect(pw.beatIndex).toBe(0);
    // Passed to the left hand, whose ray rests on Next, while the right still pinches.
    step({ rightHand: held, leftHand: held, selectPressed: true, rays: [nextRay(pw, 'left', true), awayRay('right', true)] });
    expect(pw.crystalHeldBy).toBe('left');
    expect(pw.beatIndex).toBe(0);
    pw.exit();
  });
});

describe('which controller is in which hand', () => {
  const gripSpaces = { left: {}, right: {} };
  const controller = (handedness: 'left' | 'right', squeeze: boolean): RouterInputSourceLike => ({
    handedness,
    targetRayMode: 'tracked-pointer',
    targetRaySpace: {},
    gripSpace: gripSpaces[handedness],
    gamepad: {
      mapping: 'xr-standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 6 }, (_, i) => ({ pressed: squeeze && i === XR_BUTTON.squeeze, value: 0 })),
    },
  });
  const frame: RouterFrameLike = {
    getPose: (space) => {
      const x = space === gripSpaces.left ? -0.2 : space === gripSpaces.right ? 0.2 : 0;
      return { transform: { matrix: new THREE.Matrix4().makeTranslation(x, 1.2, -0.4).elements } };
    },
  };
  const poses = (hand: 'left' | 'right', oneHanded: boolean, sources: RouterInputSourceLike[]) => {
    const router = new InputRouter();
    router.setPrefs({ hand, oneHanded });
    router.beginFrame(1 / 72, false, null);
    const routed = router.sample(sources, frame, {}, IDENTITY);
    return (['left', 'right'] as const).map((side) => fillPrologueHand(side, routed, router.getPrefs(), createPrologueHand()));
  };

  it('is the physical one in right- and left-handed play', () => {
    for (const hand of ['right', 'left'] as const) {
      const [left, right] = poses(hand, false, [controller('left', true), controller('right', false)]);
      expect(left!.pos.x).toBeCloseTo(-0.2, 5);
      expect(right!.pos.x).toBeCloseTo(0.2, 5);
      expect([left!.held, right!.held]).toEqual([true, false]);
    }
  });

  it('is the one side there is in one-handed play', () => {
    for (const hand of ['right', 'left'] as const) {
      for (const side of ['left', 'right'] as const) {
        const [left, right] = poses(hand, true, [controller(side, true)]);
        const [there, empty] = side === 'left' ? [left, right] : [right, left];
        expect(empty).toBeNull();
        expect(there!.held).toBe(true);
      }
    }
  });
});
