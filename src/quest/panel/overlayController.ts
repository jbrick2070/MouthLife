// Card state and per-frame input controller for the Quest VR overlay card
// (Victory report, in-VR Settings, and All-Cities picker).
// Pure state + injected dependencies: no three.js, no DOM, no WebXR globals.

import type { MolarFinish } from '../../config/cityFinale';
import type { MouthLifeSaveV2 } from '../../engine/types';
import type { AimRay } from '../cockpit/reticle';
import { cycleTurnMode, type QuestComfortPrefs } from '../comfortPrefs';
import { supportsMuseumArch } from '../stage/museumArch';
import { stageLookLabel, type StageLook } from '../stageLook';
import type { OverlayHit } from './OverlayCard';
import {
  buildCityPickerItems,
  buildSettingsRows,
  OverlayInputGuard,
  reportCountUp,
  VICTORY_ARM_SEC,
  type CityPickerItem,
  type CitySummary,
  type OverlayButtonLevels,
  type OverlayButtonPresses,
  type SettingsRowSpec,
  type VictoryAction,
  type VictoryViewModel,
} from './victoryModel';

export type OverlayMode = 'none' | 'victory' | 'settings' | 'cities';

export interface OverlayCardPort {
  hide(): void;
  hitTest(ray: AimRay | null): OverlayHit | null;
  showVictory(
    vm: VictoryViewModel,
    armProgress: number,
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
    reveal01?: number,
    hasTrophyBeside?: boolean,
  ): void;
  showSettings(
    rows: readonly SettingsRowSpec[],
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
  ): void;
  showCities(
    items: readonly CityPickerItem[],
    sparkleSummary: string,
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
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
  getSave(): MouthLifeSaveV2;
  getMolarFinishes(save: MouthLifeSaveV2): readonly MolarFinish[];
  rebuildVictoryModel(): VictoryViewModel | null;
  isInSanctuary(): boolean;
  attachOverlayToActiveView(): void;
  /** Starts a city transition or mounts immediately; returns true when an async transition started and the card should close. */
  startCityTransition(cityId: string): boolean;
  /** Starts replaying the city flight or grand ending; returns true if started. */
  beginReplayFinale(ending: boolean): boolean;
  /** Exits Sanctuary while keeping the Victory card alive; returns true if exited from active finale. */
  exitFinaleKeepVictory(): boolean;
  pressViewToggle(): void;
  holdInputNeutral(): void;
  pulseUiTap(): void;
  /** Called whenever card mode or pause state changes (e.g. syncPause + panel refresh). */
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
};

export class OverlayController {
  mode: OverlayMode = 'none';
  citiesReturnMode: 'settings' | 'victory' = 'settings';
  selected = 0;
  pointed = -1;
  victoryRevealSec = 0;
  victoryVm: VictoryViewModel | null = null;
  readonly guard = new OverlayInputGuard();

  private readonly deps: OverlayControllerDeps;
  private readonly pointerScratch = { u: 0, v: 0 };

  constructor(deps: OverlayControllerDeps) {
    this.deps = deps;
  }

  get isOpen(): boolean {
    return this.mode !== 'none';
  }

  get isSettingsPaused(): boolean {
    return this.mode === 'settings' || (this.mode === 'cities' && this.citiesReturnMode === 'settings');
  }

  get isArmed(): boolean {
    return this.guard.isArmed;
  }

  get armProgress(): number {
    return this.guard.armProgress;
  }

  /** Resets all card state when mounting a fresh city run (caller calls syncPause). */
  reset(): void {
    this.mode = 'none';
    this.citiesReturnMode = 'settings';
    this.victoryRevealSec = 0;
    this.victoryVm = null;
    this.selected = 0;
    this.pointed = -1;
    this.deps.card.hide();
  }

  close(holdNeutral = false): void {
    this.mode = 'none';
    this.pointed = -1;
    this.deps.card.hide();
    if (holdNeutral) this.deps.holdInputNeutral();
    this.deps.onStateChange();
  }

