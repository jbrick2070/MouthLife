import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MAP_FADE_SEC } from '../src/quest/cockpit/viewSwitch';
import { headInCartridge } from '../src/quest/input/aim';
import { QuestInput, XR_BUTTON, type InputSample, type KeyLevels, type PadLike } from '../src/quest/input/QuestInput';
import { PlayClock } from '../src/quest/playClock';
import {
  applyCabPose,
  applyRigPose,
  cabRigPose,
  cartridgeToRoom,
  DEFAULT_TABLE_CALIB,
  fitTable,
  roomToCartridge,
  standFor,
  tableRigPose,
  type TableCalibration,
  type Vec3,
} from '../src/quest/rig';
import {
  BLURRED_PAUSE_LINE,
  CONTROLLER_PROMPT_DELAY_SEC,
  exitedStatus,
  LOOK_PINCH_START_LINE,
  NO_CONTROLLER_LINE,
  RecenterFade,
  reentryView,
  SessionLife,
  sessionLifePauseReasons,
  sessionLifeSnapshot,
} from '../src/quest/sessionLife';

const pad = (axes: number[] = [0, 0, 0, 0], down: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
});
const CENTRE: Vec3 = { x: 32, y: 0, z: 16 };
const NO_KEYS: KeyLevels = { stickX: 0, stickY: 0, scrub: false, floss: false, surge: false, scan: false };

