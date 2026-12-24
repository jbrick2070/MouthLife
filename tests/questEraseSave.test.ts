import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { FULL_BRUSH_TIMES_KEY, PAID_BRUSH_SESSIONS_KEY, PENDING_BRUSH_KEY } from '../src/engine/persistence/pendingBrush';
import { SAVE_UNREADABLE_COPY_KEY, SAVE_V1_COPY_KEY, SaveSystem } from '../src/engine/persistence/SaveSystem';
import { eraseQuestSave, QUEST_ERASE_CONFIRM_LABEL, QUEST_ERASE_CONFIRM_MS, QUEST_ERASE_LABEL, QUEST_ERASE_SETTLE_MS, QUEST_ERASED_SUBKEYS, QuestEraseSteps } from '../src/quest/eraseSave';
import { COACH_SUBKEY, loadCoachDone, saveCoachDone } from '../src/quest/coach';
import { ACID_RUSH_SUBKEY, loadRushBests, recordRushBest } from '../src/quest/modes/acidRush';
import { SHELF_SUBKEY, loadShelfTimes, recordShelfTime } from '../src/quest/places/shelf';
import { loadQuestSave, memoryStorage, QUEST_KEY_PREFIX } from '../src/quest/save';

// The Quest's Erase Save (src/quest/eraseSave.ts, docs/quest-plan.md O6).

const T0 = 1_700_000_000_000;

