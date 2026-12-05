import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTROLS_COPY_PENDING } from '../src/config/controlsCopyPending';
import { CONTROLS_STORAGE_KEY, effectiveTable, parseControlModel } from '../src/engine/controls/controlBindings';
import type { GuideEnv } from '../src/engine/controls/controlsGuide';
import type { GamepadLike } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import { ControlsOverlay } from '../src/ui/ControlsOverlay';
import { type ControlsScreenModel, controlsScreenHtml } from '../src/ui/controlsScreen';
import { autoScrubToastText, scrubOnPillHtml } from '../src/ui/controlsUi';

// Slice 2.6b-web (lane W): the hold options in play and on the web Controls screen. The toggleAutoScrub
// action (no default binding before 2.12; a stored table binds it here) flips auto-scrub with
// resetScrub, stores the change and raises the toast that names the way back; the "Scrub on" pill shows
// while the toggle latch is on; Floss repeat and Surge auto-fire come from the stored model, with the
// session's zip and surgeAutoFireReady passed into the merge; "How buttons work" offers every choice.

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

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

function controller(pressed: number[] = []): GamepadLike {
  return {
    index: 0,
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  } as GamepadLike;
}

/** A running stage's page, driven by hand, with whatever the controls key already holds. */
function stage(stored: string | null = null) {
  vi.useFakeTimers({ toFake: ['performance'] });
  const data = new Map<string, string>(stored === null ? [] : [[CONTROLS_STORAGE_KEY, stored]]);
  const localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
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
  input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE' });
  const camera = new THREE.PerspectiveCamera();
  return {
    input,
    stored: () => JSON.parse(data.get(CONTROLS_STORAGE_KEY) ?? 'null') as Record<string, unknown> | null,
    keyDown: (code: string) => win.fire('keydown', { code, repeat: false, preventDefault: () => {} }),
    keyUp: (code: string) => win.fire('keyup', { code }),
    pad: (pressed: number[]) => {
      getGamepads.mockReturnValue([controller(pressed)]);
      input.pollGamepad();
    },
    sample: (env?: { zipActive: boolean; surgeAutoReady: boolean }) =>
      input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60, env),
  };
}

// DESIGN-212 F4: these start from Hold, which under v2 must be a chosen Hold (an unchosen one reads auto).
const N_TOGGLE = '{"v":1,"scrubMode":"hold","scrubModeChosen":true,"kbm":{"toggleAutoScrub":["k:17"]}}';

