import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClockController } from '../src/engine/ClockController';
import { EventBus } from '../src/engine/EventBus';
import { GamepadInput, type GamepadLike } from '../src/engine/GamepadInput';
import { InputManager, readGamepads } from '../src/engine/InputManager';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { bindStageFocus, TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A clock driven by hand: frames on the page's own timer, and hide/show with wall-clock times. */
function ritualClock() {
  const clock = new ClockController(new EventBus());
  let perfMs = 0;
  let wallMs = 1_800_000_000_000;
  clock.tickFrame(perfMs);
  const frames = (sec: number): void => {
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) {
      perfMs += 1000 / 60;
      wallMs += 1000 / 60;
      clock.tickFrame(perfMs);
    }
  };
  const lock = (sec: number, wallJumpSec = sec): void => {
    clock.noteHidden(wallMs);
    perfMs += sec * 1000;
    wallMs += wallJumpSec * 1000;
    clock.noteVisible(wallMs, perfMs);
  };
  return { clock, frames, lock };
}

describe('H04: the ritual follows the clock on the wall through a locked phone', () => {
  it('20 s locked at 1:50 of brushing comes back held at 2:00: the 10 s past it are dropped, and floss starts at 0:00', () => {
    const { clock, frames, lock } = ritualClock();
    clock.startPacer();
    frames(110);
    lock(20);
    expect(clock.getPacerElapsedSec()).toBe(120);
    expect(clock.getPacerOverflowSec()).toBeCloseTo(10, 1); // how long ago brushing really ended
    clock.holdPacerForNextStage(); // what BrushAlongOverlay does on the next tick
    expect(clock.isPacerWaiting()).toBe(true);
    expect(clock.getPacerOverflowSec()).toBe(0);
    frames(30);
    expect(clock.getPacerElapsedSec()).toBe(120);
    clock.enterFlossBonus(); // the tap on "Start Flossing"
    expect(clock.isPacerWaiting()).toBe(false);
    expect(clock.getPacerStage()).toBe('flossBonus');
    expect(clock.getPacerElapsedSec()).toBe(120);
    frames(5);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(125, 1);
  });

  it('a long lock never runs on into floss or the rinse: each waits at 0:00 for its tap', () => {
    const { clock, frames, lock } = ritualClock();
    clock.setPacerMouthwashDurationSec(60);
    clock.startPacer();
    frames(115);
    lock(65);
    expect(clock.getPacerStage()).toBe('brushing');
    expect(clock.getPacerOverflowSec()).toBeCloseTo(60, 1);
    clock.holdPacerForNextStage();
    clock.enterFlossBonus();
    expect(clock.getPacerElapsedSec()).toBe(120);
    frames(30);
    lock(40); // floss ends while locked
    expect(clock.getPacerElapsedSec()).toBe(165);
    expect(clock.getPacerOverflowSec()).toBeCloseTo(25, 1);
    clock.holdPacerForNextStage();
    clock.enterMouthwashBonus();
    expect(clock.getPacerElapsedSec()).toBe(165);
    expect(clock.getPacerOverflowSec()).toBe(0);
  });

  it('holds still between stages: no ticks, and time away while waiting counts for nothing', () => {
    const bus = new EventBus();
    const clock = new ClockController(bus);
    let ticks = 0;
    bus.on('pacer:tick', () => ticks++);
    let perfMs = 0;
    clock.tickFrame(perfMs);
    clock.startPacer();
    for (let i = 0; i < 121 * 60; i++) clock.tickFrame((perfMs += 1000 / 60));
    clock.holdPacerForNextStage();
    const ticksAtHold = ticks;
    for (let i = 0; i < 60 * 60; i++) clock.tickFrame((perfMs += 1000 / 60));
    clock.noteHidden(1_800_000_000_000);
    perfMs += 300_000;
    clock.noteVisible(1_800_000_300_000, perfMs);
    clock.tickFrame((perfMs += 1000 / 60));
    expect(ticks).toBe(ticksAtHold);
    expect(clock.getPacerElapsedSec()).toBe(120);
    expect(clock.getPacerOverflowSec()).toBe(0);
    // Pause has nothing to pause meanwhile, and resuming does not start the clock either.
    clock.setPacerPaused(true);
    clock.setPacerPaused(false);
    clock.tickFrame((perfMs += 1000));
    expect(clock.getPacerElapsedSec()).toBe(120);
    expect(clock.isPacerWaiting()).toBe(true);
    clock.stopPacer();
    expect(clock.isPacerWaiting()).toBe(false);
  });

  it('finishes exactly at 165, 195 or 225 seconds', () => {
    for (const [rinse, end] of [
      [0, 165],
      [30, 195],
      [60, 225],
    ] as const) {
      const { clock, frames } = ritualClock();
      if (rinse) clock.setPacerMouthwashDurationSec(rinse);
      clock.startPacer();
      frames(121);
      clock.holdPacerForNextStage();
      clock.enterFlossBonus();
      frames(46);
      if (rinse) {
        clock.holdPacerForNextStage();
        clock.enterMouthwashBonus();
        frames(rinse + 1);
      }
      expect(clock.getPacerElapsedSec()).toBe(end);
    }
  });

  it('only the player’s Pause stops it, also while locked', () => {
    const { clock, frames, lock } = ritualClock();
    clock.startPacer();
    frames(30);
    clock.setPacerPaused(true);
    lock(40);
    frames(10);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(30, 1);
    clock.setPacerPaused(false);
    frames(5);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(35, 1);
  });

  it('never runs backwards when the device clock is set back while locked', () => {
    const { clock, frames, lock } = ritualClock();
    clock.startPacer();
    frames(50);
    lock(5, -3600);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(50, 1);
  });

  it('a stalled frame counts in full instead of being cut to half a second', () => {
    const clock = new ClockController(new EventBus());
    clock.tickFrame(0);
    clock.startPacer();
    clock.tickFrame(300);
    clock.tickFrame(10_300);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(10.3, 6);
  });

  it('a manual jump ahead carries nothing over', () => {
    const { clock, frames } = ritualClock();
    clock.startPacer();
    frames(60);
    clock.enterFlossBonus();
    expect(clock.getPacerElapsedSec()).toBe(120);
  });
});

