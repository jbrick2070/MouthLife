import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyStickDeadzone } from '../src/engine/GamepadInput';
import { aimOnBoard, headInCartridge, hitPlaneY, rayInCartridge } from '../src/quest/input/aim';
import { KeyboardControls } from '../src/quest/input/keyboard';
import { horizontalBearing, mapStick, NORTH, StickSteer } from '../src/quest/input/mapping';
import { QuestInput, XR_BUTTON, type InputSample, type KeyLevels, type PadLike } from '../src/quest/input/QuestInput';
import { fitTable, applyRigPose, cartridgeToRoom, cellAt, roomToCartridge, standFor, type Vec3 } from '../src/quest/rig';

// The Quest's input (src/quest/input/): the head-to-board bearing, the stick and buttons, presses that
// latch across frames, and the right controller's aim ray into cartridge space.

const close = (a: { x: number; z: number }, b: { x: number; z: number }, digits = 6) => {
  expect(a.x).toBeCloseTo(b.x, digits);
  expect(a.z).toBeCloseTo(b.z, digits);
};

/** A gamepad with these axes and these xr-standard buttons down. */
const pad = (axes: number[] = [0, 0, 0, 0], down: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
});

const CENTRE: Vec3 = { x: 32, y: 0, z: 16 };
const SOUTH_HEAD: Vec3 = { x: 32, y: 20, z: 60 };

function sample(over: Partial<InputSample> = {}): InputSample {
  return { left: pad(), right: pad(), keys: null, head: SOUTH_HEAD, boardCentre: CENTRE, aim: null, ...over };
}

const NO_KEYS: KeyLevels = { stickX: 0, stickY: 0, scrub: false, floss: false, surge: false, scan: false };

