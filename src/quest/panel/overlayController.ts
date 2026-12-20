// Card state and per-frame input controller for the Quest VR overlay card
// (Pause card with one-step Restart confirmation, 3-view Victory Score Card + More list,
// in-VR Settings, and All-Cities picker).
// Pure state + injected dependencies: no three.js, no DOM, no WebXR globals.

import type { MolarFinish } from '../../config/cityFinale';
import type { MouthLifeSaveV2 } from '../../engine/types';
import type { AimRay } from '../cockpit/reticle';
import type { FinaleViewMode, QuestComfortPrefs, TextSizePref } from '../comfortPrefs';
import { controlNames, type ControlNames } from '../input/controlLabels';
import { supportsMuseumArch } from '../stage/museumArch';
import { stageLookLabel, type StageLook } from '../stageLook';
import type { MusicSourceKind } from '../streamMusic';
import { buildPauseButtons, type PauseActionId, type PauseButtonSpec } from './cards/pauseCard';
import type { OverlayHit, ShowPauseCardOptions, ShowVictoryCardOptions } from './OverlayCard';
import {
  applySettingsRow,
  buildCityPickerItems,
  buildSettingsTabRows,
  cycleSettingsTab,
  cycleVictoryView,
  OverlayInputGuard,
  reportCountUp,
  revealedStarCount,
  SETTINGS_TABS,
  VICTORY_ARM_SEC,
  VICTORY_VIEWS,
  type CityPickerItem,
  type CitySummary,
  type OverlayButtonLevels,
  type OverlayButtonPresses,
  type SettingsRowSpec,
  type SettingsTabId,
  type VictoryAction,
  type VictoryButtonSpec,
  type VictoryViewId,
  type VictoryViewModel,
} from './victoryModel';

export type OverlayMode = 'none' | 'pause' | 'victory' | 'settings' | 'cities';

export interface OverlayCardPort {
  hide(): void;
  hitTest(ray: AimRay | null): OverlayHit | null;
  showPause?(opts: ShowPauseCardOptions): void;
  showVictory(
    vm: VictoryViewModel,
    armProgress: number,
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
    reveal01?: number,
    hasTrophyBeside?: boolean,
    opts?: ShowVictoryCardOptions,
  ): void;
  showSettings(
    rows: readonly SettingsRowSpec[],
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
    textSize?: TextSizePref,
    highContrast?: boolean,
    tab?: SettingsTabId,
    controlNames?: ControlNames,
  ): void;
  showCities(
    items: readonly CityPickerItem[],
    sparkleSummary: string,
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
    textSize?: TextSizePref,
    highContrast?: boolean,
    controlNames?: ControlNames,
  ): void;
}

export interface OverlayCityInfo {
  readonly id: string;
  readonly title?: string;
  readonly museumMode: boolean;
}

export interface OverlayControllerDeps {
  readonly card: OverlayCardPort;
  getPlayableCities(): readonly CitySummary[];
  getFallbackCityId(): string;
  getCurrentCity(): OverlayCityInfo | null;
  getComfortPrefs(): QuestComfortPrefs;
  applyComfortPrefs(next: QuestComfortPrefs): void;
  getStageLook(): StageLook;
  toggleAndSaveStageLook(currentCityId: string): void;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  getMusicVolume?(): number;
  setMusicVolume?(volume01: number): void;
  getSfxVolume?(): number;
  setSfxVolume?(volume01: number): void;
  getMusicSource?(): MusicSourceKind;
  getFinaleViewMode?(): FinaleViewMode;
  setFinaleViewMode?(mode: FinaleViewMode): void;
  isReducedMotion?(): boolean;
  resetSeat?(): void;
  getSave(): MouthLifeSaveV2;
  getMolarFinishes(save: MouthLifeSaveV2): readonly MolarFinish[];
  rebuildVictoryModel(): VictoryViewModel | null;
  isInSanctuary(): boolean;
  attachOverlayToActiveView(): void;
  startCityTransition(cityId: string, replay?: boolean): boolean;
  beginReplayFinale(ending: boolean): boolean;
  exitFinaleKeepVictory(): boolean;
  pressViewToggle(): void;
  holdInputNeutral(): void;
  pulseUiTap(): void;
  /** True once HomeWorld is available (Sprint H2); adds the Home button to Pause. */
  canGoHome?(): boolean;
  /** Transitions to HomeWorld (Sprint H2); returns true when transition starts asynchronously. */
  goHome?(): boolean;
  /** H2: called when Settings or Results/Cities opened from Home closes back to Home. */
  returnToHome?(): void;
  /** True when the first-city VR coach is active (H4); adds "Skip tips" to Pause. */
  canSkipTips?(): boolean;
  /** Skips and persists completion of the first-city VR coach (H4). */
  onSkipTips?(): void;
  /** True when one-handed mode is off and only one controller is connected (D1). */
  shouldOfferOneHanded?(): boolean;
  /** Resolves active button/stick labels for card footers and Back buttons (D1). */
  getControlNames?(): ControlNames;
  /** Fired whenever the Pause card opens (dismisses the first-run pause hint). */
  onPauseOpened?(): void;
  /** Fired once for each earned star as it lands on the Victory card (never under Reduce Motion). */
  onVictoryStarLand?(starNumber: number, totalStars: number): void;
  onStateChange(): void;
}

