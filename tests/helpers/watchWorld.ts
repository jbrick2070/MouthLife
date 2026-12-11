/**
 * The world the Wear OS settlement fixtures run in (tests/fixtures/watchSettlement.json, W2a).
 *
 * The page is real: `SaveSystem`, `pendingBrush`, `watchImport`, `eraseBackToFirstLaunch`. Around
 * it are three-layer fakes, as docs/wearos-plan.md §6.2 asks:
 *
 * - **J**, the native journal (`FakeJournal`). It is also the reference model for W5's Java
 *   `WatchJournal`: every rule it follows here (append, retirement, seqs, erase boundary, capture
 *   bindings, the serial put/delete queue, both reconciles) is one W5 must follow.
 * - **V** and **D**, WebView `localStorage` as the process sees it and as it is on disk, key by key
 *   (`WebStorageLayers`). A kill keeps V; a power loss makes V what D holds; `flush` (optionally
 *   for some keys only) lets D catch up, so per-key rollback is written as "flush these keys, not
 *   those, then lose power", or with `rollback` to any earlier value of one key.
 * - **DI**, the Data Layer items, shared by the phone's journal and a small `FakeWatch` (outbox,
 *   last result, its own reconcile: the behaviour W4/W5's Kotlin carries).
 *
 * Steps (`do`): start, receive, drain, kill, powerLoss, flush, mark, rollback, watch, watchMany,
 * resend, watchSync, replayAck, item, erase, phoneBrush, setRinse, storedSave, copy, journal,
 * journalSet, journalAnswer, saveWriteFails, holdQueue, queueStep, releaseQueue, retire, advance,
 * timeZone, check. `use` expands a macro. See `World.step`.
 */
import { expect, vi } from 'vitest';
import { brushesCountedToday, dateKeyOf } from '../../src/config/brushDays';
import { EventBus } from '../../src/engine/EventBus';
import { writeIncludeRinse } from '../../src/engine/persistence/pacerPrefs';
import {
  FULL_BRUSH_TIMES_KEY,
  clearBrushNotes,
  PAID_BRUSH_SESSIONS_KEY,
  PENDING_BRUSH_KEY,
  noteEraseId,
  readReminderBrushTimes,
  recoverPendingBrush,
  settleBrush,
  writePendingBrush,
} from '../../src/engine/persistence/pendingBrush';
import {
  SAVE_GENERATION_KEY,
  SAVE_STORAGE_KEY,
  SAVE_UNREADABLE_COPY_KEY,
  SAVE_V1_COPY_KEY,
  SaveSystem,
  encodeSaveToSyncCode,
  readKeptCopy,
  readStoredSave,
  type EraseIdentity,
} from '../../src/engine/persistence/SaveSystem';
import {
  WatchSettlement,
  type WatchErasedArgs,
  type WatchJournalPort,
  type WatchJournalSnapshot,
} from '../../src/engine/persistence/watchImport';
import { LOCAL_SAVE_FIELDS, ROOT_ERASE_ID, eraseIdOf } from '../../src/engine/persistence/watchLocal';
import { decodeWatchAck, decodeWatchBrushRecord, encodeWatchAck, type WatchAnswer } from '../../src/engine/persistence/watchRecord';
import type { MouthLifeSaveV2 } from '../../src/engine/types';
import { eraseBackToFirstLaunch } from '../../src/ui/CompanionHubOverlay';

// ------------------------------------------------------------------ shared vocabulary

export type Step = Record<string, unknown> & { do?: string; use?: string };
export type Expect = Record<string, unknown>;

export const ANSWERS: Record<string, WatchAnswer> = {
  full100: { ions: 100, stamp: true, full: true },
  full75: { ions: 75, stamp: true, full: true },
  full50: { ions: 50, stamp: true, full: true },
  tip5: { ions: 5, stamp: false, full: false },
  zero: { ions: 0, stamp: false, full: false },
};

function answerOf(spec: unknown): WatchAnswer {
  if (typeof spec === 'string') {
    const a = ANSWERS[spec];
    if (!a) throw new Error(`unknown answer ${spec}`);
    return a;
  }
  return spec as WatchAnswer;
}

function sameAnswer(a: WatchAnswer | undefined, b: WatchAnswer | undefined): boolean {
  return !!a && !!b && a.ions === b.ions && a.stamp === b.stamp && a.full === b.full;
}

const KEY_ALIASES: Record<string, string> = {
  save: SAVE_STORAGE_KEY,
  generation: SAVE_GENERATION_KEY,
  note: PENDING_BRUSH_KEY,
  paid: PAID_BRUSH_SESSIONS_KEY,
  times: FULL_BRUSH_TIMES_KEY,
  unreadable: SAVE_UNREADABLE_COPY_KEY,
  v1: SAVE_V1_COPY_KEY,
};
const keyOf = (alias: string): string => KEY_ALIASES[alias] ?? alias;

const BRUSH_PREFIX = '/mouthlife/brush/';
const ACK_PREFIX = '/mouthlife/ack/';
const DAY_SEC = 86_400;
/** Journal retention (plan §3.4). */
const RETAIN_SEC = 30 * DAY_SEC;
const RETAIN_COUNT = 200;
const SEEN_MAX = 64;

/** A process ending: thrown into the page by the fakes; the page's later effects are ignored. */
class Kill extends Error {
  constructor() {
    super('process killed');
  }
}

// ------------------------------------------------------------------ V and D

interface StorageHandle {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(i: number): string | null;
  readonly length: number;
  clear(): void;
}

class WebStorageLayers {
  v = new Map<string, string>();
  d = new Map<string, string>();
  saveWriteFailures = { skip: 0, times: 0 };

  handle(page: Page, mode: 'normal' | 'noReadBack'): StorageHandle {
    const layers = this;
    return {
      getItem: (k) => layers.v.get(k) ?? null,
      setItem: (k, value) => {
        if (!page.alive) return;
        if (k === SAVE_STORAGE_KEY && (layers.saveWriteFailures.skip > 0 || layers.saveWriteFailures.times > 0)) {
          if (layers.saveWriteFailures.skip > 0) layers.saveWriteFailures.skip--;
          else {
            layers.saveWriteFailures.times--;
            throw new Error('QuotaExceededError');
          }
        }
        // A store that drops every write, while saying nothing: only a read-back can tell.
        if (mode === 'noReadBack') return;
        layers.v.set(k, String(value));
      },
      removeItem: (k) => {
        if (!page.alive || mode === 'noReadBack') return;
        layers.v.delete(k);
      },
      key: (i) => [...layers.v.keys()][i] ?? null,
      get length() {
        return layers.v.size;
      },
      clear: () => {
        if (page.alive) layers.v.clear();
      },
    };
  }