function pad(pressed: number[] = [], axes = [0, 0, 0, 0], rightTrigger = 0): GamepadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => ({
    pressed: pressed.includes(i),
    value: pressed.includes(i) ? 1 : i === 7 ? rightTrigger : 0,
  }));
  return { axes, buttons, connected: true };
}

function inputWithoutDom(events = new EventTarget()): InputManager {
  vi.stubGlobal('window', Object.assign(events, {
    localStorage: { getItem: () => null, setItem: () => {} },
    innerWidth: 390,
    innerHeight: 844,
  }));
  return new InputManager({ addEventListener: () => {} } as unknown as HTMLCanvasElement);
}

describe('H07: a page that may not use controllers keeps running', () => {
  it('reads no controllers when getGamepads is disallowed', () => {
    vi.stubGlobal('navigator', {
      getGamepads: () => {
        throw new DOMException('Access to the feature "gamepad" is disallowed by permissions policy.', 'SecurityError');
      },
    });
    expect(readGamepads()).toEqual([]);
  });

  it('the frame loop and the brushing timer go on after a refusal', () => {
    vi.stubGlobal('navigator', {
      getGamepads: () => {
        throw new DOMException('disallowed', 'SecurityError');
      },
    });
    const input = inputWithoutDom();
    const clock = new ClockController(new EventBus());
    let frames = 0;
    clock.setCallbacks(
      () => {},
      () => {
        input.pollGamepad();
        frames++;
      }
    );
    clock.tickFrame(0);
    clock.startPacer();
    for (let i = 1; i <= 120; i++) clock.tickFrame((i * 1000) / 60);
    expect(frames).toBe(121);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(2, 3);
    expect(input.isGamepadConnected()).toBe(false);
  });

  it('works with no Gamepad API at all', () => {
    vi.stubGlobal('navigator', {});
    expect(readGamepads()).toEqual([]);
  });
});

