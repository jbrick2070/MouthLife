import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type BindingClass,
  CONTROLS_STORAGE_KEY,
  type ControlChanges,
  effectiveTable,
  padScrubModeInForce,
  parseControlModel,
  parseControlSettings,
  type ScrubMode,
  scrubModeInForce,
  withControlChanges,
  withScrubModeChoice,
  withScrubWhileMoving,
  withScrubWithLeftShift,
  withToggledAutoScrub,
} from '../src/engine/controls/controlBindings';
import { ControlResolver } from '../src/engine/controls/controlResolver';
import type { GamepadLike } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import { RESET_ALL_CHANGES } from '../src/ui/controlsRemap';

// DESIGN-212 F1 (§2.2, §2.2a): the scrub mode in force, by defaults version, and the writers that
// mark a deliberate choice with scrubModeChosen. A40 (scrubInForce) and A41 (scrubWrites) read
// tests/fixtures/controlBindings.json, settings; the native twin is
// native-apple/Tests/MouthLifeCoreTests/ControlScrubDefaultTests.swift. Each case names its version,
// so the cases mean the same before and after the 2.12 flip (lane F4).

type Version = 'legacy' | 'v2';
type Json = Record<string, unknown>;
interface InForce { name: string; raw: string | null; version: Version; scrubMode: ScrubMode; padScrubMode: ScrubMode; scrubModeChosen: boolean }
interface Write {
  name: string;
  raw: string | null;
  version: Version;
  op: 'setScrubWhileMoving' | 'toggleAutoScrub' | 'changes' | 'leftShift' | 'resetAll' | 'setScrubMode';
  on?: boolean;
  cls?: BindingClass;
  mode?: ScrubMode;
  patch?: Json;
  stored?: Json;
  storedHas?: Json;
  storedLacks?: string[];
  scrubMode: ScrubMode;
  padScrubMode: ScrubMode;
}
const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  settings: { scrubInForce: InForce[]; scrubWrites: Write[] };
};

/** The stored object a raw value holds when it is a version-1 object (what the helpers read), else null. */
function v1Object(raw: string | null): Json | null {
  if (raw === null) return null;
  try {
    const o = JSON.parse(raw) as unknown;
    return o && typeof o === 'object' && !Array.isArray(o) && (o as Json).v === 1 ? (o as Json) : null;
  } catch {
    return null;
  }
}

describe('A40: the scrub mode in force', () => {
  it('there are cases for both versions and for the controller', () => {
    const cases = fx.settings.scrubInForce;
    expect(cases.some((c) => c.version === 'legacy')).toBe(true);
    expect(cases.some((c) => c.version === 'v2')).toBe(true);
    expect(cases.some((c) => c.padScrubMode !== 'hold')).toBe(true);
  });

  it.each(fx.settings.scrubInForce.map((v) => [`${v.version}: ${v.name}`, v] as const))('%s', (_n, v) => {
    const settings = parseControlSettings(v.raw, v.version);
    const model = parseControlModel(v.raw, v.version);
    expect(settings.scrubMode).toBe(v.scrubMode);
    expect(settings.scrubWhileMoving).toBe(v.scrubMode === 'auto');
    expect(model.scrubMode).toBe(v.scrubMode);
    expect(model.scrubModeChosen).toBe(v.scrubModeChosen);
    expect(model.padScrubMode).toBe(v.padScrubMode);
    expect(scrubModeInForce(v1Object(v.raw), v.version)).toBe(v.scrubMode);
    expect(padScrubModeInForce(v1Object(v.raw))).toBe(v.padScrubMode);
  });
});

/** The value after one operation of the case, as the web edition does it. */
function apply(v: Write): string {
  switch (v.op) {
    case 'setScrubWhileMoving':
      return withScrubWhileMoving(v.raw, v.on as boolean, v.version);
    case 'toggleAutoScrub':
      return withToggledAutoScrub(v.raw, v.version, v.cls ?? 'kbm');
    case 'changes':
      return withControlChanges(v.raw, v.patch as ControlChanges);
    case 'leftShift':
      return withScrubWithLeftShift(v.raw, v.on as boolean);
    case 'resetAll':
      return withControlChanges(v.raw, RESET_ALL_CHANGES);
    case 'setScrubMode':
      return withScrubModeChoice(v.raw, v.mode as ScrubMode, v.cls ?? 'kbm', v.version);
  }
}

