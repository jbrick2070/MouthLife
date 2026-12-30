import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COACH_DONE_HINT_KEY, coachApplies } from '../src/config/firstCityCoach';
import { TutorialGate, loadTutorialProgress } from '../src/config/tutorial';
import { AUDIO_PREFS_KEY } from '../src/engine/audio/musicTheory';
import { EventBus } from '../src/engine/EventBus';
import { DIARY_KEY, FOREGROUND_KEY } from '../src/engine/diagnostics/testDiary';
import { WatchSettlement } from '../src/engine/persistence/watchImport';
import { ROOT_ERASE_ID } from '../src/engine/persistence/watchLocal';
import { HabitBank } from '../src/engine/persistence/HabitBank';
import { FULL_BRUSH_TIMES_KEY, PAID_BRUSH_SESSIONS_KEY, PENDING_BRUSH_KEY } from '../src/engine/persistence/pendingBrush';
import {
  markHasSeenBrushIntro,
  readHasSeenBrushIntro,
  readIncludeRinse,
  readReminders,
  writeIncludeRinse,
  writeReminders,
} from '../src/engine/persistence/pacerPrefs';
import {
  SAVE_GENERATION_KEY,
  SAVE_STORAGE_KEY,
  SAVE_UNREADABLE_COPY_KEY,
  SAVE_V1_COPY_KEY,
  SaveSystem,
  type StorageLike,
  readKeptCopy,
} from '../src/engine/persistence/SaveSystem';
import {
  CompanionHubOverlay,
  ERASE_CONFIRM_LABEL,
  ERASE_CONFIRM_MS,
  ERASE_SAVE_LABEL,
  ERASE_SETTLE_MS,
  EraseSaveSteps,
  eraseBackToFirstLaunch,
} from '../src/ui/CompanionHubOverlay';
import { loadSeenHints, saveSeenHints } from '../src/ui/hudHelpers';
import { askGrownUp } from '../src/ui/parentGate';
import { PRIVACY_NOTICE_SECTIONS } from '../src/ui/privacyNotice';

// The grown-up question draws on the page. Here it is a stand-in the tests answer themselves.
vi.mock('../src/ui/parentGate', () => ({ askGrownUp: vi.fn(), installParentGate: vi.fn() }));

const ROOT = join(__dirname, '..');
const T0 = 1_700_000_000_000;
/** A save cut off in the middle, as the save system keeps it under its "unreadable" key. */
const DAMAGED = '{"schemaVersion":2,"totalBrushStamps":73,"fluori';
const V1_COPY = JSON.stringify({ schemaVersion: 1, totalBrushStamps: 12, fluorideCrystals: 300 });

/** A stand-in for the browser's localStorage (the test environment has no page). */
function browserStorage(refuse = false): Storage {
  const data = new Map<string, string>();
  const guard = (): void => {
    if (refuse) throw new Error('blocked');
  };
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (guard(), data.get(k) ?? null),
    setItem: (k, v) => (guard(), void data.set(k, String(v))),
    removeItem: (k) => (guard(), void data.delete(k)),
  };
}

/** A store that can read and write but not remove, as `StorageLike` allows. */
function storageWithoutRemove(initial: Record<string, string> = {}): StorageLike & { all(): string } {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    all: () => [...data.values()].join('\n'),
  };
}

function storedSave(storage: Pick<Storage, 'getItem'>) {
  return JSON.parse(storage.getItem(SAVE_STORAGE_KEY) ?? 'null');
}

