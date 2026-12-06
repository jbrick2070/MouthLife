import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { loadQuestSave, memoryStorage, QUEST_KEY_PREFIX } from '../src/quest/save';

// The Quest save (src/quest/save.ts): the shared SaveSystem over a storage that prefixes every key.

describe('the Quest save', () => {
  it('writes only mouthlife_quest_ keys', () => {
    const base = memoryStorage();
    const saves = loadQuestSave(new EventBus(), base, 1_700_000_000_000);
    const save = saves.getSave();
    save.fluorideIons += 42;
    saves.save(save, 1_700_000_001_000);
    saves.consumeSingleSupplyBeacon(1_700_000_002_000);
    const keys = base.keys();
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k.startsWith(QUEST_KEY_PREFIX)).toBe(true);
    // The web edition's own save key is never touched.
    expect(base.getItem('mouthlife_save_v2')).toBeNull();
    expect(keys).toContain('mouthlife_quest_mouthlife_save_v2');
  });

  it('round-trips: a reload reads back what was saved', () => {
    const base = memoryStorage();
    const first = loadQuestSave(new EventBus(), base, 1_700_000_000_000);
    const save = first.getSave();
    save.fluorideIons = 321;
    save.totalBrushStamps = 4;
    save.unlockedHistoryNotes.push('1498_beijing_1683_delft');
    first.save(save, 1_700_000_000_500);
    const again = loadQuestSave(new EventBus(), base, 1_700_000_001_000).getSave();
    expect(again.fluorideIons).toBe(321);
    expect(again.totalBrushStamps).toBe(4);
    expect(again.unlockedHistoryNotes).toContain('1498_beijing_1683_delft');
  });

  it('never reads a save kept under the unprefixed (web) keys', () => {
    const base = memoryStorage();
    const web = new SaveSystem(new EventBus(), base); // the web edition: no prefix
    web.load(1_700_000_000_000);
    const s = web.getSave();
    s.fluorideIons = 999;
    web.save(s, 1_700_000_000_100);
    expect(base.getItem('mouthlife_save_v2')).not.toBeNull();
    const quest = loadQuestSave(new EventBus(), base, 1_700_000_001_000).getSave();
    expect(quest.fluorideIons).not.toBe(999);
  });

  it('with no localStorage at all (blocked site data) it still plays, in memory', () => {
    const saves = loadQuestSave(new EventBus(), null, 1_700_000_000_000);
    const s = saves.getSave();
    s.fluorideIons = 7;
    expect(() => saves.save(s, 1_700_000_000_100)).not.toThrow();
    expect(saves.getSave().fluorideIons).toBe(7);
  });

  it('a storage that throws on write does not stop play', () => {
    const throwing = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} };
    const saves = loadQuestSave(new EventBus(), throwing, 1_700_000_000_000);
    const s = saves.getSave();
    s.fluorideIons = 9;
    expect(() => saves.save(s, 1_700_000_000_100)).not.toThrow();
  });
});
