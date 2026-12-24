import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INCLUDE_RINSE_KEY, MOUTHWASH_STYLE_KEY, onPacerPrefsChanged, writeIncludeRinse } from '../src/engine/persistence/pacerPrefs';
import { VoiceCoach } from '../src/engine/audio/VoiceCoach';
import { eraseBackToFirstLaunch } from '../src/ui/CompanionHubOverlay';
import { WatchSettingsPush, readWatchSettings, startWatchLink, type WatchSettingsWire } from '../src/engine/watchLink';

/**
 * W5a: how the page starts the watch settlement against the phone's journal (docs/wearos-plan.md
 * §3.4 item 3: the records listener goes in before the first snapshot, a return to the app drains)
 * and keeps the watch's settings in step with the phone's (§3.3: rinse, rinse length, coach language,
 * voice switch; latest wins).
 */

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

beforeEach(() => {
  const storage = memoryStorage();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { localStorage: storage });
});
afterEach(() => vi.unstubAllGlobals());

describe('starting the watch link', () => {
  it('listens for new records before the first snapshot, then starts; each event and each return drains', async () => {
    const order: string[] = [];
    let fire!: () => void;
    let lifecycle!: (active: boolean) => void;
    const settlement = {
      start: vi.fn(async () => void order.push('start')),
      drain: vi.fn(async () => void order.push('drain')),
    };
    await startWatchLink({
      settlement,
      onRecords: (listener) => {
        order.push('listen');
        fire = listener;
        return () => {};
      },
      onLifecycle: (listener) => {
        lifecycle = listener;
        return () => {};
      },
    });
    expect(order).toEqual(['listen', 'start']);
    fire();
    lifecycle(false);
    lifecycle(true);
    expect(settlement.drain).toHaveBeenCalledTimes(2);
  });

  it('without a journal it only starts (the web, iOS: the save and the phone note as before)', async () => {
    const settlement = { start: vi.fn(async () => {}), drain: vi.fn(async () => {}) };
    const onLifecycle = vi.fn(() => () => {});
    await startWatchLink({ settlement, onRecords: null, onLifecycle });
    expect(settlement.start).toHaveBeenCalledTimes(1);
    expect(onLifecycle).not.toHaveBeenCalled();
  });
});

describe("the watch's settings", () => {
  const voice = (lang: 'en' | 'ja' | 'zh-HK', on: boolean) => ({ getLanguage: () => lang, isEnabled: () => on });

  it('are read from the phone: the rinse step, its length, the coach language and the voice switch', () => {
    expect(readWatchSettings(voice('en', true))).toEqual({ rinse: true, rinseSec: 60, lang: 'en', voice: true });
    writeIncludeRinse(false);
    localStorage.setItem(MOUTHWASH_STYLE_KEY, 'quick30s');
    expect(readWatchSettings(voice('zh-HK', false))).toEqual({ rinse: false, rinseSec: 30, lang: 'zh-HK', voice: false });
    localStorage.removeItem(INCLUDE_RINSE_KEY);
    localStorage.setItem(MOUTHWASH_STYLE_KEY, 'something else');
    expect(readWatchSettings(voice('ja', true))).toEqual({ rinse: true, rinseSec: 60, lang: 'ja', voice: true });
  });

  it('are pushed when they change, once, and again after a push that failed', async () => {
    let current: WatchSettingsWire = { rinse: true, rinseSec: 60, lang: 'en', voice: true };
    const sent: WatchSettingsWire[] = [];
    let fail = false;
    const push = new WatchSettingsPush(
      () => current,
      async (s) => {
        if (fail) return false;
        sent.push(s);
        return true;
      }
    );
    await push.check();
    await push.check();
    expect(sent).toHaveLength(1);
    current = { ...current, lang: 'ja' };
    fail = true;
    await push.check();
    expect(sent).toHaveLength(1);
    fail = false;
    await push.check();
    expect(sent.map((s) => s.lang)).toEqual(['en', 'ja']);
    await push.check();
    expect(sent).toHaveLength(2);
  });

  it('pushes the settings the app starts with and the ones after a change of rinse setting', async () => {
    const sent: WatchSettingsWire[] = [];
    const push = new WatchSettingsPush(
      () => readWatchSettings(voice('en', true)),
      async (s) => {
        sent.push(s);
        return true;
      }
    );
    await startWatchLink({
      settlement: { start: async () => {}, drain: async () => {} },
      onRecords: () => () => {},
      onLifecycle: () => () => {},
      settings: push,
    });
    expect(sent).toHaveLength(1);
    writeIncludeRinse(false);
    await push.settled();
    expect(sent.map((s) => s.rinse)).toEqual([true, false]);
  });

  it('publishes complete reset once on erase and notifies once on changed voice coach toggle', () => {
    writeIncludeRinse(false);
    localStorage.setItem(MOUTHWASH_STYLE_KEY, 'quick30s');
    const seen: WatchSettingsWire[] = [];
    const coach = new VoiceCoach();
    const off = onPacerPrefsChanged(() => {
      seen.push(readWatchSettings(coach));
    });
    try {
      eraseBackToFirstLaunch({ eraseSaveAndKeptCopies: () => ({} as never), freshSaveStored: () => true });
      expect(seen).toHaveLength(1);
      expect(seen[0].rinse).toBe(true);
      expect(seen[0].rinseSec).toBe(60);

      seen.length = 0;
      const before = coach.isEnabled();
      coach.setEnabled(before); // no-op must not notify
      expect(seen).toHaveLength(0);
      coach.setEnabled(!before);
      expect(seen).toHaveLength(1);
      expect(seen[0].voice).toBe(!before);
    } finally {
      off();
    }
  });
});