describe('A41: the scrub writes', () => {
  it.each(fx.settings.scrubWrites.map((v) => [`${v.version}, ${v.op}: ${v.name}`, v] as const))('%s', (_n, v) => {
    const out = apply(v);
    const stored = JSON.parse(out) as Json;
    if (v.stored) expect(stored).toEqual(v.stored);
    for (const [k, want] of Object.entries(v.storedHas ?? {})) expect(stored[k], k).toEqual(want);
    for (const k of v.storedLacks ?? []) expect(stored, k).not.toHaveProperty(k);
    const model = parseControlModel(out, v.version);
    expect(model.scrubMode).toBe(v.scrubMode);
    expect(model.padScrubMode).toBe(v.padScrubMode);
    expect(parseControlSettings(out, v.version).scrubMode).toBe(v.scrubMode);
  });

  it('the resolver toggle takes the version and the class (A41 threading)', () => {
    for (const v of fx.settings.scrubWrites.filter((w) => w.op === 'toggleAutoScrub')) {
      const cls = v.cls ?? 'kbm';
      const r = new ControlResolver(effectiveTable(parseControlModel(null, 'legacy'), 'web', v.version), {
        scrubMode: 'hold',
        padScrubMode: 'hold',
        flossMode: 'tap',
        surgeMode: 'press',
      });
      const out = r.toggleAutoScrub(v.raw, v.version, cls);
      expect(JSON.parse(out.raw), v.name).toEqual(v.stored);
      const mode = cls === 'pad' ? v.padScrubMode : v.scrubMode;
      expect(out.scrubMode, v.name).toBe(mode);
      expect(cls === 'pad' ? r.padScrubMode : r.scrubMode, v.name).toBe(mode);
    }
  });

  it('a deliberate writer reads the mode in force, never the stored string (rule 1)', () => {
    // An unchosen stored hold reads auto under v2: turning auto off must store a chosen hold, not leave auto in force.
    const raw = '{"v":1,"scrubMode":"hold"}';
    expect(parseControlModel(raw, 'v2').scrubMode).toBe('auto');
    expect(parseControlModel(withToggledAutoScrub(raw, 'v2'), 'v2').scrubMode).toBe('hold');
    expect(parseControlModel(withScrubWhileMoving(raw, false, 'v2'), 'v2').scrubMode).toBe('hold');
  });

  it('turning auto on from auto in force leaves scrubModeBeforeAuto alone (rule 3)', () => {
    const raw = '{"v":1,"scrubMode":"auto","scrubModeBeforeAuto":"toggle","scrubModeChosen":true}';
    expect(JSON.parse(withScrubModeChoice(raw, 'auto', 'kbm', 'v2'))).toEqual(JSON.parse(raw));
    const pad = '{"v":1,"scrubMode":"hold","padScrubMode":"auto","padScrubModeBeforeAuto":"toggle"}';
    expect(JSON.parse(withScrubModeChoice(pad, 'auto', 'pad', 'v2'))).toEqual(JSON.parse(pad));
  });

  it('Reset all clears the flag and the controller mode (rule 6)', () => {
    expect(RESET_ALL_CHANGES.scrubModeChosen).toBeNull();
    expect(RESET_ALL_CHANGES.padScrubMode).toBeNull();
    expect(RESET_ALL_CHANGES.padScrubModeBeforeAuto).toBeNull();
    expect(RESET_ALL_CHANGES.scrubMode).toBe('hold');
  });

  it('every write is idempotent and keeps fields it does not know', () => {
    const raw = '{"v":1,"future":{"x":1},"scrubMode":"hold"}';
    const once = withControlChanges(raw, { scrubMode: 'toggle' });
    expect(withControlChanges(once, { scrubMode: 'toggle' })).toBe(once);
    expect(JSON.parse(once)).toEqual({ v: 1, future: { x: 1 }, scrubMode: 'toggle', scrubModeChosen: true });
  });
});

