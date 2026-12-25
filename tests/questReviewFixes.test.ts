import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cityChoices } from '../src/quest/cities';
import { formatVrNumber, vrTranslator } from '../src/quest/i18n/vrText';
import { createFlossPullResult, FlossPull, type GestureHand } from '../src/quest/input/gestures';
import { HAND_JOINT_NAMES } from '../src/quest/input/hands';
import { QuestInput, XR_BUTTON } from '../src/quest/input/QuestInput';
import {
  createOneHandedState,
  InputRouter,
  mapOneHanded,
  VirtualPad,
  type RouterFrameLike,
  type RouterInputSourceLike,
} from '../src/quest/input/router';
import { drawVictoryCard } from '../src/quest/panel/cards/victoryCard';
import { buildVictoryViewModel } from '../src/quest/panel/victoryModel';
import type { QuestMissionReport } from '../src/quest/run';
import { GERM_LIGHT_CAP, QuestEntityModels, type VrEntityModelSet } from '../src/quest/stage/germLook';
import type { PropMesh } from '../src/quest/stage/propAssets';
import { TUNING } from '../src/quest/tuning';

// The fixes from the review of the VR edition before its store build. Each case fails on the code as
// it stood before the fix it names.

const ROOT = join(__dirname, '..');
const MAIN = readFileSync(join(ROOT, 'src/quest/main.ts'), 'utf8');

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const poseAt = (x: number, y: number, z: number) =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const NO_POSES = { getPose: () => null } as unknown as RouterFrameLike;

function makeGamepad() {
  return {
    mapping: 'xr-standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })),
  };
}

function press(pad: ReturnType<typeof makeGamepad>, button: number, down: boolean): void {
  pad.buttons[button] = { pressed: down, value: down ? 1 : 0 };
}

function makeController(handedness: 'left' | 'right', gamepad = makeGamepad()): RouterInputSourceLike {
  return {
    handedness,
    targetRayMode: 'tracked-pointer',
    targetRaySpace: { tag: `${handedness}-ray` },
    gripSpace: { tag: `${handedness}-grip` },
    gamepad,
    profiles: ['oculus-touch-v3'],
  };
}

function makeHand(handedness: 'left' | 'right'): RouterInputSourceLike {
  return {
    handedness,
    targetRayMode: 'tracked-pointer',
    targetRaySpace: { tag: `${handedness}-hand-ray` },
    hand: new Map(HAND_JOINT_NAMES.map((name, idx) => [name, { idx }])),
    profiles: ['generic-hand'],
  };
}

describe('review fix 1: a look-and-pinch pulse does not outlive a frame with a hand or a controller', () => {
  const transient: RouterInputSourceLike = { handedness: 'none', targetRayMode: 'transient-pointer', targetRaySpace: {} };

  for (const [name, other] of [
    ['a tracked hand', makeHand('left')],
    ['a controller', makeController('right')],
  ] as const) {
    for (const kind of ['card', 'gap'] as const) {
      it(`drops a ${kind} pinch's release pulse on a frame that lists ${name}, and lets go of its gaze ray`, () => {
        const router = new InputRouter();
        // A confirmed pinch, begun on a card or on a floss gap, and released.
        router.pinch.onSelectStart(transient, poseAt(0, 1.5, 0), IDENTITY, { x: 0, y: 1.2, z: -0.3 }, 1.0, () => kind);
        router.pinch.onSelect(transient);
        router.pinch.onSelectEnd(transient, 1.15);
        expect(kind === 'card' ? router.pinch.cardReleasePulse : router.pinch.flossPulse).toBe(true);
        expect(router.pinch.hasRay).toBe(true);

        // The frame that follows lists a hand or a controller, so it is not a look-and-pinch frame.
        const mixed = router.sample([transient, other], NO_POSES, {}, IDENTITY);
        expect(mixed.modality).toBe(name === 'a controller' ? 'controllers' : 'hands');
        expect(mixed.cardReleasePulse).toBe(false);
        expect(router.pinch.cardReleasePulse).toBe(false);
        expect(router.pinch.flossPulse).toBe(false);
        // Rule 6: the gaze ray kept for the pulse goes with it.
        expect(router.pinch.hasRay).toBe(false);
        expect(router.pinch.activeRayOrigin).toEqual({ x: 0, y: 0, z: 0 });

        // The hand or controller drops out later: the old pinch does not press anything now.
        const later = router.sample([], NO_POSES, {}, IDENTITY);
        expect(later.modality).toBe('none');
        expect(later.cardReleasePulse).toBe(false);
        expect(later.handSelect).toBe(false);
        expect(later.tool).toBeNull();
        expect(later.drive).toBeNull();
      });
    }
  }

  it('still fires the pulse once on a look-and-pinch frame', () => {
    const router = new InputRouter();
    router.pinch.onSelectStart(transient, poseAt(0, 1.5, 0), IDENTITY, { x: 0, y: 1.2, z: -0.3 }, 1.0, () => 'gap');
    router.pinch.onSelect(transient);
    router.pinch.onSelectEnd(transient, 1.15);
    const fired = router.sample([], NO_POSES, {}, IDENTITY);
    expect(fired.modality).toBe('gaze');
    expect(fired.tool?.buttons[XR_BUTTON.primary].pressed).toBe(true);
    expect(router.sample([], NO_POSES, {}, IDENTITY).tool).toBeNull();
  });
});