describe('Erase Save: the save and the copies kept of older saves', () => {
  it('does not certify a memory-only erase', () => {
    const sys = new SaveSystem(new EventBus());
    sys.eraseSaveAndKeptCopies(T0);
    expect(sys.freshSaveStored()).toBe(false);
  });

  it('keeps one identity during a retry after a silently dropped replacement', () => {
    const storage = browserStorage();
    const sys = new SaveSystem(new EventBus(), storage);
    sys.load(T0).totalBrushStamps = 32;
    sys.save(sys.getSave(), T0);
    const write = storage.setItem;
    storage.setItem = (k, v) => { if (k !== SAVE_STORAGE_KEY) write(k, v); };
    const fresh = sys.eraseSaveAndKeptCopies(T0 + 1);
    expect(sys.freshSaveStored()).toBe(false);
    expect(storedSave(storage).totalBrushStamps).toBe(32);
    storage.setItem = write;
    sys.save(fresh, T0 + 2);
    const reopened = new SaveSystem(new EventBus(), storage).load(T0 + 3);
    expect(reopened.localEraseId).toBe(fresh.localEraseId);
    expect(reopened.localWatchEraseCutoffMs).toBe(T0 + 1);
    expect(reopened.totalBrushStamps).toBe(0);
  });

  it('allows a new brush after a verified fresh primary but a dropped generation key', () => {
    const storage = browserStorage();
    storage.setItem(SAVE_GENERATION_KEY, 'old-generation');
    const sys = new SaveSystem(new EventBus(), storage);
    sys.load(T0);
    const write = storage.setItem;
    storage.setItem = (k, v) => { if (k !== SAVE_GENERATION_KEY) write(k, v); };
    const fresh = sys.eraseSaveAndKeptCopies(T0 + 1);
    expect(sys.freshSaveStored()).toBe(false);
    storage.setItem = write;
    sys.flushIfChanged(T0 + 2);
    const reward = () => sys.commitBrushReward(
      s => HabitBank.completeBrushAlong(s, { withFlossBonus: false, date: new Date(T0 + 3) }),
      () => undefined, T0 + 3, fresh.localEraseId
    );
    expect(reward()).not.toBeNull();
    expect(storedSave(storage).localEraseId).toBe(fresh.localEraseId);
    write(SAVE_GENERATION_KEY, 'someone-else-is-erasing');
    expect(reward()).toBeNull();
  });

  it('allows a new brush after both erase writes fail and storage later recovers', () => {
    const storage = browserStorage();
    storage.setItem(SAVE_GENERATION_KEY, 'old-generation');
    const sys = new SaveSystem(new EventBus(), storage);
    sys.load(T0).totalBrushStamps = 32;
    sys.save(sys.getSave(), T0);
    const write = storage.setItem;
    storage.setItem = () => { throw new Error('quota'); };
    const fresh = sys.eraseSaveAndKeptCopies(T0 + 1);
    expect(sys.freshSaveStored()).toBe(false);
    storage.setItem = write;
    sys.flushIfChanged(T0 + 2);
    expect(storedSave(storage).localEraseId).toBe(fresh.localEraseId);
    expect(storedSave(storage).totalBrushStamps).toBe(0);
    const reward = () => sys.commitBrushReward(
      s => HabitBank.completeBrushAlong(s, { withFlossBonus: false, date: new Date(T0 + 3) }),
      () => undefined, T0 + 3, fresh.localEraseId
    );
    expect(reward()).not.toBeNull();
    expect(storedSave(storage).totalBrushStamps).toBe(1);
    expect(storedSave(storage).localEraseId).toBe(fresh.localEraseId);
    write(SAVE_GENERATION_KEY, 'someone-else-is-erasing');
    expect(reward()).toBeNull();
  });

  it('does not merge a stale second tab back into an unconfirmed erase when flushing', () => {
    const storage = browserStorage();
    const tabA = new SaveSystem(new EventBus(), storage);
    const tabB = new SaveSystem(new EventBus(), storage);
    tabA.load(T0).totalBrushStamps = 32;
    tabA.save(tabA.getSave(), T0);
    tabB.load(T0);
    tabB.refreshFromStorage(T0);
    expect(tabB.getSave().totalBrushStamps).toBe(32);

    const write = storage.setItem;
    storage.setItem = (k, v) => { if (k !== SAVE_STORAGE_KEY) write(k, v); };
    const fresh = tabA.eraseSaveAndKeptCopies(T0 + 1);
    expect(tabA.freshSaveStored()).toBe(false);
    storage.setItem = write;

    tabB.getSave().totalBrushStamps = 33;
    tabB.save(tabB.getSave(), T0 + 2);

    tabA.flushIfChanged(T0 + 3);
    expect(tabA.getSave().localEraseId).toBe(fresh.localEraseId);
    expect(tabA.getSave().totalBrushStamps).toBe(0);
    expect(storedSave(storage).localEraseId).toBe(fresh.localEraseId);
    expect(storedSave(storage).totalBrushStamps).toBe(0);

    tabB.refreshFromStorage(T0 + 4);
    expect(tabB.getSave().localEraseId).toBe(fresh.localEraseId);
    expect(tabB.getSave().totalBrushStamps).toBe(0);
  });

  it('removes both kept copies and leaves a brand-new save', () => {
    const storage = browserStorage();
    storage.setItem(SAVE_STORAGE_KEY, DAMAGED);
    storage.setItem(SAVE_V1_COPY_KEY, V1_COPY);
    const sys = new SaveSystem(new EventBus(), storage);
    const save = sys.load(T0);
    // the save system kept the damaged bytes, and the version-1 copy is still there
    expect(readKeptCopy(storage.getItem(SAVE_UNREADABLE_COPY_KEY))?.raw).toBe(DAMAGED);
    save.totalBrushStamps = 9;
    save.fluorideIons = 500;
    sys.save(save, T0 + 1);

    const fresh = sys.eraseSaveAndKeptCopies(T0 + 100);

    expect(storage.getItem(SAVE_UNREADABLE_COPY_KEY)).toBeNull();
    expect(storage.getItem(SAVE_V1_COPY_KEY)).toBeNull();
    expect(fresh).toBe(sys.getSave());
    expect(fresh.totalBrushStamps).toBe(0);
    expect(fresh.fluorideIons).toBe(0);
    expect(fresh.hasSeenCosmicIntro).toBe(false);
    expect(storedSave(storage).totalBrushStamps).toBe(0);
    expect(storedSave(storage).fluorideIons).toBe(0);
    // a later launch finds a new save, with nothing to recover
    const later = new SaveSystem(new EventBus(), storage);
    expect(later.load(T0 + 200).fluorideIons).toBe(0);
    expect(later.getLoadOutcome()).toBe('loaded');
  });

  it('gives up the old bytes even in a store that cannot remove a key', () => {
    const storage = storageWithoutRemove({ [SAVE_STORAGE_KEY]: DAMAGED, [SAVE_V1_COPY_KEY]: V1_COPY });
    const sys = new SaveSystem(new EventBus(), storage);
    sys.load(T0);
    expect(readKeptCopy(storage.getItem(SAVE_UNREADABLE_COPY_KEY))?.raw).toBe(DAMAGED);

    sys.eraseSaveAndKeptCopies(T0 + 100);

    expect(storage.getItem(SAVE_UNREADABLE_COPY_KEY)).toBe('');
    expect(storage.getItem(SAVE_V1_COPY_KEY)).toBe('');
    expect(storage.all()).not.toContain('"totalBrushStamps":73');
    expect(storage.all()).not.toContain('fluorideCrystals');
  });

  it('replaces a save from a newer version and takes its copy away too', () => {
    const newer = JSON.stringify({ schemaVersion: 3, totalBrushStamps: 73, fluorideIons: 421 });
    const storage = browserStorage();
    storage.setItem(SAVE_STORAGE_KEY, newer);
    const sys = new SaveSystem(new EventBus(), storage);
    sys.load(T0);
    expect(sys.isPersistenceSuspended()).toBe(true);
    expect(readKeptCopy(storage.getItem(SAVE_UNREADABLE_COPY_KEY))?.raw).toBe(newer);

    sys.eraseSaveAndKeptCopies(T0 + 1);

    expect(sys.isPersistenceSuspended()).toBe(false);
    expect(storedSave(storage).schemaVersion).toBe(2);
    expect(storage.getItem(SAVE_UNREADABLE_COPY_KEY)).toBeNull();
  });

  it('announces the fresh save once, after the copies are gone', () => {
    const storage = browserStorage();
    storage.setItem(SAVE_STORAGE_KEY, DAMAGED);
    const bus = new EventBus();
    const sys = new SaveSystem(bus, storage);
    sys.load(T0);
    const copyAtAnnouncement: Array<string | null> = [];
    bus.on('save:updated', () => copyAtAnnouncement.push(storage.getItem(SAVE_UNREADABLE_COPY_KEY)));

    sys.eraseSaveAndKeptCopies(T0 + 1);

    expect(copyAtAnnouncement).toEqual([null]);
  });

  it('still tells other open tabs to take the fresh save, so none writes old progress back', () => {
    const storage = browserStorage();
    const tab = new SaveSystem(new EventBus(), storage);
    const save = tab.load(T0);
    save.fluorideIons = 300;
    tab.save(save, T0 + 1);
    const stale = new SaveSystem(new EventBus(), storage);
    stale.load(T0 + 2);
    stale.getSave().companion.lastEvaluatedEpochMs = T0 + 3; // its tooth kept ticking
    const generation = storage.getItem(SAVE_GENERATION_KEY);
    const revision = tab.getSave().saveRevision;

    tab.eraseSaveAndKeptCopies(T0 + 10);
    stale.flushIfChanged(T0 + 20); // the old tab is closed

    expect(storage.getItem(SAVE_GENERATION_KEY)).not.toBe(generation);
    expect(tab.getSave().saveRevision).toBeGreaterThan(revision);
    expect(storedSave(storage).fluorideIons).toBe(0);
  });
});

