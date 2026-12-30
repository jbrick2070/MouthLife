/**
 * A brush the page never got to finish is kept, as in the native app (`AppCoordinator`:
 * `PendingBrush`, `checkpointBrushing`, `finishPendingBrush`). The brush screen writes a note to
 * the device while it runs; the next start pays it quietly, before Home shows. On Android the
 * system often ends a backgrounded app, so this matters most there.
 *
 * The note lives outside the save, under the native app's name, so Sync Codes are unchanged. Every
 * way a brush ends (finished, Home, a Start card left up, Done / Skip, the note paid at the next
 * start) is paid by `settleBrush`, the one place a brush is paid, once per brush.
 *
 * In a browser each timer holds a session lock and writes its own note. Recovery tries each
 * lock without waiting, skipping live timers. Older single-slot notes retain their original
 * lock. Single-Activity hosts recover synchronously from the one slot; a brush that finds it taken
 * by one whose payment the store refused writes beside it, so neither is lost while there is room. A separate short
 * write lock serializes actual payments with purchases and mission rewards.
 */
import { addingBrushTime, reminderTimeMs } from '../../config/brushDays';
import * as diary from '../diagnostics/testDiary';
import type { EventBus } from '../EventBus';
import { isNativeApp } from '../nativePlatform';
import { HabitBank, brushRewardDay } from './HabitBank';
import type { SaveSystem } from './SaveSystem';
import { webLocks, withSaveWrite } from './saveWrite';
import { RECENT_PHONE_BRUSHES, ROOT_ERASE_ID, eraseIdOf, watchFullBrushTimes } from './watchLocal';
import type { MouthLifeSaveV2 } from '../types';

/** The native app's name for the same note (UserDefaults there). */
export const PENDING_BRUSH_KEY = 'mouthlife.pacer.pendingBrush';
/** The brushes paid lately, by session id, so none is ever paid twice. */
export const PAID_BRUSH_SESSIONS_KEY = 'mouthlife.pacer.paidBrushSessions';
/** How many paid brushes are remembered. */
export const PAID_BRUSH_SESSIONS_KEPT = RECENT_PHONE_BRUSHES;
/**
 * When this device's recent full brushes ended, as wall times (`brushesCountedToday`): not in the
 * save or the Sync Code.
 */
export const FULL_BRUSH_TIMES_KEY = 'mouthlife.pacer.fullBrushTimes';
/** The Web Lock held by the brush running in a tab. */
export const BRUSH_LOCK_NAME = 'mouthlife-brush';

/** A brush not yet paid: the native `PendingBrush`, with times in wall-clock milliseconds. */
export interface PendingBrush {
  sessionId: string;
  /** Seconds really brushed (at most the 2 minutes). */
  brushedSec: number;
  /** When brushing ended (or, mid-brush, when the note was written). */
  brushingEndedAtMs: number;
  /** When the last stage that ran ended: the brush is paid on that day. */
  stageEndedAtMs: number;
  fullBrush: boolean;
  flossDone: boolean;
  /** True only after the rinse finishes and before its payment is accepted. */
  rinseDone?: boolean;
  rinseStepOff: boolean;
  /**
   * The erase id of the save the brush ran on (absent: root, and every note written before this
   * field). The next start pays the note only into a save of that lineage (state table §3.3).
   */
  eraseId?: string;
}

/** The note's `eraseId` for a brush running on `save`: absent for the root lineage. */
export function noteEraseId(save: Pick<MouthLifeSaveV2, 'localEraseId'>): string | undefined {
  const id = eraseIdOf(save);
  return id === ROOT_ERASE_ID ? undefined : id;
}

// --------------------------------------------------------------- storage (never throws)

function readKey(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** False when storage is blocked or full: nothing outlives this visit. */
function writeKey(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing stored to clear.
  }
}

const SESSION_PREFIX = PENDING_BRUSH_KEY + '.';

function noteKey(sessionId?: string): string {
  try {
    if (sessionId && typeof window.localStorage.key === 'function') {
      if (webLocks()) return SESSION_PREFIX + sessionId;
      const unpaid = readPendingBrush();
      if (unpaid && unpaid.sessionId !== sessionId) return SESSION_PREFIX + sessionId;
    }
  } catch { /* Blocked storage cannot keep a checkpoint. */ }
  return PENDING_BRUSH_KEY;
}

function noteLock(key: string): string {
  return key === PENDING_BRUSH_KEY ? BRUSH_LOCK_NAME : BRUSH_LOCK_NAME + ':' + key.slice(SESSION_PREFIX.length);
}

