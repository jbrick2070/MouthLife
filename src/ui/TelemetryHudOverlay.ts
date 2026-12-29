import { BONUS_CITIES } from '../config/hostsAndHistory';
import { hydraInsignia } from './hydraInsignia';
import { getWorldDentalLesson } from '../config/dentalChart';
import {
  COACH_DONE_HINT_KEY,
  coachAdvance,
  coachApplies,
  coachCurrentStep,
  coachFinished,
  newCoachState,
  webCoachLines,
  type CoachEvent,
  type CoachState,
  type CoachStepId,
} from '../config/firstCityCoach';
import { uiTranslator } from '../i18n/uiTranslator';
import { controlActionName } from './controlsScreen';
import { DISTRICT_SEAL_CLEAN_RATIO, GUM_TENDER_THRESHOLD, PULP_RESCUE_WIN_CLEAN_RATIO, SURGE_MAX } from '../config/gameConfig';
import { findNearestZipMouth, groundUnder, sampleTerrainHeight, zipHeading } from '../engine/physics/CollisionSystem';
import * as diary from '../engine/diagnostics/testDiary';
import { FIXED_DT } from '../engine/ClockController';
import { DisposerBag, type EventBus } from '../engine/EventBus';
import type { InputManager } from '../engine/InputManager';
import type { PauseMenuGamepadCommand } from '../engine/pauseMenuGamepad';
import type { SaveSystem } from '../engine/persistence/SaveSystem';
import { readStageZoom } from '../engine/comfortPrefs';
import { isDepthZip, nextStageZoom, zipDeckClearance } from '../engine/render/brushCamera';
import type { SceneManager } from '../engine/render/SceneManager';
import type { WorldSession } from '../engine/sim/WorldSession';
import type { OverlayView, QualityTier, Vec2 } from '../engine/types';
import { PAGE_ZOOMED_CLASS } from '../engine/zoomGuard';
import {
  bindBottomSheetSwipeClose,
  bindFlossRing,
  buildTimerPill,
  clampToScreen,
  compactToastText,
  setTextHidingEmoji,
  reefArmorLabel,
  vaultGoal,
  formatZipPromptText,
  isCompactViewport,
  pauseKeyToggles,
  computeObjectiveBreadcrumb,
  compactObjectiveBreadcrumb,
  type ObjectiveInput,
  placeWorldCallout,
  shouldHintFlossMiss,
  shouldShowVirtualThumbPad,
  loadSeenHints,
  saveSeenHints,
  selectWayfinderTargets,
  shouldShowDiveIntroToast,
  findWayfinderLabelY,
  type ScreenBox,
  type WayfinderKind,
  zoneIndexAt,
  zoneSegmentFill,
} from './hudHelpers';
import {
  autoScrubPillHtml,
  autoScrubToastText,
  autoScrubToggleLabel,
  fkaLineHtml,
  fkaQuestion,
  leftShiftToggleLabel,
  runsOnMac,
  scrubOnPillHtml,
} from './controlsUi';
import { connectionToastPending, isControlsCaptureActive, isControlsScreenOpen, openControlsScreen, takeConnectionToast } from './ControlsOverlay';
import {
  acidPoolHint,
  reefBurstAction,
  deskFlossText,
  deskScanText,
  deskSurgeText,
  firstDiveHint,
  hudFullscreenHint,
  hudMoveHint,
  type LegendContext,
  legendContext,
  muteButtonLabel,
  objectiveKeys,
  pauseButtonLabel,
  surgeFullHint,
  surgeReadyCallout,
  tokenLabel,
  webControlTable,
  webPadFamily,
  zipReadyText,
} from './controlLabels';
import { legendScheme } from '../engine/controls/controlLegend';
import { webKeyLabels } from '../engine/controls/webKeyLabels';
import { isGraphicsFailureCardOpen } from './graphicsFailureCard';
import {
  FLOSS_ICON_SVG,
  HOME_ICON_SVG,
  leadIconHtml,
  muteLabelHtml,
  PAUSE_ICON_SVG,
  ZOOM_ICON_SVG,
  PLAY_ICON_SVG,
  SCAN_ICON_SVG,
  SOUND_OFF_ICON_SVG,
  SOUND_ON_ICON_SVG,
  STEER_ICON_SVG,
  SURGE_ICON_SVG,
} from './homeIcon';

// Short enough for the orbital approach on a small phone. Pause carries the full challenge.
const ARRIVAL_HINTS: Readonly<Record<string, string>> = {
  geyser_reef: 'Zip to either reef. Find a spring.',
  prism_vault: 'Look behind you after the drop!',
  lantern_canals: 'Zip down through the first lock.',
};

/** Must match the compact HUD media query in styles/main.css. */
const COMPACT_HUD_QUERY = '(max-width: 700px), (orientation: landscape) and (max-height: 520px)';

const FOCUSABLE_SEL =
  'button:not([disabled]), summary, input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Scan at rest: the round button's icon and label (a longer one on wide touch screens). */
const SCAN_IDLE_HTML = `<span class="act-icon">${SCAN_ICON_SVG}</span> <span class="act-label mob-hide">Dye Scan</span><span class="act-label mob-only">SCAN</span>`;

const steerLabelHtml = (on: boolean): string => `${STEER_ICON_SVG}<span>${on ? 'Steer: ON' : 'Steer: OFF'}</span>`;
/** The pause card's "Less Camera Motion", with its state in words: never colour alone. */
const cameraMotionLabelHtml = (on: boolean): string =>
  `<span>Less Camera Motion</span> <strong>${on ? '✓ On' : 'Off'}</strong>`;

/**
 * Every Pause button and toggle a controller can reach, in the sheet's order. The Mac's Full Keyboard
 * Access line (auto-scrub, Left Shift with its warning, "Why?") is included, so a controller reaches
 * the toggles it added. The volume sliders are left out (Left and Right move between controls), and
 * the duplicate Resume, the hidden quality button and the lesson's disclosure.
 */
export const PAUSE_GAMEPAD_TARGETS = [
  '#btn-pause-resume', '#btn-pause-restart', '#btn-pause-exit',
  '#btn-pause-controls', '#btn-pause-mute', '#btn-pause-steer',
  '#btn-pause-auto-scrub', '#btn-pause-left-shift', '#btn-pause-shift-confirm', '#btn-pause-shift-cancel',
  '#pause-fka-why', '#btn-pause-shake',
] as const;

function isVisiblePauseControl(el: HTMLElement | null): el is HTMLElement {
  return Boolean(el?.isConnected && !el.closest('[hidden], [inert], [aria-hidden="true"]')
    && el.getClientRects().length && el.ownerDocument.defaultView?.getComputedStyle(el).visibility === 'visible');
}

export interface HudAudioControls {
  isMuted: () => boolean;
  toggleMute: () => void;
  getMusicVolume: () => number;
  setMusicVolume: (v: number) => void;
  getSfxVolume: () => number;
  setSfxVolume: (v: number) => void;
  setPaused: (p: boolean) => void;
  isReducedMotion: () => boolean;
  toggleReducedMotion: () => void;
  restartDive: () => void;
}

const MAX_WAYFINDERS = 6;
const WAYFINDER_ICON: Record<WayfinderKind, string> = { site: '📍 Colony', crystal: '💎 Crystal', dome: '🛡️ Dome' };

type CalloutTone = 'mint' | 'gold' | 'rose' | 'violet' | 'cyan';

interface WorldCallout {
  el: HTMLElement;
  pilotRight?: boolean;
  combo?: boolean;
  placement?: 'dock' | 'lock' | 'east' | 'west' | 'pilot' | 'reef';
  wx: number;
  wy: number;
  wz: number;
  age: number;
  life: number;
  active: boolean;
}

const MAX_CALLOUTS = 10;

/** Missing pointer-up events must never leave a thumb or a floss ring engaged. */
export function bindStageFocus(
  page: EventTarget & { readonly visibilityState: string },
  host: EventTarget,
  hud: Pick<TelemetryHudOverlay, 'isPaused' | 'setPaused' | 'releaseHeldControls'>,
): () => void {
  const leave = () => {
    if (hud.isPaused()) hud.releaseHeldControls();
    else hud.setPaused(true);
  };
  const visibility = () => { if (page.visibilityState === 'hidden') leave(); };
  page.addEventListener('visibilitychange', visibility);
  host.addEventListener('blur', leave);
  return () => {
    page.removeEventListener('visibilitychange', visibility);
    host.removeEventListener('blur', leave);
  };
}

export class TelemetryHudOverlay implements OverlayView {
  private disposers = new DisposerBag();
  private container: HTMLElement | null = null;

  // Cached DOM refs for zero-GC 10Hz HUD updates
  private cleanOuterEl: HTMLElement | null = null;
  private cleanBarEl: HTMLElement | null = null;
  private objectiveEl: HTMLElement | null = null;
  /** The zone bar's segments (a city stage), each with its fill; empty for the rescue stage. */
  private zoneSegEls: HTMLElement[] = [];
  private zoneFillEls: HTMLElement[] = [];
  private zoneSegState: number[] = [];
  private cleanTextEl: HTMLElement | null = null;
  private phBadgeEl: HTMLElement | null = null;
  private sitesBadgeEl: HTMLElement | null = null;
  private scoreBadgeEl: HTMLElement | null = null;
  private districtRowEl: HTMLElement | null = null;
  private scanBtnEl: HTMLButtonElement | null = null;
  private scanNameEl: HTMLElement | null = null;
  private scanDescriptionEl: HTMLElement | null = null;
  private scanDeskBtnEl: HTMLButtonElement | null = null;
  private surgeBtnEl: HTMLButtonElement | null = null;
  private surgeDescriptionEl: HTMLElement | null = null;
  private surgeDeskBtnEl: HTMLButtonElement | null = null;
  private toastEl: HTMLElement | null = null;
  private qualityBtnEl: HTMLButtonElement | null = null;

  private toastTimerSec = 0;
  private reefNotice: 'burst' | 'advice' | null = null;
  // Time left on a move result sharing the status with reef advice.
  private reefResultSec = 0;
  private vaultNotice: 'hint' | 'impact' | 'reward' | null = null;
  private hudAccumSec = 0;

  // Floating 3D→2D world callouts & contextual Zip prompt
  private calloutLayer: HTMLElement | null = null;
  private callouts: WorldCallout[] = [];
  private zipPromptEl: HTMLElement | null = null;
  private zipDirection: number | null = null;
  private zipCrossed = false;
  private reefExit: Vec2 | null = null;
  private reefExitDistance = 0;
  private reefNoticeRect: DOMRect | null = null;
  private zipLanguageChanged = false;
  /** What the Zip prompt and the hotkey bar's Surge and Scan say now: they are redrawn only when it changes. */
  private zipTextShown = '';
  private surgeDeskTextShown = '';
  private scanDeskTextShown = '';
  private zipDestination: Vec2 | null = null;
  private zipScreenBox = { cx: 0, cy: 0, halfW: 0, halfH: 0, active: false };
  private frameOccupiedBoxes: ScreenBox[] = [];
  private steerHaloEl: HTMLElement | null = null;
  private flossRingEl: HTMLElement | null = null;
  private flossDeskBtnEl: HTMLElement | null = null;
  private thumbDeckEl: HTMLElement | null = null;
  private mechanicBadgeEl: HTMLElement | null = null;
  private readonly statsShown = new WeakMap<HTMLElement, string>();
  private steerBtnEl: HTMLButtonElement | null = null;
  private lastSynergy = 1;
  private acidCalloutCooldown = 0;
  private gumCalloutCooldown = 0;
  private epsCalloutCooldown = 0;
  private mutansCalloutCooldown = 0;
  private mutansPopCalloutCooldown = 0;
  private onboardingElapsed = 0;

  // Pause / audio / timer / wayfinders / hints
  private paused = false;
  /** The legends' keys and buttons (2.3c): the live table, layout, legend scheme and pad family. */
  private legend!: LegendContext;
  /** The hold-option pills as last shown (2.6), and the keyboard's auto-scrub the pause line last showed. */
  private autoPillShown = false;
  private kbmAutoShown = false;
  private scrubPillShown = false;
  private legendShown = '';
  private pauseSheetEl: HTMLElement | null = null;
  private pauseBtnEl: HTMLButtonElement | null = null;
  private zoomBtnEl: HTMLButtonElement | null = null;
  /** The city camera's zoom (1 or 2), as kept on this device; SceneManager reads the same at start. */
  private stageZoom = readStageZoom();
  private muteBtnEl: HTMLButtonElement | null = null;
  private lastFocusedBeforePause: HTMLElement | null = null;
  private controllerPauseFocus: HTMLElement | null = null;
  private timerEl: HTMLElement | null = null;
  private wayfinders: Array<{ el: HTMLElement; kind: WayfinderKind }> = [];
  private seenHints = loadSeenHints();
  private usedFloss = false;
  private usedSurge = false;
  /** The first-city coach (a new player's city 1 only); null when it does not apply or has finished. */
  private coach: CoachState | null = null;
  private coachStepShown: CoachStepId | null = null;
  private coachingShown = false;
  private lastSurgeReady = false;
  private keyHandler = (e: KeyboardEvent): void => {
    // The graphics-failure card is on top and final: its keys are its own, and the stage stays paused.
    if (isGraphicsFailureCardOpen()) return;
    if (e.isTrusted) this.clearControllerPauseFocus();
    if (this.paused && e.key === 'Tab' && this.pauseSheetEl) {
      const sheet = this.pauseSheetEl.querySelector<HTMLElement>('.modal-sheet');
      if (sheet) {
        const items = Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE_SEL));
        if (items.length > 0) {
          const first = items[0];
          const last = items[items.length - 1];
          const active = document.activeElement as HTMLElement | null;
          if (e.shiftKey) {
            if (!active || !sheet.contains(active) || active === first) {
              e.preventDefault();
              last.focus();
            }
          } else if (!active || !sheet.contains(active) || active === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
      return;
    }
    // The table's Pause keys (by physical key), and the pause sheet's fixed Esc.
    if (!pauseKeyToggles(e, e.target, this.paused, this.input.keyAction(e.code))) return;
    if (e.code === 'Escape') e.preventDefault();
    this.setPaused(!this.paused);
  };
  /**
   * A mouse click leaves keyboard focus on the HUD button, so the next Space press would press that
   * button again instead of scrubbing. Drop focus after mouse clicks only (keyboard users keep it).
   */
  private clickFocusHandler = (e: MouseEvent): void => {
    if (e.detail === 0) return;
    const target = e.target instanceof Element ? e.target.closest('button') : null;
    if (target && !target.closest('[role="dialog"]') && document.activeElement === target) {
      (target as HTMLElement).blur();
    }
  };
  private resizeHandler = (): void => {
    this.compactScreen = null;
    this.stripMargin = null;
    this.labelSizes = new WeakMap();
    this.syncThumbPadVisibility();
    const label = this.touchScanLabel();
    if (this.scanNameEl && this.scanNameShown !== label) {
      this.scanNameShown = label;
      // Replace the text node so the translator tracks the new layout's source text.
      this.scanNameEl.textContent = label;
    }
  };

  /** The full goal line (with its how-to); a phone's HUD may show a short one, the pause card never. */
  private fullObjectiveText = '';

  /**
   * Read once per resize, not per call: the HUD asks several times every tenth of a second, right
   * after writing styles, and reading the window's size then makes the browser lay the page out.
   */
  private compactScreen: boolean | null = null;
  private stripMargin: number | null = null;

  /**
   * Where the top bar and the bottom deck are, read once at the start of each HUD frame, before the
   * frame writes any styles. Reading them later, after a write, made the browser lay the whole page
   * out again, several times a frame (a Pixel 8a, December 2026).
   */
  private frameBounds = {
    w: 1, h: 1, hudBottom: 0, stripLeft: 0, stripRight: 0, stripBottom: 0,
    cornerBottom: 0, deckTop: 1, keysTop: 1, sideInset: 0,
  };
  /**
   * Each floating label's size, read again only when its text or look changes. The key holds the
   * label's text as shown, so a translation swapped in after the first read is measured again, and
   * a resize forgets every size (a new screen can change the fonts).
   */
  private labelSizes = new WeakMap<HTMLElement, { key: string; w: number; h: number }>();

  /** Already measured before drawing the HUD. The landing ring must leave this row clear. */
  get stageDeckTop(): number { return this.frameBounds.deckTop; }

  /** The shortcut row can span the lane between the thumb controls. */
  get stageKeysTop(): number { return this.frameBounds.keysTop; }

  /** Exclude temporary toasts so a notification never moves the camera. */
  get stageHudBottom(): number { return this.frameBounds.stripBottom; }

  private measureFrameBounds(): void {
    const b = this.frameBounds;
    b.w = Math.max(1, window.innerWidth);
    b.h = Math.max(1, window.innerHeight);
    b.hudBottom = this.measureTopClearanceBottom();
    b.deckTop = this.measureBottomDeckTop();
  }

  /** A label's size; it is measured (which may lay the page out) only when `key` changes. */
  private labelSize(el: HTMLElement, key: string, fallbackW: number, fallbackH: number): { w: number; h: number } {
    const known = this.labelSizes.get(el);
    if (known && known.key === key) return known;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w <= 0 || h <= 0) return { w: fallbackW, h: fallbackH };
    const size = { key, w, h };
    this.labelSizes.set(el, size);
    return size;
  }