  flush(keys?: string[]): void {
    const all = keys ? keys.map(keyOf) : [...new Set([...this.v.keys(), ...this.d.keys()])];
    for (const k of all) {
      const value = this.v.get(k);
      if (value === undefined) this.d.delete(k);
      else this.d.set(k, value);
    }
  }

  powerLoss(): void {
    this.v = new Map(this.d);
  }

  /** Both layers of one key (an outside write, or a per-key rollback). */
  setBoth(key: string, value: string | null): void {
    for (const layer of [this.v, this.d]) {
      if (value === null) layer.delete(key);
      else layer.set(key, value);
    }
  }
}

// ------------------------------------------------------------------ DI

export interface DataItem {
  from: 'watch' | 'phone';
  data: Record<string, unknown>;
}

// ------------------------------------------------------------------ J: the journal (W5's model)

interface JEntry {
  id: string;
  n: number;
  receivedAtSec: number;
  record?: Record<string, unknown>;
  answer?: WatchAnswer;
  seq?: number;
  terminal?: true;
  unresolved?: true;
}

type QueueOp = { kind: 'put'; id: string } | { kind: 'delete'; id: string };
type JournalOp = 'snapshot' | 'answered' | 'erased' | 'bind';

/**
 * The phone's native journal (plan §3.4, state table §1-§3), as W5 must build it:
 *
 * - one writer; every change is atomic (old or new, never a mix), so a crash is simply "before" or
 *   "after" a method here;
 * - append: only `/mouthlife/brush/<id>` items from a watch node, decoded by the codec, the path id
 *   equal to the record's; a known id is not appended again, but if it has an answer its seq is
 *   raised (once per pass) and the ack put again (redelivery); a record dated at or before the
 *   journal's cutoff is appended as an unresolved terminal entry with no details and no ack;
 * - `answered` is refused unless its erase id is the current one; every answer gets the next seq of
 *   the one journal-wide counter; resolving an unresolved entry keeps it terminal;
 * - retirement: an answered entry 30 days after its `receivedAtSec` (not one dated in the future),
 *   or the oldest answered entry while more than 200 are held; received and unresolved entries are
 *   never retired (a brush not yet answered is not dropped, and is not re-appended in a loop);
 * - the erase boundary and the capture bindings of state table §3.1 and §3.4;
 * - one serial put/delete queue whose puts read the journal when they run;
 * - own-ack reconcile both ways at every start.
 */
export class FakeJournal {
  eraseId = ROOT_ERASE_ID;
  seen: string[] = [ROOT_ERASE_ID];
  cutoffMs = 0;
  appendN = 0;
  seqN = 0;
  bindings = new Map<string, string>();
  entries = new Map<string, JEntry>();
  unreadable = false;
  fail: Partial<Record<JournalOp, number>> = {};
  queue: QueueOp[] = [];
  held = false;
  pendingRead: { id: string; data: Record<string, unknown> | null } | null = null;
  firstSeq = new Map<string, number>();
  refusedAnswered = 0;

  constructor(private readonly di: Map<string, DataItem>) {}

  private check(op: JournalOp): void {
    if (this.unreadable) throw new Error('journal unreadable');
    const left = this.fail[op] ?? 0;
    if (left > 0) {
      this.fail[op] = left - 1;
      throw new Error(`journal ${op} failed`);
    }
  }

  private allocSeq(id: string): number {
    const seq = ++this.seqN;
    if (!this.firstSeq.has(id)) this.firstSeq.set(id, seq);
    return seq;
  }

  private enqueue(op: QueueOp): void {
    this.queue.push(op);
  }

