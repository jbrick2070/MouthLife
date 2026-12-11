import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import { GAMEPAD_IDLE, GamepadInput, type GamepadLike, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import { readMenuGamepad, readPauseMenuGamepad } from '../src/engine/pauseMenuGamepad';
import { fkaLineHtml } from '../src/ui/controlsUi';
import { PAUSE_GAMEPAD_TARGETS, TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';

function pad(pressed: number[] = [], axes = [0, 0, 0, 0]): GamepadLike {
  return {
    axes,
    buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: pressed.includes(index), value: 0 })),
  };
}

describe('Pause controller commands', () => {
  const withSample = (deltas: Partial<GamepadSnapshot>) =>
    readPauseMenuGamepad(false, { ...GAMEPAD_IDLE, connected: true, ...deltas });
  const a = { confirmPressed: true };
  const b = { backPressed: true };
  const start = { pausePressed: true };
  const down = { dpadHeld: true, dpadCardinal: true, dpadZ: 1 };

  it.each([
    ['A', a, 'confirm'],
    ['A with Down', { ...a, ...down }, 'next'],
    ['A with B', { ...a, ...b }, 'resume'],
    ['A with Start', { ...a, ...start }, 'resume'],
    ['B with Start', { ...b, ...start }, 'resume'],
    ['B with Down', { ...b, ...down }, 'resume'],
    ['A with opposed D-pad', { ...a, dpadHeld: true }, null],
    ['A with diagonal D-pad', { ...a, dpadHeld: true, dpadX: 1, dpadZ: 1 }, null],
    ['D-pad wins against the stick', { ...down, menuStickZ: -1 }, 'next'],
    ['horizontal wins a tied stick diagonal', { menuStickX: -0.5, menuStickZ: 0.5 }, 'previous'],
    ['baseline with Start, A and Down', { ...start, ...a, ...down, baseline: true }, null],
  ] as const)('%s', (_title, sample, expected) => {
    expect(withSample(sample).command).toBe(expected);
  });

  it('confirms once across 120 samples of A and never confirms for RT', () => {
    const controller = new GamepadInput();
    controller.poll([pad()]);
    const commands = Array.from({ length: 120 }, () =>
      readPauseMenuGamepad(false, controller.poll([pad([0])])).command
    );
    expect(commands.filter(Boolean)).toEqual(['confirm']);
    expect(readPauseMenuGamepad(false, controller.poll([pad([7])])).command).toBe(null);
    expect(readPauseMenuGamepad(false, controller.poll([pad([0, 7])])).command).toBe('confirm');
  });

  it('uses radial hysteresis and waits for both direction sources before another hop', () => {
    const controller = new GamepadInput();
    let held = false;
    const poll = (buttons: number[], x: number, z = 0) => {
      const result = readPauseMenuGamepad(held, controller.poll([pad(buttons, [x, z])]));
      held = result.directionHeld;
      return result.command;
    };
    expect(poll([], 0)).toBe(null);
    expect(poll([], 0.649)).toBe(null);
    expect(poll([], 0.65)).toBe('next');
    for (let i = 0; i < 120; i++) expect(poll([], i % 2 ? 0.301 : 0.65)).toBe(null);
    expect(poll([], 0.30)).toBe(null);
    expect(poll([12], 1)).toBe('previous');
    expect(poll([], 1)).toBe(null);
    expect(poll([], 0)).toBe(null);
    expect(poll([], -0.65)).toBe('previous');
  });

  it('requires a neutral excursion after reconnect with A and direction held', () => {
    const controller = new GamepadInput();
    controller.poll([pad()]);
    controller.suspend();
    const baseline = readPauseMenuGamepad(false, controller.poll([pad([0, 13])]));
    expect(baseline).toEqual({ directionHeld: true, command: null });
    expect(readPauseMenuGamepad(baseline.directionHeld, controller.poll([pad([0, 13])])).command).toBe(null);
    const neutral = readPauseMenuGamepad(true, controller.poll([pad()]));
    expect(neutral).toEqual({ directionHeld: false, command: null });
    expect(readPauseMenuGamepad(neutral.directionHeld, controller.poll([pad([0])])).command).toBe('confirm');
  });
});