describe('review fix 2: one-handed, pulling the floss leaves the Full speed latch alone', () => {
  const AIM = { x: 31, z: 10.5 };
  const DEST = { x: 33.8, z: 10.5 };

  function oneHandedRig() {
    const router = new InputRouter();
    router.setPrefs({ hand: 'right', oneHanded: true });
    const qi = new QuestInput();
    qi.setView('cab');
    // main.ts applyComfortPrefs: one-handed play always reads Full as held (the router holds the latch).
    qi.setFullSpeedMode('hold');
    const pad = makeGamepad();
    const src = makeController('right', pad);
    const frame = (suppressFullSpeed: boolean) => {
      router.beginFrame(1 / 72, true);
      const r = router.sample([src], NO_POSES, {}, IDENTITY);
      qi.sampleFrame({
        drive: r.drive,
        tool: r.tool,
        keys: null,
        head: { x: 0, y: 1.2, z: 0 },
        boardCentre: { x: 0, y: 0, z: 0 },
        aim: AIM,
        flossAim: AIM,
        flossDest: DEST,
        cabHeading: 0,
        dt: 1 / 72,
        suppressFullSpeed,
      });
      return r;
    };
    // Rest, then one stick click: Full latches on.
    frame(false);
    press(pad, XR_BUTTON.thumbstick, true);
    frame(false);
    press(pad, XR_BUTTON.thumbstick, false);
    const latched = frame(false);
    expect(latched.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    expect(qi.speedTier).toBe('full');
    return { qi, pad, frame };
  }

  it('keeps Full through the pull and after it, when the pull is begun the one-handed way', () => {
    const { qi, pad, frame } = oneHandedRig();
    // The grip closes (the tool pad's squeeze, never the drive pad's) and the pull begins.
    press(pad, XR_BUTTON.squeeze, true);
    const gripped = frame(false);
    expect(gripped.tool?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    expect(gripped.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    qi.beginFlossGesture(AIM, DEST, false);
    frame(false);
    expect(qi.speedTier).toBe('full');
    qi.fireFlossGesture();
    const cmd = qi.command(1 / 60);
    expect(cmd.fireFlossRequested).toBe(true);
    expect(cmd.aimWorldPos).toEqual(AIM);
    expect(qi.firedFlossDest).toEqual(DEST);
    // The grip opens: Full is still on, as its latch is.
    press(pad, XR_BUTTON.squeeze, false);
    const after = frame(false);
    expect(after.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    expect(qi.speedTier).toBe('full');
  });

  it('would lose Full for good if the pull were begun the two-handed way (why main.ts must not)', () => {
    const { qi, pad, frame } = oneHandedRig();
    press(pad, XR_BUTTON.squeeze, true);
    frame(true);
    qi.beginFlossGesture(AIM, DEST);
    frame(true);
    qi.fireFlossGesture();
    press(pad, XR_BUTTON.squeeze, false);
    frame(false);
    // The latch is on and nothing is held, yet Full is off: the block waits for a squeeze release that a latch never gives.
    const stuck = frame(false);
    expect(stuck.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    expect(qi.speedTier).not.toBe('full');
  });

  it('main.ts begins the pull without the Full block, and does not hold Full off, in one-handed play', () => {
    expect(MAIN).toContain('input.beginFlossGesture(flossAim, flossDest, !comfortPrefs.oneHanded);');
    expect(MAIN).toContain('inputSampleScratch.suppressFullSpeed = gestures.floss.holdsFullSpeedOff && !comfortPrefs.oneHanded;');
    // The same preference picks the one-hand pull and the held reading of Full.
    expect(MAIN).toContain('comfortPrefs.oneHanded ? absentGestureHand : driveGestureHand,');
    expect(MAIN).toContain("input.setFullSpeedMode(comfortPrefs.oneHanded ? 'hold' : comfortPrefs.fullSpeed);");
  });

  it('still blocks Full until the squeeze is let go when no third argument is given (two-handed play)', () => {
    const qi = new QuestInput();
    qi.setView('cab');
    qi.setFullSpeedMode('hold');
    const squeezed = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 6 }, (_, i) => ({ pressed: i === XR_BUTTON.squeeze, value: i === XR_BUTTON.squeeze ? 1 : 0 })) };
    const base = { drive: squeezed, tool: null, keys: null, head: null, boardCentre: { x: 0, y: 0, z: 0 }, aim: AIM, cabHeading: 0, dt: 1 / 72 };
    qi.sampleFrame(base);
    expect(qi.speedTier).toBe('full');
    qi.beginFlossGesture(AIM, DEST);
    qi.sampleFrame(base);
    expect(qi.speedTier).not.toBe('full');
  });
});

describe('review fix 3: one-handed, a B/Y press begun in city play is not passed on when city play ends under it', () => {
  it('a plain press (a Surge tap under way) stays quiet through the flight or card and back', () => {
    const state = createOneHandedState();
    const drive = new VirtualPad();
    const tool = new VirtualPad();
    const pad = makeGamepad();
    mapOneHanded(pad, state, 0.016, true, drive, tool);

    press(pad, XR_BUTTON.secondary, true);
    mapOneHanded(pad, state, 0.1, true, drive, tool);
    expect(state.secondaryMode).toBe('plain');
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);

    // City play ends with the button still down (a flight begins, or a card opens): no "Hold B to skip", no Back.
    for (let i = 0; i < 3; i++) {
      const pause = mapOneHanded(pad, state, 0.4, false, drive, tool);
      expect(pause).toBe(false);
      expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);
      expect(drive.buttons[XR_BUTTON.secondary].pressed).toBe(false);
      expect(state.secondaryMode).toBe('suppressed');
    }

    // Back in city play, still down, then let go: no Pause and no Surge from the old press.
    expect(mapOneHanded(pad, state, 0.8, true, drive, tool)).toBe(false);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);
    press(pad, XR_BUTTON.secondary, false);
    expect(mapOneHanded(pad, state, 0.016, true, drive, tool)).toBe(false);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);
    expect(state.secondaryMode).toBe('idle');
  });

  it('the Map chord (grip + B/Y) does not turn into a held B/Y on the screen it opens', () => {
    const state = createOneHandedState();
    const drive = new VirtualPad();
    const tool = new VirtualPad();
    const pad = makeGamepad();
    mapOneHanded(pad, state, 0.016, true, drive, tool);

    press(pad, XR_BUTTON.squeeze, true);
    press(pad, XR_BUTTON.secondary, true);
    mapOneHanded(pad, state, 0.016, true, drive, tool);
    expect(state.secondaryMode).toBe('chord');
    expect(drive.buttons[XR_BUTTON.secondary].pressed).toBe(true);

    mapOneHanded(pad, state, 0.016, false, drive, tool);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);
    expect(drive.buttons[XR_BUTTON.secondary].pressed).toBe(false);
  });

  it('a press made after city play ended still goes straight through, once the old one is let go', () => {
    const state = createOneHandedState();
    const drive = new VirtualPad();
    const tool = new VirtualPad();
    const pad = makeGamepad();
    mapOneHanded(pad, state, 0.016, true, drive, tool);
    press(pad, XR_BUTTON.secondary, true);
    mapOneHanded(pad, state, 0.1, true, drive, tool);
    mapOneHanded(pad, state, 0.1, false, drive, tool);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);

    press(pad, XR_BUTTON.secondary, false);
    mapOneHanded(pad, state, 0.016, false, drive, tool);
    press(pad, XR_BUTTON.secondary, true);
    mapOneHanded(pad, state, 0.4, false, drive, tool);
    expect(state.secondaryMode).toBe('passthrough');
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(true);
    mapOneHanded(pad, state, 0.4, false, drive, tool);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(true);
  });
});

