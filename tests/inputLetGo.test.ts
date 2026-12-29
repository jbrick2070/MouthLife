import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClockController } from '../src/engine/ClockController';
import { EventBus } from '../src/engine/EventBus';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { getCartridgeById } from '../src/worlds/worldRegistry';
import type { GamepadLike } from '../src/engine/GamepadInput';
import { InputManager, type CanvasPointerPhase } from '../src/engine/InputManager';
import type { AppMode } from '../src/engine/types';
import { bindBottomSheetSwipeClose, bindFlossRing } from '../src/ui/hudHelpers';

// Input that stops counting (first outside beta test, November 2026). A page is not always told
// that a finger lifted: it may be hidden with no "cancelled" and no loss of focus. Whatever was
// held then must let go by itself, or the brush scrubs on and every later touch is kept out.

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Listener = (e: Record<string, unknown>) => void;
type KeyModifiers = Partial<Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>>;

/** Something that takes listeners and can be made to fire them, as a window or an element does. */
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

it('restores a dragged sheet on capture loss and ignores the stale lift until a fresh swipe', () => {
  const header = { ...target(), setPointerCapture: vi.fn() };
  const sheet = { style: { transform: '', transition: '' } };
  const dismiss = vi.fn();
  bindBottomSheetSwipeClose(header as unknown as HTMLElement, sheet as HTMLElement, dismiss);
  const down = { pointerId: 1, clientY: 10 };
  const pulled = { pointerId: 1, clientY: 80 };
  header.fire('pointerdown', down);
  header.fire('pointermove', pulled);
  header.fire('lostpointercapture', { pointerId: 2 });
  expect(sheet.style.transform).toContain('70.0px');
  header.fire('lostpointercapture', pulled);
  expect(sheet.style.transform).toBe('');
  header.fire('pointerup', pulled);
  expect(dismiss).not.toHaveBeenCalled();
  header.fire('pointerdown', down);
  header.fire('pointerup', pulled);
  header.fire('lostpointercapture', pulled);
  expect(dismiss).toHaveBeenCalledTimes(1);
});

/** A page with a canvas, just enough of one for the input to listen to, driven by hand. */
function page(mode: AppMode = 'ARCADE', focused = true, visibilityState = 'visible', nativeFocusRequired = false) {
  vi.useFakeTimers({ toFake: ['performance'] });
  const win = target();
  const doc = { ...target(), hasFocus: () => focused, visibilityState, querySelectorAll: () => [] };
  const canvas = { ...target(), setPointerCapture: () => {} };
  vi.stubGlobal('window', {
    addEventListener: win.addEventListener,
    localStorage: { getItem: () => null, setItem: () => {} },
    innerWidth: 390,
    innerHeight: 844,
  });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('Element', class {});

  const input = new InputManager(canvas as unknown as HTMLCanvasElement, nativeFocusRequired);
  const orbitDrags: Array<[number, number]> = [];
  const canvasPhases: CanvasPointerPhase[] = [];
  const onUserGesture = vi.fn();
  let rubTheTooth = false;
  let paused = false;
  input.setHooks({
    onUserGesture,
    onOrbitDrag: (dYaw, dPitch) => orbitDrags.push([dYaw, dPitch]),
    getMode: () => mode,
    isGameplayPaused: () => paused,
    onCanvasPointer: (phase) => {
      canvasPhases.push(phase);
      return rubTheTooth;
    },
  });

  const pointer = (id: number, x: number, y: number, pointerType: string, buttons: number) => ({
    pointerId: id,
    pointerType,
    clientX: x,
    clientY: y,
    button: 0,
    buttons,
    target: canvas,
  });
  const camera = new THREE.PerspectiveCamera();
  return {
    input,
    onUserGesture,
    orbitDrags,
    canvasPhases,
    setRubTheTooth: (on: boolean) => {
      rubTheTooth = on;
    },
    setPaused: (value: boolean) => {
      paused = value;
      if (value) input.releaseAllInput();
    },
    switchMode: (next: AppMode) => {
      mode = next;
      input.releaseAllInput();
    },
    keyDown(code: string, repeat = false, modifiers: KeyModifiers = {}, target?: Element): Event {
      const event = new Event('keydown', { cancelable: true });
      win.fire('keydown', { code, repeat, ...modifiers, target, preventDefault: () => event.preventDefault() });
      return event;
    },
    keyUp(code: string, modifiers: KeyModifiers = {}): void {
      win.fire('keyup', { code, ...modifiers });
    },
    hover(x: number, y: number, hud = false): void {
      win.fire('pointermove', { ...pointer(1, x, y, 'mouse', 0), target: hud ? null : canvas });
    },
    rightDown(x: number, y: number): void {
      const e = { ...pointer(1, x, y, 'mouse', 2), button: 2 };
      win.fire('pointerdown', e);
      canvas.fire('pointerdown', e);
    },
    downOnHud(id: number): void {
      win.fire('pointerdown', { ...pointer(id, 0, 0, 'touch', 1), target: null });
    },
    /** A pointer lands on the canvas: the window hears it first, as in a browser. */
    down(id: number, x: number, y: number, pointerType = 'touch'): void {
      vi.advanceTimersByTime(40);
      const e = pointer(id, x, y, pointerType, 1);
      win.fire('pointerdown', e);
      canvas.fire('pointerdown', e);
    },
    move(id: number, x: number, y: number, pointerType = 'touch'): void {
      win.fire('pointermove', pointer(id, x, y, pointerType, 1));
    },
    up(id: number, x = 0, y = 0, pointerType = 'touch'): void {
      win.fire('pointerup', pointer(id, x, y, pointerType, 0));
    },
    cancel(id: number): void {
      win.fire('pointercancel', pointer(id, 0, 0, 'touch', 0));
    },
    loseCapture(id: number): void {
      canvas.fire('lostpointercapture', pointer(id, 0, 0, 'touch', 0));
    },
    /** The page is hidden, and nothing else is said: no "cancelled", no loss of focus. */
    hide(): void {
      doc.visibilityState = 'hidden';
      doc.fire('visibilitychange');
    },
    show(): void {
      doc.visibilityState = 'visible';
      doc.fire('visibilitychange');
    },
    blur: () => win.fire('blur'),
    focus: () => win.fire('focus'),
    disconnect: (index: number, id: string) => win.fire('gamepaddisconnected', { gamepad: { index, id } }),
    sample: () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60),
  };
}

