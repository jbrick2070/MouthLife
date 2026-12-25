import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import {
  ActiveStageGuard,
  completeGuardedStageMission,
  finishGuardedStageMission,
  type GuardedMissionOutcome,
} from '../src/engine/persistence/activeStageGuard';
import { clearBrushNotes, settleBrush } from '../src/engine/persistence/pendingBrush';
import {
  SAVE_GENERATION_KEY,
  SAVE_STORAGE_KEY,
  SAVE_UNREADABLE_COPY_KEY,
  SaveSystem,
  createDefaultSave,
  encodeSaveToSyncCode,
  readKeptCopy,
} from '../src/engine/persistence/SaveSystem';
import { ROOT_ERASE_ID, eraseIdOf } from '../src/engine/persistence/watchLocal';
import type { MouthLifeSaveV2, ScoreBreakdown } from '../src/engine/types';

// The browser's stored save can be cleared or damaged while the game is open. What the player does
// next must still be saved, on top of the progress this tab holds, and paid once. An erase in
// another tab must still stop it.

const T0 = new Date(2026, 10, 20, 12).getTime();
/** When the player acts: an hour of idle ions (18) is waiting by then. */
const LATER = T0 + 3_660_000;
const DAMAGED = '{"schemaVersion":2,"totalBrushStamps":7,"fluori';
const NEWER = JSON.stringify({ schemaVersion: 3, totalBrushStamps: 73 });
const NOT_SAVED = 'Could not save the imported progress on this device.';

const WIN: ScoreBreakdown = {
  restorationPts: 4000, techniquePts: 2000, ecologyPts: 1500, parTimePts: 1000,
  totalScore: 8500, grade: 'A', cleanlinessPct: 92, sitesRestored: 10, sitesTotal: 10,
  elapsedSec: 140, ionsEarned: 60,
};

const pageStorage = () => {
  const data = new Map<string, string>();
  return {
    data,
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string): string | null => data.get(k) ?? null,
    setItem: (k: string, v: string): void => void data.set(k, v),
    removeItem: (k: string): void => void data.delete(k),
    clear: (): void => data.clear(),
  };
};

let storage: ReturnType<typeof pageStorage>;

beforeEach(() => {
  storage = pageStorage();
  vi.stubGlobal('window', { localStorage: storage });
  clearBrushNotes(); // the brushes paid on this page, from the test before
});
afterEach(() => vi.unstubAllGlobals());

const openTab = (now = T0): SaveSystem => {
  const saves = new SaveSystem(new EventBus(), storage);
  saves.load(now);
  return saves;
};
const stored = (): MouthLifeSaveV2 => JSON.parse(storage.getItem(SAVE_STORAGE_KEY) ?? 'null');
const marker = (): string | null => storage.data.get(SAVE_GENERATION_KEY) ?? null;

/** One brush, 500 ions and a name, in the store and in the tab. */
function play(saves: SaveSystem, now: number): void {
  const save = saves.getSave();
  Object.assign(save, { totalBrushStamps: 1, fluorideIons: 500 });
  save.playerProfile.displayName = 'Maple';
  saves.save(save, now);
}

/** An open tab with progress; `erased`: the player really erased an earlier save first. */
function playedTab(erased: boolean) {
  const saves = openTab();
  play(saves, T0 + 1);
  const beforeErase = storage.getItem(SAVE_STORAGE_KEY)!;
  if (erased) {
    saves.eraseSaveAndKeptCopies(T0 + 2);
    expect(saves.freshSaveStored()).toBe(true);
    expect(marker()).toBeTruthy();
    play(saves, T0 + 3);
  }
  return { ...diving(saves), beforeErase };
}

/** A dive under way in `saves`. */
function diving(saves: SaveSystem) {
  const guard = new ActiveStageGuard();
  return { saves, guard, token: guard.begin(saves, T0 + 4), eraseId: eraseIdOf(saves.getSave()), marker: marker() };
}
type Played = ReturnType<typeof diving>;