/** The browser's frame timer, run by hand: each queued callback is one frame it would draw. */
function handFrames() {
  const queued: Array<(nowMs: number) => void> = [];
  vi.stubGlobal('requestAnimationFrame', (cb: (nowMs: number) => void) => {
    queued.push(cb);
    return queued.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  let nowMs = -1;
  /** Runs the next frame, 1/60 s after the last. False when no frame was asked for. */
  const runFrame = (): boolean => {
    const cb = queued.shift();
    if (!cb) return false;
    if (nowMs < 0) nowMs = performance.now();
    nowMs += 1000 / 60;
    cb(nowMs);
    return true;
  };
  return { runFrame, pending: () => queued.length };
}

describe('W5: one bad frame does not end the frame loop, or the brushing timer with it', () => {
  it('a frame that throws leaves the next one asked for, and the timer keeps counting', () => {
    const { runFrame, pending } = handFrames();
    const clock = new ClockController(new EventBus());
    let renders = 0;
    let failNext = false;
    clock.setCallbacks(
      () => {},
      () => {
        renders++;
        if (failNext) {
          failNext = false;
          throw new Error('one bad frame');
        }
      }
    );
    clock.start();
    clock.startPacer();
    for (let i = 0; i < 60; i++) expect(runFrame()).toBe(true);
    const before = clock.getPacerElapsedSec();
    expect(before).toBeGreaterThan(0.9);

    failNext = true;
    expect(() => runFrame()).toThrow('one bad frame');
    // The browser reports the error and carries on, because the next frame was already asked for.
    expect(pending()).toBe(1);
    for (let i = 0; i < 60; i++) expect(runFrame()).toBe(true);
    expect(renders).toBe(121);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(before + 61 / 60, 3);
  });

  it('a tick listener that throws once does not silence the ticks after it', () => {
    const { runFrame, pending } = handFrames();
    const bus = new EventBus();
    const clock = new ClockController(bus);
    let ticks = 0;
    bus.on('pacer:tick', () => {
      ticks++;
      if (ticks === 3) throw new Error('listener failed once');
    });
    clock.start();
    clock.startPacer();
    for (let i = 0; i < 120; i++) {
      try {
        runFrame();
      } catch {
        // The browser would report this one frame's error and go on to the next frame.
      }
    }
    expect(pending()).toBe(1);
    // a tick every tenth of a second, for two seconds
    expect(ticks).toBeGreaterThanOrEqual(19);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(2, 1);
  });
});

/**
 * A stand-in for the browser's screen wake lock: it counts what was asked for and what is still
 * held, and can let go of everything the way a browser does when the page is hidden.
 */
function fakeWakeLock() {
  interface Lock {
    released: boolean;
    release(): Promise<void>;
    addEventListener(type: 'release', cb: () => void): void;
    drop(): void;
  }
  const locks: Lock[] = [];
  vi.stubGlobal('navigator', {
    wakeLock: {
      request: (): Promise<Lock> => {
        let onRelease: (() => void) | null = null;
        const lock: Lock = {
          released: false,
          release: () => {
            lock.drop();
            return Promise.resolve();
          },
          addEventListener: (_type, cb) => {
            onRelease = cb;
          },
          drop: () => {
            if (lock.released) return;
            lock.released = true;
            onRelease?.();
          },
        };
        locks.push(lock);
        return Promise.resolve(lock);
      },
    },
  });
  return {
    asked: () => locks.length,
    held: () => locks.filter((l) => !l.released).length,
    pageHidden: () => locks.forEach((l) => l.drop()),
  };
}

/** Lets the browser's answers to wake-lock requests arrive. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('W14: a city finale keeps the screen awake', () => {
  it('holds the screen on from the start of the show to its end', async () => {
    const wake = fakeWakeLock();
    const clock = new ClockController(new EventBus());
    clock.setShowAwake(true);
    await settle();
    expect(wake.asked()).toBe(1);
    expect(wake.held()).toBe(1);
    clock.setShowAwake(false);
    await settle();
    expect(wake.held()).toBe(0);
  });

  it('asks again when the page comes back into view mid-show, and not once the show is over', async () => {
    const wake = fakeWakeLock();
    const clock = new ClockController(new EventBus());
    clock.setShowAwake(true);
    await settle();
    clock.noteHidden(1_800_000_000_000);
    wake.pageHidden();
    expect(wake.held()).toBe(0);
    clock.noteVisible(1_800_000_020_000, 20_000);
    await settle();
    expect(wake.asked()).toBe(2);
    expect(wake.held()).toBe(1);

    clock.setShowAwake(false);
    await settle();
    expect(wake.held()).toBe(0);
    clock.noteHidden(1_800_000_030_000);
    clock.noteVisible(1_800_000_040_000, 40_000);
    await settle();
    expect(wake.asked()).toBe(2);
  });

  it('a brush that pauses or ends during a show does not take the show’s lock', async () => {
    const wake = fakeWakeLock();
    const clock = new ClockController(new EventBus());
    clock.setShowAwake(true);
    clock.startPacer();
    await settle();
    expect(wake.held()).toBe(1);
    clock.setPacerPaused(true);
    await settle();
    expect(wake.held()).toBe(1);
    clock.stopPacer();
    await settle();
    expect(wake.held()).toBe(1);
    clock.setShowAwake(false);
    await settle();
    expect(wake.held()).toBe(0);
  });

  it('the show ending leaves a running brush its lock, but not a paused one', async () => {
    const wake = fakeWakeLock();
    const clock = new ClockController(new EventBus());
    clock.startPacer();
    clock.setShowAwake(true);
    await settle();
    clock.setShowAwake(false);
    await settle();
    expect(wake.held()).toBe(1);
    clock.stopPacer();
    await settle();
    expect(wake.held()).toBe(0);

    clock.startPacer();
    clock.setPacerPaused(true);
    await settle();
    expect(wake.held()).toBe(0);
    clock.setShowAwake(true);
    await settle();
    expect(wake.held()).toBe(1);
    clock.setShowAwake(false);
    await settle();
    expect(wake.held()).toBe(0);
  });

  it('the wait between brush stages lets the screen go, like Pause, and the next stage takes it back', async () => {
    const wake = fakeWakeLock();
    const clock = new ClockController(new EventBus());
    clock.startPacer();
    await settle();
    expect(wake.held()).toBe(1);
    clock.holdPacerForNextStage();
    await settle();
    expect(wake.held()).toBe(0);
    // back into view while waiting: nothing to keep awake for
    clock.noteHidden(1_800_000_000_000);
    clock.noteVisible(1_800_000_020_000, 20_000);
    await settle();
    expect(wake.held()).toBe(0);
    // a finale ending meanwhile leaves the screen free too
    clock.setShowAwake(true);
    await settle();
    clock.setShowAwake(false);
    await settle();
    expect(wake.held()).toBe(0);
    clock.enterFlossBonus();
    await settle();
    expect(wake.held()).toBe(1);
  });

  it('the game turns it on when a finale starts and off on both ways out of one', () => {
    const main = readFileSync(join(__dirname, '..', 'src/main.ts'), 'utf8').replace(/\r\n/g, '\n');
    // On: straight after the finale is marked as playing.
    expect(main).toMatch(/finaleActive = true;\n(\s*\/\/[^\n]*\n)*\s*clock\.setShowAwake\(true\);/);
    // Off: when the show ends by itself or is skipped...
    const onDone = /onDone: \(\) => \{[\s\S]*?\n {6}\},/.exec(main)?.[0] ?? '';
    expect(onDone).toContain('overlay.dispose();');
    expect(onDone).toContain('clock.setShowAwake(false);');
    // ...and when another screen takes over while it plays.
    const takenOver = /if \(finaleOverlay\) \{\n\s*finaleOverlay\.dispose\(\);[\s\S]*?\n {4}\}/.exec(main)?.[0] ?? '';
    expect(takenOver).toContain('clock.setShowAwake(false);');
    expect(main.match(/clock\.setShowAwake\(true\)/g)).toHaveLength(1);
    expect(main.match(/clock\.setShowAwake\(false\)/g)).toHaveLength(2);
  });
});

describe('M12: presses on the Pause card do not fire after Resume', () => {
  const camera = new THREE.PerspectiveCamera();
  const sample = (input: InputManager) => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60);

  it('Start, Y, release, Start leaves the surge untouched', () => {
    const input = inputWithoutDom();
    let paused = false;
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE', isGameplayPaused: () => paused });
    const pad0 = new GamepadInput();
    input.applyGamepadSnapshot(pad0.poll([pad()]));
    paused = true;
    input.applyGamepadSnapshot(pad0.poll([pad([3])])); // Y (surge) pressed on Pause
    input.applyGamepadSnapshot(pad0.poll([pad()]));
    paused = false;
    input.applyGamepadSnapshot(pad0.poll([pad()]));
    expect(sample(input).fireRinseRequested).toBe(false);
  });

  it('Y held across Resume needs a fresh press', () => {
    const input = inputWithoutDom();
    let paused = true;
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE', isGameplayPaused: () => paused });
    const pad0 = new GamepadInput();
    input.applyGamepadSnapshot(pad0.poll([pad()]));
    input.applyGamepadSnapshot(pad0.poll([pad([3])]));
    paused = false;
    input.applyGamepadSnapshot(pad0.poll([pad([3])]));
    expect(sample(input).fireRinseRequested).toBe(false);
    input.applyGamepadSnapshot(pad0.poll([pad()]));
    input.applyGamepadSnapshot(pad0.poll([pad([3])]));
    expect(sample(input).fireRinseRequested).toBe(true);
  });

  it('floss and scan pressed on the Pause card are dropped too', () => {
    const input = inputWithoutDom();
    let paused = true;
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE', isGameplayPaused: () => paused });
    const pad0 = new GamepadInput();
    input.applyGamepadSnapshot(pad0.poll([pad()]));
    input.applyGamepadSnapshot(pad0.poll([pad([2, 1])]));
    input.applyGamepadSnapshot(pad0.poll([pad()]));
    paused = false;
    input.applyGamepadSnapshot(pad0.poll([pad()]));
    const cmd = sample(input);
    expect(cmd.fireFlossRequested).toBe(false);
    expect(cmd.fireDiscloseRequested).toBe(false);
  });
});

describe('continuous controller input at Pause and controller handoff', () => {
  const neutral = { moveX: 0, moveZ: 0, aimWorldPos: null, scrubHeld: false };
  const noActions = { fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };

  function stage(mode: 'ARCADE' | 'PULP_RESCUE' = 'ARCADE') {
    const events = new EventTarget();
    const input = inputWithoutDom(events);
    vi.stubGlobal('document', { activeElement: null });
    vi.stubGlobal('HTMLElement', class {});
    let currentPad: GamepadLike | null = null;
    vi.stubGlobal('navigator', { getGamepads: () => [currentPad] });
    const bus = new EventBus();
    const save = new SaveSystem(bus);
    const session = new WorldSession(bus);
    session.loadCartridge(getCartridgeById('world_1'), save.getSave(), mode);
    const scene = { isReducedMotion: () => false } as ConstructorParameters<typeof TelemetryHudOverlay>[4];
    const hud = new TelemetryHudOverlay(mode, bus, session, input, scene, save, () => {});
    const onUserGesture = vi.fn();
    input.setHooks({
      onUserGesture,
      onOrbitDrag: () => {},
      getMode: () => mode,
      isGameplayPaused: () => hud.isPaused(),
    });
    input.onPauseRequested = () => hud.setPaused(!hud.isPaused());
    const camera = new THREE.PerspectiveCamera();
    return {
      input,
      hud,
      onUserGesture,
      poll(next: GamepadLike | null = pad()) {
        currentPad = next;
        input.pollGamepad();
      },
      disconnect(index: number, id: string) {
        const event = new Event('gamepaddisconnected');
        Object.assign(event, { gamepad: { index, id, connected: false } });
        events.dispatchEvent(event);
      },
      sample: () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60),
    };
  }

  it.each(['blur', 'visibilitychange'])('releases held touch and pauses on %s without reviving controls on resume', (reason) => {
    const { hud, input, sample } = stage();
    const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const host = new EventTarget();
    const order: string[] = [];
    Object.assign(hud, {
      releaseThumbPad: () => order.push('thumb'),
      releaseFlossRing: () => order.push('floss'),
    });
    const release = input.releaseAllInput.bind(input);
    vi.spyOn(input, 'releaseAllInput').mockImplementation(() => { order.push('input'); release(); });
    const unbind = bindStageFocus(page, host, hud);
    input.setVirtualMove(1, 0, true);
    input.setVirtualScrubHeld(true);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(hud.isPaused()).toBe(false);
    expect(sample()).toMatchObject({ moveX: 1, scrubHeld: true });
    page.visibilityState = 'hidden';
    const loseFocus = () => (reason === 'blur' ? host : page).dispatchEvent(new Event(reason));
    loseFocus();
    expect(hud.isPaused()).toBe(true);
    expect(order).toEqual(['thumb', 'floss', 'input']);
    loseFocus();
    expect(order.slice(3)).toEqual(['thumb', 'floss']);
    hud.setPaused(false);
    expect(sample()).toMatchObject(neutral);
    unbind();
    loseFocus();
    expect(hud.isPaused()).toBe(false);
    expect(order).toHaveLength(5);
  });

  it('clears input synchronously and leaves fresh virtual controls available', () => {
    const { input, hud, poll, sample } = stage();
    const held = pad([7], [1, 0, 1, 0]); // DESIGN-212 F4: v2 pad map (RT 7 scrubs, A 0 Flosses, X 2 Scans, Y 3 Surges, LB 4 / LT 6 aliases)
    poll();
    poll(held);
    expect(sample()).toMatchObject({ moveX: 1, scrubHeld: true, aimWorldPos: { x: 4.5, z: 0 } });

    hud.setPaused(true);
    hud.setPaused(true);
    hud.setPaused(false);
    expect(input.isGamepadConnected()).toBe(true);
    expect(sample()).toMatchObject(neutral);
    poll(held);
    expect(sample()).toMatchObject(neutral);

    input.setVirtualStick(0, -0.5, true);
    input.triggerVirtualFloss({ x: 0, z: 1 });
    expect(sample()).toMatchObject({ moveX: 0, moveZ: -0.5, scrubHeld: true, aimWorldPos: { x: 0, z: 4.5 } });
    input.setVirtualStick(0, 0, false);
    poll();
    poll(held);
    expect(sample()).toMatchObject({ moveX: 1, scrubHeld: true, aimWorldPos: { x: 4.5, z: 0 } });
  });

  it.each(['ARCADE', 'PULP_RESCUE'] as const)('discards gameplay on the Start edges in %s', (mode) => {
    const { hud, poll, sample } = stage(mode);
    const opening = pad([0, 2, 3, 7, 9], [1, 0, 0, 0]); // DESIGN-212 F4: v2 pad map (RT 7 scrubs, A 0 Flosses, X 2 Scans, Y 3 Surges, LB 4 / LT 6 aliases)
    poll();
    poll(opening);
    expect(hud.isPaused()).toBe(true);
    hud.setPaused(false); // A Resume click before the next gamepad poll.
    expect(sample()).toMatchObject({ ...neutral, ...noActions });
    poll(opening);
    expect(hud.isPaused()).toBe(false);
    expect(sample()).toMatchObject({ ...neutral, ...noActions });

    poll();
    hud.setPaused(true);
    const resuming = pad([2, 4, 6, 9, 12], [0, 0, 0, -1], 0.7); // v2: X Scan, LB and LT the Floss and Surge aliases
    poll(resuming);
    expect(hud.isPaused()).toBe(false);
    expect(sample()).toMatchObject({ ...neutral, ...noActions });
    poll(resuming);
    expect(hud.isPaused()).toBe(false);
    expect(sample()).toMatchObject({ ...neutral, ...noActions });
    poll();
    poll(pad([2, 4, 6]));
    expect(sample()).toMatchObject({
      fireFlossRequested: true,
      fireRinseRequested: true,
      fireDiscloseRequested: true,
    });
    poll(pad([2, 4, 6]));
    expect(sample()).toMatchObject(noActions);
  });

  it('rearms the stick and D-pad independently without mistaking opposed buttons for a release', () => {
    const { hud, poll, sample } = stage();
    poll();
    poll(pad([], [0.2, 0, 0, 0]));
    hud.setPaused(true);
    hud.setPaused(false);
    poll(pad([12, 15], [0.2, 0, 0, 0]));
    // Slice 2.3a: the D-pad is part of the digital move, which the session clamps (no longer capped here).
    expect(sample()).toMatchObject({ moveX: 1, moveZ: -1 });

    hud.setPaused(true);
    poll(pad([14, 15]));
    hud.setPaused(false);
    poll(pad([15], [0, -1, 0, 0]));
    expect(sample()).toMatchObject({ moveX: 0, moveZ: -1 });
    poll();
    poll(pad([15]));
    expect(sample()).toMatchObject({ moveX: 1, moveZ: 0 });
  });

  it('rearms scrub only when both A and the right trigger have been released', () => {
    const { hud, poll, sample } = stage();
    poll();
    hud.setPaused(true);
    poll(pad([0], undefined, 0.7));
    hud.setPaused(false);
    poll(pad([], undefined, 0.7));
    expect(sample().scrubHeld).toBe(false);
    poll(pad([0], undefined, 0.35));
    expect(sample().scrubHeld).toBe(false);
    // Slice 2.3a: RT lets go at or below 0.25 (the trigger hysteresis, §2.7).
    poll(pad([], undefined, 0.25));
    expect(sample().scrubHeld).toBe(false);
    poll(pad([], undefined, 0.36));
    expect(sample().scrubHeld).toBe(true);
  });

  it('requires a fresh Start to Resume and neutral continuous controls after reconnect', () => {
    const { input, hud, poll, sample } = stage();
    const held = pad([7], [1, 0, 1, 0]); // DESIGN-212 F4: v2 pad map (RT 7 scrubs, A 0 Flosses, X 2 Scans, Y 3 Surges, LB 4 / LT 6 aliases)
    poll();
    poll(held);
    hud.setPaused(true);
    poll(null);
    expect(input.isGamepadConnected()).toBe(false);
    const withStart = pad([2, 7, 9], [1, 0, 1, 0]);
    poll(withStart);
    expect(input.isGamepadConnected()).toBe(true);
    expect(hud.isPaused()).toBe(true);
    poll(withStart);
    expect(hud.isPaused()).toBe(true);
    poll(held);
    poll(withStart);
    expect(hud.isPaused()).toBe(false);
    expect(sample()).toMatchObject({ ...neutral, ...noActions });
    poll(null);
    poll(held);
    expect(sample()).toMatchObject({ ...neutral, ...noActions });
    poll();
    poll(held);
    expect(sample()).toMatchObject({ moveX: 1, scrubHeld: true, aimWorldPos: { x: 4.5, z: 0 } });
  });

  it('arms continuous inputs independently after discovery without losing touch input', () => {
    const { input, onUserGesture, poll, sample } = stage();
    poll(pad([0, 14, 15], [1, 0, 0, -1], 0.7));
    expect(input.isGamepadConnected()).toBe(true);
    expect(onUserGesture).toHaveBeenCalledOnce();
    expect(sample()).toMatchObject(neutral);

    input.setVirtualStick(0, -0.5, true);
    expect(sample()).toMatchObject({ ...neutral, moveZ: -0.5, scrubHeld: true });
    input.setVirtualStick(0, 0, false);

    poll(pad([0, 14, 15], [0.18, 0, 0, -1], 0.7));
    expect(sample()).toMatchObject(neutral);
    poll(pad([15], [1, 0, 0, -1], 0.7));
    expect(sample()).toMatchObject({ ...neutral, moveX: 1 });
    // Slice 2.3a: RT lets go at or below 0.25 (the trigger hysteresis, §2.7).
    poll(pad([], [1, 0, 0, 0.3], 0.25));
    expect(sample()).toMatchObject({ ...neutral, moveX: 1 });
    poll(pad([12], [1, 0, 0, -1], 0.36));
    // Slice 2.3a: the D-pad overrides the stick instead of summing with it (§2.8).
    expect(sample()).toMatchObject({ moveX: 0, moveZ: -1, aimWorldPos: { x: 0, z: -4.5 }, scrubHeld: true });
  });

  it('clears only the disconnected controller before another poll and reseeds the same identity', () => {
    const { input, poll, disconnect, sample } = stage();
    const playEffect = vi.fn(async () => {});
    const device = { index: 0, id: 'Xbox', vibrationActuator: { playEffect } };
    poll({ ...pad(), ...device });
    const active = { ...pad([0, 7], [1, 0, 0, -1]), ...device }; // DESIGN-212 F4: v2 pad map (RT 7 scrubs, A 0 Flosses, X 2 Scans, Y 3 Surges, LB 4 / LT 6 aliases)
    poll(active);
    disconnect(1, 'Xbox');
    disconnect(0, 'previous controller');
    expect(input.isGamepadConnected()).toBe(true);
    expect(sample()).toMatchObject({ moveX: 1, scrubHeld: true, aimWorldPos: { x: 0, z: -4.5 } });
    input.rumble(0.5, 50);
    expect(playEffect).toHaveBeenCalledOnce();

    poll({ ...pad([7], [1, 0, 0, -1]), ...device });
    poll(active); // Deliberate Floss edge waiting for the next fixed step.
    input.triggerVirtualDisclose();
    input.setVirtualStick(0, -0.5, false);
    disconnect(0, 'Xbox');
    expect(input.isGamepadConnected()).toBe(false);
    input.rumble(0.5, 50);
    expect(playEffect).toHaveBeenCalledOnce();
    // DESIGN-212 F4: with no key or button moving, the keyboard's mode applies to the thumb stick, and it is auto under v2.
    expect(sample()).toMatchObject({
      ...neutral, moveZ: -0.5, scrubHeld: true, fireFlossRequested: true, fireRinseRequested: false, fireDiscloseRequested: true,
    });
    expect(sample()).toMatchObject(noActions);
    input.setVirtualStick(0, 0, false);

    const reconnected = { ...pad([2, 3, 7], [1, 0, 0, -1]), ...device };
    poll(reconnected);
    expect(input.isGamepadConnected()).toBe(true);
    expect(sample()).toMatchObject({ ...neutral, ...noActions });
    poll(reconnected);
    expect(sample()).toMatchObject({ ...neutral, ...noActions });
    poll({ ...pad(), ...device });
    poll(reconnected);
    expect(sample()).toMatchObject({ moveX: 1, scrubHeld: true, fireRinseRequested: true, fireDiscloseRequested: true });
  });

  it('rearms a different id in the same browser slot after release', () => {
    const { input, poll, disconnect, sample } = stage();
    const oldDevice = { index: 0, id: 'old' };
    const replacement = { index: 0, id: 'new' };
    poll({ ...pad(), ...oldDevice });
    poll({ ...pad([2, 7], [1, 0, 0, -1]), ...oldDevice }); // DESIGN-212 F4: v2 pad map (RT 7 scrubs, A 0 Flosses, X 2 Scans, Y 3 Surges, LB 4 / LT 6 aliases)
    expect(sample()).toMatchObject({ moveX: 1, scrubHeld: true, fireDiscloseRequested: true });
    const held = { ...pad([0, 7], [0, -1, 1, 0]), ...replacement };
    poll(held);
    expect(sample()).toMatchObject({ ...neutral, ...noActions });
    disconnect(0, 'old');
    expect(input.isGamepadConnected()).toBe(true);
    poll({ ...pad(), ...replacement });
    poll(held);
    expect(sample()).toMatchObject({ moveZ: -1, scrubHeld: true, fireFlossRequested: true });
  });
});