  /** The listener service and the plugin's enumeration (plan §3.3). */
  receive(nowSec: number, torn = false): void {
    if (this.unreadable || torn) return;
    const raised = new Set<string>();
    for (const [path, item] of [...this.di.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (!path.startsWith(BRUSH_PREFIX) || item.from !== 'watch') continue;
      const id = path.slice(BRUSH_PREFIX.length);
      const record = decodeWatchBrushRecord(item.data);
      if (!record || record.sessionId !== id) continue;
      const known = this.entries.get(id);
      if (known) {
        if (known.answer && !raised.has(id)) {
          raised.add(id);
          known.seq = this.allocSeq(id);
          this.enqueue({ kind: 'put', id });
        }
        continue;
      }
      const n = ++this.appendN;
      const datedMs = record.brushingEndedAtMs ?? record.completedAtMs;
      this.entries.set(
        id,
        datedMs <= this.cutoffMs
          ? { id, n, receivedAtSec: nowSec, terminal: true, unresolved: true }
          : { id, n, receivedAtSec: nowSec, record: structuredClone(item.data) }
      );
    }
    this.retireByCount();
  }

  retireByAge(nowSec: number, dropDeletes = false): void {
    if (this.unreadable) return;
    for (const e of [...this.entries.values()]) {
      if (!e.answer || e.unresolved) continue;
      if (e.receivedAtSec > nowSec) continue;
      if (nowSec - e.receivedAtSec >= RETAIN_SEC) {
        this.entries.delete(e.id);
        if (!dropDeletes) this.enqueue({ kind: 'delete', id: e.id });
      }
    }
  }

  private retireByCount(): void {
    while (this.entries.size > RETAIN_COUNT) {
      const oldest = [...this.entries.values()].filter((e) => e.answer && !e.unresolved).sort((a, b) => a.n - b.n)[0];
      if (!oldest) return;
      this.entries.delete(oldest.id);
      this.enqueue({ kind: 'delete', id: oldest.id });
    }
  }

  snapshot(): WatchJournalSnapshot {
    this.check('snapshot');
    return structuredClone({
      eraseId: this.eraseId,
      seenEraseIds: [...this.seen],
      cutoffMs: this.cutoffMs,
      lastN: this.appendN,
      entries: [...this.entries.values()].sort((a, b) => a.n - b.n),
    });
  }

  answered(args: { id: string; answer: WatchAnswer; eraseId: string }): { ok: boolean } {
    this.check('answered');
    if (args.eraseId !== this.eraseId) {
      this.refusedAnswered++;
      return { ok: false };
    }
    const e = this.entries.get(args.id);
    if (!e) return { ok: false };
    e.answer = { ions: args.answer.ions, stamp: args.answer.stamp, full: args.answer.full };
    e.seq = this.allocSeq(e.id);
    delete e.unresolved;
    this.enqueue({ kind: 'put', id: e.id });
    this.retireByCount();
    return { ok: true };
  }

  erased(args: WatchErasedArgs): 'applied' | 'agreed' | 'superseded' {
    this.check('erased');
    if (args.id === this.eraseId) return 'agreed';
    if (this.seen.includes(args.id)) return 'superseded';
    for (const e of [...this.entries.values()]) {
      if (e.terminal) continue;
      const rec = e.record ? decodeWatchBrushRecord(e.record) : null;
      const datedMs = rec ? (rec.brushingEndedAtMs ?? rec.completedAtMs) : undefined;
      const inside =
        args.atOnce ||
        (args.upToN !== undefined && e.n <= args.upToN) ||
        (datedMs !== undefined && datedMs <= args.cutoffMs);
      if (!inside) continue;
      const answer = args.answers[e.id] ?? e.answer;
      if (answer) {
        const changed = !sameAnswer(e.answer, answer) || e.seq === undefined;
        const next: JEntry = { id: e.id, n: e.n, receivedAtSec: e.receivedAtSec, answer: { ...answer }, seq: e.seq, terminal: true };
        if (changed) next.seq = this.allocSeq(e.id);
        this.entries.set(e.id, next);
        if (changed) this.enqueue({ kind: 'put', id: e.id });
      } else {
        this.entries.set(e.id, { id: e.id, n: e.n, receivedAtSec: e.receivedAtSec, terminal: true, unresolved: true });
      }
    }
    this.cutoffMs = Math.max(this.cutoffMs, args.cutoffMs);
    this.eraseId = args.id;
    const seen = this.seen.filter((s) => !args.superseded.includes(s) && s !== args.id);
    seen.push(...args.superseded.filter((s) => s !== args.id), args.id);
    const unique = [...new Set(seen)];
    const rest = unique.filter((s) => s !== ROOT_ERASE_ID).slice(-(SEEN_MAX - 1));
    this.seen = [ROOT_ERASE_ID, ...rest];
    return 'applied';
  }

  bindCapture(token: string): string {
    this.check('bind');
    if (!this.bindings.has(token)) this.bindings.set(token, this.eraseId);
    return this.bindings.get(token)!;
  }

  ownAckReconcile(): void {
    if (this.unreadable) return;
    for (const e of this.entries.values()) {
      if (!e.answer || e.seq === undefined) continue;
      const item = this.di.get(ACK_PREFIX + e.id);
      const ack = item ? decodeWatchAck(item.data) : null;
      if (!ack || ack.seq < e.seq) this.enqueue({ kind: 'put', id: e.id });
    }
    for (const [path, item] of this.di) {
      if (path.startsWith(ACK_PREFIX) && item.from === 'phone' && !this.entries.has(path.slice(ACK_PREFIX.length))) {
        this.enqueue({ kind: 'delete', id: path.slice(ACK_PREFIX.length) });
      }
    }
  }

  private readPut(id: string): Record<string, unknown> | null {
    const e = this.entries.get(id);
    if (!e?.answer || e.seq === undefined) return null;
    return encodeWatchAck({ sessionId: id, ionsAwarded: e.answer.ions, stampAwarded: e.answer.stamp, fullReward: e.answer.full, seq: e.seq });
  }

  private writePut(id: string, data: Record<string, unknown> | null): void {
    if (data) this.di.set(ACK_PREFIX + id, { from: 'phone', data });
  }

  runQueue(): void {
    if (this.held) return;
    if (this.pendingRead) {
      this.writePut(this.pendingRead.id, this.pendingRead.data);
      this.pendingRead = null;
    }
    while (this.queue.length > 0) {
      const op = this.queue.shift()!;
      if (op.kind === 'put') this.writePut(op.id, this.readPut(op.id));
      else if (!this.entries.has(op.id)) this.di.delete(ACK_PREFIX + op.id);
    }
  }

  /** A put that has read the journal and not yet written (N16 a). */
  queueStepRead(): void {
    const op = this.queue[0];
    if (op?.kind !== 'put') throw new Error('queueStep: no put waiting');
    this.queue.shift();
    this.pendingRead = { id: op.id, data: this.readPut(op.id) };
  }

  dropQueue(): void {
    this.queue = [];
    this.pendingRead = null;
  }
}

// ------------------------------------------------------------------ the watch (W4/W5's model)

class FakeWatch {
  outbox = new Map<string, Record<string, unknown>>();
  archive = new Map<string, Record<string, unknown>>();
  last: { id: string; answer: WatchAnswer; seq: number; at: number } | null = null;

  constructor(private readonly di: Map<string, DataItem>) {}

  finish(dict: Record<string, unknown>): void {
    const id = String(dict.id);
    this.outbox.set(id, dict);
    this.archive.set(id, dict);
    this.di.set(BRUSH_PREFIX + id, { from: 'watch', data: structuredClone(dict) });
  }

  resend(id: string): void {
    const dict = this.archive.get(id);
    if (!dict) throw new Error(`resend: no record ${id}`);
    this.finish(dict);
  }

