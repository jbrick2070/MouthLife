// Pure state & view models for the Quest VR 3-view Victory Score Card (Result / Details / Did you know + More),
// in-VR Settings card, All-Cities selector, release-gated input guard, and smooth city transitions.
// No DOM, no three.js, no WebXR — fully unit-testable in vitest.

import { getWorldDentalLesson } from '../../config/dentalChart';
import { ALL_CITIES, getHistoryNoteById } from '../../config/hostsAndHistory';
import { molarFinishForGrade, type MolarFinish } from '../../config/cityFinale';
import type { MouthLifeSaveV2 } from '../../engine/types';
import { cityThemeForWorld } from '../finale/cityThemes';
import { formatVrNumber } from '../i18n/vrText';
import { DEFAULT_CONTROL_NAMES, type ControlNames } from '../input/controlLabels';
import { QUEST_CAMPAIGN_WORLD_IDS, QUEST_FLIGHT_WORLD_IDS, type QuestMissionReport } from '../run';
import { musicSourceRowValue, type MusicSourceKind } from '../streamMusic';
import { TUNING } from '../tuning';
import {
  cycleFinaleViewMode,
  cycleFullSpeedPref,
  cycleGlassPref,
  cycleHandPref,
  cycleLanguagePref,
  cycleQualityPref,
  cycleReachPref,
  cycleSeatHeightM,
  cycleSpeedPref,
  cycleTextSizePref,
  cycleTurnMode,
  cycleVignettePref,
  cycleVolumeStep,
  finaleViewModeLabel,
  fullSpeedPrefLabel,
  glassPrefLabel,
  handPrefLabel,
  languagePrefLabel,
  qualityRowLabel,
  reachPrefLabel,
  seatHeightPrefLabel,
  speedPrefLabel,
  textSizePrefLabel,
  turnModeLabel,
  vignettePrefLabel,
  volumePctLabel,
  type FinaleViewMode,
  type QuestComfortPrefs,
} from '../comfortPrefs';

export interface CitySummary {
  readonly id: string;
  readonly label: string;
}

export type VictoryViewId = 'result' | 'details' | 'fact';
export const VICTORY_VIEWS: readonly VictoryViewId[] = ['result', 'details', 'fact'];

export function cycleVictoryView(current: VictoryViewId, dir: -1 | 1): VictoryViewId {
  const idx = VICTORY_VIEWS.indexOf(current);
  const base = idx >= 0 ? idx : 0;
  return VICTORY_VIEWS[(base + dir + VICTORY_VIEWS.length) % VICTORY_VIEWS.length];
}

export type VictoryButtonId =
  | 'primary'
  | 'secondary'
  | 'more'
  | 'rescue'
  | 'finale'
  | 'cities'
  | 'view'
  | 'home'
  | 'back';

export type VictoryAction =
  | { kind: 'city'; cityId: string }
  | { kind: 'replay' }
  | { kind: 'openMore' }
  | { kind: 'closeMore' }
  | { kind: 'watchFinale'; ending: boolean }
  | { kind: 'openCities' }
  | { kind: 'toggleView' }
  | { kind: 'goHome' }
  | { kind: 'selectView'; view: VictoryViewId };

export interface VictoryButtonSpec {
  id: VictoryButtonId;
  label: string;
  hint: string;
  primary: boolean;
  action: VictoryAction;
}

export interface ScorePillarSpec {
  readonly id: 'restoration' | 'technique' | 'ecology' | 'partime';
  readonly label: string;
  readonly value: number;
  readonly accent: string;
}

export interface VictoryLessonSpec {
  readonly kind: 'note' | 'pearl';
  readonly badge: string;
  readonly title: string;
  /** A field note's years, drawn before `meta`. */
  readonly yearLabel?: string;
  readonly meta: string;
  readonly body: string;
}

export interface VictoryViewModel {
  title: string;
  subtitle: string;
  nextDestination?: string;
  heroBadge: string;
  hostCityLabel: string | null;
  themeAccent: string;
  themeSecondary: string;
  themeTagline: string;
  won: boolean;
  campaignMastered: boolean;
  gradeLabel: string;
  starCount: number;
  totalScore: number;
  /**
   * The total grouped for the VR language as the model is built. Shown only on the page's victory bar,
   * which builds a fresh model each time it writes (a language change included); the card formats the
   * numbers it draws as it draws them, since its model is kept while the card is open.
   */
  scoreText: string;
  cleanText: string;
  timeText: string;
  ionsText: string;
  pillars: ScorePillarSpec[];
  lesson: VictoryLessonSpec;
  sparkleSummary: string | null;
  newBest: boolean;
  upgradesText: string | null;
  /** I3: longest quiet Flow brushing chain achieved this run (0 when none). */
  longestFlow?: number;
  /** The 3 bottom buttons shown on every view: Main (Next city / Try Pulp Rescue / Try again), Replay, More. */
  buttons: VictoryButtonSpec[];
  /** The short list opened by More: Watch the flight again, All cities, Map Room / Back to Cab, Back. */
  moreButtons?: VictoryButtonSpec[];
}