describe('Q3c.1 SessionLife pause state machine', () => {
  it('starts unpaused in desktop preview, parks through startup until ready + visible + pose', () => {
    const life = new SessionLife();
    expect(life.isPaused).toBe(false);
    expect(life.pauseNotice).toBeNull();

    life.onStartRequest();
    expect(life.isPaused).toBe(true);
    expect(sessionLifePauseReasons(life)).toEqual(['starting']);

    life.onSessionCreated('visible');
    expect(life.isPaused).toBe(true);
    expect(life.onPresentingFrame(true)).toBe(false); // still starting (beginXrSession in progress)

    life.onSessionReady();
    expect(life.isPaused).toBe(true);
    expect(sessionLifePauseReasons(life)).toEqual(['awaiting-pose']);
    expect(life.onPresentingFrame(false)).toBe(false); // no viewer pose yet
    expect(life.isPaused).toBe(true);

    // First visible frame with a viewer pose unparks the run.
    expect(life.onPresentingFrame(true)).toBe(true);
    expect(life.isPaused).toBe(false);
    expect(sessionLifePauseReasons(life)).toEqual([]);
    expect(sessionLifeSnapshot(life).paused).toBe(false);
  });

  it('pauses on visible-blurred and hidden, and resumes on the first visible frame with a pose', () => {
    const life = new SessionLife();
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionReady();
    life.onPresentingFrame(true);

    life.onVisibilityChange('visible-blurred');
    expect(life.isPaused).toBe(true);
    expect(life.isBlurred).toBe(true);
    expect(life.pauseNotice).toBe(BLURRED_PAUSE_LINE);

    life.onVisibilityChange('hidden');
    expect(life.isPaused).toBe(true);
    expect(life.isBlurred).toBe(false);
    expect(life.pauseNotice).toBeNull();

    life.onVisibilityChange('visible');
    expect(life.isPaused).toBe(true);
    expect(life.onPresentingFrame(false)).toBe(false);
    expect(life.isPaused).toBe(true);
    expect(life.onPresentingFrame(true)).toBe(true);
    expect(life.isPaused).toBe(false);
    expect(life.pauseNotice).toBeNull();
  });

  it('pauses on post-start pose loss and preserves a played run if the session ends during the gap', () => {
    const life = new SessionLife();
    life.onStartRequest();
    life.onSessionCreated();
    life.onSessionReady();
    expect(life.onPresentingFrame(true)).toBe(true);

    expect(life.onPresentingFrame(false)).toBe(true);
    expect(sessionLifePauseReasons(life)).toEqual(['awaiting-pose']);
    expect(life.onPresentingFrame(false)).toBe(false);
    expect(life.isPaused).toBe(true);

    expect(life.onPresentingFrame(true)).toBe(true);
    expect(life.isPaused).toBe(false);
    life.onPresentingFrame(false);
    life.onSessionEnd();
    expect(sessionLifePauseReasons(life)).toEqual(['exited']);
  });

  it('keeps the run parked across session exit, refused second requestSession, and setup until new visible pose arrives', () => {
    const life = new SessionLife();
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionReady();
    life.onPresentingFrame(true);

    // Exit session: parked in its own exited pause state.
    life.onSessionEnd();
    expect(life.isExited).toBe(true);
    expect(life.isPaused).toBe(true);
    expect(sessionLifePauseReasons(life)).toEqual(['exited']);

    // Second requestSession fails: run stays parked (not lost or resumed).
    life.onStartRequest();
    expect(life.isPaused).toBe(true);
    life.onStartFailed();
    expect(life.isExited).toBe(true);
    expect(life.isPaused).toBe(true);
    expect(sessionLifePauseReasons(life)).toEqual(['exited']);

    // Retry succeeds, starting blurred: stays paused until visible + pose.
    life.onStartRequest();
    life.onSessionCreated('visible-blurred');
    life.onSessionReady();
    expect(life.onPresentingFrame(true)).toBe(false);
    expect(life.isPaused).toBe(true);

    life.onVisibilityChange('visible');
    expect(life.onPresentingFrame(false)).toBe(false);
    expect(life.isPaused).toBe(true);

    expect(life.onPresentingFrame(true)).toBe(true);
    expect(life.isExited).toBe(false);
    expect(life.isPaused).toBe(false);
  });

  it('re-entry view policy keeps cab in normal VR, keeps table if chosen or under Reduce Motion, and uses table in passthrough', () => {
    expect(reentryView('cab', false, 'immersive-vr')).toBe('cab');
    expect(reentryView('table', false, 'immersive-vr')).toBe('table');
    expect(reentryView('cab', true, 'immersive-vr')).toBe('table');
    expect(reentryView('cab', false, 'immersive-ar')).toBe('table');
    expect(reentryView('table', false, 'immersive-ar')).toBe('table');
  });

  it('exitedStatus reports paused state and friendly error when re-entry fails', () => {
    expect(exitedStatus({ vr: true, ar: true })).toContain('Run paused');
    expect(exitedStatus({ vr: true, ar: false })).toContain('Enter VR');
    const err = new DOMException('refused', 'NotAllowedError');
    const msg = exitedStatus({ vr: true, ar: false }, err);
    expect(msg).toMatch(/^Run paused\./);
    expect(msg).toContain('did not allow');
  });

  it('a first session that ends before its first posed frame is a failed start, not a parked run', () => {
    const life = new SessionLife();
    // Setup throws after requestSession resolved: startSession ends the session, onSessionEnd runs.
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionEnd();
    expect(life.isExited).toBe(false);
    expect(life.isPaused).toBe(false);
    expect(sessionLifePauseReasons(life)).toEqual([]);
    // Ended after setup but before a visible pose: still never ran.
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionReady();
    life.onSessionEnd();
    expect(life.isExited).toBe(false);
  });

  it('a failed setup after a real session keeps the earlier run parked', () => {
    const life = new SessionLife();
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionReady();
    expect(life.onPresentingFrame(true)).toBe(true);
    life.onSessionEnd();
    expect(life.isExited).toBe(true);
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionEnd(); // setup failed this time
    expect(life.isExited).toBe(true);
    expect(sessionLifePauseReasons(life)).toEqual(['exited']);
  });
});

describe('Q3c.1 RecenterFade (150 ms comfort fade without Y)', () => {
  it('covers the reset frame at level 1, then fades smoothly to 0 over MAP_FADE_SEC', () => {
    const fade = new RecenterFade();
    expect(fade.active).toBe(false);
    expect(fade.level).toBe(0);

    fade.trigger();
    expect(fade.active).toBe(true);
    // First frame stays fully closed (covers the instant reference-space shift).
    expect(fade.frame(1 / 72)).toBe(1);
    expect(fade.phase).toBe('closed');

    // Subsequent frames fade smoothly from 1 to 0 over MAP_FADE_SEC (0.15 s).
    const dt = 1 / 72;
    const levels: number[] = [];
    for (let i = 0; i < 20; i++) levels.push(fade.frame(dt));
    expect(levels[0]).toBeLessThan(1);
    expect(levels[0]).toBeGreaterThan(0.8);
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeLessThanOrEqual(levels[i - 1]);
    expect(levels.at(-1)).toBe(0);
    expect(fade.phase).toBe('idle');
    // Roughly MAP_FADE_SEC / dt (~11 frames) to open.
    const openAt = levels.findIndex((l) => l === 0);
    expect((openAt + 1) * dt).toBeGreaterThanOrEqual(MAP_FADE_SEC - 1e-9);
    expect((openAt + 1) * dt).toBeLessThanOrEqual(MAP_FADE_SEC + dt + 1e-9);
  });

  it('stays closed across a >150 ms tracking gap (calibrated=false) until the calibrated pose is drawn once', () => {
    const fade = new RecenterFade();
    fade.trigger();
    const dt = 1 / 60;
    // 18 frames = 300 ms (> 2x MAP_FADE_SEC) with no viewer pose: fade MUST remain fully closed at 1.
    for (let i = 0; i < 18; i++) {
      expect(fade.frame(dt, false)).toBe(1);
      expect(fade.phase).toBe('closed');
    }
    // Tracking returns and calibrates: first calibrated frame draws fully covered at 1, then eases open.
    expect(fade.frame(dt, true)).toBe(1);
    expect(fade.phase).toBe('closed');
    const next = fade.frame(dt, true);
    expect(next).toBeLessThan(1);
    expect(next).toBeGreaterThan(0.8);
    expect(fade.phase).toBe('in');
  });
});