function handAt(x: number, y: number, z: number, closed: boolean, present = true): GestureHand {
  return { present, closed, x, y, z, tiltDeg: 0 };
}

describe('review fix 5: a hand that was closed before the other hand dropped out is not a fresh close', () => {
  const absent = handAt(0, 0, 0, false, false);

  for (const closedSide of ['tool', 'drive'] as const) {
    it(`no pull begins when the ${closedSide} hand is already closed and the other hand stops being tracked`, () => {
      const pull = new FlossPull();
      const out = createFlossPullResult();
      const closed = handAt(0.1, -0.2, -0.5, true);
      const open = handAt(-0.25, -0.2, -0.5, false);
      // Both hands tracked: one is closed (round the lever, say), the other open, so no two-hand pull.
      for (let i = 0; i < 3; i++) {
        pull.step(1 / 72, i / 72, closedSide === 'drive' ? closed : open, closedSide === 'tool' ? closed : open, true, 'none', out);
        expect(out.event).toBe('none');
      }
      // The open hand drops out of tracking. The closed one has not moved a finger.
      pull.step(1 / 72, 0.05, closedSide === 'drive' ? closed : absent, closedSide === 'tool' ? closed : absent, true, 'none', out);
      expect(out.event).toBe('none');
      expect(pull.isPulling).toBe(false);
      expect(pull.holdsFullSpeedOff).toBe(false);
      pull.step(1 / 72, 0.07, closedSide === 'drive' ? closed : absent, closedSide === 'tool' ? closed : absent, true, 'none', out);
      expect(out.event).toBe('none');

      // It opens and closes again: that is a fresh close, and the pull begins.
      const reopened = handAt(0.1, -0.2, -0.5, false);
      pull.step(1 / 72, 0.1, closedSide === 'drive' ? reopened : absent, closedSide === 'tool' ? reopened : absent, true, 'none', out);
      expect(out.event).toBe('none');
      pull.step(1 / 72, 0.15, closedSide === 'drive' ? closed : absent, closedSide === 'tool' ? closed : absent, true, 'none', out);
      expect(out.event).toBe('began');
    });
  }

  it('a hand that closes after the other dropped out still begins a pull', () => {
    const pull = new FlossPull();
    const out = createFlossPullResult();
    pull.step(1 / 72, 0, handAt(-0.25, -0.2, -0.5, false), handAt(0.1, -0.2, -0.5, false), true, 'none', out);
    pull.step(1 / 72, 0.02, absent, handAt(0.1, -0.2, -0.5, false), true, 'none', out);
    expect(out.event).toBe('none');
    pull.step(1 / 72, 0.05, absent, handAt(0.1, -0.2, -0.5, true), true, 'none', out);
    expect(out.event).toBe('began');
  });
});

