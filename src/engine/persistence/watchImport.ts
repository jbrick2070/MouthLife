/**
 * The phone's settlement of watch brushes (docs/wearos-plan.md §3.4, §10 W2a; the rules and every
 * row in docs/wearos-settlement-state-table.md, frozen as tests/fixtures/watchSettlement.json).
 *
 * The native journal (W5: `WatchJournal`, behind the Capacitor plugin) holds what the watch sent:
 * received records, the answers given, the erase boundary. This page reads a snapshot of it, puts
 * its own erase identity in line with the journal's (§3.2), pays each record once into the save
 * (`SaveSystem.settleWatchBrush`, synchronous, under the one payment flag) and then tells the
 * journal the answer; the journal alone allocates seqs and puts the acks.
 *
 * Every journal call is awaited only between records, never under the payment flag. A journal that
 * cannot be read (`X`) stops the pass: it is never treated as empty. Every failure leaves things as
 * they were for the next start or drain, which repeats the whole pass from a fresh snapshot.
 *
 * Builds without a journal (web, Windows, Android before W5) still carry the erase identity: the
 * start adopts the save's own lineage and reconciles the kept copies, then pays the unfinished-brush
 * note as before.
 */
import type { EventBus } from '../EventBus';
import { readIncludeRinse } from './pacerPrefs';
import { recoverPendingBrush } from './pendingBrush';
import { eraseIdentityFor, type EraseIdentity, type SaveSystem, type WatchSettleResult } from './SaveSystem';
import type { LocalWatchAnswer } from '../types';
import { decodeWatchBrushRecord, sameWatchAnswer, ZERO_WATCH_ANSWER, type WatchAnswer } from './watchRecord';

/** One journal entry as the snapshot gives it (state table §1: R, A, T(a), Tu). */
export interface WatchJournalEntry {
  id: string;
  /** Append order, from the journal's own counter. */
  n: number;
  /** The phone's clock at append, in seconds: retention runs from it. */
  receivedAtSec: number;
  /** The record's wire map (absent once terminal). */
  record?: Record<string, unknown>;
  answer?: WatchAnswer;
  seq?: number;
  /** Made terminal by an erase: delivered, never paid. */
  terminal?: true;
  /** Terminal with no answer yet (`Tu`): the next drain answers it. */
  unresolved?: true;
}

export interface WatchJournalSnapshot {
  eraseId: string;
  seenEraseIds: string[];
  cutoffMs: number;
  /** The last append number given out. */
  lastN: number;
  entries: WatchJournalEntry[];
}

/** `watchErased` (state table §3.1). */
export interface WatchErasedArgs {
  id: string;
  superseded: string[];
  cutoffMs: number;
  upToN?: number;
  /** The save's stored answers for the journal's ids: they win over the journal's own. */
  answers: Record<string, WatchAnswer>;
  /** Erase step 2: every entry present becomes terminal. A retry (false) uses `upToN` or the date. */
  atOnce: boolean;
}

/** The native journal as this page sees it. Every method may throw (the journal reads `X`). */
export interface WatchJournalPort {
  snapshot(): Promise<WatchJournalSnapshot>;
  /** Refused (`ok: false`) unless `eraseId` is the journal's current one. */
  answered(args: { id: string; answer: WatchAnswer; eraseId: string }): Promise<{ ok: boolean }>;
  erased(args: WatchErasedArgs): Promise<'applied' | 'agreed' | 'superseded'>;
  /** Binds a kept copy's capture token to the journal's current erase id (once); the bound id. */
  bindCapture(token: string): Promise<string>;
}

/** What a settlement did with one id. */
export type WatchSettledKind = 'paid' | 'stored' | 'zero' | 'redelivered' | 'resolved';

export interface WatchSettlementOptions {
  saveSys: SaveSystem;
  bus: EventBus;
  /** The native journal, or null on a build without one. */
  journal: WatchJournalPort | null;
  /** Whether the rinse step is on (Apple's `rinseAllowed`); default the player's setting. */
  includeRinse?: () => boolean;
  /**
   * Erase Save with a given identity; true when the fresh save reached storage. The app passes the
   * whole `eraseBackToFirstLaunch`; the default erases the save and its kept copies only.
   */
  eraseBack?: (identity: EraseIdentity) => boolean;
  now?: () => number;
  onSettled?: (id: string, kind: WatchSettledKind) => void;
  /** Pays the unfinished phone brush (default `recoverPendingBrush`). */
  recoverPhoneBrush?: () => Promise<unknown>;
}

type PassEnd = 'done' | 'stop' | 'restart' | 'rerun';
type Reconciled = 'settle' | 'stop' | 'restart';

/** Passes one drain may start over (a stale snapshot, a refused answer) before it waits. */
const MAX_PASSES = 5;

