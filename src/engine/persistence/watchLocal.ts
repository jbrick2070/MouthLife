/**
 * The save's local fields (docs/wearos-settlement-state-table.md §1): what this device keeps about
 * watch brushes and its own Erase Save history inside the one save key, so that each is old or new
 * together with the save. They never leave the device: `stripLocalFields` takes them out of every
 * Sync Code and backup file, and every merge and import keeps this device's values.
 */
import type { LocalWatchAnswer, MouthLifeSaveV2 } from '../types';

export const RECENT_PHONE_BRUSHES = 20;
/** The erase id of a save no Erase Save of this version made: the save stores it as absent. */
export const ROOT_ERASE_ID = 'root';

export const LOCAL_SAVE_FIELDS = [
  'localWatchAnswers',
  'localPaidBrushIds',
  'localEraseId',
  'localEraseSuperseded',
  'localWatchEraseCutoffMs',
  'localWatchEraseUpToN',
  'localWatchCutoffUnknown',
  'localKeptCopyCapture',
] as const;

export type LocalSaveField = (typeof LOCAL_SAVE_FIELDS)[number];
export type LocalFields = Pick<MouthLifeSaveV2, LocalSaveField>;

/** Answers kept beside those the journal still holds (`WatchImportLedger.keep`). */
export const WATCH_ANSWERS_KEEP_OTHERS = 200;
/** The most answers a save keeps when it is read or merged, far above anything trimming leaves. */
export const WATCH_ANSWERS_HARD_MAX = 1000;
/** The erase ids a lineage remembers replacing. */
export const ERASE_SUPERSEDED_MAX = 16;
const ID_MAX = 64;

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= ID_MAX;

/** The save's erase id: its own, or root when it has none. */
export function eraseIdOf(save: Pick<MouthLifeSaveV2, 'localEraseId'>): string {
  return save.localEraseId ?? ROOT_ERASE_ID;
}

/** A copy of `save` without its local fields, the other keys in their order (Sync Code, backup). */
export function stripLocalFields<T extends object>(save: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(save)) {
    if (!(LOCAL_SAVE_FIELDS as readonly string[]).includes(k)) out[k] = v;
  }
  return out as T;
}

function sanitizeAnswer(v: unknown): LocalWatchAnswer | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!isId(o.id)) return null;
  if (typeof o.ions !== 'number' || !Number.isInteger(o.ions) || o.ions < 0 || o.ions > 1_000_000_000) return null;
  if (typeof o.stamp !== 'boolean' || typeof o.full !== 'boolean') return null;
  const a: LocalWatchAnswer = { id: o.id, ions: o.ions, stamp: o.stamp, full: o.full };
  if (typeof o.fullBrushAtMs === 'number' && Number.isFinite(o.fullBrushAtMs)) a.fullBrushAtMs = o.fullBrushAtMs;
  return a;
}

/** One answer per id (the newest wins, in its place), newest `max` kept, order kept. */
export function uniqueAnswers(list: readonly LocalWatchAnswer[], max = WATCH_ANSWERS_HARD_MAX): LocalWatchAnswer[] {
  const seen = new Set<string>();
  const out: LocalWatchAnswer[] = [];
  for (let i = list.length - 1; i >= 0 && out.length < max; i--) {
    if (seen.has(list[i].id)) continue;
    seen.add(list[i].id);
    out.push(list[i]);
  }
  return out.reverse();
}

function newestUnique(list: readonly string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = list.length - 1; i >= 0 && out.length < max; i--) {
    if (seen.has(list[i])) continue;
    seen.add(list[i]);
    out.push(list[i]);
  }
  return out.reverse();
}

/**
 * The local fields of a stored save, checked: each is kept only in its valid shape, and absent
 * otherwise. Answers are never trimmed here below the hard bound (trimming needs the journal).
 */
export function sanitizeLocalFields(obj: Record<string, unknown>): Partial<LocalFields> {
  const out: Partial<LocalFields> = {};
  if (Array.isArray(obj.localPaidBrushIds)) {
    // Trimming depends on the pending session keys. Never trim merely because the save was read.
    const ids = newestUnique(obj.localPaidBrushIds.filter(isId), obj.localPaidBrushIds.length);
    if (ids.length) out.localPaidBrushIds = ids;
  }
  if (Array.isArray(obj.localWatchAnswers)) {
    const answers = uniqueAnswers(
      obj.localWatchAnswers.map(sanitizeAnswer).filter((a): a is LocalWatchAnswer => a !== null)
    );
    if (answers.length > 0) out.localWatchAnswers = answers;
  }
  if (isId(obj.localEraseId) && obj.localEraseId !== ROOT_ERASE_ID) out.localEraseId = obj.localEraseId;
  if (Array.isArray(obj.localEraseSuperseded)) {
    const ids = newestUnique(obj.localEraseSuperseded.filter(isId), ERASE_SUPERSEDED_MAX);
    if (ids.length > 0) out.localEraseSuperseded = ids;
  }
  const cutoff = obj.localWatchEraseCutoffMs;
  if (typeof cutoff === 'number' && Number.isFinite(cutoff) && cutoff >= 0) {
    out.localWatchEraseCutoffMs = Math.min(Math.floor(cutoff), Number.MAX_SAFE_INTEGER);
  }
  const upTo = obj.localWatchEraseUpToN;
  if (typeof upTo === 'number' && Number.isInteger(upTo) && upTo >= 0) out.localWatchEraseUpToN = upTo;
  if (obj.localWatchCutoffUnknown === true) out.localWatchCutoffUnknown = true;
  if (isId(obj.localKeptCopyCapture)) out.localKeptCopyCapture = obj.localKeptCopyCapture;
  return out;
}