interface Action {
  /** Does it; true when the game was told it worked. */
  run(p: Played, now: number): boolean;
  /** What the save holds once it worked, beside the first brush and the name. */
  result: Record<string, unknown>;
}

const IMPORTED = encodeSaveToSyncCode({
  ...createDefaultSave(T0 - 60_000),
  playerProfile: { displayName: 'Maple', skinToneIndex: 3, homeCityId: 'toronto' },
  worlds: {
    ...createDefaultSave(T0).worlds,
    world_2: { ...createDefaultSave(T0).worlds.world_2, unlocked: true, completed: true, timesCleared: 1, bestScore: 6100, bestGrade: 'B' },
  },
});

const wonCity = ({ guard, token, saves }: Played, now: number) => ({
  guard, token, saveSys: saves, mode: 'ARCADE' as const, worldId: 'world_1', won: true, breakdown: WIN,
  historyNoteIds: [], overdriveActive: false, nowMs: now,
});
const finishCity = (p: Played, now: number) => completeGuardedStageMission(wonCity(p, now), ['world_1']);

const ACTIONS: Record<string, Action> = {
  save: {
    run: ({ saves }, now) => {
      let told = false;
      saves.getSave().playerProfile.homeCityId = 'tokyo';
      const bus = (saves as unknown as { bus: EventBus }).bus;
      const off = bus.on('save:updated', () => { told = true; });
      saves.save(saves.getSave(), now);
      off();
      return told;
    },
    result: { fluorideIons: 500, playerProfile: { homeCityId: 'tokyo' } },
  },
  purchase: {
    run: ({ saves, eraseId }, now) => saves.purchaseUpgradeWithIons('angled_bass_array', now, eraseId),
    result: { fluorideIons: 400 },
  },
  'brush reward': {
    run: ({ saves, eraseId }, now) => settleBrush(saves, new EventBus(), {
      sessionId: 'brush-1', withFlossBonus: true, withMouthwashBonus: false, fullBrush: true,
      rinseStepOff: false, stageEndedAtMs: now, eraseId,
    }, now) !== null,
    result: { fluorideIons: 575, totalBrushStamps: 2, localPaidBrushIds: ['brush-1'] },
  },
  'idle claim': {
    run: ({ saves, eraseId }, now) => saves.claimIdleIons(now, eraseId) > 0,
    result: { fluorideIons: 518 },
  },
  mission: {
    run: (p, now) => finishCity(p, now) !== null,
    result: { fluorideIons: 560, totalBrushStamps: 2, worlds: { world_1: { completed: true, timesCleared: 1 } } },
  },
  import: {
    run: ({ saves }, now) => {
      try {
        saves.importSyncCode(IMPORTED, now);
        return true;
      } catch (error) {
        expect((error as Error).message).toBe(NOT_SAVED);
        return false;
      }
    },
    result: { fluorideIons: 500, worlds: { world_2: { completed: true, bestScore: 6100 } } },
  },
  'device fields': {
    run: ({ saves, eraseId }, now) => saves.adoptJournalErase({ eraseId, cutoffMs: now }, now),
    result: { fluorideIons: 500, localWatchEraseCutoffMs: LATER },
  },
};
const ACTION_NAMES = Object.keys(ACTIONS);
/** Paid from outside the save (a finished brush, a won city): a repeat must pay nothing. */
const ONCE = ['brush reward', 'mission', 'purchase', 'idle claim'];

