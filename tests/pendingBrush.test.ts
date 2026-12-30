import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Capacitor } from '@capacitor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClockController } from '../src/engine/ClockController';
import { EventBus } from '../src/engine/EventBus';
import { INCLUDE_RINSE_KEY } from '../src/engine/persistence/pacerPrefs';
import { wallClockMs } from '../src/config/brushDays';
import {
  BRUSH_LOCK_NAME,
  FULL_BRUSH_TIMES_KEY,
  PAID_BRUSH_SESSIONS_KEY,
  PENDING_BRUSH_KEY,
  readFullBrushTimes,
  type PendingBrush,
  recoverPendingBrush,
  settleBrush,
  writePendingBrush,
} from '../src/engine/persistence/pendingBrush';
import {
  SAVE_GENERATION_KEY,
  SAVE_STORAGE_KEY,
  SAVE_UNREADABLE_COPY_KEY,
  SaveSystem,
  readKeptCopy,
} from '../src/engine/persistence/SaveSystem';
import type { AppEventMap } from '../src/engine/types';
import { BrushAlongOverlay, type BrushAlongOptions } from '../src/ui/BrushAlongOverlay';

/**
 * Sprint 2 of docs/beta-feedback-sprint-plan.md: a brush the browser (or the Android app) never got
 * to finish is kept, as the native app keeps it (`AppCoordinator.checkpointBrushing`,
 * `storePendingBrush`, `finishPendingBrush`). The brush screen writes a note under the native name;
 * the next start pays it once, unless another tab is still brushing.
 *
 * The real brush screen, clock, bank and save run on a stand-in page with nothing on it; frames are
 * fed by hand, 60 a second. Buttons are pressed by calling what they call.
 */

const ROOT = join(__dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');
const GOOD_TRY_WORDS = '🌱 Good try! +5 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.';
const RINSE_HINT = 'You can turn on the rinse in Settings.';

const screens: BrushAlongOverlay[] = [];

afterEach(() => {
  for (const screen of screens.splice(0)) screen.dispose();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A page element on which nothing is ever found: the brush screen then skips all its drawing. */
function blankElement() {
  return {
    className: '',
    innerHTML: '',
    appendChild: () => {},
    remove: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

function memoryStorage() {
  const stored = new Map<string, string>();
  return {
    getItem: (key: string): string | null => stored.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      stored.set(key, value);
    },
  };
}

/**
 * Web Locks as two tabs see them: the lock is free, or held (by the brush in this tab, or by
 * `heldElsewhere`, another tab). One waiting tab can take over when that other tab leaves.
 */
class FakeLocks {
  held: string | null = null;
  private grantWaiting?: () => void;
  readonly requests: Array<{ name: string; ifAvailable: boolean }> = [];

  request(name: string, options: { ifAvailable?: boolean }, callback: (lock: unknown) => unknown): Promise<unknown> {
    this.requests.push({ name, ifAvailable: options.ifAvailable ?? false });
    if (this.held !== null) {
      if (options.ifAvailable) return Promise.resolve(callback(null));
      return new Promise((resolve) => {
        this.grantWaiting = () => resolve(this.grant(name, callback));
      });
    }
    return this.grant(name, callback);
  }

  private grant(name: string, callback: (lock: unknown) => unknown): Promise<unknown> {
    this.held = name;
    return Promise.resolve(callback({ name })).finally(() => {
      this.held = null;
    });
  }

  heldElsewhere(): void {
    this.held = BRUSH_LOCK_NAME;
  }

  releaseElsewhere(): void {
    this.held = null;
    this.grantWaiting?.();
    this.grantWaiting = undefined;
  }
}

/** Lets promises that are already settled run their callbacks. */
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

const quietVoice = {
  getLanguage: () => 'en',
  speak: () => {},
  stop: () => {},
  pause: () => {},
  resume: () => {},
  isEnabled: () => false,
  isSupported: () => false,
  setEnabled: () => {},
  setLanguage: () => {},
};

/** One device: its storage, clock, save, and brushes started on it, at `start` (20:00 on 20 November). */
function device(options: { start?: Date; rinse?: boolean; locks?: FakeLocks } = {}) {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(options.start ?? new Date(2026, 10, 20, 20, 0, 0));
  const stored = new Map<string, string>();
  stored.set(INCLUDE_RINSE_KEY, options.rinse ? '1' : '0');
  let box = blankElement();
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    createElement: () => (box = blankElement()),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('window', {
    addEventListener: () => {},
    removeEventListener: () => {},
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => {
        stored.set(key, String(value));
      },
      removeItem: (key: string) => {
        stored.delete(key);
      },
    },
  });
  // No Web Locks unless the test brings its own (never the test runner's real ones).
  vi.stubGlobal('navigator', options.locks ? { locks: options.locks } : {});

  const bus = new EventBus();
  const clock = new ClockController(bus);
  const saveSys = new SaveSystem(bus, window.localStorage);
  saveSys.load(Date.now());
  const paid: Array<AppEventMap['pacer:complete']> = [];
  bus.on('pacer:complete', (p) => paid.push(p));

  let perfMs = 0;
  let wallMs = Date.now();
  clock.tickFrame(perfMs);
  const frames = (sec: number): void => {
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) {
      perfMs += 1000 / 60;
      wallMs += 1000 / 60;
      vi.setSystemTime(Math.round(wallMs));
      clock.tickFrame(perfMs);
    }
  };
  /** The phone locked for this long, then back in view. */
  const lock = (sec: number): void => {
    clock.noteHidden(wallMs);
    perfMs += sec * 1000;
    wallMs += sec * 1000;
    vi.setSystemTime(Math.round(wallMs));
    clock.noteVisible(wallMs, perfMs);
  };

  let screen: BrushAlongOverlay | null = null;
  let exits = 0;
  let hubNote: string | undefined;
  let invitesFloss: boolean | undefined;
  let brushEndedAt: number | undefined;
  const startBrush = (options: BrushAlongOptions = {}): void => {
    screen?.dispose();
    screen = new BrushAlongOverlay(bus, clock, saveSys, quietVoice as never, {
      onActiveQuadrantChanged: () => {},
      onPlayCue: () => {},
      onExitToHub: (note?: string, invites?: boolean, endedAtMs?: number) => {
        exits++;
        hubNote = note;
        invitesFloss = invites;
        brushEndedAt = endedAtMs;
      },
    }, options);
    screens.push(screen);
    screen.mount(blankElement() as unknown as HTMLElement);
  };
  /** Calls what one of the brush screen's buttons calls. */
  const press = (
    method: 'exitToHub' | 'tapSkipToFloss' | 'startFloss' | 'startRinse' | 'skipStageWait' | 'togglePause' | 'skipFloss'
  ): void => {
    (screen as unknown as Record<string, () => void>)[method]();
  };

  return {
    stored,
    note: (): PendingBrush | null => {
      const raw = stored.get(PENDING_BRUSH_KEY);
      return raw ? (JSON.parse(raw) as PendingBrush) : null;
    },
    paidList: (): string[] => JSON.parse(stored.get(PAID_BRUSH_SESSIONS_KEY) ?? '[]') as string[],
    clock,
    saveSys,
    bus,
    paid,
    frames,
    lock,
    startBrush,
    screen: () => screen!,
    press,
    toRinse: () => (screen as unknown as { enterMouthwashBonus(done: boolean): void }).enterMouthwashBonus(true),
    tapFloss: () => {
      press('tapSkipToFloss');
      press('tapSkipToFloss');
    },
    finish: (withFloss: boolean, withRinse: boolean) =>
      (screen as unknown as { completeSession(floss: boolean, rinse: boolean): void }).completeSession(withFloss, withRinse),
    html: () => box.innerHTML,
    exits: () => exits,
    hubNote: () => hubNote,
    invitesFloss: () => invitesFloss,
    brushEndedAt: () => brushEndedAt,
  };
}

/** A note as the brush screen writes it; `id` keeps each test's brushes apart. */
function note(id: string, fields: Partial<PendingBrush> = {}): PendingBrush {
  const t = new Date(2026, 10, 20, 20, 1, 0).getTime();
  return {
    sessionId: id,
    brushedSec: 45,
    brushingEndedAtMs: t,
    stageEndedAtMs: t,
    fullBrush: false,
    flossDone: false,
    rinseStepOff: true,
    ...fields,
  };
}

function rejectStorageWrites(...keys: string[]) {
  const storage = window.localStorage;
  const setItem = storage.setItem.bind(storage);
  return vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
    if (keys.includes(key)) throw new DOMException('Storage full', 'QuotaExceededError');
    setItem(key, value);
  });
}

