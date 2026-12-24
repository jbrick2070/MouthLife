import { describe, expect, it } from 'vitest';
import { QuestInput, XR_BUTTON } from '../src/quest/input/QuestInput';
import { aimOnBoard, headInCartridge } from '../src/quest/input/aim';
import {
  aimOnBoardFromRay,
  classifyInputSource,
  selectCardRay,
  writeWorldOrigin,
  InputRouter,
  MAX_UI_RAYS,
  type RouterFrameLike,
  type RouterInputSourceLike,
} from '../src/quest/input/router';

const IDENTITY_MAT = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);

/** Rig scaled 10x with translation (100, 20, 200) to verify world-space transformation. */
const SCALED_RIG_MAT = new Float32Array([
  10, 0, 0, 0,
  0, 10, 0, 0,
  0, 0, 10, 0,
  100, 20, 200, 1,
]);

function poseMatrix(x: number, y: number, z: number, fwdZ = -1): Float32Array {
  // WebXR forward is -Z column (pose[8..10]), so -pose[10] === fwdZ => pose[10] = -fwdZ.
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, -fwdZ, 0,
    x, y, z, 1,
  ]);
}

function makeGamepad(opts?: {
  mapping?: string;
  axes?: number[];
  pressed?: Record<number, boolean | number>;
}) {
  const axes = opts?.axes ?? [0, 0, 0, 0];
  const buttons = Array.from({ length: 6 }, (_, i) => {
    const raw = opts?.pressed?.[i];
    if (typeof raw === 'number') return { pressed: raw > 0.5, value: raw };
    return { pressed: Boolean(raw), value: raw ? 1 : 0 };
  });
  return {
    mapping: opts?.mapping ?? 'xr-standard',
    axes,
    buttons,
    hapticActuators: [{ pulse: () => Promise.resolve(true) }],
  };
}

function makeFrame(poses: Map<unknown, Float32Array | null>): RouterFrameLike {
  return {
    getPose(space: unknown) {
      const m = poses.get(space) ?? null;
      return m ? { transform: { matrix: m } } : null;
    },
  };
}

describe('B2: classifyInputSource strict priority order', () => {
  it('classifies transient-pointer first, then source.hand, then usable xr-standard controllers', () => {
    const transientWithAll: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'transient-pointer',
      hand: { size: 25 },
      gamepad: makeGamepad(),
      profiles: ['generic-touchscreen'],
    };
    expect(classifyInputSource(transientWithAll)).toBe('transient-pointer');

    const handWithGamepad: RouterInputSourceLike = {
      handedness: 'left',
      targetRayMode: 'tracked-pointer',
      hand: { size: 25 },
      gamepad: makeGamepad(),
      profiles: ['oculus-hand', 'generic-hand'],
    };
    expect(classifyInputSource(handWithGamepad)).toBe('hand');

    // Critical Quest case: hand-tracking not requested/refused -> source.hand is absent,
    // yet Quest exposes an xr-standard pinch gamepad with a hand profile. Must NEVER be a controller.
    for (const profile of ['oculus-hand', 'generic-hand', 'generic-hand-select']) {
      const unrequestedQuestHand: RouterInputSourceLike = {
        handedness: 'right',
        targetRayMode: 'tracked-pointer',
        gamepad: makeGamepad({ pressed: { [XR_BUTTON.trigger]: true } }),
        profiles: [profile, 'generic-trigger'],
      };
      expect(classifyInputSource(unrequestedQuestHand)).toBe('ignored');
    }

    const nonStandardPad: RouterInputSourceLike = {
      handedness: 'left',
      targetRayMode: 'tracked-pointer',
      gamepad: makeGamepad({ mapping: '' }),
      profiles: ['custom-pad'],
    };
    expect(classifyInputSource(nonStandardPad)).toBe('ignored');

    const handlessController: RouterInputSourceLike = {
      handedness: 'none',
      targetRayMode: 'tracked-pointer',
      gamepad: makeGamepad(),
      profiles: ['oculus-touch-v3'],
    };
    expect(classifyInputSource(handlessController)).toBe('ignored');

    const realController: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      gamepad: makeGamepad(),
      profiles: ['oculus-touch-v3', 'generic-trigger-squeeze-thumbstick'],
    };
    expect(classifyInputSource(realController)).toBe('controller');
  });

  it('reports modality accurately; untracked hands and transient-pointer never populate drive/tool (D5 populates pads only from tracked hand gestures)', () => {
    const router = new InputRouter();
    const space = {};
    const frame = makeFrame(new Map());

    const empty = router.sample([], frame, space, IDENTITY_MAT);
    expect(empty.modality).toBe('none');
    expect(empty.drive).toBeNull();
    expect(empty.tool).toBeNull();

    const questUnrequestedHands = router.sample(
      [
        {
          handedness: 'left',
          targetRayMode: 'tracked-pointer',
          gamepad: makeGamepad({ axes: [0, 0, 1, -1], pressed: { [XR_BUTTON.trigger]: true } }),
          profiles: ['oculus-hand', 'generic-hand'],
        },
      ],
      frame,
      space,
      IDENTITY_MAT,
    );
    expect(questUnrequestedHands.modality).toBe('none');
    expect(questUnrequestedHands.drive).toBeNull();
    expect(questUnrequestedHands.tool).toBeNull();
    expect(questUnrequestedHands.rays).toHaveLength(0);

    const trackedHand = router.sample(
      [{ handedness: 'right', targetRayMode: 'tracked-pointer', hand: {}, gamepad: makeGamepad() }],
      frame,
      space,
      IDENTITY_MAT,
    );
    expect(trackedHand.modality).toBe('hands');
    expect(trackedHand.drive).toBeNull();
    expect(trackedHand.tool).toBeNull();

    const transientRay = { tag: 'transient-ray' };
    const transient = router.sample(
      [{ handedness: 'none', targetRayMode: 'transient-pointer', targetRaySpace: transientRay, gamepad: makeGamepad() }],
      makeFrame(new Map([[transientRay, poseMatrix(0.1, 1.5, -0.2)]])),
      space,
      IDENTITY_MAT,
    );
    expect(transient.modality).toBe('gaze');
    expect(transient.rays).toHaveLength(1);
    expect(transient.drive).toBeNull();
    expect(transient.tool).toBeNull();
  });
});