export interface OverlayStepInput {
  dt: number;
  presenting: boolean;
  /** True while an active XR session is blurred or hidden behind a headset system overlay (A4). */
  away: boolean;
  reducedMotion: boolean;
  ray: AimRay | null;
  levels: OverlayButtonLevels;
}

const NO_OVERLAY_PRESSES: OverlayButtonPresses = {
  a: false,
  b: false,
  x: false,
  y: false,
  trigger: false,
  navDir: 0,
  horizDir: 0,
};

export class OverlayController {
  mode: OverlayMode = 'none';
  citiesReturnMode: 'pause' | 'settings' | 'victory' | 'home' = 'pause';
  settingsReturnMode: 'none' | 'pause' | 'home' = 'none';
  settingsTab: SettingsTabId = 'play';
  pauseConfirmRestart = false;
  selected = 0;
  pointed = -1;
  victoryView: VictoryViewId = 'result';
  victoryMoreOpen = false;
  victoryLitStars = 0;
  victoryRevealSec = 0;
  victoryVm: VictoryViewModel | null = null;
  readonly guard = new OverlayInputGuard();

  private readonly deps: OverlayControllerDeps;
  private readonly pointerScratch = { u: 0, v: 0 };
  private readonly victoryOptsScratch: {
    view: VictoryViewId;
    moreOpen: boolean;
    litStars: number;
    textSize: TextSizePref;
    highContrast: boolean;
    controlNames: ControlNames | undefined;
  } = {
    view: 'result',
    moreOpen: false,
    litStars: 0,
    textSize: 1,
    highContrast: false,
    controlNames: undefined,
  };
  private cachedSettingsRows: SettingsRowSpec[] | null = null;
  private cachedSettingsKey = '';
  private cachedPauseButtons: PauseButtonSpec[] | null = null;
  private cachedPauseKey = '';
  private readonly pauseOptsScratch: {
    cityId: string;
    cityTitle: string;
    buttons: readonly PauseButtonSpec[];
    confirmRestart: boolean;
    selectedIndex: number;
    pointer: { u: number; v: number } | null;
    textSize: TextSizePref;
    highContrast: boolean;
    controlNames: ControlNames | undefined;
  } = {
    cityId: 'world_1',
    cityTitle: '',
    buttons: [],
    confirmRestart: false,
    selectedIndex: 0,
    pointer: null,
    textSize: 1,
    highContrast: false,
    controlNames: undefined,
  };
  private cachedCityItems: CityPickerItem[] | null = null;
  private cachedCitiesSummary = '';
  private cachedCitiesCityId: string | null = null;
  private cachedCitiesSaveRef: MouthLifeSaveV2 | null = null;
  private victoryStarsSeeded = false;
  private readonly controlNamesCtxScratch: { hand: 'left' | 'right'; oneHanded: boolean } = {
    hand: 'right',
    oneHanded: false,
  };

  constructor(deps: OverlayControllerDeps) {
    this.deps = deps;
  }

  get isOpen(): boolean {
    return this.mode !== 'none';
  }

  get isSettingsPaused(): boolean {
    return (
      this.mode === 'pause' ||
      this.mode === 'settings' ||
      (this.mode === 'cities' && this.citiesReturnMode !== 'victory')
    );
  }

  get isGameplayPaused(): boolean {
    return this.isSettingsPaused;
  }

  get isArmed(): boolean {
    return this.guard.isArmed;
  }

  get armProgress(): number {
    return this.guard.armProgress;
  }

  /** Active selectable buttons on the Victory card (main 3 buttons, or More list when `victoryMoreOpen`). */
  get activeVictoryButtons(): readonly VictoryButtonSpec[] {
    if (!this.victoryVm) return [];
    return this.victoryMoreOpen ? (this.victoryVm.moreButtons ?? []) : this.victoryVm.buttons;
  }

  /** Active selectable buttons on the Pause card (main menu or Restart confirmation). */
  get activePauseButtons(): readonly PauseButtonSpec[] {
    const home = Boolean(this.deps.canGoHome?.());
    const oneHandedOffer = Boolean(this.deps.shouldOfferOneHanded?.()) && !this.deps.getComfortPrefs().oneHanded;
    const skipTipsAvailable = Boolean(this.deps.canSkipTips?.());
    const key = `${this.pauseConfirmRestart ? 1 : 0}:${home ? 1 : 0}:${oneHandedOffer ? 1 : 0}:${skipTipsAvailable ? 1 : 0}`;
    if (!this.cachedPauseButtons || this.cachedPauseKey !== key) {
      this.cachedPauseButtons = buildPauseButtons({
        confirmRestart: this.pauseConfirmRestart,
        homeAvailable: home,
        oneHandedOffer,
        skipTipsAvailable,
      });
      this.cachedPauseKey = key;
    }
    return this.cachedPauseButtons;
  }

  private invalidateCaches(): void {
    this.cachedSettingsRows = null;
    this.cachedSettingsKey = '';
    this.cachedPauseButtons = null;
    this.cachedPauseKey = '';
    this.cachedCityItems = null;
    this.cachedCitiesSummary = '';
    this.cachedCitiesCityId = null;
    this.cachedCitiesSaveRef = null;
  }

