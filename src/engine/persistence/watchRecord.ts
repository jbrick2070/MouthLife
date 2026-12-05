/**
 * The watch wire contract on the phone (docs/wearos-plan.md §3.3): the TypeScript twin of Swift's
 * `WatchBrushRecord`, `WatchBrushAck` and `WatchStageOutcome` (WatchRitual.swift) and of Kotlin's
 * `WatchCodec.kt`. Decoding follows `WatchBrushRecord.init?(dictionary:)` exactly; the vectors in
 * tests/fixtures/watchRitual.json (written by Swift) are replayed by tests/watchLocalFields.test.ts.
 *
 * Times are seconds since 1970, as doubles, on the wire, and milliseconds here: they are converted
 * at this edge and nowhere else.
 */

export type WatchStageOutcome = 'timed' | 'markedDone' | 'skipped' | 'notOffered' | 'pending';

const OUTCOMES: ReadonlySet<string> = new Set(['timed', 'markedDone', 'skipped', 'notOffered', 'pending']);

/** The full brush, in seconds, and the grace under it that still counts as full (GameConfig). */
const BRUSH_SEC = 120;
const FULL_BRUSH_GRACE_SEC = 2;
/** The longest session id, in user-perceived characters (Swift's `String.count`). */
export const WATCH_RECORD_ID_MAX = 64;

/** What a watch sends when a ritual finishes: facts only, no reward. */
export interface WatchBrushRecord {
  version: number;
  sessionId: string;
  /** Seconds really brushed, clamped to 0…120. */
  brushedSec: number;
  floss: WatchStageOutcome;
  rinse: WatchStageOutcome;
  rinseOffered: boolean;
  /** When the ritual ended (the wire's `at`), in ms. */
  completedAtMs: number;
  /** When the brushing itself ended (`brushAt`), in ms; null from an older watch or a bad value. */
  brushingEndedAtMs: number | null;
}

/** The same inputs a phone brush gives HabitBank. */
export interface WatchRewardInputs {
  withFloss: boolean;
  withRinse: boolean;
  fullBrush: boolean;
  rinseStepOff: boolean;
}

/** An answer as the wire carries it. */
export interface WatchAnswer {
  ions: number;
  stamp: boolean;
  full: boolean;
}

export const ZERO_WATCH_ANSWER: Readonly<WatchAnswer> = Object.freeze({ ions: 0, stamp: false, full: false });

/** The phone's answer to a record. `seq` is the Wear OS addition: 1 when absent (an Apple answer). */
export interface WatchAck {
  sessionId: string;
  ionsAwarded: number;
  stampAwarded: boolean;
  fullReward: boolean;
  seq: number;
}

const isNumber = (v: unknown): v is number => typeof v === 'number';

/** A whole number, as Swift's `as? Int` reads an NSNumber. */
function wholeInt(v: unknown): number | null {
  return isNumber(v) && Number.isFinite(v) && Math.floor(v) === v ? v : null;
}

/** User-perceived characters, as Swift's `String.count` (Kotlin: `BreakIterator`). */
function characterCount(s: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    let n = 0;
    for (const _ of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)) n++;
    return n;
  }
  return [...s].length;
}

function outcome(v: unknown): WatchStageOutcome | null {
  return typeof v === 'string' && OUTCOMES.has(v) ? (v as WatchStageOutcome) : null;
}

/** A record from a Data Item's map, or null when Swift's decoder would refuse it. */
export function decodeWatchBrushRecord(d: unknown): WatchBrushRecord | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const o = d as Record<string, unknown>;
  if (o.kind !== 'brush') return null;
  const v = wholeInt(o.v);
  if (v === null || v < 1) return null;
  const id = o.id;
  if (typeof id !== 'string' || id.length === 0 || characterCount(id) > WATCH_RECORD_ID_MAX) return null;
  const brushed = o.brushed;
  if (!isNumber(brushed) || !Number.isFinite(brushed)) return null;
  const floss = outcome(o.floss);
  const rinse = outcome(o.rinse);
  if (!floss || !rinse) return null;
  if (typeof o.rinseOffered !== 'boolean') return null;
  const at = o.at;
  if (!isNumber(at) || !Number.isFinite(at)) return null;
  // a brushing end after the ritual ended, or not a number, is dropped; the record still counts
  const brushAt = o.brushAt;
  const brushingEndedAtMs = isNumber(brushAt) && Number.isFinite(brushAt) && brushAt <= at ? brushAt * 1000 : null;
  return {
    version: v,
    sessionId: id,
    brushedSec: Math.min(Math.max(0, brushed), BRUSH_SEC),
    floss,
    rinse,
    rinseOffered: o.rinseOffered,
    completedAtMs: at * 1000,
    brushingEndedAtMs,
  };
}

/** The record as the wire's map (Swift's `dictionary`). */
export function encodeWatchBrushRecord(r: WatchBrushRecord): Record<string, unknown> {
  const d: Record<string, unknown> = {
    kind: 'brush',
    v: r.version,
    id: r.sessionId,
    brushed: r.brushedSec,
    floss: r.floss,
    rinse: r.rinse,
    rinseOffered: r.rinseOffered,
    at: r.completedAtMs / 1000,
  };
  if (r.brushingEndedAtMs !== null) d.brushAt = r.brushingEndedAtMs / 1000;
  return d;
}

const earnsBonus = (o: WatchStageOutcome): boolean => o === 'timed' || o === 'markedDone';

/** Swift's `rewardInputs`: floss and rinse earn when finished; full from the seconds and the grace. */
export function watchRewardInputs(r: WatchBrushRecord): WatchRewardInputs {
  return {
    withFloss: earnsBonus(r.floss),
    withRinse: r.rinseOffered && earnsBonus(r.rinse),
    fullBrush: r.brushedSec >= BRUSH_SEC - FULL_BRUSH_GRACE_SEC,
    rinseStepOff: !r.rinseOffered,
  };
}

/** An ack from a Data Item's map (Swift's `WatchBrushAck.init?(dictionary:)`, plus `seq`). */
export function decodeWatchAck(d: unknown): WatchAck | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const o = d as Record<string, unknown>;
  if (o.kind !== 'ack' || typeof o.id !== 'string') return null;
  if (!isNumber(o.ions) || !Number.isFinite(o.ions)) return null;
  const seq = wholeInt(o.seq);
  return {
    sessionId: o.id,
    ionsAwarded: Math.trunc(o.ions),
    stampAwarded: o.stamp === true,
    fullReward: o.full === true,
    seq: seq !== null && seq >= 1 ? seq : 1,
  };
}

/** The ack's map: the Apple dictionary, with `seq` only when it is above 1 (as Kotlin writes it). */
export function encodeWatchAck(a: {
  sessionId: string;
  ionsAwarded: number;
  stampAwarded: boolean;
  fullReward: boolean;
  seq?: number;
}): Record<string, unknown> {
  const d: Record<string, unknown> = {
    kind: 'ack',
    id: a.sessionId,
    ions: a.ionsAwarded,
    stamp: a.stampAwarded,
    full: a.fullReward,
  };
  if (a.seq !== undefined && a.seq > 1) d.seq = a.seq;
  return d;
}

/** Two answers that say the same on the wire. */
export function sameWatchAnswer(a: WatchAnswer, b: WatchAnswer): boolean {
  return a.ions === b.ions && a.stamp === b.stamp && a.full === b.full;
}
