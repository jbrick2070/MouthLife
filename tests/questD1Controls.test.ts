import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { CabControls, CONTROLS } from '../src/quest/cockpit/cabControls';
import { firstRunPauseLine, PAUSE_BUTTON } from '../src/quest/cockpit/cabPauseButton';
import { zipGuidanceFor } from '../src/quest/cockpit/unwedge';
import { DEFAULT_COMFORT_PREFS, type QuestComfortPrefs } from '../src/quest/comfortPrefs';
import {
  controlNames,
  formatDriveStick,
  formatMapButton,
  formatViewsButton,
} from '../src/quest/input/controlLabels';
import { QuestInput, SETTINGS_HOLD_MAX_TILT, SETTINGS_HOLD_SEC, XR_BUTTON } from '../src/quest/input/QuestInput';
import {
  createOneHandedState,
  InputRouter,
  mapOneHanded,
  VirtualPad,
  type RouterFrameLike,
  type RouterInputSourceLike,
} from '../src/quest/input/router';
import { FinalePlaques } from '../src/quest/finale/FinalePlaques';
import { buildPauseButtons, computePauseHitRects, drawPauseCard } from '../src/quest/panel/cards/pauseCard';
import { drawCitiesCard } from '../src/quest/panel/cards/citiesCard';
import { drawSettingsCard } from '../src/quest/panel/cards/settingsCard';
import { drawVictoryCard } from '../src/quest/panel/cards/victoryCard';
import { OverlayController } from '../src/quest/panel/overlayController';
import { UI_BUTTON, UI_CARD } from '../src/quest/panel/uiKit';
import { buildVictoryViewModel } from '../src/quest/panel/victoryModel';
import type { QuestMissionReport } from '../src/quest/run';

const IDENTITY_MAT = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);

function poseMatrix(x: number, y: number, z: number): Float32Array {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]);
}

function makeGamepad(opts?: { axes?: number[]; pressed?: Record<number, boolean | number> }) {
  const axes = opts?.axes ? [...opts.axes] : [0, 0, 0, 0];
  const buttons = Array.from({ length: 6 }, (_, i) => {
    const raw = opts?.pressed?.[i];
    if (typeof raw === 'number') return { pressed: raw > 0.5, value: raw };
    return { pressed: Boolean(raw), value: raw ? 1 : 0 };
  });
  return {
    mapping: 'xr-standard',
    axes,
    buttons,
    hapticActuators: [{ pulse: () => Promise.resolve(true) }],
  };
}

function makeController(
  handedness: 'left' | 'right',
  gamepad = makeGamepad(),
  spaces?: { ray?: unknown; grip?: unknown },
): RouterInputSourceLike {
  return {
    handedness,
    targetRayMode: 'tracked-pointer',
    targetRaySpace: spaces?.ray ?? { tag: `${handedness}-ray` },
    gripSpace: spaces?.grip ?? { tag: `${handedness}-grip` },
    gamepad,
    profiles: ['oculus-touch-v3'],
  };
}

function makeFrame(poses: Map<unknown, Float32Array>): RouterFrameLike {
  return {
    getPose(space: unknown) {
      const m = poses.get(space);
      return m ? { transform: { matrix: m } } : null;
    },
  };
}

