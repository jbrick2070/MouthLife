import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTROLS_STORAGE_KEY } from '../src/engine/controls/controlBindings';
import { GamepadInput, GAMEPAD_IDLE, type GamepadLike } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import type { AppMode } from '../src/engine/types';

// Slice 2.3a: the web stage reads keys, mouse buttons and the controller through the table, the
// resolver and the mailbox, with today's (legacy) defaults. A16-legacy, A19, the movement
// precedence (DESIGN §2.8: keys and the D-pad win, then the stick, then the thumb stick, pointer
// and touch), the controller's button mask with the trigger hysteresis, and back* for B in menus.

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

function pad(pressed: number[] = [], axes = [0, 0, 0, 0], rt = 0): GamepadLike {
  return {
    index: 0,
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD)',
    mapping: 'standard',
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : i === 7 ? rt : 0 })),
  };
}

/** A running stage's page with whatever the controls key already holds, driven by hand. */
function stage(stored: string | null = null, startMode: AppMode = 'ARCADE') {
  vi.useFakeTimers({ toFake: ['performance'] });
  const data = new Map<string, string>(stored === null ? [] : [[CONTROLS_STORAGE_KEY, stored]]);
  const localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  const win = target();
  const orientation = target();
  const doc = { ...target(), hasFocus: () => true, visibilityState: 'visible', querySelectorAll: () => [] };
  const canvas = { ...target(), setPointerCapture: () => {} };
  vi.stubGlobal('window', {
    addEventListener: win.addEventListener,
    localStorage,
    innerWidth: 1280,
    innerHeight: 800,
    screen: { orientation: { addEventListener: orientation.addEventListener } },
  });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('Element', class {});
  let current: GamepadLike | null = null;
  vi.stubGlobal('navigator', { getGamepads: () => [current] });
  const input = new InputManager(canvas as unknown as HTMLCanvasElement);
  let mode = startMode;
  input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => mode });
  const camera = new THREE.PerspectiveCamera();
  const mouse = (type: string, button: number, buttons: number, on: 'canvas' | 'window') => {
    const e = { pointerId: 1, pointerType: 'mouse', clientX: 640, clientY: 400, button, buttons, target: canvas };
    if (on === 'canvas') {
      win.fire(type, e);
      canvas.fire(type, e);
    } else {
      win.fire(type, e);
    }
  };
  return {
    input,
    win,
    orientation,
    setMode: (m: AppMode) => {
      mode = m;
    },
    keyDown: (code: string, extra: Record<string, unknown> = {}) => {
      const preventDefault = vi.fn();
      win.fire('keydown', { code, key: code, repeat: false, shiftKey: false, preventDefault, ...extra });
      return preventDefault;
    },
    keyUp: (code: string) => win.fire('keyup', { code }),
    poll: (next: GamepadLike | null) => {
      current = next;
      input.pollGamepad();
    },
    rightDown: () => mouse('pointerdown', 2, 2, 'canvas'),
    rightUp: () => mouse('pointerup', 2, 0, 'window'),
    leftDown: () => mouse('pointerdown', 0, 1, 'canvas'),
    /** Right pressed while left is held: a chord arrives as a pointermove. */
    chordRight: () => mouse('pointermove', -1, 3, 'canvas'),
    sample: () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60),
  };
}

