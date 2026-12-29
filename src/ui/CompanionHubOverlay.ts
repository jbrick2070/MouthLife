import { withSaveWrite } from '../engine/persistence/saveWrite';
import { BrushCoachCopy, COACH_LANGUAGES, COACH_LANGUAGE_INFO, isCoachLanguage, type CoachLanguage } from '../config/brushCoach';
import {
  BRUSH_RESULT_FLOSS_OFFER_SEC,
  BRUSH_RESULT_HOLD_SEC,
  brushResultFlossOfferOpen,
  brushResultParts,
} from '../config/brushResultCard';
import { homeBrushLabelLines } from '../config/homeDeck';
import { MORE_CHARITIES_NOTE, MORE_DENTAL_CHARITIES, NOT_ENDORSED_NOTE, SMILE_ON_U_CHARITY } from '../config/charityInfo';
import {
  formatToothBadge,
  getCompanionCrownSummary,
  getToothByUniversal,
  QUADRANT_NUMBERING_META,
  TOOTH_SURFACES_GUIDE,
  type ToothNumberingSystem,
  buildSpotQuizQuestion,
  getToothLayer,
  judgeSpotQuizAnswer,
  TOOTH_CROSS_SECTION_LAYERS,
  type SpotQuizQuestion,
  type ToothLayerInfo,
} from '../config/dentalChart';
import { SMOOTH_BASK_THRESHOLD, TREAT_ION_REWARD } from '../config/gameConfig';
import { TUTORIAL_COPY, type TutorialGate, type TutorialInputScheme, type TutorialPageId, tutorialSchemeFor } from '../config/tutorial';
import { type GuideEnv, guideOpensOn } from '../engine/controls/controlsGuide';
import {
  getHistoryNoteById,
  getHostCityById,
  HISTORICAL_FIELD_NOTES,
  ALL_CITIES,
  HOST_CITIES,
  REALISTIC_SKIN_TONES,
} from '../config/hostsAndHistory';
import { UPGRADE_CATALOG } from '../config/upgrades';
import { chartToothSvg, upgradeArtSvg } from './drawnArt';
import { uiTranslator } from '../i18n/uiTranslator';
import { CompanionArchSim } from '../engine/companion/CompanionArchSim';
import * as diary from '../engine/diagnostics/testDiary';
import { DisposerBag, type EventBus } from '../engine/EventBus';
import { TEXT_SIZES, type TextSize } from '../engine/comfortPrefs';
import type { GamepadSnapshot } from '../engine/GamepadInput';
import { isModalDialogOpen } from '../engine/InputManager';
import { readMenuGamepad } from '../engine/pauseMenuGamepad';
import { isNativeAndroid, isNativeApp, openExternalUrl, readAndroidAppVersion, shareNativeText } from '../engine/nativePlatform';
import {
  clearHasSeenBrushIntro,
  clearIncludeRinse,
  readIncludeRinse,
  readReminders,
  writeIncludeRinse,
  writeReminders,
  DEFAULT_REMINDERS,
  FLOSS_STYLE_KEY,
  MOUTHWASH_STYLE_KEY,
} from '../engine/persistence/pacerPrefs';
import { readReminderBrushTimes } from '../engine/persistence/pendingBrush';
import {
  brushCount,
  brushWeek,
  clockToMinutes,
  dateKeyOf,
  brushesCountedToday,
  dueReminder,
  orderedReminderTimes,
  minutesToClock,
  REMINDER_TEXT,
  type ReminderSlot,
} from '../config/brushDays';
import { truncateDisplayName, type EraseIdentity, type SaveSystem } from '../engine/persistence/SaveSystem';
import { eraseIdOf, ROOT_ERASE_ID, stripLocalFields } from '../engine/persistence/watchLocal';
import type { HubCameraFocus } from '../engine/render/SceneManager';
import type { ActuatorKind, OverlayView } from '../engine/types';
import { getCartridgeById, isPlayableWorld } from '../worlds/worldRegistry';
import {
  bindBottomSheetSwipeClose,
  countAffordableLockedUpgrades,
  isCampaignWorldUnlocked,
  isCompactViewport,
  isEditableEventTarget,
  splitDecorativeEmoji,
  pickRecommendedDiveWorld,
  campaignStageNumber,
  saveSeenHints,
  shortCityName,
} from './hudHelpers';
import { tutorialSchemeForInput } from './controlsScreen';
import { openControlsScreen, webGuideEnv } from './ControlsOverlay';
import { TutorialOverlay } from './TutorialOverlay';
import { askGrownUp, closeParentGate } from './parentGate';
import { SYNC_GUIDANCE } from './syncGuidance';
import { privacyNoticeButtonHtml } from './privacyNotice';
import { AUTO_SCRUB_ROW_LABEL, autoScrubToggleLabel, leftShiftToggleLabel, leftShiftWarningHtml, runsOnMac } from './controlsUi';
import { hasSeenTouch } from './touchSeen';
import { FINALE_WORLD_IDS, prizeMolarIconSvg } from './CityFinaleOverlay';
import { molarFinishForGrade, type MolarFinish } from '../config/cityFinale';
import { currentLegendContext, muteButtonLabel } from './controlLabels';
import { findHeadset, VR_PAGE_PUBLISHED, vrLinkHtml } from './vrLink';
import { dismissStoreUpdate, findStoreUpdate, openStoreUpdatePage, storeUpdateHtml } from './storeUpdateNotice';
import {
  ALMANAC_ICON_SVG,
  ATLAS_ICON_SVG,
  GAMEPAD_ICON_SVG,
  HEART_ICON_SVG,
  HELP_ICON_SVG,
  INTRO_ICON_SVG,
  muteLabelHtml,
  SETTINGS_ICON_SVG,
  SOUND_OFF_ICON_SVG,
  SOUND_ON_ICON_SVG,
  SYNC_ICON_SVG,
  UPGRADES_ICON_SVG,
} from './homeIcon';

type ActiveModal = 'none' | 'profile' | 'lab' | 'history' | 'sync' | 'charity' | 'chart';

const FOCUSABLE_SEL =
  'a[href], button:not([disabled]), summary, input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const GOOGLE_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=org.mouthlife.plaque';

/** A tooth's name in the player's language, for quiz lines that carry it inside a longer sentence. */
const toothName = (t: { clinicalName: string }): string => uiTranslator.t(t.clinicalName);

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * What to say when a Sync Code or backup is refused: why, then that nothing was changed. The two
 * sentences are translated one by one; joined first, they would match nothing in the language files.
 */
export function importRefusedText(err: unknown): string {
  const why = err instanceof Error && err.message ? err.message : 'That Sync Code could not be read.';
  return `${uiTranslator.t(why)} ${uiTranslator.t('Your current progress was not changed.')}`;
}

/** The Lab's word for each upgrade slot, spelled the way the language files hold it. */
const SLOT_LABEL: Record<ActuatorKind, string> = { brush: 'BRUSH', floss: 'FLOSS', rinse: 'RINSE' };

export const ERASE_SAVE_LABEL = '🔄 Erase Save';
/** Settings' Text Size choices, as the buttons read (100%, 125% and 150%: `TEXT_SIZE_SCALE`). */
export const TEXT_SIZE_LABELS: Readonly<Record<TextSize, string>> = { standard: 'Standard', large: 'Large', larger: 'Larger' };
export const ERASE_CONFIRM_LABEL = '⚠️ Tap Again to Erase';
/** "Tap Again to Erase" waits this long for the second tap, then the button goes back. */
export const ERASE_CONFIRM_MS = 6000;
/**
 * A tap this soon after the grown-up's answer is not a second tap: it is the same double tap, or
 * the same key still held down, that answered the question and now lands on the button.
 */
export const ERASE_SETTLE_MS = 600;

/**
 * The steps of the Erase Save button, kept apart from the page so tests can walk through them:
 *   tap → the grown-up question → (right answer) "Tap Again to Erase" → tap → erase.
 * A wrong answer or "Not now" changes nothing. A few seconds without the second tap, or closing
 * the sheet, puts the button back, and the next tap starts again from the grown-up question.
 * Native twin: Settings' Erase Save (`AppCoordinator.eraseSave`).
 */
export class EraseSaveSteps {
  private armed = false;
  private settleUntilMs = 0;
  private expiresAtMs = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly hooks: {
      /** Shows the grown-up question; calls `onPass` only after the right answer. */
      askGrownUp: (onPass: () => void) => void;
      /** Erases everything. Runs on the second tap and never before. */
      erase: () => void;
      /** The words on the button changed. */
      onLabelChanged: () => void;
    }
  ) {}

  /** True while the button reads "Tap Again to Erase". */
  isArmed(): boolean {
    return this.armed;
  }

  /** The words on the button right now. */
  label(): string {
    return this.armed ? ERASE_CONFIRM_LABEL : ERASE_SAVE_LABEL;
  }

  /** A tap on the button. */
  tap(): void {
    // A suspended tab may receive the tap before the expiry timer runs.
    if (this.armed && Date.now() >= this.expiresAtMs) this.putBack();
    if (!this.armed) {
      this.hooks.askGrownUp(() => this.arm());
      return;
    }
    const now = Date.now();
    if (now < this.settleUntilMs) {
      // Too soon to be a separate tap. Wait again, so a key held down never gets through.
      this.settleUntilMs = now + ERASE_SETTLE_MS;
      return;
    }
    this.putBack();
    this.hooks.erase();
  }

  /** Back to "Erase Save": the wait ran out, the sheet closed, or the erase is starting. */
  putBack(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (!this.armed) return;
    this.armed = false;
    this.hooks.onLabelChanged();
  }

  private arm(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.armed = true;
    const now = Date.now();
    this.expiresAtMs = now + ERASE_CONFIRM_MS;
    this.settleUntilMs = now + ERASE_SETTLE_MS;
    this.timer = setTimeout(() => this.putBack(), ERASE_CONFIRM_MS);
    this.hooks.onLabelChanged();
  }
}

/**
 * What Erase Save erases: everything that shows this device has been played on, so the game is
 * back to how a first launch finds it. Comfort settings stay as they are (sound, language and
 * voice, Less Camera Shake). The save goes last: when the rest of the game hears that a fresh
 * save has arrived, nothing of the old player is left.
 */
export function eraseBackToFirstLaunch(
  saveSys: Pick<SaveSystem, 'eraseSaveAndKeptCopies'> & Partial<Pick<SaveSystem, 'freshSaveStored'>>,
  tutorialGate?: Pick<TutorialGate, 'reset'>,
  identity?: EraseIdentity
): boolean {
  // What the game remembers, outside the save, about having been played before.
  clearHasSeenBrushIntro(); // the "Time Your Real Brush" card shows again
  saveSeenHints(new Set()); // the one-time hints and the first city's coach come back
  tutorialGate?.reset(); // How to Play is offered again, and opens before the first Dive
  // Restore the rinse, reminders, floss tool and rinse length to their first-launch values.
  writeReminders({ ...DEFAULT_REMINDERS, on: false });
  try {
    window.localStorage.removeItem(FLOSS_STYLE_KEY);
    window.localStorage.removeItem(MOUTHWASH_STYLE_KEY);
  } catch {
    // storage blocked: nothing was kept to begin with
  }
  // Clear rinse last so its existing notifyPacerPrefsChanged publishes the complete reset once.
  clearIncludeRinse();
  // The save itself, with the copies kept of an unreadable or version-1 save, an unfinished
  // brush's note, the list of paid brushes and a test build's diary. The fresh save carries the
  // erase identity (`identity`, from the watch journal when one took part; made here otherwise).
  saveSys.eraseSaveAndKeptCopies(Date.now(), identity);
  // Whether the fresh save reached storage: the watch settlement erases again until it has.
  return saveSys.freshSaveStored?.() ?? true;
}

const ERASE_UNCONFIRMED = 'Could not confirm erase. Some data may remain.';

export class CompanionHubOverlay implements OverlayView {
  private disposers = new DisposerBag();
  private container: HTMLElement | null = null;
  private tab: HubCameraFocus = 'companion';
  private selectedCityId = 'toronto';
  private activeModal: ActiveModal = 'none';
  // Absorbing a save mutates the old object in place. Keep the ID itself, never the object.
  private modalEraseId = ROOT_ERASE_ID;
  /** Settings' Shift warning is open: Left Shift is asked for and not yet confirmed. */
  private leftShiftWarnOpen = false;
  private statusBanner = '';
  /** A finished brush's card (`showBrushResult`): kept across re-renders, gone with Home. */
  private brushResultEl: HTMLElement | null = null;
  /** The card before it, still fading out (see `hideBrushResult`). */
  private fadingBrushResultEl: HTMLElement | null = null;
  private brushResultTimers: number[] = [];
  /** When the brush behind a card that offers floss ended (ms), or null: the offer runs out after `BRUSH_RESULT_FLOSS_OFFER_SEC`. */
  private flossOfferSince: number | null = null;
  /** The brush reminder showing on the Home screen (web: only while the page is open). */
  private shownReminder: ReminderSlot | null = null;
  private modalOpenerSelector: string | null = null;
  private chartSystem: ToothNumberingSystem = 'universal';
  private viewOffCenter = false;
  private chartTab: 'chart' | 'quiz' | 'anatomy' = 'chart';
  private quizTarget: SpotQuizQuestion | null = null;
  private quizStreak = 0;
  private quizBest = 0;
  private quizFeedback: { ok: boolean; text: string } | null = null;
  private selectedLayer: ToothLayerInfo['id'] = 'enamel';
  private selectedUniversalTooth = 3;
  private lastTouchedCrownIdx: number | null = null;
  /** The Erase Save button in Profile & Settings: the grown-up question first, then a second tap. */
  private readonly eraseSteps = new EraseSaveSteps({
    askGrownUp: (onPass) => {
      const requestedFor = this.modalEraseId;
      askGrownUp(() => {
        // An old answer cannot arm Erase on a replacement profile.
        if (requestedFor === this.modalEraseId && this.sheetIsCurrent('profile')) onPass();
      }, ERASE_SAVE_LABEL);
    },
    erase: () => this.eraseEverything(),
    onLabelChanged: () => this.syncEraseButton(),
  });
  private mobileDrawerOpen = false;
  /** Why the last Sync Code or backup was refused, while that message shows (null otherwise). */
  private syncRefusal: unknown = null;
  /** The upgrade whose purchase the save just refused: its card says so, for that one redraw. */
  private buyRefusedId: string | null = null;
  private root: HTMLElement | null = null;
  private tutorial: TutorialOverlay | null = null;
  private controllerDiveTarget: HTMLButtonElement | null = null;
  private controllerDiveWorld: string | undefined;
  private controllerDirectionHeld = false;