describe('the note of a brush not yet paid', () => {
  it('nothing in the first 20 s; then a note every 10 s, as a good try', () => {
    const d = device();
    d.startBrush();
    d.frames(19.8);
    expect(d.note()).toBeNull();
    d.frames(0.5);
    const first = d.note()!;
    expect(first.brushedSec).toBeGreaterThanOrEqual(20);
    expect(first.brushedSec).toBeLessThan(20.4);
    expect(first).toMatchObject({ fullBrush: false, flossDone: false, rinseStepOff: true });
    expect(first.sessionId).not.toBe('');
    expect(first.stageEndedAtMs).toBe(first.brushingEndedAtMs);
    d.frames(5);
    expect(d.note()).toEqual(first); // not due yet
    d.frames(5.2);
    expect(d.note()!.brushedSec).toBeGreaterThanOrEqual(30);
    expect(d.note()!.sessionId).toBe(first.sessionId);
  });

  it('Pause notes it at once', () => {
    const d = device();
    d.startBrush();
    d.frames(27);
    d.press('togglePause');
    expect(d.note()!.brushedSec).toBeCloseTo(27, 0);
  });

  it('main.ts notes it when the page is hidden or closed and when the Android app goes to the background (source text)', () => {
    const d = device();
    d.startBrush();
    d.frames(23);
    d.screen().checkpointNow();
    expect(d.note()!.brushedSec).toBeCloseTo(23, 0);

    // One hook for all three, the one that already flushes the save.
    const main = read('src/main.ts');
    expect(main).toMatch(/const flushSaveOnLifecycleExit = \(\) => \{\n\s*activeBrushAlong\?\.checkpointNow\(\);/);
    expect(main).toContain("window.addEventListener('pagehide', flushSaveOnLifecycleExit);");
    expect(main).toMatch(/if \(document\.visibilityState === 'hidden'\) \{\n\s*flushSaveOnLifecycleExit\(\);/);
    expect(main).toMatch(/onNativeLifecycleChanged\(\(active\) => \{\n\s*input\.setNativeAppActive\(active\);\n\s*if \(!active\) \{[\s\S]*?flushSaveOnLifecycleExit\(\);/);
  });

  it('a Start card notes the brush as it stands, dated when brushing ended', () => {
    const start = new Date(2026, 10, 20, 20, 0, 0);
    const d = device({ start, rinse: true });
    d.startBrush();
    d.frames(121);
    const onFlossCard = d.note()!;
    expect(onFlossCard).toMatchObject({ fullBrush: true, flossDone: false, rinseStepOff: false });
    expect(onFlossCard.brushedSec).toBeCloseTo(120, 0);
    expect(Math.abs(onFlossCard.stageEndedAtMs - (start.getTime() + 120_000))).toBeLessThan(100);
    expect(onFlossCard.brushingEndedAtMs).toBe(onFlossCard.stageEndedAtMs);

    d.press('startFloss');
    d.frames(46);
    const onRinseCard = d.note()!;
    expect(onRinseCard).toMatchObject({ sessionId: onFlossCard.sessionId, brushedSec: onFlossCard.brushedSec, flossDone: true });
    expect(onRinseCard.brushingEndedAtMs).toBe(onFlossCard.brushingEndedAtMs);
    // floss was started a second after the card went up, at 2:01, and ran its 45 s
    expect(Math.abs(onRinseCard.stageEndedAtMs - (start.getTime() + 166_000))).toBeLessThan(100);
  });

  it('going straight from floss to rinse preserves floss credit even without a pagehide', async () => {
    const d = device({ rinse: true });
    d.startBrush();
    d.frames(121);
    d.press('startFloss');
    d.frames(12);
    d.toRinse();
    expect(d.clock.getPacerStage()).toBe('mouthwashBonus');
    const next = new SaveSystem(new EventBus(), window.localStorage);
    next.load();
    expect(await recoverPendingBrush(next, new EventBus())).toMatchObject({ ionsAwarded: 75 });
    expect(await recoverPendingBrush(next, new EventBus())).toBeNull();
  });

  it.each([false, true])('manual rinse keeps the actual floss end across midnight (paused=%s)', (paused) => {
    const d = device({ rinse: true, start: new Date(2026, 10, 20, 23, 57, 55) });
    d.startBrush();
    d.frames(121);
    const brushedAt = d.note()!.brushingEndedAtMs;
    d.press('startFloss');
    d.frames(12);
    const flossEndedAt = Date.now();
    if (paused) {
      d.press('togglePause');
      d.frames(30);
    }
    d.toRinse();
    d.frames(3);
    d.screen().checkpointNow();
    expect(new Date(brushedAt).getDate()).toBe(20);
    expect(new Date(flossEndedAt).getDate()).toBe(21);
    expect(d.note()).toMatchObject({ flossDone: true, brushingEndedAtMs: brushedAt, stageEndedAtMs: flossEndedAt });
  });

  it('the early two-tap "Floss ›" keeps the brush whatever the seconds, read before floss starts', () => {
    const d = device();
    d.startBrush();
    d.frames(5);
    d.tapFloss();
    expect(d.clock.getPacerStage()).toBe('flossBonus');
    const kept = d.note()!;
    expect(kept.brushedSec).toBeCloseTo(5, 0);
    expect(kept).toMatchObject({ fullBrush: false, flossDone: false });
    expect(Math.abs(kept.stageEndedAtMs - Date.now())).toBeLessThan(50);
  });

  it('locked past the Start card’s wait: paid once on return, and the note goes', () => {
    const d = device();
    d.startBrush();
    d.frames(100);
    d.lock(20 + 600 + 5);
    d.frames(0.1);
    expect(d.paid).toEqual([{ withFlossBonus: false, withMouthwashBonus: false, ionsAwarded: 50, stampAwarded: true }]);
    expect(d.note()).toBeNull();
  });

  it('paid, the note goes and the brush is listed as paid; a new brush leaves an older note alone', () => {
    const d = device();
    d.startBrush();
    d.frames(121);
    const id = d.note()!.sessionId;
    d.press('skipStageWait');
    expect(d.paid).toHaveLength(1);
    expect(d.note()).toBeNull();
    expect(d.paidList()).toEqual([id]);

    // Another tab's brush, or one waiting to be paid at the next start: starting a brush here does
    // not erase it; this brush's own note replaces it once 20 s are brushed.
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('left-over')));
    d.startBrush();
    expect(d.note()!.sessionId).toBe('left-over');
    d.frames(21);
    expect(d.note()!.sessionId).not.toBe('left-over');
  });
});

describe('Home in the middle of brushing (the owner’s decision 1)', () => {
  it('after 20 s, a good try, with the kind words the early "Floss ›" earns', () => {
    const d = device();
    d.startBrush();
    d.frames(30);
    d.press('exitToHub');
    expect(d.paid).toEqual([{ withFlossBonus: false, withMouthwashBonus: false, ionsAwarded: 5, stampAwarded: false }]);
    expect(d.hubNote()).toBe(GOOD_TRY_WORDS);
    expect(d.exits()).toBe(1);
    expect(d.note()).toBeNull();
    expect(d.saveSys.getSave().dailySlotsByDate).toEqual({ '2026-11-20': { fullRewards: 0, tips: 1 } });
  });

  it('paused after 20 s, the same', () => {
    const d = device();
    d.startBrush();
    d.frames(40);
    d.press('togglePause');
    d.frames(30);
    d.press('exitToHub');
    expect(d.paid).toHaveLength(1);
    expect(d.hubNote()).toBe(GOOD_TRY_WORDS);
  });

  it('under 20 s, nothing, and this brush leaves no note; another brush\'s note stays', () => {
    const d = device();
    d.startBrush();
    d.frames(15);
    d.press('exitToHub');
    expect(d.paid).toEqual([]);
    expect(d.hubNote()).toBeUndefined();
    expect(d.exits()).toBe(1);
    expect(d.note()).toBeNull();

    // A note from another tab's brush (or one waiting for the next start) is not this brush's to erase.
    d.startBrush();
    d.frames(15);
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('another-tab')));
    d.press('exitToHub');
    expect(d.paid).toEqual([]);
    expect(d.note()!.sessionId).toBe('another-tab');
  });

  it('within the grace of the 2 minutes, by the early Floss’s rule, it is a full brush', () => {
    const d = device();
    d.startBrush();
    d.frames(118.5);
    d.press('exitToHub');
    expect(d.paid).toEqual([{ withFlossBonus: false, withMouthwashBonus: false, ionsAwarded: 50, stampAwarded: true }]);
    expect(d.hubNote()).toBe('🦷 Great job! +50 Fluoride Ions & +1 Habit Stamp!');
  });
});

describe('a floss on its own: "Start Flossing" on a good try’s card (the owner, 28 November)', () => {
  it('Home in the middle of brushing invites flossing; a full brush, or one that reached floss, does not', () => {
    const d = device();
    d.startBrush();
    d.frames(25);
    d.press('exitToHub');
    expect(d.hubNote()).toContain('Good try!');
    expect(d.invitesFloss()).toBe(true);

    // the early "Floss ›", then Home during floss: floss was started, so no second invitation
    d.startBrush();
    d.frames(10);
    d.tapFloss();
    d.frames(5);
    d.press('exitToHub');
    expect(d.hubNote()).toContain('Good try!');
    expect(d.invitesFloss()).toBe(false);

    // a full brush left on its floss card, or within the grace of the 2 minutes
    d.startBrush();
    d.frames(121);
    d.press('exitToHub');
    expect(d.hubNote()).toContain('Great job!');
    expect(d.invitesFloss()).toBe(false);
    d.startBrush();
    d.frames(118.5);
    d.press('exitToHub');
    expect(d.invitesFloss()).toBe(false);

    // under 20 s nothing is kept, so there is no card at all
    d.startBrush();
    d.frames(15);
    d.press('exitToHub');
    expect(d.hubNote()).toBeUndefined();
    expect(d.invitesFloss()).toBeUndefined();
  });

  it('starts straight in floss, pays nothing and leaves no note; Home when floss ends (rinse off)', () => {
    const d = device();
    const before = d.saveSys.getSave();
    const ions = before.fluorideIons;
    const stamps = before.totalBrushStamps;
    const slots = JSON.stringify(before.dailySlotsByDate);
    d.startBrush({ flossOnly: true });
    expect(d.clock.getPacerStage()).toBe('flossBonus');
    expect(d.clock.getPacerElapsedSec()).toBeCloseTo(120, 0);
    d.frames(25);
    // the page hidden, the app in the background or Pause mid-floss: still no note
    d.screen().checkpointNow();
    d.press('togglePause');
    d.press('togglePause');
    expect(d.note()).toBeNull();
    d.frames(21);
    expect(d.exits()).toBe(1);
    expect(d.hubNote()).toBeUndefined();
    expect(d.invitesFloss()).toBeUndefined();
    expect(d.paid).toEqual([]);
    expect(d.note()).toBeNull();
    expect(d.paidList()).toEqual([]);
    expect(d.clock.isPacerActive()).toBe(false);
    const after = d.saveSys.getSave();
    expect(after.fluorideIons).toBe(ions);
    expect(after.totalBrushStamps).toBe(stamps);
    expect(JSON.stringify(after.dailySlotsByDate)).toBe(slots);
  });

  it('with the rinse on: the rinse’s Start card follows floss, then the rinse; still nothing paid, no note', () => {
    const d = device({ rinse: true });
    d.startBrush({ flossOnly: true });
    d.frames(46);
    expect(d.exits()).toBe(0);
    expect(d.clock.isPacerWaiting()).toBe(true);
    expect(d.note()).toBeNull();
    d.press('startRinse');
    expect(d.clock.getPacerStage()).toBe('mouthwashBonus');
    d.frames(61);
    expect(d.exits()).toBe(1);
    expect(d.hubNote()).toBeUndefined();
    expect(d.paid).toEqual([]);
    expect(d.note()).toBeNull();
  });

  it('Skip and Home go Home paying nothing, and so does a rinse card left up 10 minutes', () => {
    const d = device({ rinse: true });
    d.startBrush({ flossOnly: true });
    d.frames(10);
    d.press('skipFloss'); // Home, not the rinse card
    expect(d.exits()).toBe(1);
    expect(d.clock.isPacerActive()).toBe(false);

    d.startBrush({ flossOnly: true });
    d.frames(10);
    d.press('exitToHub');
    expect(d.exits()).toBe(2);

    d.startBrush({ flossOnly: true });
    d.frames(46);
    expect(d.clock.isPacerWaiting()).toBe(true);
    vi.advanceTimersByTime(601_000);
    expect(d.exits()).toBe(3);
    expect(d.paid).toEqual([]);
    expect(d.note()).toBeNull();
    expect(d.paidList()).toEqual([]);
  });

  it('takes no brush lock and leaves another tab’s note alone', () => {
    const locks = new FakeLocks();
    const d = device({ locks });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('another-tab')));
    d.startBrush({ flossOnly: true });
    expect(locks.requests).toEqual([]);
    d.frames(46);
    expect(d.exits()).toBe(1);
    expect(d.paid).toEqual([]);
    expect(d.note()!.sessionId).toBe('another-tab');
  });
});