export type SettingsTabId = 'play' | 'comfort' | 'sound' | 'access';
export type SettingsGroupId = SettingsTabId;

export const SETTINGS_TABS: readonly SettingsTabId[] = ['play', 'comfort', 'sound', 'access'];

export function cycleSettingsTab(current: SettingsTabId, dir: -1 | 1): SettingsTabId {
  const idx = SETTINGS_TABS.indexOf(current);
  const base = idx >= 0 ? idx : 0;
  return SETTINGS_TABS[(base + dir + SETTINGS_TABS.length) % SETTINGS_TABS.length];
}

export type SettingsRowId =
  | 'hand'
  | 'oneHanded'
  | 'fullSpeed'
  | 'speed'
  | 'quality'
  | 'look'
  | 'turn'
  | 'vignette'
  | 'glass'
  | 'ending'
  | 'seatHeight'
  | 'resetSeat'
  | 'musicVolume'
  | 'sfxVolume'
  | 'musicSource'
  | 'mono'
  | 'sound'
  | 'haptics'
  | 'textSize'
  | 'highContrast'
  | 'captions'
  | 'reach'
  | 'language';

export interface SettingsRowSpec {
  id: SettingsRowId;
  group?: SettingsGroupId;
  label: string;
  value: string;
  primary?: boolean;
  readOnly?: boolean;
}

export interface SettingsGroupSpec {
  id: SettingsGroupId;
  title: string;
  rows: SettingsRowSpec[];
}

export interface SettingsBuildContext {
  readonly comfort: QuestComfortPrefs;
  readonly muted: boolean;
  readonly musicVolume?: number;
  readonly sfxVolume?: number;
  readonly musicSource?: MusicSourceKind;
  readonly finaleMode?: FinaleViewMode;
  readonly reducedMotion?: boolean;
  readonly currentCityLabel?: string;
  readonly stageLookLabel?: string;
  /** False by default: rows appear only once their task has wired them. */
  readonly includeUnwired?: boolean;
}

export type SettingsRowCommand = 'none' | 'toggleLook' | 'resetSeat';

export interface SettingsMutationState {
  readonly comfort: QuestComfortPrefs;
  readonly muted: boolean;
  readonly musicVolume?: number;
  readonly sfxVolume?: number;
  readonly musicSource?: MusicSourceKind;
  readonly finaleMode?: FinaleViewMode;
  readonly reducedMotion?: boolean;
}

export interface SettingsMutationResult {
  readonly comfort: QuestComfortPrefs;
  readonly muted: boolean;
  readonly musicVolume: number;
  readonly sfxVolume: number;
  readonly finaleMode: FinaleViewMode;
  readonly command: SettingsRowCommand;
}

export interface CityPickerItem {
  readonly id: string;
  readonly slotLabel: string;
  readonly label: string;
  readonly shortCity: string;
  readonly tagline: string;
  readonly accentCss: string;
  readonly secondaryCss: string;
  readonly finish: MolarFinish | 'rescue';
  readonly statusText: string;
  readonly isCurrent: boolean;
}

/** Delay (seconds) after the final zone seals before the finale/Victory opens so the seal celebration lands first. */
export const VICTORY_SHOW_DELAY_SEC = 1.8;
/** Minimum seconds after the Victory card appears before any button press can confirm (prevents accidental skips). */
export const VICTORY_ARM_SEC = 1.0;
/** Animated score count-up duration (seconds; instant under Reduce Motion). */
export const REPORT_COUNTUP_SEC = 1.6;
/** Smooth fade half-duration (seconds) when transitioning to the next city or replaying in VR. */
export const CITY_TRANSITION_FADE_SEC = 0.35;