function controller(index: number, axes = [0, 0, 0, 0], pressed: number[] = [], trigger = 0): GamepadLike {
  return {
    index,
    id: `Controller ${index}`,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({
      pressed: pressed.includes(i),
      value: pressed.includes(i) ? 1 : i === 7 ? trigger : 0,
    })),
  };
}

function controllerPage(focused = true, visibilityState = 'visible', nativeFocusRequired = false) {
  const p = page('ARCADE', focused, visibilityState, nativeFocusRequired);
  const getGamepads = vi.fn<() => Array<GamepadLike | null>>(() => []);
  vi.stubGlobal('navigator', { getGamepads });
  const pause = vi.fn();
  p.input.onPauseRequested = pause;
  return {
    ...p,
    getGamepads,
    pause,
    poll: (...pads: Array<GamepadLike | null>) => {
      getGamepads.mockReturnValue(pads);
      p.input.pollGamepad();
    },
  };
}

describe('controller input after a foreground interruption', () => {
  const rest = [0, 0, 0, 0];
  // DESIGN-212 F4: the v2 pad map (RT 7 scrubs, A 0 Flosses, X 2 Scans, Y 3 Surges; LB 4 and LT 6 are the
  // Floss and Surge aliases), so every gameplay button is held here as the legacy [0, 1, 2, 3] was.
  const held = [0, 2, 3, 7, 9, 14, 15];
  const neutral = {
    moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null,
    fireFlossRequested: false, fireDiscloseRequested: false, fireRinseRequested: false,
  };

  it.each(['initial blur', 'initial hidden page', 'blur before the first poll'])(
    'waits for foreground after %s', (state) => {
      const p = controllerPage(state !== 'initial blur', state === 'initial hidden page' ? 'hidden' : 'visible');
      if (state === 'blur before the first poll') p.blur();
      p.poll(controller(0, [1, 0, 0, -1], held));
      expect(p.getGamepads).not.toHaveBeenCalled();
      expect(p.sample()).toMatchObject(neutral);
      if (state === 'initial hidden page') p.show();
      else p.focus();
      p.poll(controller(0, [1, 0, 0, -1], held));
      expect(p.input.isGamepadConnected()).toBe(true);
      expect(p.sample()).toMatchObject(neutral);
      expect(p.pause).not.toHaveBeenCalled();
    }
  );

  it.each(['window blur', 'document hidden', 'native background'])(
    'clears input immediately and suppresses polls on %s', (source) => {
      const p = controllerPage();
      p.poll(controller(0));
      p.poll(controller(0, [1, 0, 0, -1], [7])); // DESIGN-212 F4: RT scrubs under v2 (A was legacy scrub)
      expect(p.sample()).toMatchObject({ moveX: 1, scrubHeld: true });
      p.poll(controller(0, [1, 0, 0, -1], [0, 2, 3, 7]));
      p.keyDown('KeyW');
      p.input.setVirtualStick(0, 1, true);
      if (source === 'window blur') p.blur();
      else if (source === 'document hidden') p.hide();
      else p.input.setNativeAppActive(false);
      expect(p.sample()).toMatchObject(neutral);
      expect(p.input.isGamepadConnected()).toBe(false);
      expect(p.input.isScrubInputActive()).toBe(false);
      p.onUserGesture.mockClear();
      p.getGamepads.mockClear();
      p.poll(controller(0, rest, [9]));
      expect(p.getGamepads).not.toHaveBeenCalled();
      expect(p.onUserGesture).not.toHaveBeenCalled();
      expect(p.pause).not.toHaveBeenCalled();
      if (source === 'window blur') p.focus();
      else if (source === 'document hidden') p.show();
      else p.input.setNativeAppActive(true);
      p.poll(controller(0, rest, [9]));
      expect(p.pause).not.toHaveBeenCalled();
      p.poll(controller(0));
      p.poll(controller(0, rest, [9]));
      expect(p.pause).toHaveBeenCalledOnce();
    }
  );

  it('keeps each interruption in effect until its own foreground signal', () => {
    const p = controllerPage();
    p.poll(controller(0));
    p.blur();
    p.hide();
    p.input.setNativeAppActive(false);
    p.input.setNativeAppActive(false);
    p.getGamepads.mockClear();
    p.show();
    p.poll(controller(0, rest, [9]));
    p.input.setNativeAppActive(true);
    p.poll(controller(0, rest, [9]));
    expect(p.getGamepads).not.toHaveBeenCalled();
    p.focus();
    p.poll(controller(0, rest, [9]));
    expect(p.getGamepads).toHaveBeenCalledOnce();
    expect(p.pause).not.toHaveBeenCalled();
  });

  it('keeps an Android controller unavailable until native focus is known and all four gates open', () => {
    const p = controllerPage(false, 'hidden', true);
    p.input.setNativeAppActive(false);
    const heldPad = controller(0, [1, 0, 0, -1], held);
    p.focus();
    p.show();
    p.poll(heldPad);
    p.input.setNativeAppActive(true);
    p.poll(heldPad);
    p.input.setNativeGamepadWindowFocused(false);
    p.poll(heldPad);
    expect(p.getGamepads).not.toHaveBeenCalled();

    p.hide();
    p.input.setNativeGamepadWindowFocused(true);
    p.poll(heldPad);
    expect(p.getGamepads).not.toHaveBeenCalled();
    p.show();
    p.poll(heldPad);
    expect(p.getGamepads).toHaveBeenCalledOnce();
    expect(p.input.isGamepadConnected()).toBe(true);
    expect(p.sample()).toMatchObject(neutral);
    expect(p.pause).not.toHaveBeenCalled();
    p.poll(controller(0));
    p.poll(heldPad);
    expect(p.pause).toHaveBeenCalledOnce();
  });

  it('drops only controller commands on native window loss before the next poll', () => {
    const p = controllerPage(true, 'visible', true);
    p.input.setNativeGamepadWindowFocused(true);
    p.poll(controller(0));
    p.poll(controller(0, [1, 0, 0, -1], [0, 2, 3, 7])); // DESIGN-212 F4: the v2 scrub, Floss, Scan and Surge buttons
    p.keyDown('KeyE');
    p.keyDown('KeyW');
    p.input.setVirtualStick(0, -0.5, true);
    p.input.triggerVirtualRinse();
    p.input.setNativeGamepadWindowFocused(false);
    expect(p.input.isGamepadConnected()).toBe(false);
    // Slice 2.3a: keys win over the thumb stick instead of summing with it (§2.8).
    expect(p.sample()).toMatchObject({
      ...neutral, moveZ: -1, scrubHeld: true, fireFlossRequested: true, fireRinseRequested: true,
    });
    expect(p.sample()).toMatchObject({ ...neutral, moveZ: -1, scrubHeld: true });
    p.getGamepads.mockClear();
    p.poll(controller(0, [1, 0, 0, -1], held));
    expect(p.getGamepads).not.toHaveBeenCalled();
    p.keyUp('KeyW');
    // Slice 2.3a: one hold per action across keys and buttons (A5), so E is let go before X Flosses.
    p.keyUp('KeyE');
    p.input.setVirtualStick(0, 0, false);
    p.input.setNativeGamepadWindowFocused(true);
    p.poll(controller(0, [1, 0, 0, -1], held));
    expect(p.sample()).toMatchObject(neutral);
    expect(p.pause).not.toHaveBeenCalled();
    p.poll(controller(0));
    p.poll(controller(0, [1, 0, 0, -1], [0, 2, 3, 7])); // DESIGN-212 F4: the v2 scrub, Floss, Scan and Surge buttons
    expect(p.sample()).toMatchObject({
      moveX: 1, scrubHeld: true, aimWorldPos: { x: 0, z: -4.5 },
      fireFlossRequested: true, fireRinseRequested: true, fireDiscloseRequested: true,
    });
  });

  it('keeps an already queued controller edge on disconnect and drops the old aim', () => {
    const p = controllerPage();
    const connected = controller(0);
    p.poll(connected);
    p.poll(controller(0, [1, 0, 0, -1], [0, 7])); // DESIGN-212 F4: v2 Floss is A and scrub is RT
    p.disconnect(0, connected.id!);
    expect(p.sample()).toMatchObject({ ...neutral, fireFlossRequested: true });
    expect(p.sample()).toMatchObject(neutral);
  });

  it('gives the clock a neutral command before the first return poll and rearms groups independently', () => {
    const p = controllerPage();
    p.poll(controller(0));
    p.poll(controller(0, [1, 0, 0, -1], [0, 2, 3, 7, 14, 15])); // DESIGN-212 F4: the v2 gameplay buttons
    p.blur();
    p.focus();

    const steps: Array<ReturnType<typeof p.sample>> = [];
    const clock = new ClockController(new EventBus());
    clock.setCallbacks(() => steps.push(p.sample()), () => p.input.pollGamepad());
    p.getGamepads.mockReturnValue([controller(0, [1, 0, 0, -1], held)]);
    clock.tickFrame(20);
    clock.tickFrame(40);
    expect(steps).not.toHaveLength(0);
    for (const command of steps) expect(command).toMatchObject(neutral);
    expect(p.sample()).toMatchObject(neutral);
    expect(p.pause).not.toHaveBeenCalled();

    // DESIGN-212 F4 (v2 groups): RT may ease to .8, and A/Y may hand off to their aliases LB/LT, without
    // releasing the group (legacy: A to RT, X/Y to their bumpers).
    p.poll(controller(0, [0, 0, 0, -1], [2, 4, 6, 9, 15], .8));
    expect(p.sample()).toMatchObject(neutral);
    p.poll(controller(0, [-1, 0, 0, -1], [2, 4, 6, 9, 15], .8));
    expect(p.sample()).toMatchObject({ ...neutral, moveX: -1 });
    p.poll(controller(0, rest, [2, 4, 6, 9]));
    p.poll(controller(0, [0, 0, 1, 0], [2, 4, 6, 7, 9, 12]));
    expect(p.sample()).toMatchObject({ ...neutral, moveZ: -1, scrubHeld: true, aimWorldPos: { x: 4.5, z: 0 } });
    p.poll(controller(0));
    p.poll(controller(0, [0, 0, 1, 0], [0, 2, 3]));
    expect(p.sample()).toMatchObject({
      fireFlossRequested: true, fireDiscloseRequested: true, fireRinseRequested: true,
      aimWorldPos: { x: 4.5, z: 0 },
    });
    expect(p.sample()).toMatchObject({ ...neutral, aimWorldPos: { x: 4.5, z: 0 } });
  });

  it.each(['missing', 'throwing', 'rejecting', 'working'])('clears the actuator with %s reset', async (kind) => {
    const p = controllerPage();
    const playEffect = vi.fn(async () => {});
    const reset = vi.fn(() => {
      if (kind === 'throwing') throw new Error('reset failed');
      if (kind === 'rejecting') return Promise.reject(new Error('reset refused'));
      return Promise.resolve();
    });
    const active = { ...controller(2), vibrationActuator: { playEffect, reset: kind === 'missing' ? undefined : reset } };
    p.poll(null, null, active);
    p.input.rumble(1, 100);
    expect(playEffect).toHaveBeenCalledOnce();
    p.blur();
    p.hide();
    p.input.rumble(1, 100);
    p.poll(null, null, active);
    p.input.rumble(1, 100);
    expect(playEffect).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledTimes(kind === 'missing' ? 0 : 1);
    p.focus();
    p.show();
    p.input.rumble(1, 100);
    expect(playEffect).toHaveBeenCalledOnce();
    p.poll(null, null, active);
    p.input.rumble(1, 100);
    expect(playEffect).toHaveBeenCalledTimes(2);
    await Promise.resolve();
  });

  it('keeps the owner across blur and honors matching disconnects while away', () => {
    const p = controllerPage();
    const a = controller(0);
    const b = controller(2);
    p.poll(null, null, b);
    p.blur();
    p.disconnect(0, a.id!);
    p.focus();
    p.poll(a, null, b);
    p.poll(controller(0, [0, -1, 0, 0]), null, controller(2, [1, 0, 0, 0]));
    expect(p.sample()).toMatchObject({ moveX: 1, moveZ: 0 });
    p.blur();
    p.disconnect(2, b.id!);
    p.focus();
    p.poll(controller(0, [0, -1, 0, 0], [2]), null, b); // DESIGN-212 F4: v2 Scan is X (legacy B)
    expect(p.sample()).toMatchObject(neutral);
    p.poll(a, null, b);
    p.poll(controller(0, [0, -1, 0, 0], [2]), null, b);
    expect(p.sample()).toMatchObject({ moveX: 0, moveZ: -1, fireDiscloseRequested: true });
  });

  it('treats denied Gamepad API access as an empty sample and baselines reacquisition', () => {
    const p = controllerPage();
    p.poll(controller(0));
    p.poll(controller(0, [1, 0, 0, 0]));
    expect(p.sample().moveX).toBe(1);
    p.getGamepads.mockImplementationOnce(() => { throw new DOMException('Denied', 'SecurityError'); });
    p.input.pollGamepad();
    expect(p.input.isGamepadConnected()).toBe(false);
    expect(p.sample()).toMatchObject(neutral);
    p.poll(controller(0, [1, 0, 0, 0], [9]));
    expect(p.sample()).toMatchObject(neutral);
    expect(p.pause).not.toHaveBeenCalled();
  });
});

