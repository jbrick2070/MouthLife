import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { CompanionArchSim } from '../src/engine/companion/CompanionArchSim';
import { ActiveStageGuard, completeGuardedStageMission } from '../src/engine/persistence/activeStageGuard';
import { HabitBank } from '../src/engine/persistence/HabitBank';
import { SAVE_GENERATION_KEY, SAVE_STORAGE_KEY, SaveSystem, decodeSaveFromText } from '../src/engine/persistence/SaveSystem';
import { SAVE_WRITE_LOCK, withSaveWrite } from '../src/engine/persistence/saveWrite';
import {
  PENDING_BRUSH_KEY, clearBrushNotes, holdBrushLock, recoverPendingBrush, settleBrush, writePendingBrush,
} from '../src/engine/persistence/pendingBrush';
import type { ScoreBreakdown } from '../src/engine/types';

const start = new Date(2026, 10, 20, 12).getTime();
const win: ScoreBreakdown = {
  restorationPts: 4000, techniquePts: 2000, ecologyPts: 1500, parTimePts: 1000,
  totalScore: 8500, grade: 'A', cleanlinessPct: 92, sitesRestored: 10, sitesTotal: 10,
  elapsedSec: 140, ionsEarned: 60,
};

function tabs(balance = 0) {
  const data = new Map<string, string>();
  const storage = {
    get length() { return data.size; },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  const bus = new EventBus();
  const open = () => {
    const saves = new SaveSystem(bus, storage);
    saves.load(start);
    return saves;
  };
  const a = open();
  a.getSave().fluorideIons = balance;
  a.save(a.getSave(), start);
  return { storage, bus, open, a, b: open() };
}

afterEach(() => vi.unstubAllGlobals());

describe('same-origin wallet operations', () => {
  it.each([true, false])('checks ownership and price on the latest save (refresh %s)', (refresh) => {
    const { a, b, open, bus } = tabs(250);
    const unlocked = vi.fn();
    bus.on('upgrade:unlocked', unlocked);
    expect(a.purchaseUpgradeWithIons('angled_bass_array', start + 1)).toBe(true);
    if (refresh) b.refreshFromStorage(start + 2);
    expect(b.purchaseUpgradeWithIons('angled_bass_array', start + 3)).toBe(false);
    expect(b.purchaseUpgradeWithIons('hydro_sonic_pulse', start + 4)).toBe(false);
    expect(unlocked).toHaveBeenCalledTimes(1);
    expect(open().getSave()).toMatchObject({ fluorideIons: 150, unlockedUpgrades: ['angled_bass_array'] });
  });

  it('never publishes a dropped debit, idle claim or treat and permits a retry', () => {
    const { a, open, storage, bus } = tabs(250);
    const emitted = vi.fn();
    bus.on('upgrade:unlocked', emitted);
    bus.on('save:updated', emitted);
    const write = storage.setItem;
    storage.setItem = () => {};
    const before = structuredClone(a.getSave());
    expect(a.purchaseUpgradeWithIons('angled_bass_array', start + 1)).toBe(false);
    expect(a.claimIdleIons(start + 2)).toBe(0);
    expect(a.feedTreat(start + 3)).toBeNull();
    expect(a.getSave()).toEqual(before);
    expect(emitted).not.toHaveBeenCalled();
    storage.setItem = write;
    expect(a.purchaseUpgradeWithIons('angled_bass_array', start + 4)).toBe(true);
    expect(open().getSave().fluorideIons).toBe(150);
  });

  it.each([[600_000, 13], [3_600_000, 18]])('replays elapsed time against the stored claim after %i ms', (elapsed, ions) => {
    const { a, b, open } = tabs();
    const now = start + elapsed;
    for (const s of [a, b]) CompanionArchSim.reconcileOfflineElapsed(s.getSave().companion, now);
    expect(a.claimIdleIons(now)).toBe(ions);
    b.refreshFromStorage(now + 1);
    expect(b.getSave().companion.unclaimedIdleIons).toBe(0);
    expect(b.claimIdleIons(now + 2)).toBe(0);
    b.flushIfChanged(now + 3);
    expect(open().getSave().fluorideIons).toBe(ions);
    expect(b.claimIdleIons(now + 600_000)).toBe(1);
    expect(open().getSave().fluorideIons).toBe(ions + 1);
  });

  it('never resurrects a claimed balance after several rounded local ticks', () => {
    const { a, b, open } = tabs();
    for (const minute of [10, 20]) CompanionArchSim.reconcileOfflineElapsed(b.getSave().companion, start + minute * 60_000);
    expect(a.claimIdleIons(start + 1_200_000)).toBe(14);
    CompanionArchSim.reconcileOfflineElapsed(b.getSave().companion, start + 1_800_000);
    b.refreshFromStorage(start + 1_800_001);
    expect(b.claimIdleIons(start + 1_800_002)).toBe(1);
    expect(open().getSave().fluorideIons).toBe(15);
  });

  it('never reports a new best or payment when the last generation read fails', () => {
    const { a, open, storage } = tabs();
    const guard = new ActiveStageGuard();
    const token = guard.begin(a, start);
    const read = storage.getItem;
    storage.getItem = key => {
      if (key === SAVE_GENERATION_KEY) {
        storage.getItem = read;
        throw new Error('storage unavailable');
      }
      return read(key);
    };
    const outcome = completeGuardedStageMission({
      guard, token, saveSys: a, mode: 'ARCADE', worldId: 'world_1', won: true, breakdown: win,
      historyNoteIds: [], nowMs: start + 3,
    }, ['world_1']);
    expect(outcome).toBeNull();
    expect(open().getSave()).toMatchObject({ fluorideIons: 0, totalBrushStamps: 0 });
  });

  it('replays the city on a brush that lands between the final guard and the write and refuses a repeated finish', () => {
    const { a, b, open, storage } = tabs();
    const guard = new ActiveStageGuard();
    const token = guard.begin(a, start);
    const read = storage.getItem;
    let reads = 0;
    storage.getItem = (key) => {
      const result = read(key);
      if (key === SAVE_STORAGE_KEY && ++reads === 2) {
        storage.getItem = read;
        b.commitBrushReward(s => HabitBank.completeBrushAlong(s, {
          withFlossBonus: false, date: new Date(start + 2),
        }), () => {}, start + 2);
      }
      return result;
    };
    const finish = () => completeGuardedStageMission({
      guard, token, saveSys: a, mode: 'ARCADE', worldId: 'world_1', won: true, breakdown: win,
      historyNoteIds: [], nowMs: start + 3,
    }, ['world_1']);
    expect(finish()).not.toBeNull();
    expect(finish()).toBeNull();
    expect(open().getSave()).toMatchObject({ fluorideIons: 110, totalBrushStamps: 2, worlds: { world_1: { timesCleared: 1 } } });
  });

  it('keeps a payment that arrived after a profile read but before the profile write', () => {
    const { a, b, storage, open, bus } = tabs();
    vi.stubGlobal('window', { localStorage: storage });
    b.getSave().playerProfile.displayName = 'Maple';
    const read = storage.getItem;
    storage.getItem = key => {
      const value = read(key);
      if (key === SAVE_STORAGE_KEY) {
        storage.getItem = read;
        expect(settleBrush(a, bus, { sessionId: 'concurrent-profile', fullBrush: true,
          withFlossBonus: true, withMouthwashBonus: false, rinseStepOff: false,
          stageEndedAtMs: start + 1 }, start + 1)?.ionsAwarded).toBe(75);
      }
      return value;
    };
    b.save(b.getSave(), start + 2);
    expect(open().getSave()).toMatchObject({ playerProfile: { displayName: 'Maple' },
      fluorideIons: 75, totalBrushStamps: 1, localPaidBrushIds: ['concurrent-profile'] });
  });

  it('retains a paid receipt while an undeletable note survives more than 20 later sessions', async () => {
    const { a, bus, storage, open } = tabs();
    vi.stubGlobal('window', { localStorage: storage });
    const note = { sessionId: 'stuck-payment', fullBrush: true, brushedSec: 120, flossDone: true,
      rinseStepOff: false, brushingEndedAtMs: start, stageEndedAtMs: start };
    const key = PENDING_BRUSH_KEY + '.' + note.sessionId;
    const original = storage.removeItem;
    storage.removeItem = k => { if (k !== key) original(k); };
    storage.setItem(key, JSON.stringify(note));
    for (let i = 0; i <= 21; i++) {
      settleBrush(a, bus, { ...note, sessionId: i === 0 ? note.sessionId : 'newer-' + i,
        withFlossBonus: true, withMouthwashBonus: false }, start + i);
    }
    clearBrushNotes(); // reset the transient deduplication state
    storage.removeItem = original;
    expect(storage.getItem(key)).toBeTruthy();
    const b = open();
    expect(b.getSave().localPaidBrushIds).toContain(note.sessionId);
    const before = b.getSave().saveRevision;
    expect(await recoverPendingBrush(b, bus, start + 1000)).toBeNull();
    expect(storage.getItem(key)).toBeNull();
    expect(open().getSave().saveRevision).toBe(before);
  });

  it('rejects an action queued before erase, even if the new wallet is funded', async () => {
    const { a, b, open } = tabs(250);
    const previous = b.currentEraseId(start);
    let grant!: () => void;
    const locks = { request: vi.fn((name, _options, fn) => new Promise(resolve => { grant = () => resolve(fn({ name })); })) };
    vi.stubGlobal('window', { navigator: { locks } });
    const buy = withSaveWrite(() => b.purchaseUpgradeWithIons('angled_bass_array', start + 4, previous), () => false);
    expect(locks.request.mock.calls[0][0]).toBe(SAVE_WRITE_LOCK);
    // A writer outside the queue replaces this generation while the click waits.
    vi.unstubAllGlobals();
    a.resetToFreshSave(start + 1);
    a.getSave().fluorideIons = 250;
    a.save(a.getSave(), start + 2);
    b.refreshFromStorage(start + 3);
    grant();
    expect(await buy).toBe(false);
    expect(open().getSave()).toMatchObject({ fluorideIons: 250, unlockedUpgrades: [] });
  });

  it('does not bypass a refused write lock or replay a completed mutation', async () => {
    const write = vi.fn(() => 42);
    vi.stubGlobal('window', { navigator: { locks: { request: () => Promise.reject(new Error('refused')) } } });
    expect(await withSaveWrite(write, () => 0)).toBe(0);
    expect(write).not.toHaveBeenCalled();
  });

  it('recovers two crashed sessions independently, skips a live timer and removes every note on erase', async () => {
    const { storage, a, open, bus } = tabs();
    const held = new Set<string>();
    const locks = {
      async request(name: string, _options: unknown, callback: (lock: unknown) => unknown) {
        if (held.has(name)) return callback(null);
        held.add(name);
        try { return await callback({ name }); } finally { held.delete(name); }
      },
    };
    vi.stubGlobal('window', { localStorage: storage, navigator: { locks } });
    vi.stubGlobal('navigator', { locks });
    const startNote = (sessionId: string) => holdBrushLock(() => writePendingBrush({
      sessionId, brushedSec: 120, brushingEndedAtMs: start, stageEndedAtMs: start,
      fullBrush: true, flossDone: false, rinseStepOff: false,
    }), sessionId);
    const end1 = startNote('timer-one');
    const end2 = startNote('timer-two');
    expect(held.size).toBe(2);
    end1();
    await Promise.resolve();
    await recoverPendingBrush(a, bus, start + 1);
    expect(open().getSave().totalBrushStamps).toBe(1);
    expect(storage.getItem(PENDING_BRUSH_KEY + '.timer-two')).toBeTruthy();
    end2();
    await Promise.resolve();
    await recoverPendingBrush(a, bus, start + 2);
    expect(open().getSave().totalBrushStamps).toBe(2);
    expect(decodeSaveFromText(a.exportSyncCode(), start + 3)).not.toHaveProperty('localPaidBrushIds');
    // Simulate a committed primary with stale side keys after interruption.
    clearBrushNotes();
    startNote('timer-one')();
    await Promise.resolve();
    await recoverPendingBrush(open(), bus, start + 4);
    expect(open().getSave().totalBrushStamps).toBe(2);
    const end3 = startNote('timer-three');
    a.resetToFreshSave(start + 5);
    expect(storage.getItem(PENDING_BRUSH_KEY + '.timer-three')).toBeNull();
    expect(open().getSave().localPaidBrushIds).toBeUndefined();
    end3();
  });
});