describe('Q3c.1 Table recenter rig maths', () => {
  const board = { min: { x: 0, y: 0, z: 0 }, max: { x: 64, y: 3, z: 32 } };
  const fit = fitTable(board, 0.74);

  it('at default origin calibration matches the uncalibrated rig pose bit for bit', () => {
    const stand = standFor(fit, 0);
    const pose = tableRigPose(fit, stand, DEFAULT_TABLE_CALIB);
    expect(pose.rigYaw).toBe(0);
    expect(pose.roomYaw).toBe(0);
    expect(pose.rigPosition).toEqual(roomToCartridge(fit, stand));
    expect(pose.roomPosition).toEqual({ x: 0, y: 0, z: -stand.z });
  });

  it('fits the table in front of a displaced, turned head while keeping room/board locked to cartridge identity', () => {
    const stand = standFor(fit, 0);
    const calib: TableCalibration = { x: 0.55, y: 1.35, z: -0.4, yaw: 0.65 };
    const rig = new THREE.Group();
    const room = new THREE.Group();
    rig.add(room);
    applyRigPose(rig, room, fit, stand, calib);
    rig.updateMatrixWorld(true);

    // 1. Every room point (the table surface corners) still lands at exact roomToCartridge(fit, q).
    for (const q of [
      { x: 0, y: fit.tableHeight, z: 0 },
      { x: 0.4, y: fit.tableHeight, z: -0.25 },
      { x: -0.35, y: 0, z: 0.3 },
    ]) {
      const world = new THREE.Vector3(q.x, q.y, q.z).applyMatrix4(room.matrixWorld);
      const want = roomToCartridge(fit, q);
      expect(world.x).toBeCloseTo(want.x, 6);
      expect(world.y).toBeCloseTo(want.y, 6);
      expect(world.z).toBeCloseTo(want.z, 6);
    }

    // 2. The calibrated head in reference space lands at `stand` in cartridge space, looking straight north (-z).
    const viewerMat = new THREE.Matrix4().makeRotationY(calib.yaw).setPosition(calib.x, calib.y, calib.z);
    const headWorld = headInCartridge(rig.matrixWorld.elements, viewerMat.elements);
    const wantHead = roomToCartridge(fit, { x: stand.x, y: calib.y, z: stand.z });
    expect(headWorld.x).toBeCloseTo(wantHead.x, 6);
    expect(headWorld.y).toBeCloseTo(wantHead.y, 6);
    expect(headWorld.z).toBeCloseTo(wantHead.z, 6);

    const headFwd = new THREE.Vector3(0, 0, -1).applyMatrix4(new THREE.Matrix4().extractRotation(viewerMat)).applyMatrix4(new THREE.Matrix4().extractRotation(rig.matrixWorld));
    expect(headFwd.x).toBeCloseTo(0, 6);
    expect(headFwd.z).toBeCloseTo(-1, 6);

    // 3. Switching back to cab clears room.rotation cleanly.
    const cabPose = cabRigPose({ x: 10, y: 1.5, z: 16 }, 0, { x: 0, y: 1.2, z: 0, yaw: 0 }, 1);
    applyCabPose(rig, room, cabPose);
    expect(room.rotation.y).toBe(0);
    expect(cartridgeToRoom(fit, roomToCartridge(fit, { x: 0, y: 0.74, z: 0 })).y).toBeCloseTo(0.74, 6);
  });
});