describe('B2: InputRouter virtual pads, UI rays, trigger leadership, and edge cases', () => {
  it('lets either hand point at a card, promotes the last hand to pull its trigger to lead, and keeps floss aim on tool', () => {
    const router = new InputRouter();
    const space = {};
    const leftRaySpace = { tag: 'left-ray' };
    const rightRaySpace = { tag: 'right-ray' };
    const leftGripSpace = { tag: 'left-grip' };
    const rightGripSpace = { tag: 'right-grip' };

    const leftPad = makeGamepad({ axes: [0, 0, -0.5, 0.75], pressed: { [XR_BUTTON.squeeze]: true } });
    const rightPad = makeGamepad({ axes: [0, 0, 0.8, 0], pressed: { [XR_BUTTON.primary]: true } });

    const leftSrc: RouterInputSourceLike = {
      handedness: 'left',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: leftRaySpace,
      gripSpace: leftGripSpace,
      gamepad: leftPad,
      profiles: ['oculus-touch-v3'],
    };
    const rightSrc: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: rightRaySpace,
      gripSpace: rightGripSpace,
      gamepad: rightPad,
      profiles: ['oculus-touch-v3'],
    };

    const poses = new Map<unknown, Float32Array | null>([
      [leftRaySpace, poseMatrix(-0.2, 1.1, -0.3, -1)],
      [rightRaySpace, poseMatrix(0.25, 1.15, -0.35, -1)],
      [leftGripSpace, poseMatrix(-0.22, 1.05, -0.25, -1)],
      [rightGripSpace, poseMatrix(0.27, 1.1, -0.3, -1)],
    ]);
    const frame = makeFrame(poses);

    // Frame 1: neither trigger pulled -> right leads by default (rays[0].hand === 'right').
    const r1 = router.sample([leftSrc, rightSrc], frame, space, SCALED_RIG_MAT);
    expect(r1.modality).toBe('controllers');
    expect(r1.drive?.axes[2]).toBeCloseTo(-0.5);
    expect(r1.drive?.axes[3]).toBeCloseTo(0.75);
    expect(r1.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    expect(r1.tool?.axes[2]).toBeCloseTo(0.8);
    expect(r1.tool?.buttons[XR_BUTTON.primary].pressed).toBe(true);
    expect(r1.hapticDrive).toBe(leftPad);
    expect(r1.hapticTool).toBe(rightPad);
    expect(r1.grips.drive?.position.x).toBeCloseTo(97.8, 5);
    expect(r1.grips.drive?.position.y).toBeCloseTo(30.5, 5);
    expect(r1.grips.drive?.position.z).toBeCloseTo(197.5, 5);
    expect(r1.grips.tool?.position.x).toBeCloseTo(102.7, 5);
    expect(r1.grips.tool?.position.y).toBeCloseTo(31.0, 5);
    expect(r1.grips.tool?.position.z).toBeCloseTo(197.0, 5);

    expect(r1.rays).toHaveLength(2);
    expect(r1.rays[0].hand).toBe('right');
    expect(r1.rays[1].hand).toBe('left');
    expect(r1.rays[0].origin.x).toBeCloseTo(102.5, 5);
    expect(r1.rays[0].origin.y).toBeCloseTo(31.5, 5);
    expect(r1.rays[0].origin.z).toBeCloseTo(196.5, 5);
    expect(r1.rays[0].direction).toEqual({ x: 0, y: 0, z: -1 });
    expect(router.toolRay?.hand).toBe('right');

    // Frame 2: pull LEFT trigger -> left takes UI ray leadership (rays[0]), while toolRay stays on right!
    leftPad.buttons[XR_BUTTON.trigger] = { pressed: true, value: 1 };
    const r2 = router.sample([leftSrc, rightSrc], frame, space, SCALED_RIG_MAT);
    expect(router.leadingHand).toBe('left');
    expect(r2.rays[0].hand).toBe('left');
    expect(r2.rays[0].selecting).toBe(true);
    expect(r2.rays[1].hand).toBe('right');
    expect(router.toolRay?.hand).toBe('right');
    expect(router.toolRay?.origin.x).toBeCloseTo(102.5);

    // Frame 3: release LEFT trigger -> left stays leading until right pulls its trigger.
    leftPad.buttons[XR_BUTTON.trigger] = { pressed: false, value: 0 };
    const r3 = router.sample([leftSrc, rightSrc], frame, space, SCALED_RIG_MAT);
    expect(router.leadingHand).toBe('left');
    expect(r3.rays[0].hand).toBe('left');
    expect(r3.rays[0].selecting).toBe(false);

    // Frame 4: pull RIGHT trigger -> right takes UI ray leadership back.
    rightPad.buttons[XR_BUTTON.trigger] = { pressed: true, value: 1 };
    const r4 = router.sample([leftSrc, rightSrc], frame, space, SCALED_RIG_MAT);
    expect(router.leadingHand).toBe('right');
    expect(r4.rays[0].hand).toBe('right');
    expect(r4.rays[0].selecting).toBe(true);
  });

  it('handles missing poses this frame: keeps pad buttons/axes live while omitting unposed rays and grips', () => {
    const router = new InputRouter();
    const space = {};
    const leftRay = { tag: 'l-ray' };
    const rightRay = { tag: 'r-ray' };
    const leftGrip = { tag: 'l-grip' };
    const rightGrip = { tag: 'r-grip' };

    const leftSrc: RouterInputSourceLike = {
      handedness: 'left',
      targetRaySpace: leftRay,
      gripSpace: leftGrip,
      gamepad: makeGamepad({ axes: [0, 0, 0, -1] }),
      profiles: ['oculus-touch-v3'],
    };
    const rightSrc: RouterInputSourceLike = {
      handedness: 'right',
      targetRaySpace: rightRay,
      gripSpace: rightGrip,
      gamepad: makeGamepad({ pressed: { [XR_BUTTON.primary]: true } }),
      profiles: ['oculus-touch-v3'],
    };

    // Right ray & both grips missing pose this frame; only left ray has a pose.
    const poses = new Map<unknown, Float32Array | null>([
      [leftRay, poseMatrix(-0.1, 1.0, -0.2)],
      [rightRay, null],
      [leftGrip, null],
      [rightGrip, null],
    ]);
    const routed = router.sample([leftSrc, rightSrc], makeFrame(poses), space, IDENTITY_MAT);
    expect(routed.drive?.axes[3]).toBe(-1);
    expect(routed.tool?.buttons[XR_BUTTON.primary].pressed).toBe(true);
    expect(routed.grips.drive).toBeNull();
    expect(routed.grips.tool).toBeNull();
    expect(routed.rays).toHaveLength(1);
    expect(routed.rays[0].hand).toBe('left');
    expect(router.toolRay).toBeNull();
  });

  it('handles a source that changes handedness across frames without stale hand state or false trigger edge', () => {
    const router = new InputRouter();
    const space = {};
    const raySpace = { tag: 'mutable-ray' };
    const pad = makeGamepad({ pressed: { [XR_BUTTON.trigger]: true } });
    const mutableSource: {
      handedness: string;
      targetRaySpace: unknown;
      gamepad: ReturnType<typeof makeGamepad>;
      profiles: string[];
    } = {
      handedness: 'left',
      targetRaySpace: raySpace,
      gamepad: pad,
      profiles: ['oculus-touch-v3'],
    };
    const frame = makeFrame(new Map([[raySpace, poseMatrix(0, 1.2, -0.4)]]));

    // Frame 1 as left with trigger held -> left leads
    const r1 = router.sample([mutableSource], frame, space, IDENTITY_MAT);
    expect(r1.drive).not.toBeNull();
    expect(r1.tool).toBeNull();
    expect(r1.rays).toHaveLength(1);
    const id1 = r1.rays[0].id;
    expect(r1.rays[0].hand).toBe('left');
    expect(router.leadingHand).toBe('left');

    // Frame 2: same source object changes handedness to 'right' while trigger is STILL held ->
    // drive clears to null, tool activates, ray keeps stable id with hand='right', and no false rising edge fires.
    mutableSource.handedness = 'right';
    const r2 = router.sample([mutableSource], frame, space, IDENTITY_MAT);
    expect(r2.drive).toBeNull();
    expect(r2.tool).not.toBeNull();
    expect(r2.rays).toHaveLength(1);
    expect(r2.rays[0].id).toBe(id1);
    expect(r2.rays[0].hand).toBe('right');
    // Because trigger was already held across the hand change, risingEdge was suppressed (leadingHand stays 'left' until a real new pull).
    expect(router.leadingHand).toBe('left');
    expect(router.toolRay?.hand).toBe('right');
  });

  it('handles two sources for one hand by preferring the posed source and never emitting duplicate hand rays', () => {
    const router = new InputRouter();
    const space = {};
    const unposedRay = { tag: 'r-unposed' };
    const posedRay = { tag: 'r-posed' };
    const padA = makeGamepad({ pressed: { [XR_BUTTON.primary]: false } });
    const padB = makeGamepad({ pressed: { [XR_BUTTON.primary]: true } });

    const rightUnposed: RouterInputSourceLike = {
      handedness: 'right',
      targetRaySpace: unposedRay,
      gamepad: padA,
      profiles: ['oculus-touch-v3'],
    };
    const rightPosed: RouterInputSourceLike = {
      handedness: 'right',
      targetRaySpace: posedRay,
      gamepad: padB,
      profiles: ['oculus-touch-v3'],
    };

    const frame = makeFrame(
      new Map<unknown, Float32Array | null>([
        [unposedRay, null],
        [posedRay, poseMatrix(0.3, 1.1, -0.5)],
      ]),
    );

    const routed = router.sample([rightUnposed, rightPosed], frame, space, IDENTITY_MAT);
    expect(routed.rays).toHaveLength(1);
    expect(routed.rays.length).toBeLessThanOrEqual(MAX_UI_RAYS);
    expect(routed.rays[0].hand).toBe('right');
    expect(routed.tool?.buttons[XR_BUTTON.primary].pressed).toBe(true);
    expect(routed.hapticTool).toBe(padB);
  });

  it('reuses all output objects, virtual pads, arrays, rays, and grip poses across frames with zero new allocations', () => {
    const router = new InputRouter();
    const space = {};
    const lRay = { tag: 'lr' };
    const rRay = { tag: 'rr' };
    const lGrip = { tag: 'lg' };
    const rGrip = { tag: 'rg' };
    const lPad = makeGamepad();
    const rPad = makeGamepad();
    const lSrc: RouterInputSourceLike = {
      handedness: 'left',
      targetRaySpace: lRay,
      gripSpace: lGrip,
      gamepad: lPad,
      profiles: ['oculus-touch-v3'],
    };
    const rSrc: RouterInputSourceLike = {
      handedness: 'right',
      targetRaySpace: rRay,
      gripSpace: rGrip,
      gamepad: rPad,
      profiles: ['oculus-touch-v3'],
    };
    const poses = new Map<unknown, Float32Array | null>([
      [lRay, poseMatrix(-0.2, 1.1, -0.3)],
      [rRay, poseMatrix(0.2, 1.1, -0.3)],
      [lGrip, poseMatrix(-0.2, 1.0, -0.25)],
      [rGrip, poseMatrix(0.2, 1.0, -0.25)],
    ]);
    const frame = makeFrame(poses);

    const first = router.sample([lSrc, rSrc], frame, space, IDENTITY_MAT);
    const raysRef = first.rays;
    const driveRef = first.drive!;
    const driveAxesRef = driveRef.axes;
    const driveBtn0Ref = driveRef.buttons[0];
    const toolRef = first.tool!;
    const gripsRef = first.grips;
    const driveGripRef = first.grips.drive!;
    const toolGripRef = first.grips.tool!;
    const raySlot0Ref = first.rays[0];
    const raySlot0OriginRef = raySlot0Ref.origin;
    const raySlot0DirRef = raySlot0Ref.direction;
    const raySlot1Ref = first.rays[1];

    for (let i = 0; i < 60; i++) {
      lPad.axes[2] = Math.sin(i * 0.2);
      rPad.axes[2] = Math.cos(i * 0.2);
      lPad.buttons[XR_BUTTON.trigger] = { pressed: i % 4 === 1, value: i % 4 === 1 ? 1 : 0 };
      rPad.buttons[XR_BUTTON.trigger] = { pressed: i % 4 === 3, value: i % 4 === 3 ? 1 : 0 };
      const cur = router.sample([lSrc, rSrc], frame, space, IDENTITY_MAT);
      expect(cur).toBe(first);
      expect(cur.rays).toBe(raysRef);
      expect(cur.drive).toBe(driveRef);
      expect(cur.drive!.axes).toBe(driveAxesRef);
      expect(cur.drive!.buttons[0]).toBe(driveBtn0Ref);
      expect(cur.tool).toBe(toolRef);
      expect(cur.grips).toBe(gripsRef);
      expect(cur.grips.drive).toBe(driveGripRef);
      expect(cur.grips.tool).toBe(toolGripRef);
      expect(cur.rays[0]).toBe(raySlot0Ref);
      expect(cur.rays[0].origin).toBe(raySlot0OriginRef);
      expect(cur.rays[0].direction).toBe(raySlot0DirRef);
      expect(cur.rays[1]).toBe(raySlot1Ref);
    }
  });

  it('drives QuestInput press latching and holdUntilNeutral wait-for-rest cleanly via virtual drive/tool pads', () => {
    const router = new InputRouter();
    const qi = new QuestInput();
    qi.setView('cab');
    const space = {};
    const lPad = makeGamepad({ axes: [0, 0, 0, -1], pressed: { [XR_BUTTON.squeeze]: true } });
    const rPad = makeGamepad({ pressed: { [XR_BUTTON.trigger]: true, [XR_BUTTON.primary]: false } });
    const lSrc: RouterInputSourceLike = { handedness: 'left', gamepad: lPad, profiles: ['oculus-touch-v3'] };
    const rSrc: RouterInputSourceLike = { handedness: 'right', gamepad: rPad, profiles: ['oculus-touch-v3'] };
    const frame = makeFrame(new Map());

    // Gate until neutral while controls are held -> blocked until virtual pads return to rest.
    qi.holdUntilNeutral();
    let routed = router.sample([lSrc, rSrc], frame, space, IDENTITY_MAT);
    qi.sampleFrame({
      drive: routed.drive,
      tool: routed.tool,
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 16, y: 0, z: 16 },
      aim: null,
      cabHeading: 0,
      dt: 0.016,
    });
    expect(qi.scrubHeld).toBe(false);
    expect(qi.stickHeld).toEqual({ x: 0, y: 0 });
    expect(qi.speedTier).toBe('cruise');

    // Return sticks/buttons to rest -> clears neutral gate, then press A (floss) -> latches cleanly!
    lPad.axes[3] = 0;
    lPad.buttons[XR_BUTTON.squeeze] = { pressed: false, value: 0 };
    rPad.buttons[XR_BUTTON.trigger] = { pressed: false, value: 0 };
    routed = router.sample([lSrc, rSrc], frame, space, IDENTITY_MAT);
    qi.sampleFrame({
      drive: routed.drive,
      tool: routed.tool,
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 16, y: 0, z: 16 },
      aim: null,
      cabHeading: 0,
      dt: 0.016,
    });
    expect(qi.neutralWait).toEqual([]);

    rPad.buttons[XR_BUTTON.primary] = { pressed: true, value: 1 };
    routed = router.sample([lSrc, rSrc], frame, space, IDENTITY_MAT);
    qi.sampleFrame({
      drive: routed.drive,
      tool: routed.tool,
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 16, y: 0, z: 16 },
      aim: { x: 10, z: 12 },
      cabHeading: 0,
      dt: 0.016,
    });
    const cmd = qi.command();
    expect(cmd.fireFlossRequested).toBe(true);
    expect(cmd.aimWorldPos).toEqual({ x: 10, z: 12 });
  });

  it('matches aimOnBoard and headInCartridge and selects leading vs fallback card ray cleanly', () => {
    const router = new InputRouter();
    const space = {};
    const rRay = { tag: 'r-board' };
    const rSrc: RouterInputSourceLike = {
      handedness: 'right',
      targetRaySpace: rRay,
      gamepad: makeGamepad(),
      profiles: ['oculus-touch-v3'],
    };
    // Downward-tilted ray that hits planeY = 1.5 inside 64x32 board.
    const tilted = new Float32Array([
      1, 0, 0, 0,
      0, 0.8, -0.6, 0,
      0, 0.6, 0.8, 0,
      -8.5, 0.4, -16.0, 1,
    ]);
    router.sample([rSrc], makeFrame(new Map([[rRay, tilted]])), space, SCALED_RIG_MAT);
    const outAim = { x: 0, z: 0 };
    const gotAim = aimOnBoardFromRay(router.toolRay, 1.5, 64, 32, outAim);
    const refAim = aimOnBoard(SCALED_RIG_MAT, tilted, 1.5, { width: 64, depth: 32 });
    expect(gotAim).not.toBeNull();
    expect(gotAim!.x).toBeCloseTo(refAim!.x, 5);
    expect(gotAim!.z).toBeCloseTo(refAim!.z, 5);

    const outHead = { x: 0, y: 0, z: 0 };
    writeWorldOrigin(SCALED_RIG_MAT, tilted, outHead);
    const refHead = headInCartridge(SCALED_RIG_MAT, tilted);
    expect(outHead.x).toBeCloseTo(refHead.x, 5);
    expect(outHead.y).toBeCloseTo(refHead.y, 5);
    expect(outHead.z).toBeCloseTo(refHead.z, 5);

    // selectCardRay: leading ray wins when hitting or selecting; idle off-card lead yields to hitting sibling; off-card trigger pull never clicks sibling.
    const lead = { id: 1, hand: 'right' as const, origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: -1 }, selecting: false, justSelected: false };
    const other = { id: 2, hand: 'left' as const, origin: { x: 1, y: 0, z: 0 }, direction: { x: 0, y: 0, z: -1 }, selecting: false, justSelected: false };
    expect(selectCardRay([lead, other], true, (r) => r === other)).toBe(other);
    expect(selectCardRay([lead, other], true, () => true)).toBe(lead);
    lead.selecting = true;
    expect(selectCardRay([lead, other], true, (r) => r === other)).toBe(lead);
  });
});