describe('a brush is paid once', () => {
  it('a second payment of the same brush pays nothing', () => {
    const d = device();
    const brush = {
      sessionId: 'once-1',
      withFlossBonus: true,
      withMouthwashBonus: false,
      fullBrush: true,
      rinseStepOff: true,
      stageEndedAtMs: Date.now(),
    };
    expect(settleBrush(d.saveSys, d.bus, brush)).toMatchObject({ ionsAwarded: 100, stampAwarded: true });
    expect(settleBrush(d.saveSys, d.bus, brush)).toBeNull();
    expect(d.paid).toHaveLength(1);
    expect(d.saveSys.getSave().totalBrushStamps).toBe(1);
  });

  it('Done tapped as the timer ends the brush does not pay it again', () => {
    const d = device();
    d.startBrush();
    d.frames(121);
    d.press('startFloss');
    d.frames(46); // floss ran out: paid (the rinse step is off)
    d.finish(true, false);
    expect(d.paid).toHaveLength(1);
  });

  it('the list keeps the last 20 brushes paid', () => {
    const d = device();
    for (let i = 0; i < 25; i++) {
      settleBrush(d.saveSys, d.bus, {
        sessionId: `list-${i}`,
        withFlossBonus: false,
        withMouthwashBonus: false,
        fullBrush: false,
        rinseStepOff: true,
        stageEndedAtMs: Date.now(),
      });
    }
    expect(d.paidList()).toEqual(Array.from({ length: 20 }, (_, i) => `list-${i + 5}`));
  });
});