export function formatRunTime(elapsedSec: number): string {
  const s = Math.max(0, Math.round(elapsedSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/** Ease-out cubic score reveal multiplier (0..1); returns 1 immediately under Reduce Motion. */
export function reportCountUp(elapsedSec: number, reducedMotion: boolean): number {
  if (reducedMotion || elapsedSec >= REPORT_COUNTUP_SEC) return 1;
  const u = Math.max(0, Math.min(1, elapsedSec / REPORT_COUNTUP_SEC));
  return 1 - Math.pow(1 - u, 3);
}

/**
 * Number of earned stars landed so far (`0..starCount`).
 * Under Reduce Motion every earned star is present immediately; otherwise stars land one by one
 * at `TUNING.victoryStarStepSec` (>= 0.34 s apart, strictly below the 3 Hz flash ceiling).
 */
export function revealedStarCount(
  elapsedSec: number,
  starCount: number,
  reducedMotion: boolean,
): number {
  const total = Math.max(0, Math.min(5, Math.floor(starCount)));
  if (total === 0) return 0;
  if (reducedMotion) return total;
  const firstAt = TUNING.victoryFirstStarSec.value;
  const stepSec = Math.max(0.34, TUNING.victoryStarStepSec.value);
  if (elapsedSec < firstAt - 1e-6) return 0;
  const landed = 1 + Math.floor((elapsedSec - firstAt + 1e-6) / stepSec);
  return Math.max(0, Math.min(total, landed));
}

export function gradeDisplay(
  grade: QuestMissionReport['breakdown']['grade'],
  won: boolean,
  mode: QuestMissionReport['mode'],
): { label: string; stars: number } {
  if (mode === 'PULP_RESCUE' && !won) {
    return { label: 'Stabilized', stars: 3 };
  }
  switch (grade) {
    case 'FLUORAPATITE_GOLD':
      return { label: 'Fluoride Gold', stars: 5 };
    case 'S':
      return { label: 'Grade S', stars: 5 };
    case 'A':
      return { label: 'Grade A', stars: 4 };
    case 'B':
      return { label: 'Grade B', stars: 3 };
    default:
      return { label: 'Grade C', stars: 2 };
  }
}

/**
 * Builds the 3-view Quest VR Victory view model (Sprint C2: Result, Details, Did you know,
 * consistent [Main, Replay, More] button bar, and More short list) from a `QuestMissionReport`.
 */
export function buildVictoryViewModel(
  report: QuestMissionReport,
  currentCity: CitySummary,
  availableCities: readonly CitySummary[],
  inCab: boolean,
  allowViewToggle: boolean,
  finishes?: readonly MolarFinish[],
  canWatchFinale = false,
  controls: ControlNames = DEFAULT_CONTROL_NAMES,
  homeAvailable = false,
  longestFlow = 0,
): VictoryViewModel {
  const { breakdown, mode, won } = report;
  const g = gradeDisplay(breakdown.grade, won, mode);
  const totalIons = mode === 'PULP_RESCUE' ? report.bonusRescueIons : breakdown.ionsEarned;
  const nextCity = report.nextWorldId ? availableCities.find((c) => c.id === report.nextWorldId) ?? null : null;
  const pulpCity = availableCities.find((c) => c.id === 'pulp_rescue') ?? null;

  const host = ALL_CITIES.find((h) => h.worldId === report.worldId) ?? null;
  const rawHostLabel = host ? `${host.city}, ${host.country}` : null;
  const theme = cityThemeForWorld(report.worldId);
  const hostCityLabel = rawHostLabel && rawHostLabel.length > 36 ? theme.shortCity : rawHostLabel;

  let title: string;
  let subtitle: string;
  let heroBadge: string;
  if (report.acidRush) {
    title = 'Acid Rush';
    subtitle = currentCity.label;
    heroBadge = report.rushSaveFailed ? 'Progress will not be saved.' : g.label;
  } else if (mode === 'PULP_RESCUE') {
    if (won) {
      title = 'Pulp Rescued!';
      subtitle = 'Tooth saved — enamel restored and pulp protected!';
      heroBadge = '✓ PULP PROTECTED';
    } else {
      title = 'Pulp Stabilized!';
      subtitle = 'Calcium hydroxide shielded the tooth at 50%.';
      heroBadge = 'SAFE PATCH APPLIED';
    }
  } else if (report.campaignMastered) {
    title = 'All 5 Cities Cleared!';
    subtitle = nextCity ? 'For the bold adventurer' : `${currentCity.label} is clean — Smooth Bask is back everywhere!`;
    heroBadge = '✓ ALL 5 ARCHES RESTORED';
  } else {
    title = `${currentCity.label} Clear!`;
    subtitle = 'All zones sealed — Smooth Bask is back!';
    heroBadge = '✓ ARCH RESTORED';
  }

  const pillars: ScorePillarSpec[] = [
    { id: 'restoration', label: 'Surface Restoration', value: Math.round(breakdown.restorationPts), accent: '#5eead4' },
    { id: 'technique', label: 'Gentle Brushing & Combos', value: Math.round(breakdown.techniquePts), accent: '#38bdf8' },
    {
      id: 'ecology',
      label: `Helper Germs (${breakdown.sitesRestored}/${breakdown.sitesTotal})`,
      value: Math.round(breakdown.ecologyPts),
      accent: '#34d399',
    },
    {
      id: 'partime',
      label: `Par Time (${formatRunTime(breakdown.elapsedSec)})`,
      value: Math.round(breakdown.parTimePts),
      accent: '#fbbf24',
    },
  ];

  const dentalLesson = getWorldDentalLesson(report.worldId, mode);
  // Show each bonus field note again on later visits.
  const revisit = host && !QUEST_CAMPAIGN_WORLD_IDS.includes(report.worldId) && won && !report.acidRush;
  const noteId = report.unlockedHistoryNoteId ?? (revisit ? host.historyNoteId : null);
  const note = noteId ? getHistoryNoteById(noteId) : undefined;
  const lesson: VictoryLessonSpec = note
    ? {
        kind: 'note',
        badge: report.unlockedHistoryNoteId ? 'FIELD NOTE UNLOCKED' : 'DENTAL PEARL',
        title: note.title,
        yearLabel: note.yearLabel,
        meta: dentalLesson.focusTeethBadge,
        body: revisit ? note.summary : note.enamelLesson,
      }
    : {
        kind: 'pearl',
        badge: 'DENTAL PEARL',
        title: dentalLesson.headline,
        meta: dentalLesson.focusTeethBadge,
        body: dentalLesson.lesson,
      };

  let sparkleSummary: string | null = null;
  if (finishes && finishes.length > 0) {
    const earned = finishes.filter((f) => f !== 'empty').length;
    const pristine = finishes.filter((f) => f === 'pristine').length;
    if (earned > 0) {
      sparkleSummary =
        pristine > 0
          ? `Starlight Sparkle: ${earned}/5 Cusps • ${pristine} Pristine`
          : `Starlight Sparkle: ${earned}/5 Cusps Shining`;
    }
  }

  let primaryButton: VictoryButtonSpec;
  if (nextCity) {
    primaryButton = {
      id: 'primary',
      label: report.campaignMastered ? 'Keep exploring' : 'Next city',
      hint: controls.confirm,
      primary: true,
      action: { kind: 'city', cityId: nextCity.id },
    };
  } else if (report.campaignMastered && pulpCity && pulpCity.id !== currentCity.id) {
    primaryButton = {
      id: 'primary',
      label: 'Try Pulp Rescue',
      hint: controls.confirm,
      primary: true,
      action: { kind: 'city', cityId: pulpCity.id },
    };
  } else if (mode === 'PULP_RESCUE' && !won) {
    primaryButton = {
      id: 'primary',
      label: 'Try again',
      hint: controls.confirm,
      primary: true,
      action: { kind: 'replay' },
    };
  } else if (availableCities.length > 1) {
    primaryButton = {
      id: 'primary',
      label: 'All cities',
      hint: controls.confirm,
      primary: true,
      action: { kind: 'openCities' },
    };
  } else {
    primaryButton = {
      id: 'primary',
      label: 'Play Again',
      hint: controls.confirm,
      primary: true,
      action: { kind: 'replay' },
    };
  }

  const buttons: VictoryButtonSpec[] = [
    primaryButton,
    {
      id: 'secondary',
      label: 'Replay',
      hint: controls.confirm,
      primary: false,
      action: { kind: 'replay' },
    },
    {
      id: 'more',
      label: 'More',
      hint: controls.confirm,
      primary: false,
      action: { kind: 'openMore' },
    },
  ];

  const moreButtons: VictoryButtonSpec[] = [];
  const isCityWin = mode === 'ARCADE' && won && QUEST_FLIGHT_WORLD_IDS.includes(report.worldId);
  if (canWatchFinale && isCityWin && !report.acidRush) {
    moreButtons.push({
      id: 'finale',
      label: 'Watch the flight again',
      hint: controls.views,
      primary: false,
      action: { kind: 'watchFinale', ending: report.campaignMastered },
    });
  }
  if (availableCities.length > 1) {
    moreButtons.push({
      id: 'cities',
      label: 'All cities',
      hint: controls.confirm,
      primary: false,
      action: { kind: 'openCities' },
    });
  }
  if (report.campaignMastered && nextCity && pulpCity) {
    moreButtons.push({
      id: 'rescue',
      label: 'Try Pulp Rescue',
      hint: controls.confirm,
      primary: false,
      action: { kind: 'city', cityId: pulpCity.id },
    });
  }
  if (allowViewToggle) {
    moreButtons.push({
      id: 'view',
      label: inCab ? 'Map Room' : 'Back to Cab',
      hint: controls.map,
      primary: false,
      action: { kind: 'toggleView' },
    });
  }
  if (homeAvailable) {
    moreButtons.push({
      id: 'home',
      label: 'Home',
      hint: controls.confirm,
      primary: false,
      action: { kind: 'goHome' },
    });
  }
  moreButtons.push({
    id: 'back',
    label: 'Back',
    hint: controls.back,
    primary: false,
    action: { kind: 'closeMore' },
  });

  const upgradesText =
    report.unlockedUpgradeNames.length > 0
      ? `New Lab Upgrade: ${report.unlockedUpgradeNames.slice(0, 3).join(', ')}`
      : null;

  return {
    title,
    subtitle,
    nextDestination: report.campaignMastered && nextCity ? cityThemeForWorld(nextCity.id).shortCity : undefined,
    heroBadge,
    hostCityLabel,
    themeAccent: theme.accentCss,
    themeSecondary: theme.accentSecondaryCss,
    themeTagline: theme.tagline,
    won,
    campaignMastered: report.campaignMastered,
    gradeLabel: g.label,
    starCount: report.acidRush ? 0 : g.stars,
    totalScore: Math.round(breakdown.totalScore),
    scoreText: formatVrNumber(Math.round(breakdown.totalScore)),
    cleanText: `${Math.round(breakdown.cleanlinessPct)}%`,
    timeText: formatRunTime(breakdown.elapsedSec),
    ionsText: report.acidRush ? '—' : `+${totalIons} F⁻`,
    pillars,
    lesson,
    sparkleSummary,
    newBest: report.newBest,
    upgradesText,
    longestFlow: Math.max(0, Math.floor(longestFlow)),
    buttons,
    moreButtons,
  };
}

interface SettingsRowDefinition {
  readonly id: SettingsRowId;
  readonly label: string;
  readonly wired: boolean;
  readonly primary?: boolean;
  readonly readOnly?: boolean;
  readonly visible?: (ctx: SettingsBuildContext) => boolean;
  readonly value: (ctx: SettingsBuildContext) => string;
  readonly apply: (state: SettingsMutationState) => SettingsMutationResult;
}

interface SettingsGroupDefinition {
  readonly id: SettingsGroupId;
  readonly title: string;
  readonly rows: readonly SettingsRowDefinition[];
}

function normalizeMutationBase(s: SettingsMutationState): Omit<SettingsMutationResult, 'command'> {
  return {
    comfort: s.comfort,
    muted: s.muted,
    musicVolume: s.musicVolume ?? 0.35,
    sfxVolume: s.sfxVolume ?? 0.64,
    finaleMode: s.finaleMode ?? 'ride',
  };
}

export const SETTINGS_GROUP_DEFINITIONS: readonly SettingsGroupDefinition[] = [
  {
    id: 'play',
    title: 'Play',
    rows: [
      {
        id: 'hand',
        label: 'Hand',
        wired: true,
        value: (ctx) => handPrefLabel(ctx.comfort.hand),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, hand: cycleHandPref(s.comfort.hand) },
          command: 'none',
        }),
      },
      {
        id: 'oneHanded',
        label: 'One-handed',
        wired: true,
        value: (ctx) => (ctx.comfort.oneHanded ? 'On' : 'Off'),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, oneHanded: !s.comfort.oneHanded },
          command: 'none',
        }),
      },
      {
        id: 'fullSpeed',
        label: 'Full speed',
        wired: true,
        value: (ctx) => fullSpeedPrefLabel(ctx.comfort.fullSpeed),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, fullSpeed: cycleFullSpeedPref(s.comfort.fullSpeed) },
          command: 'none',
        }),
      },
      {
        id: 'speed',
        label: 'Drive speed',
        wired: true,
        value: (ctx) => speedPrefLabel(ctx.comfort.speed),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, speed: cycleSpeedPref(s.comfort.speed) },
          command: 'none',
        }),
      },
      {
        id: 'quality',
        label: 'Quality',
        wired: true,
        value: (ctx) => qualityRowLabel(ctx.comfort.quality),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, quality: cycleQualityPref(s.comfort.quality) },
          command: 'none',
        }),
      },
      {
        id: 'look',
        label: 'City look',
        wired: true,
        visible: (ctx) => Boolean(ctx.stageLookLabel),
        value: (ctx) => ctx.stageLookLabel ?? '',
        apply: (s) => ({
          ...normalizeMutationBase(s),
          command: 'toggleLook',
        }),
      },
    ],
  },
  {
    id: 'comfort',
    title: 'Comfort',
    rows: [
      {
        id: 'turn',
        label: 'Turning',
        wired: true,
        value: (ctx) => turnModeLabel(ctx.comfort.turnMode),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, turnMode: cycleTurnMode(s.comfort.turnMode) },
          command: 'none',
        }),
      },
      {
        id: 'vignette',
        label: 'Comfort edge',
        wired: true,
        value: (ctx) => vignettePrefLabel(ctx.comfort.vignette),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, vignette: cycleVignettePref(s.comfort.vignette) },
          command: 'none',
        }),
      },
      {
        id: 'glass',
        label: 'Glass',
        wired: true,
        value: (ctx) => glassPrefLabel(ctx.comfort.glass),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, glass: cycleGlassPref(s.comfort.glass) },
          command: 'none',
        }),
      },
      {
        id: 'ending',
        label: 'Ending',
        wired: true,
        value: (ctx) => finaleViewModeLabel(ctx.finaleMode ?? 'ride', Boolean(ctx.reducedMotion)),
        apply: (s) => {
          const base = normalizeMutationBase(s);
          if (s.reducedMotion) {
            return { ...base, command: 'none' };
          }
          return {
            ...base,
            finaleMode: cycleFinaleViewMode(base.finaleMode),
            command: 'none',
          };
        },
      },
      {
        id: 'seatHeight',
        label: 'Seat height',
        wired: true,
        value: (ctx) => seatHeightPrefLabel(ctx.comfort.seatHeightM),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, seatHeightM: cycleSeatHeightM(s.comfort.seatHeightM) },
          command: 'none',
        }),
      },
      {
        id: 'resetSeat',
        label: 'Reset my seat',
        wired: true,
        value: () => 'Calibrate',
        apply: (s) => ({
          ...normalizeMutationBase(s),
          command: 'resetSeat',
        }),
      },
    ],
  },
  {
    id: 'sound',
    title: 'Sound',
    rows: [
      {
        id: 'musicVolume',
        label: 'Music volume',
        wired: true,
        value: (ctx) => volumePctLabel(ctx.musicVolume ?? 0.35),
        apply: (s) => {
          const base = normalizeMutationBase(s);
          return {
            ...base,
            musicVolume: cycleVolumeStep(base.musicVolume),
            command: 'none',
          };
        },
      },
      {
        id: 'sfxVolume',
        label: 'Effects volume',
        wired: true,
        value: (ctx) => volumePctLabel(ctx.sfxVolume ?? 0.64),
        apply: (s) => {
          const base = normalizeMutationBase(s);
          return {
            ...base,
            sfxVolume: cycleVolumeStep(base.sfxVolume),
            command: 'none',
          };
        },
      },
      {
        id: 'mono',
        label: 'Mono',
        wired: true,
        value: (ctx) => (ctx.comfort.mono ? 'On' : 'Off'),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, mono: !s.comfort.mono },
          command: 'none',
        }),
      },
      {
        id: 'sound',
        label: 'Mute',
        wired: true,
        value: (ctx) => (ctx.muted ? 'Muted' : 'Sound on'),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          muted: !s.muted,
          command: 'none',
        }),
      },
      {
        id: 'haptics',
        label: 'Vibration',
        wired: true,
        value: (ctx) => (ctx.comfort.haptics ? 'On' : 'Off'),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, haptics: !s.comfort.haptics },
          command: 'none',
        }),
      },
      {
        id: 'musicSource',
        label: 'Music',
        wired: true,
        readOnly: true,
        value: (ctx) => musicSourceRowValue(ctx.musicSource ?? 'offline'),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          command: 'none',
        }),
      },
    ],
  },
  {
    id: 'access',
    title: 'Access',
    rows: [
      {
        id: 'textSize',
        label: 'Text size',
        wired: true,
        value: (ctx) => textSizePrefLabel(ctx.comfort.textSize),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, textSize: cycleTextSizePref(s.comfort.textSize) },
          command: 'none',
        }),
      },
      {
        id: 'highContrast',
        label: 'High contrast',
        wired: true,
        value: (ctx) => (ctx.comfort.highContrast ? 'On' : 'Off'),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, highContrast: !s.comfort.highContrast },
          command: 'none',
        }),
      },
      {
        id: 'captions',
        label: 'Captions',
        wired: true,
        value: (ctx) => (ctx.comfort.captions ? 'On' : 'Off'),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, captions: !s.comfort.captions },
          command: 'none',
        }),
      },
      {
        id: 'reach',
        label: 'Reach',
        wired: true,
        value: (ctx) => reachPrefLabel(ctx.comfort.reach),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, reach: cycleReachPref(s.comfort.reach) },
          command: 'none',
        }),
      },
      {
        id: 'language',
        label: 'Language',
        wired: true,
        value: (ctx) => languagePrefLabel(ctx.comfort.language),
        apply: (s) => ({
          ...normalizeMutationBase(s),
          comfort: { ...s.comfort, language: cycleLanguagePref(s.comfort.language) },
          command: 'none',
        }),
      },
    ],
  },
];

