/**
 * Settings for the brushing timer. They live outside the save (like the floss tool and
 * rinse length), under the same names the native app uses.
 */

/**
 * Whether the fluoride rinse step follows brushing and flossing. It defaults on; saved choices
 * still take precedence.
 */
export const INCLUDE_RINSE_KEY = 'mouthlife.pacer.includeRinse';
/** The floss tool and rinse length chosen in the 2-Minute Brush (BrushAlongOverlay reads them). */
export const FLOSS_STYLE_KEY = 'mouthlife.pacer.flossToolStyle';
export const MOUTHWASH_STYLE_KEY = 'mouthlife.pacer.mouthwashDurationStyle';

/**
 * A choice made on this page that storage refused to keep. It wins over whatever storage still
 * holds for the rest of the visit, so a grown-up turning rinse off is obeyed at once even when the
 * old "on" can still be read (M06).
 */
let unsavedThisVisit: boolean | null = null;

/**
 * Told when a brushing-timer setting the watch follows changes on this page: the rinse step, its
 * length (W5: the phone's settings go to the watch, docs/wearos-plan.md §3.3).
 */
const prefListeners = new Set<() => void>();

export function onPacerPrefsChanged(listener: () => void): () => void {
  prefListeners.add(listener);
  return () => void prefListeners.delete(listener);
}

/** For the setting pages that write a pacer setting themselves (the rinse length in the brush). */
export function notifyPacerPrefsChanged(): void {
  for (const l of [...prefListeners]) {
    try {
      l();
    } catch {
      // a listener's failure is its own
    }
  }
}

export function readIncludeRinse(): boolean {
  if (unsavedThisVisit !== null) return unsavedThisVisit;
  try {
    const saved = window.localStorage.getItem(INCLUDE_RINSE_KEY);
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
}

/** Returns false when the choice could not be kept past this visit. */
export function writeIncludeRinse(on: boolean): boolean {
  try {
    window.localStorage.setItem(INCLUDE_RINSE_KEY, on ? '1' : '0');
    unsavedThisVisit = null;
    return true;
  } catch {
    unsavedThisVisit = on;
    return false;
  } finally {
    notifyPacerPrefsChanged();
  }
}

/** Restore the first-launch preference, including when storage is read-only. */
export function clearIncludeRinse(): boolean {
  try {
    window.localStorage.removeItem(INCLUDE_RINSE_KEY);
    const cleared = window.localStorage.getItem(INCLUDE_RINSE_KEY) === null;
    unsavedThisVisit = cleared ? null : true;
    return cleared;
  } catch {
    unsavedThisVisit = true;
    return false;
  } finally {
    notifyPacerPrefsChanged();
  }
}

/**
 * Whether this device has shown the one-time "Time Your Real Brush" card before its first
 * 2-Min Brush. Device-local, outside the save and the Sync Code; Erase Save clears it. Where
 * storage is refused, the card shows once per visit instead. Native: the same key in UserDefaults.
 */
export const HAS_SEEN_BRUSH_INTRO_KEY = 'mouthlife.pacer.hasSeenIntro';
let brushIntroSeenThisVisit = false;

export function readHasSeenBrushIntro(): boolean {
  if (brushIntroSeenThisVisit) return true;
  try {
    return window.localStorage.getItem(HAS_SEEN_BRUSH_INTRO_KEY) === '1';
  } catch {
    return false;
  }
}

export function markHasSeenBrushIntro(): void {
  brushIntroSeenThisVisit = true;
  try {
    window.localStorage.setItem(HAS_SEEN_BRUSH_INTRO_KEY, '1');
  } catch {
    // Kept for this visit only.
  }
}

export function clearHasSeenBrushIntro(): boolean {
  brushIntroSeenThisVisit = false;
  try {
    window.localStorage.removeItem(HAS_SEEN_BRUSH_INTRO_KEY);
    return window.localStorage.getItem(HAS_SEEN_BRUSH_INTRO_KEY) === null;
  } catch {
    return false;
  }
}

/**
 * Brush reminders, set by a grown-up: on or off, and the morning and evening times (minutes after
 * midnight). The web edition can only remind while the page is open; the native app uses
 * notifications.
 */
export const REMINDERS_ON_KEY = 'mouthlife.reminders.on';
export const REMINDER_MORNING_KEY = 'mouthlife.reminders.morning';
export const REMINDER_EVENING_KEY = 'mouthlife.reminders.evening';

export interface ReminderPrefs {
  on: boolean;
  morning: number;
  evening: number;
}

export const DEFAULT_REMINDERS: ReminderPrefs = { on: false, morning: 7 * 60 + 30, evening: 19 * 60 + 30 };
let remindersThisVisit: ReminderPrefs | null = null;

function readMinutes(key: string, fallback: number): number {
  const n = Number(window.localStorage.getItem(key));
  return window.localStorage.getItem(key) !== null && Number.isInteger(n) && n >= 0 && n < 1440 ? n : fallback;
}

export function readReminders(): ReminderPrefs {
  // A choice storage refused to keep wins for the rest of the visit (as for rinse, M06).
  if (remindersThisVisit) return { ...remindersThisVisit };
  try {
    const on = window.localStorage.getItem(REMINDERS_ON_KEY);
    return {
      on: on === '1',
      morning: readMinutes(REMINDER_MORNING_KEY, DEFAULT_REMINDERS.morning),
      evening: readMinutes(REMINDER_EVENING_KEY, DEFAULT_REMINDERS.evening),
    };
  } catch {
    return { ...(remindersThisVisit ?? DEFAULT_REMINDERS) };
  }
}

export function writeReminders(prefs: ReminderPrefs): boolean {
  let stored = true;
  for (const [key, value] of [
    [REMINDERS_ON_KEY, prefs.on ? '1' : '0'],
    [REMINDER_MORNING_KEY, String(prefs.morning)],
    [REMINDER_EVENING_KEY, String(prefs.evening)],
  ] as const) {
    try {
      window.localStorage.setItem(key, value);
      if (window.localStorage.getItem(key) !== value) stored = false;
    } catch {
      stored = false;
    }
  }
  // A refused or silently dropped choice still applies for the rest of this visit.
  remindersThisVisit = stored ? null : { ...prefs };
  return stored;
}

/** Attempt every reset even if one key is blocked. Notify the watch only after all changes. */
export function resetPacerPreferences(): boolean {
  let cleared = clearHasSeenBrushIntro();
  const remindersStored = writeReminders(DEFAULT_REMINDERS);
  for (const key of [FLOSS_STYLE_KEY, MOUTHWASH_STYLE_KEY]) {
    try {
      window.localStorage.removeItem(key);
      if (window.localStorage.getItem(key) !== null) cleared = false;
    } catch {
      cleared = false;
    }
  }
  const rinseCleared = clearIncludeRinse();
  return cleared && remindersStored && rinseCleared;
}