describe('the next start pays what the last visit left', () => {
  it('a brush closed mid-brush: a good try, on the day its note was written, quietly', async () => {
    const d = device({ start: new Date(2026, 10, 21, 7, 0, 0) });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('mid-1')));
    const outcome = await recoverPendingBrush(d.saveSys, d.bus);
    expect(outcome).toMatchObject({ ionsAwarded: 5, stampAwarded: false, slotType: 'tip' });
    expect(d.paid).toEqual([{ withFlossBonus: false, withMouthwashBonus: false, ionsAwarded: 5, stampAwarded: false }]);
    expect(d.saveSys.getSave().dailySlotsByDate).toEqual({ '2026-11-20': { fullRewards: 0, tips: 1 } });
    expect(d.note()).toBeNull();
    expect(d.paidList()).toEqual(['mid-1']);
  });

  it('closed on the floss card: the full brush, without floss', async () => {
    const d = device({ start: new Date(2026, 10, 20, 21, 0, 0) });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('card-1', { brushedSec: 120, fullBrush: true })));
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toMatchObject({ ionsAwarded: 50, stampAwarded: true });
  });

  it('closed on the rinse card: floss counts, the rinse never does', async () => {
    const d = device({ start: new Date(2026, 10, 20, 21, 0, 0) });
    d.stored.set(
      PENDING_BRUSH_KEY,
      JSON.stringify(note('card-2', { brushedSec: 120, fullBrush: true, flossDone: true, rinseStepOff: false }))
    );
    await recoverPendingBrush(d.saveSys, d.bus);
    expect(d.paid).toEqual([{ withFlossBonus: true, withMouthwashBonus: false, ionsAwarded: 75, stampAwarded: true }]);
  });

  it('a brush closed mid-brush and noted then, from start to finish', async () => {
    const d = device();
    d.startBrush();
    d.frames(45);
    d.screen().checkpointNow(); // the tab closes
    const before = d.saveSys.getSave().fluorideIons;
    d.screen().dispose(); // and the page is gone
    await recoverPendingBrush(d.saveSys, d.bus);
    expect(d.saveSys.getSave().fluorideIons).toBe(before + 5);
    expect(d.note()).toBeNull();
  });

  it('a brush already paid is never paid again, even if its note comes back', async () => {
    const d = device();
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('again-1')));
    await recoverPendingBrush(d.saveSys, d.bus);
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('again-1')));
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    expect(d.paid).toHaveLength(1);
    expect(d.note()).toBeNull();
  });

  it.each([
    { id: 'partial-retry', fullBrush: false, reopen: false },
    { id: 'full-reload', fullBrush: true, reopen: true },
  ])('keeps $id after a quota failure and pays it once after recovery', async ({ id, fullBrush, reopen }) => {
    const d = device();
    const live = d.saveSys.getSave();
    live.totalBrushStamps = 2;
    d.saveSys.save(live);
    const before = JSON.parse(JSON.stringify(live));
    const bytes = d.stored.get(SAVE_STORAGE_KEY);
    const pending = note(id, { fullBrush, brushedSec: fullBrush ? 120 : 45 });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(pending));
    const events: string[] = [];
    d.bus.on('upgrade:unlocked', ({ upgradeId }) => events.push(upgradeId));
    d.bus.on('save:updated', () => events.push(`save with ${readFullBrushTimes().length} reminder(s)`));
    d.bus.on('pacer:complete', () => events.push('complete'));
    const failure = rejectStorageWrites(SAVE_STORAGE_KEY);

    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    expect(d.saveSys.getSave()).toBe(live);
    expect(live).toEqual(before);
    expect(d.stored.get(SAVE_STORAGE_KEY)).toBe(bytes);
    expect(d.note()).toEqual(pending);
    expect(d.paidList()).toEqual([]);
    expect(readFullBrushTimes()).toEqual([]);
    expect(events).toEqual([]);

    failure.mockRestore();
    d.saveSys.flushIfChanged();
    expect(d.stored.get(SAVE_STORAGE_KEY)).toBe(bytes);
    expect(events).toEqual([]);

    const retry = reopen ? new SaveSystem(d.bus, window.localStorage) : d.saveSys;
    if (reopen) retry.load();
    const retryLive = retry.getSave();
    const profile = retryLive.playerProfile;
    const ions = fullBrush ? 50 : 5;
    expect(await recoverPendingBrush(retry, d.bus)).toMatchObject({ ionsAwarded: ions, stampAwarded: fullBrush });
    expect(await recoverPendingBrush(retry, d.bus)).toBeNull();
    expect(retry.getSave()).toBe(retryLive);
    expect(retryLive.playerProfile).toBe(profile);
    expect(d.note()).toBeNull();
    expect(d.paidList()).toEqual([id]);
    expect(events).toEqual(fullBrush
      ? ['angled_bass_array', 'save with 1 reminder(s)', 'complete']
      : ['save with 0 reminder(s)', 'complete']);

    const persisted = JSON.parse(d.stored.get(SAVE_STORAGE_KEY)!);
    expect(persisted).toEqual(retryLive);
    expect(persisted.fluorideIons).toBe(ions);
    expect(persisted.totalBrushStamps).toBe(fullBrush ? 3 : 2);
    expect(persisted.equippedUpgrades.brush).toBe(fullBrush ? 'angled_bass_array' : null);
    const paidBytes = d.stored.get(SAVE_STORAGE_KEY);
    retry.flushIfChanged();
    expect(d.stored.get(SAVE_STORAGE_KEY)).toBe(paidBytes);
    profile.displayName = 'Pearl';
    retry.flushIfChanged();
    expect(JSON.parse(d.stored.get(SAVE_STORAGE_KEY)!).playerProfile.displayName).toBe('Pearl');
    expect(d.paid).toHaveLength(1);
  });

  it.each([false, true])('labels a short brush a good try from the Floss/Skip route (quota failure %s)', (fail) => {
    const d = device({ rinse: true });
    d.startBrush();
    d.frames(45);
    d.tapFloss();
    d.press('skipFloss');
    const pending = d.note();
    expect(pending?.fullBrush).toBe(false);
    const failure = fail ? rejectStorageWrites(SAVE_STORAGE_KEY) : undefined;
    d.press('skipStageWait');
    failure?.mockRestore();

    expect(d.html()).toContain('GOOD TRY!');
    expect(d.html()).not.toContain('100% MIRROR-SMOOTH BASK RESTORED!');
    expect(d.html()).not.toContain('+0 Fluoride Ions');
    if (fail) {
      expect(d.html()).not.toContain('Fluoride Ions');
      expect(d.note()).toEqual(pending);
      expect(d.paid).toEqual([]);
    } else {
      expect(d.html()).toContain('+5 Fluoride Ions');
      expect(d.note()).toBeNull();
      expect(d.paid).toHaveLength(1);
    }
  });

  it('names on the summary only the supplies a full brush really added', () => {
    const d = device();
    const live = d.saveSys.getSave();
    live.pendingSupplyBeacons = 4;
    live.remineralizedOverdriveRuns = 3;
    d.saveSys.save(live);
    d.startBrush();
    d.frames(121);
    d.press('skipStageWait');
    expect(d.saveSys.getSave()).toMatchObject({ pendingSupplyBeacons: 4, remineralizedOverdriveRuns: 4 });
    expect(d.html()).toContain('+1 Permanent Habit Stamp');
    expect(d.html()).toContain('+1 Overdrive Run');
    expect(d.html()).not.toContain('+1 Supply Beacon');
  });

  it('keeps a brush the full store refused when the next one runs, in the Android app and in a browser without Web Locks', async () => {
    const native = vi.spyOn(Capacitor, 'isNativePlatform');
    for (const app of [true, false]) {
      native.mockReturnValue(app);
      const d = device();
      Object.assign(window.localStorage, { key: (i: number) => [...d.stored.keys()][i] ?? null });
      Object.defineProperty(window.localStorage, 'length', { get: () => d.stored.size });
      const failure = rejectStorageWrites(SAVE_STORAGE_KEY);
      d.startBrush();
      d.frames(121);
      d.press('skipStageWait');
      expect(d.paid).toHaveLength(0);
      failure.mockRestore();

      d.startBrush();
      d.frames(121);
      d.press('skipStageWait');
      expect(d.paid).toHaveLength(1);
      expect(await recoverPendingBrush(d.saveSys, d.bus)).toMatchObject({ slotType: 'full' });
      expect(d.paid).toHaveLength(2);
      expect(d.saveSys.getSave().totalBrushStamps).toBe(2);
      expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    }
  });

  it('with no room for a second note, a full brush takes the place of a good try, and never the other way', async () => {
    const d = device();
    Object.assign(window.localStorage, { key: (i: number) => [...d.stored.keys()][i] ?? null });
    Object.defineProperty(window.localStorage, 'length', { get: () => d.stored.size });
    const set = window.localStorage.setItem.bind(window.localStorage);
    window.localStorage.setItem = (key: string, value: string) => {
      if (!d.stored.has(key)) throw new Error('quota');
      set(key, value);
    };
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('try', { fullBrush: false, brushedSec: 45 })));
    writePendingBrush(note('running', { fullBrush: false, brushedSec: 90 }));
    expect(d.note()?.sessionId).toBe('try');
    writePendingBrush(note('running', { fullBrush: true, brushedSec: 120 }));
    expect(d.note()).toMatchObject({ sessionId: 'running', fullBrush: true });
    writePendingBrush(note('later', { fullBrush: true, brushedSec: 120 }));
    expect(d.note()?.sessionId).toBe('running');
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toMatchObject({ slotType: 'full' });
  });

  it('keeps the full-brush capped summary after a successful save', () => {
    const d = device();
    const live = d.saveSys.getSave();
    live.dailySlotsByDate['2026-11-20'] = { fullRewards: 2, tips: 3 };
    d.saveSys.save(live);
    d.startBrush();
    d.frames(121);
    d.press('skipStageWait');

    expect(d.note()).toBeNull();
    expect(d.html()).toContain('100% MIRROR-SMOOTH BASK RESTORED!');
    expect(d.html()).toContain('+0 Fluoride Ions');
    expect(d.html()).toContain('Daily rewards already collected');
  });

  it('recovers the full completed rinse when a browser refuses the payment lock across midnight', async () => {
    const d = device({ rinse: true, start: new Date(2026, 10, 20, 23, 57, 0) });
    d.startBrush();
    d.frames(121);
    d.press('startFloss');
    d.frames(30);
    d.toRinse();
    const locks = { request: () => Promise.reject(new Error('lock unavailable')) };
    Object.assign(window, { navigator: { locks } });
    d.frames(61);
    await settle();
    expect(d.paid).toEqual([]);
    expect(d.note()).toMatchObject({ flossDone: true, rinseDone: true });
    expect(new Date(d.note()!.stageEndedAtMs).getDate()).toBe(21);
    Object.assign(window, { navigator: {} });
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toMatchObject({ ionsAwarded: 100 });
    expect(d.saveSys.getSave().dailySlotsByDate['2026-11-21'].fullRewards).toBe(1);
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
  });

  it('shows rinse aftercare when the timer completes but the main write fails', () => {
    const d = device({ rinse: true });
    d.startBrush();
    d.frames(121);
    d.press('skipStageWait'); // Skip floss and wait for the rinse.
    d.press('startRinse');
    expect(d.clock.getPacerStage()).toBe('mouthwashBonus');
    const pending = d.note();
    expect(pending?.fullBrush).toBe(true);
    const failure = rejectStorageWrites(SAVE_STORAGE_KEY);
    d.frames(61);
    failure.mockRestore();

    expect(d.html()).toContain('FLUORIDE RINSE SEAL COMPLETE!');
    expect(d.html()).toContain('Spit out completely. No water, food or drink for 30 minutes');
    expect(d.html()).not.toContain('pill-badge');
    expect(d.note()).toMatchObject({ sessionId: pending!.sessionId, rinseDone: true, flossDone: false });
    expect(d.note()!.stageEndedAtMs).toBeGreaterThan(pending!.stageEndedAtMs);
    expect(d.paid).toEqual([]);
  });

  it.each([false, true])('a failed live settlement keeps its checkpoint (full brush %s)', async (fullBrush) => {
    const d = device();
    d.startBrush();
    d.frames(fullBrush ? 121 : 45);
    d.screen().checkpointNow();
    const pending = d.note();
    expect(pending?.brushedSec).toBeGreaterThan(40);
    expect(pending?.fullBrush).toBe(fullBrush);
    const failure = rejectStorageWrites(SAVE_STORAGE_KEY);
    d.press('exitToHub');

    expect(d.exits()).toBe(1);
    expect(d.note()).toEqual(pending);
    expect(d.paid).toEqual([]);
    expect(d.hubNote()).toBeUndefined();
    failure.mockRestore();
    const reopened = new SaveSystem(d.bus, window.localStorage);
    reopened.load();
    expect(await recoverPendingBrush(reopened, d.bus)).toMatchObject({ ionsAwarded: fullBrush ? 50 : 5 });
    expect(d.note()).toBeNull();
  });

  it('settles once when the reminder and paid marker fail after the main write', async () => {
    const d = device();
    const pending = note('side-keys-full', { fullBrush: true, brushedSec: 120 });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(pending));
    const failure = rejectStorageWrites(FULL_BRUSH_TIMES_KEY, PAID_BRUSH_SESSIONS_KEY);
    const onComplete = vi.fn(() => {
      expect(d.note()).toBeNull();
      expect(d.saveSys.getSave().fluorideIons).toBe(50);
      d.saveSys.save(); // A synchronous listener can save the committed reward again.
    });
    d.bus.on('pacer:complete', onComplete);

    expect(await recoverPendingBrush(d.saveSys, d.bus)).toMatchObject({ ionsAwarded: 50 });
    expect(onComplete).toHaveBeenCalledOnce();
    expect(d.paidList()).toEqual([]);
    expect(readFullBrushTimes()).toEqual([]);
    failure.mockRestore();

    const reopened = new SaveSystem(d.bus, window.localStorage);
    expect(reopened.load()).toMatchObject({ fluorideIons: 50, totalBrushStamps: 1 });
    expect(await recoverPendingBrush(reopened, d.bus)).toBeNull();
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('keeps merged tab data and unpersisted local changes when the brush write fails', async () => {
    const d = device();
    const otherTab = new SaveSystem(new EventBus(), window.localStorage);
    otherTab.load();
    const earlierFailure = rejectStorageWrites(SAVE_STORAGE_KEY);
    d.saveSys.getSave().playerProfile.displayName = 'Maple';
    d.saveSys.save(); // An ordinary save retains its existing in-memory behavior.
    earlierFailure.mockRestore();
    otherTab.getSave().fluorideIons = 30;
    otherTab.save();
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('merge-after-failure')));
    const failure = rejectStorageWrites(SAVE_STORAGE_KEY);

    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    expect(d.saveSys.getSave().fluorideIons).toBe(30);
    expect(d.saveSys.getSave().playerProfile.displayName).toBe('Maple');
    failure.mockRestore();

    expect(await recoverPendingBrush(d.saveSys, d.bus)).toMatchObject({ ionsAwarded: 5 });
    expect(otherTab.load().fluorideIons).toBe(35);
    expect(otherTab.getSave().playerProfile.displayName).toBe('Maple');
  });

  it.each([false, true])('does not settle across another tab’s erase (complete erase %s)', (completeErase) => {
    const d = device();
    const brush = note('erased-during-settlement', { fullBrush: true, brushedSec: 120 });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(brush));
    d.saveSys.getSave().fluorideIons = 123;
    d.saveSys.save();
    const otherTab = new SaveSystem(new EventBus(), window.localStorage);
    otherTab.load();
    // Erase removes its checkpoint and marks the generation before it writes the fresh save.
    if (completeErase) otherTab.resetToFreshSave();
    else {
      d.stored.delete(PENDING_BRUSH_KEY);
      d.stored.set(SAVE_GENERATION_KEY, 'erase-in-progress');
    }
    const bytes = d.stored.get(SAVE_STORAGE_KEY);
    expect(settleBrush(d.saveSys, d.bus, { ...brush, withFlossBonus: false, withMouthwashBonus: false })).toBeNull();
    expect(d.stored.get(SAVE_STORAGE_KEY)).toBe(bytes);
    expect(d.paidList()).toEqual([]);
    expect(readFullBrushTimes()).toEqual([]);
    expect(d.paid).toEqual([]);
  });

  it('an older copy of the game in front of a newer save leaves the note for a version that can save it', async () => {
    const d = device();
    const storage = memoryStorage();
    storage.setItem('mouthlife_save_v2', JSON.stringify({ schemaVersion: 3 }));
    const older = new SaveSystem(d.bus, storage);
    older.load(Date.now());
    expect(older.isPersistenceSuspended()).toBe(true);
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('newer-save')));
    expect(await recoverPendingBrush(older, d.bus)).toBeNull();
    expect(d.note()?.sessionId).toBe('newer-save');
  });

  it('a brush finished on an older copy that cannot save keeps its note and is not listed as paid', () => {
    const d = device();
    const storage = memoryStorage();
    storage.setItem('mouthlife_save_v2', JSON.stringify({ schemaVersion: 3 }));
    const older = new SaveSystem(d.bus, storage);
    older.load(Date.now());
    expect(older.isPersistenceSuspended()).toBe(true);
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('on-older-copy')));
    settleBrush(older, d.bus, {
      sessionId: 'on-older-copy',
      withFlossBonus: false,
      withMouthwashBonus: false,
      fullBrush: true,
      rinseStepOff: true,
      stageEndedAtMs: Date.now(),
    });
    expect(d.note()?.sessionId).toBe('on-older-copy');
    expect(d.paidList()).not.toContain('on-older-copy');
  });

  it('keeps the pending brush unpaid when settlement first discovers a newer save', () => {
    const d = device();
    const storage = memoryStorage();
    const sys = new SaveSystem(d.bus, storage);
    sys.load(Date.now());
    expect(sys.isPersistenceSuspended()).toBe(false);
    const newerRaw = JSON.stringify({ schemaVersion: 3, data: 'future' });
    storage.setItem(SAVE_STORAGE_KEY, newerRaw);
    const sessionId = 'newer-save-during-brush';
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note(sessionId)));

    settleBrush(sys, d.bus, {
      sessionId,
      withFlossBonus: false,
      withMouthwashBonus: false,
      fullBrush: true,
      rinseStepOff: true,
      stageEndedAtMs: Date.now(),
    });

    expect(sys.isPersistenceSuspended()).toBe(true);
    expect(d.note()?.sessionId).toBe(sessionId);
    expect(d.paidList()).not.toContain(sessionId);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(newerRaw);
    expect(readKeptCopy(storage.getItem(SAVE_UNREADABLE_COPY_KEY))?.raw).toBe(newerRaw);
  });

  it('a note that cannot be read is dropped', async () => {
    const d = device();
    d.stored.set(PENDING_BRUSH_KEY, '{"sessionId": 7');
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    expect(d.paid).toEqual([]);
    expect(d.stored.has(PENDING_BRUSH_KEY)).toBe(false);
  });

  it('with no note, nothing asks for the lock', async () => {
    const locks = new FakeLocks();
    const d = device({ locks });
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    expect(locks.requests).toEqual([]);
  });

  it('pays under the brush lock, asking only if it is free', async () => {
    const locks = new FakeLocks();
    const d = device({ locks });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('lock-1')));
    await recoverPendingBrush(d.saveSys, d.bus);
    expect(locks.requests).toEqual([{ name: 'mouthlife-brush', ifAvailable: true }]);
    expect(d.paid).toHaveLength(1);
  });

  it('a brush still running in another tab keeps its note', async () => {
    const locks = new FakeLocks();
    const d = device({ locks });
    locks.heldElsewhere();
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('other-tab')));
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    expect(d.paid).toEqual([]);
    expect(d.note()?.sessionId).toBe('other-tab');
  });

  it('a waiting tab protects the owner’s brush and checkpoints its own progress on handoff', () => {
    const locks = new FakeLocks();
    const d = device({ locks });
    locks.heldElsewhere();
    const owner = note('owner', { brushedSec: 120, fullBrush: true });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(owner));
    d.startBrush();
    d.frames(25);
    expect(d.note()).toEqual(owner);
    d.frames(96);
    d.screen().checkpointNow();
    expect(d.note()).toEqual(owner);
    d.stored.delete(PENDING_BRUSH_KEY); // the other tab finished and was paid
    locks.releaseElsewhere();
    expect(d.note()).toMatchObject({ fullBrush: true, flossDone: false });
    expect(d.note()?.sessionId).not.toBe(owner.sessionId);
  });

  it('a crashed lock holder’s note survives handoff until recovery', async () => {
    const locks = new FakeLocks();
    const d = device({ locks });
    locks.heldElsewhere();
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('crashed-holder', { brushedSec: 120, fullBrush: true })));
    d.startBrush();
    d.frames(25);
    locks.releaseElsewhere();
    d.frames(10);
    d.press('exitToHub');
    await settle();
    expect(d.note()?.sessionId).toBe('crashed-holder');
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toMatchObject({ ionsAwarded: 50 });
  });

  it('a tab that left before its turn cannot write when the lock arrives', async () => {
    const locks = new FakeLocks();
    const d = device({ locks });
    locks.heldElsewhere();
    d.startBrush();
    d.frames(25);
    d.screen().dispose();
    locks.releaseElsewhere();
    await settle();
    expect(d.note()).toBeNull();
    expect(locks.held).toBeNull();
  });

  it('the brush running in a tab holds the lock until it is paid or left', async () => {
    const locks = new FakeLocks();
    const d = device({ locks });
    d.startBrush();
    expect(locks.requests).toEqual([{ name: 'mouthlife-brush', ifAvailable: false }]);
    d.frames(25);
    await settle();
    expect(locks.held).toBe(BRUSH_LOCK_NAME);
    // a second tab opening now leaves this brush's note alone
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    expect(d.note()).not.toBeNull();

    d.press('exitToHub'); // a good try, paid
    await settle();
    expect(locks.held).toBeNull();

    d.startBrush();
    d.frames(5);
    d.press('exitToHub'); // left with nothing to keep
    await settle();
    expect(locks.held).toBeNull();

    d.startBrush();
    d.screen().dispose(); // the screen goes
    await settle();
    expect(locks.held).toBeNull();
  });

  it('on native single-Activity builds, settles synchronously without async Web Locks', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const locks = new FakeLocks();
    const d = device({ locks });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('native-sync-1', { brushedSec: 120, fullBrush: true })));
    const promise = recoverPendingBrush(d.saveSys, d.bus);
    // Settled immediately, before Home mounts and without awaiting a Web Locks callback.
    expect(d.paid).toHaveLength(1);
    expect(d.note()).toBeNull();
    expect(locks.requests).toEqual([]);
    expect(await promise).toMatchObject({ ionsAwarded: 50, stampAwarded: true });

    // A throwing listener during sync native recovery resolves null instead of aborting bootstrap.
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('native-sync-throw', { brushedSec: 45, fullBrush: false })));
    d.bus.on('pacer:complete', () => {
      throw new Error('listener boom');
    });
    await expect(recoverPendingBrush(d.saveSys, d.bus)).resolves.toBeNull();
    expect(d.note()).toBeNull();
  });

  it('on Android, a recovery that comes late leaves the brush on screen alone', async () => {
    // The watch journal could not be read at the start, so the start's work runs at a later return to the app.
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const d = device();
    d.startBrush();
    d.frames(45);
    expect(d.note()).toMatchObject({ fullBrush: false });
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toBeNull();
    expect(d.paid).toEqual([]);
    expect(d.note()).not.toBeNull();

    d.frames(76); // the full 2 minutes, then Skip on the floss card
    d.press('skipStageWait');
    expect(d.paid).toHaveLength(1);
    expect(d.paid[0]).toMatchObject({ ionsAwarded: 50, stampAwarded: true });

    // A brush the last visit left is still paid by a late recovery, also while another one runs.
    Object.defineProperties(window.localStorage, {
      length: { get: () => d.stored.size },
      key: { value: (i: number) => [...d.stored.keys()][i] ?? null },
    });
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('left-behind', { brushedSec: 120, fullBrush: true })));
    d.startBrush();
    d.frames(25);
    expect(await recoverPendingBrush(d.saveSys, d.bus)).toMatchObject({ stampAwarded: true });
    expect(d.paid).toHaveLength(2);
  });

  it('main.ts pays it before Home is put up (source text)', () => {
    const main = read('src/main.ts');
    // The watch settlement's start pays the note (after the erase reconciliation), before Home.
    // (W5: through startWatchLink, which calls start() at once, before its first await)
    expect(main).toMatch(/void startWatchLink\(\{\s*settlement: watchSettlement,[\s\S]*?\}\);\n[^\n]*\n\s*switchMode\(currentMode\);/);
    expect(read('src/engine/persistence/watchImport.ts')).toContain('recoverPendingBrush(this.saveSys, this.bus)');
  });
});

