import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { isNativeWatchJournalAvailable, nativeWatchJournal } from '../src/engine/nativePlatform';
import {
  PENDING_BRUSH_KEY,
  readPendingBrush,
  readReminderBrushTimes,
  recoverPendingBrush,
  writePendingBrush,
  FULL_BRUSH_TIMES_KEY,
} from '../src/engine/persistence/pendingBrush';
import {
  SAVE_STORAGE_KEY,
  SAVE_UNREADABLE_COPY_KEY,
  SAVE_V1_COPY_KEY,
  SaveSystem,
  createDefaultSave,
  decodeSaveFromText,
  encodeSaveToSyncCode,
  migrateSave,
  readKeptCopy,
} from '../src/engine/persistence/SaveSystem';
import { WatchSettlement } from '../src/engine/persistence/watchImport';
import {
  LOCAL_SAVE_FIELDS,
  ROOT_ERASE_ID,
  WATCH_ANSWERS_HARD_MAX,
  eraseIdOf,
  stripLocalFields,
  trimWatchAnswers,
} from '../src/engine/persistence/watchLocal';
import {
  decodeWatchAck,
  decodeWatchBrushRecord,
  encodeWatchAck,
  encodeWatchBrushRecord,
  watchRewardInputs,
} from '../src/engine/persistence/watchRecord';
import type { LocalWatchAnswer } from '../src/engine/types';

/**
 * W2a: the phone's side of the watch wire contract in TypeScript, the save's local fields, the Sync
 * Code bytes, and the two hardening changes to the phone's own Erase Save (state table §3.3, §3.4).
 */

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const T0 = 1_800_000_000_000;

afterEach(() => {
  vi.unstubAllGlobals();
});

function mapStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    writes: [] as string[],
    getItem(k: string) {
      return data.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      this.writes.push(k);
      data.set(k, v);
    },
    removeItem(k: string) {
      data.delete(k);
    },
  };
}

