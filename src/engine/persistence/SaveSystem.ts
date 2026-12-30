import { MAX_OVERDRIVE_RUNS, MAX_SUPPLY_BEACONS } from '../../config/gameConfig';
import {
  BONUS_CITIES,
  HISTORY_NOTE_IDS,
  HOST_CITIES,
  ALL_CITIES,
  HOST_CITY_IDS,
  REALISTIC_SKIN_TONES,
} from '../../config/hostsAndHistory';
import { UPGRADE_CATALOG, UPGRADE_IDS } from '../../config/upgrades';
import { CompanionArchSim, createInitialCompanionState } from '../companion/CompanionArchSim';
import { clearDiary } from '../diagnostics/testDiary';
import type { EventBus } from '../EventBus';
import { reminderTimeMs } from '../../config/brushDays';
import { HabitBank, brushRewardDay, formatLocalDateKey, isPrunedDailyLogDay } from './HabitBank';
import { withSaveWrite } from './saveWrite';
import { beginSettling, clearBrushNotes, endSettling, type BrushSettlement } from './pendingBrush';
import {
  ERASE_SUPERSEDED_MAX,
  ROOT_ERASE_ID,
  eraseIdOf,
  joinLocalFields,
  localFieldsOf,
  sanitizeLocalFields,
  setLocalFields,
  stripLocalFields,
  trimWatchAnswers,
  type LocalFields,
} from './watchLocal';
import { watchRewardInputs, type WatchAnswer, type WatchBrushRecord, type WatchRewardInputs } from './watchRecord';
import type {
  AppEventMap,
  LocalWatchAnswer,
  MasteryGrade,
  MouthLifeSaveV2,
  QualityTier,
  ScoreBreakdown,
  WorldRecord,
} from '../types';

export const SAVE_STORAGE_KEY = 'mouthlife_save_v2';
export const SYNC_CODE_PREFIX = 'ML2:';
/** Changes on every Erase Save, so another tab knows a fresh save replaced the old one (H01). */
export const SAVE_GENERATION_KEY = 'mouthlife_save_generation';
/** The bytes of a stored save this build could not read, kept before anything replaces them (H02). */
export const SAVE_UNREADABLE_COPY_KEY = 'mouthlife_save_v2_unreadable';
/** A copy of a version-1 save, kept before its first rewrite in the version-2 shape (H02). */
export const SAVE_V1_COPY_KEY = 'mouthlife_save_v1_copy';
/**
 * The bonus-city records of the last save this build wrote. A page still running the five-city build
 * (an open tab, an old offline cache) drops them from the save when it writes; this puts them back.
 */
export const SAVE_BONUS_COPY_KEY = 'mouthlife_save_bonus_copy';
/** Everything of an old save kept beside the save itself: Erase Save removes each one. */
const KEPT_COPY_KEYS = [SAVE_UNREADABLE_COPY_KEY, SAVE_V1_COPY_KEY, SAVE_BONUS_COPY_KEY] as const;
/** Written and read back once before a watch brush is settled: storage that does not keep it is refused. */
const STORAGE_PROBE_KEY = 'mouthlife.watch.storageProbe';

/**
 * A kept copy of an old or unreadable save (state table §3.4): `{v: 1, lineage, raw}` when the
 * erase lineage of the save it copies is known, `{v: 1, capture, raw}` with a fresh token when it
 * is not (an unreadable save). A copy from before this version is the bare text, lineage root.
 */
export interface KeptCopy {
  raw: string;
  lineage?: string;
  capture?: string;
  /** A bare copy written before copies carried their lineage. */
  legacy?: true;
}

export function readKeptCopy(text: string | null | undefined): KeptCopy | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as Record<string, unknown> | null;
    if (o && typeof o === 'object' && !Array.isArray(o) && o.v === 1 && typeof o.raw === 'string') {
      if (typeof o.lineage === 'string' && o.lineage) return { raw: o.raw, lineage: o.lineage };
      if (typeof o.capture === 'string' && o.capture) return { raw: o.raw, capture: o.capture };
    }
  } catch {
    // not one of ours: a bare copy
  }
  return { raw: text, lineage: ROOT_ERASE_ID, legacy: true };
}

/**
 * What an Erase Save gives the fresh save (state table §3.1): a new erase id, the ids its lineage
 * replaced, a cutoff that never moves back along a lineage, the journal's append bound when the
 * journal could be read, and the answers carried over (without their reminder times).
 */
export interface EraseIdentity {
  id: string;
  superseded: string[];
  cutoffMs: number;
  upToN?: number;
  answers: LocalWatchAnswer[];
}

/** The parts of a journal snapshot an erase reads. */
export interface EraseJournalView {
  cutoffMs: number;
  lastN: number;
  entries: readonly { id: string; answer?: WatchAnswer; terminal?: true }[];
}

/**
 * The identity an erase of `save` makes. `journal` is the snapshot read just before (null when the
 * journal could not be read, or on a build that has none); `id` is given only when the erase takes
 * an id the journal already holds (state table §3.2 rule 3), and then no append bound is kept.
 */
export function eraseIdentityFor(
  save: MouthLifeSaveV2,
  journal: EraseJournalView | null,
  nowMs: number,
  id?: string
): EraseIdentity {
  const lineage = eraseIdOf(save);
  const superseded = [...(save.localEraseSuperseded ?? []).filter((s) => s !== lineage), lineage].slice(-ERASE_SUPERSEDED_MAX);
  const cutoffMs = Math.max(Math.floor(nowMs), save.localWatchEraseCutoffMs ?? 0, journal?.cutoffMs ?? 0);
  const answers: LocalWatchAnswer[] = (save.localWatchAnswers ?? []).map((a) => ({ id: a.id, ions: a.ions, stamp: a.stamp, full: a.full }));
  const have = new Set(answers.map((a) => a.id));
  // The save's stored answer wins; for an id it does not hold, the journal's. A new erase reads the
  // snapshot from before the journal takes it, so every answered entry is about to turn T(a) and is
  // carried (T1, T4). Erased again with the journal's id (rule 3, E2/E4), the journal has already
  // applied the erase: only its terminal answers are carried, and a brush paid after the erase whose
  // payment a rollback lost is settled again into the fresh save, once (N9; W6 review).
  for (const e of journal?.entries ?? []) {
    if (e.answer && (id === undefined || e.terminal) && !have.has(e.id)) {
      have.add(e.id);
      answers.push({ id: e.id, ions: e.answer.ions, stamp: e.answer.stamp, full: e.answer.full });
    }
  }
  const identity: EraseIdentity = { id: id ?? newGenerationId(), superseded: superseded.filter((s) => s !== id), cutoffMs, answers };
  if (journal && id === undefined) identity.upToN = journal.lastN;
  return identity;
}

/** The erase lineage a stored save's text names (root when it names none or cannot be read). */
function lineageOfRaw(rawText: string): string {
  try {
    const obj: unknown = JSON.parse(rawText);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      const id = sanitizeLocalFields(obj as Record<string, unknown>).localEraseId;
      if (id !== undefined) return id;
    }
  } catch {
    // Not JSON: no lineage to read.
  }
  return ROOT_ERASE_ID;
}

function freshLocalFields(identity: EraseIdentity): Partial<LocalFields> {
  const out: Partial<LocalFields> = { localWatchEraseCutoffMs: identity.cutoffMs };
  if (identity.id !== ROOT_ERASE_ID) out.localEraseId = identity.id;
  if (identity.superseded.length > 0) out.localEraseSuperseded = [...identity.superseded];
  if (identity.upToN !== undefined) out.localWatchEraseUpToN = identity.upToN;
  if (identity.answers.length > 0) {
    out.localWatchAnswers = identity.answers.map((a) => ({ id: a.id, ions: a.ions, stamp: a.stamp, full: a.full }));
  }
  return out;
}

/** What settling one watch record did, or why it was refused (nothing written then). */
export type WatchSettleResult =
  | {
      ok: true;
      kind: 'paid' | 'stored' | 'zero';
      answer: LocalWatchAnswer;
      reward?: BrushSettlement;
      inputs?: WatchRewardInputs;
    }
  | { ok: false; reason: 'busy' | 'suspended' | 'generation' | 'storage' | 'unknown' | 'lineage' | 'write' };

export interface WatchSettleInput {
  record: WatchBrushRecord;
  /** The journal's current erase id in the drain's snapshot. */
  snapshotEraseId: string;
  journalCutoffMs: number;
  /** Every id the journal holds: their answers are never trimmed away. */
  journalIds: ReadonlySet<string>;
  /** Whether the rinse step is on here (Apple's `rinseAllowed`). */
  rinseAllowed: boolean;
}

/** The save's erase identity and watch answers, as `WatchSettlement` reads them. */
export interface WatchEraseState {
  eraseId: string;
  superseded: string[];
  cutoffMs: number;
  upToN?: number;
  unknown: boolean;
  capture?: string;
  answers: LocalWatchAnswer[];
}

const GRADE_ORDER: Record<MasteryGrade, number> = {
  NONE: 0,
  C: 1,
  B: 2,
  A: 3,
  S: 4,
  FLUORAPATITE_GOLD: 5,
};

const CAMPAIGN_UNLOCK_ORDER = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'] as const;

/**
 * Ensures campaign worlds unlock sequentially when the preceding stage is cleared
 * OR when monotonic Habit Stamp milestones are met (`world_1` is always unlocked).
 */
export function reconcileWorldUnlocks(save: MouthLifeSaveV2): void {
  for (const city of HOST_CITIES) {
    const rec = save.worlds[city.worldId] ?? createDefaultWorldRecord(city.worldId === 'world_1');
    if (
      city.worldId === 'world_1' ||
      rec.completed ||
      save.totalBrushStamps >= city.unlockStampsRequired
    ) {
      rec.unlocked = true;
    }
    save.worlds[city.worldId] = rec;
  }

  for (let i = 1; i < CAMPAIGN_UNLOCK_ORDER.length; i++) {
    const prevId = CAMPAIGN_UNLOCK_ORDER[i - 1];
    const currId = CAMPAIGN_UNLOCK_ORDER[i];
    if (save.worlds[prevId]?.completed) {
      const rec = save.worlds[currId] ?? createDefaultWorldRecord(true);
      rec.unlocked = true;
      save.worlds[currId] = rec;
    }
  }
}

/**
 * The largest count a save or Sync Code may carry (revision, ions, stamps), as in the app
 * (`maxImportedCounter`). Above 2^53 a JavaScript number stops counting up by one, so a hand-made
 * code at Number.MAX_SAFE_INTEGER froze the revision and let an old code refund spent ions forever.
 */
const MAX_IMPORTED_COUNTER = 1_000_000_000;

/** Which slot each upgrade belongs in: an upgrade is equipped only in its own slot (as in the app). */
const UPGRADE_SLOT = new Map(UPGRADE_CATALOG.map((u) => [u.id, u.slot] as const));

function clampInt(val: unknown, min: number, max = Number.MAX_SAFE_INTEGER, fallback = min): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