describe('the stick: forward is the bearing from the head to the board', () => {
  it('from the south edge, stick up drives north and stick right drives east', () => {
    const fwd = horizontalBearing(SOUTH_HEAD, CENTRE)!;
    close(fwd, NORTH);
    close({ x: mapStick({ x: 0, y: -1 }, fwd).moveX, z: mapStick({ x: 0, y: -1 }, fwd).moveZ }, { x: 0, z: -1 });
    close({ x: mapStick({ x: 1, y: 0 }, fwd).moveX, z: mapStick({ x: 1, y: 0 }, fwd).moveZ }, { x: 1, z: 0 });
  });

  it('from opposite sides of the table, the same push drives opposite ways', () => {
    const north = horizontalBearing({ x: 32, y: 20, z: -30 }, CENTRE)!;
    close(north, { x: 0, z: 1 });
    const up = mapStick({ x: 0, y: -1 }, north);
    close({ x: up.moveX, z: up.moveZ }, { x: 0, z: 1 }); // away from that player: south
    const right = mapStick({ x: 1, y: 0 }, north);
    close({ x: right.moveX, z: right.moveZ }, { x: -1, z: 0 }); // that player's right is west
  });

  it('from a player standing at a corner (a table turned 45°), up drives diagonally away from them', () => {
    const head = { x: CENTRE.x - 30, y: 15, z: CENTRE.z + 30 }; // south-west corner
    const fwd = horizontalBearing(head, CENTRE)!;
    close(fwd, { x: Math.SQRT1_2, z: -Math.SQRT1_2 });
    const m = mapStick({ x: 0, y: -1 }, fwd);
    close({ x: m.moveX, z: m.moveZ }, { x: Math.SQRT1_2, z: -Math.SQRT1_2 });
    const r = mapStick({ x: 1, y: 0 }, fwd);
    close({ x: r.moveX, z: r.moveZ }, { x: Math.SQRT1_2, z: Math.SQRT1_2 }); // their right: south-east
  });

  it('a rig turned in the scene turns the bearing with it (the head read through the rig)', () => {
    const rig = new THREE.Group();
    rig.rotation.y = Math.PI / 2; // the player's room turned a quarter: their "south of the table" is now east
    rig.position.set(CENTRE.x, 0, CENTRE.z);
    rig.scale.setScalar(64);
    rig.updateMatrixWorld();
    // The head half a metre "south" of the board in the player's room, i.e. east in the city.
    const viewer = new THREE.Matrix4().makeTranslation(0, 1.2, 0.5);
    const head = headInCartridge(rig.matrixWorld.elements, viewer.elements);
    close(horizontalBearing(head, CENTRE)!, { x: -1, z: 0 });
  });

  it('looking down (any head pitch or height) leaves the bearing alone: only where the head is counts', () => {
    const level = new THREE.Matrix4().makeTranslation(0.1, 1.5, 0.6);
    const pitched = new THREE.Matrix4().makeRotationX(-1.2).setPosition(0.1, 1.5, 0.6);
    const rig = new THREE.Matrix4().makeScale(60, 60, 60).setPosition(CENTRE.x, 0, CENTRE.z);
    const a = horizontalBearing(headInCartridge(rig.elements, level.elements), CENTRE)!;
    const b = horizontalBearing(headInCartridge(rig.elements, pitched.elements), CENTRE)!;
    close(a, b, 9);
    // Leaning in over the board (lower, nearer) still points the same way.
    close(horizontalBearing({ ...SOUTH_HEAD, y: 2, z: 40 }, CENTRE)!, horizontalBearing(SOUTH_HEAD, CENTRE)!);
  });

  it('latches the bearing while the stick is held: glancing aside does not steer', () => {
    const steer = new StickSteer();
    const first = steer.update({ x: 0, y: -1 }, SOUTH_HEAD, CENTRE);
    close({ x: first.moveX, z: first.moveZ }, { x: 0, z: -1 });
    // The player walks round to the east side while still pushing: still north.
    const moved = steer.update({ x: 0, y: -1 }, { x: 90, y: 20, z: 16 }, CENTRE);
    close({ x: moved.moveX, z: moved.moveZ }, { x: 0, z: -1 });
    close(steer.latched!, NORTH);
  });

  it('re-latches after the stick returns to rest', () => {
    const steer = new StickSteer();
    steer.update({ x: 0, y: -1 }, SOUTH_HEAD, CENTRE);
    expect(steer.update({ x: 0, y: 0 }, SOUTH_HEAD, CENTRE)).toEqual({ moveX: 0, moveZ: 0 });
    expect(steer.latched).toBeNull();
    const east = steer.update({ x: 0, y: -1 }, { x: 90, y: 20, z: 16 }, CENTRE);
    close({ x: east.moveX, z: east.moveZ }, { x: -1, z: 0 }); // from the east side, up drives west
  });

  it('with no head pose, or a head straight over the centre, the last bearing is used', () => {
    const steer = new StickSteer();
    steer.update({ x: 0, y: -1 }, { x: 90, y: 20, z: 16 }, CENTRE); // west
    steer.update({ x: 0, y: 0 }, null, CENTRE);
    const noPose = steer.update({ x: 0, y: -1 }, null, CENTRE);
    close({ x: noPose.moveX, z: noPose.moveZ }, { x: -1, z: 0 });
    steer.update({ x: 0, y: 0 }, null, CENTRE);
    const over = steer.update({ x: 0, y: -1 }, { ...CENTRE, y: 30 }, CENTRE);
    close({ x: over.moveX, z: over.moveZ }, { x: -1, z: 0 });
  });

  it('uses the shared radial dead zone on the handed thumbstick (axes 2 and 3)', () => {
    // GamepadInput's STICK_DEADZONE (not exported): the radius where applyStickDeadzone starts to move.
    const STICK_DEADZONE = 0.18;
    expect(applyStickDeadzone(STICK_DEADZONE, 0).x).toBe(0);
    expect(applyStickDeadzone(STICK_DEADZONE + 0.01, 0).x).toBeGreaterThan(0);
    const input = new QuestInput();
    input.sampleFrame(sample({ left: pad([0, 0, STICK_DEADZONE * 0.9, 0]) }));
    expect(input.command()).toMatchObject({ moveX: 0, moveZ: 0 });
    // axes 0 and 1 (the touchpad slot) are not the stick.
    input.sampleFrame(sample({ left: pad([1, -1, 0, 0]) }));
    expect(input.command()).toMatchObject({ moveX: 0, moveZ: 0 });
    input.sampleFrame(sample({ left: pad([0, 0, 0, -1]) }));
    const cmd = input.command();
    expect(cmd.moveX).toBeCloseTo(0, 9);
    expect(cmd.moveZ).toBeCloseTo(-1, 9);
    // Half way past the dead zone is half speed.
    input.sampleFrame(sample({ left: pad([0, 0, STICK_DEADZONE + (1 - STICK_DEADZONE) / 2, 0]) }));
    expect(input.command().moveX).toBeCloseTo(0.5, 6);
  });
});