function onPage(storage: ReturnType<typeof mapStorage>): void {
  vi.stubGlobal('window', { localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('navigator', {});
}

// ------------------------------------------------------------------ codec (W1's vectors)

describe('the watch codec replays the vectors Swift wrote (tests/fixtures/watchRitual.json)', () => {
  const fixture = JSON.parse(read('tests/fixtures/watchRitual.json'));
  const close = (a: unknown, b: unknown) => {
    if (typeof a === 'number' && typeof b === 'number') expect(Math.abs(a - b)).toBeLessThan(1e-3);
    else expect(a).toEqual(b);
  };

  it('decodes every record as WatchBrushRecord.init?(dictionary:) does, seconds to ms at the edge', () => {
    expect(fixture.codec.record.length).toBeGreaterThan(20);
    for (const c of fixture.codec.record) {
      const r = decodeWatchBrushRecord(c.input);
      if (c.expect === null) {
        expect(r, JSON.stringify(c.input)).toBeNull();
        continue;
      }
      expect(r, JSON.stringify(c.input)).not.toBeNull();
      expect(r!.sessionId).toBe(c.expect.sessionId);
      expect(r!.version).toBe(c.expect.version);
      close(r!.brushedSec, c.expect.brushedSec);
      expect(r!.floss).toBe(c.expect.floss);
      expect(r!.rinse).toBe(c.expect.rinse);
      expect(r!.rinseOffered).toBe(c.expect.rinseOffered);
      close(r!.completedAtMs, c.expect.completedAtMs);
      if (c.expect.brushingEndedAtMs === null) expect(r!.brushingEndedAtMs).toBeNull();
      else close(r!.brushingEndedAtMs, c.expect.brushingEndedAtMs);
      expect(watchRewardInputs(r!)).toEqual(c.expect.rewardInputs);
      const dict = encodeWatchBrushRecord(r!);
      expect(Object.keys(dict).sort()).toEqual(Object.keys(c.expect.dictionary).sort());
      for (const k of Object.keys(dict)) close(dict[k], c.expect.dictionary[k]);
    }
  });

  it('decodes every ack, and writes the Apple dictionary (seq only above 1, as Kotlin)', () => {
    for (const c of fixture.codec.ack) {
      const a = decodeWatchAck(c.input);
      if (c.expect === null) {
        expect(a, JSON.stringify(c.input)).toBeNull();
        continue;
      }
      expect(a!.sessionId).toBe(c.expect.sessionId);
      expect(a!.ionsAwarded).toBe(c.expect.ionsAwarded);
      expect(a!.stampAwarded).toBe(c.expect.stampAwarded);
      expect(a!.fullReward).toBe(c.expect.fullReward);
      expect(encodeWatchAck({ ...a!, seq: 1 })).toEqual(c.expect.dictionary);
    }
    expect(encodeWatchAck({ sessionId: 'x', ionsAwarded: 5, stampAwarded: false, fullReward: false, seq: 7 })).toEqual({
      kind: 'ack', id: 'x', ions: 5, stamp: false, full: false, seq: 7,
    });
    expect(decodeWatchAck({ kind: 'ack', id: 'x', ions: 5, seq: 7 })!.seq).toBe(7);
    expect(decodeWatchAck({ kind: 'ack', id: 'x', ions: 5 })!.seq).toBe(1);
  });

  it('counts an id in user-perceived characters, as Swift\'s String.count', () => {
    const family = '👨‍👩‍👧‍👦';
    const dict = { kind: 'brush', v: 1, id: family.repeat(64), brushed: 120, floss: 'timed', rinse: 'timed', rinseOffered: true, at: 1 };
    expect(decodeWatchBrushRecord(dict)).not.toBeNull();
    expect(decodeWatchBrushRecord({ ...dict, id: family.repeat(65) })).toBeNull();
    expect(decodeWatchBrushRecord({ ...dict, brushed: true })).toBeNull();
    expect(decodeWatchBrushRecord({ ...dict, at: Number.NaN })).toBeNull();
  });
});

// ------------------------------------------------------------------ local fields

describe('the local fields stay local', () => {
  const golden = 'ML2:eyJzY2hlbWFWZXJzaW9uIjoyLCJzYXZlUmV2aXNpb24iOjEsImxhc3RTYXZlZEVwb2NoTXMiOjE4MDAwMDAwMDAwMDAsImhhc1NlZW5Db3NtaWNJbnRybyI6ZmFsc2UsInBsYXllclByb2ZpbGUiOnsiZGlzcGxheU5hbWUiOiJTYW0iLCJza2luVG9uZUluZGV4IjozLCJob21lQ2l0eUlkIjoidG9yb250byJ9LCJjb21wYW5pb24iOnsic21vb3RobmVzc0luZGV4Ijo5MiwiZW5hbWVsU2hpZWxkIjoxMDAsImRlbnRpblNoaWVsZCI6MTAwLCJwdWxwSW50ZWdyaXR5IjoxMDAsInVuY2xhaW1lZElkbGVJb25zIjoxMiwicmVjZW50VHJlYXRUaW1lc3RhbXBzTXMiOltdLCJsYXN0RXZhbHVhdGVkRXBvY2hNcyI6MTgwMDAwMDAwMDAwMH0sInRvdGFsQnJ1c2hTdGFtcHMiOjMsImZsdW9yaWRlSW9ucyI6Mjc1LCJkYWlseVNsb3RzQnlEYXRlIjp7IjIwMjctMDEtMTUiOnsiZnVsbFJld2FyZHMiOjIsInRpcHMiOjF9fSwicGVuZGluZ1N1cHBseUJlYWNvbnMiOjAsInJlbWluZXJhbGl6ZWRPdmVyZHJpdmVSdW5zIjowLCJ1bmxvY2tlZFVwZ3JhZGVzIjpbXSwiZXF1aXBwZWRVcGdyYWRlcyI6eyJicnVzaCI6bnVsbCwiZmxvc3MiOm51bGwsInJpbnNlIjpudWxsfSwidW5sb2NrZWRIaXN0b3J5Tm90ZXMiOlsiY29zbWljX2h5ZHJveHlhcGF0aXRlIl0sInF1YWxpdHlQcmVmZXJlbmNlIjoiYXV0byIsIndvcmxkcyI6eyJ3b3JsZF8xIjp7InVubG9ja2VkIjp0cnVlLCJjb21wbGV0ZWQiOmZhbHNlLCJ0aW1lc0NsZWFyZWQiOjAsImJlc3RTY29yZSI6MCwiYmVzdEdyYWRlIjoiTk9ORSIsImJlc3RDbGVhbmxpbmVzc1BjdCI6MCwic2l0ZXNSZXN0b3JlZE1heCI6MH0sIndvcmxkXzIiOnsidW5sb2NrZWQiOmZhbHNlLCJjb21wbGV0ZWQiOmZhbHNlLCJ0aW1lc0NsZWFyZWQiOjAsImJlc3RTY29yZSI6MCwiYmVzdEdyYWRlIjoiTk9ORSIsImJlc3RDbGVhbmxpbmVzc1BjdCI6MCwic2l0ZXNSZXN0b3JlZE1heCI6MH0sIndvcmxkXzMiOnsidW5sb2NrZWQiOmZhbHNlLCJjb21wbGV0ZWQiOmZhbHNlLCJ0aW1lc0NsZWFyZWQiOjAsImJlc3RTY29yZSI6MCwiYmVzdEdyYWRlIjoiTk9ORSIsImJlc3RDbGVhbmxpbmVzc1BjdCI6MCwic2l0ZXNSZXN0b3JlZE1heCI6MH0sIndvcmxkXzQiOnsidW5sb2NrZWQiOmZhbHNlLCJjb21wbGV0ZWQiOmZhbHNlLCJ0aW1lc0NsZWFyZWQiOjAsImJlc3RTY29yZSI6MCwiYmVzdEdyYWRlIjoiTk9ORSIsImJlc3RDbGVhbmxpbmVzc1BjdCI6MCwic2l0ZXNSZXN0b3JlZE1heCI6MH0sIndvcmxkXzUiOnsidW5sb2NrZWQiOmZhbHNlLCJjb21wbGV0ZWQiOmZhbHNlLCJ0aW1lc0NsZWFyZWQiOjAsImJlc3RTY29yZSI6MCwiYmVzdEdyYWRlIjoiTk9ORSIsImJlc3RDbGVhbmxpbmVzc1BjdCI6MCwic2l0ZXNSZXN0b3JlZE1heCI6MH19fQ';
  function goldenSave() {
    const s = createDefaultSave(T0);
    s.fluorideIons = 275;
    s.totalBrushStamps = 3;
    s.dailySlotsByDate['2027-01-15'] = { fullRewards: 2, tips: 1 };
    s.playerProfile.displayName = 'Sam';
    return migrateSave(s, T0);
  }
  const locals = {
    localWatchAnswers: [{ id: 'A', ions: 100, stamp: true, full: true, fullBrushAtMs: T0 }],
    localEraseId: 'e-1',
    localEraseSuperseded: ['root'],
    localWatchEraseCutoffMs: T0,
    localWatchEraseUpToN: 4,
    localWatchCutoffUnknown: true as const,
    localKeptCopyCapture: 'tok',
  };

  it('Sync Code bytes are unchanged: the code of a save with every local field is the code the old encoder wrote', () => {
    expect(encodeSaveToSyncCode(goldenSave())).toBe(golden);
    expect(encodeSaveToSyncCode({ ...goldenSave(), ...locals })).toBe(golden);
  });

  it('a decoded code and a backup file carry none of the keys', () => {
    const code = encodeSaveToSyncCode({ ...goldenSave(), ...locals });
    const json = atob(code.slice(4).replace(/-/g, '+').replace(/_/g, '/'));
    for (const f of LOCAL_SAVE_FIELDS) expect(json).not.toContain(f);
    const backup = JSON.stringify({ ...goldenSave(), ...locals });
    const restored = decodeSaveFromText(backup, T0);
    for (const f of LOCAL_SAVE_FIELDS) expect(restored, f).not.toHaveProperty(f);
    for (const f of LOCAL_SAVE_FIELDS) expect(stripLocalFields({ ...goldenSave(), ...locals }), f).not.toHaveProperty(f);
  });

  it('the backup download writes the save without its local fields', () => {
    const hub = read('src/ui/CompanionHubOverlay.ts');
    expect(hub).toMatch(/new Blob\(\[JSON\.stringify\(stripLocalFields\(this\.saveSys\.getSave\(\)\), null, 2\)\]/);
  });

  it('migrateSave keeps valid local fields, drops invalid ones, and never shortens the answers below 1,000', () => {
    const kept = migrateSave({ ...goldenSave(), ...locals }, T0);
    for (const [k, v] of Object.entries(locals)) expect(kept[k as keyof typeof kept], k).toEqual(v);
    const bad = migrateSave(
      {
        ...goldenSave(),
        localWatchAnswers: [{ id: '', ions: 1, stamp: true, full: true }, { id: 'ok', ions: -3, stamp: 'yes', full: false }, 'junk'],
        localEraseId: ROOT_ERASE_ID,
        localEraseSuperseded: 'root',
        localWatchEraseCutoffMs: Number.POSITIVE_INFINITY,
        localWatchEraseUpToN: -1,
        localWatchCutoffUnknown: false,
        localKeptCopyCapture: 7,
      },
      T0
    );
    for (const f of LOCAL_SAVE_FIELDS) expect(bad, f).not.toHaveProperty(f);
    const many: LocalWatchAnswer[] = Array.from({ length: 1200 }, (_, i) => ({ id: `w${i}`, ions: 5, stamp: false, full: false }));
    many.push({ id: 'w3', ions: 100, stamp: true, full: true });
    const capped = migrateSave({ ...goldenSave(), localWatchAnswers: many }, T0).localWatchAnswers!;
    expect(capped.length).toBe(WATCH_ANSWERS_HARD_MAX);
    expect(capped[capped.length - 1]).toEqual({ id: 'w3', ions: 100, stamp: true, full: true });
    expect(new Set(capped.map((a) => a.id)).size).toBe(capped.length);
    const supers = migrateSave({ ...goldenSave(), localEraseSuperseded: Array.from({ length: 30 }, (_, i) => `s${i}`) }, T0);
    expect(supers.localEraseSuperseded).toEqual(Array.from({ length: 16 }, (_, i) => `s${i + 14}`));
  });

  it('trimming keeps every id the journal holds plus the newest 200 others', () => {
    const list: LocalWatchAnswer[] = Array.from({ length: 450 }, (_, i) => ({ id: `a${i}`, ions: 0, stamp: false, full: false }));
    const journal = new Set(['a0', 'a5', 'a449']);
    const trimmed = trimWatchAnswers(list, journal);
    expect(trimmed.map((a) => a.id)).toEqual(['a0', 'a5', ...list.slice(249).map((a) => a.id)]);
  });

  it('eraseIdOf reads an absent id as root', () => {
    expect(eraseIdOf({})).toBe(ROOT_ERASE_ID);
    expect(eraseIdOf({ localEraseId: 'x' })).toBe('x');
  });
});

// ------------------------------------------------------------------ the reminder reader

describe('the reminder reader unites phone and watch brushes', () => {
  it('counts each watch answer\'s time once, beside the phone\'s times', () => {
    const storage = mapStorage({ [FULL_BRUSH_TIMES_KEY]: JSON.stringify([T0 - 5]) });
    onPage(storage);
    const save = { ...createDefaultSave(T0), localWatchAnswers: [
      { id: 'A', ions: 100, stamp: true, full: true, fullBrushAtMs: T0 },
      { id: 'B', ions: 5, stamp: false, full: false },
    ] };
    expect(readReminderBrushTimes(save)).toEqual([T0 - 5, T0]);
  });

  it('Home asks the united reader', () => {
    const hub = read('src/ui/CompanionHubOverlay.ts');
    expect(hub).toContain('readReminderBrushTimes(this.saveSys.getSave())');
    expect(hub).not.toMatch(/brushesCountedToday\([^)]*readFullBrushTimes\(\)/);
  });
});

// ------------------------------------------------------------------ settleWatchBrush, directly

describe('SaveSystem.settleWatchBrush', () => {
  const record = decodeWatchBrushRecord({ kind: 'brush', v: 1, id: 'A', brushed: 120, floss: 'timed', rinse: 'timed', rinseOffered: true, at: (T0 - 60_000) / 1000 })!;
  function ready() {
    const storage = mapStorage();
    onPage(storage);
    const sys = new SaveSystem(new EventBus());
    sys.load(T0);
    // adopted, as the start does
    expect(sys.adoptJournalErase({ eraseId: ROOT_ERASE_ID, cutoffMs: 0 }, T0)).toBe(true);
    return { storage, sys };
  }
  const input = (over: object = {}) => ({ record, snapshotEraseId: ROOT_ERASE_ID, journalCutoffMs: 0, journalIds: new Set(['A']), rinseAllowed: true, ...over });

  it('pays on a candidate in one save write, with the answer in the same write', () => {
    const { storage, sys } = ready();
    storage.writes.length = 0;
    const out = sys.settleWatchBrush(input(), T0);
    expect(out).toMatchObject({ ok: true, kind: 'paid', answer: { id: 'A', ions: 100, stamp: true, full: true } });
    expect(storage.writes.filter((k) => k === SAVE_STORAGE_KEY).length).toBe(1);
    const stored = JSON.parse(storage.data.get(SAVE_STORAGE_KEY)!);
    expect(stored.fluorideIons).toBe(100);
    expect(stored.localWatchAnswers[0]).toMatchObject({ id: 'A', ions: 100 });
    expect(typeof stored.localWatchAnswers[0].fullBrushAtMs).toBe('number');
    expect(sys.settleWatchBrush(input(), T0)).toMatchObject({ ok: true, kind: 'stored' });
    expect(sys.getSave().fluorideIons).toBe(100);
  });

  it('refuses at commit when the candidate\'s erase id is not the snapshot\'s', () => {
    const { sys } = ready();
    expect(sys.settleWatchBrush(input({ snapshotEraseId: 'e-1' }), T0)).toMatchObject({ ok: false, reason: 'lineage' });
    expect(sys.getSave().fluorideIons).toBe(0);
  });

  it('refuses on the in-memory fallback and before adoption', () => {
    vi.stubGlobal('window', {});
    const mem = new SaveSystem(new EventBus());
    mem.load(T0);
    mem.adoptJournalErase({ eraseId: ROOT_ERASE_ID, cutoffMs: 0 }, T0);
    expect(mem.settleWatchBrush(input(), T0)).toMatchObject({ ok: false, reason: 'storage' });
    const storage = mapStorage();
    onPage(storage);
    const fresh = new SaveSystem(new EventBus());
    fresh.load(T0);
    expect(fresh.getSave().localWatchCutoffUnknown).toBe(true);
    expect(fresh.settleWatchBrush(input(), T0)).toMatchObject({ ok: false, reason: 'unknown' });
  });

  it('answers zero, stored, for a brush dated at or before the later cutoff; never overwrites a stored answer', () => {
    const { sys } = ready();
    expect(sys.settleWatchBrush(input({ journalCutoffMs: T0 - 60_000 }), T0)).toMatchObject({ ok: true, kind: 'zero', answer: { ions: 0 } });
    expect(sys.getSave().fluorideIons).toBe(0);
    expect(sys.settleWatchBrush(input(), T0)).toMatchObject({ ok: true, kind: 'stored', answer: { ions: 0 } });
  });
});

// ------------------------------------------------------------------ the phone's own erase, hardened

describe('Erase Save carries an erase identity on every platform', () => {
  it('the fresh save takes a new id, the superseded list, a cutoff that never moves back, and reports its write', () => {
    const storage = mapStorage();
    onPage(storage);
    const sys = new SaveSystem(new EventBus());
    sys.load(T0);
    sys.getSave().localWatchEraseCutoffMs = T0 + 5_000;
    sys.getSave().localWatchAnswers = [{ id: 'A', ions: 100, stamp: true, full: true, fullBrushAtMs: T0 }];
    const fresh = sys.eraseSaveAndKeptCopies(T0 + 1_000);
    expect(sys.freshSaveStored()).toBe(true);
    expect(fresh.localEraseId).toMatch(/.+/);
    expect(fresh.localEraseId).not.toBe(ROOT_ERASE_ID);
    expect(fresh.localEraseSuperseded).toEqual([ROOT_ERASE_ID]);
    expect(fresh.localWatchEraseCutoffMs).toBe(T0 + 5_000);
    expect(fresh).not.toHaveProperty('localWatchEraseUpToN');
    expect(fresh.localWatchAnswers).toEqual([{ id: 'A', ions: 100, stamp: true, full: true }]);
    const second = sys.eraseSaveAndKeptCopies(T0 + 9_000);
    expect(second.localEraseSuperseded).toEqual([ROOT_ERASE_ID, fresh.localEraseId]);
    expect(second.localWatchEraseCutoffMs).toBe(T0 + 9_000);
  });

  it('reports a fresh save whose write failed', () => {
    const storage = mapStorage();
    onPage(storage);
    const sys = new SaveSystem(new EventBus());
    sys.load(T0);
    storage.setItem = () => {
      throw new Error('quota');
    };
    sys.eraseSaveAndKeptCopies(T0 + 1);
    expect(sys.freshSaveStored()).toBe(false);
  });
});

describe('the unfinished-brush note carries the save\'s erase id (state table §3.3)', () => {
  const note = { sessionId: 'P', brushedSec: 120, brushingEndedAtMs: T0 - 60_000, stageEndedAtMs: T0 - 1000, fullBrush: true, flossDone: true, rinseStepOff: false };

  it('round-trips the id, and a note with a bad id is no note', () => {
    const storage = mapStorage();
    onPage(storage);
    writePendingBrush({ ...note, eraseId: 'e-1' });
    expect(readPendingBrush()?.eraseId).toBe('e-1');
    storage.data.set(PENDING_BRUSH_KEY, JSON.stringify({ ...note, eraseId: 5 }));
    expect(readPendingBrush()).toBeNull();
  });

  it('is paid only into a save of the same lineage; any other note is dropped unpaid', async () => {
    for (const [noteId, saveId, paid] of [
      [undefined, undefined, true],
      ['e-1', 'e-1', true],
      [undefined, 'e-1', false],
      ['e-1', undefined, false],
      ['e-1', 'e-2', false],
    ] as const) {
      const storage = mapStorage();
      onPage(storage);
      const sys = new SaveSystem(new EventBus());
      sys.load(T0);
      if (saveId) sys.getSave().localEraseId = saveId;
      sys.save(sys.getSave(), T0);
      // Each case its own brush: a brush paid once on this page is never paid again.
      writePendingBrush({ ...note, sessionId: `P-${noteId}-${saveId}`, ...(noteId ? { eraseId: noteId } : {}) });
      const out = await recoverPendingBrush(sys, new EventBus(), T0);
      expect(Boolean(out), `note ${noteId} into save ${saveId}`).toBe(paid);
      expect(storage.data.has(PENDING_BRUSH_KEY)).toBe(false);
      expect(sys.getSave().fluorideIons).toBe(paid ? 75 : 0);
    }
  });

  it('the brush screen writes the captured lineage into its note at both write sites (root absent, non-root explicit)', async () => {
    const { BrushAlongOverlay } = await import('../src/ui/BrushAlongOverlay');
    const { ClockController } = await import('../src/engine/ClockController');
    const run = (localEraseId?: string) => {
      const storage = mapStorage();
      const listeners = new Map<string, Set<EventListener>>();
      const win = {
        localStorage: storage,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        setInterval: () => 1,
        clearInterval: () => undefined,
        setTimeout: () => 1,
        clearTimeout: () => undefined,
        matchMedia: () => ({ matches: false }),
      };
      vi.stubGlobal('window', win);
      vi.stubGlobal('localStorage', storage);
      vi.stubGlobal('navigator', {});
      vi.stubGlobal('document', {
        visibilityState: 'visible',
        documentElement: { classList: { contains: () => false } },
        addEventListener: (t: string, fn: EventListener) => {
          if (!listeners.has(t)) listeners.set(t, new Set());
          listeners.get(t)!.add(fn);
        },
        removeEventListener: () => undefined,
        createElement: () => ({
          className: '',
          innerHTML: '',
          querySelector: () => null,
          querySelectorAll: () => [],
          remove: () => undefined,
        }),
      });
      const bus = new EventBus();
      const sys = new SaveSystem(bus, storage);
      sys.load(T0);
      if (localEraseId) {
        sys.getSave().localEraseId = localEraseId;
        sys.save(sys.getSave(), T0);
      }
      const clock = new ClockController(bus);
      const voice = { getLanguage: () => 'en', speak: () => undefined, stop: () => undefined, pause: () => undefined, resume: () => undefined };
      const callbacks = {
        onActiveQuadrantChanged: () => undefined,
        onPlayCue: () => undefined,
        onExitToHub: () => undefined,
      };
      const overlay = new BrushAlongOverlay(bus, clock, sys, voice as never, callbacks);
      overlay.mount({ appendChild: () => undefined } as unknown as HTMLElement);
      clock.tickFrame(performance.now() + 25_000);
      vi.spyOn(clock, 'getPacerElapsedSec').mockReturnValue(25);
      const internal = overlay as unknown as {
        checkpointBrushing(force?: boolean): void;
        storePendingBrush(): void;
      };
      internal.checkpointBrushing(true);
      const fromCheckpoint = readPendingBrush();
      storage.removeItem(PENDING_BRUSH_KEY);
      internal.storePendingBrush();
      const fromStore = readPendingBrush();
      return { fromCheckpoint, fromStore, sys, storage, internal };
    };

    const root = run();
    expect(root.fromCheckpoint?.eraseId).toBeUndefined();
    expect(root.fromStore?.eraseId).toBeUndefined();

    const erased = run('e-1');
    expect(erased.fromCheckpoint?.eraseId).toBe('e-1');
    expect(erased.fromStore?.eraseId).toBe('e-1');

    // After another tab erases, neither write site may write into the new lineage.
    const other = new SaveSystem(new EventBus(), erased.storage);
    other.load(T0);
    other.eraseSaveAndKeptCopies(T0 + 100);
    erased.storage.removeItem(PENDING_BRUSH_KEY);
    erased.internal.checkpointBrushing(true);
    erased.internal.storePendingBrush();
    expect(erased.storage.getItem(PENDING_BRUSH_KEY)).toBeNull();
  });
});

describe('the kept copies carry their lineage or a capture token (state table §3.4)', () => {
  it('a version-1 save is kept stamped with its lineage (root)', () => {
    const v1 = JSON.stringify({ schemaVersion: 1, totalBrushStamps: 2, fluorideCrystals: 30 });
    const storage = mapStorage({ [SAVE_STORAGE_KEY]: v1 });
    onPage(storage);
    new SaveSystem(new EventBus()).load(T0);
    expect(readKeptCopy(storage.data.get(SAVE_V1_COPY_KEY)!)).toEqual({ raw: v1, lineage: ROOT_ERASE_ID });
  });

  it('an unreadable save is kept with a fresh capture token, recorded by the default save\'s first write', () => {
    const damaged = '{"schemaVersion":2,"fluori';
    const storage = mapStorage({ [SAVE_STORAGE_KEY]: damaged });
    onPage(storage);
    const sys = new SaveSystem(new EventBus());
    sys.load(T0);
    const copy = readKeptCopy(storage.data.get(SAVE_UNREADABLE_COPY_KEY)!)!;
    expect(copy.raw).toBe(damaged);
    expect(copy.capture).toMatch(/.+/);
    const stored = JSON.parse(storage.data.get(SAVE_STORAGE_KEY)!);
    expect(stored.localKeptCopyCapture).toBe(copy.capture);
    expect(stored.localWatchCutoffUnknown).toBe(true);
  });

  it('an existing copy is never re-stamped, and then nothing is captured', () => {
    const storage = mapStorage({ [SAVE_STORAGE_KEY]: '{"schemaVersion":2,"x', [SAVE_UNREADABLE_COPY_KEY]: 'older bytes' });
    onPage(storage);
    const sys = new SaveSystem(new EventBus());
    sys.load(T0);
    expect(storage.data.get(SAVE_UNREADABLE_COPY_KEY)).toBe('older bytes');
    expect(sys.getSave()).not.toHaveProperty('localKeptCopyCapture');
  });

  it('reads a legacy bare copy as lineage root', () => {
    expect(readKeptCopy('some old bytes')).toEqual({ raw: 'some old bytes', lineage: ROOT_ERASE_ID, legacy: true });
    expect(readKeptCopy('')).toBeNull();
  });

  it('on the web (no journal) the start stamps a captured copy with the save\'s lineage and clears the token', async () => {
    const damaged = '{"schemaVersion":2,"fluori';
    const storage = mapStorage({ [SAVE_STORAGE_KEY]: damaged });
    onPage(storage);
    const bus = new EventBus();
    const sys = new SaveSystem(bus);
    sys.load(T0);
    await new WatchSettlement({ saveSys: sys, bus, journal: null, now: () => T0 }).start();
    expect(readKeptCopy(storage.data.get(SAVE_UNREADABLE_COPY_KEY)!)).toEqual({ raw: damaged, lineage: ROOT_ERASE_ID });
    const stored = JSON.parse(storage.data.get(SAVE_STORAGE_KEY)!);
    expect(stored).not.toHaveProperty('localKeptCopyCapture');
    expect(stored).not.toHaveProperty('localWatchCutoffUnknown');
  });

  it('on the web a copy of another lineage is removed at start', async () => {
    const storage = mapStorage({ [SAVE_UNREADABLE_COPY_KEY]: JSON.stringify({ v: 1, lineage: 'e-old', raw: 'x' }), [SAVE_V1_COPY_KEY]: 'legacy bytes' });
    onPage(storage);
    const bus = new EventBus();
    const sys = new SaveSystem(bus);
    sys.load(T0);
    sys.getSave().localEraseId = 'e-new';
    sys.save(sys.getSave(), T0);
    await new WatchSettlement({ saveSys: sys, bus, journal: null, now: () => T0 }).start();
    expect(storage.data.has(SAVE_UNREADABLE_COPY_KEY)).toBe(false);
    expect(storage.data.has(SAVE_V1_COPY_KEY)).toBe(false);
  });
});

describe('the bridge', () => {
  it('has no watch journal outside the Android app (W5 connects the real one there)', () => {
    expect(nativeWatchJournal()).toBeNull();
    expect(isNativeWatchJournalAvailable()).toBe(false);
  });

  it('the page starts settlement where it used to recover the unfinished brush', () => {
    const main = read('src/main.ts');
    expect(main).toContain('const watchJournal = nativeWatchJournal();');
    expect(main).toMatch(/new WatchSettlement\(\{[^}]*journal: watchJournal,/s);
    expect(main).not.toMatch(/void recoverPendingBrush\(saveSys, bus\)/);
  });
});