/** Every localStorage key the web edition uses, read from its own source. */
function storageKeysInSource(): string[] {
  const keys = new Set<string>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.ts')) {
        for (const m of readFileSync(path, 'utf8').matchAll(/'(mouthlife[._][A-Za-z0-9._]+)'/g)) {
          // 'mouthlife.diag.' names the test diary's family of keys, not one key
          if (!m[1].endsWith('.')) keys.add(m[1]);
        }
      }
    }
  };
  walk(join(ROOT, 'src'));
  for (const key of Object.keys(TRANSIENT)) keys.delete(key);
  return [...keys].sort();
}

/** Kept through an erase, and why. */
const KEPT: Record<string, string> = {
  'mouthlife.audioPrefs': 'sound: mute and the two volume sliders',
  'mouthlife.voiceCoach.enabled': 'the spoken coach, on or off',
  'mouthlife.voiceCoach.language': 'the language of the screens and the coach',
  'mouthlife.reduceMotion': 'Less Camera Motion',
  'mouthlife.pointerSteer': 'how the player steers: drag on the tooth or the thumb pad',
  // the controls settings, kept like the other comfort settings (controls design Q4, owner's yes 4 December 2026)
  'mouthlife.controls.v1': 'the controls settings: Scrub automatically while moving',
  // the accessibility pass (December 2026): kept like Less Camera Motion
  'mouthlife.textSize': 'Text Size: Standard, Large or Larger',
  'mouthlife.vibration': 'Vibration, on or off',
  // foldable handedness and hardware fold detection: kept like the other comfort settings
  'mouthlife.duoFoldSeen': 'whether a foldable hinge has been seen on this device',
  'mouthlife.leftHanded': 'Left-Handed foldable stage page order',
  // the city camera's 1x/2x zoom button (2026-12-18), kept like the app's UserDefaults choice
  'mouthlife.stageZoom': 'the city camera zoom, 1x or 2x',
  // the Windows Store app's "newer version in the Microsoft Store" note (2026-12-18): a version put
  // away stays away, as on the Mac, whose Erase Save leaves its UserDefaults twin alone too
  'mouthlife.storeUpdate.dismissed': 'the Store version whose note was closed',
};

/** Erased, and what erasing means for each. */
/** Keys written and removed within one call: they never hold anything to keep or erase. */
const TRANSIENT: Record<string, string> = {
  'mouthlife.watch.storageProbe': 'the durable-storage write-and-read-back (SaveSystem.isOnDurableStorage)',
};

const ERASED: Record<string, string> = {
  mouthlife_save_v2: 'replaced by a brand-new save',
  mouthlife_save_generation: 'a new mark, which tells other open tabs to take the fresh save',
  mouthlife_save_v2_unreadable: 'removed: the copy kept of a save that could not be read',
  mouthlife_save_v1_copy: 'removed: the copy kept of a version-1 save',
  mouthlife_save_bonus_copy: 'removed: the copy kept of the bonus-city records',
  'mouthlife.pacer.hasSeenIntro': 'removed: the "Time Your Real Brush" card shows again',
  'mouthlife.hintsSeen': 'emptied: the one-time hints and the first city coach come back',
  'mouthlife.tutorial': 'back to the start: How to Play is offered again',
  'mouthlife.pacer.includeRinse': 'removed: the rinse step goes back to on',
  'mouthlife.reminders.on': 'off',
  // as the app's Erase Save does (AppCoordinator.eraseSave): a grown-up's choices go back to their
  // first-launch values
  'mouthlife.reminders.morning': 'back to 7:30',
  'mouthlife.reminders.evening': 'back to 19:30',
  'mouthlife.pacer.flossToolStyle': 'removed: the floss pick again',
  'mouthlife.pacer.mouthwashDurationStyle': 'removed: the full 60 s rinse again',
  'mouthlife.pacer.pendingBrush': 'removed: the note of a brush still being paid for',
  'mouthlife.pacer.paidBrushSessions': 'removed: the list of brushes already paid into the old save',
  'mouthlife.pacer.fullBrushTimes': 'removed: when the recent full brushes ended',
  'mouthlife.diag.diary': 'removed: a test build\'s diary of what the game was doing',
  'mouthlife.diag.foregroundBuild': 'removed: a test build\'s mark of the run on screen',
};

