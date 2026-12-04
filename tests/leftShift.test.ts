import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTROLS_STORAGE_KEY } from '../src/engine/controls/controlBindings';
import { InputManager } from '../src/engine/InputManager';

// Slice 1.5 on the web: "Also scrub with Left Shift", opt-in only (kbm.scrub = [k:44, k:225] in
// mouthlife.controls.v1). Every KeyboardEvent.code already lands in the held set, so Left Shift is
// one clause in the held scrub. A18-Shift: Shift+Tab still moves focus, Shift held + E Flosses, and
// letting go of Left Shift ends the scrub. Its native twin is the Mac's flagsChanged (A27, X1).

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
  vi.stubGlobal('navigator', { getGamepads: () => [] });
  const input = new InputManager(canvas as unknown as HTMLCanvasElement);
  let paused = false;
  input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE', isGameplayPaused: () => paused });
  const camera = new THREE.PerspectiveCamera();
  return {
    input,
    data,
    writes,
    keyDown: (code: string, extra: Record<string, unknown> = {}) => {
      const preventDefault = vi.fn();
      win.fire('keydown', { code, key: code, repeat: false, shiftKey: false, preventDefault, ...extra });
      return preventDefault;
    },
    keyUp: (code: string) => win.fire('keyup', { code }),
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

const SHIFT_ON = '{"v":1,"scrubMode":"hold","kbm":{"scrub":["k:44","k:225"]}}';

describe('Also scrub with Left Shift in the web input', () => {
  it('is off on a fresh install: Left Shift does not scrub, and nothing is stored', () => {
    const s = stage();
    expect(s.input.isScrubWithLeftShift()).toBe(false);
    s.keyDown('ShiftLeft');
    expect(s.input.isScrubInputActive()).toBe(false);
    expect(s.sample()).toMatchObject({ scrubHeld: false });
    expect(s.writes).toEqual([]);
  });

  it('reads the stored choice when the page opens', () => {
    expect(stage(SHIFT_ON).input.isScrubWithLeftShift()).toBe(true);
    expect(stage('{"v":1,"kbm":{"scrub":["k:44"]}}').input.isScrubWithLeftShift()).toBe(false);
    expect(stage('{{').input.isScrubWithLeftShift()).toBe(false);
  });

  it('once added, Left Shift scrubs while held, and letting go ends the scrub', () => {
    const s = stage(SHIFT_ON);
    s.keyDown('ShiftLeft');
    expect(s.input.isScrubInputActive()).toBe(true);
    expect(s.sample()).toMatchObject({ scrubHeld: true });
    s.keyUp('ShiftLeft');
    expect(s.input.isScrubInputActive()).toBe(false);
    expect(s.sample()).toMatchObject({ scrubHeld: false });
  });

  it('Right Shift is not Left Shift', () => {
    const s = stage(SHIFT_ON);
    s.keyDown('ShiftRight');
    expect(s.sample()).toMatchObject({ scrubHeld: false });
  });

  it('A18-Shift: Shift held + E Flosses and keeps scrubbing; Shift+Tab is left to the browser', () => {
    const s = stage(SHIFT_ON);
    expect(s.keyDown('ShiftLeft')).not.toHaveBeenCalled();
    s.keyDown('KeyE', { key: 'E', shiftKey: true });
    expect(s.sample()).toMatchObject({ scrubHeld: true, fireFlossRequested: true });
    expect(s.keyDown('Tab', { key: 'Tab', shiftKey: true })).not.toHaveBeenCalled();
  });

  it('turning it on and off takes effect at once and is written by read-modify-write', () => {
    const s = stage('{"v":1,"scrubMode":"auto","future":{"x":1}}');
    s.keyDown('ShiftLeft');
    expect(s.sample()).toMatchObject({ scrubHeld: false });
    s.input.setScrubWithLeftShift(true);
    expect(s.input.isScrubWithLeftShift()).toBe(true);
    expect(s.sample()).toMatchObject({ scrubHeld: true });
    expect(JSON.parse(s.data.get(CONTROLS_STORAGE_KEY) ?? 'null')).toEqual({
      v: 1,
      scrubMode: 'auto',
      future: { x: 1 },
      kbm: { scrub: ['k:44', 'k:225'] },
    });
    s.input.setScrubWithLeftShift(false);
    expect(s.sample()).toMatchObject({ scrubHeld: false });
    expect(JSON.parse(s.data.get(CONTROLS_STORAGE_KEY) ?? 'null')).toEqual({ v: 1, scrubMode: 'auto', future: { x: 1 } });
    expect(s.input.isScrubWhileMoving()).toBe(true);
  });

  it('a pause lets go of a held Left Shift and keeps the setting; it needs a fresh press after', () => {
    const s = stage(SHIFT_ON);
    s.keyDown('ShiftLeft');
    s.pause();
    s.resume();
    expect(s.input.isScrubWithLeftShift()).toBe(true);
    expect(s.sample()).toMatchObject({ scrubHeld: false });
    s.keyDown('ShiftLeft');
    expect(s.sample()).toMatchObject({ scrubHeld: true });
  });
});
