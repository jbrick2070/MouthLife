import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTROLS_STORAGE_KEY } from '../src/engine/controls/controlBindings';
import type { GamepadLike } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';

// Auto-scrub on the web (slice 1.3): "Scrub automatically while moving" is a setting the input
// keeps (mouthlife.controls.v1), applied to the final move in sampleSessionCommand and in
// isScrubInputActive, so the foam and the scrub sound follow it (A6-foam). Letting go of input
// never turns it off (the native twin keeps it through resetStageInput: MacStageInputTests).

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Listener = (e: Record<string, unknown>) => void;

function target() {
  const listeners = new Map<string, Listener[]>();
  return {
    addEventListener(type: string, fn: Listener): void {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    fire(type: string, e: Record<string, unknown> = {}): void {
      for (const fn of listeners.get(type) ?? []) fn({ type, ...e });
    },
  };
}

function controller(axes = [0, 0, 0, 0], pressed: number[] = []): GamepadLike {
  return {
    index: 0,
    id: 'Controller 0',
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  };
}

/** A running stage's page, driven by hand, with whatever the controls key already holds. */
function stage(stored: string | null = null) {
  vi.useFakeTimers({ toFake: ['performance'] });
  const data = new Map<string, string>(stored === null ? [] : [[CONTROLS_STORAGE_KEY, stored]]);
  const writes: string[] = [];
  const localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      writes.push(k);
      data.set(k, v);
    },
    removeItem: (k: string) => {
      writes.push(k);
      data.delete(k);
    },
  };
  const win = target();
  const doc = { ...target(), hasFocus: () => true, visibilityState: 'visible', querySelectorAll: () => [] };
  const canvas = { ...target(), setPointerCapture: () => {} };
  vi.stubGlobal('window', { addEventListener: win.addEventListener, localStorage, innerWidth: 1280, innerHeight: 800 });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('Element', class {});
  const getGamepads = vi.fn<() => Array<GamepadLike | null>>(() => []);
  vi.stubGlobal('navigator', { getGamepads });
  const input = new InputManager(canvas as unknown as HTMLCanvasElement);
  let paused = false;
  input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE', isGameplayPaused: () => paused });
  const camera = new THREE.PerspectiveCamera();
  return {
    input,
    data,
    writes,
    keyDown: (code: string) => win.fire('keydown', { code, repeat: false, preventDefault: () => {} }),
    keyUp: (code: string) => win.fire('keyup', { code }),
    pad: (...pads: Array<GamepadLike | null>) => {
      getGamepads.mockReturnValue(pads);
      input.pollGamepad();
    },
    sample: (gated = false) => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, gated, 1 / 60),
    pause: () => {
      paused = true;
      input.releaseAllInput();
    },
    resume: () => {
      paused = false;
    },
  };
}