function makeRecordingCanvas(): { ctx: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = [];
  const ctx = {
    font: '700 32px sans-serif',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    clearRect: () => undefined,
    fillRect: () => undefined,
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    quadraticCurveTo: () => undefined,
    bezierCurveTo: () => undefined,
    arc: () => undefined,
    arcTo: () => undefined,
    ellipse: () => undefined,
    strokeRect: () => undefined,
    setLineDash: () => undefined,
    translate: () => undefined,
    scale: () => undefined,
    rotate: () => undefined,
    closePath: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    clip: () => undefined,
    measureText: (s: string) => ({ width: s.length * 16 }),
    fillText: (text: string) => {
      texts.push(String(text));
    },
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}

describe('D1: Left-handed controller routing', () => {
  it('swaps drive/tool pads, haptics, grips, toolRay, and initial leadHand when left-handed', () => {
    const router = new InputRouter();
    router.setPrefs({ hand: 'left', oneHanded: false });

    const leftPad = makeGamepad({ axes: [0, 0, 0.85, 0], pressed: { [XR_BUTTON.primary]: true } });
    const rightPad = makeGamepad({ axes: [0, 0, -0.6, -0.9], pressed: { [XR_BUTTON.squeeze]: true } });
    const leftRay = { tag: 'L-ray' };
    const rightRay = { tag: 'R-ray' };
    const leftGrip = { tag: 'L-grip' };
    const rightGrip = { tag: 'R-grip' };
    const leftSrc = makeController('left', leftPad, { ray: leftRay, grip: leftGrip });
    const rightSrc = makeController('right', rightPad, { ray: rightRay, grip: rightGrip });
    const frame = makeFrame(
      new Map([
        [leftRay, poseMatrix(-0.3, 1.1, -0.4)],
        [rightRay, poseMatrix(0.3, 1.1, -0.4)],
        [leftGrip, poseMatrix(-0.25, 1.0, -0.35)],
        [rightGrip, poseMatrix(0.25, 1.0, -0.35)],
      ]),
    );

    router.beginFrame(1 / 72, true);
    const out = router.sample([leftSrc, rightSrc], frame, {}, IDENTITY_MAT);

    // Drive is now the RIGHT controller; Tool is now the LEFT controller.
    expect(out.drive?.axes[2]).toBeCloseTo(-0.6);
    expect(out.drive?.axes[3]).toBeCloseTo(-0.9);
    expect(out.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    expect(out.tool?.axes[2]).toBeCloseTo(0.85);
    expect(out.tool?.buttons[XR_BUTTON.primary].pressed).toBe(true);
    expect(out.hapticDrive).toBe(rightPad);
    expect(out.hapticTool).toBe(leftPad);
    expect(out.grips.drive?.position.x).toBeCloseTo(0.25);
    expect(out.grips.tool?.position.x).toBeCloseTo(-0.25);
    expect(router.leadingHand).toBe('left');
    expect(router.toolRay?.hand).toBe('left');
    expect(out.rays[0].hand).toBe('left');
    expect(out.rays[1].hand).toBe('right');
    expect(out.controllerCount).toBe(2);
    expect(out.soloHand).toBeNull();

    // Simultaneous trigger pull on both hands: tool hand (left) wins tiebreak.
    leftPad.buttons[XR_BUTTON.trigger] = { pressed: true, value: 1 };
    rightPad.buttons[XR_BUTTON.trigger] = { pressed: true, value: 1 };
    router.sample([leftSrc, rightSrc], frame, {}, IDENTITY_MAT);
    expect(router.leadingHand).toBe('left');
  });

  it('with one-handed off, a single present controller still drives its own half and reports controllerCount = 1', () => {
    const router = new InputRouter();
    router.setPrefs({ hand: 'right', oneHanded: false });
    const leftPad = makeGamepad({ axes: [0, 0, 0, -1] });
    const leftSrc = makeController('left', leftPad);
    const frame = makeFrame(new Map());

    router.beginFrame(1 / 72, true);
    const out = router.sample([leftSrc], frame, {}, IDENTITY_MAT);
    expect(out.drive?.axes[3]).toBeCloseTo(-1);
    expect(out.tool).toBeNull();
    expect(out.controllerCount).toBe(1);
    expect(out.soloHand).toBe('left');
  });
});

describe('D1: One-handed controller routing (every action from each single hand)', () => {
  for (const singleHand of ['right', 'left'] as const) {
    it(`executes every city-play action cleanly from the ${singleHand} controller alone`, () => {
      const router = new InputRouter();
      router.setPrefs({ hand: singleHand === 'left' ? 'right' : 'left', oneHanded: true });
      const qi = new QuestInput();
      qi.setView('cab');
      const pad = makeGamepad();
      const src = makeController(singleHand, pad);
      const raySpace = src.targetRaySpace!;
      const gripSpace = src.gripSpace!;
      const frame = makeFrame(
        new Map([
          [raySpace, poseMatrix(singleHand === 'left' ? -0.2 : 0.2, 1.1, -0.3)],
          [gripSpace, poseMatrix(singleHand === 'left' ? -0.2 : 0.2, 1.0, -0.3)],
        ]),
      );

      const stepFrame = (dt = 1 / 72, inCityPlay = true) => {
        router.beginFrame(dt, inCityPlay);
        const r = router.sample([src], frame, {}, IDENTITY_MAT);
        qi.sampleFrame({
          drive: r.drive,
          tool: r.tool,
          keys: null,
          head: { x: 0, y: 1.2, z: 0 },
          boardCentre: { x: 0, y: 0, z: 0 },
          aim: null,
          cabHeading: 0,
          dt,
        });
        return { routed: r, acts: qi.takeViewActions(), cmd: qi.command(dt) };
      };

      // Neutral frame first.
      let res = stepFrame();
      expect(res.routed.soloHand).toBe(singleHand);
      expect(res.routed.hapticDrive).toBe(pad);
      expect(res.routed.hapticTool).toBe(pad);
      expect(router.toolRay?.hand).toBe(singleHand);

      // 1. Drive (stick without grip).
      pad.axes[2] = 0;
      pad.axes[3] = -1;
      res = stepFrame();
      expect(res.routed.drive?.axes[3]).toBeCloseTo(-1);
      expect(res.routed.tool?.axes[2]).toBe(0);
      expect(res.cmd.moveX).toBeGreaterThan(0);

      // 2. Turn (grip + stick sideways -> snaps, never drives!).
      pad.buttons[XR_BUTTON.squeeze] = { pressed: true, value: 1 };
      pad.axes[2] = 0.9;
      pad.axes[3] = 0;
      res = stepFrame();
      expect(res.routed.drive?.axes[2]).toBe(0);
      expect(res.routed.drive?.axes[3]).toBe(0);
      expect(res.routed.tool?.axes[2]).toBeCloseTo(0.9);
      expect(res.acts.snap).toBe(1);
      pad.buttons[XR_BUTTON.squeeze] = { pressed: false, value: 0 };
      pad.axes[2] = 0;
      stepFrame();

      // 3. Scrub (trigger).
      pad.buttons[XR_BUTTON.trigger] = { pressed: true, value: 1 };
      res = stepFrame();
      expect(res.cmd.scrubHeld).toBe(true);
      pad.buttons[XR_BUTTON.trigger] = { pressed: false, value: 0 };
      res = stepFrame();
      expect(res.cmd.scrubHeld).toBe(false);

      // 4. Floss (A or X without grip).
      pad.buttons[XR_BUTTON.primary] = { pressed: true, value: 1 };
      res = stepFrame();
      expect(res.cmd.fireFlossRequested).toBe(true);
      expect(res.cmd.fireDiscloseRequested).toBe(false);
      pad.buttons[XR_BUTTON.primary] = { pressed: false, value: 0 };
      stepFrame();

      // 5. Dye Scan (grip + A or X).
      pad.buttons[XR_BUTTON.squeeze] = { pressed: true, value: 1 };
      pad.buttons[XR_BUTTON.primary] = { pressed: true, value: 1 };
      res = stepFrame();
      expect(res.cmd.fireDiscloseRequested).toBe(true);
      expect(res.cmd.fireFlossRequested).toBe(false);
      // Releasing grip while still holding primary MUST NOT fire Floss!
      pad.buttons[XR_BUTTON.squeeze] = { pressed: false, value: 0 };
      res = stepFrame();
      expect(res.cmd.fireFlossRequested).toBe(false);
      expect(res.cmd.fireDiscloseRequested).toBe(false);
      pad.buttons[XR_BUTTON.primary] = { pressed: false, value: 0 };
      stepFrame();

      // 6. Map (grip + B or Y).
      pad.buttons[XR_BUTTON.squeeze] = { pressed: true, value: 1 };
      pad.buttons[XR_BUTTON.secondary] = { pressed: true, value: 1 };
      res = stepFrame();
      expect(res.acts.map).toBe(true);
      expect(res.cmd.fireRinseRequested).toBe(false);
      expect(res.routed.pauseRequest).toBe(false);
      // Releasing grip while still holding secondary, then releasing secondary MUST NOT fire Surge or Pause!
      pad.buttons[XR_BUTTON.squeeze] = { pressed: false, value: 0 };
      res = stepFrame(0.8);
      expect(res.routed.pauseRequest).toBe(false);
      pad.buttons[XR_BUTTON.secondary] = { pressed: false, value: 0 };
      res = stepFrame();
      expect(res.cmd.fireRinseRequested).toBe(false);

      // 7. Surge (tap B or Y: fires on release under 0.65 s, not on press!).
      pad.buttons[XR_BUTTON.secondary] = { pressed: true, value: 1 };
      res = stepFrame(0.2);
      expect(res.cmd.fireRinseRequested).toBe(false);
      expect(res.routed.pauseRequest).toBe(false);
      pad.buttons[XR_BUTTON.secondary] = { pressed: false, value: 0 };
      res = stepFrame(0.02);
      expect(res.cmd.fireRinseRequested).toBe(true);
      expect(res.routed.pauseRequest).toBe(false);
      // One-frame pulse clears next frame.
      res = stepFrame(0.02);
      expect(res.cmd.fireRinseRequested).toBe(false);

      // 8. Pause (hold B or Y >= 0.65 s EVEN WHILE TILTING STICK > SETTINGS_HOLD_MAX_TILT!).
      pad.axes[3] = -(SETTINGS_HOLD_MAX_TILT + 0.5);
      pad.buttons[XR_BUTTON.secondary] = { pressed: true, value: 1 };
      res = stepFrame(SETTINGS_HOLD_SEC * 0.5);
      expect(res.routed.pauseRequest).toBe(false);
      expect(res.acts.menu).toBe(false);
      res = stepFrame(SETTINGS_HOLD_SEC * 0.6);
      expect(res.routed.pauseRequest).toBe(true);
      expect(res.routed.drive?.buttons[XR_BUTTON.thumbstick].pressed).toBe(false);
      // Holding further does not re-fire Pause, and releasing does NOT fire Surge!
      res = stepFrame(0.2);
      expect(res.routed.pauseRequest).toBe(false);
      pad.buttons[XR_BUTTON.secondary] = { pressed: false, value: 0 };
      pad.axes[3] = 0;
      res = stepFrame(0.02);
      expect(res.cmd.fireRinseRequested).toBe(false);

      // 9. Full speed (stick click latches drive.squeeze on/off, never sets drive.thumbstick!).
      pad.buttons[XR_BUTTON.thumbstick] = { pressed: true, value: 1 };
      res = stepFrame(1.0); // even a long stick click must NOT open QuestInput's menu hold!
      expect(res.routed.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
      expect(res.routed.drive?.buttons[XR_BUTTON.thumbstick].pressed).toBe(false);
      expect(res.acts.menu).toBe(false);
      pad.buttons[XR_BUTTON.thumbstick] = { pressed: false, value: 0 };
      res = stepFrame();
      expect(res.routed.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true); // stays latched!
      // Second click toggles Full speed off.
      pad.buttons[XR_BUTTON.thumbstick] = { pressed: true, value: 1 };
      res = stepFrame();
      expect(res.routed.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(false);
      pad.buttons[XR_BUTTON.thumbstick] = { pressed: false, value: 0 };
      stepFrame();
    });
  }

  it('passes B/Y straight through in flights and cards (!inCityPlay), never double-fires on return, and clears latches when hand leaves', () => {
    const state = createOneHandedState();
    const drive = new VirtualPad();
    const tool = new VirtualPad();
    const pad = makeGamepad();

    // Neutral start.
    mapOneHanded(pad, state, 0.016, true, drive, tool);

    // Outside city play (flight: "Hold B to skip"): B stays continuously pressed in tool.secondary.
    pad.buttons[XR_BUTTON.secondary] = { pressed: true, value: 1 };
    let pause = mapOneHanded(pad, state, 0.4, false, drive, tool);
    expect(pause).toBe(false);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(true);
    pause = mapOneHanded(pad, state, 0.4, false, drive, tool);
    expect(pause).toBe(false);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(true);

    // Returning to city play while B is still held MUST suppress it until released (no Surge or Pause).
    pause = mapOneHanded(pad, state, 0.8, true, drive, tool);
    expect(pause).toBe(false);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);
    pad.buttons[XR_BUTTON.secondary] = { pressed: false, value: 0 };
    mapOneHanded(pad, state, 0.016, true, drive, tool);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);

    // Latch Full speed & start holding B, then lose the hand: nothing sticks and no Surge fires.
    pad.buttons[XR_BUTTON.thumbstick] = { pressed: true, value: 1 };
    mapOneHanded(pad, state, 0.016, true, drive, tool);
    expect(drive.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    pad.buttons[XR_BUTTON.thumbstick] = { pressed: false, value: 0 };
    pad.buttons[XR_BUTTON.secondary] = { pressed: true, value: 1 };
    mapOneHanded(pad, state, 0.1, true, drive, tool);

    // Hand leaves!
    mapOneHanded(null, state, 0.016, true, drive, tool);
    expect(drive.buttons[XR_BUTTON.squeeze].pressed).toBe(false);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);

    // Hand returns with secondary & stickClick already held: suppressed until released!
    pad.buttons[XR_BUTTON.thumbstick] = { pressed: true, value: 1 };
    pad.buttons[XR_BUTTON.secondary] = { pressed: true, value: 1 };
    pause = mapOneHanded(pad, state, 0.8, true, drive, tool);
    expect(pause).toBe(false);
    expect(drive.buttons[XR_BUTTON.squeeze].pressed).toBe(false);
    pad.buttons[XR_BUTTON.secondary] = { pressed: false, value: 0 };
    mapOneHanded(pad, state, 0.016, true, drive, tool);
    expect(tool.buttons[XR_BUTTON.secondary].pressed).toBe(false);
  });

  it('uses prefs.hand when both controllers are present in one-handed mode, and releaseLatches() clears full speed', () => {
    const router = new InputRouter();
    const leftPad = makeGamepad({ axes: [0, 0, -0.8, 0] });
    const rightPad = makeGamepad({ axes: [0, 0, 0.7, 0], pressed: { [XR_BUTTON.thumbstick]: true } });
    const leftSrc = makeController('left', leftPad);
    const rightSrc = makeController('right', rightPad);
    const frame = makeFrame(new Map());

    // Neutral start with right preferred.
    router.setPrefs({ hand: 'right', oneHanded: true });
    rightPad.buttons[XR_BUTTON.thumbstick] = { pressed: false, value: 0 };
    router.beginFrame(1 / 72, true);
    let out = router.sample([leftSrc, rightSrc], frame, {}, IDENTITY_MAT);
    expect(out.soloHand).toBe('right');
    expect(out.drive?.axes[2]).toBeCloseTo(0.7);

    // Click stick -> latches full speed; releaseLatches() clears it.
    rightPad.buttons[XR_BUTTON.thumbstick] = { pressed: true, value: 1 };
    out = router.sample([leftSrc, rightSrc], frame, {}, IDENTITY_MAT);
    expect(out.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(true);
    router.releaseLatches();
    out = router.sample([leftSrc, rightSrc], frame, {}, IDENTITY_MAT);
    expect(out.drive?.buttons[XR_BUTTON.squeeze].pressed).toBe(false);

    // Switch preference to left with both present -> uses left controller.
    router.setPrefs({ hand: 'left', oneHanded: true });
    out = router.sample([leftSrc, rightSrc], frame, {}, IDENTITY_MAT);
    expect(out.soloHand).toBe('left');
    expect(out.drive?.axes[2]).toBeCloseTo(-0.8);
  });
});

describe('D1: CabControls.setHanded swaps stick, lever, and glove thumbs while keeping clearance', () => {
  it('swaps mesh positions and mirrors glove thumbs without mutating CONTROLS, stays clear of Pause button, and disposes cleanly', () => {
    const mat = new THREE.MeshBasicMaterial();
    const c = new CabControls(mat);

    const centroidX = (mesh: THREE.Mesh) => {
      const pos = mesh.geometry.getAttribute('position');
      let sum = 0;
      for (let i = 0; i < pos.count; i++) sum += pos.getX(i);
      return sum / pos.count;
    };

    expect(c.isLeftHanded).toBe(false);
    expect(c.stick.position.x).toBeCloseTo(CONTROLS.stick.x);
    expect(c.lever.position.x).toBeCloseTo(CONTROLS.lever.x);
    // D4: Gloves are separate meshes; right-handed drive glove is left hand (thumb +x -> centroid > 0), tool glove is right hand (thumb -x -> centroid < 0).
    expect(centroidX(c.gloveDrive)).toBeGreaterThan(0);
    expect(centroidX(c.gloveTool)).toBeLessThan(0);

    const origDriveGloveGeo = c.gloveDrive.geometry;
    const origToolGloveGeo = c.gloveTool.geometry;
    let origDisposed = 0;
    origDriveGloveGeo.addEventListener('dispose', () => origDisposed++);
    origToolGloveGeo.addEventListener('dispose', () => origDisposed++);

    c.setHanded(true);
    expect(c.isLeftHanded).toBe(true);
    expect(origDisposed).toBe(2);
    expect(c.stick.position.x).toBeCloseTo(CONTROLS.lever.x);
    expect(c.lever.position.x).toBeCloseTo(CONTROLS.stick.x);
    // Left-handed: drive glove on right is right hand (centroid < 0), tool glove on left is left hand (centroid > 0).
    expect(centroidX(c.gloveDrive)).toBeLessThan(0);
    expect(centroidX(c.gloveTool)).toBeGreaterThan(0);
    // CONTROLS constants remain untouched.
    expect(CONTROLS.stick.x).toBe(-0.4);
    expect(CONTROLS.lever.x).toBe(0.4);

    // Check left-handed lever clearance from the dash Pause button at every pull angle!
    const p = new THREE.Vector3();
    let minDistToPause = Infinity;
    for (const scrubbing of [false, true]) {
      for (let k = 0; k < 30; k++) c.update(1 / 72, { x: 0, y: 0 }, scrubbing);
      c.group.updateMatrixWorld(true);
      const pos = c.lever.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(c.lever.matrixWorld);
        minDistToPause = Math.min(minDistToPause, p.distanceTo(PAUSE_BUTTON.centre));
      }
    }
    // Lever & glove stay well outside Pause button's rim outer radius (0.032 m) with > 6 cm to spare.
    expect(minDistToPause).toBeGreaterThan(PAUSE_BUTTON.rimOuterRadius + 0.06);

    c.dispose();
  });
});

describe('D1: Control labels and Pause one-handed offer', () => {
  it('names the exact button the player really holds across right, left, and one-handed modes', () => {
    const r2 = controlNames({ hand: 'right', oneHanded: false });
    const l2 = controlNames({ hand: 'left', oneHanded: false });
    const r1 = controlNames({ hand: 'right', oneHanded: true, soloHand: 'right' });
    const l1 = controlNames({ hand: 'right', oneHanded: true, soloHand: 'left' });

    // Cached objects (zero allocations).
    expect(controlNames({ hand: 'left', oneHanded: false })).toBe(l2);
    expect(controlNames({ hand: 'right', oneHanded: true, soloHand: 'left' })).toBe(l1);

    expect(r2).toMatchObject({ confirm: 'A', floss: 'A', back: 'B', skip: 'B', views: 'X', map: 'Y', driveStick: 'Left Stick' });
    expect(l2).toMatchObject({ confirm: 'X', floss: 'X', back: 'Y', skip: 'Y', views: 'A', map: 'B', driveStick: 'Right Stick' });
    expect(r1).toMatchObject({ confirm: 'A', floss: 'A', back: 'B', skip: 'B', views: 'Grip + A', map: 'Grip + B', driveStick: 'Stick', pauseButton: 'B' });
    expect(l1).toMatchObject({ confirm: 'X', floss: 'X', back: 'Y', skip: 'Y', views: 'Grip + X', map: 'Grip + Y', driveStick: 'Stick', pauseButton: 'Y' });
    expect(formatDriveStick(l2)).toBe('Right Stick');
    expect(formatViewsButton(l1)).toBe('Grip + X');
    expect(formatMapButton(r1)).toBe('Grip + B');

    // First-run pause hint matches actual pause gesture.
    expect(firstRunPauseLine(r2)).toContain('left stick');
    expect(firstRunPauseLine(l2)).toContain('right stick');
    expect(firstRunPauseLine(r1)).toContain('Hold B');
    expect(firstRunPauseLine(l1)).toContain('Hold Y');

    // Unwedge Floss Zip prompt uses actual floss letter.
    const alley = plaqueCityCartridge.interdentalAlleys[0];
    const readyX = zipGuidanceFor(
      { x: alley.endpointA.x, z: alley.endpointA.z },
      0,
      plaqueCityCartridge.interdentalAlleys,
      [],
      0,
      false,
      false,
      l2.floss,
    );
    expect(readyX?.prompt).toBe('Press X to Floss Zip!');

    // Card footers and Back button labels reflect left-handed & one-handed controls.
    const pauseRec = makeRecordingCanvas();
    drawPauseCard(pauseRec.ctx, {
      cityId: 'world_1',
      cityTitle: 'Toronto',
      buttons: buildPauseButtons({ oneHandedOffer: true }),
      confirmRestart: false,
      selectedIndex: 0,
      textSize: 1,
      highContrast: false,
      controlNames: l2,
    });
    expect(pauseRec.texts.some((t) => t.includes('Right Stick + X') && t.includes('Y to resume'))).toBe(true);

    const settingsRec = makeRecordingCanvas();
    drawSettingsCard(settingsRec.ctx, {
      tab: 'play',
      rows: [],
      selectedIndex: 0,
      textSize: 1,
      highContrast: false,
      controlNames: l2,
    });
    expect(settingsRec.texts).toContain('Back  [Y]');
    expect(settingsRec.texts.some((t) => t.includes('Stick + X') && t.includes('Y: Back'))).toBe(true);

    const citiesRec = makeRecordingCanvas();
    drawCitiesCard(citiesRec.ctx, {
      items: [],
      sparkleSummary: '',
      selectedIndex: 0,
      textSize: 1,
      highContrast: false,
      controlNames: l1,
    });
    expect(citiesRec.texts).toContain('Back  [Y]');
    expect(citiesRec.texts.some((t) => t.includes('Stick + X') && t.includes('Y to go Back'))).toBe(true);

    // Victory model & card hints.
    const report: QuestMissionReport = {
      worldId: 'world_1',
      mode: 'ARCADE',
      won: true,
      nextWorldId: 'world_2',
      bonusRescueIons: 0,
      newBest: true,
      campaignMastered: false,
      justMastered: false,
      unlockedHistoryNoteId: null,
      unlockedUpgradeNames: [],
      breakdown: {
        restorationPts: 5000,
        techniquePts: 1500,
        ecologyPts: 2500,
        parTimePts: 1000,
        totalScore: 10000,
        grade: 'S',
        cleanlinessPct: 96,
        sitesRestored: 10,
        sitesTotal: 10,
        elapsedSec: 120,
        ionsEarned: 35,
      },
    };
    const vm = buildVictoryViewModel(
      report,
      { id: 'world_1', label: 'Toronto' },
      [{ id: 'world_1', label: 'Toronto' }, { id: 'world_2', label: 'New Orleans' }],
      true,
      true,
      ['pristine', 'empty', 'empty', 'empty', 'empty'],
      true,
      l2,
    );
    expect(vm.buttons[0].hint).toBe('X');
    expect(vm.moreButtons?.find((b) => b.id === 'finale')?.hint).toBe('A');
    expect(vm.moreButtons?.find((b) => b.id === 'view')?.hint).toBe('B');
    expect(vm.moreButtons?.find((b) => b.id === 'back')?.hint).toBe('Y');

    const victoryRec = makeRecordingCanvas();
    drawVictoryCard(victoryRec.ctx, {
      vm,
      view: 'result',
      moreOpen: true,
      armProgress: 1,
      selectedIndex: 0,
      reveal01: 1,
      litStars: 5,
      hasTrophyBeside: false,
      textSize: 1,
      highContrast: false,
      controlNames: l2,
    });
    expect(victoryRec.texts.some((t) => t.includes('X or Trigger') && t.includes('Y to go Back'))).toBe(true);

    // FinalePlaques reflects left-handed and one-handed labels.
    const savedDoc = globalThis.document;
    const plaqueTexts: string[] = [];
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 1280,
        height: 720,
        getContext: () => ({
          ...makeRecordingCanvas().ctx,
          fillText: (s: string) => plaqueTexts.push(String(s)),
        }),
      }),
    };
    try {
      const plaques = new FinalePlaques(0, ['pristine', 'empty', 'empty', 'empty', 'empty'], 4, () => 1000);
      plaques.updateCityHud(0, false, 'ride', true, 0, true, l1);
      expect(plaqueTexts.some((t) => t.includes('X or Trigger') && t.includes('Grip + X'))).toBe(true);
      expect(plaqueTexts).toContain('Hold Y to skip');
      plaques.dispose();
    } finally {
      (globalThis as unknown as { document: unknown }).document = savedDoc;
    }
  });

  it('offers one-handed play on Pause when one controller is present with one-handed off, fits 6 buttons >= 96 px, and turns it on', () => {
    // Layout with both oneHandedOffer and homeAvailable (6 buttons): all >= 96 px high, >= 16 px gaps, clear of footer.
    const sixBtns = buildPauseButtons({ oneHandedOffer: true, homeAvailable: true });
    expect(sixBtns.map((b) => b.id)).toEqual(['resume', 'oneHanded', 'restart', 'cities', 'settings', 'home']);
    const rects = computePauseHitRects(sixBtns.length, false);
    expect(rects).toHaveLength(6);
    for (let i = 0; i < rects.length; i++) {
      expect(rects[i].h).toBeGreaterThanOrEqual(UI_BUTTON.minHeight);
      expect(rects[i].y + rects[i].h).toBeLessThanOrEqual(992);
      if (i > 0) expect(rects[i].y - (rects[i - 1].y + rects[i - 1].h)).toBeGreaterThanOrEqual(UI_BUTTON.minGap);
    }
    expect(UI_CARD.py).toBeGreaterThan(992);

    // OverlayController integration: activating 'oneHanded' turns comfortPrefs.oneHanded on and removes the offer.
    let comfort: QuestComfortPrefs = { ...DEFAULT_COMFORT_PREFS, oneHanded: false };
    const ctrl = new OverlayController({
      card: {
        hide: () => undefined,
        hitTest: () => null,
        showPause: () => undefined,
        showVictory: () => undefined,
        showSettings: () => undefined,
        showCities: () => undefined,
      },
      getPlayableCities: () => [{ id: 'world_1', label: 'Toronto' }],
      getFallbackCityId: () => 'world_1',
      getCurrentCity: () => ({ id: 'world_1', title: 'Toronto', museumMode: false }),
      getComfortPrefs: () => comfort,
      applyComfortPrefs: (next) => {
        comfort = { ...next };
      },
      getStageLook: () => 'classic',
      toggleAndSaveStageLook: () => undefined,
      isMuted: () => false,
      setMuted: () => undefined,
      getSave: () => createDefaultSave(),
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
      shouldOfferOneHanded: () => !comfort.oneHanded,
      onStateChange: () => undefined,
    });

    ctrl.openPause(0);
    expect(ctrl.activePauseButtons.some((b) => b.id === 'oneHanded')).toBe(true);
    ctrl.executePauseAction('oneHanded', true);
    expect(comfort.oneHanded).toBe(true);
    expect(ctrl.activePauseButtons.some((b) => b.id === 'oneHanded')).toBe(false);
  });

  it('holding B for the one-handed pause opens Pause and never closes it while held (with or without releaseLatches)', () => {
    for (const callReleaseLatches of [false, true]) {
      const state = createOneHandedState();
      const drive = new VirtualPad();
      const tool = new VirtualPad();
      const heldB = makeGamepad({ pressed: { [XR_BUTTON.secondary]: true } });
      const openPad = makeGamepad();
      let ctrlOpen = false;
      const ctrl = new OverlayController({
        card: {
          hide: () => { ctrlOpen = false; },
          hitTest: () => null,
          showPause: () => { ctrlOpen = true; },
          showVictory: () => { ctrlOpen = true; },
          showSettings: () => { ctrlOpen = true; },
          showCities: () => { ctrlOpen = true; },
        },
        getPlayableCities: () => [{ id: 'world_1', label: 'Toronto' }],
        getFallbackCityId: () => 'world_1',
        getCurrentCity: () => ({ id: 'world_1', title: 'Toronto', museumMode: false }),
        getComfortPrefs: () => ({ ...DEFAULT_COMFORT_PREFS, oneHanded: true }),
        applyComfortPrefs: () => undefined,
        getStageLook: () => 'classic',
        toggleAndSaveStageLook: () => undefined,
        isMuted: () => false,
        setMuted: () => undefined,
        getSave: () => createDefaultSave(),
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
        onStateChange: () => undefined,
      });

      const dt = 1 / 60;
      // Prime state with an unpressed frame first (otherwise initial held B is suppressed as already-down on attach).
      mapOneHanded(openPad, state, dt, true, drive, tool);
      let pauseReq = false;
      const steps = Math.ceil((SETTINGS_HOLD_SEC + 0.05) / dt);
      for (let i = 0; i < steps; i++) {
        pauseReq = mapOneHanded(heldB, state, dt, true, drive, tool);
        if (pauseReq && !ctrl.isOpen) {
          ctrl.openPause(0.25, false);
          if (callReleaseLatches) {
            state.secondaryMode = 'suppressed';
            state.secondaryHoldSec = 0;
            state.secondaryPauseFired = false;
          }
          break;
        }
      }
      expect(ctrl.mode).toBe('pause');

      // Keep holding B past the arming delay: Pause MUST stay open and visible!
      for (let i = 0; i < 30; i++) {
        mapOneHanded(heldB, state, dt, false, drive, tool);
        const bDown = Boolean(tool.buttons[XR_BUTTON.secondary].pressed);
        expect(bDown).toBe(false);
        ctrl.step({
          dt,
          presenting: true,
          away: false,
          reducedMotion: false,
          ray: null,
          levels: { a: false, b: bDown, x: false, y: false, trigger: false, stickY: 0, stickX: 0 },
        });
        expect(ctrl.mode).toBe('pause');
        expect(ctrlOpen).toBe(true);
      }

      // Release B, wait a frame, then press B again: now Pause closes cleanly.
      mapOneHanded(openPad, state, dt, false, drive, tool);
      ctrl.step({
        dt,
        presenting: true,
        away: false,
        reducedMotion: false,
        ray: null,
        levels: { a: false, b: false, x: false, y: false, trigger: false, stickY: 0, stickX: 0 },
      });
      mapOneHanded(heldB, state, dt, false, drive, tool);
      expect(Boolean(tool.buttons[XR_BUTTON.secondary].pressed)).toBe(true);
      ctrl.step({
        dt,
        presenting: true,
        away: false,
        reducedMotion: false,
        ray: null,
        levels: { a: false, b: true, x: false, y: false, trigger: false, stickY: 0, stickX: 0 },
      });
      expect(ctrl.mode).toBe('none');
    }
  });
});
