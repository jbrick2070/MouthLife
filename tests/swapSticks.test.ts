import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTROLS_COPY_PENDING } from '../src/config/controlsCopyPending';
import { CONTROLS_STORAGE_KEY, effectiveTable, parseControlModel } from '../src/engine/controls/controlBindings';
import type { GuideEnv } from '../src/engine/controls/controlsGuide';
import { GamepadInput, type GamepadLike, gameplaySticks } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import { type ControlsScreenModel, controlsScreenHtml } from '../src/ui/controlsScreen';

// Slice 2.8b (c): Swap sticks on the web (DESIGN §2.13, the Controller options). The pad adapter reads
// the stored swapSticks: the right stick moves and the left stick aims, each with the dead zone of its
// job; menus keep the left stick. Its twin is native-apple/Tests/MouthLifeCoreTests/SwapSticksTests.swift;
// both read tests/fixtures/controlBindings.json, swapSticks.

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = JSON.parse(read('tests/fixtures/controlBindings.json')) as any;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('which stick moves and which aims (twin vectors)', () => {
  type V = { name: string; left: [number, number]; right: [number, number]; swapSticks: boolean; move: [number, number]; aim: [number, number] };
  for (const v of fx.swapSticks.vectors as V[]) {
    it(v.name, () => {
      const got = gameplaySticks([v.left[0], v.left[1], v.right[0], v.right[1]], v.swapSticks);
      expect(got.move.x).toBeCloseTo(v.move[0], 9);
      expect(got.move.y).toBeCloseTo(v.move[1], 9);
      expect(got.aim.x).toBeCloseTo(v.aim[0], 9);
      expect(got.aim.y).toBeCloseTo(v.aim[1], 9);
    });
  }
});

function pad(axes: number[]): GamepadLike {
  return {
    index: 0,
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
    axes,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  } as GamepadLike;
}

describe('the pad adapter', () => {
  it('swapped, the right stick moves and the left aims; the menu stick stays left', () => {
    const g = new GamepadInput();
    g.setSwapSticks(true);
    g.poll([pad([0, 0, 0, 0])]);
    const snap = g.poll([pad([0.9, 0, 0, -1])]);
    expect(snap.moveX).toBeCloseTo(0, 9);
    expect(snap.moveZ).toBeLessThan(-0.9);
    expect(snap.stickZ).toBeLessThan(-0.9);
    expect(snap.aimX).toBeGreaterThan(0.8);
    expect(snap.menuStickX).toBeCloseTo(0.9, 9);
    expect(snap.menuStickZ).toBeCloseTo(0, 9);
  });

  it('not swapped, as before', () => {
    const g = new GamepadInput();
    g.poll([pad([0, 0, 0, 0])]);
    const snap = g.poll([pad([0.9, 0, 0, -1])]);
    expect(snap.moveX).toBeGreaterThan(0.8);
    expect(snap.aimZ).toBeLessThan(-0.9);
  });
});

type Listener = (e: Record<string, unknown>) => void;
function target() {
  const listeners = new Map<string, Listener[]>();
  return {
    addEventListener(type: string, fn: Listener): void {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
  };
}

function stage(stored: string | null) {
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
    sticks: (axes: number[]) => {
      getGamepads.mockReturnValue([pad(axes)]);
      input.pollGamepad();
    },
    sample: () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60),
  };
}

describe('InputManager reads the stored swapSticks', () => {
  it('a stored swap moves with the right stick', () => {
    const s = stage('{"v":1,"swapSticks":true}');
    expect(s.input.getSwapSticks()).toBe(true);
    s.sticks([0, 0, 0, 0]);
    s.sticks([0, 0, 0, -1]);
    expect(s.sample().moveZ).toBeLessThan(-0.5);
  });

  it('without it the right stick does not move; the Controls screen change takes effect at once and is stored', () => {
    const s = stage(null);
    s.sticks([0, 0, 0, 0]);
    s.sticks([0, 0, 0, -1]);
    expect(s.sample().moveZ).toBeCloseTo(0, 9);
    s.input.applyControlChanges({ swapSticks: true });
    expect(s.stored()).toMatchObject({ swapSticks: true });
    expect(s.input.getSwapSticks()).toBe(true);
    s.sticks([0, 0, 0, 0]);
    s.sticks([0, 0, 0, -1]);
    expect(s.sample().moveZ).toBeLessThan(-0.5);
  });
});

describe('the Swap sticks row on the web Controls screen', () => {
  const env = (o: Partial<GuideEnv> = {}): GuideEnv => ({
    platform: 'web', coarse: false, fine: true, maxTouchPoints: 0, keyboardSeen: false, padName: 'Xbox',
    lastGameplayInput: null, iosKeyboard: false, iosController: false, ...o,
  });
  const table = effectiveTable(parseControlModel(null), 'web', 'legacy');
  const model = (swapSticks: boolean, input: 'pad' | 'kbm' = 'pad'): ControlsScreenModel => ({
    env: env(), input, scrubMode: 'hold', leftShift: false, shiftWarnOpen: false, onMac: false,
    steer: false, family: 'xbox', table, footer: 'pad',
    remap: { panel: null, defaults: table, glyphs: 'auto', moveOpen: false, layoutNamesNote: false, swapSticks },
  });

  it('shows in the Controller section as a toggle button with its state', () => {
    const off = controlsScreenHtml(model(false));
    expect(off).toMatch(/<button type="button" id="btn-controls-swap-sticks" aria-pressed="false"[^>]*>[\s\S]*?Swap sticks<\/button>/);
    const on = controlsScreenHtml(model(true));
    expect(on).toMatch(/id="btn-controls-swap-sticks" aria-pressed="true"/);
    expect(controlsScreenHtml(model(false, 'kbm'))).not.toContain('btn-controls-swap-sticks');
  });

  // DESIGN-212 lane P: the swapped rows have their English now ("Right stick: move", "Left stick: aim").
  it('swapped, Move reads the right stick and the fixed stick rows read the swapped sticks', () => {
    const on = controlsScreenHtml(model(true));
    expect(on).toContain('Right stick or D-pad');
    expect(on).not.toContain('Left stick: move');
    expect(on).not.toContain('Right stick: aim');
    expect(on).toContain('Right stick: move');
    expect(on).toContain('Left stick: aim');
    const off = controlsScreenHtml(model(false));
    expect(off).toContain('Left stick or D-pad');
    expect(off).toContain('Left stick: move');
    expect(off).toContain('Right stick: aim');
  });

  it('the overlay toggles it through applyControlChanges, and its English is no longer pending', () => {
    const overlay = read('src/ui/ControlsOverlay.ts');
    expect(overlay).toContain("id === 'btn-controls-swap-sticks'");
    expect(overlay).toContain('applyControlChanges({ swapSticks:');
    expect(read('src/main.ts')).toContain('getSwapSticks: () => input.getSwapSticks()');
    expect(Object.keys(CONTROLS_COPY_PENDING)).not.toContain('controls.option.swapSticks');
  });
});