describe('Erase Save', () => {
  it('clears the note and the list of paid brushes, at the reset itself', () => {
    const d = device();
    d.stored.set(PENDING_BRUSH_KEY, JSON.stringify(note('erased')));
    d.stored.set(PAID_BRUSH_SESSIONS_KEY, JSON.stringify(['old']));
    d.saveSys.resetToFreshSave();
    expect(d.stored.has(PENDING_BRUSH_KEY)).toBe(false);
    expect(d.stored.has(PAID_BRUSH_SESSIONS_KEY)).toBe(false);
  });
});

describe('the rinse hint on the floss card (the owner’s decision 4)', () => {
  it('while the rinse is off, one line under Skip on "READY TO FLOSS?"', () => {
    const d = device();
    d.startBrush();
    d.frames(121);
    const html = d.html();
    expect(html).toContain(RINSE_HINT);
    expect(html.indexOf(RINSE_HINT)).toBeGreaterThan(html.indexOf('id="btn-pacer-skip-wait"'));
  });

  it('not while the rinse is on, and not on the rinse card', () => {
    const d = device({ rinse: true });
    d.startBrush();
    d.frames(121);
    expect(d.html()).not.toContain(RINSE_HINT);
    d.press('skipStageWait');
    expect(d.html()).not.toContain(RINSE_HINT);
  });

  it('the native card says the same, and every language has it, on the web and in the app (source text)', () => {
    const native = read('native-apple/MouthLifeApp/UI/BrushAlongView.swift');
    expect(native).toContain(`L10n.t("${RINSE_HINT}")`);
    const nativeCatalogs = read('native-apple/Sources/MouthLifeCore/Config/L10nCatalogs.swift');
    for (const lang of ['de', 'es', 'fr', 'ja', 'ko', 'pt', 'zh', 'zh-Hant', 'zh-HK']) {
      const catalog = JSON.parse(read(`src/i18n/locales/${lang}.json`)) as Record<string, string>;
      expect(catalog[RINSE_HINT], lang).toBeTruthy();
      // the app's catalog carries the same translation
      expect(nativeCatalogs, lang).toContain(JSON.stringify(catalog[RINSE_HINT]).slice(1, -1));
    }
  });
});