/** The action worked, over the progress the tab held, once, and the tab goes on saving. */
function expectSaved(name: string, p: Played, now = LATER): void {
  const { run, result } = ACTIONS[name];
  expect(run(p, now)).toBe(true);
  expect(stored()).toMatchObject({ totalBrushStamps: 1, playerProfile: { displayName: 'Maple' }, ...result });
  expect(eraseIdOf(stored())).toBe(p.eraseId);
  if (ONCE.includes(name)) {
    const paid = storage.getItem(SAVE_STORAGE_KEY);
    expect(run(p, now)).toBe(false);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(paid);
  }
  expect(marker()).toBe(p.marker);
  // Not only the first write: the tab, a reload and a tab opened later all go on from here.
  const ions = stored().fluorideIons;
  expect(p.saves.purchaseUpgradeWithIons('ptfe_ribbon_filament', now + 1, p.eraseId)).toBe(true);
  expect(stored().fluorideIons).toBeLessThan(ions);
  const reopened = openTab(now + 2);
  expect(reopened.getLoadOutcome()).toBe('loaded');
  expect(reopened.getSave()).toMatchObject({ fluorideIons: stored().fluorideIons, totalBrushStamps: stored().totalBrushStamps });
  reopened.getSave().playerProfile.homeCityId = 'accra';
  reopened.save(reopened.getSave(), now + 3);
  expect(stored().playerProfile.homeCityId).toBe('accra');
}

/** The action was refused and the store was left exactly as it was. */
function expectRefused(name: string, p: Played, now = LATER): void {
  const before = new Map(storage.data);
  ACTIONS[name].run(p, now);
  expect(storage.data).toEqual(before);
}

describe('the stored save is lost while the game is open', () => {
  it.each(ACTION_NAMES)('cleared store, never erased: %s is saved', (name) => {
    const p = playedTab(false);
    storage.clear();
    expectSaved(name, p);
  });

  it.each([false, true].flatMap((erased) => ACTION_NAMES.map((name) => [name, erased] as const)))(
    'damaged bytes: %s is saved and the damaged bytes are kept (erased before: %s)',
    (name, erased) => {
      const p = playedTab(erased);
      storage.setItem(SAVE_STORAGE_KEY, DAMAGED);
      expectSaved(name, p);
      expect(readKeptCopy(storage.getItem(SAVE_UNREADABLE_COPY_KEY))?.raw).toBe(DAMAGED);
    }
  );

  it.each(ACTION_NAMES)('bytes an old tab wrote back after the erase: %s replaces them', (name) => {
    const p = playedTab(true);
    storage.setItem(SAVE_STORAGE_KEY, p.beforeErase);
    expectSaved(name, p);
  });
});

describe('the whole store is cleared after a real erase', () => {
  it.each(ACTION_NAMES)('%s is saved, and this tab’s erase marker is back', (name) => {
    const p = playedTab(true);
    storage.clear();
    expectSaved(name, p);
  });

  it('a second open tab of the same save goes on too', () => {
    const p = playedTab(true);
    const second = { ...p, saves: openTab(T0 + 5) };
    storage.clear();
    expect(ACTIONS.mission.run(p, LATER)).toBe(true);
    expect(ACTIONS['brush reward'].run(second, LATER + 1)).toBe(true);
    expect(stored()).toMatchObject({ fluorideIons: 635, totalBrushStamps: 3, worlds: { world_1: { timesCleared: 1 } } });
  });

  it('a watch brush is paid once', () => {
    const p = playedTab(true);
    storage.clear();
    const settle = () => p.saves.settleWatchBrush({
      record: {
        version: 1, sessionId: 'watch-1', brushedSec: 120, floss: 'timed', rinse: 'skipped', rinseOffered: true,
        completedAtMs: LATER, brushingEndedAtMs: LATER - 60_000,
      },
      snapshotEraseId: p.eraseId, journalCutoffMs: 0, journalIds: new Set(['watch-1']), rinseAllowed: true,
    }, LATER);
    expect(settle()).toMatchObject({ ok: true, kind: 'paid' });
    const paid = stored();
    expect(paid.totalBrushStamps).toBe(2);
    expect(settle()).toMatchObject({ ok: true, kind: 'stored' });
    expect(stored()).toEqual(paid);
    expect(marker()).toBe(p.marker);
  });

  it.each(['purchase', 'brush reward', 'idle claim'])('%s queued before the erase is never paid into the save after it', (name) => {
    const p = playedTab(true);
    storage.clear();
    expect(ACTIONS[name].run({ ...p, eraseId: ROOT_ERASE_ID }, LATER)).toBe(false);
    expect(stored()).toBeNull();
    expect(p.saves.getSave().fluorideIons).toBe(500);
  });

  it.each(ACTION_NAMES)('an erase in another tab that has set its marker by then stops %s', (name) => {
    const p = playedTab(true);
    storage.clear();
    storage.setItem(SAVE_GENERATION_KEY, 'another-tab-is-erasing');
    expectRefused(name, p);
  });

  it('a marker the browser drops does not lock the tab out, and a later erase still stops it', () => {
    const p = playedTab(true);
    storage.clear();
    const write = storage.setItem;
    storage.setItem = (k, v) => { if (k !== SAVE_GENERATION_KEY) write(k, v); };
    expect(ACTIONS.purchase.run(p, LATER)).toBe(true);
    storage.setItem = write;
    expect(ACTIONS['brush reward'].run(p, LATER + 1)).toBe(true);
    expect(stored()).toMatchObject({ fluorideIons: 475, totalBrushStamps: 2, localEraseId: p.eraseId });
    const other = openTab(LATER + 2);
    other.eraseSaveAndKeptCopies(LATER + 3);
    expectRefused('idle claim', p, LATER + 4);
  });

  it('while every write fails, a won city counts in memory and a purchase does not; both save later', () => {
    const p = playedTab(true);
    storage.clear();
    const write = storage.setItem;
    storage.setItem = () => { throw new Error('quota'); };
    expect(ACTIONS.purchase.run(p, LATER)).toBe(false);
    expect(ACTIONS.mission.run(p, LATER)).toBe(true);
    expect(storage.data.size).toBe(0);
    storage.setItem = write;
    expect(p.saves.purchaseUpgradeWithIons('ptfe_ribbon_filament', LATER + 1, p.eraseId)).toBe(true);
    expect(stored()).toMatchObject({ fluorideIons: 160, localEraseId: p.eraseId, worlds: { world_1: { timesCleared: 1 } } });
  });
});

