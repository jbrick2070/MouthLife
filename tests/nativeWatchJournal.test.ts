import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isNativeWatchJournalAvailable,
  nativeWatchJournal,
  onNativeWatchRecords,
  pushNativeWatchSettings,
} from '../src/engine/nativePlatform';

/**
 * W5a: the page's face of the phone's native watch journal (docs/wearos-plan.md §3.4 item 3). Android
 * only, and only when the native bridge really has the methods (Capacitor's plugin headers): the web,
 * iOS and an Android shell without them get no port and settle as before (W2a). One JSON string goes
 * each way, read and written on the Java side by the code its desk tests cover.
 */

const plugin = vi.hoisted(() => ({
  watchJournal: vi.fn(),
  watchAnswered: vi.fn(),
  watchErased: vi.fn(),
  watchBindCapture: vi.fn(),
  watchPushSettings: vi.fn(),
  addListener: vi.fn(),
}));
const platform = vi.hoisted(() => ({ name: 'android' }));
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => platform.name !== 'web',
    getPlatform: () => platform.name,
  },
  registerPlugin: () => plugin,
}));

const ALL = ['watchJournal', 'watchAnswered', 'watchErased', 'watchBindCapture', 'watchPushSettings'];

function headers(methods: string[] | null): void {
  vi.stubGlobal('window', {
    Capacitor: methods ? { PluginHeaders: [{ name: 'MouthLifeAndroid', methods: methods.map((name) => ({ name, rtype: 'promise' })) }] } : {},
  });
}

const json = (value: unknown) => ({ json: JSON.stringify(value) });

const SNAPSHOT = {
  eraseId: 'root',
  seenEraseIds: ['root'],
  cutoffMs: 0,
  lastN: 1,
  seqN: 0,
  entries: [{ id: 'A', n: 1, receivedAtSec: 1800000000, record: { kind: 'brush', v: 1, id: 'A', brushed: 120, floss: 'timed', rinse: 'timed', rinseOffered: true, at: 1799999400 } }],
};

beforeEach(() => {
  platform.name = 'android';
  vi.resetAllMocks();
  headers(ALL);
});
afterEach(() => vi.unstubAllGlobals());

describe('which builds have the journal', () => {
  it('the web, iOS and an Android shell without the methods have none', () => {
    for (const [name, methods] of [['web', ALL], ['ios', ALL], ['android', null], ['android', ['watchJournal']]] as const) {
      platform.name = name;
      headers(methods as string[] | null);
      expect(isNativeWatchJournalAvailable(), `${name} ${String(methods)}`).toBe(false);
      expect(nativeWatchJournal(), `${name} ${String(methods)}`).toBeNull();
    }
  });

  it('the Android app with the four journal methods has it', () => {
    expect(isNativeWatchJournalAvailable()).toBe(true);
    expect(nativeWatchJournal()).not.toBeNull();
  });
});