describe('buttons: the web game actions on the xr-standard gamepads', () => {
  it('right trigger scrubs while held; A flosses; B surges; left trigger and X both disclose', () => {
    const input = new QuestInput();
    input.sampleFrame(sample());
    input.sampleFrame(sample({ right: pad(undefined, [XR_BUTTON.trigger]) }));
    expect(input.command()).toMatchObject({ scrubHeld: true, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false });

    const press = (s: Partial<InputSample>) => {
      input.sampleFrame(sample());
      input.sampleFrame(sample(s));
      return input.command();
    };
    expect(press({ right: pad(undefined, [XR_BUTTON.primary]) })).toMatchObject({ fireFlossRequested: true, fireRinseRequested: false, fireDiscloseRequested: false });
    expect(press({ right: pad(undefined, [XR_BUTTON.secondary]) })).toMatchObject({ fireFlossRequested: false, fireRinseRequested: true, fireDiscloseRequested: false });
    expect(press({ left: pad(undefined, [XR_BUTTON.trigger]) })).toMatchObject({ fireDiscloseRequested: true, fireFlossRequested: false });
    expect(press({ left: pad(undefined, [XR_BUTTON.primary]) })).toMatchObject({ fireDiscloseRequested: true, fireFlossRequested: false });
    // The left hand's Y, squeeze and the right squeeze do nothing.
    expect(press({ left: pad(undefined, [XR_BUTTON.secondary, XR_BUTTON.squeeze]), right: pad(undefined, [XR_BUTTON.squeeze]) })).toMatchObject({
      fireFlossRequested: false,
      fireRinseRequested: false,
      fireDiscloseRequested: false,
      scrubHeld: false,
    });
  });

  it('a trigger past half way counts as down (analogue value, no pressed flag)', () => {
    const input = new QuestInput();
    const analogue = (v: number): PadLike => ({ axes: [0, 0, 0, 0], buttons: [{ pressed: false, value: v }] });
    input.sampleFrame(sample({ right: analogue(0.4) }));
    expect(input.scrubHeld).toBe(false);
    input.sampleFrame(sample({ right: analogue(0.7) }));
    expect(input.scrubHeld).toBe(true);
  });

  it('a press latches across frames with no sim step and is taken by exactly one step', () => {
    const input = new QuestInput();
    input.sampleFrame(sample());
    input.sampleFrame(sample({ right: pad(undefined, [XR_BUTTON.primary]) })); // pressed: no step this frame
    input.sampleFrame(sample()); // released before the next step
    input.sampleFrame(sample());
    // The next frame takes three steps: only the first one flosses.
    const steps = [input.command(), input.command(), input.command()];
    expect(steps.map((c) => c.fireFlossRequested)).toEqual([true, false, false]);
  });

  it('holding a button is one press, however many frames and steps it is held', () => {
    const input = new QuestInput();
    input.sampleFrame(sample());
    let presses = 0;
    for (let f = 0; f < 30; f++) {
      input.sampleFrame(sample({ left: pad(undefined, [XR_BUTTON.trigger]) }));
      for (let s = 0; s < (f % 3); s++) presses += input.command().fireDiscloseRequested ? 1 : 0;
    }
    expect(presses).toBe(1);
  });

  it('pressing both Disclose buttons together is still one Disclose', () => {
    const input = new QuestInput();
    input.sampleFrame(sample());
    input.sampleFrame(sample({ left: pad(undefined, [XR_BUTTON.trigger, XR_BUTTON.primary]) }));
    expect(input.command().fireDiscloseRequested).toBe(true);
    expect(input.command().fireDiscloseRequested).toBe(false);
  });

  it('a lost controller holds nothing, and a button already down when it comes back is not a press', () => {
    const input = new QuestInput();
    input.sampleFrame(sample({ left: pad([0, 0, 0, -1]), right: pad(undefined, [XR_BUTTON.trigger]) }));
    expect(input.command()).toMatchObject({ scrubHeld: true });
    expect(input.latchedForward).not.toBeNull();
    input.sampleFrame(sample({ left: null, right: null }));
    expect(input.command()).toMatchObject({ scrubHeld: false, moveX: 0, moveZ: 0 });
    expect(input.latchedForward).toBeNull();
    // Back, with A already held (it was down while tracking was lost): no floss.
    input.sampleFrame(sample({ right: pad(undefined, [XR_BUTTON.primary]) }));
    expect(input.command().fireFlossRequested).toBe(false);
    // Let go and press again: that is a press.
    input.sampleFrame(sample());
    input.sampleFrame(sample({ right: pad(undefined, [XR_BUTTON.primary]) }));
    expect(input.command().fireFlossRequested).toBe(true);
  });

  it('pause lets go of everything, drops a waiting press and reads nothing until resume', () => {
    const input = new QuestInput();
    input.sampleFrame(sample());
    input.sampleFrame(sample({ left: pad([0, 0, 1, 0]), right: pad(undefined, [XR_BUTTON.trigger, XR_BUTTON.secondary]) }));
    input.pause();
    expect(input.isPaused).toBe(true);
    expect(input.command()).toMatchObject({ moveX: 0, moveZ: 0, scrubHeld: false, fireRinseRequested: false, aimWorldPos: null });
    input.sampleFrame(sample({ right: pad(undefined, [XR_BUTTON.trigger]) }));
    expect(input.command().scrubHeld).toBe(false);
    input.resume();
    // Still holding B from before the pause: not a new press. The trigger, being held input, reads again.
    input.sampleFrame(sample({ right: pad(undefined, [XR_BUTTON.trigger, XR_BUTTON.secondary]) }));
    expect(input.command()).toMatchObject({ scrubHeld: true, fireRinseRequested: false });
  });

  it('the keyboard (preview): the same actions, moving relative to the camera bearing', () => {
    const input = new QuestInput();
    const keys = (k: Partial<KeyLevels>) => sample({ left: null, right: null, keys: { ...NO_KEYS, ...k }, head: { x: 90, y: 20, z: 16 } });
    input.sampleFrame(keys({}));
    input.sampleFrame(keys({ stickY: -1, scrub: true, scan: true }));
    const cmd = input.command();
    expect(cmd.moveX).toBeCloseTo(-1, 9); // the camera looks west across the board
    expect(cmd).toMatchObject({ scrubHeld: true, fireDiscloseRequested: true });
    input.sampleFrame(keys({ floss: true }));
    expect(input.command().fireFlossRequested).toBe(true);
    // A pushed controller stick wins over the keys.
    input.sampleFrame({ ...keys({ stickX: 1 }), left: pad([0, 0, 0, -1]) });
    expect(input.command().moveX).toBeCloseTo(-1, 9);
  });
});