  reset(): void {
    this.mode = 'none';
    this.citiesReturnMode = 'pause';
    this.settingsReturnMode = 'none';
    this.settingsTab = 'play';
    this.pauseConfirmRestart = false;
    this.victoryView = 'result';
    this.victoryMoreOpen = false;
    this.victoryLitStars = 0;
    this.victoryStarsSeeded = false;
    this.victoryRevealSec = 0;
    this.victoryVm = null;
    this.selected = 0;
    this.pointed = -1;
    this.invalidateCaches();
    this.deps.card.hide();
  }

  close(holdNeutral = false): void {
    this.mode = 'none';
    this.settingsReturnMode = 'none';
    this.pauseConfirmRestart = false;
    this.victoryMoreOpen = false;
    this.pointed = -1;
    this.invalidateCaches();
    this.deps.card.hide();
    if (holdNeutral) this.deps.holdInputNeutral();
    this.deps.onStateChange();
  }

  openPause(armSec = 0.25, pulse = false): void {
    this.mode = 'pause';
    this.pauseConfirmRestart = false;
    this.selected = 0;
    this.pointed = -1;
    this.invalidateCaches();
    this.guard.open(armSec);
    this.deps.attachOverlayToActiveView();
    if (pulse) this.deps.pulseUiTap();
    this.deps.onPauseOpened?.();
    this.deps.onStateChange();
  }

  /**
   * Dash Pause button / external trigger: opens Pause once when no card is currently open.
   * Repeated triggers while a card is already open are ignored and return false.
   */
  pressPauseButton(armSec = 0.25, pulse = false): boolean {
    if (this.mode !== 'none') return false;
    this.openPause(armSec, pulse);
    return true;
  }

  openSettings(
    armSec = 0.25,
    pulse = false,
    returnTo: 'none' | 'pause' | 'home' = 'none',
    tab?: SettingsTabId,
  ): void {
    this.settingsReturnMode = returnTo;
    if (tab) this.settingsTab = tab;
    this.mode = 'settings';
    this.selected = 0;
    this.pointed = -1;
    this.invalidateCaches();
    this.guard.open(armSec);
    this.deps.attachOverlayToActiveView();
    if (pulse) this.deps.pulseUiTap();
    this.deps.onStateChange();
  }

  openCitySelector(returnTo: 'pause' | 'settings' | 'victory' | 'home'): void {
    this.citiesReturnMode = returnTo;
    this.mode = 'cities';
    this.invalidateCaches();
    const currentId = this.deps.getCurrentCity()?.id ?? null;
    const idx = this.deps.getPlayableCities().findIndex((c) => c.id === currentId);
    this.selected = idx >= 0 ? idx : 0;
    this.pointed = -1;
    this.guard.open(0.25);
    this.deps.onStateChange();
  }

  enterSanctuary(): void {
    this.victoryVm = this.deps.rebuildVictoryModel();
    this.invalidateCaches();
    if (this.victoryVm) {
      this.mode = 'victory';
      this.victoryView = 'result';
      this.victoryMoreOpen = false;
      this.victoryLitStars = 0;
      this.victoryStarsSeeded = false;
      this.victoryRevealSec = 0;
      this.selected = 0;
      this.pointed = -1;
      this.guard.open(VICTORY_ARM_SEC);
      if (!this.deps.isInSanctuary()) this.deps.attachOverlayToActiveView();
    }
    this.deps.onStateChange();
  }

  exitSanctuary(): void {
    if (this.mode === 'victory' || (this.mode === 'cities' && this.citiesReturnMode === 'victory')) {
      this.mode = 'none';
      this.victoryMoreOpen = false;
      this.pointed = -1;
      this.invalidateCaches();
    }
    this.deps.onStateChange();
  }

  onViewPut(): void {
    if (this.mode !== 'none') {
      this.invalidateCaches();
      if (this.mode === 'victory') this.victoryVm = this.deps.rebuildVictoryModel();
      this.deps.attachOverlayToActiveView();
    }
  }

  onSessionEnd(abortedTransition: boolean): void {
    if (this.isSettingsPaused) {
      this.mode = 'none';
      this.settingsReturnMode = 'none';
      this.pauseConfirmRestart = false;
      this.pointed = -1;
      this.invalidateCaches();
      this.deps.card.hide();
    }
    if (abortedTransition && this.deps.isInSanctuary() && this.mode === 'none') {
      this.victoryVm = this.deps.rebuildVictoryModel();
      if (this.victoryVm) {
        this.mode = 'victory';
        this.victoryMoreOpen = false;
        this.selected = 0;
        this.pointed = -1;
        this.guard.open(0.35);
      }
      this.deps.onStateChange();
    }
  }

  private leaveSettings(): void {
    if (this.settingsReturnMode === 'pause') {
      this.mode = 'pause';
      this.pauseConfirmRestart = false;
      const idx = this.activePauseButtons.findIndex((b) => b.id === 'settings');
      this.selected = idx >= 0 ? idx : 0;
      this.pointed = -1;
      this.invalidateCaches();
      this.guard.open(0.25);
      this.deps.onStateChange();
      return;
    }
    if (this.settingsReturnMode === 'home') {
      this.settingsReturnMode = 'none';
      this.close(false);
      this.deps.returnToHome?.();
      return;
    }
    this.close(true);
  }