  /** Applies answers by session id, then reconciles its own items (plan §3.3). */
  sync(crash?: 'afterLastResult' | 'beforeDelete'): void {
    for (const [path, item] of [...this.di.entries()]) {
      if (!path.startsWith(ACK_PREFIX) || item.from !== 'phone') continue;
      const ack = decodeWatchAck(item.data);
      if (!ack) continue;
      const rec = this.outbox.get(ack.sessionId);
      const recAt = rec ? Number(rec.at) : -Infinity;
      const shown = this.last;
      // the same brush with a higher seq (a correction), or a brush newer than the one shown
      const replace = shown && shown.id === ack.sessionId ? ack.seq > shown.seq : Boolean(rec) && (!shown || recAt > shown.at);
      if (replace) {
        this.last = {
          id: ack.sessionId,
          answer: { ions: ack.ionsAwarded, stamp: ack.stampAwarded, full: ack.fullReward },
          seq: ack.seq,
          at: rec ? recAt : (shown?.at ?? 0),
        };
        if (crash === 'afterLastResult') return;
      }
      if (rec) {
        this.outbox.delete(ack.sessionId);
        if (crash === 'beforeDelete') return;
        this.di.delete(BRUSH_PREFIX + ack.sessionId);
      }
    }
    for (const [path, item] of [...this.di.entries()]) {
      if (path.startsWith(BRUSH_PREFIX) && item.from === 'watch' && !this.outbox.has(path.slice(BRUSH_PREFIX.length))) {
        this.di.delete(path);
      }
    }
    for (const [id, dict] of this.outbox) {
      if (!this.di.has(BRUSH_PREFIX + id)) this.di.set(BRUSH_PREFIX + id, { from: 'watch', data: structuredClone(dict) });
    }
  }
}

// ------------------------------------------------------------------ the page

class Page {
  alive = true;
  readonly bus = new EventBus();
  saveSys!: SaveSystem;
  settlement!: WatchSettlement;
  events = 0;
}

interface Hooks {
  afterSnapshot?: () => Promise<void> | void;
  beforeAnswered?: () => Promise<void> | void;
  afterAnswered?: () => Promise<void> | void;
  crashAnswered?: 'beforeAnswered' | 'afterAnswered' | 'afterPut';
  crashErased?: 'beforeJournal' | 'afterJournal' | 'afterErased';
  afterJournalErased?: () => Promise<void> | void;
  crashAfterFreshSave?: boolean;
}

// ------------------------------------------------------------------ the world

export class World {
  readonly t0: number;
  now: number;
  readonly storage = new WebStorageLayers();
  readonly di = new Map<string, DataItem>();
  readonly journal = new FakeJournal(this.di);
  readonly watch = new FakeWatch(this.di);
  page: Page | null = null;
  readonly pays = new Map<string, number>();
  phonePaid = 0;
  reErased = 0;
  private inUserErase = false;
  hooks: Hooks = {};
  readonly marks = new Map<string, Map<string, string>>();
  readonly labels = new Map<string, string>([[ROOT_ERASE_ID, 'root']]);
  readonly cutoffByLabel = new Map<string, number>();
  lastEraseResult: { journal: boolean; save: boolean } | null = null;
  storedRaw: string | null = null;
  foldedOk = true;
  /** pacer:complete events of pages that have ended. */
  private eventsSoFar = 0;

  constructor(private readonly macros: Record<string, Step[]>) {
    this.t0 = new Date(2027, 0, 15, 12, 0, 0).getTime();
    this.now = this.t0;
    vi.setSystemTime(this.now);
  }

  private get nowSec(): number {
    return this.now / 1000;
  }

  private labelOf(id: string | undefined): string {
    const key = id ?? ROOT_ERASE_ID;
    if (!this.labels.has(key)) this.labels.set(key, `e${this.labels.size}`);
    return this.labels.get(key)!;
  }

  // -------------------------------------------------------------- processes

  kill(): void {
    if (this.page) {
      this.eventsSoFar += this.page.events;
      this.page.alive = false;
    }
    this.page = null;
    this.journal.dropQueue();
  }

  private livePage(): Page {
    if (!this.page?.alive) throw new Error('no page running');
    return this.page;
  }

  private makePort(page: Page): WatchJournalPort {
    const j = this.journal;
    const alive = () => {
      if (!page.alive) throw new Kill();
    };
    return {
      snapshot: async () => {
        alive();
        const snap = j.snapshot();
        const hook = this.hooks.afterSnapshot;
        if (hook) {
          this.hooks.afterSnapshot = undefined;
          await hook();
        }
        return snap;
      },
      answered: async (args) => {
        alive();
        const before = this.hooks.beforeAnswered;
        if (before) {
          this.hooks.beforeAnswered = undefined;
          await before();
        }
        alive();
        const crash = this.hooks.crashAnswered;
        if (crash === 'beforeAnswered') {
          this.hooks.crashAnswered = undefined;
          this.kill();
          throw new Kill();
        }
        const result = j.answered(args);
        if (crash === 'afterAnswered') {
          this.hooks.crashAnswered = undefined;
          this.kill();
          throw new Kill();
        }
        if (crash === 'afterPut') {
          this.hooks.crashAnswered = undefined;
          j.runQueue();
          this.kill();
          throw new Kill();
        }
        const after = this.hooks.afterAnswered;
        if (after) {
          this.hooks.afterAnswered = undefined;
          await after();
        }
        return result;
      },
      erased: async (args) => {
        alive();
        const crash = this.hooks.crashErased;
        if (crash === 'beforeJournal') {
          this.hooks.crashErased = undefined;
          this.kill();
          throw new Kill();
        }
        const result = j.erased(args);
        if (crash === 'afterJournal' || crash === 'afterErased') {
          this.hooks.crashErased = undefined;
          this.kill();
          throw new Kill();
        }
        const hook = this.hooks.afterJournalErased;
        if (hook) {
          this.hooks.afterJournalErased = undefined;
          await hook();
        }
        return result;
      },
      bindCapture: async (token) => {
        alive();
        return j.bindCapture(token);
      },
    };
  }

  private eraseBack(page: Page, identity: EraseIdentity): boolean {
    // A dead page runs no more code (its process is gone).
    if (!page.alive) return false;
    const label = this.labelOf(identity.id);
    if (!this.cutoffByLabel.has(label)) this.cutoffByLabel.set(label, identity.cutoffMs);
    if (!this.inUserErase && page.alive) this.reErased++;
    const landed = eraseBackToFirstLaunch(page.saveSys, undefined, identity);
    if (this.hooks.crashAfterFreshSave) {
      this.hooks.crashAfterFreshSave = false;
      this.kill();
    }
    return landed;
  }

  private nativeStart(): void {
    this.journal.receive(this.nowSec);
    this.journal.retireByAge(this.nowSec);
    this.journal.ownAckReconcile();
    this.journal.runQueue();
  }