function stubPropMesh(): PropMesh {
  return {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    colors: new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    mask: null,
    indices: new Uint16Array([0, 1, 2]),
    vertexCount: 3,
    indexCount: 3,
    min: [0, 0, 0],
    max: [1, 1, 0],
    materialCount: 1,
  };
}

function stubModelSet(): VrEntityModelSet {
  const m = stubPropMesh();
  const dummyTex = () => new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  return {
    germNear: { mesh: m, color: dummyTex(), normal: dummyTex() },
    germLight: { mesh: m, color: dummyTex(), normal: dummyTex() },
    sugarLight: { mesh: m, color: dummyTex(), normal: dummyTex() },
    colonyLight: { mesh: m, color: dummyTex(), normal: dummyTex() },
  };
}

describe('review fix 6: a germ keeps its own full or light model when the germ list closes up', () => {
  // The eye stands at the origin and a germ `d` units east is `d` metres away. Inside 5 m a germ takes
  // the full model; one that has it keeps it out to 6 m (TUNING.germDetailInM / germDetailOutM).
  const germ = (id: number, d: number) => ({ id, pos: { x: d, z: 0 }, vel: { x: 0, z: 0 }, stunRemaining: 0 });
  type Germ = ReturnType<typeof germ>;

  function rig() {
    const em = new QuestEntityModels(stubModelSet(), 0xffd2a0, 0xd8b4fe);
    const fx = { mutansInst: { visible: true }, mutansAuraInst: { visible: true }, sucroseInst: { visible: true }, siteInst: { visible: true }, spawnBurst: vi.fn() };
    const session = { mutans: [] as Germ[], sucroseCrystals: [], sites: [] };
    let nowSec = 1;
    const draw = () => {
      nowSec += 1 / 72;
      em.update({
        session: session as never,
        eye: { x: 0, z: 0 },
        metresPerUnit: 1,
        nowSec,
        dt: 1 / 72,
        inCab: true,
        reducedMotion: false,
        terrainY: () => 0,
        entities: fx as never,
      });
      return { near: em.germNearMesh.count, light: em.germLightMesh.count };
    };
    const kept = em as unknown as { trackIds: Int32Array; prevNear: Uint8Array; tracks: { rollRad: number; yawRad: number }[] };
    return { session, draw, kept };
  }

  it('a light germ in the 5 to 6 m band stays light when a full germ listed before it is removed', () => {
    const { session, draw } = rig();
    const a = germ(1, 3);
    const b = germ(2, 5.5);
    session.mutans.push(a, b);
    expect(draw()).toEqual({ near: 1, light: 1 });
    expect(draw()).toEqual({ near: 1, light: 1 });
    // The sim removes the first germ; the second moves up into its place in the list.
    session.mutans.splice(0, 1);
    expect(draw()).toEqual({ near: 0, light: 1 });
    expect(draw()).toEqual({ near: 0, light: 1 });
  });

  it('a full germ in the band stays full when a light germ listed before it is removed', () => {
    const { session, draw } = rig();
    const a = germ(1, 8);
    const b = germ(2, 4);
    session.mutans.push(a, b);
    expect(draw()).toEqual({ near: 1, light: 1 });
    b.pos.x = 5.5;
    expect(draw()).toEqual({ near: 1, light: 1 });
    session.mutans.splice(0, 1);
    expect(draw()).toEqual({ near: 1, light: 0 });
    expect(draw()).toEqual({ near: 1, light: 0 });
  });

  it('each germ carries its own flag when several close up at once, and a new germ starts light', () => {
    const { session, draw, kept } = rig();
    // Listed: far light, full (4 m), light in the band, full in the band (was at 4.5 m).
    const far = germ(1, 9);
    const full = germ(2, 4);
    const bandLight = germ(3, 5.6);
    const bandFull = germ(4, 4.5);
    session.mutans.push(far, full, bandLight, bandFull);
    expect(draw()).toEqual({ near: 2, light: 2 });
    bandFull.pos.x = 5.8;
    expect(draw()).toEqual({ near: 2, light: 2 });
    // The first two go in one step: the band germs move from places 2 and 3 to 0 and 1.
    session.mutans.splice(0, 2);
    expect(draw()).toEqual({ near: 1, light: 1 });
    expect(Array.from(kept.prevNear.subarray(0, 2))).toEqual([0, 1]);
    expect(Array.from(kept.trackIds.subarray(0, 2))).toEqual([3, 4]);
    // Nothing is kept for the places past the last germ.
    for (let i = 2; i < GERM_LIGHT_CAP; i++) {
      expect(kept.trackIds[i]).toBe(-1);
      expect(kept.prevNear[i]).toBe(0);
    }

    // A new germ arrives in the band at a place a full germ once held: it starts light.
    session.mutans.splice(1, 1);
    expect(draw()).toEqual({ near: 0, light: 1 });
    session.mutans.push(germ(5, 5.5));
    expect(draw()).toEqual({ near: 0, light: 2 });
  });

  it('a germ rolls and turns on where it was when one listed before it is popped', () => {
    const { session, draw, kept } = rig();
    const speed = 2.8;
    const ways = [0.3, 1.9, -2.2, 2.9];
    ways.forEach((a, k) => session.mutans.push({ ...germ(k + 1, 7 + k), vel: { x: Math.cos(a) * speed, z: Math.sin(a) * speed } }));
    const poses = () => new Map(session.mutans.map((g, i) => [g.id, { roll: kept.tracks[i].rollRad, yaw: kept.tracks[i].yawRad }]));
    const step = () => {
      for (const g of session.mutans) {
        g.pos.x += g.vel.x / 72;
        g.pos.z += g.vel.z / 72;
      }
      draw();
      return poses();
    };
    let last = step();
    const nextFrame = () => {
      const now = step();
      for (const [id, p] of now) {
        const was = last.get(id)!;
        const turn = Math.abs(Math.atan2(Math.sin(p.yaw - was.yaw), Math.cos(p.yaw - was.yaw)));
        expect(turn, `germ ${id} turns`).toBeLessThanOrEqual(((TUNING.germHeadingRateDegS.value * Math.PI) / 180) / 72 + 1e-6);
        expect(Math.abs(p.roll - was.roll), `germ ${id} rolls`).toBeLessThan(0.12);
      }
      last = now;
    };
    for (let i = 0; i < 40; i++) nextFrame();
    expect(Math.abs(last.get(3)!.roll)).toBeGreaterThan(1);
    // Still turning after a bounce when the first one goes.
    session.mutans[2].vel.x *= -1;
    nextFrame();
    session.mutans.splice(0, 1);
    for (let i = 0; i < 5; i++) nextFrame();
    // Two at once, and one that stays.
    session.mutans.splice(0, 2);
    nextFrame();
    expect(session.mutans.map((g) => g.id)).toEqual([4]);
  });
});