  handleEscape(): void {
    if (this.mode === 'victory') {
      if (this.victoryMoreOpen) {
        this.executeVictoryAction({ kind: 'closeMore' });
      }
      return;
    }
    this.invalidateCaches();
    if (this.mode === 'cities') {
      this.leaveCities();
      return;
    }
    if (this.mode === 'settings') {
      this.leaveSettings();
      return;
    }
    if (this.mode === 'pause') {
      if (this.pauseConfirmRestart) {
        this.executePauseAction('cancelRestart', false);
      } else {
        this.close(true);
      }
      return;
    }
    this.openPause(0.2, false);
  }

  handleEnter(): void {
    if (!this.guard.isArmed) return;
    if (this.mode === 'victory' && this.victoryVm) {
      const btns = this.activeVictoryButtons;
      const idx = this.selected;
      if (btns.length === 0) {
        this.selected = 0;
      } else if (idx < 0 || idx >= btns.length) {
        this.selected = Math.max(0, Math.min(btns.length - 1, idx));
      } else {
        this.executeVictoryAction(btns[idx].action);
      }
    } else if (this.mode === 'pause') {
      const btns = this.activePauseButtons;
      const idx = this.selected;
      if (btns.length === 0) {
        this.selected = 0;
      } else if (idx < 0 || idx >= btns.length) {
        this.selected = Math.max(0, Math.min(btns.length - 1, idx));
      } else {
        this.executePauseAction(btns[idx].id, false);
      }
    } else if (this.mode === 'settings') {
      const city = this.deps.getCurrentCity();
      if (city) {
        const rows = this.getSettingsRows(city);
        this.activateSettingsSlot(city, rows, this.selected, false);
      }
    } else if (this.mode === 'cities') {
      const city = this.deps.getCurrentCity();
      if (city) {
        const { items } = this.getCityPickerState(city);
        this.activateCitySlot(items, this.selected, false);
      }
    }
  }

  executePauseAction(action: PauseActionId, presenting: boolean): void {
    if (presenting) this.deps.pulseUiTap();
    if (action === 'resume') {
      this.close(true);
      return;
    }
    if (action === 'oneHanded') {
      const prev = this.deps.getComfortPrefs();
      if (!prev.oneHanded) {
        this.deps.applyComfortPrefs({ ...prev, oneHanded: true });
      }
      this.selected = 0;
      this.pointed = -1;
      this.invalidateCaches();
      this.guard.open(0.2);
      this.deps.onStateChange();
      return;
    }
    if (action === 'skipTips') {
      this.deps.onSkipTips?.();
      this.selected = 0;
      this.pointed = -1;
      this.invalidateCaches();
      this.guard.open(0.2);
      this.deps.onStateChange();
      return;
    }
    if (action === 'restart') {
      this.pauseConfirmRestart = true;
      this.selected = 0;
      this.pointed = -1;
      this.invalidateCaches();
      this.guard.open(0.2);
      this.deps.onStateChange();
      return;
    }
    if (action === 'cancelRestart') {
      this.pauseConfirmRestart = false;
      const idx = this.activePauseButtons.findIndex((b) => b.id === 'restart');
      this.selected = idx >= 0 ? idx : 0;
      this.pointed = -1;
      this.invalidateCaches();
      this.guard.open(0.2);
      this.deps.onStateChange();
      return;
    }
    if (action === 'confirmRestart') {
      this.pauseConfirmRestart = false;
      const id = this.deps.getCurrentCity()?.id ?? this.deps.getFallbackCityId();
      if (this.deps.startCityTransition(id, true)) {
        this.close(false);
      }
      return;
    }
    if (action === 'cities') {
      this.openCitySelector('pause');
      return;
    }
    if (action === 'settings') {
      this.openSettings(0.25, false, 'pause');
      return;
    }
    if (action === 'home') {
      if (this.deps.goHome?.()) {
        this.close(false);
      }
    }
  }

  executeVictoryAction(action: VictoryAction): void {
    if (action.kind === 'openMore') {
      this.victoryMoreOpen = true;
      this.selected = 0;
      this.pointed = -1;
      this.guard.open(0.15);
      this.deps.onStateChange();
      return;
    }
    if (action.kind === 'closeMore') {
      this.victoryMoreOpen = false;
      const moreIdx = this.victoryVm?.buttons.findIndex((b) => b.id === 'more') ?? 2;
      this.selected = moreIdx >= 0 ? moreIdx : 0;
      this.pointed = -1;
      this.guard.open(0.15);
      this.deps.onStateChange();
      return;
    }
    if (action.kind === 'selectView') {
      this.victoryView = action.view;
      this.deps.onStateChange();
      return;
    }
    if (action.kind === 'city') {
      this.victoryMoreOpen = false;
      if (this.deps.startCityTransition(action.cityId)) {
        this.close(false);
      }
    } else if (action.kind === 'replay') {
      this.victoryMoreOpen = false;
      const id = this.deps.getCurrentCity()?.id ?? this.deps.getFallbackCityId();
      if (this.deps.startCityTransition(id, true)) {
        this.close(false);
      }
    } else if (action.kind === 'openCities') {
      this.victoryMoreOpen = false;
      this.openCitySelector('victory');
    } else if (action.kind === 'watchFinale') {
      const prevMode = this.mode;
      const prevMore = this.victoryMoreOpen;
      const prevPointed = this.pointed;
      this.mode = 'none';
      this.victoryMoreOpen = false;
      this.pointed = -1;
      this.deps.card.hide();
      if (this.deps.beginReplayFinale(action.ending)) {
        this.deps.onStateChange();
      } else {
        this.mode = prevMode;
        this.victoryMoreOpen = prevMore;
        this.pointed = prevPointed;
      }
    } else if (action.kind === 'goHome') {
      if (this.deps.goHome?.()) {
        this.close(false);
      }
    } else if (action.kind === 'toggleView') {
      this.victoryMoreOpen = false;
      this.selected = 0;
      this.pointed = -1;
      if (this.deps.exitFinaleKeepVictory()) {
        this.deps.attachOverlayToActiveView();
        this.guard.open(0.35);
        this.deps.onStateChange();
      }
      this.deps.pressViewToggle();
    }
  }