describe('keyboard abilities require a fresh press in active play', () => {
  const bindings = [
    ['KeyE', 'fireFlossRequested'],
    ['KeyQ', 'fireRinseRequested'],
    ['KeyR', 'fireDiscloseRequested'],
  ] as const;

  it.each(bindings)('%s fires once until released and pressed again', (code, request) => {
    const p = page('PULP_RESCUE');
    const firstDown = p.keyDown(code);
    expect(p.sample()[request]).toBe(true);
    const repeatedDown = p.keyDown(code, true);
    expect(p.sample()[request]).toBe(false);
    if (code === 'KeyR') {
      expect(firstDown.defaultPrevented).toBe(true);
      expect(repeatedDown.defaultPrevented).toBe(true);
    }
    p.keyDown(code, true);
    expect(p.sample()[request]).toBe(false);
    p.keyUp(code);
    p.keyDown(code);
    expect(p.sample()[request]).toBe(true);
  });

  it.each(bindings)('%s pressed during Pause stays idle through Resume', (code, request) => {
    const p = page();
    p.setPaused(true);
    p.keyDown(code);
    p.setPaused(false);
    expect(p.sample()[request]).toBe(false);
    p.keyDown(code, true);
    expect(p.sample()[request]).toBe(false);
    p.keyUp(code);
    p.keyDown(code);
    expect(p.sample()[request]).toBe(true);
  });

  it('does not queue gameplay abilities from Home', () => {
    const p = page('HUB');
    p.keyDown('KeyE');
    p.keyDown('KeyQ');
    p.keyDown('KeyR');
    expect(p.sample()).toMatchObject({
      fireFlossRequested: false,
      fireRinseRequested: false,
      fireDiscloseRequested: false,
    });
  });

  it('leaves movement and scrubbing held across frames', () => {
    const p = page();
    p.keyDown('KeyW');
    p.keyDown('Space');
    expect(p.sample()).toMatchObject({ moveZ: -1, scrubHeld: true });
    p.keyDown('KeyW', true);
    p.keyDown('Space', true);
    expect(p.sample()).toMatchObject({ moveZ: -1, scrubHeld: true });
    p.keyUp('KeyW');
    p.keyUp('Space');
    expect(p.sample()).toMatchObject({ moveZ: 0, scrubHeld: false });
  });
});