describe('menu sections: the bumpers switch input on the Controls screen (K9)', () => {
  const read = (deltas: Partial<GamepadSnapshot>, sections = true) =>
    readMenuGamepad(false, { ...GAMEPAD_IDLE, connected: true, ...deltas }, deltas.backPressed ?? false, sections).command;
  const down = { dpadHeld: true, dpadCardinal: true, dpadZ: 1 };

  it.each([
    ['LB', { lbPressed: true }, 'prevSection'],
    ['RB', { rbPressed: true }, 'nextSection'],
    ['LB with RB', { lbPressed: true, rbPressed: true }, null],
    ['B beats RB', { backPressed: true, rbPressed: true }, 'back'],
    ['RB beats A', { rbPressed: true, confirmPressed: true }, 'nextSection'],
    ['RB beats Down', { rbPressed: true, ...down }, 'nextSection'],
    ['a baseline RB', { rbPressed: true, baseline: true }, null],
    ['a disconnected RB', { rbPressed: true, connected: false }, null],
  ] as const)('%s', (_title, sample, expected) => {
    expect(read(sample)).toBe(expected);
  });

  it('menus that did not ask for sections ignore the bumpers', () => {
    expect(read({ lbPressed: true }, false)).toBe(null);
    expect(read({ rbPressed: true, confirmPressed: true }, false)).toBe('confirm');
    expect(readPauseMenuGamepad(false, { ...GAMEPAD_IDLE, connected: true, rbPressed: true }).command).toBe(null);
  });

  it('GamepadInput reports each bumper once per press, never on the baseline sample', () => {
    const controller = new GamepadInput();
    expect(controller.poll([pad([4, 5])])).toMatchObject({ baseline: true, lbPressed: false, rbPressed: false });
    controller.poll([pad()]);
    expect(controller.poll([pad([5])])).toMatchObject({ lbPressed: false, rbPressed: true });
    expect(controller.poll([pad([5])])).toMatchObject({ rbPressed: false });
    expect(controller.poll([pad([4, 5])])).toMatchObject({ lbPressed: true, rbPressed: false });
    expect(GAMEPAD_IDLE).toMatchObject({ lbPressed: false, rbPressed: false });
  });
});