// ---------------------------------------------------------------- the web input (A59, InputManager side)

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
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
    axes,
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
    stored: () => JSON.parse(data.get(CONTROLS_STORAGE_KEY) ?? 'null') as Json | null,
    keyDown: (code: string) => win.fire('keydown', { code, repeat: false, preventDefault: () => {} }),
    keyUp: (code: string) => win.fire('keyup', { code }),
    pad: (pad: GamepadLike) => {
      getGamepads.mockReturnValue([pad]);
      input.pollGamepad();
    },
    sample: () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60),
  };
}

describe('A59 on the web input: each class has its own scrub mode', () => {
  it("the Controller section's Scrub row writes only padScrubMode, and the stick follows it", () => {
    const s = stage('{"v":1,"scrubMode":"hold","scrubModeChosen":true,"future":1}');
    expect(s.input.getScrubMode('pad')).toBe('hold');
    s.input.setScrubMode('auto', 'pad');
    expect(s.stored()).toEqual({ v: 1, scrubMode: 'hold', scrubModeChosen: true, future: 1, padScrubMode: 'auto', padScrubModeBeforeAuto: 'hold' });
    expect(s.input.getScrubMode('pad')).toBe('auto');
    expect(s.input.isPadScrubWhileMoving()).toBe(true);
    expect(s.input.getScrubMode()).toBe('hold');
    expect(s.input.isScrubWhileMoving()).toBe(false);
    s.pad(controller());
    s.pad(controller([0.5, 0, 0, 0]));
    expect(s.sample()).toMatchObject({ scrubHeld: true });
    s.pad(controller());
    s.keyDown('KeyD');
    expect(s.sample()).toMatchObject({ moveX: 1, scrubHeld: false });
  });

  it("the Keyboard & Mouse section's row and Settings' toggle leave the controller alone", () => {
    const s = stage('{"v":1,"padScrubMode":"toggle"}');
    s.input.setScrubMode('auto');
    s.input.setScrubWhileMoving(false);
    s.input.setScrubWhileMoving(true);
    expect(s.stored()).toMatchObject({ scrubMode: 'auto', scrubModeChosen: true, padScrubMode: 'toggle' });
    expect(s.input.getScrubMode('pad')).toBe('toggle');
    s.pad(controller());
    s.pad(controller([0.5, 0, 0, 0]));
    expect(s.sample()).toMatchObject({ scrubHeld: false });
    s.pad(controller());
    s.keyDown('KeyD');
    expect(s.sample()).toMatchObject({ moveX: 1, scrubHeld: true });
  });

  it('a key bound to toggleAutoScrub writes the keyboard mode; RB writes the controller mode', () => {
    const s = stage('{"v":1,"scrubMode":"hold","scrubModeChosen":true,"kbm":{"toggleAutoScrub":["k:17"]},"pad":{"toggleAutoScrub":["p:5"]}}');
    s.keyDown('KeyN');
    s.keyUp('KeyN');
    expect(s.input.takeAutoScrubToggle()).toEqual({ on: true, token: 'k:17' });
    expect(s.input.getScrubMode()).toBe('auto');
    expect(s.input.getScrubMode('pad')).toBe('hold');
    s.pad(controller());
    s.pad(controller([0, 0, 0, 0], [5]));
    expect(s.input.takeAutoScrubToggle()).toEqual({ on: true, token: 'p:5' });
    expect(s.input.getScrubMode('pad')).toBe('auto');
    expect(s.stored()).toMatchObject({ scrubMode: 'auto', scrubModeBeforeAuto: 'hold', scrubModeChosen: true, padScrubMode: 'auto', padScrubModeBeforeAuto: 'hold' });
  });
});