  async start(opts: { crash?: string; storage?: string } = {}): Promise<void> {
    this.kill();
    this.nativeStart();
    const page = new Page();
    this.page = page;
    const handle = this.storage.handle(page, opts.storage === 'noReadBack' ? 'noReadBack' : 'normal');
    // A new page starts with pendingBrush's in-memory list of brushes paid this visit empty: cleared
    // with no storage in reach, so nothing stored is touched.
    vi.stubGlobal('window', {});
    clearBrushNotes();
    vi.stubGlobal('window', opts.storage === 'memory' ? {} : { localStorage: handle });
    vi.stubGlobal('localStorage', opts.storage === 'memory' ? undefined : handle);
    vi.stubGlobal('navigator', {});
    page.bus.on('pacer:complete', () => {
      if (page.alive) page.events++;
    });
    page.saveSys = new SaveSystem(page.bus);
    page.saveSys.load(this.now);
    if (opts.crash === 'beforeAdopt') {
      this.kill();
      return;
    }
    if (opts.crash === 'afterAnswered') this.hooks.crashAnswered = 'afterAnswered';
    if (opts.crash === 'afterErased') this.hooks.crashErased = 'afterErased';
    page.settlement = new WatchSettlement({
      saveSys: page.saveSys,
      bus: page.bus,
      journal: this.makePort(page),
      now: () => this.now,
      eraseBack: (identity) => this.eraseBack(page, identity),
      onSettled: (id, kind) => {
        if (kind === 'paid' && page.alive) this.pays.set(id, (this.pays.get(id) ?? 0) + 1);
      },
      recoverPhoneBrush: async () => {
        const paid = await recoverPendingBrush(page.saveSys, page.bus, this.now);
        if (paid && page.alive) this.phonePaid++;
        return paid;
      },
    });
    await page.settlement.start();
    this.hooks.crashAnswered = undefined;
    this.hooks.crashErased = undefined;
    if (page.alive) this.journal.runQueue();
  }

  private async erase(opts: Step): Promise<void> {
    const page = this.livePage();
    if (opts.crash === 'beforeJournal' || opts.crash === 'afterJournal') this.hooks.crashErased = opts.crash;
    if (opts.crash === 'afterSave') this.hooks.crashAfterFreshSave = true;
    if (opts.afterJournal === 'drain') this.hooks.afterJournalErased = () => page.settlement.drain();
    this.inUserErase = true;
    try {
      this.lastEraseResult = await page.settlement.erase();
    } finally {
      this.inUserErase = false;
      this.hooks.crashErased = undefined;
      this.hooks.crashAfterFreshSave = false;
    }
    if (page.alive) this.journal.runQueue();
  }

  private async userErase(page: Page): Promise<void> {
    this.inUserErase = true;
    try {
      this.lastEraseResult = await page.settlement.erase();
    } finally {
      this.inUserErase = false;
    }
  }

  private async drain(opts: Step): Promise<void> {
    const page = this.livePage();
    if (opts.crash) this.hooks.crashAnswered = opts.crash as Hooks['crashAnswered'];
    if (opts.afterSnapshot === 'generationBump') {
      this.hooks.afterSnapshot = () => {
        this.storage.v.set(SAVE_GENERATION_KEY, `bumped-${this.now}`);
      };
    } else if (opts.afterSnapshot === 'otherTabErase') {
      this.hooks.afterSnapshot = async () => {
        // Another tab of the same page, on the same storage and journal, erases.
        const other = new Page();
        other.saveSys = new SaveSystem(other.bus, this.storage.handle(other, 'normal'));
        other.saveSys.load(this.now);
        other.settlement = new WatchSettlement({
          saveSys: other.saveSys,
          bus: other.bus,
          journal: this.makePort(other),
          now: () => this.now,
          eraseBack: (identity) => this.eraseBack(other, identity),
        });
        await this.userErase(other);
      };
    } else if (opts.afterSnapshot === 'erase') {
      this.hooks.afterSnapshot = () => this.userErase(page);
    }
    if (opts.beforeAnswered === 'erase') this.hooks.beforeAnswered = () => this.userErase(page);
    if (opts.afterAnswered === 'erase') this.hooks.afterAnswered = () => this.userErase(page);
    if (opts.betweenRecords === 'phoneBrush') this.hooks.afterAnswered = () => this.phoneBrush({ id: 'P-between' });
    if (opts.duringSettle === 'phoneBrush') {
      let done = false;
      page.bus.on('save:updated', () => {
        if (done) return;
        done = true;
        this.phoneBrush({ id: 'P-during', viaNote: true });
      });
    }
    if (typeof opts.overlap === 'number') {
      const runs = Array.from({ length: opts.overlap }, () => page.settlement.drain());
      this.foldedOk = runs.every((r) => r === runs[0]);
      await Promise.all(runs);
    } else {
      await page.settlement.drain();
    }
    this.hooks = {};
    if (this.page?.alive) this.journal.runQueue();
  }

  private phoneBrush(opts: Step): void {
    const page = this.livePage();
    const id = String(opts.id ?? 'P');
    const note = {
      sessionId: id,
      brushedSec: 120,
      brushingEndedAtMs: this.now - 60_000,
      stageEndedAtMs: this.now - 1_000,
      fullBrush: true,
      flossDone: true,
      rinseStepOff: false,
      ...(opts.legacy ? {} : { eraseId: noteEraseId(page.saveSys.getSave()) }),
    };
    if (opts.noteOnly) {
      writePendingBrush(note);
      return;
    }
    if (opts.viaNote) writePendingBrush(note);
    let innerDrain: Promise<void> | null = null;
    if (opts.duringSettle === 'drain') {
      let done = false;
      page.bus.on('save:updated', () => {
        if (done) return;
        done = true;
        innerDrain = page.settlement.drain();
      });
    }
    const paid = settleBrush(
      page.saveSys,
      page.bus,
      {
        sessionId: id,
        withFlossBonus: true,
        withMouthwashBonus: false,
        fullBrush: true,
        rinseStepOff: false,
        stageEndedAtMs: note.stageEndedAtMs,
        brushingEndedAtMs: note.brushingEndedAtMs,
        eraseId: note.eraseId ?? ROOT_ERASE_ID,
      },
      this.now
    );
    if (paid) this.phonePaid++;
    if (innerDrain) this.pendingInner = innerDrain;
  }

  private pendingInner: Promise<void> | null = null;

  private watchRecord(opts: Step, index = 0): Record<string, unknown> {
    const atSec = typeof opts.atSec === 'number' ? opts.atSec : -60 - index;
    const at = this.nowSec + atSec;
    const dict: Record<string, unknown> = {
      kind: 'brush',
      v: 1,
      id: String(opts.id),
      brushed: typeof opts.brushed === 'number' ? opts.brushed : 120,
      floss: (opts.floss as string) ?? 'timed',
      rinse: (opts.rinse as string) ?? 'timed',
      rinseOffered: typeof opts.rinseOffered === 'boolean' ? opts.rinseOffered : true,
      at,
    };
    if (opts.brushAtSec !== null) {
      dict.brushAt = this.nowSec + (typeof opts.brushAtSec === 'number' ? opts.brushAtSec : atSec - 150);
    }
    return { ...dict, ...((opts.dict as Record<string, unknown>) ?? {}) };
  }

  // -------------------------------------------------------------- steps

  async run(steps: Step[]): Promise<void> {
    for (const s of steps) await this.step(s);
  }