function clampFloat(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function createDefaultWorldRecord(unlocked = false): WorldRecord {
  return {
    unlocked,
    completed: false,
    timesCleared: 0,
    bestScore: 0,
    bestGrade: 'NONE',
    bestCleanlinessPct: 0,
    sitesRestoredMax: 0,
  };
}

export function createDefaultSave(nowEpochMs = Date.now()): MouthLifeSaveV2 {
  const worlds: Record<string, WorldRecord> = {};
  for (const city of HOST_CITIES) {
    worlds[city.worldId] = createDefaultWorldRecord(city.worldId === 'world_1');
  }

  return {
    schemaVersion: 2,
    saveRevision: 1,
    lastSavedEpochMs: nowEpochMs,
    hasSeenCosmicIntro: false,
    playerProfile: {
      displayName: 'Explorer',
      skinToneIndex: 3,
      homeCityId: 'toronto',
    },
    companion: createInitialCompanionState(nowEpochMs),
    totalBrushStamps: 0,
    fluorideIons: 0,
    dailySlotsByDate: {},
    pendingSupplyBeacons: 0,
    remineralizedOverdriveRuns: 0,
    unlockedUpgrades: [],
    equippedUpgrades: {
      brush: null,
      floss: null,
      rinse: null,
    },
    unlockedHistoryNotes: ['cosmic_hydroxyapatite'],
    qualityPreference: 'auto',
    worlds,
  };
}

/** How many brushing days a save keeps: the newest ones (see the day rule in `migrateSave`). */
export const DAILY_LOG_MAX_DAYS = 45;

/**
 * Pure migration & validation pipeline.
 * Supports both schemaVersion: 2 and synthetic legacy schemaVersion: 1 fixtures,
 * strips unknown registry IDs safely, and clamps numeric bounds.
 */
export function migrateSave(raw: unknown, nowEpochMs = Date.now()): MouthLifeSaveV2 {
  const base = createDefaultSave(nowEpochMs);
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  const version = obj.schemaVersion;

  if (version !== 1 && version !== 2) {
    return base;
  }

  base.saveRevision = clampInt(obj.saveRevision, 1, MAX_IMPORTED_COUNTER, 1);
  base.lastSavedEpochMs = clampInt(
    obj.lastSavedEpochMs,
    0,
    Number.MAX_SAFE_INTEGER,
    nowEpochMs
  );
  base.hasSeenCosmicIntro =
    typeof obj.hasSeenCosmicIntro === 'boolean' ? obj.hasSeenCosmicIntro : version === 1;

  // Monotonic stamps & currency (map V1 fluorideCrystals -> fluorideIons)
  base.totalBrushStamps = clampInt(obj.totalBrushStamps, 0, MAX_IMPORTED_COUNTER);
  const rawIons = version === 1 ? obj.fluorideCrystals : obj.fluorideIons;
  base.fluorideIons = clampInt(rawIons, 0, MAX_IMPORTED_COUNTER);

  // Beacons & Overdrive (map V1 remineralizedBuffRunsRemaining -> remineralizedOverdriveRuns)
  base.pendingSupplyBeacons = clampInt(obj.pendingSupplyBeacons, 0, MAX_SUPPLY_BEACONS, 0);
  const rawOverdrive =
    version === 1 ? obj.remineralizedBuffRunsRemaining : obj.remineralizedOverdriveRuns;
  base.remineralizedOverdriveRuns = clampInt(rawOverdrive, 0, MAX_OVERDRIVE_RUNS, 0);

  // Daily slots (V1 stored numbers; V2 stores { fullRewards, tips })
  if (obj.dailySlotsByDate && typeof obj.dailySlotsByDate === 'object') {
    // Keep the 45 most recent days by date, not by the order the keys happen to be stored in:
    // a merged Sync Code can list an old day after a new one (M01).
    const dated = Object.entries(obj.dailySlotsByDate as Record<string, unknown>)
      .filter(([dateKey]) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    // Days that can have happened come first: everything up to tomorrow (tomorrow, because a code
    // may come from a device a time zone ahead). Days dated later only fill the room that is left.
    // A crafted code full of days in the year 9999 can then never push the real days out, and a
    // device whose own clock is set too early still keeps its newest days. The Swift twin
    // (SaveSystem.swift migrateSave) follows the same rule, so one code keeps the same days in both.
    const tomorrow = formatLocalDateKey(new Date(nowEpochMs + 86_400_000));
    const happened = dated.filter(([dateKey]) => dateKey <= tomorrow).slice(-DAILY_LOG_MAX_DAYS);
    const room = DAILY_LOG_MAX_DAYS - happened.length;
    const later = room > 0 ? dated.filter(([dateKey]) => dateKey > tomorrow).slice(-room) : [];
    for (const [dateKey, val] of [...happened, ...later]) {
      if (typeof val === 'number') {
        base.dailySlotsByDate[dateKey] = {
          fullRewards: clampInt(val, 0, 2, 0),
          tips: 0,
        };
      } else if (val && typeof val === 'object') {
        const vObj = val as Record<string, unknown>;
        base.dailySlotsByDate[dateKey] = {
          fullRewards: clampInt(vObj.fullRewards, 0, 2, 0),
          tips: clampInt(vObj.tips, 0, 3, 0),
        };
      }
    }
  }

  // Player profile
  if (obj.playerProfile && typeof obj.playerProfile === 'object') {
    const p = obj.playerProfile as Record<string, unknown>;
    const rawName = typeof p.displayName === 'string' ? p.displayName.trim() : '';
    base.playerProfile = {
      // Nothing left after the cut (no name, or one "letter" too long to keep): the usual name.
      displayName: truncateDisplayName(rawName) || 'Explorer',
      skinToneIndex: clampInt(p.skinToneIndex, 0, REALISTIC_SKIN_TONES.length - 1, 3),
      homeCityId:
        typeof p.homeCityId === 'string' && HOST_CITY_IDS.has(p.homeCityId)
          ? p.homeCityId
          : 'toronto',
    };
  }

  // Companion hydration
  if (obj.companion && typeof obj.companion === 'object') {
    const c = obj.companion as Record<string, unknown>;
    const rawTreats = Array.isArray(c.recentTreatTimestampsMs)
      ? c.recentTreatTimestampsMs
          .filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
          .slice(-12)
      : [];
    base.companion = {
      smoothnessIndex: clampFloat(c.smoothnessIndex, 0, 100, 90),
      enamelShield: clampFloat(c.enamelShield, 0, 100, 100),
      dentinShield: clampFloat(c.dentinShield, 0, 100, 100),
      pulpIntegrity: clampFloat(c.pulpIntegrity, 0, 100, 100),
      unclaimedIdleIons: clampInt(c.unclaimedIdleIons, 0, 72, 0),
      recentTreatTimestampsMs: rawTreats,
      lastEvaluatedEpochMs: clampInt(
        c.lastEvaluatedEpochMs,
        0,
        Number.MAX_SAFE_INTEGER,
        nowEpochMs
      ),
    };
  } else if (version === 1) {
    base.companion = {
      smoothnessIndex: 90,
      enamelShield: 100,
      dentinShield: 100,
      pulpIntegrity: 100,
      unclaimedIdleIons: 0,
      recentTreatTimestampsMs: [],
      lastEvaluatedEpochMs: nowEpochMs,
    };
  }

  // Registry-sanitized upgrades
  if (Array.isArray(obj.unlockedUpgrades)) {
    const valid = new Set<string>();
    for (const id of obj.unlockedUpgrades) {
      if (typeof id === 'string') {
        // Support V1 alias 'angled_bass_bristles' -> 'angled_bass_array'
        const mapped = id === 'angled_bass_bristles' ? 'angled_bass_array' : id;
        if (UPGRADE_IDS.has(mapped)) valid.add(mapped);
      }
    }
    base.unlockedUpgrades = Array.from(valid);
  }

  if (version === 1 && typeof obj.equippedBrushUpgrade === 'string') {
    const mapped =
      obj.equippedBrushUpgrade === 'angled_bass_bristles'
        ? 'angled_bass_array'
        : obj.equippedBrushUpgrade;
    if (UPGRADE_IDS.has(mapped) && base.unlockedUpgrades.includes(mapped) && UPGRADE_SLOT.get(mapped) === 'brush') {
      base.equippedUpgrades.brush = mapped;
    }
  } else if (obj.equippedUpgrades && typeof obj.equippedUpgrades === 'object') {
    const eq = obj.equippedUpgrades as Record<string, unknown>;
    for (const slot of ['brush', 'floss', 'rinse'] as const) {
      const val = eq[slot];
      if (
        typeof val === 'string' &&
        UPGRADE_IDS.has(val) &&
        base.unlockedUpgrades.includes(val) &&
        UPGRADE_SLOT.get(val) === slot
      ) {
        base.equippedUpgrades[slot] = val;
      }
    }
  }

  // Registry-sanitized history notes
  if (Array.isArray(obj.unlockedHistoryNotes)) {
    const notes = new Set<string>(['cosmic_hydroxyapatite']);
    for (const nId of obj.unlockedHistoryNotes) {
      if (typeof nId === 'string' && HISTORY_NOTE_IDS.has(nId)) {
        notes.add(nId);
      }
    }
    base.unlockedHistoryNotes = Array.from(notes);
  }

  if (
    obj.qualityPreference === 'auto' ||
    obj.qualityPreference === 'low' ||
    obj.qualityPreference === 'medium' ||
    obj.qualityPreference === 'ultra'
  ) {
    base.qualityPreference = obj.qualityPreference;
  }

  // Worlds migration (V1 worldProgress vs V2 worlds)
  const rawWorlds =
    version === 1
      ? (obj.worldProgress as Record<string, unknown> | undefined)
      : (obj.worlds as Record<string, unknown> | undefined);

  if (rawWorlds && typeof rawWorlds === 'object') {
    for (const city of ALL_CITIES) {
      const wid = city.worldId;
      const entry = rawWorlds[wid];
      if (entry && typeof entry === 'object') {
        const w = entry as Record<string, unknown>;
        const completed = Boolean(w.completed);
        const bestGradeRaw = w.bestGrade;
        // Only the six grade names themselves count. A plain `in` test also says yes to names
        // every object inherits ("constructor", "toString"), and a crafted code could use one to
        // replace a real grade with a word that no later win can beat. (Not Object.hasOwn: older
        // Safari lacks it.)
        const bestGrade: MasteryGrade =
          typeof bestGradeRaw === 'string' && Object.prototype.hasOwnProperty.call(GRADE_ORDER, bestGradeRaw)
            ? (bestGradeRaw as MasteryGrade)
            : completed
              ? 'B'
              : 'NONE';
        base.worlds[wid] = {
          unlocked: wid === 'world_1' || Boolean(w.unlocked) || completed,
          completed,
          timesCleared: clampInt(w.timesCleared, 0, 999999, completed ? 1 : 0),
          bestScore: clampInt(w.bestScore, 0, 999999, 0),
          bestGrade,
          bestCleanlinessPct: clampFloat(w.bestCleanlinessPct, 0, 100, 0),
          sitesRestoredMax: clampInt(
            w.sitesRestoredMax ?? w.citizensRescuedMax,
            0,
            999,
            0
          ),
        };
      }
    }
  }

  reconcileWorldUnlocks(base);
  // This device's own fields, checked (state table §1). They come last and only when present, so a
  // save without them reads and writes exactly as before.
  setLocalFields(base, sanitizeLocalFields(obj));
  return base;
}

export function encodeSaveToSyncCode(save: MouthLifeSaveV2): string {
  // The local fields never leave the device (I8): the code of a save is the code it had without them.
  const bytes = new TextEncoder().encode(JSON.stringify(stripLocalFields(save)));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${SYNC_CODE_PREFIX}${b64}`;
}

/**
 * First 24 visible characters of a name. Cutting by UTF-16 units can split an emoji in half and
 * leave a broken character that the native app then refuses to import, so cut by whole characters.
 *
 * One visible character can carry any number of stacked marks, so 24 of them can still be very
 * long: a crafted name made a save's own Sync Code too long to be read back. So the name also stops
 * before it passes 256 UTF-16 units, still at a whole character. A first character that is too long
 * by itself leaves nothing, and the caller then uses the usual name. The Swift twin
 * (SaveSystem.truncateDisplayName) cuts the same way, so one code gives one name in both editions.
 */
export function truncateDisplayName(
  name: string,
  maxChars = DISPLAY_NAME_MAX_CHARS,
  maxUnits = DISPLAY_NAME_MAX_UNITS
): string {
  const out: string[] = [];
  let units = 0;
  /** Adds one whole character, or says no when either limit would be passed. */
  const take = (character: string): boolean => {
    if (out.length >= maxChars || units + character.length > maxUnits) return false;
    out.push(character);
    units += character.length;
    return true;
  };
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name)) {
      if (!take(segment)) break;
    }
  } else {
    // An older browser: whole code points, so an emoji is still never split in half.
    for (const codePoint of name) {
      if (!take(codePoint)) break;
    }
  }
  return out.join('');
}

/** The most visible characters a name keeps. */
export const DISPLAY_NAME_MAX_CHARS = 24;
/** The most UTF-16 units a name keeps, whatever its characters are made of. */
export const DISPLAY_NAME_MAX_UNITS = 256;

export function decodeSaveFromSyncCode(
  code: string,
  nowEpochMs = Date.now()
): MouthLifeSaveV2 {
  const trimmed = code.trim();
  if (!trimmed.startsWith(SYNC_CODE_PREFIX)) {
    throw new Error('This is not a MouthLife code. It should start with ML2:');
  }
  // Codes get line-wrapped by mail and chat apps, and some tools re-pad them: strip whitespace,
  // allow trailing '=' padding and the standard Base64 '+' '/' alphabet as well as Base64URL.
  const compact = trimmed.slice(SYNC_CODE_PREFIX.length).replace(/\s+/g, '');
  // A code cut short or mistyped gets one plain message (as in the native app), never a decoder's.
  const damaged = 'This code is damaged and can’t be read.';
  if (compact.length === 0 || compact.length > 65536 || !/^[A-Za-z0-9\-_+/]+=*$/.test(compact)) {
    throw new Error(damaged);
  }
  const body = compact.replace(/=+$/, '');
  if (body.length % 4 === 1) {
    throw new Error(damaged);
  }
  let stdB64 = body.replace(/-/g, '+').replace(/_/g, '/');
  while (stdB64.length % 4 !== 0) {
    stdB64 += '=';
  }
  let parsed: unknown;
  try {
    const bin = atob(stdB64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const jsonText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error(damaged);
  }
  return migrateCheckedSave(parsed, nowEpochMs);
}

function migrateCheckedSave(parsed: unknown, nowEpochMs: number): MouthLifeSaveV2 {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !('schemaVersion' in parsed)) {
    throw new Error('This code is missing its version number.');
  }
  const v = (parsed as { schemaVersion?: unknown }).schemaVersion;
  if (v !== 1 && v !== 2) {
    throw new Error('This code is from a version this app can’t read.');
  }
  // A code or backup file is another device's save: none of its local fields come in.
  return stripLocalFields(migrateSave(parsed, nowEpochMs));
}

/**
 * What the Import box and the backup-file button accept: an `ML2:` Sync Code, or the text of a
 * `backup.mouthlife.json` file from the Download button (H08). Both go through the same checks
 * and migration. The Swift twin is `SaveSystem.decodeSaveFromText`.
 */
export function decodeSaveFromText(text: string, nowEpochMs = Date.now()): MouthLifeSaveV2 {
  const trimmed = text.trim().replace(/^﻿/, '');
  if (!trimmed.startsWith('{')) {
    return decodeSaveFromSyncCode(trimmed, nowEpochMs);
  }
  if (trimmed.length > 262144) {
    throw new Error('This code is damaged and can’t be read.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('This code is damaged and can’t be read.');
  }
  return migrateCheckedSave(parsed, nowEpochMs);
}

/** A save as read back from storage: readable, damaged, or written by a newer version (H02). */
export type StoredSaveRead =
  | { kind: 'ok'; save: MouthLifeSaveV2; schemaVersion: 1 | 2 }
  | { kind: 'unreadable' }
  | { kind: 'newer-version'; schemaVersion: number };

export function readStoredSave(rawText: string, nowEpochMs = Date.now()): StoredSaveRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { kind: 'unreadable' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { kind: 'unreadable' };
  const v = (parsed as { schemaVersion?: unknown }).schemaVersion;
  if (v === 1 || v === 2) return { kind: 'ok', save: migrateSave(parsed, nowEpochMs), schemaVersion: v };
  if (typeof v === 'number' && Number.isFinite(v) && v > 2) return { kind: 'newer-version', schemaVersion: v };
  return { kind: 'unreadable' };
}

/** How `SaveSystem.load` found the stored save. */
export type SaveLoadOutcome = 'new' | 'loaded' | 'unreadable' | 'newer-version' | 'unavailable';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  /** Optional: Erase Save uses it to take the kept copies of an old save out of storage. */
  removeItem?(key: string): void;
}

/** The save an action was taken on: a write that belongs to it never lands in the save after an erase. */
interface SaveOwner {
  generation: string;
  eraseId: string;
}

/**
 * One player's save, kept in `localStorage`, which every open tab of the game shares.
 *
 * Tabs never trust their own copy blindly (H01). Before every write, a tab folds in any save
 * another tab stored since it last looked, merging with `mergeConcurrentSaves` so that one tab's
 * city clear and another's profile edit both survive. Erase Save changes the generation key, and
 * a tab that sees a new generation takes the fresh save as it is, so closing an old tab can never
 * write erased progress back. Page hide writes only when this tab holds something the store lacks.
 */
export class SaveSystem {
  private memoryStore = new Map<string, string>();
  private currentSave: MouthLifeSaveV2;
  /** The stored text this tab last read or wrote, and that save as parsed: the common ancestor
   *  when another tab's newer write has to be merged in. */
  private lastSeenRaw: string | null = null;
  private lastSeenSave: MouthLifeSaveV2 | null = null;
  /** A finished mission's save that play went on with although it could not be read back. */
  private unreadWrite: string | null = null;
  private generation = '';
  /** The store dropped this tab's marker (`restoreMarker`): the next save that lands does without one. */
  private markerDropped = false;
  /** Play continues in memory while storage is unavailable or holds a newer save. */
  private persistenceSuspended = false;
  private outcome: SaveLoadOutcome = 'new';
  /** Whether the last fresh save (`resetToFreshSave`) reached storage. */
  private freshStored = true;

  constructor(
    private readonly bus: EventBus,
    private readonly customStorage?: StorageLike
  ) {
    this.currentSave = createDefaultSave();
  }

  private getStorage(): StorageLike {
    if (this.customStorage) return this.customStorage;
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    return {
      getItem: (k) => this.memoryStore.get(k) ?? null,
      setItem: (k, v) => {
        this.memoryStore.set(k, v);
      },
    };
  }

  // A read exception does not mean an empty slot. A transient failure gets one retry.
  // If both fail, keep play in memory until a reload can establish the saved identity.
  private readPrimary(): string | null | undefined {
    try {
      return this.getStorage().getItem(SAVE_STORAGE_KEY);
    } catch {
      try {
        return this.getStorage().getItem(SAVE_STORAGE_KEY);
      } catch {
        this.persistenceSuspended = true;
        this.outcome = 'unavailable';
        return undefined;
      }
    }
  }

  /** Optional storage keys can be missing or throw (private browsing, blocked site data). */
  private readKey(key: string): string | null {
    try {
      return this.getStorage().getItem(key);
    } catch {
      return null;
    }
  }

  private writeKey(key: string, value: string): boolean {
    try {
      this.getStorage().setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Keeps the first copy only, so a later problem never overwrites the bytes worth recovering.
   * An empty value is no copy: it is what Erase Save leaves in a store that cannot remove a key.
   *
   * The copy carries the erase lineage of the save it copies, or, when that cannot be read, a fresh
   * capture token (state table §3.4); the token is returned. An existing copy is never re-stamped,
   * and then nothing is captured (null).
   */
  private keepCopy(key: string, rawText: string, stamp: { lineage: string } | 'capture'): string | null {
    if (this.readKey(key)) return null;
    const capture = stamp === 'capture' ? newGenerationId() : null;
    const copy = capture !== null ? { v: 1, capture, raw: rawText } : { v: 1, lineage: (stamp as { lineage: string }).lineage, raw: rawText };
    return this.writeKey(key, JSON.stringify(copy)) ? capture : null;
  }

  private removeKey(key: string): void {
    this.memoryStore.delete(key);
    try {
      const storage = this.getStorage();
      if (storage.removeItem) storage.removeItem(key);
      // A store that cannot remove a key at least gives up the old save's bytes.
      else if (storage.getItem(key) !== null) storage.setItem(key, '');
    } catch {
      // Storage refused (private browsing, blocked site data): nothing more can be done here.
    }
  }

  /** The stored save, with any bonus city an older build dropped from it put back. */
  private readStored(rawText: string, nowEpochMs: number): StoredSaveRead {
    const read = readStoredSave(rawText, nowEpochMs);
    if (read.kind === 'ok') this.restoreBonusCities(read.save, nowEpochMs);
    return read;
  }

  /** Only into the save the copy was made from: an erase changes the generation, the erase id or both. */
  private restoreBonusCities(save: MouthLifeSaveV2, nowEpochMs: number): void {
    const text = this.readKey(SAVE_BONUS_COPY_KEY);
    if (!text) return;
    let copy: unknown;
    try {
      copy = JSON.parse(text);
    } catch {
      return;
    }
    if (!isPlainObject(copy) || copy.v !== 1) return;
    if (copy.lineage !== eraseIdOf(save) || copy.generation !== (this.readKey(SAVE_GENERATION_KEY) ?? '')) return;
    const kept = migrateSave({ schemaVersion: 2, worlds: copy.worlds, unlockedHistoryNotes: copy.notes }, nowEpochMs);
    for (const { worldId, historyNoteId } of BONUS_CITIES) {
      if (!save.worlds[worldId] && kept.worlds[worldId]) save.worlds[worldId] = kept.worlds[worldId];
      if (kept.unlockedHistoryNotes.includes(historyNoteId) && !save.unlockedHistoryNotes.includes(historyNoteId)) {
        save.unlockedHistoryNotes.push(historyNoteId);
      }
    }
  }

  /** After each stored save: the copy always matches it, and goes when the save has no bonus city. */
  private keepBonusCities(save: MouthLifeSaveV2): void {
    const cities = BONUS_CITIES.filter(({ worldId }) => save.worlds[worldId]);
    const notes = BONUS_CITIES.map((c) => c.historyNoteId).filter((id) => save.unlockedHistoryNotes.includes(id));
    const stored = this.readKey(SAVE_BONUS_COPY_KEY);
    if (!cities.length && !notes.length) {
      if (stored) this.removeKey(SAVE_BONUS_COPY_KEY);
      return;
    }
    const worlds = Object.fromEntries(cities.map(({ worldId }) => [worldId, save.worlds[worldId]]));
    const text = JSON.stringify({ v: 1, generation: this.generation, lineage: eraseIdOf(save), worlds, notes });
    if (text !== stored) this.writeKey(SAVE_BONUS_COPY_KEY, text);
  }

  private markSeen(rawText: string, save: MouthLifeSaveV2): void {
    this.lastSeenRaw = rawText;
    this.lastSeenSave = cloneSave(save);
    this.unreadWrite = null;
  }

  load(nowEpochMs = Date.now()): MouthLifeSaveV2 {
    this.persistenceSuspended = false;
    this.generation = this.readKey(SAVE_GENERATION_KEY) ?? '';
    const rawText = this.readPrimary();
    if (rawText === undefined) {
      this.currentSave = createDefaultSave(nowEpochMs);
      this.currentSave.localWatchCutoffUnknown = true;
      this.lastSeenRaw = null;
      this.lastSeenSave = null;
      return this.currentSave;
    }
    if (!rawText) {
      // Only a missing save starts a new one in storage (H02). It has not yet adopted the watch
      // journal's erase state (state table §3.2 rule 1): the start does that before anything settles.
      this.outcome = 'new';
      this.currentSave = createDefaultSave(nowEpochMs);
      this.currentSave.localWatchCutoffUnknown = true;
      this.persistInternal(nowEpochMs);
      return this.currentSave;
    }
    const read = this.readStored(rawText, nowEpochMs);
    if (read.kind === 'ok') {
      if (read.schemaVersion === 1) this.keepCopy(SAVE_V1_COPY_KEY, rawText, { lineage: eraseIdOf(read.save) });
      this.outcome = 'loaded';
      this.currentSave = read.save;
      this.markSeen(rawText, read.save);
      this.checkThresholdAutoUnlocks();
      return this.currentSave;
    }
    // A newer version's save can still be read for its lineage, so its copy outlives an import
    // into the same lineage; bytes past reading get a capture token (state table §3.4).
    const capture = this.keepCopy(
      SAVE_UNREADABLE_COPY_KEY,
      rawText,
      read.kind === 'newer-version' ? { lineage: lineageOfRaw(rawText) } : 'capture'
    );
    this.currentSave = createDefaultSave(nowEpochMs);
    if (read.kind === 'newer-version') {
      // A newer version wrote this save, and an older copy of the app is running (an old cached
      // page, say). Play goes on with a fresh save in memory, and the stored one is left exactly
      // as it is until the player imports a code or erases on purpose.
      this.outcome = 'newer-version';
      this.persistenceSuspended = true;
      this.lastSeenRaw = rawText;
      this.lastSeenSave = null;
      return this.currentSave;
    }
    // Damaged past reading, by any version: its bytes are kept under SAVE_UNREADABLE_COPY_KEY and
    // a fresh save takes its place, so progress is saved again from now on. Its first write records
    // the copy's capture token and that it has not yet adopted the journal's erase state.
    this.outcome = 'unreadable';
    this.currentSave.localWatchCutoffUnknown = true;
    if (capture !== null) this.currentSave.localKeptCopyCapture = capture;
    this.persistInternal(nowEpochMs);
    return this.currentSave;
  }

  /** How the last `load` found the stored save. */
  getLoadOutcome(): SaveLoadOutcome {
    return this.outcome;
  }

  /** True while storage is unavailable or the stored save is from a newer version. */
  isPersistenceSuspended(): boolean {
    return this.persistenceSuspended;
  }

  getSave(): MouthLifeSaveV2 {
    return this.currentSave;
  }

  /**
   * Folds a save another tab stored since this tab last looked into this tab's save, in place
   * (references to the save object stay valid). Returns false when there is nothing new.
   */
  private absorbStoredSave(nowEpochMs: number, snapshot?: string | null): boolean {
    if (this.persistenceSuspended) return false;
    const rawText = snapshot === undefined ? this.readPrimary() : snapshot;
    if (rawText == null || rawText === this.lastSeenRaw) return false;
    const read = this.readStored(rawText, nowEpochMs);
    if (read.kind !== 'ok') {
      // Found while this tab was open: a newer version's save names its lineage; damaged bytes
      // are taken to be this tab's.
      const lineage = read.kind === 'newer-version' ? lineageOfRaw(rawText) : eraseIdOf(this.currentSave);
      this.keepCopy(SAVE_UNREADABLE_COPY_KEY, rawText, { lineage });
      // A newer app may have written this while this tab was open. Only an explicit import or
      // erase can replace it. Damaged data still gives way to this tab's next save.
      if (read.kind === 'newer-version') {
        this.persistenceSuspended = true;
        this.lastSeenRaw = rawText;
        this.lastSeenSave = null;
      }
      return false;
    }
    // This tab's own write did land: merging it as another tab's would pay the mission twice.
    if (rawText === this.unreadWrite) {
      this.markSeen(rawText, read.save);
      return false;
    }
    // An unstored (or completed) erase supersedes its prior lineage: never adopt or
    // merge a stale tab's write from an erased lineage back into the fresh save.
    if ((this.currentSave.localEraseSuperseded ?? []).includes(eraseIdOf(read.save))) return false;
    const generation = this.readKey(SAVE_GENERATION_KEY) ?? '';
    // A save of another erase lineage replaced the one this tab knew: it is taken as it is, never
    // merged into, like a new generation (whichever key reached storage).
    const next =
      generation !== this.generation || !this.lastSeenSave || eraseIdOf(read.save) !== eraseIdOf(this.lastSeenSave)
        ? read.save
        : mergeConcurrentSaves(
            beganAfresh(this.lastSeenSave, read.save) ? freshStartBase(this.currentSave, read.save, nowEpochMs) : this.lastSeenSave,
            this.currentSave,
            read.save
          );
    this.generation = generation;
    assignInPlace(
      this.currentSave as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>
    );
    this.markSeen(rawText, read.save);
    return true;
  }

  /** Another tab wrote the save, or this tab came back into view: pick up what changed. */
  refreshFromStorage(nowEpochMs = Date.now()): boolean {
    if (!this.absorbStoredSave(nowEpochMs)) return false;
    this.checkThresholdAutoUnlocks();
    this.bus.emit('save:updated', { save: this.currentSave });
    return true;
  }

  private currentOwner(eraseId = eraseIdOf(this.currentSave)): SaveOwner {
    return { generation: this.generation, eraseId };
  }

  /**
   * The one guard in front of every write an open tab decides on: `save`, the wallet, an import and
   * this device's own fields. Each try reads the stored bytes once and folds them in, lets `decide`
   * work out the new save, and writes only while the store still holds those bytes and this tab's
   * erase marker. Other bytes are another tab's write: fold that in and decide again, three tries at
   * most. The bytes are compared with the ones just read, not with `lastSeenRaw`: a missing, damaged
   * or superseded save is never marked as seen, and must give way to this tab's progress. (A watch
   * brush answers with a reason of its own, so it takes only the last look, `recheckStore`.)
   *
   * `owner` is the save the action was taken on; after an erase the action stops (`onErased`). Null
   * (an import) writes into whichever save is stored now. `decide` may run again, so it publishes
   * nothing; it returns the write, or null to give up. Null back: the action did not happen.
   */
  private guardedWrite<T>(
    nowEpochMs: number,
    owner: SaveOwner | null,
    decide: () => (() => T | null) | null,
    onErased?: () => void
  ): T | null {
    for (let attempt = 0; attempt < 3; attempt++) {
      // While suspended, play goes on in memory and the store is left alone: only an import may
      // replace what suspended it.
      const raw = this.persistenceSuspended && owner ? undefined : this.readPrimary();
      this.absorbStoredSave(nowEpochMs, raw);
      if (owner && (this.generation !== owner.generation || eraseIdOf(this.currentSave) !== owner.eraseId)) {
        onErased?.();
        return null;
      }
      // Nothing is folded in while suspended, so an import replaces only the bytes this tab knows.
      if (this.persistenceSuspended && raw && raw !== this.lastSeenRaw) return null;
      const write = decide();
      if (!write) return null;
      if (this.persistenceSuspended && owner) return write();
      if (raw === undefined) return null;
      const store = this.recheckStore(raw, owner);
      if (store === 'same') return write();
      if (store === 'refused') return null;
    }
    return null;
  }

  /** Right before a write: does the store still hold this tab's erase marker, and the bytes `raw`? */
  private recheckStore(raw: string | null, owner: SaveOwner | null): 'same' | 'changed' | 'refused' {
    // A blocked read must not look like an empty store or the original empty marker, so nothing here
    // goes through `readKey`. An erase can publish its marker before its fresh save: stop then too.
    this.markerDropped = false;
    try {
      const storage = this.getStorage();
      const marker = storage.getItem(SAVE_GENERATION_KEY) ?? '';
      if (marker !== this.generation) {
        if (marker) return 'refused';
        if (raw) {
          // Only the marker is gone: the save may be another tab's first one in a cleared store. An
          // import still goes over this tab's own.
          if (owner || raw !== this.lastSeenRaw) return 'refused';
        } else {
          // Another tab's first save arrived. It was made without a marker, so none is put back.
          if (storage.getItem(SAVE_STORAGE_KEY)) return 'changed';
          if (!this.restoreMarker(storage)) return 'refused';
        }
      }
      return storage.getItem(SAVE_STORAGE_KEY) === raw ? 'same' : 'changed';
    } catch {
      return 'refused';
    }
  }

  /**
   * The marker and the save are both gone: the whole store was cleared. No erase does that, since an
   * erase leaves a new marker. This tab's marker goes back before its save, so that every tab of the
   * same save knows it again. False if another tab's erase set its own meanwhile.
   */
  private restoreMarker(storage: StorageLike): boolean {
    this.writeKey(SAVE_GENERATION_KEY, this.generation);
    const marker = storage.getItem(SAVE_GENERATION_KEY) ?? '';
    // A dropped marker must not lock out every later write. As after an erase, the save itself carries
    // the erase id. The marker is given up only once that save lands (`writeSave`): until then a save
    // found in the store may be another tab's first one, which this tab must not write over.
    this.markerDropped = !marker;
    return !marker || marker === this.generation;
  }

  /** `leaving`: the page may be gone before the browser hands out the lock, so write at once. */
  save(mutatedSave = this.currentSave, nowEpochMs = Date.now(), leaving = false): MouthLifeSaveV2 {
    const stampsBefore = this.currentSave.totalBrushStamps;
    const revisionBefore = this.currentSave.saveRevision;
    const owner = this.currentOwner();
    this.currentSave = mutatedSave;
    const write = (): void => {
      if (this.currentSave !== mutatedSave) return;
      this.guardedWrite(nowEpochMs, owner, () => () => {
        const next = this.currentSave;
        next.totalBrushStamps = Math.max(stampsBefore, Math.floor(next.totalBrushStamps));
        next.saveRevision = Math.max(revisionBefore, next.saveRevision, this.lastSeenSave?.saveRevision ?? 0) + 1;
        next.lastSavedEpochMs = nowEpochMs;
        const unlocks: AppEventMap['upgrade:unlocked'][] = [];
        this.applyThresholdAutoUnlocks(next, u => unlocks.push(u));
        this.persistInternal(nowEpochMs);
        for (const unlocked of unlocks) this.bus.emit('upgrade:unlocked', unlocked);
        this.bus.emit('save:updated', { save: next });
        return true;
      }, () => this.bus.emit('save:updated', { save: this.currentSave }));
    };
    // Profile changes, beacon debits and settings share the wallet lock.
    // Keep the live object (not a captured clone) so an intervening refresh or erase wins.
    if (leaving) write();
    else void withSaveWrite(write, () => this.refreshFromStorage());
    return this.currentSave;
  }

  /**
   * A brush can be recovered later, so publish its reward only after the main save is written.
   * `requireEraseId`: pay only into a save of that erase lineage (the unfinished-brush note, §3.3).
   */
  commitBrushReward(
    applyReward: (save: MouthLifeSaveV2) => BrushSettlement | null,
    onCommitted: () => void,
    nowEpochMs: number,
    requireEraseId?: string
  ): BrushSettlement | null {
    return this.commitWallet(applyReward, nowEpochMs, requireEraseId, onCommitted);
  }

  /** Only publish a staged debit or credit after it has reached the save. The mutator is pure
   * with respect to the live save and can be rerun if an older tab wrote during the decision. */
  private commitWallet<T>(
    change: (next: MouthLifeSaveV2) => T | null,
    nowEpochMs: number,
    requireEraseId = eraseIdOf(this.currentSave),
    onCommitted?: () => void,
    allowVolatilePlay = false,
  ): T | null {
    return this.guardedWrite(nowEpochMs, this.currentOwner(requireEraseId), () => {
      if (this.persistenceSuspended && !allowVolatilePlay) return null;
      const next = cloneSave(this.currentSave);
      const result = change(next);
      if (result === null) return null;
      next.saveRevision = Math.max(next.saveRevision, this.lastSeenSave?.saveRevision ?? 0) + 1;
      next.lastSavedEpochMs = nowEpochMs;
      const unlocks: AppEventMap['upgrade:unlocked'][] = [];
      this.applyThresholdAutoUnlocks(next, (unlocked) => unlocks.push(unlocked));
      return () => {
        // Missions can still be played in memory when the store is unavailable. Purchases
        // and recoverable rewards, on the other hand, must not publish a failed write.
        if (!this.persistenceSuspended && !this.writeSave(next, 'verify')) {
          if (!allowVolatilePlay) return null;
          this.unreadWrite = JSON.stringify(next);
        }
        assignInPlace(
          this.currentSave as unknown as Record<string, unknown>,
          next as unknown as Record<string, unknown>
        );
        onCommitted?.();
        for (const unlocked of unlocks) this.bus.emit('upgrade:unlocked', unlocked);
        this.bus.emit('save:updated', { save: this.currentSave });
        return result;
      };
    });
  }

  claimIdleIons(nowEpochMs = Date.now(), eraseId?: string): number {
    return this.commitWallet((next) => {
      CompanionArchSim.reconcileOfflineElapsed(next.companion, nowEpochMs);
      const claimed = CompanionArchSim.claimIdleReservoir(next.companion);
      if (!claimed) return null;
      next.fluorideIons += claimed;
      return claimed;
    }, nowEpochMs, eraseId) ?? 0;
  }

  feedTreat(nowEpochMs = Date.now(), eraseId?: string): ReturnType<typeof CompanionArchSim.feedRegionalTreat> | null {
    return this.commitWallet((next) => {
      const treat = CompanionArchSim.feedRegionalTreat(next.companion, nowEpochMs);
      next.fluorideIons += treat.ionsGranted;
      return treat;
    }, nowEpochMs, eraseId);
  }

  /**
   * Page hide or a hidden tab: write only if this tab holds changes the store lacks, after taking
   * in what other tabs stored. A stale tab therefore never writes old progress over a newer save
   * or over an erase (H01). The page may be gone right after, so this doesn't wait for the lock.
   */
  flushIfChanged(nowEpochMs = Date.now()): void {
    if (this.persistenceSuspended) return;
    const absorbed = this.absorbStoredSave(nowEpochMs);
    if (this.persistenceSuspended) return;
    if (this.lastSeenSave && savesMatch(this.currentSave, this.lastSeenSave)) {
      if (absorbed) {
        this.checkThresholdAutoUnlocks();
        this.bus.emit('save:updated', { save: this.currentSave });
      }
      return;
    }
    this.save(this.currentSave, nowEpochMs, true);
  }

  /**
   * Resets local progress to a brand-new Day-1 save (for beta testing or fresh-start requests).
   * A new generation tells every other open tab to take the fresh save rather than merge into it.
   * An unfinished brush's note and the list of paid brushes go first, before any tab can see the
   * fresh save, so no tab pays an erased brush into it.
   */
  resetToFreshSave(nowEpochMs = Date.now(), identity?: EraseIdentity): MouthLifeSaveV2 {
    // The erase identity (state table §3): made here when no journal took part (web, Windows, or
    // an Android build before the watch journal), so every platform's fresh save carries one.
    const erase = identity ?? eraseIdentityFor(this.currentSave, null, nowEpochMs);
    const notesCleared = clearBrushNotes();
    // A test build's diary goes too (native `AppDiagnostics.eraseEverything`); nothing in a release.
    const diaryCleared = clearDiary();
    this.persistenceSuspended = false;
    const previous = this.generation;
    this.generation = newGenerationId();
    this.writeKey(SAVE_GENERATION_KEY, this.generation);
    this.currentSave = this.createFreshSave(erase, nowEpochMs);
    // If this write fails, the heap keeps the fresh save and every later save write tries to store it.
    // The storage API can accept a call without retaining the bytes. Mark this
    // revision seen only after readback so a later flush can retry the same erase.
    this.currentSave.lastSavedEpochMs = nowEpochMs;
    const primaryStored = this.writeSave(this.currentSave, 'durable');
    const marker = this.readKey(SAVE_GENERATION_KEY) ?? '';
    this.freshStored = primaryStored && notesCleared && diaryCleared && marker === this.generation;
    // A dropped marker must not lock out every later brush (whether or not the primary
    // write succeeded, since a recovered flush writes only the primary). As on reload, the
    // verified primary carries the erase id. Never adopt a racing tab's new marker.
    if (marker === previous) this.generation = previous;
    this.bus.emit('save:updated', { save: this.currentSave });
    return this.currentSave;
  }

  private createFreshSave(erase: EraseIdentity, nowEpochMs: number): MouthLifeSaveV2 {
    const fresh = createDefaultSave(nowEpochMs);
    fresh.saveRevision = Math.max(this.currentSave.saveRevision, this.lastSeenSave?.saveRevision ?? 0) + 1;
    setLocalFields(fresh, freshLocalFields(erase));
    return fresh;
  }

  /** Whether the last fresh save (`resetToFreshSave`, Erase Save) reached storage. */
  freshSaveStored(): boolean {
    return this.freshStored;
  }

  /**
   * Erase Save: a brand-new save, and nothing of the old one left on this device. On top of
   * `resetToFreshSave` it takes away the copies kept of a save this version could not read, of a
   * version-1 save (H02) and of the bonus cities: an erase that leaves a copy of the old progress
   * behind is not an erase. The copies go first, so the fresh save is announced with nothing old still stored.
   */
  eraseSaveAndKeptCopies(nowEpochMs = Date.now(), identity?: EraseIdentity): MouthLifeSaveV2 {
    const erase = identity ?? eraseIdentityFor(this.currentSave, null, nowEpochMs);
    for (const key of KEPT_COPY_KEYS) this.removeKey(key);
    const fresh = this.resetToFreshSave(nowEpochMs, erase);
    // readKey treats a failed read as an empty store, which cannot prove removal.
    try {
      const store = this.getStorage();
      if (KEPT_COPY_KEYS.some((key) => store.getItem(key))) this.freshStored = false;
    } catch {
      this.freshStored = false;
    }
    return fresh;
  }

  /** Erases an edition's scoped save only. Publish a fresh save once the backing storage accepts it. */
  eraseScopedSave(nowEpochMs = Date.now()): boolean {
    const fresh = this.createFreshSave(eraseIdentityFor(this.currentSave, null, nowEpochMs), nowEpochMs);
    try {
      const storage = this.getStorage();
      for (const key of KEPT_COPY_KEYS) {
        if (!storage.getItem(key)) continue;
        if (storage.removeItem) storage.removeItem(key);
        else storage.setItem(key, '');
        if (storage.getItem(key)) return false;
      }
      if (!this.writeSave(fresh, 'verify')) return false;
    } catch {
      return false;
    }
    // The erase lineage is also embedded in the save, so another tab recognizes the reset even
    // when the separate generation marker cannot be written.
    const generation = newGenerationId();
    if (this.writeKey(SAVE_GENERATION_KEY, generation)) this.generation = generation;
    this.currentSave = fresh;
    this.persistenceSuspended = false;
    this.bus.emit('save:updated', { save: fresh });
    return true;
  }

  private persistInternal(nowEpochMs: number): boolean {
    this.currentSave.lastSavedEpochMs = nowEpochMs;
    // A save from a newer version stays untouched until the player imports or erases (H02).
    if (this.persistenceSuspended) return false;
    return this.writeSave(this.currentSave);
  }

  // ------------------------------------------------------------ watch settlement (W2a)

  /**
   * True when the save is on real storage: not the in-memory fallback (whose writes "succeed" and
   * are gone with the page), and a write reads back. Settling a watch brush requires it.
   */
  isOnDurableStorage(): boolean {
    const value = newGenerationId();
    try {
      // Reading `window.localStorage` itself throws where site data is blocked.
      if (!this.customStorage && !(typeof window !== 'undefined' && window.localStorage)) return false;
      const storage = this.getStorage();
      storage.setItem(STORAGE_PROBE_KEY, value);
      const ok = storage.getItem(STORAGE_PROBE_KEY) === value;
      if (storage.removeItem) storage.removeItem(STORAGE_PROBE_KEY);
      return ok;
    } catch {
      return false;
    }
  }

  /** The save's erase id (root when it has none), after taking in what storage holds. */
  currentEraseId(nowEpochMs = Date.now()): string {
    this.absorbStoredSave(nowEpochMs);
    return eraseIdOf(this.currentSave);
  }

  /** The capture token of a kept copy this save has not yet bound to its lineage, if any. */
  keptCopyCaptureToken(): string | undefined {
    return this.currentSave.localKeptCopyCapture;
  }

  /** The save's erase identity and answers, after taking in what storage holds. */
  watchEraseState(nowEpochMs = Date.now()): WatchEraseState {
    this.absorbStoredSave(nowEpochMs);
    const s = this.currentSave;
    const state: WatchEraseState = {
      eraseId: eraseIdOf(s),
      superseded: [...(s.localEraseSuperseded ?? [])],
      cutoffMs: s.localWatchEraseCutoffMs ?? 0,
      unknown: s.localWatchCutoffUnknown === true,
      answers: (s.localWatchAnswers ?? []).map((a) => ({ ...a })),
    };
    if (s.localWatchEraseUpToN !== undefined) state.upToN = s.localWatchEraseUpToN;
    if (s.localKeptCopyCapture !== undefined) state.capture = s.localKeptCopyCapture;
    return state;
  }

  /**
   * The save's stored watch answers, when settling is allowed (state table I4): null while
   * persistence is suspended, storage is not durable, the save has not adopted the journal's erase
   * state, or its erase id is not the snapshot's. Writes nothing.
   */
  readWatchAnswers(snapshotEraseId: string, nowEpochMs = Date.now()): LocalWatchAnswer[] | null {
    this.absorbStoredSave(nowEpochMs);
    if (this.persistenceSuspended || !this.isOnDurableStorage()) return null;
    if (this.currentSave.localWatchCutoffUnknown || eraseIdOf(this.currentSave) !== snapshotEraseId) return null;
    return (this.currentSave.localWatchAnswers ?? []).map((a) => ({ ...a }));
  }

  /** A change to this device's own fields only, made on a candidate and written once. */
  private commitLocal(mutate: (save: MouthLifeSaveV2) => void, nowEpochMs: number): boolean {
    return this.guardedWrite(nowEpochMs, this.currentOwner(), () => {
      if (this.persistenceSuspended) return null;
      const next = cloneSave(this.currentSave);
      mutate(next);
      next.saveRevision = Math.max(next.saveRevision, this.lastSeenSave?.saveRevision ?? 0) + 1;
      next.lastSavedEpochMs = nowEpochMs;
      return () => {
        if (!this.writeSave(next, 'verify')) return null;
        assignInPlace(this.currentSave as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
        return true;
      };
    }) ?? false;
  }

  /**
   * A default save (from `load` outcome new or unreadable) adopts the journal's erase id and cutoff
   * in one write, and erases nothing (state table §3.2 rule 1). Builds without a journal adopt their
   * own (root) id.
   */
  adoptJournalErase(journal: { eraseId: string; cutoffMs: number }, nowEpochMs = Date.now()): boolean {
    return this.commitLocal((s) => {
      if (journal.eraseId === ROOT_ERASE_ID) delete s.localEraseId;
      else s.localEraseId = journal.eraseId;
      const cutoff = Math.max(s.localWatchEraseCutoffMs ?? 0, journal.cutoffMs);
      if (cutoff > 0) s.localWatchEraseCutoffMs = cutoff;
      delete s.localWatchCutoffUnknown;
    }, nowEpochMs);
  }

  /**
   * At start, once the save is readable and adopted (state table §3.4): a kept copy stays only if
   * its lineage is the save's, or its capture token is the one this save recorded and the journal
   * binds that token to its current erase id (`journal`; null on a build without a journal, where
   * the token alone is enough). A captured copy that stays is stamped with the lineage, then the
   * token is cleared in a save write. Every other copy is removed.
   */
  reconcileKeptCopies(
    journal: { token?: string; boundId?: string; currentId: string } | null,
    nowEpochMs = Date.now()
  ): void {
    if (this.persistenceSuspended) return;
    const lineage = eraseIdOf(this.currentSave);
    const token = this.currentSave.localKeptCopyCapture;
    for (const key of [SAVE_UNREADABLE_COPY_KEY, SAVE_V1_COPY_KEY]) {
      const copy = readKeptCopy(this.readKey(key));
      if (!copy) continue;
      if (copy.lineage !== undefined) {
        if (copy.lineage !== lineage) this.removeKey(key);
        continue;
      }
      const bound =
        token !== undefined &&
        copy.capture === token &&
        (journal === null || (journal.token === token && journal.boundId === journal.currentId && lineage === journal.currentId));
      if (!bound) {
        this.removeKey(key);
        continue;
      }
      // Stamp it; if that fails, leave copy and token for the next start.
      if (!this.writeKey(key, JSON.stringify({ v: 1, lineage, raw: copy.raw }))) return;
    }
    if (token !== undefined) this.commitLocal((s) => void delete s.localKeptCopyCapture, nowEpochMs);
  }

  /**
   * Settles one watch record (plan §3.4, state table §2): synchronous, under `settleBrush`'s one
   * flag, on a candidate built from the save actually in storage. A stored answer is returned and
   * nothing is written; a record dated at or before the later cutoff gets a zero answer; otherwise
   * HabitBank pays it on the candidate. The answer goes into `localWatchAnswers` in the same
   * `writeSave` as the reward, so the two land or fail together.
   */
  settleWatchBrush(input: WatchSettleInput, nowEpochMs = Date.now()): WatchSettleResult {
    if (!beginSettling()) return { ok: false, reason: 'busy' };
    try {
      const owner = this.currentOwner();
      const raw = this.persistenceSuspended ? undefined : this.readPrimary();
      this.absorbStoredSave(nowEpochMs, raw);
      if (this.persistenceSuspended || raw === undefined) return { ok: false, reason: 'suspended' };
      if (this.generation !== owner.generation) return { ok: false, reason: 'generation' };
      if (!this.isOnDurableStorage()) return { ok: false, reason: 'storage' };
      const next = cloneSave(this.currentSave);
      if (next.localWatchCutoffUnknown) return { ok: false, reason: 'unknown' };
      if (eraseIdOf(next) !== input.snapshotEraseId) return { ok: false, reason: 'lineage' };

      const { record } = input;
      const id = record.sessionId;
      const answers = next.localWatchAnswers ?? [];
      const stored = answers.find((a) => a.id === id);
      if (stored) return { ok: true, kind: 'stored', answer: { ...stored } };

      let answer: LocalWatchAnswer;
      let kind: 'paid' | 'zero';
      let reward: BrushSettlement | undefined;
      let inputs: WatchRewardInputs | undefined;
      const cutoffMs = Math.max(input.journalCutoffMs, next.localWatchEraseCutoffMs ?? 0);
      if ((record.brushingEndedAtMs ?? record.completedAtMs) <= cutoffMs) {
        answer = { id, ions: 0, stamp: false, full: false };
        kind = 'zero';
      } else {
        inputs = watchRewardInputs(record);
        if (!input.rinseAllowed) inputs = { ...inputs, withRinse: false, rinseStepOff: true };
        const now = new Date(nowEpochMs);
        // Credited to the day it was brushed, unless that is in the future or more than two days
        // old (Apple's `backdateLimit`, which also dates by `completedAt`).
        const rewardDay = brushRewardDay(new Date(record.completedAtMs), now);
        reward = HabitBank.completeBrushAlong(next, {
          withFlossBonus: inputs.withFloss,
          withMouthwashBonus: inputs.withRinse,
          fullBrush: inputs.fullBrush,
          rinseStepOff: inputs.rinseStepOff,
          date: now,
          rewardDay,
        });
        answer = { id, ions: reward.ionsAwarded, stamp: reward.stampAwarded, full: reward.slotType === 'full' };
        // The reminders' time, from this payment's day; present iff the brush was full.
        if (inputs.fullBrush) {
          answer.fullBrushAtMs = reminderTimeMs(record.brushingEndedAtMs ?? record.completedAtMs, rewardDay.getTime());
        }
        kind = 'paid';
      }
      next.localWatchAnswers = trimWatchAnswers([...answers, answer], new Set([...input.journalIds, id]));
      next.saveRevision = Math.max(next.saveRevision, this.lastSeenSave?.saveRevision ?? 0) + 1;
      next.lastSavedEpochMs = nowEpochMs;
      const unlocks: AppEventMap['upgrade:unlocked'][] = [];
      this.applyThresholdAutoUnlocks(next, (unlocked) => unlocks.push(unlocked));
      if (this.recheckStore(raw, owner) !== 'same') return { ok: false, reason: 'generation' };
      // Read back first: the watch lets go of its record once it has this answer.
      if (!this.writeSave(next, 'verify')) return { ok: false, reason: 'write' };
      assignInPlace(this.currentSave as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
      for (const unlocked of unlocks) this.bus.emit('upgrade:unlocked', unlocked);
      this.bus.emit('save:updated', { save: this.currentSave });
      return { ok: true, kind, answer: { ...answer }, reward, inputs };
    } finally {
      endSettling();
    }
  }

  private writeSave(save: MouthLifeSaveV2, verify?: 'verify' | 'durable'): boolean {
    const serialized = JSON.stringify(save);
    if (!this.writeKey(SAVE_STORAGE_KEY, serialized)) return false;
    if (verify) {
      try {
        if (verify === 'durable' && !this.customStorage && !(typeof window !== 'undefined' && window.localStorage)) return false;
        if (this.getStorage().getItem(SAVE_STORAGE_KEY) !== serialized) return false;
      } catch {
        return false;
      }
    }
    if (this.markerDropped) {
      this.markerDropped = false;
      this.generation = '';
    }
    this.markSeen(serialized, save);
    this.keepBonusCities(save);
    return true;
  }

  consumeSingleSupplyBeacon(nowEpochMs = Date.now()): void {
    if (this.currentSave.pendingSupplyBeacons > 0) {
      this.currentSave.pendingSupplyBeacons -= 1;
      this.save(this.currentSave, nowEpochMs);
    }
  }

  /** A null result means no progress was applied, even to the in-memory session. */
  recordMissionCompletion(params: {
    mode: 'ARCADE' | 'PULP_RESCUE';
    worldId: string;
    won: boolean;
    breakdown: ScoreBreakdown;
    historyNoteIds: string[];
    overdriveActive?: boolean;
    nowEpochMs?: number;
    resolveCompanion?: boolean;
  }): { unlockedHistoryNoteId: string | null; bonusRescueIons: number } | null {
    const now = params.nowEpochMs ?? Date.now();
    return this.commitWallet((next) => {
      let bonusRescueIons = 0;
      if (params.resolveCompanion) {
        if (params.mode === 'PULP_RESCUE') {
          bonusRescueIons = CompanionArchSim.resolvePulpRescue(next.companion, params.won, now).ionsAwarded;
          next.fluorideIons += bonusRescueIons;
        } else if (params.won) {
          CompanionArchSim.restoreFullSmoothBask(next.companion, now);
        }
      }
      let unlockedHistoryNoteId: string | null = null;

      if (params.mode === 'ARCADE' && params.won) {
        const prevRec =
          next.worlds[params.worldId] ?? createDefaultWorldRecord(true);
        const isFirstClear = !prevRec.completed;

        prevRec.unlocked = true;
        prevRec.completed = true;
        prevRec.timesCleared += 1;
        prevRec.bestScore = Math.max(prevRec.bestScore, params.breakdown.totalScore);
        if (GRADE_ORDER[params.breakdown.grade] > GRADE_ORDER[prevRec.bestGrade]) {
          prevRec.bestGrade = params.breakdown.grade;
        }
        prevRec.bestCleanlinessPct = Math.max(
          prevRec.bestCleanlinessPct,
          params.breakdown.cleanlinessPct
        );
        prevRec.sitesRestoredMax = Math.max(
          prevRec.sitesRestoredMax,
          params.breakdown.sitesRestored
        );
        next.worlds[params.worldId] = prevRec;

        // First-time world clear grants +1 monotonic Habit Stamp
        if (isFirstClear) {
          next.totalBrushStamps += 1;
        }

        next.fluorideIons += params.breakdown.ionsEarned;

        // Consume 1 Overdrive charge ONLY on a won Arcade run that actually launched boosted
        if ((params.overdriveActive ?? true) && next.remineralizedOverdriveRuns > 0) {
          next.remineralizedOverdriveRuns -= 1;
        }

        for (const noteId of params.historyNoteIds) {
          if (
            HISTORY_NOTE_IDS.has(noteId) &&
            !next.unlockedHistoryNotes.includes(noteId)
          ) {
            next.unlockedHistoryNotes.push(noteId);
            unlockedHistoryNoteId = noteId;
          }
        }
      }

      return { unlockedHistoryNoteId, bonusRescueIons };
    }, now, eraseIdOf(this.currentSave), undefined, true);
  }

  checkThresholdAutoUnlocks(): string[] {
    return this.applyThresholdAutoUnlocks(this.currentSave, (unlocked) =>
      this.bus.emit('upgrade:unlocked', unlocked)
    );
  }

  private applyThresholdAutoUnlocks(
    save: MouthLifeSaveV2,
    onUnlocked: (unlocked: AppEventMap['upgrade:unlocked']) => void
  ): string[] {
    const newlyUnlocked: string[] = [];
    for (const upg of UPGRADE_CATALOG) {
      if (save.unlockedUpgrades.includes(upg.id)) continue;

      const byStamps =
        upg.stampUnlockThreshold !== null &&
        save.totalBrushStamps >= upg.stampUnlockThreshold;
      const byWorld =
        upg.worldClearUnlockId !== null &&
        Boolean(save.worlds[upg.worldClearUnlockId]?.completed);

      if (byStamps || byWorld) {
        save.unlockedUpgrades.push(upg.id);
        if (!save.equippedUpgrades[upg.slot]) {
          save.equippedUpgrades[upg.slot] = upg.id;
        }
        newlyUnlocked.push(upg.id);
        onUnlocked({
          upgradeId: upg.id,
          via: byWorld ? 'world_clear' : 'stamps',
          costPaid: 0,
        });
      }
    }

    // Unlock campaign worlds sequentially on stage clear OR when Stamp milestones are met
    reconcileWorldUnlocks(save);

    return newlyUnlocked;
  }

  purchaseUpgradeWithIons(upgradeId: string, nowEpochMs = Date.now(), eraseId?: string): boolean {
    const upg = UPGRADE_CATALOG.find((u) => u.id === upgradeId);
    if (!upg) return false;
    const purchased = this.commitWallet((next) => {
      if (next.unlockedUpgrades.includes(upg.id) || next.fluorideIons < upg.ionCost) return null;
      next.fluorideIons -= upg.ionCost;
      next.unlockedUpgrades.push(upg.id);
      next.equippedUpgrades[upg.slot] = upg.id;
      return true;
    }, nowEpochMs, eraseId);
    if (!purchased) return false;
    this.bus.emit('upgrade:unlocked', { upgradeId: upg.id, via: 'ions', costPaid: upg.ionCost });
    return true;
  }

  equipUpgrade(upgradeId: string, nowEpochMs = Date.now()): boolean {
    const upg = UPGRADE_CATALOG.find((u) => u.id === upgradeId);
    if (!upg) return false;
    if (!this.currentSave.unlockedUpgrades.includes(upg.id)) return false;
    this.currentSave.equippedUpgrades[upg.slot] =
      this.currentSave.equippedUpgrades[upg.slot] === upg.id ? null : upg.id;
    this.save(this.currentSave, nowEpochMs);
    return true;
  }

  setQualityPreference(pref: 'auto' | QualityTier, nowEpochMs = Date.now()): void {
    this.currentSave.qualityPreference = pref;
    this.save(this.currentSave, nowEpochMs);
  }

  exportSyncCode(): string {
    return encodeSaveToSyncCode(this.currentSave);
  }

  /** `preferImported`: see `mergeSaves` (the Prologue's restore on a brand-new save). */
  importSyncCode(code: string, nowEpochMs = Date.now(), preferImported = false): MouthLifeSaveV2 {
    // An ML2: code, or the text of a downloaded backup.mouthlife.json (H08).
    const imported = decodeSaveFromText(code, nowEpochMs);
    let unlocks: AppEventMap['upgrade:unlocked'][] = [];
    // Merge into the newest stored save, not a stale copy in this tab (H01).
    const merged = this.guardedWrite(nowEpochMs, null, () => {
      if (this.persistenceSuspended && this.outcome === 'unavailable') return null;
      // "Import & Merge" merges: nothing either device earned is lost (see mergeSaves).
      const next = mergeSaves(this.currentSave, imported, preferImported);
      CompanionArchSim.reconcileOfflineElapsed(next.companion, nowEpochMs);
      next.saveRevision =
        Math.max(this.currentSave.saveRevision, imported.saveRevision, this.lastSeenSave?.saveRevision ?? 0) + 1;
      next.lastSavedEpochMs = nowEpochMs;
      unlocks = [];
      this.applyThresholdAutoUnlocks(next, (unlocked) => unlocks.push(unlocked));
      return () => (this.writeSave(next, 'verify') ? next : null);
    });
    if (!merged) throw new Error('Could not save the imported progress on this device.');

    this.currentSave = merged;
    // Importing on purpose is the player's choice to replace a save this version can't read.
    this.persistenceSuspended = false;
    for (const unlocked of unlocks) this.bus.emit('upgrade:unlocked', unlocked);
    this.bus.emit('save:updated', { save: this.currentSave });
    return this.currentSave;
  }
}

/**
 * Two saves of the same player (this device's and an imported Sync Code) made into one, so that an
 * older code never erases newer progress: each city keeps its best record, counts keep the higher
 * value, unlocks are combined, each day's reward slots keep the higher count (a daily cap is never
 * earned twice), the companion comes from whichever save is newer, and this device keeps its own
 * graphics setting. The Swift twin is SaveSystem.mergeSaves.
 */
export function mergeSaves(
  current: MouthLifeSaveV2,
  imported: MouthLifeSaveV2,
  /**
   * This device's save is brand new (the Prologue's "Have a Sync Code?"), so the code's tooth,
   * settings and choices win even though the fresh save was written more recently. Counts and
   * unlocks still merge the same way. Native twin: `SaveSystem.mergeSaves(preferImported:)`.
   */
  preferImported = false
): MouthLifeSaveV2 {
  const newer = preferImported || imported.lastSavedEpochMs >= current.lastSavedEpochMs ? imported : current;
  const union = (a: readonly string[], b: readonly string[]): string[] => [...new Set([...a, ...b])];
  const worlds: Record<string, WorldRecord> = {};
  for (const id of new Set([...Object.keys(current.worlds), ...Object.keys(imported.worlds)])) {
    const a = current.worlds[id];
    const b = imported.worlds[id];
    if (!a || !b) {
      worlds[id] = { ...(a ?? b) } as WorldRecord;
      continue;
    }
    worlds[id] = {
      unlocked: a.unlocked || b.unlocked,
      completed: a.completed || b.completed,
      timesCleared: Math.max(a.timesCleared, b.timesCleared),
      bestScore: Math.max(a.bestScore, b.bestScore),
      bestGrade: GRADE_ORDER[a.bestGrade] >= GRADE_ORDER[b.bestGrade] ? a.bestGrade : b.bestGrade,
      bestCleanlinessPct: Math.max(a.bestCleanlinessPct, b.bestCleanlinessPct),
      sitesRestoredMax: Math.max(a.sitesRestoredMax, b.sitesRestoredMax),
    };
  }
  const daily: Record<string, { fullRewards: number; tips: number }> = {};
  for (const day of new Set([...Object.keys(current.dailySlotsByDate), ...Object.keys(imported.dailySlotsByDate)])) {
    const a = current.dailySlotsByDate[day] ?? { fullRewards: 0, tips: 0 };
    const b = imported.dailySlotsByDate[day] ?? { fullRewards: 0, tips: 0 };
    daily[day] = { fullRewards: Math.max(a.fullRewards, b.fullRewards), tips: Math.max(a.tips, b.tips) };
  }
  const unlockedUpgrades = union(current.unlockedUpgrades, imported.unlockedUpgrades);
  const pick = (slot: 'brush' | 'floss' | 'rinse'): string | null => {
    // An unlock fills an empty slot, so a newer save that owns something for it was unequipped on purpose.
    const chosen = newer.unlockedUpgrades.some((id) => UPGRADE_SLOT.get(id) === slot);
    const want = newer.equippedUpgrades[slot]
      ?? (chosen ? null : current.equippedUpgrades[slot] ?? imported.equippedUpgrades[slot]);
    return want && unlockedUpgrades.includes(want) && UPGRADE_SLOT.get(want) === slot ? want : null;
  };
  // A code that brings nothing new is an older copy of this save (M03): spent ions, beacons and
  // Overdrive charges stay spent instead of coming back with it.
  const keepWallet = !preferImported && isSupersededBy(imported, current);
  const wallet = (a: number, b: number): number => (keepWallet ? a : Math.max(a, b));
  const merged: MouthLifeSaveV2 = {
    ...newer,
    hasSeenCosmicIntro: current.hasSeenCosmicIntro || imported.hasSeenCosmicIntro,
    playerProfile: { ...imported.playerProfile },
    companion: structuredCloneSafe(newer.companion),
    totalBrushStamps: Math.max(current.totalBrushStamps, imported.totalBrushStamps),
    fluorideIons: wallet(current.fluorideIons, imported.fluorideIons),
    dailySlotsByDate: daily,
    pendingSupplyBeacons: wallet(current.pendingSupplyBeacons, imported.pendingSupplyBeacons),
    remineralizedOverdriveRuns: wallet(current.remineralizedOverdriveRuns, imported.remineralizedOverdriveRuns),
    unlockedUpgrades,
    equippedUpgrades: { brush: pick('brush'), floss: pick('floss'), rinse: pick('rinse') },
    unlockedHistoryNotes: union(current.unlockedHistoryNotes, imported.unlockedHistoryNotes),
    qualityPreference: current.qualityPreference,
    worlds,
    lastSavedEpochMs: Math.max(current.lastSavedEpochMs, imported.lastSavedEpochMs),
  };
  // This device's own fields are this device's, whichever save is newer (state table M5).
  return setLocalFields(merged, localFieldsOf(current));
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function cloneSave(save: MouthLifeSaveV2): MouthLifeSaveV2 {
  return structuredCloneSafe(save);
}

function newGenerationId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Equal values, ignoring the order of object keys (a stored save and a merged one list keys differently). */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

/** The same progress and settings, whatever the revision number and save time. */
function savesMatch(a: MouthLifeSaveV2, b: MouthLifeSaveV2): boolean {
  return deepEqual(
    { ...a, saveRevision: 0, lastSavedEpochMs: 0 },
    { ...b, saveRevision: 0, lastSavedEpochMs: 0 }
  );
}

/** Makes `target` hold `source`'s contents without replacing nested objects that callers may hold. */
function assignInPlace(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const key of Object.keys(target)) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) delete target[key];
  }
  for (const [key, value] of Object.entries(source)) {
    const cur = target[key];
    if (isPlainObject(cur) && isPlainObject(value)) assignInPlace(cur, value);
    else target[key] = value;
  }
}

/**
 * True when `older` holds nothing that `newer` lacks: every city record, brushing day, unlock and
 * history note is matched or beaten, and no more stamps. Replaying such a code must not refill
 * what `newer` has spent since (M03). Days `newer` has already let go of (it keeps 45, and each
 * brush drops days over 35 old, W2) are not counted against it. The Swift twin is `SaveSystem.isSuperseded`.
 */
export function isSupersededBy(older: MouthLifeSaveV2, newer: MouthLifeSaveV2): boolean {
  // An earlier copy was saved earlier and has a lower revision: every save and import raises it.
  if (older.saveRevision >= newer.saveRevision || older.lastSavedEpochMs > newer.lastSavedEpochMs) return false;
  if (older.totalBrushStamps > newer.totalBrushStamps) return false;
  // Treats pay ions too; they leave their times on the tooth. Newer keeps the latest 12, and
  // drops those over an hour old each time its tooth is looked at: one it lacks that was already
  // that old by its own clock is taken as let go, not new progress. (A treat from another device
  // looks the same then, and its few ions are missed; refunding a whole wallet would be worse.)
  const newerTreats = newer.companion.recentTreatTimestampsMs;
  const oldestTreatKept = newerTreats.length >= 12 ? Math.min(...newerTreats) : -Infinity;
  const newerClock = Math.max(newer.lastSavedEpochMs, newer.companion.lastEvaluatedEpochMs);
  const isNewTreat = (ts: number): boolean =>
    newerClock - ts < 3_600_000 && ts >= oldestTreatKept && !newerTreats.includes(ts);
  if (older.companion.recentTreatTimestampsMs.some(isNewTreat)) {
    return false;
  }
  for (const [id, a] of Object.entries(older.worlds)) {
    const b = newer.worlds[id];
    if (!b) {
      if (a.completed || a.timesCleared > 0 || a.bestScore > 0) return false;
      continue;
    }
    if (
      (a.completed && !b.completed) ||
      (a.unlocked && !b.unlocked) ||
      a.timesCleared > b.timesCleared ||
      a.bestScore > b.bestScore ||
      GRADE_ORDER[a.bestGrade] > GRADE_ORDER[b.bestGrade] ||
      a.bestCleanlinessPct > b.bestCleanlinessPct ||
      a.sitesRestoredMax > b.sitesRestoredMax
    ) {
      return false;
    }
  }
  const newerDays = Object.keys(newer.dailySlotsByDate).sort();
  const oldestKept = newerDays.length >= DAILY_LOG_MAX_DAYS ? newerDays[0] : '';
  const newerSavedAt = new Date(newer.lastSavedEpochMs);
  for (const [day, a] of Object.entries(older.dailySlotsByDate)) {
    if (day < oldestKept) continue;
    const b = newer.dailySlotsByDate[day];
    // A day newer let go of by its own 35-day rule (W2) is not new progress; a day it holds is.
    if (!b && isPrunedDailyLogDay(day, newerSavedAt)) continue;
    if (a.fullRewards > (b?.fullRewards ?? 0) || a.tips > (b?.tips ?? 0)) return false;
  }
  const upgrades = new Set(newer.unlockedUpgrades);
  if (older.unlockedUpgrades.some((id) => !upgrades.has(id))) return false;
  const notes = new Set(newer.unlockedHistoryNotes);
  if (older.unlockedHistoryNotes.some((id) => !notes.has(id))) return false;
  return true;
}

/**
 * True when `theirs` cannot have grown from `base`: every write raises the revision, and stamps and
 * upgrades are never lost. The store was cleared, and a tab that opened after that began a new save.
 */
function beganAfresh(base: MouthLifeSaveV2, theirs: MouthLifeSaveV2): boolean {
  return (
    theirs.saveRevision < base.saveRevision ||
    theirs.totalBrushStamps < base.totalBrushStamps ||
    base.unlockedUpgrades.some((id) => !theirs.unlockedUpgrades.includes(id))
  );
}

/**
 * The common ancestor for such a new save, so that a default in it never undoes this tab's choice and
 * a choice made in it still counts. Of each balance the larger is kept, not the sum, or clearing the
 * store would earn ions.
 */
function freshStartBase(ours: MouthLifeSaveV2, theirs: MouthLifeSaveV2, nowEpochMs: number): MouthLifeSaveV2 {
  const none = createDefaultSave(nowEpochMs);
  const before = <T>(o: T, t: T, untouched: T): T => (deepEqual(t, untouched) ? untouched : o);
  const [o, t, d] = [ours.playerProfile, theirs.playerProfile, none.playerProfile];
  return {
    ...none,
    playerProfile: {
      displayName: before(o.displayName, t.displayName, d.displayName),
      skinToneIndex: before(o.skinToneIndex, t.skinToneIndex, d.skinToneIndex),
      homeCityId: before(o.homeCityId, t.homeCityId, d.homeCityId),
    },
    qualityPreference: before(ours.qualityPreference, theirs.qualityPreference, none.qualityPreference),
    companion: theirs.companion,
    fluorideIons: Math.min(ours.fluorideIons, theirs.fluorideIons),
    pendingSupplyBeacons: Math.min(ours.pendingSupplyBeacons, theirs.pendingSupplyBeacons),
    remineralizedOverdriveRuns: Math.min(ours.remineralizedOverdriveRuns, theirs.remineralizedOverdriveRuns),
  };
}

/**
 * Two tabs changed the same save at once (H01): `base` is the save both started from, `ours` this
 * tab's version, `theirs` the one the other tab stored. A setting changed on one side only keeps
 * that change, and this tab's choice wins when both changed it. City records and unlocks only
 * ever grow, so the best of each is kept. Ions, beacons and Overdrive charges add up both tabs'
 * gains and spending against the starting balance, so neither a purchase nor a payout is undone.
 */
export function mergeConcurrentSaves(
  base: MouthLifeSaveV2,
  ours: MouthLifeSaveV2,
  theirs: MouthLifeSaveV2
): MouthLifeSaveV2 {
  const pick = <T>(b: T, o: T, t: T): T => (deepEqual(o, b) ? t : o);
  const shift = (b: number, o: number, t: number, max = Number.MAX_SAFE_INTEGER): number =>
    Math.max(0, Math.min(max, t + (o - b)));
  const union = (t: readonly string[], o: readonly string[]): string[] => [...new Set([...t, ...o])];

  const worlds: Record<string, WorldRecord> = {};
  for (const id of new Set([...Object.keys(theirs.worlds), ...Object.keys(ours.worlds)])) {
    const o = ours.worlds[id];
    const t = theirs.worlds[id];
    if (!o || !t) {
      worlds[id] = { ...(t ?? o) } as WorldRecord;
      continue;
    }
    worlds[id] = {
      unlocked: o.unlocked || t.unlocked,
      completed: o.completed || t.completed,
      timesCleared: Math.max(o.timesCleared, t.timesCleared),
      bestScore: Math.max(o.bestScore, t.bestScore),
      bestGrade: GRADE_ORDER[o.bestGrade] >= GRADE_ORDER[t.bestGrade] ? o.bestGrade : t.bestGrade,
      bestCleanlinessPct: Math.max(o.bestCleanlinessPct, t.bestCleanlinessPct),
      sitesRestoredMax: Math.max(o.sitesRestoredMax, t.sitesRestoredMax),
    };
  }

  const daily: Record<string, { fullRewards: number; tips: number }> = {};
  for (const day of new Set([...Object.keys(theirs.dailySlotsByDate), ...Object.keys(ours.dailySlotsByDate)])) {
    const o = ours.dailySlotsByDate[day] ?? { fullRewards: 0, tips: 0 };
    const t = theirs.dailySlotsByDate[day] ?? { fullRewards: 0, tips: 0 };
    daily[day] = { fullRewards: Math.max(o.fullRewards, t.fullRewards), tips: Math.max(o.tips, t.tips) };
  }

  const unlockedUpgrades = union(theirs.unlockedUpgrades, ours.unlockedUpgrades);
  const equip = (slot: 'brush' | 'floss' | 'rinse'): string | null => {
    const want = pick(base.equippedUpgrades[slot], ours.equippedUpgrades[slot], theirs.equippedUpgrades[slot]);
    return want && unlockedUpgrades.includes(want) && UPGRADE_SLOT.get(want) === slot ? want : null;
  };

  // Home may have evaluated the clock many times without saving. Never take a stale
  // reservoir from that preview. Recompute only elapsed whole ions since the stored
  // evaluation. Comparing projected states is unsafe because each tick rounds smoothness.
  let companion = theirs.companion;
  if (!deepEqual(ours.companion, base.companion)) {
    if (deepEqual(theirs.companion, base.companion)) {
      companion = ours.companion;
    } else if (ours.companion.lastEvaluatedEpochMs > theirs.companion.lastEvaluatedEpochMs) {
      companion = structuredCloneSafe(theirs.companion);
      CompanionArchSim.reconcileOfflineElapsed(companion, ours.companion.lastEvaluatedEpochMs);
    }
  }

  const merged: MouthLifeSaveV2 = {
    schemaVersion: 2,
    saveRevision: Math.max(ours.saveRevision, theirs.saveRevision),
    lastSavedEpochMs: Math.max(ours.lastSavedEpochMs, theirs.lastSavedEpochMs),
    hasSeenCosmicIntro: ours.hasSeenCosmicIntro || theirs.hasSeenCosmicIntro,
    playerProfile: {
      displayName: pick(base.playerProfile.displayName, ours.playerProfile.displayName, theirs.playerProfile.displayName),
      skinToneIndex: pick(base.playerProfile.skinToneIndex, ours.playerProfile.skinToneIndex, theirs.playerProfile.skinToneIndex),
      homeCityId: pick(base.playerProfile.homeCityId, ours.playerProfile.homeCityId, theirs.playerProfile.homeCityId),
    },
    companion: structuredCloneSafe(companion),
    totalBrushStamps: Math.max(ours.totalBrushStamps, theirs.totalBrushStamps),
    fluorideIons: shift(base.fluorideIons, ours.fluorideIons, theirs.fluorideIons),
    dailySlotsByDate: daily,
    pendingSupplyBeacons: shift(
      base.pendingSupplyBeacons,
      ours.pendingSupplyBeacons,
      theirs.pendingSupplyBeacons,
      MAX_SUPPLY_BEACONS
    ),
    remineralizedOverdriveRuns: shift(
      base.remineralizedOverdriveRuns,
      ours.remineralizedOverdriveRuns,
      theirs.remineralizedOverdriveRuns,
      MAX_OVERDRIVE_RUNS
    ),
    unlockedUpgrades,
    equippedUpgrades: { brush: equip('brush'), floss: equip('floss'), rinse: equip('rinse') },
    unlockedHistoryNotes: union(theirs.unlockedHistoryNotes, ours.unlockedHistoryNotes),
    qualityPreference: pick(base.qualityPreference, ours.qualityPreference, theirs.qualityPreference),
    worlds,
  };
  // Both tabs are this device: their own fields are joined (by id for the watch answers).
  return setLocalFields(merged, joinLocalFields(base, ours, theirs));
}
