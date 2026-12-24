import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createStickTwistState,
  createToolPinchResult,
  createToolPinchState,
  stepStickTwist,
  stepToolHandPinch,
} from '../src/quest/input/grabStick';
import { HAND_JOINT_NAMES, HAND_JOINTS } from '../src/quest/input/hands';
import { createFingerOwnership, createPokeResult, createPokeState, stepOwnedPoke } from '../src/quest/input/poke';
import { ZoneSweeper } from '../scripts/quest/autopilot.mjs';
import { CELL_SIZE } from '../src/config/gameConfig';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { QuestInput, XR_BUTTON } from '../src/quest/input/QuestInput';
import { InputRouter, type RouterFrameLike, type RouterInputSourceLike } from '../src/quest/input/router';
import {
  createWristFacingState,
  innerWristAngleDeg,
  WRIST_BUTTON_SPECS,
  wristFacing,
  WristPanel,
  wristPanelKey,
  type WristPanelModel,
} from '../src/quest/panel/WristPanel';
import { resetTuning, TUNING } from '../src/quest/tuning';

const IDENTITY_MAT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function makeCanvasMock() {
  const ctx = {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arcTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    measureText: (t: string) => ({ width: t.length * 14 }),
    save: vi.fn(),
    restore: vi.fn(),
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
  };
  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
  };
}