describe('Q3c.1 Neutral gate across pause/resume with absent controllers', () => {
  it('blocks held stick, grip, scrub and snap even when controllers are absent on the first resumed frames', () => {
    const clock = new PlayClock();
    clock.input.setView('cab');
    const heldAll: InputSample = {
      left: pad([0, 0, 0, -1], [XR_BUTTON.squeeze]),
      right: pad([0, 0, 1, 0], [XR_BUTTON.trigger, XR_BUTTON.primary]),
      keys: NO_KEYS,
      head: { x: 10, y: 1, z: 16 },
      boardCentre: CENTRE,
      aim: null,
      cabHeading: 0,
    };

    // Active before pause.
    clock.sample(heldAll);
    clock.frame(0, (_dt, take) => take());
    clock.frame(20, (_dt, take) => take());
    expect(clock.input.scrubHeld).toBe(true);
    expect(clock.input.speedTier).toBe('full');

    // Pause -> everything cleared.
    clock.setPaused(true);
    expect(clock.input.scrubHeld).toBe(false);
    expect(clock.input.stickHeld).toEqual({ x: 0, y: 0 });

    // Resume -> neutral gate engaged; first frames have controllers ABSENT (left/right null, desktop keys neutral).
    clock.setPaused(false);
    for (let i = 0; i < 5; i++) {
      clock.sample({ left: null, right: null, keys: NO_KEYS, head: null, boardCentre: CENTRE, aim: null, cabHeading: 0 });
      clock.frame(1000 + i * 20, (_dt, take) => {
        const c = take();
        expect([c.moveX, c.moveZ, c.scrubHeld]).toEqual([0, 0, false]);
      });
    }

    // Controllers now appear STILL HELD: all four held controls must remain blocked!
    for (let i = 0; i < 5; i++) {
      clock.sample(heldAll);
      expect(clock.input.neutralWait.sort()).toEqual(['full', 'move', 'scrub', 'snap']);
      expect(clock.input.takeViewActions().snap).toBe(0);
      clock.frame(1200 + i * 20, (_dt, take) => {
        const c = take();
        expect([c.moveX, c.moveZ, c.scrubHeld, c.fireFlossRequested]).toEqual([0, 0, false, false]);
      });
      expect(clock.input.speedTier).toBe('cruise');
    }

    // Release controllers to neutral -> neutralWait clears.
    clock.sample({ left: pad(), right: pad(), keys: NO_KEYS, head: { x: 10, y: 1, z: 16 }, boardCentre: CENTRE, aim: null, cabHeading: 0 });
    expect(clock.input.neutralWait).toEqual([]);

    // Re-actuate -> all four act cleanly again.
    clock.sample(heldAll);
    expect(clock.input.takeViewActions().snap).toBe(1);
    expect(clock.input.speedTier).toBe('full');
    const cmds: ReturnType<QuestInput['command']>[] = [];
    clock.frame(1300, (_dt, take) => {
      cmds.push(take());
    });
    expect(cmds.length).toBeGreaterThan(0);
    expect(cmds[0].moveX).toBeGreaterThan(0);
    expect(cmds[0].scrubHeld).toBe(true);
    expect(cmds.filter((c) => c.fireFlossRequested)).toHaveLength(1);
  });

  it('gates keyboard snap keys until BOTH Z and C return to neutral (Astra repro: hold Z across resume, press C)', () => {
    const input = new QuestInput();
    input.setView('cab');
    const mk = (snapLeft: boolean, snapRight: boolean): InputSample => ({
      left: null,
      right: null,
      keys: { ...NO_KEYS, snapLeft, snapRight },
      head: null,
      boardCentre: CENTRE,
      aim: null,
      cabHeading: 0,
    });

    // Hold Z before and across pause/resume.
    input.sampleFrame(mk(true, false));
    input.takeViewActions();
    input.pause();
    input.resume();
    input.holdUntilNeutral();

    // Frame 1: Z still held -> neutralWait has 'snap', no turn.
    input.sampleFrame(mk(true, false));
    expect(input.neutralWait).toContain('snap');
    expect(input.takeViewActions().snap).toBe(0);

    // Frame 2: press C while Z is STILL held -> must stay gated (snap === 0)!
    input.sampleFrame(mk(true, true));
    expect(input.neutralWait).toContain('snap');
    expect(input.takeViewActions().snap).toBe(0);

    // Frame 3: release Z while keeping C held -> still not returned to neutral!
    input.sampleFrame(mk(false, true));
    expect(input.neutralWait).toContain('snap');
    expect(input.takeViewActions().snap).toBe(0);

    // Frame 4: release both -> neutral gate clears cleanly with no phantom snap.
    input.sampleFrame(mk(false, false));
    expect(input.neutralWait).not.toContain('snap');
    expect(input.takeViewActions().snap).toBe(0);

    // Frame 5: fresh press of C now turns cab cleanly!
    input.sampleFrame(mk(false, true));
    expect(input.takeViewActions().snap).toBe(1);
  });
});