const SETTINGS_ROW_BY_ID: ReadonlyMap<SettingsRowId, SettingsRowDefinition> = new Map(
  SETTINGS_GROUP_DEFINITIONS.flatMap((g) => g.rows.map((r) => [r.id, r] as const)),
);

export function isSettingsRowWired(id: SettingsRowId): boolean {
  return SETTINGS_ROW_BY_ID.get(id)?.wired === true;
}

export function applySettingsRow(
  id: SettingsRowId,
  state: SettingsMutationState,
): SettingsMutationResult {
  const def = SETTINGS_ROW_BY_ID.get(id);
  if (!def) return { ...normalizeMutationBase(state), command: 'none' };
  return def.apply(state);
}

export function buildSettingsGroups(ctx: SettingsBuildContext): SettingsGroupSpec[] {
  const groups: SettingsGroupSpec[] = [];
  for (const groupDef of SETTINGS_GROUP_DEFINITIONS) {
    const rows: SettingsRowSpec[] = [];
    for (const rowDef of groupDef.rows) {
      if (!ctx.includeUnwired && !rowDef.wired) continue;
      if (rowDef.visible && !rowDef.visible(ctx)) continue;
      const spec: SettingsRowSpec = {
        id: rowDef.id,
        group: groupDef.id,
        label: rowDef.label,
        value: rowDef.value(ctx),
      };
      if (rowDef.primary) spec.primary = true;
      if (rowDef.readOnly) spec.readOnly = true;
      rows.push(spec);
    }
    if (rows.length > 0) {
      groups.push({ id: groupDef.id, title: groupDef.title, rows });
    }
  }
  return groups;
}