/** A device a family has played on: progress, hints seen, grown-up choices made, settings changed. */
function playedDevice(storage: Storage): { saveSys: SaveSystem; gate: TutorialGate } {
  // comfort settings
  storage.setItem(AUDIO_PREFS_KEY, JSON.stringify({ muted: true, musicVolume: 0.3, sfxVolume: 0.2, defaultsVersion: 2 }));
  storage.setItem('mouthlife.voiceCoach.enabled', '0');
  storage.setItem('mouthlife.voiceCoach.language', 'de');
  storage.setItem('mouthlife.reduceMotion', '1');
  storage.setItem('mouthlife.textSize', 'larger');
  storage.setItem('mouthlife.vibration', '0');
  storage.setItem('mouthlife.pointerSteer', '0');
  storage.setItem('mouthlife.duoFoldSeen', '1');
  storage.setItem('mouthlife.leftHanded', '1');
  storage.setItem('mouthlife.stageZoom', '2');
  storage.setItem('mouthlife.storeUpdate.dismissed', '1.0.6');
  storage.setItem('mouthlife.controls.v1', JSON.stringify({ v: 1, scrubMode: 'auto' }));
  storage.setItem('mouthlife.pacer.flossToolStyle', 'stringFloss');
  storage.setItem('mouthlife.pacer.mouthwashDurationStyle', 'quick30s');
  // a grown-up's choices
  writeIncludeRinse(true);
  writeReminders({ on: true, morning: 6 * 60 + 45, evening: 20 * 60 });
  // traces of having played
  markHasSeenBrushIntro();
  saveSeenHints(new Set(['first_dive', 'first_colony', COACH_DONE_HINT_KEY]));
  const gate = new TutorialGate();
  gate.enterHome();
  gate.markOpened();
  // an unfinished brush's note, the brushes already paid, and a test build's diary
  storage.setItem(PENDING_BRUSH_KEY, JSON.stringify({ sessionId: 'b-old', startedAtEpochMs: T0 - 60_000 }));
  storage.setItem(PAID_BRUSH_SESSIONS_KEY, JSON.stringify(['b-older']));
  storage.setItem(FULL_BRUSH_TIMES_KEY, JSON.stringify([T0 - 3_600_000]));
  storage.setItem(DIARY_KEY, 'an old diary line');
  storage.setItem(FOREGROUND_KEY, 'an-old-run');
  // the save, the mark of an earlier erase, and copies the save system kept of older saves
  storage.setItem(SAVE_GENERATION_KEY, 'an-earlier-erase');
  storage.setItem(SAVE_UNREADABLE_COPY_KEY, DAMAGED);
  storage.setItem(SAVE_V1_COPY_KEY, V1_COPY);
  const saveSys = new SaveSystem(new EventBus());
  const save = saveSys.load(T0);
  save.hasSeenCosmicIntro = true;
  save.playerProfile.displayName = 'Old Player';
  save.playerProfile.homeCityId = 'tokyo';
  save.totalBrushStamps = 21;
  save.fluorideIons = 640;
  save.worlds.world_1 = { ...save.worlds.world_1, completed: true, timesCleared: 2, bestScore: 8000, bestGrade: 'A' };
  save.worlds.world_6 = { ...save.worlds.world_1 };
  saveSys.save(save, T0 + 1);
  return { saveSys, gate };
}

