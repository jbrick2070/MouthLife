// Persisted Quest VR comfort, control, display, and sound preferences (Sprint B4).
// Stored under Quest's prefixed storage, never touching web keys.
// Pure module (no DOM, no three.js, no WebXR) so vitest can verify old saves, junk values, and round-trips.

import {
  COACH_LANGUAGES,
  COACH_LANGUAGE_INFO,
  isCoachLanguage,
  type CoachLanguage,
} from '../config/brushCoach';
import type { StorageLike } from '../engine/persistence/SaveSystem';
import { memoryStorage, pageStorage, prefixedStorage } from './save';
import { TUNING } from './tuning';

export type TurnMode = 'snap30' | 'snap45' | 'smooth';
export type SpeedPref = 'gentle' | 'cruise';
export type VignettePref = 'off' | 'normal' | 'strong';
export type GlassPref = 'canopy' | 'porthole';
export type HandPref = 'right' | 'left';
export type FullSpeedPref = 'hold' | 'toggle';
export type TextSizePref = 1 | 1.2 | 1.4;
export type LanguagePref = 'auto' | CoachLanguage;
export type QualityPref = 'standard' | 'high';
export type ReachPref = 'normal' | 'near';
/** The ending as a first-person flight, or as still views joined by blinks. */
export type FinaleViewMode = 'lookouts' | 'ride';

export const SEAT_HEIGHT_MIN_M = -0.25;
export const SEAT_HEIGHT_MAX_M = 0.25;

export interface QuestComfortPrefs {
  turnMode: TurnMode;
  speed: SpeedPref;
  haptics: boolean;
  vignette: VignettePref;
  glass: GlassPref;
  hand: HandPref;
  oneHanded: boolean;
  fullSpeed: FullSpeedPref;
  textSize: TextSizePref;
  highContrast: boolean;
  captions: boolean;
  mono: boolean;
  language: LanguagePref;
  quality: QualityPref;
  reach: ReachPref;
  seatHeightM: number;
}

/** Subkey passed through `prefixedStorage` (stored under the Quest storage prefix). */
export const COMFORT_PREFS_SUBKEY = 'comfort_v1';
export const FINALE_MODE_SUBKEY = 'finale_mode_v2';

/** Smooth-turn angular rate in degrees per second when `turnMode === 'smooth'`. */
export const SMOOTH_TURN_DEG_PER_SEC = 85;

/** Safe Quest VR defaults across comfort, controls, reading, language, graphics, and sound. */
export const DEFAULT_COMFORT_PREFS: Readonly<QuestComfortPrefs> = {
  turnMode: 'snap30',
  speed: 'gentle',
  haptics: true,
  vignette: 'normal',
  glass: 'canopy',
  hand: 'right',
  oneHanded: false,
  fullSpeed: 'hold',
  textSize: 1,
  highContrast: false,
  captions: true,
  mono: false,
  language: 'auto',
  quality: 'standard',
  reach: 'normal',
  seatHeightM: 0,
};

const TURN_MODES: readonly TurnMode[] = ['snap30', 'snap45', 'smooth'];
const VIGNETTE_MODES: readonly VignettePref[] = ['off', 'normal', 'strong'];
const TEXT_SIZES: readonly TextSizePref[] = [1, 1.2, 1.4];
const LANGUAGE_CYCLE: readonly LanguagePref[] = ['auto', ...COACH_LANGUAGES];

export function sanitizeSeatHeightM(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_COMFORT_PREFS.seatHeightM;
  const clamped = Math.max(SEAT_HEIGHT_MIN_M, Math.min(SEAT_HEIGHT_MAX_M, raw));
  return Math.round(clamped * 1000) / 1000 || 0;
}