export function buildSettingsTabRows(tab: SettingsTabId, ctx: SettingsBuildContext): SettingsRowSpec[] {
  const group = buildSettingsGroups(ctx).find((g) => g.id === tab);
  return group ? group.rows : [];
}

export function buildSettingsRows(
  comfort: QuestComfortPrefs,
  muted: boolean,
  currentCityLabel = 'All Cities',
  stageLookLabel?: string,
  extra?: Partial<Pick<SettingsBuildContext, 'musicVolume' | 'sfxVolume' | 'finaleMode' | 'reducedMotion'>>,
): SettingsRowSpec[] {
  return buildSettingsGroups({
    comfort,
    muted,
    currentCityLabel,
    stageLookLabel,
    ...extra,
  }).flatMap((g) => g.rows);
}

export function buildCityPickerItems(
  availableCities: readonly CitySummary[],
  save: MouthLifeSaveV2,
  currentCityId: string | null,
): CityPickerItem[] {
  return availableCities.map((c) => {
    const theme = cityThemeForWorld(c.id);
    const campaignIdx = QUEST_CAMPAIGN_WORLD_IDS.indexOf(c.id);
    const rec = save.worlds[c.id];
    let finish: MolarFinish | 'rescue';
    let statusText: string;
    let slotLabel: string;
    if (QUEST_FLIGHT_WORLD_IDS.includes(c.id)) {
      slotLabel = campaignIdx >= 0
        ? `CITY ${campaignIdx + 1} • ${theme.shortCity.toUpperCase()}`
        : `BONUS • ${theme.shortCity.toUpperCase()}`;
      finish = molarFinishForGrade(rec?.bestGrade, Boolean(rec?.completed));
      if (finish === 'pristine') statusText = 'Pristine';
      else if (finish === 'polished') statusText = 'Polished';
      else if (finish === 'clean') statusText = '✓ Clean';
      else statusText = 'Ready';
    } else {
      slotLabel = `BONUS • ${theme.shortCity.toUpperCase()}`;
      finish = 'rescue';
      statusText = rec?.completed ? '✓ Rescued' : 'Rescue Mode';
    }
    return {
      id: c.id,
      slotLabel,
      label: c.label,
      shortCity: theme.shortCity,
      tagline: theme.tagline,
      accentCss: theme.accentCss,
      secondaryCss: theme.accentSecondaryCss,
      finish,
      statusText,
      isCurrent: c.id === currentCityId,
    };
  });
}