  private keyHandler = (e: KeyboardEvent): void => {
    if (this.activeModal === 'none') return;
    if (e.key === 'Escape' && !e.repeat && !e.isComposing) {
      e.preventDefault();
      this.closeActiveModal();
      return;
    }
    if (e.key === 'Tab') {
      const sheet = this.container?.querySelector<HTMLElement>('.modal-sheet');
      if (!sheet) return;
      const items = Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE_SEL));
      if (items.length === 0) return;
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
  };

  constructor(
    private readonly bus: EventBus,
    private readonly saveSys: SaveSystem,
    private readonly actions: {
      onTabChanged: (tab: HubCameraFocus, cityId: string) => void;
      onLaunchArcadeWorld: (worldId: string) => void;
      onLaunchPulpRescue: () => void;
      onLaunchBrushAlong: () => void;
      /**
       * "Start Flossing" on a good try's brush card (`showBrushResult` with `offersFloss`): the
       * only way into a floss on its own. You brush first: nothing else on Home starts one.
       */
      onStartFlossOnly?: () => void;
      onReplayCosmicIntro: () => void;
      onPlaySparkleSfx: () => void;
      onPlayToothChime?: (step: number) => void;
      onHighlightCrown?: (toothIndex: number | null) => void;
      onResetCompanionView?: () => void;
      isCompanionViewOffCenter?: () => boolean;
      onPlayTreatSfx: () => void;
      onTreatSplat?: () => number;
      getSplatCount?: () => number;
      onPlayUiTap: () => void;
      isMuted: () => boolean;
      onToggleMute: () => void;
      getMusicVolume?: () => number;
      setMusicVolume?: (v: number) => void;
      getSfxVolume?: () => number;
      setSfxVolume?: (v: number) => void;
      isReducedMotion?: () => boolean;
      onToggleReducedMotion?: () => void;
      /** Settings' Vibration: phone haptics and controller rumble (on unless switched off). */
      isVibrationOn?: () => boolean;
      onToggleVibration?: () => void;
      /** Settings' Text Size (this device only). */
      getTextSize?: () => TextSize;
      setTextSize?: (size: TextSize) => void;
      /** Foldable / Duo Left-Handed stage page switch (shown once a fold has been seen on this device). */
      isDuoFoldSeen?: () => boolean;
      isLeftHanded?: () => boolean;
      onToggleLeftHanded?: () => void;
      /** "Scrub automatically while moving" (the controls settings, this device only). */
      isScrubWhileMoving?: () => boolean;
      onToggleScrubWhileMoving?: () => void;
      /** "Also scrub with Left Shift" (the controls settings, this device only). */
      isScrubWithLeftShift?: () => boolean;
      onSetScrubWithLeftShift?: (on: boolean) => void;
      getLanguage?: () => CoachLanguage;
      setLanguage?: (language: CoachLanguage) => void;
      /** Decides whether this launch offers the How to Play guide. */
      tutorialGate?: TutorialGate;
      /** The browser as the Controls screen sees it (F5.1): the guide opens on the screen's input. */
      getGuideEnv?: () => GuideEnv;
      onPlayTutorialDemo?: (pageId: TutorialPageId) => void;
      /** Plays the ending again (offered once all five pieces of the Starlight Sparkle are in). */
      onWatchEnding?: () => void;
      /** Erase Save just ran: drop what is held outside this screen (sugar splats on the 3D teeth). */
      onSaveErased?: () => void;
      /**
       * The whole erase through the watch settlement (the Android app with the watch journal, W5):
       * the journal takes the boundary first, then `eraseBackToFirstLaunch` runs with its identity.
       * Without it the erase runs here at once.
       */
      eraseSave?: () => Promise<boolean>;
    }
  ) {}

  mount(root: HTMLElement): void {
    const save = this.saveSys.getSave();
    CompanionArchSim.reconcileOfflineElapsed(save.companion, Date.now());
    this.selectedCityId = save.playerProfile.homeCityId || 'toronto';

    this.root = root;
    this.actions.tutorialGate?.enterHome();

    this.container = document.createElement('div');
    this.container.className = 'hub-shell companion-hub';
    root.appendChild(this.container);

    this.disposers.add(
      this.bus.on('save:updated', ({ save }) => {
        if (this.activeModal === 'none') {
          this.render();
        } else if (this.activeModal === 'profile' || this.activeModal === 'sync') {
          if (this.modalEraseId !== eraseIdOf(save)) {
            this.discardErasedSheet();
          } else if (this.activeModal === 'sync') {
            this.refreshSyncExport();
          } else {
            const name = this.container?.querySelector<HTMLInputElement>('#inp-host-name');
            // A same-player update must neither overwrite a draft nor leave an untouched field stale.
            if (name && name.value === name.defaultValue && name.value !== save.playerProfile.displayName) {
              name.defaultValue = name.value = save.playerProfile.displayName;
            }
          }
        }
      })
    );
    this.disposers.add(this.bus.on('audio:changed', () => this.syncMuteUi()));
    // A refused Sync Code's message was translated in code: written again after a language change.
    this.disposers.add(
      uiTranslator.onLanguageChange(() => {
        const status = this.container?.querySelector<HTMLElement>('#sync-import-status');
        if (status && this.syncRefusal !== null) status.textContent = importRefusedText(this.syncRefusal);
        // the status banner is translated in code too (to keep its emoji from the screen reader)
        const banner = this.container?.querySelector<HTMLElement>('.hub-status-banner');
        if (banner && this.statusBanner) banner.innerHTML = this.statusBannerHtml();
      })
    );
    // A brush reminder appears on the Home screen when its time comes (checked twice a minute).
    const reminderTimer = window.setInterval(() => {
      if (this.activeModal === 'none' && !this.tutorial && this.dueReminderSlot() !== this.shownReminder) this.render();
    }, 30_000);
    this.disposers.add(() => window.clearInterval(reminderTimer));
    this.disposers.add(this.bus.on('motion:changed', () => this.syncReducedMotionUi()));
    window.addEventListener('keydown', this.keyHandler);
    for (const event of ['keydown', 'pointerdown', 'click']) {
      window.addEventListener(event, this.releaseControllerOnOtherInput, true);
      this.disposers.add(() => window.removeEventListener(event, this.releaseControllerOnOtherInput, true));
    }
    // Back from the background: a card whose floss offer has run out goes (timers may not have
    // run while the page or the Android app was hidden).
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') this.dropStaleFlossOffer();
    };
    document.addEventListener('visibilitychange', onVisible);
    this.disposers.add(() => document.removeEventListener('visibilitychange', onVisible));

    this.actions.onTabChanged(this.tab, this.selectedCityId);
    this.render();
    // The website only: a link to the VR edition, once the browser says a headset can be used.
    if (VR_PAGE_PUBLISHED) {
      void findHeadset(() => {
        if (this.activeModal === 'none' && !this.tutorial) this.render();
      });
    }
    // The Microsoft Store package only: a note when the Store has a newer version (its host knows).
    void findStoreUpdate(() => {
      if (this.activeModal === 'none' && !this.tutorial) this.render();
    });
  }

  /** Starting a game, or answering "Not now", puts the How to Play offer away for this launch. */
  private dismissTutorialOffer(): void {
    this.actions.tutorialGate?.dismissOffer();
  }

  /** Wide screens show a labelled button in the header; phones show a round ? above the deck. */
  private focusTutorialButton(): void {
    const buttons = this.container?.querySelectorAll<HTMLElement>('#btn-open-tutorial, #btn-open-tutorial-compact, #btn-open-tutorial-menu');
    const shown = Array.from(buttons ?? []).find((b) => b.getClientRects().length > 0);
    shown?.focus({ preventScroll: true });
  }

  /**
   * Dive from Home. The first Dive opens How to Play by itself, at its dive cards, and closing or
   * skipping it starts that dive; after that the guide waits in the Home menu and behind the ?
   * (the owner, November 2026). Native twin: `AppCoordinator.diveFromHome`.
   */
  private launchDive(worldId: string): void {
    const gate = this.actions.tutorialGate;
    if (gate && !gate.getProgress().opened && !this.tutorial && this.root) {
      this.openTutorial('dive', () => this.actions.onLaunchArcadeWorld(worldId));
      return;
    }
    this.actions.onLaunchArcadeWorld(worldId);
  }

  private openTutorial(startPageId?: TutorialPageId, afterClose?: () => void, scheme?: TutorialInputScheme): void {
    if (this.tutorial || !this.root) return;
    this.releaseControllerDiveTarget();
    this.actions.onPlayUiTap();
    this.actions.tutorialGate?.markOpened();
    this.render();
    this.tutorial = new TutorialOverlay({
      // F5.1: the Controls screen's rule over the same environment, so the two never disagree.
      scheme: scheme ?? tutorialSchemeFor(guideOpensOn(this.guideEnv())),
      startPageId,
      firstDive: afterClose !== undefined,
      onClose: () => {
        this.tutorial = null;
        if (afterClose) afterClose();
        else this.focusTutorialButton();
      },
      onDemoSound: (pageId) => this.actions.onPlayTutorialDemo?.(pageId),
      onUiTap: () => this.actions.onPlayUiTap(),
      // Not during the first Dive's guide: closing that one starts the dive.
      onSeeAllControls: afterClose ? undefined : () => this.openControlsFromHome(null),
    });
    this.tutorial.mount(this.root);
  }

  /** The shared guide environment; without one (tests, a bare Hub) the page's own pointer and touch. */
  private guideEnv(): GuideEnv {
    return (
      this.actions.getGuideEnv?.() ??
      webGuideEnv({ keyboardSeen: false, pad: null, lastGameplayInput: null, padActive: false, touchSeen: hasSeenTouch() })
    );
  }

  private syncMuteUi(): void {
    if (!this.container) return;
    const muted = this.actions.isMuted();
    const topBtn = this.container.querySelector<HTMLButtonElement>('#btn-toggle-mute');
    if (topBtn) {
      topBtn.innerHTML = muted ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG;
      topBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
    const modalBtn = this.container.querySelector<HTMLButtonElement>('#btn-modal-mute');
    if (modalBtn) {
      modalBtn.innerHTML = muteLabelHtml(muted);
      modalBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      modalBtn.classList.toggle('btn-primary', !muted);
    }
  }

  private syncReducedMotionUi(): void {
    const btn = this.container?.querySelector<HTMLButtonElement>('#btn-toggle-reduce-motion');
    if (!btn) return;
    const on = Boolean(this.actions.isReducedMotion?.());
    btn.textContent = on ? '✓ On' : 'Off';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('btn-primary', on);
  }

  /** The reminder due now, if a grown-up turned reminders on and that brush is not done yet. */
  private dueReminderSlot(): ReminderSlot | null {
    const prefs = readReminders();
    if (!prefs.on) return null;
    const now = new Date();
    const today = this.saveSys.getSave().dailySlotsByDate[dateKeyOf(now)];
    // a brush made in the night does not cancel today's reminders
    const morning = orderedReminderTimes(prefs).morning;
    return dueReminder(now, prefs, brushesCountedToday(today?.fullRewards ?? 0, readReminderBrushTimes(this.saveSys.getSave()), now, morning));
  }

  private releaseControllerDiveTarget(): void {
    this.controllerDiveTarget?.classList.remove('controller-home-focus');
    this.controllerDiveTarget = null;
    this.controllerDiveWorld = undefined;
  }

  private releaseControllerOnOtherInput = (event: Event): void => {
    if (event.isTrusted) this.releaseControllerDiveTarget();
  };

  private getUncoveredDiveTarget(covered: boolean): HTMLButtonElement | null {
    const container = this.container;
    if (!container?.isConnected || this.tab !== 'companion' || covered || this.hasBackTarget()) return null;
    const doc = container.ownerDocument;
    const focused = doc.activeElement;
    if (focused?.matches('input') || isEditableEventTarget(focused) || isModalDialogOpen(doc)) return null;

    const button = container.querySelector<HTMLButtonElement>('#btn-launch-arcade');
    if (!button?.dataset.worldId || button.matches(':disabled, [aria-disabled="true"]')
      || button.closest('[hidden], [inert], [aria-hidden="true"]')
      || doc.defaultView?.getComputedStyle(button).visibility !== 'visible') return null;

    const box = button.getBoundingClientRect();
    // A modal can be visually over Dive without affecting its DOM, focus or layout.
    const hit = doc.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return box.width > 0 && box.height > 0 && button.contains(hit) ? button : null;
  }

  handleGamepadSample(sample: GamepadSnapshot, covered: boolean): void {
    if (this.tutorial) {
      // The compact Home drawer can stay expanded under the guide.
      this.tutorial.handleGamepadSample(sample, covered || this.activeModal !== 'none');
      return;
    }
    const target = sample.connected ? this.getUncoveredDiveTarget(covered) : null;
    const world = target?.dataset.worldId;
    const changed = target !== this.controllerDiveTarget || world !== this.controllerDiveWorld;
    if (changed || sample.baseline) {
      this.releaseControllerDiveTarget();
      this.controllerDiveTarget = target;
      this.controllerDiveWorld = world;
    }

    // Sample the held directions even when there is no eligible target. The first sample on
    // an exposed or redrawn deck belongs to that transition; it cannot move focus or Dive.
    const menu = readMenuGamepad(this.controllerDirectionHeld, changed ? { ...sample, baseline: true } : sample);
    this.controllerDirectionHeld = menu.directionHeld;
    if (!target || !menu.command || menu.command === 'back') return;
    const owned = target.ownerDocument.activeElement === target && target.classList.contains('controller-home-focus');
    if (menu.command === 'confirm' && owned) {
      this.releaseControllerDiveTarget();
      target.click();
    } else if (!owned) {
      target.classList.add('controller-home-focus');
      target.focus({ preventScroll: true });
    }
  }

  /** True when pressing Back on Home has a guide, sheet or drawer to close before leaving the app. */
  hasBackTarget(): boolean {
    return this.tutorial !== null || this.activeModal !== 'none' || this.mobileDrawerOpen;
  }

  /** Android Back button: closes How to Play, the open sheet, or the bottom drawer. */
  handleBackPress(): boolean {
    if (this.tutorial) {
      this.tutorial.requestClose();
      return true;
    }
    if (this.activeModal !== 'none') {
      this.closeActiveModal();
      return true;
    }
    if (this.mobileDrawerOpen) {
      this.collapseMobileDrawerInPlace();
      return true;
    }
    return false;
  }

  private openModal(modal: Exclude<ActiveModal, 'none'>, openerSel: string): void {
    this.saveSys.refreshFromStorage();
    this.modalEraseId = eraseIdOf(this.saveSys.getSave());
    this.modalOpenerSelector = openerSel;
    this.activeModal = modal;
    this.render();
    this.container?.querySelector<HTMLElement>('#btn-close-modal')?.focus();
  }

  private discardErasedSheet(): void {
    if (this.activeModal === 'profile') closeParentGate();
    this.statusBanner = '';
    this.closeActiveModal(false);
  }

  /** Also check at the action itself: the storage event may still be waiting in the queue. */
  private sheetIsCurrent(sheet: 'profile' | 'sync' | 'lab'): boolean {
    if (this.activeModal !== sheet) return false;
    // Publish pending updates to all listeners. An erase can synchronously dismiss this sheet.
    this.saveSys.refreshFromStorage();
    if (this.activeModal !== sheet) return false;
    if (this.modalEraseId === eraseIdOf(this.saveSys.getSave())) return true;
    this.discardErasedSheet();
    return false;
  }

  /** Return false to abandon an action from a dismissed or superseded Profile. */
  private syncPendingName(): boolean {
    if (this.erasingViaWatch || !this.sheetIsCurrent('profile')) return false;
    const input = this.container?.querySelector<HTMLInputElement>('#inp-host-name');
    if (!input || input.value === input.defaultValue) return true;
    const { playerProfile } = this.saveSys.getSave();
    const name = truncateDisplayName(input.value.trim()) || playerProfile.displayName || 'Explorer';
    input.defaultValue = input.value = name;
    if (name !== playerProfile.displayName) {
      playerProfile.displayName = name;
      this.saveSys.save();
    }
    return this.activeModal === 'profile';
  }

  private refreshSyncExport(): void {
    const out = this.container?.querySelector<HTMLTextAreaElement>('#txt-sync-export');
    if (!out) return;
    const code = this.saveSys.exportSyncCode();
    if (out.value === code) return;
    out.value = code;
    this.clearCopyStatus();
  }

  private clearCopyStatus(): void {
    const btn = this.container?.querySelector<HTMLButtonElement>('#btn-copy-sync');
    if (btn) btn.textContent = 'Copy Current ML2: Code';
    if (this.statusBanner === 'Copied ML2: Sync Code to clipboard!') this.statusBanner = '';
    const status = this.container?.querySelector<HTMLElement>('#sync-import-status');
    if (status?.dataset.copy) status.textContent = '';
  }

  private closeActiveModal(keepTypedName = true): void {
    const closingModal = this.activeModal;
    if (closingModal === 'profile' && keepTypedName) {
      this.syncPendingName();
      if (this.activeModal === 'none') return; // a concurrent erase already closed the sheet
    }
    const opener = this.modalOpenerSelector;
    this.modalOpenerSelector = null;
    this.activeModal = 'none';
    this.leftShiftWarnOpen = false; // a Shift warning left open is closed when Settings opens again
    this.eraseSteps.putBack();
    if (closingModal === 'chart') {
      const sel = getToothByUniversal(this.selectedUniversalTooth);
      if (sel.companionArchIndex !== null) {
        this.lastTouchedCrownIdx = sel.companionArchIndex;
        this.actions.onHighlightCrown?.(sel.companionArchIndex);
      }
    }
    this.render();
    if (opener) this.container?.querySelector<HTMLElement>(opener)?.focus();
  }

  /**
   * Writes the Erase Save button's words and colour in place. The sheet is not redrawn for this:
   * a redraw would move the button under the finger.
   */
  private syncEraseButton(): void {
    const btn = this.container?.querySelector<HTMLButtonElement>('#btn-reset-save');
    if (!btn) return;
    const armed = this.eraseSteps.isArmed();
    btn.textContent = this.eraseSteps.label();
    btn.style.borderColor = armed ? '#fb7185' : '';
    btn.style.color = armed ? '#fecdd3' : '';
  }

  /** An erase through the watch settlement is under way (a second one waits for it). */
  private erasingViaWatch = false;

  /** The second tap on Erase Save: erase, then show Home as a first launch would, with no reload. */
  private eraseEverything(): void {
    const viaWatch = this.actions.eraseSave;
    if (!viaWatch) {
      void withSaveWrite(() => {
        if (this.sheetIsCurrent('profile')) this.showFreshStart(eraseBackToFirstLaunch(this.saveSys, this.actions.tutorialGate));
      }, () => this.setStatusBanner(ERASE_UNCONFIRMED));
      return;
    }
    if (this.erasingViaWatch) return;
    this.erasingViaWatch = true;
    const previousErase = this.saveSys.getSave().localEraseId;
    void viaWatch().then(
      (confirmed) => {
        this.erasingViaWatch = false;
        this.showFreshStart(confirmed);
      },
      () => {
        // The journal may already have accepted an identity. Its normal reconciliation
        // owns the retry. Starting a second local erase here would move the cutoff.
        this.erasingViaWatch = false;
        if (previousErase !== this.saveSys.getSave().localEraseId) {
          this.showFreshStart(false);
          return;
        }
        this.statusBanner = ERASE_UNCONFIRMED;
        this.closeActiveModal(false);
      }
    );
  }

  /** After the erase: what this screen held of the old player goes, and Home is a first launch's. */
  private showFreshStart(confirmed: boolean): void {
    // What this screen still holds in memory from the old player.
    this.selectedCityId = 'toronto';
    this.lastTouchedCrownIdx = null;
    this.selectedUniversalTooth = 3;
    this.quizTarget = null;
    this.quizStreak = 0;
    this.quizBest = 0;
    this.quizFeedback = null;
    this.actions.onSaveErased?.();
    this.bus.emit('companion:updated', { state: this.saveSys.getSave().companion });
    // A first launch offers How to Play on Home, so a fresh start does too.
    this.actions.tutorialGate?.enterHome();
    this.statusBanner = confirmed ? 'Save erased. You are starting fresh!' : ERASE_UNCONFIRMED;
    // The sheet's name box still holds the old player's name: closing must not save it again.
    this.closeActiveModal(false);
  }

  private refreshLabUpgrade(upgradeId: string): void {
    const scrollTop = this.container?.querySelector('.modal-sheet')?.scrollTop ?? 0;
    this.render();
    const sheet = this.container?.querySelector('.modal-sheet');
    if (sheet) sheet.scrollTop = scrollTop;
    const id = CSS.escape(upgradeId);
    const button = sheet?.querySelector<HTMLButtonElement>(`[data-equip-id="${id}"], [data-buy-id="${id}"]`);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest' });
  }

  /** Called when the player taps a city pin directly on the 3D Earth globe. */
  selectCityFromGlobe(cityId: string): void {
    if (this.tab !== 'globe') return;
    this.selectedCityId = cityId;
    this.actions.onPlayUiTap();
    this.actions.onTabChanged('globe', this.selectedCityId);
    this.render();
    this.focusCityPill(this.selectedCityId);
  }

  /** Re-render drops focus; put keyboard players back on the city they just picked. */
  private focusCityPill(cityId: string): void {
    const pill = this.container?.querySelector<HTMLElement>(`[data-city-id="${cityId}"]`);
    if (!pill) return;
    pill.focus({ preventScroll: true });
    pill.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }

  /** The banner's words, translated here, with its emoji kept from the screen reader. */
  private statusBannerHtml(): string {
    return splitDecorativeEmoji(uiTranslator.t(this.statusBanner))
      .map((part) => (part.emoji ? `<span aria-hidden="true">${escapeHtml(part.text)}</span>` : escapeHtml(part.text)))
      .join('');
  }

  setStatusBanner(text: string): void {
    this.statusBanner = text;
    if (this.activeModal === 'none') this.render();
  }

  /**
   * A finished brush's words as a card above the deck, bigger than the status pill and up for
   * BRUSH_RESULT_HOLD_SEC or until tapped (the owner, 28 November; native twin:
   * `BrushResultCardView`). Translated whole, then split, so it needs no new text. A new result
   * replaces the card that is up.
   *
   * `offersFloss` (`brushResultInvitesFloss`: a good try that never reached floss): "Start Flossing"
   * under the words, the floss Start card's own translated words, and the card stays up until it is
   * tapped or its button is used. This card is the only place it ever appears, and it belongs to
   * that one brush: it goes with the card, with Home, and is never stored. The offer runs from
   * `brushEndedAtMs`, when that brush ended (a pause, perhaps minutes ago), as natively.
   */
  showBrushResult(text: string, offersFloss = false, brushEndedAtMs = Date.now()): void {
    this.hideBrushResult(true);
    const parts = brushResultParts(uiTranslator.t(text));
    const card = document.createElement('div');
    card.className = 'brush-result-card glass-card';
    card.setAttribute('data-no-translate', '');
    // Reachable from the keyboard too: Enter, Space or Escape put it away, as a tap does. Its Start
    // Flossing button keeps Enter and Space; Escape from there puts the card away too.
    card.tabIndex = 0;
    card.addEventListener('keydown', (e) => {
      const onCard = e.target === card;
      if (e.key === 'Escape' || (onCard && (e.key === 'Enter' || e.key === ' '))) {
        e.preventDefault();
        this.hideBrushResult();
      }
    });
    // A tap anywhere on it but its button only puts it away: nothing under it hears the touch.
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    card.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target instanceof Element && e.target.closest('.brush-result-floss')) return;
      this.hideBrushResult();
    });
    // Only the words are announced, not the button under them: the live region is on the page
    // (empty) before the words go in.
    const words = document.createElement('span');
    words.className = 'brush-result-words';
    const said = document.createElement('span');
    said.className = 'brush-result-said';
    said.setAttribute('role', 'status');
    said.setAttribute('aria-live', 'polite');
    said.setAttribute('aria-atomic', 'true');
    words.append(said);
    card.append(words);
    this.brushResultEl = card;
    this.flossOfferSince = offersFloss ? brushEndedAtMs : null;
    this.placeBrushResult();
    // Filled a moment after it is on the page, so a screen reader hears the words arrive; then it
    // rises a few points and fades in (Reduce Motion: only fades, see main.css).
    const fill = (): void => {
      if (parts.icon) {
        const icon = document.createElement('span');
        icon.className = 'brush-result-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = parts.icon;
        card.prepend(icon);
      }
      const headline = document.createElement('strong');
      headline.className = 'brush-result-headline';
      headline.textContent = parts.headline;
      said.append(headline);
      if (parts.detail) {
        const detail = document.createElement('span');
        detail.className = 'brush-result-detail';
        detail.textContent = parts.detail;
        said.append(detail);
      }
      if (offersFloss) {
        const floss = document.createElement('button');
        floss.type = 'button';
        floss.className = 'btn btn-sm brush-result-floss';
        floss.innerHTML = '<span aria-hidden="true">&#9654;&#xFE0E;</span> <span class="brush-result-floss-label"></span>';
        const label = floss.querySelector<HTMLElement>('.brush-result-floss-label');
        if (label) label.textContent = this.startFlossLabel();
        floss.addEventListener('click', (e) => {
          e.stopPropagation();
          this.startFlossFromBrushCard(card);
        });
        words.append(floss);
      }
      void card.offsetWidth;
      card.classList.add('shown');
    };
    this.brushResultTimers.push(window.setTimeout(fill, 40));
    // Up for its time, unless it invites flossing: then until it is tapped, its button is used or
    // the offer runs out (`BRUSH_RESULT_FLOSS_OFFER_SEC`, also checked on coming back to the page).
    this.brushResultTimers.push(
      window.setTimeout(
        () => this.hideBrushResult(),
        offersFloss
          ? Math.max(0, brushEndedAtMs + BRUSH_RESULT_FLOSS_OFFER_SEC * 1000 - Date.now())
          : 40 + BRUSH_RESULT_HOLD_SEC * 1000,
      ),
    );
  }

  /** A card whose floss offer has run out is put away (back from the background, or a late check). */
  private dropStaleFlossOffer(): void {
    if (this.flossOfferSince === null || !this.brushResultEl) return;
    if (!brushResultFlossOfferOpen(this.flossOfferSince, Date.now())) this.hideBrushResult(true);
  }

  /** "Start Flossing" in the player's language: the floss Start card's own words (no new text). */
  private startFlossLabel(): string {
    return BrushCoachCopy.stageStartLabels(this.actions.getLanguage?.() ?? 'en').startFloss;
  }

  /** The card's "Start Flossing": only while that very card is up; the card goes, the floss starts. */
  private startFlossFromBrushCard(card: HTMLElement): void {
    if (this.brushResultEl !== card) return;
    if (this.flossOfferSince === null || !brushResultFlossOfferOpen(this.flossOfferSince, Date.now())) {
      this.hideBrushResult(true);
      return;
    }
    this.hideBrushResult(true);
    this.dismissTutorialOffer();
    this.actions.onStartFlossOnly?.();
  }

  /**
   * The language's words have loaded (or changed): the brush button and a card's "Start Flossing"
   * lay out their translated words themselves, so they are written again here, in place.
   */
  refreshLanguage(): void {
    const brush = this.container?.querySelector<HTMLButtonElement>('#btn-start-brush-along');
    if (brush) {
      const fresh = document.createElement('div');
      fresh.innerHTML = this.brushButtonHtml();
      const next = fresh.firstElementChild as HTMLButtonElement | null;
      if (next) {
        brush.setAttribute('aria-label', next.getAttribute('aria-label') ?? '');
        brush.innerHTML = next.innerHTML;
      }
    }
    const floss = this.brushResultEl?.querySelector<HTMLElement>('.brush-result-floss-label');
    if (floss) floss.textContent = this.startFlossLabel();
  }

  /**
   * The 2-Minute Brush button: its translated label laid out as two lines ("2 min Brush" over
   * "Pick", `homeBrushLabelLines`), the toothbrush in front. The page translator leaves it alone
   * (it would not know the two halves): the label is translated whole here, from the English the
   * translator's list holds.
   */
  private brushButtonHtml(): string {
    // The brush button names the rinse only when it is enabled.
    // (native: BrushCoachCopy.hubStartBrushLabel(for:rinse:)).
    const english = readIncludeRinse() ? '🪥 2-Min Brush • Floss • Rinse' : '🪥 2-Min Brush • Floss';
    const whole = uiTranslator.t(english);
    const lines = homeBrushLabelLines(whole);
    const head = brushResultParts(lines.headline);
    const spoken = lines.detail ? `${head.headline}, ${lines.detail}` : head.headline;
    return `<button type="button" id="btn-start-brush-along" class="btn brush-cta" data-no-translate aria-label="${escapeHtml(spoken)}">${
      head.icon ? `<span class="brush-cta-icon" aria-hidden="true">${escapeHtml(head.icon)}</span>` : ''
    }<span class="brush-cta-words"><span class="brush-cta-head">${escapeHtml(head.headline)}</span>${
      lines.detail ? `<span class="brush-cta-sub">${escapeHtml(lines.detail)}</span>` : ''
    }</span></button>`;
  }

  /** Fades the brush card out (tapped, or its time is up); `now` drops it at once. */
  private hideBrushResult(now = false): void {
    this.brushResultTimers.forEach((t) => window.clearTimeout(t));
    this.brushResultTimers = [];
    // A card still fading from before goes at once (a new result came within its fade).
    if (now && this.fadingBrushResultEl) {
      this.fadingBrushResultEl.remove();
      this.fadingBrushResultEl = null;
    }
    const card = this.brushResultEl;
    if (!card) return;
    this.brushResultEl = null;
    this.flossOfferSince = null;
    if (now) {
      card.remove();
      return;
    }
    // While it fades it takes no taps: they belong to the scene under it again.
    card.style.pointerEvents = 'none';
    card.classList.remove('shown');
    this.fadingBrushResultEl = card;
    window.setTimeout(() => {
      card.remove();
      if (this.fadingBrushResultEl === card) this.fadingBrushResultEl = null;
    }, 400);
  }

  /** The hub redraws its whole screen: put the brush card back in this drawing's slot. */
  private placeBrushResult(): void {
    if (this.brushResultEl) this.container?.querySelector('.brush-result-slot')?.append(this.brushResultEl);
  }

  /** Each campaign city's piece of the Starlight Sparkle. */
  private molarFinishes(): MolarFinish[] {
    const worlds = this.saveSys.getSave().worlds;
    return FINALE_WORLD_IDS.map((id) => molarFinishForGrade(worlds[id]?.bestGrade, Boolean(worlds[id]?.completed)));
  }

  /** The Starlight Sparkle on the top bar: a piece for every city cleaned. Complete, it replays the ending. */
  private buildMolarPillHtml(): string {
    const finishes = this.molarFinishes();
    const count = finishes.filter((f) => f !== 'empty').length;
    const complete = count === finishes.length;
    const label = complete ? 'Watch the ending' : `Starlight Sparkle: ${count} of 5`;
    return `<button type="button" id="btn-prize-molar" class="pill-badge molar-pill${complete ? ' complete' : ''}" aria-label="${label}" title="${label}">
      ${prizeMolarIconSvg(finishes)}<strong>${count}</strong><span class="currency-lbl">/5</span>
    </button>`;
  }

  /** Narrow phones have no room in the header, so there the Starlight Sparkle floats opposite the ? button. */
  private buildMolarFabHtml(): string {
    const finishes = this.molarFinishes();
    const count = finishes.filter((f) => f !== 'empty').length;
    const complete = count === finishes.length;
    const label = complete ? 'Watch the ending' : `Starlight Sparkle: ${count} of 5`;
    return `<button type="button" id="btn-prize-molar-fab" class="btn btn-icon molar-fab ui-interactive${complete ? ' complete' : ''}" aria-label="${label}" title="${label}">
      ${prizeMolarIconSvg(finishes, 24)}
    </button>`;
  }

  /** Collapses the mobile secondary drawer in O(1) without rebuilding DOM during active 3D touch/orbit. */
  private collapseMobileDrawerInPlace(): void {
    if (!this.mobileDrawerOpen) return;
    this.mobileDrawerOpen = false;
    const deck = this.container?.querySelector<HTMLElement>('.hub-bottom-deck');
    deck?.classList.remove('drawer-open');
    const toggle = this.container?.querySelector<HTMLButtonElement>('#btn-toggle-hub-drawer');
    if (toggle) {
      toggle.setAttribute('aria-expanded', 'false');
      toggle.textContent = this.tab === 'globe' ? '▴ Info' : '▴ More';
    }
  }

  /**
   * Live educational readout when the player taps or rubs a sculpted 3D crown on the Companion Arch.
   * Updates only the lightweight readout slot (`O(1)` when staying on the same crown) so rubbing never
   * interrupts pointer tracking or rebuilds the Hub DOM.
   */
  notifyToothTouched(toothIndex: number): void {
    if (this.tab !== 'companion' || this.activeModal !== 'none') return;
    this.collapseMobileDrawerInPlace();
    if (this.lastTouchedCrownIdx === toothIndex) return;
    this.lastTouchedCrownIdx = toothIndex;
    const summary = getCompanionCrownSummary(toothIndex);
    this.selectedUniversalTooth = summary.upperTooth.universal;

    const callout = this.container?.querySelector<HTMLElement>('.hub-center-callout');
    callout?.classList.add('has-tooth-readout');
    const slot = this.container?.querySelector<HTMLElement>('#hub-tooth-readout-slot');
    if (slot) {
      slot.innerHTML = this.buildTouchedCrownPillHtml();
      this.bindTouchedCrownPill();
    }
  }

  private buildTouchedCrownPillHtml(): string {
    if (this.tab !== 'companion') return '';
    const resetBtn = this.viewOffCenter
      ? `<div style="margin-top:6px;"><button type="button" id="btn-reset-view" class="btn btn-sm ui-interactive" aria-label="Reset 3D view to center">⟲ Reset View</button></div>`
      : '';
    if (this.lastTouchedCrownIdx === null) return resetBtn;
    const s = getCompanionCrownSummary(this.lastTouchedCrownIdx);
    return `${resetBtn}
      <div style="margin-top:6px;">
        <button
          type="button"
          id="btn-inspect-touched-tooth"
          class="btn btn-sm tooth-readout-pill ui-interactive"
          title="Open the tooth chart at this tooth"
        >
          <span>🦷 <strong>${escapeHtml(s.toothTypeLabel)}</strong> • US #${s.upperTooth.universal}/#${s.lowerTooth.universal} • FDI ${s.upperTooth.fdi}/${s.lowerTooth.fdi}</span>
          <span style="color:#fde68a;font-weight:700;">Chart →</span>
        </button>
      </div>
    `;
  }

  /** Called when the 3D Companion view is orbited away from (or back to) its default framing. */
  setViewOffCenter(off: boolean): void {
    if (off) this.collapseMobileDrawerInPlace();
    if (this.viewOffCenter === off) return;
    this.viewOffCenter = off;
    if (this.tab !== 'companion' || this.activeModal !== 'none') return;
    const slot = this.container?.querySelector<HTMLElement>('#hub-tooth-readout-slot');
    if (slot) {
      slot.innerHTML = this.buildTouchedCrownPillHtml();
      this.bindTouchedCrownPill();
    }
  }

  private bindTouchedCrownPill(): void {
    this.container?.querySelector('#btn-reset-view')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.actions.onResetCompanionView?.();
      this.setViewOffCenter(false);
    });
    this.container?.querySelector('#btn-inspect-touched-tooth')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.openModal('chart', '#btn-open-chart');
    });
  }

  private rerenderModalKeepingScroll(focusSel: string): void {
    const prevScroll = this.container?.querySelector<HTMLElement>('.modal-sheet')?.scrollTop ?? 0;
    this.render();
    const nextSheet = this.container?.querySelector<HTMLElement>('.modal-sheet');
    if (nextSheet) nextSheet.scrollTop = prevScroll;
    this.container?.querySelector<HTMLElement>(focusSel)?.focus();
  }

  private render(): void {
    // a redraw empties the Sync sheet's message: a refusal shown before it is gone
    this.syncRefusal = null;
    if (!this.container) return;
    this.releaseControllerDiveTarget();
    const save = this.saveSys.getSave();
    const comp = save.companion;
    const skin =
      REALISTIC_SKIN_TONES[save.playerProfile.skinToneIndex] ?? REALISTIC_SKIN_TONES[3];
    const homeCity = getHostCityById(save.playerProfile.homeCityId);
    const activeCity = getHostCityById(this.selectedCityId);

    const needsPulpRescue = comp.pulpIntegrity <= 0;
    const inSmoothBask = comp.smoothnessIndex >= SMOOTH_BASK_THRESHOLD && !needsPulpRescue;

    const floatingStatusText = needsPulpRescue
      ? '🚨 Acid reached the pulp! Send HYDRA-1 to save the tooth!'
      : inSmoothBask
        ? '✨ Smooth Bask is on • Earning +6 Fluoride Ions each hour'
        : comp.enamelShield < 100
          ? '⚠️ Acid from treats! • 2-Min Brush or Dive to clean'
          : '💧 Teeth are safe • Rub or tap the teeth • Drag the gums to turn';

    const splatCount = this.actions.getSplatCount?.() ?? 0;
    const splatHint =
      this.tab === 'companion' && splatCount > 0
        ? `<div class="splat-hint-pill">🫧 Rub ${splatCount} sugar splat${splatCount > 1 ? 's' : ''} off the teeth, or do a 2-Min Brush or Dive!</div>`
        : '';
    const globeHint =
      this.tab === 'globe'
        ? `<div class="splat-hint-pill">🌍 Tap a glowing city on the globe to pick your next dive</div>`
        : '';
    // On the first few launches the Home screen offers the How to Play guide. It is only an
    // offer: after that the guide lives behind the ? button in the top bar.
    const welcomeTipHtml =
      this.tab === 'companion' && this.actions.tutorialGate?.isOfferVisible()
        ? `
          <div id="hub-tutorial-offer" class="welcome-tip-card ui-interactive" role="region" aria-label="${TUTORIAL_COPY.buttonLabel}">
            <div class="welcome-tip-copy">
              <strong style="color:#5eead4;">${TUTORIAL_COPY.offerTitle}</strong>
              <span class="mob-hide"> ${TUTORIAL_COPY.offerBody}</span>
            </div>
            <div class="tutorial-offer-actions">
              <button type="button" id="btn-tutorial-decline" class="btn btn-sm">${TUTORIAL_COPY.offerDecline}</button>
              <button type="button" id="btn-tutorial-accept" class="btn btn-sm btn-primary">${TUTORIAL_COPY.offerAccept}</button>
            </div>
          </div>
        `
        : '';
    const muted = this.actions.isMuted();
    const hasToothReadout = this.tab === 'companion' && this.lastTouchedCrownIdx !== null;
    const reminderSlot = this.dueReminderSlot();
    this.shownReminder = reminderSlot;
    const reminderHtml = reminderSlot
      ? `<button type="button" id="btn-reminder-brush" class="btn btn-gold btn-sm hub-reminder-pill ui-interactive"><span aria-hidden="true">⏰</span> <span>${REMINDER_TEXT[reminderSlot]}</span></button>`
      : '';
    const showStatusPill =
      !reminderSlot && !(splatHint && !needsPulpRescue) && !welcomeTipHtml && !(this.tab === 'globe' && globeHint);
    // The Windows Store app's update note: Home only, and it waits behind the brush reminder and
    // the How to Play offer.
    const storeNoteHtml = this.tab === 'companion' && !reminderSlot && !welcomeTipHtml ? storeUpdateHtml() : '';

    const bottomDeckHtml =
      this.tab === 'companion'
        ? this.buildCompanionDeckHtml()
        : this.buildGlobeCampaignDeckHtml(activeCity.id);

    const claimPillHtml =
      save.companion.unclaimedIdleIons > 0
        ? `<button type="button" id="btn-claim-reservoir" class="btn btn-gold btn-sm hub-claim-pill" title="✨ Claim +${save.companion.unclaimedIdleIons} Fluoride Ions" aria-label="✨ Claim +${save.companion.unclaimedIdleIons} Fluoride Ions">
            <span class="mob-hide">✨ </span>+${save.companion.unclaimedIdleIons}
          </button>`
        : '';

    this.container.innerHTML = `
      <div class="hub-top-bar glass-card ui-interactive">
        <div class="row-between hub-header-row-1">
          <button type="button" id="btn-open-profile" class="btn btn-sm hub-profile-btn" aria-label="Host Profile: ${escapeHtml(save.playerProfile.displayName)}" title="Customize Host & Skin Tone">
            <span style="width:14px;height:14px;border-radius:50%;background:${skin.hex};border:1px solid #fff;display:inline-block;flex-shrink:0;"></span>
            <span class="hub-profile-label"><span data-no-translate>${escapeHtml(save.playerProfile.displayName)}</span> • ${escapeHtml(homeCity.city)}</span>
          </button>

          <div class="row-wrap hub-currency-row">
            ${this.tab === 'companion' ? claimPillHtml : ''}
            <span class="pill-badge" title="Fluoride Ions (game money)">✦ <strong id="val-ions">${save.fluorideIons}</strong><span class="currency-lbl"> Ions</span></span>
            <span class="pill-badge" title="Habit Stamps (you never lose them!)">🦷 <strong id="val-stamps">${save.totalBrushStamps}</strong><span class="currency-lbl"> Stamps</span></span>
            ${this.buildMolarPillHtml()}
            <button
              type="button"
              id="btn-toggle-mute"
              class="btn btn-sm btn-icon"
              aria-label="${muteButtonLabel(currentLegendContext())}"
              aria-pressed="${muted ? 'true' : 'false'}"
              title="${muteButtonLabel(currentLegendContext())}"
            >
              ${muted ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG}
            </button>
            <button
              type="button"
              id="btn-open-tutorial"
              class="btn btn-sm hub-help-btn hub-help-wide"
              aria-label="${TUTORIAL_COPY.buttonLabel}"
              title="${TUTORIAL_COPY.buttonLabel}"
            >
              <span aria-hidden="true">?</span><span class="mob-hide">${TUTORIAL_COPY.buttonLabel}</span>
            </button>
            <button
              type="button"
              id="btn-open-controls"
              class="btn btn-sm hub-help-btn hub-help-wide"
              aria-label="Controls"
              title="Controls"
            >
              ${GAMEPAD_ICON_SVG}<span class="mob-hide">Controls</span>
            </button>
          </div>
        </div>

        <div class="row-between hub-header-row-2" style="margin-top:7px;">
          <div class="seg-tabs hub-mode-tabs" role="tablist" aria-label="Hub View">
            <button
              type="button"
              id="tab-companion"
              role="tab"
              aria-selected="${this.tab === 'companion' ? 'true' : 'false'}"
              class="seg-tab ${this.tab === 'companion' ? 'active' : ''}"
            >
              <span class="mob-hide">🦷 Smooth Bask</span><span class="mob-only">🦷 Bask</span>
            </button>
            <button
              type="button"
              id="tab-globe"
              role="tab"
              aria-selected="${this.tab === 'globe' ? 'true' : 'false'}"
              class="seg-tab ${this.tab === 'globe' ? 'active' : ''}"
            >
              <span class="mob-hide">🌍 Earth Campaign</span><span class="mob-only">🌍 Globe</span>
            </button>
          </div>
          ${VR_PAGE_PUBLISHED ? vrLinkHtml() : ''}
          <div class="hub-bonus-readout" style="font-size:0.72rem;color:var(--text-muted);">
            ${save.remineralizedOverdriveRuns > 0 ? `⚡ Overdrive (${save.remineralizedOverdriveRuns}) ` : ''}
            ${save.pendingSupplyBeacons > 0 ? `📡 Beacons (${save.pendingSupplyBeacons})` : ''}
          </div>
        </div>
      </div>

      <div class="hub-center-callout${hasToothReadout ? ' has-tooth-readout' : ''}">
        ${reminderHtml}
        ${storeNoteHtml}
        ${showStatusPill ? `<div class="bask-floating-pill">
          ${floatingStatusText}
        </div>` : ''}
        <div id="hub-tooth-readout-slot">${this.buildTouchedCrownPillHtml()}</div>
        ${splatHint}${globeHint}
        ${welcomeTipHtml}
        ${
          this.statusBanner
            ? `<div role="status" aria-live="polite" class="hub-status-banner" data-no-translate>${this.statusBannerHtml()}</div>`
            : ''
        }
      </div>

      <div class="brush-result-slot"></div>

      <div class="hub-fab-row">
        ${this.buildMolarFabHtml()}
        <span class="hub-help-fabs">
          <button
            type="button"
            id="btn-open-controls-compact"
            class="btn btn-icon hub-help-btn hub-help-fab ui-interactive"
            aria-label="Controls"
            title="Controls"
          >${GAMEPAD_ICON_SVG}</button>
          <button
            type="button"
            id="btn-open-tutorial-compact"
            class="btn btn-icon hub-help-btn hub-help-fab ui-interactive"
            aria-label="${TUTORIAL_COPY.buttonLabel}"
            title="${TUTORIAL_COPY.buttonLabel}"
          >?</button>
        </span>
      </div>

      <div class="hub-bottom-deck glass-card ui-interactive${this.mobileDrawerOpen ? ' drawer-open' : ''}">
        ${bottomDeckHtml}
      </div>

      ${this.activeModal !== 'none' ? this.buildModalHtml() : ''}
    `;

    this.placeBrushResult();
    this.bindEvents();
  }

  private buildCompanionDeckHtml(): string {
    const save = this.saveSys.getSave();
    const comp = save.companion;
    const homeCity = getHostCityById(save.playerProfile.homeCityId);
    const treat = homeCity.signatureTreat;
    const needsPulpRescue = comp.pulpIntegrity <= 0;
    const fallbackHomeWorldId = isPlayableWorld(homeCity.worldId) ? homeCity.worldId : 'world_1';
    const divePick = pickRecommendedDiveWorld(save.worlds, fallbackHomeWorldId);
    const diveWorldId = isPlayableWorld(divePick.worldId) ? divePick.worldId : fallbackHomeWorldId;
    const diveWorldTitle = getCartridgeById(diveWorldId).title;
    // Name the city Dive goes to and its place in the campaign (also for a replay once all five are
    // clean), from the world the button launches, exactly as the native Home does.
    const diveCity = HOST_CITIES.find((h) => h.worldId === diveWorldId)?.city ?? diveWorldTitle;
    const diveCityShort = shortCityName(diveCity);
    const diveStage = campaignStageNumber(diveWorldId);
    const affordableLabCount = countAffordableLockedUpgrades(
      save.fluorideIons,
      save.unlockedUpgrades,
      UPGRADE_CATALOG
    );
    const meters = [
      {
        label: 'Smooth',
        val: Math.round(comp.smoothnessIndex),
        color: comp.smoothnessIndex >= SMOOTH_BASK_THRESHOLD ? '#2dd4bf' : '#38bdf8',
      },
      { label: 'Enamel', val: Math.round(comp.enamelShield), color: '#67e8f9' },
      { label: 'Dentin', val: Math.round(comp.dentinShield), color: '#fbbf24' },
      {
        label: 'Pulp',
        val: Math.round(comp.pulpIntegrity),
        color: comp.pulpIntegrity <= 25 ? '#fb7185' : '#34d399',
      },
    ];

    return `
      <div class="shield-grid">
        ${meters
          .map(
            (m) => `
          <div class="mini-meter">
            <div class="mini-meter-label">
              <span>${m.label}</span>
              <strong style="color:#fff;">${m.val}%</strong>
            </div>
            <div class="mini-meter-bar">
              <div class="mini-meter-fill" style="width:${m.val}%;background:${m.color};"></div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>

      <div class="hub-dock-row">
        <div class="hub-dock-actions">
          ${this.brushButtonHtml()}
          ${
            needsPulpRescue
              ? `<button type="button" id="btn-launch-rescue" class="btn btn-danger city-cta">
                  <span class="mob-hide">🚨 90s Pulp Rescue!</span><span class="mob-only">🚨 Rescue!</span>
                </button>`
              : `<button type="button" id="btn-launch-arcade" class="btn city-cta" data-world-id="${diveWorldId}" title="${escapeHtml(diveWorldTitle)}">
                  <span class="city-cta-play" aria-hidden="true">&#9654;&#xFE0E;</span><span class="city-cta-words"><span class="mob-hide"><span>${diveStage !== null ? `Dive ${diveStage} of 5` : 'Dive'}</span> · <span>${escapeHtml(diveCityShort)}</span></span><span class="mob-only"><span class="city-cta-name">${escapeHtml(diveCityShort)}</span>${diveStage !== null ? `<span class="dive-stage">${diveStage}/5</span>` : ''}</span></span>
                </button>`
          }
          <button
            type="button"
            id="btn-toggle-hub-drawer"
            class="btn btn-sm hub-drawer-toggle${affordableLabCount > 0 && !this.mobileDrawerOpen ? ' has-badge' : ''}"
            aria-expanded="${this.mobileDrawerOpen ? 'true' : 'false'}"
            aria-label="Menu"
          >${this.mobileDrawerOpen ? '▾ Less' : affordableLabCount > 0 ? `▴ More • ${affordableLabCount}` : '▴ More'}</button>
        </div>
      </div>

      <div class="hub-drawer-collapsible">
        <div class="row-between" style="flex-wrap:wrap;">
          <button type="button" id="btn-feed-treat" class="btn btn-sm" title="${escapeHtml(treat.phDropNote)}">
            ${treat.emoji} Treat: ${escapeHtml(treat.name)} (+${TREAT_ION_REWARD} Ions)
          </button>

          <div class="row-wrap">
            <button type="button" id="btn-open-lab" class="btn btn-sm${affordableLabCount > 0 ? ' btn-gold' : ''}">${UPGRADES_ICON_SVG}<span>Upgrades</span>${affordableLabCount > 0 ? `<span>(${affordableLabCount})</span>` : ''}</button>
            <button type="button" id="btn-open-history" class="btn btn-sm">${ALMANAC_ICON_SVG}<span>Almanac</span></button>
            <button type="button" id="btn-open-chart" class="btn btn-sm" title="Tooth Number Chart (all 32 teeth)">${ATLAS_ICON_SVG}<span>32-Tooth Atlas</span></button>
            <button type="button" id="btn-open-sync" class="btn btn-sm">${SYNC_ICON_SVG}<span>Sync</span></button>
            <button type="button" id="btn-replay-cosmic" class="btn btn-sm" title="Replay the Star Story Intro">${INTRO_ICON_SVG}<span>Cosmic Intro</span></button>
            <button type="button" id="btn-open-tutorial-menu" class="btn btn-sm">${HELP_ICON_SVG}<span>${TUTORIAL_COPY.buttonLabel}</span></button>
            <button type="button" id="btn-open-controls-menu" class="btn btn-sm">${GAMEPAD_ICON_SVG}<span>Controls</span></button>
            <button type="button" id="btn-open-charity" class="btn btn-sm btn-charity-pill" title="Liked MouthLife? Help SmileOnU give free dental care">${HEART_ICON_SVG}<span>SmileOnU</span></button>
            <button type="button" id="btn-open-settings" class="btn btn-sm">${SETTINGS_ICON_SVG}<span>Profile & Settings</span></button>
          </div>
        </div>
      </div>
    `;
  }

  private buildGlobeCampaignDeckHtml(cityId: string): string {
    const save = this.saveSys.getSave();
    const city = getHostCityById(cityId);
    const rec = save.worlds[city.worldId];
    const hist = getHistoryNoteById(city.historyNoteId);
    const stampUnlocked = save.totalBrushStamps >= city.unlockStampsRequired;

    const campaignIds = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'];
    const cleared = campaignIds.filter((id) => save.worlds[id]?.completed).length;
    const isCityUnlocked = (c: (typeof HOST_CITIES)[number]): boolean =>
      isCampaignWorldUnlocked(c.worldId, save.worlds, save.totalBrushStamps, c.unlockStampsRequired, campaignIds);
    const worldUnlocked = isCityUnlocked(city);
    const stageIdx = campaignIds.indexOf(city.worldId);
    const bonusLocked = stageIdx < 0 && !worldUnlocked;
    const journeyHint = cleared < campaignIds.length ? 'Finish all five cities first.' : 'Finish the previous stop first.';
    const prevWorldTitle =
      stageIdx > 0 && isPlayableWorld(campaignIds[stageIdx - 1])
        ? getCartridgeById(campaignIds[stageIdx - 1]).title
        : 'Previous World';
    const gradeBadge = (worldId: string): string => {
      const g = save.worlds[worldId]?.bestGrade;
      if (!g || g === 'NONE') return '';
      return ` <span class="grade-chip grade-${g}">${g === 'FLUORAPATITE_GOLD' ? '★ GOLD' : g}</span>`;
    };

    return `
      <div class="hub-drawer-collapsible globe-drawer-top">
        <div class="row-between" style="flex-wrap:wrap;">
          <div class="campaign-progress" id="campaign-progress" style="margin-bottom:0;">
            ${cleared}/5 Worlds Cleared • ${save.unlockedHistoryNotes.length}/${HISTORICAL_FIELD_NOTES.length} Field Notes • ${save.unlockedUpgrades.length}/${UPGRADE_CATALOG.length} Lab Upgrades${cleared >= campaignIds.length ? ' • 🛰️ Campaign Mastered!' : ''}
          </div>
          <div class="row-wrap">
            <button type="button" id="btn-open-chart" class="btn btn-sm" title="Tooth Number Chart">${ATLAS_ICON_SVG}<span>32-Tooth Atlas</span></button>
            <button type="button" id="btn-open-charity" class="btn btn-sm btn-charity-pill" title="Liked MouthLife? Help SmileOnU give free dental care around the world">${HEART_ICON_SVG}<span>SmileOnU</span></button>
          </div>
        </div>
      </div>
      <div class="city-strip">
        ${ALL_CITIES.map((c) => {
          const unlockedPill = isCityUnlocked(c);
          return `
          <button
            type="button"
            class="city-pill ${c.id === city.id ? 'active' : ''}"
            data-city-id="${c.id}"
            aria-pressed="${c.id === city.id ? 'true' : 'false'}"
          >
            ${unlockedPill ? (!campaignIds.includes(c.worldId) ? '✦' : c.isOrbital ? '🛰️' : '📍') : '🔒'} ${escapeHtml(c.city)}${gradeBadge(c.worldId)}
          </button>
        `;
        }).join('')}
      </div>

      <div class="hub-drawer-collapsible globe-story-card" style="background:rgba(4,16,28,0.68);border:1px solid rgba(94,234,212,0.2);border-radius:12px;padding:9px 11px;">
        <div class="row-between">
          <div class="row-wrap">
            <span style="width:14px;height:14px;border-radius:50%;background:${city.hostSkinToneHex};border:1px solid #fff;display:inline-block;"></span>
            <strong style="font-size:0.88rem;">${escapeHtml(city.hostName)}</strong>
            <span style="font-size:0.74rem;color:var(--text-muted);">• ${escapeHtml(city.hostRole)}</span>
          </div>
          <span class="pill-badge">${rec?.bestGrade && rec.bestGrade !== 'NONE' ? `Best: ${rec.bestGrade}` : worldUnlocked ? 'Unrated' : '🔒 Locked'}</span>
        </div>
        <p style="margin:5px 0;font-size:0.77rem;color:#cbd5e1;line-height:1.38;">
          ${escapeHtml(city.scenarioSummary)}
        </p>
        ${
          hist
            ? `<div style="font-size:0.72rem;color:#5eead4;">
                📜 <strong><span>${escapeHtml(hist.yearLabel)}</span>:</strong> ${escapeHtml(hist.title)}
              </div>`
            : ''
        }
      </div>

      <div class="row-between globe-launch-row">
        <span class="globe-blurb-copy" style="font-size:0.74rem;color:var(--text-muted);">
          ${
            city.playableInSlice && isPlayableWorld(city.worldId) && worldUnlocked
              ? `<strong style="color:#5eead4;">${escapeHtml(getCartridgeById(city.worldId).title)}</strong><span class="mob-hide"> • ${escapeHtml(
                  getCartridgeById(city.worldId).challengeBlurb ?? '3 Zones • Brush + Floss Zip + Fluoride Surge'
                )}</span><span class="mob-only"> • ${escapeHtml(city.hostName)}</span>`
              : bonusLocked ? `🔒 <span>${journeyHint}</span>`
              : city.playableInSlice && isPlayableWorld(city.worldId)
                ? `<strong style="color:#fde68a;">🔒 ${escapeHtml(getCartridgeById(city.worldId).title)}</strong> • Clear ${escapeHtml(prevWorldTitle)} or ${city.unlockStampsRequired} Stamps (${save.totalBrushStamps}/${city.unlockStampsRequired})`
                : `<span class="mob-hide">Coming Soon • </span>${stampUnlocked ? 'Milestone Reached!' : `Unlocks at ${city.unlockStampsRequired} Stamps`}`
          }
        </span>
        <div class="row-wrap" style="flex-wrap:nowrap;flex-shrink:0;">
          ${
            city.playableInSlice && isPlayableWorld(city.worldId) && worldUnlocked
              ? `<button type="button" id="btn-globe-dive" class="btn btn-primary">
                  <span class="mob-hide">🚀 Dive Into ${escapeHtml(city.city)} →</span><span class="mob-only">🚀 Dive →</span>
                </button>`
              : `<button type="button" id="btn-open-history" class="btn btn-sm">
                  ${ALMANAC_ICON_SVG}<span>Almanac</span>
                </button>`
          }
          <button
            type="button"
            id="btn-toggle-hub-drawer"
            class="btn btn-sm hub-drawer-toggle"
            aria-expanded="${this.mobileDrawerOpen ? 'true' : 'false'}"
            aria-label="Show or hide City Story, Tooth Chart and Progress"
          >${this.mobileDrawerOpen ? '▾ Less' : '▴ Info'}</button>
        </div>
      </div>
    `;
  }

  /**
   * Settings' "Also scrub with Left Shift" toggle (slice 1.5): removing it happens at once, adding
   * it opens the Shift warning first.
   */
  private requestLeftShift(): void {
    if (this.actions.isScrubWithLeftShift?.()) {
      this.leftShiftWarnOpen = false;
      this.actions.onSetScrubWithLeftShift?.(false);
      this.rerenderModalKeepingScroll('#btn-toggle-left-shift');
      return;
    }
    this.leftShiftWarnOpen = true;
    this.rerenderModalKeepingScroll('#btn-settings-shift-confirm');
  }

  /** "Use Left Shift" in Settings' Shift warning. */
  private confirmLeftShift(): void {
    this.leftShiftWarnOpen = false;
    this.actions.onSetScrubWithLeftShift?.(true);
    this.rerenderModalKeepingScroll('#btn-toggle-left-shift');
  }

  /** Cancel in Settings' Shift warning: nothing changes. */
  private cancelLeftShift(): void {
    this.leftShiftWarnOpen = false;
    this.rerenderModalKeepingScroll('#btn-toggle-left-shift');
  }

  /**
   * Settings' "Controls" (slice 2.2g-b): the Controls screen over Settings, landing on "How buttons
   * work". Settings shows what it changed when it closes.
   */
  private openControls(): void {
    openControlsScreen({
      focus: 'scrub',
      onClose: () => {
        if (this.activeModal !== 'profile') return;
        this.rerenderModalKeepingScroll('#btn-open-controls-settings');
      },
      onPlayTutorial: (input) => {
        this.closeActiveModal();
        this.openTutorial(undefined, undefined, tutorialSchemeForInput(input));
      },
    });
  }

  /** The Hub's Controls buttons (2.2g-d): the screen over Home; focus comes back to the button. */
  private openControlsFromHome(opener: HTMLElement | null): void {
    this.actions.onPlayUiTap();
    const id = opener?.id;
    openControlsScreen({
      onClose: () => {
        const again = id ? this.container?.querySelector<HTMLElement>(`#${id}`) : null;
        if (again && again.getClientRects().length > 0) again.focus({ preventScroll: true });
        else this.focusTutorialButton();
      },
      onPlayTutorial: (input) => this.openTutorial(undefined, undefined, tutorialSchemeForInput(input)),
    });
  }

  private buildModalHtml(): string {
    const save = this.saveSys.getSave();

    if (this.activeModal === 'profile') {
      const reduced = Boolean(this.actions.isReducedMotion?.());
      const vibration = this.actions.isVibrationOn?.() ?? true;
      const textSize = this.actions.getTextSize?.() ?? 'standard';
      const autoScrub = Boolean(this.actions.isScrubWhileMoving?.());
      const leftShift = Boolean(this.actions.isScrubWithLeftShift?.());
      const onMac = runsOnMac(typeof navigator === 'undefined' ? undefined : navigator);
      const rinseOn = readIncludeRinse();
      const reminders = readReminders();
      const week = brushWeek(save.dailySlotsByDate);
      const brushes = brushCount(week);
      let dayFormat: Intl.DateTimeFormat;
      try {
        dayFormat = new Intl.DateTimeFormat(this.actions.getLanguage?.() ?? 'en', { weekday: 'narrow' });
      } catch {
        dayFormat = new Intl.DateTimeFormat('en', { weekday: 'narrow' });
      }
      const muted = this.actions.isMuted();
      return `
        <div class="modal-backdrop" id="modal-bg">
          <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="hub-modal-title" onclick="event.stopPropagation()">
            <div class="row-between modal-header-sticky" style="margin-bottom:10px;">
              <h3 id="hub-modal-title" style="margin:0;font-size:1rem;">Profile & Settings</h3>
              <button type="button" id="btn-close-modal" class="btn btn-sm">Done</button>
            </div>
            <p id="settings-app-version" dir="ltr" data-no-translate hidden style="margin:0 0 10px;font-size:0.75rem;color:var(--text-muted);user-select:text;"></p>
            <label for="inp-host-name" style="font-size:0.78rem;color:var(--text-muted);display:block;margin-bottom:4px;">Display Name</label>
            <input
              id="inp-host-name"
              type="text"
              maxlength="24"
              value="${escapeHtml(save.playerProfile.displayName)}"
              style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--glass-border);background:#041320;color:#fff;font-size:1rem;margin-bottom:10px;"
            />
            <div style="font-size:0.78rem;color:var(--text-muted);">Skin Tone</div>
            <div class="swatch-row">
              ${REALISTIC_SKIN_TONES.map(
                (t, idx) => `
                <button
                  type="button"
                  class="skin-swatch ${idx === save.playerProfile.skinToneIndex ? 'selected' : ''}"
                  style="background:${t.hex};"
                  title="${escapeHtml(t.label)}"
                  aria-label="${escapeHtml(t.label)}"
                  aria-pressed="${idx === save.playerProfile.skinToneIndex ? 'true' : 'false'}"
                  data-skin-idx="${idx}"
                ></button>
              `
              ).join('')}
            </div>
            <div style="font-size:0.78rem;color:var(--text-muted);margin-top:8px;">Home City & Favorite Treat</div>
            <div class="row-wrap" style="margin-top:6px;">
              ${HOST_CITIES.map(
                (c) => `
                <button
                  type="button"
                  class="btn btn-sm ${c.id === save.playerProfile.homeCityId ? 'btn-primary' : ''}"
                  aria-pressed="${c.id === save.playerProfile.homeCityId ? 'true' : 'false'}"
                  data-home-city="${c.id}"
                >
                  ${c.signatureTreat.emoji} ${escapeHtml(c.city)}
                </button>
              `
              ).join('')}
            </div>
            <div style="font-size:0.78rem;color:var(--text-muted);margin-top:10px;">🌐 Language</div>
            <select id="sel-app-language" class="pacer-lang-select" style="margin-top:6px;max-width:none;width:100%;" aria-label="Language">
              ${COACH_LANGUAGES.map(
                (code) =>
                  `<option value="${code}" data-no-translate${code === (this.actions.getLanguage?.() ?? 'en') ? ' selected' : ''}>${COACH_LANGUAGE_INFO[code].nativeName}</option>`
              ).join('')}
            </select>
            <div style="font-size:0.72rem;color:var(--text-muted);margin-top:4px;">Changes the screens and the spoken brushing coach.</div>
            <div style="font-size:0.78rem;color:var(--text-muted);margin-top:10px;">Accessibility & Comfort</div>
            <div style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <button type="button" id="btn-open-controls-settings" class="btn btn-sm">Controls</button>
            </div>
            <div class="row-between" style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <span id="lbl-camera-motion" style="font-size:0.78rem;color:#e0f2fe;">Less Camera Motion</span>
              <button
                type="button"
                id="btn-toggle-reduce-motion"
                aria-labelledby="lbl-camera-motion"
                aria-pressed="${reduced ? 'true' : 'false'}"
                class="btn btn-sm ${reduced ? 'btn-primary' : ''}"
              >
                ${reduced ? '✓ On' : 'Off'}
              </button>
            </div>
            <div class="row-between" style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <span id="lbl-vibration" style="font-size:0.78rem;color:#e0f2fe;">Vibration</span>
              <button
                type="button"
                id="btn-toggle-vibration"
                aria-labelledby="lbl-vibration"
                aria-pressed="${vibration ? 'true' : 'false'}"
                class="btn btn-sm ${vibration ? 'btn-primary' : ''}"
              >
                ${vibration ? '✓ On' : 'Off'}
              </button>
            </div>
            <div class="text-size-row" style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <span id="lbl-text-size" style="font-size:0.78rem;color:#e0f2fe;">Text Size</span>
              <div class="text-size-choices" role="group" aria-labelledby="lbl-text-size">
                ${TEXT_SIZES.map(
                  (size) => `<button
                  type="button"
                  class="btn btn-sm ${size === textSize ? 'btn-primary' : ''}"
                  data-text-size="${size}"
                  aria-pressed="${size === textSize ? 'true' : 'false'}"
                >${TEXT_SIZE_LABELS[size]}</button>`
                ).join('')}
              </div>
            </div>
            ${
              this.actions.isDuoFoldSeen?.()
                ? `<div class="row-between" style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <span id="lbl-left-handed" style="font-size:0.78rem;color:#e0f2fe;">Left-Handed</span>
              <button
                type="button"
                id="btn-toggle-left-handed"
                aria-labelledby="lbl-left-handed"
                aria-pressed="${this.actions.isLeftHanded?.() ? 'true' : 'false'}"
                class="btn btn-sm ${this.actions.isLeftHanded?.() ? 'btn-primary' : ''}"
              >
                ${this.actions.isLeftHanded?.() ? '✓ On' : 'Off'}
              </button>
            </div>`
                : ''
            }
            <div class="row-between" style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;gap:8px;">
              <span id="lbl-auto-scrub" style="font-size:0.78rem;color:#e0f2fe;">${AUTO_SCRUB_ROW_LABEL}</span>
              <button
                type="button"
                id="btn-toggle-auto-scrub"
                aria-pressed="${autoScrub ? 'true' : 'false'}"
                aria-describedby="lbl-auto-scrub"
                class="btn btn-sm ${autoScrub ? 'btn-primary' : ''}"
              >
                ${autoScrubToggleLabel(autoScrub)}
              </button>
            </div>
            <div style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <button
                type="button"
                id="btn-toggle-left-shift"
                aria-pressed="${leftShift ? 'true' : 'false'}"
                class="btn btn-sm ${leftShift ? 'btn-primary' : ''}"
              >
                ${leftShiftToggleLabel(leftShift)}
              </button>
              ${leftShiftWarningHtml('settings', onMac, this.leftShiftWarnOpen && !leftShift)}
            </div>
            <div style="font-size:0.78rem;color:var(--text-muted);margin-top:10px;">Brushing</div>
            <div style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <div id="note-any-brush" style="font-size:0.74rem;color:#cbd5e1;margin-bottom:8px;">2-Min Brush works with any toothbrush, electric too. It shows where to brush and for how long.</div>
              <div class="row-between">
                <span id="lbl-rinse-step" style="font-size:0.78rem;color:#e0f2fe;">💧 Fluoride Rinse Step</span>
                <button
                  type="button"
                  id="btn-toggle-rinse"
                  aria-labelledby="lbl-rinse-step"
                  aria-describedby="note-rinse-step"
                  aria-pressed="${rinseOn ? 'true' : 'false'}"
                  class="btn btn-sm ${rinseOn ? 'btn-primary' : ''}"
                >
                  ${rinseOn ? '✓ On' : 'Off'}
                </button>
              </div>
              <div id="note-rinse-step" style="font-size:0.72rem;color:var(--text-muted);margin-top:4px;">Ages 6 and up. Follow the label.</div>
              <div style="font-size:0.72rem;color:var(--text-muted);margin-top:10px;">This week</div>
              <div class="brush-week" role="img" aria-label="${brushes === 1 ? '1 brush this week' : `${brushes} brushes this week`}">
                ${week
                  .map(
                    (d) => `<div class="brush-day${d.isToday ? ' is-today' : ''}">
                      <span class="brush-day-letter">${escapeHtml(dayFormat.format(d.date))}</span>
                      <i class="${d.full >= 1 ? 'on' : ''}"></i><i class="${d.full >= 2 ? 'on' : ''}"></i>
                    </div>`
                  )
                  .join('')}
              </div>
              <div style="font-size:0.75rem;color:#e0f2fe;margin-top:2px;" aria-hidden="true">${brushes === 1 ? '1 brush this week' : `${brushes} brushes this week`}</div>
              <div class="row-between" style="margin-top:10px;">
                <span id="lbl-reminders" style="font-size:0.78rem;color:#e0f2fe;">⏰ Brush Reminders</span>
                <button
                  type="button"
                  id="btn-toggle-reminders"
                  aria-labelledby="lbl-reminders"
                  aria-describedby="note-reminders"
                  aria-pressed="${reminders.on ? 'true' : 'false'}"
                  class="btn btn-sm ${reminders.on ? 'btn-primary' : ''}"
                >
                  ${reminders.on ? '✓ On' : 'Off'}
                </button>
              </div>
              ${
                reminders.on
                  ? `<div class="row-wrap reminder-times">
                      <label>☀️ Morning <input id="inp-reminder-morning" type="time" value="${minutesToClock(reminders.morning)}" /></label>
                      <label>🌙 Evening <input id="inp-reminder-evening" type="time" value="${minutesToClock(reminders.evening)}" /></label>
                    </div>`
                  : ''
              }
              <div id="note-reminders" style="font-size:0.72rem;color:var(--text-muted);margin-top:4px;">Shows while MouthLife is open.</div>
            </div>
            <div style="font-size:0.78rem;color:var(--text-muted);margin-top:10px;">Audio</div>
            <div style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <div class="row-between" style="margin-bottom:6px;">
                <span style="font-size:0.78rem;color:#e0f2fe;">Sound</span>
                <button
                  type="button"
                  id="btn-modal-mute"
                  aria-pressed="${muted ? 'true' : 'false'}"
                  class="btn btn-sm ${muted ? '' : 'btn-primary'}"
                >
                  ${muteLabelHtml(muted)}
                </button>
              </div>
              <label class="audio-slider-row"><span>Music</span>
                <input type="range" id="rng-music" aria-label="Music Volume" min="0" max="100" value="${Math.round((this.actions.getMusicVolume?.() ?? 0.7) * 100)}" />
              </label>
              <label class="audio-slider-row"><span>SFX</span>
                <input type="range" id="rng-sfx" aria-label="SFX Volume" min="0" max="100" value="${Math.round((this.actions.getSfxVolume?.() ?? 0.85) * 100)}" />
              </label>
            </div>
            ${
              isNativeAndroid()
                ? `<div style="font-size:0.78rem;color:var(--text-muted);margin-top:10px;">For grown-ups</div>
            <div style="margin-top:6px;background:rgba(4,16,28,0.68);border:1px solid rgba(148,184,204,0.2);border-radius:10px;padding:8px 10px;">
              <div class="row-wrap" style="gap:8px;">
                <button type="button" id="btn-rate-app" class="btn btn-sm">⭐ Rate on Google Play</button>
                <button type="button" id="btn-share-app" class="btn btn-sm">📤 Share MouthLife</button>
              </div>
              <div id="settings-share-feedback" role="status" aria-live="polite" style="font-size:0.72rem;color:#99f6e4;margin-top:4px;"></div>
            </div>`
                : ''
            }
            <div class="row-wrap" style="margin-top:14px;border-top:1px solid rgba(94,234,212,0.16);padding-top:10px;">
              <button type="button" id="btn-reset-save" class="btn btn-sm" style="${this.eraseSteps.isArmed() ? 'border-color:#fb7185;color:#fecdd3;' : ''}">${this.eraseSteps.label()}</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'lab') {
      return `
        <div class="modal-backdrop" id="modal-bg">
          <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="hub-modal-title" onclick="event.stopPropagation()">
            <div class="row-between modal-header-sticky" style="margin-bottom:10px;">
              <h3 id="hub-modal-title" style="margin:0;font-size:1rem;"><span>HYDRA-1 Upgrade Lab</span> <span>(✦ ${save.fluorideIons})</span></h3>
              <button type="button" id="btn-close-modal" class="btn btn-sm">Done</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${UPGRADE_CATALOG.map((u) => {
                const unlocked = save.unlockedUpgrades.includes(u.id);
                const equipped = save.equippedUpgrades[u.slot] === u.id;
                const otherEquippedInSlot = Boolean(save.equippedUpgrades[u.slot]) && !equipped;
                const sharedSlot = UPGRADE_CATALOG.filter((x) => x.slot === u.slot).length > 1;
                const canAfford = save.fluorideIons >= u.ionCost;
                // The word for the slot sits in its own <span>, and the city to clear goes by its
                // name: the page translates text piece by piece, and "BRUSH • 1 ACTIVE" or
                // "WORLD 1" joined into one piece would match nothing in the language files.
                // (No apostrophes in comments here: the text extractor reads them as quotes.)
                const slotWord = SLOT_LABEL[u.slot];
                const clearCityTitle = u.worldClearUnlockId ? getCartridgeById(u.worldClearUnlockId).title : '';
                return `
                  <div style="background:rgba(4,16,28,0.8);border:1px solid ${equipped ? '#2dd4bf' : 'rgba(148,184,204,0.22)'};border-radius:12px;padding:10px;" class="lab-card${unlocked ? '' : ' locked'}">
                    ${upgradeArtSvg(u.id)}
                    <div class="lab-words">
                    <div class="row-between">
                      <div>
                        <strong style="font-size:0.88rem;color:#fff;">${escapeHtml(u.name)}</strong>
                        <span class="pill-badge" style="margin-left:5px;"><span>${slotWord}</span>${sharedSlot ? ' • 1 ACTIVE' : ''}</span>
                      </div>
                      ${
                        unlocked
                          ? `<button type="button" class="btn btn-sm ${equipped ? 'btn-primary' : ''}" aria-pressed="${equipped ? 'true' : 'false'}" data-equip-id="${u.id}">
                              ${equipped ? '✓ Equipped' : otherEquippedInSlot ? `⇄ Swap ${slotWord}` : 'Equip'}
                            </button>`
                          : `<button type="button" class="btn btn-sm ${canAfford ? 'btn-gold' : ''}" data-buy-id="${u.id}" ${!canAfford ? 'disabled style="opacity:0.45;"' : ''}>
                              ${otherEquippedInSlot ? `Unlock & Equip (${u.ionCost} Ions)` : `Unlock (${u.ionCost} Ions)`}
                            </button>`
                      }
                    </div>
                    ${!unlocked && canAfford && this.buyRefusedId === u.id ? '<div role="alert" style="font-size:0.78rem;color:#fca5a5;margin-top:4px;">Your current progress was not changed.</div>' : ''}
                    <div style="font-size:0.78rem;color:#bae6fd;margin-top:4px;">${escapeHtml(u.tagline)}</div>
                    <div style="font-size:0.72rem;color:var(--text-muted);margin-top:3px;">${escapeHtml(u.scientificNote)}</div>
                    <div style="font-size:0.69rem;color:#5eead4;margin-top:4px;">
                      Free Auto-Unlock: ${u.stampUnlockThreshold} Habit Stamps or Clear ${escapeHtml(clearCityTitle)}
                    </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'history') {
      return `
        <div class="modal-backdrop" id="modal-bg">
          <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="hub-modal-title" onclick="event.stopPropagation()">
            <div class="row-between modal-header-sticky" style="margin-bottom:10px;">
              <h3 id="hub-modal-title" style="margin:0;font-size:1rem;">History Almanac</h3>
              <button type="button" id="btn-close-modal" class="btn btn-sm">Done</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${HISTORICAL_FIELD_NOTES.map((n) => {
                const unlocked = save.unlockedHistoryNotes.includes(n.id);
                // When and where each sit in their own <span>: the page translates text piece by
                // piece, and the two joined by a dot are in none of the language files.
                return `
                  <div style="background:rgba(4,16,28,0.82);border:1px solid ${unlocked ? 'rgba(45,212,191,0.4)' : 'rgba(148,184,204,0.18)'};border-radius:12px;padding:10px;">
                    <div class="row-between">
                      <span style="font-size:0.72rem;font-weight:700;color:#38bdf8;"><span>${escapeHtml(n.yearLabel)}</span> • <span>${escapeHtml(n.locationLabel)}</span></span>
                      <span class="pill-badge">${unlocked ? '✓ Discovered' : 'Preview Archive'}</span>
                    </div>
                    <div style="font-weight:700;font-size:0.88rem;margin:4px 0;color:#fff;">${escapeHtml(n.title)}</div>
                    <p style="margin:0 0 5px 0;font-size:0.77rem;color:#cbd5e1;line-height:1.4;">${escapeHtml(n.summary)}</p>
                    <div style="font-size:0.73rem;color:#99f6e4;"><strong>Biophysical Takeaway:</strong> ${escapeHtml(n.enamelLesson)}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal === 'chart') {
      return this.buildChartModalHtml();
    }

    if (this.activeModal === 'charity') {
      const c = SMILE_ON_U_CHARITY;
      return `
        <div class="modal-backdrop" id="modal-bg">
          <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="hub-modal-title" onclick="event.stopPropagation()">
            <div class="row-between modal-header-sticky" style="margin-bottom:10px;">
              <h3 id="hub-modal-title" style="margin:0;font-size:1rem;">💛 Liked MouthLife? Help Real Smiles!</h3>
              <button type="button" id="btn-close-modal" class="btn btn-sm">Done</button>
            </div>

            <div style="background:rgba(4,16,28,0.84);border:1px solid rgba(251,191,36,0.42);border-radius:12px;padding:11px 12px;margin-bottom:10px;">
              <div class="row-wrap" style="margin-bottom:6px;">
                <span class="pill-badge" style="border-color:rgba(251,191,36,0.55);color:#fde68a;">🦷 ${escapeHtml(c.name)}</span>
                <span class="pill-badge">${escapeHtml(c.legalStatus)}</span>
              </div>
              <div style="font-size:0.76rem;color:#5eead4;font-weight:700;margin-bottom:4px;">${escapeHtml(c.tagline)}</div>
              <p style="margin:0 0 10px 0;font-size:0.79rem;color:#e2e8f0;line-height:1.44;">
                ${escapeHtml(c.missionSummary)}
              </p>
              <div class="hub-actions-primary">
                <a
                  id="lnk-charity-donate"
                  class="btn btn-gold"
                  href="${escapeHtml(c.donateUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  💛 Donate at SmileOnU.org ↗
                </a>
                <a
                  id="lnk-charity-site"
                  class="btn"
                  href="${escapeHtml(c.websiteUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  🌐 Visit SmileOnU.org ↗
                </a>
              </div>
            </div>

            <div style="font-size:0.75rem;font-weight:700;color:#99f6e4;margin-bottom:6px;">🌍 Why Free Dental Care Matters</div>
            <div class="charity-stat-grid" style="margin-bottom:10px;">
              ${c.needHighlights
                .map(
                  (n) => `
                  <div class="mini-meter" style="padding:7px 8px;">
                    <strong style="display:block;font-size:0.82rem;color:#fde68a;margin-bottom:2px;">${escapeHtml(n.stat)}</strong>
                    <span style="font-size:0.69rem;color:#cbd5e1;line-height:1.3;display:block;">${escapeHtml(n.detail)}</span>
                  </div>
                `
                )
                .join('')}
            </div>

            <div style="font-size:0.75rem;font-weight:700;color:#99f6e4;margin-bottom:6px;">🏥 What SmileOnU Does</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">
              ${c.programs
                .map(
                  (p) => `
                  <div style="background:rgba(4,16,28,0.8);border:1px solid rgba(94,234,212,0.25);border-radius:12px;padding:9px 11px;">
                    <div class="row-between" style="flex-wrap:wrap;">
                      <div>
                        <strong style="font-size:0.85rem;color:#fff;">${p.emoji} ${escapeHtml(p.title)}</strong>
                        <div style="font-size:0.69rem;color:#38bdf8;font-weight:600;">${escapeHtml(p.regionLabel)}</div>
                      </div>
                      <a
                        class="btn btn-sm"
                        href="${escapeHtml(p.url)}"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Learn more about ${escapeHtml(p.title)} on SmileOnU.org"
                      >
                        Learn More ↗
                      </a>
                    </div>
                    <p style="margin:5px 0 0 0;font-size:0.75rem;color:#cbd5e1;line-height:1.38;">
                      ${escapeHtml(p.summary)}
                    </p>
                  </div>
                `
                )
                .join('')}
            </div>

            <div style="font-size:0.75rem;font-weight:700;color:#99f6e4;margin-bottom:6px;">🤝 Get Involved &amp; Volunteer</div>
            <div class="row-wrap" style="margin-bottom:8px;">
              ${c.involvementLinks
                .map(
                  (l) => `
                  <a
                    class="btn btn-sm"
                    href="${escapeHtml(l.url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    ${escapeHtml(l.label)} <span aria-hidden="true">↗</span>
                  </a>
                `
                )
                .join('')}
            </div>

            <div style="font-size:0.75rem;font-weight:700;color:#99f6e4;margin-bottom:6px;">🦷 More Free Dental Care Charities</div>
            <div id="charity-more-list" style="display:flex;flex-direction:column;gap:8px;margin-bottom:8px;">
              ${MORE_DENTAL_CHARITIES.map(
                (m) => `
                  <div data-charity="${escapeHtml(m.id)}" style="background:rgba(4,16,28,0.8);border:1px solid rgba(251,191,36,0.3);border-radius:12px;padding:9px 11px;">
                    <strong style="display:block;font-size:0.85rem;color:#fff;">${m.emoji} ${escapeHtml(m.name)}</strong>
                    <div style="font-size:0.69rem;color:#fde68a;font-weight:600;">${escapeHtml(m.legalStatus)}</div>
                    <p style="margin:5px 0 8px 0;font-size:0.75rem;color:#cbd5e1;line-height:1.38;">
                      ${escapeHtml(m.summary)}
                    </p>
                    <div class="row-wrap">
                      <a
                        class="btn btn-sm btn-gold"
                        href="${escapeHtml(m.donateUrl)}"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Donate to ${escapeHtml(m.name)}"
                      >
                        💛 Donate ↗
                      </a>
                      <a
                        class="btn btn-sm"
                        href="${escapeHtml(m.websiteUrl)}"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Visit the ${escapeHtml(m.name)} website"
                      >
                        🌐 Website ↗
                      </a>
                      ${m.links
                        .map(
                          (l) => `
                          <a
                            class="btn btn-sm"
                            href="${escapeHtml(l.url)}"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            ${escapeHtml(l.label)} <span aria-hidden="true">↗</span>
                          </a>
                        `
                        )
                        .join('')}
                    </div>
                  </div>
                `
              ).join('')}
            </div>
            <p style="margin:0 0 10px 0;font-size:0.71rem;color:var(--text-muted);line-height:1.38;">
              ${escapeHtml(MORE_CHARITIES_NOTE)}
            </p>

            <p id="charity-not-endorsed" style="margin:0 0 10px 0;font-size:0.74rem;color:#e2e8f0;font-weight:600;line-height:1.38;">
              ${escapeHtml(NOT_ENDORSED_NOTE)}
            </p>

            <p style="margin:0;font-size:0.71rem;color:var(--text-muted);line-height:1.38;">
              ${escapeHtml(c.independenceNote)}
            </p>
          </div>
        </div>
      `;
    }

    // Sync Code Backup Modal
    const syncCode = this.saveSys.exportSyncCode();
    return `
      <div class="modal-backdrop" id="modal-bg">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="hub-modal-title" onclick="event.stopPropagation()">
          <div class="row-between modal-header-sticky" style="margin-bottom:10px;">
            <h3 id="hub-modal-title" style="margin:0;font-size:1rem;">☁️ Move Your Save (No Sign-Up)</h3>
            <button type="button" id="btn-close-modal" class="btn btn-sm">Done</button>
          </div>
          <p id="sync-guidance" style="font-size:0.82rem;line-height:1.45;color:#cbd5e1;margin-top:0;">${SYNC_GUIDANCE}</p>
          <textarea
            id="txt-sync-export" aria-describedby="sync-guidance"
            aria-label="Exported ML2 Sync Code"
            readonly
            rows="3"
            style="width:100%;border-radius:10px;border:1px solid var(--glass-border);background:#041320;color:#99f6e4;font-size:1rem;padding:8px;"
          >${escapeHtml(syncCode)}</textarea>
          <div class="row-wrap" style="margin:8px 0 12px 0;">
            <button type="button" id="btn-copy-sync" aria-describedby="sync-guidance" class="btn btn-primary btn-sm">Copy Current ML2: Code</button>
            ${isNativeApp() ? '' : '<button type="button" id="btn-download-json" aria-describedby="sync-guidance" class="btn btn-sm">💾 Download .mouthlife.json</button>'}
            <button type="button" id="btn-open-backup" aria-describedby="sync-guidance" class="btn btn-sm">📂 Open Backup File</button>
            <input type="file" id="file-open-backup" ${isNativeApp() ? '' : 'accept=".json,application/json"'} hidden />
          </div>
          <div style="display:flex;flex-direction:column;">
            <label for="txt-sync-import" style="font-size:0.78rem;color:var(--text-muted);display:block;margin-bottom:4px;">Import ML2 Sync Code</label>
            <textarea
              id="txt-sync-import" aria-describedby="sync-guidance"
              placeholder="Paste ML2:... code here"
              rows="2"
              style="width:100%;border-radius:10px;border:1px solid var(--glass-border);background:#041320;color:#fff;font-size:1rem;padding:8px;"
            ></textarea>
            <div id="sync-import-status" role="alert" style="min-height:1.1em;margin-top:6px;font-size:0.76rem;color:#fca5a5;"></div>
          </div>
          <div class="row-between" style="margin-top:10px;flex-wrap:wrap;gap:8px;border-top:1px solid rgba(94,234,212,0.16);padding-top:10px;">
            <div class="row-wrap" style="gap:6px;">
              ${privacyNoticeButtonHtml()}
              ${diary.shareButtonHtml()}
            </div>
            <div class="row-wrap" style="gap:6px;">
              <button type="button" id="btn-paste-sync" class="btn btn-sm">📋 Paste</button>
              <button type="button" id="btn-apply-sync" class="btn btn-gold btn-sm">Apply Sync Code</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private buildQuizCardHtml(): string {
    if (!this.quizTarget) this.quizTarget = buildSpotQuizQuestion(Math.random, undefined, toothName);
    const fb = this.quizFeedback;
    return `
      <div id="chart-quiz-card" style="background:rgba(4,16,28,0.88);border:1px solid rgba(251,191,36,0.5);border-radius:12px;padding:10px 12px;margin-bottom:10px;">
        <div class="row-between" style="flex-wrap:wrap;gap:6px;margin-bottom:5px;">
          <strong style="font-size:0.78rem;color:#fde68a;">🎯 Practice • no timer, no pressure</strong>
          <span class="pill-badge">🔥 Streak <strong>${this.quizStreak}</strong> • Best <strong>${this.quizBest}</strong></span>
        </div>
        <div id="quiz-prompt" style="font-size:0.95rem;font-weight:700;color:#fff;margin-bottom:6px;">${escapeHtml(this.quizTarget.prompt)}</div>
        <div id="quiz-feedback" role="status" aria-live="polite" style="min-height:1.2em;font-size:0.76rem;color:${fb ? (fb.ok ? '#86efac' : '#fca5a5') : '#94a3b8'};margin-bottom:6px;">${escapeHtml(fb ? fb.text : 'Tap a tooth on the chart below to answer.')}</div>
        <button type="button" id="btn-quiz-next" class="btn btn-sm">⏭ Different tooth</button>
      </div>
    `;
  }

  private buildAnatomyHtml(): string {
    const sel = getToothLayer(this.selectedLayer);
    const fill = (id: ToothLayerInfo['id']) => getToothLayer(id).colorHex;
    const stroke = (id: ToothLayerInfo['id']) => (this.selectedLayer === id ? '#ffffff' : 'rgba(15,23,42,0.6)');
    const sw = (id: ToothLayerInfo['id']) => (this.selectedLayer === id ? 3 : 1.2);
    const shortName: Record<ToothLayerInfo['id'], string> = {
      enamel: 'Enamel',
      dentin: 'Dentin',
      pulp: 'Pulp',
      ligament: 'Sling',
    };
    return `
      <div id="anatomy-panel">
        <svg viewBox="0 0 200 250" role="img" aria-label="Inside a tooth: enamel, dentin, pulp, and the cushion around the root" style="width:100%;max-width:230px;height:auto;display:block;margin:0 auto 8px auto;">
          <path d="M20 205 Q10 120 40 80 Q100 20 160 80 Q190 120 180 205 Z" fill="rgba(196,181,253,0.18)" stroke="${stroke('ligament')}" stroke-width="${sw('ligament')}" />
          <path d="M70 100 Q60 150 72 235 Q82 245 92 215 Q100 195 108 215 Q118 245 128 235 Q140 150 130 100 Z" fill="${fill('ligament')}" stroke="${stroke('ligament')}" stroke-width="${sw('ligament')}" />
          <path d="M60 30 Q100 8 140 30 Q158 70 134 108 Q120 140 118 195 Q112 215 106 195 L100 150 L94 195 Q88 215 82 195 Q80 140 66 108 Q42 70 60 30 Z" fill="${fill('dentin')}" stroke="${stroke('dentin')}" stroke-width="${sw('dentin')}" />
          <path d="M60 30 Q100 8 140 30 Q150 50 146 66 Q100 40 54 66 Q50 50 60 30 Z" fill="${fill('enamel')}" stroke="${stroke('enamel')}" stroke-width="${sw('enamel')}" />
          <path d="M82 60 Q100 48 118 60 Q124 90 108 112 Q104 150 102 200 L98 200 Q96 150 92 112 Q76 90 82 60 Z" fill="${fill('pulp')}" stroke="${stroke('pulp')}" stroke-width="${sw('pulp')}" />
        </svg>
        <div class="seg-tabs" role="tablist" aria-label="Tooth Layers" style="margin-bottom:8px;">
          ${TOOTH_CROSS_SECTION_LAYERS.map(
            (ly) =>
              `<button type="button" role="tab" data-layer="${ly.id}" aria-selected="${this.selectedLayer === ly.id ? 'true' : 'false'}" class="seg-tab ${this.selectedLayer === ly.id ? 'active' : ''}">${ly.emoji} ${shortName[ly.id]}</button>`
          ).join('')}
        </div>
        <div style="background:rgba(4,16,28,0.88);border:1px solid rgba(45,212,191,0.45);border-radius:12px;padding:10px 12px;">
          <div class="row-between" style="flex-wrap:wrap;gap:6px;margin-bottom:4px;">
            <strong style="font-size:0.92rem;color:#fff;">${sel.emoji} ${escapeHtml(sel.name)}</strong>
            ${sel.mineralPercent !== null ? `<span class="pill-badge">≈${sel.mineralPercent}% mineral</span>` : '<span class="pill-badge">Living tissue</span>'}
          </div>
          <div style="font-size:0.78rem;color:#5eead4;margin-bottom:4px;">${escapeHtml(sel.tagline)}</div>
          <p style="margin:0 0 4px 0;font-size:0.76rem;color:#e2e8f0;line-height:1.4;">${escapeHtml(sel.detail)}</p>
          <div style="font-size:0.73rem;color:#99f6e4;">🪥 <strong>Care Tip:</strong> ${escapeHtml(sel.careTip)}</div>
        </div>
      </div>
    `;
  }

  private buildChartModalHtml(): string {
    const sel = getToothByUniversal(this.selectedUniversalTooth);
    const shortPosTag: Record<number, string> = {
      1: 'CI',
      2: 'LI',
      3: 'C',
      4: '1P',
      5: '2P',
      6: '1M',
      7: '2M',
      8: '3M',
    };
    const catLabel: Record<string, string> = {
      incisor: 'Incisor (Cutting)',
      canine: 'Canine / Cuspid (Cornerstone)',
      premolar: 'Premolar / Bicuspid (Crushing)',
      molar: sel.isWisdomTooth ? '3rd Molar • Wisdom Tooth' : 'Molar (Big Grinder)',
    };

    const renderQuadBox = (qMeta: (typeof QUADRANT_NUMBERING_META)[number]) => {
      const rangeBadge =
        this.chartSystem === 'universal'
          ? qMeta.universalRange
          : this.chartSystem === 'fdi'
            ? qMeta.fdiRange
            : `Palmer ${qMeta.palmerSymbol}`;
      return `
        <div class="dental-quad-box">
          <div class="row-between" style="margin-bottom:5px;flex-wrap:wrap;gap:4px;">
            <strong style="font-size:0.73rem;color:#e0f2fe;">${escapeHtml(qMeta.title)}</strong>
            <span class="pill-badge" style="font-size:0.65rem;padding:2px 7px;">${escapeHtml(rangeBadge)}</span>
          </div>
          <div class="dental-quad-teeth">
            ${qMeta.chartOrderUniversal
              .map((uNum) => {
                const t = getToothByUniversal(uNum);
                const isSel = t.universal === sel.universal;
                const badge = formatToothBadge(t, this.chartSystem);
                return `
                  <button
                    type="button"
                    class="tooth-cell cat-${t.category} ${t.isWisdomTooth ? 'is-wisdom' : ''} ${isSel ? 'selected' : ''}"
                    data-tooth-num="${t.universal}"
                    aria-pressed="${isSel ? 'true' : 'false'}"
                    aria-label="${escapeHtml(uiTranslator.t(t.clinicalName))} - US #${t.universal}, FDI ${t.fdi}, Palmer ${t.palmer}"
                    title="${escapeHtml(uiTranslator.t(t.clinicalName))} (${escapeHtml(t.commonNickname)})"
                  >
                    ${chartToothSvg(t.category, t.quadrant > 2)}
                    <span class="tooth-cell-code">${escapeHtml(badge)}</span>
                    <span class="tooth-cell-role">${shortPosTag[t.positionFromMidline]}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    };

    // Clinical cross order: Top = Q1 (UR) | Q2 (UL); Bottom = Q4 (LR) | Q3 (LL) so Patient's Right stays on the left!
    const q1 = QUADRANT_NUMBERING_META[0];
    const q2 = QUADRANT_NUMBERING_META[1];
    const q3 = QUADRANT_NUMBERING_META[2];
    const q4 = QUADRANT_NUMBERING_META[3];

    return `
      <div class="modal-backdrop" id="modal-bg">
        <div class="modal-sheet modal-sheet-wide" role="dialog" aria-modal="true" aria-labelledby="hub-modal-title" onclick="event.stopPropagation()">
          <div class="row-between modal-header-sticky" style="margin-bottom:8px;">
            <h3 id="hub-modal-title" style="margin:0;font-size:1rem;">🦷 How Dentists Number Teeth (32-Tooth Chart)</h3>
            <button type="button" id="btn-close-modal" class="btn btn-sm">Done</button>
          </div>

          <div class="seg-tabs" role="tablist" aria-label="Chart Sections" style="margin-bottom:8px;">
            ${(
              [
                ['chart', '🦷 Chart'],
                ['quiz', '🎯 Spot That Tooth!'],
                ['anatomy', '🔬 Inside a Tooth'],
              ] as const
            )
              .map(
                ([id, label]) => `<button type="button" role="tab" data-chart-tab="${id}" aria-selected="${this.chartTab === id ? 'true' : 'false'}" class="seg-tab ${this.chartTab === id ? 'active' : ''}">${label}</button>`
              )
              .join('')}
          </div>
          ${this.chartTab === 'anatomy' ? this.buildAnatomyHtml() : `
          <div class="row-between" style="flex-wrap:wrap;margin-bottom:8px;">
            <div class="seg-tabs" role="tablist" aria-label="Tooth Numbers">
              <button
                type="button"
                role="tab"
                data-num-sys="universal"
                aria-selected="${this.chartSystem === 'universal' ? 'true' : 'false'}"
                class="seg-tab ${this.chartSystem === 'universal' ? 'active' : ''}"
              >🇺🇸 US (#1–32)</button>
              <button
                type="button"
                role="tab"
                data-num-sys="fdi"
                aria-selected="${this.chartSystem === 'fdi' ? 'true' : 'false'}"
                class="seg-tab ${this.chartSystem === 'fdi' ? 'active' : ''}"
              >🌍 FDI (11–48)</button>
              <button
                type="button"
                role="tab"
                data-num-sys="palmer"
                aria-selected="${this.chartSystem === 'palmer' ? 'true' : 'false'}"
                class="seg-tab ${this.chartSystem === 'palmer' ? 'active' : ''}"
              >┼ Palmer</button>
            </div>
            <span style="font-size:0.71rem;color:var(--text-muted);">
              👀 Chart faces the patient: <strong>Patient’s Right</strong> is on the left!
            </span>
          </div>

          ${this.chartTab === 'quiz' ? this.buildQuizCardHtml() : ''}

          <div style="font-size:0.72rem;font-weight:700;color:#99f6e4;text-align:center;margin-bottom:4px;">
            ▲ UPPER ARCH (MAXILLARY) - Tap Any Tooth to Hear &amp; Inspect
          </div>
          <div class="dental-arch-cross">
            ${renderQuadBox(q1)}
            ${renderQuadBox(q2)}
          </div>

          <div class="dental-bite-divider">── Bite Line • Middle of Mouth │ ──</div>

          <div class="dental-arch-cross" style="margin-bottom:4px;">
            ${renderQuadBox(q4)}
            ${renderQuadBox(q3)}
          </div>
          <div style="font-size:0.72rem;font-weight:700;color:#99f6e4;text-align:center;margin-bottom:8px;">
            ▼ LOWER ARCH (MANDIBULAR) - <span style="color:#67e8f9;">CI/LI Incisors</span> • <span style="color:#fde68a;">C Canine</span> • <span style="color:#93c5fd;">1P/2P Premolars</span> • <span style="color:#d8b4fe;">1M–3M Molars</span>
          </div>

          ${this.chartTab === 'chart' ? `
          <div id="chart-selected-card" style="background:rgba(4,16,28,0.88);border:1px solid rgba(45,212,191,0.45);border-radius:12px;padding:10px 12px;margin-bottom:8px;">
            <div class="row-between" style="flex-wrap:wrap;margin-bottom:5px;">
              <div>
                <strong id="chart-tooth-name" style="font-size:0.92rem;color:#fff;">${escapeHtml(sel.clinicalName)}</strong>
                <span style="font-size:0.75rem;color:#5eead4;margin-left:6px;">• ${escapeHtml(sel.commonNickname)}</span>
              </div>
              <span class="pill-badge">${escapeHtml(catLabel[sel.category])}</span>
            </div>
            <div class="row-wrap" style="margin-bottom:6px;">
              <span class="pill-badge" style="border-color:#fbbf24;color:#fde68a;">🇺🇸 US <strong>#${sel.universal}</strong></span>
              <span class="pill-badge" style="border-color:#38bdf8;color:#bae6fd;">🌍 FDI <strong>${escapeHtml(sel.fdi)}</strong> (“${escapeHtml(sel.fdiSpoken)}”)</span>
              <span class="pill-badge" style="border-color:#c084fc;color:#e9d5ff;">┼ Palmer <strong>${escapeHtml(sel.palmer)}</strong></span>
              <span class="pill-badge">Q${sel.quadrant} • Tooth ${sel.positionFromMidline} from Midline</span>
            </div>
            <p style="margin:0 0 4px 0;font-size:0.76rem;color:#e2e8f0;line-height:1.38;">
              ${escapeHtml(sel.anatomyFact)}
            </p>
            <div style="font-size:0.73rem;color:#99f6e4;line-height:1.35;">
              🪥 <strong>Care Tip:</strong> ${escapeHtml(sel.careTip)}
            </div>
          </div>

          <details class="report-lesson"${typeof window !== 'undefined' && isCompactViewport(window.innerWidth, window.innerHeight) ? '' : ' open'}>
            <summary>🎓 30-Second Numbering Decoder &amp; 5 Clinical Surfaces</summary>
            <div class="report-lesson-body">
              <div style="font-size:0.74rem;color:#cbd5e1;line-height:1.42;display:flex;flex-direction:column;gap:4px;margin-bottom:8px;">
                <div>• <strong>🇺🇸 Universal (#1–#32):</strong> Starts at Upper Right Wisdom Tooth <strong>#1</strong>, sweeps across to Upper Left <strong>#16</strong>, drops down to Lower Left <strong>#17</strong>, and finishes at Lower Right <strong>#32</strong>. <em>(20 baby/primary teeth use letters <strong>A–T</strong> in the same clockwise loop!)</em></div>
                <div>• <strong>🌍 FDI Two-Digit (ISO 3950):</strong> Used across Canada, Europe &amp; WHO. First digit = Quadrant (<strong>1</strong>=UR, <strong>2</strong>=UL, <strong>3</strong>=LL, <strong>4</strong>=LR; baby teeth <strong>5–8</strong>). Second digit = Tooth from midline (<strong>1</strong>=Central Incisor … <strong>6</strong>=1st Molar … <strong>8</strong>=Wisdom Tooth).</div>
                <div>• <strong>┼ Palmer Brackets:</strong> Draws the cross of the mouth (<strong>┘ └ ┌ ┐</strong>) with <strong>1–8</strong> counting out from the front midline (<strong>A–E</strong> for baby teeth).</div>
              </div>
              <strong style="font-size:0.77rem;color:#fff;display:block;margin-bottom:4px;">🧭 The 5 Sides of a Tooth (Why Dentists Say “MOD on #19”)</strong>
              <div style="display:flex;flex-direction:column;gap:5px;">
                ${TOOTH_SURFACES_GUIDE.map(
                  (s) => `
                  <div style="font-size:0.73rem;color:#cbd5e1;line-height:1.35;">
                    <span class="pill-badge" style="font-size:0.66rem;padding:1px 7px;margin-right:4px;color:#5eead4;">${escapeHtml(s.code)}</span>
                    <strong style="color:#fff;">${escapeHtml(s.name)}:</strong> ${escapeHtml(s.whereItFaces)} <span style="color:#99f6e4;">(${escapeHtml(s.howToClean)})</span>
                  </div>
                `
                ).join('')}
              </div>
            </div>
          </details>
` : ''}
`}
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    if (!this.container) return;
    const save = this.saveSys.getSave();

    const owner = eraseIdOf(save);
    const activeHub = this.container;
    const sayUnchanged = () => this.setStatusBanner('Your current progress was not changed.');
    const whileCurrent = (action: () => void, refused = sayUnchanged) => {
      void withSaveWrite(() => {
        if (this.container !== activeHub) return;
        this.saveSys.refreshFromStorage();
        if (owner !== eraseIdOf(this.saveSys.getSave())) {
          if (this.activeModal === 'lab') this.discardErasedSheet();
          return;
        }
        action();
      }, refused);
    };

    this.bindTouchedCrownPill();

    this.container.querySelector('#btn-toggle-hub-drawer')?.addEventListener('click', () => {
      this.mobileDrawerOpen = !this.mobileDrawerOpen;
      this.actions.onPlayUiTap();
      this.render();
      this.container?.querySelector<HTMLElement>('#btn-toggle-hub-drawer')?.focus({ preventScroll: true });
    });

    this.container.querySelector('#btn-tutorial-decline')?.addEventListener('click', () => {
      this.dismissTutorialOffer();
      this.actions.onPlayUiTap();
      this.render();
      this.focusTutorialButton();
    });
    this.container.querySelector('#btn-tutorial-accept')?.addEventListener('click', () => this.openTutorial());
    // (the ? buttons and the menu item open it from the start)
    this.container
      .querySelectorAll('#btn-open-tutorial, #btn-open-tutorial-compact, #btn-open-tutorial-menu')
      .forEach((btn) => btn.addEventListener('click', () => this.openTutorial()));
    // Controls beside each of them (2.2g-d): the same screen as Settings and Pause, from Home.
    this.container
      .querySelectorAll('#btn-open-controls, #btn-open-controls-compact, #btn-open-controls-menu')
      .forEach((btn) => btn.addEventListener('click', () => this.openControlsFromHome(btn as HTMLElement)));

    this.container.querySelector('#tab-companion')?.addEventListener('click', () => {
      this.tab = 'companion';
      this.actions.onPlayUiTap();
      this.actions.onTabChanged('companion', this.selectedCityId);
      this.render();
      this.container?.querySelector<HTMLElement>('#tab-companion')?.focus({ preventScroll: true });
    });

    this.container.querySelector('#tab-globe')?.addEventListener('click', () => {
      this.dismissTutorialOffer();
      this.tab = 'globe';
      this.actions.onPlayUiTap();
      this.actions.onTabChanged('globe', this.selectedCityId);
      this.render();
      this.container?.querySelector<HTMLElement>('#tab-globe')?.focus({ preventScroll: true });
    });

    this.container.querySelector('#btn-toggle-mute')?.addEventListener('click', () => {
      this.actions.onToggleMute();
      this.syncMuteUi();
    });

    this.container.querySelectorAll('#btn-prize-molar, #btn-prize-molar-fab').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.actions.onPlayUiTap();
        if (this.molarFinishes().every((f) => f !== 'empty') && this.actions.onWatchEnding) {
          this.actions.onWatchEnding();
        } else {
          this.setStatusBanner('Clean every city to finish the Starlight Sparkle.');
        }
      })
    );

    this.container.querySelector('#btn-claim-reservoir')?.addEventListener('click', () => whileCurrent(() => {
      const claimed = this.saveSys.claimIdleIons(Date.now(), owner);
      if (claimed > 0) {
        this.actions.onPlaySparkleSfx();
        this.statusBanner = `Crystallized +${claimed} Fluoride Ions from Smooth Bask!`;
      } else if (this.saveSys.getSave().companion.unclaimedIdleIons > 0) {
        // Still there to claim, so no other tab took them: the save refused.
        sayUnchanged();
        this.container?.querySelector<HTMLElement>('#btn-claim-reservoir')?.focus({ preventScroll: true });
        return;
      }
      this.render();
    }));

    this.container.querySelector('#btn-start-brush-along')?.addEventListener('click', () => {
      this.dismissTutorialOffer();
      this.actions.onLaunchBrushAlong();
    });

    this.container.querySelector('#btn-reminder-brush')?.addEventListener('click', () => {
      this.dismissTutorialOffer();
      this.actions.onLaunchBrushAlong();
    });

    this.container.querySelector('#btn-store-update')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      openStoreUpdatePage();
    });
    this.container.querySelector('#btn-store-update-dismiss')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      dismissStoreUpdate();
      this.render();
    });

    this.container.querySelector<HTMLButtonElement>('#btn-launch-arcade')?.addEventListener('click', (e) => {
      this.dismissTutorialOffer();
      const wid = (e.currentTarget as HTMLButtonElement).dataset.worldId ?? 'world_1';
      this.launchDive(wid);
    });

    this.container.querySelector('#btn-globe-dive')?.addEventListener('click', () => {
      this.dismissTutorialOffer();
      const city = getHostCityById(this.selectedCityId);
      const unlocked = isCampaignWorldUnlocked(
        city.worldId,
        save.worlds,
        save.totalBrushStamps,
        city.unlockStampsRequired
      );
      if (city.playableInSlice && isPlayableWorld(city.worldId) && unlocked) {
        this.launchDive(city.worldId);
      }
    });

    this.container.querySelector('#btn-launch-rescue')?.addEventListener('click', () => {
      this.actions.onLaunchPulpRescue();
    });

    this.container.querySelector('#btn-feed-treat')?.addEventListener('click', () => whileCurrent(() => {
      this.dismissTutorialOffer();
      const res = this.saveSys.feedTreat(Date.now(), owner);
      if (!res) {
        sayUnchanged();
        this.container?.querySelector<HTMLElement>('#btn-feed-treat')?.focus({ preventScroll: true });
        return;
      }
      this.actions.onPlayTreatSfx();
      const homeCity = getHostCityById(save.playerProfile.homeCityId);
      this.actions.onTreatSplat?.();

      if (res.triggeredPulpRescue) {
        this.statusBanner =
          '🚨 Acid reached the pulp! Start the 90s Pulp Rescue to save the tooth!';
      } else if (res.ionsGranted > 0) {
        this.statusBanner = `Enjoyed ${homeCity.signatureTreat.name}! +${res.ionsGranted} Ions (Smoothness ${Math.round(save.companion.smoothnessIndex)}%)`;
      } else {
        this.statusBanner = `Enjoyed ${homeCity.signatureTreat.name}! (Hourly Ion bonus 3/3 reached, watch acid load!)`;
      }
      this.bus.emit('companion:updated', { state: save.companion });
      this.render();
      this.container?.querySelector<HTMLElement>('#btn-feed-treat')?.focus({ preventScroll: true });
    }));

    this.container.querySelector('#btn-replay-cosmic')?.addEventListener('click', () => {
      this.actions.onReplayCosmicIntro();
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-city-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedCityId = btn.dataset.cityId ?? 'toronto';
        this.actions.onPlayUiTap();
        this.actions.onTabChanged('globe', this.selectedCityId);
        this.render();
        this.focusCityPill(this.selectedCityId);
      });
    });

    // Modal openers & closers
    this.container.querySelector('#btn-open-profile')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.openModal('profile', '#btn-open-profile');
    });
    this.container.querySelector('#btn-open-settings')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.openModal('profile', '#btn-open-settings');
    });
    this.container.querySelector('#btn-open-lab')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.openModal('lab', '#btn-open-lab');
    });
    this.container.querySelector('#btn-open-history')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.openModal('history', '#btn-open-history');
    });
    this.container.querySelector('#btn-open-chart')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.openModal('chart', '#btn-open-chart');
    });
    this.container.querySelector('#btn-open-sync')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.openModal('sync', '#btn-open-sync');
    });
    this.container.querySelector('#btn-open-charity')?.addEventListener('click', () => {
      this.actions.onPlayUiTap();
      this.openModal('charity', '#btn-open-charity');
    });
    this.container.querySelectorAll<HTMLAnchorElement>('.modal-sheet a[href]').forEach((lnk) => {
      lnk.addEventListener('click', () => this.actions.onPlayUiTap());
    });

    // Interactive 32-Tooth Chart modal handlers
    this.container.querySelectorAll<HTMLButtonElement>('[data-num-sys]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const sys = tabBtn.dataset.numSys as ToothNumberingSystem | undefined;
        if (!sys || sys === this.chartSystem) return;
        this.chartSystem = sys;
        this.actions.onPlayUiTap();
        this.rerenderModalKeepingScroll(`[data-num-sys="${sys}"]`);
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-chart-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.chartTab as 'chart' | 'quiz' | 'anatomy' | undefined;
        if (!id || id === this.chartTab) return;
        this.chartTab = id;
        this.actions.onPlayUiTap();
        this.rerenderModalKeepingScroll(`[data-chart-tab="${id}"]`);
      });
    });
    this.container.querySelectorAll<HTMLButtonElement>('[data-layer]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedLayer = (b.dataset.layer as ToothLayerInfo['id']) ?? 'enamel';
        this.actions.onPlayToothChime?.(['enamel', 'dentin', 'pulp', 'ligament'].indexOf(this.selectedLayer) * 2 + 2);
        this.rerenderModalKeepingScroll(`[data-layer="${this.selectedLayer}"]`);
      });
    });
    this.container.querySelector('#btn-quiz-next')?.addEventListener('click', () => {
      this.quizTarget = buildSpotQuizQuestion(Math.random, this.quizTarget?.targetUniversal, toothName);
      this.quizFeedback = null;
      this.actions.onPlayUiTap();
      this.rerenderModalKeepingScroll('#btn-quiz-next');
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-tooth-num]').forEach((toothBtn) => {
      toothBtn.addEventListener('click', () => {
        const num = Number(toothBtn.dataset.toothNum ?? 3);
        const t = getToothByUniversal(num);
        const step = (8 - t.positionFromMidline) + (t.arch === 'upper' ? 4 : 0);
        if (this.chartTab === 'quiz' && this.quizTarget) {
          const res = judgeSpotQuizAnswer(this.quizTarget.targetUniversal, num, this.quizStreak, this.quizBest, toothName);
          this.quizStreak = res.nextStreak;
          this.quizBest = res.bestStreak;
          this.quizFeedback = { ok: res.correct, text: res.message };
          if (res.correct) {
            this.actions.onPlayToothChime?.(step);
            this.actions.onPlayToothChime?.(step + 2);
            if (t.companionArchIndex !== null) this.actions.onHighlightCrown?.(t.companionArchIndex);
            this.quizTarget = buildSpotQuizQuestion(Math.random, num, toothName);
          } else {
            this.actions.onPlayUiTap();
          }
          this.rerenderModalKeepingScroll(`[data-tooth-num="${num}"]`);
          return;
        }
        this.selectedUniversalTooth = num;
        if (t.companionArchIndex !== null) {
          this.lastTouchedCrownIdx = t.companionArchIndex;
          this.actions.onHighlightCrown?.(t.companionArchIndex);
        }
        if (this.actions.onPlayToothChime) {
          this.actions.onPlayToothChime(step);
        } else {
          this.actions.onPlayUiTap();
        }
        this.rerenderModalKeepingScroll(`[data-tooth-num="${num}"]`);
      });
    });

    this.container.querySelector('#btn-close-modal')?.addEventListener('click', () => this.closeActiveModal());
    this.container.querySelector('#modal-bg')?.addEventListener('click', () => this.closeActiveModal());
    bindBottomSheetSwipeClose(
      this.container.querySelector<HTMLElement>('.modal-header-sticky'),
      this.container.querySelector<HTMLElement>('.modal-sheet'),
      () => this.closeActiveModal()
    );

    // Profile modal handlers
    const versionLabel = this.container.querySelector<HTMLElement>('#settings-app-version');
    if (versionLabel) {
      const showVersion = (version: string, build?: string) => {
        if (!versionLabel.isConnected || !version) return;
        const parts = ['MouthLife v3 Alpha ·', version];
        if (build) parts.push('(' + build + ')');
        versionLabel.textContent = parts.join(' ');
        versionLabel.hidden = false;
      };
      if (isNativeAndroid()) {
        void readAndroidAppVersion().then((info) => {
          if (info) showVersion(info.version, info.build);
        });
      } else {
        showVersion(import.meta.env.VITE_APP_VERSION ?? '', import.meta.env.VITE_APP_REVISION);
      }
    }

    const nameInput = this.container.querySelector<HTMLInputElement>('#inp-host-name');
    // Delayed approvals must still belong to the original Profile, even after reopening it.
    const profileIsCurrent = () => nameInput && nameInput === this.container?.querySelector('#inp-host-name')
      && !this.erasingViaWatch && this.sheetIsCurrent('profile');
    nameInput?.addEventListener('change', () => {
      if (nameInput === this.container?.querySelector('#inp-host-name')) this.syncPendingName();
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-skin-idx]').forEach((sw) => {
      sw.addEventListener('click', () => {
        if (!this.syncPendingName()) return;
        save.playerProfile.skinToneIndex = Number(sw.dataset.skinIdx ?? 3);
        this.saveSys.save(save);
        this.rerenderModalKeepingScroll(`[data-skin-idx="${sw.dataset.skinIdx}"]`);
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-home-city]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!this.syncPendingName()) return;
        save.playerProfile.homeCityId = b.dataset.homeCity ?? 'toronto';
        this.selectedCityId = save.playerProfile.homeCityId;
        this.saveSys.save(save);
        this.rerenderModalKeepingScroll(`[data-home-city="${b.dataset.homeCity}"]`);
      });
    });

    this.container.querySelector('#btn-toggle-reduce-motion')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onToggleReducedMotion?.();
      this.actions.onPlayUiTap();
      this.rerenderModalKeepingScroll('#btn-toggle-reduce-motion');
    });

    this.container.querySelector('#btn-toggle-vibration')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onToggleVibration?.();
      this.actions.onPlayUiTap();
      this.rerenderModalKeepingScroll('#btn-toggle-vibration');
    });

    this.container.querySelector('#btn-toggle-left-handed')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onToggleLeftHanded?.();
      this.actions.onPlayUiTap();
      this.rerenderModalKeepingScroll('#btn-toggle-left-handed');
    });

    this.container.querySelectorAll<HTMLButtonElement>('button[data-text-size]').forEach((b) => {
      b.addEventListener('click', () => {
        const size = b.dataset.textSize;
        if (!(TEXT_SIZES as readonly string[]).includes(size ?? '')) return;
        if (!this.syncPendingName()) return;
        this.actions.setTextSize?.(size as TextSize);
        this.actions.onPlayUiTap();
        this.rerenderModalKeepingScroll(`button[data-text-size="${size}"]`);
      });
    });

    this.container.querySelector('#btn-open-controls-settings')?.addEventListener('click', () => {
      if (profileIsCurrent()) this.openControls();
    });
    this.container.querySelector('#btn-toggle-auto-scrub')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onToggleScrubWhileMoving?.();
      this.actions.onPlayUiTap();
      this.rerenderModalKeepingScroll('#btn-toggle-auto-scrub');
    });

    this.container.querySelector('#btn-toggle-left-shift')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onPlayUiTap();
      this.requestLeftShift();
    });
    this.container.querySelector('#btn-settings-shift-confirm')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onPlayUiTap();
      this.confirmLeftShift();
    });
    this.container.querySelector('#btn-settings-shift-cancel')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onPlayUiTap();
      this.cancelLeftShift();
    });

    this.container.querySelector('#btn-toggle-rinse')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onPlayUiTap();
      writeIncludeRinse(!readIncludeRinse());
      this.rerenderModalKeepingScroll('#btn-toggle-rinse');
    });

    this.container.querySelector('#btn-toggle-reminders')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      this.actions.onPlayUiTap();
      const prefs = readReminders();
      if (prefs.on) {
        writeReminders({ ...prefs, on: false });
        this.rerenderModalKeepingScroll('#btn-toggle-reminders');
        return;
      }
      // Reminders are a grown-up's choice.
      askGrownUp(() => {
        if (!profileIsCurrent()) return;
        writeReminders({ ...readReminders(), on: true });
        this.rerenderModalKeepingScroll('#btn-toggle-reminders');
      }, 'Reminders are set by a grown-up.');
    });

    for (const [sel, slot] of [
      ['#inp-reminder-morning', 'morning'],
      ['#inp-reminder-evening', 'evening'],
    ] as const) {
      this.container.querySelector<HTMLInputElement>(sel)?.addEventListener('change', (e) => {
        if (!profileIsCurrent()) return;
        const minutes = clockToMinutes((e.target as HTMLInputElement).value);
        if (minutes !== null) writeReminders({ ...readReminders(), [slot]: minutes });
      });
    }

    this.container.querySelector<HTMLSelectElement>('#sel-app-language')?.addEventListener('change', (e) => {
      if (!profileIsCurrent()) return;
      const value = (e.target as HTMLSelectElement).value;
      if (isCoachLanguage(value)) {
        this.actions.setLanguage?.(value);
        this.actions.onPlayUiTap();
        // the quiz's lines carry a tooth name translated when they were made: a new question then
        this.quizTarget = null;
        this.quizFeedback = null;
        // the weekday letters in "This week" come in the new language
        this.rerenderModalKeepingScroll('#sel-app-language');
      }
    });

    this.container.querySelector('#btn-modal-mute')?.addEventListener('click', () => {
      if (!profileIsCurrent()) return;
      this.actions.onToggleMute();
      this.syncMuteUi();
    });
    this.container.querySelector<HTMLInputElement>('#rng-music')?.addEventListener('input', (e) => {
      if (!profileIsCurrent()) return;
      this.actions.setMusicVolume?.(Number((e.target as HTMLInputElement).value) / 100);
    });
    this.container.querySelector<HTMLInputElement>('#rng-sfx')?.addEventListener('input', (e) => {
      if (!profileIsCurrent()) return;
      this.actions.setSfxVolume?.(Number((e.target as HTMLInputElement).value) / 100);
    });
    const setGrownUpFeedback = (msg: string) => {
      if (!profileIsCurrent()) return;
      const el = this.container?.querySelector<HTMLElement>('#settings-share-feedback');
      if (el && el.isConnected) {
        el.textContent = msg;
      }
    };

    this.container.querySelector('#btn-rate-app')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      setGrownUpFeedback('');
      this.actions.onPlayUiTap();
      askGrownUp(() => {
        if (!profileIsCurrent()) return;
        void openExternalUrl(GOOGLE_PLAY_STORE_URL).then((opened) => {
          if (!opened) setGrownUpFeedback('Could not open Google Play on this device.');
        });
      }, 'Opens Google Play.');
    });

    this.container.querySelector('#btn-share-app')?.addEventListener('click', () => {
      if (!this.syncPendingName()) return;
      setGrownUpFeedback('');
      this.actions.onPlayUiTap();
      askGrownUp(() => {
        if (!profileIsCurrent()) return;
        const shareText = `${uiTranslator.t('MouthLife: 2-Minute Brushing Timer & 3D Tooth Game (free, offline, no ads)')}\n${GOOGLE_PLAY_STORE_URL}`;
        void shareNativeText(shareText, 'MouthLife').then((shared) => {
          if (shared || !profileIsCurrent()) return;
          if (navigator.clipboard?.writeText) {
            navigator.clipboard
              .writeText(shareText)
              .then(() => setGrownUpFeedback('Link copied to clipboard!'))
              .catch(() => setGrownUpFeedback('Could not open share sheet on this device.'));
          } else {
            setGrownUpFeedback('Could not open share sheet on this device.');
          }
        });
      }, 'Opens the share sheet.');
    });

    // A stale Lab must refresh prices and equipped state even if another tab bought the item.
    this.container.querySelectorAll<HTMLButtonElement>('[data-buy-id]').forEach((b) => {
      const buy = (pay: (id: string) => boolean) => {
        const id = b.dataset.buyId;
        if (!id || !this.sheetIsCurrent('lab')) return;
        if (pay(id)) this.actions.onPlaySparkleSfx();
        else this.buyRefusedId = id; // Home's banner is behind this sheet
        this.refreshLabUpgrade(id);
        this.buyRefusedId = null;
      };
      b.addEventListener('click', () =>
        whileCurrent(() => buy((id) => this.saveSys.purchaseUpgradeWithIons(id, Date.now(), owner)), () => buy(() => false))
      );
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-equip-id]').forEach((b) => {
      b.addEventListener('click', () => whileCurrent(() => {
        const id = b.dataset.equipId;
        if (id && this.sheetIsCurrent('lab') && this.saveSys.equipUpgrade(id)) this.refreshLabUpgrade(id);
      }));
    });

    // Sync Code handlers
    const exportArea = this.container.querySelector<HTMLTextAreaElement>('#txt-sync-export');
    // A file or clipboard promise can resolve after a sheet was dismissed and reopened.
    const syncIsCurrent = () => exportArea?.isConnected && this.sheetIsCurrent('sync');
    const showSyncInlineFeedback = (msg: string, ok = true, copy = false) => {
      this.syncRefusal = null;
      const status = this.container?.querySelector<HTMLElement>('#sync-import-status');
      if (status) {
        if (copy) status.dataset.copy = '1';
        else delete status.dataset.copy;
        status.style.order = '';
        status.style.color = ok ? '#86efac' : '#fca5a5';
        status.textContent = msg;
      }
    };

    // A newer edit, paste, file choice or Apply supersedes any pending read or queued import.
    let importRevision = 0;
    const importCurrent = (request: number) => request === importRevision && syncIsCurrent();

    let copying = false;
    this.container.querySelector('#btn-copy-sync')?.addEventListener('click', async (e) => {
      if (copying || !exportArea || !syncIsCurrent()) return;
      this.refreshSyncExport();
      this.clearCopyStatus();
      const code = exportArea.value;
      // Copy must not cancel an import, or steal its focus or feedback when permission resolves.
      const revisionAtCopy = importRevision;
      const btn = e.currentTarget as HTMLButtonElement;
      copying = true;
      let copied = false;
      try {
        await navigator.clipboard.writeText(code);
        copied = true;
      } catch {
        // A missing clipboard API, denied permission or synchronous exception uses the fallback.
      } finally {
        copying = false;
      }
      if (!importCurrent(revisionAtCopy)) return;
      this.refreshSyncExport();
      if (exportArea.value !== code) return;
      if (!copied) {
        exportArea.focus();
        exportArea.select();
        exportArea.setSelectionRange?.(0, code.length);
        try {
          copied = document.execCommand?.('copy') === true;
        } catch {
          // The selected text remains available for manual copy.
        }
      }
      if (copied) {
        btn.textContent = '✓ Copied ML2 Code!';
        this.statusBanner = 'Copied ML2: Sync Code to clipboard!';
        showSyncInlineFeedback('✓ Copied ML2: Sync Code to clipboard!', true, true);
      } else {
        const shortcut = hasSeenTouch() ? '' : runsOnMac(navigator) ? ' ⌘C' : ' Ctrl+C';
        showSyncInlineFeedback(uiTranslator.t('Copy failed. Copy the selected code manually.') + shortcut, false, true);
      }
    });

    const txt = this.container.querySelector<HTMLTextAreaElement>('#txt-sync-import');
    txt?.addEventListener('input', () => {
      importRevision++;
      if (this.syncRefusal !== null) showSyncInlineFeedback('');
    });

    this.container.querySelector('#btn-paste-sync')?.addEventListener('click', async () => {
      if (!txt || !syncIsCurrent()) return;
      const request = ++importRevision;
      const initial = txt.value;
      let clip: string | null = null;
      try {
        clip = (await navigator.clipboard.readText()).trim();
      } catch {
        // Windows deliberately disables programmatic reads. Keyboard paste still works.
      }
      if (!importCurrent(request) || txt.value !== initial) return;
      if (clip) {
        txt.value = clip;
        showSyncInlineFeedback('✓ Code pasted. Tap Apply Sync Code to use it.');
      } else {
        txt.focus();
        const touchHint = clip === '' ? 'Nothing to paste. Press and hold in the box to paste.'
          : 'Press and hold in the box above to paste your code.';
        const manual = hasSeenTouch() ? touchHint : uiTranslator.t('Paste') + (runsOnMac(navigator) ? ' ⌘V' : ' Ctrl+V');
        showSyncInlineFeedback(manual, false);
      }
    });

    this.container.querySelector('#btn-download-json')?.addEventListener('click', () => {
      if (!syncIsCurrent()) return;
      const blob = new Blob([JSON.stringify(stripLocalFields(this.saveSys.getSave()), null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'backup.mouthlife.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    // The downloaded backup goes back in through the same checks and merge as a Sync Code (H08).
    const showImportRefusal = (err: unknown, fromFile = false) => {
      if (!syncIsCurrent()) return;
      showSyncInlineFeedback(importRefusedText(err), false);
      this.syncRefusal = err;
      if (fromFile) {
        // Keep the file error beside Open Backup so the sticky header doesn't cover the retry button.
        const alert = this.container?.querySelector<HTMLElement>('#sync-import-status');
        if (alert) {
          alert.style.order = '-1';
          alert.scrollIntoView({ block: 'end' });
        }
      }
    };
    const applyImport = (raw: string, request: number, fromFile: boolean) => {
      void withSaveWrite(() => {
        if (!importCurrent(request)) return;
        try {
          this.saveSys.importSyncCode(raw);
          this.statusBanner = 'Code imported! Your save is updated.';
          this.closeActiveModal();
        } catch (err) {
          showImportRefusal(err, fromFile);
          if (!fromFile) txt?.focus();
        }
      }, () => {
        if (importCurrent(request)) showImportRefusal(new Error('Could not save the imported progress on this device.'), fromFile);
      });
    };
    const backupInput = this.container.querySelector<HTMLInputElement>('#file-open-backup');
    this.container.querySelector('#btn-open-backup')?.addEventListener('click', () => {
      if (backupInput && syncIsCurrent()) {
        backupInput.value = '';
        backupInput.click();
      }
    });
    backupInput?.addEventListener('change', () => {
      const file = backupInput.files?.[0];
      if (!file || !syncIsCurrent()) return;
      const request = ++importRevision;
      if (file.size > 262144) {
        showImportRefusal(new Error('This code is damaged and can’t be read.'), true);
        return;
      }
      file.text().then(text => {
        if (importCurrent(request)) applyImport(text, request, true);
      }, err => {
        if (importCurrent(request)) showImportRefusal(err, true);
      });
    });

    // Erasing is for grown-ups: the first tap asks the grown-up question, the right answer turns
    // the button into "Tap Again to Erase", and only that second tap erases (see EraseSaveSteps).
    this.container.querySelector('#btn-reset-save')?.addEventListener('click', () => {
      if (!this.sheetIsCurrent('profile')) return;
      if (!this.eraseSteps.isArmed()) this.actions.onPlayUiTap();
      this.eraseSteps.tap();
    });

    this.container.querySelector('#btn-apply-sync')?.addEventListener('click', () => {
      if (!syncIsCurrent()) return;
      applyImport(txt?.value.trim() ?? '', ++importRevision, false);
    });
  }

  dispose(): void {
    this.releaseControllerDiveTarget();
    this.controllerDirectionHeld = false;
    this.eraseSteps.putBack();
    // Leaving Home takes the brush card with it.
    this.hideBrushResult(true);
    this.tutorial?.dispose();
    this.tutorial = null;
    this.root = null;
    window.removeEventListener('keydown', this.keyHandler);
    this.disposers.disposeAll();
    this.container?.remove();
    this.container = null;
  }
}