  openSettings(armSec = 0.25, pulse = false): void {
    this.mode = 'settings';
    this.selected = 0;
    this.pointed = -1;
    this.guard.open(armSec);
    this.deps.attachOverlayToActiveView();
    if (pulse) this.deps.pulseUiTap();
    this.deps.onStateChange();
  }

  openCitySelector(returnTo: 'settings' | 'victory'): void {
    this.citiesReturnMode = returnTo;
    this.mode = 'cities';
    const currentId = this.deps.getCurrentCity()?.id ?? null;
    const idx = this.deps.getPlayableCities().findIndex((c) => c.id === currentId);
    this.selected = idx >= 0 ? idx : 0;
    this.pointed = -1;
    this.guard.open(0.25);
    this.deps.onStateChange();
  }

  enterSanctuary(): void {
    this.victoryVm = this.deps.rebuildVictoryModel();
    if (this.victoryVm) {
      this.mode = 'victory';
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
      this.pointed = -1;
    }
    this.deps.onStateChange();
  }

  onViewPut(): void {
    if (this.mode !== 'none') {
      if (this.mode === 'victory') this.victoryVm = this.deps.rebuildVictoryModel();
      this.deps.attachOverlayToActiveView();
    }
  }

  onSessionEnd(abortedTransition: boolean): void {
    if (this.isSettingsPaused) {
      this.mode = 'none';
      this.pointed = -1;
      this.deps.card.hide();
    }
    if (abortedTransition && this.deps.isInSanctuary() && this.mode === 'none') {
      this.victoryVm = this.deps.rebuildVictoryModel();
      if (this.victoryVm) {
        this.mode = 'victory';
        this.selected = 0;
        this.pointed = -1;
        this.guard.open(0.35);
      }
      this.deps.onStateChange();
    }
  }

  handleEscape(): void {
    if (this.mode === 'victory') return;
    if (this.mode === 'cities') {
      this.mode = this.citiesReturnMode;
      this.selected = 0;
      this.pointed = -1;
      this.guard.open(0.2);
    } else {
      this.mode = this.mode === 'settings' ? 'none' : 'settings';
      this.selected = 0;
      this.pointed = -1;
      if (this.mode === 'settings') {
        this.guard.open(0.2);
        this.deps.attachOverlayToActiveView();
      } else {
        this.deps.card.hide();
      }
    }
    this.deps.onStateChange();
  }

  handleEnter(): void {
    if (this.mode === 'victory' && this.victoryVm && this.guard.isArmed) {
      const primaryBtn = this.victoryVm.buttons.find((b) => b.id === 'primary') ?? this.victoryVm.buttons[0];
      if (primaryBtn) this.executeVictoryAction(primaryBtn.action);
    }
  }

  executeVictoryAction(action: VictoryAction): void {
    if (action.kind === 'city') {
      if (this.deps.startCityTransition(action.cityId)) {
        this.close(false);
      }
    } else if (action.kind === 'replay') {
      const id = this.deps.getCurrentCity()?.id ?? this.deps.getFallbackCityId();
      if (this.deps.startCityTransition(id)) {
        this.close(false);
      }
    } else if (action.kind === 'openCities') {
      this.openCitySelector('victory');
    } else if (action.kind === 'watchFinale') {
      const prevMode = this.mode;
      const prevPointed = this.pointed;
      this.mode = 'none';
      this.pointed = -1;
      this.deps.card.hide();
      if (this.deps.beginReplayFinale(action.ending)) {
        this.deps.onStateChange();
      } else {
        this.mode = prevMode;
        this.pointed = prevPointed;
      }
    } else if (action.kind === 'toggleView') {
      if (this.deps.exitFinaleKeepVictory()) {
        this.deps.attachOverlayToActiveView();
        this.guard.open(0.35);
        this.deps.onStateChange();
      }
      this.deps.pressViewToggle();
    }
  }