describe('a brush paused and ended much later ended at the pause (review, 29 November)', () => {
  it('the note and the reward are dated at the pause, not when the page was hidden or Home was tapped', () => {
    const start = new Date(2026, 10, 20, 23, 57, 0);
    const d = device({ start });
    d.startBrush();
    d.frames(118.5);
    d.press('togglePause');
    const pausedAt = Date.now();
    vi.setSystemTime(new Date(2026, 10, 21, 7, 0, 0));
    d.screen().checkpointNow(); // the page hidden or closed, hours later
    expect(d.note()!.brushingEndedAtMs).toBe(pausedAt);
    expect(d.note()!.stageEndedAtMs).toBe(pausedAt);
    d.press('exitToHub');
    const days = d.saveSys.getSave().dailySlotsByDate;
    expect(days['2026-11-20']?.fullRewards).toBe(1);
    expect(days['2026-11-21']?.fullRewards ?? 0).toBe(0);
    // the reminders' list of full-brush times has it, at the pause too
    expect(readFullBrushTimes()).toEqual([wallClockMs(pausedAt)]);
  });

  it('floss paused and left much later ended at the pause; the reminders keep when the brushing ended', () => {
    const start = new Date(2026, 10, 21, 0, 18, 0);
    const d = device({ start, rinse: true });
    d.startBrush();
    d.frames(121);
    const brushedAt = d.note()!.brushingEndedAtMs;
    d.press('startFloss');
    d.frames(10);
    d.press('togglePause');
    const pausedAt = Date.now();
    vi.setSystemTime(new Date(2026, 10, 21, 7, 0, 0));
    // Skip from the pause: the floss ended then, and the rinse card waits from this tap
    d.press('skipFloss');
    expect(d.note()!.stageEndedAtMs).toBe(pausedAt);
    expect(d.paid).toEqual([]);
    d.press('exitToHub');
    expect(d.paid).toHaveLength(1);
    expect(readFullBrushTimes()).toEqual([wallClockMs(brushedAt)]);
  });

  it('a brush paid days late counts as now, and as a night brush it cancels no reminder', () => {
    const d = device({ start: new Date(2026, 10, 23, 10, 0, 0) });
    const old = new Date(2026, 10, 19, 20, 0, 0).getTime();
    settleBrush(d.saveSys, d.bus, {
      sessionId: 'b-very-late', withFlossBonus: false, withMouthwashBonus: false, fullBrush: true, rinseStepOff: true,
      stageEndedAtMs: old,
    });
    expect(d.saveSys.getSave().dailySlotsByDate['2026-11-23']?.fullRewards).toBe(1);
    expect(readFullBrushTimes()).toEqual([wallClockMs(new Date(2026, 10, 23).getTime())]);
  });

  it('a good try paused past the floss offer’s time gets no "Start Flossing"; a short pause keeps it', () => {
    const d = device();
    d.startBrush();
    d.frames(25);
    d.press('togglePause');
    vi.setSystemTime(Date.now() + 15 * 60_000);
    d.press('exitToHub');
    expect(d.hubNote()).toContain('Good try!');
    expect(d.invitesFloss()).toBe(false);

    d.startBrush();
    d.frames(25);
    d.press('togglePause');
    const pausedAt = Date.now();
    vi.setSystemTime(pausedAt + 60_000);
    d.press('exitToHub');
    expect(d.invitesFloss()).toBe(true);
    // Home's card counts the offer from the pause, not from this tap
    expect(d.brushEndedAt()).toBe(pausedAt);
  });
});