describe('Pause controller gameplay boundaries', () => {
  function makeInput(): InputManager {
    vi.stubGlobal('window', new EventTarget());
    return new InputManager(new EventTarget() as unknown as HTMLCanvasElement);
  }

  afterEach(() => vi.unstubAllGlobals());

  it('never confirms from the Start+A that opens Pause and B resumes without a queued Scan', () => {
    const input = makeInput();
    const camera = new PerspectiveCamera();
    const command = () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60);
    const neutral = {
      moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null,
      fireDiscloseRequested: false, fireFlossRequested: false, fireRinseRequested: false,
    };
    let sample = pad();
    vi.stubGlobal('navigator', { getGamepads: () => [sample] });
    let paused = false;
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE', isGameplayPaused: () => paused });
    const changePause = (next: boolean): void => {
      paused = next;
      input.pauseGamepadGameplay();
    };
    input.onPauseRequested = () => changePause(true);
    input.onPauseMenuCommand = vi.fn((route) => {
      if (route === 'resume') changePause(false);
    });
    const poll = (next = pad()) => {
      sample = next;
      input.pollGamepad();
    };

    poll();
    poll(pad([0, 9, 3], [1, 0, 1, 0]));
    expect(paused).toBe(true);
    expect(input.onPauseMenuCommand).not.toHaveBeenCalled();
    expect(command()).toMatchObject(neutral);
    poll(pad([0, 1, 7, 13], [1, 0, 1, 0]));
    expect(input.onPauseMenuCommand).toHaveBeenCalledExactlyOnceWith('resume');
    expect(paused).toBe(false);
    expect(command()).toMatchObject(neutral);
    poll(pad([0, 1, 7, 13], [1, 0, 1, 0]));
    expect(command()).toMatchObject(neutral);
    poll();
    poll(pad([2, 7], [1, 0, 1, 0])); // DESIGN-212 F4: v2 scrubs with RT and Scans with X (legacy A and B)
    expect(command()).toMatchObject({ moveX: 1, scrubHeld: true, fireDiscloseRequested: true });
  });

  it('drops Pause commands behind a cover and baselines the first exposed sample', () => {
    const input = makeInput();
    const camera = new PerspectiveCamera();
    let covered = true;
    let paused = false;
    let sample = pad();
    vi.stubGlobal('navigator', { getGamepads: () => [sample] });
    input.setHooks({
      onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE',
      isGameplayPaused: () => paused, isPauseMenuCovered: () => covered,
    });
    input.onPauseRequested = vi.fn();
    input.onPauseMenuCommand = vi.fn();
    const poll = (buttons: number[] = []) => {
      sample = pad(buttons);
      input.pollGamepad();
    };

    poll();
    poll([9]);
    expect(input.onPauseRequested).not.toHaveBeenCalled();
    paused = true;
    poll();
    poll([0, 13]);
    poll([1, 9]);
    poll();
    expect(input.onPauseMenuCommand).not.toHaveBeenCalled();
    expect(input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60)).toMatchObject({
      fireDiscloseRequested: false, scrubHeld: false, moveX: 0, moveZ: 0,
    });

    covered = false;
    poll([0, 13]);
    poll([0, 13]);
    expect(input.onPauseMenuCommand).not.toHaveBeenCalled();
    poll();
    poll([13]);
    expect(input.onPauseMenuCommand).toHaveBeenCalledExactlyOnceWith('next');
    poll();
    poll([1]);
    expect(input.onPauseMenuCommand).toHaveBeenLastCalledWith('resume');
  });

  it('manual Resume blocks buttons already held since the previous frame', () => {
    const input = makeInput();
    const camera = new PerspectiveCamera();
    const command = () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60);
    let sample = pad();
    vi.stubGlobal('navigator', { getGamepads: () => [sample] });
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE' });
    input.pollGamepad();
    input.pauseGamepadGameplay(); // Pause from the mouse or keyboard
    sample = pad([0, 1, 2, 3, 7, 9], [1, 0, 1, 0]);
    input.onPauseRequested = vi.fn();
    input.pauseGamepadGameplay(); // Resume before the frame: no prior poll observed this hold.
    const neutral = { moveX: 0, scrubHeld: false, aimWorldPos: null, fireDiscloseRequested: false,
      fireFlossRequested: false, fireRinseRequested: false };
    expect(command()).toMatchObject(neutral);
    input.pollGamepad();
    expect(command()).toMatchObject(neutral);
    expect(input.onPauseRequested).not.toHaveBeenCalled();
    sample = pad();
    input.pollGamepad();
    sample = pad([2, 7], [1, 0, 1, 0]); // DESIGN-212 F4: v2 scrubs with RT and Scans with X (legacy A and B)
    input.pollGamepad();
    expect(command()).toMatchObject({ moveX: 1, scrubHeld: true, fireDiscloseRequested: true });
  });

  it('a button given to Pause pauses; Start given to something else does that instead', () => {
    const input = makeInput();
    let sample = pad();
    vi.stubGlobal('navigator', { getGamepads: () => [sample] });
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE' });
    const paused = vi.fn();
    input.onPauseRequested = paused;
    const table = new Map([['p:4', 'pause'], ['p:9', 'scan']]);
    const resolver = (input as unknown as { resolver: { action(t: string): string | undefined; press(t: string, l: string, f: boolean): string[] } }).resolver;
    vi.spyOn(resolver, 'action').mockImplementation((t) => table.get(t));
    vi.spyOn(resolver, 'press').mockImplementation((t) => (table.get(t) === 'pause' ? ['pause'] : []));
    input.pollGamepad();
    sample = pad([9]);
    input.pollGamepad();
    expect(paused).not.toHaveBeenCalled();
    sample = pad();
    input.pollGamepad();
    sample = pad([4]);
    input.pollGamepad();
    input.pollGamepad();
    expect(paused).toHaveBeenCalledOnce();
  });

  it('screen changes clear published controls and baseline the first sample before a restart', () => {
    const input = makeInput();
    const camera = new PerspectiveCamera();
    const command = () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60);
    let sample = pad();
    vi.stubGlobal('navigator', { getGamepads: () => [sample] });
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE' });
    input.pollGamepad();
    sample = pad([0, 1, 2, 3], [1, 0, 1, 0]);
    input.pollGamepad();
    input.resetGamepadForScreenChange();
    const neutral = { moveX: 0, scrubHeld: false, aimWorldPos: null, fireDiscloseRequested: false,
      fireFlossRequested: false, fireRinseRequested: false };
    expect(command()).toMatchObject(neutral);
    input.pollGamepad();
    expect(command()).toMatchObject(neutral);
    sample = pad();
    input.pollGamepad();
    sample = pad([2, 7], [1, 0, 1, 0]); // DESIGN-212 F4: v2 scrubs with RT and Scans with X (legacy A and B)
    input.pollGamepad();
    expect(command()).toMatchObject({ moveX: 1, scrubHeld: true, fireDiscloseRequested: true });
  });
});

