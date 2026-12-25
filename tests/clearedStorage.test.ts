import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { ActiveStageGuard, completeGuardedStageMission } from '../src/engine/persistence/activeStageGuard';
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
import { eraseIdOf } from '../src/engine/persistence/watchLocal';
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
const marker = (): string | null => storage.getItem(SAVE_GENERATION_KEY);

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
  const guard = new ActiveStageGuard();
  return { saves, beforeErase, guard, token: guard.begin(saves, T0 + 4), eraseId: eraseIdOf(saves.getSave()) };
}
type Played = ReturnType<typeof playedTab>;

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

const finishCity = ({ guard, token, saves }: Played, now: number) =>
  completeGuardedStageMission({
    guard, token, saveSys: saves, mode: 'ARCADE', worldId: 'world_1', won: true, breakdown: WIN,
    historyNoteIds: [], overdriveActive: false, nowMs: now,
  }, ['world_1']);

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
  const markerBefore = marker();
  expect(run(p, now)).toBe(true);
  expect(stored()).toMatchObject({ totalBrushStamps: 1, playerProfile: { displayName: 'Maple' }, ...result });
  expect(eraseIdOf(stored())).toBe(p.eraseId);
  if (ONCE.includes(name)) {
    const paid = storage.getItem(SAVE_STORAGE_KEY);
    expect(run(p, now)).toBe(false);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(paid);
  }
  if (markerBefore !== null) expect(marker()).toBe(markerBefore);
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