  private getSettingsRows(city: OverlayCityInfo, reducedMotion = false): SettingsRowSpec[] {
    const c = this.deps.getComfortPrefs();
    const muted = this.deps.isMuted();
    const musicVol = this.deps.getMusicVolume?.() ?? 0.35;
    const sfxVol = this.deps.getSfxVolume?.() ?? 0.64;
    const musicSource = this.deps.getMusicSource?.() ?? 'offline';
    const finaleMode = this.deps.getFinaleViewMode?.() ?? 'ride';
    const rm = this.deps.isReducedMotion ? this.deps.isReducedMotion() : reducedMotion;
    const look = supportsMuseumArch(city.id) ? this.deps.getStageLook() : '';
    const key = `${this.settingsTab}:${city.id}:${city.title ?? ''}:${city.museumMode ? 1 : 0}:${look}:${muted ? 1 : 0}:${Math.round(musicVol * 100)}:${Math.round(sfxVol * 100)}:${musicSource}:${finaleMode}:${rm ? 1 : 0}:${c.turnMode}:${c.speed}:${c.haptics ? 1 : 0}:${c.vignette}:${c.glass}:${c.hand}:${c.oneHanded ? 1 : 0}:${c.fullSpeed}:${c.reach}:${c.textSize}:${c.highContrast ? 1 : 0}:${c.captions ? 1 : 0}:${c.mono ? 1 : 0}:${c.language}:${c.quality}:${c.seatHeightM}`;
    if (this.cachedSettingsRows && this.cachedSettingsKey === key) {
      return this.cachedSettingsRows;
    }
    const currentCityLabel =
      this.deps.getPlayableCities().find((x) => x.id === city.id)?.label ?? city.title ?? 'All Cities';
    let lookText: string | undefined;
    if (supportsMuseumArch(city.id)) {
      const curLook = this.deps.getStageLook();
      const baseLook = stageLookLabel(curLook);
      lookText = (curLook === 'museum') === city.museumMode ? baseLook : `${baseLook} (next visit)`;
    }
    this.cachedSettingsRows = buildSettingsTabRows(this.settingsTab, {
      comfort: c,
      muted,
      musicVolume: musicVol,
      sfxVolume: sfxVol,
      musicSource,
      finaleMode,
      reducedMotion: rm,
      currentCityLabel,
      stageLookLabel: lookText,
    });
    this.cachedSettingsKey = key;
    return this.cachedSettingsRows;
  }

  private getCityPickerState(city: OverlayCityInfo): { items: CityPickerItem[]; summary: string } {
    const save = this.deps.getSave();
    if (
      this.cachedCityItems &&
      this.cachedCitiesCityId === city.id &&
      this.cachedCitiesSaveRef === save
    ) {
      return { items: this.cachedCityItems, summary: this.cachedCitiesSummary };
    }
    const items = buildCityPickerItems(this.deps.getPlayableCities(), save, city.id);
    const finishes = this.deps.getMolarFinishes(save);
    const earned = finishes.filter((f) => f !== 'empty').length;
    const pristine = finishes.filter((f) => f === 'pristine').length;
    const summary =
      earned > 0
        ? pristine > 0
          ? `5 Campaign Cities + Pulp Rescue  •  Starlight Sparkle: ${earned}/5 Cusps (${pristine} Pristine)`
          : `5 Campaign Cities + Pulp Rescue  •  Starlight Sparkle: ${earned}/5 Cusps`
        : 'All 5 Campaign Cities + Emergency Pulp Rescue';
    this.cachedCityItems = items;
    this.cachedCitiesSummary = summary;
    this.cachedCitiesCityId = city.id;
    this.cachedCitiesSaveRef = save;
    return { items, summary };
  }

  private updatePointedSelection(away: boolean, hit: OverlayHit | null, slotCount: number): void {
    if (away) return;
    const pointed = hit && hit.buttonIndex >= 0 && hit.buttonIndex < slotCount ? hit.buttonIndex : -1;
    if (pointed !== this.pointed && pointed >= 0) this.selected = pointed;
    this.pointed = pointed;
  }