describe('Pause controller DOM routes', () => {
  function sheetFixture() {
    const page = { activeElement: null as unknown, defaultView: { getComputedStyle: () => ({ visibility: 'visible' }) } };
    const control = () => {
      const node = {
        isConnected: true,
        hidden: false,
        disabled: false,
        inert: false,
        ownerDocument: page,
        classList: { add: vi.fn(), remove: vi.fn() },
        closest: () => node.hidden || node.inert ? node : null,
        getClientRects: () => ({ length: 1 }),
        matches: () => node.disabled,
        focus: vi.fn(() => { page.activeElement = node; }),
        click: vi.fn(),
      };
      return node;
    };
    const [resume, restart, exit, slider] = Array.from({ length: 4 }, control);
    const members = new Map([['#btn-pause-resume', resume], ['#btn-pause-restart', restart], ['#btn-pause-exit', exit]]);
    const sheet = Object.assign(control(), { querySelector: (selector: string) => members.get(selector) ?? null });
    const hud = Object.create(TelemetryHudOverlay.prototype) as TelemetryHudOverlay;
    Object.assign(hud, { paused: true, pauseSheetEl: sheet, setPaused: vi.fn() });
    return { hud, sheet, page, resume, restart, exit, slider };
  }

  it('re-seeds Resume, skips unavailable elements, and stops at both ends', () => {
    const { hud, page, resume, restart, exit, slider } = sheetFixture();
    slider.focus();
    hud.handlePauseGamepad('confirm');
    expect(page.activeElement).toBe(resume);
    expect(resume.click).not.toHaveBeenCalled();
    expect(resume.classList.add).toHaveBeenCalledWith('controller-pause-focus');

    hud.handlePauseGamepad('previous');
    expect(page.activeElement).toBe(resume);
    restart.disabled = true;
    hud.handlePauseGamepad('next');
    expect(page.activeElement).toBe(exit);
    hud.handlePauseGamepad('next');
    expect(page.activeElement).toBe(exit);
    hud.handlePauseGamepad('confirm');
    expect(exit.click).toHaveBeenCalledOnce();

    exit.isConnected = false;
    hud.handlePauseGamepad('confirm');
    expect(page.activeElement).toBe(resume);
    expect(exit.click).toHaveBeenCalledOnce();
  });

  it('only resumes from the mounted, visible, non-inert owned sheet, even from a slider', () => {
    const { hud, sheet, slider } = sheetFixture();
    slider.focus();
    sheet.inert = true;
    hud.handlePauseGamepad('resume');
    expect(hud.setPaused).not.toHaveBeenCalled();
    sheet.inert = false;
    sheet.isConnected = false;
    hud.handlePauseGamepad('resume');
    expect(hud.setPaused).not.toHaveBeenCalled();
    sheet.isConnected = true;
    hud.handlePauseGamepad('resume');
    expect(hud.setPaused).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('a controller reaches every Pause button and toggle, in the sheet\'s order (the Controls screen gap)', () => {
    // DESIGN-212 F2: the layout notice and its two buttons are gone.
    expect(PAUSE_GAMEPAD_TARGETS).toEqual([
      '#btn-pause-resume', '#btn-pause-restart', '#btn-pause-exit',
      '#btn-pause-controls', '#btn-pause-mute', '#btn-pause-steer',
      '#btn-pause-auto-scrub', '#btn-pause-left-shift', '#btn-pause-shift-confirm', '#btn-pause-shift-cancel',
      '#pause-fka-why', '#btn-pause-shake',
    ]);
  });

  it('classifies each Pause control and resolves controller targets only within the owned sheet', () => {
    const source = readFileSync(new URL('../src/ui/TelemetryHudOverlay.ts', import.meta.url), 'utf8');
    const markup = source.split("sheet.id = 'hud-pause-sheet';")[1].split('this.container.appendChild(sheet)')[0];
    // The Mac's Full Keyboard Access line is part of the sheet there (slices 1.4 and 1.5).
    expect(markup).toContain('${fkaLine}');
    const excluded = [
      'btn-pause-resume-x', // duplicate Resume
      'pause-music', 'pause-sfx', // sliders: Left and Right move between controls
      'btn-pause-quality', // hidden
      'summary', // dental lesson disclosure
    ];
    const controls = Array.from((markup + fkaLineHtml(false)).matchAll(/<(button|input|select|textarea|summary|a)\b([^>]*?)>/g),
      ([, tag, attrs]) => /\bid="([^"]+)"/.exec(attrs)?.[1] ?? tag);
    const targets = PAUSE_GAMEPAD_TARGETS.map((selector) => selector.slice(1));
    expect(controls.sort()).toEqual([...targets, ...excluded].sort());
    const routeSource = source.split('  private availablePauseGamepadTargets()')[1].split('  private toggleMuteUi()')[0];
    expect(routeSource).not.toMatch(/\bdocument\.query|new KeyboardEvent|dispatchEvent/);
  });
});
