import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FlossStrand } from '../src/quest/cockpit/flossStrand';
import { COACH_VR_LINES, translateCoachLine } from '../src/quest/coach';
import { controlNames } from '../src/quest/input/controlLabels';
import { createOneHandedState, InputRouter, mapOneHanded, VirtualPad, type RouterInputSourceLike } from '../src/quest/input/router';
import { QuestInput, XR_BUTTON } from '../src/quest/input/QuestInput';
import { PlacedSoundPool } from '../src/quest/placedSound';
import { vrT } from '../src/quest/i18n/vrText';

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const poseAt = (x: number, y: number, z: number) =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const ZERO_VEC = { x: 0, y: 0, z: 0 };

describe('Astra Batch A regression tests', () => {
  it('#1: neutral gaze pad allows single-frame gap floss pulse and post-pause free-pinch scrub', () => {
    const router = new InputRouter();
    const qi = new QuestInput();
    const neutral = new VirtualPad();
    const tSrc: RouterInputSourceLike = { handedness: 'none', targetRayMode: 'transient-pointer', targetRaySpace: {} };
    const frame = { getPose: () => null, getJointPoses: undefined } as unknown as Parameters<InputRouter['sample']>[1];
    const space = {};

    // Two empty frames with neutral rest pad establish prevRight.
    for (let i = 0; i < 2; i++) {
      const r = router.sample([], frame, space, IDENTITY);
      qi.sampleFrame({ drive: r.drive ?? neutral, tool: r.tool ?? neutral, keys: null, head: null, boardCentre: ZERO_VEC, aim: null, flossAim: null, flossDest: null, cabHeading: 0, dt: 1 / 72 });
    }
    router.pinch.onSelectStart(tSrc, poseAt(0, 1.5, 0), IDENTITY, { x: 0, y: 0, z: 0 }, 1.0, () => 'gap');
    router.pinch.onSelect(tSrc);
    router.pinch.onSelectEnd(tSrc, 1.18);
    const pulse = router.sample([], frame, space, IDENTITY);
    expect(pulse.tool?.buttons[XR_BUTTON.primary].pressed).toBe(true);
    qi.sampleFrame({ drive: pulse.drive ?? neutral, tool: pulse.tool ?? neutral, keys: null, head: null, boardCentre: ZERO_VEC, aim: null, flossAim: null, flossDest: null, cabHeading: 0, dt: 1 / 72 });
    expect(qi.command(1 / 60).fireFlossRequested).toBe(true);

    // After pause / holdUntilNeutral, an empty gaze frame satisfies neutral release so free pinch scrubs.
    qi.holdUntilNeutral();
    qi.sampleFrame({ drive: neutral, tool: neutral, keys: null, head: null, boardCentre: ZERO_VEC, aim: null, flossAim: null, flossDest: null, cabHeading: 0, dt: 1 / 72 });
    router.pinch.onSelectStart(tSrc, poseAt(0, 1.5, 0), IDENTITY, { x: 0, y: 0, z: 0 }, 2.0, () => 'free');
    router.pinch.frame({ x: 0, y: 0, z: 0 }, 2.05);
    const held = router.sample([tSrc], frame, space, IDENTITY);
    qi.sampleFrame({ drive: held.drive ?? neutral, tool: held.tool ?? neutral, keys: null, head: null, boardCentre: ZERO_VEC, aim: null, flossAim: null, flossDest: null, cabHeading: 0, dt: 1 / 72 });
    expect(qi.scrubHeld).toBe(true);
  });

  it('#3: FlossStrand.hide zeroes vectors & transforms; InputRouter.clear zeroes pooled rays & grips', () => {
    const strand = new FlossStrand();
    strand.show({ x: 1.2, y: 2.3, z: -3.4 }, { x: 1.5, y: 2.4, z: -3.1 }, 0.8);
    strand.hide();
    const s = strand as unknown as {
      ptA: { x: number; y: number; z: number };
      ptB: { x: number; y: number; z: number };
      halfA: { position: { x: number; y: number; z: number } };
      halfB: { position: { x: number; y: number; z: number } };
    };
    expect([s.ptA.x, s.ptA.y, s.ptA.z, s.ptB.x, s.ptB.y, s.ptB.z]).toEqual([0, 0, 0, 0, 0, 0]);
    expect([s.halfA.position.x, s.halfA.position.y, s.halfA.position.z]).toEqual([0, 0, 0]);
    expect([s.halfB.position.x, s.halfB.position.y, s.halfB.position.z]).toEqual([0, 0, 0]);

    const router = new InputRouter();
    const raySpace = {};
    const gripSpace = {};
    const src: RouterInputSourceLike = {
      handedness: 'right',
      targetRayMode: 'tracked-pointer',
      targetRaySpace: raySpace,
      gripSpace,
      gamepad: { mapping: 'xr-standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })) },
    };
    const frame = {
      getPose: (sp: unknown) => ({ transform: { matrix: sp === raySpace ? poseAt(0.4, 1.3, -0.5) : poseAt(0.5, 1.1, -0.4) } }),
    } as unknown as Parameters<InputRouter['sample']>[1];
    router.sample([src], frame, {}, IDENTITY);
    router.clear();
    const rInt = router as unknown as {
      rayPool: Array<{ origin: { x: number; y: number; z: number } }>;
      toolGrip: { position: { x: number; y: number; z: number }; refMatrix: Float32Array };
    };
    expect(rInt.rayPool[0].origin).toEqual({ x: 0, y: 0, z: 0 });
    expect(rInt.toolGrip.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(rInt.toolGrip.refMatrix.every((v) => v === 0)).toBe(true);
  });

  it('#4: PlacedSoundPool.releaseAll clears AudioListener & PinchGesture expires ray after 1 s', () => {
    const setPos = vi.fn();
    const setOri = vi.fn();
    const fakeCtx = {
      currentTime: 1,
      listener: { setPosition: setPos, setOrientation: setOri },
      createPanner: () => ({ positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }),
      createGain: () => ({ gain: { value: 1, setValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }),
    };
    const pool = new PlacedSoundPool({ getAudioContext: () => fakeCtx as unknown as AudioContext, getSfxBus: () => null, playAt: () => false });
    pool.setListener({ x: 3, y: 4, z: 5 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(setPos).toHaveBeenLastCalledWith(3, 4, 5);
    pool.releaseAll();
    expect(setPos).toHaveBeenLastCalledWith(0, 0, 0);
    expect(setOri).toHaveBeenLastCalledWith(0, 0, -1, 0, 1, 0);

    const router = new InputRouter();
    const tSrc: RouterInputSourceLike = { handedness: 'none', targetRayMode: 'transient-pointer', targetRaySpace: {} };
    router.pinch.onSelectStart(tSrc, poseAt(0.2, 1.4, -0.3), IDENTITY, { x: 0.2, y: 1.4, z: -0.3 }, 10.0, () => 'free');
    expect(router.pinch.hasRay).toBe(true);
    router.pinch.frame({ x: 0.25, y: 1.4, z: -0.3 }, 11.2);
    expect(router.pinch.hasRay).toBe(false);
    expect(router.pinch.activeRayOrigin).toEqual({ x: 0, y: 0, z: 0 });
    expect(router.pinch.brush).toBe(true);
  });

  it('#10: mapOneHanded forwards physical grip to tool.squeeze without triggering drive.squeeze', () => {
    const drive = new VirtualPad();
    const tool = new VirtualPad();
    const st = createOneHandedState();
    const pad = {
      axes: [0, 0, 0, 0],
      buttons: [
        { pressed: false, value: 0 },
        { pressed: true, value: 1 }, // squeeze / grip
        { pressed: false, value: 0 },
        { pressed: false, value: 0 },
        { pressed: false, value: 0 },
        { pressed: false, value: 0 },
      ],
    };
    mapOneHanded(pad, st, 1 / 72, true, drive, tool);
    expect(tool.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    expect(drive.buttons[XR_BUTTON.squeeze].pressed).toBe(false);
  });

  it('#33: controlNames returns gaze preset and gaze coach lines never ask for buttons or dwell', () => {
    const gRight = controlNames({ hand: 'right', oneHanded: false, soloHand: null, inputKind: 'gaze' });
    const gLeft = controlNames({ hand: 'left', oneHanded: false, soloHand: null, inputKind: 'gaze' });
    expect(gRight.inputKind).toBe('gaze');
    expect(gLeft.inputKind).toBe('gaze');
    for (const [step, line] of Object.entries(COACH_VR_LINES.gaze)) {
      expect(line.toLowerCase(), `gaze ${step} must not promise dwell`).not.toContain('dwell');
      expect(line, `gaze ${step} must not contain controller slot`).not.toContain('{0}');
      expect(translateCoachLine(step as keyof typeof COACH_VR_LINES.gaze, 'gaze', gRight, vrT).length).toBeGreaterThan(0);
    }
  });

  it('#36: main.ts binds XRSession listeners with AbortController signal and aborts on end', () => {
    const src = readFileSync(join(process.cwd(), 'src/quest/main.ts'), 'utf8');
    expect(src).toContain('const events = new AbortController();');
    expect(src).toContain('events.abort();');
    expect(src).toContain("started.addEventListener('selectstart', onXrSelectStart, eventOptions);");
    expect(src).toContain("started.addEventListener('selectend', onXrSelectEnd, eventOptions);");
  });
});