describe('eraseQuestSave', () => {
  it('leaves a brand-new Quest save, with no old progress anywhere under the Quest prefix', () => {
    const base = memoryStorage();
    const saves = loadQuestSave(new EventBus(), base, T0);
    const save = saves.getSave();
    save.fluorideIons = 4321;
    save.totalBrushStamps = 9;
    save.unlockedHistoryNotes.push('1498_beijing_1683_delft');
    saves.save(save, T0 + 1000);
    // Copies a SaveSystem keeps of an unreadable or version-1 save go too.
    base.setItem(QUEST_KEY_PREFIX + SAVE_UNREADABLE_COPY_KEY, '{"fluorideIons":4321');
    base.setItem(QUEST_KEY_PREFIX + SAVE_V1_COPY_KEY, '{"schemaVersion":1,"fluorideCrystals":4321}');

    expect(eraseQuestSave(saves, T0 + 2000)).toBe(true);

    expect(saves.getSave().fluorideIons).toBe(0);
    expect(saves.getSave().unlockedHistoryNotes).not.toContain('1498_beijing_1683_delft');
    for (const k of base.keys()) {
      expect(k.startsWith(QUEST_KEY_PREFIX)).toBe(true);
      expect(base.getItem(k) ?? '').not.toContain('4321');
    }
    // A reload reads the fresh save.
    const again = loadQuestSave(new EventBus(), base, T0 + 3000).getSave();
    expect(again.fluorideIons).toBe(0);
    expect(again.totalBrushStamps).toBe(0);
  });

  it('never touches the web edition’s save on the same origin', () => {
    const base = memoryStorage();
    const web = new SaveSystem(new EventBus(), base);
    web.load(T0);
    const w = web.getSave();
    w.fluorideIons = 777;
    web.save(w, T0 + 100);
    const webText = base.getItem('mouthlife_save_v2');
    const brushKeys = [FULL_BRUSH_TIMES_KEY, PAID_BRUSH_SESSIONS_KEY, PENDING_BRUSH_KEY];
    for (const key of brushKeys) base.setItem(key, key);
    vi.stubGlobal('window', { localStorage: base });
    try {
      const quest = loadQuestSave(new EventBus(), base, T0 + 200);
      expect(eraseQuestSave(quest, T0 + 300)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(base.getItem('mouthlife_save_v2')).toBe(webText);
    for (const key of brushKeys) expect(base.getItem(key)).toBe(key);
  });

  it('keeps the live and stored save when storage refuses the reset, and can retry', () => {
    const base = memoryStorage();
    let writable = true;
    const storage = {
      ...base,
      setItem(key: string, value: string) {
        if (!writable) throw new Error('Storage refused the write');
        base.setItem(key, value);
      },
    };
    const writes = vi.fn();
    const quest = loadQuestSave(new EventBus(), storage, T0, writes);
    const original = quest.getSave();
    original.fluorideIons = 42;
    quest.save(original, T0 + 100);

    writable = false;
    expect(eraseQuestSave(quest, T0 + 200)).toBe(false);
    expect(writes).toHaveBeenLastCalledWith(false);
    expect(quest.getSave()).toBe(original);
    expect(loadQuestSave(new EventBus(), base, T0 + 300).getSave().fluorideIons).toBe(42);

    writable = true;
    expect(eraseQuestSave(quest, T0 + 400)).toBe(true);
    expect(writes).toHaveBeenLastCalledWith(true);
    expect(loadQuestSave(new EventBus(), base, T0 + 500).getSave().fluorideIons).toBe(0);
  });

  it('does not report a durable erase when page storage is absent', () => {
    const writes = vi.fn();
    const quest = loadQuestSave(new EventBus(), null, T0, writes);
    expect(writes).toHaveBeenCalledWith(false);
    expect(eraseQuestSave(quest, T0 + 100)).toBe(false);
  });

  it('removes the Quest first-city coach done flag, shelf times, and Acid Rush bests when storage is passed (H4, I1, I2)', () => {
    const base = memoryStorage();
    const quest = loadQuestSave(new EventBus(), base, T0);
    saveCoachDone(true, base);
    recordShelfTime(base, 'world_1', 99);
    recordRushBest(base, 'world_1', 120, 4500);
    base.setItem(COACH_SUBKEY, 'unrelated-unprefixed');
    base.setItem(SHELF_SUBKEY, 'unrelated-shelf');
    base.setItem(ACID_RUSH_SUBKEY, 'unrelated-rush');
    expect(loadCoachDone(base)).toBe(true);
    expect(loadShelfTimes(base)).toEqual({ world_1: 99 });
    expect(loadRushBests(base)).toEqual({ world_1: { bestTimeSec: 120, bestScore: 4500 } });
    expect(QUEST_ERASED_SUBKEYS).toContain(COACH_SUBKEY);
    expect(QUEST_ERASED_SUBKEYS).toContain(SHELF_SUBKEY);
    expect(QUEST_ERASED_SUBKEYS).toContain(ACID_RUSH_SUBKEY);

    expect(eraseQuestSave(quest, T0 + 100, base)).toBe(true);
    expect(loadCoachDone(base)).toBe(false);
    expect(loadShelfTimes(base)).toEqual({});
    expect(loadRushBests(base)).toEqual({});
    expect(base.getItem(QUEST_KEY_PREFIX + COACH_SUBKEY)).toBeNull();
    expect(base.getItem(QUEST_KEY_PREFIX + SHELF_SUBKEY)).toBeNull();
    expect(base.getItem(QUEST_KEY_PREFIX + ACID_RUSH_SUBKEY)).toBeNull();
    expect(base.getItem(COACH_SUBKEY)).toBe('unrelated-unprefixed');
    expect(base.getItem(SHELF_SUBKEY)).toBe('unrelated-shelf');
    expect(base.getItem(ACID_RUSH_SUBKEY)).toBe('unrelated-rush');
  });

  it('#21: refuses to wipe the live save if removing a Quest subkey fails or is ignored', () => {
    const base = memoryStorage();
    const quest = loadQuestSave(new EventBus(), base, T0);
    const save = quest.getSave();
    save.fluorideIons = 99;
    quest.save(save, T0 + 100);
    recordRushBest(base, 'world_1', 120, 4500);

    const stubborn = {
      getItem: (k: string) => base.getItem(k),
      setItem: (k: string, v: string) => base.setItem(k, v),
      removeItem: () => { /* silently ignored */ },
      keys: () => base.keys(),
    };
    expect(eraseQuestSave(quest, T0 + 200, stubborn)).toBe(false);
    expect(quest.getSave().fluorideIons).toBe(99);
    expect(loadQuestSave(new EventBus(), base, T0 + 300).getSave().fluorideIons).toBe(99);

    const throwing = {
      getItem: (k: string) => base.getItem(k),
      setItem: (k: string, v: string) => base.setItem(k, v),
      removeItem: () => { throw new Error('denied'); },
      keys: () => base.keys(),
    };
    expect(eraseQuestSave(quest, T0 + 400, throwing)).toBe(false);
    expect(quest.getSave().fluorideIons).toBe(99);
  });

  it('is on the Quest page, beside the other settings', () => {
    const html = readFileSync(join(__dirname, '..', 'quest.html'), 'utf8');
    expect(html).toContain('id="quest-erase"');
  });
});

describe('QuestEraseSteps', () => {
  let now = T0;
  beforeEach(() => {
    vi.useFakeTimers();
    now = T0;
  });
  afterEach(() => vi.useRealTimers());

  function steps(pass = true) {
    const erase = vi.fn();
    const asked = vi.fn();
    const s = new QuestEraseSteps(
      {
        askGrownUp: (onPass) => {
          asked();
          if (pass) onPass();
        },
        erase,
        onLabelChanged: () => undefined,
      },
      () => now,
    );
    return { s, erase, asked };
  }

  it('asks the grown-up question first, then erases only on a second, separate tap', () => {
    const { s, erase, asked } = steps();
    expect(s.label()).toBe(QUEST_ERASE_LABEL);
    s.tap();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(s.label()).toBe(QUEST_ERASE_CONFIRM_LABEL);
    expect(erase).not.toHaveBeenCalled();
    s.tap(); // the same tap landing on the button
    expect(erase).not.toHaveBeenCalled();
    now += QUEST_ERASE_SETTLE_MS + 1;
    s.tap();
    expect(erase).toHaveBeenCalledTimes(1);
    expect(s.label()).toBe(QUEST_ERASE_LABEL);
  });

  it('a wrong answer changes nothing', () => {
    const { s, erase } = steps(false);
    s.tap();
    s.tap();
    expect(s.isArmed()).toBe(false);
    expect(erase).not.toHaveBeenCalled();
  });

  it('restarts confirmation when a late tap beats the timer callback', () => {
    const { s, erase, asked } = steps();
    s.tap();
    now += QUEST_ERASE_CONFIRM_MS;
    s.tap();
    expect(asked).toHaveBeenCalledTimes(2);
    expect(erase).not.toHaveBeenCalled();
  });

  it('goes back to "Erase Save" when the second tap does not come in time, or a session starts', () => {
    const { s, erase } = steps();
    s.tap();
    vi.advanceTimersByTime(QUEST_ERASE_CONFIRM_MS);
    expect(s.isArmed()).toBe(false);
    s.tap();
    s.putBack();
    now += QUEST_ERASE_SETTLE_MS + 1;
    expect(s.isArmed()).toBe(false);
    expect(erase).not.toHaveBeenCalled();
  });
});