  private activateSettingsSlot(
    city: OverlayCityInfo,
    rows: readonly SettingsRowSpec[],
    idx: number,
    presenting: boolean,
    reducedMotion = false,
  ): void {
    const rowCount = rows.length;
    const backIdx = rowCount + SETTINGS_TABS.length;
    if (idx === backIdx) {
      if (presenting) this.deps.pulseUiTap();
      this.leaveSettings();
      return;
    }
    if (idx >= rowCount && idx < backIdx) {
      const nextTab = SETTINGS_TABS[idx - rowCount];
      if (nextTab) {
        if (presenting) this.deps.pulseUiTap();
        this.settingsTab = nextTab;
        this.selected = 0;
        this.pointed = -1;
        this.cachedSettingsRows = null;
        this.deps.onStateChange();
      }
      return;
    }
    const row = rows[idx];
    if (!row || row.readOnly) return;
    if (presenting) this.deps.pulseUiTap();
    const prevComfort = this.deps.getComfortPrefs();
    const prevMuted = this.deps.isMuted();
    const prevMusic = this.deps.getMusicVolume?.() ?? 0.35;
    const prevSfx = this.deps.getSfxVolume?.() ?? 0.64;
    const prevFinale = this.deps.getFinaleViewMode?.() ?? 'ride';
    const rm = this.deps.isReducedMotion ? this.deps.isReducedMotion() : reducedMotion;
    const next = applySettingsRow(row.id, {
      comfort: prevComfort,
      muted: prevMuted,
      musicVolume: prevMusic,
      sfxVolume: prevSfx,
      finaleMode: prevFinale,
      reducedMotion: rm,
    });
    if (next.command === 'toggleLook') {
      this.deps.toggleAndSaveStageLook(city.id);
      this.cachedSettingsRows = null;
      return;
    }
    if (next.command === 'resetSeat') {
      if (next.comfort !== prevComfort) {
        this.deps.applyComfortPrefs(next.comfort);
      }
      this.deps.resetSeat?.();
      this.cachedSettingsRows = null;
      return;
    }
    if (next.comfort !== prevComfort) {
      this.deps.applyComfortPrefs(next.comfort);
      this.cachedSettingsRows = null;
    }
    if (next.muted !== prevMuted) {
      this.deps.setMuted(next.muted);
      this.cachedSettingsRows = null;
    }
    if (Math.abs(next.musicVolume - prevMusic) > 1e-6) {
      this.deps.setMusicVolume?.(next.musicVolume);
      this.cachedSettingsRows = null;
    }
    if (Math.abs(next.sfxVolume - prevSfx) > 1e-6) {
      this.deps.setSfxVolume?.(next.sfxVolume);
      this.cachedSettingsRows = null;
    }
    if (next.finaleMode !== prevFinale) {
      this.deps.setFinaleViewMode?.(next.finaleMode);
      this.cachedSettingsRows = null;
    }
  }

  private leaveCities(): void {
    if (this.citiesReturnMode === 'home') {
      this.citiesReturnMode = 'pause';
      this.close(false);
      this.deps.returnToHome?.();
      return;
    }
    this.mode = this.citiesReturnMode;
    this.pauseConfirmRestart = false;
    if (this.citiesReturnMode === 'pause') {
      const idx = this.activePauseButtons.findIndex((b) => b.id === 'cities');
      this.selected = idx >= 0 ? idx : 0;
    } else {
      this.selected = 0;
    }
    this.pointed = -1;
    this.invalidateCaches();
    this.guard.open(0.25);
    this.deps.onStateChange();
  }

  private activateCitySlot(items: readonly CityPickerItem[], idx: number, presenting: boolean): void {
    if (idx === items.length) {
      if (presenting) this.deps.pulseUiTap();
      this.leaveCities();
      return;
    }
    const picked = items[idx];
    if (!picked) return;
    if (presenting) this.deps.pulseUiTap();
    if (picked.isCurrent && (this.citiesReturnMode === 'settings' || this.citiesReturnMode === 'pause')) {
      this.close(true);
    } else if (this.deps.startCityTransition(picked.id)) {
      this.close(false);
    }
  }

  private stepVictoryStars(dt: number, away: boolean, reducedMotion: boolean, vm: VictoryViewModel): void {
    if (!this.victoryStarsSeeded) {
      this.victoryStarsSeeded = true;
      if (reducedMotion) {
        this.victoryLitStars = vm.starCount;
        return;
      }
    }
    if (away) return;
    this.victoryRevealSec += dt;
    const targetStars = revealedStarCount(this.victoryRevealSec, vm.starCount, reducedMotion);
    if (reducedMotion) {
      this.victoryLitStars = targetStars;
      return;
    }
    while (this.victoryLitStars < targetStars) {
      this.victoryLitStars++;
      if (this.victoryView === 'result' && !this.victoryMoreOpen) {
        this.deps.onVictoryStarLand?.(this.victoryLitStars, vm.starCount);
      }
    }
  }