/** A fake window: records listeners so a test can send key events. */
function fakeWindow() {
  const handlers = new Map<string, Array<(e: unknown) => void>>();
  return {
    addEventListener: (type: string, fn: (e: unknown) => void) => handlers.set(type, [...(handlers.get(type) ?? []), fn]),
    send(type: string, e: Record<string, unknown> = {}) {
      let prevented = false;
      const ev = { code: '', repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault: () => (prevented = true), ...e };
      for (const fn of handlers.get(type) ?? []) fn(ev);
      return prevented;
    },
  };
}

describe('the preview keyboard', () => {
  it('WASD and the arrows give a unit stick; Space holds scrub; E, Q, R are Floss, Surge, Scan', () => {
    const w = fakeWindow();
    const kb = new KeyboardControls(w as unknown as Window);
    expect(w.send('keydown', { code: 'KeyW' })).toBe(true);
    w.send('keydown', { code: 'ArrowRight' });
    w.send('keydown', { code: 'Space' });
    const l = kb.levels();
    expect(l.stickX).toBeCloseTo(Math.SQRT1_2, 9);
    expect(l.stickY).toBeCloseTo(-Math.SQRT1_2, 9);
    expect(l.scrub).toBe(true);
    w.send('keydown', { code: 'KeyE' });
    w.send('keyup', { code: 'KeyE' }); // a tap shorter than a frame still counts once
    w.send('keydown', { code: 'KeyQ' });
    w.send('keydown', { code: 'KeyR' });
    expect(kb.levels()).toMatchObject({ floss: true, surge: true, scan: true });
    expect(kb.levels()).toMatchObject({ floss: false, surge: true, scan: true });
  });

  it('the cockpit keys: Shift holds Full, Z and C snap-turn, M is the map room', () => {
    const w = fakeWindow();
    const kb = new KeyboardControls(w as unknown as Window);
    expect(w.send('keydown', { code: 'ShiftLeft' })).toBe(true);
    w.send('keydown', { code: 'KeyZ' });
    w.send('keydown', { code: 'KeyM' });
    expect(kb.levels()).toMatchObject({ full: true, snapLeft: true, snapRight: false, map: true });
    w.send('keyup', { code: 'ShiftLeft' });
    w.send('keydown', { code: 'KeyC' });
    expect(kb.levels()).toMatchObject({ full: false, snapRight: true });
  });

  it('leaves form controls and shortcuts alone, and lets go of everything on blur', () => {
    const w = fakeWindow();
    const kb = new KeyboardControls(w as unknown as Window);
    expect(w.send('keydown', { code: 'KeyW', target: { tagName: 'SELECT' } })).toBe(false);
    expect(w.send('keydown', { code: 'KeyR', metaKey: true })).toBe(false);
    // X is not a game key (Z and C snap-turn in the cab since Q3a).
    expect(w.send('keydown', { code: 'KeyX' })).toBe(false);
    expect(kb.levels()).toMatchObject({ stickX: 0, stickY: 0, scan: false });
    w.send('keydown', { code: 'KeyS' });
    w.send('keydown', { code: 'Space' });
    w.send('blur');
    expect(kb.levels()).toMatchObject({ stickX: 0, stickY: 0, scrub: false });
  });
});