  private isCompactScreen(): boolean {
    if (typeof window === 'undefined') return false;
    if (this.compactScreen === null) {
      this.compactScreen = isCompactViewport(window.innerWidth, window.innerHeight);
    }
    return this.compactScreen;
  }

  private touchScanLabel(): string {
    return window.matchMedia(COMPACT_HUD_QUERY).matches ? 'SCAN' : 'Dye Scan';
  }

  /** A phone-sized screen or a touch screen: tips talk about buttons, never keys. */
  private isTouchUi(preferCompact = true): boolean {
    return (preferCompact && this.isCompactScreen()) || this.input.isCoarsePointer() || this.input.hasSeenTouch();
  }

  /**
   * Auto-scrub for the legend's class (DESIGN-212 §2.2a): the controller's mode under the pad legend,
   * the keyboard and mouse mode otherwise. The move hint and the "Auto-scrub on" pill read it.
   */
  private legendScrubAuto(legend: LegendContext = this.legend): boolean {
    return legend.scheme === 'pad' ? (this.input.isPadScrubWhileMoving?.() ?? false) : this.input.isScrubWhileMoving();
  }

  /**
   * The "Auto-scrub on" pill shows: auto-scrub is on for the legend's class, and the touch legend is not
   * in use (touch already scrubs while it moves, so the pill would mean nothing there; DESIGN-212 §2.1).
   */
  private autoScrubPillOn(): boolean {
    return !this.isTouchUi() && this.legendScrubAuto();
  }

  private releaseThumbPad: (() => void) | null = null;
  private releaseFlossRing: (() => void) | null = null;
  private touchPadSynced = false;
  /** What the round Scan / Surge buttons last showed (the page translator rewrites their text). */
  private scanHtmlShown = '';
  private cleanPctShown = -1;
  private timerTextShown = '';
  private surgeLabelShown = '';
  private scanNameShown = '';
  private scanDescriptionSec = -1;
  private surgeDescriptionPct = -1;

  private syncThumbPadVisibility(): void {
    if (!this.thumbDeckEl) return;
    const touch = this.input.isCoarsePointer() || this.input.hasSeenTouch();
    const showPad = shouldShowVirtualThumbPad({
      pointerSteerEnabled: this.input.isPointerSteerEnabled(),
      compactViewport: this.isCompactScreen(),
      coarsePointer: touch,
    });
    // On a wide screen the stick joins the desktop button bar whenever it is shown (see main.css):
    // a touch laptop, or Steer OFF with a mouse, as the toast after the Steer button promises.
    this.thumbDeckEl.classList.toggle('pad-hidden', !showPad);
  }

  constructor(
    private readonly mode: 'ARCADE' | 'PULP_RESCUE',
    private readonly bus: EventBus,
    private readonly session: WorldSession,
    private readonly input: InputManager,
    private readonly sceneMgr: SceneManager,
    private readonly saveSys: SaveSystem,
    private readonly onExitToHub: () => void,
    private readonly audio?: HudAudioControls
  ) {}

  isPaused(): boolean {
    return this.paused;
  }

  /**
   * A thumb on the stick and a finger on the Floss ring let go, without steering or flossing any
   * more. Called on pause, when the page is hidden, when the window loses focus, when the Android
   * app goes to the background and when the HUD goes away: after none of those is the page sure
   * to be told that the finger lifted.
   */
  releaseHeldControls(): void {
    this.releaseThumbPad?.();
    this.releaseFlossRing?.();
  }

  setPaused(p: boolean): void {
    if (p === this.paused) return;
    diary.stagePause(p);
    if (p) {
      this.lastFocusedBeforePause =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    this.paused = p;
    this.input.pauseGamepadGameplay();
    this.clearControllerPauseFocus();
    this.audio?.setPaused(p);
    this.pauseBtnEl?.setAttribute('aria-expanded', p ? 'true' : 'false');
    if (this.pauseSheetEl) this.pauseSheetEl.style.display = p ? '' : 'none';
    if (p) {
      if (this.toastEl?.classList.contains('hud-arrival')) this.showToast('');
      this.releaseHeldControls();
      // Resume requires a fresh key press or touch on the tooth.
      this.input.releaseAllInput();
      this.input.setVirtualMove(0, 0, false);
      this.input.setVirtualScrubHeld(false);
      if (this.audio && this.pauseSheetEl) {
        const mus = this.pauseSheetEl.querySelector<HTMLInputElement>('#pause-music');
        const sfx = this.pauseSheetEl.querySelector<HTMLInputElement>('#pause-sfx');
        if (mus) mus.value = String(Math.round(this.audio.getMusicVolume() * 100));
        if (sfx) sfx.value = String(Math.round(this.audio.getSfxVolume() * 100));
      }
      this.syncMuteLabels();
      this.syncMotionLabels();
      this.showPauseShiftWarning(false);
      this.refreshStats();
      // The pause card always shows the full goal, even when the phone HUD shows the short one.
      const objective = this.fullObjectiveText || this.container?.querySelector('#hud-objective')?.textContent;
      const pauseObjective = this.pauseSheetEl?.querySelector('#pause-objective');
      if (pauseObjective) pauseObjective.textContent = objective ?? '';
      this.pauseSheetEl?.querySelector<HTMLElement>('#btn-pause-resume')?.focus();
    } else {
      if (this.lastFocusedBeforePause && this.lastFocusedBeforePause.isConnected) {
        this.lastFocusedBeforePause.focus();
      }
      this.lastFocusedBeforePause = null;
      // A hidden pause control can keep focus until the browser updates layout.
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.pauseSheetEl?.contains(active)) active.blur();
    }
  }

  private availablePauseGamepadTargets(): Array<HTMLElement | null> {
    return PAUSE_GAMEPAD_TARGETS.map((selector) => {
      const button = this.pauseSheetEl?.querySelector<HTMLElement>(selector);
      if (!button || !isVisiblePauseControl(button) || button.matches(':disabled, [aria-disabled="true"]')) return null;
      return button;
    });
  }

  private clearControllerPauseFocus(): void {
    this.controllerPauseFocus?.classList.remove('controller-pause-focus');
    this.controllerPauseFocus = null;
  }

  private focusPauseGamepadTarget(target: HTMLElement): void {
    this.clearControllerPauseFocus();
    this.controllerPauseFocus = target;
    target.classList.add('controller-pause-focus');
    target.focus();
  }

  openPauseFromGamepad(): void {
    this.setPaused(true);
    const resume = this.availablePauseGamepadTargets()[0];
    if (resume) this.focusPauseGamepadTarget(resume);
  }

  handlePauseGamepad(command: PauseMenuGamepadCommand): void {
    const sheet = this.pauseSheetEl;
    if (!this.paused || !isVisiblePauseControl(sheet)) return;
    if (command === 'resume') {
      this.setPaused(false);
      return;
    }

    const targets = this.availablePauseGamepadTargets();
    const active = sheet.ownerDocument.activeElement;
    const index = targets.findIndex((target) => target && target === active);
    if (index < 0) {
      if (targets[0]) this.focusPauseGamepadTarget(targets[0]);
      return;
    }
    const focused = targets[index];
    if (!focused) return;
    if (command === 'confirm') {
      focused.click();
      return;
    }

    const inDirection = command === 'next' ? targets.slice(index + 1) : targets.slice(0, index).reverse();
    this.focusPauseGamepadTarget(inDirection.find((target) => target !== null) ?? focused);
  }

  private toggleMuteUi(): void {
    this.audio?.toggleMute();
    this.syncMuteLabels();
  }