describe('toggleAutoScrub in play (2.6b-web, F5)', () => {
  it('a bound key flips hold to auto and back, stores scrubModeBeforeAuto, and raises the toast with the key', () => {
    const s = stage(N_TOGGLE);
    expect(s.input.isScrubWhileMoving()).toBe(false);
    s.keyDown('KeyN');
    s.keyUp('KeyN');
    expect(s.input.isScrubWhileMoving()).toBe(true);
    expect(s.stored()).toMatchObject({ scrubMode: 'auto', scrubModeBeforeAuto: 'hold', kbm: { toggleAutoScrub: ['k:17'] } });
    expect(s.input.takeAutoScrubToggle()).toEqual({ on: true, token: 'k:17' });
    expect(s.input.takeAutoScrubToggle()).toBeNull();
    s.keyDown('KeyN');
    s.keyUp('KeyN');
    expect(s.input.isScrubWhileMoving()).toBe(false);
    expect(s.stored()).toMatchObject({ scrubMode: 'hold' });
    expect(s.input.takeAutoScrubToggle()).toEqual({ on: false, token: 'k:17' });
  });

  it('A6: with W held a toggle edge leaves movement as it was; scrub follows the new mode', () => {
    const s = stage(N_TOGGLE);
    s.keyDown('KeyW');
    expect(s.sample()).toMatchObject({ moveZ: -1, scrubHeld: false });
    s.keyDown('KeyN');
    expect(s.sample()).toMatchObject({ moveZ: -1, scrubHeld: true });
    s.keyUp('KeyN');
    s.keyDown('KeyN');
    expect(s.sample()).toMatchObject({ moveZ: -1, scrubHeld: false });
  });

  it('F5: a scrub key held when auto turns off must be pressed again', () => {
    const s = stage('{"v":1,"scrubMode":"auto","kbm":{"toggleAutoScrub":["k:17"]}}');
    s.keyDown('Space');
    expect(s.sample()).toMatchObject({ scrubHeld: true });
    s.keyDown('KeyN');
    expect(s.input.isScrubWhileMoving()).toBe(false);
    expect(s.sample()).toMatchObject({ scrubHeld: false });
    s.keyUp('Space');
    s.keyDown('Space');
    expect(s.sample()).toMatchObject({ scrubHeld: true });
  });

  it('from Tap on, tap off it goes to auto and back to Tap on, tap off', () => {
    const s = stage('{"v":1,"scrubMode":"toggle","kbm":{"toggleAutoScrub":["k:17"]}}');
    s.keyDown('KeyN');
    s.keyUp('KeyN');
    expect(s.input.getScrubMode()).toBe('auto');
    expect(s.stored()).toMatchObject({ scrubModeBeforeAuto: 'toggle' });
    s.keyDown('KeyN');
    expect(s.input.getScrubMode()).toBe('toggle');
  });

  it('a controller button bound to it toggles too (RB, as 2.12 binds it)', () => {
    // DESIGN-212 F4: the keyboard's Hold is a chosen one, so it still reads hold under v2.
    const s = stage('{"v":1,"scrubMode":"hold","scrubModeChosen":true,"pad":{"toggleAutoScrub":["p:5"]}}');
    s.pad([]);
    s.pad([5]);
    // DESIGN-212 §2.2a: a controller button toggles the controller's own mode; the keyboard's stays.
    expect(s.input.isPadScrubWhileMoving()).toBe(true);
    expect(s.input.isScrubWhileMoving()).toBe(false);
    expect(s.stored()).toMatchObject({ scrubMode: 'hold', padScrubMode: 'auto', padScrubModeBeforeAuto: 'hold' });
    expect(s.input.takeAutoScrubToggle()).toEqual({ on: true, token: 'p:5' });
  });
});

describe('the Settings and pause toggle keep the mode before auto', () => {
  it('Tap on, tap off -> auto -> off returns to Tap on, tap off', () => {
    const s = stage('{"v":1,"scrubMode":"toggle"}');
    s.input.setScrubWhileMoving(true);
    expect(s.stored()).toMatchObject({ scrubMode: 'auto', scrubModeBeforeAuto: 'toggle' });
    s.input.setScrubWhileMoving(false);
    expect(s.input.getScrubMode()).toBe('toggle');
  });

  it('turning it on while it is already auto keeps the mode before auto', () => {
    const s = stage('{"v":1,"scrubMode":"auto","scrubModeBeforeAuto":"toggle"}');
    s.input.setScrubWhileMoving(true);
    s.input.setScrubWhileMoving(false);
    expect(s.input.getScrubMode()).toBe('toggle');
  });
});

describe('Tap on, tap off and the Scrub on pill', () => {
  it('Space flips the latch; the pill state follows it', () => {
    const s = stage();
    s.input.setScrubMode('toggle');
    expect(s.stored()).toMatchObject({ scrubMode: 'toggle' });
    expect(s.input.isScrubToggleOn()).toBe(false);
    s.keyDown('Space');
    s.keyUp('Space');
    expect(s.input.isScrubToggleOn()).toBe(true);
    expect(s.sample()).toMatchObject({ scrubHeld: true });
    s.keyDown('Space');
    s.keyUp('Space');
    expect(s.input.isScrubToggleOn()).toBe(false);
  });

  it('the pill reads "Scrub on" and is hidden while the latch is off', () => {
    expect(scrubOnPillHtml(true)).toContain('>Scrub on<');
    expect(scrubOnPillHtml(true)).not.toMatch(/\shidden/);
    expect(scrubOnPillHtml(false)).toMatch(/\shidden/);
  });

  it('the toast names the way back, translated whole and then filled', () => {
    const t = (s: string) => (s === 'Auto-scrub on. {0} turns it off.' ? '«{0}» éteint.' : s);
    expect(autoScrubToastText(true, 'RB')).toBe('Auto-scrub on. RB turns it off.');
    expect(autoScrubToastText(false, 'N')).toBe('Auto-scrub off. N turns it on.');
    expect(autoScrubToastText(true, 'RB', t)).toBe('«RB» éteint.');
  });
});