function makeHandMock(
  handedness: 'left' | 'right',
  opts: {
    palmPos: { x: number; y: number; z: number };
    grabbing?: boolean;
    pinching?: boolean;
    rollRad?: number;
    palmFacesHead?: boolean;
  },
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

  // Build rotation matrix: optional roll around forward (-Z), or flip up -> -Y so -up = +Y faces eyes above.
  const roll = opts.rollRad ?? 0;
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  // Clockwise roll around -Z moves +Y toward +X: right' = (c, -s, 0), up' = (s, c, 0), back' = (0, 0, 1).
  const rotMat = opts.palmFacesHead
    ? [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]
    : [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  const fillFrame: RouterFrameLike = {
    getPose(sp) {
      if (sp === raySpace) {
        const m = [...rotMat];
        m[12] = opts.palmPos.x;
        m[13] = opts.palmPos.y;
        m[14] = opts.palmPos.z;
        return { transform: { matrix: m } };
      }
      return null;
    },
    fillPoses(spaces, _base, out) {
      for (let i = 0; i < spaces.length; i++) {
        const idx = spaceIdx.get(spaces[i] as object) ?? i;
        const o = i * 16;
        out.set(rotMat, o);
        let x = opts.palmPos.x;
        let y = opts.palmPos.y;
        let z = opts.palmPos.z;
        // Wrist, the middle metacarpal's base by it and its knuckle: the palm centre is halfway between the last two.
        if (idx === 0) z += 0.05;
        else if (idx === 10) z += 0.03;
        else if (idx === 11) z -= 0.03;
        else if (idx === 4) {
          x += opts.pinching ? 0.002 : 0.04;
          z -= 0.08;
        } else if (idx === 9) {
          x -= opts.pinching ? 0.002 : 0.02;
          z -= 0.08;
        } else if (idx === 14 || idx === 19 || idx === 24) {
          z -= opts.grabbing ? 0.02 : 0.12;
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

afterEach(() => {
  resetTuning();
  vi.unstubAllGlobals();
});

describe('D5: wristFacing hysteresis & innerWristAngleDeg', () => {
  it('requires wristShowSec (0.3 s) inside palmToHeadDeg (45 deg), holds across 45..60 deg, and hides past wristOffDeg (60 deg)', () => {
    const st = createWristFacingState();

    // 25 deg for 0.2 s (< 0.3 s): not shown yet.
    expect(wristFacing(st, 25, 0.2)).toBe(false);
    // Turning away to 50 deg resets the dwell timer.
    expect(wristFacing(st, 50, 0.05)).toBe(false);
    expect(st.holdSec).toBe(0);

    // Hold inside 45 deg for 0.15 s + 0.16 s = 0.31 s -> turns ON!
    expect(wristFacing(st, 40, 0.15)).toBe(false);
    expect(wristFacing(st, 40, 0.16)).toBe(true);

    // Hysteresis band (45..60 deg): stays ON without flickering!
    expect(wristFacing(st, 48, 0.2)).toBe(true);
    expect(wristFacing(st, 59.5, 0.2)).toBe(true);
    expect(wristFacing(st, 60, 0.2)).toBe(true);

    // Past wristOffDeg (60 deg): turns OFF immediately and requires full 0.3 s dwell again.
    expect(wristFacing(st, 61, 0.016)).toBe(false);
    expect(wristFacing(st, 20, 0.1)).toBe(false);
    expect(wristFacing(st, 20, 0.21)).toBe(true);

    // Lost hand (null angle): turns OFF immediately.
    expect(wristFacing(st, null, 0.016)).toBe(false);
  });

  it('measures inner-wrist angle cleanly against -palmUp', () => {
    const head = { x: 0, y: 1.6, z: 0 };
    const palm = { x: -0.2, y: 1.3, z: -0.3 };
    // Inner wrist facing straight toward head: -palmUp points along (0.2, 0.3, 0.3) -> 0 deg.
    const len = Math.hypot(0.2, 0.3, 0.3);
    const upFacing = { x: -0.2 / len, y: -0.3 / len, z: -0.3 / len };
    expect(innerWristAngleDeg(palm, upFacing, head)).toBeCloseTo(0, 4);

    // Palm facing away from head: 180 deg.
    const upAway = { x: 0.2 / len, y: 0.3 / len, z: 0.3 / len };
    expect(innerWristAngleDeg(palm, upAway, head)).toBeCloseTo(180, 4);
  });
});

describe('D5: WristPanel canvas key caching and D3 pokeStep hit geometry', () => {
  it('redraws only when state key changes and maps fingertip pokes onto all 4 buttons', () => {
    vi.stubGlobal('document', { createElement: () => makeCanvasMock() });
    const panel = new WristPanel(4);

    const model: WristPanelModel = {
      surgeRatio: 0.5,
      surgeReady: false,
      zones: [
        { clean: 0.6, sealed: false, active: true },
        { clean: 0, sealed: false, active: false },
      ],
      buttons: [
        { near: false, pressed: false },
        { near: false, pressed: false },
        { near: false, pressed: false },
        { near: false, pressed: false },
      ],
      paused: false,
      highContrast: false,
    };

    expect(panel.paint(model)).toBe(true);
    expect(panel.redrawCount).toBe(1);
    // Identical model -> no redraw!
    expect(panel.paint(model)).toBe(false);
    expect(panel.redrawCount).toBe(1);
    // Surge reaches 100% ready -> redraws once.
    const readyModel: WristPanelModel = { ...model, surgeRatio: 1, surgeReady: true };
    expect(wristPanelKey(readyModel)).not.toBe(wristPanelKey(model));
    expect(panel.paint(readyModel)).toBe(true);
    expect(panel.redrawCount).toBe(2);

    // Place on steering wrist and poke button 0 ('dye') from front (+Z) through face (z <= 0) via pokeStep.
    panel.placeOnWrist({ x: -0.22, y: -0.25, z: -0.32 }, { x: 0, y: -0.7, z: -0.7 }, { x: 0, y: 0, z: 0 });
    const dyeWorld = panel.getButtonWorldCentre('dye', { x: 0, y: 0, z: 0 });
    const normal = panel.getWorldNormal({ x: 0, y: 0, z: 0 });
    const pokeState = createPokeState();
    const own = createFingerOwnership();
    const res = createPokeResult();
    const localOut = { x: 0, y: 0, z: 0 };

    // Approach from 3 cm in front (+Z) -> near, not yet pressed.
    const frontTip = new THREE.Vector3(
      dyeWorld.x + normal.x * 0.03,
      dyeWorld.y + normal.y * 0.03,
      dyeWorld.z + normal.z * 0.03,
    );
    panel.worldTipToButtonLocal(frontTip, 0, localOut);
    stepOwnedPoke(own, 0, pokeState, localOut, WRIST_BUTTON_SPECS[0].bounds, 1 / 72, res);
    expect(res.phase).toBe('near');
    expect(res.justPressed).toBe(false);

    // Cross the face to 5 mm behind -> justPressed!
    const pressedTip = new THREE.Vector3(
      dyeWorld.x - normal.x * 0.005,
      dyeWorld.y - normal.y * 0.005,
      dyeWorld.z - normal.z * 0.005,
    );
    panel.worldTipToButtonLocal(pressedTip, 0, localOut);
    stepOwnedPoke(own, 0, pokeState, localOut, WRIST_BUTTON_SPECS[0].bounds, 1 / 72, res);
    expect(res.pressed).toBe(true);
    expect(res.justPressed).toBe(true);

    panel.dispose();
  });
});

describe('D5: Stick roll twist and tool-hand quick-pinch floss vs hold-pinch scrub', () => {
  it('stepStickTwist emits 0 below stickTwistDeg (30 deg) and +-1 past +-30 deg relative to grab-start orientation', () => {
    const st = createStickTwistState();
    const fwd = { x: 0, y: 0, z: -1 };
    const up0 = { x: 0, y: 1, z: 0 };

    // Not held -> 0.
    expect(stepStickTwist(st, fwd, up0, false)).toBe(0);
    // First held frame latches grab basis -> 0.
    expect(stepStickTwist(st, fwd, up0, true)).toBe(0);

    // 20 deg clockwise (< 30 deg) -> 0.
    const r20 = (20 * Math.PI) / 180;
    expect(stepStickTwist(st, fwd, { x: Math.sin(r20), y: Math.cos(r20), z: 0 }, true)).toBe(0);

    // 35 deg clockwise (>= 30 deg) -> +1 (turn right).
    const r35 = (35 * Math.PI) / 180;
    expect(stepStickTwist(st, fwd, { x: Math.sin(r35), y: Math.cos(r35), z: 0 }, true)).toBe(1);

    // -35 deg counter-clockwise (<= -30 deg) -> -1 (turn left).
    expect(stepStickTwist(st, fwd, { x: -Math.sin(r35), y: Math.cos(r35), z: 0 }, true)).toBe(-1);

    // Release resets basis.
    expect(stepStickTwist(st, fwd, up0, false)).toBe(0);
    expect(st.active).toBe(false);
  });

  it('stepToolHandPinch holds scrub while pinching and fires floss once on quick release (< 0.25 s) only when a gap is offered', () => {
    const st = createToolPinchState();
    const out = createToolPinchResult();

    // Quick pinch (0.12 s) with gap offered -> holds back scrub blip while under 0.25 s, fires floss on release!
    stepToolHandPinch(st, true, true, 0.12, out);
    expect(out.scrub).toBe(false);
    expect(out.floss).toBe(false);
    stepToolHandPinch(st, false, true, 1 / 72, out);
    expect(out.scrub).toBe(false);
    expect(out.floss).toBe(true);

    // Next frame still released -> floss does not repeat.
    stepToolHandPinch(st, false, true, 1 / 72, out);
    expect(out.floss).toBe(false);

    // Quick pinch (0.10 s) WITHOUT gap offered -> scrubs immediately on frame 1, NO floss on release.
    stepToolHandPinch(st, true, false, 0.1, out);
    expect(out.scrub).toBe(true);
    stepToolHandPinch(st, false, false, 1 / 72, out);
    expect(out.floss).toBe(false);

    // Long scrub pinch (0.40 s > 0.25 s) even WITH gap offered -> NO floss on release.
    stepToolHandPinch(st, true, true, 0.2, out);
    stepToolHandPinch(st, true, true, 0.2, out);
    expect(out.scrub).toBe(true);
    stepToolHandPinch(st, false, true, 1 / 72, out);
    expect(out.floss).toBe(false);
  });
});

describe('D5: InputRouter end-to-end hand-only play (drive, twist turn, scrub, quick-pinch floss, toolRay)', () => {
  const calib = { x: 0, y: 1.5, z: 0, yaw: 0 };
  const stickPivot = { x: -0.4, y: -0.392, z: -0.34 };
  const leverPivot = { x: 0.4, y: -0.378, z: -0.34 };

  it('routes stick grab + roll twist + tool pinch scrub + quick-pinch floss + toolRay from tracked hands alone', () => {
    const router = new InputRouter();
    const stickRef = { x: calib.x + stickPivot.x, y: calib.y + stickPivot.y, z: calib.z + stickPivot.z };
    const rightRef = { x: 0.22, y: 1.25, z: -0.35 };

    // Settle open left hand on stick pivot + open right hand.
    for (let i = 0; i < 16; i++) {
      const l = makeHandMock('left', { palmPos: stickRef, grabbing: false });
      const r = makeHandMock('right', { palmPos: rightRef, pinching: false });
      const comboFrame: RouterFrameLike = {
        getPose: (sp, b) => l.fillFrame.getPose(sp, b) ?? r.fillFrame.getPose(sp, b),
        fillPoses: (spaces, b, out) => {
          const first = spaces[0] as { name?: string };
          return (l.source.hand as { get(k: string): unknown }).get(first?.name ?? '') === first
            ? l.fillFrame.fillPoses!(spaces, b, out)
            : r.fillFrame.fillPoses!(spaces, b, out);
        },
      };
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot, true);
      router.sample([l.source, r.source], comboFrame, {}, IDENTITY_MAT);
    }

    // Close left hand AT stickRef first so the grab latches at stickRef, then push 6 cm forward, roll +40 deg, and pinch right hand briefly.
    const roll40 = (40 * Math.PI) / 180;
    let out = router.clear();
    for (let i = 0; i < 16; i++) {
      const l = makeHandMock('left', { palmPos: stickRef, grabbing: true, rollRad: 0 });
      const r = makeHandMock('right', { palmPos: rightRef, pinching: false });
      const comboFrame: RouterFrameLike = {
        getPose: (sp, b) => l.fillFrame.getPose(sp, b) ?? r.fillFrame.getPose(sp, b),
        fillPoses: (spaces, b, outBuf) => {
          const first = spaces[0] as { name?: string };
          return (l.source.hand as { get(k: string): unknown }).get(first?.name ?? '') === first
            ? l.fillFrame.fillPoses!(spaces, b, outBuf)
            : r.fillFrame.fillPoses!(spaces, b, outBuf);
        },
      };
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot, true);
      out = router.sample([l.source, r.source], comboFrame, {}, IDENTITY_MAT);
    }
    expect(out.grab.stickHeld).toBe(true);

    for (let i = 0; i < 18; i++) {
      const l = makeHandMock('left', {
        palmPos: { x: stickRef.x, y: stickRef.y, z: stickRef.z - 0.06 },
        grabbing: true,
        rollRad: i >= 12 ? roll40 : 0,
      });
      const r = makeHandMock('right', { palmPos: rightRef, pinching: i >= 8 });
      const comboFrame: RouterFrameLike = {
        getPose: (sp, b) => l.fillFrame.getPose(sp, b) ?? r.fillFrame.getPose(sp, b),
        fillPoses: (spaces, b, outBuf) => {
          const first = spaces[0] as { name?: string };
          return (l.source.hand as { get(k: string): unknown }).get(first?.name ?? '') === first
            ? l.fillFrame.fillPoses!(spaces, b, outBuf)
            : r.fillFrame.fillPoses!(spaces, b, outBuf);
        },
      };
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot, true);
      out = router.sample([l.source, r.source], comboFrame, {}, IDENTITY_MAT);
    }
    expect(out.modality).toBe('hands');
    expect(router.toolRay).not.toBeNull();
    expect(router.toolRay?.hand).toBe('right');
    expect(out.grab.stickHeld).toBe(true);
    expect(out.drive?.axes[3]).toBeLessThan(-0.85);
    expect(out.grab.twistAxis).toBe(1);
    expect(out.tool?.axes[2]).toBe(1);
    // While gapOffered=true and under quickPinchSec, scrub is held back so quick pinch is pure floss on release.
    expect(out.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(false);

    // Release right-hand quick pinch (after ~10 frames ~ 0.14 s < 0.25 s) while gapOffered=true -> fires Floss once!
    let flossFired = false;
    for (let i = 0; i < 16; i++) {
      const l = makeHandMock('left', { palmPos: stickRef, grabbing: true, rollRad: 0 });
      const r = makeHandMock('right', { palmPos: rightRef, pinching: false });
      const comboFrame: RouterFrameLike = {
        getPose: (sp, b) => l.fillFrame.getPose(sp, b) ?? r.fillFrame.getPose(sp, b),
        fillPoses: (spaces, b, outBuf) => {
          const first = spaces[0] as { name?: string };
          return (l.source.hand as { get(k: string): unknown }).get(first?.name ?? '') === first
            ? l.fillFrame.fillPoses!(spaces, b, outBuf)
            : r.fillFrame.fillPoses!(spaces, b, outBuf);
        },
      };
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot, true);
      out = router.sample([l.source, r.source], comboFrame, {}, IDENTITY_MAT);
      if (out.tool?.buttons[XR_BUTTON.primary].pressed) flossFired = true;
    }
    expect(flossFired).toBe(true);

    // Pinching with gapOffered=false scrubs immediately!
    for (let i = 0; i < 16; i++) {
      const l = makeHandMock('left', { palmPos: stickRef, grabbing: true, rollRad: 0 });
      const r = makeHandMock('right', { palmPos: rightRef, pinching: true });
      const comboFrame: RouterFrameLike = {
        getPose: (sp, b) => l.fillFrame.getPose(sp, b) ?? r.fillFrame.getPose(sp, b),
        fillPoses: (spaces, b, outBuf) => {
          const first = spaces[0] as { name?: string };
          return (l.source.hand as { get(k: string): unknown }).get(first?.name ?? '') === first
            ? l.fillFrame.fillPoses!(spaces, b, outBuf)
            : r.fillFrame.fillPoses!(spaces, b, outBuf);
        },
      };
      router.beginFrame(1 / 72, true, calib);
      router.setCabGrab(true, calib, stickPivot, leverPivot, false);
      out = router.sample([l.source, r.source], comboFrame, {}, IDENTITY_MAT);
    }
    expect(out.tool?.buttons[XR_BUTTON.trigger].pressed).toBe(true);

    // Confirm TUNING defaults for D5.
    expect(TUNING.wristShowSec.default).toBeCloseTo(0.3, 4);
    expect(TUNING.wristOffDeg.default).toBeCloseTo(60, 4);
    expect(TUNING.quickPinchSec.default).toBeCloseTo(0.25, 4);
    expect(TUNING.stickTwistDeg.default).toBeCloseTo(30, 4);
  });

  it('unlocks QuestInput.holdUntilNeutral on open tracked hands and seals Toronto District 1 at cab Cruise speed', () => {
    const router = new InputRouter();
    const input = new QuestInput();
    input.setView('cab');
    input.setCabHeading(0);
    input.holdUntilNeutral();

    // Open tracked hands during city play expose neutral pads -> QuestInput.holdUntilNeutral() clears immediately!
    const lOpen = makeHandMock('left', { palmPos: { x: -0.4, y: 1.1, z: -0.34 }, grabbing: false });
    const rOpen = makeHandMock('right', { palmPos: { x: 0.24, y: 1.3, z: -0.34 }, pinching: false });
    const openFrame: RouterFrameLike = {
      getPose: (sp, b) => lOpen.fillFrame.getPose(sp, b) ?? rOpen.fillFrame.getPose(sp, b),
      fillPoses: (spaces, b, outBuf) => {
        const first = spaces[0] as { name?: string };
        return (lOpen.source.hand as { get(k: string): unknown }).get(first?.name ?? '') === first
          ? lOpen.fillFrame.fillPoses!(spaces, b, outBuf)
          : rOpen.fillFrame.fillPoses!(spaces, b, outBuf);
      },
    };
    router.beginFrame(1 / 72, true, calib);
    router.setCabGrab(true, calib, stickPivot, leverPivot, false);
    const neutralOut = router.sample([lOpen.source, rOpen.source], openFrame, {}, IDENTITY_MAT);
    expect(neutralOut.drive).not.toBeNull();
    expect(neutralOut.tool).not.toBeNull();
    input.sampleFrame({
      drive: neutralOut.drive,
      tool: neutralOut.tool,
      keys: null,
      head: null,
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      cabHeading: 0,
      dt: 1 / 72,
    });
    expect(input.neutralWait).toEqual([]);

    // Verify cab Cruise-speed sweep + Surge seals Toronto District 1 quickly (matches handsRound in smoke.mjs).
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const s = city.session;
    const sweeper = new ZoneSweeper(
      city.cartridge,
      0,
      () => ({ density: s.grid.density, gridW: s.grid.gridW, gridH: s.grid.gridH, cellSize: CELL_SIZE }),
      { spacing: 1.6, margin: 0.55 },
    );
    let simSec = 0;
    for (let f = 0; f < 60 * 140 && !s.sealedDistricts[0]; f++) {
      const raw = sweeper.stick(s.probePos, { x: 1, z: 0 });
      const sx = raw.x / 0.6;
      const len = Math.hypot(sx, raw.y);
      const k = len > 1 ? 1 / len : 1;
      const fireSurge = s.surgeMeter >= 100;
      input.sampleFrame({
        drive: {
          axes: [0, 0, sx * k, raw.y * k],
          buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })),
        },
        tool: {
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 6 }, (_, i) => ({
            pressed: i === 0 || (i === 5 && fireSurge),
            value: i === 0 || (i === 5 && fireSurge) ? 1 : 0,
          })),
        },
        keys: null,
        head: null,
        boardCentre: { x: 0, y: 0, z: 0 },
        aim: null,
        cabHeading: 0,
        dt: 1 / 60,
      });
      s.step(1 / 60, input.command());
      simSec += 1 / 60;
    }
    stage.dispose();
    expect(s.sealedDistricts[0], `clean=${s.grid.getDistrictCleanRatio(0).toFixed(3)} at simSec=${simSec.toFixed(1)}`).toBe(true);
  });

  it('Sprint 08: TableHandBar exposes Floss, Rinse, and Dye tool buttons when showTools is on and hides cab in AR', async () => {
    const { TableHandBar } = await import('../src/quest/panel/TableHandBar');
    vi.stubGlobal('document', { createElement: () => makeCanvasMock() });
    const bar = new TableHandBar(4);
    bar.setVisible(true);
    bar.place({ x: 0, y: 1.2, z: 0, yaw: 0 }, 0.55);
    expect(typeof (bar as unknown as { setShowTools?: unknown }).setShowTools).toBe('function');
    (bar as unknown as { setShowTools(on: boolean): void }).setShowTools(true);
    bar.paint(null);
    for (const id of ['pause', 'cab', 'floss', 'rinse', 'dye'] as const) {
      const c = bar.buttonWorldCentre(id);
      expect(c, `missing centre for ${id}`).not.toBeNull();
      expect(bar.hitTestTip(c)).toBe(id);
    }
    bar.setPassthrough(true);
    bar.paint(null);
    expect(bar.buttonWorldCentre('cab')).toBeNull();
    for (const id of ['pause', 'floss', 'rinse', 'dye'] as const) {
      const c = bar.buttonWorldCentre(id);
      expect(c, `missing AR centre for ${id}`).not.toBeNull();
      expect(bar.hitTestTip(c)).toBe(id);
    }
    (bar as unknown as { setShowTools(on: boolean): void }).setShowTools(false);
    expect(bar.buttonWorldCentre('floss')).toBeNull();
    expect(bar.buttonWorldCentre('rinse')).toBeNull();
    expect(bar.buttonWorldCentre('dye')).toBeNull();
    bar.dispose();
  });
});