describe('only the erase marker is gone', () => {
  // The save may be another tab's first one in a cleared store, so this tab writes nothing until the
  // page is loaded again. Only an import, the player's own choice, goes over the save this tab knows.
  it.each(ACTION_NAMES.filter((name) => name !== 'import'))('%s is refused and the stored save stays', (name) => {
    const p = playedTab(true);
    storage.removeItem(SAVE_GENERATION_KEY);
    expectRefused(name, p);
    const reloaded = { ...p, saves: openTab(T0 + 5) };
    if (name !== 'mission') expect(ACTIONS[name].run(reloaded, LATER)).toBe(true);
  });

  it('an import is saved', () => {
    const p = playedTab(true);
    storage.removeItem(SAVE_GENERATION_KEY);
    expect(ACTIONS.import.run(p, LATER)).toBe(true);
    expect(stored()).toMatchObject({ totalBrushStamps: 1, ...ACTIONS.import.result });
  });
});

describe('what a write still refuses', () => {
  it.each(ACTION_NAMES.filter((name) => name !== 'import'))('a real erase in another tab stops %s', (name) => {
    const p = playedTab(false);
    const other = openTab(T0 + 5);
    other.eraseSaveAndKeptCopies(T0 + 6);
    expectRefused(name, p);
    expect(eraseIdOf(stored())).toBe(eraseIdOf(other.getSave()));
    expect(stored()).toMatchObject({ totalBrushStamps: 0, fluorideIons: 0 });
  });

  it('an import after a real erase in another tab goes into the fresh save, without the erased progress', () => {
    const p = playedTab(false);
    const other = openTab(T0 + 5);
    other.eraseSaveAndKeptCopies(T0 + 6);
    expect(ACTIONS.import.run(p, T0 + 7)).toBe(true);
    expect(eraseIdOf(stored())).toBe(eraseIdOf(other.getSave()));
    expect(stored()).toMatchObject({ totalBrushStamps: 0, fluorideIons: 0, worlds: { world_2: { completed: true } } });
  });

  it.each(ACTION_NAMES)('an erase that has only set its marker so far stops %s', (name) => {
    const p = playedTab(true);
    storage.setItem(SAVE_GENERATION_KEY, 'another-tab-is-erasing');
    expectRefused(name, p);
  });

  it.each(ACTION_NAMES.flatMap((name) => [SAVE_STORAGE_KEY, SAVE_GENERATION_KEY].map((key) => [name, key] as const)))(
    'a last look at the store that is blocked stops %s (%s)',
    (name, key) => {
      const p = playedTab(true);
      const read = storage.getItem;
      // The marker is read once per write and the save twice: the snapshot, then the last look. The
      // brush and the mission also look at the save before they ask for the write.
      let left = key === SAVE_GENERATION_KEY ? 1 : name === 'brush reward' || name === 'mission' ? 3 : 2;
      const before = storage.getItem(SAVE_STORAGE_KEY);
      storage.getItem = (k) => {
        if (k === key && --left === 0) throw new Error('blocked');
        return read(k);
      };
      expect(ACTIONS[name].run(p, LATER)).toBe(false);
      expect(left).toBeLessThanOrEqual(0);
      storage.getItem = read;
      expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(before);
    }
  );

  it.each(['purchase', 'brush reward', 'idle claim', 'device fields'])('a newer version’s save stops %s and stays as it is', (name) => {
    const p = playedTab(false);
    storage.setItem(SAVE_STORAGE_KEY, NEWER);
    expect(ACTIONS[name].run(p, LATER)).toBe(false);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(NEWER);
    expect(p.saves.isPersistenceSuspended()).toBe(true);
  });

  it('adopting the journal’s erase id never overwrites the id of an erase in another tab', () => {
    const a = openTab();
    const eraseId = a.watchEraseState(T0 + 1).eraseId;
    const other = openTab(T0 + 2);
    other.eraseSaveAndKeptCopies(T0 + 3);
    const fresh = storage.getItem(SAVE_STORAGE_KEY);
    expect(a.adoptJournalErase({ eraseId, cutoffMs: 0 }, T0 + 4)).toBe(false);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(fresh);
  });
});