const wire = (a: WatchAnswer): WatchAnswer => ({ ions: a.ions, stamp: a.stamp, full: a.full });

export class WatchSettlement {
  private readonly saveSys: SaveSystem;
  private readonly bus: EventBus;
  private readonly journal: WatchJournalPort | null;
  private readonly includeRinse: () => boolean;
  private readonly eraseBackFn: (identity: EraseIdentity) => boolean;
  private readonly now: () => number;
  private readonly onSettled: (id: string, kind: WatchSettledKind) => void;
  private readonly recoverPhoneBrush: () => Promise<unknown>;

  private running: Promise<void> | null = null;
  private rerun = false;
  private erasing = false;

  constructor(options: WatchSettlementOptions) {
    this.saveSys = options.saveSys;
    this.bus = options.bus;
    this.journal = options.journal;
    this.includeRinse = options.includeRinse ?? readIncludeRinse;
    this.now = options.now ?? Date.now;
    this.eraseBackFn =
      options.eraseBack ??
      ((identity) => {
        this.saveSys.eraseSaveAndKeptCopies(this.now(), identity);
        return this.saveSys.freshSaveStored();
      });
    this.onSettled = options.onSettled ?? (() => {});
    this.recoverPhoneBrush = options.recoverPhoneBrush ?? (() => recoverPendingBrush(this.saveSys, this.bus));
  }

  /** True between an erase's first journal call and its fresh save (I4: nothing settles then). */
  isErasing(): boolean {
    return this.erasing;
  }

  /**
   * At every start, after `load`: snapshot → erase reconciliation → kept copies → the phone's
   * unfinished brush → answered-but-lost entries → received entries (state table §2).
   */
  start(): Promise<void> {
    return this.exclusive(() => this.startPass());
  }

  /**
   * A drain (a `watchRecords` event, a return to the app): the reconciliation and both groups again
   * from a fresh snapshot. Calls while one runs are folded into it: they get the same promise, and
   * it runs once more after the current pass.
   */
  drain(): Promise<void> {
    if (!this.journal || this.erasing) return Promise.resolve();
    return this.exclusive(() => this.passes());
  }

  /**
   * Erase Save (state table §7): the journal takes the boundary first (step 2), then the whole
   * erase runs with the same identity (step 3), whether or not the journal took it. Returns what
   * landed; a failed journal write is retried at every start (§3.2 rule 4).
   */
  async erase(): Promise<{ journal: boolean; save: boolean }> {
    const nowMs = this.now();
    if (!this.journal) {
      this.saveSys.watchEraseState(nowMs);
      return { journal: false, save: this.eraseBack(eraseIdentityFor(this.saveSys.getSave(), null, nowMs)) };
    }
    this.erasing = true;
    try {
      let snap: WatchJournalSnapshot | null = null;
      try {
        snap = await this.journal.snapshot();
      } catch {
        // No append bound: the retry uses the date test only (a stated limit).
      }
      this.saveSys.watchEraseState(nowMs);
      const identity = eraseIdentityFor(this.saveSys.getSave(), snap, nowMs);
      let journalTook = false;
      try {
        const result = await this.journal.erased({
          id: identity.id,
          superseded: identity.superseded,
          cutoffMs: identity.cutoffMs,
          ...(identity.upToN !== undefined ? { upToN: identity.upToN } : {}),
          answers: answersFor(identity.answers, snap),
          atOnce: true,
        });
        journalTook = result !== 'superseded';
      } catch {
        // The promise to erase comes first: the save is erased all the same (step 3).
      }
      return { journal: journalTook, save: this.eraseBack(identity) };
    } finally {
      this.erasing = false;
    }
  }

  // ------------------------------------------------------------------ passes