/** Makes `target`'s local fields exactly `fields` (absent ones deleted, so no key is left undefined). */
export function setLocalFields(target: MouthLifeSaveV2, fields: Partial<LocalFields>): MouthLifeSaveV2 {
  const t = target as unknown as Record<string, unknown>;
  for (const k of LOCAL_SAVE_FIELDS) {
    const v = fields[k];
    if (v === undefined) delete t[k];
    else t[k] = v;
  }
  return target;
}

export function localFieldsOf(save: MouthLifeSaveV2): Partial<LocalFields> {
  const out: Record<string, unknown> = {};
  for (const k of LOCAL_SAVE_FIELDS) if (save[k] !== undefined) out[k] = structuredCloneJson(save[k]);
  return out as Partial<LocalFields>;
}

function structuredCloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/**
 * Two tabs of this device changed the save at once (`mergeConcurrentSaves`). Both are this device,
 * so their local fields are joined: answers by id (the stored side's answer for an id both hold),
 * the later cutoff, the erase identity of the stored side. The caller only merges saves of the same
 * erase lineage; another lineage is taken whole.
 */
export function joinLocalFields(
  base: MouthLifeSaveV2,
  ours: MouthLifeSaveV2,
  theirs: MouthLifeSaveV2
): Partial<LocalFields> {
  const out: Partial<LocalFields> = localFieldsOf(theirs);
  const theirAnswers = theirs.localWatchAnswers ?? [];
  const theirIds = new Set(theirAnswers.map((a) => a.id));
  const joined = [...theirAnswers, ...(ours.localWatchAnswers ?? []).filter((a) => !theirIds.has(a.id))];
  if (joined.length > 0) out.localWatchAnswers = uniqueAnswers(structuredCloneJson(joined));
  else delete out.localWatchAnswers;
  const cutoff = Math.max(ours.localWatchEraseCutoffMs ?? -1, theirs.localWatchEraseCutoffMs ?? -1);
  if (cutoff >= 0) out.localWatchEraseCutoffMs = cutoff;
  const supers = newestUnique([...(theirs.localEraseSuperseded ?? []), ...(ours.localEraseSuperseded ?? [])], ERASE_SUPERSEDED_MAX);
  if (supers.length > 0) out.localEraseSuperseded = supers;
  // Still waiting to adopt only if both sides are.
  if (!(ours.localWatchCutoffUnknown && theirs.localWatchCutoffUnknown)) delete out.localWatchCutoffUnknown;
  // The capture token: a change made on one side only is kept (a cleared token stays cleared).
  const capture = ours.localKeptCopyCapture === base.localKeptCopyCapture ? theirs.localKeptCopyCapture : ours.localKeptCopyCapture;
  if (capture !== undefined && theirs.localKeptCopyCapture !== undefined) out.localKeptCopyCapture = capture;
  else delete out.localKeptCopyCapture;
  return out;
}

/**
 * Trimming, done only where the journal snapshot is at hand (settlement): every id the journal
 * still holds is kept, plus the newest 200 others, in their order (state table M1).
 */
export function trimWatchAnswers(list: readonly LocalWatchAnswer[], journalIds: ReadonlySet<string>): LocalWatchAnswer[] {
  let others = 0;
  const keep: boolean[] = new Array(list.length).fill(false);
  for (let i = list.length - 1; i >= 0; i--) {
    if (journalIds.has(list[i].id)) keep[i] = true;
    else if (others < WATCH_ANSWERS_KEEP_OTHERS) {
      others++;
      keep[i] = true;
    }
  }
  return list.filter((_, i) => keep[i]);
}

/** The reminder times of the save's watch answers (one per answer, only for full brushes). */
export function watchFullBrushTimes(save: MouthLifeSaveV2): number[] {
  return (save.localWatchAnswers ?? [])
    .map((a) => a.fullBrushAtMs)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
}