/** Take a snapshot before deleting any keys. Old single-slot notes remain recoverable. */
function noteKeys(): string[] {
  const keys = [PENDING_BRUSH_KEY];
  const store = window.localStorage;
  if (typeof store.key === 'function') {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(SESSION_PREFIX)) keys.push(key);
    }
  }
  return keys;
}

/** The note, or null when there is none or it cannot be read. */
export function readPendingBrush(key = PENDING_BRUSH_KEY): PendingBrush | null {
  return parseNote(readKey(key));
}

function parseNote(raw: string | null): PendingBrush | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<PendingBrush> | null;
    if (
      !p ||
      typeof p.sessionId !== 'string' ||
      !p.sessionId ||
      p.sessionId.length > 64 ||
      typeof p.brushedSec !== 'number' ||
      !Number.isFinite(p.brushedSec) ||
      typeof p.brushingEndedAtMs !== 'number' ||
      typeof p.stageEndedAtMs !== 'number' ||
      typeof p.fullBrush !== 'boolean' ||
      typeof p.flossDone !== 'boolean' ||
      (p.rinseDone !== undefined && typeof p.rinseDone !== 'boolean') ||
      typeof p.rinseStepOff !== 'boolean' ||
      (p.eraseId !== undefined && (typeof p.eraseId !== 'string' || !p.eraseId || p.eraseId.length > 64))
    ) {
      return null;
    }
    return p as PendingBrush;
  } catch {
    return null;
  }
}

export function writePendingBrush(note: PendingBrush): void {
  const key = noteKey(note.sessionId);
  const text = JSON.stringify(note);
  if (writeKey(key, text) || key === PENDING_BRUSH_KEY || webLocks()) return;
  // A full store has no room for a second note: a full brush takes the place of a good try, which is worth less.
  if (note.fullBrush && readPendingBrush()?.fullBrush === false) writeKey(PENDING_BRUSH_KEY, text);
}

/** Clears the note; with `sessionId`, only if it is that brush's (another tab's stays). */
export function clearPendingBrush(sessionId?: string): void {
  if (sessionId !== undefined) {
    removeKey(SESSION_PREFIX + sessionId);
    if (readPendingBrush()?.sessionId !== sessionId) return;
  }
  removeKey(PENDING_BRUSH_KEY);
}

/** Brushes paid on this page, for when storage refuses to keep the list. */
const paidThisVisit = new Set<string>();