export interface OverlayButtonLevels {
  a: boolean;
  b: boolean;
  x?: boolean;
  y: boolean;
  trigger: boolean;
  stickY: number;
  stickX?: number;
}

export interface OverlayButtonPresses {
  a: boolean;
  b: boolean;
  x: boolean;
  y: boolean;
  trigger: boolean;
  navDir: -1 | 0 | 1;
  horizDir: -1 | 0 | 1;
}

/**
 * Release-gated input guard for interactive Quest overlay cards:
 * - Suppresses all confirmations for `armDurationSec` after opening (1.0 s for Victory).
 * - Requires each button and stick axis to have been observed RELEASED since opening before a fresh press counts.
 */
export class OverlayInputGuard {
  private elapsedSec = 0;
  private armDurationSec = 0;
  private released = { a: false, b: false, x: false, y: false, trigger: false };
  private prev = { a: true, b: true, x: true, y: true, trigger: true };
  private navArmed = false;
  private horizArmed = false;

  open(armDurationSec: number): void {
    this.elapsedSec = 0;
    this.armDurationSec = Math.max(0, armDurationSec);
    this.suspend();
  }

  /** Keeps arming progress while marking every button and stick direction held & unreleased during system overlays. */
  suspend(): void {
    this.released = { a: false, b: false, x: false, y: false, trigger: false };
    this.prev = { a: true, b: true, x: true, y: true, trigger: true };
    this.navArmed = false;
    this.horizArmed = false;
  }