/** The text of main.ts from `from` up to the next `to`. */
function block(from: string, to: string): string {
  const start = MAIN.indexOf(from);
  expect(start).toBeGreaterThan(-1);
  const end = MAIN.indexOf(to, start);
  expect(end).toBeGreaterThan(start);
  return MAIN.slice(start, end);
}

describe('review fixes 8, 9 and 11: the launch page (main.ts is checked as text, as it only runs in a browser)', () => {

  it('8: erasing the save clears a remembered Acid Rush write failure and shows the notice again', () => {
    // questStartup.test.ts drives both reset paths through the actual DOM listeners and
    // verifies durable storage, remount, notice and success ordering. Only the scene wiring lives here.
    const remote = block('function checkForRemoteErase(): void {', '\n}');
    expect(remote).toContain('remountAfterErase();');
    const remount = block('  remount: () => {', '\n});');
    const mounted = remount.indexOf('mountChoice(current);');
    for (const reset of ['enteredVrOnce = false;', 'intentionallyStartedCity = false;', 'rushSaveWriteFailed = false;']) {
      expect(remount.indexOf(reset)).toBeGreaterThan(-1);
      expect(remount.indexOf(reset)).toBeLessThan(mounted);
    }
    expect(MAIN).toContain('return questSaveNotice(saves, saveWriteFailed || rushSaveWriteFailed);');
  });

  it('9: only a failed start keeps its error on the status line when the session ends', () => {
    expect(MAIN).toContain('let sessionStartFailed = false;');
    const start = block('async function startSession(mode: QuestMode): Promise<void> {', 'function onSessionEnd(ended?: XRSession): void {');
    // Cleared with the old error as a start begins, and set only where a start fails with its session open.
    expect(start.indexOf('sessionStartFailed = false;')).toBeGreaterThan(start.indexOf('state.lastError = null;'));
    expect(start.indexOf('sessionStartFailed = false;')).toBeLessThan(start.indexOf('xr.requestSession('));
    expect(start).toContain('      sessionStartFailed = true;\n      report(err);\n      session.end().catch(() => undefined);');
    expect(start.split('sessionStartFailed = true;').length).toBe(2);

    const end = block('function onSessionEnd(ended?: XRSession): void {', 'function onButton(mode: QuestMode): void {');
    expect(end).toContain('const hadError = sessionStartFailed;');
    expect(end).not.toContain('state.lastError');
    expect(end).toContain('if (!hadError) setStatus(exitedStatus(state.support));');
    expect(MAIN.split('sessionStartFailed = true;').length).toBe(2);
  });

  it('11: startup writes every control as a language change does, so saved toggles are not left at their first wording', () => {
    const refreshAll = block('function refreshAllPageText(): void {', 'onVrLanguageChange(() => {');
    expect(refreshAll.indexOf('syncComfortControls();')).toBeGreaterThan(refreshAll.indexOf('applyPageText(document, vrT);'));
    expect(refreshAll.indexOf('syncLookControl();')).toBeGreaterThan(refreshAll.indexOf('applyPageText(document, vrT);'));

    const startup = block('onVrLanguageChange(() => {', 'boot().catch(report);');
    expect(startup).toContain("refreshAllPageText();\nsetStatus('Looking for a headset…');\nvoid setVrLanguage(comfortPrefs.language);");
    // The page text is never written on its own: the one call is inside refreshAllPageText.
    expect(MAIN.split('applyPageText(document, vrT);').length).toBe(2);
  });
});