  step(input: OverlayStepInput): void {
    if (this.mode === 'none') {
      this.deps.card.hide();
      return;
    }

    const city = this.deps.getCurrentCity();
    let hit: OverlayHit | null = null;
    let pointer: { u: number; v: number } | null = null;
    let presses: OverlayButtonPresses = NO_OVERLAY_PRESSES;

    if (input.away) {
      this.guard.suspend();
      this.pointed = -1;
    } else {
      hit = this.deps.card.hitTest(input.ray);
      if (hit) {
        this.pointerScratch.u = hit.u;
        this.pointerScratch.v = hit.v;
        pointer = this.pointerScratch;
      }
      presses = this.guard.update(input.dt, input.levels);
    }

    const modeAtStart = this.mode;

    if (modeAtStart === 'victory' && this.victoryVm) {
      const vm = this.victoryVm;
      const moreBtns = vm.moreButtons ?? [];
      this.stepVictoryStars(input.dt, input.away, input.reducedMotion, vm);
      const finaleShortcut = moreBtns.find((b) => b.id === 'finale');
      const viewShortcut = moreBtns.find((b) => b.id === 'view');

      if (this.victoryMoreOpen) {
        this.updatePointedSelection(input.away, hit, moreBtns.length);
        if (presses.navDir !== 0 && moreBtns.length > 0) {
          this.selected = (this.selected + presses.navDir + moreBtns.length) % moreBtns.length;
        }
        let chosen: VictoryAction | null = null;
        if (presses.b) {
          chosen = { kind: 'closeMore' };
        } else if (presses.trigger && hit && hit.buttonIndex >= 0 && moreBtns[hit.buttonIndex]) {
          chosen = moreBtns[hit.buttonIndex].action;
        } else if (presses.a) {
          const idx = this.selected;
          if (moreBtns.length === 0) {
            this.selected = 0;
          } else if (idx < 0 || idx >= moreBtns.length) {
            this.selected = Math.max(0, Math.min(moreBtns.length - 1, idx));
          } else {
            chosen = moreBtns[idx].action;
          }
        } else if (presses.x && finaleShortcut) {
          chosen = finaleShortcut.action;
        } else if (presses.y && viewShortcut) {
          chosen = viewShortcut.action;
        }
        if (chosen) {
          if (input.presenting) this.deps.pulseUiTap();
          this.executeVictoryAction(chosen);
        }
      } else {
        const mainBtns = vm.buttons;
        const actionCount = mainBtns.length;
        const totalSlots = actionCount + VICTORY_VIEWS.length;
        this.updatePointedSelection(input.away, hit, totalSlots);

        if (presses.horizDir !== 0) {
          this.victoryView = cycleVictoryView(this.victoryView, presses.horizDir);
          if (input.presenting) this.deps.pulseUiTap();
          this.deps.onStateChange();
        }
        if (presses.navDir !== 0 && actionCount > 0) {
          if (this.selected >= actionCount) {
            this.selected = presses.navDir > 0 ? 0 : actionCount - 1;
          } else {
            this.selected = (this.selected + presses.navDir + actionCount) % actionCount;
          }
        }

        let chosen: VictoryAction | null = null;
        if (presses.trigger && hit && hit.buttonIndex >= 0 && hit.buttonIndex < totalSlots) {
          if (hit.buttonIndex < actionCount) {
            chosen = mainBtns[hit.buttonIndex].action;
          } else {
            chosen = { kind: 'selectView', view: VICTORY_VIEWS[hit.buttonIndex - actionCount] };
          }
        } else if (presses.a) {
          const idx = this.selected;
          if (idx >= actionCount && idx < totalSlots) {
            chosen = { kind: 'selectView', view: VICTORY_VIEWS[idx - actionCount] };
          } else if (idx >= 0 && idx < actionCount) {
            chosen = mainBtns[idx].action;
          } else {
            this.selected = totalSlots > 0 ? Math.max(0, Math.min(totalSlots - 1, idx)) : 0;
          }
        } else if (presses.b) {
          if (this.victoryView !== 'result') {
            chosen = { kind: 'selectView', view: 'result' };
          }
        } else if (presses.x && finaleShortcut) {
          chosen = finaleShortcut.action;
        } else if (presses.y && viewShortcut) {
          chosen = viewShortcut.action;
        }

        if (chosen) {
          if (input.presenting) this.deps.pulseUiTap();
          this.executeVictoryAction(chosen);
        }
      }
    } else if (modeAtStart === 'pause' && city) {
      const btns = this.activePauseButtons;
      this.updatePointedSelection(input.away, hit, btns.length);
      if (presses.navDir !== 0 && btns.length > 0) {
        this.selected = (this.selected + presses.navDir + btns.length) % btns.length;
      }
      if (presses.b) {
        if (this.pauseConfirmRestart) {
          this.executePauseAction('cancelRestart', input.presenting);
        } else {
          if (input.presenting) this.deps.pulseUiTap();
          this.close(true);
        }
      } else if (presses.trigger && hit && hit.buttonIndex >= 0 && btns[hit.buttonIndex]) {
        this.executePauseAction(btns[hit.buttonIndex].id, input.presenting);
      } else if (presses.a) {
        const idx = this.selected;
        if (btns.length === 0) {
          this.selected = 0;
        } else if (idx < 0 || idx >= btns.length) {
          this.selected = Math.max(0, Math.min(btns.length - 1, idx));
        } else {
          this.executePauseAction(btns[idx].id, input.presenting);
        }
      }
    } else if (modeAtStart === 'settings' && city) {
      const rows = this.getSettingsRows(city, input.reducedMotion);
      const rowCount = rows.length;
      const totalSlots = rowCount + SETTINGS_TABS.length + 1;
      if (this.selected >= totalSlots) {
        this.selected = rowCount > 0 ? rowCount - 1 : 0;
      }
      this.updatePointedSelection(input.away, hit, totalSlots);

      if (presses.horizDir !== 0) {
        this.settingsTab = cycleSettingsTab(this.settingsTab, presses.horizDir);
        this.selected = 0;
        this.pointed = -1;
        this.cachedSettingsRows = null;
        if (input.presenting) this.deps.pulseUiTap();
        this.deps.onStateChange();
      } else {
        if (presses.navDir !== 0 && rowCount > 0) {
          if (this.selected >= rowCount) {
            this.selected = presses.navDir > 0 ? 0 : rowCount - 1;
          } else {
            this.selected = (this.selected + presses.navDir + rowCount) % rowCount;
          }
        }
        if (presses.b) {
          if (input.presenting) this.deps.pulseUiTap();
          this.leaveSettings();
        } else if (presses.trigger && hit && hit.buttonIndex >= 0 && hit.buttonIndex < totalSlots) {
          this.activateSettingsSlot(city, rows, hit.buttonIndex, input.presenting, input.reducedMotion);
        } else if (presses.a) {
          this.activateSettingsSlot(city, rows, this.selected, input.presenting, input.reducedMotion);
        }
      }
    } else if (modeAtStart === 'cities' && city) {
      const { items } = this.getCityPickerState(city);
      const slotCount = items.length + 1;
      this.updatePointedSelection(input.away, hit, slotCount);
      if (presses.navDir !== 0 && slotCount > 0) {
        this.selected = (this.selected + presses.navDir + slotCount) % slotCount;
      }
      if (presses.b) {
        if (input.presenting) this.deps.pulseUiTap();
        this.leaveCities();
      } else if (presses.trigger && hit && hit.buttonIndex >= 0) {
        this.activateCitySlot(items, hit.buttonIndex, input.presenting);
      } else if (presses.a) {
        this.activateCitySlot(items, this.selected, input.presenting);
      }
    }

    // Paint whichever card is now active (immediately refreshes hitRects on sub-card transitions).
    const activeCity = this.deps.getCurrentCity();
    const comfort = this.deps.getComfortPrefs();
    let ctrlNames: ControlNames;
    if (this.deps.getControlNames) {
      ctrlNames = this.deps.getControlNames();
    } else {
      this.controlNamesCtxScratch.hand = comfort.hand;
      this.controlNamesCtxScratch.oneHanded = comfort.oneHanded;
      ctrlNames = controlNames(this.controlNamesCtxScratch);
    }
    if (this.mode === 'victory' && this.victoryVm) {
      const victoryCount = this.victoryMoreOpen
        ? (this.victoryVm.moreButtons ?? []).length
        : this.victoryVm.buttons.length + VICTORY_VIEWS.length;
      this.selected = victoryCount > 0 ? Math.max(0, Math.min(victoryCount - 1, this.selected)) : 0;
      const reveal01 = reportCountUp(this.victoryRevealSec, input.reducedMotion);
      this.victoryOptsScratch.view = this.victoryView;
      this.victoryOptsScratch.moreOpen = this.victoryMoreOpen;
      this.victoryOptsScratch.litStars = this.victoryLitStars;
      this.victoryOptsScratch.textSize = comfort.textSize;
      this.victoryOptsScratch.highContrast = comfort.highContrast;
      this.victoryOptsScratch.controlNames = ctrlNames;
      this.deps.card.showVictory(
        this.victoryVm,
        this.guard.armProgress,
        this.selected,
        pointer,
        reveal01,
        this.deps.isInSanctuary(),
        this.victoryOptsScratch,
      );
    } else if (this.mode === 'pause' && activeCity) {
      const pauseBtns = this.activePauseButtons;
      this.selected = pauseBtns.length > 0 ? Math.max(0, Math.min(pauseBtns.length - 1, this.selected)) : 0;
      this.pauseOptsScratch.cityId = activeCity.id;
      this.pauseOptsScratch.cityTitle = activeCity.title ?? '';
      this.pauseOptsScratch.buttons = pauseBtns;
      this.pauseOptsScratch.confirmRestart = this.pauseConfirmRestart;
      this.pauseOptsScratch.selectedIndex = this.selected;
      this.pauseOptsScratch.pointer = pointer;
      this.pauseOptsScratch.textSize = comfort.textSize;
      this.pauseOptsScratch.highContrast = comfort.highContrast;
      this.pauseOptsScratch.controlNames = ctrlNames;
      this.deps.card.showPause?.(this.pauseOptsScratch);
    } else if (this.mode === 'settings' && activeCity) {
      this.deps.card.showSettings(
        this.getSettingsRows(activeCity, input.reducedMotion),
        this.selected,
        pointer,
        comfort.textSize,
        comfort.highContrast,
        this.settingsTab,
        ctrlNames,
      );
    } else if (this.mode === 'cities' && activeCity) {
      const { items, summary } = this.getCityPickerState(activeCity);
      this.deps.card.showCities(
        items,
        summary,
        this.selected,
        pointer,
        comfort.textSize,
        comfort.highContrast,
        ctrlNames,
      );
    }
  }
}