describe('an import while a newer version’s save is stored', () => {
  function suspended(): SaveSystem {
    storage.setItem(SAVE_STORAGE_KEY, NEWER);
    const saves = openTab();
    expect(saves.isPersistenceSuspended()).toBe(true);
    return saves;
  }

  it('never writes over a save another tab stored since, which this tab has not merged', () => {
    const saves = suspended();
    const other = openTab(T0 + 1);
    other.importSyncCode(encodeSaveToSyncCode({ ...createDefaultSave(T0), fluorideIons: 900 }), T0 + 2);
    const theirs = storage.getItem(SAVE_STORAGE_KEY);
    expect(() => saves.importSyncCode(IMPORTED, T0 + 3)).toThrow(NOT_SAVED);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(theirs);
  });

  it('goes into the store once the newer save itself is gone', () => {
    const saves = suspended();
    storage.clear();
    saves.importSyncCode(IMPORTED, T0 + 3);
    expect(saves.isPersistenceSuspended()).toBe(false);
    expect(stored()).toMatchObject({ worlds: { world_2: { completed: true } } });
  });
});

describe('another tab writes while this one is saving into a cleared store', () => {
  /** Runs `then` straight after the save's next read, once: another tab getting in between. */
  function afterNextRead(then: () => void): void {
    const read = storage.getItem;
    storage.getItem = (key) => {
      const value = read(key);
      if (key === SAVE_STORAGE_KEY) {
        storage.getItem = read;
        then();
      }
      return value;
    };
  }

  it.each(['save', 'import', 'device fields'])('its newer save wins over the old bytes: %s is worked out again', (name) => {
    const p = playedTab(false);
    storage.clear();
    let second!: SaveSystem;
    afterNextRead(() => {
      second = openTab(T0 + 10);
      second.getSave().playerProfile.displayName = 'Second Tab';
      second.getSave().unlockedHistoryNotes.push('1819_1948_new_orleans');
      second.save(second.getSave(), T0 + 11);
    });
    expect(ACTIONS[name].run(p, LATER)).toBe(true);
    expect(second).toBeDefined();
    expect(stored().totalBrushStamps).toBe(1);
    expect(stored().unlockedHistoryNotes).toEqual(second.getSave().unlockedHistoryNotes);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toContain(name === 'import' ? 'world_2' : 'Second Tab');
  });

  it.each(ACTION_NAMES)('a first save made there by a tab that found nothing stays, and %s is refused', (name) => {
    const p = playedTab(true);
    storage.clear();
    let second!: SaveSystem;
    let theirs = '';
    afterNextRead(() => {
      second = openTab(T0 + 10);
      second.getSave().playerProfile.displayName = 'Second Tab';
      second.save(second.getSave(), T0 + 11);
      theirs = storage.getItem(SAVE_STORAGE_KEY)!;
    });
    ACTIONS[name].run(p, LATER);
    expect(theirs).toContain('Second Tab');
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(theirs);
    expect(marker()).toBeNull();
    // and that tab goes on saving
    expect(ACTIONS['brush reward'].run({ ...p, saves: second, eraseId: ROOT_ERASE_ID }, LATER)).toBe(true);
    expect(stored().playerProfile.displayName).toBe('Second Tab');
  });

  it('a tab that opens just as the marker goes back is not locked out', () => {
    const p = playedTab(true);
    storage.clear();
    let second!: SaveSystem;
    const write = storage.setItem;
    storage.setItem = (key, value) => {
      storage.setItem = write;
      second = openTab(T0 + 10); // finds an empty store, before the marker is written
      write(key, value);
    };
    expect(ACTIONS.purchase.run(p, LATER)).toBe(true);
    expect(stored()).toMatchObject({ fluorideIons: 400, totalBrushStamps: 1 });
    second.refreshFromStorage(LATER + 1);
    expect(second.getSave()).toMatchObject({ fluorideIons: 400, totalBrushStamps: 1 });
    expect(ACTIONS['brush reward'].run({ ...p, saves: second }, LATER + 2)).toBe(true);
    expect(stored()).toMatchObject({ fluorideIons: 475, totalBrushStamps: 2 });
  });

  it('a brush and a city paid by two tabs of the lost save are both kept, once each', () => {
    const p = playedTab(false);
    const second = { ...p, saves: openTab(T0 + 5) };
    storage.clear();
    let brushed = false;
    afterNextRead(() => { brushed = ACTIONS['brush reward'].run(second, LATER); });
    expect(ACTIONS.mission.run(p, LATER)).toBe(true);
    expect(brushed).toBe(true);
    expect(stored()).toMatchObject({ fluorideIons: 635, totalBrushStamps: 3, localPaidBrushIds: ['brush-1'], worlds: { world_1: { timesCleared: 1 } } });
    second.saves.refreshFromStorage(LATER + 1);
    expect(second.saves.getSave().fluorideIons).toBe(635);
  });
});