export function readPaidBrushSessions(): string[] {
  try {
    const list: unknown = JSON.parse(readKey(PAID_BRUSH_SESSIONS_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function wasBrushSessionPaid(sessionId: string): boolean {
  return paidThisVisit.has(sessionId) || readPaidBrushSessions().includes(sessionId);
}

// If note deletion fails, its receipt is still needed even after 20 later payments.
// Trim only when storage confirms the old session has no pending note.
function keepSessionReceipts(ids: string[]): string[] {
  const cutoff = ids.length - RECENT_PHONE_BRUSHES;
  if (cutoff <= 0) return ids;
  try {
    const store = window.localStorage;
    const shared = parseNote(store.getItem(PENDING_BRUSH_KEY))?.sessionId;
    return ids.filter((id, i) => i >= cutoff || id === shared || store.getItem(SESSION_PREFIX + id) !== null);
  } catch {
    return ids;
  }
}

function markBrushSessionPaid(sessionId: string): void {
  paidThisVisit.add(sessionId);
  const list = readPaidBrushSessions().filter((id) => id !== sessionId);
  list.push(sessionId);
  writeKey(PAID_BRUSH_SESSIONS_KEY, JSON.stringify(list.slice(-PAID_BRUSH_SESSIONS_KEPT)));
}

export function readFullBrushTimes(): number[] {
  try {
    const list: unknown = JSON.parse(readKey(FULL_BRUSH_TIMES_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((t): t is number => typeof t === 'number' && Number.isFinite(t)) : [];
  } catch {
    return [];
  }
}

/**
 * The reminders' brush times: this device's phone brushes and the watch brushes the save paid
 * (`localWatchAnswers`), sorted, each time once.
 */
export function readReminderBrushTimes(save: MouthLifeSaveV2): number[] {
  return [...new Set([...readFullBrushTimes(), ...watchFullBrushTimes(save)])].sort((a, b) => a - b);
}

/**
 * Erase Save: the note, the list of paid brushes and the full-brush times go with the save, at the
 * reset itself, before the fresh save is written (`SaveSystem.resetToFreshSave`).
 */
export function clearBrushNotes(): boolean {
  paidThisVisit.clear();
  let keys: string[];
  try {
    if (typeof window === 'undefined') return true;
    keys = noteKeys();
  } catch {
    return false;
  }
  for (const key of keys) removeKey(key);
  removeKey(PAID_BRUSH_SESSIONS_KEY);
  removeKey(FULL_BRUSH_TIMES_KEY);
  // A failed read cannot confirm that no brush records remain.
  try {
    return [...keys, PAID_BRUSH_SESSIONS_KEY, FULL_BRUSH_TIMES_KEY]
      .every((key) => !window.localStorage.getItem(key));
  } catch {
    return false;
  }
}

/** A new id for a brush (the native app's `pacerSessionId`). */
export function newBrushSessionId(): string {
  try {
    const id = globalThis.crypto?.randomUUID?.();
    if (id) return id;
  } catch {
    // Not a secure page: made up below.
  }
  return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// --------------------------------------------------------------- the one way a brush is paid

/** What a brush earns, as `HabitBank.completeBrushAlong` says. */
export type BrushSettlement = ReturnType<typeof HabitBank.completeBrushAlong>;

export interface SettleBrushInput {
  sessionId: string;
  withFlossBonus: boolean;
  withMouthwashBonus: boolean;
  fullBrush: boolean;
  rinseStepOff: boolean;
  /** When the last stage that ran ended: the reward day (`brushRewardDay`). */
  stageEndedAtMs: number;
  /** When the brushing itself ended, if known: for the reminders' day count (`reminderTimeMs`). */
  brushingEndedAtMs?: number;
  /** Pay only into a save of this erase lineage (the unfinished-brush note). */
  eraseId?: string;
}

/** One payment at a time, phone or watch (`settleBrush`, `SaveSystem.settleWatchBrush`). */
let settling = false;

/** Takes the one payment flag; false if a payment is under way. */
export function beginSettling(): boolean {
  if (settling) return false;
  settling = true;
  return true;
}

export function endSettling(): void {
  settling = false;
}

/**
 * Pays a brush on the day its last stage ended, then emits 'pacer:complete'. A failed save leaves
 * the note available for recovery. Returns null if the brush was already paid, another payment is
 * under way, or this payment cannot be written.
 */
export function settleBrush(
  saveSys: SaveSystem,
  bus: EventBus,
  brush: SettleBrushInput,
  nowMs = Date.now()
): BrushSettlement | null {
  if (settling) return null;
  const owner = brush.eraseId ?? eraseIdOf(saveSys.getSave());
  if (saveSys.currentEraseId(nowMs) !== owner) return null;
  if (wasBrushSessionPaid(brush.sessionId) || saveSys.getSave().localPaidBrushIds?.includes(brush.sessionId)) {
    clearPendingBrush(brush.sessionId);
    return null;
  }
  settling = true;
  try {
    const now = new Date(nowMs);
    // A brush found the next morning does not use one of today's full rewards.
    const rewardDay = brushRewardDay(new Date(brush.stageEndedAtMs), now);
    const outcome = saveSys.commitBrushReward(
      (save) => {
        // A crash between the primary write and note deletion must not award the same brush twice.
        if (save.localPaidBrushIds?.includes(brush.sessionId)) return null;
        save.localPaidBrushIds = keepSessionReceipts([...(save.localPaidBrushIds ?? []), brush.sessionId]);
        return HabitBank.completeBrushAlong(save, {
          withFlossBonus: brush.withFlossBonus,
          withMouthwashBonus: brush.withMouthwashBonus,
          fullBrush: brush.fullBrush,
          rinseStepOff: brush.rinseStepOff,
          date: now,
          rewardDay,
        });
      },
      () => {
        markBrushSessionPaid(brush.sessionId);
        clearPendingBrush(brush.sessionId);
        // Home reads the reminder time as soon as it hears of the new save.
        if (brush.fullBrush) {
          const time = reminderTimeMs(brush.brushingEndedAtMs ?? brush.stageEndedAtMs, rewardDay.getTime());
          writeKey(FULL_BRUSH_TIMES_KEY, JSON.stringify(addingBrushTime(time, readFullBrushTimes())));
        }
      },
      nowMs,
      owner
    );
    if (!outcome) return null;
    bus.emit('pacer:complete', {
      withFlossBonus: brush.withFlossBonus,
      withMouthwashBonus: brush.withMouthwashBonus,
      ionsAwarded: outcome.ionsAwarded,
      stampAwarded: outcome.stampAwarded,
    });
    return outcome;
  } finally {
    settling = false;
  }
}

// --------------------------------------------------------------- the lock and the next start

interface LockManagerLike {
  request(
    name: string,
    options: { mode?: 'exclusive' | 'shared'; ifAvailable?: boolean },
    callback: (lock: unknown) => unknown
  ): Promise<unknown>;
}

function brushLocks(): LockManagerLike | null {
  // Single-Activity native builds (Capacitor Android) have no sibling tabs sharing storage; skip
  // async Web Locks so cold-start recovery settles synchronously before Home mounts.
  if (isNativeApp()) return null;
  try {
    const locks = (globalThis.navigator as (Navigator & { locks?: LockManagerLike }) | undefined)?.locks;
    return locks && typeof locks.request === 'function' ? locks : null;
  } catch {
    return null;
  }
}

/**
 * The brushes on this screen, on Android, which has no brush lock: a recovery that comes late (the watch journal could
 * not be read at the start) must not pay one that is still running, as a good try, and leave its real end unpaid.
 */
const runningHere = new Set<string>();

/**
 * Brushing starts at once, but only the lock holder can use the shared note. If a previous
 * holder crashed or couldn't save, keep its note for the next recovery. A tab that finishes
 * while queued must not start writing when the lock eventually arrives.
 */
export function holdBrushLock(onReady: () => void = () => {}, sessionId?: string): () => void {
  const key = noteKey(sessionId);
  const locks = brushLocks();
  if (!locks) {
    const running = isNativeApp() ? sessionId : undefined;
    if (running) runningHere.add(running);
    onReady();
    return () => {
      if (running) runningHere.delete(running);
    };
  }
  let ready: (() => void) | null = onReady;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    void locks.request(noteLock(key), { mode: 'exclusive' }, (lock) => {
      if (!lock || !ready || readPendingBrush(key)) return;
      ready();
      return held;
    }).catch(() => {});
  } catch {
    // The lock was refused. The timer still runs, without touching another tab's note.
  }
  return () => {
    ready = null;
    release();
  };
}

/** Only completed stages count. A legacy or in-progress rinse has no rinseDone flag. */
function payNote(saveSys: SaveSystem, bus: EventBus, key: string, nowMs = Date.now()): BrushSettlement | null {
  // Read here, under the lock: an Erase Save or another tab may have changed it meanwhile.
  const raw = readKey(key);
  if (raw === null) return null;
  const note = parseNote(raw);
  if (!note || (key !== PENDING_BRUSH_KEY && key !== SESSION_PREFIX + note.sessionId)) {
    if (readKey(key) === raw) removeKey(key);
    return null;
  }
  if (runningHere.has(note.sessionId)) return null;
  // A note from another erase lineage (an Erase Save came between) is dropped unpaid.
  const lineage = note.eraseId ?? ROOT_ERASE_ID;
  if (saveSys.currentEraseId(nowMs) !== lineage) {
    clearPendingBrush(note.sessionId);
    return null;
  }
  const paid = settleBrush(
    saveSys,
    bus,
    {
      sessionId: note.sessionId,
      withFlossBonus: note.flossDone,
      withMouthwashBonus: note.rinseDone === true,
      fullBrush: note.fullBrush,
      rinseStepOff: note.rinseStepOff,
      stageEndedAtMs: note.stageEndedAtMs,
      brushingEndedAtMs: note.brushingEndedAtMs,
      eraseId: lineage,
    },
    nowMs
  );
  if (paid) diary.unfinishedBrushPaid(note.brushedSec, note.fullBrush);
  return paid;
}

/**
 * At the next start: a brush the last visit left unfinished (closed, or ended by the system, mid-
 * brush or on a Start card) is paid now, quietly, with what was done (native `finishPendingBrush`).
 * A brush still running in another tab holds the lock, and its note is left alone.
 */
export async function recoverPendingBrush(saveSys: SaveSystem, bus: EventBus, nowMs?: number): Promise<BrushSettlement | null> {
  if (saveSys.isPersistenceSuspended()) return null;
  let keys: string[];
  try {
    keys = noteKeys().filter((key) => readKey(key) !== null);
  } catch {
    return null;
  }
  const locks = brushLocks();
  let last: BrushSettlement | null = null;
  for (const key of keys) {
    try {
      const pay = () => payNote(saveSys, bus, key, nowMs);
      // Always take the note lock first. No path waits for a timer while owning the wallet.
      const result = locks
        ? await locks.request(noteLock(key), { mode: 'exclusive', ifAvailable: true },
            (lock) => lock ? withSaveWrite(pay, () => null) : null) as BrushSettlement | null
        : pay();
      if (result) last = result;
    } catch {
      // Leave the note for recovery if this lock was refused.
    }
  }
  return last;
}
