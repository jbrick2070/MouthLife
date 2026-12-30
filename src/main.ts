import './styles/main.css';
import './styles/tutorial.css';
import './styles/controls.css';
import { ClockController } from './engine/ClockController';
import { CompanionArchSim } from './engine/companion/CompanionArchSim';
import { CompanionTouchSystem } from './engine/companion/CompanionTouchSystem';
import { EventBus } from './engine/EventBus';
import { type CanvasPointerPhase, InputManager } from './engine/InputManager';
import { sampleTerrainHeight } from './engine/physics/CollisionSystem';
import { SAVE_GENERATION_KEY, SAVE_STORAGE_KEY, SaveSystem } from './engine/persistence/SaveSystem';
import {
  ActiveStageGuard,
  consumeGuardedStageBeacon,
  finishGuardedStageMission,
} from './engine/persistence/activeStageGuard';
import { markHasSeenBrushIntro, readHasSeenBrushIntro, readIncludeRinse } from './engine/persistence/pacerPrefs';
import { WatchSettlement } from './engine/persistence/watchImport';
import { WatchSettingsPush, readWatchSettings, startWatchLink } from './engine/watchLink';
import * as diary from './engine/diagnostics/testDiary';
import { closeBrushIntroCard, isBrushIntroCardOpen, showBrushIntroCard } from './ui/brushIntroCard';
import { requestMotionPermissionIfNeeded } from './engine/motionPermission';
import { hydraInlays } from './engine/render/models/hydraII';
import { SceneManager } from './engine/render/SceneManager';
import {
  applyTextSize,
  BRUSH_HAPTICS,
  readTextSize,
  readVibrationEnabled,
  writeTextSize,
  writeVibrationEnabled,
} from './engine/comfortPrefs';
import { WorldSession } from './engine/sim/WorldSession';
import { SoundEngine } from './engine/audio/SoundEngine';
import { scrubMayPlay } from './engine/audio/scrubGate';
import { synergyRankIndex } from './engine/audio/musicTheory';
import { skylineFinaleSlot } from './config/citySkylines';
import { ALL_CITIES, bonusCityIndex } from './config/hostsAndHistory';
import { getUpgradeById } from './config/upgrades';
import { TutorialGate, type TutorialPageId } from './config/tutorial';
import type { AppMode, OverlayView } from './engine/types';
import { BrushAlongOverlay, type BrushAlongOptions } from './ui/BrushAlongOverlay';
import { VoiceCoach } from './engine/audio/VoiceCoach';
import { uiTranslator, warmAllLanguagePacks } from './i18n/uiTranslator';
import { allTutorialImageUrls } from './ui/TutorialOverlay';
import { closeParentGate, installParentGate, isParentGateOpen } from './ui/parentGate';
import { closePrivacyNotice, isPrivacyNoticeOpen } from './ui/privacyNotice';
import {
  isNativeAndroid,
  isNativeApp,
  moveNativeAppToBack,
  nativeWatchJournal,
  onNativeBackPressed,
  onNativeGamepadWindowFocusChanged,
  onNativeLifecycleChanged,
  onNativeWatchRecords,
  pushNativeWatchSettings,
  setNativeBackIntercept,
} from './engine/nativePlatform';
import { evaluateBrushPhase } from './config/brushCoach';
import { CompanionHubOverlay, eraseBackToFirstLaunch } from './ui/CompanionHubOverlay';
import { CosmicIntroOverlay } from './ui/CosmicIntroOverlay';
import {
  type MissionReportData,
  MissionReportOverlay,
} from './ui/MissionReportOverlay';
import { TelemetryHudOverlay } from './ui/TelemetryHudOverlay';
import {
  closeControlsScreen,
  configureControlsScreen,
  controlsScreenGamepadSample,
  dismissControlsScreen,
  isControlsScreenOpen,
  webGuideEnv,
  webPadFamily,
} from './ui/ControlsOverlay';
import { runsOnMac } from './ui/controlsUi';
import { configureLegendSources } from './ui/controlLabels';
import { legendScheme } from './engine/controls/controlLegend';
import type { GuideEnv } from './engine/controls/controlsGuide';
import { webKeyLabels } from './engine/controls/webKeyLabels';
import { CityFinaleOverlay } from './ui/CityFinaleOverlay';
import { releaseCityKit } from './engine/render/models/cityKits';
import { followQuality, preloadCityEnding, releaseFinaleArt } from './engine/render/models/finaleDriftArt';
import { stardustDebug } from './engine/render/FinaleStardustGpu';
import { graphicsCardHtml, isGraphicsFailureCardOpen, mountGraphicsFailureCard } from './ui/graphicsFailureCard';
import { PACER_PROP_ASSET_URLS } from './engine/render/PacerPropRig';
import { molarFinishForGrade, type MolarFinish } from './config/cityFinale';
import { reportNextCity, globalKeyAction, shortCityName } from './ui/hudHelpers';
import { BONUS_WORLD_IDS, getCartridgeById } from './worlds/worldRegistry';
import { installZoomGuard } from './engine/zoomGuard';
import { FoldMonitor, readDuoFoldSeen } from './engine/foldMonitor';
import { DuoScreenHost } from './ui/duo/DuoScreenHost';

export const CAMPAIGN_WORLD_IDS = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'];
const FINALE_MUSIC_WORLD_IDS = [...CAMPAIGN_WORLD_IDS, ...BONUS_WORLD_IDS];

declare global {
  interface Window {
    __MOUTHLIFE_DEBUG__?: {
      getMode: () => AppMode;
      clock: ClockController;
      getDrawCalls: () => number;
      getQualityTier: () => string;
      getAudioState: () => string;
      getAudioDebug: () => Record<string, unknown>;
      sound: SoundEngine;
      getSave: () => unknown;
      session: WorldSession;
      sceneMgr: SceneManager;
      saveSys: SaveSystem;
      input: InputManager;
      touch: CompanionTouchSystem;
      getHud: () => TelemetryHudOverlay | null;
      switchMode: (next: AppMode) => void;
      launchStage: (worldId: string, mode?: 'ARCADE' | 'PULP_RESCUE') => void;
      /** Plays a city's finale (or the ending) straight away, for checking it. */
      playFinale: (kind: 'city' | 'ending' | 'city+ending', worldIndex?: number, finishes?: MolarFinish[]) => void;
      /** Goes to a time (seconds) in the finale that is playing and holds it there; with `run`, plays on. */
      finaleAt: (t: number, run?: boolean) => void;
      /** The GPU stardust's switches, for checking the fallback: never the GPU, or latch at a show time. */
      stardust: typeof stardustDebug;
    };
  }
}