describe('review fix 13: the Victory numbers are grouped as the VR language groups them', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vrTranslator.installCatalog('en', null);
  });

  const LANGUAGES = ['en', 'es', 'fr', 'ja', 'zh', 'zh-Hant', 'zh-HK', 'ko', 'pt', 'de'] as const;
  const CITIES = cityChoices();
  const REPORT = {
    worldId: 'world_1',
    mode: 'ARCADE',
    won: true,
    nextWorldId: 'world_2',
    bonusRescueIons: 0,
    newBest: false,
    campaignMastered: false,
    justMastered: false,
    unlockedHistoryNoteId: null,
    unlockedUpgradeNames: [],
    breakdown: {
      restorationPts: 5000,
      techniquePts: 3500,
      ecologyPts: 2500,
      parTimePts: 2700,
      totalScore: 13700,
      grade: 'S',
      cleanlinessPct: 100,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 155,
      ionsEarned: 135,
    },
  } as QuestMissionReport;
  const model = () => buildVictoryViewModel(REPORT, CITIES[0], CITIES, true, true);

  /** The texts a Victory view draws, on a canvas that draws nothing. */
  function drawnTexts(view: 'result' | 'details', vm = model()): string[] {
    const texts: string[] = [];
    const state: Record<string, unknown> = {
      font: '700 32px sans-serif',
      measureText: (t: string) => ({ width: t.length * 16 }),
      fillText: (t: string) => texts.push(String(t)),
      createLinearGradient: () => ({ addColorStop: () => undefined }),
      createRadialGradient: () => ({ addColorStop: () => undefined }),
    };
    const g = new Proxy(state, {
      get: (target, prop) => (prop in target ? target[prop as string] : () => undefined),
      set: (target, prop, value) => {
        target[prop as string] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    drawVictoryCard(g, {
      vm,
      view,
      moreOpen: false,
      armProgress: 1,
      selectedIndex: 0,
      reveal01: 1,
      litStars: vm.starCount,
      hasTrophyBeside: false,
      textSize: 1,
      highContrast: false,
    });
    return texts;
  }

  it('formats as each of the ten languages does, and every language code is one the formatter knows', () => {
    for (const lang of LANGUAGES) {
      vrTranslator.installCatalog(lang, {});
      expect(Intl.NumberFormat.supportedLocalesOf(lang), lang).toHaveLength(1);
      expect(formatVrNumber(13700), lang).toBe(new Intl.NumberFormat(lang).format(13700));
    }
    vrTranslator.installCatalog('de', {});
    expect(formatVrNumber(13700)).toBe('13.700');
    vrTranslator.installCatalog('fr', {});
    expect(formatVrNumber(13700)).toMatch(/^13\s700$/u);
    vrTranslator.installCatalog('en', null);
    expect(formatVrNumber(13700)).toBe('13,700');
  });

  it('keeps the English grouping if the formatter refuses the language', () => {
    // English first, so the formatter for German is made (and refused) under the spy below.
    vrTranslator.installCatalog('en', null);
    formatVrNumber(0);
    const Real = Intl.NumberFormat;
    const spy = vi.spyOn(Intl, 'NumberFormat').mockImplementation(function (locales?: unknown) {
      if (locales !== 'en-US') throw new RangeError('Incorrect locale information provided');
      return new Real('en-US');
    } as unknown as typeof Intl.NumberFormat);
    try {
      vrTranslator.installCatalog('de', {});
      expect(formatVrNumber(13700)).toBe('13,700');
    } finally {
      spy.mockRestore();
      // Leave no refused-language formatter behind for the tests that follow.
      vrTranslator.installCatalog('en', null);
      formatVrNumber(0);
    }
  });

  it('makes one formatter per language, not one per number', () => {
    vrTranslator.installCatalog('en', null);
    formatVrNumber(0);
    vrTranslator.installCatalog('de', {});
    const Real = Intl.NumberFormat;
    let made = 0;
    const spy = vi.spyOn(Intl, 'NumberFormat').mockImplementation(function (locales?: string) {
      made++;
      return new Real(locales);
    } as unknown as typeof Intl.NumberFormat);
    try {
      for (let n = 0; n < 50; n++) expect(formatVrNumber(13700 + n)).toBe(new Real('de').format(13700 + n));
      expect(made).toBe(1);
      vrTranslator.installCatalog('en', null);
      expect(formatVrNumber(13700)).toBe('13,700');
      expect(made).toBe(2);
    } finally {
      spy.mockRestore();
    }
  });

  it('draws the total score and the four pillar values in the language', () => {
    expect(drawnTexts('result')).toContain('13,700');
    expect(drawnTexts('details')).toEqual(expect.arrayContaining(['5,000', '3,500', '2,500', '2,700']));

    vrTranslator.installCatalog('de', {});
    const result = drawnTexts('result');
    expect(result).toContain('13.700');
    expect(result).not.toContain('13,700');
    const details = drawnTexts('details');
    expect(details).toEqual(expect.arrayContaining(['5.000', '3.500', '2.500', '2.700']));
    expect(details).not.toContain('5,000');
  });

  it('follows a language change on a card that is already open, and on the page bar when its model is rebuilt', () => {
    // The overlay keeps the model it was opened with; the card formats as it draws.
    const openedInEnglish = model();
    expect(openedInEnglish.scoreText).toBe('13,700');
    vrTranslator.installCatalog('de', {});
    expect(drawnTexts('result', openedInEnglish)).toContain('13.700');
    // The page's victory bar builds a new model each time it writes (language change included).
    expect(model().scoreText).toBe('13.700');
    expect(block('function rebuildVictoryModel(): VictoryViewModel | null {', '\n}')).toContain('return buildVictoryViewModel(');
    const bar = block('function syncVictoryBar(): void {', '\n}');
    expect(bar).toContain('const vm = rebuildVictoryModel();');
    expect(bar).toContain('vm.scoreText,');
    expect(block('function refreshAllPageText(): void {', '\n}')).toContain('syncVictoryBar();');
  });
});