describe('Floss repeat and Surge auto-fire from the stored model', () => {
  it('tap mode: one Floss per press', () => {
    const s = stage();
    s.keyDown('KeyE');
    expect(s.sample()).toMatchObject({ fireFlossRequested: true });
    expect(s.sample()).toMatchObject({ fireFlossRequested: false });
  });

  it('Hold to repeat: a held E asks for Floss every step until a zip starts, then waits for a release (F13)', () => {
    const s = stage();
    s.input.setFlossMode('repeat');
    expect(s.stored()).toMatchObject({ flossMode: 'repeat' });
    s.keyDown('KeyE');
    const free = { zipActive: false, surgeAutoReady: false };
    expect(s.sample(free)).toMatchObject({ fireFlossRequested: true });
    expect(s.sample(free)).toMatchObject({ fireFlossRequested: true });
    expect(s.sample({ zipActive: true, surgeAutoReady: false })).toMatchObject({ fireFlossRequested: false });
    expect(s.sample(free)).toMatchObject({ fireFlossRequested: false });
    s.keyUp('KeyE');
    s.keyDown('KeyE');
    expect(s.sample(free)).toMatchObject({ fireFlossRequested: true });
  });

  it('Fire when full fires only when the session says the meter filled in play', () => {
    const s = stage('{"v":1,"scrubMode":"hold","surgeMode":"autoFire"}');
    expect(s.input.getSurgeMode()).toBe('autoFire');
    expect(s.sample({ zipActive: false, surgeAutoReady: false })).toMatchObject({ fireRinseRequested: false });
    expect(s.sample({ zipActive: false, surgeAutoReady: true })).toMatchObject({ fireRinseRequested: true });
    // Without the session's word (an old caller), it never fires by itself.
    expect(s.sample()).toMatchObject({ fireRinseRequested: false });
    s.input.setSurgeMode('press');
    expect(s.sample({ zipActive: false, surgeAutoReady: true })).toMatchObject({ fireRinseRequested: false });
  });

  it('main passes the session’s zip and surgeAutoFireReady into the merge', () => {
    const main = read('src/main.ts');
    expect(main).toContain('zipActive: session.probeZip !== null');
    expect(main).toContain('surgeAutoReady: session.surgeAutoFireReady');
  });
});

// ---------------------------------------------------------------- the Controls screen

const table = effectiveTable(parseControlModel(null), 'web', 'legacy');
const env = (o: Partial<GuideEnv> = {}): GuideEnv => ({
  platform: 'web', coarse: false, fine: true, maxTouchPoints: 0, keyboardSeen: false, padName: null,
  lastGameplayInput: null, iosKeyboard: false, iosController: false, ...o,
});
const model = (o: Partial<ControlsScreenModel> = {}): ControlsScreenModel => ({
  env: env(), input: 'kbm', scrubMode: 'hold', flossMode: 'tap', surgeMode: 'press', surgeAvailable: true,
  leftShift: false, shiftWarnOpen: false, onMac: false, steer: false, family: 'xbox', table, footer: 'keys', ...o,
});

