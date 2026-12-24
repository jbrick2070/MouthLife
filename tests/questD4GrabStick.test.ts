import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { CabControls } from '../src/quest/cockpit/cabControls';
import { buildPropGeometry, type VrCabModelSet } from '../src/quest/cockpit/vrCabModels';
import {
  createGrabResult,
  createGrabState,
  refDirToCab,
  refPointToCab,
  releaseGrab,
  stepGrab,
} from '../src/quest/input/grabStick';
import { HAND_JOINT_NAMES, HAND_JOINTS } from '../src/quest/input/hands';
import { QuestInput, XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import {
  InputRouter,
  type RouterFrameLike,
  type RouterInputSourceLike,
} from '../src/quest/input/router';
import { decodeProp } from '../src/quest/stage/propAssets';
import { TUNING } from '../src/quest/tuning';

const IDENTITY_MAT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const deg = THREE.MathUtils.radToDeg;

function transMat(x: number, y: number, z: number): number[] {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

function makePad(axes: [number, number, number, number] = [0, 0, 0, 0], down: number[] = []): PadLike & { mapping: string } {
  return {
    mapping: 'xr-standard',
    axes: [...axes],
    buttons: Array.from({ length: 6 }, (_v, i) => ({
      pressed: down.includes(i),
      value: down.includes(i) ? 1 : 0,
    })),
  };
}

function makeControllerSource(
  handedness: 'left' | 'right',
  pad: PadLike & { mapping: string },
  gripSpace: object,
  raySpace: object = {},
): RouterInputSourceLike {
  return {
    handedness,
    targetRayMode: 'tracked-pointer',
    targetRaySpace: raySpace,
    gripSpace,
    gamepad: pad,
  };
}

function makeHandMock(
  handedness: 'left' | 'right',
  palmPos: { x: number; y: number; z: number },
  grabbing: boolean,
): { source: RouterInputSourceLike; fillFrame: RouterFrameLike } {
  const joints = new Map<string, object>();
  const spaceIdx = new Map<object, number>();
  for (let i = 0; i < HAND_JOINTS; i++) {
    const sp = { name: HAND_JOINT_NAMES[i] };
    joints.set(HAND_JOINT_NAMES[i], sp);
    spaceIdx.set(sp, i);
  }
  const raySpace = {};
  const source: RouterInputSourceLike = {
    handedness,
    targetRayMode: 'tracked-pointer',
    targetRaySpace: raySpace,
    hand: {
      size: HAND_JOINTS,
      get(name: string) {
        return joints.get(name);
      },
    },
  };
  const fillFrame: RouterFrameLike = {
    getPose(sp) {
      if (sp === raySpace) return { transform: { matrix: transMat(palmPos.x, palmPos.y, palmPos.z) } };
      return null;
    },
    fillPoses(spaces, _base, out) {
      for (let i = 0; i < spaces.length; i++) {
        const idx = spaceIdx.get(spaces[i] as object) ?? i;
        const o = i * 16;
        out.set(IDENTITY_MAT, o);
        let x = palmPos.x;
        let y = palmPos.y;
        let z = palmPos.z;
        // Wrist, the middle metacarpal's base by it and its knuckle: the palm centre is halfway between the last two.
        if (idx === 0) z += 0.05;
        else if (idx === 10) z += 0.03;
        else if (idx === 11) z -= 0.03;
        else if (idx === 4) {
          x += 0.04;
          z -= 0.04;
        } else if (idx === 9) {
          x -= 0.02;
          z -= 0.09;
        } else if (idx === 14 || idx === 19 || idx === 24) {
          // Fingertips: 2 cm from palm when grabbing (< 6 cm close), 12 cm when open (> 8 cm open).
          z -= grabbing ? 0.02 : 0.12;
        }
        out[o + 12] = x;
        out[o + 13] = y;
        out[o + 14] = z;
      }
      return true;
    },
  };
  return { source, fillFrame };
}

describe('D4: stepGrab pure tilt maths, dead zone, and haptic notches', () => {
  const pivot = { x: -0.4, y: -0.392, z: -0.34 };

  it('requires closing within stickGrabCm (10 cm) to grab; 1 cm gives 0 tilt, 6 cm gives full tilt', () => {
    const st = createGrabState();
    const out = createGrabResult();

    // Closing 12 cm away (> 10 cm): does not grab.
    stepGrab(st, { x: pivot.x + 0.12, y: pivot.y, z: pivot.z }, true, pivot, 1 / 72, out);
    expect(out.held).toBe(false);
    expect(out.notch).toBe(false);

    // Open hand, then close 4 cm away (<= 10 cm): grabs and emits grab notch.
    stepGrab(st, { x: pivot.x + 0.04, y: pivot.y, z: pivot.z }, false, pivot, 1 / 72, out);
    stepGrab(st, { x: pivot.x + 0.04, y: pivot.y, z: pivot.z }, true, pivot, 1 / 72, out);
    expect(out.held).toBe(true);
    expect(out.justGrabbed).toBe(true);
    expect(out.notch).toBe(true);
    expect(out.tiltX).toBe(0);
    expect(out.tiltY).toBe(0);

    // Move 1 cm (dead zone): still 0 tilt, no notch.
    stepGrab(st, { x: pivot.x + 0.04 + 0.01, y: pivot.y, z: pivot.z }, true, pivot, 1 / 72, out);
    expect(out.held).toBe(true);
    expect(out.tiltX).toBe(0);
    expect(out.tiltY).toBe(0);
    expect(out.notch).toBe(false);

    // Move 3.5 cm right (halfway between 1 cm dead zone and 6 cm full tilt): tiltX = 0.5.
    stepGrab(st, { x: pivot.x + 0.04 + 0.035, y: pivot.y, z: pivot.z }, true, pivot, 1 / 72, out);
    expect(out.tiltX).toBeCloseTo(0.5, 5);
    expect(out.tiltY).toBeCloseTo(0, 5);
    expect(out.justHitFullTilt).toBe(false);
    expect(out.notch).toBe(false);

    // Move 6 cm forward (-z): full forward tilt (tiltY = -1) + full-tilt notch once.
    stepGrab(st, { x: pivot.x + 0.04, y: pivot.y, z: pivot.z - 0.06 }, true, pivot, 1 / 72, out);
    expect(out.tiltX).toBeCloseTo(0, 5);
    expect(out.tiltY).toBeCloseTo(-1, 5);
    expect(out.justHitFullTilt).toBe(true);
    expect(out.notch).toBe(true);

    // Staying at 7 cm forward: clamped to -1, does NOT re-trigger full-tilt notch.
    stepGrab(st, { x: pivot.x + 0.04, y: pivot.y, z: pivot.z - 0.07 }, true, pivot, 1 / 72, out);
    expect(out.tiltY).toBeCloseTo(-1, 5);
    expect(out.justHitFullTilt).toBe(false);
    expect(out.notch).toBe(false);

    // Letting go centres the stick and emits release notch.
    stepGrab(st, { x: pivot.x + 0.04, y: pivot.y, z: pivot.z - 0.07 }, false, pivot, 1 / 72, out);
    expect(out.held).toBe(false);
    expect(out.tiltX).toBe(0);
    expect(out.tiltY).toBe(0);
    expect(out.justReleased).toBe(true);
    expect(out.notch).toBe(true);
  });

  it('releases and centres immediately on tracking loss or releaseGrab, and requires re-opening to re-grab', () => {
    const st = createGrabState();
    const out = createGrabResult();
    stepGrab(st, pivot, true, pivot, 1 / 72, out);
    expect(out.held).toBe(true);
    stepGrab(st, { x: pivot.x + 0.06, y: pivot.y, z: pivot.z }, true, pivot, 1 / 72, out);
    expect(out.tiltX).toBeCloseTo(1, 5);

    // Tracking lost (null position) -> released + centred + notch.
    stepGrab(st, null, false, pivot, 1 / 72, out);
    expect(out.held).toBe(false);
    expect(out.tiltX).toBe(0);
    expect(out.justReleased).toBe(true);
    expect(out.notch).toBe(true);

    // Re-grab, then force releaseGrab(true) (card open / recenter): still holding grip does not re-grab until opened.
    stepGrab(st, pivot, true, pivot, 1 / 72, out);
    expect(out.held).toBe(true);
    releaseGrab(st, true);
    expect(st.offsetX).toBe(0);
    expect(st.offsetZ).toBe(0);
    expect(st.prevX).toBe(0);
    expect(st.prevZ).toBe(0);
    stepGrab(st, pivot, true, pivot, 1 / 72, out);
    expect(out.held).toBe(false);
    stepGrab(st, pivot, false, pivot, 1 / 72, out);
    stepGrab(st, pivot, true, pivot, 1 / 72, out);
    expect(out.held).toBe(true);

    // Rule 6: holding for 3 s stores no original grab origin (only current delta + latest point), and dt > 1 s clears hold.
    for (let i = 0; i < 3 * 72; i++) {
      stepGrab(st, { x: pivot.x + 0.05, y: pivot.y, z: pivot.z - 0.02 }, true, pivot, 1 / 72, out);
    }
    expect('originX' in st).toBe(false);
    expect(st.prevX).toBeCloseTo(pivot.x + 0.05, 6);
    expect(st.prevZ).toBeCloseTo(pivot.z - 0.02, 6);
    stepGrab(st, { x: pivot.x + 0.05, y: pivot.y, z: pivot.z - 0.02 }, true, pivot, 1.5, out);
    expect(out.held).toBe(false);
    expect(out.justReleased).toBe(true);
    expect(st.offsetX).toBe(0);
    expect(st.offsetZ).toBe(0);
    expect(st.prevX).toBe(0);
    expect(st.prevZ).toBe(0);
  });

  it('converts XR reference poses into cab metres using seat calibration so leaning never shifts the cab frame', () => {
    const calib = { x: 0.25, y: 1.45, z: -0.1, yaw: Math.PI / 2 };
    // A point 0.4 m to the cab's left (-x_cab) at yaw = +90 deg:
    // cabX = cos(90)*dx - sin(90)*dz = -dz => dz = +0.4; cabZ = sin(90)*dx + cos(90)*dz = dx => dx = -0.34.
    const refPoint = { x: calib.x - 0.34, y: calib.y - 0.392, z: calib.z + 0.4 };
    const cab = refPointToCab(refPoint, calib, { x: 0, y: 0, z: 0 });
    expect(cab.x).toBeCloseTo(-0.4, 5);
    expect(cab.y).toBeCloseTo(-0.392, 5);
    expect(cab.z).toBeCloseTo(-0.34, 5);
    const dir = refDirToCab({ x: -1, y: 0, z: 0 }, calib.yaw, { x: 0, y: 0, z: 0 });
    expect(dir.x).toBeCloseTo(0, 5);
    expect(dir.z).toBeCloseTo(-1, 5);
  });
});

describe('D4: InputRouter grab integration, thumbstick replacement, Full speed away, and neutral rule', () => {
  const calib = { x: 0, y: 1.5, z: 0, yaw: 0 };
  const stickPivot = { x: -0.4, y: -0.392, z: -0.34 };
  const leverPivot = { x: 0.4, y: -0.378, z: -0.34 };

  it('held stick replaces thumbstick (never adds), clears Full speed on stick, while grip away from stick keeps Full speed', () => {
    const router = new InputRouter();
    const leftGrip = {};
    const rightGrip = {};
    let leftMat = transMat(calib.x + stickPivot.x, calib.y + stickPivot.y, calib.z + stickPivot.z);
    let rightMat = transMat(calib.x + 0.1, calib.y - 0.2, calib.z - 0.2);

    const frame: RouterFrameLike = {
      getPose(sp) {
        if (sp === leftGrip) return { transform: { matrix: leftMat } };
        if (sp === rightGrip) return { transform: { matrix: rightMat } };
        return { transform: { matrix: IDENTITY_MAT } };
      },
    };

    // 1) Away from stick: squeezing grip keeps Full speed (squeeze=true) and thumbstick steers normally.
    leftMat = transMat(calib.x - 0.1, calib.y - 0.2, calib.z - 0.2);
    const padAway = makePad([0, 0, 0.7, -0.5], [XR_BUTTON.squeeze]);
    const leftSrc = makeControllerSource('left', padAway, leftGrip);
    const rightSrc = makeControllerSource('right', makePad(), rightGrip);
    router.beginFrame(1 / 72, true, calib);
    router.setCabGrab(true, calib, stickPivot, leverPivot);
    let out = router.sample([leftSrc, rightSrc], frame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(false);
    expect(out.grab.driveGlove.visible).toBe(true);
    expect(out.grab.driveGlove.snapped).toBe(false);
    expect(out.drive?.axes[2]).toBeCloseTo(0.7, 5);
    expect(out.drive?.axes[3]).toBeCloseTo(-0.5, 5);
    expect(out.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);

    // 2) Move near stick, open grip, then close grip + push thumbstick full right at the same time.
    leftMat = transMat(calib.x + stickPivot.x, calib.y + stickPivot.y, calib.z + stickPivot.z);
    const padOpen = makePad([0, 0, 1, 0], []);
    router.sample([makeControllerSource('left', padOpen, leftGrip), rightSrc], frame, {}, IDENTITY_MAT);

    const padGrab = makePad([0, 0, 1, -1], [XR_BUTTON.squeeze]);
    out = router.sample([makeControllerSource('left', padGrab, leftGrip), rightSrc], frame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(true);
    expect(out.grab.stickNotch).toBe(true);
    expect(out.grab.driveGlove.snapped).toBe(true);
    // Still at grab origin -> replaced to 0, NOT added to thumbstick (1, -1)!
    expect(out.drive?.axes[2]).toBe(0);
    expect(out.drive?.axes[3]).toBe(0);
    // Squeezing the stick does NOT trigger Full speed.
    expect(out.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(false);

    // 3) Move hand 6 cm left (-x) while thumbstick is still pushed full right (+1): output is -1 (never 0!).
    leftMat = transMat(calib.x + stickPivot.x - 0.06, calib.y + stickPivot.y, calib.z + stickPivot.z);
    out = router.sample([makeControllerSource('left', padGrab, leftGrip), rightSrc], frame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(true);
    expect(out.grab.stickNotch).toBe(true); // full tilt notch
    expect(out.drive?.axes[2]).toBeCloseTo(-1, 5);
    expect(out.drive?.axes[3]).toBeCloseTo(0, 5);

    // 4) Both hands hold simultaneously: right hand grabs scrub lever -> tool trigger pressed without pulling physical trigger!
    rightMat = transMat(calib.x + leverPivot.x, calib.y + leverPivot.y, calib.z + leverPivot.z);
    const rightGrabSrc = makeControllerSource('right', makePad([0, 0, 0, 0], [XR_BUTTON.squeeze]), rightGrip);
    out = router.sample([makeControllerSource('left', padGrab, leftGrip), rightGrabSrc], frame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(true);
    expect(out.grab.leverHeld).toBe(true);
    expect(out.grab.leverNotch).toBe(true);
    expect(out.grab.toolGlove.snapped).toBe(true);
    expect(out.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);

    // 5) Card opens (`setCabGrab(false, calib, ...)`) while still holding -> releases & centres immediately; gloves still visible non-snapped.
    router.setCabGrab(false, calib, stickPivot, leverPivot);
    out = router.sample([makeControllerSource('left', padGrab, leftGrip), rightGrabSrc], frame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(false);
    expect(out.grab.leverHeld).toBe(false);
    expect(out.grab.driveGlove.visible).toBe(true);
    expect(out.grab.driveGlove.snapped).toBe(false);
    expect(out.grab.toolGlove.snapped).toBe(false);
  });

  it('tracked hands grab the stick and lever, fade on tracking loss, and respect QuestInput.holdUntilNeutral', () => {
    const router = new InputRouter();
    const input = new QuestInput();
    input.setView('cab');
    const handOrigin = { x: calib.x + stickPivot.x, y: calib.y + stickPivot.y, z: calib.z + stickPivot.z };

    // Settle open tracked hand at the stick pivot, then close into a grab.
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('left', handOrigin, false);
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot);
      router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    let out = router.clear();
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('left', handOrigin, true);
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect(out.grab.stickHeld).toBe(true);
    expect(out.grab.driveGlove.visible).toBe(true);
    expect(out.grab.driveGlove.snapped).toBe(true);

    // Move hand 6 cm forward (-z) over 18 frames so One-Euro converges -> full forward drive.
    const fwdPos = { x: handOrigin.x, y: handOrigin.y, z: handOrigin.z - 0.06 };
    for (let i = 0; i < 18; i++) {
      const m = makeHandMock('left', fwdPos, true);
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect(out.drive?.axes[3]).toBeLessThan(-0.9);

    // Neutral rule (holdUntilNeutral): after view switch / resume, held stick does nothing until centred.
    input.holdUntilNeutral();
    input.sampleFrame({ drive: out.drive, tool: out.tool, keys: null, head: null, boardCentre: { x: 0, y: 0, z: 0 }, aim: null, cabHeading: 0, dt: 1 / 72 });
    expect(input.stickHeld).toEqual({ x: 0, y: 0 });
    expect(input.neutralWait).toContain('move');

    // Tracking lost past handLostLetGoSec (0.15 s): glove fades and releases stick to neutral!
    for (let i = 0; i < 14; i++) {
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot);
      out = router.sample([], null, {}, IDENTITY_MAT);
    }
    expect(out.grab.stickHeld).toBe(false);
    expect(out.grab.driveGlove.visible).toBe(false);
    input.sampleFrame({ drive: out.drive, tool: out.tool, keys: null, head: null, boardCentre: { x: 0, y: 0, z: 0 }, aim: null, cabHeading: 0, dt: 1 / 72 });
    expect(input.neutralWait).not.toContain('move');
  });

  it('has TUNING grip notch defaults in sane headset ranges', () => {
    expect(TUNING.gripNotchStrength.default).toBeGreaterThan(0);
    expect(TUNING.gripNotchStrength.default).toBeLessThanOrEqual(1);
    expect(TUNING.gripNotchMs.default).toBeGreaterThanOrEqual(10);
    expect(TUNING.gripNotchMs.default).toBeLessThanOrEqual(60);
    expect(TUNING.stickFullTiltRearm.default).toBeGreaterThan(0.5);
    expect(TUNING.gloveSnapLiftM.default).toBeGreaterThanOrEqual(0);
  });

  it('supports left-handed swap, one-handed stick grab without accidental turn, card-open hands release, and non-zero calib.yaw', () => {
    // 1) Left-handed swap: right hand grabs stick on +0.4, left hand grabs lever on -0.4 (matching CabControls.setHanded(true)).
    const controls = new CabControls(new THREE.MeshBasicMaterial());
    controls.setHanded(true);
    const lhStickPivot = controls.stickGripPivotCab({ x: 0, y: 0, z: 0 });
    const lhLeverPivot = controls.leverGripPivotCab({ x: 0, y: 0, z: 0 });
    expect(lhStickPivot.x).toBeGreaterThan(0);
    expect(lhLeverPivot.x).toBeLessThan(0);

    const router = new InputRouter();
    router.setPrefs({ hand: 'left', oneHanded: false });
    const leftGrip = {};
    const rightGrip = {};
    let leftMat = transMat(calib.x + lhLeverPivot.x, calib.y + lhLeverPivot.y, calib.z + lhLeverPivot.z);
    let rightMat = transMat(calib.x + lhStickPivot.x, calib.y + lhStickPivot.y, calib.z + lhStickPivot.z);
    const frame: RouterFrameLike = {
      getPose(sp) {
        if (sp === leftGrip) return { transform: { matrix: leftMat } };
        if (sp === rightGrip) return { transform: { matrix: rightMat } };
        return { transform: { matrix: IDENTITY_MAT } };
      },
    };
    router.beginFrame(1 / 72, true, calib);
    router.setCabGrab(true, calib, lhStickPivot, lhLeverPivot);
    // Open frame after setPrefs() latch release clears prevClosed, then close grip on swapped controls.
    router.sample(
      [
        makeControllerSource('left', makePad([0, 0, 0, 0], []), leftGrip),
        makeControllerSource('right', makePad([0, 0, 0, 0], []), rightGrip),
      ],
      frame,
      {},
      IDENTITY_MAT,
    );
    let out = router.sample(
      [
        makeControllerSource('left', makePad([0, 0, 0, 0], [XR_BUTTON.squeeze]), leftGrip),
        makeControllerSource('right', makePad([0, 0, 0, 0], [XR_BUTTON.squeeze]), rightGrip),
      ],
      frame,
      {},
      IDENTITY_MAT,
    );
    expect(out.grab.stickHeld).toBe(true);
    expect(out.grab.leverHeld).toBe(true);
    expect(out.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);
    // Move right hand 6 cm forward (-z): drives forward (-1).
    rightMat = transMat(calib.x + lhStickPivot.x, calib.y + lhStickPivot.y, calib.z + lhStickPivot.z - 0.06);
    out = router.sample(
      [
        makeControllerSource('left', makePad([0, 0, 0, 0], [XR_BUTTON.squeeze]), leftGrip),
        makeControllerSource('right', makePad([0, 0, 0, 0], [XR_BUTTON.squeeze]), rightGrip),
      ],
      frame,
      {},
      IDENTITY_MAT,
    );
    expect(out.drive?.axes[3]).toBeCloseTo(-1, 5);
    controls.dispose();

    // 2) One-handed mode: solo left controller (prefs.hand = 'right') grabbing stick drives and zeroes tool.axes[2] turn chord.
    const oneRouter = new InputRouter();
    oneRouter.setPrefs({ hand: 'right', oneHanded: true });
    let soloMat = transMat(calib.x + stickPivot.x, calib.y + stickPivot.y, calib.z + stickPivot.z);
    const soloFrame: RouterFrameLike = {
      getPose(sp) {
        if (sp === leftGrip) return { transform: { matrix: soloMat } };
        return { transform: { matrix: IDENTITY_MAT } };
      },
    };
    const soloPad = makePad([0, 0, 0, 0], []);
    const soloSrc = makeControllerSource('left', soloPad, leftGrip);
    oneRouter.beginFrame(1 / 72, true, calib);
    oneRouter.setCabGrab(true, calib, stickPivot, leverPivot);
    // Idle frame to establish source and clear setPrefs() latches, then latch Full speed via stick click.
    oneRouter.sample([soloSrc], soloFrame, {}, IDENTITY_MAT);
    (soloPad.buttons[XR_BUTTON.thumbstick] as { pressed: boolean; value: number }).pressed = true;
    oneRouter.sample([soloSrc], soloFrame, {}, IDENTITY_MAT);
    (soloPad.buttons[XR_BUTTON.thumbstick] as { pressed: boolean; value: number }).pressed = false;
    oneRouter.sample([soloSrc], soloFrame, {}, IDENTITY_MAT);
    // Grab stick while pushing thumbstick X=0.8.
    (soloPad.axes as number[])[2] = 0.8;
    (soloPad.buttons[XR_BUTTON.squeeze] as { pressed: boolean; value: number }).pressed = true;
    out = oneRouter.sample([soloSrc], soloFrame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(true);
    expect(out.tool?.axes[2]).toBe(0); // grip+stick turn chord suppressed while holding virtual stick
    expect(out.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true); // stick-click Full-speed latch preserved
    soloMat = transMat(calib.x + stickPivot.x + 0.06, calib.y + stickPivot.y, calib.z + stickPivot.z);
    (soloPad.axes as number[])[2] = -0.8;
    out = oneRouter.sample([soloSrc], soloFrame, {}, IDENTITY_MAT);
    expect(out.drive?.axes[2]).toBeCloseTo(1, 5);
    expect(out.tool?.axes[2]).toBe(0);

    // 3) Card-open release in tracked-hands path: closing card while still grabbing does not re-grab until hand opens.
    const handRouter = new InputRouter();
    const handOrigin = { x: calib.x + stickPivot.x, y: calib.y + stickPivot.y, z: calib.z + stickPivot.z };
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('left', handOrigin, false);
      handRouter.beginFrame(1 / 72, true, calib);
      handRouter.setCabGrab(true, calib, stickPivot, leverPivot);
      handRouter.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('left', handOrigin, true);
      handRouter.beginFrame(1 / 72, true, calib);
      handRouter.setCabGrab(true, calib, stickPivot, leverPivot);
      out = handRouter.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect(out.grab.stickHeld).toBe(true);
    // Card opens -> grab released immediately while hand stays closed.
    const mClosed = makeHandMock('left', handOrigin, true);
    handRouter.beginFrame(1 / 72, false, calib);
    handRouter.setCabGrab(false, calib, stickPivot, leverPivot);
    out = handRouter.sample([mClosed.source], mClosed.fillFrame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(false);
    // Card closes while hand is STILL closed -> must not snap back until opened first.
    handRouter.beginFrame(1 / 72, true, calib);
    handRouter.setCabGrab(true, calib, stickPivot, leverPivot);
    out = handRouter.sample([mClosed.source], mClosed.fillFrame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(false);

    // 4) Non-zero calib.yaw (yaw = +PI/2): moving along cab forward (-z_cab => -x_ref) produces tiltY = -1.
    const yawCalib = { x: 0.3, y: 1.5, z: -0.2, yaw: Math.PI / 2 };
    // Invert refPointToCab for yaw=+90deg: dx = cabZ, dz = -cabX.
    const refAtStick = { x: yawCalib.x + stickPivot.z, y: yawCalib.y + stickPivot.y, z: yawCalib.z - stickPivot.x };
    let yawMat = transMat(refAtStick.x, refAtStick.y, refAtStick.z);
    const yawFrame: RouterFrameLike = {
      getPose(sp) {
        if (sp === leftGrip) return { transform: { matrix: yawMat } };
        return { transform: { matrix: IDENTITY_MAT } };
      },
    };
    const yawRouter = new InputRouter();
    yawRouter.beginFrame(1 / 72, true, yawCalib);
    yawRouter.setCabGrab(true, yawCalib, stickPivot, leverPivot);
    out = yawRouter.sample([makeControllerSource('left', makePad([0, 0, 0, 0], [XR_BUTTON.squeeze]), leftGrip)], yawFrame, {}, IDENTITY_MAT);
    expect(out.grab.stickHeld).toBe(true);
    // Move 6 cm forward in cab (-z_cab => dx = -0.06 in ref space): tiltY should be -1, tiltX ~ 0!
    yawMat = transMat(refAtStick.x - 0.06, refAtStick.y, refAtStick.z);
    out = yawRouter.sample([makeControllerSource('left', makePad([0, 0, 0, 0], [XR_BUTTON.squeeze]), leftGrip)], yawFrame, {}, IDENTITY_MAT);
    expect(out.drive?.axes[2]).toBeCloseTo(0, 5);
    expect(out.drive?.axes[3]).toBeCloseTo(-1, 5);
  });

  it('Sprint 08: table bare-hand grab steers relative to palm pivot & table yaw, ignores faded poses, and supports one-handed mode', () => {
    const router = new InputRouter();
    expect(typeof (router as unknown as { setTableGrab?: unknown }).setTableGrab).toBe('function');
    const setTableGrab = (router as unknown as { setTableGrab(on: boolean, yaw?: number): void }).setTableGrab.bind(router);
    const leftOrigin = { x: -0.25, y: 1.25, z: -0.35 };
    const rightOrigin = { x: 0.25, y: 1.25, z: -0.35 };

    // Settle open left hand at table (calibYaw = 0), confirm canSteerAtTable = true with 0 tilt.
    let out = router.clear();
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('left', leftOrigin, false);
      router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
      router.setCabGrab(false, null, null, null, false);
      setTableGrab(true, 0);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect((out as unknown as { canSteerAtTable?: boolean }).canSteerAtTable).toBe(true);
    expect(out.drive?.axes[2]).toBe(0);
    expect(out.drive?.axes[3]).toBe(0);

    // Close left fist in place -> latches palm as pivot (still 0 tilt).
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('left', leftOrigin, true);
      router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
      setTableGrab(true, 0);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect(out.drive?.axes[2]).toBeCloseTo(0, 4);
    expect(out.drive?.axes[3]).toBeCloseTo(0, 4);

    // Pull 12 cm right (+x) over 18 frames -> full +1 tiltX; verify 96-frame replay keeps nonzero drive and 0 after release.
    const pulled = { x: leftOrigin.x + 0.12, y: leftOrigin.y, z: leftOrigin.z };
    for (let i = 0; i < 18; i++) {
      const m = makeHandMock('left', pulled, true);
      router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
      setTableGrab(true, 0);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect(out.drive?.axes[2]).toBeGreaterThan(0.95);
    expect(Math.abs(out.drive?.axes[3] ?? 0)).toBeLessThan(0.05);

    // Release -> returns to 0 tilt immediately.
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('left', pulled, false);
      router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
      setTableGrab(true, 0);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect(out.drive?.axes[2]).toBe(0);
    expect(out.drive?.axes[3]).toBe(0);

    // Drop tracking: faded glove pose must NOT set canSteerAtTable = true.
    router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
    setTableGrab(true, 0);
    out = router.sample([], null, {}, IDENTITY_MAT);
    expect((out as unknown as { canSteerAtTable?: boolean }).canSteerAtTable).toBe(false);

    // One-handed mode with sole right hand: can steer AND latches first gesture until release.
    router.resetSession();
    router.setPrefs({ hand: 'right', oneHanded: true });
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('right', rightOrigin, false);
      router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
      setTableGrab(true, Math.PI / 2);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect((out as unknown as { canSteerAtTable?: boolean }).canSteerAtTable).toBe(true);
    for (let i = 0; i < 16; i++) {
      const m = makeHandMock('right', rightOrigin, true);
      router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
      setTableGrab(true, Math.PI / 2);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    // Move 8 cm forward in rotated frame (+PI/2 => cab -Z is ref -X).
    const yawPulled = { x: rightOrigin.x - 0.08, y: rightOrigin.y, z: rightOrigin.z };
    for (let i = 0; i < 18; i++) {
      const m = makeHandMock('right', yawPulled, true);
      router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
      setTableGrab(true, Math.PI / 2);
      out = router.sample([m.source], m.fillFrame, {}, IDENTITY_MAT);
    }
    expect(out.drive?.axes[3]).toBeLessThan(-0.9);
  });
});

describe('D4: Shipped Meshy 7.5 cockpit control models (`src/quest/assets/vr/`)', () => {
  const vrDir = path.resolve(process.cwd(), 'src/quest/assets/vr');

  function loadMlp(name: string) {
    const raw = fs.readFileSync(path.join(vrDir, `${name}.mlp`));
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    return decodeProp(buf, name);
  }

  it('decodes all 3 baked Meshy .mlp files within triangle caps, with valid UVs and clean mirrored winding', () => {
    const glove = loadMlp('vr_cab_glove');
    const stick = loadMlp('vr_cab_stick');
    const lever = loadMlp('vr_cab_lever');

    expect(glove.indices.length / 3).toBeLessThanOrEqual(1500);
    expect(stick.indices.length / 3).toBeLessThan(1200);
    expect(lever.indices.length / 3).toBeLessThan(1200);
    expect(glove.uvs).not.toBeNull();
    expect(stick.uvs).not.toBeNull();
    expect(lever.uvs).not.toBeNull();

    // Check WebP texture files are present and non-empty.
    for (const name of ['vr_cab_glove', 'vr_cab_stick', 'vr_cab_lever']) {
      expect(fs.statSync(path.join(vrDir, `${name}.webp`)).size).toBeGreaterThan(4096);
    }

    // Mirroring left glove -> right glove flips triangle winding so signed volume stays positive (outward normals).
    const leftGeo = buildPropGeometry(glove, { scaleX: 0.155, scaleY: 0.155, scaleZ: 0.155, mirrorX: false });
    const rightGeo = buildPropGeometry(glove, { scaleX: 0.155, scaleY: 0.155, scaleZ: 0.155, mirrorX: true });
    const signedVol = (g: THREE.BufferGeometry) => {
      const pos = g.getAttribute('position');
      const idx = g.getIndex()!;
      let v6 = 0;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const cross = new THREE.Vector3();
      for (let i = 0; i < idx.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i));
        b.fromBufferAttribute(pos, idx.getX(i + 1));
        c.fromBufferAttribute(pos, idx.getX(i + 2));
        v6 += a.dot(cross.crossVectors(b, c));
      }
      return v6 / 6;
    };
    expect(Math.sign(signedVol(rightGeo))).toBe(Math.sign(signedVol(leftGeo)));
    leftGeo.dispose();
    rightGeo.dispose();

    // Attaching the Meshy models to CabControls keeps resting stick and lever > 36 deg off the nose!
    const paint = new CabPaint();
    const controls = new CabControls(paint.material('rubber', 0xffffff, { vertexColors: true }));
    const modelSet: VrCabModelSet = {
      glove,
      stick,
      lever,
      gloveTexture: null,
      stickTexture: null,
      leverTexture: null,
    };
    controls.attachModels(modelSet, paint);
    expect(controls.hasMeshyModels).toBe(true);
    // Palm down, fingers away: the left glove's thumb is on its right and the right glove's on its left.
    const thumbSide = (m: THREE.Mesh): number => {
      const pos = m.geometry.getAttribute('position');
      m.geometry.computeBoundingBox();
      const { min, max } = m.geometry.boundingBox!;
      const span = (from: number, to: number) => {
        let lo = Infinity;
        let hi = -Infinity;
        for (let i = 0; i < pos.count; i++) {
          const t = (pos.getZ(i) - min.z) / (max.z - min.z);
          if (t < from || t > to) continue;
          lo = Math.min(lo, pos.getX(i));
          hi = Math.max(hi, pos.getX(i));
        }
        return { lo, hi };
      };
      const cuff = span(0.85, 1);
      const mid = (cuff.lo + cuff.hi) / 2;
      const thumb = span(0.35, 0.5);
      return Math.sign(thumb.hi - mid - (mid - thumb.lo));
    };
    expect([thumbSide(controls.gloveDrive), thumbSide(controls.gloveTool)]).toEqual([1, -1]);
    controls.setHanded(true);
    expect([thumbSide(controls.gloveDrive), thumbSide(controls.gloveTool)]).toEqual([-1, 1]);
    controls.setHanded(false);
    const p = new THREE.Vector3();
    for (const [x, y, scrub] of [[0, 0, false], [1, 1, true], [-1, -1, true]] as const) {
      for (let k = 0; k < 30; k++) controls.update(1 / 72, { x, y }, scrub);
      controls.group.updateMatrixWorld(true);
      for (const m of [controls.stick, controls.lever]) {
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          expect(Math.abs(deg(Math.atan2(p.x, -p.z)))).toBeGreaterThan(36);
        }
      }
    }
    // Check gloves snap onto tilted stick/lever when snapped=true and hide when visible=false.
    controls.updateGloves(
      { visible: true, snapped: true, alpha: 0.75, position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } },
      { visible: false, snapped: false, alpha: 0, position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } },
    );
    expect(controls.gloveDrive.visible).toBe(true);
    expect(controls.gloveTool.visible).toBe(false);
    expect((controls.gloveDrive.material as THREE.MeshMatcapMaterial).opacity).toBeCloseTo(0.75, 4);

    controls.dispose();
    paint.dispose();
  });
});