// DESIGN-212 F4: 2.12 plays the v2 tables, so this was "A16-legacy"; L ; ' lead, and E Q R and C X Z also work.
describe('A16: the 2.12 keys, read through the table', () => {
  it('L, ; and \' fire Floss, Surge and Scan, and so do E, Q and R, and C, X and Z', () => {
    for (const [floss, surge, scan] of [['KeyL', 'Semicolon', 'Quote'], ['KeyE', 'KeyQ', 'KeyR'], ['KeyC', 'KeyX', 'KeyZ']]) {
      const s = stage();
      s.keyDown(floss);
      s.keyDown(surge);
      s.keyDown(scan);
      expect(s.sample(), floss).toMatchObject({ fireFlossRequested: true, fireRinseRequested: true, fireDiscloseRequested: true });
    }
  });

  it('a repeat does nothing', () => {
    const s = stage();
    s.keyDown('KeyE');
    s.sample();
    s.keyDown('KeyE', { repeat: true });
    expect(s.sample().fireFlossRequested).toBe(false);
  });

  it('a stored key override is what the stage reads (the table, not literals)', () => {
    const s = stage('{"v":1,"scrubMode":"hold","kbm":{"floss":["k:15"]}}');
    s.keyDown('KeyE');
    expect(s.sample().fireFlossRequested).toBe(false);
    s.keyDown('KeyL');
    expect(s.sample().fireFlossRequested).toBe(true);
  });

  it('a stored controller override is what the stage reads', () => {
    const s = stage('{"v":1,"scrubMode":"hold","pad":{"floss":["p:0"]}}');
    s.poll(pad());
    s.poll(pad([0]));
    expect(s.sample()).toMatchObject({ fireFlossRequested: true, scrubHeld: false });
    s.poll(pad([0], [0, 0, 0, 0], 0.9));
    expect(s.sample().scrubHeld).toBe(true);
  });

  it('bound stage keys keep the browser default away in play, not on Home; modifier keys never', () => {
    const s = stage('{"v":1,"scrubMode":"hold","kbm":{"scrub":["k:44","k:225"]}}');
    expect(s.keyDown('Space')).toHaveBeenCalled();
    expect(s.keyDown('KeyW')).toHaveBeenCalled();
    expect(s.keyDown('ShiftLeft', { shiftKey: true })).not.toHaveBeenCalled();
    expect(s.keyDown('KeyJ')).not.toHaveBeenCalled(); // DESIGN-212 F4: L is bound under v2, so an unbound key is J
    expect(s.keyDown('KeyM')).not.toHaveBeenCalled(); // global: main.ts owns it
    s.setMode('HUB');
    expect(s.keyDown('KeyA')).not.toHaveBeenCalled();
  });
});

describe('movement precedence (§2.8, the stated web change)', () => {
  it('keys win over the controller stick instead of summing with it', () => {
    const s = stage();
    s.poll(pad());
    s.poll(pad([], [0.9, 0, 0, 0]));
    s.keyDown('KeyW');
    expect(s.sample()).toMatchObject({ moveX: 0, moveZ: -1 });
    s.keyUp('KeyW');
    expect(s.sample().moveX).toBeGreaterThan(0.8);
  });

  it('the D-pad overrides the stick instead of summing with it', () => {
    const s = stage();
    s.poll(pad());
    s.poll(pad([15], [-1, 0, 0, 0]));
    expect(s.sample()).toMatchObject({ moveX: 1, moveZ: 0 });
  });

  it('keys and the D-pad are one digital move', () => {
    const s = stage();
    s.poll(pad());
    s.poll(pad([12]));
    s.keyDown('KeyD');
    expect(s.sample()).toMatchObject({ moveX: 1, moveZ: -1 });
  });

  it('keys win over the thumb stick, and the controller stick does too', () => {
    const s = stage();
    s.input.setVirtualStick(0.5, 0, true);
    s.keyDown('KeyS');
    expect(s.sample()).toMatchObject({ moveX: 0, moveZ: 1, scrubHeld: true });
    s.keyUp('KeyS');
    s.poll(pad());
    s.poll(pad([], [0, -1, 0, 0]));
    expect(s.sample()).toMatchObject({ moveX: 0, moveZ: -1 });
    s.poll(pad());
    expect(s.sample()).toMatchObject({ moveX: 0.5, moveZ: 0 });
  });
});

describe('the mouse lane', () => {
  it('right-click still Flosses with today’s table (m:2 is not in defaults.legacy yet)', () => {
    const s = stage();
    s.rightDown();
    expect(s.sample().fireFlossRequested).toBe(true);
    s.rightUp();
    expect(s.sample().fireFlossRequested).toBe(false);
  });

  it('right-click while the left button scrubs Flosses and keeps scrubbing', () => {
    const s = stage();
    s.leftDown();
    s.chordRight();
    expect(s.sample()).toMatchObject({ fireFlossRequested: true, scrubHeld: true });
  });

  it('a stored right-click binding goes through the table', () => {
    const s = stage('{"v":1,"scrubMode":"hold","kbm":{"scan":["m:2"]}}');
    s.rightDown();
    expect(s.sample()).toMatchObject({ fireFlossRequested: false, fireDiscloseRequested: true });
  });
});

