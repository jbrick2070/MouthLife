import { PerspectiveCamera } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAMEPAD_IDLE, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import type { AppMode } from '../src/engine/types';
import { CityFinaleOverlay, type CityFinaleOptions } from '../src/ui/CityFinaleOverlay';

const neutral = { ...GAMEPAD_IDLE, connected: true };
// A: in play the stage reads the button mask through the controls table (slice 2.3a).
const a = { confirmPressed: true, scrubHeld: true, buttons: 1 };

function finaleFixture(kind: CityFinaleOptions['kind'] = 'city', worldIndex = 0) {
  const overlay = new CityFinaleOverlay({ kind, worldIndex, finishes: [], reducedMotion: true, onNotes() {}, onDone() {} });
  const classes = new Set<string>();
  const state = { shown: false, hidden: false, hit: true, foreignDialog: false };
  const doc = {
    activeElement: null as unknown,
    defaultView: { getComputedStyle: () => ({ visibility: 'visible', opacity: '0.85' }) },
    querySelectorAll: () => state.foreignDialog ? [shell, { ...shell }] : [shell],
    elementFromPoint: (): unknown => state.hit ? button : null,
  };
  const button = {
    isConnected: true, ownerDocument: doc, matches: () => false,
    closest: () => state.hidden ? {} : null,
    contains: (hit: unknown): boolean => hit === button,
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 40, height: 30 }),
    classList: { add: classes.add.bind(classes), remove: classes.delete.bind(classes) },
    focus: () => { doc.activeElement = button; },
    click: vi.fn(),
  };
  const shell = {
    isConnected: true, ownerDocument: doc,
    querySelector: (selector: string) => selector === '.finale-skip.show:enabled' && state.shown ? button : null,
    closest: () => null, getClientRects: () => [1],
  };
  Object.assign(overlay, { shell });
  return { button, doc, overlay, state, owns: () => classes.has('controller-finale-focus'),
    sample: (delta: Partial<GamepadSnapshot> = {}, covered = false) =>
      overlay.handleGamepadSample({ ...neutral, ...delta }, covered) };
}