  async step(s: Step): Promise<void> {
    vi.setSystemTime(this.now);
    if (s.use) {
      const macro = this.macros[s.use];
      if (!macro) throw new Error(`unknown macro ${s.use}`);
      await this.run(macro);
      return;
    }
    switch (s.do) {
      case 'start':
        await this.start({ crash: s.crash as string | undefined, storage: s.storage as string | undefined });
        break;
      case 'receive':
        this.journal.receive(this.nowSec, Boolean(s.torn));
        this.journal.runQueue();
        break;
      case 'drain':
        await this.drain(s);
        break;
      case 'kill':
        this.kill();
        break;
      case 'powerLoss':
        this.kill();
        this.storage.powerLoss();
        break;
      case 'flush':
        this.storage.flush(s.keys as string[] | undefined);
        break;
      case 'mark':
        this.marks.set(String(s.as), new Map(this.storage.v));
        break;
      case 'rollback': {
        const mark = this.marks.get(String(s.to));
        if (!mark) throw new Error(`no mark ${String(s.to)}`);
        const key = keyOf(String(s.key));
        this.storage.setBoth(key, mark.get(key) ?? null);
        break;
      }
      case 'watch':
        this.watch.finish(this.watchRecord(s));
        break;
      case 'watchMany': {
        const count = Number(s.count);
        const spacing = Number(s.spacingSec ?? 0);
        for (let i = 1; i <= count; i++) {
          const offset = -60 - (count - i) * spacing;
          this.watch.finish(this.watchRecord({ id: `${String(s.prefix)}${i}`, atSec: offset }, 0));
        }
        break;
      }
      case 'resend':
        this.watch.resend(String(s.id));
        break;
      case 'watchSync':
        this.watch.sync(s.crash as 'afterLastResult' | 'beforeDelete' | undefined);
        break;
      case 'replayAck': {
        const item = this.di.get(ACK_PREFIX + String(s.id));
        if (!item) throw new Error('replayAck: no ack');
        this.di.set(ACK_PREFIX + String(s.id), { from: item.from, data: { ...item.data } });
        break;
      }
      case 'item': {
        const dict = this.watchRecord({ id: s.id, dict: s.dict });
        this.di.set(String(s.path), { from: s.from as 'watch' | 'phone', data: dict });
        break;
      }
      case 'erase':
        await this.erase(s);
        break;
      case 'phoneBrush':
        this.phoneBrush(s);
        if (this.pendingInner) {
          await this.pendingInner;
          this.pendingInner = null;
        }
        if (this.page?.alive) this.journal.runQueue();
        break;
      case 'setRinse':
        writeIncludeRinse(Boolean(s.on));
        break;
      case 'storedSave': {
        this.kill();
        const raw =
          s.kind === 'newer'
            ? JSON.stringify({ schemaVersion: 3, saveRevision: 9, fluorideIons: 999 })
            : s.kind === 'damaged'
              ? '{"schemaVersion":2,"totalBrushStamps":7,"fluori'
              : null;
        this.storage.setBoth(SAVE_STORAGE_KEY, raw);
        this.storedRaw = raw;
        break;
      }
      case 'copy': {
        const value = String(s.value);
        const raw = 'old progress bytes';
        const text = value === 'legacy'
          ? raw
          : value.startsWith('lineage:')
            ? JSON.stringify({ v: 1, lineage: value.slice(8), raw })
            : JSON.stringify({ v: 1, capture: value.slice(8), raw });
        this.storage.setBoth(keyOf(String(s.key)), text);
        break;
      }
      case 'journal':
        if (typeof s.unreadable === 'boolean') this.journal.unreadable = s.unreadable;
        if (typeof s.fail === 'string') this.journal.fail[s.fail as JournalOp] = Number(s.times ?? 1);
        break;
      case 'journalSet': {
        const e = this.journal.entries.get(String(s.id));
        if (!e) throw new Error('journalSet: no entry');
        const spec = s.entry as { state: string; answer: string };
        this.journal.entries.set(e.id, { id: e.id, n: e.n, receivedAtSec: e.receivedAtSec, answer: { ...answerOf(spec.answer) }, seq: ++this.journal.seqN, terminal: true });
        break;
      }
      case 'journalAnswer':
        this.journal.answered({ id: String(s.id), answer: answerOf(s.answer), eraseId: this.journal.eraseId });
        break;
      case 'saveWriteFails':
        this.storage.saveWriteFailures = { skip: Number(s.skip ?? 0), times: Number(s.times ?? 1) };
        break;
      case 'holdQueue':
        this.journal.held = true;
        break;
      case 'queueStep':
        this.journal.queueStepRead();
        break;
      case 'releaseQueue':
        this.journal.held = false;
        this.journal.runQueue();
        break;
      case 'retire':
        this.journal.retireByAge(this.nowSec, s.crash === 'beforeDelete');
        if (s.crash === 'beforeDelete') this.kill();
        else this.journal.runQueue();
        break;
      case 'advance':
        this.now += (Number(s.sec ?? 0) + Number(s.days ?? 0) * DAY_SEC) * 1000;
        vi.setSystemTime(this.now);
        break;
      case 'timeZone':
        process.env.TZ = String(s.tz);
        break;
      case 'check':
        this.check(s);
        break;
      default:
        throw new Error(`unknown step ${JSON.stringify(s)}`);
    }
  }

  // -------------------------------------------------------------- reading the world

  /** The save as the page holds it, or as storage holds it when no page runs. */
  currentSave(): MouthLifeSaveV2 | null {
    if (this.page?.alive) return this.page.saveSys.getSave();
    return this.storedSave();
  }

