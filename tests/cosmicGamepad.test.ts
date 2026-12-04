import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAMEPAD_IDLE, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import { readMenuGamepad } from '../src/engine/pauseMenuGamepad';

const activePad = { ...GAMEPAD_IDLE, connected: true };

describe('Cosmic Intro controller arbitration', () => {
  it('gives B priority over direction and A and ignores Start and RT', () => {
    const sample = (deltas: Partial<GamepadSnapshot>) => readMenuGamepad(false, { ...activePad, ...deltas }).command;
    expect(sample({ pausePressed: true, scrubHeld: true })).toBeNull();
    expect(sample({ pausePressed: true, confirmPressed: true })).toBe('confirm');
    expect(sample({ scanPressed: true, dpadHeld: true, dpadCardinal: true, dpadZ: 1, confirmPressed: true })).toBe('back');
    expect(sample({ dpadHeld: true, dpadCardinal: true, dpadZ: 1, confirmPressed: true })).toBe('next');
  });

  it('latches a partial stick deflection from a context baseline', () => {
    const baseline = readMenuGamepad(false, { ...activePad, menuStickX: 0.31, confirmPressed: true, baseline: true });
    expect(baseline).toEqual({ directionHeld: true, command: null });
    const held = readMenuGamepad(baseline.directionHeld, { ...activePad, menuStickX: 0.9 });
    expect(held).toEqual({ directionHeld: true, command: null });
    const neutral = readMenuGamepad(held.directionHeld, { ...activePad, menuStickX: 0.30 });
    expect(neutral).toEqual({ directionHeld: false, command: null });
    expect(readMenuGamepad(neutral.directionHeld, { ...activePad, menuStickX: 0.9 }).command).toBe('next');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('routes even neutral samples to the prologue alone and leaves gameplay input idle', () => {
    vi.stubGlobal('window', new EventTarget());
    const input = new InputManager(new EventTarget() as unknown as HTMLCanvasElement);
    input.setHooks({
      onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'COSMIC_INTRO',
      isGameplayPaused: () => true,
    });
    input.onCosmicIntroGamepadSample = vi.fn();
    input.onPauseMenuCommand = vi.fn();
    input.onPauseRequested = vi.fn();
    const pressed = { ...activePad, scrubHeld: true, pausePressed: true, scanPressed: true };
    input.applyGamepadSnapshot(pressed);
    input.applyGamepadSnapshot(GAMEPAD_IDLE);
    expect(input.onCosmicIntroGamepadSample).toHaveBeenNthCalledWith(1, pressed);
    expect(input.onCosmicIntroGamepadSample).toHaveBeenNthCalledWith(2, GAMEPAD_IDLE);
    expect(input.onPauseRequested).not.toHaveBeenCalled();
    expect(input.onPauseMenuCommand).not.toHaveBeenCalled();
    expect(input.isScrubInputActive()).toBe(false);
  });
});