export function sanitizeComfortPrefs(raw: unknown): QuestComfortPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_COMFORT_PREFS };
  const r = raw as Record<string, unknown>;

  const turnMode: TurnMode =
    r.turnMode === 'snap30' || r.turnMode === 'snap45' || r.turnMode === 'smooth'
      ? r.turnMode
      : DEFAULT_COMFORT_PREFS.turnMode;
  const speed: SpeedPref =
    r.speed === 'gentle' || r.speed === 'cruise' ? r.speed : DEFAULT_COMFORT_PREFS.speed;
  const haptics = typeof r.haptics === 'boolean' ? r.haptics : DEFAULT_COMFORT_PREFS.haptics;
  const vignette: VignettePref =
    r.vignette === 'off' || r.vignette === 'normal' || r.vignette === 'strong'
      ? r.vignette
      : DEFAULT_COMFORT_PREFS.vignette;
  const glass: GlassPref =
    r.glass === 'canopy' || r.glass === 'porthole' ? r.glass : DEFAULT_COMFORT_PREFS.glass;
  const hand: HandPref =
    r.hand === 'right' || r.hand === 'left' ? r.hand : DEFAULT_COMFORT_PREFS.hand;
  const oneHanded =
    typeof r.oneHanded === 'boolean' ? r.oneHanded : DEFAULT_COMFORT_PREFS.oneHanded;
  const fullSpeed: FullSpeedPref =
    r.fullSpeed === 'hold' || r.fullSpeed === 'toggle'
      ? r.fullSpeed
      : DEFAULT_COMFORT_PREFS.fullSpeed;
  const textSize: TextSizePref =
    r.textSize === 1 || r.textSize === 1.2 || r.textSize === 1.4
      ? r.textSize
      : DEFAULT_COMFORT_PREFS.textSize;
  const highContrast =
    typeof r.highContrast === 'boolean' ? r.highContrast : DEFAULT_COMFORT_PREFS.highContrast;
  const captions =
    typeof r.captions === 'boolean' ? r.captions : DEFAULT_COMFORT_PREFS.captions;
  const mono = typeof r.mono === 'boolean' ? r.mono : DEFAULT_COMFORT_PREFS.mono;
  const language: LanguagePref =
    r.language === 'auto' || isCoachLanguage(r.language)
      ? r.language
      : DEFAULT_COMFORT_PREFS.language;
  const quality: QualityPref =
    r.quality === 'standard' || r.quality === 'high' ? r.quality : DEFAULT_COMFORT_PREFS.quality;
  const reach: ReachPref =
    r.reach === 'normal' || r.reach === 'near' ? r.reach : DEFAULT_COMFORT_PREFS.reach;
  const seatHeightM = sanitizeSeatHeightM(r.seatHeightM);

  return {
    turnMode,
    speed,
    haptics,
    vignette,
    glass,
    hand,
    oneHanded,
    fullSpeed,
    textSize,
    highContrast,
    captions,
    mono,
    language,
    quality,
    reach,
    seatHeightM,
  };
}

/** G7: True when the player has explicitly saved comfort prefs under Quest prefixed storage. */
export function hasStoredComfortPrefs(base: StorageLike | null = pageStorage()): boolean {
  if (!base) return false;
  try {
    return prefixedStorage(base).getItem(COMFORT_PREFS_SUBKEY) !== null;
  } catch {
    return false;
  }
}