describe('Finale controller Skip', () => {
  beforeEach(() => vi.stubGlobal('Path2D', class {
    moveTo() {}
    lineTo() {}
    closePath() {}
  }));
  afterEach(() => vi.unstubAllGlobals());

  it('discards early or newly eligible A and requires visible acquire before the real click', () => {
    const { button, owns, sample, state } = finaleFixture();
    sample(a);
    expect(owns()).toBe(false);
    state.shown = true;
    sample(a);
    expect(owns()).toBe(false);
    sample({ scrubHeld: true });
    expect(owns()).toBe(false);
    sample();
    sample(a);
    expect(owns()).toBe(true);
    expect(button.click).not.toHaveBeenCalled();
    sample({ scrubHeld: true });
    expect(button.click).not.toHaveBeenCalled();
    sample();
    sample(a);
    expect(button.click).toHaveBeenCalledOnce();
  });

  it('ignores legacy action inputs including held B with A, but accepts deliberate A with RT, direction or Start', () => {
    const { button, owns, sample, state } = finaleFixture();
    state.shown = true;
    sample();
    sample({ scrubHeld: true, pausePressed: true, flossPressed: true, rinsePressed: true, menuStickX: 1 });
    sample({ ...a, backHeld: true });
    sample();
    sample({ ...a, backPressed: true });
    expect(owns()).toBe(false);
    sample();
    sample({ ...a, dpadX: -1, dpadHeld: true, pausePressed: true });
    expect(owns()).toBe(true);
    sample();
    sample({ ...a, menuStickX: 1, pausePressed: true });
    expect(button.click).toHaveBeenCalledOnce();
  });

  it('re-arms after cover, foreign dialog, center miss, editor focus and reconnect', () => {
    const { button, doc, owns, sample, state } = finaleFixture();
    state.shown = true;
    sample();
    sample(a);
    sample(a, true);
    expect(owns()).toBe(false);
    sample(a);
    expect(owns()).toBe(false);
    sample();
    sample(a);
    expect(owns()).toBe(true);
    state.foreignDialog = true;
    sample(a);
    expect(owns()).toBe(false);
    state.foreignDialog = false;
    state.hit = false;
    sample(a);
    state.hit = true;
    doc.activeElement = { matches: () => true };
    sample(a);
    expect(doc.activeElement).not.toBe(button);
    doc.activeElement = null;
    sample(a);
    sample({ ...a, baseline: true });
    sample({ connected: false });
    sample({ ...a, baseline: true });
    expect(owns()).toBe(false);
    expect(button.click).not.toHaveBeenCalled();
  });

  it.each([['city', 2], ['city', 4], ['ending', 0]] as const)('skips %s at index %i with two presses', (kind, index) => {
    const { button, owns, sample, state } = finaleFixture(kind, index);
    state.shown = true;
    sample();
    sample(a);
    expect(owns()).toBe(true);
    expect(button.click).not.toHaveBeenCalled();
    sample();
    sample(a);
    expect(button.click).toHaveBeenCalledOnce();
  });

  it('in the last city asks for its own focus and press for each part, and finishes once', () => {
    const { button, overlay, owns, sample, state } = finaleFixture('city+ending', 4);
    const show = overlay as unknown as { opts: CityFinaleOptions; startMs: number; skip(): void };
    const onDone = vi.fn();
    show.opts.onDone = onDone;
    vi.stubGlobal('cancelAnimationFrame', () => {});
    let now = 100_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    show.startMs = now - 10_000;
    button.click.mockImplementation(() => show.skip());
    state.shown = true;
    const press = (): void => {
      sample();
      sample(a);
    };
    sample();
    press();
    press(); // the city's show is skipped, on to the ending
    expect(button.click).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
    now += 10_000;
    sample();
    press();
    expect(owns()).toBe(true);
    expect(button.click).toHaveBeenCalledOnce();
    press();
    expect(onDone).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});

describe('Arcade finale input isolation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('clears only the pad commands, maintains history and keeps Home dispatch for a replayed ending', () => {
    vi.stubGlobal('window', new EventTarget());
    const input = new InputManager(new EventTarget() as unknown as HTMLCanvasElement);
    let mode: AppMode = 'ARCADE';
    let finale = false;
    const onUserGesture = vi.fn();
    input.setHooks({ onUserGesture, onOrbitDrag() {}, getMode: () => mode, isArcadeFinaleActive: () => finale });
    input.onArcadeFinaleGamepadSample = vi.fn();
    input.onHomeGamepadSample = vi.fn();
    input.onMissionReportGamepadSample = vi.fn();
    input.onPauseRequested = vi.fn();
    // DESIGN-212 F4: A and RT held, since the v2 table scrubs with RT (A was the legacy scrub button).
    const held = { ...neutral, ...a, buttons: 1 | (1 << 7), stickX: 1, moveX: 1, aimX: 1, anyInput: true };
    const camera = new PerspectiveCamera();
    const command = () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60);
    const idleCommand = {
      moveX: 0, moveZ: 0, aimWorldPos: null, scrubHeld: false,
      fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false,
    };
    input.applyGamepadSnapshot({ ...held, flossPressed: true, rinsePressed: true, backPressed: true });
    expect(input.isScrubInputActive()).toBe(true);

    finale = true;
    const showSample = { ...held, pausePressed: true, flossPressed: true, rinsePressed: true, backPressed: true };
    input.applyGamepadSnapshot(showSample);
    expect(command()).toMatchObject(idleCommand);
    expect(input.isGamepadConnected()).toBe(true);
    expect(onUserGesture).toHaveBeenCalledTimes(2);
    expect(input.onArcadeFinaleGamepadSample).toHaveBeenCalledWith(showSample);
    expect(input.onPauseRequested).not.toHaveBeenCalled();

    input.resetGamepadForScreenChange();
    mode = 'REPORT';
    finale = false;
    input.applyGamepadSnapshot({ ...held, baseline: true, confirmPressed: false });
    expect(command()).toMatchObject(idleCommand);
    input.applyGamepadSnapshot(neutral);
    input.applyGamepadSnapshot(held);
    expect(command()).toMatchObject(idleCommand);
    expect(input.onMissionReportGamepadSample).toHaveBeenLastCalledWith(held);

    input.resetGamepadForScreenChange();
    mode = 'ARCADE';
    input.applyGamepadSnapshot({ ...held, baseline: true, confirmPressed: false });
    expect(command()).toMatchObject(idleCommand);
    input.applyGamepadSnapshot(neutral);
    input.applyGamepadSnapshot(held);
    expect(input.isScrubInputActive()).toBe(true);

    mode = 'HUB';
    finale = true;
    input.applyGamepadSnapshot(held);
    expect(input.onHomeGamepadSample).toHaveBeenCalledWith(held);
    expect(input.onArcadeFinaleGamepadSample).toHaveBeenCalledOnce();
    expect(input.isScrubInputActive()).toBe(false);
  });

  it('cannot be skipped while the opening card covers the set-up, however long that takes', () => {
    const { overlay } = finaleFixture();
    const onDone = vi.fn();
    const show = overlay as unknown as { opts: CityFinaleOptions; cardTimer: unknown; elapsed(): number; skip(): void };
    show.opts.onDone = onDone;
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(performance, 'now').mockReturnValue(60_000);
    show.cardTimer = 1;
    expect(show.elapsed()).toBe(0);
    show.skip();
    expect(onDone).not.toHaveBeenCalled();
    show.cardTimer = null;
    show.skip();
    expect(onDone).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});