describe('No usable controller: pause at once, prompt after a moment, resume at rest', () => {
  const running = (): SessionLife => {
    const life = new SessionLife();
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionReady();
    life.onPresentingFrame(true);
    return life;
  };

  it('pauses as soon as the controllers go, and asks for them only after the delay', () => {
    const life = running();
    expect(life.isPaused).toBe(false);
    expect(life.onControllerPresence(true)).toBe(false); // already present: no change

    expect(life.onControllerPresence(false)).toBe(true);
    expect(life.isPaused).toBe(true);
    expect(life.isControllerMissing).toBe(true);
    expect(sessionLifePauseReasons(life)).toEqual(['no-controller']);
    expect(life.pauseNotice).toBeNull(); // a quick swap stays quiet

    expect(life.advanceControllerClock(CONTROLLER_PROMPT_DELAY_SEC / 2)).toBe(false);
    expect(life.pauseNotice).toBeNull();
    expect(life.advanceControllerClock(CONTROLLER_PROMPT_DELAY_SEC / 2)).toBe(true); // the frame it shows
    expect(life.pauseNotice).toBe(NO_CONTROLLER_LINE);
    expect(NO_CONTROLLER_LINE).toBe('Show your hands or pick up a controller');
    expect(life.advanceControllerClock(0.5)).toBe(false); // shown once, not again
    expect(sessionLifeSnapshot(life)).toMatchObject({ paused: true, controllerMissing: true, controllerPrompt: true });

    // A controller back: the prompt goes and the run resumes.
    expect(life.onControllerPresence(true)).toBe(true);
    expect(life.isPaused).toBe(false);
    expect(life.pauseNotice).toBeNull();
    expect(sessionLifePauseReasons(life)).toEqual([]);
  });

  it('restarts the delay each time the controllers go', () => {
    const life = running();
    life.onControllerPresence(false);
    life.advanceControllerClock(0.9);
    life.onControllerPresence(true);
    life.onControllerPresence(false);
    expect(life.advanceControllerClock(0.5)).toBe(false);
    expect(life.pauseNotice).toBeNull();
  });

  it('the blurred Paused line wins over the prompt, and the delay waits while blurred', () => {
    const life = running();
    life.onControllerPresence(false);
    life.onVisibilityChange('visible-blurred');
    expect(life.advanceControllerClock(5)).toBe(false);
    expect(life.pauseNotice).toBe(BLURRED_PAUSE_LINE);
    life.onVisibilityChange('visible');
    expect(life.advanceControllerClock(CONTROLLER_PROMPT_DELAY_SEC)).toBe(true);
    life.onVisibilityChange('visible-blurred');
    expect(life.pauseNotice).toBe(BLURRED_PAUSE_LINE);
  });

  it('is ignored outside a session and cleared when a session ends or starts', () => {
    const life = new SessionLife();
    expect(life.onControllerPresence(false)).toBe(false); // desktop preview: keyboard play
    expect(life.isPaused).toBe(false);
    expect(life.advanceControllerClock(5)).toBe(false);

    const inVr = running();
    inVr.onControllerPresence(false);
    inVr.advanceControllerClock(2);
    inVr.onSessionEnd();
    expect(inVr.isControllerMissing).toBe(false);
    expect(inVr.pauseNotice).toBeNull();
    expect(sessionLifePauseReasons(inVr)).toEqual(['exited']);

    // The next session starts assuming a controller until its sources say otherwise.
    inVr.onStartRequest();
    inVr.onSessionCreated('visible');
    inVr.onSessionReady();
    expect(inVr.isControllerMissing).toBe(false);
    expect(inVr.onPresentingFrame(true)).toBe(true);
    expect(inVr.isPaused).toBe(false);
  });

  it('a held control from before the swap does not act until it is back at rest', () => {
    const life = running();
    const clock = new PlayClock();
    const sync = (): void => clock.setPaused(life.isPaused);
    const heldRight = pad([0, 0, 0, 0], [XR_BUTTON.trigger]);
    const heldLeft = pad([0, 0, 0, -1]);
    const sample = (left: PadLike | null, right: PadLike | null): InputSample => ({
      left,
      right,
      keys: NO_KEYS,
      head: { x: 10, y: 1, z: 16 },
      boardCentre: CENTRE,
      aim: null,
      cabHeading: 0,
    });
    clock.sample(sample(heldLeft, heldRight));
    clock.frame(0, (_dt, take) => take());
    clock.frame(20, (_dt, take) => take());
    expect(clock.input.scrubHeld).toBe(true);

    // Controllers put down: paused, nothing held, no steps.
    life.onControllerPresence(false);
    sync();
    expect(clock.isPaused).toBe(true);
    expect(clock.input.scrubHeld).toBe(false);
    expect(clock.input.stickHeld).toEqual({ x: 0, y: 0 });
    let steps = 0;
    clock.sample(sample(null, null));
    clock.frame(500, () => steps++);
    expect(steps).toBe(0);

    // Picked up with the trigger and stick still held: no scrub or move until both rest.
    life.onControllerPresence(true);
    sync();
    expect(clock.isPaused).toBe(false);
    for (let i = 0; i < 3; i++) {
      clock.sample(sample(heldLeft, heldRight));
      clock.frame(1000 + i * 20, (_dt, take) => {
        const c = take();
        expect([c.moveX, c.moveZ, c.scrubHeld]).toEqual([0, 0, false]);
      });
    }
    clock.sample(sample(pad(), pad()));
    clock.frame(1100, (_dt, take) => take());
    clock.sample(sample(null, heldRight));
    clock.frame(1120, (_dt, take) => take());
    clock.frame(1140, (_dt, take) => take());
    expect(clock.input.scrubHeld).toBe(true);
  });

  it('J1: noteTransientPointer stops empty source lists from pausing and clears on session end', () => {
    const life = running();
    life.onControllerPresence(false);
    life.advanceControllerClock(CONTROLLER_PROMPT_DELAY_SEC);
    expect(life.pauseNotice).toBe(NO_CONTROLLER_LINE);
    expect(life.pauseSubNotice).toBe(LOOK_PINCH_START_LINE);

    // Once a transient pointer is seen, empty source lists are normal between pinches.
    expect(life.noteTransientPointer()).toBe(true);
    expect(life.noteTransientPointer()).toBe(false);
    expect(life.hasSeenTransient).toBe(true);
    expect(life.isControllerMissing).toBe(false);
    expect(life.pauseNotice).toBeNull();
    expect(life.pauseSubNotice).toBeNull();
    expect(life.onControllerPresence(false)).toBe(false);
    expect(life.isControllerMissing).toBe(false);

    // Session end resets transientSeen so the next session prompts again until a transient pointer appears.
    life.onSessionEnd();
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionReady();
    life.onPresentingFrame(true);
    expect(life.hasSeenTransient).toBe(false);
    expect(life.onControllerPresence(false)).toBe(true);
    expect(life.isControllerMissing).toBe(true);
  });

  it('J1: main.ts syncs pause whenever noteTransientPointer() changes pause state', () => {
    const mainSrc = readFileSync(join(process.cwd(), 'src/quest/main.ts'), 'utf8');
    const calls = mainSrc.match(/life\.noteTransientPointer\(\)/g) ?? [];
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(mainSrc).toContain('transientChanged = life.noteTransientPointer()');
    expect(mainSrc).toContain('if (transientChanged || life.onControllerPresence(');
    expect(mainSrc).toContain('if (life.noteTransientPointer()) {\n        syncPause();');
  });
});