describe('Erase Save: back to how a first launch finds the game', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = browserStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { localStorage: storage });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('erases every key the game keeps in the browser, except the ones on the kept list', () => {
    const { saveSys, gate } = playedDevice(storage);
    const keys = storageKeysInSource();
    // the two lists together are exactly the keys found in the source: a new key must join one
    expect([...Object.keys(KEPT), ...Object.keys(ERASED)].sort()).toEqual(keys);
    const before = new Map(keys.map((key) => [key, storage.getItem(key)]));
    for (const key of keys) expect(before.get(key), `${key} holds something before the erase`).not.toBeNull();

    eraseBackToFirstLaunch(saveSys, gate);

    for (const key of Object.keys(KEPT)) {
      expect(storage.getItem(key), `${key} is kept (${KEPT[key]})`).toBe(before.get(key));
    }
    for (const key of Object.keys(ERASED)) {
      expect(storage.getItem(key), `${key} is erased (${ERASED[key]})`).not.toBe(before.get(key));
    }
  });

  it('leaves a brand-new save and no copy of the old one', () => {
    const { saveSys, gate } = playedDevice(storage);

    eraseBackToFirstLaunch(saveSys, gate);

    const save = saveSys.getSave();
    expect(save.playerProfile).toEqual({ displayName: 'Explorer', skinToneIndex: 3, homeCityId: 'toronto' });
    expect(save.totalBrushStamps).toBe(0);
    expect(save.fluorideIons).toBe(0);
    expect(save.worlds.world_1.completed).toBe(false);
    expect(save.hasSeenCosmicIntro).toBe(false);
    expect(storedSave(storage).playerProfile.displayName).toBe('Explorer');
    expect(storage.getItem(SAVE_UNREADABLE_COPY_KEY)).toBeNull();
    expect(storage.getItem(SAVE_V1_COPY_KEY)).toBeNull();
    const everything = [...Array(storage.length).keys()].map((i) => storage.getItem(storage.key(i) ?? '')).join('\n');
    expect(everything).not.toContain('Old Player');
    expect(everything).not.toContain('"totalBrushStamps":73');
  });

  it('brings back the brush intro card, the one-time hints and the first city coach', () => {
    const { saveSys, gate } = playedDevice(storage);
    expect(readHasSeenBrushIntro()).toBe(true);
    expect(coachApplies('world_1', 'ARCADE', false, loadSeenHints())).toBe(false);

    eraseBackToFirstLaunch(saveSys, gate);

    expect(readHasSeenBrushIntro()).toBe(false);
    expect(loadSeenHints().size).toBe(0);
    expect(coachApplies('world_1', 'ARCADE', false, loadSeenHints())).toBe(true);
  });

  it('offers How to Play again at once, with no reload, and opens it before the first Dive', () => {
    const { saveSys, gate } = playedDevice(storage);
    expect(gate.getProgress().opened).toBe(true);
    gate.enterHome();
    expect(gate.isOfferVisible()).toBe(false);

    eraseBackToFirstLaunch(saveSys, gate);

    expect(gate.getProgress()).toEqual({ offers: 0, opened: false }); // the first Dive opens the guide
    expect(loadTutorialProgress()).toEqual({ offers: 0, opened: false });
    gate.enterHome(); // what the Home screen does right after the erase
    expect(gate.isOfferVisible()).toBe(true);
  });

  it('restores the rinse step, reminder switch and reminder times to first-launch values', () => {
    const { saveSys, gate } = playedDevice(storage);
    writeIncludeRinse(false);
    expect(readIncludeRinse()).toBe(false);
    expect(readReminders().on).toBe(true);

    eraseBackToFirstLaunch(saveSys, gate);

    expect(readIncludeRinse()).toBe(true);
    expect(readReminders()).toEqual({ on: false, morning: 7 * 60 + 30, evening: 19 * 60 + 30 });
  });

  it('erases the save last, when nothing else of the old player is left', () => {
    const { gate } = playedDevice(storage);
    const seenWhenTheSaveGoes: unknown[] = [];
    const saveSys = {
      eraseSaveAndKeptCopies: () => {
        seenWhenTheSaveGoes.push({
          intro: readHasSeenBrushIntro(),
          hints: loadSeenHints().size,
          guide: gate.getProgress(),
          rinse: readIncludeRinse(),
          reminders: readReminders().on,
        });
        return undefined as never;
      },
    };

    eraseBackToFirstLaunch(saveSys, gate);

    expect(seenWhenTheSaveGoes).toEqual([
      { intro: false, hints: 0, guide: { offers: 0, opened: false }, rinse: true, reminders: false },
    ]);
  });

  it('works for the rest of the visit where the browser refuses storage', () => {
    const refusing = browserStorage(true);
    vi.stubGlobal('localStorage', refusing);
    vi.stubGlobal('window', { localStorage: refusing });
    writeIncludeRinse(false);
    writeReminders({ on: true, morning: 400, evening: 1200 });
    markHasSeenBrushIntro();
    const gate = new TutorialGate();
    gate.enterHome();
    gate.markOpened();
    const saveSys = new SaveSystem(new EventBus());
    saveSys.load(T0).fluorideIons = 77;

    expect(() => eraseBackToFirstLaunch(saveSys, gate)).not.toThrow();

    expect(saveSys.getSave().fluorideIons).toBe(0);
    expect(readIncludeRinse()).toBe(true);
    expect(readReminders().on).toBe(false);
    expect(readHasSeenBrushIntro()).toBe(false);
    expect(gate.getProgress()).toEqual({ offers: 0, opened: false });
  });
});