describe('aim: the right controller ray onto the board, through the rig', () => {
  // Toronto's drawn board (0..64 by 0..32) fitted to the table, as main.ts does.
  const board = { min: { x: 0, y: 0, z: 0 }, max: { x: 64, y: 3, z: 32 } };
  const world = { width: 64, depth: 32 };
  const planeY = 0.6; // HYDRA-1's height
  const fit = fitTable(board, 0.74);

  /** The rig and room as main.ts poses them for a stand (a `local` space puts the rig at eye height). */
  function rigFor(rigHeight: number) {
    const rig = new THREE.Group();
    const room = new THREE.Group();
    rig.add(room);
    const stand = standFor(fit, rigHeight);
    applyRigPose(rig, room, fit, stand);
    rig.updateMatrixWorld(true);
    return { rig, stand };
  }

  /** A targetRaySpace pose (reference space) at `origin`, pointing its −z at room point `at`. */
  function rayPose(origin: Vec3, at: Vec3): THREE.Matrix4 {
    const o = new THREE.Vector3(origin.x, origin.y, origin.z);
    const t = new THREE.Vector3(at.x, at.y, at.z);
    // Matrix4.lookAt(eye, target, up) points the matrix's +z from target to eye, so −z faces the target.
    return new THREE.Matrix4().lookAt(o, t, new THREE.Vector3(0, 1, 0)).setPosition(o);
  }

  for (const rigHeight of [0, 1.6]) {
    it(`a known off-centre hit lands on its cartridge point (rig height ${rigHeight} m)`, () => {
      const { rig, stand } = rigFor(rigHeight);
      const target = { x: 14.5, z: 22.5 }; // a helper site in Toronto's first zone, off centre both ways
      const roomPoint = cartridgeToRoom(fit, { x: target.x, y: planeY, z: target.z });
      // The controller at the player's right hip, in the reference space: the room point minus the stand.
      const origin = { x: 0.22, y: 1.05 - rigHeight, z: stand.z - 0.25 - stand.z };
      const toRef = (p: Vec3) => ({ x: p.x - stand.x, y: p.y - stand.y, z: p.z - stand.z });
      const pose = rayPose(origin, toRef(roomPoint));
      const hit = aimOnBoard(rig.matrixWorld.elements, pose.elements, planeY, world)!;
      expect(hit).not.toBeNull();
      expect(hit.x).toBeCloseTo(target.x, 6);
      expect(hit.z).toBeCloseTo(target.z, 6);
      // ...and it names the sim's cell there.
      const cell = cellAt(hit.x, hit.z, 256, 128)!;
      expect(cell).toEqual({ gx: 58, gz: 90, index: 90 * 256 + 58 });
    });
  }

  it('the inverse matrix (what the brief first said) aims elsewhere: a ray it puts on the board, the real reading does not', () => {
    const { rig, stand } = rigFor(0);
    const inverse = rig.matrixWorld.clone().invert();
    // Build the ray the inverse reading would put on board point W = (20, 10): from a hip-height
    // controller, the direction whose inverse-mapped ray runs from the inverse-mapped origin to W.
    const origin = new THREE.Vector3(0.22, 1.05, -0.25); // reference space
    const W = new THREE.Vector3(20, planeY, 10);
    const inverseDir = W.clone().sub(origin.clone().applyMatrix4(inverse));
    const refDir = inverseDir.transformDirection(rig.matrixWorld); // undo the inverse's turn and scale
    const pose = rayPose(origin, { x: origin.x + refDir.x, y: origin.y + refDir.y, z: origin.z + refDir.z });
    const wrong = aimOnBoard(inverse.elements, pose.elements, planeY, world);
    expect(wrong).not.toBeNull();
    expect(Math.hypot(wrong!.x - W.x, wrong!.z - W.z)).toBeLessThan(1e-6);
    // The true answer, worked out in the room (metres) without the rig matrix: the controller at the
    // stand plus its reference-space origin, along the same direction, onto the board's plane.
    const o = { x: origin.x + stand.x, y: origin.y + stand.y, z: origin.z + stand.z };
    const planeRoomY = cartridgeToRoom(fit, { x: 0, y: planeY, z: 0 }).y;
    const t = (planeRoomY - o.y) / refDir.y;
    const roomHit = { x: o.x + refDir.x * t, y: planeRoomY, z: o.z + refDir.z * t };
    const truth = t > 0 ? roomToCartridge(fit, roomHit) : null;
    // Nearly level, it meets that plane some 40 m away, far off the table: the real reading has no aim.
    expect(truth).not.toBeNull();
    expect(truth!.x > world.width || truth!.z > world.depth).toBe(true);
    expect(aimOnBoard(rig.matrixWorld.elements, pose.elements, planeY, world)).toBeNull();
    // And with a board as big as that hit, the real reading lands on the room's answer, not on W.
    const huge = { width: 1e5, depth: 1e5 };
    const right = aimOnBoard(rig.matrixWorld.elements, pose.elements, planeY, huge)!;
    expect(right.x).toBeCloseTo(truth!.x, 4);
    expect(right.z).toBeCloseTo(truth!.z, 4);
    expect(Math.hypot(right.x - W.x, right.z - W.z)).toBeGreaterThan(5);
  });

  it('the head goes through the same matrix: a viewer at the stand is south of the board, at eye height', () => {
    const { rig } = rigFor(1.6);
    const viewer = new THREE.Matrix4().makeTranslation(0, 0, 0); // a `local` space's origin is the eye
    const head = headInCartridge(rig.matrixWorld.elements, viewer.elements);
    expect(head.x).toBeCloseTo(32, 6);
    expect(head.z).toBeGreaterThan(32);
    // 1.6 m above the floor, the table 0.74 m: 0.86 m over the board, in cartridge units.
    expect(head.y - fit.anchor.y).toBeCloseTo(0.86 * fit.scale, 4);
  });

  it('misses: pointing up, pointing past the board, or level', () => {
    const { rig, stand } = rigFor(0);
    const m = rig.matrixWorld.elements;
    const toRef = (p: Vec3) => ({ x: p.x - stand.x, y: p.y - stand.y, z: p.z - stand.z });
    const origin = toRef({ x: 0.2, y: 1.1, z: stand.z - 0.2 });
    const up = rayPose(origin, { x: origin.x, y: origin.y + 1, z: origin.z - 0.5 });
    expect(aimOnBoard(m, up.elements, planeY, world)).toBeNull();
    const beside = cartridgeToRoom(fit, { x: -10, y: planeY, z: 16 }); // west of the board
    expect(aimOnBoard(m, rayPose(origin, toRef(beside)).elements, planeY, world)).toBeNull();
    const level = rayPose(origin, { x: origin.x, y: origin.y, z: origin.z - 1 });
    expect(aimOnBoard(m, level.elements, planeY, world)).toBeNull();
  });

  it('the ray keeps its direction through the scale (a direction is not moved by the rig position)', () => {
    const rig = new THREE.Matrix4().makeScale(58, 58, 58).setPosition(32, -40, 70);
    const pose = new THREE.Matrix4().makeRotationX(-Math.PI / 4).setPosition(0, 1, 0);
    const ray = rayInCartridge(rig.elements, pose.elements);
    expect(ray.origin).toEqual({ x: 32, y: 18, z: 70 });
    expect(ray.direction.y).toBeCloseTo(-Math.SQRT1_2, 9);
    expect(ray.direction.z).toBeCloseTo(-Math.SQRT1_2, 9);
    const hit = hitPlaneY(ray, 0)!;
    expect(hit.z).toBeCloseTo(70 - 18, 9);
  });

  it('the aim reaches the command as aimWorldPos, and goes null when the ray leaves the board', () => {
    const input = new QuestInput();
    input.sampleFrame(sample({ aim: { x: 10, z: 12 } }));
    expect(input.command().aimWorldPos).toEqual({ x: 10, z: 12 });
    input.sampleFrame(sample({ aim: null }));
    expect(input.command().aimWorldPos).toBeNull();
  });
});