describe('the port', () => {
  it('reads the snapshot from its JSON', async () => {
    plugin.watchJournal.mockResolvedValue(json(SNAPSHOT));
    const snap = await nativeWatchJournal()!.snapshot();
    expect(plugin.watchJournal).toHaveBeenCalledWith({ json: '{}' });
    expect(snap.eraseId).toBe('root');
    expect(snap.entries[0].record?.at).toBe(1799999400);
  });

  it('treats a refused call, or a snapshot of the wrong shape, as a journal that does not read', async () => {
    plugin.watchJournal.mockRejectedValueOnce(new Error('journal unreadable'));
    await expect(nativeWatchJournal()!.snapshot()).rejects.toThrow();
    for (const bad of [{ ...SNAPSHOT, entries: 7 }, { ...SNAPSHOT, eraseId: 3 }, { ...SNAPSHOT, cutoffMs: 'x' }, null]) {
      plugin.watchJournal.mockResolvedValueOnce(json(bad));
      await expect(nativeWatchJournal()!.snapshot(), JSON.stringify(bad)).rejects.toThrow();
    }
    plugin.watchJournal.mockResolvedValueOnce({ json: 'not json' });
    await expect(nativeWatchJournal()!.snapshot()).rejects.toThrow();
  });

  it('sends answered, erased and the capture binding as the journal reads them', async () => {
    const port = nativeWatchJournal()!;
    plugin.watchAnswered.mockResolvedValue(json({ ok: true }));
    await expect(port.answered({ id: 'A', answer: { ions: 100, stamp: true, full: true }, eraseId: 'root' })).resolves.toEqual({ ok: true });
    expect(JSON.parse(plugin.watchAnswered.mock.calls[0][0].json)).toEqual({ id: 'A', answer: { ions: 100, stamp: true, full: true }, eraseId: 'root' });

    plugin.watchErased.mockResolvedValue(json({ result: 'applied' }));
    const args = { id: 'e1', superseded: ['root'], cutoffMs: 1800000000000, upToN: 3, answers: { A: { ions: 5, stamp: false, full: false } }, atOnce: true };
    await expect(port.erased(args)).resolves.toBe('applied');
    expect(JSON.parse(plugin.watchErased.mock.calls[0][0].json)).toEqual(args);

    plugin.watchBindCapture.mockResolvedValue(json({ eraseId: 'e1' }));
    await expect(port.bindCapture('C')).resolves.toBe('e1');
    expect(JSON.parse(plugin.watchBindCapture.mock.calls[0][0].json)).toEqual({ token: 'C' });
  });

  it('refuses an answer from the bridge it cannot read', async () => {
    const port = nativeWatchJournal()!;
    plugin.watchAnswered.mockResolvedValue(json({ ok: 'yes' }));
    await expect(port.answered({ id: 'A', answer: { ions: 1, stamp: false, full: false }, eraseId: 'root' })).rejects.toThrow();
    plugin.watchErased.mockResolvedValue(json({ result: 'maybe' }));
    await expect(port.erased({ id: 'e', superseded: [], cutoffMs: 1, answers: {}, atOnce: true })).rejects.toThrow();
    plugin.watchBindCapture.mockResolvedValue(json({}));
    await expect(port.bindCapture('C')).rejects.toThrow();
  });
});

describe('the records event and the settings push', () => {
  it('listens for watchRecords, and stops listening when asked', async () => {
    const remove = vi.fn(async () => {});
    let fire!: () => void;
    plugin.addListener.mockImplementation(async (name: string, listener: () => void) => {
      expect(name).toBe('watchRecords');
      fire = listener;
      return { remove };
    });
    const heard = vi.fn();
    const stop = onNativeWatchRecords(heard);
    await Promise.resolve();
    fire();
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('has nothing to listen to without the journal', () => {
    platform.name = 'web';
    expect(onNativeWatchRecords(() => {})).toBeTypeOf('function');
    expect(plugin.addListener).not.toHaveBeenCalled();
  });

  it('pushes the settings the watch follows, and says when it could not', async () => {
    plugin.watchPushSettings.mockResolvedValue(json({ rev: 1800000000 }));
    await expect(pushNativeWatchSettings({ rinse: false, rinseSec: 30, lang: 'ja', voice: true })).resolves.toBe(true);
    expect(JSON.parse(plugin.watchPushSettings.mock.calls[0][0].json)).toEqual({ rinse: false, rinseSec: 30, lang: 'ja', voice: true });
    plugin.watchPushSettings.mockRejectedValueOnce(new Error('no'));
    await expect(pushNativeWatchSettings({ rinse: true, rinseSec: 60, lang: null, voice: true })).resolves.toBe(false);
    expect(JSON.parse(plugin.watchPushSettings.mock.calls[1][0].json)).toEqual({ rinse: true, rinseSec: 60, voice: true });
    platform.name = 'ios';
    await expect(pushNativeWatchSettings({ rinse: true, rinseSec: 60, lang: null, voice: true })).resolves.toBe(false);
    expect(plugin.watchPushSettings).toHaveBeenCalledTimes(2);
  });
});