describe('"How buttons work" choices (2.6b-web)', () => {
  it('Scrub: Hold, Tap on, tap off, Automatic; Floss: Tap, Hold to repeat; Surge: Press, Fire when full', () => {
    const html = controlsScreenHtml(model({ scrubMode: 'toggle', flossMode: 'repeat', surgeMode: 'autoFire' }));
    expect((html.match(/role="radiogroup"/g) ?? []).length).toBe(3);
    const radios = Array.from(html.matchAll(/id="controls-(\w+)-(\w+)" role="radio" aria-checked="(true|false)"[^>]*>([^<]*)</g), (m) => [m[1], m[2], m[3], m[4]]);
    expect(radios).toEqual([
      ['scrub', 'hold', 'false', 'Hold'],
      ['scrub', 'toggle', 'true', 'Tap on, tap off'],
      ['scrub', 'auto', 'false', 'Automatic'],
      ['floss', 'tap', 'false', 'Tap'],
      ['floss', 'repeat', 'true', 'Hold to repeat'],
      ['surge', 'press', 'false', 'Press'],
      ['surge', 'autoFire', 'true', 'Fire when full'],
    ]);
    expect(html).toContain('Hold to keep flossing without tapping.');
    expect(html).toContain('Fires by itself as soon as the meter fills.');
    expect(html).toContain('Automatic scrubs whenever you move.');
    // The block sits above the switcher.
    expect(html.indexOf('controls-surge-autoFire')).toBeLessThan(html.indexOf('role="tablist"'));
  });

  it('Fire when full shows only while SURGE_AUTOFIRE_AVAILABLE', () => {
    const html = controlsScreenHtml(model({ surgeAvailable: false }));
    expect(html).not.toContain('Fire when full');
    expect(html).not.toContain('id="controls-surge-');
    expect((html.match(/role="radiogroup"/g) ?? []).length).toBe(2);
  });

  it('the screen writes each choice only when it changes', () => {
    const state = { scrub: 'hold' as const as 'hold' | 'toggle' | 'auto', floss: 'tap' as 'tap' | 'repeat', surge: 'press' as 'press' | 'autoFire' };
    const deps = {
      getScrubMode: () => state.scrub,
      setScrubMode: vi.fn((m: 'hold' | 'toggle' | 'auto') => { state.scrub = m; }),
      getFlossMode: () => state.floss,
      setFlossMode: vi.fn((m: 'tap' | 'repeat') => { state.floss = m; }),
      getSurgeMode: () => state.surge,
      setSurgeMode: vi.fn((m: 'press' | 'autoFire') => { state.surge = m; }),
      isLeftShift: () => false,
      setLeftShift: vi.fn(),
      isSteerEnabled: () => false,
      setSteerEnabled: vi.fn(),
      getEnv: () => env(),
      getTable: () => table,
      getPadFamily: () => 'xbox' as const,
      onMac: () => false,
    };
    const changed = vi.fn();
    const screen = new ControlsOverlay(deps, { onClose: vi.fn(), onChanged: changed });
    screen.chooseScrub('toggle');
    screen.chooseScrub('toggle');
    screen.chooseFloss('repeat');
    screen.chooseFloss('repeat');
    screen.chooseSurge('autoFire');
    expect(deps.setScrubMode).toHaveBeenCalledExactlyOnceWith('toggle', 'kbm'); // DESIGN-212 F2: the section's class
    expect(deps.setFlossMode).toHaveBeenCalledExactlyOnceWith('repeat');
    expect(deps.setSurgeMode).toHaveBeenCalledExactlyOnceWith('autoFire');
    expect(changed).toHaveBeenCalledTimes(3);
    expect(screen.model()).toMatchObject({ scrubMode: 'toggle', flossMode: 'repeat', surgeMode: 'autoFire' });
  });

  it('main wires the screen’s choices to InputManager', () => {
    const main = read('src/main.ts');
    // DESIGN-212 §2.2a (F2): each section's Scrub row passes its class (kbm or pad).
    expect(main).toContain('getScrubMode: (cls) => input.getScrubMode(cls)');
    expect(main).toContain('setScrubMode: (mode, cls) => input.setScrubMode(mode, cls)');
    expect(main).toContain('setFlossMode: (mode) => input.setFlossMode(mode)');
    expect(main).toContain('setSurgeMode: (mode) => input.setSurgeMode(mode)');
  });

  it('the HUD shows the Scrub on pill beside the goal line and the toggle toast', () => {
    const hud = read('src/ui/TelemetryHudOverlay.ts');
    expect(hud).toContain('scrubOnPillHtml(');
    expect(hud).toContain('takeAutoScrubToggle');
    expect(hud).toContain('autoScrubToastText(');
  });
});

describe('the 2.6 copy has its callers (pending entries deleted)', () => {
  it('no 2.6 entry is left in controlsCopyPending', () => {
    for (const id of [
      'controls.floss.tap', 'controls.floss.repeat', 'controls.floss.help', 'controls.surge.press', 'controls.surge.autoFire',
      'controls.surge.help', 'controls.scrub.togglePill', 'controls.toast.autoOn', 'controls.toast.autoOff',
    ]) {
      expect(CONTROLS_COPY_PENDING[id], id).toBeUndefined();
    }
  });
});