describe('Sprint 08: Bare-hand table steering, board pinch scrub, UI blocking, and smart-aim floss', () => {
  const ID_MAT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const HEAD = { x: 32, y: 20, z: 60 };

  function makeHand(
    handedness: 'left' | 'right',
    palmPos: { x: number; y: number; z: number },
    grabbing: boolean,
    pinching: boolean,
  ) {
    const names = [
      'wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
      'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
      'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
      'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
      'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip',
    ];
    const joints = new Map<string, object>();
    const idxMap = new Map<object, number>();
    for (let i = 0; i < names.length; i++) {
      const sp = { name: names[i] };
      joints.set(names[i], sp);
      idxMap.set(sp, i);
    }
    const raySpace = {};
    return {
      source: {
        handedness,
        targetRayMode: 'tracked-pointer' as const,
        targetRaySpace: raySpace,
        hand: { size: names.length, get: (n: string) => joints.get(n) },
      },
      frame: {
        getPose: (sp: unknown) =>
          sp === raySpace ? { transform: { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, palmPos.x, palmPos.y, palmPos.z, 1] } } : null,
        fillPoses: (spaces: readonly unknown[], _base: unknown, out: Float32Array) => {
          for (let i = 0; i < spaces.length; i++) {
            const idx = idxMap.get(spaces[i] as object) ?? i;
            const o = i * 16;
            out.set(ID_MAT, o);
            let x = palmPos.x;
            const y = palmPos.y;
            let z = palmPos.z;
            if (idx === 0) z += 0.04;
            else if (idx === 10) z -= 0.04;
            else if (idx === 4) { x += pinching ? 0.002 : 0.04; z -= 0.08; }
            else if (idx === 9) { x -= pinching ? 0.002 : 0.02; z -= 0.08; }
            else if (idx === 14 || idx === 19 || idx === 24) z -= grabbing ? 0.02 : 0.12;
            out[o + 12] = x; out[o + 13] = y; out[o + 14] = z;
          }
          return true;
        },
      },
    };
  }

  function comboFrame(a: ReturnType<typeof makeHand>, b: ReturnType<typeof makeHand>) {
    return {
      getPose: (sp: unknown, base: unknown) => a.frame.getPose(sp, base) ?? b.frame.getPose(sp, base),
      fillPoses: (spaces: readonly unknown[], base: unknown, out: Float32Array) => {
        const first = spaces[0] as { name?: string };
        return a.source.hand.get(first?.name ?? '') === first
          ? a.frame.fillPoses(spaces, base, out)
          : b.frame.fillPoses(spaces, base, out);
      },
    };
  }

  it('replays 96 frames at 72 Hz with 12 cm pull, covers both handedness and one-handed mode, UI blocking, smart-aim floss, and tracking loss', async () => {
    const { InputRouter } = await import('../src/quest/input/router');
    const { hasTableSteeringRoute } = await import('../src/quest/sessionLife');
    const dt = 1 / 72;

    for (const cfg of [
      { hand: 'right' as const, oneHanded: false },
      { hand: 'left' as const, oneHanded: false },
      { hand: 'right' as const, oneHanded: true },
    ]) {
      const router = new InputRouter();
      const input = new QuestInput();
      input.setView('table');
      router.setPrefs(cfg);
      const driveSide = cfg.oneHanded ? cfg.hand : cfg.hand === 'right' ? 'left' : 'right';
      const toolSide = cfg.hand;
      const driveOrigin = { x: driveSide === 'left' ? -0.25 : 0.25, y: 1.25, z: -0.35 };
      const toolOrigin = { x: toolSide === 'left' ? -0.25 : 0.25, y: 1.25, z: -0.35 };

      let maxMove = 0;
      let sawScrub = false;
      for (let f = 0; f < 96; f++) {
        const pulling = f >= 32 && f < 68;
        const grabbing = f >= 16 && f < 68;
        const pinching = !cfg.oneHanded && f >= 36 && f < 68;
        const pos = pulling
          ? { x: driveOrigin.x + 0.12, y: driveOrigin.y, z: driveOrigin.z - 0.04 }
          : driveOrigin;
        const dHand = makeHand(driveSide, pos, grabbing, pinching && cfg.oneHanded);
        const tHand = makeHand(toolSide, toolOrigin, false, pinching);
        router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
        router.setCabGrab(false, null, null, null, false);
        router.setTableGrab(true, 0, false);
        const routed = cfg.oneHanded
          ? router.sample([dHand.source], dHand.frame as never, {}, ID_MAT)
          : router.sample([dHand.source, tHand.source], comboFrame(dHand, tHand) as never, {}, ID_MAT);
        expect(hasTableSteeringRoute(routed, false)).toBe(true);
        input.sampleFrame({
          drive: routed.drive,
          tool: routed.tool,
          keys: null,
          head: HEAD,
          boardCentre: CENTRE,
          aim: null,
          dt,
        });
        const cmd = input.command(dt);
        maxMove = Math.max(maxMove, Math.hypot(cmd.moveX, cmd.moveZ));
        if (cmd.scrubHeld) sawScrub = true;
      }
      expect(maxMove).toBeGreaterThan(0.5);
      if (!cfg.oneHanded) expect(sawScrub).toBe(true);
      const afterRelease = input.command(dt);
      expect(Math.hypot(afterRelease.moveX, afterRelease.moveZ)).toBe(0);

      // UI bar / card priority blocks ONLY the blocked role (poking tool row mid-drive keeps steering live!).
      const dDriveLive = makeHand(driveSide, { x: driveOrigin.x + 0.1, y: driveOrigin.y, z: driveOrigin.z }, true, false);
      const tToolBar = makeHand(toolSide, toolOrigin, false, true);
      router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
      router.setTableGrab(true, 0, false, true);
      const toolBlockedOnly = cfg.oneHanded
        ? router.sample([dDriveLive.source], dDriveLive.frame as never, {}, ID_MAT)
        : router.sample([dDriveLive.source, tToolBar.source], comboFrame(dDriveLive, tToolBar) as never, {}, ID_MAT);
      input.sampleFrame({ drive: toolBlockedOnly.drive, tool: toolBlockedOnly.tool, keys: null, head: HEAD, boardCentre: CENTRE, aim: null, dt });
      expect(input.scrubHeld).toBe(false);

      // Blocking both roles stops both grab and scrub immediately.
      const dBlocked = makeHand(driveSide, { x: driveOrigin.x + 0.1, y: driveOrigin.y, z: driveOrigin.z }, true, true);
      router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
      router.setTableGrab(true, 0, true, true);
      const blocked = router.sample([dBlocked.source], dBlocked.frame as never, {}, ID_MAT);
      input.sampleFrame({ drive: blocked.drive, tool: blocked.tool, keys: null, head: HEAD, boardCentre: CENTRE, aim: null, dt });
      expect(input.scrubHeld).toBe(false);
      expect(blocked.drive?.axes[2] ?? 0).toBe(0);

      // One-handed latch check: pinch preceding grab keeps 'pinch' until released.
      if (cfg.oneHanded) {
        router.resetSession();
        router.setPrefs(cfg);
        router.setTableGrab(true, 0, false, false);
        const pFirst = makeHand(driveSide, driveOrigin, false, true);
        for (let i = 0; i < 16; i++) {
          router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
          router.sample([pFirst.source], pFirst.frame as never, {}, ID_MAT);
        }
        const pThenGrab = makeHand(driveSide, { x: driveOrigin.x + 0.1, y: driveOrigin.y, z: driveOrigin.z }, true, true);
        let latchOut = router.clear();
        for (let i = 0; i < 10; i++) {
          router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
          latchOut = router.sample([pThenGrab.source], pThenGrab.frame as never, {}, ID_MAT);
        }
        expect(latchOut.drive?.axes[2] ?? 0).toBe(0);
        // Release both -> fresh grab steers again.
        const released = makeHand(driveSide, driveOrigin, false, false);
        for (let i = 0; i < 16; i++) {
          router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
          router.sample([released.source], released.frame as never, {}, ID_MAT);
        }
        const freshGrab = makeHand(driveSide, driveOrigin, true, false);
        for (let i = 0; i < 16; i++) {
          router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
          router.sample([freshGrab.source], freshGrab.frame as never, {}, ID_MAT);
        }
        const movedGrab = makeHand(driveSide, { x: driveOrigin.x + 0.1, y: driveOrigin.y, z: driveOrigin.z }, true, false);
        for (let i = 0; i < 18; i++) {
          router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
          latchOut = router.sample([movedGrab.source], movedGrab.frame as never, {}, ID_MAT);
        }
        expect(latchOut.drive?.axes[2]).toBeGreaterThan(0.9);
      }

      // Floss bar action routes via smart aim (aimWorldPos: null).
      input.beginFlossGesture(null, null);
      input.fireFlossGesture();
      const flossCmd = input.command(dt);
      expect(flossCmd.fireFlossRequested).toBe(true);
      expect(flossCmd.aimWorldPos).toBeNull();

      // Tracking loss clears canSteerAtTable so Sprint 06's 0-tick guard still holds.
      router.beginFrame(dt, true, { x: 0, y: 1.5, z: 0 });
      router.setTableGrab(true, 0, false);
      const lost = router.sample([], null, {}, ID_MAT);
      expect(lost.canSteerAtTable).toBe(false);
      expect(hasTableSteeringRoute(lost, false)).toBe(false);
    }
  });
});