describe('held keyboard controls require a fresh press after an interruption', () => {
  const interruptions: Record<string, (p: ReturnType<typeof page>) => void> = {
    'Pause and Resume': (p) => {
      p.setPaused(true);
      p.setPaused(false);
    },
    'a stage remount': (p) => p.switchMode('ARCADE'),
    'window blur': (p) => p.blur(),
    'document hide and show': (p) => {
      p.hide();
      p.show();
    },
  };

  it.each(Object.entries(interruptions))('drops holds and pending abilities through %s', (_, interrupt) => {
    const p = page();
    p.keyDown('KeyW');
    p.keyDown('ArrowLeft');
    p.keyDown('Space');
    expect(p.sample()).toMatchObject({ moveX: -1, moveZ: -1, scrubHeld: true });
    p.keyDown('KeyE');
    p.keyDown('KeyQ');
    p.keyDown('KeyR');

    interrupt(p);
    expect(p.sample()).toMatchObject({
      moveX: 0,
      moveZ: 0,
      scrubHeld: false,
      fireFlossRequested: false,
      fireRinseRequested: false,
      fireDiscloseRequested: false,
    });
    p.keyDown('KeyW', true);
    p.keyDown('ArrowLeft', true);
    p.keyDown('Space', true);
    expect(p.sample()).toMatchObject({ moveX: 0, moveZ: 0, scrubHeld: false });

    p.keyUp('KeyW');
    p.keyUp('ArrowLeft');
    p.keyUp('Space');
    p.keyDown('ArrowLeft');
    p.keyDown('Space');
    expect(p.sample()).toMatchObject({ moveX: -1, moveZ: 0, scrubHeld: true });
  });

  it('does not acquire held controls while paused', () => {
    const p = page();
    p.setPaused(true);
    p.keyDown('ArrowLeft');
    p.keyDown('Space');
    expect(p.keyDown('KeyR').defaultPrevented).toBe(true);
    expect(p.keyDown('KeyR', true).defaultPrevented).toBe(true);
    p.setPaused(false);
    expect(p.sample()).toMatchObject({ moveX: 0, scrubHeld: false, fireDiscloseRequested: false });
  });

  it('leaves keys available to Home and ignores their repeats on entering a stage', () => {
    const p = page('HUB');
    expect(p.keyDown('KeyW').defaultPrevented).toBe(false);
    expect(p.keyDown('Space').defaultPrevented).toBe(false);
    expect(p.keyDown('KeyR').defaultPrevented).toBe(false);
    expect(p.sample()).toMatchObject({ moveZ: 0, scrubHeld: false, fireDiscloseRequested: false });
    p.switchMode('ARCADE');
    p.keyDown('KeyW', true);
    p.keyDown('Space', true);
    expect(p.sample()).toMatchObject({ moveZ: 0, scrubHeld: false });
  });

  it('leaves Space available to a focused control during play', () => {
    const p = page();
    const button = new Element();
    Object.assign(button, { tagName: 'BUTTON', closest: () => button });
    expect(p.keyDown('Space', false, {}, button).defaultPrevented).toBe(false);
    expect(p.sample().scrubHeld).toBe(false);
  });
});