  private exclusive(run: () => Promise<void>): Promise<void> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    const running = (async () => {
      try {
        await run();
        while (this.rerun && this.journal) {
          this.rerun = false;
          await this.passes();
        }
      } catch {
        // A journal or storage failure ends the pass; the next start or drain repeats it.
      } finally {
        this.rerun = false;
        this.running = null;
      }
    })();
    this.running = running;
    return running;
  }

  private async startPass(): Promise<void> {
    const nowMs = this.now();
    if (!this.journal) {
      // No journal: the save keeps its own lineage; an unread default save adopts it.
      const state = this.saveSys.watchEraseState(nowMs);
      const adopted = !state.unknown || this.saveSys.adoptJournalErase({ eraseId: state.eraseId, cutoffMs: 0 }, nowMs);
      if (adopted) this.saveSys.reconcileKeptCopies(null, nowMs);
      await this.recoverPhoneBrush();
      return;
    }
    // The start's own work (kept copies, then the phone's note) runs in the first pass that gets
    // past reconciliation: a pass that ends at an erase retry ('restart', E5 then E6) or at a failed
    // snapshot has not done it yet, and the note still comes before watch brushes (Q4; W6 review),
    // in this start's later passes or the next drain's.
    this.startWorkDone = false;
    try {
      await this.passes();
    } finally {
      // A journal that does not read must not cost the phone its own brush: the next brush would
      // write over the one note. It is paid as any phone brush is, into a save that knows its erase
      // lineage, and still before the watch brushes, which wait for the journal.
      if (!this.startWorkDone && !this.erasing && !this.saveSys.watchEraseState(nowMs).unknown) {
        await this.recoverPhoneBrush();
      }
    }
  }

  /** No start is owed its kept copies and phone note (true until a start pass begins). */
  private startWorkDone = true;

  private async passes(): Promise<void> {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const end = await this.onePass(!this.startWorkDone);
      if (end === 'rerun') this.rerun = true;
      if (end !== 'restart') return;
    }
  }

  /** One pass from a fresh snapshot. `atStart`: also the kept copies and the phone's note. */
  private async onePass(atStart: boolean): Promise<PassEnd> {
    const journal = this.journal!;
    let snap: WatchJournalSnapshot;
    try {
      snap = await journal.snapshot();
    } catch {
      return 'stop';
    }
    if (this.erasing) return 'stop';
    const reconciled = await this.reconcile(snap);
    if (reconciled !== 'settle') return reconciled;
    if (atStart) {
      await this.keptCopies(snap);
      await this.recoverPhoneBrush();
      this.startWorkDone = true;
    }
    const ids = new Set(snap.entries.map((e) => e.id));
    const byN = (a: WatchJournalEntry, b: WatchJournalEntry): number => a.n - b.n;
    // Answered-but-lost first, then received, each in append order (Q4, G9).
    for (const entry of snap.entries.filter((e) => e.answer).sort(byN)) {
      const end = await this.answeredEntry(entry, snap, ids);
      if (end !== 'done') return end;
    }
    for (const entry of snap.entries.filter((e) => !e.answer).sort(byN)) {
      const end = entry.terminal ? await this.unresolvedEntry(entry, snap) : await this.settleEntry(entry, snap, ids);
      if (end !== 'done') return end;
    }
    return 'done';
  }

  /** §3.2: by id only. */
  private async reconcile(snap: WatchJournalSnapshot): Promise<Reconciled> {
    const journal = this.journal!;
    const nowMs = this.now();
    const state = this.saveSys.watchEraseState(nowMs);
    if (this.saveSys.isPersistenceSuspended()) return 'stop';
    if (state.unknown) {
      // Rule 1: adopt the journal's id and cutoff in one write, erase nothing. The kept copy's
      // capture token is bound first, to the id being adopted (§3.4).
      if (state.capture !== undefined) await journal.bindCapture(state.capture);
      return this.saveSys.adoptJournalErase({ eraseId: snap.eraseId, cutoffMs: snap.cutoffMs }, nowMs) ? 'settle' : 'stop';
    }
    // Rule 2.
    if (state.eraseId === snap.eraseId) return 'settle';
    if (snap.seenEraseIds.includes(state.eraseId)) {
      // Rule 3: the save is behind or superseded: the whole erase again, with the journal's id and
      // cutoff (no clock: the cutoff is not moved to now).
      const identity = eraseIdentityFor(this.saveSys.getSave(), snap, nowMs, snap.eraseId);
      identity.cutoffMs = Math.max(snap.cutoffMs, state.cutoffMs);
      return this.eraseBack(identity) ? 'settle' : 'stop';
    }
    // Rule 4: the save's own erase never reached the journal: retry it, hold meanwhile.
    await journal.erased({
      id: state.eraseId,
      superseded: state.superseded,
      cutoffMs: state.cutoffMs,
      ...(state.upToN !== undefined ? { upToN: state.upToN } : {}),
      answers: answersFor(state.answers, snap),
      atOnce: false,
    });
    return 'restart';
  }

  /** §3.4, at start once the save is readable and adopted. */
  private async keptCopies(snap: WatchJournalSnapshot): Promise<void> {
    const token = this.saveSys.keptCopyCaptureToken();
    let boundId: string | undefined;
    if (token !== undefined) {
      try {
        boundId = await this.journal!.bindCapture(token);
      } catch {
        // No answer today: copy and token wait for the next start.
        return;
      }
    }
    this.saveSys.reconcileKeptCopies({ token, boundId, currentId: snap.eraseId }, this.now());
  }

  private eraseBack(identity: EraseIdentity): boolean {
    this.erasing = true;
    try {
      return this.eraseBackFn(identity);
    } finally {
      this.erasing = false;
    }
  }

  // ------------------------------------------------------------------ one entry

  /** The save's stored answers, or why there are none to use. */
  private storedAnswers(snap: WatchJournalSnapshot): LocalWatchAnswer[] | PassEnd {
    if (this.erasing) return 'stop';
    const nowMs = this.now();
    const answers = this.saveSys.readWatchAnswers(snap.eraseId, nowMs);
    if (answers) return answers;
    return this.saveSys.currentEraseId(nowMs) !== snap.eraseId ? 'restart' : 'stop';
  }

  /** An answered entry (`A`, `T(a)`): compare with the save; re-pay an answer the save lost. */
  private async answeredEntry(entry: WatchJournalEntry, snap: WatchJournalSnapshot, ids: ReadonlySet<string>): Promise<PassEnd> {
    const answers = this.storedAnswers(snap);
    if (!Array.isArray(answers)) return answers;
    const stored = answers.find((a) => a.id === entry.id);
    if (stored) {
      if (entry.answer && sameWatchAnswer(stored, entry.answer)) return 'done';
      // The save's answer is the truth: redeliver it under a new seq (N14b).
      return this.answer(entry.id, wire(stored), snap, 'redelivered');
    }
    // A terminal answer is delivered, never paid (I5).
    if (entry.terminal || !entry.record) return 'done';
    // Answered, but the save that held the payment was lost (N9, N11, N13): pay again.
    return this.settleEntry(entry, snap, ids);
  }

  /** `Tu`: answered with the save's stored answer, else zero; nothing written to the save. */
  private async unresolvedEntry(entry: WatchJournalEntry, snap: WatchJournalSnapshot): Promise<PassEnd> {
    const answers = this.storedAnswers(snap);
    if (!Array.isArray(answers)) return answers;
    const stored = answers.find((a) => a.id === entry.id);
    return this.answer(entry.id, stored ? wire(stored) : { ...ZERO_WATCH_ANSWER }, snap, 'resolved');
  }

  /** A received record (or a lost payment): settle it into the save, then answer it. */
  private async settleEntry(entry: WatchJournalEntry, snap: WatchJournalSnapshot, ids: ReadonlySet<string>): Promise<PassEnd> {
    if (this.erasing) return 'stop';
    const record = entry.record ? decodeWatchBrushRecord(entry.record) : null;
    if (!record || record.sessionId !== entry.id) return 'done';
    const result: WatchSettleResult = this.saveSys.settleWatchBrush(
      {
        record,
        snapshotEraseId: snap.eraseId,
        journalCutoffMs: snap.cutoffMs,
        journalIds: ids,
        rinseAllowed: this.includeRinse(),
      },
      this.now()
    );
    if (!result.ok) {
      switch (result.reason) {
        case 'busy':
          return 'rerun';
        case 'lineage':
        case 'generation':
          return 'restart';
        default:
          // Suspended, not durable, not adopted, or the write failed (G17): retried later.
          return 'stop';
      }
    }
    // The payment is in the save now, whatever happens to the answer.
    if (result.kind === 'paid') this.onSettled(entry.id, 'paid');
    const end = await this.answer(entry.id, wire(result.answer), snap, result.kind, true);
    if (result.kind === 'paid') {
      // After the answer (step 6); a failed answer is stored quietly at the next drain (G18).
      const inputs = result.inputs!;
      const reward = result.reward!;
      this.bus.emit('pacer:complete', {
        withFlossBonus: inputs.withFloss,
        withMouthwashBonus: inputs.withRinse,
        ionsAwarded: reward.ionsAwarded,
        stampAwarded: reward.stampAwarded,
      });
    }
    return end;
  }

  /**
   * Tells the journal an answer. A refusal (the journal's erase id moved) starts the pass over; a
   * failure stops it. `paying`: the settle already reported its kind (paid is reported after).
   */
  private async answer(
    id: string,
    answer: WatchAnswer,
    snap: WatchJournalSnapshot,
    kind: WatchSettledKind,
    paying = false
  ): Promise<PassEnd> {
    let ok: boolean;
    try {
      ok = (await this.journal!.answered({ id, answer, eraseId: snap.eraseId })).ok;
    } catch {
      return 'stop';
    }
    if (!(paying && kind === 'paid')) this.onSettled(id, kind);
    return ok ? 'done' : 'restart';
  }
}

/** The answers `watchErased` carries: those for the journal's ids (all of them without a snapshot). */
function answersFor(answers: readonly LocalWatchAnswer[], snap: WatchJournalSnapshot | null): Record<string, WatchAnswer> {
  const ids = snap ? new Set(snap.entries.map((e) => e.id)) : null;
  const out: Record<string, WatchAnswer> = {};
  for (const a of answers) if (!ids || ids.has(a.id)) out[a.id] = wire(a);
  return out;
}
