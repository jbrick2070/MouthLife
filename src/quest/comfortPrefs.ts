// Persisted Quest VR comfort preferences (stored under Quest's prefixed storage, never touching web keys).
// Pure module (no DOM, no three.js, no WebXR) so vitest can verify defaults and round-trip persistence.

import type { StorageLike } from '../engine/persistence/SaveSystem';
import { memoryStorage, pageStorage, prefixedStorage } from './save';

export type TurnMode = 'snap30' | 'snap45' | 'smooth';
export type SpeedPref = 'gentle' | 'cruise';
/** The ending as a first-person flight, or as still views joined by blinks. */
export type FinaleViewMode = 'lookouts' | 'ride';

export interface QuestComfortPrefs {
  turnMode: TurnMode;
  speed: SpeedPref;
  haptics: boolean;
}

/** Subkey passed through `prefixedStorage` (stored under the Quest storage prefix). */
export const COMFORT_PREFS_SUBKEY = 'comfort_v1';
export const FINALE_MODE_SUBKEY = 'finale_mode_v2';

/** Smooth-turn angular rate in degrees per second when `turnMode === 'smooth'`. */
export const SMOOTH_TURN_DEG_PER_SEC = 85;

/** Starting Quest VR comfort defaults: 30° snap with hold-repeat, Gentle 3.5 m/s, haptics on. */
export const DEFAULT_COMFORT_PREFS: Readonly<QuestComfortPrefs> = {
  turnMode: 'snap30',
  speed: 'gentle',
  haptics: true,
};

const TURN_MODES: readonly TurnMode[] = ['snap30', 'snap45', 'smooth'];

export function sanitizeComfortPrefs(raw: unknown): QuestComfortPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_COMFORT_PREFS };
  const r = raw as Record<string, unknown>;
  const turnMode: TurnMode =
    r.turnMode === 'snap30' || r.turnMode === 'snap45' || r.turnMode === 'smooth'
      ? r.turnMode
      : DEFAULT_COMFORT_PREFS.turnMode;
  const speed: SpeedPref =
    r.speed === 'gentle' || r.speed === 'cruise'
      ? r.speed
      : DEFAULT_COMFORT_PREFS.speed;
  const haptics = typeof r.haptics === 'boolean' ? r.haptics : DEFAULT_COMFORT_PREFS.haptics;
  return { turnMode, speed, haptics };
}

export function loadComfortPrefs(base: StorageLike | null = pageStorage()): QuestComfortPrefs {
  const store = prefixedStorage(base ?? memoryStorage());
  try {
    const raw = store.getItem(COMFORT_PREFS_SUBKEY);
    if (!raw) return { ...DEFAULT_COMFORT_PREFS };
    return sanitizeComfortPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_COMFORT_PREFS };
  }
}

export function saveComfortPrefs(prefs: QuestComfortPrefs, base: StorageLike | null = pageStorage()): void {
  const store = prefixedStorage(base ?? memoryStorage());
  try {
    store.setItem(COMFORT_PREFS_SUBKEY, JSON.stringify(sanitizeComfortPrefs(prefs)));
  } catch {
    /* storage unavailable or full */
  }
}

export function cycleTurnMode(mode: TurnMode): TurnMode {
  const i = TURN_MODES.indexOf(mode);
  return TURN_MODES[(i + 1) % TURN_MODES.length];
}

export function snapDegreesFor(mode: TurnMode): number {
  return mode === 'snap45' ? 45 : 30;
}

export function turnModeLabel(mode: TurnMode): string {
  if (mode === 'snap45') return 'Snap 45°';
  if (mode === 'smooth') return 'Smooth';
  return 'Snap 30°';
}

export function speedPrefLabel(speed: SpeedPref): string {
  return speed === 'cruise' ? 'Cruise (4.5 m/s)' : 'Gentle (3.5 m/s)';
}

/** The flight is offered to everyone (it waits for a press, with the still views one button away); Reduce Motion gets the still views. */
export function defaultFinaleViewMode(reducedMotion: boolean): FinaleViewMode {
  return reducedMotion ? 'lookouts' : 'ride';
}

export function loadFinaleViewMode(
  reducedMotion: boolean,
  base: StorageLike | null = pageStorage(),
): FinaleViewMode {
  if (reducedMotion) return 'lookouts';
  const store = prefixedStorage(base ?? memoryStorage());
  try {
    const raw = store.getItem(FINALE_MODE_SUBKEY);
    if (raw === 'lookouts' || raw === 'ride') return raw;
  } catch {
    /* ignore */
  }
  return defaultFinaleViewMode(reducedMotion);
}

export function saveFinaleViewMode(mode: FinaleViewMode, base: StorageLike | null = pageStorage()): void {
  const store = prefixedStorage(base ?? memoryStorage());
  try {
    store.setItem(FINALE_MODE_SUBKEY, mode);
  } catch {
    /* ignore */
  }
}
