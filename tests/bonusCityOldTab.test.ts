import { describe, expect, it } from 'vitest';
import { BONUS_CITIES } from '../src/config/hostsAndHistory';
import { EventBus } from '../src/engine/EventBus';
import {
  SAVE_BONUS_COPY_KEY,
  SAVE_GENERATION_KEY,
  SAVE_STORAGE_KEY,
  SaveSystem,
  type StorageLike,
  createDefaultWorldRecord,
} from '../src/engine/persistence/SaveSystem';
import { loadQuestSave } from '../src/quest/save';

// A page of the published five-city build can stay open beside this one, or open offline from an
// older cache. It reads the save without the bonus cities and writes it back that way.

const T0 = 1_790_000_000_000;
const BONUS_WORLDS = BONUS_CITIES.map((c) => c.worldId);
const BONUS_NOTES = BONUS_CITIES.map((c) => c.historyNoteId);

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

function open(storage: StorageLike, at = T0): SaveSystem {
  const sys = new SaveSystem(new EventBus(), storage);
  sys.load(at);
  return sys;
}

function earn(sys: SaveSystem, count: number, at = T0 + 1): void {
  const save = sys.getSave();
  for (const city of BONUS_CITIES.slice(0, count)) {
    save.worlds[city.worldId] = { ...createDefaultWorldRecord(true), completed: true, timesCleared: 2, bestScore: 900, bestGrade: 'A' };
    save.unlockedHistoryNotes.push(city.historyNoteId);
    save.totalBrushStamps += 1;
  }
  sys.save(save, at);
}

/** One write by the five-city build: what it does not know is gone, and its own change is in. */
function oldBuildWrites(storage: StorageLike, change: (save: Record<string, any>) => void = () => {}, key = SAVE_STORAGE_KEY): void {
  const save = JSON.parse(storage.getItem(key)!);
  for (const id of BONUS_WORLDS) delete save.worlds[id];
  save.unlockedHistoryNotes = save.unlockedHistoryNotes.filter((id: string) => !BONUS_NOTES.includes(id));
  save.saveRevision += 1;
  save.lastSavedEpochMs += 1000;
  change(save);
  storage.setItem(key, JSON.stringify(save));
}

const cleared = (sys: SaveSystem): string[] => BONUS_WORLDS.filter((id) => sys.getSave().worlds[id]?.completed);