describe('auto-scrub in the web input', () => {
  it('is on on a fresh install: W alone moves and scrubs, and nothing is stored', () => {
    // DESIGN-212 F4: 2.12 turns keyboard auto-scrub on by default (owner decision D1).
    const s = stage();
    expect(s.input.isScrubWhileMoving()).toBe(true);
    s.keyDown('KeyW');
    expect(s.input.isScrubInputActive()).toBe(true);
    expect(s.sample()).toMatchObject({ moveZ: -1, scrubHeld: true });
    expect(s.writes).toEqual([]);
  });

  it('reads the stored setting when the page opens', () => {
    expect(stage('{"v":1,"scrubMode":"auto"}').input.isScrubWhileMoving()).toBe(true);
    // DESIGN-212 F4: under v2 only a chosen hold counts; an unchosen hold and a corrupt value read the default (auto).
    expect(stage('{"v":1,"scrubMode":"hold","scrubModeChosen":true}').input.isScrubWhileMoving()).toBe(false);
    expect(stage('{"v":1,"scrubMode":"hold"}').input.isScrubWhileMoving()).toBe(true);
    expect(stage('{{').input.isScrubWhileMoving()).toBe(true);
  });

  it('A6-foam: with auto on and only W held, the brush scrubs, so the foam and scrub sound run', () => {
    const s = stage('{"v":1,"scrubMode":"auto"}');
    s.keyDown('KeyW');
    expect(s.input.isScrubInputActive()).toBe(true);
    expect(s.sample()).toMatchObject({ moveZ: -1, scrubHeld: true });
    s.keyUp('KeyW');
    expect(s.input.isScrubInputActive()).toBe(false);
    expect(s.sample()).toMatchObject({ moveZ: 0, scrubHeld: false });
  });

  it('a sample gated by a transition stays neutral', () => {
    const s = stage('{"v":1,"scrubMode":"auto"}');
    s.keyDown('KeyW');
    expect(s.sample(true)).toMatchObject({ moveX: 0, moveZ: 0, scrubHeld: false });
  });

  it('Space still scrubs standing still with auto on', () => {
    const s = stage('{"v":1,"scrubMode":"auto"}');
    s.keyDown('Space');
    expect(s.sample()).toMatchObject({ moveX: 0, moveZ: 0, scrubHeld: true });
  });

  it('counts the controller stick after its dead zone (the final move)', () => {
    // DESIGN-212 §2.2a: the stick follows the controller's own mode (padScrubMode), not the keyboard's.
    const s = stage('{"v":1,"padScrubMode":"auto"}');
    s.pad(controller());
    s.pad(controller([0.5, 0, 0, 0]));
    expect(s.sample()).toMatchObject({ scrubHeld: true });
    expect(s.input.isScrubInputActive()).toBe(true);
    s.pad(controller([0.1, 0, 0, 0])); // inside the dead zone: not moving
    expect(s.sample()).toMatchObject({ moveX: 0, scrubHeld: false });
    expect(s.input.isScrubInputActive()).toBe(false);
  });

  it('turning it on and off takes effect at once and is written by read-modify-write', () => {
    // DESIGN-212 F4: the start is a chosen hold, which is what this test means under v2.
    const s = stage('{"v":1,"scrubMode":"hold","scrubModeChosen":true,"future":{"x":1}}');
    s.keyDown('KeyD');
    expect(s.sample().scrubHeld).toBe(false);
    s.input.setScrubWhileMoving(true);
    expect(s.input.isScrubWhileMoving()).toBe(true);
    expect(s.sample()).toMatchObject({ moveX: 1, scrubHeld: true });
    // 2.6b-web: turning it on keeps the mode it leaves, so turning it off goes back there.
    // DESIGN-212 F1: both writes are deliberate choices, marked with scrubModeChosen.
    expect(JSON.parse(s.data.get(CONTROLS_STORAGE_KEY) ?? 'null')).toEqual({ v: 1, scrubMode: 'auto', scrubModeBeforeAuto: 'hold', scrubModeChosen: true, future: { x: 1 } });
    s.input.setScrubWhileMoving(false);
    expect(s.sample().scrubHeld).toBe(false);
    expect(JSON.parse(s.data.get(CONTROLS_STORAGE_KEY) ?? 'null')).toEqual({ v: 1, scrubMode: 'hold', scrubModeBeforeAuto: 'hold', scrubModeChosen: true, future: { x: 1 } });
  });

  it('releaseAllInput lets go of the keys but never turns auto-scrub off (twin of resetStageInput)', () => {
    const s = stage('{"v":1,"scrubMode":"auto"}');
    s.keyDown('KeyW');
    expect(s.sample().scrubHeld).toBe(true);
    s.pause();
    expect(s.input.isScrubWhileMoving()).toBe(true);
    expect(s.sample()).toMatchObject({ moveZ: 0, scrubHeld: false });
    s.resume();
    s.keyUp('KeyW');
    s.keyDown('KeyW');
    expect(s.sample()).toMatchObject({ moveZ: -1, scrubHeld: true });
    expect(s.writes).toEqual([]);
  });

  it('keeps the setting out of the name of the thumb stick parameter (autoScrub)', () => {
    const src = readFileSync(join(__dirname, '..', 'src', 'engine', 'InputManager.ts'), 'utf8');
    expect(src).toContain('setVirtualMove(dx: number, dz: number, autoScrub = true)');
    expect(src).toMatch(/scrubWhileMoving/);
  });
});