describe('desktop browser shortcuts', () => {
  const modifiers = [
    { name: 'Control', flags: { ctrlKey: true } },
    { name: 'Command', flags: { metaKey: true } },
    { name: 'Alt', flags: { altKey: true } },
    { name: 'Control+Alt', flags: { ctrlKey: true, altKey: true } },
  ];

  it.each(modifiers)('leaves $name chords available to the browser', ({ flags }) => {
    const p = page();
    for (const repeat of [false, true]) {
      for (const code of ['KeyR', 'KeyE', 'KeyQ', 'KeyW', 'Space', 'ArrowLeft']) {
        expect(p.keyDown(code, repeat, flags).defaultPrevented).toBe(false);
      }
      expect(p.sample()).toMatchObject({
        moveX: 0,
        moveZ: 0,
        scrubHeld: false,
        fireFlossRequested: false,
        fireRinseRequested: false,
        fireDiscloseRequested: false,
      });
    }
  });

  it.each(['ShiftLeft', 'ShiftRight'])('leaves %s available for reverse Tab without using Surge', (code) => {
    const p = page();
    const shifted = { shiftKey: true };
    expect(p.keyDown(code, false, shifted).defaultPrevented).toBe(false);
    expect(p.sample().fireRinseRequested).toBe(false);
    expect(p.keyDown('Tab', false, shifted).defaultPrevented).toBe(false);
    p.keyUp('Tab', shifted);
    p.keyUp(code);
    expect(p.sample().fireRinseRequested).toBe(false);
  });

  it('retains one Surge per Q press while Shift is held', () => {
    const p = page('PULP_RESCUE');
    const shifted = { shiftKey: true };
    p.keyDown('ShiftLeft', false, shifted);
    expect(p.sample().fireRinseRequested).toBe(false);
    p.keyDown('KeyQ', false, shifted);
    expect(p.sample().fireRinseRequested).toBe(true);
    p.keyDown('KeyQ', true, shifted);
    expect(p.sample().fireRinseRequested).toBe(false);
  });

  it('releases held movement and scrub when a modifier is pressed before keyup', () => {
    const p = page();
    p.keyDown('KeyW', false, { shiftKey: true });
    p.keyDown('Space');
    expect(p.sample()).toMatchObject({ moveZ: -1, scrubHeld: true });
    p.keyUp('KeyW', { metaKey: true });
    p.keyUp('Space', { ctrlKey: true });
    expect(p.sample()).toMatchObject({ moveZ: 0, scrubHeld: false });
  });

  it('keeps Scan silent when Control is released before R repeats', () => {
    const p = page();
    expect(p.keyDown('KeyR', false, { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(p.sample().fireDiscloseRequested).toBe(false);
    expect(p.keyDown('KeyR', true).defaultPrevented).toBe(true);
    expect(p.sample().fireDiscloseRequested).toBe(false);
    p.keyUp('KeyR');
    expect(p.keyDown('KeyR').defaultPrevented).toBe(true);
    expect(p.sample().fireDiscloseRequested).toBe(true);
  });
});

describe('switching between mouse aim and touch steering', () => {
  function hybrid(parkMouse = true) {
    const p = page();
    const camera = new THREE.PerspectiveCamera(58, 390 / 844);
    camera.position.set(10, 10, 33);
    camera.lookAt(10, 1, 21);
    camera.updateMatrixWorld();
    const sample = (canvasAimOnly = false) => p.input.sampleSessionCommand(camera, { x: 10, z: 21 }, 1, false, 1 / 60, {
      zipActive: false, surgeAutoReady: false, canvasAimOnly,
    });
    if (parkMouse) {
      p.hover(60, 422);
      expect(sample().aimWorldPos?.x).toBeLessThan(10);
    }
    return { ...p, sample };
  }

  it.each([false, true])('keeps the last travel heading when the thumb rests or lifts (canvas-only %s)', (canvasOnly) => {
    const p = hybrid();
    p.downOnHud(2);
    p.input.setVirtualStick(0, 0, true);
    p.input.setVirtualStick(1, 0, true);
    expect(p.sample(canvasOnly)).toMatchObject({ moveX: 1, scrubHeld: true, aimWorldPos: null });
    p.input.setVirtualStick(0, 0, true);
    expect(p.sample(canvasOnly)).toMatchObject({ moveX: 0, scrubHeld: true, aimWorldPos: null });
    p.input.setVirtualStick(0, 0, false);
    p.up(2);
    expect(p.sample(canvasOnly)).toMatchObject({ moveX: 0, scrubHeld: false, aimWorldPos: null });
    p.keyDown('KeyD');
    expect(p.sample(canvasOnly)).toMatchObject({ moveX: 1, aimWorldPos: null });
    p.hover(60, 422);
    expect(p.sample(canvasOnly).aimWorldPos?.x).toBeLessThan(10);
  });

  it.each(['touch', 'pen'])('follows the active %s across the canvas and accepts a mouse press without a hover', (type) => {
    const p = hybrid();
    p.down(2, 110, 422, type);
    p.move(2, 330, 422, type);
    expect(p.sample().aimWorldPos?.x).toBeGreaterThan(10);
    p.down(3, 60, 422);
    expect(p.sample().aimWorldPos?.x).toBeGreaterThan(10);
    p.up(3);
    p.up(2, 330, 422, type);
    expect(p.sample().aimWorldPos).toBeNull();
    p.down(1, 60, 422, 'mouse');
    expect(p.sample().aimWorldPos?.x).toBeLessThan(10);
  });

  it('returns aim to the active finger when a held mouse button lifts', () => {
    const p = hybrid();
    p.down(1, 60, 422, 'mouse');
    p.down(2, 330, 422);
    expect(p.sample().aimWorldPos?.x).toBeLessThan(10);
    p.up(1, 60, 422, 'mouse');
    expect(p.sample().aimWorldPos?.x).toBeGreaterThan(10);
    p.up(2);
    expect(p.sample().aimWorldPos).toBeNull();
  });

  it('aims on a first mouse click even without a preceding hover', () => {
    const p = hybrid(false);
    p.rightDown(330, 422);
    const command = p.sample();
    expect(command.fireFlossRequested).toBe(true);
    expect(command.aimWorldPos?.x).toBeGreaterThan(10);
  });

  it('keeps a deliberate mouse aim while using the stick, without overriding a Floss drag or tap', () => {
    const p = hybrid();
    p.down(1, 60, 422, 'mouse');
    p.downOnHud(2);
    p.input.setVirtualStick(1, 0, true);
    expect(p.sample().aimWorldPos?.x).toBeLessThan(10);
    p.up(1, 60, 422, 'mouse');
    expect(p.sample().aimWorldPos).toBeNull();
    p.input.triggerVirtualFloss({ x: 1, z: 0 });
    expect(p.sample().aimWorldPos).toEqual({ x: 14.5, z: 21 });
    p.input.triggerVirtualFloss();
    expect(p.sample().aimWorldPos).toBeNull();
    p.hover(325, 422);
    p.input.setVirtualStick(0, 0, true);
    expect(p.sample().aimWorldPos?.x).toBeGreaterThan(10);
  });

  it('leaves keyboard and mouse aim alone on unrelated HUD taps and lets go of a canceled touch', () => {
    const p = hybrid();
    p.downOnHud(2);
    p.up(2);
    p.keyDown('KeyD');
    expect(p.sample().aimWorldPos?.x).toBeLessThan(10);
    p.keyUp('KeyD');
    p.down(3, 330, 422);
    p.cancel(3);
    p.blur();
    p.focus();
    expect(p.sample()).toMatchObject({ scrubHeld: false, aimWorldPos: null });
    p.hover(325, 422);
    expect(p.sample().aimWorldPos?.x).toBeGreaterThan(10);
  });
});

describe('repeated Floss clicks at Star Dock', () => {
  it('stays on the dome over the button and resumes manual aim on the canvas', () => {
    const p = page();
    const s = new WorldSession(new EventBus());
    s.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const camera = new THREE.PerspectiveCamera(58, 390 / 844);
    camera.position.set(10, 10, 33);
    camera.lookAt(10, 1, 21);
    camera.updateMatrixWorld();
    const sample = (canvasAimOnly = true) => p.input.sampleSessionCommand(camera, s.probePos, s.probeY, false, 1 / 60, {
      zipActive: false, surgeAutoReady: false, canvasAimOnly,
    });
    p.hover(195, 350);
    expect(sample().aimWorldPos).not.toBeNull();
    p.hover(350, 760, true);
    expect(sample(false).aimWorldPos).not.toBeNull();
    expect(sample().aimWorldPos).toBeNull();
    for (const remaining of [2012 - 218, 2012 - 238, 2012 - 258]) {
      p.input.triggerVirtualFloss(null);
      for (let i = 0; i < 40; i++) s.step(1 / 60, sample());
      expect(s.grid.getEpsArmorRemainingRatio()).toBeCloseTo(remaining / 2012, 8);
    }
    p.hover(300, 400);
    expect(sample().aimWorldPos?.x).toBeGreaterThan(s.probePos.x);
    p.blur();
    expect(sample().aimWorldPos).toBeNull();
  });
});

describe('a finger on the tooth lets go when the page stops hearing of it', () => {
  it('finger down, page hidden with no cancel and no blur: the next finger down steers', () => {
    const p = page();
    p.down(1, 100, 400);
    expect(p.input.isPointerSteering()).toBe(true);
    expect(p.input.isScrubInputActive()).toBe(true);

    p.hide();
    expect(p.input.isPointerSteering()).toBe(false);
    expect(p.input.isScrubInputActive()).toBe(false);

    p.show();
    p.down(2, 300, 500);
    expect(p.input.isPointerSteering()).toBe(true);
    // it is the new finger that steers: lifting it lets go
    p.up(2);
    expect(p.input.isPointerSteering()).toBe(false);
    expect(p.input.isScrubInputActive()).toBe(false);
  });

  it('the finger that was let go of does nothing more, even when its lift arrives late', () => {
    const p = page();
    p.down(1, 100, 400);
    p.hide();
    p.show();
    p.move(1, 120, 420);
    expect(p.input.isPointerSteering()).toBe(false);
    p.down(2, 300, 500);
    p.up(1);
    expect(p.input.isPointerSteering()).toBe(true);
  });

  it.each(['On', 'Auto'])('a second finger neither takes over nor double-taps with steering %s', (steering) => {
    const p = page();
    if (steering === 'On') p.input.setPointerSteerEnabled(true);
    p.down(1, 100, 400);
    p.down(2, 100, 400);
    expect(p.sample().fireFlossRequested).toBe(false);
    p.up(2);
    expect(p.input.isPointerSteering()).toBe(true);
    p.up(1);
    expect(p.input.isPointerSteering()).toBe(false);
  });

  it('a held mouse button lets go when the page is hidden with no mouse-up', () => {
    const p = page();
    p.down(1, 100, 400, 'mouse');
    expect(p.input.isScrubInputActive()).toBe(true);
    p.hide();
    expect(p.input.isScrubInputActive()).toBe(false);
  });

  it('pausing lets go of the finger, the stick and a floss still waiting', () => {
    const p = page();
    p.down(1, 100, 400);
    p.input.setVirtualStick(1, 0, true);
    p.input.triggerVirtualFloss({ x: 1, z: 0 });
    p.input.triggerVirtualRinse();
    p.input.triggerVirtualDisclose();

    p.input.releaseAllInput(); // what the stage HUD does on pause

    const cmd = p.sample();
    expect(cmd.moveX).toBe(0);
    expect(cmd.moveZ).toBe(0);
    expect(cmd.scrubHeld).toBe(false);
    expect(cmd.fireFlossRequested).toBe(false);
    expect(cmd.fireRinseRequested).toBe(false);
    expect(cmd.fireDiscloseRequested).toBe(false);
    // a tap straight after is one tap, not the second half of a double-tap
    p.down(2, 100, 400);
    expect(p.sample().fireFlossRequested).toBe(false);
  });
});

describe('canvas double-tap Floss has its own touch owner', () => {
  it.each([[1, 2], [2, 1]])('ignores overlap with steering Off and lift order %i then %i', (first, second) => {
    const p = page();
    p.input.setPointerSteerEnabled(false);
    p.down(1, 100, 400);
    p.down(2, 140, 400);
    const overlap = p.sample();
    expect(overlap.fireFlossRequested).toBe(false);
    expect(overlap.scrubHeld).toBe(false);
    expect(overlap.moveX).toBe(0);
    expect(overlap.moveZ).toBe(0);
    p.up(first);
    p.up(second);
    expect(p.sample().fireFlossRequested).toBe(false);

    // This sequential tap is close to the owner's tap and too far from the ignored tap.
    p.down(3, 70, 400);
    expect(p.sample()).toMatchObject({ fireFlossRequested: true, aimWorldPos: null, scrubHeld: false });
    p.up(3);
    expect(p.sample().fireFlossRequested).toBe(false);
  });

  it('releases the canceled owner even while the other contact is still down', () => {
    const p = page();
    p.input.setPointerSteerEnabled(false);
    p.down(1, 100, 400);
    p.down(2, 120, 400);
    p.cancel(1);
    expect(p.sample().fireFlossRequested).toBe(false);

    p.down(3, 300, 500);
    p.up(3);
    p.down(4, 320, 500);
    expect(p.sample().fireFlossRequested).toBe(true);
  });

  it('keeps the Floss owner through lost capture and a steering preference change', () => {
    const p = page();
    p.down(1, 100, 400);
    p.loseCapture(1);
    p.input.setPointerSteerEnabled(false);
    p.down(2, 120, 400);
    expect(p.sample().fireFlossRequested).toBe(false);
    p.up(2);
    p.up(1);
    p.down(3, 120, 400);
    expect(p.sample().fireFlossRequested).toBe(true);
  });

  it('starts fresh after pause without counting taps made while paused or a stale lift', () => {
    const p = page();
    p.input.setPointerSteerEnabled(false);
    p.down(1, 100, 400);
    p.setPaused(true);
    p.down(2, 100, 400);
    p.down(3, 120, 400);
    expect(p.sample().fireFlossRequested).toBe(false);
    p.setPaused(false);
    p.up(1);
    p.up(2);
    p.up(3);
    p.down(4, 100, 400);
    expect(p.sample().fireFlossRequested).toBe(false);
    p.up(4);
    p.down(5, 120, 400);
    expect(p.sample().fireFlossRequested).toBe(true);
  });

  it('accepts sequential canvas taps while a separate HUD contact holds scrub', () => {
    const p = page();
    p.input.setPointerSteerEnabled(false);
    p.downOnHud(1);
    p.input.setVirtualStick(1, 0, true);
    p.down(2, 100, 400);
    expect(p.sample().fireFlossRequested).toBe(false);
    p.up(2);
    p.down(3, 120, 400);
    expect(p.sample()).toMatchObject({ fireFlossRequested: true, aimWorldPos: null, scrubHeld: true });
  });

  it('keeps pen double tap available without counting a pen down during a held touch', () => {
    const p = page();
    p.input.setPointerSteerEnabled(false);
    p.down(1, 100, 400);
    p.down(2, 120, 400, 'pen');
    expect(p.sample().fireFlossRequested).toBe(false);
    p.up(2, 120, 400, 'pen');
    p.up(1);

    p.down(2, 300, 500, 'pen');
    expect(p.sample().fireFlossRequested).toBe(false);
    p.up(2, 300, 500, 'pen');
    p.down(2, 320, 500, 'pen');
    expect(p.sample().fireFlossRequested).toBe(true);
  });
});

describe('the finger that turns the view, and the one that rubs a tooth, let go too', () => {
  it('losing focus lets go of the finger that turns the view', () => {
    const p = page('HUB');
    p.down(1, 100, 400);
    p.move(1, 140, 400);
    expect(p.orbitDrags.length).toBe(1);

    p.blur();
    p.move(1, 180, 400);
    expect(p.orbitDrags.length).toBe(1);
  });

  it('a hidden page lets go of the finger that turns the view', () => {
    const p = page('BRUSH_ALONG');
    p.down(1, 100, 400);
    p.hide();
    p.show();
    p.move(1, 180, 400);
    expect(p.orbitDrags.length).toBe(0);
    // a new finger turns it
    p.down(2, 100, 400);
    p.move(2, 140, 400);
    expect(p.orbitDrags.length).toBe(1);
  });

  it('a rub on a tooth ends once, as if the finger had lifted', () => {
    const p = page('HUB');
    p.setRubTheTooth(true);
    p.down(1, 100, 400);
    p.move(1, 110, 400);
    expect(p.canvasPhases).toEqual(['down', 'move']);

    p.hide();
    expect(p.canvasPhases).toEqual(['down', 'move', 'up']);
    // nothing more from that finger, not even when its lift arrives after all
    p.move(1, 120, 400);
    p.up(1);
    expect(p.canvasPhases).toEqual(['down', 'move', 'up']);
  });
});

describe('the Floss ring lets go of its finger', () => {
  /** The ring as the HUD binds it, with the flosses it fired (null = automatic aim). */
  function ring(options: { captureThrows?: boolean } = {}) {
    const borders: string[] = [];
    const el = {
      ...target(),
      setPointerCapture: () => {
        if (options.captureThrows) throw new Error('InvalidStateError');
      },
      style: {
        set borderColor(value: string) {
          borders.push(value);
        },
        removeProperty: () => borders.push(''),
      },
    };
    const flosses: Array<{ x: number; z: number } | null> = [];
    const release = bindFlossRing(el as unknown as HTMLElement, (aim) => flosses.push(aim));
    const pointer = (id: number, x: number, y: number) => ({ pointerId: id, clientX: x, clientY: y, button: 0 });
    return {
      flosses,
      release,
      lit: () => borders.length > 0 && borders[borders.length - 1] !== '',
      down: (id: number, x = 0, y = 0) => el.fire('pointerdown', pointer(id, x, y)),
      up: (id: number, x = 0, y = 0) => el.fire('pointerup', pointer(id, x, y)),
      cancel: (id: number) => el.fire('pointercancel', pointer(id, 0, 0)),
    };
  }

  it('finger down, page hidden with no cancel and no blur: the next finger down flosses', () => {
    const r = ring();
    r.down(5);
    expect(r.lit()).toBe(true);

    r.release(); // what the stage HUD does when the page is hidden, loses focus or pauses
    expect(r.lit()).toBe(false);

    r.down(6);
    r.up(6);
    expect(r.flosses).toEqual([null]);
  });

  it('the finger that was let go of does not floss when it lifts after all', () => {
    const r = ring();
    r.down(5);
    r.release();
    r.up(5, 40, 0);
    expect(r.flosses).toEqual([]);
  });

  it('holds one finger at a time, and lets go on a lift or a cancel', () => {
    const r = ring();
    r.down(5);
    r.down(6);
    r.up(6);
    expect(r.flosses).toEqual([]);
    r.up(5);
    expect(r.flosses).toEqual([null]);

    r.down(7);
    r.cancel(7);
    expect(r.flosses).toEqual([null]);
    r.down(8);
    r.up(8);
    expect(r.flosses).toEqual([null, null]);
  });

  it('a tap aims by itself and a drag aims the way it was dragged', () => {
    const r = ring();
    r.down(1, 10, 10);
    r.up(1, 14, 10);
    r.down(2, 10, 10);
    r.up(2, 10, 50);
    expect(r.flosses).toEqual([null, { x: 0, z: 1 }]);
  });

  it('takes the finger even when the browser refuses to capture it', () => {
    const r = ring({ captureThrows: true });
    expect(() => r.down(1)).not.toThrow();
    r.up(1);
    expect(r.flosses).toEqual([null]);
  });
});

// The parts that cannot run here (the stage HUD needs a real page; the native coordinator and its
// views are in the app, not in the tested package) are checked as written.
describe('everything that holds a finger is told to let go', () => {
  const read = (path: string) => readFileSync(path, 'utf8');
  /** The text of `source` from `start` up to the next `end`. */
  const between = (source: string, start: string, end: string): string => {
    const from = source.indexOf(start);
    expect(from, start).toBeGreaterThanOrEqual(0);
    const to = source.indexOf(end, from + start.length);
    expect(to, end).toBeGreaterThan(from);
    return source.slice(from, to);
  };

  // Focus loss, touch release order and Resume are exercised in ritualReliability.test.ts.
  it('mount connects the live HUD to the tested focus handler and floss ring', () => {
    const hud = read('src/ui/TelemetryHudOverlay.ts');
    expect(hud).toContain('this.disposers.add(bindStageFocus(document, window, this));');
    expect(hud).toContain('this.releaseFlossRing = bindFlossRing(ring,');
  });

  it('no control takes hold of a pointer without a guard: a refusal must not stop the touch (source text)', () => {
    for (const file of ['src/ui/TelemetryHudOverlay.ts', 'src/ui/hudHelpers.ts', 'src/engine/InputManager.ts']) {
      const source = read(file);
      const all = source.match(/\.setPointerCapture\(/g)?.length ?? 0;
      const guarded = source.match(/try \{\s*[\w.]+\.setPointerCapture\(/g)?.length ?? 0;
      expect(guarded, file).toBe(all);
    }
  });

  it('a change of screen and the Android app leaving the screen let go (source text)', () => {
    const main = read('src/main.ts');
    expect(between(main, '  function switchMode(next: AppMode', 'sound.stopScrub();')).toContain('input.releaseAllInput();');
    const background = between(main, 'onNativeLifecycleChanged((active) => {', '} else {');
    expect(background).toContain('input.setNativeAppActive(active);');
    expect(background).toContain('activeTelemetryHud?.releaseHeldControls();');
  });

  it('the native stage is paused by its card and never left paused (source text)', () => {
    const hud = read('native-apple/MouthLifeApp/UI/ArcadeHudView.swift');
    expect(hud).toMatch(/\.onChange\s*\(\s*of:\s*isPausedSheet\s*\)\s*\{\s*_,\s*paused\s+in\s+onPauseChanged\s*\(\s*paused\s*\)/);
    // A HUD built anew may only say "not paused". Only these two handlers write pause state.
    expect(hud).toMatch(/\.onAppear\s*\{\s*onPauseChanged\s*\(\s*false\s*\)/);
    const pauseCalls = Array.from(hud.matchAll(/\bonPauseChanged\s*\(([^)]*)\)/g), (match) => match[1].trim());
    expect(pauseCalls.sort()).toEqual(['false', 'paused']);

    const coordinator = read('native-apple/MouthLifeApp/AppCoordinator.swift');
    // one writer of the stage's pause
    expect(coordinator.match(/sceneController\.arcadePaused = /g)?.length).toBe(1);
    // both launches take the pause off before the stage is mounted
    const mounts = Array.from(coordinator.matchAll(
      /setStagePause\(false, by: #"a new stage"#\)\n\s*sceneController\.mountStage\((.*)\)/g
    ), match => match[1]);
    expect(mounts.sort()).toEqual([
      'for: session',
      'for: session, inlays: HydraInlays(worlds: currentSave.worlds)',
    ]);
    expect(coordinator.match(/sceneController\.mountStage\(/g)?.length).toBe(2);
    // ...and so do going Home, every change of screen and a finale
    expect(between(coordinator, '    public func returnToHub() {', '\n    }\n')).toContain('setStagePause(false, by:');
    expect(between(coordinator, '    private func transition(to next: AppMode) {', '\n    }\n')).toContain('setStagePause(false, by:');
    expect(between(coordinator, '    private func playFinale(', '\n    }\n')).toContain('setStagePause(false, by:');
  });

  it('the native 3D view keeps no touch object and lets go by itself (source text)', () => {
    const view = read('native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift');
    expect(view).not.toMatch(/var \w+: UITouch\?/);
    expect(view).toContain('private var owner = ScenePointerOwner()');
    expect(view).toContain('UIApplication.willResignActiveNotification');
    expect(view).toContain('NSApplication.didResignActiveNotification');
    expect(view).toContain('NSWindow.didResignKeyNotification');
    // A finale covering the scene lets go: the Mac's mouse, and the iPad and iPhone finger (whose
    // didSet also hands the keyboard and controller back since controls slices 3.3 and 3.4).
    expect(view.match(/didSet \{ if finaleShowing && !oldValue \{ letGo(OfMouse)?\(\) \} \}/g)?.length).toBe(1);
    expect(view).toMatch(/guard finaleShowing != oldValue else \{ return \}\s*if finaleShowing \{ letGo\(\) \}/);
  });
});