describe('Sprint 06: Pause unsteerable table play and AR TableHandBar layout', () => {
  it('exposes table-steering pause reason outside isAway and gates 96-frame replay at 72 Hz', async () => {
    const sessionLifeMod = await import('../src/quest/sessionLife');
    const routerMod = await import('../src/quest/input/router');
    const life = new SessionLife();
    life.onStartRequest();
    life.onSessionCreated('visible');
    life.onSessionReady();
    life.onPresentingFrame(true);

    // Table steering pause must exist and stay outside isAway so menus remain reachable.
    expect('TABLE_STEERING_LINE' in sessionLifeMod).toBe(true);
    expect('hasTableSteeringRoute' in sessionLifeMod).toBe(true);
    expect(sessionLifeMod.TABLE_STEERING_LINE).toBe('Pick up a controller to steer here');

    const hasRoute = sessionLifeMod.hasTableSteeringRoute as (
      routed: { readonly hasDriveController?: boolean; readonly modality?: string },
      hasSeenTransient: boolean,
    ) => boolean;
    expect(hasRoute({ hasDriveController: true, modality: 'controllers' }, false)).toBe(true);
    expect(hasRoute({ hasDriveController: false, modality: 'hands' }, false)).toBe(false);
    expect(hasRoute({ hasDriveController: false, modality: 'hands' }, true)).toBe(false);
    expect(hasRoute({ hasDriveController: false, modality: 'none' }, true)).toBe(true);
    expect(hasRoute({ hasDriveController: false, modality: 'gaze' }, true)).toBe(true);
    expect(hasRoute({ hasDriveController: false, modality: 'controllers' }, false)).toBe(false);

    // InputRouter must distinguish physical drive controllers from neutral virtual hand pads.
    const router = new routerMod.InputRouter();
    expect('hasDriveController' in router.clear()).toBe(true);

    // Track pause state and prompt timing while keeping isAway false.
    expect(life.onTableSteeringAvailability(false)).toBe(true);
    expect(life.isTableSteeringPaused).toBe(true);
    expect(life.isPaused).toBe(true);
    expect(life.isAway).toBe(false);
    expect(sessionLifePauseReasons(life)).toEqual(['table-steering']);
    expect(life.pauseNotice).toBeNull();

    // 96 frames at 72 Hz with steering unavailable: clock advances 0 ticks and prompt shows after 1 s.
    const clock = new PlayClock();
    clock.setPaused(life.isPaused);
    let ticks = 0;
    let promptShown = false;
    const dt = 1 / 72;
    for (let i = 0; i < 96; i++) {
      if (life.advanceControllerClock(dt)) promptShown = true;
      clock.frame((i + 1) * dt * 1000, () => {
        ticks++;
      });
    }
    expect(ticks).toBe(0);
    expect(promptShown).toBe(true);
    expect(life.isTableSteeringPromptShown).toBe(true);
    expect(life.pauseNotice).toBe('Pick up a controller to steer here');
    expect(sessionLifeSnapshot(life)).toMatchObject({
      paused: true,
      tableSteeringPaused: true,
      tableSteeringPrompt: true,
      reasons: ['table-steering'],
    });

    // Blurred notice wins over table steering prompt; no-controller notice wins too.
    life.onVisibilityChange('visible-blurred');
    expect(life.pauseNotice).toBe(BLURRED_PAUSE_LINE);
    life.onVisibilityChange('visible');
    life.onPresentingFrame(true);
    expect(life.pauseNotice).toBe('Pick up a controller to steer here');
    life.onControllerPresence(false);
    expect(life.pauseNotice).toBeNull();
    life.advanceControllerClock(CONTROLLER_PROMPT_DELAY_SEC);
    expect(life.pauseNotice).toBe(NO_CONTROLLER_LINE);
    life.onControllerPresence(true);
    expect(life.pauseNotice).toBe('Pick up a controller to steer here');

    // Reconnect at neutral, then move stick: resumes with nonzero movement.
    expect(life.onTableSteeringAvailability(true)).toBe(true);
    expect(life.isTableSteeringPaused).toBe(false);
    expect(life.isPaused).toBe(false);
    clock.setPaused(false, true);
    clock.sample({
      left: pad([0, 0, 0, 0]),
      right: pad([0, 0, 0, 0]),
      keys: NO_KEYS,
      head: { x: 32, y: 20, z: 60 },
      boardCentre: CENTRE,
      aim: null,
      cabHeading: 0,
    });
    clock.sample({
      left: pad([0, 0, 0.8, 0]),
      right: pad([0, 0, 0, 0]),
      keys: NO_KEYS,
      head: { x: 32, y: 20, z: 60 },
      boardCentre: CENTRE,
      aim: null,
      cabHeading: 0,
    });
    let moved = false;
    clock.frame(2000, (_stepDt, take) => {
      const c = take();
      if (Math.abs(c.moveX) > 0.01) moved = true;
    });
    clock.frame(2020, (_stepDt, take) => {
      const c = take();
      if (Math.abs(c.moveX) > 0.01) moved = true;
    });
    expect(moved).toBe(true);
  });

  it('InputRouter.hasDriveController stays false for bare hands and true only for a physical drive controller', async () => {
    const { InputRouter } = await import('../src/quest/input/router');
    const router = new InputRouter();
    const id = new THREE.Matrix4().identity().elements;
    const mkPad = (axes: number[] = [0, 0, 0, 0]) => ({
      mapping: 'xr-standard',
      axes,
      buttons: Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })),
    });
    const fakeFrame = {
      getPose: () => ({ transform: { matrix: id } }),
      getJointPose: () => ({ transform: { position: { x: 0, y: 0, z: 0 }, matrix: id }, radius: 0.01 }),
    };

    // Bare hand only (even during city play where a neutral virtual drive pad is exposed).
    router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
    const handRouted = router.sample(
      [{ handedness: 'left', hand: { get: () => ({}) }, targetRaySpace: {}, profiles: ['generic-hand'] }],
      fakeFrame as never,
      {},
      id,
    );
    expect(handRouted.drive).not.toBeNull();
    expect(handRouted.hasDriveController).toBe(false);

    // Even while the previous bare hand fades out (exposing a neutral virtual pad), tool-only hasDriveController stays false.
    router.setPrefs({ hand: 'right', oneHanded: false });
    const toolWhileHandFading = router.sample(
      [{ handedness: 'right', gamepad: mkPad(), targetRaySpace: {}, gripSpace: {}, profiles: ['oculus-touch-v3'] }],
      fakeFrame as never,
      {},
      id,
    );
    expect(toolWhileHandFading.hasDriveController).toBe(false);

    // Clean two-handed mode with only the right (tool) controller: cannot drive.
    router.resetSession();
    router.beginFrame(1 / 72, true, { x: 0, y: 1.5, z: 0 });
    const toolOnly = router.sample(
      [{ handedness: 'right', gamepad: mkPad(), targetRaySpace: {}, gripSpace: {}, profiles: ['oculus-touch-v3'] }],
      fakeFrame as never,
      {},
      id,
    );
    expect(toolOnly.drive).toBeNull();
    expect(toolOnly.hasDriveController).toBe(false);

    // Two-handed mode with the left (drive) controller: can drive.
    const withDrive = router.sample(
      [{ handedness: 'left', gamepad: mkPad([0, 0, 0.5, 0]), targetRaySpace: {}, gripSpace: {}, profiles: ['oculus-touch-v3'] }],
      fakeFrame as never,
      {},
      id,
    );
    expect(withDrive.drive).not.toBeNull();
    expect(withDrive.hasDriveController).toBe(true);

    // One-handed mode with a single right controller: backs virtual drivePad -> hasDriveController true.
    router.setPrefs({ hand: 'right', oneHanded: true });
    const oneHanded = router.sample(
      [{ handedness: 'right', gamepad: mkPad([0, 0, -0.4, 0]), targetRaySpace: {}, gripSpace: {}, profiles: ['oculus-touch-v3'] }],
      fakeFrame as never,
      {},
      id,
    );
    expect(oneHanded.drive).not.toBeNull();
    expect(oneHanded.hasDriveController).toBe(true);
  });

  it('TableHandBar hides cab button, hit target, and centre in passthrough AR mode', async () => {
    const { TableHandBar } = await import('../src/quest/panel/TableHandBar');
    const prevDoc = globalThis.document;
    const fakeCtx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textAlign: 'center',
      textBaseline: 'middle',
      clearRect() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arcTo() {},
      quadraticCurveTo() {},
      fill() {},
      stroke() {},
      fillText() {},
    };
    const fakeCanvas = { width: 0, height: 0, getContext: () => fakeCtx };
    globalThis.document = { createElement: () => fakeCanvas } as unknown as Document;
    try {
      const bar = new TableHandBar();
      bar.setVisible(true);
      bar.place({ x: 0, y: 1.2, z: 0, yaw: 0 }, 0.55);
      bar.mesh.updateMatrixWorld(true);
      const vrCab = bar.buttonWorldCentre('cab');
      expect(vrCab).not.toBeNull();
      expect(bar.buttonWorldCentre('pause')).not.toBeNull();
      expect(bar.hitTestTip(vrCab)).toBe('cab');

      bar.setPassthrough(true);
      bar.paint(null);
      expect(bar.buttonWorldCentre('cab')).toBeNull();
      expect(bar.buttonWorldCentre('pause')).not.toBeNull();
      expect(bar.hitTestTip(vrCab)).toBeNull();
      expect(bar.hitTestRay({ origin: { x: vrCab!.x, y: vrCab!.y, z: vrCab!.z + 0.2 }, direction: { x: 0, y: 0, z: -1 } })).toBeNull();
      bar.dispose();
    } finally {
      globalThis.document = prevDoc;
    }
  });
});