describe('A19: a resize or an orientation change lets go of keys and the controller', () => {
  it.each(['resize', 'orientation'])('%s while holding gives a neutral state until a fresh press', (kind) => {
    const s = stage();
    s.poll(pad());
    s.poll(pad([0, 15]));
    s.keyDown('KeyW');
    s.keyDown('KeyE');
    if (kind === 'resize') s.win.fire('resize');
    else s.orientation.fire('change');
    expect(s.sample()).toMatchObject({ moveX: 0, moveZ: 0, scrubHeld: false, fireFlossRequested: false });
    s.keyDown('KeyW', { repeat: true });
    s.poll(pad([0, 15]));
    expect(s.sample()).toMatchObject({ moveX: 0, moveZ: 0, scrubHeld: false });
    s.keyUp('KeyW');
    s.keyDown('KeyW');
    s.poll(pad());
    s.poll(pad([0]));
    expect(s.sample()).toMatchObject({ moveZ: -1, scrubHeld: true });
  });

  it('leaves the thumb stick and a finger alone (they are not key or controller lanes)', () => {
    const s = stage();
    s.input.setVirtualStick(1, 0, true);
    s.win.fire('resize');
    expect(s.sample()).toMatchObject({ moveX: 1, scrubHeld: true });
  });
});

describe('the controller’s button mask and the trigger hysteresis (§2.7)', () => {
  it('GamepadInput reports the standard buttons as a mask, RT through 0.35/0.25', () => {
    const g = new GamepadInput();
    expect(GAMEPAD_IDLE.buttons).toBe(0);
    expect(g.poll([pad([0, 9])]).buttons).toBe((1 << 0) | (1 << 9));
    const rt = [0.3, 0.36, 0.3, 0.26, 0.25, 0.36].map((v) => (g.poll([pad([], [0, 0, 0, 0], v)]).buttons & (1 << 7)) !== 0);
    expect(rt).toEqual([false, true, true, true, false, true]);
  });

  it('a held RT keeps scrubbing between 0.25 and 0.35 in play', () => {
    const s = stage();
    s.poll(pad());
    s.poll(pad([], [0, 0, 0, 0], 0.5));
    expect(s.sample().scrubHeld).toBe(true);
    s.poll(pad([], [0, 0, 0, 0], 0.3));
    expect(s.sample().scrubHeld).toBe(true);
    s.poll(pad([], [0, 0, 0, 0], 0.25));
    expect(s.sample().scrubHeld).toBe(false);
  });

  it('menus read B as back*, not scan* (G1 rename)', () => {
    const g = new GamepadInput();
    g.poll([pad()]);
    const b = g.poll([pad([1])]);
    expect(b).toMatchObject({ backPressed: true, backHeld: true });
    expect('scanPressed' in b || 'scanHeld' in b).toBe(false);
  });
});

describe('source: the stage routes through the resolver and mailbox', () => {
  const src = readFileSync(join(__dirname, '..', 'src/engine/InputManager.ts'), 'utf8');
  it('reads the effective table with the defaults version and publishes into one mailbox', () => {
    expect(src).toContain('effectiveTable(parseControlModel(this.controlsRaw), \'web\', CONTROLS_DEFAULTS_VERSION)');
    expect(src).toContain('private readonly mailbox = new ControlMailbox()');
    expect(src).toMatch(/this\.resolver\.publish\(this\.mailbox, this\.analog\(\)\);\s*const mb = this\.mailbox\.take\(\);/);
    expect(src).toContain('mergeCommand(');
    expect(src).not.toContain('keysDown');
    expect(src).not.toMatch(/code === 'Key[EQR]'/);
  });
  it('lets go on resize and orientation change', () => {
    expect(src).toContain("window.addEventListener('resize'");
    expect(src).toContain("orientation?.addEventListener?.('change'");
  });
});