  private syncMuteLabels(): void {
    const muted = this.audio?.isMuted() ?? false;
    if (this.muteBtnEl) {
      this.muteBtnEl.innerHTML = muted ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG;
      this.muteBtnEl.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
    const sheetMute = this.container?.querySelector<HTMLButtonElement>('#btn-pause-mute');
    if (sheetMute) {
      sheetMute.innerHTML = muteLabelHtml(muted);
      sheetMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
      sheetMute.classList.toggle('btn-primary', !muted);
    }
  }

  private syncMotionLabels(): void {
    const on = this.audio?.isReducedMotion() ?? this.sceneMgr.isReducedMotion();
    const sheetShake = this.container?.querySelector<HTMLButtonElement>('#btn-pause-shake');
    if (sheetShake) {
      sheetShake.innerHTML = cameraMotionLabelHtml(on);
      sheetShake.setAttribute('aria-pressed', on ? 'true' : 'false');
      sheetShake.classList.toggle('btn-primary', on);
    }
  }

  /** Tells the coach what the player just did; retires it for good once it has nothing left to teach. */
  private coachSaw(event: CoachEvent): void {
    if (!this.coach) return;
    this.coach = coachAdvance(this.coach, event);
    if (coachFinished(this.coach)) this.retireCoach();
  }

  private retireCoach(): void {
    if (!this.coach) return;
    this.coach = null;
    this.seenHints.add(COACH_DONE_HINT_KEY);
    saveSeenHints(this.seenHints);
  }

  /** The coach's step to show now (null: the stage's own goal line). */
  private coachStepNow(surgeReady: boolean): CoachStepId | null {
    if (!this.coach) return null;
    const cart = this.session.cartridge;
    const mouth = this.session.probeZip ? null : findNearestZipMouth(this.session.probePos, cart.interdentalAlleys, cart.wallBoxes);
    // "Floss through the gap" only where a cast will really zip, never beside "Closer to Zip".
    return coachCurrentStep(this.coach, { surgeReady, nearGap: Boolean(mouth && mouth.blockedToWalking && mouth.inZipRange) });
  }

  private maybeHint(key: string, msg: string): void {
    if (this.seenHints.has(key)) return;
    this.seenHints.add(key);
    saveSeenHints(this.seenHints);
    const dome = key === 'eps' && this.session.cartridge?.hostId === 'prism_vault';
    this.showToast(msg, 4.2, dome);
    if (dome) this.vaultNotice = 'hint';
  }

  mount(root: HTMLElement): void {
    // A Controls press from before this stage is not this stage's.
    this.input.takeControlsOverlayRequest?.();
    this.stripMargin = null;
    this.container = document.createElement('div');
    const host = this.mode === 'ARCADE' ? this.session.cartridge?.hostId : undefined;
    this.container.className = 'hub-shell';
    if (host === 'geyser_reef') this.container.className += ' reef-stage';
    if (host === 'lantern_canals') this.container.className += ' canal-stage';
    if (host === 'prism_vault') this.container.className += ' vault-stage';
    root.appendChild(this.container);

    this.legend = this.legendNow();
    const titleLabel = this.worldTitleLabel();
    this.scanNameShown = this.touchScanLabel();
    this.scanDescriptionSec = -1;
    this.surgeDescriptionPct = -1;

    // A city stage shows one bar segment per zone, as wide as its zone, left to right.
    const zones = this.mode === 'PULP_RESCUE' ? [] : this.session.cartridge.districts;
    const zoneSegments =
      zones.length > 1
        ? zones
            .map((d) => {
              const width = Math.max(1, d.bounds.maxX - d.bounds.minX);
              return `<div class="zone-seg" style="flex-grow:${width.toFixed(1)};"><div class="zone-fill"></div></div>`;
            })
            .join('')
        : '';

    this.container.innerHTML = `
      <div class="hud-top glass-card ui-interactive${zoneSegments ? ' has-zone-bar' : ''}${this.session.hydraII ? ' hydra-ii' : ''}">
        <div class="row-between hud-top-row">
          <div class="hud-nav">
            <button type="button" id="btn-hud-exit" class="btn btn-sm btn-home" aria-label="Exit to Hub" title="Exit to Hub">${HOME_ICON_SVG}<span class="btn-home-label">Hub</span></button>
            <button
              type="button"
              id="btn-hud-pause"
              class="btn btn-sm btn-icon btn-pause"
              aria-label="${pauseButtonLabel(this.legend)}"
              aria-expanded="false"
              title="${pauseButtonLabel(this.legend)}"
            >${PAUSE_ICON_SVG}</button>
            <button
              type="button"
              id="btn-hud-zoom"
              class="btn btn-sm btn-zoom"
              aria-labelledby="hud-zoom-name hud-zoom-level"
              title="Camera zoom"
            >${ZOOM_ICON_SVG}<span id="hud-zoom-name" class="sr-only">Camera zoom</span><span id="hud-zoom-level" class="hud-zoom-level"></span></button>
          </div>
          <div class="row-wrap hud-telemetry-pills">
            <strong class="hud-world-title">${titleLabel}</strong>
            <span id="hud-ph" class="pill-badge">✓ pH 7.0</span>
            <span id="hud-sites" class="pill-badge">Sites 0/${this.session.sites.length}</span>
            <span id="hud-mechanic" class="pill-badge" style="display:none;"></span>
            <span id="hud-timer" class="pill-badge hud-timer-pill">⏱ 0:00</span>
          </div>
          <div class="row-wrap hud-action-pills">
            <span id="hud-score" class="pill-badge">1.0x • 0</span>
            <button type="button" id="btn-hud-quality" class="btn btn-sm" hidden style="display:none" aria-label="Change Graphics Quality" title="Change Graphics Quality (slower devices)">
              ${this.formatQualityLabel()}
            </button>
            <button
              type="button"
              id="btn-hud-steer"
              class="btn btn-sm"
              aria-pressed="${this.input.isPointerSteerEnabled() ? 'true' : 'false'}"
              title="Turn drag-to-steer on or off"
            >
              ${steerLabelHtml(this.input.isPointerSteerEnabled())}
            </button>
            <button
              type="button"
              id="btn-hud-mute"
              class="btn btn-sm btn-icon"
              aria-label="${muteButtonLabel(this.legend)}"
              aria-pressed="${(this.audio?.isMuted() ?? false) ? 'true' : 'false'}"
              title="${muteButtonLabel(this.legend)}"
            >${this.audio?.isMuted() ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG}</button>
          </div>
        </div>

        <div class="row-between hud-progress-row">
          <span id="hud-clean-pct" style="font-size:0.78rem;font-weight:700;min-width:64px;">${this.cleanText(0)}</span>
          <div
            id="hud-clean-progress"
            class="clean-progress-outer${zoneSegments ? ' zone-bar' : ''}"
            role="progressbar"
            aria-label="Enamel Cleanliness"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow="0"
          >
            ${zoneSegments || '<div id="hud-clean-bar" class="clean-progress-inner" style="width:0%;"></div>'}
          </div>
          <div id="hud-districts" class="row-wrap" style="font-size:0.72rem;"></div>
        </div>
        <div id="hud-objective" class="hud-objective" role="status" aria-live="off"></div>
        ${autoScrubPillHtml(this.autoScrubPillOn())}
        ${scrubOnPillHtml(false)}
      </div>

      <div id="hud-toast" class="hud-toast" role="status" aria-live="polite" data-no-translate style="opacity:0;"></div>

      <div class="hud-bottom">
        <div class="desktop-hotkey-bar glass-card ui-interactive">
          <span class="pill-badge" id="hud-move-hint">${hudMoveHint(this.legend, this.legendScrubAuto() ? 'auto' : 'hold')}</span>
          <span class="pill-badge" id="hud-fullscreen-hint"${hudFullscreenHint(this.legend) === null ? ' hidden' : ''}>${hudFullscreenHint(this.legend) ?? ''}</span>
          <button type="button" id="btn-desk-floss" class="btn btn-sm">${leadIconHtml(deskFlossText(this.legend))}</button>
          <button type="button" id="btn-desk-surge" class="btn btn-sm">${leadIconHtml(deskSurgeText(this.legend, 0))}</button>
          <button type="button" id="btn-desk-scan" class="btn btn-sm">${leadIconHtml(deskScanText(this.legend, 0))}</button>
        </div>

        <div class="thumb-deck">
          <div id="pad-move" class="virtual-pad ui-interactive" aria-hidden="true">
            <div id="pad-knob" class="virtual-knob">SCRUB</div>
          </div>

          <div class="actuator-cluster ui-interactive">
            <div class="row-wrap actuator-secondary-row">
              <button type="button" id="btn-mob-scan" class="btn btn-sm" aria-labelledby="hud-scan-name" aria-describedby="hud-scan-description">${SCAN_IDLE_HTML}</button>
              <button type="button" id="btn-mob-surge" class="btn btn-sm" aria-label="Surge" aria-describedby="hud-surge-description">${SURGE_ICON_SVG}<span>Surge 0%</span></button>
              <span id="hud-scan-name" hidden>${this.scanNameShown}</span>
              <span id="hud-scan-description" hidden data-no-translate></span>
              <span id="hud-surge-description" hidden data-no-translate></span>
            </div>
            <button
              type="button"
              id="ring-floss"
              class="floss-ring"
              aria-label="Floss and Floss Zip"
              title="Tap or drag to aim Floss"
            >
              <span class="act-icon mob-only">${FLOSS_ICON_SVG}</span>
              <span class="act-label mob-only">FLOSS</span>
              <span class="act-icon mob-hide">${FLOSS_ICON_SVG}</span>
              <span class="mob-hide">FLOSS</span>
              <span class="floss-sub" style="font-size:0.62rem;opacity:0.8;">TAP / AIM</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.cleanOuterEl = this.container.querySelector('#hud-clean-progress');
    this.cleanBarEl = this.container.querySelector('#hud-clean-bar');
    this.objectiveEl = this.container.querySelector('#hud-objective');
    this.zoneSegEls = Array.from(this.container.querySelectorAll<HTMLElement>('#hud-clean-progress .zone-seg'));
    this.zoneFillEls = this.zoneSegEls.map((el) => el.firstElementChild as HTMLElement);
    this.zoneSegState = this.zoneSegEls.map(() => -1);
    this.cleanPctShown = -1;
    this.timerTextShown = '';
    this.cleanTextEl = this.container.querySelector('#hud-clean-pct');
    this.phBadgeEl = this.container.querySelector('#hud-ph');
    this.sitesBadgeEl = this.container.querySelector('#hud-sites');
    this.scoreBadgeEl = this.container.querySelector('#hud-score');
    this.districtRowEl = this.container.querySelector('#hud-districts');
    this.scanBtnEl = this.container.querySelector('#btn-mob-scan');
    this.scanNameEl = this.container.querySelector('#hud-scan-name');
    this.scanDescriptionEl = this.container.querySelector('#hud-scan-description');
    this.scanDeskBtnEl = this.container.querySelector('#btn-desk-scan');
    this.surgeBtnEl = this.container.querySelector('#btn-mob-surge');
    this.surgeDescriptionEl = this.container.querySelector('#hud-surge-description');
    this.surgeDeskBtnEl = this.container.querySelector('#btn-desk-surge');
    this.toastEl = this.container.querySelector('#hud-toast');
    this.qualityBtnEl = this.container.querySelector('#btn-hud-quality');
    this.flossRingEl = this.container.querySelector('#ring-floss');
    this.flossDeskBtnEl = this.container.querySelector('#btn-desk-floss');
    this.thumbDeckEl = this.container.querySelector('.thumb-deck');
    this.mechanicBadgeEl = this.container.querySelector('#hud-mechanic');
    this.steerBtnEl = this.container.querySelector('#btn-hud-steer');
    this.muteBtnEl = this.container.querySelector('#btn-hud-mute');
    this.pauseBtnEl = this.container.querySelector('#btn-hud-pause');
    this.zoomBtnEl = this.container.querySelector('#btn-hud-zoom');
    this.syncZoomUi();
    this.timerEl = this.container.querySelector('#hud-timer');
    this.syncThumbPadVisibility();
    this.buildPauseSheet();
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('resize', this.resizeHandler);
    this.disposers.add(bindStageFocus(document, window, this));
    this.container.addEventListener('click', this.clickFocusHandler);

    // Callout layer sits above the canvas but outside the flex HUD flow
    this.calloutLayer = document.createElement('div');
    this.calloutLayer.className = 'callout-layer';
    root.appendChild(this.calloutLayer);
    for (let i = 0; i < MAX_CALLOUTS; i++) {
      const el = document.createElement('div');
      el.className = 'world-callout';
      el.style.opacity = '0';
      this.calloutLayer.appendChild(el);
      this.callouts.push({ el, wx: 0, wy: 0, wz: 0, age: 0, life: 1, active: false });
    }
    this.zipPromptEl = document.createElement('div');
    this.zipPromptEl.className = 'zip-prompt';
    this.zipDirection = null;
    this.zipCrossed = false;
    this.reefExit = null;
    this.zipTextShown = zipReadyText(this.legend);
    this.zipPromptEl.innerHTML = leadIconHtml(this.zipTextShown);
    this.zipPromptEl.style.opacity = '0';
    this.zipPromptEl.setAttribute('role', 'button');
    this.zipPromptEl.style.pointerEvents = 'none';
    this.zipPromptEl.ariaHidden = 'true';
    this.zipPromptEl.setAttribute('aria-label', 'Zip floss through the gap between teeth');
    this.zipPromptEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.input.triggerVirtualFloss(null);
    });
    // Assistive technology can activate the ready direction prompt with a click alone.
    // A real tap already fired on pointerdown and has a nonzero click count.
    this.zipPromptEl.addEventListener('click', (event) => {
      if (event.detail === 0 && this.zipDirection !== null && this.zipPromptEl?.style.pointerEvents === 'auto') {
        this.input.triggerVirtualFloss(null);
      }
    });
    this.calloutLayer.appendChild(this.zipPromptEl);
    this.steerHaloEl = document.createElement('div');
    this.steerHaloEl.className = 'steer-halo';
    this.calloutLayer.appendChild(this.steerHaloEl);
    for (let i = 0; i < MAX_WAYFINDERS; i++) {
      const el = document.createElement('div');
      el.className = 'wayfinder-pill';
      el.style.opacity = '0';
      this.calloutLayer.appendChild(el);
      this.wayfinders.push({ el, kind: 'site' });
    }

    this.bindControls();
    this.bindBusEvents();
    const world1Done = Boolean(this.saveSys.getSave().worlds.world_1?.completed);
    this.coach = coachApplies(
      this.session.cartridge.id,
      this.mode === 'PULP_RESCUE' ? 'PULP_RESCUE' : 'ARCADE',
      world1Done,
      this.seenHints
    )
      ? newCoachState()
      : null;
    this.refreshStats();
    this.lastSynergy = this.session.scoring.getSynergyMultiplier();

    const blurb = this.session.cartridge.challengeBlurb;
    if (this.toastEl && this.session.hydraII && this.writeArrival(this.toastEl)) {
      this.toastEl.classList.add('hud-arrival');
      this.toastEl.style.opacity = '1';
      this.toastTimerSec = 4.2;
    } else if (blurb && shouldShowDiveIntroToast(this.mode, this.session.cartridge.id, world1Done)) {
      // Translated before the icon is put in front: a line that starts with a number
      // ("90 seconds: ...") is not recognised behind an icon.
      this.showToast(`🎯 ${uiTranslator.t(blurb)}`, 4.2);
    }
  }

  /** A late language load can redraw the two layouts without restarting the flight or timer. */
  private writeArrival(toast: HTMLElement): boolean {
    const { id, challengeBlurb } = this.session.cartridge;
    const stop = BONUS_CITIES.find((city) => city.worldId === id);
    if (!stop || !challengeBlurb || !ARRIVAL_HINTS[stop.id]) return false;
    // Keep one polite status. A real event replaces the entire arrival, including the ship.
    const worlds = this.saveSys.getSave().worlds;
    const clears = BONUS_CITIES.filter(({ worldId }) => worlds[worldId]?.completed).map(({ worldId }) => worldId);
    const badge = document.createElement('span');
    badge.innerHTML = hydraInsignia(clears);
    const city = document.createElement('strong');
    city.textContent = uiTranslator.t(stop.city);
    const hint = document.createElement('span');
    hint.className = 'arrival-hint';
    hint.textContent = uiTranslator.t(ARRIVAL_HINTS[stop.id]);
    const detail = document.createElement('span');
    detail.className = 'arrival-detail';
    detail.textContent = uiTranslator.t(challengeBlurb);
    toast.replaceChildren(badge, city, hint, detail);
    toast.dataset.arrivalHost = this.session.cartridge.hostId;
    toast.style.setProperty('--arrival-accent', stop.hostAccentHex);
    return true;
  }

  /** Spawns a crisp floating callout anchored to a world position (rises & fades). */
  spawnCallout(text: string, pos: Vec2, tone: CalloutTone = 'mint', life = 1.25, yOffset = 1.6, placement?: WorldCallout['placement'] | 'combo'): void {
    // translate first, then shorten: the shortened English is not in the language files
    const displayMsg = compactToastText(uiTranslator.t(text), this.isTouchUi());
    // The newest multiplier replaces the old one, never the Surge gain.
    const advanceCombo = placement === 'combo' && (this.narrowVault || this.reefArcade);
    const slot =
      this.callouts.find((c) => c.active && (
        (placement === 'dock' && c.placement === 'dock') ||
        (advanceCombo && c.combo) ||
        c.el.textContent === displayMsg
      )) ??
      this.callouts.find((c) => !c.active) ??
      this.callouts.reduce((a, b) => (a.age > b.age ? a : b));
    const cart = this.session.cartridge;
    slot.active = true;
    slot.combo = placement === 'combo';
    slot.placement = placement === 'combo' ? (this.reefArcade ? 'reef' : 'pilot') : placement;
    slot.pilotRight = placement === 'east';
    const pilot = slot.placement === 'reef' || (slot.placement === 'pilot' && this.usesPilotStack);
    if (slot.placement === 'reef') {
      // Separate the Surge gain from its multiplier. On phones the
      // landing side has the most room. On tablets the wing banks
      // through that corner, so put the longer gain on the takeoff side.
      const zip = this.session.probeZip;
      if (zip) {
        const gainRight = this.isCompactScreen() ? zip.to.x > zip.from.x : zip.to.x < zip.from.x;
        slot.pilotRight = slot.combo ? !gainRight : gainRight;
      } else {
        slot.pilotRight = pos.x < cart.worldWidth / 2;
      }
    } else if (pilot) {
      // Start a zip combo on the landing side, away from the return ring.
      // Between gates, keep new gains together with the existing stack.
      const zip = this.session.probeZip;
      slot.pilotRight = zip ? zip.to.x > zip.from.x : this.zipDestination
        ? this.zipDestination.x < pos.x
        : this.callouts.some(c => c !== slot && c.active && c.placement === 'pilot' && c.pilotRight);
    }
    slot.age = 0;
    slot.life = this.isCompactScreen() ? Math.min(life, 1.05) : life;
    slot.wx = pos.x;
    slot.wz = pos.z;
    slot.wy = (cart ? sampleTerrainHeight(cart, pos.x, pos.z) : 0.5) + yOffset;
    slot.el.textContent = displayMsg;
    slot.el.className = `world-callout tone-${tone}` + (pilot ? ' pilot-feedback' : '') + (pilot && slot.combo ? ' combo-feedback' : '');
  }

  /** The first cut at Star Dock opens a clear line to the still-unrestored gem. */
  private dockGem(minAhead = 3.5): Vec2 | null {
    const { cartridge, probePos, sites } = this.session;
    if (cartridge?.hostId !== 'prism_vault' || this.mode !== 'ARCADE') return null;
    const site = sites[0];
    if (!site || site.restored || probePos.z - site.pos.z < minAhead || Math.abs(probePos.x - site.pos.x) > 3) return null;
    return site.pos;
  }

  /** Keep the approach clear until the brush has swept past the gem. */
  private dockGemBox(): ScreenBox | null {
    const gem = this.dockGem(-0.75);
    if (!gem) return null;
    const y = sampleTerrainHeight(this.session.cartridge, gem.x, gem.z);
    const far = this.sceneMgr.worldToScreen(gem.x - 0.65, y + 1, gem.z - 0.4);
    const near = this.sceneMgr.worldToScreen(gem.x + 0.65, y, gem.z + 0.55);
    if (!far.visible || !near.visible) return null;
    return {
      cx: (far.x + near.x) / 2, cy: (far.y + near.y) / 2,
      halfW: (near.x - far.x) / 2 + 4, halfH: (near.y - far.y) / 2 + 3,
    };
  }

  // Keep the small landscape layout in sync with the Vault HUD in main.css.
  private get compactVault(): boolean {
    const { w, h } = this.frameBounds;
    return this.session.cartridge?.hostId === 'prism_vault' && w > h && w >= 464 && w <= 700 && h <= 520;
  }

  private get narrowVault(): boolean {
    return this.frameBounds.w < 500 && this.compactVault && this.mode === 'ARCADE';
  }

  private get reefArcade(): boolean {
    return this.mode === 'ARCADE' && this.session.cartridge?.hostId === 'geyser_reef';
  }

  private get usesPilotStack(): boolean {
    const host = this.session.cartridge?.hostId;
    return this.mode === 'ARCADE' && (host === 'prism_vault' || host === 'lantern_canals');
  }

  // In portrait only the enlarged Vault tablet layout reserves a row
  // below the meter. Use the measured layout so rotation, standard text
  // and split-screen play follow the same rules as the status card.
  private get vaultTablet(): boolean {
    return this.session.cartridge?.hostId === 'prism_vault' &&
      this.frameBounds.w <= this.frameBounds.h && (this.stripMargin ?? 0) > 0;
  }

  /** The return ring can sweep through the corner as the camera catches
   * up. Allow a little room around the rim for the next frame of travel. */
  private landingBox(exit: Vec2): ScreenBox {
    const y = groundUnder(this.session.cartridge, exit.x, exit.z, 0.6) + 0.35;
    const centre = this.sceneMgr.worldToScreen(exit.x, y, exit.z);
    const edge = this.sceneMgr.worldToScreen(exit.x + 0.7, y, exit.z);
    const radius = Math.abs(edge.x - centre.x) + 4;
    return { cx: centre.x, cy: centre.y, halfW: radius, halfH: radius };
  }

  /** Only reserve the acid advice where it actually sits. In a shallow
   * window a second full row would push the return tap onto the wing. */
  private reefTop(cx: number, halfW: number): number {
    const notice = this.reefNoticeRect;
    return notice && (cx + halfW < notice.left || cx - halfW > notice.right)
      ? this.frameBounds.stripBottom : this.frameBounds.hudBottom;
  }

  /** Keep the centre clear on a climb or return. A full column can spill
   * to the opposite side before falling back to the world position. */
  private pilotSlot(c: WorldCallout, width: number, height: number, occupied: ScreenBox[]) {
    const { stripLeft, hudBottom, deckTop, w } = this.frameBounds;
    // Reserve space for the animation. On the narrowest screens
    // feedback grows to full size without overshooting the safe area.
    const extent = this.narrowVault ? 0.5 : 0.55;
    const halfW = width * extent, halfH = height * extent;
    const margin = Math.max(10, stripLeft, this.frameBounds.sideInset ?? 0);
    // Use the bank opposite the room where the reward was earned.
    // Keeping the original side of the drop avoids jumping between
    // the top and bottom corners as the ship turns.
    const reef = c.placement === 'reef';
    const above = this.vaultTablet && c.wz >= 16;
    const anchor = { cx: margin + halfW, cy: reef ? 0 : above ? hudBottom : deckTop, halfW, halfH };
    if (anchor.cx + halfW > w - margin) return null;
    // On a wide display the gap count and reward fit side by side.
    // A second row would meet the wing during a fast bank.
    const notice = reef && !this.reefNotice && this.reefNoticeRect;
    if (c.pilotRight) anchor.cx = w - anchor.cx;
    else if (notice && this.frameBounds.h >= 650 && notice.right + 8 + 2 * halfW < w / 2) {
      anchor.cx = Math.max(anchor.cx, notice.right + 8 + halfW);
    }
    const { stripRight, stripBottom, cornerBottom } = this.frameBounds;
    // A zip, two combos and a germ can arrive together. Fill the
    // opposite corner before the upper column reaches the wings.
    const bottom = above ? hudBottom + (deckTop - hudBottom) / 3 : deckTop;
    const column = () => {
      const top = anchor.cx - halfW > stripRight ? cornerBottom : reef ? this.reefTop(anchor.cx, halfW) : hudBottom;
      return findWayfinderLabelY(anchor, top + (reef ? 0 : 4), bottom - 4, occupied);
    };
    let cy = column();
    if (cy === null) {
      anchor.cx = w - anchor.cx;
      cy = column();
    }
    if (cy === null && stripRight + 8 + 2 * halfW < w - margin) {
      // The gap count leaves a last slot beside the objective, above the route.
      anchor.cx = stripRight + 8 + halfW;
      cy = findWayfinderLabelY(anchor, cornerBottom, stripBottom, occupied);
    }
    if (cy === null) return null;
    // Stay on this side when a previously occupied row opens up.
    c.pilotRight = anchor.cx > w / 2;
    return { x: anchor.cx, bottomY: cy + halfH };
  }

  private tickCallouts(dt: number): void {
    const reduced = this.sceneMgr.isReducedMotion();
    const { w, hudBottom, deckTop } = this.frameBounds;
    const calloutBoxes: ScreenBox[] = [...this.frameOccupiedBoxes];
    let dock: ScreenBox | null | undefined;
    // The drop lines up with the centre of the screen. On short displays
    // a stack of Surge and combo rewards can hide the ship all the way down.
    const { probePos, cartridge } = this.session;
    const drop = w > this.frameBounds.h && cartridge?.hostId === 'prism_vault' &&
      Math.abs(probePos.x - 38) < 3 && Math.abs(probePos.z - 16) < 5;

    for (const c of this.callouts) {
      if (!c.active) continue;
      if (this.paused) {
        c.el.style.opacity = '0';
        continue;
      }
      c.age += dt;
      if (c.age >= c.life) {
        c.active = false;
        c.el.style.opacity = '0';
        continue;
      }
      const u = c.age / c.life;
      const lift = reduced ? u * 0.15 : u * 1.1;
      const sp = this.sceneMgr.worldToScreen(c.wx, c.wy + lift, c.wz);
      if (!sp.visible) {
        c.el.style.opacity = '0';
        continue;
      }
      const { w: pillW, h: pillH } = this.labelSize(c.el, `${c.el.className}|${c.el.textContent}`, 168, 28);
      // Project once for the whole group, only on frames with a visible label.
      if (dock === undefined) {
        dock = this.dockGemBox();
        if (dock) calloutBoxes.push(dock);
        if (this.usesPilotStack || this.reefArcade) {
          const landing = this.zipDestination ?? this.session.probeZip?.to;
          if (landing) calloutBoxes.push(this.landingBox(landing));
          // On a narrow portrait phone a third row can reach the wings.
          if (w < this.frameBounds.h && w <= 390) {
            const ship = this.sceneMgr.worldToScreen(probePos.x, this.session.probeY + 0.52, probePos.z);
            calloutBoxes.push({ cx: ship.x, cy: ship.y, halfW: w * 0.25, halfH: this.frameBounds.h * 0.09 });
          }
        }
      }
      let x = sp.x;
      let bottomY = sp.y;
      // On a tablet the Vault's return button can swing through the
      // upper corner. Share the combo stack as on a narrow phone.
      const reward = c.placement === 'east' || c.placement === 'west' || c.placement === 'lock';
      const stackReward = reward && (this.vaultTablet || (w < this.frameBounds.h && pillW * 2 + 20 > w));
      const previousSide = c.pilotRight;
      const stack = c.placement === 'reef' || ((c.placement === 'pilot' || stackReward) && this.usesPilotStack);
      const pilot = stack ? this.pilotSlot(c, pillW, pillH, calloutBoxes) : null;
      // Finish a fading message when a new landing needs its spot.
      // Don't send it across the screen and over the new Zip reward.
      if (pilot && u > 0.7 && previousSide !== c.pilotRight && this.narrowVault) {
        c.active = false;
        c.el.style.opacity = '0';
        continue;
      }
      let top = hudBottom;
      if (c.placement === 'east' || c.placement === 'west') {
        // The ship flies through the reward's world position. Keep it
        // above the landing, on the far side from the return button.
        const margin = pillW * 0.55 + Math.max(10, this.frameBounds.sideInset ?? 0);
        x = c.placement === 'east' ? w - margin : margin;
        // Three wrapped rewards may not fit below the status strip.
        // Use the space beside it, under the gap count, for the first.
        if (this.usesPilotStack && x - margin > this.frameBounds.stripRight && deckTop - hudBottom < 3 * (pillH + 10)) {
          top = this.frameBounds.cornerBottom;
        }
        bottomY = top + pillH + 8;
      } else if (c.placement === 'lock') {
        // The reward belongs beside the landing, opposite the return
        // prompt. On a narrow phone give it a row above the cockpit.
        const gap = this.frameBounds.h * 0.35 + pillW * 0.55;
        if (x + gap + pillW / 2 + 8 <= w) x += gap;
        else if (x - gap - pillW / 2 - 8 >= 0) x -= gap;
        else bottomY = Math.min(bottomY, this.frameBounds.h * 0.3);
        // A narrow landing may put the reward's pop inside a cutout.
        if (this.compactVault) {
          const edge = (this.frameBounds.sideInset ?? 0) + pillW * 0.55;
          x = Math.max(edge, Math.min(w - edge, x));
        }
      }
      if (!pilot && drop && c.placement !== 'lock') {
        const beside = this.frameBounds.h * 0.27 + pillW * 0.55;
        if (w / 2 - beside > pillW / 2 + 8 && Math.abs(x - w / 2) < beside) {
          x = w / 2 - beside;
          const prompt = this.zipScreenBox;
          if (prompt.active && Math.abs(x - prompt.cx) < prompt.halfW + pillW * 0.5) {
            top = Math.max(top, prompt.cy + prompt.halfH);
          }
        }
      }
      if (!pilot && dock && w > this.frameBounds.h) {
        // On a sideways phone there is no free row between the dome and
        // the wings. Put each gain on the side of the cut that earned it.
        const gap = dock.halfW + pillW * 0.55 + 8;
        const side = sp.x < dock.cx - 1 ? -1 : 1;
        const beside = dock.cx + side * gap;
        if (beside > pillW / 2 + 8 && beside < w - pillW / 2 - 8 && Math.abs(x - dock.cx) < gap) x = beside;
      }
      const placed = pilot ?? placeWorldCallout({
        x,
        bottomY,
        width: pillW,
        height: pillH,
        viewportW: w,
        hudBottom: top,
        deckTop,
        occupied: calloutBoxes,
      });
      calloutBoxes.push({
        cx: placed.x,
        cy: placed.bottomY - pillH * 0.5,
        halfW: pillW * 0.5,
        halfH: pillH * 0.5,
      });
      const pop = reduced
        ? 1.0
        : u < 0.12
          ? 0.85 + (u / 0.12) * 0.23
          : 1.08 - Math.min(0.08, (u - 0.12) * 0.4);
      const scale = pilot && this.narrowVault ? Math.min(1, pop) : pop;
      c.el.style.transform = `translate3d(${placed.x.toFixed(1)}px, ${placed.bottomY.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      c.el.style.opacity = String(u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 1);
    }
  }

  /** Subtle world-anchored scrub halo where the player is pointing (zero draw calls, DOM only). */
  private tickSteerHalo(): void {
    const el = this.steerHaloEl;
    if (!el) return;
    const t = this.paused ? null : this.input.getSteerTarget();
    if (!t) {
      el.classList.remove('on');
      return;
    }
    const y = sampleTerrainHeight(this.session.cartridge, t.x, t.z) + 0.2;
    const sp = this.sceneMgr.worldToScreen(t.x, y, t.z);
    if (!sp.visible) {
      el.classList.remove('on');
      return;
    }
    el.style.transform = `translate3d(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px, 0)`;
    el.classList.add('on');
  }

  private measureTopClearanceBottom(): number {
    const card = this.container?.querySelector('.hud-top');
    const strip = card?.getBoundingClientRect();
    // A banking foil needs the gap below the meter. Read its CSS margin
    // once per layout, alongside the existing measurements before writes.
    if (card && this.stripMargin === null && this.mode === 'ARCADE' &&
        (this.session.cartridge?.hostId === 'geyser_reef' || this.session.cartridge?.hostId === 'prism_vault')) {
      this.stripMargin = parseFloat(getComputedStyle(card).marginBottom) || 0;
    }
    this.frameBounds.stripLeft = strip?.left ?? 0;
    this.frameBounds.stripRight = strip?.right ?? 0;
    this.frameBounds.cornerBottom = strip?.top ?? 0;
    let bottom = (strip?.bottom ?? 0) + (this.stripMargin ?? 0);
    this.frameBounds.stripBottom = bottom;
    this.reefNoticeRect = null;
    if (this.toastTimerSec > 0 && this.toastEl) {
      const tr = this.toastEl.getBoundingClientRect();
      if (this.reefArcade) this.reefNoticeRect = tr;
      if (tr.height > 0 && tr.top < bottom) this.frameBounds.cornerBottom = tr.bottom;
      if (tr.height > 0 && tr.bottom < window.innerHeight * 0.45) {
        bottom = Math.max(bottom, tr.bottom);
      }
    }
    return bottom;
  }

  private measureBottomDeckTop(): number {
    const h = Math.max(1, window.innerHeight);
    let deckTop = h;
    this.frameBounds.keysTop = h;
    this.frameBounds.sideInset = 0;
    for (const sel of ['.thumb-deck', '.desktop-hotkey-bar']) {
      const el = this.container?.querySelector<HTMLElement>(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top > h * 0.45) {
        deckTop = Math.min(deckTop, r.top);
        if (sel === '.desktop-hotkey-bar') this.frameBounds.keysTop = r.top;
        else if (this.usesPilotStack && this.isCompactScreen() && r.width > this.frameBounds.w * 0.75) {
          // The full-width thumb deck already accounts for both safe areas.
          this.frameBounds.sideInset = Math.max(r.left, this.frameBounds.w - r.right);
        }
      }
    }
    return deckTop;
  }

  /** In-world contextual Zip prompt when HYDRA-1 approaches a 0.90u alley blocked to walking. */
  private tickZipPrompt(): void {
    if (!this.zipPromptEl) return;
    const cart = this.session.cartridge;
    const hint =
      !cart || this.session.probeZip || this.paused
        ? null
        : findNearestZipMouth(this.session.probePos, cart.interdentalAlleys, cart.wallBoxes);
    // Once the pilot leaves a Reef gap, the spring is ahead. Keep the
    // return tap while it works, then wait for a turn back before
    // offering “Closer to Zip” for that same mouth.
    if (!this.reefArcade || this.paused) {
      this.reefExit = null;
    } else if (this.session.probeZip) {
      this.reefExit = this.session.probeZip.to;
      this.reefExitDistance = 0;
    } else if (this.reefExit) {
      if (!hint || hint.entry.x !== this.reefExit.x || hint.entry.z !== this.reefExit.z ||
          hint.distToEntry < this.reefExitDistance) {
        this.reefExit = null;
      } else {
        this.reefExitDistance = hint.distToEntry;
      }
    }
    // The next step subtracts dt before testing Floss. At the mouth, keep
    // the route visible but offer neither a premature tap nor “Closer” while recharging.
    const ready = Boolean(hint?.inZipRange && this.session.flossCooldown <= FIXED_DT);
    const show = hint?.blockedToWalking && (hint.inZipRange ? ready : !this.reefExit);
    const direction = this.session.hydraII && hint?.inZipRange && hint.blockedToWalking ? zipHeading(hint) : null;
    // The HUD ticks before the scene. Reserve the last visible rim for
    // one more frame when the pilot moves out of range.
    this.zipDestination = hint && (direction !== null || this.zipDirection !== null) ? hint.exit : null;
    const crossed = direction !== null && !!hint && this.session.hasCrossedGap(hint.alley.id);
    if (direction !== this.zipDirection || crossed !== this.zipCrossed || this.zipLanguageChanged) {
      this.zipLanguageChanged = false;
      this.zipCrossed = crossed;
      this.zipPromptEl.classList.toggle('zip-crossed', crossed);
      this.zipDirection = direction;
      this.zipPromptEl.classList.toggle('zip-bearing', direction !== null);
      if (direction !== null && hint) {
        // The existing Floss glyph points north-east, so rotate it a further eighth turn.
        this.zipPromptEl.style.setProperty('--zip-turn', String(direction + Math.PI / 4) + 'rad');
        const dx = hint.exit.x - hint.entry.x, dz = hint.exit.z - hint.entry.z;
        const move = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'moveRight' : 'moveLeft') : (dz > 0 ? 'moveDown' : 'moveUp');
        const heading = uiTranslator.t(controlActionName(move));
        this.zipPromptEl.setAttribute('aria-description', crossed ? heading + ' • ' + uiTranslator.t('Already crossed') : heading);
      } else {
        this.zipPromptEl.style.removeProperty('--zip-turn');
        this.zipPromptEl.removeAttribute('aria-description');
      }
    }
    if (hint && show) {
      // Short mouse windows show desktop actions from 640 px. Keep the
      // short approach line, then show the actual binding when ready.
      const touch = this.isTouchUi(!ready || this.frameBounds.w < 640);
      const line = formatZipPromptText(hint.inZipRange, touch, zipReadyText(this.legend));
      // Measure the localised approach hint immediately. Waiting for the DOM
      // translator can leave a wrapped line over the meter for one frame.
      const wantText = touch && (direction !== null || this.usesPilotStack) ? uiTranslator.t(line) : line;
      if (this.zipTextShown !== wantText) {
        this.zipTextShown = wantText;
        const fallback = direction !== null && !wantText.startsWith('🧵') ? FLOSS_ICON_SVG : '';
        this.zipPromptEl.innerHTML = fallback + leadIconHtml(wantText);
      }
      const y = sampleTerrainHeight(cart, hint.entry.x, hint.entry.z) + 2.1;
      const sp = this.sceneMgr.worldToScreen(hint.entry.x, y, hint.entry.z);
      const { w, hudBottom, deckTop } = this.frameBounds;
      const zipKey = `${this.zipPromptEl.textContent}|${hint.inZipRange}|${direction !== null}|${crossed}`;
      const { w: promptW, h: promptH } = this.labelSize(this.zipPromptEl, zipKey, 240, 40);
      const halfW = Math.min(w * 0.46, promptW * 0.5);
      // The canal locks run vertically. In landscape, put the button beside the
      // lock, leaving the hull and the path to the landing ring visible at both zooms.
      const sidewaysLock = this.session.hydraII && hint.entry.x === hint.exit.x && w > this.frameBounds.h;
      const beside = Math.min(this.frameBounds.h * 0.27, w * 0.18) + halfW;
      const leftFits = sp.x - beside >= halfW + 8;
      const rightFits = sp.x + beside <= w - halfW - 8;
      // On the first approach the pilot is left of the lock, just under
      // the prompt. Clear the wing without shifting a long translation off screen.
      const pier = cart.hostId === 'lantern_canals' && hint.alley.id === 'alley_pier' && hint.entry.z < hint.exit.z;
      const room = Math.max(0, sp.x - beside - halfW - 8);
      const reef = cart.hostId === 'geyser_reef';
      const acrossGap = reef || (cart.hostId === 'prism_vault' && hint.entry.z === hint.exit.z);
      const drop = cart.hostId === 'prism_vault' && !acrossGap;
      const lift = this.frameBounds.h * (pier ? 0.1 : drop ? 0.15 : acrossGap ? 0.13 : 0);
      // Keep the long keyboard hint and the short phone's prompt toward
      // the landing so they clear the foil on the way back out.
      const across = acrossGap && w > this.frameBounds.h
        ? (touch && reef ? zipDeckClearance(this.frameBounds.h) : 1) : 0;
      // At 2× the Vault wings sweep farther past a horizontal mouth as
      // the screen gets taller. Keep the prompt on the landing side.
      const wing = touch && this.compactVault ? Math.max(64, this.frameBounds.h * 0.22) : 64;
      const offset = sidewaysLock ? (leftFits ? -beside - Math.min(room, lift) : rightFits ? beside : 0)
        : Math.sign(hint.exit.x - hint.entry.x) * across * (halfW + wing);
      const edge = Math.max(8, this.frameBounds.sideInset ?? 0);
      const clampedX = Math.max(halfW + edge, Math.min(w - halfW - edge, sp.x + offset));
      const reefReturn = this.reefExit && w > this.frameBounds.h;
      const minBottomY = (reefReturn ? this.reefTop(clampedX, halfW) + 4 : hudBottom + 8) + promptH;
      const maxBottomY = Math.max(minBottomY, deckTop - 8);
      let bottomY = reefReturn ? minBottomY : sidewaysLock ? sp.y : sp.y - lift;
      // In portrait, looking back up a canal puts the far rim directly
      // behind the return button. Keep it visible before and after a tap.
      if (!sidewaysLock && cart.hostId === 'lantern_canals' && hint.entry.z > hint.exit.z) {
        const rim = this.landingBox(hint.exit);
        bottomY = Math.min(bottomY, rim.cy - rim.halfH - 6);
      }
      const clampedY = Math.max(minBottomY, Math.min(maxBottomY, bottomY));
      this.zipPromptEl.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -100%)`;
      this.zipPromptEl.style.opacity = sp.visible ? '1' : '0';
      this.zipPromptEl.style.pointerEvents = sp.visible && ready ? 'auto' : 'none';
      this.zipPromptEl.classList.toggle('ready', ready);
      this.zipScreenBox = {
        cx: clampedX,
        cy: clampedY - promptH * 0.5,
        halfW: promptW * 0.5,
        halfH: promptH * 0.5,
        active: sp.visible,
      };
    } else {
      this.zipPromptEl.style.opacity = '0';
      this.zipPromptEl.style.pointerEvents = 'none';
      this.zipPromptEl.classList.remove('ready');
      this.zipScreenBox.active = false;
    }
    // Once the button gives up its slot the reward may use it on this
    // very frame. Don't let the old prompt fade across the new text.
    if (this.usesPilotStack || this.reefArcade) this.zipPromptEl.style.visibility = this.zipScreenBox.active ? '' : 'hidden';
    // Opacity alone leaves a hidden button in the accessibility tree.
    const hidden = this.zipPromptEl.style.pointerEvents === 'auto' ? 'false' : 'true';
    if (this.zipPromptEl.ariaHidden !== hidden) this.zipPromptEl.ariaHidden = hidden;
    this.flossRingEl?.classList.toggle('zip-ready', ready);
    this.flossDeskBtnEl?.classList.toggle('zip-ready', ready);
  }

  /** How clean the stage must get, in percent: every city zone seals at 90, the pulp rescue wins at 85. */
  private cleanTargetPct(): number {
    return Math.round((this.mode === 'PULP_RESCUE' ? PULP_RESCUE_WIN_CLEAN_RATIO : DISTRICT_SEAL_CLEAN_RATIO) * 100);
  }

  private cleanText(cleanPct: number): string {
    return `${cleanPct}% / ${this.cleanTargetPct()}% CLEAN`;
  }

  private formatQualityLabel(): string {
    const pref = this.saveSys.getSave().qualityPreference;
    const shortTier = (t: QualityTier) =>
      t === 'medium' ? 'MED' : t === 'ultra' ? 'ULT' : 'LOW';
    return pref === 'auto'
      ? `AUTO:${shortTier(this.sceneMgr.getActiveQualityTier())}`
      : `GPU:${shortTier(pref)}`;
  }

  private bindControls(): void {
    if (!this.container) return;

    // The house pauses first, on every screen size as in the native app: a stray tap never ends a
    // dive, and the pause sheet offers the same bright "Exit to Hub" button.
    const homeButton = this.container.querySelector<HTMLButtonElement>('#btn-hud-exit');
    homeButton?.addEventListener('click', (event) => {
      // Leave pointer focus out of the pause sheet's focus restoration (as for Pause below).
      if (event.detail > 0 && document.activeElement === homeButton) homeButton.blur();
      this.setPaused(true);
    });
    this.muteBtnEl?.addEventListener('click', () => this.toggleMuteUi());
    const pauseButton = this.pauseBtnEl;
    pauseButton?.addEventListener('click', (event) => {
      // Leave pointer focus out of the pause sheet's focus restoration.
      if (event.detail > 0 && document.activeElement === pauseButton) pauseButton.blur();
      this.setPaused(true);
    });

    // The city camera's zoom: each tap switches between 1x and 2x, kept on this device (as the app's).
    const zoomButton = this.zoomBtnEl;
    zoomButton?.addEventListener('click', (event) => {
      if (event.detail > 0 && document.activeElement === zoomButton) zoomButton.blur();
      this.stageZoom = nextStageZoom(this.stageZoom);
      this.sceneMgr.setStageZoom(this.stageZoom);
      this.syncZoomUi();
    });

    this.steerBtnEl?.addEventListener('click', () => {
      const next = !this.input.isPointerSteerEnabled();
      this.input.setPointerSteerEnabled(next);
      this.syncSteerUi();
      this.showToast(
        next
          ? '🎯 Touch Steer ON, drag on the tooth to scrub'
          : '🕹️ Thumb Pad ON, steer with the bottom-left pad'
      );
    });

    this.container.querySelector('#btn-hud-quality')?.addEventListener('click', () => {
      const order: Array<'auto' | QualityTier> = ['auto', 'low', 'medium', 'ultra'];
      const cur = this.saveSys.getSave().qualityPreference;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      this.saveSys.setQualityPreference(next);
      this.sceneMgr.setQualityPreference(next);
      if (this.qualityBtnEl) {
        this.qualityBtnEl.textContent = this.formatQualityLabel();
      }
      const sheetQuality = this.container?.querySelector('#btn-pause-quality');
      if (sheetQuality) sheetQuality.textContent = this.formatQualityLabel();
    });

    // Desktop clickable buttons
    this.container
      .querySelector('#btn-desk-floss')
      ?.addEventListener('click', () => this.input.triggerVirtualFloss(null));
    this.container
      .querySelector('#btn-desk-surge')
      ?.addEventListener('click', () => this.input.triggerVirtualRinse());
    this.container
      .querySelector('#btn-desk-scan')
      ?.addEventListener('click', () => this.fireScan());

    // Mobile buttons (respond immediately on multi-touch pointerdown as well as click/keyboard)
    const mobSurge = this.container.querySelector('#btn-mob-surge');
    mobSurge?.addEventListener('pointerdown', (e) => {
      if ((e as PointerEvent).pointerType !== 'mouse') {
        e.preventDefault();
        this.input.triggerVirtualRinse();
      }
    });
    mobSurge?.addEventListener('click', () => this.input.triggerVirtualRinse());

    const mobScan = this.container.querySelector('#btn-mob-scan');
    mobScan?.addEventListener('pointerdown', (e) => {
      if ((e as PointerEvent).pointerType !== 'mouse') {
        e.preventDefault();
        this.fireScan();
      }
    });
    mobScan?.addEventListener('click', () => this.fireScan());

    // Left thumbstick, the same as the native app's: the direction is measured from where the thumb
    // landed (so an off-centre touch does not lurch), the knob travels about a third of the ring,
    // and holding it scrubs, even resting still.
    const pad = this.container.querySelector<HTMLElement>('#pad-move');
    const knob = this.container.querySelector<HTMLElement>('#pad-knob');
    if (pad && knob) {
      let activePid: number | null = null;
      let originX = 0;
      let originY = 0;
      let maxR = 30;

      const updatePad = (clientX: number, clientY: number) => {
        let dx = clientX - originX;
        let dy = clientY - originY;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.input.setVirtualStick(dx / maxR, dy / maxR, true);
      };
      const release = () => {
        if (activePid === null) return;
        activePid = null;
        knob.style.transform = 'translate(0px, 0px)';
        this.input.setVirtualStick(0, 0, false);
      };
      this.releaseThumbPad = release;

      pad.addEventListener('pointerdown', (e) => {
        if (activePid !== null || e.button !== 0) return;
        activePid = e.pointerId;
        originX = e.clientX;
        originY = e.clientY;
        maxR = Math.max(20, pad.getBoundingClientRect().width * 0.366);
        try {
          pad.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        updatePad(e.clientX, e.clientY);
      });
      pad.addEventListener('pointermove', (e) => {
        if (e.pointerId === activePid) updatePad(e.clientX, e.clientY);
      });
      const releasePad = (e: PointerEvent) => {
        if (e.pointerId === activePid) release();
      };
      pad.addEventListener('pointerup', releasePad);
      pad.addEventListener('pointercancel', releasePad);
      pad.addEventListener('lostpointercapture', releasePad);
    }

    // Right Polymer Floss Vector Slingshot Ring (tap = smart auto-aim; drag = directional filament!)
    const ring = this.container.querySelector<HTMLButtonElement>('#ring-floss');
    if (ring) {
      this.releaseFlossRing = bindFlossRing(ring, (aim) => this.input.triggerVirtualFloss(aim));
      ring.addEventListener('click', (e) => {
        // Pointer releases already carry an aim vector. Keyboard and assistive activation use smart aim.
        if (e.detail === 0) this.input.triggerVirtualFloss(null);
      });
    }
  }

  private bindBusEvents(): void {
    const inVault = () => this.session.cartridge?.hostId === 'prism_vault';
    const inReef = () => this.session.cartridge.id === 'world_6';
    this.disposers.add(this.bus.on('audio:changed', () => this.syncMuteLabels()));
    this.disposers.add(uiTranslator.onLanguageChange(() => this.redrawCodeTranslatedText()));
    // A label learned or a layout read relabels the legends at once (2.3c).
    this.disposers.add(webKeyLabels.onChange(() => this.syncLegends()));
    this.disposers.add(this.bus.on('motion:changed', () => this.syncMotionLabels()));
    this.disposers.add(this.bus.on('disclose:pulsed', () => this.coachSaw({ type: 'scanPulsed' })));
    this.disposers.add(this.bus.on('mission:complete', () => this.retireCoach()));
    this.disposers.add(
      this.bus.on('surge:ready', () => {
        this.spawnCallout(surgeReadyCallout(this.legend), this.session.probePos, 'cyan', 1.45, 2.3, 'pilot');
      })
    );
    this.disposers.add(
      this.bus.on('spring:triggered', () => {
        if (!this.session.hasStephanClock() && !this.session.hasErosionChallenge()) {
          this.spawnCallout('💧 Saliva Spring!', this.session.probePos, 'cyan', 1.25, 1.8);
        }
      })
    );
    this.disposers.add(
      this.bus.on('mutans:bumped', () => {
        if (this.mutansCalloutCooldown <= 0) {
          this.mutansCalloutCooldown = 1.5;
          this.spawnCallout('🦠 Slime Boing!', this.session.probePos, 'gold', 1.05, 1.7, 'pilot');
        }
      })
    );
    this.disposers.add(
      this.bus.on('mutans:popped', ({ pos, via }) => {
        if (via !== 'seal' && this.mutansPopCalloutCooldown <= 0) {
          this.mutansPopCalloutCooldown = 0.6;
          this.spawnCallout('🦠 Cavity germ popped!', pos, 'mint', 1.05, 1.5, via === 'brush' ? 'pilot' : undefined);
        }
      })
    );
    this.disposers.add(
      this.bus.on('floss:sliced', ({ zipped }) => {
        this.usedFloss = true;
        if (zipped) this.coachSaw({ type: 'zipped' });
      })
    );
    this.disposers.add(
      this.bus.on('rinse:surged', () => {
        this.usedSurge = true;
        this.coachSaw({ type: 'surgeFired' });
      })
    );
    this.disposers.add(
      this.bus.on('gum:tender', () =>
        this.maybeHint('sulcus', '🩷 Sore gums! Sweep gently. Don’t press in one spot.')
      )
    );
    this.disposers.add(
      this.bus.on('eps:deflected', () => {
        if (!this.usedFloss && !this.usedSurge) {
          this.maybeHint('eps', '🛡️ Slime dome blocks the brush! Crack it with Floss or Surge.');
        }
      })
    );
    this.disposers.add(
      this.bus.on('site:restored', ({ pos, surgeDelta }) => {
        this.coachSaw({ type: 'helperRestored' });
        const gain = Math.round(surgeDelta);
        const reward = gain > 0 ? `Colony Restored! +${gain} Surge` : 'Colony Restored!';
        if (inVault()) {
          // The last cut can leave less than 30 free on the meter. Show the
          // actual gain once, off the flower, and retire the ring instruction.
          this.hudAccumSec = 0.1;
          this.showToast(reward, 2.2, true);
          this.vaultNotice = 'reward';
          return;
        }
        if (!this.seenHints.has('first_colony')) {
          this.seenHints.add('first_colony');
          saveSeenHints(this.seenHints);
          this.showToast('✨ Helper germs are back! Clean glowing rings to charge 🌊 Surge (+30%)', 3.4);
        } else {
          this.showToast('✨ Helper germs are back! (+30% Surge)', 2.2);
        }
        this.spawnCallout(reward, pos, 'mint', 1.5);
      })
    );
    this.disposers.add(
      this.bus.on('sucrose:shattered', ({ pos, via }) => {
        // HYDRA-II announces the whole cast once its bridge and zip results are known.
        if (via === 'floss' && this.session.hydraII) return;
        this.spawnCallout('Crystal Shattered!', pos, 'violet', 1.1);
      })
    );
    this.disposers.add(
      this.bus.on('actuator:scrub', ({ acidWarn, newlyCleaned }) => {
        if (newlyCleaned > 0) this.coachSaw({ type: 'scrub', newlyCleaned });
        if (acidWarn && inReef()) {
          this.showReefAdvice();
          return;
        }
        if (acidWarn) {
          this.maybeHint(
            this.session.hasErosionChallenge() ? 'acid_erosion' : 'acid',
            this.session.hasErosionChallenge()
              ? this.isTouchUi()
                ? '🌺 Acid pool! Touch a Miswak Spring or tap Surge to add fluoride.'
                : acidPoolHint(this.legend)
              : '⚠️ Acid attack! Wait it out, or hit a Saliva Spring.'
          );
        }
        if (acidWarn && this.acidCalloutCooldown <= 0) {
          this.acidCalloutCooldown = 1.8;
          this.spawnCallout(
            this.session.hasErosionChallenge() ? '🌺 Acid! Touch Miswak Spring' : 'Acid! Touch Saliva Spring',
            this.session.probePos,
            'rose',
            1.35
          );
        }
      })
    );
    this.disposers.add(
      this.bus.on('gum:tender', ({ pos }) => {
        if (this.gumCalloutCooldown <= 0) {
          this.gumCalloutCooldown = 1.6;
          this.spawnCallout('Tender Gums! Sweep Gently ↔', pos, 'rose', 1.4);
        }
      })
    );
    this.disposers.add(
      this.bus.on('eps:deflected', ({ pos }) => {
        if (this.epsCalloutCooldown <= 0) {
          if (inVault()) {
            if (!this.showVaultImpact('blocked')) return;
          } else {
            this.spawnCallout('🛡️ Slime dome! Cut it with Floss!', pos, 'violet', 1.35);
          }
          this.epsCalloutCooldown = 1.6;
        }
      })
    );
    this.disposers.add(
      this.bus.on('eps:cracked', ({ pos, via }) => {
        // Even a one-cell hit fires this event. In the Vault the goal line gives
        // the next move from the current armor, including after a partial Surge.
        if (inVault()) {
          this.hudAccumSec = 0.1; // refresh the goal on the next render, after the entire step
          this.showVaultImpact('hit');
          return;
        }
        this.showToast(
          via === 'rinse'
            ? '💥 Surge broke the dome, scrub clean!'
            : '💥 Floss cracked the dome, scrub clean!',
          2.8
        );
        if (via === 'rinse') {
          this.spawnCallout('💥 Dome cracked!', pos, 'mint', 1.35);
        }
      })
    );
    this.disposers.add(
      this.bus.on('fluorapatite:infused', ({ pos, durationSec }) => {
        if (inReef()) {
          // A spring and Surge both coat the brush. Either can also raise the armor total.
          this.showToast(`Fluoride brush for ${Math.ceil(durationSec)}s. Sweep the pools!`, 3);
          this.spawnCallout(reefArmorLabel(this.session.grid.getFluorapatiteRatio(), 0), pos, 'cyan', 1.45);
          return;
        }
        this.showToast(
          `💎 Miswak + fluoride boost (${Math.round(durationSec)}s)! Your brush now adds fluoride armor!`,
          3.0
        );
        this.spawnCallout('💎 F⁻ Infused! pH 4.5 Safe', pos, 'cyan', 1.45);
      })
    );
    this.disposers.add(
      this.bus.on('erosion:wash', () => {
        if (inReef()) {
          // A timed eruption should never overwrite the result of a move.
          if (this.toastTimerSec <= 0 || (this.reefNotice === 'advice' && this.reefResultSec <= 0)) {
            this.showToast('Geyser burst! Acid in the pools.', 2.8);
            this.reefNotice = 'burst';
          }
          return;
        }
        this.showToast('🌺 Hibiscus splash! Open pools turned acid.', 2.8);
        this.spawnCallout('🌺 Hibiscus acid', this.session.probePos, 'gold', 1.35, 2.1);
      })
    );
    this.disposers.add(
      this.bus.on('stephan:sip', () => {
        this.showToast('🥤 Sweet sip! The acid clock restarted. Hit a Saliva Spring!', 3.2);
        this.spawnCallout('Sweet Sip! pH ↓ 4.8', this.session.probePos, 'gold', 1.5, 2.2);
      })
    );
    this.disposers.add(
      this.bus.on('stephan:buffered', ({ pos }) => {
        this.spawnCallout('Saliva helps! −7s acid', pos, 'cyan', 1.3);
      })
    );
    this.disposers.add(
      this.bus.on('rinse:surged', ({ origin }) => {
        this.spawnCallout('Fluoride-Bicarb Surge!', origin, 'cyan', 1.4, 2.2);
      })
    );
    this.disposers.add(
      this.bus.on('district:sealed', ({ districtName }) => {
        this.coachSaw({ type: 'zoneSealed' });
        this.showToast(`🌊 ${districtName} sealed with fluoride!`);
      })
    );
    this.disposers.add(
      this.bus.on('beacon:collected', () => {
        this.showToast('⚡ Habit Beacon! (+50% Surge)');
      })
    );
    this.disposers.add(
      this.bus.on('floss:sliced', (slice) => {
        const { zipped, targetsHit, surgeDelta, to, epsCellsCracked, newGapCount } = slice;
        const surge = Math.round(surgeDelta);
        const bridges = this.session.hydraII ? (slice.bridgesCut ?? targetsHit) : targetsHit;
        const shattered = bridges < targetsHit;
        if (shattered && (zipped || epsCellsCracked > 0 || bridges > 0)) {
          this.spawnCallout('Crystal Shattered!', to, 'violet', 1.1);
        }
        if (zipped) {
          if (newGapCount !== undefined) {
            const total = this.session.cartridge.interdentalAlleys.length;
            this.showToast(newGapCount === total ? 'All gaps explored!' : `Gaps explored • ${newGapCount}/${total}`, 2);
            if (epsCellsCracked > 0) {
              this.spawnCallout(inVault() ? '💥 Dome hit!' : '💥 Dome cracked!', to, 'mint', 1.35);
              return;
            }
          } else {
            this.showToast(epsCellsCracked > 0 && !inVault() ? '💥 Floss Zip cracked the slime dome!' : '🧵 Floss Zip between the teeth!');
          }
          // A HYDRA-II return can still clean plaque, or give nothing on a clean path.
          if (this.session.hydraII && !surge && this.session.surgeMeter < SURGE_MAX) return;
          const zip = this.session.hydraII && this.session.probeZip;
          const placement = !zip ? undefined : isDepthZip(zip) ? 'lock'
            : this.reefArcade ? 'reef'
            : inVault() ? (zip.to.x > zip.from.x ? 'east' : 'west') : undefined;
          this.spawnCallout(surge > 0 ? `Zipped! +${surge} Surge` : 'Zipped! Surge Full', to, 'cyan', 1.35, 1.6, placement);
        } else if (epsCellsCracked > 0 && inVault()) {
          if (bridges > 0) {
            this.spawnCallout(`Severed ×${bridges}${surge > 0 ? ` +${surge} Surge` : ''}`, to, 'mint', 1.35);
          } else if (surge > 0) {
            this.spawnCallout(`+${surge} Surge`, to, 'mint', 1.35, 1.6, this.dockGem() ? 'dock' : undefined);
          }
        } else if (epsCellsCracked > 0) {
          const extra = targetsHit > 0 ? ` +×${targetsHit}` : '';
          this.spawnCallout(
            `💥 Dome cracked!${extra}${surge > 0 ? ` +${surge} Surge` : ''}`,
            to,
            'mint',
            1.35
          );
        } else if (bridges > 0) {
          this.showToast(`🧵 Floss cut ${bridges} plaque bridge${bridges > 1 ? 's' : ''}!`);
          this.spawnCallout(`Severed ×${bridges}${surge > 0 ? ` +${surge} Surge` : ''}`, to, 'mint', 1.2);
        } else if (shattered) {
          this.showToast('Crystal Shattered!', 1.8);
          if (surge > 0) this.spawnCallout(`+${surge} Surge`, to, 'violet', 1.2);
        } else if (this.session.hydraII && slice.germPopped) {
          // The pop already has its own callout.
          return;
        } else if (shouldHintFlossMiss(zipped, targetsHit, epsCellsCracked, this.zipScreenBox.active)) {
          // A missed follow-up can mean the last piece is behind the ship.
          const goal = vaultGoal(this.session);
          if (goal === 'edges') this.showVaultImpact('turn');
          else if (!goal || goal === 'restored') this.spawnCallout('No hit, aim at gem or alley', this.session.probePos, 'cyan', 1.35);
        }
      })
    );
    this.disposers.add(
      this.bus.on('quality:changed', () => {
        if (this.qualityBtnEl) {
          this.qualityBtnEl.textContent = this.formatQualityLabel();
        }
      })
    );
  }

  // The first pool starts just beyond a zip. Keep its result and the advice
  // together, off the wings. A held scrub must not rewrite the live region.
  private showReefAdvice(): void {
    const toast = this.toastEl;
    if (!toast) return;
    const active = this.toastTimerSec > 0;
    if (active && this.reefNotice === 'advice') {
      this.toastTimerSec = Math.max(1.35, this.toastTimerSec);
      return;
    }
    const touch = this.isTouchUi();
    const action = active && this.reefNotice === 'burst'
      ? reefBurstAction(this.legend, touch)
      : touch ? uiTranslator.t('Acid! Touch a spring or use Surge.') : acidPoolHint(this.legend, true);
    const first = !this.seenHints.has('acid_reef');
    if (first) {
      this.seenHints.add('acid_reef');
      saveSeenHints(this.seenHints);
    }
    const seconds = first ? 4.2 : 1.8;
    if (active && !toast.classList.contains('hud-arrival')) {
      const line = document.createElement('span');
      line.className = 'reef-action';
      // The two phrases also need a word boundary in the inline tablet layout.
      line.textContent = ' ' + action;
      toast.appendChild(line);
      this.reefResultSec = this.toastTimerSec;
      this.toastTimerSec = Math.max(this.toastTimerSec, this.toastDuration(seconds));
    } else {
      this.showToast(action, seconds);
    }
    this.reefNotice = 'advice';
    toast.classList.add('reef-acid');
  }

  // Use one live status slot for the most recent impact. A hit retires the
  // first explanation too, but neither event takes over an unrelated reward.
  private showVaultImpact(event: 'hit' | 'blocked' | 'turn'): boolean {
    const replace = this.vaultNotice === 'impact' || (event === 'hit' && this.vaultNotice === 'hint');
    if (this.toastTimerSec > 0 && !replace && !this.toastEl?.classList.contains('hud-arrival')) return false;
    const message = event === 'turn' ? 'Turn toward the rim!' : event === 'hit' ? '💥 Dome hit!' : '🛡️ Brush blocked!';
    this.showToast(message, 1.2, true);
    this.vaultNotice = 'impact';
    return true;
  }

  private toastDuration(seconds: number): number {
    return this.isCompactScreen() ? Math.min(seconds, 2.35) : seconds;
  }

  showToast(msg: string, durationSec = 2.6, dockHint = false): void {
    this.vaultNotice = null;
    this.reefNotice = null;
    this.reefResultSec = 0;
    if (!this.toastEl) return;
    if (!msg || durationSec <= 0) {
      this.toastEl.style.opacity = '0';
      this.toastTimerSec = 0;
      return;
    }
    this.toastEl.classList.remove('hud-arrival', 'reef-acid');
    this.toastEl.classList.toggle('hud-dock-tip', dockHint);
    // translated here (the toast is data-no-translate), its emoji kept from the screen reader
    setTextHidingEmoji(this.toastEl, compactToastText(uiTranslator.t(msg), this.isTouchUi()));
    this.toastEl.style.opacity = '1';
    this.toastTimerSec = this.toastDuration(durationSec);
  }

  /**
   * The connection toasts (K5): the first controller this session, and on a touch-first device the
   * first keyboard, say where the controls are. Never over a finale or with the Controls screen open.
   */
  private tickConnectionToasts(finale: boolean): void {
    for (const kind of ['pad', 'keys'] as const) {
      if (!connectionToastPending(kind)) continue;
      if (!(kind === 'pad' ? this.input.isGamepadConnected() : this.input.hasSeenKeyboard())) continue;
      const touchFirst = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
      const msg = takeConnectionToast(kind, { touchFirst, finale, capture: isControlsCaptureActive() });
      if (msg) this.showToast(msg, 3.4, !!this.dockGem());
    }
  }

  /**
   * The hold options in play (2.6): the toggleAutoScrub action's toast, which names the key or button
   * that turns it back (`on` is the new mode of the pressed token's class, DESIGN-212 §2.2a), and the
   * "Auto-scrub on" and "Scrub on" pills, which follow the settings of the legend's class and the
   * toggle latch.
   */
  private tickHoldOptions(): void {
    const toggled = this.input.takeAutoScrubToggle?.();
    if (toggled) {
      this.showToast(autoScrubToastText(toggled.on, tokenLabel(toggled.token, this.legend), (s) => uiTranslator.t(s)), 3.4);
    }
    const autoPill = this.autoScrubPillOn();
    const kbmAuto = this.input.isScrubWhileMoving();
    const latch = this.input.isScrubToggleOn?.() ?? false;
    if (autoPill === this.autoPillShown && kbmAuto === this.kbmAutoShown && latch === this.scrubPillShown) return;
    if (autoPill !== this.autoPillShown || kbmAuto !== this.kbmAutoShown) {
      this.autoPillShown = autoPill;
      this.kbmAutoShown = kbmAuto;
      this.syncControlsUi();
    }
    this.scrubPillShown = latch;
    const pill = this.container?.querySelector<HTMLElement>('#hud-scrub-on-pill');
    if (pill) pill.hidden = !latch;
  }

  /**
   * The Controls action (a key or button the player bound to it, 2.7; View after 2.12): pauses and
   * opens the Controls screen on the input it came from. Not over a finale or an open screen.
   */
  private tickControlsRequest(finale: boolean): void {
    const from = this.input.takeControlsOverlayRequest?.();
    if (!from || finale || isControlsScreenOpen()) return;
    if (!this.paused) this.setPaused(true);
    openControlsScreen({
      startInput: from,
      onChanged: () => this.syncControlsUi(),
      onClose: () => this.syncControlsUi(),
    });
  }

  tickHud(frameDt: number, finaleActive = false): void {
    this.measureFrameBounds();
    this.tickConnectionToasts(finaleActive);
    this.tickHoldOptions();
    this.tickControlsRequest(finaleActive);
    // The first touch on a touch laptop brings the thumbstick in, mid-stage.
    if (!this.touchPadSynced && this.input.hasSeenTouch()) {
      this.touchPadSynced = true;
      this.syncThumbPadVisibility();
    }
    this.acidCalloutCooldown = Math.max(0, this.acidCalloutCooldown - frameDt);
    this.gumCalloutCooldown = Math.max(0, this.gumCalloutCooldown - frameDt);
    this.epsCalloutCooldown = Math.max(0, this.epsCalloutCooldown - frameDt);
    this.mutansCalloutCooldown = Math.max(0, this.mutansCalloutCooldown - frameDt);
    this.mutansPopCalloutCooldown = Math.max(0, this.mutansPopCalloutCooldown - frameDt);

    if (!this.paused && !this.seenHints.has('first_dive') && this.mode === 'ARCADE') {
      this.onboardingElapsed += frameDt;
      if (this.onboardingElapsed >= 5.3) {
        // A synced player may be flying HYDRA-II on a new device. Keep a timely zip or
        // the game's response to their first move ahead of the generic movement reminder.
        const busy = this.session.hydraII && (this.zipScreenBox.active || this.session.probeZip || this.toastTimerSec > 0);
        if (this.coach || this.session.grid.getWorldCleanRatio() >= 0.05) {
          this.seenHints.add('first_dive');
          saveSeenHints(this.seenHints);
        } else if (!busy) {
          // Touch screens get their own words (the shortened keyboard line is English only).
          const touchHint = this.session.hydraII
            ? 'Drag to scrub a tooth'
            : '🕹️ Use the stick or drag on the tooth to scrub • 🧵 Floss cleans the narrow gaps!';
          this.maybeHint('first_dive', this.isTouchUi() ? touchHint : firstDiveHint(this.legend));
        }
      }
    }

    // Synergy multiplier step-ups pop a floating callout over HYDRA-1
    const syn = this.session.scoring.getSynergyMultiplier();
    if (syn > this.lastSynergy + 1e-3) {
      this.spawnCallout(`${syn.toFixed(2)}x Synergy!`, this.session.probePos, 'gold', 1.3, 2.4, 'combo');
    }
    this.lastSynergy = syn;

    this.tickZipPrompt();
    this.tickSteerHalo();
    this.tickWayfinders();
    this.tickCallouts(frameDt);

    if (this.toastTimerSec > 0) {
      this.toastTimerSec -= frameDt;
      if (this.toastTimerSec <= 0 && this.toastEl) {
        this.toastEl.style.opacity = '0';
      } else if (this.reefResultSec > 0) {
        this.reefResultSec -= frameDt;
        if (this.reefResultSec <= 0) {
          // Retire the result on its original beat. Leave the last child
          // (the advice) in place so it isn't announced a second time.
          const toast = this.toastEl;
          while (toast?.firstChild && toast.firstChild !== toast.lastChild) toast.firstChild.remove();
        }
      }
    }

    this.hudAccumSec += frameDt;
    if (this.hudAccumSec >= 0.1) {
      this.hudAccumSec = 0;
      this.refreshStats();
    }
  }

  /** The zone bar: each segment fills toward its zone's seal, turns gold once sealed, and is ringed where HYDRA-1 is. */
  private refreshZoneBar(): void {
    const count = this.zoneSegEls.length;
    if (count === 0) return;
    const districts = this.session.cartridge.districts;
    const here = zoneIndexAt(this.session.probePos.x, this.session.probePos.z, districts);
    // Runs ten times a second: no arrays or strings are made unless a segment really changed.
    // Each segment's state is one number: whole-percent fill, +1000 sealed, +2000 here, and the
    // zone's own clean percent (the bar is full from 90%, but the spoken share keeps counting).
    let changed = false;
    for (let i = 0; i < count; i++) {
      const sealed = Boolean(this.session.sealedDistricts[i]);
      const clean = this.session.grid.getDistrictCleanRatio(i);
      const pct = Math.round(zoneSegmentFill(clean, sealed, DISTRICT_SEAL_CLEAN_RATIO) * 100);
      const cleanPct = Math.round(Math.min(1, Math.max(0, Number.isFinite(clean) ? clean : 0)) * 100);
      const state = pct + (sealed ? 1000 : 0) + (i === here ? 2000 : 0) + cleanPct * 10000;
      if (this.zoneSegState[i] === state) continue;
      this.zoneSegState[i] = state;
      changed = true;
      this.zoneFillEls[i].style.width = `${pct}%`;
      this.zoneSegEls[i].classList.toggle('sealed', sealed);
      this.zoneSegEls[i].classList.toggle('here', i === here);
    }
    if (changed) this.cleanOuterEl?.setAttribute('aria-valuetext', this.zoneBarSpokenText(here));
  }

  /** For screen readers: each zone by name with its share, "sealed" once sealed, and where HYDRA-1 is. */
  private zoneBarSpokenText(here: number): string {
    return this.session.cartridge.districts
      .map((d, i) => {
        const name = uiTranslator.t(d.name);
        const pct = Math.round(Math.min(1, Math.max(0, this.session.grid.getDistrictCleanRatio(i))) * 100);
        const line = this.session.sealedDistricts[i] ? uiTranslator.t(`${name}: sealed`) : uiTranslator.t(`${name}: ${pct}% clean`);
        return i === here ? `${line} (${uiTranslator.t('you are here')})` : line;
      })
      .join(', ');
  }

  /** The legend context right now (2.3c): the live table, legend scheme, pad family and layout labels. */
  private legendNow(): LegendContext {
    // Optional calls: a host input without the 2.3c methods (a test double) gets the legacy table.
    const now = performance.now();
    return legendContext({
      table: this.input.getControlTable?.() ?? webControlTable(),
      scheme: legendScheme(this.input.legendInputs?.(now) ?? { lastGameplayFromPad: false, lastMoveWasArrow: false, lastPointerMs: null, nowMs: now }),
      family: webPadFamily(this.input.getGamepadInfo?.() ?? null),
      labels: webKeyLabels.labels(),
      t: (english) => uiTranslator.t(english),
    });
  }

  /**
   * Relabels the legends when the table, scheme, family, layout, scrub mode or language changed:
   * the hotkey bar, the Floss button and the mute and pause buttons' names. The Surge and Scan
   * buttons, the Zip prompt and the goal line read `this.legend` as they update.
   */
  private syncLegends(): void {
    if (!this.container) return;
    const legend = this.legendNow();
    this.legend = legend;
    const scrub = this.legendScrubAuto(legend) ? 'auto' : 'hold';
    const move = hudMoveHint(legend, scrub);
    const full = hudFullscreenHint(legend);
    const floss = deskFlossText(legend);
    const mute = muteButtonLabel(legend);
    const pause = pauseButtonLabel(legend);
    const key = [move, full, floss, mute, pause].join('\u0001');
    if (key === this.legendShown) return;
    this.legendShown = key;
    const moveEl = this.container.querySelector<HTMLElement>('#hud-move-hint');
    if (moveEl) moveEl.textContent = move;
    const fullEl = this.container.querySelector<HTMLElement>('#hud-fullscreen-hint');
    if (fullEl) {
      fullEl.textContent = full ?? '';
      fullEl.hidden = full === null;
    }
    if (this.flossDeskBtnEl) this.flossDeskBtnEl.innerHTML = leadIconHtml(floss);
    for (const [el, label] of [[this.muteBtnEl, mute], [this.pauseBtnEl, pause]] as const) {
      el?.setAttribute('aria-label', label);
      el?.setAttribute('title', label);
    }
  }

  /** The zoom button shows the zoom in use: "1×" or "2×" (a number and a sign, the same in every language). */
  private syncZoomUi(): void {
    const level = this.zoomBtnEl?.querySelector<HTMLElement>('#hud-zoom-level');
    if (level) level.textContent = String(this.stageZoom) + '\u00d7';
  }

  private refreshStats(): void {
    this.syncLegends();
    const legend = this.legend;
    const cleanPct = Math.round(this.session.grid.getWorldCleanRatio() * 100);
    this.refreshZoneBar();
    if (this.cleanPctShown !== cleanPct) {
      this.cleanPctShown = cleanPct;
      if (this.cleanBarEl) this.cleanBarEl.style.width = `${cleanPct}%`;
      if (this.cleanOuterEl) this.cleanOuterEl.setAttribute('aria-valuenow', String(cleanPct));
      if (this.cleanTextEl) {
        this.cleanTextEl.textContent = this.cleanText(cleanPct);
        this.cleanTextEl.classList.toggle('reached', cleanPct >= this.cleanTargetPct());
      }
    }

    if (this.timerEl) {
      const pill = buildTimerPill(
        this.mode,
        this.session.getElapsedSec(),
        this.session.cartridge.parTimeSec,
        this.session.getRemainingRescueSec()
      );
      if (this.timerTextShown !== pill.text) {
        this.timerTextShown = pill.text;
        this.timerEl.textContent = pill.text;
      }
      this.timerEl.style.borderColor = pill.warn ? '#f59e0b' : 'rgba(56, 189, 248, 0.35)';
      this.timerEl.style.color = pill.warn ? '#fde68a' : '#e0f2fe';
    }

    // Ready means the game will really fire it: the raw meter, never a rounded 99.5%. The number
    // shown stops at 99 until then.
    const surgeReady = this.session.surgeMeter >= SURGE_MAX;
    const surgePct = surgeReady ? 100 : Math.min(99, Math.round((this.session.surgeMeter / SURGE_MAX) * 100));
    const objEl = this.objectiveEl;
    if (objEl) {
      const compact = this.isCompactScreen();
      // A new player's city 1: the coach's one thing to try replaces the stage's goal while it has one.
      const coachStep = this.coachStepNow(surgeReady);
      this.coachStepShown = coachStep;
      let shown: string;
      if (coachStep) {
        const lines = webCoachLines(coachStep, this.input.getPointerSteerPreference());
        const full = `🎯 ${uiTranslator.t(lines.full)}`;
        if (coachStep === 'sweep' && this.paused && full !== this.fullObjectiveText) {
          const pauseObjective = this.pauseSheetEl?.querySelector('#pause-objective');
          if (pauseObjective) pauseObjective.textContent = full;
        }
        this.fullObjectiveText = full;
        shown = compact ? `🎯 ${uiTranslator.t(lines.short)}` : full;
      } else {
        const sealedArr = this.session.sealedDistricts;
        const objectiveInput: ObjectiveInput = {
          mode: this.mode === 'PULP_RESCUE' ? 'PULP_RESCUE' : 'ARCADE',
          worldCleanRatio: this.session.grid.getWorldCleanRatio(),
          districtClean: this.session.cartridge.districts.map((_d, i) => this.session.grid.getDistrictCleanRatio(i)),
          sealed: this.session.cartridge.districts.map((_d, i) => Boolean(sealedArr[i])),
          sitesLeftOpen: this.session.sites.filter((st) => !st.restored && !sealedArr[st.districtIdx]).length,
          domesRemaining: this.session.hasEpsDomes() && this.session.grid.getEpsArmorRemainingRatio() > 0,
          vaultGoal: vaultGoal(this.session),
          surgeReady,
          acidLockSec: this.session.hasStephanClock() ? this.session.chemistry.getStephanTimerSec() : 0,
          rescueRemainingSec: this.mode === 'PULP_RESCUE' ? this.session.getRemainingRescueSec() : undefined,
        };
        // Touch screens and phone-sized windows get the lines without keyboard hints.
        const keys = !compact && !this.isTouchUi();
        // Key lines name the legend's Floss and Surge (2.3c, A11): translated by pattern, so a remapped
        // key or a layout's letter keeps the translation.
        this.fullObjectiveText = `🎯 ${uiTranslator.t(computeObjectiveBreadcrumb(objectiveInput, keys ? objectiveKeys(legend) : false))}`;
        shown = compact ? `🎯 ${uiTranslator.t(compactObjectiveBreadcrumb(objectiveInput, keys ? objectiveKeys(legend) : false))}` : this.fullObjectiveText;
      }
      if (objEl.textContent !== shown) objEl.textContent = shown;
      const coaching = coachStep !== null;
      if (coaching !== this.coachingShown) {
        this.coachingShown = coaching;
        objEl.classList.toggle('coach', coaching);
        // The coach's few lines are worth hearing; the stage's own goal changes too often to read out.
        objEl.setAttribute('aria-live', coaching ? 'polite' : 'off');
        // On a phone the par timer gives its room to the coach's line (see main.css).
        objEl.closest('.hud-top')?.classList.toggle('coaching', coaching);
      }
    }
    const scanOn = this.session.discloseActiveRemaining > 0;
    // Scan rests until its cooldown ends (longer than the dye shows) and counts it down, as on iPhone.
    const scanWait = this.scanWaitSec();
    const scanWaitSec = Math.ceil(scanWait);
    this.syncTouchAbilityDescriptions(scanWaitSec, surgePct);
    if (this.scanBtnEl) {
      const scanHtml = scanWait > 0
        ? `<span class="act-icon">${SCAN_ICON_SVG}</span> <span class="act-label scan-wait">${scanWait.toFixed(1)}s</span>`
        : SCAN_IDLE_HTML;
      if (this.scanHtmlShown !== scanHtml) {
        this.scanHtmlShown = scanHtml;
        this.scanBtnEl.innerHTML = scanHtml;
      }
    }
    if (this.scanDeskBtnEl) {
      const text = deskScanText(this.legend, scanWaitSec);
      if (this.scanDeskTextShown !== text) {
        this.scanDeskTextShown = text;
        this.scanDeskBtnEl.innerHTML = leadIconHtml(text);
      }
    }
    for (const button of [this.scanBtnEl, this.scanDeskBtnEl]) {
      if (!button) continue;
      button.classList.toggle('scan-active', scanOn);
      button.classList.toggle('coach-pulse', this.coachStepShown === 'scan' && scanWait <= 0);
      button.setAttribute('aria-pressed', scanOn ? 'true' : 'false');
      // aria-disabled, not `disabled`: a button that has just been pressed keeps the focus, and some
      // browsers send no key presses at all while a disabled button holds it.
      button.setAttribute('aria-disabled', scanWait > 0 ? 'true' : 'false');
    }
    if (scanOn) {
      this.maybeHint(
        'two_tone_dye',
        '🔍 Dye shows plaque: pink = new and thin • purple = old and thick. Scrub purple first!'
      );
    }
    // If restoring the helper filled the meter, let its reward finish before
    // offering the one-time Surge lesson. Recheck readiness at that point.
    const waitForReward = this.vaultNotice === 'reward' && this.toastTimerSec > 0;
    if (!waitForReward && surgeReady && !this.lastSurgeReady && !this.usedSurge && !this.coach) {
      this.maybeHint(
        'surge',
        this.isTouchUi()
          ? '🌊 Surge is full! Tap Surge to blast a fluoride wave.'
          : surgeFullHint(this.legend)
      );
    }
    if (!waitForReward || !surgeReady) this.lastSurgeReady = surgeReady;
    const lift = Math.floor(this.session.hydraCharge);
    if (lift || this.surgeBtnEl?.dataset.lift || this.surgeDeskBtnEl?.dataset.lift) {
      for (const button of [this.surgeBtnEl, this.surgeDeskBtnEl]) {
        if (!button) continue;
        if (lift) button.dataset.lift = `+${lift}%`;
        else delete button.dataset.lift;
      }
    }
    if (this.surgeBtnEl) {
      const compact = this.isCompactScreen();
      if (compact) {
        // A round button on phones, like the native app's: the icon over a short label.
        const label = surgeReady ? 'SURGE!' : `${surgePct}%`;
        if (this.surgeLabelShown !== label) {
          this.surgeLabelShown = label;
          this.surgeBtnEl.innerHTML = `<span class="act-icon">${SURGE_ICON_SVG}</span> <span class="act-label">${label}</span>`;
        }
      } else {
        const label = surgeReady ? 'SURGE READY!' : `Surge ${surgePct}%`;
        if (this.surgeLabelShown !== label) {
          this.surgeLabelShown = label;
          this.surgeBtnEl.innerHTML = `${SURGE_ICON_SVG}<span>${label}</span>`;
        }
      }
      this.surgeBtnEl.style.setProperty('--surge-pct', `${surgePct}%`);
      this.surgeBtnEl.className = surgeReady ? 'btn btn-primary btn-sm surge-meter-btn surge-ready' : 'btn btn-sm surge-meter-btn';
    }
    if (this.surgeDeskBtnEl) {
      const text = deskSurgeText(this.legend, surgeReady ? 'ready' : surgePct);
      if (this.surgeDeskTextShown !== text) {
        this.surgeDeskTextShown = text;
        this.surgeDeskBtnEl.innerHTML = leadIconHtml(text);
      }
      this.surgeDeskBtnEl.style.setProperty('--surge-pct', `${surgePct}%`);
      this.surgeDeskBtnEl.className = surgeReady ? 'btn btn-primary btn-sm surge-meter-btn surge-ready' : 'btn btn-sm surge-meter-btn';
    }

    // The compact layout hides these badges and the district row. Avoid scanning the grid,
    // scoring and rebuilding their DOM ten times a second while driving HYDRA-1. Opening the
    // pause card refreshes its summary immediately, and resize invalidates isCompactScreen().
    if (!this.isCompactScreen() || this.paused) this.refreshDetailedStats(cleanPct);
  }

  /**
   * Writes a detailed stat only when it changed. These refresh ten times a second, and each write
   * wakes the page's translator (and Android's page watcher). What was written is remembered here,
   * since the translator changes what the element holds.
   */
  private writeStat(el: HTMLElement, value: string, html = false): void {
    if (this.statsShown.get(el) === value) return;
    this.statsShown.set(el, value);
    if (html) el.innerHTML = value;
    else el.textContent = value;
  }

  private refreshDetailedStats(cleanPct: number): void {
    const avgPh = this.session.chemistry.getAveragePh();
    if (this.phBadgeEl) {
      const acidic = avgPh < 5.6;
      this.writeStat(this.phBadgeEl, `${acidic ? '⚠️' : '✓'} pH ${avgPh.toFixed(1)}`);
      // Colorblind-safe amber-orange warning vs sky-cyan neutral
      this.phBadgeEl.style.borderColor = acidic ? '#f59e0b' : 'rgba(56, 189, 248, 0.35)';
      this.phBadgeEl.style.color = acidic ? '#fde68a' : '#e0f2fe';
    }

    const restored = this.session.sites.filter((s) => s.restored).length;
    if (this.sitesBadgeEl) {
      this.writeStat(this.sitesBadgeEl, `Sites ${restored}/${this.session.sites.length}`);
    }

    const syn = this.session.scoring.getSynergyMultiplier();
    const preview = this.session.scoring.evaluateBreakdown({
      worldCleanRatio: this.session.grid.getWorldCleanRatio(),
      sitesTotal: this.session.sites.length,
      elapsedSec: this.session.getElapsedSec(),
      parTimeSec: this.session.cartridge.parTimeSec,
    });
    if (this.scoreBadgeEl) {
      this.writeStat(this.scoreBadgeEl, `${syn.toFixed(2)}x • ${preview.totalScore}`);
    }

    if (this.districtRowEl) {
      if (this.mode === 'PULP_RESCUE') {
        const rem = Math.ceil(this.session.getRemainingRescueSec());
        this.writeStat(
          this.districtRowEl,
          `<span class="pill-badge" style="border-color:#f59e0b;color:#fde68a;">⏱️ ${rem}s Left (Target 85%)</span>`,
          true
        );
      } else {
        const districts = this.session.cartridge.districts
          .map((_d, idx) => {
            const sealed = this.session.sealedDistricts[idx];
            const dPct = Math.round(this.session.grid.getDistrictCleanRatio(idx) * 100);
            return `<span class="pill-badge" style="border-color:${sealed ? '#38bdf8' : 'rgba(148,184,204,0.22)'};color:${sealed ? '#bae6fd' : '#cbd5e1'};">
              ${sealed ? '✓' : `D${idx + 1}`} ${dPct}%
            </span>`;
          })
          .join('');
        this.writeStat(this.districtRowEl, districts, true);
      }
    }

    // Signature biophysical challenge badge (Worlds 2–5, colorblind-safe icons + high-contrast palette)
    if (this.mechanicBadgeEl) {
      if (this.session.hasStephanClock()) {
        const acidSec = this.session.chemistry.getStephanTimerSec();
        const nextSip = this.session.getStephanSipCountdown();
        this.mechanicBadgeEl.style.display = '';
        if (acidSec > 0) {
          this.writeStat(this.mechanicBadgeEl, `⚠️ Acid Clock ${Math.ceil(acidSec)}s`);
          this.mechanicBadgeEl.style.borderColor = '#f59e0b';
          this.mechanicBadgeEl.style.color = '#fde68a';
        } else {
          this.writeStat(
            this.mechanicBadgeEl,
            nextSip > 0 ? `🥤 Next Sip ${Math.ceil(nextSip)}s` : '✓ Sugar Cut Off!'
          );
          this.mechanicBadgeEl.style.borderColor = nextSip > 0 ? '#c084fc' : '#38bdf8';
          this.mechanicBadgeEl.style.color = nextSip > 0 ? '#e9d5ff' : '#bae6fd';
        }
      } else if (this.session.hasSulcusCare()) {
        // Comfort, as in the native app: 100% is a happy gum, and it falls where the brush presses.
        const gum = this.session.chemistry.getMaxGumIrritation();
        const pct = Math.round((1 - Math.min(1, gum)) * 100);
        const warn = gum >= GUM_TENDER_THRESHOLD * 0.85;
        const line = `Gum Comfort ${pct}% • Sweep Gently`;
        this.mechanicBadgeEl.style.display = '';
        this.writeStat(this.mechanicBadgeEl, warn ? `⚠️ ${line}` : line);
        this.mechanicBadgeEl.style.borderColor = warn ? '#f59e0b' : 'rgba(56, 189, 248, 0.35)';
        this.mechanicBadgeEl.style.color = warn ? '#fde68a' : '#e0f2fe';
      } else if (this.session.hasErosionChallenge()) {
        const infSec = this.session.getFluorapatiteInfusionSec();
        const ratio = this.session.grid.getFluorapatiteRatio();
        const faPct = Math.round(ratio * 100);
        const reef = this.session.cartridge.id === 'world_6';
        this.mechanicBadgeEl.style.display = '';
        if (reef || infSec > 0) {
          this.writeStat(this.mechanicBadgeEl, reef ? reefArmorLabel(ratio, infSec) : `💎 F⁻ ${Math.ceil(infSec)}s • ${faPct}%`);
          this.mechanicBadgeEl.style.borderColor = '#38bdf8';
          this.mechanicBadgeEl.style.color = '#bae6fd';
        } else {
          this.writeStat(this.mechanicBadgeEl, `🌺 Hibiscus • 💎 ${faPct}%`);
          this.mechanicBadgeEl.style.borderColor = '#f59e0b';
          this.mechanicBadgeEl.style.color = '#fde68a';
        }
      } else if (this.session.hasEpsDomes()) {
        const epsPct = Math.round(this.session.grid.getEpsArmorRemainingRatio() * 100);
        this.mechanicBadgeEl.style.display = '';
        if (epsPct > 0) {
          this.writeStat(this.mechanicBadgeEl, `🛡️ Slime dome ${epsPct}%`);
          this.mechanicBadgeEl.style.borderColor = '#c084fc';
          this.mechanicBadgeEl.style.color = '#e9d5ff';
        } else {
          this.writeStat(this.mechanicBadgeEl, '✓ Domes Cracked!');
          this.mechanicBadgeEl.style.borderColor = '#38bdf8';
          this.mechanicBadgeEl.style.color = '#bae6fd';
        }
      } else {
        this.mechanicBadgeEl.style.display = 'none';
      }
    }

    // Only while the pause card shows: rewriting the hidden card ten times a second kept the page
    // watchers busy for nothing (agy review BUG-20). `setPaused(true)` refreshes it as it opens.
    const pauseSummary = this.paused ? this.pauseSheetEl?.querySelector<HTMLElement>('#pause-telemetry-summary') : null;
    if (pauseSummary) {
      const acidic = avgPh < 5.6;
      const distBadges =
        this.mode === 'PULP_RESCUE'
          ? `<span class="pill-badge" style="border-color:#f59e0b;color:#fde68a;">Target 85% (${cleanPct}%)</span>`
          : this.session.cartridge.districts
              .map((_d, idx) => {
                const sealed = this.session.sealedDistricts[idx];
                const dPct = Math.round(this.session.grid.getDistrictCleanRatio(idx) * 100);
                return `<span class="pill-badge" style="border-color:${sealed ? '#38bdf8' : 'rgba(148,184,204,0.22)'};color:${sealed ? '#bae6fd' : '#cbd5e1'};">${sealed ? '✓' : `D${idx + 1}`} ${dPct}%</span>`;
              })
              .join('');
      const summary = `
        <span class="pill-badge">Sites ${restored}/${this.session.sites.length}</span>
        <span class="pill-badge" style="border-color:${acidic ? '#f59e0b' : 'rgba(56,189,248,0.35)'};color:${acidic ? '#fde68a' : '#e0f2fe'};">${acidic ? '⚠️' : '✓'} pH ${avgPh.toFixed(1)}</span>
        ${distBadges}
        ${this.mechanicBadgeEl && this.mechanicBadgeEl.style.display !== 'none' ? `<span class="pill-badge">${this.statsShown.get(this.mechanicBadgeEl) ?? ''}</span>` : ''}
        ${this.mode === 'PULP_RESCUE' ? `<span class="pill-badge">⏱ ${Math.ceil(this.session.getRemainingRescueSec())}s left</span>` : ''}
        <span class="pill-badge">${syn.toFixed(2)}x • ${preview.totalScore}</span>
      `;
      this.writeStat(pauseSummary, summary, true);
    }
  }

  private buildPauseSheet(): void {
    if (!this.container || !this.audio) return;
    const a = this.audio;
    const tip =
      this.mode === 'PULP_RESCUE'
        ? 'Clean the pulp room to 85% before time runs out. If time runs out, the tooth gets a safe patch. You never lose it.'
        : this.session.cartridge.challengeBlurb ??
          'Scrub the enamel to 100%, bring back all the helper germs, and seal each zone with fluoride.';
    // The lesson's heading and its teeth are translated one by one in the summary line below:
    // joined into one line first, they would match nothing in the language files.
    const dentalLesson = getWorldDentalLesson(this.session.cartridge.id, this.mode);
    const escTxt = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // Keep the icon out of the journey tip's text node. Otherwise the page matcher
    // can translate just "or" in the middle of the Vault instructions.
    const routeTip = this.session.hydraII ? `<span>${escTxt(tip)}</span>` : escTxt(tip);
    const muted = a.isMuted();
    const reduced = a.isReducedMotion();
    const steer = this.input.isPointerSteerEnabled();
    // Full Keyboard Access can take Space on a Mac: a permanent line with the auto-scrub toggle
    // (controls §2.12). Ship 1 detects nothing.
    const fkaLine = runsOnMac(typeof navigator === 'undefined' ? undefined : navigator)
      ? fkaLineHtml(this.input.isScrubWhileMoving(), this.input.isScrubWithLeftShift())
      : '';
    const openLessonAttr = this.isCompactScreen() ? '' : ' open';
    const sheet = document.createElement('div');
    sheet.className = 'modal-backdrop ui-interactive';
    sheet.id = 'hud-pause-sheet';
    sheet.style.display = 'none';
    sheet.innerHTML = `
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="pause-sheet-title">
        <div class="row-between modal-header-sticky" style="margin-bottom:6px;">
          <h3 id="pause-sheet-title" style="margin:0;font-size:0.96rem;">${this.session.cartridge.title}</h3>
          <div class="row-wrap">
            <button type="button" id="btn-pause-resume" class="btn btn-sm btn-primary">${PLAY_ICON_SVG}<span>Resume</span></button>
            <button type="button" id="btn-pause-resume-x" class="btn btn-sm btn-icon" aria-label="Resume Game">✕</button>
          </div>
        </div>
        <p id="pause-objective" class="pause-objective"></p>
        <div id="pause-telemetry-summary" class="row-wrap" style="margin:0 0 6px 0;gap:5px;"></div>
        <div class="row-wrap pause-primary-actions" style="margin:0 0 6px 0;gap:6px;">
          <button type="button" id="btn-pause-restart" class="btn btn-sm">↻ Restart Dive</button>
          <button type="button" id="btn-pause-exit" class="btn btn-sm btn-home">${HOME_ICON_SVG}<span>Exit to Hub</span></button>
          <button type="button" id="btn-pause-controls" class="btn btn-sm">Controls</button>
          <button type="button" id="btn-pause-mute" aria-pressed="${muted ? 'true' : 'false'}" class="btn btn-sm ${muted ? '' : 'btn-primary'}">${muteLabelHtml(muted)}</button>
          <button type="button" id="btn-pause-steer" aria-pressed="${steer ? 'true' : 'false'}" class="btn btn-sm ${steer ? 'btn-primary' : ''}">${steerLabelHtml(steer)}</button>
        </div>
        ${fkaLine}
        <div class="audio-block pause-audio-grid" style="margin-bottom:6px;">
          <label class="audio-slider-row"><span>Music</span>
            <input type="range" id="pause-music" aria-label="Music Volume" min="0" max="100" value="${Math.round(a.getMusicVolume() * 100)}" />
          </label>
          <label class="audio-slider-row"><span>SFX</span>
            <input type="range" id="pause-sfx" aria-label="SFX Volume" min="0" max="100" value="${Math.round(a.getSfxVolume() * 100)}" />
          </label>
        </div>
        <div class="row-wrap" style="margin:0 0 6px 0;gap:6px;">
          <button type="button" id="btn-pause-shake" aria-pressed="${reduced ? 'true' : 'false'}" class="btn btn-sm ${reduced ? 'btn-primary' : ''}">${cameraMotionLabelHtml(reduced)}</button>
          <button type="button" id="btn-pause-quality" class="btn btn-sm" hidden style="display:none" aria-label="Change Graphics Quality">${this.formatQualityLabel()}</button>
        </div>
        <details id="pause-dental-lesson" class="report-lesson"${openLessonAttr}>
          <summary>🦷 ${escTxt(uiTranslator.t(dentalLesson.headline))} • ${escTxt(uiTranslator.t(dentalLesson.focusTeethBadge))}</summary>
          <div class="report-lesson-body">
            <div id="pause-tip" style="font-size:0.73rem;color:#99f6e4;margin-bottom:4px;">🎯 ${routeTip}</div>
            <div style="font-size:0.73rem;color:#cbd5e1;line-height:1.36;">${escTxt(dentalLesson.lesson)}</div>
          </div>
        </details>
      </div>`;
    this.container.appendChild(sheet);
    this.pauseSheetEl = sheet;
    sheet.addEventListener('pointerdown', (e) => {
      if (e.isTrusted) this.clearControllerPauseFocus();
    }, true);
    sheet.addEventListener('click', (e) => {
      // Zoomed in, the dim area is where two fingers land to pinch the page back: a stray tap
      // there must not start the clock again. Resume and the X still do.
      if (e.target === sheet && !document.documentElement.classList.contains(PAGE_ZOOMED_CLASS)) this.setPaused(false);
    });
    const q = <T extends HTMLElement>(sel: string) => sheet.querySelector<T>(sel);
    bindBottomSheetSwipeClose(
      q<HTMLElement>('.modal-header-sticky'),
      q<HTMLElement>('.modal-sheet'),
      () => this.setPaused(false)
    );
    q('#btn-pause-resume')?.addEventListener('click', () => this.setPaused(false));
    q('#btn-pause-resume-x')?.addEventListener('click', () => this.setPaused(false));
    q('#btn-pause-exit')?.addEventListener('click', () => {
      this.setPaused(false);
      this.onExitToHub();
    });
    q('#btn-pause-restart')?.addEventListener('click', () => {
      this.setPaused(false);
      a.restartDive();
    });
    q('#btn-pause-controls')?.addEventListener('click', () => {
      openControlsScreen({
        // Opened with A on a controller, the screen opens on the Controller section.
        startInput: this.controllerPauseFocus?.id === 'btn-pause-controls' ? 'pad' : undefined,
        onChanged: () => this.syncControlsUi(),
        onClose: () => this.syncControlsUi(),
      });
    });
    q('#btn-pause-mute')?.addEventListener('click', () => this.toggleMuteUi());
    q('#btn-pause-quality')?.addEventListener('click', () => this.qualityBtnEl?.click());
    q<HTMLInputElement>('#pause-music')?.addEventListener('input', (e) =>
      a.setMusicVolume(Number((e.target as HTMLInputElement).value) / 100)
    );
    q<HTMLInputElement>('#pause-sfx')?.addEventListener('input', (e) =>
      a.setSfxVolume(Number((e.target as HTMLInputElement).value) / 100)
    );
    q('#btn-pause-shake')?.addEventListener('click', () => {
      a.toggleReducedMotion();
      this.syncMotionLabels();
    });
    q('#btn-pause-auto-scrub')?.addEventListener('click', () => this.toggleAutoScrubFromPause());
    q('#btn-pause-left-shift')?.addEventListener('click', () => this.toggleLeftShiftFromPause());
    q('#btn-pause-shift-confirm')?.addEventListener('click', () => this.confirmLeftShiftFromPause());
    q('#btn-pause-shift-cancel')?.addEventListener('click', () => this.cancelLeftShiftFromPause());
    q('#btn-pause-steer')?.addEventListener('click', () => {
      this.input.setPointerSteerEnabled(!this.input.isPointerSteerEnabled());
      this.syncSteerUi();
    });
  }

  /** The top bar's and the pause sheet's Steer buttons, and the thumb pad, follow the stored choice. */
  private syncSteerUi(): void {
    const on = this.input.isPointerSteerEnabled();
    this.syncThumbPadVisibility();
    const label = steerLabelHtml(on);
    if (this.steerBtnEl) {
      this.steerBtnEl.innerHTML = label;
      this.steerBtnEl.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const pauseSteer = this.pauseSheetEl?.querySelector<HTMLElement>('#btn-pause-steer');
    if (pauseSteer) {
      pauseSteer.innerHTML = label;
      pauseSteer.setAttribute('aria-pressed', on ? 'true' : 'false');
      pauseSteer.classList.toggle('btn-primary', on);
    }
  }

  /**
   * After the Controls screen changed a setting: Steer, auto-scrub (the pause line, its question and
   * the top bar's pill) and Left Shift show the stored values again.
   */
  syncControlsUi(): void {
    if (!this.container) return;
    this.syncSteerUi();
    const auto = this.input.isScrubWhileMoving();
    const question = this.pauseSheetEl?.querySelector<HTMLElement>('#pause-fka-question');
    if (question) question.textContent = fkaQuestion(auto);
    const autoButton = this.pauseSheetEl?.querySelector<HTMLElement>('#btn-pause-auto-scrub');
    if (autoButton) {
      autoButton.textContent = autoScrubToggleLabel(auto);
      autoButton.setAttribute('aria-pressed', auto ? 'true' : 'false');
      autoButton.classList.toggle('btn-primary', auto);
    }
    // The pill follows the legend's class: this toggle is the keyboard's (DESIGN-212 §2.2a).
    const pill = this.container.querySelector<HTMLElement>('#hud-auto-scrub-pill');
    if (pill) pill.hidden = !this.autoScrubPillOn();
    const shift = this.input.isScrubWithLeftShift();
    const shiftButton = this.pauseSheetEl?.querySelector<HTMLElement>('#btn-pause-left-shift');
    if (shiftButton) {
      shiftButton.textContent = leftShiftToggleLabel(shift);
      shiftButton.setAttribute('aria-pressed', shift ? 'true' : 'false');
      shiftButton.classList.toggle('btn-primary', shift);
    }
  }

  /**
   * The pause line's toggle: auto-scrub on or off (off goes back to the mode before auto) without
   * leaving the stage. The line's words, the toggle and the top bar's pill follow the new state.
   */
  toggleAutoScrubFromPause(): void {
    const on = !this.input.isScrubWhileMoving();
    this.input.setScrubWhileMoving(on);
    this.syncControlsUi();
  }

  /**
   * The pause line's Left Shift toggle (slice 1.5). Removing Left Shift happens at once; adding it
   * opens the Shift warning first, and only "Use Left Shift" adds it.
   */
  toggleLeftShiftFromPause(): void {
    if (this.input.isScrubWithLeftShift()) this.setLeftShiftFromPause(false);
    else this.showPauseShiftWarning(true);
  }

  /** "Use Left Shift" in the pause line's Shift warning. */
  confirmLeftShiftFromPause(): void {
    this.setLeftShiftFromPause(true);
  }

  /** Cancel in the pause line's Shift warning: nothing changes. */
  cancelLeftShiftFromPause(): void {
    this.showPauseShiftWarning(false);
    this.pauseSheetEl?.querySelector<HTMLElement>('#btn-pause-left-shift')?.focus();
  }

  private setLeftShiftFromPause(on: boolean): void {
    this.input.setScrubWithLeftShift(on);
    this.showPauseShiftWarning(false);
    this.syncControlsUi();
  }

  private showPauseShiftWarning(open: boolean): void {
    const warn = this.pauseSheetEl?.querySelector<HTMLElement>('#pause-shift-warn');
    if (!warn) return;
    warn.hidden = !open;
    if (open) warn.querySelector<HTMLElement>('#btn-pause-shift-confirm')?.focus();
  }

  /** Give the nearest visible restored helper room, so a distant Colony arrow doesn't mark it as a target. */
  private nearbyFlowerBox(): ScreenBox | null {
    const { probePos, sites, cartridge } = this.session;
    const { w, h } = this.frameBounds;
    let closest: ScreenBox | null = null;
    let best = 4 * 4;
    for (const { pos: { x, z }, restored } of sites) {
      if (!restored) continue;
      const d2 = (x - probePos.x) ** 2 + (z - probePos.z) ** 2;
      if (d2 >= best) continue;
      // The fixed camera looks along -Z. Project the far petals and the near rim at the current zoom.
      const r = 1.05;
      const y = groundUnder(cartridge, x, z, r);
      const far = this.sceneMgr.worldToScreen(x - r, y + 0.62, z - r);
      const near = this.sceneMgr.worldToScreen(x + r, y, z + r);
      if (!far.visible || !near.visible || far.x >= w || near.x <= 0 || far.y >= h || near.y <= 0) continue;
      best = d2;
      closest = {
        cx: (far.x + near.x) / 2, cy: (far.y + near.y) / 2,
        halfW: (near.x - far.x) / 2, halfH: (near.y - far.y) / 2,
      };
    }
    return closest;
  }

  /** Pooled DOM wayfinders (zero draw calls): edge-clamped pills toward remaining objectives. */
  private tickWayfinders(): void {
    const cart = this.session.cartridge;
    const scanActive = this.session.discloseActiveRemaining > 0;
    const { w, h, hudBottom, deckTop } = this.frameBounds;
    const maxSlots = this.isCompactScreen() ? 3 : MAX_WAYFINDERS;
    const targets = selectWayfinderTargets(
      {
        sites: this.session.sites,
        sealedDistricts: this.session.sealedDistricts,
        crystals: this.session.sucroseCrystals,
        domes: scanActive ? (cart.epsDomes ?? []).filter((d) => this.session.grid.hasEpsArmorIn(d.cx, d.cz, d.radius)) : [],
        domesRemaining: this.session.hasEpsDomes() && this.session.grid.getEpsArmorRemainingRatio() > 0,
        scanActive,
        probe: this.session.probePos,
      },
      maxSlots
    );
    const flower = this.session.hydraII && !this.paused && targets.length ? this.nearbyFlowerBox() : null;
    const occupied: ScreenBox[] = [];
    if (this.zipScreenBox.active) {
      occupied.push(this.zipScreenBox);
    }
    for (let i = 0; i < this.wayfinders.length; i++) {
      const slot = this.wayfinders[i];
      const t = targets[i];
      if (!t || this.paused) {
        slot.el.style.opacity = '0';
        continue;
      }
      const y = sampleTerrainHeight(cart, t.x, t.z) + 1.4;
      const sp = this.sceneMgr.worldToScreen(t.x, y, t.z);
      // Behind the camera projects mirrored; flip so the arrow still points the right way
      const px = sp.visible ? sp.x : w - sp.x;
      const py = sp.visible ? sp.y : h - sp.y;
      // keep clear of the top HUD and bottom thumb deck
      const c = clampToScreen(px, py, w, h, 54, !sp.visible);
      const deg = (c.angleRad * 180) / Math.PI;
      if (slot.kind !== t.kind || !slot.el.firstChild) {
        slot.kind = t.kind;
        slot.el.innerHTML = `<span class="wf-arrow">➤</span><span class="wf-label">${WAYFINDER_ICON[t.kind]}</span>`;
      }
      slot.el.classList.toggle('wf-edge', !c.onScreen);
      const arrow = slot.el.firstChild as HTMLElement | null;
      if (arrow) {
        arrow.style.display = c.onScreen ? 'none' : '';
        arrow.style.transform = `rotate(${deg.toFixed(0)}deg)`;
      }
      const { w: pillW, h: pillH } = this.labelSize(slot.el, `${slot.el.textContent}|${c.onScreen}`, 84, 22);
      const halfW = Math.min(w * 0.45, pillW * 0.5);
      const halfH = pillH * 0.5;
      const clampedX = Math.max(halfW + 6, Math.min(w - halfW - 6, c.x));
      const anchor = { cx: clampedX, cy: c.onScreen ? c.y - 18 : c.y, halfW, halfH };
      let labelY = findWayfinderLabelY(anchor, hudBottom, deckTop, occupied);
      // Prefer the side the arrow points toward. If space is tight, keep the original direction visible.
      if (flower && !c.onScreen && labelY !== null &&
          Math.abs(clampedX - flower.cx) < halfW + flower.halfW && Math.abs(labelY - flower.cy) < halfH + flower.halfH) {
        anchor.cy = flower.cy + (c.y < h / 2 ? -flower.halfH : flower.halfH);
        labelY = findWayfinderLabelY(anchor, hudBottom, deckTop, [...occupied, flower]) ?? labelY;
      }
      if (labelY === null) {
        slot.el.style.opacity = '0';
        continue;
      }
      occupied.push({ cx: clampedX, cy: labelY, halfW, halfH });
      slot.el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${labelY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      slot.el.style.opacity = '1';
    }
    this.frameOccupiedBoxes = occupied;
  }

  /**
   * The city's name for the top bar, translated first and put in capitals after: the language files
   * hold the name as it is written ("Plaque City"), so the page would find no match for the capitals.
   */
  private worldTitleLabel(): string {
    return this.mode === 'PULP_RESCUE'
      ? '🚨 PULP RESCUE SCRAMBLE'
      : `🦷 ${uiTranslator.t(this.session.cartridge.title).toUpperCase()}`;
  }

  /** After a language change: the lines translated in code are written again in the new language. */
  private redrawCodeTranslatedText(): void {
    this.zipLanguageChanged = true;
    this.syncTouchAbilityDescriptions(this.scanDescriptionSec, this.surgeDescriptionPct, true);
    if (this.toastTimerSec > 0 && this.toastEl?.classList.contains('hud-arrival')) this.writeArrival(this.toastEl);
    const title = this.container?.querySelector<HTMLElement>('.hud-world-title');
    if (title) title.textContent = this.worldTitleLabel();
    const summary = this.pauseSheetEl?.querySelector<HTMLElement>('#pause-dental-lesson > summary');
    if (summary) {
      const lesson = getWorldDentalLesson(this.session.cartridge.id, this.mode);
      summary.textContent = `🦷 ${uiTranslator.t(lesson.headline)} • ${uiTranslator.t(lesson.focusTeethBadge)}`;
    }
  }

  /** Seconds until Scan can fire again; 0 when it is ready. */
  private scanWaitSec(): number {
    return this.session.discloseCooldown > 0.05 ? this.session.discloseCooldown : 0;
  }

  /** The Scan buttons: nothing while they count down. */
  private fireScan(): void {
    if (this.scanWaitSec() === 0) this.input.triggerVirtualDisclose();
  }

  /** Keep the action names steady while the secondary status values change. */
  private syncTouchAbilityDescriptions(scanSec: number, surgePct: number, languageChanged = false): void {
    if (this.scanDescriptionEl && (this.scanDescriptionSec !== scanSec || languageChanged)) {
      this.scanDescriptionSec = scanSec;
      const remaining = scanSec > 1 ? `${scanSec} seconds remaining` : '1 second remaining';
      const description = scanSec > 0 ? uiTranslator.t(remaining) : '';
      if (this.scanDescriptionEl.textContent !== description) this.scanDescriptionEl.textContent = description;
    }
    if (this.surgeDescriptionEl && (this.surgeDescriptionPct !== surgePct || languageChanged)) {
      this.surgeDescriptionPct = surgePct;
      const description = surgePct === 100 ? uiTranslator.t('Ready') : uiTranslator.t(`Charging, ${surgePct}%`);
      if (this.surgeDescriptionEl.textContent !== description) this.surgeDescriptionEl.textContent = description;
    }
  }

  dispose(): void {
    // A thumb still on the stick must not carry movement into the next screen or dive.
    this.releaseHeldControls();
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('resize', this.resizeHandler);
    if (this.paused) this.audio?.setPaused(false);
    this.disposers.disposeAll();
    this.calloutLayer?.remove();
    this.calloutLayer = null;
    this.callouts = [];
    this.container?.remove();
    this.container = null;
  }
}