  get isArmed(): boolean {
    return this.elapsedSec >= this.armDurationSec - 1e-6;
  }

  /** 0..1 arming progress for visual feedback on the Victory buttons. */
  get armProgress(): number {
    if (this.armDurationSec <= 1e-6) return 1;
    return Math.max(0, Math.min(1, this.elapsedSec / this.armDurationSec));
  }

  update(dt: number, levels: OverlayButtonLevels): OverlayButtonPresses {
    this.elapsedSec += Math.max(0, dt);
    const xDown = Boolean(levels.x);
    const sx = levels.stickX ?? 0;

    if (!levels.a) this.released.a = true;
    if (!levels.b) this.released.b = true;
    if (!xDown) this.released.x = true;
    if (!levels.y) this.released.y = true;
    if (!levels.trigger) this.released.trigger = true;
    if (Math.abs(levels.stickY) < 0.25) this.navArmed = true;
    if (Math.abs(sx) < 0.25) this.horizArmed = true;

    const armed = this.isArmed;
    const out: OverlayButtonPresses = {
      a: armed && this.released.a && levels.a && !this.prev.a,
      b: armed && this.released.b && levels.b && !this.prev.b,
      x: armed && this.released.x && xDown && !this.prev.x,
      y: armed && this.released.y && levels.y && !this.prev.y,
      trigger: armed && this.released.trigger && levels.trigger && !this.prev.trigger,
      navDir: 0,
      horizDir: 0,
    };

    if (armed && this.navArmed && Math.abs(levels.stickY) >= 0.6) {
      out.navDir = levels.stickY > 0 ? 1 : -1;
      this.navArmed = false;
    }
    if (armed && this.horizArmed && Math.abs(sx) >= 0.6) {
      out.horizDir = sx > 0 ? 1 : -1;
      this.horizArmed = false;
    }

    this.prev.a = levels.a;
    this.prev.b = levels.b;
    this.prev.x = xDown;
    this.prev.y = levels.y;
    this.prev.trigger = levels.trigger;
    return out;
  }
}