describe('J1: Look and pinch (transient-pointer)', () => {
  const space = {};
  const tRay = { tag: 't-ray' };
  const tSrc: RouterInputSourceLike = {
    handedness: 'none',
    targetRayMode: 'transient-pointer',
    targetRaySpace: tRay,
    gamepad: makeGamepad(),
  };

  it('card pinch fires 1-frame release pulse with start ray and never steers even if card closes mid-pinch', () => {
    const router = new InputRouter();
    let cardOpen = true;
    let seenRay: { readonly origin: { x: number; y: number; z: number }; readonly direction: { x: number; y: number; z: number } } | null = null;
    const startPose = poseMatrix(0.2, 1.4, -0.3);
    router.pinch.onSelectStart(tSrc, startPose, SCALED_RIG_MAT, { x: 0, y: 0, z: 0 }, 1.0, (ray) => {
      seenRay = ray;
      return cardOpen ? 'card' : 'free';
    });
    expect(seenRay).not.toBeNull();
    // World-space origin must reflect SCALED_RIG_MAT (not raw ref space).
    const expectedOrigin = { x: 0, y: 0, z: 0 };
    writeWorldOrigin(SCALED_RIG_MAT, startPose, expectedOrigin);
    expect(seenRay!.origin.x).toBeCloseTo(expectedOrigin.x, 5);
    expect(seenRay!.origin.y).toBeCloseTo(expectedOrigin.y, 5);
    expect(seenRay!.origin.z).toBeCloseTo(expectedOrigin.z, 5);

    // Card closes mid-pinch and hand travels 10 cm: must still NOT steer or brush.
    cardOpen = false;
    router.pinch.frame({ x: 0.1, y: 0, z: 0.05 }, 1.1);
    const mid = router.sample([tSrc], makeFrame(new Map([[tRay, startPose]])), space, SCALED_RIG_MAT);
    expect(mid.drive).toBeNull();
    expect(mid.tool).toBeNull();
    expect(mid.handSelect).toBe(false);

    // Release after select: transient source is already gone, start ray still emitted for 1 frame!
    router.pinch.onSelect(tSrc);
    router.pinch.onSelectEnd(tSrc, 1.2);
    const rel = router.sample([], makeFrame(new Map()), space, SCALED_RIG_MAT);
    expect(rel.handSelect).toBe(true);
    expect(rel.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);
    expect(rel.rays).toHaveLength(1);
    expect(rel.rays[0].origin.x).toBeCloseTo(expectedOrigin.x, 5);

    // Following frame is completely clean (Rule 6: ray cleared after pulse consumed).
    const after = router.sample([], makeFrame(new Map()), space, SCALED_RIG_MAT);
    expect(after.handSelect).toBe(false);
    expect(after.tool).toBeNull();
    expect(after.rays).toHaveLength(0);
    expect(router.pinch.hasRay).toBe(false);
  });

  it('gap tap under 0.25s and under 3cm flosses on release; long hold or large move does not', () => {
    const router = new InputRouter();
    const startPose = poseMatrix(0, 1.5, 0);

    // Valid quick tap
    router.pinch.onSelectStart(tSrc, startPose, IDENTITY_MAT, { x: 0, y: 0, z: 0 }, 2.0, () => 'gap');
    router.pinch.frame({ x: 0.01, y: 0, z: 0 }, 2.1);
    router.pinch.onSelect(tSrc);
    router.pinch.onSelectEnd(tSrc, 2.18);
    const tap = router.sample([], makeFrame(new Map()), space, IDENTITY_MAT);
    expect(tap.tool?.buttons[XR_BUTTON.primary].pressed).toBe(true);

    // Too long (0.4 s)
    router.pinch.onSelectStart(tSrc, startPose, IDENTITY_MAT, { x: 0, y: 0, z: 0 }, 3.0, () => 'gap');
    router.pinch.onSelect(tSrc);
    router.pinch.onSelectEnd(tSrc, 3.4);
    const slow = router.sample([], makeFrame(new Map()), space, IDENTITY_MAT);
    expect(slow.tool).toBeNull();

    // Moved too far (4 cm)
    router.pinch.onSelectStart(tSrc, startPose, IDENTITY_MAT, { x: 0, y: 0, z: 0 }, 4.0, () => 'gap');
    router.pinch.frame({ x: 0.04, y: 0, z: 0 }, 4.05);
    router.pinch.onSelect(tSrc);
    router.pinch.onSelectEnd(tSrc, 4.1);
    const moved = router.sample([], makeFrame(new Map()), space, IDENTITY_MAT);
    expect(moved.tool).toBeNull();
  });

  it('free pinch brushes at once, steers once moved 3cm, and second pinch only brushes', () => {
    const router = new InputRouter();
    const tSrc2: RouterInputSourceLike = { handedness: 'none', targetRayMode: 'transient-pointer', targetRaySpace: tRay, gamepad: makeGamepad() };
    const startPose = poseMatrix(0, 1.5, 0);

    router.pinch.onSelectStart(tSrc, startPose, IDENTITY_MAT, { x: 0, y: 0, z: 0 }, 5.0, () => 'free');
    router.pinch.frame({ x: 0.01, y: 0, z: 0 }, 5.05);
    const brushOnly = router.sample([tSrc], makeFrame(new Map([[tRay, startPose]])), space, IDENTITY_MAT);
    expect(brushOnly.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);
    expect(brushOnly.drive?.axes[2] ?? 0).toBe(0);

    // Move >= 3 cm: starts steering
    router.pinch.frame({ x: 0.06, y: 0, z: -0.03 }, 5.1);
    const steer = router.sample([tSrc], makeFrame(new Map([[tRay, startPose]])), space, IDENTITY_MAT);
    expect(steer.drive?.axes[2]).toBeGreaterThan(0.5);
    expect(steer.drive?.axes[3]).toBeLessThan(-0.3);
    expect(steer.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);

    // Second hand pinch only brushes, never steals steering or cancels primary.
    router.pinch.onSelectStart(tSrc2, startPose, IDENTITY_MAT, { x: -0.5, y: 0, z: 0 }, 5.12, () => 'free');
    const both = router.sample([tSrc, tSrc2], makeFrame(new Map([[tRay, startPose]])), space, IDENTITY_MAT);
    expect(both.drive?.axes[2]).toBeGreaterThan(0.5);
    expect(both.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);

    // Ending primary leaves secondary brushing with zero steering.
    router.pinch.onSelect(tSrc);
    router.pinch.onSelectEnd(tSrc, 5.2);
    const onlySec = router.sample([tSrc2], makeFrame(new Map([[tRay, startPose]])), space, IDENTITY_MAT);
    expect(onlySec.drive?.axes[2] ?? 0).toBe(0);
    expect(onlySec.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);

    router.pinch.onSelectEnd(tSrc2, 5.3);
    const done = router.sample([], makeFrame(new Map()), space, IDENTITY_MAT);
    expect(done.tool).toBeNull();
    expect(done.drive).toBeNull();
  });

  it('cancelled pinch (selectend without select) fires no pulses and clears ray immediately', () => {
    const router = new InputRouter();
    router.pinch.onSelectStart(tSrc, poseMatrix(0.3, 1.2, -0.4), IDENTITY_MAT, { x: 0.3, y: 1.2, z: -0.4 }, 6.0, () => 'card');
    router.pinch.onSelectEnd(tSrc, 6.1); // no prior onSelect
    const after = router.sample([], makeFrame(new Map()), space, IDENTITY_MAT);
    expect(after.handSelect).toBe(false);
    expect(after.tool).toBeNull();
    expect(after.drive).toBeNull();
    expect(after.rays).toHaveLength(0);
    expect(router.pinch.hasRay).toBe(false);
    const p = router.pinch as unknown as { offsetX: number; offsetY: number; offsetZ: number; prevX: number; prevY: number; prevZ: number };
    expect([p.offsetX, p.offsetY, p.offsetZ, p.prevX, p.prevY, p.prevZ]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('Sprint 07: consumes masked card/gap gaze pulses on the first hand or controller frame and emits justSelected / triggerEdgeMissingRay', () => {
    const router = new InputRouter();
    const handSrc: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      hand: { get: () => ({}) },
      targetRaySpace: {},
      profiles: ['generic-hand'],
    };
    const ctrlRaySpace = { tag: 'ctrl-ray' };
    const ctrlSrc: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: ctrlRaySpace,
      gamepad: makeGamepad({ pressed: { [XR_BUTTON.trigger]: true } }),
      profiles: ['oculus-touch-v3'],
    };
    const handFrame = makeFrame(new Map());

    // 1. Confirmed card release masked by a tracked hand for 144 frames at 72 Hz -> consumed on frame 1, 0 retained rays.
    router.pinch.onSelectStart(tSrc, poseMatrix(0.2, 1.4, -0.3), IDENTITY_MAT, { x: 0.2, y: 1.4, z: -0.3 }, 10.0, () => 'card');
    router.pinch.onSelect(tSrc);
    router.pinch.onSelectEnd(tSrc, 10.15);
    expect(router.pinch.cardReleasePulse).toBe(true);
    for (let i = 0; i < 144; i++) {
      router.sample([handSrc], handFrame, space, IDENTITY_MAT);
    }
    expect(router.pinch.cardReleasePulse).toBe(false);
    expect(router.pinch.hasRay).toBe(false);
    const afterHand = router.sample([], handFrame, space, IDENTITY_MAT);
    expect(afterHand.cardReleasePulse).toBe(false);
    expect(afterHand.rays).toHaveLength(0);

    // 2. Confirmed gap release masked by a controller for 144 frames -> consumed on frame 1, 0 zips after removal.
    router.pinch.onSelectStart(tSrc, poseMatrix(0, 1.5, -0.2), IDENTITY_MAT, { x: 0, y: 1.5, z: -0.2 }, 12.0, () => 'gap');
    router.pinch.onSelect(tSrc);
    router.pinch.onSelectEnd(tSrc, 12.12);
    expect(router.pinch.flossPulse).toBe(true);
    const ctrlFrame = makeFrame(new Map([[ctrlRaySpace, poseMatrix(0.2, 1.1, -0.3)]]));
    const firstCtrl = router.sample([ctrlSrc], ctrlFrame, space, IDENTITY_MAT);
    expect(firstCtrl.rays[0].justSelected).toBe(true);
    for (let i = 1; i < 144; i++) {
      const heldSample = router.sample([ctrlSrc], ctrlFrame, space, IDENTITY_MAT);
      expect(heldSample.rays[0].justSelected).toBe(false);
    }
    expect(router.pinch.flossPulse).toBe(false);
    expect(router.pinch.hasRay).toBe(false);
    const afterCtrl = router.sample([], handFrame, space, IDENTITY_MAT);
    expect(afterCtrl.tool).toBeNull();
    expect(afterCtrl.rays).toHaveLength(0);

    // 3. Controller trigger rising edge with missing ray pose flags triggerEdgeMissingRay.
    const unposedCtrl: RouterInputSourceLike = {
      handedness: 'left',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: { tag: 'missing' },
      gamepad: makeGamepad({ pressed: { [XR_BUTTON.trigger]: true } }),
      profiles: ['oculus-touch-v3'],
    };
    const missingEdge = router.sample([unposedCtrl], handFrame, space, IDENTITY_MAT);
    expect(missingEdge.triggerEdgeMissingRay).toBe(true);
  });
});