describe('bonus cities and a page still running the five-city build', () => {
  it('come back on the next start after the old page wrote last, with what the old page earned', () => {
    const storage = memory();
    const first = open(storage);
    earn(first, 3);
    const stamps = first.getSave().totalBrushStamps;
    oldBuildWrites(storage, (s) => void (s.fluorideIons += 15));

    const next = open(storage, T0 + 5000);
    expect(cleared(next)).toEqual(BONUS_WORLDS);
    expect(next.getSave().worlds.world_6).toMatchObject({ timesCleared: 2, bestScore: 900, bestGrade: 'A' });
    for (const id of BONUS_NOTES) expect(next.getSave().unlockedHistoryNotes.filter((n) => n === id)).toHaveLength(1);
    expect(next.getSave().fluorideIons).toBe(15);
    expect(next.getSave().totalBrushStamps).toBe(stamps);
    // The next write puts them back in the save itself.
    next.save(next.getSave(), T0 + 6000);
    expect(Object.keys(JSON.parse(storage.getItem(SAVE_STORAGE_KEY)!).worlds)).toEqual(expect.arrayContaining(BONUS_WORLDS));
  });

  it('survive several old writes and starts in a row', () => {
    const storage = memory();
    earn(open(storage), 1);
    for (let i = 1; i <= 3; i++) {
      oldBuildWrites(storage);
      oldBuildWrites(storage);
      const sys = open(storage, T0 + i * 10_000);
      expect(cleared(sys)).toEqual(['world_6']);
      if (i === 2) sys.save(sys.getSave(), T0 + i * 10_000 + 1);
    }
  });

  it('reach a second current page that never held them', () => {
    const storage = memory();
    const second = open(storage);
    earn(open(storage), 2);
    oldBuildWrites(storage);
    expect(second.refreshFromStorage(T0 + 5000)).toBe(true);
    expect(cleared(second)).toEqual(BONUS_WORLDS.slice(0, 2));
  });

  it('stay erased after Erase Save here, even when an old page writes afterwards', () => {
    const storage = memory();
    const sys = open(storage);
    earn(sys, 3);
    expect(storage.data.has(SAVE_BONUS_COPY_KEY)).toBe(true);
    sys.eraseSaveAndKeptCopies(T0 + 2000);
    expect(sys.freshSaveStored()).toBe(true);
    expect(storage.data.has(SAVE_BONUS_COPY_KEY)).toBe(false);
    oldBuildWrites(storage);
    expect(cleared(open(storage, T0 + 5000))).toEqual([]);
  });

  it('does not certify an erase that could not remove their copy', () => {
    const storage = memory();
    const sys = open(storage);
    earn(sys, 1);
    const remove = storage.removeItem!;
    storage.removeItem = (k) => { if (k !== SAVE_BONUS_COPY_KEY) remove(k); };
    sys.eraseSaveAndKeptCopies(T0 + 2000);
    expect(sys.freshSaveStored()).toBe(false);
    // What is left belongs to the erased save, so nothing brings it back.
    expect(cleared(open(storage, T0 + 5000))).toEqual([]);
  });

  it.each([
    ['its erase id and marker', true, true],
    ['only its marker (a build from before erase ids)', false, true],
    ['only its erase id (the marker was not kept)', true, false],
  ])('stay erased when the old page did the erase: %s', (_name, id, marker) => {
    const storage = memory();
    earn(open(storage), 3);
    oldBuildWrites(storage, (s) => {
      s.worlds = {};
      s.totalBrushStamps = 0;
      if (id) s.localEraseId = '0b6f7a3e-1d53-4c0e-9f4d-0a1b2c3d4e5f';
    });
    if (marker) storage.setItem(SAVE_GENERATION_KEY, 'erased-by-the-old-page');
    const sys = open(storage, T0 + 5000);
    expect(cleared(sys)).toEqual([]);
    sys.save(sys.getSave(), T0 + 6000);
    expect(storage.data.has(SAVE_BONUS_COPY_KEY)).toBe(false);
  });

  it('ignores a damaged copy and unknown names in it', () => {
    const storage = memory();
    earn(open(storage), 1);
    const good = JSON.parse(storage.getItem(SAVE_BONUS_COPY_KEY)!);
    oldBuildWrites(storage);
    for (const bad of ['{"v":1,', 'null', '[]', '7', JSON.stringify({ ...good, worlds: null, notes: 4 })]) {
      storage.setItem(SAVE_BONUS_COPY_KEY, bad);
      expect(cleared(open(storage, T0 + 5000))).toEqual([]);
    }
    storage.setItem(SAVE_BONUS_COPY_KEY, JSON.stringify({
      ...good,
      worlds: { ...good.worlds, world_1: { completed: true }, world_99: { completed: true } },
      notes: ['1498_beijing_1683_delft', 'made_up'],
    }));
    const sys = open(storage, T0 + 5000);
    expect(cleared(sys)).toEqual(['world_6']);
    expect(sys.getSave().worlds.world_1.completed).toBe(false);
    expect(sys.getSave().worlds).not.toHaveProperty('world_99');
    expect(sys.getSave().unlockedHistoryNotes).toEqual(['cosmic_hydroxyapatite']);
  });

  it('writes no copy, and nothing new into the save, before a bonus city is cleared', () => {
    const storage = memory();
    const sys = open(storage);
    sys.save(sys.getSave(), T0 + 1);
    expect([...storage.data.keys()]).toEqual([SAVE_STORAGE_KEY]);
    earn(sys, 1);
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toContain('"generation"');
    expect(sys.exportSyncCode().startsWith('ML2:')).toBe(true);
  });

  it('works on the Quest page, under its own keys, and its Erase Save clears the copy', () => {
    const storage = memory();
    const sys = loadQuestSave(new EventBus(), storage, T0);
    earn(sys, 2);
    const key = [...storage.data.keys()].find((k) => k.endsWith(SAVE_BONUS_COPY_KEY))!;
    expect(key).not.toBe(SAVE_BONUS_COPY_KEY);
    oldBuildWrites(storage, undefined, [...storage.data.keys()].find((k) => k.endsWith(SAVE_STORAGE_KEY))!);
    const next = loadQuestSave(new EventBus(), storage, T0 + 5000);
    expect(cleared(next)).toEqual(BONUS_WORLDS.slice(0, 2));
    expect(next.eraseScopedSave(T0 + 6000)).toBe(true);
    expect(storage.data.has(key)).toBe(false);
  });
});