export type TransitionPhase = 'idle' | 'closing' | 'closed' | 'opening';

export class CityTransition {
  phase: TransitionPhase = 'idle';
  level = 0;
  private pendingCityId: string | null = null;
  private closedShown = false;

  get isActive(): boolean {
    return this.phase !== 'idle';
  }

  start(cityId: string): boolean {
    if (this.phase !== 'idle') return false;
    this.pendingCityId = cityId;
    this.phase = 'closing';
    this.level = 0;
    this.closedShown = false;
    return true;
  }

  reset(): void {
    this.phase = 'idle';
    this.level = 0;
    this.pendingCityId = null;
    this.closedShown = false;
  }

  frame(dt: number): string | null {
    const step = Math.max(0, dt) / CITY_TRANSITION_FADE_SEC;
    if (this.phase === 'closing') {
      this.level = Math.min(1, this.level + step);
      if (this.level >= 1) {
        this.phase = 'closed';
        this.closedShown = false;
      }
      return null;
    }
    if (this.phase === 'closed') {
      if (!this.closedShown) {
        this.closedShown = true;
        return null;
      }
      const target = this.pendingCityId;
      this.pendingCityId = null;
      this.phase = 'opening';
      return target;
    }
    if (this.phase === 'opening') {
      this.level = Math.max(0, this.level - step);
      if (this.level <= 0) {
        this.phase = 'idle';
      }
      return null;
    }
    return null;
  }
}