describe('review findings on the shared store', () => {
  it('a new save another tab began in the cleared store does not empty this tab’s wallet', () => {
    const p = playedTab(false);
    storage.clear();
    const second = openTab(T0 + 10);
    second.getSave().playerProfile.skinToneIndex = 4;
    second.save(second.getSave(), T0 + 11);
    expect(ACTIONS.mission.run(p, LATER)).toBe(true);
    expect(stored()).toMatchObject({ fluorideIons: 560, totalBrushStamps: 2, playerProfile: { displayName: 'Maple', skinToneIndex: 4 } });
    // and clearing the store earns nothing: the larger wallet is kept, not both
    second.refreshFromStorage(LATER + 1);
    expect(second.getSave().fluorideIons).toBe(560);
  });

  it('a marker that could not go back never lets this tab write over another tab’s first save', () => {
    const p = playedTab(true);
    storage.clear();
    const write = storage.setItem;
    storage.setItem = () => { throw new Error('quota'); };
    expect(ACTIONS.purchase.run(p, LATER)).toBe(false);
    storage.setItem = write;
    const second = openTab(LATER + 1);
    second.getSave().playerProfile.displayName = 'Second Tab';
    second.save(second.getSave(), LATER + 2);
    const theirs = storage.getItem(SAVE_STORAGE_KEY);
    expect(ACTIONS.purchase.run(p, LATER + 3)).toBe(false);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(theirs);
  });

  it('a won city that was stored but could not be read back is paid once', () => {
    const p = playedTab(false);
    const [write, read] = [storage.setItem, storage.getItem];
    storage.setItem = (key, value) => {
      write(key, value);
      storage.getItem = () => { storage.getItem = read; throw new Error('blocked'); };
    };
    expect(ACTIONS.mission.run(p, LATER)).toBe(true);
    storage.setItem = write;
    expect(p.saves.getSave().fluorideIons).toBe(560);
    p.saves.refreshFromStorage(LATER + 1);
    expect(ACTIONS['brush reward'].run(p, LATER + 2)).toBe(true);
    expect(stored()).toMatchObject({ fluorideIons: 635, worlds: { world_1: { timesCleared: 1 } } });
  });

  it('a watch brush whose save the browser drops is not answered as paid', () => {
    const p = playedTab(false);
    const write = storage.setItem;
    const settle = () => p.saves.settleWatchBrush({
      record: {
        version: 1, sessionId: 'watch-1', brushedSec: 120, floss: 'timed', rinse: 'skipped', rinseOffered: true,
        completedAtMs: LATER, brushingEndedAtMs: LATER - 60_000,
      },
      snapshotEraseId: p.eraseId, journalCutoffMs: 0, journalIds: new Set(['watch-1']), rinseAllowed: true,
    }, LATER);
    p.saves.adoptJournalErase({ eraseId: p.eraseId, cutoffMs: 0 }, LATER - 1);
    storage.setItem = (k, v) => { if (k !== SAVE_STORAGE_KEY) write(k, v); };
    expect(settle()).toEqual({ ok: false, reason: 'write' });
    expect(p.saves.getSave().totalBrushStamps).toBe(1);
    expect(p.saves.adoptJournalErase({ eraseId: p.eraseId, cutoffMs: 5 }, LATER)).toBe(false);
    storage.setItem = write;
    expect(settle()).toMatchObject({ ok: true, kind: 'paid' });
    expect(stored().totalBrushStamps).toBe(2);
  });

  it('a change is stored as the page goes away, without waiting for the browser’s lock', () => {
    const request = vi.fn(() => new Promise(() => {})); // the page is gone before the lock comes
    vi.stubGlobal('window', { localStorage: storage, navigator: { locks: { request } } });
    const saves = openTab();
    saves.getSave().playerProfile.displayName = 'Maple';
    saves.save(saves.getSave(), T0 + 1);
    expect(request).toHaveBeenCalled();
    expect(stored().playerProfile.displayName).not.toBe('Maple');
    saves.flushIfChanged(T0 + 2);
    expect(stored().playerProfile.displayName).toBe('Maple');
  });
});