function bootstrapMouthLife(): void {
  document.getElementById('launch-retry')?.remove();
  // `?zoomTest` on the development server leaves the page zoomable, so the way back out of a zoom
  // can be tried on a phone. A published build never does.
  const zoomGuard = installZoomGuard(window, {
    allowZoomForTesting: import.meta.env.DEV && new URLSearchParams(window.location.search).has('zoomTest'),
  });
  const canvas = document.getElementById('mouthlife-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root') as HTMLElement | null;
  if (!canvas || !uiRoot) return;
  // Settings' Text Size, before anything is drawn.
  applyTextSize(readTextSize());
  // A screen reader hears what the picture is (translated with the page); the controls are the
  // screens' own buttons.
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '3D view of the teeth');

  // Step 1: EventBus & Save Hydration + Offline Smooth Bask / Saliva Stasis Reconciliation
  const bus = new EventBus();
  const saveSys = new SaveSystem(bus);
  const initialSave = saveSys.load(Date.now());
  CompanionArchSim.reconcileOfflineElapsed(initialSave.companion, Date.now());
  saveSys.flushIfChanged(Date.now());

  // Another tab saved or erased: merge its save in (never just the newer revision number, H01).
  window.addEventListener('storage', (ev) => {
    if (ev.key === SAVE_STORAGE_KEY || ev.key === SAVE_GENERATION_KEY || ev.key === null) {
      saveSys.refreshFromStorage(Date.now());
    }
  });

  // Step 2: Clock, Procedural Audio & Simulation Session
  const clock = new ClockController(bus);
  const sound = new SoundEngine();
  const voiceCoach = new VoiceCoach();
  voiceCoach.onSpeakingChanged = (speaking) => sound.setVoiceDucked(speaking);
  // Mute silences the coach too, and the effects slider sets how loud it speaks.
  voiceCoach.soundLevel = () => {
    const prefs = sound.getPrefs();
    if (prefs.muted || prefs.sfxVolume <= 0.001) return 0;
    return Math.max(0.35, Math.min(1, prefs.sfxVolume * 1.6));
  };
  let activeHub: CompanionHubOverlay | null = null;
  // One language for the whole game: screens, and the spoken brushing coach.
  uiTranslator.attach(document.body);
  // Home's brush button lays out its translated label itself (two lines), so it is redrawn once
  // the language's words are loaded.
  void uiTranslator.setLanguage(voiceCoach.getLanguage()).then(() => activeHub?.refreshLanguage());
  voiceCoach.onLanguageChanged = (language) =>
    void uiTranslator.setLanguage(language).then(() => activeHub?.refreshLanguage());
  sound.onPrefsChanged = (prefs) => bus.emit('audio:changed', prefs);
  sound.bindGlobalUnlockListeners();
  const session = new WorldSession(bus);

  // Step 3: Modest-GPU 3D SceneManager & InputManager
  const sceneMgr = new SceneManager(canvas, bus);
  // The warm-up inside SceneManager has already drawn every startup shader once off screen, so a
  // GPU that cannot run them is caught here instead of showing a black screen.
  if (sceneMgr.graphicsState !== 'ready') {
    canvas.style.visibility = 'hidden';
    uiRoot.innerHTML = graphicsCardHtml(sceneMgr.graphicsState === 'unavailable' ? 'unavailable' : 'failed');
    const reload = uiRoot.querySelector<HTMLButtonElement>('.graphics-card-reload');
    reload?.addEventListener('click', () => window.location.reload());
    reload?.focus();
    return;
  }
  // Later failures (a shader on its first draw, or a context that never came back) are terminal.
  bus.on('webgl:failed', () => {
    if ((currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE') && activeTelemetryHud && !activeTelemetryHud.isPaused()) {
      activeTelemetryHud.setPaused(true);
    }
    mountGraphicsFailureCard();
  });
  // Graphics quality is automatic: the game watches its own frame rate and adjusts. The manual
  // picker was removed, so a fixed choice saved earlier goes back to automatic.
  if (saveSys.getSave().qualityPreference !== 'auto') saveSys.setQualityPreference('auto');
  sceneMgr.setQualityPreference('auto');

  const input = new InputManager(canvas, isNativeAndroid());
  const touch = new CompanionTouchSystem();
  sceneMgr.attachCompanionTouch(touch);
  const appRoot = document.getElementById('app') ?? document.body;
  const foldMonitor = new FoldMonitor(window);
  const duoHost = new DuoScreenHost(appRoot, foldMonitor, sceneMgr, input, () => {
    input.releaseAllInput();
    touch.endTouch();
  });
  let lastNowSec = 0;

  // How to Play guide: offered on the first few launches, then kept behind the hub ? button.
  const tutorialGate = new TutorialGate();

  // The watch settlement (docs/wearos-plan.md §3.4), started below in its place in the start order.
  // The Android app from W5 on has the native watch journal; the web and iOS do not, and settle the
  // erase identity, the kept copies and the phone's note only.
  const watchJournal = nativeWatchJournal();
  const watchSettlement = new WatchSettlement({
    saveSys,
    bus,
    journal: watchJournal,
    eraseBack: (identity) => eraseBackToFirstLaunch(saveSys, tutorialGate, identity),
  });
  // The phone's settings for the watch: pushed at start, on each return, when a pacer setting, the
  // coach language or the screen changes (§3.3: one item, latest wins).
  const watchSettings = watchJournal
    ? new WatchSettingsPush(() => readWatchSettings(voiceCoach), pushNativeWatchSettings)
    : undefined;
  if (watchSettings) {
    const translate = voiceCoach.onLanguageChanged;
    voiceCoach.onLanguageChanged = (language) => {
      translate?.(language);
      void watchSettings.check();
    };
  }
  /** Tapping a demo in the guide plays the sound that control makes in the game. */
  function playTutorialDemoSound(pageId: TutorialPageId): void {
    if (pageId === 'home') sound.playGlassHarpNote(4);
    else if (pageId === 'brush') sound.playPacerCue('quadrant');
    else if (pageId === 'dive') sound.playSiteRestored();
    else if (pageId === 'cleaner') sound.playSurgeReady();
    else if (pageId === 'floss') sound.playFlossSnap(1, false);
    else if (pageId === 'surge') sound.playIonRinseWave();
    else if (pageId === 'scan') sound.playDisclosePulse();
    else if (pageId === 'cities') sound.playSynergyRankUp(2);
    else sound.playSmoothBaskSparkle();
  }

  let currentMode: AppMode = saveSys.getSave().hasSeenCosmicIntro ? 'HUB' : 'COSMIC_INTRO';
  let activeOverlay: OverlayView | null = null;
  let activeTelemetryHud: TelemetryHudOverlay | null = null;
  let activeBrushAlong: BrushAlongOverlay | null = null;
  let activeCosmicIntro: CosmicIntroOverlay | null = null;
  let activeMissionReport: MissionReportOverlay | null = null;
  let activePacerQuadrant = -1;
  let lastPlayedWorldId = 'world_1';
  let lastReport: MissionReportData | null = null;
  /** A city finale is playing: the game is frozen behind it. */
  let finaleActive = false;
  /** The finale covers the whole screen, so the 3D scene need not draw. */
  let sceneHidden = false;
  let finaleOverlay: CityFinaleOverlay | null = null;
  const stageGuard = new ActiveStageGuard();
  let activeStageRunToken = 0;
  let stageFinaleGuardToken: number | null = null;

  function abandonStaleStageToHome(): void {
    stageGuard.clear();
    activeStageRunToken = 0;
    stageFinaleGuardToken = null;
    lastReport = null;
    missionUpgradeIds.length = 0;
    sound.stopScrub();
    if (currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE' || currentMode === 'REPORT' || finaleOverlay) {
      switchMode('HUB');
    }
  }
  // A Reduce Motion change (the system setting or the in-app switch) reaches a finale already playing.
  bus.on('motion:changed', ({ reduced }) => finaleOverlay?.setReducedMotion(reduced));
  followQuality(bus, () => (currentMode === 'ARCADE' ? CAMPAIGN_WORLD_IDS.indexOf(lastPlayedWorldId) : -1), molarFinishes);

  /** Each campaign city's piece of the Starlight Sparkle, from the save. */
  function molarFinishes(): MolarFinish[] {
    const worlds = saveSys.getSave().worlds;
    return CAMPAIGN_WORLD_IDS.map((id) => molarFinishForGrade(worlds[id]?.bestGrade, Boolean(worlds[id]?.completed)));
  }

  /**
   * Plays a finale over whatever is on screen, then calls `then`. For a city, the game's HUD is
   * taken down first and the score follows; the ending alone (from the main menu) leaves the menu
   * underneath and simply uncovers it.
   */
  function playFinale(
    kind: 'city' | 'ending' | 'city+ending',
    worldIndex: number,
    finishes: MolarFinish[],
    then: () => void,
    bonusWorldId?: string
  ): void {
    finaleOverlay?.dispose();
    dismissControlsScreen();
    if (kind !== 'ending') {
      activeOverlay?.dispose();
      activeOverlay = null;
      activeTelemetryHud = null;
      activeBrushAlong = null;
      activeCosmicIntro = null;
      activeMissionReport = null;
      touch.endTouch();
      uiRoot!.innerHTML = '';
    }
    diary.finaleStarts(kind, worldIndex);
    finaleActive = true;
    // Nothing to touch for up to 90 seconds: keep the phone from dimming and locking mid-show.
    clock.setShowAwake(true);
    if (currentMode === 'ARCADE' && kind !== 'ending') input.resetGamepadForScreenChange();
    sound.stopScrub();
    // Bonus flights borrow a campaign medal slot, but have their own soundtrack.
    const trackIndex = bonusWorldId ? FINALE_MUSIC_WORLD_IDS.indexOf(bonusWorldId) : worldIndex;
    const hasTrack = (part: 'city' | 'ending'): boolean =>
      part === 'ending' ? sound.hasFinaleTrack(-1) : trackIndex >= 0 && sound.hasFinaleTrack(trackIndex);
    sound.setFinaleDucked(true, hasTrack(kind === 'ending' ? 'ending' : 'city'));
    // The award is already saved. Wear it in the victory flight and on the report's circling ship.
    const inlays = bonusWorldId ? hydraInlays(saveSys.getSave().worlds) : undefined;
    if (inlays) sceneMgr.entityBatch.setHydraInlays(inlays);
    const overlay = new CityFinaleOverlay({
      inlays,
      compactHull: bonusWorldId ? () => sceneMgr.entityBatch.compactHull : undefined,
      kind,
      bonusWorldId,
      campaign: bonusWorldId ? molarFinishes() : finishes,
      worldIndex,
      finishes,
      reducedMotion: sceneMgr.isReducedMotion(),
      quality: sceneMgr.getActiveQualityTier(),
      onNotes: (notes) => sound.playFinaleNotes(notes),
      onCovered: (covered) => {
        sceneHidden = covered;
      },
      hasTrack,
      onTrack: (part, offsetSec) => {
        if (part === null) sound.stopFinaleTrack();
        else if (part === 'ending') sound.playFinaleTrack(-1, offsetSec);
        else if (trackIndex >= 0) sound.playFinaleTrack(trackIndex, offsetSec);
      },
      onDone: () => {
        diary.finaleOver();
        overlay.dispose();
        if (finaleOverlay === overlay) finaleOverlay = null;
        if (kind === 'ending') {
          // Watched from Home: a city's models and the painted skies have no stage to free them, as on Apple.
          releaseCityKit();
          releaseFinaleArt();
        }
        finaleActive = false;
        sceneHidden = false;
        clock.setShowAwake(false);
        sound.setFinaleDucked(false);
        then();
      },
    });
    finaleOverlay = overlay;
    overlay.mount(kind === 'ending' ? document.body : uiRoot!);
  }

  /** Watch the Ending from Home waits at most this long for its recording, then the synth plays it. */
  const ENDING_REPLAY_WAIT_MS = 1500;
  let endingReplayPending = false;
  /**
   * Watch the Ending from Home, even straight after a reload: the bundled recording is got ready
   * first (a short, bounded wait), so the replay plays it; if it is slow or fails, the synth does.
   */
  function replayEnding(): void {
    if (endingReplayPending || finaleOverlay) return;
    endingReplayPending = true;
    void sound.prepareFinaleTrack(-1, ENDING_REPLAY_WAIT_MS).then(() => {
      endingReplayPending = false;
      // left Home meanwhile (or something else took the screen): no ending over it
      if (currentMode !== 'HUB' || finaleOverlay) return;
      playFinale('ending', 0, molarFinishes(), () => {});
    });
  }

  // Direct touch-the-teeth Smooth Bask toy (HUB companion & REPORT) + 3D globe city picking
  let lastEmptyTapMs = 0;
  function handleCanvasPointer(
    phase: CanvasPointerPhase,
    clientX: number,
    clientY: number,
    ndcX: number,
    ndcY: number
  ): boolean {
    if (currentMode === 'HUB' && sceneMgr.getHubFocus() === 'globe') {
      if (phase !== 'down') return true;
      const cityId = sceneMgr.pickCityAtScreen(clientX, clientY);
      if (cityId && activeHub) {
        activeHub.selectCityFromGlobe(cityId);
        return true;
      }
      return false;
    }

    if (currentMode === 'BRUSH_ALONG') {
      if (phase === 'down') {
        if (lastEmptyTapMs > 0 && performance.now() - lastEmptyTapMs < 350) {
          sceneMgr.resetBrushOrbit();
          lastEmptyTapMs = 0;
        } else {
          lastEmptyTapMs = performance.now();
        }
      }
      return false; // allow drag-to-orbit around the 3D brushing model
    }

    // Home's teeth only: the score screen shows the city stage, as in the app (no teeth to rub).
    const companionMode = currentMode === 'HUB' && sceneMgr.getHubFocus() === 'companion';
    if (!companionMode) return false;

    if (phase === 'up') {
      touch.endTouch();
      return true;
    }
    const hit = sceneMgr.raycastCompanionTeeth(ndcX, ndcY);
    if (!hit) {
      if (phase === 'down') {
        // Double-tap the gum / empty space to smoothly recenter the 3D view
        if (lastEmptyTapMs > 0 && performance.now() - lastEmptyTapMs < 350) {
          sceneMgr.resetCompanionOrbit();
          activeHub?.setViewOffCenter(false);
          lastEmptyTapMs = 0;
        } else {
          lastEmptyTapMs = performance.now();
        }
        return false; // empty space → orbit drag instead
      }
      touch.endTouch();
      return true;
    }

    activeHub?.notifyToothTouched(hit.toothIndex);
    sceneMgr.highlightCompanionTooth(hit.toothIndex);

    const save = saveSys.getSave();
    const smoothness = save.companion.smoothnessIndex;
    const fb = touch.registerTouch(
      { x: hit.point.x, y: hit.point.y, z: hit.point.z },
      phase,
      lastNowSec,
      smoothness
    );

    if (fb.sound === 'glass') sound.playGlassHarpNote(fb.noteStep);
    else if (fb.sound === 'thud') sound.playSquishThud();

    if (fb.sparkle) {
      sceneMgr.entityBatch.spawnBurst({
        x: hit.point.x + hit.normal.x * 0.15,
        y: hit.point.y + hit.normal.y * 0.15,
        z: hit.point.z + hit.normal.z * 0.15,
        count: fb.splatsCleared > 0 ? 14 : 6,
        speed: fb.splatsCleared > 0 ? 3.2 : 1.8,
        colorHex: fb.noteStep % 2 === 0 ? 0x5eead4 : 0xe0f2fe,
        size: 0.42,
        life: 0.55,
        upward: 0.9,
      });
    } else if (fb.sound === 'thud') {
      sceneMgr.entityBatch.spawnBurst({
        x: hit.point.x,
        y: hit.point.y,
        z: hit.point.z,
        count: 3,
        speed: 0.9,
        colorHex: fb.onSplat ? 0xf9a8d4 : 0xd9e35b,
        size: 0.35,
        life: 0.4,
        upward: 0.4,
      });
    }

    if (fb.splatsCleared > 0 && currentMode === 'HUB') {
      CompanionArchSim.applyMiniPolish(save.companion, fb.splatsCleared, Date.now());
      saveSys.save(save);
      bus.emit('companion:updated', { state: save.companion });
      sound.playSmoothBaskSparkle();
      if (touch.activeSplatCount === 0) {
        activeHub?.setStatusBanner('✨ Sugar spots polished away! Your enamel is a bit smoother.');
      }
    }
    return true;
  }

  input.setHooks({
    onUserGesture: () => sound.unlockOnGesture(),
    // Action presses on the Pause card never fire after Resume (M12).
    isGameplayPaused: () => Boolean(activeTelemetryHud?.isPaused()),
    isPauseMenuCovered: () => finaleActive || isGraphicsFailureCardOpen(),
    isArcadeFinaleActive: () => finaleActive,
    onOrbitDrag: (dYaw, dPitch) => {
      // The drag arrives as -0.007 rad per pixel across and 0.005 per pixel down. Turned back into
      // pixels (a CSS pixel stands for the app's point), the camera's shared gains and limits apply
      // (brushCamera.ts).
      const dx = -dYaw / 0.007;
      const dy = dPitch / 0.005;
      if (currentMode === 'COSMIC_INTRO') {
        sceneMgr.nudgeCosmicOrbit(dx);
        return;
      }
      if (currentMode === 'BRUSH_ALONG') {
        sceneMgr.nudgeBrushOrbit(dx, dy);
        return;
      }
      // The score screen circles the city stage on its own, as in the app: a finger does not turn it.
      if (currentMode === 'REPORT') return;
      sceneMgr.nudgeCompanionOrbit(dx, dy);
      activeHub?.setViewOffCenter(sceneMgr.isCompanionOrbitOffCenter());
    },
    getMode: () => currentMode,
    onCanvasPointer: handleCanvasPointer,
  });

  function splatRegionalTreatOnTeeth(): number {
    const anchors = sceneMgr.getCompanionSplatAnchors();
    const splats = touch.spawnTreatSplats(anchors, 3, Date.now());
    splats.forEach((sp, i) => {
      window.setTimeout(() => {
        sound.playSugarSplat();
        sceneMgr.entityBatch.spawnBurst({
          x: sp.x,
          y: sp.y,
          z: sp.z,
          count: 10,
          speed: 2.4,
          colorHex: i % 2 === 0 ? 0xf9a8d4 : 0xfcd34d,
          size: 0.5,
          life: 0.5,
          upward: 0.6,
        });
      }, i * 140);
    });
    sceneMgr.addTrauma(0.14, 1.0);
    return touch.activeSplatCount;
  }

  // Step 4: Wire Simulation Events to Audio, Particles & Save Persistence
  // Scrub audio is driven by ONE per-step update (see clock callback); the event only
  // accumulates newly-cleaned cells and fires the throttled acid-lockout cue.
  let pendingNewlyCleaned = 0;
  let lastSynergyRank = -1;
  bus.on('actuator:scrub', ({ newlyCleaned, acidWarn }) => {
    pendingNewlyCleaned += newlyCleaned;
    if (acidWarn) sound.playAcidWarn();
  });

  bus.on('spring:triggered', ({ pos }) => {
    sound.playSalivaSpring();
    sceneMgr.entityBatch.spawnBurst({
      x: pos.x,
      y: session.probeY + 0.55,
      z: pos.z,
      count: 10,
      speed: 3.1,
      colorHex: 0x67e8f9,
      size: 0.36,
      life: 0.55,
    });
  });
  bus.on('mutans:bumped', () => sound.playMutansBoing());
  /**
   * A big moment: freeze the sim for an instant and rumble the controller (and the Android phone).
   * The freeze is skipped with Less Camera Motion on, so the game never stutters for players who
   * asked for calm; the rumble follows Settings' Vibration instead (inside `input.rumble`).
   */
  const punch = (hitStopSec: number, rumble01: number, rumbleMs: number): void => {
    if (!sceneMgr.isReducedMotion()) clock.requestHitStop(hitStopSec);
    input.rumble(rumble01, rumbleMs);
  };
  // The browser as the Controls screen and the How to Play guide see it (F5.1: one environment, one
  // rule, so the two never disagree). A function declaration, so the Hub can take it whenever it opens.
  function guideEnv(): GuideEnv {
    return webGuideEnv({
      keyboardSeen: input.hasSeenKeyboard(),
      pad: input.getGamepadInfo(),
      lastGameplayInput: input.getLastGameplayInput(),
      padActive: input.isGamepadConnected(),
      touchSeen: input.hasSeenTouch(),
    });
  }
  // The Controls screen (Settings, the pause sheet) reads and writes these settings, and takes the
  // controller first while it is open.
  configureControlsScreen({
    getScrubMode: (cls) => input.getScrubMode(cls),
    setScrubMode: (mode, cls) => input.setScrubMode(mode, cls),
    getFlossMode: () => input.getFlossMode(),
    setFlossMode: (mode) => input.setFlossMode(mode),
    getSurgeMode: () => input.getSurgeMode(),
    setSurgeMode: (mode) => input.setSurgeMode(mode),
    isLeftShift: () => input.isScrubWithLeftShift(),
    setLeftShift: (on) => input.setScrubWithLeftShift(on),
    isSteerEnabled: () => input.isPointerSteerEnabled(),
    setSteerEnabled: (on) => input.setPointerSteerEnabled(on),
    getEnv: guideEnv,
    getTable: () => input.getControlTable(),
    getPadFamily: () => webPadFamily(input.getGamepadInfo()),
    onMac: () => runsOnMac(navigator),
    translate: (english) => uiTranslator.t(english),
    playUiTap: () => sound.playUiTap(),
    getDefaultsTable: () => input.getDefaultsTable(),
    applyControlChanges: (changes) => input.applyControlChanges(changes),
    getPadGlyphs: () => input.getPadGlyphs(),
    getSwapSticks: () => input.getSwapSticks(),
    getPadMapping: () => input.getGamepadInfo()?.mapping ?? null,
    hasLayoutMap: () => typeof (navigator as Navigator & { keyboard?: { getLayoutMap?: unknown } }).keyboard?.getLayoutMap === 'function',
  });
  // Legends outside the HUD (the tutorial's keycaps, the other screens' mute buttons) read the same
  // live table, legend scheme, pad family and layout labels as the HUD (2.3c).
  configureLegendSources({
    table: () => input.getControlTable(),
    scheme: () => legendScheme(input.legendInputs()),
    family: () => webPadFamily(input.getGamepadInfo()),
    labels: () => webKeyLabels.labels(),
    t: (english) => uiTranslator.t(english),
  });
  input.onOverlayGamepadSample = (sample) => controlsScreenGamepadSample(sample);
  input.onPauseRequested = () => activeTelemetryHud?.openPauseFromGamepad();
  input.onPauseMenuCommand = (command) => activeTelemetryHud?.handlePauseGamepad(command);
  input.onCosmicIntroGamepadSample = (sample) => {
    activeCosmicIntro?.handleGamepadSample(sample, finaleActive || isGraphicsFailureCardOpen());
  };
  input.onHomeGamepadSample = (sample) => {
    const blocked = isGraphicsFailureCardOpen() || isParentGateOpen() || isPrivacyNoticeOpen() || isBrushIntroCardOpen();
    // Home first: Skip ends the show at once, and that same press must not reach Home too.
    activeHub?.handleGamepadSample(sample, finaleActive || blocked);
    // The ending replayed from Home plays over it, so its Skip is offered from here.
    finaleOverlay?.handleGamepadSample(sample, blocked);
  };
  input.onArcadeFinaleGamepadSample = (sample) => {
    const covered = isGraphicsFailureCardOpen() || isParentGateOpen() || isPrivacyNoticeOpen() || isBrushIntroCardOpen();
    finaleOverlay?.handleGamepadSample(sample, covered);
  };
  input.onMissionReportGamepadSample = (sample) => {
    const covered = finaleActive || isGraphicsFailureCardOpen()
      || isParentGateOpen() || isPrivacyNoticeOpen() || isBrushIntroCardOpen();
    activeMissionReport?.handleGamepadSample(sample, covered);
  };
  // If the graphics card drops the 3D picture mid-mission, pause (the clock must not run behind a
  // blank screen); the player resumes from the pause card once the picture is back.
  bus.on('webgl:lost', () => {
    if ((currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE') && activeTelemetryHud && !activeTelemetryHud.isPaused()) {
      activeTelemetryHud.setPaused(true);
    }
  });
  // The same when the page is found zoomed in: the top bar and the thumbstick may be off the
  // screen, so the clock must not run. zoomGuard.ts shows how to pinch back; the player resumes.
  zoomGuard.onZoomedIn = () => {
    if ((currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE') && activeTelemetryHud && !activeTelemetryHud.isPaused()) {
      activeTelemetryHud.setPaused(true);
    }
  };

  bus.on('mutans:popped', ({ pos }) => {
    sound.playMutansPop();
    sceneMgr.entityBatch.spawnBurst({
      x: pos.x,
      y: session.probeY + 0.5,
      z: pos.z,
      count: 6,
      speed: 2.2,
      colorHex: 0xbef264,
      size: 0.35,
      life: 0.4,
    });
  });
  bus.on('surge:ready', () => sound.playSurgeReady());
  bus.on('companion:updated', ({ state }) => sound.setPulpReadiness(state.pulpIntegrity));

  const missionUpgradeIds: string[] = [];
  bus.on('upgrade:unlocked', ({ upgradeId }) => {
    if (!missionUpgradeIds.includes(upgradeId)) missionUpgradeIds.push(upgradeId);
  });

  bus.on('floss:sliced', ({ to, targetsHit, zipped, epsCellsCracked }) => {
    sound.playFlossSnap(targetsHit + (epsCellsCracked > 0 ? 1 : 0), zipped, session.hasPtfeFlossUpgrade);
    sceneMgr.entityBatch.spawnBurst({
      x: to.x,
      y: session.probeY + 0.6,
      z: to.z,
      count: zipped ? 16 : 9,
      speed: 4.5,
      colorHex: 0x67e8f9,
    });
  });

  bus.on('rinse:surged', ({ origin }) => {
    sound.playIonRinseWave(session.hasBicarbRinseUpgrade);
    sceneMgr.entityBatch.spawnBurst({
      x: origin.x,
      y: session.probeY + 0.7,
      z: origin.z,
      count: 28,
      speed: 6.2,
      colorHex: 0x2dd4bf,
      life: 0.9,
    });
  });

  bus.on('disclose:pulsed', ({ origin }) => {
    sound.playDisclosePulse();
    sceneMgr.entityBatch.spawnBurst({
      x: origin.x,
      y: session.probeY + 0.6,
      z: origin.z,
      count: 14,
      speed: 5.0,
      colorHex: 0xf472b6,
    });
  });

  bus.on('site:restored', ({ pos }) => {
    punch(0.035, 0.45, 90);
    sound.playSiteRestored();
    sceneMgr.entityBatch.spawnBurst({
      x: pos.x,
      y: 1.5,
      z: pos.z,
      count: 18,
      speed: 4.2,
      colorHex: 0x5eead4,
    });
  });

  bus.on('district:sealed', () => {
    sound.playDistrictSealed();
    punch(0.08, 0.9, 220);
    sceneMgr.entityBatch.spawnBurst({
      x: session.probePos.x,
      y: session.probeY + 0.8,
      z: session.probePos.z,
      count: 36,
      speed: 7.5,
      colorHex: 0x5eead4,
      life: 1.0,
    });
  });

  bus.on('sucrose:shattered', ({ pos }) => {
    sound.playCrystalShatter();
    punch(0.045, 0.55, 110);
    const y = session.cartridge ? sampleTerrainHeight(session.cartridge, pos.x, pos.z) : 0.5;
    sceneMgr.entityBatch.spawnShatter(pos.x, y, pos.z, 12);
  });

  bus.on('stephan:sip', () => {
    sound.playAcidSip();
  });

  bus.on('stephan:buffered', ({ pos }) => {
    sceneMgr.entityBatch.spawnBurst({
      x: pos.x,
      y: session.probeY + 0.6,
      z: pos.z,
      count: 16,
      speed: 3.8,
      colorHex: 0x38bdf8,
    });
  });

  bus.on('gum:tender', () => {
    sound.playGumTender();
  });

  bus.on('eps:deflected', ({ pos }) => {
    sound.playEpsDeflect();
    sceneMgr.entityBatch.spawnBurst({
      x: pos.x,
      y: session.probeY + 0.5,
      z: pos.z,
      count: 8,
      speed: 2.8,
      colorHex: 0xa78bfa,
      size: 0.35,
      life: 0.4,
    });
  });

  bus.on('eps:cracked', ({ pos, via }) => {
    sound.playEpsCrack();
    punch(0.06, 0.75, 160);
    const y = session.cartridge ? sampleTerrainHeight(session.cartridge, pos.x, pos.z) : 0.6;
    sceneMgr.entityBatch.spawnBurst({
      x: pos.x,
      y: y + 0.6,
      z: pos.z,
      count: via === 'rinse' ? 24 : 18,
      speed: 5.2,
      colorHex: 0x34d399,
      life: 0.75,
    });
  });

  bus.on('fluorapatite:infused', ({ pos }) => {
    sound.playFluorapatiteInfuse();
    sceneMgr.entityBatch.spawnBurst({
      x: pos.x,
      y: session.probeY + 0.65,
      z: pos.z,
      count: 20,
      speed: 4.4,
      colorHex: 0x2dd4bf,
      life: 0.8,
    });
  });

  bus.on('erosion:wash', () => {
    sound.playErosionWash();
  });

  // Brush-Along & winning dives clear Regional Treat sugar splats from the Companion teeth
  bus.on('pacer:tick', ({ elapsedSec, quadrantIdx, stage }) => {
    // Floss and rinse each switch to their own recording (the synth plays its calmer closing
    // section when no recording is available).
    sound.setPacerState(
      quadrantIdx,
      stage !== 'brushing',
      stage === 'flossBonus' ? 'floss' : stage === 'mouthwashBonus' ? 'rinse' : null
    );
    const cap = Math.max(0, 1 - elapsedSec / 40);
    for (const sp of touch.splats) sp.amount = Math.min(sp.amount, cap);
  });
  bus.on('pacer:complete', () => touch.clearAll());

  bus.on('save:updated', () => {
    if (
      (currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE' || currentMode === 'REPORT') &&
      !stageGuard.matches(saveSys, Date.now())
    ) {
      abandonStaleStageToHome();
    } else if (stageFinaleGuardToken !== null && !stageGuard.matchesToken(stageFinaleGuardToken, saveSys, Date.now())) {
      abandonStaleStageToHome();
    }
  });

  bus.on('beacon:collected', ({ pos }) => {
    if (!consumeGuardedStageBeacon(stageGuard, saveSys, Date.now())) {
      abandonStaleStageToHome();
      return;
    }
    sound.playSmoothBaskSparkle();
    sceneMgr.entityBatch.spawnBurst({
      x: pos.x,
      y: 1.4,
      z: pos.z,
      count: 16,
      speed: 4.0,
      colorHex: 0xfde047,
    });
  });

  bus.on('mission:complete', ({ mode, worldId, won, breakdown }) => {
    const token = activeStageRunToken;
    const nowMs = Date.now();
    if (!stageGuard.matchesToken(token, saveSys, nowMs)) {
      abandonStaleStageToHome();
      return;
    }
    sound.stopScrub();
    sound.playMissionEnd(won);

    const cart = getCartridgeById(worldId);
    const overdriveActive = session.overdriveActive;
    finishGuardedStageMission({
      token,
      guard: stageGuard,
      saveSys,
      mode,
      worldId,
      won,
      breakdown,
      historyNoteIds: cart.historyNoteIds,
      overdriveActive,
      nowMs,
    }, CAMPAIGN_WORLD_IDS, (outcome) => {
      if (!outcome) {
        abandonStaleStageToHome();
        return;
      }
      if (won) touch.clearAll();

      const { bonusRescueIons, prevBest, clearedBefore, unlockedHistoryNoteId } = outcome;
      const after = saveSys.getSave();
      const clearedCount = CAMPAIGN_WORLD_IDS.filter((id) => after.worlds[id]?.completed).length;
      const bonus = bonusCityIndex(worldId) >= 0;
      const nextId = mode === 'ARCADE' && won
        ? reportNextCity(worldId, after.worlds, CAMPAIGN_WORLD_IDS, BONUS_WORLD_IDS)
        : null;
      const hostLabel = ALL_CITIES.filter((h) => h.worldId === worldId)
        .map((h) => h.city)
        .join(' & ');
      lastReport = {
        mode,
        worldId,
        won,
        breakdown,
        unlockedHistoryNoteId,
        bonusRescueIons,
        worldTitle: cart.title,
        hostCityLabel: hostLabel === cart.title ? undefined : hostLabel,
        newBest: mode === 'ARCADE' && won && breakdown.totalScore > prevBest,
        nextWorldId: nextId,
        nextWorldTitle: nextId ? getCartridgeById(nextId).title : null,
        nextCityName: shortCityName(ALL_CITIES.find((h) => h.worldId === nextId)?.city ?? '') || null,
        brushLabel: readIncludeRinse() ? '🪥 2-Min Brush • Floss • Rinse' : '🪥 2-Min Brush • Floss',
        journeyClears: BONUS_WORLD_IDS.filter((id) => after.worlds[id]?.completed),
        campaignMastered: mode === 'ARCADE' && won && !bonus && clearedCount >= CAMPAIGN_WORLD_IDS.length,
        unlockedUpgradeNames: missionUpgradeIds.map((id) => getUpgradeById(id)?.name ?? id),
      };
      missionUpgradeIds.length = 0;

      // A cleaned city puts on its finale before the score; the fifth one also plays the ending.
      const worldIndex = bonus ? skylineFinaleSlot(cart.hostId) : CAMPAIGN_WORLD_IDS.indexOf(worldId);
      if (mode === 'ARCADE' && won && worldIndex >= 0) {
        const justMastered = !bonus && clearedBefore < CAMPAIGN_WORLD_IDS.length && clearedCount >= CAMPAIGN_WORLD_IDS.length;
        stageFinaleGuardToken = token;
        // Side trips present their own medal on plain enamel. The five campaign
        // finishes remain unchanged, and only the campaign can trigger the credits.
        const finishes: MolarFinish[] = bonus
          ? CAMPAIGN_WORLD_IDS.map((id, i) => i === worldIndex
            ? molarFinishForGrade(after.worlds[worldId]?.bestGrade, true)
            : after.worlds[id]?.completed ? 'clean' : 'empty')
          : molarFinishes();
        playFinale(justMastered ? 'city+ending' : 'city', worldIndex, finishes, () => {
          stageFinaleGuardToken = null;
          if (!stageGuard.matchesToken(token, saveSys, Date.now())) {
            if (currentMode !== 'HUB') switchMode('HUB');
            return;
          }
          switchMode('REPORT');
        }, bonus ? worldId : undefined);
        return;
      }
      switchMode('REPORT');
    });
  });

  // Step 5: Mode Transition Orchestrator
  function launchPlayableStage(worldId: string, mode: 'ARCADE' | 'PULP_RESCUE'): void {
    activeStageRunToken = stageGuard.begin(saveSys, Date.now());
    stageFinaleGuardToken = null;
    lastPlayedWorldId = worldId;
    missionUpgradeIds.length = 0;
    lastSynergyRank = -1;
    pendingNewlyCleaned = 0;
    sound.setWorldContext(worldId);
    // Have this city's finale song (and, near the end of the campaign, the ending's) ready in time.
    const campaignIndex = CAMPAIGN_WORLD_IDS.indexOf(worldId);
    const trackIndex = FINALE_MUSIC_WORLD_IDS.indexOf(worldId);
    if (mode === 'ARCADE' && trackIndex >= 0) {
      sound.preloadFinaleTrack(trackIndex);
      if (campaignIndex >= 0 && molarFinishes().filter((f) => f === 'empty').length <= 1) sound.preloadFinaleTrack(-1);
    }
    const cartridge = getCartridgeById(worldId);
    const launchSave = saveSys.getSave();
    session.loadCartridge(cartridge, launchSave, mode);
    if (session.hydraII) sceneMgr.entityBatch.setHydraInlays(hydraInlays(launchSave.worlds));
    sceneMgr.mountCartridgeMesh(cartridge, session);
    // A failed warm-up already opened Reload. Switching modes would start a fresh,
    // unpaused mission behind it, even when the previous HUD was paused.
    if (sceneMgr.graphicsState !== 'ready') return;
    // The same for the pictures of its 3D ending (asking for a city lets the last one's go, so after the mount).
    if (mode === 'ARCADE') void preloadCityEnding(campaignIndex, molarFinishes(), sceneMgr.getActiveQualityTier());

    sound.playOrbitalDive();
    switchMode(mode);
    sceneMgr.beginDiveTransition(cartridge.probeSpawn.x, cartridge.probeSpawn.z, cartridge.worldWidth, cartridge.worldDepth, () => {
      // Dive complete — input automatically ungated!
    });
  }

  /** Home's 2-Minute Brush, and the score screen's: the first one on a device opens its card. */
  function launchBrushAlong(): void {
    sound.playUiTap();
    const begin = () => {
      // The rinse's tilt gauge needs Safari's permission, asked from this tap (M21).
      if (readIncludeRinse() && !sceneMgr.isReducedMotion()) requestMotionPermissionIfNeeded();
      switchMode('BRUSH_ALONG');
    };
    if (readHasSeenBrushIntro()) {
      begin();
      return;
    }
    // First brush on this device: say plainly that it times real brushing. Start is a tap
    // too, so the permission above is still asked from a tap.
    showBrushIntroCard({
      includeRinse: readIncludeRinse(),
      onStart: () => {
        markHasSeenBrushIntro();
        sound.playUiTap();
        begin();
      },
      onBack: () => sound.playUiTap(),
    });
  }

  /** `brushOptions`: how the brush screen opens (`BrushAlongOptions`; a floss on its own only from Home's brush card). */
  function switchMode(next: AppMode, brushOptions: BrushAlongOptions = {}): void {
    if (next === 'HUB') {
      stageGuard.clear();
      activeStageRunToken = 0;
      stageFinaleGuardToken = null;
    }
    const prev = currentMode;
    currentMode = next;
    diary.screen(prev, next, lastPlayedWorldId);
    if (finaleOverlay) {
      finaleOverlay.dispose();
      finaleOverlay = null;
      finaleActive = false;
      sceneHidden = false;
      clock.setShowAwake(false);
      sound.setFinaleDucked(false);
    }

    dismissControlsScreen();
    activeOverlay?.dispose();
    activeOverlay = null;
    activeTelemetryHud = null;
    activeBrushAlong = null;
    activeCosmicIntro = null;
    activeMissionReport = null;
    activeHub = null;
    // Clear input before the new screen's first fixed step, which can precede the next poll.
    input.resetGamepadForScreenChange();
    input.releaseAllInput();
    touch.endTouch();
    uiRoot!.innerHTML = '';

    sound.stopScrub();
    sound.setPaused(false);
    sound.setAmbientMode(next);
    sceneMgr.setMode(next);
    bus.emit('mode:changed', { from: prev, to: next });

    if (next === 'COSMIC_INTRO') {
      sceneMgr.earthBackdrop.setMohsSelected(2);
      const intro = new CosmicIntroOverlay({
        onBeatChanged: (beatIdx) => {
          sceneMgr.setCosmicBeat(beatIdx);
          sound.setCosmicBeat(beatIdx);
          if (beatIdx > 0 || sound.getAudioState() === 'running') {
            sound.playCosmicBeatChime(beatIdx);
          }
        },
        onMohsSelected: (mohsIdx) => {
          sound.playMohsSpecimenTone(mohsIdx);
          sceneMgr.earthBackdrop.setMohsSelected(mohsIdx);
        },
        onFinishOrSkip: () => {
          const s = saveSys.getSave();
          s.hasSeenCosmicIntro = true;
          saveSys.save(s);
          sound.playSmoothBaskSparkle();
          switchMode('HUB');
        },
        isMuted: () => sound.isMuted(),
        onToggleMute: () => sound.toggleMute(),
        bus,
        // Only a brand-new save is offered this: a returning player already has their progress here.
        restoreSyncCode: saveSys.getSave().hasSeenCosmicIntro
          ? undefined
          : (code) => {
              try {
                // The link only shows on a brand-new save, so the code's tooth and settings come too.
                saveSys.importSyncCode(code, Date.now(), true);
              } catch (err) {
                return err instanceof Error && err.message ? err.message : 'That Sync Code could not be read.';
              }
              const s = saveSys.getSave();
              s.hasSeenCosmicIntro = true;
              saveSys.save(s);
              sound.playSmoothBaskSparkle();
              switchMode('HUB');
              activeHub?.setStatusBanner('Code imported! Your save is updated.');
              return null;
            },
      });
      activeCosmicIntro = intro;
      activeOverlay = intro;
    } else if (next === 'HUB') {
      // a finished Starlight Sparkle can be replayed from here: have the ending's recording on the way
      if (molarFinishes().every((f) => f !== 'empty')) sound.preloadFinaleTrack(-1);
      sound.setHubFocus('companion');
      sound.setPulpReadiness(saveSys.getSave().companion.pulpIntegrity);
      activeHub = new CompanionHubOverlay(bus, saveSys, {
        onTabChanged: (tab, cityId) => {
          sceneMgr.setHubFocus(tab);
          sound.setHubFocus(tab);
          sceneMgr.setMode('HUB');
          if (tab === 'globe') {
            sceneMgr.earthBackdrop.focusOnCity(cityId);
          }
        },
        onLaunchArcadeWorld: (wId) => launchPlayableStage(wId, 'ARCADE'),
        onLaunchPulpRescue: () => launchPlayableStage('pulp_rescue', 'PULP_RESCUE'),
        onLaunchBrushAlong: launchBrushAlong,
        // "Start Flossing" on a good try's card (its only way in: you brush first): a floss on its
        // own, which pays nothing. No brush intro: a brush has just been done.
        onStartFlossOnly: () => {
          sound.playUiTap();
          if (readIncludeRinse() && !sceneMgr.isReducedMotion()) requestMotionPermissionIfNeeded();
          switchMode('BRUSH_ALONG', { flossOnly: true });
        },
        onReplayCosmicIntro: () => {
          switchMode('COSMIC_INTRO');
        },
        onPlaySparkleSfx: () => sound.playSmoothBaskSparkle(),
        onPlayToothChime: (step) => sound.playGlassHarpNote(step),
        onHighlightCrown: (idx) => sceneMgr.highlightCompanionTooth(idx, 4.5),
        onResetCompanionView: () => sceneMgr.resetCompanionOrbit(),
        isCompanionViewOffCenter: () => sceneMgr.isCompanionOrbitOffCenter(),
        onPlayTreatSfx: () => sound.playTreatSnack(),
        onTreatSplat: () => splatRegionalTreatOnTeeth(),
        getSplatCount: () => touch.activeSplatCount,
        onPlayUiTap: () => sound.playUiTap(),
        isMuted: () => sound.isMuted(),
        onToggleMute: () => sound.toggleMute(),
        getMusicVolume: () => sound.getMusicVolume(),
        setMusicVolume: (v) => sound.setMusicVolume(v),
        getSfxVolume: () => sound.getSfxVolume(),
        setSfxVolume: (v) => sound.setSfxVolume(v),
        isReducedMotion: () => sceneMgr.isReducedMotion(),
        onToggleReducedMotion: () => sceneMgr.setReducedMotion(!sceneMgr.isReducedMotion()),
        isVibrationOn: () => readVibrationEnabled(),
        onToggleVibration: () => {
          const on = !readVibrationEnabled();
          writeVibrationEnabled(on);
          // switched on: one short pulse, so the player feels what they turned on
          if (on) input.rumble(BRUSH_HAPTICS.quadrant.strength01, BRUSH_HAPTICS.quadrant.durationMs);
        },
        getTextSize: () => readTextSize(),
        setTextSize: (size) => writeTextSize(size),
        isDuoFoldSeen: () => readDuoFoldSeen() || foldMonitor.getSplit() !== null,
        isLeftHanded: () => foldMonitor.isLeftHanded(),
        onToggleLeftHanded: () => foldMonitor.setLeftHanded(!foldMonitor.isLeftHanded()),
        isScrubWhileMoving: () => input.isScrubWhileMoving(),
        onToggleScrubWhileMoving: () => input.setScrubWhileMoving(!input.isScrubWhileMoving()),
        isScrubWithLeftShift: () => input.isScrubWithLeftShift(),
        onSetScrubWithLeftShift: (on) => input.setScrubWithLeftShift(on),
        getLanguage: () => voiceCoach.getLanguage(),
        setLanguage: (language) => voiceCoach.setLanguage(language),
        tutorialGate,
        getGuideEnv: guideEnv,
        onPlayTutorialDemo: (pageId) => playTutorialDemoSound(pageId),
        onWatchEnding: () => replayEnding(),
        // Erase Save: the sugar splats on the 3D teeth belong to the old player too.
        onSaveErased: () => touch.clearAll(),
        // with the watch journal, Erase Save gives the journal its boundary first (§3.4, state table §7)
        eraseSave: watchJournal ? () => watchSettlement.erase().then(({ journal, save }) => journal && save) : undefined,
      });
      activeOverlay = activeHub;
    } else if (next === 'ARCADE' || next === 'PULP_RESCUE') {
      const hud = new TelemetryHudOverlay(
        next,
        bus,
        session,
        input,
        sceneMgr,
        saveSys,
        () => switchMode('HUB'),
        {
          isMuted: () => sound.isMuted(),
          toggleMute: () => sound.toggleMute(),
          getMusicVolume: () => sound.getMusicVolume(),
          setMusicVolume: (v) => sound.setMusicVolume(v),
          getSfxVolume: () => sound.getSfxVolume(),
          setSfxVolume: (v) => sound.setSfxVolume(v),
          setPaused: (p) => sound.setPaused(p),
          isReducedMotion: () => sceneMgr.isReducedMotion(),
          toggleReducedMotion: () => sceneMgr.setReducedMotion(!sceneMgr.isReducedMotion()),
          restartDive: () => launchPlayableStage(lastPlayedWorldId, next),
        }
      );
      activeTelemetryHud = hud;
      activeOverlay = hud;
    } else if (next === 'BRUSH_ALONG') {
      const brush = new BrushAlongOverlay(bus, clock, saveSys, voiceCoach, {
        onActiveQuadrantChanged: (q) => {
          activePacerQuadrant = q;
        },
        onPlayCue: (kind) => sound.playPacerCue(kind),
        // a pulse on the phone (and the controller) for each quadrant and stage, unless Vibration is off
        onHapticCue: (cue) => input.rumble(BRUSH_HAPTICS[cue].strength01, BRUSH_HAPTICS[cue].durationMs),
        onPlayPip: (secondsLeft, isUpper) => sound.playPacerAnticipationPip(secondsLeft, isUpper),
        onPlaySwish: (pan, intensity) => sound.playMouthwashSwish(pan, intensity),
        onExitToHub: (hubNote, invitesFloss, brushEndedAtMs) => {
          switchMode('HUB');
          // A brush saved on the way out (Exit from a card between stages) says what it earned, on
          // Home's brush card (bigger and longer than the status pill); a good try left before floss
          // came up also offers "Start Flossing" there.
          if (hubNote) activeHub?.showBrushResult(hubNote, invitesFloss === true, brushEndedAtMs);
        },
        isMuted: () => sound.isMuted(),
        onToggleMute: () => sound.toggleMute(),
        onPauseChanged: (p) => sound.setPaused(p),
      }, brushOptions);
      activeBrushAlong = brush;
      activeOverlay = brush;
    } else if (next === 'REPORT' && lastReport) {
      const repMode = lastReport.mode;
      const reportToken = activeStageRunToken;
      const report = new MissionReportOverlay(lastReport, {
        onReturnToHub: () => switchMode('HUB'),
        onReplay: () => {
          if (!stageGuard.matchesToken(reportToken, saveSys, Date.now())) {
            abandonStaleStageToHome();
            return;
          }
          launchPlayableStage(lastPlayedWorldId, repMode);
        },
        onNextDive: (id) => {
          if (!stageGuard.matchesToken(reportToken, saveSys, Date.now())) {
            abandonStaleStageToHome();
            return;
          }
          launchPlayableStage(id, 'ARCADE');
        },
        onBrush: () => {
          switchMode('HUB'); // the brush's first card belongs over Home
          launchBrushAlong();
        },
        isMuted: () => sound.isMuted(),
        onToggleMute: () => sound.toggleMute(),
        isReducedMotion: () => sceneMgr.isReducedMotion(),
        bus,
      });
      activeMissionReport = report;
      activeOverlay = report;
    }

    activeOverlay?.mount(uiRoot!);
    // A stage must not start running on a page that is still zoomed in (see onZoomedIn above).
    if ((next === 'ARCADE' || next === 'PULP_RESCUE') && zoomGuard.isZoomed()) activeTelemetryHud?.setPaused(true);

    // Restore keyboard focus cleanly to the logical Hub trigger when returning from a mode/sheet.
    if (next === 'HUB' && prev !== 'HUB') {
      const fromRescue = prev === 'PULP_RESCUE' || (prev === 'REPORT' && lastReport?.mode === 'PULP_RESCUE');
      const ids =
        prev === 'BRUSH_ALONG'
          ? ['#btn-start-brush-along', '#btn-launch-arcade']
          : fromRescue
            ? ['#btn-launch-rescue', '#btn-launch-arcade', '#btn-start-brush-along']
            : ['#btn-launch-arcade', '#btn-start-brush-along'];
      requestAnimationFrame(() => {
        for (const sel of ids) {
          const el = uiRoot?.querySelector<HTMLElement>(sel);
          if (el) {
            el.focus({ preventScroll: true });
            break;
          }
        }
      });
    }
  }

  // Step 6: Bind Fixed-Step Simulation & Render Loop
  clock.setCallbacks(
    (fixedDt) => {
      if (
        (currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE') &&
        !finaleActive &&
        !activeTelemetryHud?.isPaused()
      ) {
        const cmd = input.sampleSessionCommand(
          sceneMgr.camera,
          session.probePos,
          session.probeY,
          sceneMgr.isTransitioning(),
          fixedDt,
          {
            zipActive: session.probeZip !== null,
            surgeAutoReady: session.surgeAutoFireReady,
            canvasAimOnly: session.hydraII && session.cartridge.hostId === 'prism_vault',
          }
        );
        session.step(fixedDt, cmd);
        // Sealing the last zone (or running out of time) ends the stage inside step(): the finale or
        // the score is already up by now, so the brush must not start again.
        const stageLive = scrubMayPlay({
          mode: currentMode,
          finale: finaleActive,
          paused: activeTelemetryHud?.isPaused() ?? false,
          hidden: false,
          stageLive: session.isRunning(),
        });
        sound.updateScrub({
          active: stageLive && cmd.scrubHeld && !sceneMgr.isTransitioning(),
          probeSpeed: session.probeSpeed,
          newlyCleaned: pendingNewlyCleaned,
          cleanRatio: session.grid.getWorldCleanRatio(),
          brush: session.hasBassUpgrade ? 'bass' : session.hasHydroSonicUpgrade ? 'hydro-sonic' : undefined,
        });
        pendingNewlyCleaned = 0;

        const rank = synergyRankIndex(session.scoring.getSynergyMultiplier());
        if (rank > lastSynergyRank && rank >= 0) sound.playSynergyRankUp(rank);
        lastSynergyRank = rank;
        sound.setUrgency(currentMode === 'PULP_RESCUE' && session.getRemainingRescueSec() <= 20);
        sound.setAcidTension(
          currentMode === 'ARCADE' &&
            session.hasStephanClock() &&
            session.chemistry.getStephanTimerSec() > 0
        );
      }
    },
    (frameDt, nowSec, simAlpha, rawFrameDt) => {
      lastNowSec = nowSec;
      input.pollGamepad();
      touch.step(frameDt);
      activeTelemetryHud?.tickHud(frameDt, finaleActive);
      // A finished or paused stage shows no brushing (no foam), even if the button is still held.
      const scrubbingActive =
        (currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE') &&
        !finaleActive &&
        session.isRunning() &&
        !activeTelemetryHud?.isPaused() &&
        !sceneMgr.isTransitioning() &&
        input.isScrubInputActive();

      if (sceneHidden) return;
      session.beginRenderInterpolation(simAlpha);
      // A finger turning the brush view holds it; let go, the view eases back (as in the app).
      sceneMgr.setBrushOrbitHeld(input.isOrbitDragging());
      // The rinse's tilt (phones held in a hand) swings the camera too, as in the app.
      const rinseTilt = activeBrushAlong?.getGyroSnapshot();
      duoHost.step(frameDt, {
        mode: currentMode,
        finaleActive,
        reducedMotion: sceneMgr.isReducedMotion(),
        session,
        clock,
        awaitingBrushStage: activeBrushAlong?.getAwaitingStage() ?? null,
      });
      const pacerPhase = currentMode === 'BRUSH_ALONG' && clock.isPacerActive()
        ? evaluateBrushPhase(clock.getPacerElapsedSec(), clock.getPacerStage(), clock.getPacerMouthwashDurationSec())
        : null;
      if (pacerPhase?.stage === 'flossBonus') activeBrushAlong?.syncFlossStep(pacerPhase);
      sceneMgr.renderFrame({
        frameDt,
        rawFrameDt,
        stageDeckTop: activeTelemetryHud?.stageDeckTop,
        stageKeysTop: activeTelemetryHud?.stageKeysTop,
        stageHudBottom: activeTelemetryHud?.stageHudBottom,
        nowSec,
        session,
        companion: saveSys.getSave().companion,
        scrubbingActive,
        activePacerQuadrant,
        rinseCelebration: activeBrushAlong?.getRinseCelebration() ?? 0,
        pacer:
          pacerPhase
            ? {
                ...pacerPhase,
                // Between stages the brush or floss pick rests, as when paused, and the camera
                // stands still.
                paused: clock.isPacerPaused() || clock.isPacerWaiting(),
                reducedMotion: sceneMgr.isReducedMotion(),
                flossToolStyle: activeBrushAlong?.getFlossToolStyle(),
                rinseSlosh: rinseTilt?.sloshPosition ?? 0,
                rinseHandheld01: rinseTilt?.handheldBlend01 ?? 0,
              }
            : null,
      });
      session.endRenderInterpolation();
    }
  );

  // Step 7: Mount Initial Mode & Expose Clean DevTools Diagnostics Hook
  // A brush the last visit never finished (the tab closed, or the Android app ended by the system,
  // mid-brush or on a Start card) is paid now, quietly, as Home comes up (native
  // `finishPendingBrush`). Unless another tab is still brushing it: then its note is left alone.
  // When the browser has to be asked for the brush lock first, the answer comes a moment later and
  // Home redraws itself with the brush paid ('save:updated').
  // The watch settlement runs that recovery in its place in the start order (docs/wearos-plan.md
  // §3.4): erase reconciliation and the kept copies first, then the note, then watch brushes the
  // journal holds. Builds without the watch journal (the web, iOS) do the first two and the note.
  // With it, the records listener goes in before the first snapshot (§3.4 item 3).
  void startWatchLink({
    settlement: watchSettlement,
    onRecords: watchJournal ? onNativeWatchRecords : null,
    onLifecycle: onNativeLifecycleChanged,
    settings: watchSettings,
  });
  if (watchSettings) bus.on('mode:changed', () => void watchSettings.check());
  switchMode(currentMode);
  foldMonitor.setContext(currentMode, finaleActive, sceneMgr.isReducedMotion());
  foldMonitor.recompute();
  clock.start();

  // Flush save state on iOS/mobile backgrounding or page hide. Only changes this tab holds are
  // written, after merging what other tabs stored, so an old tab never undoes an erase (H01).
  // A brush in progress is noted on the device first: the page may never come back to finish it.
  const flushSaveOnLifecycleExit = () => {
    activeBrushAlong?.checkpointNow();
    saveSys.flushIfChanged(Date.now());
  };
  window.addEventListener('pagehide', flushSaveOnLifecycleExit);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushSaveOnLifecycleExit();
    } else {
      saveSys.refreshFromStorage(Date.now());
      if (
        (currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE' || currentMode === 'REPORT') &&
        !stageGuard.matches(saveSys, Date.now())
      ) {
        abandonStaleStageToHome();
      } else if (stageFinaleGuardToken !== null && !stageGuard.matchesToken(stageFinaleGuardToken, saveSys, Date.now())) {
        abandonStaleStageToHome();
      }
    }
  });

  // Native Android shell hooks: suspend audio on backgrounding and support Android 16 predictive back.
  if (isNativeApp()) {
    let backListenerReady = false;
    const shouldInterceptBack = (): boolean => {
      if (isGraphicsFailureCardOpen()) return false;
      if (isControlsScreenOpen()) return true;
      if (isParentGateOpen() || isBrushIntroCardOpen() || isPrivacyNoticeOpen() || finaleActive) {
        return true;
      }
      if (currentMode !== 'HUB') return true;
      return Boolean(activeHub?.hasBackTarget());
    };
    const syncBackIntercept = (): void => {
      if (!backListenerReady) {
        setNativeBackIntercept(false);
        return;
      }
      setNativeBackIntercept(shouldInterceptBack());
    };
    const handleNativeBack = (): void => {
      if (closeControlsScreen()) {
        syncBackIntercept();
        return;
      }
      if (closeParentGate() || closeBrushIntroCard() || closePrivacyNotice()) {
        syncBackIntercept();
        return;
      }
      if (finaleOverlay?.handleBackPress()) {
        syncBackIntercept();
        return;
      }
      if (currentMode === 'BRUSH_ALONG' && activeBrushAlong?.handleBackPress()) {
        syncBackIntercept();
        return;
      }
      if ((currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE') && activeTelemetryHud) {
        // The graphics-failure card is final: the stage behind it stays paused.
        if (!isGraphicsFailureCardOpen()) activeTelemetryHud.setPaused(!activeTelemetryHud.isPaused());
        syncBackIntercept();
        return;
      }
      if (currentMode === 'REPORT' && activeMissionReport?.handleBackPress()) {
        syncBackIntercept();
        return;
      }
      if (currentMode === 'COSMIC_INTRO' && activeCosmicIntro?.handleBackPress()) {
        syncBackIntercept();
        return;
      }
      if (currentMode === 'HUB' && activeHub?.handleBackPress()) {
        syncBackIntercept();
        return;
      }
      // Home with nothing open: let the OS minimize the app.
      setNativeBackIntercept(false);
      moveNativeAppToBack();
    };

    const disposeBack = onNativeBackPressed(handleNativeBack, (ready) => {
      backListenerReady = ready;
      if (ready) syncBackIntercept();
      else setNativeBackIntercept(false);
    });
    window.addEventListener('pagehide', (e) => {
      if (e.persisted) return;
      backListenerReady = false;
      setNativeBackIntercept(false);
      disposeBack();
    });
    onNativeGamepadWindowFocusChanged((focused) => input.setNativeGamepadWindowFocused(focused));
    onNativeLifecycleChanged((active) => {
      input.setNativeAppActive(active);
      if (!active) {
        activeTelemetryHud?.releaseHeldControls();
        flushSaveOnLifecycleExit();
        voiceCoach.stop();
        sound.setAppBackgrounded(true);
        finaleOverlay?.setAppAway(true);
        // A stage pauses too (a call or an overlay can take the screen without hiding the page,
        // and the 90 s Pulp Rescue clock must not run on behind it).
        if ((currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE') && activeTelemetryHud && !activeTelemetryHud.isPaused()) {
          activeTelemetryHud.setPaused(true);
          syncBackIntercept();
        }
      } else {
        saveSys.refreshFromStorage(Date.now());
        sound.setAppBackgrounded(false);
        finaleOverlay?.setAppAway(false);
        sound.startOnNativeLaunch();
        syncBackIntercept();
      }
    });
    sound.startOnNativeLaunch();
    bus.on('mode:changed', () => syncBackIntercept());
    if (typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(() => syncBackIntercept());
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    syncBackIntercept();
  }

  // The global keys (DESIGN §2.11): Mute (M) and Full screen (F) by physical key, from the table in
  // force, on every screen and with a modal open, before any mode or modal gate; never while typing.
  window.addEventListener('keydown', (e) => {
    const action = globalKeyAction(e, e.target, input.getControlTable());
    if (!action) return;
    e.preventDefault();
    if (action === 'mute') {
      sound.toggleMute();
    } else if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  });

  // The debugging hook exists only in the development server and test builds (`npm run build:test`),
  // never in the published page or the Play Store app (agy review BUG-21). The guide-shot scripts and
  // the stardust switch in AGENTS.md use it there.
  if (import.meta.env.DEV || diary.TEST_BUILD) window.__MOUTHLIFE_DEBUG__ = {
    getMode: () => currentMode,
    clock,
    getDrawCalls: () => sceneMgr.getLastDrawCalls(),
    getQualityTier: () => sceneMgr.getActiveQualityTier(),
    getAudioState: () => sound.getAudioState(),
    getAudioDebug: () => sound.getDebugInfo(),
    sound,
    getSave: () => saveSys.getSave(),
    session,
    sceneMgr,
    saveSys,
    input,
    touch,
    getHud: () => activeTelemetryHud,
    switchMode,
    launchStage: (worldId, mode = worldId === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE') =>
      launchPlayableStage(worldId, mode),
    stardust: stardustDebug,
    playFinale: (kind, worldIndex = 0, finishes) => {
      const back = currentMode;
      playFinale(kind, worldIndex, finishes ?? molarFinishes(), () => {
        if (kind !== 'ending') switchMode(back === 'ARCADE' || back === 'PULP_RESCUE' ? 'HUB' : back);
      });
    },
    finaleAt: (t, run) => finaleOverlay?.seekForTesting(t, run),
  };
}

// A test build's diary opens this launch's part first (`npm run build:test`; nothing in any other
// build): it notes screens, brush stages, page events and script errors from here on.
diary.startTestDiary();
// Outside links (charity pages, donations) wait for a grown-up.
installParentGate();
bootstrapMouthLife();

// Offline-capable PWA shell for mobile Home Screen & dead-zone bathroom play (production web only;
// the Capacitor Android app bundles its files locally and never registers a service worker).
if (
  import.meta.env.PROD &&
  !isNativeApp() &&
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.location.protocol.startsWith('http')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal in private/restricted webviews
    });
    // Tell the worker which script and style files this visit loaded, so the game works offline
    // after the very first visit (their hashed names are not known to the worker ahead of time).
    // Sent again whenever a new worker takes over: until it hears from the page it cannot store
    // the page itself (it waits for the page's bundles), so an update that arrives mid-visit would
    // otherwise leave it with no page to start offline from.
    const reportBundles = (): void => {
      void navigator.serviceWorker.ready.then((reg) => {
        const urls = performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((name) => name.startsWith(window.location.origin) && name.includes('/assets/'));
        if (urls.length > 0) reg.active?.postMessage({ type: 'precache', urls });
      }).catch(() => {});
    };
    navigator.serviceWorker.addEventListener('controllerchange', reportBundles);
    navigator.serviceWorker.ready
      .then(() => {
        reportBundles();
        // Fetch what a first visit never asks for (guide pictures, other languages) once the worker
        // controls the page, so they are cached for play without a connection.
        const warm = (): void => {
          const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 2000));
          idle(() => {
            warmAllLanguagePacks();
            for (const url of allTutorialImageUrls()) void fetch(url).catch(() => undefined);
            const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
            const slowLink = conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g';
            if (navigator.onLine && !conn?.saveData && !slowLink && navigator.serviceWorker.controller) {
              const propUrls = PACER_PROP_ASSET_URLS.map((u) => new URL(u, window.location.href).href);
              navigator.serviceWorker.controller.postMessage({ type: 'warm-models', urls: propUrls });
            }
          });
        };
        if (navigator.serviceWorker.controller) warm();
        else navigator.serviceWorker.addEventListener('controllerchange', warm, { once: true });
      })
      .catch(() => {});
  });
}