/** G7: True when the stored comfort prefs explicitly include a `quality` field set by the player. */
export function hasStoredQualityPref(base: StorageLike | null = pageStorage()): boolean {
  if (!base) return false;
  try {
    const raw = prefixedStorage(base).getItem(COMFORT_PREFS_SUBKEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'quality' in parsed);
  } catch {
    return false;
  }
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

export function saveComfortPrefs(
  prefs: QuestComfortPrefs,
  base: StorageLike | null = pageStorage(),
  opts?: { readonly omitQuality?: boolean },
): void {
  const store = prefixedStorage(base ?? memoryStorage());
  try {
    const clean = sanitizeComfortPrefs(prefs);
    if (opts?.omitQuality) {
      const { quality: _q, ...rest } = clean;
      void _q;
      store.setItem(COMFORT_PREFS_SUBKEY, JSON.stringify(rest));
      return;
    }
    store.setItem(COMFORT_PREFS_SUBKEY, JSON.stringify(clean));
  } catch {
    /* storage unavailable or full */
  }
}

export function cycleTurnMode(mode: TurnMode): TurnMode {
  const i = TURN_MODES.indexOf(mode);
  return TURN_MODES[(i + 1) % TURN_MODES.length];
}

export function cycleSpeedPref(speed: SpeedPref): SpeedPref {
  return speed === 'gentle' ? 'cruise' : 'gentle';
}

export function cycleVignettePref(vignette: VignettePref): VignettePref {
  const i = VIGNETTE_MODES.indexOf(vignette);
  return VIGNETTE_MODES[(i + 1) % VIGNETTE_MODES.length];
}

export function cycleGlassPref(glass: GlassPref): GlassPref {
  return glass === 'canopy' ? 'porthole' : 'canopy';
}

export function cycleHandPref(hand: HandPref): HandPref {
  return hand === 'right' ? 'left' : 'right';
}

export function cycleFullSpeedPref(fullSpeed: FullSpeedPref): FullSpeedPref {
  return fullSpeed === 'hold' ? 'toggle' : 'hold';
}

export function cycleTextSizePref(size: TextSizePref): TextSizePref {
  const i = TEXT_SIZES.indexOf(size);
  return TEXT_SIZES[(i + 1) % TEXT_SIZES.length];
}

export function cycleLanguagePref(lang: LanguagePref): LanguagePref {
  const i = LANGUAGE_CYCLE.indexOf(lang);
  return LANGUAGE_CYCLE[(i + 1) % LANGUAGE_CYCLE.length];
}

export function cycleQualityPref(quality: QualityPref): QualityPref {
  return quality === 'standard' ? 'high' : 'standard';
}

export function cycleReachPref(reach: ReachPref): ReachPref {
  return reach === 'normal' ? 'near' : 'normal';
}

export function reachPrefLabel(reach: ReachPref): string {
  return reach === 'near' ? 'Near' : 'Normal';
}

export function cycleSeatHeightM(currentM: number): number {
  const next = Math.round((sanitizeSeatHeightM(currentM) + TUNING.seatHeightStepM.value) * 1000) / 1000;
  return next > SEAT_HEIGHT_MAX_M + 1e-6 ? SEAT_HEIGHT_MIN_M : sanitizeSeatHeightM(next);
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

export function vignettePrefLabel(vignette: VignettePref): string {
  if (vignette === 'off') return 'Off';
  if (vignette === 'strong') return 'Strong';
  return 'Normal';
}

export function glassPrefLabel(glass: GlassPref): string {
  return glass === 'porthole' ? 'Porthole' : 'Canopy';
}

export function handPrefLabel(hand: HandPref): string {
  return hand === 'left' ? 'Left' : 'Right';
}

export function fullSpeedPrefLabel(fullSpeed: FullSpeedPref): string {
  return fullSpeed === 'toggle' ? 'Toggle' : 'Hold';
}

export function textSizePrefLabel(size: TextSizePref): string {
  if (size === 1.4) return 'Large (140%)';
  if (size === 1.2) return 'Medium (120%)';
  return 'Standard (100%)';
}

export function languagePrefLabel(lang: LanguagePref): string {
  if (lang === 'auto') return 'Auto';
  return COACH_LANGUAGE_INFO[lang]?.nativeName ?? lang;
}

export function qualityPrefLabel(quality: QualityPref): string {
  return quality === 'high' ? 'High' : 'Standard';
}

/** Quality row display value noting that framebuffer picture scale applies on the next VR entry. */
export function qualityRowLabel(quality: QualityPref): string {
  return quality === 'high' ? 'High (scale next VR)' : 'Standard (scale next VR)';
}

export function cycleFinaleViewMode(mode: FinaleViewMode): FinaleViewMode {
  return mode === 'lookouts' ? 'ride' : 'lookouts';
}

export function finaleViewModeLabel(mode: FinaleViewMode, reducedMotion = false): string {
  if (reducedMotion) return 'Still views (Reduce Motion)';
  return mode === 'lookouts' ? 'Still views' : 'Flight';
}

export const VOLUME_CYCLE_STEPS = [0, 0.25, 0.5, 0.75, 1] as const;

/** Cycles a 0..1 volume setting to the next clean 25% step (wrapping 100% -> 0%). */
export function cycleVolumeStep(current01: number): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(current01) ? current01 : 0));
  for (let i = 0; i < VOLUME_CYCLE_STEPS.length; i++) {
    if (VOLUME_CYCLE_STEPS[i] > clamped + 0.02) return VOLUME_CYCLE_STEPS[i];
  }
  return VOLUME_CYCLE_STEPS[0];
}

export function volumePctLabel(vol01: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, Number.isFinite(vol01) ? vol01 : 0)) * 100);
  return `${pct}%`;
}

export function seatHeightPrefLabel(seatHeightM: number): string {
  const cm = Math.round(sanitizeSeatHeightM(seatHeightM) * 100);
  if (cm === 0) return '0 cm';
  const signed = cm > 0 ? `+${cm}` : `${cm}`;
  return `${signed} cm`;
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