describe('a won city whose save is refused', () => {
  /** What the page is told: the outcome (its report), null (Home), or nothing. */
  function finish(p: Played, now = LATER): Array<GuardedMissionOutcome | null> {
    const told: Array<GuardedMissionOutcome | null> = [];
    finishGuardedStageMission(wonCity(p, now), ['world_1'], (outcome) => told.push(outcome));
    return told;
  }
  const PAID = { fluorideIons: 560, totalBrushStamps: 2, worlds: { world_1: { completed: true, timesCleared: 1 } } };

  /** The next look at the erase marker, the last thing before a write, is blocked; `then` runs with it. */
  function blockNextMarkerRead(then: () => void = () => {}): void {
    const read = storage.getItem;
    storage.getItem = (key) => {
      if (key !== SAVE_GENERATION_KEY) return read(key);
      storage.getItem = read;
      then();
      throw new Error('blocked');
    };
  }

  it('is paid by the second try, and never again', () => {
    const p = playedTab(true);
    blockNextMarkerRead();
    expect(finish(p)).toMatchObject([{ prevBest: 0, clearedBefore: 0 }]);
    expect(stored()).toMatchObject(PAID);
    expect(finish(p, LATER + 1)).toEqual([null]);
    expect(finishCity(p, LATER + 2)).toBeNull();
    expect(stored()).toMatchObject(PAID);
  });

  it('is paid once when another tab kept saving through the whole first try', () => {
    const p = playedTab(true);
    const other = openTab(T0 + 5);
    const read = storage.getItem;
    let writes = 0;
    let busy = false;
    storage.getItem = (key) => {
      const value = read(key);
      // Seven looks at the save: the guard's, then two in each of the three attempts.
      if (key === SAVE_STORAGE_KEY && !busy && writes < 7) {
        busy = true;
        other.getSave().playerProfile.displayName = `Maple ${++writes}`;
        other.save(other.getSave(), T0 + 10 + writes);
        busy = false;
      }
      return value;
    };
    const record = vi.spyOn(p.saves, 'recordMissionCompletion');
    expect(finish(p)[0]).not.toBeNull();
    expect(record).toHaveBeenCalledTimes(2);
    expect(stored()).toMatchObject({ ...PAID, playerProfile: { displayName: 'Maple 7' } });
  });

  it('still gets its report, in memory only, when the store stays blocked', () => {
    const p = playedTab(true);
    const bytes = storage.getItem(SAVE_STORAGE_KEY);
    const read = storage.getItem;
    blockNextMarkerRead(() => { storage.getItem = () => { throw new Error('blocked'); }; });
    expect(finish(p)[0]).not.toBeNull();
    expect(p.saves.getSave()).toMatchObject(PAID);
    storage.getItem = read;
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(bytes);
  });

  it('pays nothing when another tab erases between the two tries', () => {
    const p = playedTab(true);
    const other = openTab(T0 + 5);
    let fresh = '';
    blockNextMarkerRead(() => {
      other.eraseSaveAndKeptCopies(LATER);
      fresh = storage.getItem(SAVE_STORAGE_KEY)!;
    });
    expect(finish(p)).toEqual([null]);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(fresh);
    expect(p.saves.getSave()).toMatchObject({ fluorideIons: 0, totalBrushStamps: 0 });
  });

  it('is tried twice at most', () => {
    const p = playedTab(true);
    storage.removeItem(SAVE_GENERATION_KEY); // refused every time
    const record = vi.spyOn(p.saves, 'recordMissionCompletion');
    expect(finish(p)).toEqual([null]);
    expect(finish(p, LATER + 1)).toEqual([null]);
    expect(record).toHaveBeenCalledTimes(2);
    // The next dive has two tries of its own.
    p.guard.begin(p.saves, LATER + 2);
    storage.setItem(SAVE_GENERATION_KEY, p.marker!);
    blockNextMarkerRead();
    expect(finish({ ...p, token: p.guard.currentToken() }, LATER + 3)[0]).not.toBeNull();
  });

  describe('with a refused save lock', () => {
    const refuseLocks = () => vi.stubGlobal('window', {
      localStorage: storage,
      navigator: { locks: { request: () => Promise.reject(new Error('refused')) } },
    });

    it('ends in memory where the browser blocks storage and locks alike', async () => {
      const read = storage.getItem;
      storage.getItem = () => { throw new Error('blocked'); };
      refuseLocks();
      const p = diving(openTab());
      const told = finish(p);
      await vi.waitFor(() => expect(told).toHaveLength(1));
      expect(told[0]).not.toBeNull();
      expect(p.saves.getSave().worlds.world_1).toMatchObject({ completed: true, timesCleared: 1 });
      storage.getItem = read;
      expect(stored()).toBeNull();
    });

    it('writes nothing where storage works', async () => {
      const p = playedTab(true);
      const before = new Map(storage.data);
      refuseLocks();
      const told = finish(p);
      await vi.waitFor(() => expect(told).toEqual([null]));
      expect(storage.data).toEqual(before);
    });

    it('says nothing about a dive the player has already left', async () => {
      const p = playedTab(true);
      refuseLocks();
      const told = finish(p);
      p.guard.clear();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(told).toEqual([]);
    });
  });
});