  private buildCurrentSettingsRows(city: OverlayCityInfo): SettingsRowSpec[] {
    const currentCityLabel =
      this.deps.getPlayableCities().find((c) => c.id === city.id)?.label ?? city.title ?? 'All Cities';
    // A new look is for the city's next visit: choosing one never throws the run away.
    let lookText: string | undefined;
    if (supportsMuseumArch(city.id)) {
      const look = this.deps.getStageLook();
      lookText = `${stageLookLabel(look)}${(look === 'museum') === city.museumMode ? '' : ' (next visit)'}`;
    }
    return buildSettingsRows(this.deps.getComfortPrefs(), this.deps.isMuted(), currentCityLabel, lookText);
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
      // A4: suspend release-gating and hide pointer while headset system menu / blur is active.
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

    const updatePointedSelection = (slotCount: number) => {
      if (input.away) return;
      const pointed = hit && hit.buttonIndex >= 0 && hit.buttonIndex < slotCount ? hit.buttonIndex : -1;
      // Pointing moves the highlight when it reaches another button; resting on one leaves it to the stick.
      if (pointed !== this.pointed && pointed >= 0) this.selected = pointed;
      this.pointed = pointed;
    };

    const modeAtStart = this.mode;
    let cachedSettingsRows: SettingsRowSpec[] | null = null;
    let settingsRowsDirty = false;
    let cachedCityItems: CityPickerItem[] | null = null;

    if (modeAtStart === 'victory' && this.victoryVm) {
      const btns = this.victoryVm.buttons;
      updatePointedSelection(btns.length);
      if (!input.away) this.victoryRevealSec += input.dt;
      if (presses.navDir !== 0 && btns.length > 0) {
        this.selected = (this.selected + presses.navDir + btns.length) % btns.length;
      }
      let chosen: VictoryAction | null = null;
      if (presses.trigger && hit && hit.buttonIndex >= 0 && btns[hit.buttonIndex]) {
        chosen = btns[hit.buttonIndex].action;
      } else if (presses.a) {
        // A picks what is highlighted (the first button, until the stick or the pointer moves it).
        const picked = btns[this.selected] ?? btns[0];
        if (picked) chosen = picked.action;
      } else if (presses.b) {
        const secondaryBtn = btns.find((b) => b.id === 'secondary');
        if (secondaryBtn) chosen = secondaryBtn.action;
      } else if (presses.x) {
        const finaleBtn = btns.find((b) => b.id === 'finale');
        if (finaleBtn) chosen = finaleBtn.action;
      } else if (presses.y) {
        const viewBtn = btns.find((b) => b.id === 'view');
        if (viewBtn) chosen = viewBtn.action;
      }
      if (chosen) {
        if (input.presenting) this.deps.pulseUiTap();
        this.executeVictoryAction(chosen);
      }
    } else if (modeAtStart === 'settings' && city) {
      const rows = this.buildCurrentSettingsRows(city);
      cachedSettingsRows = rows;
      updatePointedSelection(rows.length);
      if (presses.navDir !== 0 && rows.length > 0) {
        this.selected = (this.selected + presses.navDir + rows.length) % rows.length;
      }
      const activateRow = (idx: number) => {
        const row = rows[idx];
        if (!row) return;
        if (input.presenting) this.deps.pulseUiTap();
        if (row.id === 'cities') {
          this.openCitySelector('settings');
        } else if (row.id === 'look') {
          this.deps.toggleAndSaveStageLook(city.id);
          settingsRowsDirty = true;
        } else if (row.id === 'turn') {
          const prefs = this.deps.getComfortPrefs();
          this.deps.applyComfortPrefs({ ...prefs, turnMode: cycleTurnMode(prefs.turnMode) });
          settingsRowsDirty = true;
        } else if (row.id === 'speed') {
          const prefs = this.deps.getComfortPrefs();
          this.deps.applyComfortPrefs({ ...prefs, speed: prefs.speed === 'gentle' ? 'cruise' : 'gentle' });
          settingsRowsDirty = true;
        } else if (row.id === 'sound') {
          this.deps.setMuted(!this.deps.isMuted());
          settingsRowsDirty = true;
        } else if (row.id === 'haptics') {
          const prefs = this.deps.getComfortPrefs();
          this.deps.applyComfortPrefs({ ...prefs, haptics: !prefs.haptics });
          settingsRowsDirty = true;
        } else if (row.id === 'resume') {
          this.close(true);
        }
      };
      if (presses.b) {
        if (input.presenting) this.deps.pulseUiTap();
        this.close(true);
      } else if (presses.trigger && hit && hit.buttonIndex >= 0) {
        activateRow(hit.buttonIndex);
      } else if (presses.a) {
        activateRow(this.selected);
      }
    } else if (modeAtStart === 'cities' && city) {
      const items = buildCityPickerItems(this.deps.getPlayableCities(), this.deps.getSave(), city.id);
      cachedCityItems = items;
      const slotCount = items.length + 1;
      updatePointedSelection(slotCount);
      if (presses.navDir !== 0 && slotCount > 0) {
        this.selected = (this.selected + presses.navDir + slotCount) % slotCount;
      }
      const leaveCities = () => {
        this.mode = this.citiesReturnMode;
        this.selected = 0;
        this.pointed = -1;
        this.guard.open(0.25);
        this.deps.onStateChange();
      };
      const activateSlot = (idx: number) => {
        if (idx === items.length) {
          if (input.presenting) this.deps.pulseUiTap();
          leaveCities();
          return;
        }
        const picked = items[idx];
        if (!picked) return;
        if (input.presenting) this.deps.pulseUiTap();
        if (picked.isCurrent && this.citiesReturnMode === 'settings') {
          this.close(true);
        } else if (this.deps.startCityTransition(picked.id)) {
          this.close(false);
        }
      };
      if (presses.b) {
        if (input.presenting) this.deps.pulseUiTap();
        leaveCities();
      } else if (presses.trigger && hit && hit.buttonIndex >= 0) {
        activateSlot(hit.buttonIndex);
      } else if (presses.a) {
        activateSlot(this.selected);
      }
    }

    // Paint whichever card is now active (immediately refreshes hitRects on sub-card transitions).
    const activeCity = this.deps.getCurrentCity();
    if (this.mode === 'victory' && this.victoryVm) {
      const reveal01 = reportCountUp(this.victoryRevealSec, input.reducedMotion);
      this.deps.card.showVictory(
        this.victoryVm,
        this.guard.armProgress,
        this.selected,
        pointer,
        reveal01,
        this.deps.isInSanctuary(),
      );
    } else if (this.mode === 'settings' && activeCity) {
      const rows =
        cachedSettingsRows && !settingsRowsDirty && modeAtStart === 'settings'
          ? cachedSettingsRows
          : this.buildCurrentSettingsRows(activeCity);
      this.deps.card.showSettings(rows, this.selected, pointer);
    } else if (this.mode === 'cities' && activeCity) {
      const items =
        cachedCityItems && modeAtStart === 'cities'
          ? cachedCityItems
          : buildCityPickerItems(this.deps.getPlayableCities(), this.deps.getSave(), activeCity.id);
      const finishes = this.deps.getMolarFinishes(this.deps.getSave());
      const earned = finishes.filter((f) => f !== 'empty').length;
      const pristine = finishes.filter((f) => f === 'pristine').length;
      const summary =
        earned > 0
          ? `5 Campaign Cities + Pulp Rescue  •  Starlight Sparkle: ${earned}/5 Cusps${pristine > 0 ? ` (${pristine} Pristine)` : ''}`
          : 'All 5 Campaign Cities + Emergency Pulp Rescue';
      this.deps.card.showCities(items, summary, this.selected, pointer);
    }
  }
}