describe('Sprint 14: a brush started before another tab erased cannot write into the fresh save', () => {
  it.each([false, true])('abandons a mid-brush checkpoint/exit after erase (fromErased=%s)', (fromErased) => {
    const d = device({ start: new Date(2026, 10, 20, 20, 0, 0), rinse: true });
    const store = window.localStorage;
    const other = new SaveSystem(new EventBus(), store);
    if (fromErased) {
      other.load(Date.now() - 10_000);
      other.eraseSaveAndKeptCopies(Date.now() - 5_000);
      d.saveSys.refreshFromStorage(Date.now() - 4_000);
    } else {
      other.load(Date.now() - 10_000);
    }
    d.startBrush();
    d.frames(25);
    expect(d.note()).not.toBeNull();

    const fresh = other.eraseSaveAndKeptCopies(Date.now());
    const freshNote = JSON.stringify({
      sessionId: 'new-tab-brush',
      brushedSec: 22,
      brushingEndedAtMs: Date.now(),
      stageEndedAtMs: Date.now(),
      fullBrush: false,
      flossDone: false,
      rinseStepOff: false,
      eraseId: fresh.localEraseId,
    });
    store.setItem(PENDING_BRUSH_KEY, freshNote);

    // Without even delivering a storage event, checkpointNow and exitToHub must detect the erase,
    // leave the newer pending note untouched byte for byte, pay nothing, and return Home cleanly.
    d.screen().checkpointNow();
    expect(store.getItem(PENDING_BRUSH_KEY)).toBe(freshNote);
    d.press('exitToHub');
    expect(store.getItem(PENDING_BRUSH_KEY)).toBe(freshNote);
    expect(d.paid).toEqual([]);
    expect(d.hubNote()).toBeUndefined();
    expect(new SaveSystem(new EventBus(), store).load().localEraseId).toBe(fresh.localEraseId);
    expect(new SaveSystem(new EventBus(), store).load().fluorideIons).toBe(0);
    expect(new SaveSystem(new EventBus(), store).load().totalBrushStamps).toBe(0);
    expect(store.getItem(PAID_BRUSH_SESSIONS_KEY)).toBeNull();
    expect(store.getItem(FULL_BRUSH_TIMES_KEY)).toBeNull();
  });

  it('abandons a waiting Floss/Rinse Start card when erased in another tab', () => {
    const d = device({ start: new Date(2026, 10, 20, 20, 0, 0), rinse: true });
    const other = new SaveSystem(new EventBus(), window.localStorage);
    other.load(Date.now() - 10_000);
    d.startBrush();
    d.frames(121);
    expect(d.screen().getAwaitingStage()).toBe('flossBonus');

    const fresh = other.eraseSaveAndKeptCopies(Date.now());
    d.press('skipStageWait');
    expect(d.paid).toEqual([]);
    expect(d.hubNote()).toBeUndefined();
    const after = new SaveSystem(new EventBus(), window.localStorage).load();
    expect(after.localEraseId).toBe(fresh.localEraseId);
    expect(after.fluorideIons).toBe(0);
    expect(after.totalBrushStamps).toBe(0);
    expect(window.localStorage.getItem(PENDING_BRUSH_KEY)).toBeNull();
  });

  it('keeps the pending note on same-save write failure so a retry still pays once', async () => {
    const d = device({ start: new Date(2026, 10, 20, 20, 0, 0), rinse: false });
    d.startBrush();
    d.frames(25);
    const spy = rejectStorageWrites(SAVE_STORAGE_KEY);
    d.press('exitToHub');
    expect(d.paid).toEqual([]);
    expect(d.note()).not.toBeNull();
    spy.mockRestore();

    const recovered = await recoverPendingBrush(d.saveSys, d.bus, Date.now() + 1000);
    expect(recovered?.ionsAwarded).toBeGreaterThan(0);
    expect(d.saveSys.getSave().fluorideIons).toBe(recovered!.ionsAwarded);
    expect(d.note()).toBeNull();
  });

  it('preserves both an unrelated same-identity Profile edit and the brush reward', () => {
    const d = device({ start: new Date(2026, 10, 20, 20, 0, 0), rinse: false });
    const other = new SaveSystem(new EventBus(), window.localStorage);
    other.load(Date.now() - 1000);
    d.startBrush();
    d.frames(25);

    other.getSave().playerProfile.displayName = 'SamePlayer';
    other.save(other.getSave(), Date.now());
    d.saveSys.refreshFromStorage(Date.now());

    d.press('exitToHub');
    expect(d.paid).toHaveLength(1);
    const after = new SaveSystem(new EventBus(), window.localStorage).load();
    expect(after.playerProfile.displayName).toBe('SamePlayer');
    expect(after.fluorideIons).toBeGreaterThan(0);
  });

  it('abandons immediately on save:updated after erase and clears only its own matching note', () => {
    const d = device({ start: new Date(2026, 10, 20, 20, 0, 0), rinse: true });
    const store = window.localStorage;
    const other = new SaveSystem(new EventBus(), store);
    other.load(Date.now() - 10_000);
    d.startBrush();
    d.frames(25);
    const ownSessionId = d.note()!.sessionId;

    other.eraseSaveAndKeptCopies(Date.now());
    // Seed a note matching THIS brush's sessionId after erase so clearing proves
    // abandonErasedBrush itself ran clearPendingBrush(this.sessionId).
    store.setItem(
      PENDING_BRUSH_KEY,
      JSON.stringify(note(ownSessionId))
    );
    d.saveSys.refreshFromStorage(Date.now());
    expect(store.getItem(PENDING_BRUSH_KEY)).toBeNull();
    expect(d.paid).toEqual([]);
    expect(d.hubNote()).toBeUndefined();
  });
});