describe('Erase Save: the steps of the button', () => {
  let question: (() => void) | null;
  let erased: number;
  let labelChanges: number;
  let steps: EraseSaveSteps;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    question = null;
    erased = 0;
    labelChanges = 0;
    steps = new EraseSaveSteps({
      askGrownUp: (onPass) => {
        question = onPass;
      },
      erase: () => {
        erased += 1;
      },
      onLabelChanged: () => {
        labelChanges += 1;
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The grown-up gives the right answer to the question on screen. */
  const answerRight = (): void => {
    const pass = question;
    question = null;
    pass?.();
  };

  it('asks the grown-up question on the first tap, and erases nothing', () => {
    steps.tap();
    expect(question).not.toBeNull();
    expect(erased).toBe(0);
    expect(steps.isArmed()).toBe(false);
    expect(steps.label()).toBe(ERASE_SAVE_LABEL);
    expect(labelChanges).toBe(0);
  });

  it('changes nothing after a wrong answer or "Not now": the next tap asks again', () => {
    steps.tap();
    question = null; // the question closed without the right answer
    vi.advanceTimersByTime(ERASE_CONFIRM_MS * 2);
    expect(steps.label()).toBe(ERASE_SAVE_LABEL);

    steps.tap();
    expect(question).not.toBeNull();
    expect(erased).toBe(0);
  });

  it('reads "Tap Again to Erase" only after the right answer, and erases on the second tap, once', () => {
    steps.tap();
    answerRight();
    expect(steps.isArmed()).toBe(true);
    expect(steps.label()).toBe(ERASE_CONFIRM_LABEL);
    expect(labelChanges).toBe(1);
    expect(erased).toBe(0);

    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    steps.tap();
    expect(erased).toBe(1);
    expect(steps.label()).toBe(ERASE_SAVE_LABEL);

    // the button is back at the start: one more tap asks the question, it does not erase again
    steps.tap();
    expect(erased).toBe(1);
    expect(question).not.toBeNull();
  });

  it('never counts the tap that answered the question, or a key still held down, as the second tap', () => {
    steps.tap();
    answerRight();
    steps.tap(); // the second half of a double tap, landing on the button
    expect(erased).toBe(0);
    // a key held down keeps "tapping" several times a second
    for (let i = 0; i < 30; i++) {
      vi.advanceTimersByTime(100);
      steps.tap();
    }
    expect(erased).toBe(0);
    expect(steps.isArmed()).toBe(true);
    // let go, then a tap of its own
    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    steps.tap();
    expect(erased).toBe(1);
  });

  it('restarts confirmation when a late tap beats the timer callback', () => {
    steps.tap();
    answerRight();
    vi.setSystemTime(T0 + ERASE_CONFIRM_MS);
    steps.tap();
    expect(erased).toBe(0);
    expect(question).not.toBeNull();
  });

  it('goes back by itself after a few seconds without the second tap', () => {
    steps.tap();
    answerRight();
    vi.advanceTimersByTime(ERASE_CONFIRM_MS - 1);
    expect(steps.isArmed()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(steps.isArmed()).toBe(false);
    expect(steps.label()).toBe(ERASE_SAVE_LABEL);
    expect(labelChanges).toBe(2);

    steps.tap(); // too late: this is a first tap again
    expect(erased).toBe(0);
    expect(question).not.toBeNull();
  });

  it('goes back at once when the sheet closes, and the wait is called off', () => {
    steps.tap();
    answerRight();
    expect(vi.getTimerCount()).toBe(1);
    steps.putBack();
    expect(steps.isArmed()).toBe(false);
    expect(labelChanges).toBe(2);
    expect(vi.getTimerCount()).toBe(0); // nothing is left waiting once the sheet is gone
    vi.advanceTimersByTime(ERASE_CONFIRM_MS * 2);
    expect(labelChanges).toBe(2);
    expect(erased).toBe(0);
    // closing a sheet whose button was never armed changes nothing
    steps.putBack();
    expect(labelChanges).toBe(2);
  });

  it('waits a few seconds, and a little longer than the settle time', () => {
    expect(ERASE_CONFIRM_MS).toBeGreaterThanOrEqual(3000);
    expect(ERASE_CONFIRM_MS).toBeLessThanOrEqual(10000);
    expect(ERASE_SETTLE_MS).toBeLessThan(ERASE_CONFIRM_MS / 4);
  });
});

describe('Erase Save: what the privacy page says about it', () => {
  it('says where the erase is in each edition, and that comfort settings stay', () => {
    const page = readFileSync(join(ROOT, 'public/privacy.html'), 'utf8').replace(/\s+/g, ' ');
    expect(page).toContain(
      'The saved game can be erased at any time, with Erase Save in <strong>Settings</strong> (in the web game and on Android: <strong>Profile &amp; Settings</strong>).'
    );
    expect(page).toContain('Comfort settings such as sound and language are kept.');
    // the old sentence put it in a Sync menu in both editions, and promised more than is erased
    expect(page).not.toContain('erase all local save data');
    // the button the page names is the one in Profile & Settings
    expect(ERASE_SAVE_LABEL).toBe('🔄 Erase Save');
  });

  it('the in-app notice says it in words true on every edition', () => {
    const notice = PRIVACY_NOTICE_SECTIONS.map(([, body]) => body).join(' ');
    expect(notice).toContain('All saved data can be erased at any time with Erase Save.');
    // it names the button, not a place: the sheet is called "Profile & Settings" in the web game
    expect(notice).not.toContain('in Settings.');
  });
});

/** The parts of the Home screen this file reaches without drawing it. */
interface HubInside {
  activeModal: string;
  statusBanner: string;
  selectedCityId: string;
  lastTouchedCrownIdx: number | null;
  quizBest: number;
  eraseSteps: EraseSaveSteps;
  container: unknown;
  render(): void;
  closeActiveModal(): void;
}

describe('Erase Save: the button in Profile & Settings', () => {
  let storage: Storage;
  const gateMock = vi.mocked(askGrownUp);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    storage = browserStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { localStorage: storage });
    gateMock.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** The real Home screen object with Profile & Settings "open". It is never drawn: there is no page here. */
  function hubWithSettingsOpen(extra: Record<string, unknown> = {}) {
    const { saveSys, gate } = playedDevice(storage);
    const bus = new EventBus();
    const onSaveErased = vi.fn();
    const companionUpdates: number[] = [];
    bus.on('companion:updated', ({ state }) => companionUpdates.push(state.pulpIntegrity));
    const actions = { tutorialGate: gate, onSaveErased, onPlayUiTap: () => undefined, ...extra };
    const hub = new CompanionHubOverlay(
      bus,
      saveSys,
      actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]
    ) as unknown as HubInside;
    hub.activeModal = 'profile';
    hub.selectedCityId = 'tokyo';
    hub.lastTouchedCrownIdx = 4;
    hub.quizBest = 7;
    return { hub, saveSys, gate, onSaveErased, companionUpdates };
  }

  /** The grown-up gives the right answer to the question the first tap opened. */
  const answerRight = (): void => gateMock.mock.calls[gateMock.mock.calls.length - 1][0]();

  it('asks the grown-up question first, with the button\'s own words as the note', () => {
    const { hub, saveSys } = hubWithSettingsOpen();
    hub.eraseSteps.tap();
    expect(gateMock).toHaveBeenCalledTimes(1);
    expect(gateMock.mock.calls[0][1]).toBe('🔄 Erase Save');
    expect(hub.eraseSteps.isArmed()).toBe(false);
    expect(saveSys.getSave().fluorideIons).toBe(640);
  });

  it('erases on the second tap and shows Home as a first launch would, with no reload', () => {
    const { hub, saveSys, gate, onSaveErased, companionUpdates } = hubWithSettingsOpen();
    hub.eraseSteps.tap();
    answerRight();
    expect(hub.eraseSteps.label()).toBe('⚠️ Tap Again to Erase');
    expect(saveSys.getSave().fluorideIons).toBe(640);

    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    hub.eraseSteps.tap();

    expect(saveSys.getSave().fluorideIons).toBe(0);
    expect(saveSys.getSave().playerProfile.displayName).toBe('Explorer');
    expect(hub.statusBanner).toBe('Save erased. You are starting fresh!');
    expect(hub.activeModal).toBe('none');
    expect(hub.eraseSteps.isArmed()).toBe(false);
    // what the screen held in memory about the old player is gone
    expect(hub.selectedCityId).toBe('toronto');
    expect(hub.lastTouchedCrownIdx).toBeNull();
    expect(hub.quizBest).toBe(0);
    // the rest of the game is told, and the guide is offered as on a first launch
    expect(onSaveErased).toHaveBeenCalledTimes(1);
    expect(companionUpdates).toEqual([saveSys.getSave().companion.pulpIntegrity]);
    expect(gate.isOfferVisible()).toBe(true);
    expect(readIncludeRinse()).toBe(true);
    expect(readReminders().on).toBe(false);
  });

  it.each([
    'mouthlife.pacer.hasSeenIntro', 'mouthlife.hintsSeen', 'mouthlife.tutorial',
    'mouthlife.pacer.includeRinse', 'mouthlife.reminders.on', 'mouthlife.reminders.morning',
    'mouthlife.reminders.evening', 'mouthlife.pacer.flossToolStyle', 'mouthlife.pacer.mouthwashDurationStyle',
    DIARY_KEY, FOREGROUND_KEY,
  ])('warns when storage silently retains %s despite a successful primary erase', (key) => {
    const { hub } = hubWithSettingsOpen();
    const { setItem, removeItem } = storage;
    storage.setItem = (k, v) => { if (k !== key) setItem(k, v); };
    storage.removeItem = (k) => { if (k !== key) removeItem(k); };
    hub.eraseSteps.tap();
    answerRight();
    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    hub.eraseSteps.tap();
    expect(storedSave(storage).totalBrushStamps).toBe(0);
    expect(hub.statusBanner).toContain('Some data may remain');
    expect(readReminders().on).toBe(false);
  });

  it('reports a partial Android erase without repeating a successful watch boundary on restart', async () => {
    const { saveSys, gate } = playedDevice(storage);
    const { setItem } = storage;
    storage.setItem = (k, v) => { if (k !== 'mouthlife.reminders.on') setItem(k, v); };
    let eraseId = ROOT_ERASE_ID;
    let cutoffMs = 0;
    const journal = {
      snapshot: async () => ({ eraseId, cutoffMs, seenEraseIds: [ROOT_ERASE_ID, eraseId], lastN: 0, entries: [] }),
      erased: vi.fn(async (args: { id: string; cutoffMs: number }) => {
        eraseId = args.id;
        cutoffMs = args.cutoffMs;
        return 'applied' as const;
      }),
      answered: async () => ({ ok: false }),
      bindCapture: async () => eraseId,
    };
    const settlement = new WatchSettlement({
      journal, saveSys, bus: new EventBus(),
      eraseBack: (identity) => eraseBackToFirstLaunch(saveSys, gate, identity),
    });
    expect(await settlement.erase()).toEqual({ journal: true, save: false });
    expect(eraseId).not.toBe(ROOT_ERASE_ID);
    expect(storedSave(storage).localEraseId).toBe(eraseId);
    expect(readReminders().on).toBe(false);
    storage.setItem = setItem;
    const bus = new EventBus();
    const next = new SaveSystem(bus);
    next.load(T0 + 1);
    await new WatchSettlement({ journal, saveSys: next, bus }).start();
    expect(journal.erased).toHaveBeenCalledTimes(1);
    expect(next.getSave().totalBrushStamps).toBe(0);
    expect(next.getSave().localEraseId).toBe(eraseId);
  });

  it('still clears independent preferences and the diary marker after individual removal errors', () => {
    const { saveSys, gate } = playedDevice(storage);
    const { removeItem } = storage;
    storage.removeItem = (key) => {
      if (key === 'mouthlife.pacer.flossToolStyle' || key === DIARY_KEY) throw new Error('blocked');
      removeItem(key);
    };
    expect(eraseBackToFirstLaunch(saveSys, gate)).toBe(false);
    expect(storage.getItem('mouthlife.pacer.mouthwashDurationStyle')).toBeNull();
    expect(storage.getItem(FOREGROUND_KEY)).toBeNull();
    storage.removeItem = removeItem;
    expect(eraseBackToFirstLaunch(saveSys, gate)).toBe(true);
  });

  it.each(['refused write', 'silent write', 'generation', 'readback', 'kept copy', 'brush note'])(
    'withholds the success banner after a failed %s', (failure) => {
      const { hub, saveSys } = hubWithSettingsOpen();
      const { getItem, setItem, removeItem } = storage;
      setItem(SAVE_V1_COPY_KEY, V1_COPY);
      setItem(PENDING_BRUSH_KEY, 'old');
      storage.setItem = (k, v) => {
        if (failure === 'refused write' && k === SAVE_STORAGE_KEY) throw new Error('quota');
        if (failure === 'silent write' && k === SAVE_STORAGE_KEY) return;
        if (failure === 'generation' && k === SAVE_GENERATION_KEY) return;
        setItem(k, v);
      };
      storage.removeItem = (k) => {
        if (failure === 'kept copy' && k === SAVE_V1_COPY_KEY) return;
        if (failure === 'brush note' && k === PENDING_BRUSH_KEY) throw new Error('blocked');
        removeItem(k);
      };
      storage.getItem = (k) => {
        if (failure === 'readback' && k === SAVE_UNREADABLE_COPY_KEY) throw new Error('blocked');
        return getItem(k);
      };
      hub.eraseSteps.tap();
      answerRight();
      vi.advanceTimersByTime(ERASE_SETTLE_MS);
      hub.eraseSteps.tap();
      expect(hub.statusBanner).toContain('Some data may remain');
      expect(hub.activeModal).toBe('none');
      expect(saveSys.getSave().fluorideIons).toBe(0);
    }
  );

  it('clears stale Home fields on rejection after the journal changed the local identity', async () => {
    const eraseSave = vi.fn(async (): Promise<boolean> => {
      saveSys.eraseSaveAndKeptCopies(T0 + 1);
      throw new Error('interrupted after reset');
    });
    const { hub, saveSys, onSaveErased } = hubWithSettingsOpen({ eraseSave });
    hub.eraseSteps.tap();
    answerRight();
    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    hub.eraseSteps.tap();
    await Promise.resolve();
    expect(hub.statusBanner).toContain('Some data may remain');
    expect(eraseSave).toHaveBeenCalledTimes(1);
    expect(onSaveErased).toHaveBeenCalledTimes(1);
    expect(hub.quizBest).toBe(0);
    expect(hub.selectedCityId).toBe('toronto');
  });

  it.each(['partial', 'threw'])('never announces or repeats a failed Android erase (%s)', async (outcome) => {
    const eraseSave = vi.fn(async () => {
      if (outcome === 'threw') throw new Error('journal disconnected');
      return false;
    });
    const { hub, saveSys } = hubWithSettingsOpen({ eraseSave });
    const local = vi.spyOn(saveSys, 'eraseSaveAndKeptCopies');
    hub.eraseSteps.tap();
    answerRight();
    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    hub.eraseSteps.tap();
    await Promise.resolve();
    await Promise.resolve();
    expect(eraseSave).toHaveBeenCalledTimes(1);
    expect(local).not.toHaveBeenCalled();
    expect(hub.statusBanner).toContain('Some data may remain');
  });

  it('does not save the name still in the sheet\'s box over the fresh save', () => {
    const { hub, saveSys } = hubWithSettingsOpen();
    const nameBox = { value: 'Old Player' };
    hub.render = () => undefined; // nothing is drawn here
    hub.container = { querySelector: (sel: string) => (sel === '#inp-host-name' ? nameBox : null) };
    // closing the sheet any other way keeps what was typed
    hub.closeActiveModal();
    expect(saveSys.getSave().playerProfile.displayName).toBe('Old Player');

    hub.activeModal = 'profile';
    hub.eraseSteps.tap();
    answerRight();
    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    hub.eraseSteps.tap();
    expect(hub.activeModal).toBe('none');
    expect(saveSys.getSave().playerProfile.displayName).toBe('Explorer');
  });

  it('on the Android app with the watch journal, erases through the journal first, then shows Home fresh (W5a)', async () => {
    // the watch settlement's erase: the journal takes the boundary, then the whole erase runs
    let finish!: (landed: boolean) => void;
    const order: string[] = [];
    const eraseSave = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          order.push('journal');
          finish = (landed) => {
            eraseBackToFirstLaunch(saveSys, gate);
            order.push('erased');
            resolve(landed);
          };
        })
    );
    const { hub, saveSys, gate, onSaveErased } = hubWithSettingsOpen({ eraseSave });
    hub.eraseSteps.tap();
    answerRight();
    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    hub.eraseSteps.tap();
    expect(eraseSave).toHaveBeenCalledTimes(1);
    // nothing of the old player is shown as gone until the erase has run
    expect(onSaveErased).not.toHaveBeenCalled();
    expect(hub.selectedCityId).toBe('tokyo');
    finish(true);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(onSaveErased).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['journal', 'erased']);
    expect(saveSys.getSave().fluorideIons).toBe(0);
    expect(hub.selectedCityId).toBe('toronto');
    expect(hub.statusBanner).toBe('Save erased. You are starting fresh!');
  });

  it('does not arm the button when the answer comes after the sheet has closed', () => {
    const { hub, saveSys } = hubWithSettingsOpen();
    hub.eraseSteps.tap();
    hub.closeActiveModal();
    answerRight();
    expect(hub.eraseSteps.isArmed()).toBe(false);
    expect(saveSys.getSave().fluorideIons).toBe(640);
  });

  it('puts the button back when the sheet closes, so reopening it starts from the question', () => {
    const { hub, saveSys } = hubWithSettingsOpen();
    hub.eraseSteps.tap();
    answerRight();
    expect(hub.eraseSteps.isArmed()).toBe(true);

    hub.closeActiveModal();
    hub.activeModal = 'profile'; // opened again
    vi.advanceTimersByTime(ERASE_SETTLE_MS);
    hub.eraseSteps.tap();

    expect(gateMock).toHaveBeenCalledTimes(2);
    expect(saveSys.getSave().fluorideIons).toBe(640);
  });

  it('is wired to the button on the page (by reading the source: the page itself is not drawn here)', () => {
    const hub = readFileSync(join(ROOT, 'src/ui/CompanionHubOverlay.ts'), 'utf8');
    // the click only ever goes through the steps above
    const handler = hub.slice(hub.indexOf("querySelector('#btn-reset-save')?.addEventListener('click'"));
    expect(handler.slice(0, handler.indexOf('});'))).toContain('this.eraseSteps.tap();');
    // the button shows the steps' own words, and is repainted in place when they change
    expect(hub).toContain('id="btn-reset-save"');
    expect(hub).toContain('>${this.eraseSteps.label()}</button>');
    expect(hub).toContain('btn.textContent = this.eraseSteps.label();');
    // nothing else on the Home screen erases the save
    expect(hub).not.toContain('resetToFreshSave');
    expect(hub.match(/eraseBackToFirstLaunch\(/g)?.length).toBe(2); // its definition and the one call
  });
});
