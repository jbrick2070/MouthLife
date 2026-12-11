import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SAVE_UNREADABLE_COPY_KEY, SAVE_V1_COPY_KEY, SaveSystem } from '../src/engine/persistence/SaveSystem';
import { eraseQuestSave, QUEST_ERASE_CONFIRM_LABEL, QUEST_ERASE_CONFIRM_MS, QUEST_ERASE_LABEL, QUEST_ERASE_SETTLE_MS, QuestEraseSteps } from '../src/quest/eraseSave';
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

    eraseQuestSave(saves, T0 + 2000);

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
    const quest = loadQuestSave(new EventBus(), base, T0 + 200);
    eraseQuestSave(quest, T0 + 300);
    expect(base.getItem('mouthlife_save_v2')).toBe(webText);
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