  storedSave(): MouthLifeSaveV2 | null {
    const raw = this.storage.v.get(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const read = readStoredSave(raw, this.now);
    return read.kind === 'ok' ? read.save : null;
  }

  private copyState(key: string): string | null {
    const text = this.storage.v.get(keyOf(key));
    if (!text) return null;
    const copy = readKeptCopy(text);
    if (!copy) return null;
    if (copy.legacy) return 'legacy';
    if (copy.lineage !== undefined) return `lineage:${this.labelOf(copy.lineage)}`;
    return 'capture';
  }

  private journalState(id: string): string {
    const e = this.journal.entries.get(id);
    if (!e) return 'none';
    if (e.unresolved) return 'unresolved';
    if (e.terminal) return 'terminal';
    return e.answer ? 'answered' : 'received';
  }

  check(ex: Expect): void {
    const where = (k: string) => `expect ${k}`;
    if (ex.pays) {
      for (const [id, n] of Object.entries(ex.pays as Record<string, number>)) {
        expect(this.pays.get(id) ?? 0, where(`pays ${id}`)).toBe(n);
      }
    }
    if (ex.paysEach) {
      const { prefix, count, pays } = ex.paysEach as { prefix: string; count: number; pays: number };
      for (let i = 1; i <= count; i++) expect(this.pays.get(`${prefix}${i}`) ?? 0, where(`pays ${prefix}${i}`)).toBe(pays);
    }
    if (typeof ex.events === 'number') {
      expect(this.totalEvents, where('events')).toBe(ex.events);
    }
    if (typeof ex.phonePaid === 'number') expect(this.phonePaid, where('phonePaid')).toBe(ex.phonePaid);
    if (typeof ex.reErased === 'number') expect(this.reErased, where('reErased')).toBe(ex.reErased);
    if (typeof ex.refusedAnswered === 'number') expect(this.journal.refusedAnswered, where('refusedAnswered')).toBe(ex.refusedAnswered);
    if (ex.foldedDrains) expect(this.foldedOk, where('folded')).toBe(true);
    if (ex.eraseResult) expect(this.lastEraseResult, where('eraseResult')).toEqual(ex.eraseResult);
    if (ex.save) this.checkSave(this.currentSave(), ex.save as Record<string, unknown>, 'save');
    if (ex.storedSave) {
      const spec = ex.storedSave as Record<string, unknown>;
      const raw = this.storage.v.get(SAVE_STORAGE_KEY) ?? '';
      const parsed = (() => {
        try {
          return JSON.parse(raw) as MouthLifeSaveV2;
        } catch {
          return null;
        }
      })();
      expect(parsed, where('storedSave')).not.toBeNull();
      this.checkSave(parsed, spec, 'storedSave');
    }
    if (ex.storedSaveUnchanged) expect(this.storage.v.get(SAVE_STORAGE_KEY) ?? null, where('storedSaveUnchanged')).toBe(this.storedRaw);
    if (ex.journal) {
      for (const [id, spec] of Object.entries(ex.journal as Record<string, { state?: string; answer?: string }>)) {
        if (spec.state) expect(this.journalState(id), where(`journal ${id} state`)).toBe(spec.state);
        if (spec.answer) expect(this.journal.entries.get(id)?.answer, where(`journal ${id} answer`)).toEqual(answerOf(spec.answer));
      }
    }
    if (ex.journalHasRecord) {
      for (const [id, has] of Object.entries(ex.journalHasRecord as Record<string, boolean>)) {
        expect(Boolean(this.journal.entries.get(id)?.record), where(`journal ${id} record`)).toBe(has);
      }
    }
    if (ex.header) {
      const h = ex.header as { eraseId?: string; seen?: string[]; cutoff?: string };
      if (h.eraseId) expect(this.labelOf(this.journal.eraseId), where('header eraseId')).toBe(h.eraseId);
      if (h.seen) expect(this.journal.seen.map((id) => this.labelOf(id)).sort(), where('header seen')).toEqual([...h.seen].sort());
      if (h.cutoff) expect(this.journal.cutoffMs, where('header cutoff')).toBe(this.cutoffByLabel.get(h.cutoff));
    }
    if (ex.ack) {
      for (const [id, spec] of Object.entries(ex.ack as Record<string, string | null>)) {
        const item = this.di.get(ACK_PREFIX + id);
        if (spec === null) {
          expect(item, where(`ack ${id} absent`)).toBeUndefined();
          continue;
        }
        expect(item, where(`ack ${id} present`)).toBeDefined();
        const ack = decodeWatchAck(item!.data)!;
        expect({ ions: ack.ionsAwarded, stamp: ack.stampAwarded, full: ack.fullReward }, where(`ack ${id}`)).toEqual(answerOf(spec));
        const e = this.journal.entries.get(id);
        if (e?.seq !== undefined) expect(ack.seq, where(`ack ${id} seq is the journal's`)).toBe(e.seq);
      }
    }
    if (ex.ackSeqBehind) {
      for (const [id, behind] of Object.entries(ex.ackSeqBehind as Record<string, boolean>)) {
        const item = this.di.get(ACK_PREFIX + id);
        const seq = item ? decodeWatchAck(item.data)!.seq : 0;
        expect(seq < (this.journal.entries.get(id)?.seq ?? 0), where(`ack ${id} behind`)).toBe(behind);
      }
    }
    if (typeof ex.ackCount === 'number') {
      expect([...this.di.keys()].filter((k) => k.startsWith(ACK_PREFIX)).length, where('ackCount')).toBe(ex.ackCount);
    }
    if (ex.brushItem) {
      for (const [id, present] of Object.entries(ex.brushItem as Record<string, boolean>)) {
        expect(this.di.has(BRUSH_PREFIX + id), where(`brush item ${id}`)).toBe(present);
      }
    }
    if (ex.seqRaised) {
      for (const [id, raised] of Object.entries(ex.seqRaised as Record<string, boolean>)) {
        const first = this.journal.firstSeq.get(id);
        const now = this.journal.entries.get(id)?.seq;
        expect(first !== undefined && now !== undefined && now > first, where(`seq raised ${id}`)).toBe(raised);
      }
    }
    if (ex.watch) {
      const w = ex.watch as { last?: { id: string; answer: string; seqIsJournal?: boolean } | null; outbox?: string[] };
      if (w.last === null) expect(this.watch.last, where('watch last')).toBeNull();
      else if (w.last) {
        expect(this.watch.last?.id, where('watch last id')).toBe(w.last.id);
        expect(this.watch.last?.answer, where('watch last answer')).toEqual(answerOf(w.last.answer));
        if (w.last.seqIsJournal) expect(this.watch.last?.seq, where('watch last seq')).toBe(this.journal.entries.get(w.last.id)?.seq);
      }
      if (w.outbox) expect([...this.watch.outbox.keys()], where('watch outbox')).toEqual(w.outbox);
    }
    if (typeof ex.note === 'boolean') {
      expect(this.storage.v.has(PENDING_BRUSH_KEY), where('note')).toBe(ex.note);
    }
    if (ex.copies) {
      for (const [key, spec] of Object.entries(ex.copies as Record<string, string | null>)) {
        expect(this.copyState(key), where(`copy ${key}`)).toBe(spec);
      }
    }
    if (ex.slots) {
      const save = this.currentSave()!;
      for (const [offset, spec] of Object.entries(ex.slots as Record<string, { full?: number; tips?: number }>)) {
        const key = dateKeyOf(new Date(this.now + Number(offset) * DAY_SEC * 1000));
        const slot = save.dailySlotsByDate[key] ?? { fullRewards: 0, tips: 0 };
        if (spec.full !== undefined) expect(slot.fullRewards, where(`slots ${offset} full`)).toBe(spec.full);
        if (spec.tips !== undefined) expect(slot.tips, where(`slots ${offset} tips`)).toBe(spec.tips);
      }
    }
    if (typeof ex.reminderTimes === 'number' || ex.reminderTimesOn || typeof ex.countedToday === 'number') {
      const save = this.currentSave()!;
      const times = readReminderBrushTimes(save);
      if (typeof ex.reminderTimes === 'number') expect(times.length, where('reminderTimes')).toBe(ex.reminderTimes);
      if (ex.reminderTimesOn) {
        for (const [offset, n] of Object.entries(ex.reminderTimesOn as Record<string, number>)) {
          const key = dateKeyOf(new Date(this.now + Number(offset) * DAY_SEC * 1000));
          const on = times.filter((t) => new Date(t).toISOString().slice(0, 10) === key).length;
          expect(on, where(`reminderTimesOn ${offset}`)).toBe(n);
        }
      }
      if (typeof ex.countedToday === 'number') {
        const today = save.dailySlotsByDate[dateKeyOf(new Date(this.now))]?.fullRewards ?? 0;
        expect(brushesCountedToday(today, times, new Date(this.now)), where('countedToday')).toBe(ex.countedToday);
      }
    }
  }

  private checkSave(save: MouthLifeSaveV2 | null, spec: Record<string, unknown>, what: string): void {
    expect(save, `${what} readable`).not.toBeNull();
    const s = save!;
    if (typeof spec.eraseId === 'string') expect(this.labelOf(s.localEraseId), `${what} eraseId`).toBe(spec.eraseId);
    if (typeof spec.ions === 'number') expect(s.fluorideIons, `${what} ions`).toBe(spec.ions);
    if (typeof spec.stamps === 'number') expect(s.totalBrushStamps, `${what} stamps`).toBe(spec.stamps);
    if (typeof spec.unknown === 'boolean') expect(s.localWatchCutoffUnknown === true, `${what} unknown`).toBe(spec.unknown);
    if (typeof spec.capture === 'boolean') expect(typeof s.localKeptCopyCapture === 'string', `${what} capture`).toBe(spec.capture);
    if (typeof spec.cutoff === 'string') expect(s.localWatchEraseCutoffMs, `${what} cutoff`).toBe(this.cutoffByLabel.get(spec.cutoff));
    if (spec.upToN === false) expect(s.localWatchEraseUpToN, `${what} upToN`).toBeUndefined();
    if (Array.isArray(spec.superseded)) {
      expect((s.localEraseSuperseded ?? []).map((id) => this.labelOf(id)), `${what} superseded`).toEqual(spec.superseded);
    }
    const answers = s.localWatchAnswers ?? [];
    if (typeof spec.answerCount === 'number') expect(answers.length, `${what} answerCount`).toBe(spec.answerCount);
    if (spec.answers) {
      for (const [id, a] of Object.entries(spec.answers as Record<string, string | null>)) {
        const found = answers.find((x) => x.id === id);
        if (a === null) expect(found, `${what} answer ${id} absent`).toBeUndefined();
        else expect(found && { ions: found.ions, stamp: found.stamp, full: found.full }, `${what} answer ${id}`).toEqual(answerOf(a));
      }
    }
    if (spec.fullBrushAt) {
      for (const [id, has] of Object.entries(spec.fullBrushAt as Record<string, boolean>)) {
        expect(typeof answers.find((x) => x.id === id)?.fullBrushAtMs === 'number', `${what} fullBrushAt ${id}`).toBe(has);
      }
    }
    if (spec.answersCoverJournal) {
      const ids = new Set(answers.map((a) => a.id));
      for (const e of this.journal.entries.values()) if (e.answer) expect(ids.has(e.id), `${what} covers journal ${e.id}`).toBe(true);
    }
  }

  get totalEvents(): number {
    return this.eventsSoFar + (this.page?.events ?? 0);
  }


  /**
   * The invariants every row must end in (state table §4), after one more restart and watch sync:
   * the restart pays nothing; every journal answer has its ack with the journal's seq (I2) and
   * agrees with the save's stored answer; one answer per id (I9); no local field in a Sync Code
   * (I8); nothing left received or unresolved.
   */
  async finalInvariants(): Promise<void> {
    const paysBefore = new Map(this.pays);
    this.journal.unreadable = false;
    this.journal.fail = {};
    this.storage.saveWriteFailures = { skip: 0, times: 0 };
    await this.start();
    this.watch.sync();
    for (const [id, n] of this.pays) expect(n, `final restart pays nothing more (${id})`).toBe(paysBefore.get(id) ?? 0);
    const save = this.currentSave()!;
    const answers = save.localWatchAnswers ?? [];
    expect(new Set(answers.map((a) => a.id)).size, 'I9 one answer per id').toBe(answers.length);
    for (const e of this.journal.entries.values()) {
      expect(e.unresolved ?? false, `final ${e.id} not unresolved`).toBe(false);
      expect(Boolean(e.answer), `final ${e.id} answered`).toBe(true);
      const item = this.di.get(ACK_PREFIX + e.id);
      expect(item, `I2 ack ${e.id}`).toBeDefined();
      const ack = decodeWatchAck(item!.data)!;
      expect(ack.seq, `I2 ack ${e.id} seq`).toBe(e.seq);
      expect({ ions: ack.ionsAwarded, stamp: ack.stampAwarded, full: ack.fullReward }, `I2 ack ${e.id} answer`).toEqual(e.answer);
      const stored = answers.find((a) => a.id === e.id);
      if (stored) expect({ ions: stored.ions, stamp: stored.stamp, full: stored.full }, `I2 save agrees ${e.id}`).toEqual(e.answer);
    }
    const code = encodeSaveToSyncCode(save);
    const json = new TextDecoder().decode(Uint8Array.from(atob(code.slice(4).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
    for (const field of LOCAL_SAVE_FIELDS) expect(json.includes(`"${field}"`), `I8 ${field} not in a Sync Code`).toBe(false);
    expect(eraseIdOf(save) === this.journal.eraseId || this.journal.seen.includes(eraseIdOf(save)), 'erase ids known').toBe(true);
  }
}
