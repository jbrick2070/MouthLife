// MouthLife for Meta Quest. Q0: a WebGL2 renderer with WebXR enabled, a desktop preview when no
// headset session runs, and Enter VR / Passthrough buttons shown only where the browser supports
// them. Q1: a city on the table at identity, the rig that scales the player to fit it, the made world
// hanging from that rig, and a city picker in the preview. Q2: driving HYDRA-1 (the fixed-step loop,
// controllers in a session and the keyboard in the preview), the world panel, the Quest save and what
// a finished run does to it. Q3a: HYDRA-1's cab (docs/quest-cockpit.md): the seat on the street, the
// cab-relative drive and snap turns, the dash, the blink across zips, the floss reticle, and Y to the
// table and back on the same live run. Nothing here talks to a network.

import * as THREE from 'three';
import { BRUSH_BASE_ARC_RAD, BRUSH_BASS_ARC_RAD, BRUSH_HYDROSONIC_RADIUS_MULT, BRUSH_OVERDRIVE_RADIUS_MULT, CELL_SIZE, DISCLOSE_DURATION_SEC, DISTRICT_SEAL_CLEAN_RATIO, FLOSS_ZIP_ASSIST_ENTRY_DIST, PROBE_KNOCKBACK_SEC, PROBE_MOVE_SPEED, SURGE_MAX } from '../config/gameConfig';
import { COACH_LANGUAGES, COACH_LANGUAGE_INFO, isCoachLanguage } from '../config/brushCoach';
import { EventBus } from '../engine/EventBus';
import { HYDRA_COLORS } from '../engine/render/EntityBatchRenderer';
import { findNearestZipMouth, sampleTerrainHeight } from '../engine/physics/CollisionSystem';
import { getVrLanguage, onVrLanguageChange, setVrLanguage, vrT } from './i18n/vrText';
import { applyPageText } from './pageText';
import {
  canvasTextMeasure,
  UI_CARD,
  verifyUiSlotsAtMaxScale,
  type UiSlotFitCheckInput,
  type UiSlotFitCheckResult,
} from './panel/uiKit';
import { cityChoice, cityChoices } from './cities';
import { CellFlag, type AppEventMap, type AppMode } from '../engine/types';
import type { SessionInputCommand, WorldSession } from '../engine/sim/WorldSession';
import { CabMotion, createCabFrameScratch, type CabArrival, type CabStep } from './cockpit/cabMotion';
import { CabShell, DASH_SHELF, type GlassMode } from './cockpit/CabShell';
import { BEACON_SLOTS, HALO_KERB_MAX_DEG, KERB_HALO_SLOTS, LAMPS, starOutline, type BeaconHalo } from './cockpit/cabLamps';
import { bezelRims, binnacleStruts, GAUGE_CARD, GOAL_CARD, partTriangles, STRUT_RADIUS, SWEEP_FAN_REACH } from './cockpit/cabParts';
import { flatMatcapPixels, LAMBERT_GLOW, matcapTexture, patchMatcap, type MatcapKind } from './cockpit/cabMaterials';
import { cabReliefSettled, cabReliefTexture, loadCabRelief, publishCabRelief } from './cockpit/cabRelief';
import { comfortVignetteTarget, ease, flightVignetteTarget, LEAN_FADE_START_M, leanFade, VIGNETTE_TIME_CONSTANT_SEC } from './cockpit/comfort';
import {
  AIM_REACH_M,
  aimWalls,
  createFlossStepScratch,
  createReticleScratch,
  flossOffered,
  flossStepCommand,
  reticleFor,
  type AimRay,
  type AimWall,
  type FlossStepState,
  type Reticle,
  type ReticleInput,
} from './cockpit/reticle';
import { FlossStrand } from './cockpit/flossStrand';
import { SealFlight } from './cockpit/sealFlight';
import { TightSpaceDetector } from './cockpit/tightSpace';
import { CabAssists, type AssistStep } from './cockpit/cabAssists';
import { solidCabWalls } from './cockpit/cabWalls';
import { ZIP_GLIDE_MAX_DIST } from './cockpit/unwedge';
import { CityWayfinder, createRouteResultScratch } from './nav/wayfinding';
import { zoneIndexAt } from '../ui/hudHelpers';
import { startView, ViewSwitch } from './cockpit/viewSwitch';
import {
  hasStoredQualityPref,
  loadComfortPrefs,
  loadFinaleViewMode,
  sanitizeSeatHeightM,
  saveComfortPrefs,
  saveFinaleViewMode,
  seatHeightPrefLabel,
  SMOOTH_TURN_DEG_PER_SEC,
  snapDegreesFor,
  type FinaleViewMode,
  type FullSpeedPref,
  type GlassPref,
  type HandPref,
  type LanguagePref,
  type QualityPref,
  type ReachPref,
  type QuestComfortPrefs,
  type SpeedPref,
  type TextSizePref,
  type TurnMode,
  type VignettePref,
} from './comfortPrefs';
import { QuestHaptics } from './haptics';
import {
  headForwardInCartridge,
  headRightInCartridge,
  headUpInCartridge,
  worldForwardOf,
  worldRightOf,
  worldUpOf,
} from './input/aim';
import { KeyboardControls } from './input/keyboard';
import { CAB_SPEED_MPS, driveMagnitude, type SpeedTier } from './input/mapping';
import { buttonDown, XR_BUTTON, type HeldControl, type InputSample, type KeyLevels, type View } from './input/QuestInput';
import {
  createFlossPullResult,
  createGestureHand,
  createGestureHead,
  HandGestures,
  writeGestureHand,
  writeGestureHead,
} from './input/gestures';
import { firstRunPauseLine, FirstRunPauseHint, isFirstRunSave } from './cockpit/cabPauseButton';
import {
  cabTipToDashButtonLocal,
  DASH_BUTTON_ORDER,
  DASH_BUTTONS,
  dashButtonInvFaceMatrix,
  type DashButtonId,
} from './cockpit/cabDashButtons';
import { loadVrCabModels, retryVrCabModels, vrCabModelsNow, vrCabModelsSettled } from './cockpit/vrCabModels';
import { cabBodyModelNow, cabBodyModelSettled, loadCabBodyModel, retryCabBodyModel } from './cockpit/cabBodyModel';
import { bendFingers } from './cockpit/gloveFingers';
import { vrEntityModelsNow, vrEntityModelsTextures } from './stage/germLook';
import { loadVrSpring, retryVrSpring, vrSpringSettled } from './stage/springLook';
import {
  buildGhostGlove,
  coachEventFor,
  formatCoachLine,
  ghostFingers,
  loadCoachDone,
  translateCoachLine,
  VrCoach,
  vrCoachApplies,
  type CoachInputKind,
} from './coach';
import { controlNames, formatFirstRunPauseLine, nextInputKind, type ControlInputKind, type ControlNames } from './input/controlLabels';
import {
  combineTwoHandPoke,
  createCardPokePressResult,
  createFingerOwnership,
  createPokeResult,
  createPokeState,
  createSharedButtonPoke,
  pokeStep,
  resetCardPokePressResult,
  resetFingerOwnership,
  resetPokeState,
  resolveTwoHandCardPoke,
  stepOwnedPoke,
  type PokeBounds,
} from './input/poke';
import { PointerRayController, pulseHoverPad, type PointerRayStepInput, type PointerRayTargetHit } from './input/pointerRay';
import { aimOnBoardFromRay, classifyInputSource, InputRouter, selectCardRay, VirtualPad, writeWorldOrigin, type PinchKind, type RoutedInput, type UiRay } from './input/router';
import { refDirToCab, refPointToCab } from './input/grabStick';
import { buildMadeWorld, TABLE } from './madeWorld';
import { DashPanel } from './panel/DashPanel';
import { CaptionQueue, CaptionStrip } from './panel/captions';
import {
  createWristFacingState,
  innerWristAngleDeg,
  resetWristFacingState,
  WRIST_BUTTON_ORDER,
  WRIST_BUTTON_SPECS,
  wristFacing,
  WristPanel,
  type WristButtonVisual,
  type WristPanelModel,
  type WristZoneSegment,
} from './panel/WristPanel';
import { glyphMetrics, type GlyphMetrics } from './panel/dashGlyphs';
import { OVERLAY_CARD, OverlayCard, setOverlayTimerLine, stepCabCardReach } from './panel/OverlayCard';
import { OverlayController, type OverlayCityInfo, type OverlayStepInput } from './panel/overlayController';
import { gaugeModel, panelModel, type GaugeModel, type PanelAccent } from './panel/panelModel';
import {
  buildVictoryViewModel,
  CityTransition,
  SETTINGS_TABS,
  type VictoryViewModel,
} from './panel/victoryModel';
import { cityThemeForWorld, QUEST_FLIGHT_HOST_IDS } from './finale/cityThemes';
import { FinaleSession, jumpFinaleFlightTimeForTest, startFinaleFlightForTest, type FinaleStepContext } from './finale/finaleSession';
import { PlaceSession } from './places/PlaceSession';
import { homePropPictures, HomeWorld, loadHomePropsOnce } from './places/HomeWorld';
import { HomeInput } from './places/homeInput';
import { homeEarth, homeEarthSettled, homeEarthTextures, loadHomeEarth } from './places/earthGlobe';
import { gemMatcap, gemVeils } from './places/gemPaint';
import { placeSkyPicture, placeSkyStandIns, readyPlaceSky, type SkyPlace } from './places/placeSky';
import { CitySkyVeil, HomeSky, skyOnOpening } from './places/skyVeil';
import { flowAudioWarmth, flowBubbleCount, FlowChain } from './flow';
import { acidRushCartridge, canPlayAcidRush, recordRushBest } from './modes/acidRush';
import { MOMENT_DURATION_SEC } from './stage/bursts';
import { HOME_MIN_PIN_SPACING_M, minPinDistanceM, reachDistanceM, sparkleLit } from './places/homeLayout';
import { startOverrideFromSearch } from './places/startPlace';
import { PrologueWorld, type PrologueHandPose } from './places/PrologueWorld';
import { createPrologueHand, fillPrologueHand } from './places/prologueModel';
import { recordShelfTime } from './places/shelf';
import { TableHandBar, type TableHandButtonId } from './panel/TableHandBar';
import { RIDE_COMFORT } from './finale/ridePath';
import { keepForOffline, OFFLINE_TEXT, type OfflineState } from './offline';
import { countAlloc, startAllocProbe, stopAllocProbe, type AllocProbeResult } from './allocCount';
import { FrameErrorGate, type LoopFrame } from './loop';
import { PlayClock } from './playClock';
import { PANEL, panelPlacement, WorldPanel, type PanelBox } from './panel/WorldPanel';
import {
  applyCabPose,
  applyRigPose,
  CAB_METRES_PER_UNIT,
  cabEyeY,
  cabLeanFromRaw,
  cabRigPose,
  cabSeatEyeXZ,
  cartridgeToRoom,
  DEFAULT_TABLE_CALIB,
  DRAWN_ACROSS_M,
  fitTable,
  headingVector,
  previewFraming,
  seatCalibration,
  standFor,
  wrapAngle,
  yawOf,
  type CabCalibration,
  type CabRigPose,
  type RigFit,
  type TableCalibration,
  type Vec3,
} from './rig';
import { CabAudioController, createQuestSoundEngine, type CabAudioStepInput } from './cabAudio';
import { CockpitSound } from './cockpitSound';
import { PlacedSoundPool } from './placedSound';
import { createGoalTargetScratch, DirtyPatchCache, nextGoal, type GoalTarget } from './guide';
import { LastBitGlints, ScrubFeel, type PatchSpot } from './scrubFeel';
import { foamStrokeBurst, patchGlintBurst, scrubFleckBurst } from './stage/bursts';
import { exitedStatus, hasTableSteeringRoute, RecenterFade, reentryView, SessionLife, sessionLifeSnapshot, TABLE_STEERING_LINE, type SessionLifeSnapshot, type SessionVisibility } from './sessionLife';
import { firstQuestStartCityId, QUEST_CAMPAIGN_WORLD_IDS, QUEST_FLIGHT_WORLD_IDS, questMolarFinishes, QuestRun, type QuestMissionReport, type RunEvent } from './run';
import { isBrowserOnline, musicSource, musicSourcePageLabel, readStreamMusic } from './streamMusic';
import { bindQuestControls, questRenderer, questSaveNotice } from './startup';
import { SAVE_STORAGE_KEY } from '../engine/persistence/SaveSystem';
import { loadQuestSave, pageStorage, QUEST_KEY_PREFIX } from './save';
import { resolveStageLook, saveStageLook, stageLookLabel, toggleStageLook, type StageLook } from './stageLook';
import { acquireRideKit, markRideKitTexturesDirty, releaseRideKit } from './finale/rideKit';
import { CAB_CITY } from './stage/cabCity';
import { QuestStage, type MountedCity, type StageFrame } from './stage/QuestStage';
import { supportsMuseumArch } from './stage/museumArch';
import { MUSEUM_GALLERY_SKY } from './stage/museumGallery';
import { readTuftPoseWorld, type NEAR_FADE_BASIC, type NEAR_FADE_LIT } from './stage/closeUp';
import { onStreet, SWEEP } from './stage/sweepArc';
import { buildCabSky, skyArtItems } from './stage/cabSky';
import { createPaintedSky, skyMirrorUniforms } from './stage/paintedSky';
import { bearingDirection, skyColourAt, skyTimeFor } from './stage/skyLook';
import { BEACON, BEAM_CORNERS, BEAMS, beaconStrength } from './stage/skyLife';
import { MOUND_CAP } from './stage/mounds';
import { loadMouthKit, mouthKitNow } from './stage/mouthModels';
import { loadPlaqueFilm, plaqueFilmSettled, plaqueFilmTexture, publishPlaqueFilm } from './stage/plaqueFilm';
import { GATE_MAP, loadGatePicture, retryGatePicture } from './stage/gateLook';
import { CAB_SPARK, sparkPicture } from './stage/sparkShapes';
import { surgeStrip } from './stage/surgeWave';
import { decodePropPicture, loadPropAssets, propAssetsNow } from './stage/propAssets';
import { GATE_STAR, landmarkCorners } from './stage/propPlacement';
import { registerTestRoute } from './stage/propRoutes';
import { startHeadingFor } from './stage/startViews';
import { setStreetLookForTest, type TestLightPool } from './stage/streetShader';
import { batchTriangles, drawnCrumbs, omitBatchObject, omittedBatchId, PROP_MAP_ANISOTROPY, propMatrix, STAR_CAP, WHITE_MAP } from './stage/streetProps';
import { drawnMotes, MOTE_CAP, setBubblesHiddenForTest } from './stage/ambientMotes';
import { instancedStandIn, prewarm, type PrewarmResult } from './stage/prewarm';
import { AwayDeadline, PictureWait, PrewarmAssets } from './stage/prewarmSteps';
import { FrameTimer, FrameTimerPageView, FrameTimerStrip, isTimerQueryEnabled, type SceneTimingStats } from './frameTimer';
import { FUTURE_CITY, FUTURE_CITY_ROUTE } from './testCity';
import { applyTuneSearch, setTuning, TUNING, tuningSnapshot, type TuningValues } from './tuning';
import { autoQuality, beginXrSession, graphicsForQuality, nextDetail, nextFramebufferScale, requestTargetFrameRate, type QuestGraphics } from './xrGraphics';
import {
  buttonModel,
  describeError,
  detectSupport,
  GRAPHICS_PAUSED,
  hasUsableInput,
  idleStatus,
  referenceSpaceFor,
  sessionInit,
  type QuestMode,
  type XRSupport,
} from './xrSupport';

/** Read-only state for the browser smoke script; exists only in dev and test builds. */
export interface QuestTestHook {
  readonly frames: number;
  readonly xrFrames: number;
  /** Eye views three.js rendered in the last XR frame (2 for a headset). */
  readonly xrViews: number;
  readonly presenting: boolean;
  readonly mode: QuestMode | null;
  readonly support: Readonly<XRSupport>;
  readonly lastError: string | null;
  /** True between webglcontextlost and webglcontextrestored. */
  readonly contextLost: boolean;
  /** The rig's height above the floor (0 on local-floor, the assumed eye height on local). */
  readonly rigHeight: number;
  /** The mounted city's registry id, or null. */
  readonly cityId: string | null;
  /** Active stage look preference ('classic' or 'museum') and whether the mounted city uses Museum Arch. */
  readonly stageLook: StageLook;
  readonly museumMode: boolean;
  /** True while the mounted city's stage group, and everything above it, has an identity world matrix. */
  readonly cityIdentity: boolean;
  /** The picker's city ids, in order. */
  readonly cities: readonly string[];
  /** The rig fit for the mounted city (metres per unit, board size on the table, rig scale). */
  readonly fit: Readonly<RigFit> | null;
  readonly rigScale: number;
  /** Where the rig stands in the room (metres; y is the rig height). */
  readonly stand: Vec3;
  /** The mounted cartridge's world size (units). */
  readonly cityWorld: { width: number; depth: number } | null;
  /** renderer.info.memory: GPU geometries and textures alive. */
  readonly memory: { geometries: number; textures: number };
  /** Draw calls in the last preview frame and in the last XR frame (both eyes). */
  readonly previewCalls: number;
  readonly xrCalls: number;
  readonly orbitYaw: number;
  /** Canvas pixel position of a cartridge point seen by the preview camera. */
  project(x: number, y: number, z: number): { x: number; y: number };
  /** A paintable, plaque-covered cell near the board's middle: its centre and starting density. */
  plaqueSpot(): { x: number; y: number; z: number; density: number } | null;
  /** Test only: wipes every cell's plaque to zero (true) or puts the starting plaque back (false). */
  setPlaqueCleared(cleared: boolean): void;
  /** Each eye of the last XR frame: its world position and the NDC of the given cartridge points. */
  xrEyes(points: readonly Vec3[]): { eye: Vec3; ndc: Vec3[] }[];
  /**
   * For each cartridge point: true when a drawn, depth-writing mesh (other than the floss filament)
   * stands between an eye of the last XR frame (0 left, the default; 1 right) and the point, so the
   * point cannot show to that eye.
   */
  xrOccluded(points: readonly Vec3[], eye?: number): boolean[];
  /**
   * Q3a: the first depth-writing mesh between an XR eye and each point (null: nothing): its name, whether
   * it is part of the cab's shell, how far short of the point it is (cartridge units), the instance hit
   * (instanced meshes; null otherwise) and whether it is the bristle tufts.
   */
  xrFirstHit(points: readonly Vec3[], eye?: number): ({ name: string; cab: boolean; gap: number; instance: number | null; tuft: boolean } | null)[];
  /**
   * G1 fix: every shown mesh between an XR eye and each point, solid or not (blended layers included),
   * nearest first: its name, whether it writes depth, whether it blends, and how far short of the point.
   */
  xrLineHits(points: readonly Vec3[], eye?: number): { name: string; solid: boolean; blended: boolean; gap: number }[][];

  // ---- Q2: play ----
  /** The mounted run's sim state. */
  readonly sim: QuestSimState | null;
  /** The run's recent events (district:sealed, floss:sliced, …), oldest first. */
  readonly events: readonly RunEvent[];
  /** What the last finished run did to the save, or null. */
  readonly report: QuestMissionReport | null;
  /** The bearing latched for the stick, the last command a sim step took, the aim, and presses the sim took. */
  readonly input: {
    latchedForward: { x: number; z: number } | null;
    scrubHeld: boolean;
    lastCommand: unknown;
    aim: { x: number; z: number } | null;
    taken: { floss: number; surge: number; scan: number };
    /** Q3a: the aim a floss press carries now (the reticle's, or null for the smart aim). */
    flossAim: { x: number; z: number } | null;
    /** Q3a: the cab's speed tier and the drive ramp's level (0..1). */
    tier: SpeedTier;
    ramp: number;
    /** Q3a: held controls waiting to come back to rest after a view change. */
    neutralWait: HeldControl[];
    /** Q3a: the aim point the last floss press took to the sim (null: the smart aim). */
    lastFlossAim: { x: number; z: number } | null;
  };
  /** The waves, the live foam samples, the floss ribbon and the headlamp as the shaders were last given them. */
  readonly effects: QuestEffects | null;
  /** The world panel: what it shows, how its goal line was fitted, and its corners in cartridge units. */
  readonly panel: QuestPanelState | null;
  /** The Quest save's keys in localStorage, and the save's progress. */
  readonly save: { keys: string[]; worlds: Record<string, unknown>; fluorideIons: number; totalBrushStamps: number; companion: unknown; unlockedUpgrades: string[]; pendingSupplyBeacons: number };
  /** Every skyline light mesh of the mounted city: its world box and its current level (0..1). */
  skylineLights(): { min: Vec3; max: Vec3; level: number }[];
  /** Q3a: points on each skyline light mesh (world units, up to `max` a mesh), in skylineLights' order, to find their pixels from the cab. */
  skylineLightPoints(max?: number): Vec3[][];
  /** A grid cell's plaque density under cartridge (x, z), or null off the grid. */
  density(x: number, z: number): number | null;
  /** The board's surface height under cartridge (x, z) (the terrain the sim and the entities use). */
  terrainY(x: number, z: number): number | null;
  /** The mounted cartridge's zones, playable boxes and helper sites (what the smoke script's autopilot reads). */
  autopilotCartridge(): { districts: { bounds: { minX: number; maxX: number; minZ: number; maxZ: number } }[]; playableMaskBoxes: unknown[]; commensalSiteSpawns: unknown[] } | null;
  /** The whole plaque grid (a copy), for the smoke script: each cell's density, whether it is paintable enamel (1) or not (0), the grid size and the cell size. */
  densityGrid(): { density: number[]; paintable: number[]; gridW: number; gridH: number; cellSize: number } | null;
  /** Test only: stops (true) or restarts (false) sim stepping; rendering goes on. */
  holdSim(on: boolean): void;
  /** Test only: stops the render clock (effects stay at their current moment) or lets it run. */
  holdVisuals(on: boolean): void;
  /**
   * Test only: sets the render clock the effects read to `sec` on every frame (the skyline's streetcar,
   * clock hands and beacon included), or lets it follow the frame time again (null). Unlike holdVisuals,
   * frames still advance (the cab still settles), so two pictures taken minutes apart share one moment.
   * Returns the render clock as it stood (seconds).
   */
  pinVisualClock(sec: number | null): number;
  /**
   * Test only: holds the sim and the render clock straight after the step that emits `type`, or, for
   * `zip:ended`, the step where a Floss Zip lands HYDRA-1.
   */
  holdOn(type: string): void;
  /** Test only: a fresh run of the mounted city from the Quest save. */
  restartRun(): void;
  /** Test only: ends the mounted city's run as won, through the same event a real win sends. */
  winRun(): void;
  /** The ending: its stage, its part, the flight's state, and the open card's buttons and highlight. */
  readonly finale: FinaleSession['progress'] & { waiting: boolean; speed: number | null; paused: boolean; card: string; selected: number; buttons: string[] };
  /** H1 test only: world-space centre of a visible flight plaque pill ('views' | 'skip'). */
  flightPlaquePillForTest?(id: 'views' | 'skip'): { x: number; y: number; z: number } | null;
  /** Test only: leaves the floss filament out of the picture (to see exactly which pixels it covers). */
  hideFloss(on: boolean): void;
  /** Test only: leaves the vignette and fade overlay out of the picture (its state still updates), to see exactly what it darkens. */
  hideOverlay(on: boolean): void;
  /** The last 240 frames: the XR frame count, the sim steps taken, paused, the frame's timestamp (ms) and its clamped time (s). */
  readonly frameLog: readonly { xrFrame: number; steps: number; paused: boolean; timeMs: number; frameDt: number }[];
  /** Test only: puts HYDRA-1 at cartridge (x, z) facing `facingRad` (0 = east), at rest, nothing to blend from. */
  placeProbe(x: number, z: number, facingRad: number): void;
  /** The alley mouth the floss's smart aim would pick from HYDRA-1's spot now (WorldSession.findSmartFlossDirection), or null. */
  smartZipMouth(): { entry: { x: number; z: number }; exit: { x: number; z: number } } | null;
  /** Test only: the next frame throws (the loop must report it and carry on). */
  throwOnce(): void;
  /** Test only: the panel's language (`en`, `de`, …); resolves once the pack is loaded. */
  setLanguage(lang: string): Promise<string>;

  // ---- Q3a: the cab ----
  /** The view drawn: HYDRA-1's cab or the table (the map room). Separate from the XR `mode`. */
  readonly view: View;
  /** The map switch's fade (phase and how closed, 0..1). */
  readonly mapSwitch: { phase: 'idle' | 'out' | 'in'; level: number };
  /** An id for the mounted run's WorldSession object (the same object keeps its id). */
  readonly sessionId: number;
  /** The cab's pose and state; null at the table. */
  readonly cab: QuestCabState | null;
  /** The floss reticle this frame (the cab only). */
  readonly reticle: QuestReticleState | null;
  /** The dash panel and gauges (the cab only). */
  readonly dash: QuestDashState | null;
  /** Test only: puts HYDRA-1 at (x, z) facing `headingRad` with the cab seated there facing the same way. */
  placeCab(x: number, z: number, headingRad: number): void;
  /** Test only: the comfort options (glass, base speed, snap angle, metres per unit, handedness, one-handed) and the graphics settings. */
  setComfort(c: { glass?: GlassMode; base?: 'cruise' | 'gentle'; snapDeg?: number; turnMode?: TurnMode; metresPerUnit?: number; hand?: HandPref; oneHanded?: boolean } & Partial<QuestGraphics>): void;
  /** The rig's yaw (0 at the table; the cab's turn in the cab). */
  readonly rigYaw: number;
  /** Cab-frame points (metres, the calibrated eye at the origin, forward −z) in cartridge units. */
  cabToWorld(points: readonly Vec3[]): Vec3[];
  /** A cartridge point in the reference space (metres) through the rig as it is now (to aim the emulated controllers). */
  refFromCartridge(p: Vec3): Vec3;

  // ---- Q3b: the street look ----
  /** The graphics settings, three.js's foveation now, and the cab's shader detail as last drawn. */
  readonly graphicsSettings: QuestGraphics & { xrFoveation: number; detailDrawn: number };
  /** Test only: the enamel's street detail patch on (the default) or off, to compare pictures at one detail. */
  setStreetPatch(on: boolean): void;
  /** Test only: the gum walls patch on (the default) or off, to compare pictures at one detail. */
  setGumPatch(on: boolean): void;
  /** The plaque mounds: those drawn (cell and cartridge position), the count, the most ever drawn, the cap, and the pops logged. */
  readonly moundState: { drawn: { cell: number; x: number; z: number }[]; count: number; maxCount: number; cap: number; visible: boolean; pops: { cell: number; x: number; z: number; xrFrame: number }[] };
  /** Live burst and spark particles within `r` (flat, cartridge units) of (x, z). */
  burstsNear(x: number, z: number, r: number): number;
  /** The close-up pass: whether its cab looks are in, the colony rings and dome shells drawn, and the domes' footprints. */
  readonly closeUpState: { cab: boolean; rings: { x: number; z: number; radius: number }[]; domes: { cx: number; cz: number; radius: number; fade: number }[]; nearFade: number[] };
  /** HYDRA-1's bristle tufts as drawn: each tuft's root and tip, and its radius at each (cartridge units). */
  tuftPoints(): { root: Vec3; tip: Vec3; radius: number; tipRadius: number }[];
  /** The mounted run's germs (S. mutans): their positions. */
  germSpots(): { x: number; z: number }[];
  /** Test only: puts germ `i` at (x, z), standing still. */
  placeGerm(i: number, x: number, z: number): void;
  /** G1: real 3D street city state (null when using drawn skyline blocks). */
  readonly cabCityState: { attached: boolean; settled: boolean; triangles: number; rearZ: number; culled: boolean; blocks: number } | null;
  /** The cab skyline's light meshes: authored district, step (−1 the smooth dial), current level, and up to `max` points each (cartridge units). */
  cabSkylineLights(max?: number): { district: number; step: number; level: number; points: Vec3[] }[];
  /** The cab skyline's blocks: authored district (−1 city-wide), their world box, and their highest point. */
  cabSkylineBlocks(): { district: number; min: Vec3; max: Vec3; top: Vec3 }[];
  /** Whether the city's static meshes are culled now, how many of them are set to be, and how many of the four self-bounded batches (mounds, rings, columns, domes) are. */
  readonly cullingState: { on: boolean; culled: number; meshes: number; selfCulled: number };
  /** Test only: culling forced off (true), the self-bounded batches included, or back to the view's own setting (false), for culled-vs-unculled pictures. */
  forceNoCulling(on: boolean): void;
  /** The last XR frame's draw calls and triangles (both eyes), and the renderer's shader programs. */
  readonly drawBudget: { calls: number; triangles: number; programs: number };
  /** G1.1: the last prewarm (its number, what it came to, whether it was for a session) and the ids of the renderer's cached programs now. */
  readonly prewarmState: { gen: number; state: string; presenting: boolean; programIds: number[]; programNames: string[] };
  /**
   * Test only: the cab's painted parts drawn with the paint ('paint'), the old Lambert shading
   * ('lambert'), a deliberately flat matcap ('flat'), or as a mask (hull magenta, the rest black).
   */
  cabPaint(mode: 'paint' | 'lambert' | 'flat' | 'mask'): void;
  /** Test only: the bezel's inner and outer rims round the goal card and the gauges (cartridge units; bottom left, bottom right, top right, top left). */
  cabBezelRims(): { goal: { inner: Vec3[]; outer: Vec3[] }; gauge: { inner: Vec3[]; outer: Vec3[] } };
  /**
   * Test only: the cab's lamps now: each one's colour (sRGB hex), the halos (centre and radius, cartridge
   * units; strength), the star's front outline and the jewels' radius (cartridge units), the flashes.
   */
  readonly lampState: { colors: Record<string, number>; halos: Record<string, { centre: Vec3; radius: number; strength: number }>; starOutline: Vec3[]; sizes: { jewel: number }; flashAtSec: number; flashes: number };
  /** Test only: the stick's tilt and the lever's pull as drawn. */
  readonly controlState: { stickDeg: { x: number; z: number }; lever: { level: number; deg: number } };
  /** Test only: points on the stick and on the lever (their vertices, every fourth; cartridge units). */
  controlPoints(): { stick: Vec3[]; lever: Vec3[] };
  /** Test only: flashes the antenna star now, as a seal does. */
  lampFlash(): void;
  /** Test only: sets the mounted run's Surge meter (100 is full). */
  setSurge(meter: number): void;
  /** Test only: sends one of the run's own events on the mounted city's bus, so any moment can be pictured without playing up to it. */
  emitForTest<K extends keyof AppEventMap>(type: K, payload: AppEventMap[K]): void;
  /** Test only: each halo seen from one eye: its angle across (degrees) and its quad's share of the eye's view. */
  haloFootprint(eye: number): { name: string; deg: number; area: number }[];
  /** Test only: the objects (name, material type, parent chain) whose current program is one of these ids. */
  programOwners(ids: number[]): { id: number; owners: string[] }[];
  /** Test only: reads the bound draw framebuffer and its samples during the next XR draw. */
  readMsaa(): void;
  /** What readMsaa found: the session's layer path, the antialias asked for, the framebuffer bound while drawing and its SAMPLES. */
  readonly xrMsaa: { path: string; contextAntialias: boolean | null; layerAntialias: boolean | null; framebuffer: string; samples: number; xrFrame: number } | null;
  /** Test only: hides one of the cab's Q3b layers (or shows it again), for with-and-without pictures of one frame. */
  hideLayer(name: QuestTestLayer, on: boolean): void;
  /** Live burst and spark particles (not ambient motes): their slot, position (cartridge units), size, and in the cab what each is (sparkShapes.ts) and how much of it was drawn (0 to 1). */
  liveSparks(): { slot: number; x: number; y: number; z: number; size: number; kind: string; cover: number }[];
  /**
   * G1 fix: the brush's sweep (in the cab the arc on the street, at the table the fan) as world points
   * across its surface: the base brush's, or with `widest` as far as every upgrade and overdrive take it,
   * for clearance checks.
   */
  bristleFieldPoints(fan?: 'base' | 'widest'): Vec3[];
  /** G1 fix: each binnacle strut's axis ends (world) and its rod's radius (cartridge units). */
  binnacleStrutAxes(): { from: Vec3; to: Vec3; radius: number }[];
  /** G1 fix: one particle slot as last drawn: whether the batch is shown, its count, and the slot's matrix position and scale. */
  sparkSlot(slot: number): { shown: boolean; count: number; x: number; y: number; z: number; scale: number; active: boolean; color: string };
  /** Test only: draws only the particle in this slot (every other spark and mote left out), or all again (null). */
  soloSpark(slot: number | null): void;
  /** Test only: leaves bristle tuft `i` out of the picture (every other tuft drawn), or all drawn again (null). */
  hideTuft(i: number | null): void;
  /** One near-faded entity batch's drawn instances: index, centre (cartridge units), largest scale and the heading of its local x axis on the ground (rad, 0 = east; a bridge's length); none while the batch is hidden. */
  entitySpots(name: QuestFadeBatch): { i: number; x: number; y: number; z: number; size: number; axis: number }[];
  /** Test only: the cab's sparks and motes drawn without their near fade (false) or with it again (true); the cab must be on. */
  sparkNearFade(on: boolean): void;

  // ---- G2: the cab's sky ----
  /**
   * The cab's sky as drawn: whether it (and the table's) is shown, its yaw and horizon colour (sRGB),
   * the gradient's expected colours (sRGB) at a few elevations for the mounted city, whether its atlas
   * is on the GPU, the moon's and feature stars' quads (world centres and corners), and each eye's viewport and
   * projection focal term (projectionMatrix[5]).
   */
  readonly cabSkyState: { shown: boolean; tableShown: boolean; yaw: number; horizon: number; expected: { el: number; hex: number }[]; atlasUploaded: boolean; art: { name: string; centre: Vec3; corners: Vec3[]; size: number }[]; eyes: { viewport: { x: number; y: number; w: number; h: number }; p11: number }[] };
  /** The round stars: world positions, angles across (degrees) and their twinkle's brightness factor now (as the shader has it). */
  cabSkyStarList(): { x: number; y: number; z: number; sizeDeg: number; bright: number }[];
  /** Test only: in the cab, the table's (G1) sky in place of the cab's (true), or the cab's again (false): the controls that must fail. */
  oldSkyInCab(on: boolean): void;
  /** Test only: the plain gradient in place of the city's painted sky (true), or the painted sky again (false). */
  setPlainSky(on: boolean): void;
  /** The city's painted sky: whose it is, how much of it shows (0 to 1), how much of its small copy the street mirrors. */
  readonly paintedSkyState: { id: string | null; settled: boolean; mix: number; mirror: number };
  /** The colour (sRGB, 0..255 a channel) of the city's own sky picture at a bearing (degrees, 0 north) and a height (degrees). */
  paintedSkyAt(azimuthDeg: number, elevationDeg: number): number[] | null;
  /**
   * G2.2: the haze as drawn: whether it is shown, its strips as last laid out (per column: x, z and the
   * bottom, line and top heights, world units) and the foot band's colour (sRGB hex).
   */
  readonly hazeState: { shown: boolean; strips: { kind: 'foot'; columns: { x: number; z: number; y: [number, number, number] }[] }[]; footColor: number };
  /**
   * G2 fix: the district skies' glow as drawn: whether it is shown, each district's top edge (x range,
   * y and z, world units, from the glow's own geometry) and its dial now (linear, the red channel).
   */
  readonly skyGlowState: { shown: boolean; tops: { district: number; x0: number; x1: number; y: number; z: number }[]; dials: number[]; triangles: Vec3[][] };
  /**
   * Test only: every skyline light dial of the mounted city (the district skies' included) set to
   * `level` (0..1); with the effects held (holdVisuals) it stays there, so the sky's dark and bright
   * levels can be pictured without cleaning the city.
   */
  setSkyDials(level: number): void;
  /**
   * G2.3: the skyline's life as drawn: each beacon's middle (world, read back from the cab's halo batch),
   * radius and strength now, with the anchor it stands at (world) and its blink's phase; the beams' feet and tips (world) and
   * widths at the foot and the tip, and whether they are shown; whether Reduce Motion holds them.
   */
  readonly skyLifeState: { beacons: { centre: Vec3; radius: number; strength: number; anchor: Vec3; phase: number }[]; beams: { foot: Vec3; tip: Vec3; base: number; width: number }[]; beamsShown: boolean; reducedMotion: boolean };

  // ---- G3: things in the street ----
  /** The mounted city's street props as placed and drawn (cartridge units; null before the prop files are decoded). */
  readonly propState: QuestPropState | null;
  /** Test only: leaves exactly one placed object of the static batch out (by id), or none (null); false for an unknown id. */
  omitProp(id: string | null): boolean;
  /**
   * Test only (a held-sim fixture): marks a district sealed (true) or not in the sim's own seal list, as a
   * finished sweep would, without the sweep or its event: the stage's seal edge and the props' seal
   * response follow on the next frame.
   */
  sealFixture(district: number, on: boolean, withBurst?: boolean): void;
  /** Test only: sets one plaque cell's density (the sim held), so a crumb or mound on it crosses the real clean threshold. */
  setPlaqueCell(cell: number, density: number): void;
  /** Test only: the cab street's light pool: 'g2' (A, accepted G2 lighting), 'control' (no boom/ambient), 'ambient' (B) or 'pool' (C, as shipped). */
  lightPoolLook(look: TestLightPool): void;
  /** Test only: the near street's quieter dense plaque on (as shipped) or off. */
  quietPlaqueLook(on: boolean): void;
  /** Test only: hides or restores a single colony ring or dome instance without touching other instances. */
  hideRim(kind: 'rings' | 'domes', index: number, hide: boolean): void;
  /** Test only: bursts spawned through EntityBatchRenderer.spawnBurst within `radius` of (x, z) since the last clearBurstLog(). */
  burstEventsNear(x: number, z: number, radius: number): { x: number; y: number; z: number; count: number; colorHex: number }[];
  /** Test only: clears the recorded spawnBurst log. */
  clearBurstLog(): void;
  /** G3.3: the ambient motes and bubbles as drawn: shown, the cap, and each live point (cartridge units, degrees across). */
  readonly moteState: { shown: boolean; cap: number; points: { kind: 'mote' | 'bubble'; x: number; y: number; z: number; deg: number }[] };

  // ---- Q3c: session life ----
  /** Q3c.1: session lifecycle pause state (exited, starting, awaitingPose, visibility, reasons). */
  readonly sessionLifeState: SessionLifeSnapshot;
  /** Q3c.1: reference-space recenter count and comfort fade phase/level (independent of Y). */
  readonly recenterState: { count: number; phase: 'idle' | 'closed' | 'in'; level: number; attached: boolean };
  /** Q3c.1: table calibration and board pose in cartridge/reference space (for table recenter checks). */
  readonly tablePoseState: { calib: TableCalibration; boardCentre: Vec3 | null; rigYaw: number };
  /** Test only: makes the next navigator.xr.requestSession reject once with a DOMException of `name`. */
  failNextSession(name?: string): void;
  /** Test only: simulates a tracking gap (null getViewerPose) during XR frames. */
  holdViewerPose(on: boolean): void;
  /** Q3c.3: tight-space detector and cap ramp state (test hook). */
  readonly tightSpaceState: { capped: boolean; capActive: boolean; capLevel: number; effectiveMps: number; passages: number; walkablePassages: number };
  /** Test only: mounts a synthetic walkable-corridor stage (2.4 u gap, 1.1 u free width) for Full->Cruise->Full speed checks. */
  mountCorridorFixture(): void;

  // ---- G4: feel and guidance ----
  /** G4.1: live-run audio gate, SoundEngine debug state, and per-cue counters. */
  readonly audioState: { live: boolean; debug: Record<string, unknown>; counters: Record<string, number | null> };
  /** Test only: clears G4.1 per-cue audio counters. */
  resetAudioCounters(): void;
  /** G4.2: scrub-bite envelope, isolated scrub fleck count, lateral tuft loads, synergy multiplier & lit hood count. */
  readonly scrubFeelState: { bite: number; fleckCount: number; loads: [number, number, number]; synergyMultiplier: number; synergyLit: number; tuftFeedbackEnabled: boolean };
  /** Test only: enables/disables ONLY the G4.2 tuft feedback on the same grid (control proof). */
  toggleTuftFeedback(on: boolean): void;
  /** Test only: forces scrub tuft sampling (and optional bite) during a frozen-pose check. */
  forceScrubSample(on: boolean, bite?: number | null): void;
  /** G4.2: world-space root & tip positions, group, load, and tint for all 21 tufts. */
  tuftPoseWorld(): { index: number; group: 0 | 1 | 2; load: number; colorHex: number; root: Vec3; tip: Vec3 }[];
  /** Test only: records a productive brush/floss/rinse action on the real ScoringEngine for synergy checks. */
  pulseSynergyTool(kind: 'brush' | 'floss' | 'rinse'): void;
  /** Test only: advances the real ScoringEngine idle decay clock by `dt` seconds. */
  stepScoring(dt: number): void;
  /** G4.3: next-goal target, binnacle needle (world pivot & tip), visible light columns, and 4-sector colony rings. */
  readonly guideState: {
    goal: GoalTarget | null;
    needle: { visible: boolean; targetRad: number | null; shownRad: number; nearlySealed: boolean; colorHex: number; pivot: Vec3; tip: Vec3 };
    columns: { siteId: string; x: number; y: number; z: number; width: number; height: number }[];
    rings: { siteId: string; x: number; z: number; radius: number; sectors: [number, number, number, number] }[];
    sectorCellsLastTick: number;
    sectorCellsMaxTick: number;
  };
  /** Test only: sets a colony's restored flag directly (for between-tick compaction checks). */
  setColonyRestored(siteIdx: number, restored: boolean): void;
  /** Test only: forces an immediate 4 Hz colony sector sample on the mounted grid. */
  sampleColonySectorsNow(): void;
  /** Test only: paints all paintable cells inside [x0..x1, z0..z1] to `density` and marks grid dirty. */
  paintPlaqueRect(x0: number, z0: number, x1: number, z1: number, density: number): void;
  /** Test only: places germ `i` at (x, z) with velocity (vx, vz) and unstunned for spatial approach checks. */
  setGermMoving(i: number, x: number, z: number, vx: number, vz: number): void;
  /** A1: current headset tuning numbers and any startup ?tune parse error. */
  readonly tuningState: { values: TuningValues; error: string | null };
  /** Changes one setting while the page runs; an error string, or null. */
  setTuning(name: string, value: number): string | null;
  /** H4: live state of the first-city VR coach (test hook). */
  readonly coachState: {
    active: boolean;
    done: boolean;
    step: string | null;
    ghostVisible: boolean;
    inputKind: CoachInputKind;
    cleanedCells: number;
  };
  readonly frameTimerState: {
    readonly enabled: boolean;
    /** The scene being drawn; the only one of these that is cheap to read every few seconds. */
    readonly current: SceneTimingStats | null;
    readonly scenes: SceneTimingStats[];
    readonly overall: SceneTimingStats | null;
    readonly footer: string | null;
    readonly copyTsv: string;
    readonly stripText: string;
    readonly warmStartMs: number | null;
    readonly warmActive: boolean;
    readonly requestedHz: number;
    readonly observedHz: number | null;
    readonly hasCompletedXrRun: boolean;
  };
  /** A2: 12 fixed playable positions inside playableMaskBoxes for the mounted level. */
  cityBudgetPlaces(): { x: number; z: number }[];
  /** A2: seats the cab at (x, z, headingRad) with live germs, active foam, and a running Dye Scan. */
  primeCityBudgetPose(x: number, z: number, headingRad: number): void;
  /** A2: starts any city's flight ('world_1'..'world_8') or the grand 'ending' in ride mode. */
  startFlightForTest(target: string): void;
  /** A2: jumps the active flight to `sec` (or unpins with null). */
  jumpFlightTimeForTest(sec: number | null): void;
  /** A2: adds `count` unbatched visible meshes to trip the draw-call limit (0 removes and disposes them). */
  addBudgetObjectsForTest(count: number): void;
  /** A2: lists visible renderable objects in the active scene (city or flight) sorted by triangles. */
  whatIsDrawn(): { scene: 'city' | 'finale'; scenePrograms: number; items: { name: string; type: string; instances: number; triangles: number }[] };
  /** C1: measures and draws card text slots on a real 1536x1088 2D canvas at textSize 1.4. */
  measureUiSlotsOnCanvas(slots: readonly UiSlotFitCheckInput[]): UiSlotFitCheckResult;
  /** D2: read-only tracked-hand gesture flags for IWER verification (dev/test builds only). */
  readonly handsState: {
    modality: string;
    handSelect: boolean;
    rays: number;
    left: { tracked: boolean; pinching: boolean; grabbing: boolean; palmYield: boolean; gloveAlpha: number };
    right: { tracked: boolean; pinching: boolean; grabbing: boolean; palmYield: boolean; gloveAlpha: number };
  };
  /** D5: read-only steering-hand wrist panel state and XR-ref button poses (dev/test builds only). */
  readonly wristState: {
    shown: boolean;
    visible: boolean;
    angleDeg: number | null;
    redrawCount: number;
    buttons: Record<string, { refCentre: Vec3; refNormal: Vec3 }>;
  };
  /** D5: read-only hand-play stick/lever/twist/pinch routing state (dev/test builds only). */
  readonly handState: {
    stickHeld: boolean;
    leverHeld: boolean;
    twistAxis: number;
    stickPivotRef: Vec3;
    leftPalmRef: Vec3;
    rightIndexTipRef: Vec3;
    driveAxes: [number, number];
    toolTrigger: boolean;
    toolPrimary: boolean;
    toolTurnAxis: number;
    gapOffered: boolean;
  };
  /** H2: read-only Home in orbit and table hand bar state (dev/test builds only). */
  readonly homeState: {
    active: boolean;
    /** Still dark: its sky is on its way, and presses do nothing yet. */
    awaitsSky: boolean;
    selectedWorldId: string;
    pinCount: number;
    globeDistanceM: number;
    hasRoomProps: boolean;
    hasMarkerModels: boolean;
    balloon: { out: boolean; sec: number; distM: number };
    minPinSpacingM: number;
    reach: ReachPref;
    sparkleLitCount: number;
    pins: Record<string, Vec3>;
    buttons: Record<string, Vec3 | null>;
    tableHandBar: { visible: boolean; pause: Vec3 | null; cab: Vec3 | null; floss: Vec3 | null; rinse: Vec3 | null; dye: Vec3 | null };
  };
  /** H3: read-only PrologueWorld state (dev/test builds only). */
  readonly prologueState: {
    active: boolean;
    beat: number;
    selectedSample: number;
    crystalHeldBy: 'left' | 'right' | null;
    hasSampleProps: boolean;
    /** Seconds since the opening's star began to light up. */
    openingSec: number;
    /** The story card is lit enough to be read and pressed. */
    cardReadable: boolean;
    hasSeenIntro: boolean;
    crystal: Vec3 | null;
    buttons: Record<'next' | 'skip', Vec3 | null>;
    samples: Array<Vec3 | null>;
  };
  /** J3: open/close Home and Prologue directly from the long-run soak (dev/test builds only). */
  openHomeForTest(): boolean;
  openPrologueForTest(): boolean;
  closePlacesForTest(): void;
}

/** G3.2: the street props as the test hook reports them. */
export interface QuestPropState {
  shown: boolean;
  batchTriangles: number;
  omitted: string | null;
  objects: { id: string; kind: string; district: number; triangles: number; inRange: boolean; centre: Vec3; top: number }[];
  lamps: { id: string; district: number; lit: boolean; inRange: boolean; bulb: Vec3; bulbRadius: number }[];
  gates: { id: string; district: number; x: number; z: number; yaw: number; scale: number; front: { centre: Vec3; normal: Vec3; radius: number }; rear: { centre: Vec3; normal: Vec3; radius: number } }[];
  landmark: { id: string; asset: string; x: number; y: number; z: number; yaw: number; scale: number; hover: boolean; corners: Vec3[] } | null;
  pylons: { id: string; gold: boolean; x: number; z: number; height: number }[];
  crumbs: { id: string; kind: string; cell: number; x: number; y: number; z: number }[];
  placedCrumbs: number;
  crumbPops: number;
  stars: { owner: string; group: string; billboard: boolean; birthSec: number; lifeSec: number; x: number; y: number; z: number; radius: number }[];
  kerbHalos: number;
  draws: Record<string, { visible: boolean; count: number; triangles: number }>;
}

/** The entity batches the cab's near fade patches (closeUp.ts): each can be hidden and its instances read. */
export type QuestFadeBatch = (typeof NEAR_FADE_LIT)[number] | (typeof NEAR_FADE_BASIC)[number];
/** The layers the test hook can hide. */
export type QuestTestLayer = 'mouthArch' | 'mounds' | 'rings' | 'domes' | 'cabSkyline' | 'sparks' | 'tufts' | 'dash' | 'cabLivery' | 'cabBezel' | 'cabLamps' | 'cabHalos' | 'cabControls' | 'gumSurface' | 'ridgeSurface' | 'cabSkyDome' | 'cabSkyStars' | 'cabSkyArt' | 'skyHaze' | 'districtGlow' | 'skyBeacons' | 'skyBeams' | 'skyRibbon' | 'g3Batch' | 'g3Hover' | 'g3Bulbs' | 'g3Crumbs' | 'g3Shadows' | 'g3Stars' | 'g3KerbHalos' | 'g3Motes' | 'g3Bubbles' | 'wakeRings' | 'g4Columns' | 'g4Needle' | QuestFadeBatch;

export interface QuestCabState {
  /** The seat's eye (cartridge units) and the cab's heading (sim convention) with its forward vector. */
  seatEye: Vec3;
  heading: number;
  forward: { x: number; z: number };
  /** The rig's yaw and scale (units per metre) and the seat calibration (reference space, metres). */
  rigYaw: number;
  scale: number;
  metresPerUnit: number;
  calib: CabCalibration;
  glass: GlassMode;
  base: 'cruise' | 'gentle';
  snapDeg: number;
  blink: { phase: string; level: number; reason: string | null };
  /** The cab's last 16 zip and knock arrivals (this run), and how many there have been in all. */
  arrivals: { reason: string; x: number; z: number }[];
  arrivalCount: number;
  /** Floss presses whose latched reticle destination the step kept, and those dropped for the smart aim. */
  floss: { kept: number; dropped: number };
  /** The last knock's counted displacement, metres. */
  lastKnockM: number;
  /** The head's distance from the calibrated eye, metres, and the overlay (vignette strength, fade, clear angle). */
  lean: number;
  overlay: { vignette: number; fade: number; innerDeg: number };
  /** The last 600 cab frames: seat, eye height, terrain under the seat, the eye's clearance in metres, and the blink's level. */
  eyeLog: { x: number; z: number; eyeY: number; terrainY: number; clearM: number; level: number }[];
  /** The last 600 XR frames' mid-eye as drawn (both XR cameras, cartridge units), the terrain under it and the clearance in metres. */
  drawnEyes: { x: number; y: number; z: number; terrainY: number; clearM: number }[];
}

export interface QuestReticleState {
  shown: boolean;
  reason: string;
  aim: { x: number; z: number } | null;
  dest: { x: number; z: number } | null;
  /** The last destination the reticle showed (kept after it hides), for checking against the zip's landing. */
  lastShown: { x: number; z: number } | null;
  /** The controller ray this frame (cartridge units), if any. */
  ray: AimRay | null;
  /** What the cab shell drew: whether the marker is on screen, its world position and radius, and the Porthole off-axis angle. */
  drawn: { drawn: boolean; marker: { x: number; y: number; z: number }; radius: number; porthole: number | null };
}

export interface QuestDashState {
  visible: boolean;
  goal: string;
  segments: { fill: number; sealed: boolean; here: boolean; width: number }[];
  fontPx: number;
  lines: string[];
  widestPx: number;
  maxPx: number;
  overflow: boolean;
  glyphs: GlyphMetrics;
  /** The dash panel's and the gauges' corners (TL, TR, BR, BL) in cartridge units, and their boxes. */
  corners: Vec3[];
  gaugeCorners: Vec3[];
  boxes: { segments: PanelBox[]; goal: PanelBox; dials: PanelBox[] };
  gauges: GaugeModel | null;
}

export interface QuestSimState {
  running: boolean;
  simSec: number;
  probe: { x: number; y: number; z: number; facing: number };
  probeSpeed: number;
  zipping: boolean;
  sealed: boolean[];
  districtClean: number[];
  surgeMeter: number;
  flossCooldown: number;
  discloseCooldown: number;
  steps: number;
  /** The run's clock and input are paused (the session lost focus). */
  paused: boolean;
  held: { sim: boolean; visuals: boolean };
}

export interface QuestEffects {
  disclose: { x: number; z: number; radius: number; strength: number };
  rinse: { x: number; z: number; radius: number; strength: number };
  floss: { visible: boolean; a: Vec3; b: Vec3; bend: number; width: number; opacity: number };
  foam: number;
  headlamp: [number, number, number, number];
}

export interface QuestPanelState {
  goal: string;
  goalEnglish: string;
  segments: { fill: number; sealed: boolean; here: boolean; width: number }[];
  fontPx: number;
  lines: string[];
  widestPx: number;
  maxPx: number;
  language: string;
  visible: boolean;
  /** Top-left, top-right, bottom-right, bottom-left, in cartridge units. */
  corners: Vec3[];
  /** The zone bar's segments and the goal line's box, as fractions of the panel (u from the left, v from the top). */
  boxes: { segments: PanelBox[]; goal: PanelBox };
  /** The panel is still turning toward the head. */
  turning: boolean;
}

declare global {
  interface Window {
    __MOUTHLIFE_QUEST__?: QuestTestHook;
  }
}

const PREVIEW_CLEAR = 0x050b16;

/**
 * Dev and test builds carry the test hook and what it drives (holding the sim and the render clock,
 * the event log, a thrown frame); the shipping build folds this to false and drops all of it.
 */
const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === '1';
const startupTuneError: string | null = TEST_HOOKS ? applyTuneSearch(window.location.search) : null;

const state = {
  frames: 0,
  xrFrames: 0,
  xrViews: 0,
  mode: null as QuestMode | null,
  starting: false,
  support: { vr: false, ar: false } as XRSupport,
  lastError: null as string | null,
  contextLost: false,
  /** Latest English status line (re-translated when a language pack loads). */
  lastStatusEnglish: '',
  /** The status line to put back when the graphics return. */
  statusBeforeLoss: '',
};

const canvas = document.getElementById('quest-canvas') as HTMLCanvasElement;
const vrButton = document.getElementById('quest-enter-vr') as HTMLButtonElement;
const arButton = document.getElementById('quest-enter-ar') as HTMLButtonElement;
const statusLine = document.getElementById('quest-status') as HTMLElement;

function setStatus(english: string): void {
  state.lastStatusEnglish = english;
  // While the graphics are away the paused line stays; the newest message shows on their return.
  if (state.contextLost) {
    state.statusBeforeLoss = english;
    return;
  }
  statusLine.textContent = vrT(english);
}

function refreshStatusLine(): void {
  statusLine.textContent = vrT(state.contextLost ? GRAPHICS_PAUSED : state.lastStatusEnglish);
}

/** Records a problem for the hook and the status line without throwing. */
function report(err: unknown): void {
  state.lastError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  setStatus(life.isExited ? exitedStatus(state.support, err) : describeError(err));
}

const renderer = questRenderer();
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.setClearColor(PREVIEW_CLEAR, 1);
renderer.xr.enabled = true;

const scene = new THREE.Scene();

// The city: always at identity, in its own units (docs/quest-plan.md §3.1).
const stage = new QuestStage();
scene.add(stage.root, stage.entities.arcadeEntitiesGroup, stage.entities.sharedFxGroup);

// The Quest save (keys `mouthlife_quest_…`) and the run that writes a finished city into it.
const saveBus = new EventBus();
let saveWriteFailed = false;
let rushSaveWriteFailed = false;
const saves = loadQuestSave(saveBus, pageStorage(), Date.now(), (stored) => {
  saveWriteFailed = !stored;
});
const saveStatus = document.getElementById('quest-save-status');
function saveNotice(): string | null {
  return questSaveNotice(saves, saveWriteFailed || rushSaveWriteFailed);
}
function refreshSaveNotice(): void {
  if (!saveStatus) return;
  const notice = saveNotice();
  saveStatus.textContent = notice ? vrT(notice) : '';
  saveStatus.hidden = notice === null;
}
saveBus.on('save:updated', refreshSaveNotice);
refreshSaveNotice();
const run = new QuestRun(saves, saveBus, undefined, TEST_HOOKS, (report) => {
  recordShelfTime(pageStorage(), report.worldId, report.breakdown.elapsedSec);
});
// G4.1 + E1: One SoundEngine for the Quest page, Quest-prefixed storage, gated by SessionLife,
// streaming from `../music/` when built for the website (`QUEST_STREAM_MUSIC`) and synth-only otherwise.
const streamMusic = readStreamMusic(import.meta.env.QUEST_STREAM_MUSIC);
const soundEngine = createQuestSoundEngine(undefined, streamMusic, isBrowserOnline);
const placedSound = new PlacedSoundPool(soundEngine);
const cockpitSound = new CockpitSound(soundEngine);
const cabAudio = new CabAudioController(soundEngine);
cabAudio.setPlacement(placedSound, (p, out) => {
  const invScale = 1 / Math.max(1e-4, rig.scale.x);
  const y = stage.city ? sampleTerrainHeight(stage.city.cartridge, p.x, p.z) + 0.5 : 0.5;
  out.x = p.x * invScale;
  out.y = y * invScale;
  out.z = p.z * invScale;
});
/** G4.2: scrub-bite envelope and throttled fleck emitter (isolated from mound bursts & glints). */
const scrubFeel = new ScrubFeel();
const flowChain = new FlowChain();
/** F5: last-bit remaining-patch glints and throttled brush-stroke foam emitter (zero allocations). */
const lastBitGlints = new LastBitGlints();
let dirtyBinsOffset = 0;
let lastFoamStrokeSec = -Infinity;
let foamStrokePhase = 0;
const cardReachLeaveTimer = { sec: 0 };
const finishedPatchesScratch: PatchSpot[] = Array.from({ length: 4 }, () => ({ x: 0, z: 0 }));
const dirtyBinsScratch: PatchSpot[] = Array.from({ length: 16 }, () => ({ x: 0, z: 0 }));
const lastBitGlintScratch: PatchSpot = { x: 0, z: 0 };
/** F2–F4: hand gestures (brush strokes, floss pull, rinse pour), zero per-frame allocations. */
const gestures = new HandGestures();
const driveGestureHand = createGestureHand();
const toolGestureHand = createGestureHand();
const absentGestureHand = createGestureHand();
const gestureHeadScratch = createGestureHead();
const flossPullScratch = createFlossPullResult();
const strandAnchorScratch: Vec3 = { x: 0, y: 0, z: 0 };
/** G4.3: coarse cached dirty-patch finder & latest goal target for the binnacle needle. */
const dirtyCache = new DirtyPatchCache();
let dirtyCacheDistrictCursor = 0;
let wayfinder: CityWayfinder | null = null;
let lastGoal: GoalTarget | null = null;
let lastGoalBinId: number | null = null;
let lastRouteValid = false;
let lastWalkingRegion = -1;
let lastDistrictIdx = -1;
let gateBeaconSuppressedUntilMs = 0;
/** Pre-allocated hot-loop scratch objects reused across drawFrame and fixed sim steps (C8). */
const goalTargetScratch = createGoalTargetScratch();
const routeScratch = createRouteResultScratch();
const gateBeaconScratch = { x: 0, z: 0 };
const headRightScratch = { x: 1, y: 0, z: 0 };
const previewHeadScratch: Vec3 = { x: 0, y: 0, z: 0 };
const keyLevelsScratch: KeyLevels = {
  stickX: 0,
  stickY: 0,
  scrub: false,
  floss: false,
  surge: false,
  scan: false,
  full: false,
  snapLeft: false,
  snapRight: false,
  map: false,
};
const inputSampleScratch: InputSample = {
  drive: null,
  tool: null,
  keys: keyLevelsScratch,
  head: null,
  boardCentre: { x: 0, y: 0, z: 0 },
  aim: null,
  flossAim: undefined,
  flossDest: null,
  cabHeading: 0,
  dt: 0,
};
const viewActionsScratch: { snap: -1 | 0 | 1; smoothTurn: number; map: boolean; menu: boolean } = {
  snap: 0,
  smoothTurn: 0,
  map: false,
  menu: false,
};
const stepCmdScratch: SessionInputCommand = {
  moveX: 0,
  moveZ: 0,
  scrubHeld: false,
  aimWorldPos: null,
  fireFlossRequested: false,
  fireRinseRequested: false,
  fireDiscloseRequested: false,
};
const flossStepStateScratch: FlossStepState = {
  cartridge: null as unknown as MountedCity['cartridge'],
  probe: { x: 0, z: 0 },
  flossCooldown: 0,
  zipping: false,
  knockedBack: false,
};
const flossStepOutScratch = createFlossStepScratch();
const stepBeforeScratch = { x: 0, z: 0 };
const stepAfterScratch = { x: 0, z: 0 };
const stepCommandedScratch = { x: 0, z: 0 };
const cabMotionStepScratch: CabStep = {
  before: stepBeforeScratch,
  after: stepAfterScratch,
  commanded: stepCommandedScratch,
  zipping: false,
  bumpedBy: null,
  dt: 0,
};
const cabMotionFrameScratch = createCabFrameScratch();
const cabSeatEyeScratch: Vec3 = { x: 0, y: 0, z: 0 };
const cabRigPoseScratch: CabRigPose = { position: { x: 0, y: 0, z: 0 }, yaw: 0, scale: 1 };
const reticleTargetScratch: Vec3 = { x: 0, y: 0, z: 0 };
const cabLastSeatScratch = { x: 0, z: 0 };
const reticleInputScratch: ReticleInput = {
  cartridge: null as unknown as MountedCity['cartridge'],
  walls: [],
  ray: null,
  reach: AIM_REACH_M,
  probe: { x: 0, z: 0 },
  flossCooldown: 0,
  zipping: false,
};
const reticleOutScratch = createReticleScratch();
const finaleStepCtxScratch: FinaleStepContext = {
  dt: 0,
  presenting: false,
  away: false,
  viewer: null,
  bHeld: false,
  xHeld: false,
  aHeld: false,
  ray: null,
  secondaryRay: null,
  handMode: false,
  handPinchHeld: false,
};
const stageFrameScratch: StageFrame = {
  nowSec: 0,
  frameDt: 0,
  eye: { x: 0, y: 0, z: 0 },
  look: { x: 0, y: 0, z: 0 },
  metresPerUnit: 1,
  view: 'cab',
  reducedMotion: false,
  scrubbing: false,
  bite: 0,
  cabDetail: 1,
  seat: undefined,
  gateBeacon: null,
};
const pauseHintOptsScratch = {
  firstRunSave: false,
  elapsedSec: 0,
  delaySec: 0,
  holdSec: 0,
};
/** One step's input to the cab's assists, reused every step. */
const assistStep: AssistStep = { session: null as unknown as WorldSession, headingRad: 0, aim: null, maxMove: 0, rampLevel: 0, knockedBack: false, dt: 0 };
const audioStepScratch: CabAudioStepInput = {
  dt: 0,
  session: null as unknown as WorldSession,
  mode: 'ARCADE' as AppMode,
  brushEligible: false,
  listenerPos: { x: 0, z: 0 },
  headRight: headRightScratch,
  brushSpeed: 0,
};
/** Brief in-VR confirmation banner on the dash when muting/unmuting, sealing a zone, or crossing sections. */
let muteNoticeText: string | null = null;
let muteNoticeLeftSec = 0;
let sealNoticeText: string | null = null;
let sealNoticeLeftSec = 0;
let crossingNoticeText: string | null = null;
let crossingNoticeLeftSec = 0;
let crossingNoticeAccent: PanelAccent = 'default';
let zipReadyWasShown = false;

/** Quest VR comfort preferences (persisted via Quest prefixed storage) and controller haptics. */
let comfortPrefs: QuestComfortPrefs = loadComfortPrefs();
// G7: choose High automatically ONLY on non-touch Windows/Linux desktops when nothing is stored; never save unasked.
let qualityIsAuto = false;
if (!hasStoredQualityPref(pageStorage())) {
  const auto = autoQuality({
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    platform: typeof navigator !== 'undefined' ? navigator.platform : '',
    maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
  });
  if (auto !== comfortPrefs.quality) {
    comfortPrefs.quality = auto;
    qualityIsAuto = true;
  }
}
let stageLook: StageLook = resolveStageLook();
const haptics = new QuestHaptics();
haptics.enabled = comfortPrefs.haptics;
soundEngine.setMono(comfortPrefs.mono);

const lookBtn = document.getElementById('quest-look') as HTMLButtonElement | null;
const soundMuteBtn = document.getElementById('quest-sound-mute') as HTMLButtonElement | null;
const musicVolInput = document.getElementById('quest-music-vol') as HTMLInputElement | null;
const sfxVolInput = document.getElementById('quest-sfx-vol') as HTMLInputElement | null;
const turnSelect = document.getElementById('quest-turn') as HTMLSelectElement | null;
const speedSelect = document.getElementById('quest-speed') as HTMLSelectElement | null;
const handSelect = document.getElementById('quest-hand') as HTMLSelectElement | null;
const oneHandedBtn = document.getElementById('quest-one-handed') as HTMLButtonElement | null;
const fullSpeedSelect = document.getElementById('quest-full-speed') as HTMLSelectElement | null;
const qualitySelect = document.getElementById('quest-quality') as HTMLSelectElement | null;
const vignetteSelect = document.getElementById('quest-vignette') as HTMLSelectElement | null;
const glassSelect = document.getElementById('quest-glass') as HTMLSelectElement | null;
const endingSelect = document.getElementById('quest-ending') as HTMLSelectElement | null;
const seatHeightInput = document.getElementById('quest-seat-height') as HTMLInputElement | null;
const seatHeightValEl = document.getElementById('quest-seat-height-val') as HTMLElement | null;
const textSizeSelect = document.getElementById('quest-text-size') as HTMLSelectElement | null;
const highContrastBtn = document.getElementById('quest-high-contrast') as HTMLButtonElement | null;
const captionsBtn = document.getElementById('quest-captions') as HTMLButtonElement | null;
const languageSelect = document.getElementById('quest-language') as HTMLSelectElement | null;
const musicSourceEl = document.getElementById('quest-music-source') as HTMLElement | null;
const monoBtn = document.getElementById('quest-mono') as HTMLButtonElement | null;
const hapticsBtn = document.getElementById('quest-haptics') as HTMLButtonElement | null;
const victoryBar = document.getElementById('quest-victory') as HTMLElement | null;
const victorySummaryEl = document.getElementById('quest-victory-summary') as HTMLElement | null;
const victoryPrimaryBtn = document.getElementById('quest-victory-primary') as HTMLButtonElement | null;
const victorySecondaryBtn = document.getElementById('quest-victory-secondary') as HTMLButtonElement | null;

// Populate native language options once (`Auto` stays first and is translated via pageText.ts).
if (languageSelect) {
  for (const lang of COACH_LANGUAGES) {
    if (!languageSelect.querySelector(`option[value="${lang}"]`)) {
      const opt = document.createElement('option');
      opt.value = lang;
      opt.textContent = COACH_LANGUAGE_INFO[lang].nativeName;
      languageSelect.appendChild(opt);
    }
  }
}

function syncAudioControls(): void {
  const prefs = soundEngine.getPrefs();
  if (soundMuteBtn) {
    soundMuteBtn.textContent = vrT(prefs.muted ? 'Sound: Off' : 'Sound: On');
    soundMuteBtn.setAttribute('aria-pressed', String(prefs.muted));
  }
  if (musicVolInput) musicVolInput.value = String(Math.round(prefs.musicVolume * 100));
  if (sfxVolInput) sfxVolInput.value = String(Math.round(prefs.sfxVolume * 100));
  if (musicSourceEl) {
    musicSourceEl.textContent = vrT(musicSourcePageLabel(musicSource(streamMusic, isBrowserOnline())));
  }
}
soundEngine.onPrefsChanged = () => syncAudioControls();
syncAudioControls();
window.addEventListener('online', () => {
  soundEngine.onConnectionChanged();
  syncAudioControls();
  panelClock = PANEL_REFRESH_SEC;
});
window.addEventListener('offline', () => {
  syncAudioControls();
  panelClock = PANEL_REFRESH_SEC;
});
soundMuteBtn?.addEventListener('click', () => soundEngine.setMuted(!soundEngine.isMuted()));
musicVolInput?.addEventListener('input', () => soundEngine.setMusicVolume(Number(musicVolInput.value) / 100));
sfxVolInput?.addEventListener('input', () => soundEngine.setSfxVolume(Number(sfxVolInput.value) / 100));

function syncEndingControl(): void {
  if (!endingSelect) return;
  const rm = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  endingSelect.value = loadFinaleViewMode(Boolean(rm));
  endingSelect.disabled = Boolean(rm);
}

function syncComfortControls(): void {
  if (handSelect) handSelect.value = comfortPrefs.hand;
  if (oneHandedBtn) {
    oneHandedBtn.textContent = vrT(comfortPrefs.oneHanded ? 'One-handed: On' : 'One-handed: Off');
    oneHandedBtn.setAttribute('aria-pressed', String(comfortPrefs.oneHanded));
  }
  if (turnSelect) turnSelect.value = comfortPrefs.turnMode;
  if (speedSelect) speedSelect.value = comfortPrefs.speed;
  if (fullSpeedSelect) fullSpeedSelect.value = comfortPrefs.fullSpeed;
  if (qualitySelect) qualitySelect.value = comfortPrefs.quality;
  if (vignetteSelect) vignetteSelect.value = comfortPrefs.vignette;
  if (glassSelect) glassSelect.value = comfortPrefs.glass;
  if (seatHeightInput) seatHeightInput.value = String(Math.round(comfortPrefs.seatHeightM * 100));
  if (seatHeightValEl) seatHeightValEl.textContent = seatHeightPrefLabel(comfortPrefs.seatHeightM);
  if (textSizeSelect) textSizeSelect.value = String(comfortPrefs.textSize);
  if (languageSelect) languageSelect.value = comfortPrefs.language;
  if (monoBtn) {
    monoBtn.textContent = vrT(comfortPrefs.mono ? 'Mono: On' : 'Mono: Off');
    monoBtn.setAttribute('aria-pressed', String(comfortPrefs.mono));
  }
  if (hapticsBtn) {
    hapticsBtn.textContent = vrT(comfortPrefs.haptics ? 'Vibration: On' : 'Vibration: Off');
    hapticsBtn.setAttribute('aria-pressed', String(comfortPrefs.haptics));
  }
  if (highContrastBtn) {
    highContrastBtn.textContent = vrT(comfortPrefs.highContrast ? 'High contrast: On' : 'High contrast: Off');
    highContrastBtn.setAttribute('aria-pressed', String(comfortPrefs.highContrast));
  }
  if (captionsBtn) {
    captionsBtn.textContent = vrT(comfortPrefs.captions ? 'Captions: On' : 'Captions: Off');
    captionsBtn.setAttribute('aria-pressed', String(comfortPrefs.captions));
  }
  document.documentElement.dataset.highContrast = comfortPrefs.highContrast ? '1' : '0';
  document.documentElement.dataset.textSize = String(comfortPrefs.textSize);
  syncEndingControl();
}
syncComfortControls();

function syncLookControl(cityId = stage.city?.cartridge.id ?? 'world_1'): void {
  if (!lookBtn) return;
  const supported = supportsMuseumArch(cityId);
  lookBtn.hidden = !supported;
  lookBtn.textContent = vrT('City look: {0}', stageLookLabel(stageLook));
  lookBtn.setAttribute('aria-pressed', String(stageLook === 'museum'));
}
syncLookControl('world_1');
lookBtn?.addEventListener('click', () => {
  if (state.starting || state.mode) return;
  const id = stage.city?.cartridge.id ?? CITIES[0].id;
  if (!supportsMuseumArch(id)) return;
  stageLook = toggleStageLook(stageLook);
  saveStageLook(stageLook);
  syncLookControl(id);
  showCity(id);
});
// Page hide & document hidden: write only what the store lacks (SaveSystem.flushIfChanged).
window.addEventListener('pagehide', () => {
  saves.flushIfChanged();
  refreshSaveNotice();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    saves.flushIfChanged();
    refreshSaveNotice();
  } else {
    checkForRemoteErase();
  }
});
window.addEventListener('pageshow', checkForRemoteErase);
window.addEventListener('storage', (event) => {
  if (event.key === null || event.key === QUEST_KEY_PREFIX + SAVE_STORAGE_KEY) checkForRemoteErase();
});

function checkForRemoteErase(): void {
  if (!stage.city || run.belongsToCurrentSave()) return;
  remountAfterErase();
  if (renderer.xr.isPresenting) openHome(false);
}

// Local and remote erases both abandon the previous run before the notice refreshes.
const { setOptionsOpen, eraseBtn, eraseSteps, syncEraseControl, remountAfterErase } = bindQuestControls({
  saves,
  sessionActive: () => state.starting || state.mode !== null,
  refreshSaveNotice,
  setStatus,
  remount: () => {
    cityTransition.reset();
    enteredVrOnce = false;
    intentionallyStartedCity = false;
    rushSaveWriteFailed = false;
    const current = CITIES.find((c) => c.id === stage.city?.cartridge.id) ?? CITIES[0];
    firstRunPauseHint.reset();
    vrCoach.reset();
    if (coachGhostGlove) coachGhostGlove.visible = false;
    mountChoice(current);
  },
});

/** The run's fixed-step clock and its input, paused and resumed together. */
const clock = new PlayClock();
const input = clock.input;
const inputRouter = new InputRouter();
const pinchNeutralPad = new VirtualPad();
let gazeButton: DashButtonId | null = null;
let gazeFlightId = 0;
let gazeFlightTargetId = 0;
let lastFinalePlaying = false;
let gazeFlightTarget: 'views' | 'skip' | null = null;
let gazeFlightCommit: 'views' | 'skip' | null = null;
let gazeFlightSkipLeftSec = 0;
const gazeFace = new THREE.Matrix4();
const gazeOrigin = new THREE.Vector3();
const gazeDirection = new THREE.Vector3();
inputRouter.setPrefs({ hand: comfortPrefs.hand, oneHanded: comfortPrefs.oneHanded });
let lastRouted: RoutedInput = inputRouter.clear();
const headRefScratch: Vec3 = { x: 0, y: 0, z: 0 };
const stickPivotScratch: Vec3 = { x: 0, y: 0, z: 0 };
const leverPivotScratch: Vec3 = { x: 0, y: 0, z: 0 };

// D3: Pre-allocated fingertip & controller-tip poke state for the 4 dash buttons and active overlay cards.
const DASH_POKE_BOUNDS: readonly PokeBounds[] = DASH_BUTTON_ORDER.map((id) => ({
  halfW: DASH_BUTTONS[id].radius,
  halfH: DASH_BUTTONS[id].radius,
  maxDepthM: DASH_BUTTONS[id].pressDepthM,
}));
const dashPokeLeft = DASH_BUTTON_ORDER.map(() => createPokeState());
const dashPokeRight = DASH_BUTTON_ORDER.map(() => createPokeState());
const dashPokeShared = DASH_BUTTON_ORDER.map(() => createSharedButtonPoke());
const dashPokeOwnLeft = createFingerOwnership();
const dashPokeOwnRight = createFingerOwnership();
const dashPokeResLeft = createPokeResult();
const dashPokeResRight = createPokeResult();
const cardPokeLeft = createPokeState();
const cardPokeRight = createPokeState();
const cardPokeOwnLeft = createFingerOwnership();
const cardPokeOwnRight = createFingerOwnership();
const cardPokeShared = createSharedButtonPoke();
const cardPokeResLeft = createPokeResult();
const cardPokeResRight = createPokeResult();
const cardPokePressRes = createCardPokePressResult();
let lastCardMode: typeof overlay.mode = 'none';
let lastCardTab: typeof overlay.settingsTab = 'play';
let lastCardConfirm = false;
let lastCardMore = false;
let lastCardView: typeof overlay.victoryView = 'result';
const pokeWorldTipLeft = new THREE.Vector3();
const pokeWorldTipRight = new THREE.Vector3();
const pokeCabTipLeft = new THREE.Vector3();
const pokeCabTipRight = new THREE.Vector3();
const pokeLocalScratch = { x: 0, y: 0, z: 0 };
const pokeCardLocalXYLeft = { x: 0, y: 0 };
const pokeCardLocalXYRight = { x: 0, y: 0 };
const pokeCardHalfSizeScratch = { halfW: 0, halfH: 0 };
const pokeCardRayScratch: AimRay = { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: -1 } };
let pendingPokeDye = false;
let pendingPokeSurge = false;

// D5: Pre-allocated steering-hand wrist panel facing & poke state (zero per-frame heap allocations).
const wristFacingState = createWristFacingState();
let lastWristAngleDeg: number | null = null;
let lastGapOffered = false;
const wristPokeStates = WRIST_BUTTON_ORDER.map(() => createPokeState());
const wristPokeOwn = createFingerOwnership();
const wristPokeRes = createPokeResult();
const wristPosCabScratch: Vec3 = { x: 0, y: 0, z: 0 };
const wristUpCabScratch: Vec3 = { x: 0, y: 1, z: 0 };
const wristHeadCabScratch: Vec3 = { x: 0, y: 0, z: 0 };
const wristButtonVisuals: { near: boolean; pressed: boolean }[] = WRIST_BUTTON_ORDER.map(() => ({
  near: false,
  pressed: false,
}));
const wristZonePool: { clean: number; sealed: boolean; active: boolean }[] = Array.from({ length: 6 }, () => ({
  clean: 0,
  sealed: false,
  active: false,
}));
const wristZoneActiveList: WristZoneSegment[] = [];
const wristPanelModelScratch: {
  surgeRatio: number;
  surgeReady: boolean;
  zones: readonly WristZoneSegment[];
  buttons: readonly WristButtonVisual[];
  paused: boolean;
  highContrast: boolean;
} = {
  surgeRatio: 0,
  surgeReady: false,
  zones: wristZoneActiveList,
  buttons: wristButtonVisuals,
  paused: false,
  highContrast: false,
};

function resetWristPokeState(): void {
  for (let i = 0; i < WRIST_BUTTON_ORDER.length; i++) {
    resetPokeState(wristPokeStates[i]);
    wristButtonVisuals[i].near = false;
    wristButtonVisuals[i].pressed = false;
  }
  resetFingerOwnership(wristPokeOwn);
}

function resetCardPokeState(): void {
  resetPokeState(cardPokeLeft);
  resetPokeState(cardPokeRight);
  resetFingerOwnership(cardPokeOwnLeft);
  resetFingerOwnership(cardPokeOwnRight);
  cardPokeShared.wasHeld = false;
  cardPokeShared.near = false;
  cardPokeShared.pressed = false;
  cardPokeShared.justPressed = false;
  cardPokeShared.justReleased = false;
  cardPokeShared.depthM = 0;
  resetCardPokePressResult(cardPokePressRes);
}

function resetAllPokeState(): void {
  for (let i = 0; i < DASH_BUTTON_ORDER.length; i++) {
    resetPokeState(dashPokeLeft[i]);
    resetPokeState(dashPokeRight[i]);
    dashPokeShared[i].wasHeld = false;
    dashPokeShared[i].near = false;
    dashPokeShared[i].pressed = false;
    dashPokeShared[i].justPressed = false;
    dashPokeShared[i].justReleased = false;
    dashPokeShared[i].depthM = 0;
  }
  resetFingerOwnership(dashPokeOwnLeft);
  resetFingerOwnership(dashPokeOwnRight);
  resetCardPokeState();
  lastCardMode = 'none';
  lastCardTab = 'play';
  lastCardConfirm = false;
  lastCardMore = false;
  lastCardView = 'result';
  prevTableHandTipLeft = null;
  prevTableHandTipRight = null;
  tableBarOwnsDrive = false;
  tableBarOwnsTool = false;
  resetWristFacingState(wristFacingState);
  resetWristPokeState();
  lastWristAngleDeg = null;
  pendingPokeDye = false;
  pendingPokeSurge = false;
}

function handsActiveIn(routed: RoutedInput): boolean {
  return routed.modality === 'hands' || routed.hands.left.tracked || routed.hands.right.tracked;
}

function computePokeTipWorld(
  side: 'left' | 'right',
  routed: RoutedInput,
  out: THREE.Vector3,
): boolean {
  const hand = side === 'left' ? routed.hands.left : routed.hands.right;
  if (hand.tracked && hand.indexTip.valid) {
    out.set(hand.indexTip.position.x, hand.indexTip.position.y, hand.indexTip.position.z);
    out.applyMatrix4(rig.matrixWorld);
    return true;
  }
  const rp = inputRouter.getPrefs();
  let grip = null;
  if (rp.oneHanded) {
    grip = routed.soloHand === side ? routed.grips.tool : null;
  } else {
    const isTool = side === rp.hand;
    grip = isTool ? routed.grips.tool : routed.grips.drive;
  }
  if (!grip) return false;
  const offsetWorld = TUNING.pokeControllerTipM.value * Math.max(1e-4, rig.scale.x);
  out.set(
    grip.position.x + grip.forward.x * offsetWorld,
    grip.position.y + grip.forward.y * offsetWorld,
    grip.position.z + grip.forward.z * offsetWorld,
  );
  return true;
}
input.drive.base = comfortPrefs.speed;
input.turnMode = comfortPrefs.turnMode;
input.setFullSpeedMode(comfortPrefs.oneHanded ? 'hold' : comfortPrefs.fullSpeed);
let lastControllerCount = 0;
let lastSoloHand: 'left' | 'right' | null = null;
let lastSyncPaused = false;
let needsNeutralOnResume = false;
const controlNamesCtxScratch: { hand: HandPref; oneHanded: boolean; soloHand: 'left' | 'right' | null; inputKind: ControlInputKind } = {
  hand: 'right',
  oneHanded: false,
  soloHand: null,
  inputKind: 'controllers',
};
const inputNowScratch: { -readonly [K in keyof Parameters<typeof nextInputKind>[1]]: Parameters<typeof nextInputKind>[1][K] } = {
  presenting: false,
  modality: 'none',
  hands: false,
  lookAndPinch: false,
};
function formatEnglishSlots(en: string, ...args: (string | number)[]): string {
  return args.length === 0 ? en : en.replace(/\{(\d+)\}/g, (_m, k) => String(args[Number(k)] ?? ''));
}
/** Once a frame, so that what the hints name is what was last in view. */
function noteInputKind(): void {
  inputNowScratch.presenting = renderer.xr.isPresenting;
  inputNowScratch.modality = lastRouted.modality;
  inputNowScratch.hands = handsActiveIn(lastRouted);
  inputNowScratch.lookAndPinch = life.hasSeenTransient;
  controlNamesCtxScratch.inputKind = nextInputKind(controlNamesCtxScratch.inputKind, inputNowScratch);
}
function activeControlNames(): ControlNames {
  const rp = inputRouter.getPrefs();
  controlNamesCtxScratch.hand = rp.hand;
  controlNamesCtxScratch.oneHanded = rp.oneHanded;
  controlNamesCtxScratch.soloHand = lastSoloHand;
  return controlNames(controlNamesCtxScratch);
}
const vrCoach = new VrCoach(pageStorage(), () => run.belongsToCurrentSave());
const coachCtxScratch = { surgeReady: false, nearGap: false };
let coachGhostGlove: THREE.Mesh | null = null;
let lastCoachStep: string | null = null;
/** Q3c.1: dedicated session-life pause state (visibility, startup, exit, awaiting pose) and recenter fade. */
const life = new SessionLife();
const recenterFade = new RecenterFade();
const cityTransition = new CityTransition();
const firstRunPauseHint = new FirstRunPauseHint();
let finaleKeyB = false;
let finaleKeyX = false;
let finaleNeedsRecenter = false;
let homeNeedsRecenter = false;
let prologueNeedsRecenter = false;
let enteredVrOnce = false;
let prevTableHandTipLeft: TableHandButtonId | null = null;
let prevTableHandTipRight: TableHandButtonId | null = null;
let tableBarOwnsDrive = false;
let tableBarOwnsTool = false;
let prevTableHasDriveCtrl = false;
let prevTableHasHands = false;
const homeHandTipsScratch: Array<{ x: number; y: number; z: number }> = [];
const emptyHomeRays: ReadonlyArray<{ origin: Vec3; direction: Vec3 }> = [];
const emptyHomeTips: ReadonlyArray<Vec3> = [];
const prologueLeftHandScratch = createPrologueHand();
const prologueRightHandScratch = createPrologueHand();
const prologueStepCtxScratch: { -readonly [K in keyof Parameters<PrologueWorld['step']>[0]]: Parameters<PrologueWorld['step']>[0][K] } = {
  dt: 0,
  presenting: false,
  viewer: null,
  rays: emptyHomeRays,
  selectPressed: false,
  confirmPressed: false,
  skipPressed: false,
  handTips: emptyHomeTips,
  leftHand: null,
  rightHand: null,
};
const homeInput = new HomeInput();
const overlayCityInfoScratch: { id: string; title?: string; museumMode: boolean } = { id: '', title: undefined, museumMode: false };
const overlayStepLevelsScratch = { a: false, b: false, x: false, y: false, trigger: false, stickY: 0, stickX: 0 };
const overlayStepInputScratch: OverlayStepInput = {
  dt: 0,
  presenting: false,
  away: false,
  reducedMotion: false,
  ray: null,
  levels: overlayStepLevelsScratch,
};
let recenterCount = 0;
let activeSession: XRSession | null = null;
/** True when the last start failed after its session opened: the 'end' that follows keeps the error on the status line. */
let sessionStartFailed = false;
let attachedRefSpace: XRReferenceSpace | null = null;

/** The prewarm under way or last finished: its number, what it came to, and whether it was for a session. */
const PREWARM_DEADLINE_MS = 12_000;
const prewarmRun = {
  gen: 0,
  state: 'idle' as 'idle' | 'running' | PrewarmResult | 'failed',
  presenting: false,
};
const prewarmDeadline = new AwayDeadline(PREWARM_DEADLINE_MS);
const prewarmAssets = new PrewarmAssets<'mouth' | 'props'>();
const prewarmPictures = new PictureWait();
let prewarmFailedCity: MountedCity | null = null;
/** The city Home's Continue has already warmed up a second time. */
let prewarmRetriedCity: MountedCity | null = null;
type PrewarmStageName = 'mouth' | 'props' | 'landmark' | 'plaqueFilm' | 'pictures' | 'cabRelief' | 'cabModels' | 'entityModels' | 'homeEarth' | 'rideKit' | 'compile' | 'uploads';
const testPrewarmTimings = {
  chainGen: 0,
  cityId: '' as string,
  startMs: 0,
  doneMs: null as number | null,
  firstInputMs: null as number | null,
  result: 'idle' as 'idle' | 'running' | PrewarmResult | 'failed',
  stages: {} as Partial<Record<PrewarmStageName, number>>,
};
function testMarkPrewarmStage(gen: number, stageName: PrewarmStageName, elapsedMs: number): void {
  if (!TEST_HOOKS || gen !== prewarmRun.gen) return;
  testPrewarmTimings.stages[stageName] = elapsedMs;
}
function setWarmState(gen: number, next: typeof prewarmRun.state): void {
  if (gen !== prewarmRun.gen) return;
  if (next !== 'running') prewarmDeadline.cancel();
  if (next === 'failed') prewarmFailedCity = stage.city;
  else if (next === 'done') prewarmFailedCity = null;
  if (TEST_HOOKS && next !== 'running' && testPrewarmTimings.result === 'running') {
    testPrewarmTimings.doneMs = performance.now();
    testPrewarmTimings.result = next;
  }
  prewarmRun.state = next;
  syncPause();
}

function syncPause(): void {
  prewarmDeadline.setAway(life.isAway);
  // An ending is watched, not played: it runs on while the controllers are down.
  const systemPaused = (finaleSession.stage === 'idle' ? life.isPaused : life.isAway) || state.contextLost;
  const settingsPaused = overlay.isSettingsPaused;
  const paused = systemPaused || settingsPaused || homeWorld.isActive || prologueWorld.isActive;
  const shouldPauseClock = paused || prewarmRun.state === 'running';
  if (paused) needsNeutralOnResume = true;
  const resumeNeedsNeutral = !shouldPauseClock && clock.isPaused ? needsNeutralOnResume : false;
  if (!shouldPauseClock && clock.isPaused) needsNeutralOnResume = false;
  clock.setPaused(shouldPauseClock, resumeNeedsNeutral);
  finaleSession.setPaused(paused);
  if (paused) {
    placedSound.releaseAll();
    input.releaseAll();
    inputRouter.releaseLatches();
    if (systemPaused) pointerRays.hide();
    scrubFeel.reset();
    flowChain.endChain();
    cabAudio.setFlowWarmth(0);
    lastBitGlints.reset();
    dirtyBinsOffset = 0;
    lastFoamStrokeSec = -Infinity;
    gestures.reset();
    flossStrand.hide();
    cab.assists.cancelGlide();
    haptics.reset();
  } else if (lastSyncPaused) {
    inputRouter.releaseLatches();
  }
  lastSyncPaused = paused;
  // The ending's own score plays through the same gate; the session ducks the city's music under it.
  const live = life.isPresenting && !systemPaused;
  cabAudio.setLive(live);
  cockpitSound.setLive(live);
  if (!live || settingsPaused || finaleSession.isActive) {
    cockpitSound.setHumAllowed(false);
  }
  if (live) {
    soundEngine.setPaused(settingsPaused);
    if (settingsPaused) soundEngine.stopScrub();
  }
}

/** Reads whether the session has a usable controller or tracked hand and pauses or resumes the run for it. */
function isPlayableTableContext(): boolean {
  return (
    renderer.xr.isPresenting &&
    viewSwitch.view === 'table' &&
    !homeWorld.isActive &&
    !prologueWorld.isActive &&
    !finaleSession.isActive &&
    !cityTransition.isActive &&
    stage.city !== null
  );
}

function updateTableSteeringAvailability(routed: RoutedInput): boolean {
  const available = !isPlayableTableContext() || hasTableSteeringRoute(routed, life.hasSeenTransient);
  return life.onTableSteeringAvailability(available);
}

function syncTableSteeringPause(routed: RoutedInput): void {
  if (updateTableSteeringAvailability(routed)) {
    syncPause();
    panelClock = PANEL_REFRESH_SEC;
  }
}

function syncControllerPresence(session: XRSession): void {
  const sources = session.inputSources;
  let transientChanged = false;
  for (let i = 0; i < sources.length; i++) {
    if (classifyInputSource(sources[i]) === 'transient-pointer') {
      transientChanged = life.noteTransientPointer();
      break;
    }
  }
  const steeringChanged = !isPlayableTableContext() ? life.onTableSteeringAvailability(true) : false;
  if (transientChanged || life.onControllerPresence(hasUsableInput(sources)) || steeringChanged) {
    syncPause();
    panelClock = PANEL_REFRESH_SEC;
  }
}

function onReferenceSpaceReset(): void {
  if (TEST_HOOKS) recenterCount++;
  recenterFade.trigger();
  input.releaseAll();
  inputRouter.releaseLatches();
  resetAllPokeState();
  life.onPresentingFrame(false);
  syncPause();
  if (finaleSession.isActive) {
    finaleNeedsRecenter = true;
    gazeFlightTarget = null;
    gazeFlightTargetId = 0;
    gazeFlightCommit = null;
    gazeFlightSkipLeftSec = 0;
  }
  homeNeedsRecenter = homeWorld.isActive;
  prologueNeedsRecenter = prologueWorld.isActive;
  if (homeWorld.isActive) homeWorld.guardInput();
  if (prologueWorld.isActive) prologueWorld.guardInput();
  if (viewSwitch.view === 'cab') {
    cab.needsCalib = true;
    cab.eyeY = null;
    cab.lastSeat = null;
  } else {
    tablePose.needsCalib = true;
  }
}

function detachReferenceSpace(): void {
  if (attachedRefSpace) {
    attachedRefSpace.removeEventListener('reset', onReferenceSpaceReset);
    attachedRefSpace = null;
  }
}

function attachReferenceSpace(space: XRReferenceSpace | null): void {
  detachReferenceSpace();
  if (!space) return;
  attachedRefSpace = space;
  space.addEventListener('reset', onReferenceSpaceReset);
}
const keyboard = new KeyboardControls(window);
/** The mute key (N): the dash says what it did for a moment. */
function toggleMute(): void {
  const muted = !soundEngine.isMuted();
  soundEngine.setMuted(muted);
  muteNoticeText = muted ? 'Sound muted' : 'Sound on';
  muteNoticeLeftSec = 1.5;
  panelClock = PANEL_REFRESH_SEC;
}
// The graphics settings' keyboard preview (no menu yet): G cycles the cab's shader detail (now), V the
// framebuffer scale (from the next session).
window.addEventListener('keydown', (e) => {
  if (renderer.xr.isPresenting && life.isAway) return;
  if (e.code === 'KeyB') finaleKeyB = true;
  if (e.code === 'KeyX') finaleKeyX = true;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = e.target as HTMLElement | null;
  // (In VR the page's own controls are out of sight, and Enter VR still has the focus.)
  if (!renderer.xr.isPresenting && el && typeof el.tagName === 'string' && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName)) return;
  if (e.code === 'KeyG') cab.graphics.detail = nextDetail(cab.graphics.detail);
  else if (e.code === 'KeyV') cab.graphics.framebufferScale = nextFramebufferScale(cab.graphics.framebufferScale);
  else if (e.code === 'KeyN') toggleMute();
  else if (
    e.code === 'Escape' &&
    !(overlay.mode === 'none' && (prologueWorld.isActive || homeWorld.isActive)) &&
    (overlay.mode !== 'victory' || overlay.victoryMoreOpen) &&
    !finaleSession.isPlayingShow &&
    !cityTransition.isActive
  ) {
    overlay.handleEscape();
  } else if (e.code === 'Enter') {
    overlay.handleEnter();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyB') finaleKeyB = false;
  if (e.code === 'KeyX') finaleKeyX = false;
});
// A key let go while another window had the focus never says so.
window.addEventListener('blur', () => {
  finaleKeyB = finaleKeyX = false;
});
const t = (english: string, ...args: (string | number)[]) => vrT(english, ...args);
/** Reduce Motion: a city starts at the table instead of in the cab (cached in its change listener). */
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = reducedMotionQuery.matches;
reducedMotionQuery.addEventListener?.('change', () => {
  reducedMotion = reducedMotionQuery.matches;
  finaleSession?.setReducedMotion(reducedMotion);
  syncEndingControl();
});
/** Test hooks: sim stepping and the render clock can be held (dev and test builds only). */
const held = { sim: false, visuals: false, on: null as string | null, hideFloss: false, hideOverlay: false, throwFrame: false, visualAt: null as number | null, failNextSession: null as string | null, nullViewer: false, forceScrub: false, forceBite: null as number | null };
let extraBudgetGroup: THREE.Group | null = null;
/** The render clock the effects read (seconds); it stands still while the test hook holds the visuals. */
let renderNowSec = 0;
let stepsTaken = 0;
/** Test hooks: the sim steps each recent frame took, and whether the run was paused then. */
const frameLog: { xrFrame: number; steps: number; paused: boolean; timeMs: number; frameDt: number }[] = [];
let lastCommand: unknown = null;
/** Presses the sim has taken, per action (for the test hook). */
const taken = { floss: 0, surge: 0, scan: 0 };
let lastFlossAim: { x: number; z: number } | null = null;
/** The panel redraws its model ten times a second at most, as the flat HUD refreshes. */
const PANEL_REFRESH_SEC = 0.1;
let panelClock = PANEL_REFRESH_SEC;
/** How often the needle's goal and route are worked out (seconds), and the time since they last were. */
const NAV_REFRESH_SEC = 0.1;
let navClock = NAV_REFRESH_SEC;

// The rig is the cameras' parent and carries the board transform: scaled so one room metre spans
// about 64 cartridge units for a 64-unit city. The room (made world, preview camera) hangs from it
// at real size; the XR camera sits at the rig's origin, where the headset's floor origin is.
const rig = new THREE.Group();
rig.name = 'quest-rig';
scene.add(rig);
const room = new THREE.Group();
room.name = 'quest-room';
rig.add(room);
const world = buildMadeWorld(room);
// G2.1: the cab's own sky, beside the table's in the made world's sky (hidden with it in passthrough,
// scaled with it past the skyline); only one of the two is shown.
const cabSky = buildCabSky(undefined, { painted: createPaintedSky(skyMirrorUniforms) });
world.sky.add(cabSky.group);
const panel = new WorldPanel();
room.add(panel.mesh);
// Near plane 5 cm (the cab's dash and pillars are close); far planes in metres.
const xrCamera = new THREE.PerspectiveCamera(70, 1, 0.05, 100);
rig.add(xrCamera);

// ---- Q3a: the cab (docs/quest-cockpit.md) ----
// In the cab the rig puts the calibrated eye on HYDRA-1's seat, turned to the cab's heading, at
// CAB_METRES_PER_UNIT; the room (and its sky) rides along at the reference origin. The cab's own frame
// hangs from the rig at the calibrated eye, so the shell and the dash sit round the seat in metres.
/** The far planes (metres): the table's room, and the cab's street out to the skyline. */
const FAR_TABLE_M = 100;
const FAR_CAB_M = 320;
/** The sky dome is pushed out past the skyline in the cab (it is 40 m round the table). */
const SKY_SCALE_CAB = 6;
/** The preview's seat: an eye 1.2 m over the reference origin, facing −z. */
const PREVIEW_CALIB: CabCalibration = { x: 0, y: 1.2, z: 0, yaw: 0 };
const cabFrame = new THREE.Group();
cabFrame.name = 'quest-cab-frame';
rig.add(cabFrame);
const shell = new CabShell();
shell.controls.setHanded(comfortPrefs.hand === 'left');
cabFrame.add(shell.group);
const dash = new DashPanel(renderer.capabilities.getMaxAnisotropy());
cabFrame.add(dash.group);
const sealFlight = new SealFlight();
cabFrame.add(sealFlight.mesh);
const captionQueue = new CaptionQueue();
const captionStrip = new CaptionStrip(renderer.capabilities.getMaxAnisotropy());
cabFrame.add(captionStrip.mesh);
const wristPanel = new WristPanel(renderer.capabilities.getMaxAnisotropy());
cabFrame.add(wristPanel.mesh);
const flossStrand = new FlossStrand();
cabFrame.add(flossStrand.group);
cabAudio.onCue = (kind, pan) => {
  if (comfortPrefs.captions) {
    captionQueue.raise(kind, pan, renderNowSec);
  }
};
cabAudio.onSilence = () => {
  captionQueue.clear();
  captionStrip.show(null);
};
const overlayCard = new OverlayCard(renderer.capabilities.getMaxAnisotropy());
overlayCard.attachToCab(cabFrame);
const pointerRays = new PointerRayController(scene);
const pointerHitWorldScratch = new THREE.Vector3();
let pointerFramePresenting = false;
let pointerFrameAway = false;
const inspectPointerRay = (ray: UiRay, out: PointerRayTargetHit): void => {
  const hit = overlay.isOpen ? overlayCard.hitTest(ray) : null;
  if (hit) {
    pointerHitWorldScratch
      .set((hit.u - 0.5) * OVERLAY_CARD.width, (0.5 - hit.v) * OVERLAY_CARD.height, 0)
      .applyMatrix4(overlayCard.mesh.matrixWorld);
    out.distanceWorld = Math.hypot(
      pointerHitWorldScratch.x - ray.origin.x,
      pointerHitWorldScratch.y - ray.origin.y,
      pointerHitWorldScratch.z - ray.origin.z,
    );
    out.targetScope =
      overlay.mode === 'victory'
        ? (overlay.victoryMoreOpen ? 11 : 1)
        : overlay.mode === 'settings'
          ? 20 + Math.max(0, SETTINGS_TABS.indexOf(overlay.settingsTab))
          : overlay.mode === 'cities'
            ? 3
            : overlay.mode === 'pause'
              ? (overlay.pauseConfirmRestart ? 41 : 4)
              : 0;
    out.targetIndex = hit.buttonIndex;
    return;
  }
  out.distanceWorld = null;
  out.targetScope = 0;
  out.targetIndex = -1;
};
const onPointerHoverTick = (hand: 'left' | 'right'): void => {
  if (!pointerFramePresenting || pointerFrameAway || !haptics.enabled) return;
  const rp = inputRouter.getPrefs();
  const isToolHand = rp.oneHanded || hand === rp.hand;
  const pad = isToolHand ? controllersScratch.routed.hapticTool : controllersScratch.routed.hapticDrive;
  pulseHoverPad(pad);
};
const pointerStepScratch: PointerRayStepInput = {
  rays: [],
  modality: 'none',
  leadingHand: 'right',
  canPoint: false,
  inFlight: false,
  away: false,
  worldUnitsPerMetre: 1,
  renderOrder: 921,
  hostScene: scene,
  inspectRay: inspectPointerRay,
  onHoverTick: onPointerHoverTick,
};
const overlay = new OverlayController({
  card: overlayCard,
  getPlayableCities: () => PLAYABLE_CITIES,
  getFallbackCityId: () => CITIES[0].id,
  getCurrentCity: (): OverlayCityInfo | null => {
    const c = stage.city;
    if (!c) return null;
    overlayCityInfoScratch.id = c.cartridge.id;
    overlayCityInfoScratch.title = c.cartridge.title;
    overlayCityInfoScratch.museumMode = c.museumMode;
    return overlayCityInfoScratch;
  },
  getComfortPrefs: () => comfortPrefs,
  applyComfortPrefs: (next) => applyComfortPrefs(next),
  getStageLook: () => stageLook,
  toggleAndSaveStageLook: (currentCityId) => {
    stageLook = toggleStageLook(stageLook);
    saveStageLook(stageLook);
    syncLookControl(currentCityId);
  },
  isMuted: () => soundEngine.isMuted(),
  setMuted: (muted) => soundEngine.setMuted(muted),
  getMusicVolume: () => soundEngine.getPrefs().musicVolume,
  setMusicVolume: (vol) => soundEngine.setMusicVolume(vol),
  getSfxVolume: () => soundEngine.getPrefs().sfxVolume,
  setSfxVolume: (vol) => soundEngine.setSfxVolume(vol),
  getMusicSource: () => musicSource(streamMusic, isBrowserOnline()),
  getFinaleViewMode: () => loadFinaleViewMode(reducedMotion),
  setFinaleViewMode: (mode) => {
    saveFinaleViewMode(mode);
    syncEndingControl();
  },
  isReducedMotion: () => reducedMotion,
  getSave: () => saves.getSave(),
  getMolarFinishes: (save) => questMolarFinishes(save),
  rebuildVictoryModel: () => rebuildVictoryModel(),
  isInSanctuary: () => finaleSession.isInSanctuary,
  attachOverlayToActiveView: () => attachOverlayToActiveView(),
  startCityTransition: (cityId, replay = false) => {
    intentionallyStartedCity = true;
    const keepRush = replay && cityId === stage.city?.cartridge.id && activeRunVariant === 'acidRush';
    const nextVariant = keepRush ? 'acidRush' : 'normal';
    if (renderer.xr.isPresenting && nextVariant === 'normal') {
      return cityTransition.start(cityId);
    }
    showCity(cityId, nextVariant);
    return false;
  },
  beginReplayFinale: (ending) => {
    if (!run.report) return false;
    finaleSession.begin({
      report: run.report,
      finishes: questMolarFinishes(saves.getSave()),
      forceKind: ending ? 'ending' : 'city',
    });
    return true;
  },
  exitFinaleKeepVictory: () => {
    if (!finaleSession.isActive) return false;
    // Keep the Victory card alive when switching to Map Room / Cab so the player never loses Victory actions.
    finaleSession.exit(true);
    applyRig();
    return true;
  },
  pressViewToggle: () => {
    if (state.mode !== 'immersive-ar' && viewSwitch.press()) {
      input.holdUntilNeutral();
      inputRouter.releaseLatches();
      gestures.reset();
      flossStrand.hide();
    }
  },
  holdInputNeutral: () => {
    input.holdUntilNeutral();
    inputRouter.releaseLatches();
  },
  resetSeat: () => {
    if (renderer.xr.isPresenting) {
      onReferenceSpaceReset();
    } else {
      cab.calibRaw = { ...PREVIEW_CALIB };
      cab.calib = seatCalibration(cab.calibRaw, comfortPrefs.seatHeightM);
    }
  },
  pulseUiTap: () => {
    haptics.pulseUiTap();
    cockpitSound.tick();
  },
  shouldOfferOneHanded: () => !comfortPrefs.oneHanded && lastControllerCount === 1,
  canSkipTips: () => vrCoach.isActive,
  onSkipTips: () => {
    vrCoach.skip();
    lastCoachStep = null;
    if (coachGhostGlove) coachGhostGlove.visible = false;
  },
  canGoHome: () => true,
  goHome: () => openHome(hasUnfinishedRun()),
  returnToHome: () => {
    if (!homeWorld.isActive) {
      openHome(hasUnfinishedRun());
    } else {
      attachOverlayToActiveView();
    }
  },
  getControlNames: () => activeControlNames(),
  onPauseOpened: () => {
    firstRunPauseHint.dismiss();
  },
  onVictoryStarLand: () => {
    if (renderer.xr.isPresenting && !life.isAway) {
      soundEngine.playSmoothBaskSparkle();
      haptics.pulseStardustTick();
    }
  },
  onStateChange: () => {
    syncPause();
    homeSky.sync();
    panelClock = PANEL_REFRESH_SEC;
  },
});
let testWarmStartMs: number | null = null;
let testWarmActive = false;
let testLastObservedHz: number | null = null;
let testLastTimerPaused = false;
let testFrameTimer: FrameTimer | null = null;
let testTimerStrip: FrameTimerStrip | null = null;
let testTimerPage: FrameTimerPageView | null = null;
let testTimerQueryOn = false;
let lastTimerFooterMs = -Infinity;
let lastTimerFooterWasVictory = false;
if (TEST_HOOKS) {
  testFrameTimer = new FrameTimer();
  testTimerQueryOn = isTimerQueryEnabled(window.location.search);
  if (testTimerQueryOn) {
    testTimerStrip = new FrameTimerStrip(renderer.capabilities.getMaxAnisotropy());
    cabFrame.add(testTimerStrip.mesh);
  }
  testTimerPage = new FrameTimerPageView(testFrameTimer);
}
scene.add(shell.reticle);
scene.add(shell.overlay);
/** Scratch: the seat's eye in cartridge units (the reticle's marker turns to face it). */
const seatEye = new THREE.Vector3();
const seatEyeXZScratch = { x: 0, z: 0 };
// The preview's cab camera sits on the seat eye; dragging looks round.
const cabCamera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, FAR_CAB_M);
cabFrame.add(cabCamera);
const viewSwitch = new ViewSwitch('table');
const placeSession = new PlaceSession({
  gameplayScene: scene,
  rig,
  room,
  cabFrame,
  comfortOverlay: shell.overlay,
  xrCamera,
});
const finaleSession = new FinaleSession({
  renderer,
  gameplayScene: scene,
  rig,
  room,
  cabFrame,
  comfortOverlay: shell.overlay,
  xrCamera,
  place: placeSession,
  overlayCard,
  soundEngine,
  cabAudio,
  haptics,
  isReducedMotion: () => reducedMotion,
  isPassthrough: () => state.mode === 'immersive-ar',
  getControlNames: () => activeControlNames(),
  onEnterSanctuary: () => {
    overlay.enterSanctuary();
    syncVictoryBar();
  },
  onExitSanctuary: () => {
    overlay.exitSanctuary();
  },
  onViewModeChange: () => {
    syncEndingControl();
  },
  sky: { get id() { return cabSky.painted.id; }, cube: cabSky.painted.uniforms.uSky, small: skyMirrorUniforms.uQuestMirror },
});
const tableHandBar = new TableHandBar(renderer.capabilities.getMaxAnisotropy());
rig.add(tableHandBar.mesh);
let intentionallyStartedCity = false;
function hasUnfinishedRun(): boolean {
  return Boolean(intentionallyStartedCity && stage.city && stage.city.session.isRunning() && run.report === null && stage.city.session.getElapsedSec() > 0);
}
const homeWorld = new HomeWorld({
  place: placeSession,
  paint: shell.paint,
  getSave: () => saves.getSave(),
  getFinishes: () => questMolarFinishes(saves.getSave()),
  getReach: () => comfortPrefs.reach,
  isReducedMotion: () => reducedMotion,
  isPassthrough: () => state.mode === 'immersive-ar',
  onTravel: (worldId) => {
    intentionallyStartedCity = true;
    homeWorld.exit();
    applyRig();
    showCity(worldId);
    recenterFade.trigger();
    syncPause();
    panelClock = PANEL_REFRESH_SEC;
  },
  onAcidRush: (worldId) => {
    const choice = CITIES.find((c) => c.id === worldId);
    if (!choice || !run.belongsToCurrentSave() || !canPlayAcidRush(worldId, saves.getSave().worlds)) return;
    intentionallyStartedCity = true;
    mountChoice(choice, 'acidRush');
    recenterFade.trigger();
    syncPause();
    panelClock = PANEL_REFRESH_SEC;
  },
  onOpenSettings: () => {
    overlay.openSettings(0.25, true, 'home');
  },
  onOpenResults: () => {
    overlay.openCitySelector('home');
    attachOverlayToActiveView();
  },
  onContinue: () => {
    intentionallyStartedCity = true;
    homeWorld.exit();
    applyRig();
    // A warm-up that failed, timed out or went on without a file is tried once more, not on every Continue.
    const short = prewarmFailedCity === stage.city || prewarmAssets.anyFallback;
    if (short ? prewarmRetriedCity !== stage.city : prewarmRun.state !== 'done' || !prewarmRun.presenting) {
      if (short) prewarmRetriedCity = stage.city;
      startPrewarm();
    }
    syncPause();
    panelClock = PANEL_REFRESH_SEC;
  },
  onReplayIntro: () => {
    replayingPrologue = true;
    homeWorld.exit();
    openPrologue();
  },
  getShelfStorage: () => pageStorage(),
  pulseUiTap: () => {
    haptics.pulseUiTap();
    cockpitSound.tick();
  },
  maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
});
let replayingPrologue = false;
const prologueWorld = new PrologueWorld({
  place: placeSession,
  paint: shell.paint,
  getReach: () => comfortPrefs.reach,
  isReducedMotion: () => reducedMotion,
  isPassthrough: () => state.mode === 'immersive-ar',
  onComplete: () => {
    const wasReplay = replayingPrologue;
    replayingPrologue = false;
    try {
      const s = saves.getSave();
      s.hasSeenCosmicIntro = true;
      saves.save(s);
    } catch {
      // Save write failure must never trap the player in the prologue.
    }
    prologueWorld.exit();
    openHome(wasReplay && hasUnfinishedRun());
  },
  pulseUiTap: () => {
    haptics.pulseUiTap();
    cockpitSound.tick();
  },
  maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
});
/** Where the first session opens: the prologue once, then Home (a test's `?start=city` opens neither). */
function firstPlace(): SkyPlace | null {
  const override = TEST_HOOKS ? startOverrideFromSearch(window.location.search) : null;
  if (override === 'city') return null;
  return override === 'home' || saves.getSave().hasSeenCosmicIntro ? 'home' : 'prologue';
}
const uploadPlaceSky = (picture: THREE.CubeTexture): void => {
  if (!state.contextLost) renderer.initTexture(picture);
};
/** An erase in another tab forgets the first session in the middle of one; `starting` is a session that has not opened its place yet. */
const homeSky = new HomeSky({
  card: () => overlay.mode,
  presenting: () => renderer.xr.isPresenting,
  inCity: () => (enteredVrOnce || (renderer.xr.isPresenting && !state.starting)) && !homeWorld.isActive && !prologueWorld.isActive,
  upload: uploadPlaceSky,
});
const citySkyPictures = () => [cabSky.painted.uniforms.uSky.value, skyMirrorUniforms.uQuestMirror.value];
const citySky = new CitySkyVeil(cabSky.painted, citySkyPictures, recenterFade, uploadPlaceSky);
/** True while nobody can see the city: the page's preview, another place, or a fully closed fade. */
const cityOutOfView = (): boolean => !renderer.xr.isPresenting || placeSession.holder !== null || recenterFade.level >= 1 || cityTransition.level >= 1;
function openPrologue(): boolean {
  clearPendingWinBreath();
  if (finaleSession.stage !== 'idle') finaleSession.exit();
  if (homeWorld.isActive) homeWorld.exit();
  tableHandBar.setVisible(false);
  const ok = prologueWorld.begin();
  if (ok) {
    life.onTableSteeringAvailability(true);
    prologueNeedsRecenter = renderer.xr.isPresenting;
    skyOnOpening('prologue', prologueWorld, recenterFade, uploadPlaceSky);
    syncPause();
    pointerRays.hide();
    panelClock = PANEL_REFRESH_SEC;
  }
  return ok;
}
function openHome(unfinished = hasUnfinishedRun()): boolean {
  clearPendingWinBreath();
  const ok = homeSky.whileOpening(() => {
    if (finaleSession.stage !== 'idle') finaleSession.exit();
    if (prologueWorld.isActive) prologueWorld.exit();
    tableHandBar.setVisible(false);
    return homeWorld.begin({ hasUnfinishedRun: unfinished });
  });
  if (ok) {
    life.onTableSteeringAvailability(true);
    homeNeedsRecenter = renderer.xr.isPresenting;
    skyOnOpening('home', homeWorld, recenterFade, uploadPlaceSky);
    syncPause();
    pointerRays.hide();
    panelClock = PANEL_REFRESH_SEC;
  }
  return ok;
}
shell.setGlass(comfortPrefs.glass);
const cab = {
  metresPerUnit: CAB_METRES_PER_UNIT,
  calibRaw: { ...PREVIEW_CALIB } as CabCalibration,
  calib: seatCalibration(PREVIEW_CALIB, comfortPrefs.seatHeightM) as CabCalibration,
  /** A session's first cab frame takes the head's pose as the seat (Q3c adds a recenter). */
  needsCalib: false,
  heading: 0,
  eyeY: null as number | null,
  motion: new CabMotion(CAB_METRES_PER_UNIT),
  snapDeg: snapDegreesFor(comfortPrefs.turnMode),
  smoothTurnRate: 0,
  vignette: 0,
  lean: 0,
  pose: null as CabRigPose | null,
  look: { yaw: 0, pitch: -0.22 },
  reticle: null as Reticle | null,
  ray: null as AimRay | null,
  walls: [] as AimWall[],
  /** The help at the gaps between teeth, and the prompt for the nearest one (cabAssists.ts). */
  assists: new CabAssists(),
  /** Q3c.3: narrow-passage detector built from the cartridge's full collision wall set (incl. gum walls). */
  tightSpace: new TightSpaceDetector([]),
  /** The germ that bumped HYDRA-1 during the step being run (`mutans:bumped`), or null. */
  bump: null as { x: number; z: number } | null,
  /** The sim time a germ's knock-back ends (it moves HYDRA-1 on every step until then). */
  knockUntilSec: -Infinity,
  /** The seat last frame and the speed it gave (for the vignette), or null after a fresh seat. */
  lastSeat: null as { x: number; z: number } | null,
  lastSpeedMps: 0,
  /** The graphics settings (xrGraphics.ts): foveation and framebuffer scale for the next session, the cab's detail now. */
  graphics: graphicsForQuality(comfortPrefs.quality) as QuestGraphics,
};

/**
 * Whether the cab may frustum-cull the city: at the shipped scale the rig is unscaled and three.js's XR
 * culling frustum is right; at any other (a test-only comfort scale) it mixes units, as at the table.
 */
function cabCulls(): boolean {
  return cab.metresPerUnit === CAB_METRES_PER_UNIT;
}
/** Test hooks only: the last 600 cab frames, and the last destination the reticle showed (kept after it hides). */
const cabLog = {
  frames: [] as { x: number; z: number; eyeY: number; terrainY: number; clearM: number; level: number }[],
  shown: null as { x: number; z: number } | null,
  /** The cab's arrivals (a zip or a big knock resolved): the last 16, and how many in all this run. */
  arrivals: [] as CabArrival[],
  arrivalCount: 0,
  /** The last 600 XR frames' drawn mid-eye (cartridge units) and its clearance over the terrain under it. */
  drawn: [] as { x: number; y: number; z: number; terrainY: number; clearM: number }[],
  /** Floss presses whose latched destination the step kept, and those it dropped for the smart aim. */
  flossKept: 0,
  flossDropped: 0,
};
/** Test hooks only: the mounds that popped (their cells scrubbed clean while shown), the last 64. */
const q3bLog = {
  moundPops: [] as { cell: number; x: number; z: number; xrFrame: number }[],
  /** Layers hidden by hideLayer, each with the visibility it had when hidden (given back on show). */
  hidden: new Map<string, { objects: THREE.Object3D[]; was: boolean[] }>(),
  /** The one particle slot drawn (soloSpark), or null for all. */
  soloSpark: null as number | null,
  /** The one bristle tuft left out (hideTuft), or null for none. */
  hiddenTuft: null as number | null,
  /** The cab sparks' near fade while sparkNearFade(false) has it off, to give back. */
  sparkFade: null as THREE.Vector2 | null,
};
/** Test hooks only: the merged shell's layers while hidden (the white atlas standing in, the satin index as it was). */
const layerLog = { white: null as THREE.DataTexture | null, bezel: null as Uint16Array | Uint32Array | null };
/** G2.3, test only: the beacons left out, and the ribbon's colour while it is left out (gone from a store build with the hooks). */
let testLayers: { beaconsOff: boolean; ribbon: THREE.Color | null; kerbHalosOff: boolean; crumbPops: number; lightPool: TestLightPool; quietPlaque: boolean; hiddenRim: { kind: 'rings' | 'domes'; index: number } | null; burstLog: { x: number; y: number; z: number; count: number; colorHex: number }[] } | null = null;
if (TEST_HOOKS) {
  testLayers = { beaconsOff: false, ribbon: null, kerbHalosOff: false, crumbPops: 0, lightPool: 'pool', quietPlaque: true, hiddenRim: null, burstLog: [] };
  const origSpawnBurst = stage.entities.spawnBurst.bind(stage.entities);
  stage.entities.spawnBurst = (params) => {
    testLayers!.burstLog.push({ x: params.x, y: params.y, z: params.z, count: params.count, colorHex: params.colorHex });
    if (testLayers!.burstLog.length > 128) testLayers!.burstLog.splice(0, testLayers!.burstLog.length - 128);
    origSpawnBurst(params);
  };
}
/** Test hooks only: the cab parts' own paint while cabPaint() shows another, and what it made for that. */
const paintLog = { originals: new Map<THREE.Mesh, THREE.Material>(), made: [] as { dispose(): void }[] };
/** Test hooks only: what the XR draw had bound, read once on request (a sync read, so never every frame). */
const msaaLog = {
  want: false,
  read: null as { path: string; contextAntialias: boolean | null; layerAntialias: boolean | null; framebuffer: string; samples: number; xrFrame: number } | null,
};
if (TEST_HOOKS) {
  // three.js binds the session's target before render() calls this, so it reads what the eyes draw into.
  scene.onBeforeRender = (r) => {
    if (!msaaLog.want || !r.xr.isPresenting) return;
    msaaLog.want = false;
    const gl = r.getContext() as WebGL2RenderingContext;
    const fb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const session = r.xr.getSession();
    const base = session?.renderState.baseLayer ?? null;
    const layers = (session?.renderState as { layers?: unknown[] } | undefined)?.layers ?? [];
    msaaLog.read = {
      path: layers.length > 0 ? 'projection layer' : base ? 'base layer' : 'none',
      contextAntialias: gl.getContextAttributes()?.antialias ?? null,
      layerAntialias: base ? base.antialias : null,
      framebuffer: fb === null ? 'default' : base && fb === base.framebuffer ? 'the base layer framebuffer' : 'a three.js render target',
      samples: gl.getParameter(gl.SAMPLES) as number,
      xrFrame: state.xrFrames,
    };
  };
}
const drawnEye = new THREE.Vector3();
const drawnEyeR = new THREE.Vector3();

function placeCabCamera(): void {
  cabCamera.rotation.set(cab.look.pitch, cab.look.yaw, 0, 'YXZ');
}
placeCabCamera();
let fit: RigFit | null = null;
/** The rig's height above the made world's floor (0 on local-floor, the eye height on local). */
let rigHeight = 0;
/** Q3c.1: the head calibration the table pose is fitted to (default origin in preview / normal start; updated on table entry or recenter). */
const tablePose = {
  calib: { ...DEFAULT_TABLE_CALIB } as TableCalibration,
  needsCalib: false,
};

/** Where the rig stands in the room: south of the table, looking north; y is the rig height. */
function currentStand(): Vec3 {
  return fit ? standFor(fit, rigHeight) : { x: 0, y: rigHeight, z: TABLE.depth / 2 + 0.45 };
}

/**
 * Places the rig for the mounted city and the current stand, and the room inside it (the table view;
 * in the cab, drawFrame poses the rig on the seat every frame).
 */
function applyRig(): void {
  if (viewSwitch.view === 'cab') return;
  placeSession.withGameplayRig(placeSession.holder ?? 'gameplay', poseTableRig);
}

function poseTableRig(): void {
  const stand = currentStand();
  if (fit) applyRigPose(rig, room, fit, stand, tablePose.calib);
  else {
    rig.rotation.set(0, 0, 0);
    room.position.set(-stand.x, -stand.y, -stand.z);
    room.rotation.set(0, 0, 0);
  }
}

/** The camera the preview draws through: the seat's in the cab, the orbiting one at the table. */
function previewCam(): THREE.PerspectiveCamera {
  return viewSwitch.view === 'cab' ? cabCamera : previewCamera;
}

function applyComfortPrefs(next: QuestComfortPrefs): void {
  const prevLang = comfortPrefs.language;
  const prevQuality = comfortPrefs.quality;
  const prevHand = comfortPrefs.hand;
  const prevOneHanded = comfortPrefs.oneHanded;
  comfortPrefs = { ...next };
  inputRouter.setPrefs({ hand: comfortPrefs.hand, oneHanded: comfortPrefs.oneHanded });
  if (comfortPrefs.hand !== prevHand || comfortPrefs.oneHanded !== prevOneHanded) {
    tableBarOwnsDrive = false;
    tableBarOwnsTool = false;
    pendingPokeDye = false;
    pendingPokeSurge = false;
    input.holdUntilNeutral();
    inputRouter.releaseLatches();
  }
  shell.controls.setHanded(comfortPrefs.hand === 'left');
  input.drive.base = comfortPrefs.speed;
  input.turnMode = comfortPrefs.turnMode;
  input.setFullSpeedMode(comfortPrefs.oneHanded ? 'hold' : comfortPrefs.fullSpeed);
  cab.snapDeg = snapDegreesFor(comfortPrefs.turnMode);
  haptics.enabled = comfortPrefs.haptics;
  soundEngine.setMono(comfortPrefs.mono);
  shell.setGlass(comfortPrefs.glass);
  if (comfortPrefs.vignette === 'off') cab.vignette = 0;
  if (!comfortPrefs.captions) {
    captionQueue.clear();
    captionStrip.show(null);
  }
  if (comfortPrefs.quality !== prevQuality) {
    qualityIsAuto = false;
    const g = graphicsForQuality(comfortPrefs.quality, cab.graphics.foveation);
    cab.graphics.detail = g.detail;
    cab.graphics.framebufferScale = g.framebufferScale;
  }
  cab.calib = seatCalibration(cab.calibRaw, comfortPrefs.seatHeightM);
  saveComfortPrefs(comfortPrefs, pageStorage(), qualityIsAuto ? { omitQuality: true } : undefined);
  syncComfortControls();
  if (overlay.isOpen) attachOverlayToActiveView();
  panelClock = PANEL_REFRESH_SEC;
  if (comfortPrefs.language !== prevLang) {
    void setVrLanguage(comfortPrefs.language);
  }
}

handSelect?.addEventListener('change', () => {
  const v = handSelect.value as HandPref;
  if (v === 'right' || v === 'left') applyComfortPrefs({ ...comfortPrefs, hand: v });
});
oneHandedBtn?.addEventListener('click', () => {
  applyComfortPrefs({ ...comfortPrefs, oneHanded: !comfortPrefs.oneHanded });
});

turnSelect?.addEventListener('change', () => {
  const v = turnSelect.value as TurnMode;
  if (v === 'snap30' || v === 'snap45' || v === 'smooth') applyComfortPrefs({ ...comfortPrefs, turnMode: v });
});
speedSelect?.addEventListener('change', () => {
  const v = speedSelect.value as SpeedPref;
  if (v === 'gentle' || v === 'cruise') applyComfortPrefs({ ...comfortPrefs, speed: v });
});
fullSpeedSelect?.addEventListener('change', () => {
  const v = fullSpeedSelect.value as FullSpeedPref;
  if (v === 'hold' || v === 'toggle') applyComfortPrefs({ ...comfortPrefs, fullSpeed: v });
});
qualitySelect?.addEventListener('change', () => {
  const v = qualitySelect.value as QualityPref;
  if (v === 'standard' || v === 'high') applyComfortPrefs({ ...comfortPrefs, quality: v });
});
seatHeightInput?.addEventListener('input', () => {
  const nextM = sanitizeSeatHeightM(Number(seatHeightInput.value) / 100);
  applyComfortPrefs({ ...comfortPrefs, seatHeightM: nextM });
});
vignetteSelect?.addEventListener('change', () => {
  const v = vignetteSelect.value as VignettePref;
  if (v === 'off' || v === 'normal' || v === 'strong') applyComfortPrefs({ ...comfortPrefs, vignette: v });
});
glassSelect?.addEventListener('change', () => {
  const v = glassSelect.value as GlassPref;
  if (v === 'canopy' || v === 'porthole') applyComfortPrefs({ ...comfortPrefs, glass: v });
});
endingSelect?.addEventListener('change', () => {
  const v = endingSelect.value as FinaleViewMode;
  if (v === 'ride' || v === 'lookouts') {
    saveFinaleViewMode(v);
    syncEndingControl();
  }
});
textSizeSelect?.addEventListener('change', () => {
  const parsed = Number(textSizeSelect.value) as TextSizePref;
  if (parsed === 1 || parsed === 1.2 || parsed === 1.4) applyComfortPrefs({ ...comfortPrefs, textSize: parsed });
});
highContrastBtn?.addEventListener('click', () => {
  applyComfortPrefs({ ...comfortPrefs, highContrast: !comfortPrefs.highContrast });
});
captionsBtn?.addEventListener('click', () => {
  applyComfortPrefs({ ...comfortPrefs, captions: !comfortPrefs.captions });
});
languageSelect?.addEventListener('change', () => {
  const v = languageSelect.value;
  if (v === 'auto' || isCoachLanguage(v)) applyComfortPrefs({ ...comfortPrefs, language: v });
});
monoBtn?.addEventListener('click', () => {
  applyComfortPrefs({ ...comfortPrefs, mono: !comfortPrefs.mono });
});
hapticsBtn?.addEventListener('click', () => {
  applyComfortPrefs({ ...comfortPrefs, haptics: !comfortPrefs.haptics });
});

function tablePanelPos(f: RigFit, city: MountedCity | null): { x: number; y: number; z: number } {
  const p = panelPlacement(f.table, city?.skylineBox ? cartridgeToRoom(f, city.skylineBox.max).y : null);
  if (city?.museumMode) p.x -= 0.26;
  return p;
}

function currentOverlayPlacement(): { x: number; y: number; z: number } {
  const city = stage.city;
  if (!fit) return { x: 0, y: TABLE.height + 0.3, z: -TABLE.depth / 2 };
  return tablePanelPos(fit, city);
}

function attachOverlayToActiveView(): void {
  cardReachLeaveTimer.sec = 0;
  if (homeWorld.isActive && homeWorld.activeScene) {
    overlayCard.attachToHome(homeWorld.anchorObject, reachDistanceM(comfortPrefs.reach, 0.72));
  } else if (viewSwitch.view === 'cab') {
    overlayCard.attachToCab(cabFrame, handsActiveIn(lastRouted), comfortPrefs.reach);
  } else {
    overlayCard.attachToRoom(room, currentOverlayPlacement());
  }
}

function rebuildVictoryModel(): VictoryViewModel | null {
  const report = run.report;
  const city = stage.city;
  if (!report || !city) return null;
  const current = CITIES.find((c) => c.id === city.cartridge.id) ?? { id: city.cartridge.id, label: city.cartridge.title || city.cartridge.id };
  return buildVictoryViewModel(
    report,
    current,
    PLAYABLE_CITIES,
    viewSwitch.view === 'cab',
    state.mode !== 'immersive-ar',
    questMolarFinishes(saves.getSave()),
    true,
    activeControlNames(),
    true,
    flowChain.longest,
  );
}

function syncVictoryBar(): void {
  if (!victoryBar || !victorySummaryEl || !victoryPrimaryBtn || !victorySecondaryBtn) return;
  const vm = rebuildVictoryModel();
  if (!vm || renderer.xr.isPresenting || finaleSession.stage === 'curtain' || finaleSession.isPlayingShow) {
    victoryBar.hidden = true;
    return;
  }
  victoryBar.hidden = false;
  victorySummaryEl.textContent = vrT(
    '{0} — {1} • {2} pts • {3} • {4}',
    vrT(vm.title),
    vrT(vm.gradeLabel),
    vm.scoreText,
    vm.cleanText,
    vm.ionsText,
  );
  const primary = vm.buttons.find((b) => b.id === 'primary');
  const secondary = vm.buttons.find((b) => b.id === 'secondary');
  if (primary) {
    victoryPrimaryBtn.hidden = false;
    victoryPrimaryBtn.textContent = vm.nextDestination
      ? [vrT(primary.label), vrT(vm.nextDestination)].join(' • ')
      : vrT(primary.label);
  } else {
    victoryPrimaryBtn.hidden = true;
  }
  if (secondary) {
    victorySecondaryBtn.hidden = false;
    victorySecondaryBtn.textContent = vrT(secondary.label);
  } else {
    victorySecondaryBtn.hidden = true;
  }
}

victoryPrimaryBtn?.addEventListener('click', () => {
  const vm = rebuildVictoryModel();
  const btn = vm?.buttons.find((b) => b.id === 'primary');
  if (btn) overlay.executeVictoryAction(btn.action);
});
victorySecondaryBtn?.addEventListener('click', () => {
  const vm = rebuildVictoryModel();
  const btn = vm?.buttons.find((b) => b.id === 'secondary');
  if (btn) overlay.executeVictoryAction(btn.action);
});

function applyView(view: View, fromSwitch: boolean): void {
  placeSession.withGameplayRig(placeSession.holder ?? 'gameplay', () => putView(view, fromSwitch));
}

/**
 * Puts a view in place: what is drawn (the cab and dash, or the table and its panel), the sky's size
 * and the far plane, and the input's mode. After a map switch every held control must come back to
 * rest before it acts. Entering the cab seats it on HYDRA-1 (mid-zip, the view waits closed until the
 * zip lands) with the saved heading; in a headset the next frame takes the head as the seat.
 */
function putView(view: View, fromSwitch: boolean): void {
  const inCab = view === 'cab';
  input.setView(view);
  if (fromSwitch) {
    input.holdUntilNeutral();
    inputRouter.releaseLatches();
  }
  stage.setCabView(inCab, cabCulls());
  world.table.visible = !inCab;
  panel.mesh.visible = !inCab && panel.model !== null && !overlay.isOpen;
  dash.group.visible = inCab && dash.model !== null && !overlay.isOpen;
  if (inCab) captionStrip.attachToCab(cabFrame);
  else captionStrip.attachToTable(panel.mesh, 1);
  cabFrame.visible = inCab;
  const museum = stage.city?.museumMode === true;
  world.sky.scale.setScalar(inCab ? SKY_SCALE_CAB : 1);
  world.tableSky.visible = !inCab && !museum;
  cabSky.group.visible = inCab || museum;
  if (!inCab && museum) cabSky.setYaw(0);
  xrCamera.far = inCab ? FAR_CAB_M : FAR_TABLE_M;
  xrCamera.updateProjectionMatrix();
  shell.showReticle(null, seatEye);
  cab.reticle = null;
  cab.ray = null;
  cab.smoothTurnRate = 0;
  cab.assists.reset();
  gestures.reset();
  flossStrand.hide();
  panelClock = PANEL_REFRESH_SEC;
  if (inCab) {
    cab.eyeY = null;
    cab.lastSeat = null;
    cab.needsCalib = renderer.xr.isPresenting;
    if (!renderer.xr.isPresenting) {
      cab.calibRaw = { ...PREVIEW_CALIB };
      cab.calib = seatCalibration(cab.calibRaw, comfortPrefs.seatHeightM);
    }
    const city = stage.city;
    if (city) cab.motion.enter(city.session.probePos, city.session.probeZip !== null);
    input.setCabHeading(cab.heading);
  } else {
    if (!renderer.xr.isPresenting) {
      tablePose.calib = { ...DEFAULT_TABLE_CALIB };
      tablePose.needsCalib = false;
    } else {
      tablePose.needsCalib = true;
    }
    applyRig();
  }
  overlay.onViewPut();
  syncTableSteeringPause(lastRouted);
}

// The preview camera lives in the room too (metres; its near and far planes are in metres).
const previewCamera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 100);
room.add(previewCamera);
const previewTarget = new THREE.Vector3(0, TABLE.height, 0);
const orbit = { yaw: 0, pitch: 0.55, distance: 1.9 };

const lookMatrix = new THREE.Matrix4();

function placePreviewCamera(): void {
  const { yaw, pitch, distance } = orbit;
  previewCamera.position.set(
    previewTarget.x + Math.sin(yaw) * Math.cos(pitch) * distance,
    previewTarget.y + Math.sin(pitch) * distance,
    previewTarget.z + Math.cos(yaw) * Math.cos(pitch) * distance,
  );
  // Aimed in the room's own frame: Object3D.lookAt reads the parent's rotation from its world
  // matrix, which the rig's scale would spoil.
  previewCamera.quaternion.setFromRotationMatrix(lookMatrix.lookAt(previewCamera.position, previewTarget, previewCamera.up));
}
placePreviewCamera();

// A simple drag-to-orbit for looking round the table in the preview.
let drag: { id: number; x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (viewSwitch.view === 'cab') {
    // In the cab, dragging turns the head (never the cab).
    cab.look.yaw -= (e.clientX - drag.x) * 0.005;
    cab.look.pitch = THREE.MathUtils.clamp(cab.look.pitch - (e.clientY - drag.y) * 0.005, -1.2, 1.0);
    drag.x = e.clientX;
    drag.y = e.clientY;
    placeCabCamera();
    return;
  }
  orbit.yaw -= (e.clientX - drag.x) * 0.005;
  orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + (e.clientY - drag.y) * 0.005, 0.1, 1.4);
  drag.x = e.clientX;
  drag.y = e.clientY;
  placePreviewCamera();
});
const endDrag = (e: PointerEvent) => {
  if (drag?.id === e.pointerId) drag = null;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

/** Sizes the canvas and the preview camera to the window. */
function fitPreview(): void {
  previewCamera.aspect = cabCamera.aspect = window.innerWidth / window.innerHeight;
  previewCamera.updateProjectionMatrix();
  cabCamera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}

window.addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return; // the session owns the size while presenting
  fitPreview();
});

// three.js puts back the size from before the session in its own end handler, then fires
// 'sessionend'; the window may have changed meanwhile, so fit it again after that.
renderer.xr.addEventListener('sessionend', fitPreview);
// three.js says a session is over only now: the report's page buttons come back with the page.
renderer.xr.addEventListener('sessionend', () => syncVictoryBar());

// The browser can take the GPU away (memory pressure, a driver reset). three.js stops drawing and
// rebuilds on restore; the page says what is happening and the loop carries on afterwards.
canvas.addEventListener('webglcontextlost', () => {
  prewarmDeadline.cancel();
  if (state.contextLost) return;
  state.statusBeforeLoss = state.lastStatusEnglish;
  statusLine.textContent = vrT(GRAPHICS_PAUSED);
  state.contextLost = true;
  life.onPresentingFrame(false);
  syncPause();
});
canvas.addEventListener('webglcontextrestored', () => {
  if (!state.contextLost) return;
  state.contextLost = false;
  syncPause();
  // Re-upload the plaque grid and the entity textures, as SceneManager does on restore (414-418).
  stage.city?.enamel.markTextureNeedsUpdate();
  stage.entities.markTexturesNeedsUpdate();
  markRideKitTexturesDirty();
  pointerRays.fadeTexture.needsUpdate = true;
  setStatus(state.statusBeforeLoss);
  startPrewarm();
});

function refreshButtons(): void {
  // Erase Save waits on the 2D page: none while a session starts or runs.
  const inSession = state.starting || state.mode !== null;
  if (eraseBtn) eraseBtn.disabled = inSession;
  if (inSession) eraseSteps.putBack();
  const model = buttonModel(state.support, state.mode, state.starting);
  for (const [button, s] of [
    [vrButton, model.vr],
    [arButton, model.ar],
  ] as const) {
    button.hidden = !s.visible;
    button.disabled = !s.enabled;
    button.textContent = vrT(s.label);
  }
}

/** Passthrough shows the room: no sky, transparent clear. The made world returns afterwards. */
function applyLook(mode: QuestMode | null): void {
  const passthrough = mode === 'immersive-ar';
  world.sky.visible = !passthrough;
  tableHandBar.setPassthrough(passthrough);
  renderer.setClearColor(PREVIEW_CLEAR, passthrough ? 0 : 1);
}

async function startSession(mode: QuestMode): Promise<void> {
  const xr = navigator.xr;
  if (!xr || state.starting || state.mode) return;
  state.starting = true;
  state.lastError = null;
  sessionStartFailed = false;
  setOptionsOpen(false);
  life.onStartRequest();
  syncPause();
  refreshButtons();
  setStatus(mode === 'immersive-vr' ? 'Starting VR…' : 'Starting passthrough…');
  let session: XRSession | null = null;
  try {
    if (TEST_HOOKS) {
      if (held.failNextSession !== null) {
        const errName = held.failNextSession;
        held.failNextSession = null;
        throw new DOMException('Injected requestSession rejection', errName);
      }
    }
    // Requested straight from the click, so the browser sees the user gesture.
    session = await xr.requestSession(mode, sessionInit());
    const started = session;
    activeSession = started;
    life.onSessionCreated(started.visibilityState as SessionVisibility);
    syncPause();
    // From here on an 'end' event always follows, and onSessionEnd tidies up.
    const events = new AbortController();
    const eventOptions = { signal: events.signal };
    started.addEventListener(
      'end',
      () => {
        events.abort();
        onSessionEnd(started);
      },
      { once: true },
    );
    // The headset's system menu or taking it off: the run pauses, and picks up with no time jump.
    started.addEventListener('visibilitychange', () => {
      if (activeSession !== started) return;
      life.onVisibilityChange(started.visibilityState as SessionVisibility);
      if (started.visibilityState !== 'visible') {
        homeWorld.guardInput();
        prologueWorld.guardInput();
        inputRouter.clearHeadPose();
        pointerRays.hide();
        gazeFlightTarget = null;
        gazeFlightTargetId = 0;
        gazeFlightCommit = null;
        gazeFlightSkipLeftSec = 0;
        saves.flushIfChanged();
        refreshSaveNotice();
      }
      if (TEST_HOOKS && started.visibilityState !== 'visible') testFrameTimer?.pause();
      syncPause();
      if (started.visibilityState === 'visible') cabAudio.resumeIfNeeded();
      panelClock = PANEL_REFRESH_SEC;
    }, eventOptions);
    // Recover AudioContext cleanly on controller gesture if Meta OS transiently suspended audio.
    const onXrGesture = () => {
      if (activeSession === started) cabAudio.resumeIfNeeded();
    };
    // J1: Forward transient-pointer selectstart/select/selectend (Vision Pro look-and-pinch) into InputRouter.
    const pinchHandPosScratch = { x: 0, y: 0, z: 0 };
    const pinchAimScratch = { x: 0, z: 0 };
    const pinchClassify = (ray: { readonly origin: { x: number; y: number; z: number }; readonly direction: { x: number; y: number; z: number } } | null): PinchKind => {
      gazeButton = null;
      gazeFlightTarget = null;
      gazeFlightTargetId = 0;
      if (ray && finaleSession.isActive && finaleSession.isPlayingShow) {
        const pill = finaleSession.hitTestPill(ray);
        if (pill) {
          gazeFlightTarget = pill;
          gazeFlightTargetId = gazeFlightId;
          return 'card';
        }
        return 'free';
      }
      if (ray && !overlay.isOpen && !homeWorld.isActive && !prologueWorld.isActive && !finaleSession.isActive) {
        if (viewSwitch.view === 'table') {
          if (tableHandBar.hitTestRay(ray)) return 'card';
        } else {
          cabFrame.updateWorldMatrix(true, false);
          for (const id of DASH_BUTTON_ORDER) {
            gazeFace.copy(cabFrame.matrixWorld).invert().premultiply(dashButtonInvFaceMatrix(id));
            gazeOrigin.set(ray.origin.x, ray.origin.y, ray.origin.z).applyMatrix4(gazeFace);
            gazeDirection.set(ray.direction.x, ray.direction.y, ray.direction.z).transformDirection(gazeFace);
            if (gazeDirection.z >= -1e-6 || gazeOrigin.z <= 0) continue;
            const t = -gazeOrigin.z / gazeDirection.z;
            if (Math.hypot(gazeOrigin.x + t * gazeDirection.x, gazeOrigin.y + t * gazeDirection.y) <= DASH_BUTTONS[id].radius) {
              gazeButton = id;
              break;
            }
          }
          gazeOrigin.setScalar(0);
          gazeDirection.setScalar(0);
          gazeFace.identity();
          if (gazeButton) return 'card';
        }
      }
      if (ray && overlay.isOpen && overlayCard.hitTest(ray)) return 'card';
      if (ray && ((homeWorld.isActive && homeWorld.hitTestTarget(ray)) || (prologueWorld.isActive && prologueWorld.hitTestTarget(ray)))) return 'card';
      if (ray && !homeWorld.isActive && !prologueWorld.isActive && !overlay.isOpen && flossOffered(cab.reticle, cab.assists.guidance)) {
        if (cab.reticle?.shown) return 'gap';
        const c = stage.city?.cartridge;
        const entry = cab.assists.guidance?.mouth.entry;
        if (c && entry && stage.city) {
          const hit = aimOnBoardFromRay(ray, stage.city.session.probeY, c.worldWidth, c.worldDepth, pinchAimScratch);
          if (hit && Math.hypot(hit.x - entry.x, hit.z - entry.z) <= 2.5) return 'gap';
        }
      }
      return 'free';
    };
    const onXrSelectStart = (ev: XRInputSourceEvent) => {
      if (activeSession !== started) return;
      cabAudio.resumeIfNeeded();
      if (classifyInputSource(ev.inputSource) !== 'transient-pointer') return;
      if (life.noteTransientPointer()) {
        syncPause();
        panelClock = PANEL_REFRESH_SEC;
      }
      rig.updateMatrixWorld();
      const space = renderer.xr.getReferenceSpace();
      const pose = space && ev.inputSource.targetRaySpace ? ev.frame.getPose(ev.inputSource.targetRaySpace, space)?.transform.matrix ?? null : null;
      const grip = space && ev.inputSource.gripSpace ? ev.frame.getPose(ev.inputSource.gripSpace, space)?.transform.matrix ?? null : null;
      const pos = grip
        ? ((pinchHandPosScratch.x = grip[12]), (pinchHandPosScratch.y = grip[13]), (pinchHandPosScratch.z = grip[14]), pinchHandPosScratch)
        : null;
      inputRouter.pinch.onSelectStart(ev.inputSource, pose, rig.matrixWorld.elements, pos, performance.now() / 1000, pinchClassify);
      pinchHandPosScratch.x = pinchHandPosScratch.y = pinchHandPosScratch.z = 0;
    };
    const onXrSelect = (ev: XRInputSourceEvent) => {
      if (activeSession !== started) return;
      if (classifyInputSource(ev.inputSource) !== 'transient-pointer') return;
      inputRouter.pinch.onSelect(ev.inputSource);
    };
    const onXrSelectEnd = (ev: XRInputSourceEvent) => {
      if (activeSession !== started) return;
      if (classifyInputSource(ev.inputSource) !== 'transient-pointer') return;
      const wasPrimary = inputRouter.pinch.primarySource === ev.inputSource;
      inputRouter.pinch.onSelectEnd(ev.inputSource, performance.now() / 1000);
      if (wasPrimary && !inputRouter.pinch.cardReleasePulse) {
        gazeFlightTarget = null;
        gazeFlightTargetId = 0;
      }
    };
    started.addEventListener('selectstart', onXrSelectStart, eventOptions);
    started.addEventListener('select', onXrSelect, eventOptions);
    started.addEventListener('selectend', onXrSelectEnd, eventOptions);
    started.addEventListener('squeezestart', onXrGesture, eventOptions);
    // Controllers put down (the headset switches to hands) or picked up again: the run pauses at once
    // with held controls let go, the panel asks for the controllers after a moment, and a controller's
    // return resumes once every held control is back at rest.
    started.addEventListener(
      'inputsourceschange',
      () => {
        if (activeSession !== started) return;
        syncControllerPresence(started);
      },
      eventOptions,
    );
    state.mode = mode;
    // The XR frame's clock replaces window rAF's: count from zero, holding nothing.
    clock.restart();
    const space = referenceSpaceFor(started.enabledFeatures);
    renderer.xr.setReferenceSpaceType(space.type);
    rigHeight = space.rigHeight;
    // Q3c.1 re-entry view policy: passthrough and Reduce Motion select the table; normal VR keeps the
    // player's current view (cab stays cab with preserved heading and live WorldSession; table stays table).
    const targetView = reentryView(viewSwitch.view, reducedMotion, mode);
    if (targetView !== viewSwitch.view) {
      viewSwitch.set(targetView);
      applyView(targetView, false);
    } else if (targetView === 'cab') {
      cab.needsCalib = true;
      cab.eyeY = null;
      cab.lastSeat = null;
      if (stage.city) cab.motion.enter(stage.city.session.probePos, stage.city.session.probeZip !== null);
      input.setCabHeading(cab.heading);
    }
    if (viewSwitch.view === 'table') {
      tablePose.needsCalib = true;
      applyRig();
    }
    // Back in the middle of an ending, or at its report: it is set round the player where they sit now.
    if (finaleSession.isActive) {
      recenterFade.trigger();
      finaleNeedsRecenter = true;
    }
    applyLook(mode);
    // The framebuffer scale and foveation go to three.js before the session: it builds the layer with them.
    await beginXrSession(renderer.xr, started, cab.graphics);
    // The session may have ended while three.js was setting up (headset taken off, system menu).
    if (renderer.xr.getSession() === started && activeSession === started && state.mode === mode) {
      void requestTargetFrameRate(started, TUNING.targetFrameRateHz.value);
      if (TEST_HOOKS && testFrameTimer) {
        testWarmStartMs = null;
        testWarmActive = false;
        testLastObservedHz = null;
        testLastTimerPaused = false;
        testFrameTimer.beginXrRun();
        testTimerPage?.refresh(performance.now(), true, testTimerQueryOn, true);
      }
      attachReferenceSpace(renderer.xr.getReferenceSpace());
      life.onSessionReady();
      homeNeedsRecenter = homeWorld.isActive;
      prologueNeedsRecenter = prologueWorld.isActive;
      syncControllerPresence(started);
      if (!enteredVrOnce) {
        enteredVrOnce = true;
        const place = firstPlace();
        if (place && !finaleSession.isActive) {
          if (place === 'home') openHome(false);
          else openPrologue();
        }
      }
      syncPause();
      // The session's own target and cameras now exist: warm the city against them unless Home/Prologue holds the rig.
      if (!homeWorld.isActive && !prologueWorld.isActive) startPrewarm();
      setStatus(mode === 'immersive-vr' ? 'In VR.' : 'In passthrough.');
    }
  } catch (err) {
    if (session) {
      // Never leave a session open that the page cannot draw into. If it has already ended, its
      // 'end' event has run onSessionEnd and end() rejects harmlessly.
      sessionStartFailed = true;
      report(err);
      session.end().catch(() => undefined);
    } else {
      life.onStartFailed();
      syncPause();
      report(err);
      state.mode = null;
      applyLook(null);
    }
  } finally {
    state.starting = false;
    refreshButtons();
  }
}

function onSessionEnd(ended?: XRSession): void {
  if (ended && activeSession && ended !== activeSession) return;
  // Only a start that failed keeps its error on the status line. A problem reported earlier in a
  // session that then ran on (a frame that threw, a city that would not mount) has had its say, and
  // this exit shows the paused-run line as any other does.
  const hadError = sessionStartFailed;
  activeSession = null;
  detachReferenceSpace();
  recenterFade.reset();
  if (viewSwitch.switching) viewSwitch.set(viewSwitch.view);
  state.mode = null;
  // Q3c.1: ending a session parks the live run in its own exited pause state (same WorldSession, rescue
  // clock, zip and cab heading kept) while the desktop preview keeps rendering.
  life.onSessionEnd();
  if (TEST_HOOKS && testFrameTimer) {
    testWarmActive = false;
    testFrameTimer.endXrRun();
    testTimerPage?.refresh(performance.now(), false, testTimerQueryOn, true);
  }
  inputRouter.resetSession();
  gazeFlightTarget = null;
  gazeFlightTargetId = 0;
  gazeFlightCommit = null;
  gazeFlightSkipLeftSec = 0;
  resetAllPokeState();
  pointerRays.hide();
  syncPause();
  clock.restart();
  rigHeight = 0;
  finaleNeedsRecenter = false;
  homeNeedsRecenter = false;
  prologueNeedsRecenter = false;
  tableHandBar.setVisible(false);
  // Back in the preview, the cab's and table's calibration return to preview defaults (cab.heading kept).
  if (finaleSession.isActive) {
    finaleSession.recenter({ x: 0, y: 1.45, z: 0, yaw: 0 });
  }
  if (homeWorld.isActive) {
    homeWorld.recenter({ x: 0, y: 1.45, z: 0, yaw: 0 });
  }
  if (prologueWorld.isActive) {
    prologueWorld.recenter({ x: 0, y: 1.45, z: 0, yaw: 0 });
  }
  const abortedTransition = cityTransition.isActive;
  cityTransition.reset();
  overlay.onSessionEnd(abortedTransition);
  homeSky.sync();
  cab.calibRaw = { ...PREVIEW_CALIB };
  cab.calib = seatCalibration(cab.calibRaw, comfortPrefs.seatHeightM);
  cab.needsCalib = false;
  cab.eyeY = null;
  cab.lastSeat = null;
  tablePose.calib = { ...DEFAULT_TABLE_CALIB };
  tablePose.needsCalib = false;
  applyRig();
  applyLook(null);
  panelClock = PANEL_REFRESH_SEC;
  if (!hadError) setStatus(exitedStatus(state.support));
  refreshButtons();
  syncVictoryBar();
}

function onButton(mode: QuestMode): void {
  if (state.mode === mode) {
    renderer.xr.getSession()?.end().catch(report);
    return;
  }
  // startSession would refuse this click (no WebXR, or a session starting or running): leave audio parked.
  if (!navigator.xr || state.starting || state.mode) return;
  // G4.1: unlock Web Audio synchronously inside the trusted click before the first `await`.
  // Playback stays gated silent until entry succeeds and a visible posed frame opens the live-run gate.
  cabAudio.unlockOnGesture();
  void startSession(mode);
}
vrButton.addEventListener('click', () => onButton('immersive-vr'));
arButton.addEventListener('click', () => onButton('immersive-ar'));

// The city picker (preview only; choosing a city in the headset comes with Home, Q9). Development and
// test builds also list a made-up future city with no skyline drawing.
const cityPicker = document.getElementById('quest-city') as HTMLSelectElement;
const CITIES = cityChoices();
/** The campaign, bonuses and Pulp Rescue shown inside the in-VR All-Cities selector (excludes synthetic test cities). */
const PLAYABLE_CITIES = CITIES.slice();
if (TEST_HOOKS) {
  CITIES.push(cityChoice(FUTURE_CITY.id, FUTURE_CITY));
  registerTestRoute(FUTURE_CITY.id, FUTURE_CITY_ROUTE);
}
function cityOptionLabel(c: { label: string; id: string }): string {
  const title = vrT(c.label);
  return c.id === 'world_7' ? [vrT(cityThemeForWorld(c.id).shortCity), title].join(' • ') : title;
}
for (const c of CITIES) cityPicker.add(new Option(cityOptionLabel(c), c.id));
function syncCityPickerOptions(): void {
  for (let i = 0; i < cityPicker.options.length; i++) {
    const opt = cityPicker.options[i];
    const found = CITIES.find((c) => c.id === opt.value);
    if (found) opt.textContent = cityOptionLabel(found);
  }
}

/**
 * Mounts a city (disposing the last one), sizes the table and fits the rig to it, frames the preview
 * on it and compiles its shaders now, so its first frame (in the headset too) does not hitch. A city
 * that fails to build leaves the last one, its fit and the picker as they were; a failed prewarm
 * after a good mount keeps the new city, its fit and the picker.
 */
function showCity(id: string, variant: 'normal' | 'acidRush' = 'normal'): void {
  const choice = CITIES.find((c) => c.id === id);
  if (!choice && variant === 'acidRush') return;
  mountChoice(choice ?? CITIES[0], variant);
}

let activeRunVariant: 'normal' | 'acidRush' = 'normal';
let pendingWinReport: QuestMissionReport | null = null;
let pendingWinBreathLeftSec = 0;
function clearPendingWinBreath(): void {
  pendingWinReport = null;
  pendingWinBreathLeftSec = 0;
}

/** Tests only: the plain gradient that a painted sky covers, for the checks of the gradient's own colours. */
let testPlainSky = false;
/** The mounted city's painted sky; none in the museum look, which has its own hall. */
function showPaintedSky(): void {
  const city = stage.city;
  void cabSky.painted.show(!city || city.museumMode || testPlainSky ? null : city.cartridge.hostId);
}
function mountChoice(choice: (typeof CITIES)[number], variant: 'normal' | 'acidRush' = 'normal'): void {
  // Recheck even on replay, which bypasses the Home confirmation card.
  saves.refreshFromStorage();
  if (variant === 'acidRush' && !canPlayAcidRush(choice.id, saves.getSave().worlds)) return;
  clearPendingWinBreath();
  finaleNeedsRecenter = false;
  homeNeedsRecenter = false;
  prologueNeedsRecenter = false;
  finaleSession.exit();
  homeWorld.exit();
  prologueWorld.exit();
  tableHandBar.setVisible(false);
  let city: MountedCity;
  try {
    stage.stageLook = stageLook;
    city =
      variant === 'acidRush'
        ? stage.mount(choice.cartridge, saves.getSave(), stageLook, acidRushCartridge, true)
        : stage.mount(choice.cartridge, saves.getSave());
  } catch (err) {
    report(err);
    cityPicker.value = stage.city?.cartridge.id ?? '';
    return;
  }
  activeRunVariant = variant;
  prewarmFailedCity = null;
  // The new city is mounted: fit the table and rig to it at once, so nothing after can leave them stale.
  fit = fitTable(city.boardBox, TABLE.height, city.museumMode ? 1.3 : DRAWN_ACROSS_M);
  world.sizeTable(fit.table.width, fit.table.depth);
  applyRig();
  // Its run writes to the Quest save from now on (one subscription per run), and starts from rest.
  const session = city.session;
  run.attach(city.bus, city.cartridge, () => session.getElapsedSec(), variant, variant === 'acidRush'
    ? (report) => {
        const result = recordRushBest(pageStorage(), report.worldId, session.getElapsedSec(), report.breakdown.totalScore);
        report.rushSaveFailed = !result.stored;
        rushSaveWriteFailed = !result.stored;
        refreshSaveNotice();
      }
    : undefined, session.overdriveActive, onReportReady);
  cabAudio.attach(city.bus, session, city.mode, city.cartridge.id);
  // Recordings follow flight order, including the extra journeys. Only the campaign can trigger the Grand Ending.
  const flightIndex = QUEST_FLIGHT_WORLD_IDS.indexOf(city.cartridge.id);
  if (flightIndex >= 0) {
    soundEngine.preloadFinaleTrack(flightIndex);
    if (
      flightIndex < QUEST_CAMPAIGN_WORLD_IDS.length &&
      questMolarFinishes(saves.getSave()).filter((f) => f === 'empty').length <= 1
    ) {
      soundEngine.preloadFinaleTrack(-1);
    }
  }
  scrubFeel.reset();
  flowChain.reset();
  cabAudio.setFlowWarmth(0);
  lastBitGlints.reset();
  dirtyBinsOffset = 0;
  lastFoamStrokeSec = -Infinity;
  foamStrokePhase = 0;
  gestures.reset();
  flossStrand.hide();
  wayfinder = new CityWayfinder(city.cartridge);
  wayfinder.updateFrom(session.probePos.x, session.probePos.z, true);
  dirtyCache.mount(session.grid, city.cartridge.districts, true, wayfinder.regionOfFn);
  dirtyCacheDistrictCursor = 0;
  lastGoal = null;
  lastGoalBinId = null;
  lastRouteValid = false;
  navClock = NAV_REFRESH_SEC;
  lastWalkingRegion = wayfinder.regionAt(session.probePos.x, session.probePos.z, 1.5);
  lastDistrictIdx = zoneIndexAt(session.probePos.x, session.probePos.z, city.cartridge.districts);
  gateBeaconSuppressedUntilMs = 0;
  shell.lamps.setSynergy(session.scoring.getSynergyMultiplier());
  shell.lamps.setJourneyLight(session.hydraII ? cityThemeForWorld(city.cartridge.id).accentCss : null);
  resetAllPokeState();
  gazeFlightTarget = null;
  gazeFlightTargetId = 0;
  gazeFlightCommit = null;
  gazeFlightSkipLeftSec = 0;
  overlay.reset();
  homeSky.sync();
  pointerRays.hide();
  sealNoticeText = null;
  sealNoticeLeftSec = 0;
  sealFlight.clear();
  // Keep the first sight of the city still. The arrival line shares the existing single goal slot.
  crossingNoticeText = session.hydraII ? cityThemeForWorld(city.cartridge.id).shortCity : null;
  crossingNoticeLeftSec = session.hydraII ? 1.8 : 0;
  crossingNoticeAccent = 'default';
  zipReadyWasShown = false;
  haptics.reset();
  life.onNewRun();
  updateTableSteeringAvailability(lastRouted);
  syncPause();
  clock.restart();
  if (renderer.xr.isPresenting) {
    input.holdUntilNeutral();
    inputRouter.releaseLatches();
  }
  recenterFade.reset();
  tablePose.calib = { ...DEFAULT_TABLE_CALIB };
  tablePose.needsCalib = false;
  // The cab: parked on HYDRA-1's start, facing its heading (in normal motion; the table under Reduce
  // Motion or in passthrough).
  cab.walls = aimWalls(city.cartridge);
  cab.assists.mount(city.cartridge, solidCabWalls(city.cartridge));
  cab.smoothTurnRate = 0;
  cab.tightSpace = TightSpaceDetector.forCartridge(city.cartridge);
  input.resetTightSpace(cab.tightSpace.reset(session.probePos));
  syncLookControl(city.cartridge.id);
  shell.setCity(city.museumMode ? MUSEUM_GALLERY_SKY.cabTintHex : city.cartridge.palette.skyHorizonHex);
  cabSky.setMuseumGallery(city.museumMode, city.cartridge.palette.skyHorizonHex, skyTimeFor(city.cartridge.hostId));
  showPaintedSky();
  cab.heading = startHeadingFor(city.cartridge);
  // The brush starts straight ahead of the pilot, as after every turn: in Tokyo it began 55 degrees to the
  // left, half behind the pillar.
  session.probeFacingRad = cab.heading;
  cab.motion = new CabMotion(cab.metresPerUnit);
  if (TEST_HOOKS) {
    cabLog.frames.length = 0;
    cabLog.drawn.length = 0;
    cabLog.shown = null;
    cabLog.arrivals.length = 0;
    cabLog.arrivalCount = 0;
    cabLog.flossKept = cabLog.flossDropped = 0;
  }
  cab.bump = null;
  cab.knockUntilSec = -Infinity;
  // H4: mount first-city VR coach (world_1 ARCADE only, never after completion or skip).
  const cityCompleted = Boolean(saves.getSave().worlds[city.cartridge.id]?.completed);
  vrCoach.mount(vrCoachApplies(city.cartridge.id, city.mode, cityCompleted, vrCoach.isDone || loadCoachDone(pageStorage())));
  lastCoachStep = null;
  if (coachGhostGlove) coachGhostGlove.visible = false;
  city.bus.on('actuator:scrub', (p) => {
    const ev = coachEventFor('actuator:scrub', p);
    if (ev) vrCoach.see(ev);
  });
  city.bus.on('disclose:pulsed', () => {
    const ev = coachEventFor('disclose:pulsed');
    if (ev) vrCoach.see(ev);
    cabAudio.playMomentCue('dyeScan');
    if (renderer.xr.isPresenting) haptics.pulseDyeScan(reducedMotion);
  });
  // Zone sealed: celebratory haptics, a 2.8 s gold dash banner, and stars that fly into the zone's segment
  // of the dash; the gold hood/star flash answers as they land (at once when none fly).
  city.bus.on('district:sealed', ({ districtIdx, districtName }) => {
    const ev = coachEventFor('district:sealed');
    if (ev) vrCoach.see(ev);
    cabAudio.playMomentCue('zoneSeal');
    if (renderer.xr.isPresenting) haptics.pulseZoneSeal(reducedMotion);
    const total = city.cartridge.districts.length;
    const sealedCount = city.session.sealedDistricts.filter(Boolean).length;
    const flies = viewSwitch.view === 'cab' && !overlay.isOpen && !reducedMotion && sealedCount < total;
    if (!flies || !sealFlight.launch(districtIdx, dash)) {
      sealFlight.clear();
      shell.lamps.flashSeal(renderNowSec);
    }
    sealNoticeText = `★ ${districtName} Sealed! (${sealedCount}/${total})`;
    sealNoticeLeftSec = 2.8;
    panelClock = PANEL_REFRESH_SEC;
  });
  city.bus.on('site:restored', (e) => {
    const ev = coachEventFor('site:restored');
    if (ev) vrCoach.see(ev);
    const siteIdx = city.session.sites.findIndex((s) => s.id === e.siteId);
    stage.onSiteRestored(siteIdx, e.pos.x, e.pos.z, renderNowSec, reducedMotion);
    if (renderer.xr.isPresenting) haptics.pulseSiteRestored();
  });
  city.bus.on('floss:sliced', ({ zipped }) => {
    if (zipped) {
      const ev = coachEventFor('floss:sliced');
      if (ev) vrCoach.see(ev);
    }
    if (renderer.xr.isPresenting) haptics.pulseFloss(zipped);
  });
  city.bus.on('rinse:surged', () => {
    const ev = coachEventFor('rinse:surged');
    if (ev) vrCoach.see(ev);
    cabAudio.playMomentCue('surge');
    if (renderer.xr.isPresenting) haptics.pulseRinse(reducedMotion);
  });
  function onReportReady(): void {
    // Settlement may finish after the player switched cities or erased the run.
    if (stage.city !== city || !run.report) return;
    if (run.report.saveFailed) {
      saveWriteFailed = true;
      refreshSaveNotice();
    }
    vrCoach.finish();
    lastCoachStep = null;
    if (coachGhostGlove) coachGhostGlove.visible = false;
    if (run.report.won) {
      cabAudio.playMomentCue('cityWon');
      if (renderer.xr.isPresenting) haptics.pulseVictory(reducedMotion);
    }
    if (run.report) {
      const report = run.report;
      const isRush = activeRunVariant === 'acidRush';
      clearPendingWinBreath();
      if (report.won && !isRush) {
        pendingWinReport = report;
        pendingWinBreathLeftSec = MOMENT_DURATION_SEC.cityWon;
      } else {
        finaleSession.begin({
          report,
          finishes: questMolarFinishes(saves.getSave()),
          ...(isRush ? { noFlight: true } : {}),
        });
      }
    }
    syncVictoryBar();
    panelClock = PANEL_REFRESH_SEC;
  }
  city.bus.on('mutans:bumped', (e) => {
    cab.bump = { x: e.pos.x, z: e.pos.z };
    // The knock moves HYDRA-1 on the steps that follow, for PROBE_KNOCKBACK_SEC of sim time.
    cab.knockUntilSec = session.getElapsedSec() + PROBE_KNOCKBACK_SEC;
  });
  const view = startView(reducedMotion, state.mode === 'immersive-ar');
  viewSwitch.set(view);
  applyView(view, false);
  panel.place(tablePanelPos(fit, city));
  panelClock = PANEL_REFRESH_SEC;
  syncVictoryBar();
  const framing = previewFraming(
    fit,
    city.boardBox,
    city.museumMode ? city.stageBox : city.skylineBox,
    previewCamera.fov,
    previewCamera.aspect,
  );
  previewTarget.set(framing.target.x, framing.target.y, framing.target.z);
  orbit.distance = framing.distance;
  placePreviewCamera();
  cityPicker.value = choice.id;
  startPrewarm();
  citySky.open(renderer.xr.isPresenting && state.mode !== 'immersive-ar');
}

/**
 * G1.1: compiles every program the mounted city will need and uploads its textures, against the camera
 * that draws it now (the XR camera in a session), so no first view or first effect compiles or uploads
 * mid-frame. Run on mount, when a session starts and after a lost context comes back. A newer run, a
 * city change or a lost context makes an older one stale; a failed prewarm is reported, and the mounted
 * city, its fit and the picker stay as they are.
 */
function startPrewarm(fresh = true): void {
  const city = stage.city;
  if (!city || state.contextLost) return;
  const gen = ++prewarmRun.gen;
  const presenting = renderer.xr.isPresenting;
  prewarmRun.presenting = presenting;
  if (fresh) {
    prewarmAssets.retry();
    // So are the cockpit's files that failed; one that only came late is here already.
    retryVrCabModels(renderer.capabilities.getMaxAnisotropy());
    retryCabBodyModel(renderer.capabilities.getMaxAnisotropy());
    retryVrSpring(renderer.capabilities.getMaxAnisotropy());
    if (TEST_HOOKS) {
      testWarmActive = false;
      testWarmStartMs = null;
      testFrameTimer?.pause();
      testPrewarmTimings.chainGen = gen;
      testPrewarmTimings.cityId = city.cartridge.id;
      testPrewarmTimings.startMs = performance.now();
      testPrewarmTimings.doneMs = null;
      testPrewarmTimings.firstInputMs = null;
      testPrewarmTimings.result = 'running';
      testPrewarmTimings.stages = {};
    }
    // And the Surge wave's picture and the sparks', waited for below with the city's sky.
    surgeStrip.retry();
    sparkPicture.retry();
    // Prime the shared globe in parallel. The stand-in below compiles with or without
    // its two maps, so it must never delay model attachment or restart a city's prewarm.
    if (!homeEarthSettled()) {
      const stageT0 = TEST_HOOKS ? performance.now() : 0;
      void loadHomeEarth(renderer.capabilities.getMaxAnisotropy()).then(() => {
        if (TEST_HOOKS && testPrewarmTimings.chainGen === gen) testPrewarmTimings.stages.homeEarth = performance.now() - stageT0;
      });
    }
    void loadHomePropsOnce(renderer.capabilities.getMaxAnisotropy());
    // The first session's own sky, so its first second is not the plain one. Not once a session runs: an erase in
    // another tab makes the next session a first one again, and the place that is open now has asked for its own.
    const place = enteredVrOnce || presenting ? null : firstPlace();
    // With the props already here, the gates' picture is asked for again only if it failed.
    const props = propAssetsNow();
    prewarmPictures.start([
      cabSky.painted.show(cabSky.painted.id),
      ...(props ? [retryGatePicture(props, PROP_MAP_ANISOTROPY)] : []),
      ...(place ? [readyPlaceSky(place)] : []),
      ...[surgeStrip, sparkPicture].filter((p) => !p.settled).map((p) => p.load()),
    ]);
  }
  prewarmDeadline.arm(fresh, () => {
    // Invalidate gen so late async ride/prop/model loads are discarded instead of replacing fallback graphics mid-play.
    const expiredGen = ++prewarmRun.gen;
    setWarmState(expiredGen, 'failed');
  });
  setWarmState(gen, 'running');
  // G3.2: the street props are part of what is compiled, so the prop files are decoded first (once for
  // the page); a city mounted before they were gets its props now. A newer prewarm or another city
  // makes this wait stale: that one waits on the same files.
  // The 3D teeth and gums likewise: what is compiled must be what is drawn.
  if (!city.museumMode && !city.mouth) {
    const kit = mouthKitNow();
    if (kit) stage.attachMouth(kit);
    else if (!prewarmAssets.isFallback('mouth')) {
      const stageT0 = TEST_HOOKS ? performance.now() : 0;
      // A file that fails leaves the drawn wall teeth; the rest of the warm-up still runs.
      prewarmAssets.wait('mouth', loadMouthKit(), () => {
        testMarkPrewarmStage(gen, 'mouth', performance.now() - stageT0);
        if (gen === prewarmRun.gen && stage.city === city && !state.contextLost) startPrewarm(false);
      }, report);
      return;
    }
  }
  if (!city.museumMode && !city.props) {
    const assets = propAssetsNow();
    const picture = assets ? stage.landmarkPicture(assets) : null;
    if (assets && picture) {
      // The landmark's picture is decoded for this city first (and closed with it), so the prewarm uploads it.
      const stageT0 = TEST_HOOKS ? performance.now() : 0;
      decodePropPicture(assets[picture], picture).then((bitmap) => {
        if (gen !== prewarmRun.gen || stage.city !== city || state.contextLost) {
          bitmap?.close();
          return;
        }
        testMarkPrewarmStage(gen, 'landmark', performance.now() - stageT0);
        stage.attachProps(assets, bitmap);
        startPrewarm(false);
      });
      return;
    }
    if (assets) stage.attachProps(assets);
    else if (!prewarmAssets.isFallback('props')) {
      const stageT0 = TEST_HOOKS ? performance.now() : 0;
      // With the gates' picture, which every city shares.
      prewarmAssets.wait('props', loadPropAssets().then((a) => loadGatePicture(a, PROP_MAP_ANISOTROPY)), () => {
        if (gen !== prewarmRun.gen || stage.city !== city || state.contextLost) return;
        testMarkPrewarmStage(gen, 'props', performance.now() - stageT0);
        // Now decoded: this prewarm builds the props (after the landmark's picture, if it has one).
        startPrewarm(false);
      }, report);
      return;
    }
  }
  if (!city.museumMode) {
    if (!plaqueFilmSettled()) {
      // The plaque's relief is in place before the city is first shown, so it never appears in mid-play.
      const stageT0 = TEST_HOOKS ? performance.now() : 0;
      void loadPlaqueFilm(undefined, undefined, true).then(() => {
        if (gen === prewarmRun.gen && stage.city === city && !state.contextLost && prewarmRun.state === 'running') {
          testMarkPrewarmStage(gen, 'plaqueFilm', performance.now() - stageT0);
          publishPlaqueFilm();
          startPrewarm(false);
        }
      });
      return;
    }
    publishPlaqueFilm();
  }
  if (!prewarmPictures.over) {
    // The city's painted sky is up before the city is first shown. The Surge wave's picture and the sparks' are
    // uploaded with the rest, so the first Surge does not stop to load them.
    const stageT0 = TEST_HOOKS ? performance.now() : 0;
    prewarmPictures.wait(() => {
      if (gen === prewarmRun.gen && stage.city === city && !state.contextLost && prewarmRun.state === 'running') {
        testMarkPrewarmStage(gen, 'pictures', performance.now() - stageT0);
        startPrewarm(false);
      }
    });
    return;
  }
  // In view it comes up softly, by the frame loop.
  if (cityOutOfView()) cabSky.painted.finish();
  if (!cabReliefSettled()) {
    // G2: load Tatami cab paint micro-relief before prewarm so 0 textures upload mid-play.
    const stageT0 = TEST_HOOKS ? performance.now() : 0;
    void loadCabRelief(undefined, undefined, true).then(() => {
      if (gen === prewarmRun.gen && stage.city === city && !state.contextLost && prewarmRun.state === 'running') {
        testMarkPrewarmStage(gen, 'cabRelief', performance.now() - stageT0);
        publishCabRelief();
        shell.paint.syncRelief();
        startPrewarm(false);
      }
    });
    return;
  }
  publishCabRelief();
  shell.paint.syncRelief();
  if (!vrCabModelsSettled() || !cabBodyModelSettled()) {
    // D4: Load Meshy 7.5 cockpit stick, lever, and pilot gloves before prewarm so 0 shaders compile or textures upload mid-play. The moulded cockpit with them.
    const stageT0 = TEST_HOOKS ? performance.now() : 0;
    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    void Promise.all([loadVrCabModels(anisotropy), loadCabBodyModel(anisotropy)]).then(() => {
      testMarkPrewarmStage(gen, 'cabModels', performance.now() - stageT0);
      if (gen === prewarmRun.gen && stage.city === city && !state.contextLost) startPrewarm(false);
    });
    return;
  }
  if (!vrSpringSettled()) {
    // G4: load Meshy 3D germ/sugar/colony models, then the springs, before prewarm so 0 shaders compile or textures upload mid-play.
    const stageT0 = TEST_HOOKS ? performance.now() : 0;
    void loadVrSpring(renderer.capabilities.getMaxAnisotropy()).then(() => {
      testMarkPrewarmStage(gen, 'entityModels', performance.now() - stageT0);
      if (gen === prewarmRun.gen && stage.city === city && !state.contextLost) startPrewarm(false);
    });
    return;
  }
  const entityModels = vrEntityModelsNow();
  if (entityModels && !city.entityModels) stage.attachEntityModels(entityModels);
  if (!city.museumMode && !city.cabCitySettled) {
    // G1: load the 3D city kit before prewarm and detach drawn blocks so only quest-cab-city compiles.
    const hostId = city.cartridge.hostId;
    if (!CAB_CITY[hostId]) {
      city.cabCitySettled = true;
    } else {
      const stageT0 = TEST_HOOKS ? performance.now() : 0;
      void acquireRideKit(hostId).then(
        (kit) => {
          if (gen !== prewarmRun.gen || stage.city !== city || state.contextLost) {
            releaseRideKit(hostId);
            return;
          }
          testMarkPrewarmStage(gen, 'rideKit', performance.now() - stageT0);
          try {
            stage.attachCity(kit, () => releaseRideKit(hostId));
          } catch (err) {
            console.warn(`cab city: falling back to drawn blocks for ${hostId}`, err);
            city.cabCitySettled = true;
          }
          startPrewarm(false);
        },
        (err) => {
          if (gen === prewarmRun.gen && stage.city === city) {
            console.warn(`cab city: kit failed to load for ${hostId}; keeping drawn blocks`, err);
            city.cabCitySettled = true;
            if (!state.contextLost) startPrewarm(false);
          }
        },
      );
      return;
    }
  }
  const cabModels = vrCabModelsNow();
  if (cabModels) {
    if (!shell.controls.hasMeshyModels) shell.controls.attachModels(cabModels, shell.paint);
    shell.attachBoomModel(cabModels);
  }
  const cabBody = cabBodyModelNow();
  if (cabBody && !shell.hasBodyModel) shell.attachBodyModel(cabBody);
  if (!coachGhostGlove) {
    // H4: share D4's see-through glove matcap+map program so the ghost glove adds 0 shader programs.
    // Plain white for a map: the glove's own dark picture would turn the pale blue into a dark lump.
    const ghostMat = shell.paint.material('satin', 0xa5f3fc, { vertexColors: true, map: WHITE_MAP, relief: false });
    ghostMat.transparent = true;
    ghostMat.opacity = 0.45;
    coachGhostGlove = buildGhostGlove(ghostMat, cabModels?.glove);
    cabFrame.add(coachGhostGlove);
  }
  const film = plaqueFilmTexture();
  const cabRelief = cabReliefTexture();
  // The panels' canvases are painted now, hidden, so their first upload is of what they will show.
  const model = panelModel(city.session, city.mode, t);
  dash.paint(model, gaugeModel(city.session, city.mode));
  captionStrip.prewarmPaint();
  wristPanel.prewarmPaint();
  panel.paint(model);
  overlayCard.prewarmPaint();
  const current = () => gen === prewarmRun.gen && stage.city === city && !state.contextLost;
  // A late load can get here with Home holding the rig, which hides the room's lights: the programs must be chosen with them on.
  placeSession.withGameplayRig(placeSession.holder === 'finale' ? '' : (placeSession.holder ?? ''), () => void prewarm({
    renderer,
    scene,
    camera: presenting ? renderer.xr.getCamera() : previewCam(),
    // The view not in use draws the particles with another look: compiled from stand-ins.
    // Home's globe and sky too.
    warmups: () => ({ objects: [...stage.closeUp.otherLooks.map((l) => instancedStandIn(l.geometry, l.material, l.instanceColor)), ...stage.closeUp.otherFan, new THREE.Mesh(homeEarth().geometry, homeEarth().material), ...placeSkyStandIns()], dispose: () => undefined }),
    textures: () => [
      ...dash.canvasTextures,
      ...captionStrip.canvasTextures,
      wristPanel.canvasTexture,
      panel.canvasTexture,
      overlayCard.canvasTexture,
      tableHandBar.canvasTexture,
      pointerRays.fadeTexture,
      WHITE_MAP,
      GATE_MAP.value,
      ...(film ? [film] : []),
      ...(cabRelief ? [cabRelief] : []),
      ...[...citySkyPictures(), placeSkyPicture()].filter((x) => x !== null),
      ...(surgeStrip.loaded ? [surgeStrip.loaded] : []),
      ...(sparkPicture.loaded ? [sparkPicture.loaded] : []),
      stage.surgeWave.matcap,
      ...(city.cabCity ? [(city.cabCity.mesh.material as THREE.ShaderMaterial).uniforms.uPicture.value as THREE.Texture] : []),
      ...shell.controls.textures,
      ...shell.boomTextures,
      ...shell.bodyTextures,
      ...vrEntityModelsTextures(),
      ...homeEarthTextures(),
      gemMatcap(),
      gemVeils(),
      ...homePropPictures(),
    ],
    current,
    onPhase: TEST_HOOKS ? (phase, elapsedMs) => testMarkPrewarmStage(gen, phase, elapsedMs) : undefined,
  }).then(
    (result) => {
      if (TEST_HOOKS && gen === prewarmRun.gen) {
        testPrewarmTimings.doneMs = performance.now();
        testPrewarmTimings.result = result;
      }
      setWarmState(gen, result);
    },
    (err) => {
      if (TEST_HOOKS && gen === prewarmRun.gen) {
        testPrewarmTimings.doneMs = performance.now();
        testPrewarmTimings.result = 'failed';
      }
      setWarmState(gen, 'failed');
      report(err);
    },
  ));
}
cityPicker.addEventListener('change', () => {
  intentionallyStartedCity = true;
  showCity(cityPicker.value);
});
showCity(firstQuestStartCityId(saves.getSave()));

const eye = new THREE.Vector3();
/** G2.3: the beacons handed to the cab's halo batch each frame (reused). */
const beaconHalos: BeaconHalo[] = Array.from({ length: BEACON_SLOTS }, () => ({ centre: new THREE.Vector3(), radius: 0, color: new THREE.Color() }));
const beaconRed = new THREE.Color(BEACON.color);

/** G2.3: the mounted city's beacons, blinking on the render clock, into the cab's halo batch (after the cab has moved this frame). */
function syncBeacons(): void {
  const city = stage.city;
  let count = 0;
  if (city) {
    city.group.updateWorldMatrix(true, false);
    const scale = city.group.matrixWorld.getMaxScaleOnAxis();
    count = Math.min(BEACON_SLOTS, city.beacons.length);
    if (TEST_HOOKS) {
      if (testLayers!.beaconsOff) count = 0;
    }
    for (let k = 0; k < count; k++) {
      const b = city.beacons[k];
      const h = beaconHalos[k];
      h.centre.set(b.centre.x, b.centre.y, b.centre.z).applyMatrix4(city.group.matrixWorld);
      const farBoost = city.cabCity ? Math.max(1, Math.min(2.2, h.centre.distanceTo(eye) / (28 * scale))) : 1;
      h.radius = BEACON.radius * scale * farBoost;
      h.color.copy(beaconRed).multiplyScalar(beaconStrength(b.phase, renderNowSec, reducedMotion));
    }
  }
  shell.lamps.setBeacons(beaconHalos, count, eye, BEACON.maxDeg);
  // G3.2: the lit kerb bulbs nearest the seat get small halos in the same batch.
  let kerbCount = 0;
  if (city?.props) {
    const toCity = kerbInverse.copy(city.group.matrixWorld).invert();
    const scale = city.group.matrixWorld.getMaxScaleOnAxis();
    kerbCount = city.props.litHalos(kerbEye.copy(eye).applyMatrix4(toCity), KERB_HALO_SLOTS, kerbHalos);
    if (TEST_HOOKS) {
      if (testLayers!.kerbHalosOff) kerbCount = 0;
    }
    for (let k = 0; k < kerbCount; k++) {
      kerbHalos[k].centre.applyMatrix4(city.group.matrixWorld);
      kerbHalos[k].radius *= scale;
    }
  }
  shell.lamps.setKerbHalos(kerbHalos, kerbCount, eye, HALO_KERB_MAX_DEG);
}
const kerbHalos: BeaconHalo[] = Array.from({ length: KERB_HALO_SLOTS }, () => ({ centre: new THREE.Vector3(), radius: 0, color: new THREE.Color() }));
const kerbInverse = new THREE.Matrix4();
const kerbEye = new THREE.Vector3();
/** G3.1: the cab's seat and heading for the stage's light pool (reused). */
const seatNow = { x: 0, z: 0, heading: 0 };
const seatPos = new THREE.Vector3();
function stageSeat(): { x: number; z: number; heading: number } {
  cabFrame.getWorldPosition(seatPos);
  seatNow.x = seatPos.x;
  seatNow.z = seatPos.z;
  seatNow.heading = cab.heading;
  return seatNow;
}
const headInRoom = new THREE.Vector3();
const boardCentre = new THREE.Vector3();
let lastTimeMs: number | null = null;
const counts = { preview: 0, xr: 0, xrTris: 0 };

interface Controllers {
  routed: RoutedInput;
  head: Vec3 | null;
  /** Viewer's right axis in cartridge units (for head-relative spatial germ cues). */
  headRight: Vec3 | null;
  /** Viewer's forward axis (−z) in cartridge units (for E2 Web Audio listener). */
  headForward: Vec3 | null;
  /** Viewer's up axis (+y) in cartridge units (for E2 Web Audio listener). */
  headUp: Vec3 | null;
  aim: { x: number; z: number } | null;
  /** The tool hand's ray in cartridge units (the cab's floss aim), or null. */
  toolRay: AimRay | null;
  /** The head in the reference space (metres) and its yaw: the cab's seat calibration and lean. */
  viewer: CabCalibration | null;
}

const headCartridgeScratch: Vec3 = { x: 0, y: 0, z: 0 };
const headForwardScratch: Vec3 = { x: 1, y: 0, z: 0 };
const headUpScratch: Vec3 = { x: 0, y: 1, z: 0 };
const listenerPosScratch: Vec3 = { x: 0, y: 0, z: 0 };
const boardAimScratch = { x: 0, z: 0 };
const controllersScratch: Controllers = {
  routed: inputRouter.clear(),
  head: null,
  headRight: null,
  headForward: null,
  headUp: null,
  aim: null,
  toolRay: null,
  viewer: null,
};

interface ViewerSample {
  pose: XRViewerPose;
  calib: CabCalibration;
}
const viewerFwdScratch: Vec3 = { x: 0, y: 0, z: -1 };
const viewerCalibScratch: CabCalibration = { x: 0, y: 0, z: 0, yaw: 0 };
const viewerSampleScratch: ViewerSample = { pose: null as unknown as XRViewerPose, calib: viewerCalibScratch };

/** Reads the reference-space viewer pose before any rig calibration (independent of `rig.matrixWorld`). */
function readViewer(frame: XRFrame | null, space: XRReferenceSpace | null): ViewerSample | null {
  if (TEST_HOOKS) {
    if (held.nullViewer) return null;
  }
  if (!frame || !space) return null;
  const pose = frame.getViewerPose(space);
  if (!pose) return null;
  const m = pose.transform.matrix;
  const p = pose.transform.position;
  viewerFwdScratch.x = -m[8];
  viewerFwdScratch.y = -m[9];
  viewerFwdScratch.z = -m[10];
  viewerCalibScratch.x = p.x;
  viewerCalibScratch.y = p.y;
  viewerCalibScratch.z = p.z;
  viewerCalibScratch.yaw = yawOf(viewerFwdScratch);
  viewerSampleScratch.pose = pose;
  return viewerSampleScratch;
}

/** Syncs the cab rig matrix immediately upon calibration so controller rays on this frame use the new rig. */
function syncCabRigForCalib(city: MountedCity): void {
  const s = city.session;
  const seat = cab.motion.currentSeat ?? s.probePos;
  const eyeXZ = cabSeatEyeXZ(seat, cab.heading, cab.metresPerUnit, seatEyeXZScratch);
  const terrainY = sampleTerrainHeight(city.cartridge, eyeXZ.x, eyeXZ.z);
  cab.eyeY = cabEyeY(null, s.probeY, terrainY, 0, cab.metresPerUnit);
  cabSeatEyeScratch.x = eyeXZ.x;
  cabSeatEyeScratch.y = cab.eyeY;
  cabSeatEyeScratch.z = eyeXZ.z;
  cab.pose = cabRigPose(cabSeatEyeScratch, cab.heading, cab.calib, cab.metresPerUnit, cabRigPoseScratch);
  applyCabPose(rig, room, cab.pose);
  cabFrame.position.set(cab.calib.x, cab.calib.y, cab.calib.z);
  cabFrame.rotation.set(0, cab.calib.yaw, 0);
  rig.updateMatrixWorld(true);
}

function clearControllers(viewer: ViewerSample | null): Controllers {
  inputRouter.pinch.consumePulses();
  controllersScratch.routed = inputRouter.clear();
  controllersScratch.head = null;
  controllersScratch.headRight = null;
  controllersScratch.headForward = null;
  controllersScratch.headUp = null;
  controllersScratch.aim = null;
  controllersScratch.toolRay = null;
  controllersScratch.viewer = viewer ? viewer.calib : null;
  return controllersScratch;
}

const hitsOverlayCard = (ray: UiRay): boolean => overlayCard.hitTest(ray) !== null;
const pinchFramePosScratch = { x: 0, y: 0, z: 0 };

/** Routes XR input sources into virtual drive/tool pads, UI rays, grips, and tool-hand board aim (a session only, after rig calibration). */
function readControllers(frame: XRFrame | null, space: XRReferenceSpace | null, city: MountedCity, viewer: ViewerSample | null): Controllers {
  const session = renderer.xr.getSession();
  if (!frame || !space || !session) return clearControllers(viewer);
  rig.updateMatrixWorld();
  const rigWorld = rig.matrixWorld.elements;
  controllersScratch.viewer = viewer ? viewer.calib : null;
  if (viewer) {
    const vm = viewer.pose.transform.matrix;
    controllersScratch.head = writeWorldOrigin(rigWorld, vm, headCartridgeScratch);
    controllersScratch.headRight = headRightInCartridge(rigWorld, vm, headRightScratch);
    controllersScratch.headForward = headForwardInCartridge(rigWorld, vm, headForwardScratch);
    controllersScratch.headUp = headUpInCartridge(rigWorld, vm, headUpScratch);
  } else {
    controllersScratch.head = null;
    controllersScratch.headRight = null;
    controllersScratch.headForward = null;
    controllersScratch.headUp = null;
  }
  const pinchPrimary = inputRouter.pinch.primarySource as XRInputSource | null;
  if (pinchPrimary) {
    const pSpace = pinchPrimary.gripSpace ?? pinchPrimary.targetRaySpace;
    const pMat = pSpace ? frame.getPose(pSpace, space)?.transform.matrix ?? null : null;
    if (pMat) {
      pinchFramePosScratch.x = pMat[12];
      pinchFramePosScratch.y = pMat[13];
      pinchFramePosScratch.z = pMat[14];
      inputRouter.pinch.frame(pinchFramePosScratch, performance.now() / 1000, cab.calib.yaw);
    } else {
      inputRouter.pinch.frame(null, performance.now() / 1000, cab.calib.yaw);
    }
  }
  controllersScratch.routed = inputRouter.sample(session.inputSources, frame, space, rigWorld);
  const toolRay = inputRouter.toolRay;
  controllersScratch.toolRay = toolRay;
  const c = city.cartridge;
  controllersScratch.aim = aimOnBoardFromRay(toolRay, city.session.probeY, c.worldWidth, c.worldDepth, boardAimScratch);
  return controllersScratch;
}

// One loop for both: three.js drives it from the XR session while presenting, window rAF otherwise.
// three.js asks for the next frame only after this returns, so a thrown error is caught here: it is
// reported (status line, hook lastError) and the next frame runs as usual.
let prevLoopFrame: LoopFrame | null = null;
let allocProbeTick: (() => void) | null = null;
/** Active per-frame context read by the pre-bound `stepSimFrame` callback (zero per-frame closures). */
const stepCtx = {
  city: null as MountedCity | null,
  timeMs: 0,
  presenting: false,
  head: null as Vec3 | null,
  headRight: headRightScratch as Vec3,
};
function stepSimFrame(dt: number, take: (out?: SessionInputCommand) => SessionInputCommand): void {
  // A step after the one that emitted a held-for event waits (test builds hold the sim on it).
  if (TEST_HOOKS) {
    if (held.sim) return;
  }
  const city = stepCtx.city;
  if (!city) return;
  const { session } = city;
  // Q3c.3: update tight-space cap state from HYDRA-1's position before taking this fixed step's command.
  if (viewSwitch.view === 'cab') {
    input.setTightSpace(cab.tightSpace.update(session.probePos));
  }
  // A floss press latched with the reticle's destination fires from the reticle's own pose (this
  // step holds still), and keeps its aim only if the zip from here lands there (flossStepCommand).
  const knockedBack = session.getElapsedSec() < cab.knockUntilSec - 1e-9;
  flossStepStateScratch.cartridge = city.cartridge;
  flossStepStateScratch.probe = session.probePos;
  flossStepStateScratch.flossCooldown = session.flossCooldown;
  flossStepStateScratch.zipping = session.probeZip !== null;
  flossStepStateScratch.knockedBack = knockedBack;
  const rawCmd = take(stepCmdScratch);
  if (pendingPokeDye) {
    rawCmd.fireDiscloseRequested = true;
    pendingPokeDye = false;
  }
  if (pendingPokeSurge) {
    rawCmd.fireRinseRequested = true;
    pendingPokeSurge = false;
  }
  const step = flossStepCommand(rawCmd, input.firedFlossDest, flossStepStateScratch, flossStepOutScratch);
  let cmd = step.command;
  // The help at the gaps between teeth (cabAssists.ts): it only shapes the player's own command.
  if (viewSwitch.view === 'cab' && session.isRunning() && !overlay.isOpen) {
    assistStep.session = session;
    assistStep.headingRad = cab.heading;
    assistStep.aim = cab.reticle?.aim ?? null;
    assistStep.maxMove = driveMagnitude(input.effectiveSpeedMps, cab.metresPerUnit);
    assistStep.rampLevel = input.rampLevel;
    assistStep.knockedBack = knockedBack;
    assistStep.dt = dt;
    cmd = cab.assists.shape(cmd, assistStep);
  } else {
    cab.assists.cancelGlide();
  }
  if (TEST_HOOKS) {
    if (step.kept === true) cabLog.flossKept++;
    if (step.kept === false) cabLog.flossDropped++;
    lastCommand = cmd;
    if (cmd.fireFlossRequested) {
      taken.floss++;
      lastFlossAim = cmd.aimWorldPos ? { x: cmd.aimWorldPos.x, z: cmd.aimWorldPos.z } : null;
    }
    if (cmd.fireRinseRequested) taken.surge++;
    if (cmd.fireDiscloseRequested) taken.scan++;
  }
  let seen = 0;
  const wasZipping = session.probeZip !== null;
  if (TEST_HOOKS) {
    seen = run.eventCount;
  }
  stepBeforeScratch.x = session.probePos.x;
  stepBeforeScratch.z = session.probePos.z;
  cab.bump = null;
  cabAudio.beginStep();
  session.step(dt, cmd);
  // Track section & crossing transitions (zip landing into a new walking area vs walking into a new district).
  if (session.isRunning()) {
    const landedZip = wasZipping && session.probeZip === null;
    if (landedZip) {
      gateBeaconSuppressedUntilMs = stepCtx.timeMs + 1000;
      wayfinder?.clearPreferredGate();
      wayfinder?.updateFrom(session.probePos.x, session.probePos.z, true);
      navClock = NAV_REFRESH_SEC;
      const newReg = wayfinder ? wayfinder.regionAt(session.probePos.x, session.probePos.z, 1.5) : -1;
      const newDist = zoneIndexAt(session.probePos.x, session.probePos.z, city.cartridge.districts);
      const newCharge = session.hydraCharge;
      if (newCharge > 0) shell.lamps.chargeFoils(renderNowSec);
      if (newCharge > 0 || (newReg >= 0 && lastWalkingRegion >= 0 && newReg !== lastWalkingRegion)) {
        let openInDist = 0;
        for (let si = 0; si < session.sites.length; si++) {
          if (!session.sites[si].restored && session.sites[si].districtIdx === newDist) openInDist++;
        }
        const destLabel = wayfinder?.isEnclosedCoreRegion(newReg)
          ? 'the Core'
          : (city.cartridge.districts[newDist]?.name ?? 'Next Zone');
        crossingNoticeText =
          openInDist > 0
            ? openInDist === 1
              ? `Through to ${destLabel} · 1 colony left`
              : `Through to ${destLabel} · ${openInDist} colonies left`
            : `Through to ${destLabel}!`;
        crossingNoticeAccent = 'zip';
        crossingNoticeLeftSec = 2.0;
        zipReadyWasShown = true; // prevent immediate reverse-mouth pulseZipReady right after pulseCrossing
        if (stepCtx.presenting) haptics.pulseCrossing(reducedMotion);
        panelClock = PANEL_REFRESH_SEC;
      }
      if (newReg >= 0) lastWalkingRegion = newReg;
      if (newDist >= 0) lastDistrictIdx = newDist;
    } else if (session.probeZip === null) {
      const curDist = zoneIndexAt(session.probePos.x, session.probePos.z, city.cartridge.districts);
      if (curDist >= 0 && lastDistrictIdx >= 0 && curDist !== lastDistrictIdx) {
        crossingNoticeText = `Now in ${city.cartridge.districts[curDist]?.name ?? 'Next Zone'}`;
        crossingNoticeAccent = 'default';
        crossingNoticeLeftSec = 1.6;
        panelClock = PANEL_REFRESH_SEC;
      }
      if (curDist >= 0) lastDistrictIdx = curDist;
      if (wayfinder) {
        const curReg = wayfinder.regionAt(session.probePos.x, session.probePos.z, 1.5);
        if (curReg >= 0) lastWalkingRegion = curReg;
      }
    }
  }
  const brushEligible = session.isRunning() && cmd.scrubHeld && session.probeZip === null;
  audioStepScratch.dt = dt;
  audioStepScratch.brushSpeed = cmd.brushSpeed ?? 0;
  audioStepScratch.session = session;
  audioStepScratch.mode = city.mode;
  audioStepScratch.brushEligible = brushEligible;
  audioStepScratch.listenerPos = stepCtx.head ?? session.probePos;
  audioStepScratch.headRight = stepCtx.headRight;
  audioStepScratch.bite = scrubFeel.bite;
  const newlyCleaned = cabAudio.afterStep(audioStepScratch);
  // I3: quiet Flow brushing chain (never affects score; bubbles & warmth paused under Reduce Motion).
  const flowEvent = flowChain.step(dt, newlyCleaned > 0);
  const flowBubbles = flowBubbleCount(flowEvent, reducedMotion);
  if (flowBubbles > 0) {
    const groundY = sampleTerrainHeight(city.cartridge, session.probePos.x, session.probePos.z);
    stage.motes.bubblesAt(session.probePos.x, groundY, session.probePos.z, renderNowSec, Math.max(0.01, cab.metresPerUnit), flowBubbles);
  }
  cabAudio.setFlowWarmth(flowAudioWarmth(flowChain.warmth01, reducedMotion));
  // G4.2: bite envelope + throttled biofilm flecks flung backward off the brush head.
  if (scrubFeel.step(dt, brushEligible, newlyCleaned, reducedMotion)) {
    const groundY = sampleTerrainHeight(city.cartridge, session.probePos.x, session.probePos.z);
    scrubFleckBurst(
      stage.entities,
      session.probePos.x,
      groundY,
      session.probePos.z,
      session.probeFacingRad,
      city.cartridge.palette.matureBiofilmHex,
      scrubFeel.fleckCount,
    );
  }
  // The cab reads every step: a zip or a big knock-back blinks instead of sliding.
  if (viewSwitch.view === 'cab') {
    stepAfterScratch.x = session.probePos.x;
    stepAfterScratch.z = session.probePos.z;
    stepCommandedScratch.x = cmd.moveX;
    stepCommandedScratch.z = cmd.moveZ;
    cabMotionStepScratch.zipping = session.probeZip !== null || (cab.assists.gliding && reducedMotion);
    cabMotionStepScratch.bumpedBy = cab.bump;
    cabMotionStepScratch.dt = dt;
    cab.motion.onStep(cabMotionStepScratch);
  }
  if (TEST_HOOKS) {
    stepsTaken++;
    const fresh = run.eventCount - seen;
    // 'zip:ended' is not a bus event: it is the step where a Floss Zip lands HYDRA-1.
    const zipEnded = held.on === 'zip:ended' && wasZipping && session.probeZip === null;
    if (zipEnded || (held.on && fresh > 0 && run.events.slice(-fresh).some((e) => e.type === held.on))) {
      held.on = null;
      held.sim = held.visuals = true;
    }
  }
}
const frameErrorGate = new FrameErrorGate();
renderer.setAnimationLoop((timeMs: number, frame?: XRFrame) => {
  try {
    drawFrame(timeMs, frame ?? null);
    frameErrorGate.onSuccess();
  } catch (err) {
    if (frameErrorGate.onError()) report(err);
  } finally {
    viewerSampleScratch.pose = null!;
    viewerCalibScratch.x = viewerCalibScratch.y = viewerCalibScratch.z = viewerCalibScratch.yaw = 0;
    headRefScratch.x = headRefScratch.y = headRefScratch.z = 0;
    headCartridgeScratch.x = headCartridgeScratch.y = headCartridgeScratch.z = 0;
    pinchFramePosScratch.x = pinchFramePosScratch.y = pinchFramePosScratch.z = 0;
    prologueLeftHandScratch.pos.x = prologueLeftHandScratch.pos.y = prologueLeftHandScratch.pos.z = 0;
    prologueLeftHandScratch.reachPoint.x = prologueLeftHandScratch.reachPoint.y = prologueLeftHandScratch.reachPoint.z = 0;
    prologueLeftHandScratch.axes = null;
    prologueLeftHandScratch.reach = null;
    prologueLeftHandScratch.held = false;
    prologueLeftHandScratch.tracked = false;
    prologueRightHandScratch.pos.x = prologueRightHandScratch.pos.y = prologueRightHandScratch.pos.z = 0;
    prologueRightHandScratch.reachPoint.x = prologueRightHandScratch.reachPoint.y = prologueRightHandScratch.reachPoint.z = 0;
    prologueRightHandScratch.axes = null;
    prologueRightHandScratch.reach = null;
    prologueRightHandScratch.held = false;
    prologueRightHandScratch.tracked = false;
    strandAnchorScratch.x = strandAnchorScratch.y = strandAnchorScratch.z = 0;
  }
});

function drawFrame(timeMs: number, frame: XRFrame | null): void {
  const presenting = renderer.xr.isPresenting;
  const rawDt = lastTimeMs === null ? 0 : Math.min(0.1, Math.max(0, (timeMs - lastTimeMs) / 1000));
  lastTimeMs = timeMs;
  if (state.contextLost) return;
  const jsStartMs = TEST_HOOKS ? performance.now() : 0;
  let frameThrew = TEST_HOOKS;
  let finaleOwnsRender = false;
  let homeOwnsRender = false;
  let prologueOwnsRender = false;
  try {
  // Pump MusicSequencer directly from the unthrottled 72 Hz WebXR frame loop so Chromium's hidden-tab
  // timer throttling (1 Hz -> 1/min after 5 min) can never stutter or stop Quest audio.
  if (cabAudio.isLive) cabAudio.pumpFrame(rawDt);
  // G5: count down the 0.8 s calm still breath on the frame clock so pause / system menu suspends it cleanly.
  if (pendingWinReport && !overlay.isOpen && !life.isAway && !homeWorld.isActive && !prologueWorld.isActive) {
    pendingWinBreathLeftSec -= rawDt;
    if (pendingWinBreathLeftSec <= 0) {
      const report = pendingWinReport;
      clearPendingWinBreath();
      if (run.report === report) {
        finaleSession.begin({ report, finishes: questMolarFinishes(saves.getSave()) });
      }
    }
  }
  // Smooth VR city transition (fade out -> mount target city -> fade in).
  const nextCityToMount = cityTransition.frame(rawDt);
  if (nextCityToMount) showCity(nextCityToMount);
  // No controller for a moment: the panel's next refresh asks for them (the run is already paused).
  if (presenting && life.advanceControllerClock(rawDt)) panelClock = PANEL_REFRESH_SEC;
  const city = stage.city;
  // Test hooks only (each `if (TEST_HOOKS)` statement is dropped from the shipping build).
  let simHeld = false;
  let visualsHeld = false;
  if (TEST_HOOKS) {
    simHeld = held.sim;
    visualsHeld = held.visuals;
    if (held.throwFrame) {
      held.throwFrame = false;
      throw new Error('A test frame that throws');
    }
  }
  let alpha = 1;
  if (city && fit) {
    const { session } = city;
    const c = city.boardBox;
    boardCentre.set((c.min.x + c.max.x) / 2, (c.min.y + c.max.y) / 2, (c.min.z + c.max.z) / 2);
    const inCab = viewSwitch.view === 'cab';
    const refSpace = presenting ? renderer.xr.getReferenceSpace() : null;
    const viewer = presenting ? readViewer(frame, refSpace) : null;
    // Calibrate only once the session is ready, visible, and tracked — BEFORE transforming controllers
    // through `rig`, so reset/entry frames never use a stale rig for aim or table forward bearing, and a
    // blurred frame or tracking gap never consumes calibration early.
    if (presenting && viewer && !life.isStarting && life.visibilityState === 'visible' && !homeWorld.isActive && !prologueWorld.isActive && !finaleSession.isActive) {
      if (inCab && cab.needsCalib) {
        cab.calibRaw = { ...viewer.calib };
        cab.calib = seatCalibration(cab.calibRaw, comfortPrefs.seatHeightM);
        cab.needsCalib = false;
        syncCabRigForCalib(city);
      } else if (!inCab && tablePose.needsCalib) {
        tablePose.calib = { ...viewer.calib };
        tablePose.needsCalib = false;
        applyRig();
        panel.place(tablePanelPos(fit, city));
      }
    }
    const calibPending = presenting && !homeWorld.isActive && !prologueWorld.isActive && !finaleSession.isActive && (inCab ? cab.needsCalib : tablePose.needsCalib);
    const inCityPlay = Boolean(!overlay.isOpen && !finaleSession.isActive && !homeWorld.isActive && !prologueWorld.isActive && !cityTransition.isActive && !(presenting && life.isAway));
    let headRefForHands: Vec3 | null = null;
    if (viewer && !(presenting && life.isAway)) {
      const vm = viewer.pose.transform.matrix;
      headRefScratch.x = vm[12];
      headRefScratch.y = vm[13];
      headRefScratch.z = vm[14];
      headRefForHands = headRefScratch;
    } else {
      headRefScratch.x = 0;
      headRefScratch.y = 0;
      headRefScratch.z = 0;
    }
    inputRouter.beginFrame(rawDt, inCityPlay, headRefForHands, performance.now() / 1000);
    lastGapOffered = Boolean(inCab && inCityPlay && flossOffered(cab.reticle, cab.assists.guidance));
    if (inCab && presenting && !calibPending) {
      shell.controls.stickGripPivotCab(stickPivotScratch);
      shell.controls.leverGripPivotCab(leverPivotScratch);
      inputRouter.setCabGrab(inCityPlay, cab.calib, stickPivotScratch, leverPivotScratch, lastGapOffered);
      inputRouter.setTableGrab(false, 0, false);
    } else {
      inputRouter.setCabGrab(false, null, null, null, false);
      inputRouter.setTableGrab(
        !inCab && presenting && !calibPending && inCityPlay && !overlay.isOpen,
        tablePose.calib.yaw,
        overlay.isOpen || tableBarOwnsDrive,
        overlay.isOpen || tableBarOwnsTool,
      );
    }
    // Input: the controllers and tracked hands in a session (transformed against the already-calibrated rig), keyboard always.
    // While reset/entry calibration is still pending (e.g. a tracking gap with null viewer pose), defer
    // pose-dependent input so stale rig transforms or TableSteer's fallback bearing are never latched.
    const pads: Controllers =
      presenting && !calibPending
        ? readControllers(frame, refSpace, city, viewer)
        : clearControllers(viewer);
    const routed = pads.routed;
    lastRouted = routed;
    noteInputKind();
    lastControllerCount = routed.controllerCount;
    lastSoloHand = routed.soloHand;
    // Sprint 08: Reset pending actions and require a neutral frame on hand loss or controller takeover at the table.
    const tableHandsNow = routed.hands.left.tracked || routed.hands.right.tracked;
    if (!inCab && presenting && !calibPending) {
      const ctrlTakeover = routed.hasDriveController && !prevTableHasDriveCtrl;
      const handLost = !tableHandsNow && prevTableHasHands;
      if (ctrlTakeover || handLost) {
        tableBarOwnsDrive = false;
        tableBarOwnsTool = false;
        pendingPokeDye = false;
        pendingPokeSurge = false;
        input.holdUntilNeutral();
        inputRouter.releaseLatches();
      }
      prevTableHasDriveCtrl = routed.hasDriveController;
      prevTableHasHands = tableHandsNow;
    } else {
      prevTableHasDriveCtrl = routed.hasDriveController;
      prevTableHasHands = tableHandsNow;
    }
    if (presenting && !life.isAway && haptics.enabled) {
      if (routed.grab.stickNotch && routed.hapticDrive) {
        pulseHoverPad(routed.hapticDrive, TUNING.gripNotchStrength.value, TUNING.gripNotchMs.value);
      }
      if (routed.grab.leverNotch && routed.hapticTool) {
        pulseHoverPad(routed.hapticTool, TUNING.gripNotchStrength.value, TUNING.gripNotchMs.value);
      }
    }
    if (
      presenting &&
      !life.isAway &&
      (routed.hands.left.justReturned || routed.hands.right.justReturned)
    ) {
      soundEngine.playUiTap();
    }
    // Pause on tracking loss or unsteerable table play. The first visible, calibrated frame back takes
    // no steps and waits for held controls to return to neutral.
    const steeringChanged = presenting && !calibPending
      ? updateTableSteeringAvailability(routed)
      : (!isPlayableTableContext() ? life.onTableSteeringAvailability(true) : false);
    const trackingChanged = presenting && life.onPresentingFrame(!calibPending && pads.viewer !== null);
    if (trackingChanged || steeringChanged) {
      syncPause();
      panelClock = PANEL_REFRESH_SEC;
    }
    const v = pads.viewer;
    cab.lean = inCab && v && !calibPending ? cabLeanFromRaw(v, cab.calibRaw) : 0;
    // The cab aims with the right controller's ray on the street; a floss press carries that aim only
    // when the reticle showed where it zips (else none, and the sim's smart aim decides).
    let aim = pads.aim;
    let flossAim: { x: number; z: number } | null | undefined;
    let flossDest: { x: number; z: number } | null = null;
    if (inCab) {
      cab.ray = pads.toolRay;
      reticleInputScratch.cartridge = city.cartridge;
      reticleInputScratch.walls = cab.walls;
      reticleInputScratch.ray = pads.toolRay;
      reticleInputScratch.reach = AIM_REACH_M / cab.metresPerUnit;
      reticleInputScratch.probe = session.probePos;
      reticleInputScratch.flossCooldown = session.flossCooldown;
      reticleInputScratch.zipping = session.probeZip !== null;
      const r = reticleFor(reticleInputScratch, reticleOutScratch);
      cab.reticle = r;
      if (TEST_HOOKS) {
        if (r.shown && r.dest) cabLog.shown = { x: r.dest.x, z: r.dest.z };
      }
      aim = r.aim;
      flossAim = r.shown ? r.aim : null;
      flossDest = r.shown ? r.dest : null;
    }
    // At the table, forward is the head's (or the preview camera's) bearing to the board.
    const cam = previewCam();
    if (!presenting) cam.updateMatrixWorld();
    let head: Vec3 | null;
    if (presenting) {
      head = pads.head;
    } else {
      cam.getWorldPosition(eye);
      previewHeadScratch.x = eye.x;
      previewHeadScratch.y = eye.y;
      previewHeadScratch.z = eye.z;
      head = previewHeadScratch;
    }
    let headRight: Vec3;
    let headForward: Vec3;
    let headUp: Vec3;
    if (presenting) {
      if (pads.headRight && pads.headForward && pads.headUp) {
        headRight = pads.headRight;
        headForward = pads.headForward;
        headUp = pads.headUp;
      } else {
        headRightScratch.x = -Math.sin(cab.heading);
        headRightScratch.y = 0;
        headRightScratch.z = Math.cos(cab.heading);
        headRight = headRightScratch;
        headForwardScratch.x = Math.cos(cab.heading);
        headForwardScratch.y = 0;
        headForwardScratch.z = Math.sin(cab.heading);
        headForward = headForwardScratch;
        headUpScratch.x = 0;
        headUpScratch.y = 1;
        headUpScratch.z = 0;
        headUp = headUpScratch;
      }
    } else {
      headRight = worldRightOf(cam.matrixWorld.elements, headRightScratch);
      headForward = worldForwardOf(cam.matrixWorld.elements, headForwardScratch);
      headUp = worldUpOf(cam.matrixWorld.elements, headUpScratch);
    }
    if (head && !life.isAway) {
      const invScale = 1 / Math.max(1e-4, rig.scale.x);
      listenerPosScratch.x = head.x * invScale;
      listenerPosScratch.y = head.y * invScale;
      listenerPosScratch.z = head.z * invScale;
      placedSound.setListener(listenerPosScratch, headForward, headUp);
    } else {
      listenerPosScratch.x = listenerPosScratch.y = listenerPosScratch.z = 0;
      placedSound.clearListener();
    }
    const presentingAway = presenting && life.isAway;
    if (presentingAway) {
      finaleKeyB = false;
      finaleKeyX = false;
      haptics.frame(0, null, null);
      haptics.reset();
    }
    const gestureHead = writeGestureHead(
      gestureHeadScratch,
      viewer?.pose?.transform.matrix ?? null,
      cab.calib,
    );
    const driveGrip = routed.grips.drive;
    const driveHandState = comfortPrefs.hand === 'left' ? routed.hands.right : routed.hands.left;
    const drivePose = driveGrip ? driveGrip.refMatrix : driveHandState.tracked ? driveHandState.palm : null;
    const driveClosed = driveGrip ? buttonDown(routed.drive, XR_BUTTON.squeeze) : driveHandState.grabbing;
    writeGestureHand(driveGestureHand, drivePose, driveClosed, cab.calib);

    const toolGrip = routed.grips.tool;
    const toolHandState = comfortPrefs.hand === 'left' ? routed.hands.left : routed.hands.right;
    const toolPose = toolGrip ? toolGrip.refMatrix : toolHandState.tracked ? toolHandState.palm : null;
    const toolClosed = toolGrip ? buttonDown(routed.tool, XR_BUTTON.squeeze) : toolHandState.grabbing;
    writeGestureHand(toolGestureHand, toolPose, toolClosed, cab.calib);
    const toolTriggerHeld = buttonDown(routed.tool, XR_BUTTON.trigger);
    const brushBlocked =
      !inCab ||
      !presenting ||
      presentingAway ||
      calibPending ||
      overlay.isOpen ||
      viewSwitch.switching ||
      finaleSession.isActive ||
      // Home or the crystal holds the player: the city behind them is not being brushed.
      placeSession.holder !== null ||
      session.probeZip !== null ||
      cab.lean >= LEAN_FADE_START_M;
    // The stroke's clock is renderNowSec: in a picture a test has frozen, neither strokes nor the boom's sway go on.
    if (!visualsHeld) gestures.brush.step(rawDt, renderNowSec, toolGestureHand, toolTriggerHeld, brushBlocked, gestureHead);

    const gapOfferedNow =
      inCab &&
      presenting &&
      !presentingAway &&
      !calibPending &&
      !overlay.isOpen &&
      !viewSwitch.switching &&
      !finaleSession.isActive &&
      session.isRunning() &&
      flossOffered(cab.reticle, cab.assists.guidance);
    const stickHolder = routed.grab.stickHeld ? 'drive' : 'none';
    const flossRes = gestures.floss.step(
      rawDt,
      renderNowSec,
      comfortPrefs.oneHanded ? absentGestureHand : driveGestureHand,
      toolGestureHand,
      gapOfferedNow,
      stickHolder,
      flossPullScratch,
      gestureHead,
    );
    if (flossRes.letGoOfStick) {
      inputRouter.releaseStickGrab();
    }
    if (flossRes.event === 'began') {
      // One-handed: the pull is the tool hand's grip alone, and Full speed is the stick-click latch,
      // which is never let go. Blocking it here would leave Full off until it was clicked off and on again.
      input.beginFlossGesture(flossAim, flossDest, !comfortPrefs.oneHanded);
    } else if (flossRes.event === 'cancelled') {
      input.cancelFlossGesture();
      flossStrand.hide();
    }

    const pourBlocked =
      !inCab ||
      !presenting ||
      presentingAway ||
      calibPending ||
      overlay.isOpen ||
      viewSwitch.switching ||
      finaleSession.isActive ||
      !session.isRunning() ||
      toolTriggerHeld ||
      routed.grab.stickHeld ||
      routed.grab.leverHeld ||
      gestures.floss.isPulling;
    const pourFired = gestures.pour.step(
      rawDt,
      driveGestureHand,
      toolGestureHand,
      session.surgeMeter >= SURGE_MAX,
      comfortPrefs.oneHanded,
      pourBlocked,
    );

    let hasLeftPokeTip = false;
    let hasRightPokeTip = false;
    if (presenting && !presentingAway && !calibPending) {
      hasLeftPokeTip = computePokeTipWorld('left', routed, pokeWorldTipLeft);
      hasRightPokeTip = computePokeTipWorld('right', routed, pokeWorldTipRight);
    }

    // Sprint 08: Evaluate TableHandBar (Pause, Back to cab, Floss, Rinse, Dye) BEFORE clock.sample so
    // tool presses feed this frame's step and UI bar gestures suppress bare-hand board brushing/grabbing.
    let tableBarActiveThisFrame = false;
    let tableBarPauseRequested = false;
    let tableBarCabRequested = false;
    let tableBarFlossRequested = false;
    let tableBarRinseRequested = false;
    let tableBarDyeRequested = false;
    const showTableHandBarNow =
      !inCab &&
      !finaleSession.isActive &&
      !homeWorld.isActive &&
      !prologueWorld.isActive &&
      !overlay.isOpen &&
      presenting &&
      !presentingAway &&
      (handsActiveIn(routed) || life.hasSeenTransient);
    if (showTableHandBarNow) {
      tableBarActiveThisFrame = true;
      tableHandBar.setPassthrough(state.mode === 'immersive-ar');
      tableHandBar.setShowTools(inCityPlay);
      tableHandBar.markSurgeReady(session.surgeMeter >= SURGE_MAX);
      tableHandBar.setVisible(true);
      if (pads.viewer) {
        tableHandBar.place(pads.viewer, reachDistanceM(comfortPrefs.reach, 0.55));
      }
      let barHover: TableHandButtonId | null = null;
      let barRayClick: TableHandButtonId | null = null;
      let barRayHeld = false;
      let barRayDrive = false;
      let barRayTool = false;
      const driveSideNow: 'left' | 'right' = comfortPrefs.hand === 'left' ? 'right' : 'left';
      for (let i = 0; i < routed.rays.length; i++) {
        const r = routed.rays[i];
        const hit = tableHandBar.hitTestRay(r);
        if (hit) {
          if (barHover === null) barHover = hit;
          if (r.selecting || r.justSelected) {
            barRayHeld = true;
            if (r.hand === driveSideNow && !comfortPrefs.oneHanded) barRayDrive = true;
            else if (r.hand === comfortPrefs.hand && !comfortPrefs.oneHanded) barRayTool = true;
            else {
              barRayDrive = true;
              barRayTool = true;
            }
          }
          if (r.justSelected && barRayClick === null) barRayClick = hit;
        }
      }
      const tipHitLeft = hasLeftPokeTip && !routed.hands.left.tracked ? null : (hasLeftPokeTip ? tableHandBar.hitTestTip(pokeWorldTipLeft) : null);
      const tipHitRight = hasRightPokeTip && !routed.hands.right.tracked ? null : (hasRightPokeTip ? tableHandBar.hitTestTip(pokeWorldTipRight) : null);
      const freshTipLeft = tipHitLeft !== null && prevTableHandTipLeft === null ? tipHitLeft : null;
      const freshTipRight = tipHitRight !== null && prevTableHandTipRight === null ? tipHitRight : null;
      const tipHover = comfortPrefs.hand === 'left' ? (tipHitLeft ?? tipHitRight) : (tipHitRight ?? tipHitLeft);
      tableHandBar.paint(tipHover ?? barHover);
      const activate: TableHandButtonId | null =
        (comfortPrefs.hand === 'left' ? (freshTipLeft ?? freshTipRight) : (freshTipRight ?? freshTipLeft)) ??
        barRayClick;
      prevTableHandTipLeft = tipHitLeft;
      prevTableHandTipRight = tipHitRight;
      const driveTipHit = driveSideNow === 'left' ? tipHitLeft !== null : tipHitRight !== null;
      const toolTipHit = comfortPrefs.hand === 'left' ? tipHitLeft !== null : tipHitRight !== null;
      const driveHandHeld = driveSideNow === 'left' ? routed.hands.left.grabbing : routed.hands.right.grabbing;
      const toolHandHeld =
        (comfortPrefs.hand === 'left' ? routed.hands.left.pinching : routed.hands.right.pinching) ||
        (comfortPrefs.oneHanded && (routed.hands.left.grabbing || routed.hands.right.grabbing));
      if (comfortPrefs.oneHanded) {
        const hitAny = driveTipHit || toolTipHit || barRayClick !== null || (barHover !== null && barRayHeld);
        if (hitAny && !routed.hasDriveController && !routed.hapticTool) {
          tableBarOwnsDrive = true;
          tableBarOwnsTool = true;
        } else if (!driveHandHeld && !toolHandHeld && !barRayHeld) {
          tableBarOwnsDrive = false;
          tableBarOwnsTool = false;
        }
      } else {
        if (!routed.hasDriveController && (driveTipHit || barRayDrive)) tableBarOwnsDrive = true;
        else if (!driveHandHeld && !barRayDrive) tableBarOwnsDrive = false;
        if (!routed.hapticTool && (toolTipHit || barRayTool)) tableBarOwnsTool = true;
        else if (!toolHandHeld && !barRayTool) tableBarOwnsTool = false;
      }
      if (activate === 'pause') tableBarPauseRequested = true;
      else if (activate === 'cab') tableBarCabRequested = true;
      else if (activate === 'floss') tableBarFlossRequested = true;
      else if (activate === 'rinse') tableBarRinseRequested = true;
      else if (activate === 'dye') tableBarDyeRequested = true;
    } else {
      tableHandBar.setShowTools(false);
      tableHandBar.setVisible(false);
      prevTableHandTipLeft = null;
      prevTableHandTipRight = null;
      tableBarOwnsDrive = false;
      tableBarOwnsTool = false;
    }

    if (!calibPending && !presentingAway) {
      haptics.frame(rawDt, routed.hapticDrive, routed.hapticTool);
      while (gestures.brush.takeStroke()) {
        if (!overlay.isOpen && !finaleSession.isActive) {
          haptics.pulseStroke();
          if (
            inCab &&
            !simHeld &&
            !visualsHeld &&
            session.isRunning() &&
            session.probeZip === null &&
            renderNowSec - lastFoamStrokeSec >= (1 / Math.max(0.5, TUNING.foamStrokeMaxPerSec.value)) - 1e-6
          ) {
            lastFoamStrokeSec = renderNowSec;
            const gY = sampleTerrainHeight(city.cartridge, session.probePos.x, session.probePos.z);
            foamStrokeBurst(
              stage.entities,
              session.probePos.x,
              gY,
              session.probePos.z,
              session.probeFacingRad,
              foamStrokePhase++,
            );
          }
        }
      }
      if (!overlay.isOpen && !finaleSession.isActive) {
        const uiBlocksDrive = !inCab && !routed.hasDriveController && tableBarOwnsDrive;
        const uiBlocksTool = !inCab && !routed.hapticTool && tableBarOwnsTool;
        const gazeInput = life.hasSeenTransient && (routed.modality === 'gaze' || routed.modality === 'none');
        const rest = gazeInput ? pinchNeutralPad : null;
        inputSampleScratch.drive = uiBlocksDrive ? pinchNeutralPad : (routed.drive ?? rest);
        inputSampleScratch.tool =
          uiBlocksTool || (gazeInput && routed.handSelect) ? pinchNeutralPad : (routed.tool ?? rest);
        inputSampleScratch.keys = keyboard.levels(keyLevelsScratch);
        inputSampleScratch.head = head;
        inputSampleScratch.boardCentre = boardCentre;
        inputSampleScratch.aim = aim;
        inputSampleScratch.flossAim = flossAim;
        inputSampleScratch.flossDest = flossDest;
        inputSampleScratch.cabHeading = cab.heading;
        inputSampleScratch.dt = rawDt;
        inputSampleScratch.brushSpeed = gestures.brush.brushSpeed;
        inputSampleScratch.suppressFullSpeed = gestures.floss.holdsFullSpeedOff && !comfortPrefs.oneHanded;
        clock.sample(inputSampleScratch);
        if (!clock.isPaused && session.isRunning()) {
          if (tableBarFlossRequested) {
            input.beginFlossGesture(null, null);
            input.fireFlossGesture();
            haptics.pulseUiTap();
            cockpitSound.tick();
          }
          if (tableBarRinseRequested && session.surgeMeter >= SURGE_MAX) {
            pendingPokeSurge = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          }
          if (tableBarDyeRequested) {
            pendingPokeDye = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          }
        }
        if (pourFired) {
          input.pressSurge();
        }
        if (flossRes.event === 'fired') {
          input.fireFlossGesture();
          if (!comfortPrefs.oneHanded && driveGestureHand.present && toolGestureHand.present) {
            flossStrand.show(driveGestureHand, toolGestureHand, 1);
          } else {
            const activeHand = toolGestureHand.present ? toolGestureHand : driveGestureHand;
            if (activeHand.present) {
              strandAnchorScratch.x = activeHand.x;
              strandAnchorScratch.y = activeHand.y;
              strandAnchorScratch.z = activeHand.z - 0.18;
              flossStrand.show(activeHand, strandAnchorScratch, 1);
            }
          }
          flossStrand.snap();
        }
      }
    } else {
      while (gestures.brush.takeStroke()) {
        /* drain while away or calibrating */
      }
      flossStrand.hide();
      haptics.frame(rawDt, null, null);
    }
    if (gestures.floss.isPulling) {
      if (gestures.floss.activeMode === 'two' && driveGestureHand.present && toolGestureHand.present) {
        flossStrand.show(driveGestureHand, toolGestureHand, flossRes.progress);
      } else {
        const activeHand = toolGestureHand.present ? toolGestureHand : driveGestureHand;
        if (activeHand.present) {
          strandAnchorScratch.x = activeHand.x;
          strandAnchorScratch.y = activeHand.y;
          strandAnchorScratch.z = activeHand.z - 0.18;
          flossStrand.show(activeHand, strandAnchorScratch, flossRes.progress);
        }
      }
    }
    flossStrand.update(rawDt, reducedMotion);
    // D3: Fingertip & controller-tip poke for the 4 physical dash buttons (Pause, Dye, Surge, Map).
    let dashPokePause = false;
    let dashPokeMap = false;
    if (inCab && presenting && !presentingAway && !calibPending && !finaleSession.isActive && placeSession.holder === null) {
      cabFrame.updateWorldMatrix(true, false);
      if (hasLeftPokeTip) cabFrame.worldToLocal(pokeCabTipLeft.copy(pokeWorldTipLeft));
      if (hasRightPokeTip) cabFrame.worldToLocal(pokeCabTipRight.copy(pokeWorldTipRight));
      const surgeReady = session.surgeMeter >= 100;
      for (let i = 0; i < DASH_BUTTON_ORDER.length; i++) {
        const id: DashButtonId = DASH_BUTTON_ORDER[i];
        const bounds = DASH_POKE_BOUNDS[i];
        let leftTip: { x: number; y: number; z: number } | null = null;
        if (hasLeftPokeTip) {
          cabTipToDashButtonLocal(id, pokeCabTipLeft, pokeLocalScratch);
          leftTip = pokeLocalScratch;
        }
        stepOwnedPoke(dashPokeOwnLeft, i, dashPokeLeft[i], leftTip, bounds, rawDt, dashPokeResLeft);

        let rightTip: { x: number; y: number; z: number } | null = null;
        if (hasRightPokeTip) {
          cabTipToDashButtonLocal(id, pokeCabTipRight, pokeLocalScratch);
          rightTip = pokeLocalScratch;
        }
        stepOwnedPoke(dashPokeOwnRight, i, dashPokeRight[i], rightTip, bounds, rawDt, dashPokeResRight);

        const shared = combineTwoHandPoke(dashPokeShared[i], dashPokeResLeft, dashPokeResRight);
        const ready = id === 'surge' ? surgeReady : true;
        shell.lamps.setButtonState(id, !overlay.isOpen && shared.near, !overlay.isOpen && shared.pressed, ready);
        if ((shared.justPressed || (gazeButton === id && routed.handSelect && !handsActiveIn(routed))) && !overlay.isOpen && !cityTransition.isActive) {
          if (gazeButton === id) gazeButton = null;
          if (id === 'pause') {
            dashPokePause = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          } else if (id === 'dye') {
            pendingPokeDye = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          } else if (id === 'surge' && surgeReady) {
            pendingPokeSurge = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          } else if (id === 'map') {
            dashPokeMap = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          }
        }
      }
      if (!hasLeftPokeTip) resetFingerOwnership(dashPokeOwnLeft);
      if (!hasRightPokeTip) resetFingerOwnership(dashPokeOwnRight);
    } else {
      for (let i = 0; i < DASH_BUTTON_ORDER.length; i++) {
        resetPokeState(dashPokeLeft[i]);
        resetPokeState(dashPokeRight[i]);
        dashPokeShared[i].wasHeld = false;
        dashPokeShared[i].near = false;
        dashPokeShared[i].pressed = false;
        dashPokeShared[i].justPressed = false;
        dashPokeShared[i].justReleased = false;
        const id = DASH_BUTTON_ORDER[i];
        shell.lamps.setButtonState(id, false, false, id === 'surge' ? session.surgeMeter >= 100 : true);
      }
      resetFingerOwnership(dashPokeOwnLeft);
      resetFingerOwnership(dashPokeOwnRight);
    }

    // D5: Steering-hand Wrist Panel (inner wrist facing eyes >= 0.3 s, hysteresis off > 60 deg, hidden under cards/flights/grab).
    const wristDriveIsLeft = comfortPrefs.hand !== 'left';
    const wristDriveHand = wristDriveIsLeft ? routed.hands.left : routed.hands.right;
    const wristCanEvaluate = Boolean(
      inCab &&
      presenting &&
      !presentingAway &&
      !calibPending &&
      !overlay.isOpen &&
      !finaleSession.isActive &&
      placeSession.holder === null &&
      !cityTransition.isActive &&
      wristDriveHand.tracked &&
      wristDriveHand.palm.valid &&
      wristDriveHand.wrist.valid &&
      !routed.grab.stickHeld &&
      headRefForHands !== null,
    );
    lastWristAngleDeg = wristCanEvaluate
      ? innerWristAngleDeg(wristDriveHand.palm.position, wristDriveHand.palm.up, headRefForHands)
      : null;
    const wristShown = wristFacing(wristFacingState, lastWristAngleDeg, rawDt);
    if (wristShown && headRefForHands) {
      refPointToCab(wristDriveHand.wrist.position, cab.calib, wristPosCabScratch);
      refDirToCab(wristDriveHand.palm.up, cab.calib.yaw, wristUpCabScratch);
      refPointToCab(headRefForHands, cab.calib, wristHeadCabScratch);
      wristPanel.placeOnWrist(wristPosCabScratch, wristUpCabScratch, wristHeadCabScratch);
      wristPanel.mesh.visible = true;

      // The other hand's fingertip presses the wrist panel's 4 buttons via D3's pokeStep.
      const otherHasTip = wristDriveIsLeft ? hasRightPokeTip : hasLeftPokeTip;
      const otherWorldTip = wristDriveIsLeft ? pokeWorldTipRight : pokeWorldTipLeft;
      const surgeReadyWrist = session.surgeMeter >= 100;
      for (let i = 0; i < WRIST_BUTTON_SPECS.length; i++) {
        const spec = WRIST_BUTTON_SPECS[i];
        let tipLocal: { x: number; y: number; z: number } | null = null;
        if (otherHasTip) {
          wristPanel.worldTipToButtonLocal(otherWorldTip, i, pokeLocalScratch);
          tipLocal = pokeLocalScratch;
        }
        stepOwnedPoke(wristPokeOwn, i, wristPokeStates[i], tipLocal, spec.bounds, rawDt, wristPokeRes);
        wristButtonVisuals[i].near = wristPokeRes.phase !== 'idle';
        wristButtonVisuals[i].pressed = wristPokeRes.pressed;
        if (wristPokeRes.justPressed) {
          if (spec.id === 'dye') {
            pendingPokeDye = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          } else if (spec.id === 'surge' && surgeReadyWrist) {
            pendingPokeSurge = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          } else if (spec.id === 'map') {
            dashPokeMap = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          } else if (spec.id === 'pause') {
            dashPokePause = true;
            haptics.pulseUiTap();
            cockpitSound.tick();
          }
        }
      }
      if (!otherHasTip) resetFingerOwnership(wristPokeOwn);

      // Populate pooled zone progress & surge model, then repaint only when the key changes.
      const distCount = Math.min(wristZonePool.length, city.cartridge.districts.length);
      wristZoneActiveList.length = 0;
      const activeZoneIdx = zoneIndexAt(session.probePos.x, session.probePos.z, city.cartridge.districts);
      for (let i = 0; i < distCount; i++) {
        const slot = wristZonePool[i];
        slot.clean = session.grid.getDistrictCleanRatio(i);
        slot.sealed = Boolean(session.sealedDistricts[i]);
        slot.active = i === activeZoneIdx;
        wristZoneActiveList.push(slot);
      }
      wristPanelModelScratch.surgeRatio = session.surgeMeter / 100;
      wristPanelModelScratch.surgeReady = surgeReadyWrist;
      wristPanelModelScratch.paused = overlay.isSettingsPaused;
      wristPanelModelScratch.highContrast = comfortPrefs.highContrast;
      wristPanel.paint(wristPanelModelScratch as WristPanelModel);
    } else {
      wristPanel.mesh.visible = false;
      resetWristPokeState();
    }

    // View actions, once a frame: snap/smooth turn in the cab; Y (M) starts the map switch; holding the
    // centred left stick down opens the in-VR Pause card.
    const acts = input.takeViewActions(viewActionsScratch);
    cab.smoothTurnRate = 0;
    // (While a card is open the sticks are not read, so this only ever opens one; B/Y closes it.)
    if (
      !presentingAway &&
      (acts.menu || routed.pauseRequest || dashPokePause) &&
      !cityTransition.isActive &&
      !finaleSession.isActive &&
      placeSession.holder === null &&
      !overlay.isOpen
    ) {
      overlay.openPause(0.25, presenting);
    }
    // Turning and the map: not under a card, nor behind a finale (it has the stage, and the cab stays put).
    const steering = !overlay.isOpen && !finaleSession.isActive && placeSession.holder === null;
    if (acts.snap !== 0 && inCab && !viewSwitch.switching && steering) {
      cab.heading = wrapAngle(cab.heading + acts.snap * THREE.MathUtils.degToRad(cab.snapDeg));
      input.setCabHeading(cab.heading);
      // Turn the brush boom along with the cab on snap turns when not deliberately pointing elsewhere.
      if (!session.probeZip && !aim) session.probeFacingRad = cab.heading;
    }
    if (acts.smoothTurn !== 0 && inCab && !viewSwitch.switching && steering) {
      cab.smoothTurnRate = Math.abs(acts.smoothTurn);
      cab.heading = wrapAngle(cab.heading + acts.smoothTurn * THREE.MathUtils.degToRad(SMOOTH_TURN_DEG_PER_SEC) * rawDt);
      input.setCabHeading(cab.heading);
      if (!session.probeZip && !aim && session.probeSpeed < 0.25) session.probeFacingRad = cab.heading;
    }
    if ((acts.map || dashPokeMap) && steering && state.mode !== 'immersive-ar' && viewSwitch.press()) {
      input.holdUntilNeutral();
      inputRouter.releaseLatches();
      gestures.reset();
      flossStrand.hide();
    }
    if (!simHeld) {
      stepCtx.city = city;
      stepCtx.timeMs = timeMs;
      stepCtx.presenting = presenting;
      stepCtx.head = head;
      stepCtx.headRight = headRight;
      const lf = clock.frame(timeMs, stepSimFrame);
      alpha = lf.alpha;
      if (TEST_HOOKS) {
        if (prevLoopFrame !== null && lf !== prevLoopFrame) countAlloc('FixedStepLoop.frame');
        prevLoopFrame = lf;
        if (held.sim) alpha = 1;
        frameLog.push({ xrFrame: state.xrFrames, steps: lf.steps, paused: clock.isPaused, timeMs, frameDt: lf.frameDt });
        if (frameLog.length > 240) frameLog.shift();
      }
    }
    // Clear contextual Floss Zip guidance and any unconsumed dash-poke flags if sim cannot consume them.
    if (!session.isRunning() || overlay.isOpen || simHeld) {
      pendingPokeDye = false;
      pendingPokeSurge = false;
    }
    if (!inCab || !session.isRunning() || overlay.isOpen) {
      cab.assists.guidance = null;
      zipReadyWasShown = false;
    }

    // Stereo 3D City Finale, 5-City Grand Ending, and Victory Sanctuary lifecycle.
    if (finaleNeedsRecenter && pads.viewer) {
      finaleSession.recenter(pads.viewer);
      finaleNeedsRecenter = false;
    }
    const finalePlayingNow = finaleSession.isActive && finaleSession.isPlayingShow;
    if (finalePlayingNow !== lastFinalePlaying) {
      gazeFlightId++;
      gazeFlightTarget = null;
      gazeFlightTargetId = 0;
      gazeFlightCommit = null;
      lastFinalePlaying = finalePlayingNow;
      // The cockpit puts its work away for the flight, and the dash is back at once after it.
      shell.setFlightView(finalePlayingNow);
      if (!finalePlayingNow) panelClock = PANEL_REFRESH_SEC;
    }
    if (finaleSession.stage !== 'idle') {
      const recenterLvl = finaleSession.isActive
        ? recenterFade.frame(rawDt, !finaleNeedsRecenter)
        : recenterFade.level;
      finaleSession.setExtraFade(Math.max(recenterLvl, cityTransition.level));
      finaleStepCtxScratch.dt = rawDt;
      finaleStepCtxScratch.presenting = presenting;
      finaleStepCtxScratch.away = presentingAway;
      finaleStepCtxScratch.viewer = pads.viewer;
      finaleStepCtxScratch.bHeld = buttonDown(routed.tool, XR_BUTTON.secondary) || finaleKeyB;
      finaleStepCtxScratch.xHeld = buttonDown(routed.drive, XR_BUTTON.primary) || finaleKeyX;
      finaleStepCtxScratch.aHeld =
        buttonDown(routed.tool, XR_BUTTON.primary) ||
        buttonDown(routed.tool, XR_BUTTON.trigger) ||
        buttonDown(routed.drive, XR_BUTTON.trigger) ||
        routed.handSelect;
      const inHands = handsActiveIn(routed);
      if (routed.cardReleasePulse && gazeFlightTarget && gazeFlightTargetId === gazeFlightId) {
        gazeFlightCommit = gazeFlightTarget;
        gazeFlightTarget = null;
        gazeFlightTargetId = 0;
      } else if (!inputRouter.pinch.isActive && !inputRouter.pinch.cardReleasePulse) {
        gazeFlightTarget = null;
        gazeFlightTargetId = 0;
      }
      if (gazeFlightCommit === 'views') {
        finaleStepCtxScratch.xHeld = true;
      } else if (gazeFlightCommit === 'skip') {
        gazeFlightSkipLeftSec = 0.65;
      }
      gazeFlightCommit = null;
      if (gazeFlightSkipLeftSec > 0 && !presentingAway) {
        finaleStepCtxScratch.bHeld = true;
        gazeFlightSkipLeftSec = Math.max(0, gazeFlightSkipLeftSec - rawDt);
      } else if (presentingAway) {
        gazeFlightSkipLeftSec = 0;
      }
      finaleStepCtxScratch.handMode = inHands;
      finaleStepCtxScratch.handPinchHeld = inHands ? routed.handSelect : false;
      finaleStepCtxScratch.ray = routed.rays[0] ?? null;
      finaleStepCtxScratch.secondaryRay = routed.rays[1] ?? null;
      finaleOwnsRender = finaleSession.step(finaleStepCtxScratch);
      // In the flight the cockpit's frame rides along, and the comfort edge closes over the fastest stretches.
      captionStrip.show(null);
      const speed = finaleSession.rideSpeedMps;
      if (speed !== null) {
        cab.vignette = ease(
          cab.vignette,
          flightVignetteTarget(comfortPrefs.vignette, speed, RIDE_COMFORT.maxSpeed),
          rawDt,
          VIGNETTE_TIME_CONSTANT_SEC,
        );
        shell.setOverlay(cab.vignette, 0);
        if (city && panelClock >= PANEL_REFRESH_SEC) {
          panelClock = 0;
          const line = finaleSession.isWaitingForLaunch ? 'All clean! Ready to fly?' : 'All clean! Enjoy the flight!';
          const model = panelModel(city.session, city.mode, t);
          dash.show({ ...model, goal: t(line), goalEnglish: line, accent: 'gold' }, gaugeModel(city.session, city.mode));
        }
        // The cards and the coach's see-through glove would stand in the middle of the flight.
        dash.group.visible = false;
        if (coachGhostGlove) coachGhostGlove.visible = false;
      } else if (finaleOwnsRender) {
        cab.vignette = 0;
        shell.setOverlay(0, 0);
      }
    }

    // D3: Place cab cards at fingertip reach (0.65 m, or 0.5 m when Reach=near) when hands are in use.
    if (inCab && overlay.isOpen && !finaleSession.isActive && !homeWorld.isActive) {
      const wantReach = stepCabCardReach(overlayCard.isCabReachMode, handsActiveIn(routed), rawDt, cardReachLeaveTimer);
      if (overlayCard.isCabReachMode !== wantReach) {
        overlayCard.attachToCab(cabFrame, wantReach, comfortPrefs.reach);
      }
    } else {
      cardReachLeaveTimer.sec = 0;
    }

    // D3 / Sprint 07: Fingertip & controller-tip direct poke with strict per-finger ownership (zero allocations).
    const cardMode = overlay.isOpen ? overlay.mode : 'none';
    const cardTab = overlay.isOpen ? overlay.settingsTab : 'play';
    const cardConfirm = overlay.isOpen ? overlay.pauseConfirmRestart : false;
    const cardMore = overlay.isOpen ? overlay.victoryMoreOpen : false;
    const cardView = overlay.isOpen ? overlay.victoryView : 'result';
    if (
      cardMode !== lastCardMode ||
      cardTab !== lastCardTab ||
      cardConfirm !== lastCardConfirm ||
      cardMore !== lastCardMore ||
      cardView !== lastCardView
    ) {
      resetCardPokeState();
      lastCardMode = cardMode;
      lastCardTab = cardTab;
      lastCardConfirm = cardConfirm;
      lastCardMore = cardMore;
      lastCardView = cardView;
    }
    let pokeCardRay: AimRay | null = null;
    let pokeHoverRay: AimRay | null = null;
    let cardPokeJustPressed = false;
    if (overlay.isOpen && presenting && !presentingAway && !calibPending) {
      const metresPerWorldUnit = 1 / Math.max(1e-4, rig.scale.x);
      let leftHitIdx = -1;
      let rightHitIdx = -1;
      if (
        hasLeftPokeTip &&
        overlayCard.worldTipToPokeSpace(
          pokeWorldTipLeft,
          metresPerWorldUnit,
          pokeCardLocalXYLeft,
          pokeLocalScratch,
          pokeCardHalfSizeScratch,
        )
      ) {
        const hitL = overlayCard.hitTestLocal(pokeCardLocalXYLeft.x, pokeCardLocalXYLeft.y);
        leftHitIdx = hitL ? hitL.buttonIndex : -1;
        if (cardPokeOwnLeft.lockedButton >= 0 && pokeLocalScratch.z >= TUNING.pokeRearmM.value) {
          cardPokeOwnLeft.lockedButton = -1;
        }
        stepOwnedPoke(
          cardPokeOwnLeft,
          leftHitIdx,
          cardPokeLeft,
          leftHitIdx >= 0 ? pokeLocalScratch : null,
          pokeCardHalfSizeScratch,
          rawDt,
          cardPokeResLeft,
        );
      } else {
        pokeStep(cardPokeLeft, null, pokeCardHalfSizeScratch, rawDt, cardPokeResLeft);
        resetFingerOwnership(cardPokeOwnLeft);
      }
      if (
        hasRightPokeTip &&
        overlayCard.worldTipToPokeSpace(
          pokeWorldTipRight,
          metresPerWorldUnit,
          pokeCardLocalXYRight,
          pokeLocalScratch,
          pokeCardHalfSizeScratch,
        )
      ) {
        const hitR = overlayCard.hitTestLocal(pokeCardLocalXYRight.x, pokeCardLocalXYRight.y);
        rightHitIdx = hitR ? hitR.buttonIndex : -1;
        if (cardPokeOwnRight.lockedButton >= 0 && pokeLocalScratch.z >= TUNING.pokeRearmM.value) {
          cardPokeOwnRight.lockedButton = -1;
        }
        stepOwnedPoke(
          cardPokeOwnRight,
          rightHitIdx,
          cardPokeRight,
          rightHitIdx >= 0 ? pokeLocalScratch : null,
          pokeCardHalfSizeScratch,
          rawDt,
          cardPokeResRight,
        );
      } else {
        pokeStep(cardPokeRight, null, pokeCardHalfSizeScratch, rawDt, cardPokeResRight);
        resetFingerOwnership(cardPokeOwnRight);
      }
      const pressRes = resolveTwoHandCardPoke(
        cardPokeShared,
        cardPokeResLeft,
        cardPokeOwnLeft,
        leftHitIdx,
        pokeCardLocalXYLeft.x,
        pokeCardLocalXYLeft.y,
        cardPokeResRight,
        cardPokeOwnRight,
        rightHitIdx,
        pokeCardLocalXYRight.x,
        pokeCardLocalXYRight.y,
        inputRouter.getPrefs().hand,
        cardPokePressRes,
      );
      if (pressRes.justPressed && pressRes.finger !== 'none') {
        overlayCard.writeNormalRayAt(pressRes.localX, pressRes.localY, pokeCardRayScratch);
        pokeCardRay = pokeCardRayScratch;
        cardPokeJustPressed = true;
      } else {
        const hoverRight = cardPokeResRight.phase === 'near' && rightHitIdx >= 0;
        const hoverLeft = cardPokeResLeft.phase === 'near' && leftHitIdx >= 0;
        if (hoverRight) {
          overlayCard.writeNormalRayAt(pokeCardLocalXYRight.x, pokeCardLocalXYRight.y, pokeCardRayScratch);
          pokeHoverRay = pokeCardRayScratch;
        } else if (hoverLeft) {
          overlayCard.writeNormalRayAt(pokeCardLocalXYLeft.x, pokeCardLocalXYLeft.y, pokeCardRayScratch);
          pokeHoverRay = pokeCardRayScratch;
        }
      }
    } else {
      resetCardPokeState();
    }

    let triggerRay: UiRay | null = null;
    for (let i = 0; i < routed.rays.length; i++) {
      if (routed.rays[i].justSelected) {
        triggerRay = routed.rays[i];
        break;
      }
    }
    const anyRawTrigger =
      buttonDown(routed.tool, XR_BUTTON.trigger) ||
      buttonDown(routed.drive, XR_BUTTON.trigger) ||
      routed.handSelect;
    let cardRay: AimRay | null;
    let cardTriggerLevel: boolean;
    if (cardPokeJustPressed && pokeCardRay) {
      cardRay = pokeCardRay;
      cardTriggerLevel = true;
    } else if (triggerRay !== null) {
      cardRay = triggerRay;
      cardTriggerLevel = true;
    } else if (routed.triggerEdgeMissingRay) {
      cardRay = null;
      cardTriggerLevel = anyRawTrigger;
    } else if (anyRawTrigger) {
      // Trigger held without a fresh initiating edge: keep OverlayInputGuard latched unreleased without clicking hover target.
      cardRay = null;
      cardTriggerLevel = true;
    } else {
      cardRay = pokeHoverRay ?? selectCardRay(routed.rays, overlay.isOpen, hitsOverlayCard);
      cardTriggerLevel = false;
    }
    overlayStepLevelsScratch.a = buttonDown(routed.tool, XR_BUTTON.primary);
    overlayStepLevelsScratch.b = buttonDown(routed.tool, XR_BUTTON.secondary);
    overlayStepLevelsScratch.x = buttonDown(routed.drive, XR_BUTTON.primary);
    overlayStepLevelsScratch.y = buttonDown(routed.drive, XR_BUTTON.secondary);
    overlayStepLevelsScratch.trigger = cardTriggerLevel;
    overlayStepLevelsScratch.stickY =
      Math.abs(routed.drive?.axes[3] ?? 0) >= Math.abs(routed.tool?.axes[3] ?? 0)
        ? (routed.drive?.axes[3] ?? 0)
        : (routed.tool?.axes[3] ?? 0);
    overlayStepLevelsScratch.stickX =
      Math.abs(routed.drive?.axes[2] ?? 0) >= Math.abs(routed.tool?.axes[2] ?? 0)
        ? (routed.drive?.axes[2] ?? 0)
        : (routed.tool?.axes[2] ?? 0);
    overlayStepInputScratch.dt = rawDt;
    overlayStepInputScratch.presenting = presenting;
    overlayStepInputScratch.away = presentingAway;
    overlayStepInputScratch.reducedMotion = reducedMotion;
    overlayStepInputScratch.ray = cardRay;
    const blockPlace = overlay.isOpen || life.isAway || cityTransition.isActive;
    overlay.step(overlayStepInputScratch);

    // H3: Prologue enamel crystal (borrows rig as 'prologue', pauses gameplay).
    if ((blockPlace || overlay.isOpen || cityTransition.isActive) && (homeWorld.isActive || prologueWorld.isActive)) {
      if (prologueWorld.isActive && prologueNeedsRecenter && pads.viewer && !life.isAway) {
        prologueWorld.recenter(pads.viewer);
        prologueNeedsRecenter = false;
      }
      if (homeWorld.isActive && homeNeedsRecenter && pads.viewer && !life.isAway) {
        homeWorld.recenter(pads.viewer);
        homeNeedsRecenter = false;
      }
      homeOwnsRender = homeWorld.isActive;
      prologueOwnsRender = prologueWorld.isActive;
      homeWorld.guardInput();
      prologueWorld.guardInput();
      tableHandBar.setVisible(false);
      prevTableHandTipLeft = null;
      prevTableHandTipRight = null;
    } else if (prologueWorld.isActive) {
      if (prologueNeedsRecenter && pads.viewer && !life.isAway) {
        prologueWorld.recenter(pads.viewer);
        prologueNeedsRecenter = false;
      }
      homeHandTipsScratch.length = 0;
      if (hasLeftPokeTip) homeHandTipsScratch.push(pokeWorldTipLeft);
      if (hasRightPokeTip) homeHandTipsScratch.push(pokeWorldTipRight);
      const routerPrefs = inputRouter.getPrefs();
      const leftHand: PrologueHandPose | null = fillPrologueHand('left', routed, routerPrefs, prologueLeftHandScratch);
      const rightHand: PrologueHandPose | null = fillPrologueHand('right', routed, routerPrefs, prologueRightHandScratch);
      prologueStepCtxScratch.dt = rawDt;
      prologueStepCtxScratch.presenting = presenting;
      prologueStepCtxScratch.viewer = pads.viewer;
      prologueStepCtxScratch.rays = routed.rays;
      prologueStepCtxScratch.selectPressed =
        buttonDown(routed.tool, XR_BUTTON.trigger) ||
        buttonDown(routed.drive, XR_BUTTON.trigger) ||
        routed.handSelect;
      prologueStepCtxScratch.confirmPressed = buttonDown(routed.tool, XR_BUTTON.primary);
      prologueStepCtxScratch.skipPressed = buttonDown(routed.tool, XR_BUTTON.secondary) || buttonDown(routed.drive, XR_BUTTON.secondary);
      prologueStepCtxScratch.handTips = homeHandTipsScratch;
      prologueStepCtxScratch.leftHand = leftHand;
      prologueStepCtxScratch.rightHand = rightHand;
      prologueOwnsRender = prologueWorld.step(prologueStepCtxScratch);
      tableHandBar.setVisible(false);
      prevTableHandTipLeft = null;
      prevTableHandTipRight = null;
    } else if (homeWorld.isActive) {
      if (homeNeedsRecenter && pads.viewer && !life.isAway) {
        homeWorld.recenter(pads.viewer);
        homeNeedsRecenter = false;
      }
      // The blocking overlay branch above guards Home until its controls are released.
      homeOwnsRender = homeWorld.step(homeInput.sample(
        routed, rawDt, presenting, pads.viewer,
        hasLeftPokeTip ? pokeWorldTipLeft : null, hasRightPokeTip ? pokeWorldTipRight : null,
      ));
      tableHandBar.setVisible(false);
      prevTableHandTipLeft = null;
      prevTableHandTipRight = null;
    } else {
      if (tableBarActiveThisFrame && !overlay.isOpen && !finaleSession.isActive) {
        if (tableBarPauseRequested) {
          tableBarOwnsDrive = false;
          tableBarOwnsTool = false;
          pendingPokeDye = false;
          pendingPokeSurge = false;
          overlay.openPause(0.25, true);
        } else if (tableBarCabRequested) {
          if (state.mode !== 'immersive-ar' && viewSwitch.press()) {
            haptics.pulseUiTap();
            cockpitSound.tick();
            tableBarOwnsDrive = false;
            tableBarOwnsTool = false;
            pendingPokeDye = false;
            pendingPokeSurge = false;
            input.holdUntilNeutral();
            inputRouter.releaseLatches();
            gestures.reset();
            flossStrand.hide();
          }
        }
      }
    }

    // Handle place-to-place handoffs triggered inside step() (e.g. Prologue -> Home or Home -> Prologue)
    // so the newly active place owns this frame's render and gameplay never clobbers its borrowed rig.
    if (prologueWorld.isActive && !prologueOwnsRender) {
      if (prologueNeedsRecenter && pads.viewer && !life.isAway) {
        prologueWorld.recenter(pads.viewer);
        prologueNeedsRecenter = false;
      }
      prologueOwnsRender = true;
    } else if (homeWorld.isActive && !homeOwnsRender) {
      if (homeNeedsRecenter && pads.viewer && !life.isAway) {
        homeWorld.recenter(pads.viewer);
        homeNeedsRecenter = false;
      }
      homeOwnsRender = true;
    }

    if (homeWorld.isActive || prologueWorld.isActive) {
      const prefs = inputRouter.getPrefs();
      const left = presentingAway ? null : fillPrologueHand('left', routed, prefs, prologueLeftHandScratch);
      const right = presentingAway ? null : fillPrologueHand('right', routed, prefs, prologueRightHandScratch);
      homeWorld.stepHands(rawDt, left, right);
      prologueWorld.stepHands(rawDt, left, right);
    }

    const inSanctuary = finaleOwnsRender && finaleSession.stage === 'sanctuary';
    pointerFramePresenting = presenting;
    pointerFrameAway = presentingAway;
    pointerStepScratch.rays = routed.rays;
    pointerStepScratch.modality = routed.modality;
    pointerStepScratch.leadingHand = inputRouter.leadingHand;
    pointerStepScratch.canPoint = overlay.isOpen || homeWorld.isActive || prologueWorld.isActive;
    pointerStepScratch.inFlight = finaleSession.stage === 'curtain' || finaleSession.stage === 'playing';
    pointerStepScratch.away = presentingAway;
    pointerStepScratch.worldUnitsPerMetre = Math.max(1e-4, rig.scale.x);
    pointerStepScratch.renderOrder = overlayCard.mesh.renderOrder + 1;
    pointerStepScratch.hostScene = prologueWorld.isActive && prologueWorld.activeScene
      ? prologueWorld.activeScene
      : homeWorld.isActive && homeWorld.activeScene
        ? homeWorld.activeScene
        : inSanctuary && finaleSession.activeScene
          ? finaleSession.activeScene
          : scene;
    pointerRays.step(pointerStepScratch);
  } else {
    pointerRays.hide();
  }
  if (TEST_HOOKS) {
    simHeld = held.sim;
    visualsHeld = held.visuals;
  }
  if (!visualsHeld) renderNowSec = timeMs / 1000;
  if (TEST_HOOKS) {
    if (held.visualAt !== null) renderNowSec = held.visualAt;
  }
  const frameDt = visualsHeld ? 0 : rawDt;
  panelClock += rawDt;
  // The map switch: the view changes on the frame after a fully closed one has been drawn.
  const switched = viewSwitch.frame(frameDt);
  if (switched) applyView(switched, true);
  if (city) city.session.beginRenderInterpolation(alpha);
  try {
    const prologueScene = prologueOwnsRender ? prologueWorld.activeScene : null;
    if (prologueScene) {
      cockpitSound.setHumAllowed(false);
      const recenterLvl = recenterFade.frame(frameDt, !prologueNeedsRecenter && !prologueWorld.awaitsSky);
      shell.setOverlay(0, Math.max(recenterLvl, cityTransition.level));
      if (presenting) {
        state.xrFrames++;
        renderer.render(prologueScene, xrCamera);
        state.xrViews = renderer.xr.getCamera().cameras.length;
        counts.xr = renderer.info.render.calls;
        counts.xrTris = renderer.info.render.triangles;
      } else {
        state.frames++;
        renderer.render(prologueScene, prologueWorld.activePreviewCamera);
        counts.preview = renderer.info.render.calls;
      }
      if (TEST_HOOKS) frameThrew = false;
      return;
    }
    const homeScene = homeOwnsRender ? homeWorld.activeScene : null;
    if (homeScene) {
      cockpitSound.setHumAllowed(false);
      const recenterLvl = recenterFade.frame(frameDt, !homeNeedsRecenter && !homeWorld.awaitsSky);
      shell.setOverlay(0, Math.max(recenterLvl, cityTransition.level));
      if (presenting) {
        state.xrFrames++;
        renderer.render(homeScene, xrCamera);
        state.xrViews = renderer.xr.getCamera().cameras.length;
        counts.xr = renderer.info.render.calls;
        counts.xrTris = renderer.info.render.triangles;
      } else {
        state.frames++;
        renderer.render(homeScene, homeWorld.activePreviewCamera);
        counts.preview = renderer.info.render.calls;
      }
      if (TEST_HOOKS) frameThrew = false;
      return;
    }
    const finaleScene = finaleOwnsRender ? finaleSession.activeScene : null;
    if (TEST_HOOKS && extraBudgetGroup) {
      const hostScene = finaleScene ?? scene;
      if (extraBudgetGroup.parent !== hostScene) hostScene.add(extraBudgetGroup);
    }
    if (finaleScene) {
      cockpitSound.setHumAllowed(false);
      if (TEST_HOOKS) {
        if (held.hideOverlay) shell.overlay.visible = false;
      }
      if (presenting) {
        state.xrFrames++;
        renderer.render(finaleScene, xrCamera);
        state.xrViews = renderer.xr.getCamera().cameras.length;
        counts.xr = renderer.info.render.calls;
        counts.xrTris = renderer.info.render.triangles;
      } else {
        state.frames++;
        renderer.render(finaleScene, finaleSession.activePreviewCamera);
        counts.preview = renderer.info.render.calls;
      }
      if (TEST_HOOKS) frameThrew = false;
      return;
    }
    const camera = presenting ? xrCamera : previewCam();
    if (city && fit) {
      const inCab = viewSwitch.view === 'cab';
      let firstRunPauseHintActive = false;
      if (!firstRunPauseHint.isDismissed && !overlay.isOpen && city.session.isRunning()) {
        pauseHintOptsScratch.firstRunSave = isFirstRunSave(saves.getSave());
        pauseHintOptsScratch.elapsedSec = city.session.getElapsedSec();
        pauseHintOptsScratch.delaySec = TUNING.firstRunPauseDelaySec.value;
        pauseHintOptsScratch.holdSec = TUNING.firstRunPauseHoldSec.value;
        firstRunPauseHintActive = firstRunPauseHint.isActive(pauseHintOptsScratch);
      }
      if (inCab && placeSession.holder === null) seatCab(city, frameDt);
      if (sealFlight.step(frameDt, inCab && !overlay.isOpen && !reducedMotion && !finaleOwnsRender)) {
        shell.lamps.flashSeal(renderNowSec);
        panelClock = PANEL_REFRESH_SEC;
      }
      // Read the eye world position before syncing beacons (and before non-cab panel facing) so beacons use this frame's eye.
      camera.getWorldPosition(eye);
      if (inCab) syncBeacons();
      if (inCab) {
        steerNeedle(city, rawDt);
        shell.lamps.setSpeedCapped(input.speedCapped);
        shell.lamps.setPauseState(overlay.isSettingsPaused, firstRunPauseHintActive);
        shell.lamps.update(renderNowSec, reducedMotion, frameDt);
      }
      // The cab's sky hangs in city bearings (turned against the cab's yaw), on the render clock.
      if (inCab && cab.pose) cabSky.setYaw(cab.pose.yaw);
      if (inCab) cabSky.update(renderNowSec, reducedMotion);
      // The table has no sky, but its street takes its colours from it.
      else cabSky.painted.update(renderNowSec);
      // G1.5 + G4.2: the stick and the lever follow the input on real frame time; lever rattles with scrub bite.
      let scrubForStage = city.session.isRunning() && !simHeld && input.scrubHeld && city.session.probeZip === null;
      let biteForStage = simHeld ? 0 : scrubFeel.bite;
      if (TEST_HOOKS) {
        if (held.forceScrub) scrubForStage = true;
        if (held.forceBite !== null) biteForStage = held.forceBite;
      }
      const calibReady = !(inCab ? cab.needsCalib : tablePose.needsCalib);
      if (inCab) {
        shell.controls.update(rawDt, input.stickHeld, input.scrubHeld || scrubForStage, biteForStage, renderNowSec, reducedMotion);
        shell.controls.updateGloves(
          presenting && calibReady ? lastRouted.grab.driveGlove : null,
          presenting && calibReady ? lastRouted.grab.toolGlove : null,
          reducedMotion ? 1 : rawDt,
        );
      }
      if (coachGhostGlove) {
        const gp =
          inCab && !overlay.isOpen && city.session.isRunning() && vrCoach.isActive
            ? vrCoach.ghost(lastCoachStep as Parameters<typeof formatCoachLine>[0] | null, renderNowSec, reducedMotion, comfortPrefs.hand === 'left')
            : null;
        if (gp && gp.visible) {
          coachGhostGlove.visible = true;
          coachGhostGlove.position.set(gp.x, gp.y, gp.z);
          coachGhostGlove.rotation.set(gp.rotX, gp.rotY, gp.rotZ);
          coachGhostGlove.scale.set(gp.mirrored ? -gp.scale : gp.scale, gp.scale, gp.scale);
          bendFingers(coachGhostGlove.geometry, ghostFingers(gp.step), reducedMotion ? 1 : rawDt);
        } else {
          coachGhostGlove.visible = false;
        }
      }
      haptics.updateScrub(rawDt, presenting && !(presenting && life.isAway) && !overlay.isOpen && scrubForStage, biteForStage);
      const humLive =
        inCab &&
        presenting &&
        !life.isPaused &&
        !overlay.isOpen &&
        !finaleSession.isActive &&
        !simHeld &&
        city.session.isRunning();
      cockpitSound.setHumAllowed(humLive);
      cockpitSound.setSpeed(humLive ? cab.lastSpeedMps : 0);
      // One fade over the view: the largest of the map switch, recenter comfort fade, city transition, blink and lean.
      // Hold recenterFade closed until the newly calibrated pose has been captured and drawn once, and the city's sky is up.
      citySky.step(rawDt);
      const recenterLevel = recenterFade.frame(frameDt, calibReady && !citySky.awaitsSky);
      const fade = Math.max(viewSwitch.level, recenterLevel, cityTransition.level, inCab ? Math.max(cab.motion.level, leanFade(cab.lean)) : 0);
      shell.setOverlay(inCab ? cab.vignette : 0, fade);
      if (TEST_HOOKS) {
        if (held.hideOverlay) shell.overlay.visible = false;
      }
      if (muteNoticeText) {
        muteNoticeLeftSec = Math.max(0, muteNoticeLeftSec - rawDt);
        if (muteNoticeLeftSec <= 0) muteNoticeText = null;
      }
      if (sealNoticeText) {
        sealNoticeLeftSec = Math.max(0, sealNoticeLeftSec - rawDt);
        if (sealNoticeLeftSec <= 0) sealNoticeText = null;
      }
      if (crossingNoticeText && !cityTransition.isActive && !life.isPaused && !overlay.isOpen && fade < 0.5) {
        crossingNoticeLeftSec = Math.max(0, crossingNoticeLeftSec - rawDt);
        if (crossingNoticeLeftSec <= 0) crossingNoticeText = null;
      }
      if (panelClock >= PANEL_REFRESH_SEC) {
        panelClock = 0;
        // Refresh contextual Quest cab Floss Zip guidance at 10 Hz (far-mouth reticle + dash prompt + tap).
        if (inCab && city.session.isRunning() && !overlay.isOpen) {
          const knockedNow = city.session.getElapsedSec() < cab.knockUntilSec - 1e-9;
          const guidance = cab.assists.refreshGuidance(city.session, cab.heading, knockedNow, activeControlNames().floss);
          const nowReady = guidance?.kind === 'ready';
          if (nowReady && !zipReadyWasShown && presenting && !(presenting && life.isAway) && timeMs >= gateBeaconSuppressedUntilMs) {
            haptics.pulseZipReady();
          }
          zipReadyWasShown = nowReady;
        }
        // G4.3 + F5: refresh one district's coarse dirty bins per 10 Hz tick, fire patch-done payoffs,
        // and gently glint remaining dirty patches when the current unsealed zone has < 5% left.
        // Always drain finished bins so pauses/cards/frozen frames never fire stale bursts on return.
        const nDist = city.cartridge.districts.length;
        if (nDist > 0) {
          const refreshedIdx = dirtyCacheDistrictCursor % nDist;
          dirtyCache.refreshDistrict(city.session.grid, refreshedIdx);
          dirtyCacheDistrictCursor = (dirtyCacheDistrictCursor + 1) % nDist;
          const doneCount = dirtyCache.drainFinished(refreshedIdx, finishedPatchesScratch, finishedPatchesScratch.length);
          const feelLive =
            inCab &&
            !simHeld &&
            frameDt > 0 &&
            city.session.isRunning() &&
            !overlay.isOpen &&
            !finaleSession.isActive;
          if (feelLive) {
            if (doneCount > 0) {
              for (let i = 0; i < doneCount; i++) {
                const spot = finishedPatchesScratch[i];
                const gy = sampleTerrainHeight(city.cartridge, spot.x, spot.z);
                patchGlintBurst(stage.entities, spot.x, gy, spot.z, false);
              }
              cabAudio.playPatchDone(finishedPatchesScratch[0]);
              if (presenting && !(presenting && life.isAway)) haptics.pulsePatch();
            }
            const curZone = zoneIndexAt(city.session.probePos.x, city.session.probePos.z, city.cartridge.districts);
            if (curZone >= 0 && curZone < nDist) {
              const sealProgress = city.session.grid.getDistrictCleanRatio(curZone) / DISTRICT_SEAL_CLEAN_RATIO;
              const dirtyCount = dirtyCache.dirtyBins(curZone, dirtyBinsScratch, dirtyBinsScratch.length, dirtyBinsOffset);
              const glint = lastBitGlints.step(
                renderNowSec,
                sealProgress,
                Boolean(city.session.sealedDistricts[curZone]),
                dirtyBinsScratch,
                dirtyCount > 0 ? 1 : 0,
                lastBitGlintScratch,
              );
              if (glint) {
                // Advance only dirtyBinsOffset (by 1 each glint) so every dirty bin past slot 16 gets its turn evenly.
                dirtyBinsOffset++;
                const gy = sampleTerrainHeight(city.cartridge, glint.x, glint.z);
                patchGlintBurst(stage.entities, glint.x, gy, glint.z, true);
              }
            }
          }
        }
        const rawModel = panelModel(city.session, city.mode, t);
        sealFlight.hold(rawModel.segments);
        let notice: string | null = null;
        let noticeTranslated: string | null = null;
        let accent: PanelAccent = 'default';
        lastCoachStep = null;
        if (life.pauseNotice) {
          notice = life.pauseNotice;
          if (life.pauseSubNotice) {
            notice = `${life.pauseNotice} — ${life.pauseSubNotice}`;
            noticeTranslated = `${vrT(life.pauseNotice)} — ${vrT('Look and pinch to start')}`;
          }
        } else if (saveNotice()) {
          notice = saveNotice();
        } else if (sealNoticeText) {
          notice = sealNoticeText;
          accent = 'gold';
        } else if (muteNoticeText) {
          notice = muteNoticeText;
        } else if (crossingNoticeText && crossingNoticeAccent === 'zip') {
          // Always show the 2.0 s landing confirmation ahead of the reverse mouth's prompt right at the exit.
          notice = crossingNoticeText;
          accent = 'zip';
        } else if (inCab && cab.assists.guidance && !overlay.isOpen) {
          notice = cab.assists.guidance.promptEnglish ?? cab.assists.guidance.prompt;
          noticeTranslated = cab.assists.guidance.prompt;
          accent = 'zip';
        } else if (crossingNoticeText) {
          notice = crossingNoticeText;
          if (city.session.hydraII && notice === cityThemeForWorld(city.cartridge.id).shortCity) {
            noticeTranslated = vrT('HYDRA-II · {0}', vrT(notice));
          }
          accent = crossingNoticeAccent;
        } else if (
          inCab &&
          !overlay.isOpen &&
          city.session.isRunning() &&
          vrCoach.isActive &&
          ((coachCtxScratch.surgeReady = city.session.surgeMeter >= SURGE_MAX),
          (coachCtxScratch.nearGap = cab.assists.guidance !== null),
          (lastCoachStep = vrCoach.current(coachCtxScratch)) !== null)
        ) {
          const ctrlNames = activeControlNames();
          const stepId = lastCoachStep as Parameters<typeof formatCoachLine>[0];
          notice = formatCoachLine(stepId, ctrlNames.inputKind, ctrlNames);
          noticeTranslated = translateCoachLine(stepId, ctrlNames.inputKind, ctrlNames, vrT);
        } else if (firstRunPauseHintActive) {
          lastCoachStep = null;
          const ctrlNames = activeControlNames();
          notice = formatFirstRunPauseLine(ctrlNames, formatEnglishSlots);
          noticeTranslated = firstRunPauseLine(ctrlNames, vrT);
        } else if (inCab && !overlay.isOpen && lastRouteValid && routeScratch.gate && city.session.isRunning()) {
          lastCoachStep = null;
          const gate = routeScratch.gate;
          const distToGate = Math.hypot(
            gate.entry.x - city.session.probePos.x,
            gate.entry.z - city.session.probePos.z,
          );
          if (distToGate > ZIP_GLIDE_MAX_DIST) {
            const hereDist = zoneIndexAt(city.session.probePos.x, city.session.probePos.z, city.cartridge.districts);
            const targetDistIdx = lastGoal ? lastGoal.districtIdx : gate.toDistrict;
            const targetDistName = city.cartridge.districts[targetDistIdx]?.name ?? 'next zone';
            if (wayfinder?.isEnclosedCoreRegion(gate.toRegion)) {
              notice = 'Next: zip into the core — follow the light';
            } else if (wayfinder?.isEnclosedCoreRegion(lastWalkingRegion)) {
              notice = `Next: zip out to ${targetDistName}`;
            } else if (targetDistIdx === hereDist && hereDist >= 0) {
              const hereName = city.cartridge.districts[hereDist]?.name ?? 'This zone';
              notice = `${hereName}: across the ridge — follow the light`;
            } else {
              notice = `Next: zip through the gap to ${targetDistName}`;
            }
          }
        }
        const model = notice ? { ...rawModel, goal: noticeTranslated ?? t(notice), goalEnglish: notice, accent } : { ...rawModel, accent };
        if (inCab) {
          // The gauges the dash draws, and the jewels that mirror them (G1.4 + G4.2 synergy): one read of the sim.
          const gauges = gaugeModel(city.session, city.mode);
          dash.show(!overlay.isOpen ? model : null, gauges);
          shell.lamps.setGauges(gauges, renderNowSec);
          shell.lamps.setSynergy(city.session.scoring.getSynergyMultiplier());
        } else panel.show(!overlay.isOpen ? model : null);
      }
      const steeringCaption =
        life.isTableSteeringPromptShown && !life.isBlurred && !life.isControllerPromptShown
          ? TABLE_STEERING_LINE
          : null;
      const liveCaption =
        !overlay.isOpen &&
        comfortPrefs.captions &&
        !homeWorld.isActive &&
        !prologueWorld.isActive &&
        !finaleSession.isActive
          ? (steeringCaption ?? (cabAudio.isLive ? captionQueue.current(renderNowSec) : null))
          : null;
      captionStrip.show(liveCaption, comfortPrefs.textSize, comfortPrefs.highContrast);
      if (!inCab) {
        // The panel turns to face the player (room frame), wherever they stand round the table. The
        // room's world matrix is brought up to date first: straight after a city change the rig has a
        // new scale and stand, and the snap that follows a place() must use them, not the last city's.
        room.updateWorldMatrix(true, false);
        const headLocal = room.worldToLocal(headInRoom.copy(eye));
        panel.faceToward(headLocal, rawDt);
        if (overlay.isOpen) overlayCard.faceToward(headLocal, rawDt);
      }
      let activeGateBeacon: { readonly x: number; readonly z: number } | null = null;
      if (
        inCab &&
        city.session.isRunning() &&
        city.session.probeZip === null &&
        !overlay.isOpen &&
        timeMs >= gateBeaconSuppressedUntilMs
      ) {
        if (lastRouteValid && routeScratch.gate) {
          gateBeaconScratch.x = routeScratch.gate.entry.x;
          gateBeaconScratch.z = routeScratch.gate.entry.z;
          activeGateBeacon = gateBeaconScratch;
        } else if (cab.assists.guidance && (cab.assists.guidance.kind === 'ready' || cab.assists.guidance.kind === 'glide')) {
          gateBeaconScratch.x = cab.assists.guidance.mouth.entry.x;
          gateBeaconScratch.z = cab.assists.guidance.mouth.entry.z;
          activeGateBeacon = gateBeaconScratch;
        }
      }
      stageFrameScratch.nowSec = renderNowSec;
      stageFrameScratch.frameDt = frameDt;
      stageFrameScratch.eye = eye;
      worldForwardOf(camera.matrixWorld.elements, stageFrameScratch.look);
      stageFrameScratch.metresPerUnit = inCab ? cab.metresPerUnit : fit.metresPerUnit;
      stageFrameScratch.view = viewSwitch.view;
      stageFrameScratch.reducedMotion = reducedMotion;
      stageFrameScratch.scrubbing = scrubForStage;
      stageFrameScratch.bite = biteForStage;
      stageFrameScratch.cabDetail = cab.graphics.detail;
      stageFrameScratch.seat = stageSeat();
      stageFrameScratch.gateBeacon = activeGateBeacon;
      const staged = stage.update(stageFrameScratch);
      if (TEST_HOOKS) {
        if (testLayers!.lightPool !== 'pool' || !testLayers!.quietPlaque) {
          setStreetLookForTest(city.street, testLayers!.lightPool, testLayers!.quietPlaque);
        }
        for (const p of staged.moundPops) q3bLog.moundPops.push({ ...p, xrFrame: state.xrFrames });
        if (q3bLog.moundPops.length > 64) q3bLog.moundPops.splice(0, q3bLog.moundPops.length - 64);
        testLayers!.crumbPops += staged.crumbPops.length;
      }
      if (TEST_HOOKS) {
        if (held.hideFloss) (stage.entities as unknown as { flossMesh: THREE.Object3D }).flossMesh.visible = false;
        for (const h of q3bLog.hidden.values()) for (const o of h.objects) o.visible = false;
        if (q3bLog.soloSpark !== null) {
          // The batch rewrites every live particle's matrix each frame; this frame, all but one are emptied.
          const inst = (stage.entities as unknown as { particleInst: THREE.InstancedMesh }).particleInst;
          const empty = new THREE.Matrix4().makeScale(0, 0, 0);
          for (let i = 0; i < inst.count; i++) if (i !== q3bLog.soloSpark) inst.setMatrixAt(i, empty);
          inst.instanceMatrix.needsUpdate = true;
        }
        if (testLayers!.hiddenRim !== null) {
          const hr = testLayers!.hiddenRim;
          if (hr.kind === 'rings') {
            if (hr.index >= 0 && hr.index < stage.closeUp.rings.count) {
              stage.closeUp.rings.setMatrixAt(hr.index, new THREE.Matrix4().makeScale(0, 0, 0));
              stage.closeUp.rings.instanceMatrix.needsUpdate = true;
            }
          } else {
            const fade = stage.closeUp.domes.geometry.getAttribute('aFade') as THREE.InstancedBufferAttribute | undefined;
            if (fade && hr.index >= 0 && hr.index < fade.count) {
              fade.setX(hr.index, 0);
              fade.needsUpdate = true;
            }
          }
        }
        if (q3bLog.hiddenTuft !== null) {
          // The batch rewrites the tufts' matrices each frame; this frame, the one is emptied.
          const tufts = (stage.entities as unknown as { bristleTuftInst: THREE.InstancedMesh }).bristleTuftInst;
          tufts.setMatrixAt(q3bLog.hiddenTuft, new THREE.Matrix4().makeScale(0, 0, 0));
          tufts.instanceMatrix.needsUpdate = true;
        }
      }
    } else {
      shell.setOverlay(0, 0);
    }
    if (presenting) {
      state.xrFrames++;
      renderer.render(scene, xrCamera);
      state.xrViews = renderer.xr.getCamera().cameras.length;
      if (TEST_HOOKS) {
        // The eyes as this frame drew them (both XR cameras), and the terrain under their midpoint.
        const [l, r] = renderer.xr.getCamera().cameras;
        if (city && l && r && viewSwitch.view === 'cab') {
          const mid = drawnEye.setFromMatrixPosition(l.matrixWorld).add(drawnEyeR.setFromMatrixPosition(r.matrixWorld)).multiplyScalar(0.5);
          const terrainY = sampleTerrainHeight(city.cartridge, mid.x, mid.z);
          cabLog.drawn.push({ x: mid.x, y: mid.y, z: mid.z, terrainY, clearM: (mid.y - terrainY) * cab.metresPerUnit });
          if (cabLog.drawn.length > 600) cabLog.drawn.shift();
        }
      }
      // renderer.info is reset once a frame and then counts both eyes: these are stereo-frame totals.
      counts.xr = renderer.info.render.calls;
      counts.xrTris = renderer.info.render.triangles;
    } else {
      state.frames++;
      renderer.render(scene, camera);
      counts.preview = renderer.info.render.calls;
    }
    if (TEST_HOOKS) frameThrew = false;
  } finally {
    city?.session.endRenderInterpolation();
  }
  } finally {
    if (TEST_HOOKS && allocProbeTick) allocProbeTick();
    if (TEST_HOOKS && testFrameTimer && !frameThrew) {
      const jsMs = performance.now() - jsStartMs;
      const xrSession = renderer.xr.getSession() as (XRSession & { frameRate?: number }) | null;
      const observedHz =
        presenting && xrSession && typeof xrSession.frameRate === 'number' && xrSession.frameRate > 0
          ? xrSession.frameRate
          : null;
      testLastObservedHz = observedHz;
      const rateHz = observedHz ?? TUNING.targetFrameRateHz.value;
      const timerPaused =
        (presenting && life.isPaused) ||
        overlay.mode === 'pause' ||
        overlay.mode === 'settings' ||
        overlay.mode === 'cities' ||
        (!presenting && testFrameTimer.isInXrRun);
      const enteringWarm =
        presenting &&
        !testWarmActive &&
        !timerPaused &&
        prewarmRun.state === 'done' &&
        !homeOwnsRender &&
        !prologueOwnsRender &&
        !finaleOwnsRender;
      if (enteringWarm) {
        testWarmActive = true;
        testWarmStartMs = timeMs;
        if (testPrewarmTimings.firstInputMs === null && testPrewarmTimings.startMs > 0) {
          testPrewarmTimings.firstInputMs = performance.now();
        }
        testFrameTimer.pause();
      } else if (testLastTimerPaused && !timerPaused) {
        testFrameTimer.pause();
      }
      testLastTimerPaused = timerPaused;
      const cityKey = stage.city?.cartridge.id ?? 'city';
      const sceneName = prologueOwnsRender
        ? 'prologue'
        : homeOwnsRender
        ? 'home'
        : finaleOwnsRender
        ? finaleSession.stage === 'playing'
          ? finaleSession.progress.part === 'ending'
            ? 'ending'
            : `flight:${cityKey}`
          : `report:${cityKey}`
        : presenting && prewarmRun.state === 'failed'
          ? `failed:${cityKey}`
          : presenting && !testWarmActive
            ? `cold:${cityKey}`
            : viewSwitch.view === 'table'
              ? `table:${cityKey}`
              : cityKey;
      const freezeAfterXr = !presenting && testFrameTimer.hasCompletedXrRun;
      if (!freezeAfterXr) {
        testFrameTimer.recordFrame(sceneName, timeMs, jsMs, rateHz, timerPaused);
      }
      if (testTimerStrip) {
        testTimerStrip.update(
          timeMs,
          testFrameTimer,
          sceneName,
          testTimerQueryOn && viewSwitch.view === 'cab' && !overlay.isOpen && !finaleOwnsRender,
        );
      }
      if (testTimerQueryOn) {
        const onVictory = overlay.mode === 'victory';
        if (!onVictory) {
          if (lastTimerFooterWasVictory) {
            setOverlayTimerLine(null);
            lastTimerFooterWasVictory = false;
          }
        } else if (!lastTimerFooterWasVictory || timeMs - lastTimerFooterMs >= 500) {
          lastTimerFooterWasVictory = true;
          lastTimerFooterMs = timeMs;
          setOverlayTimerLine(testFrameTimer.formatScoreCardFooter());
        }
      }
      testTimerPage?.refresh(timeMs, presenting, testTimerQueryOn);
    }
  }
}

/**
 * The dash needle: the goal and the way to it are worked out 10 times a second, and the needle turns with
 * the cab on every frame. Both hold still during a Floss Zip and are worked out afresh when it lands.
 */
function steerNeedle(city: MountedCity, dt: number): void {
  const s = city.session;
  if (s.probeZip !== null) return;
  navClock += dt;
  if (navClock >= NAV_REFRESH_SEC) {
    navClock = 0;
    wayfinder?.updateFrom(s.probePos.x, s.probePos.z);
    lastGoal = nextGoal(s, cab.heading, dirtyCache, lastGoalBinId, goalTargetScratch, wayfinder?.costFn);
    lastGoalBinId = lastGoal?.kind === 'dirt' ? (lastGoal.binId ?? null) : null;
    lastRouteValid = lastGoal !== null && wayfinder !== null;
    if (lastGoal && wayfinder) wayfinder.route(lastGoal.x, lastGoal.z, routeScratch);
    else wayfinder?.clearPreferredGate();
  }
  if (!lastGoal) {
    shell.lamps.setGoalNeedle(null, false, 'goal');
    return;
  }
  const toX = lastRouteValid ? routeScratch.waypointX : lastGoal.x;
  const toZ = lastRouteValid ? routeScratch.waypointZ : lastGoal.z;
  const bearing = Math.atan2(toZ - s.probePos.z, toX - s.probePos.x);
  shell.lamps.setGoalNeedle(wrapAngle(bearing - cab.heading), lastGoal.nearlySealed, lastRouteValid && routeScratch.kind === 'gate' ? 'gate' : 'goal');
}

/**
 * Seats the cab for this frame (between the session's begin and endRenderInterpolation, so it rides
 * HYDRA-1's interpolated position): the blink's seat, the eye's height (low-passed, never under the
 * floor), the rig turned to the cab's heading about the seat, the boom to the brush head, the reticle
 * and the vignette.
 */
function seatCab(city: MountedCity, dt: number): void {
  const s = city.session;
  const f = cab.motion.frame(dt, s.probePos, cabMotionFrameScratch);
  const eyeXZ = cabSeatEyeXZ(f.seat, cab.heading, cab.metresPerUnit, seatEyeXZScratch);
  const terrainY = sampleTerrainHeight(city.cartridge, eyeXZ.x, eyeXZ.z);
  // A blink's arrival (the view is closed) starts the eye's height afresh at the new seat.
  cab.eyeY = cabEyeY(f.arrived ? null : cab.eyeY, s.probeY, terrainY, dt, cab.metresPerUnit);
  cabSeatEyeScratch.x = eyeXZ.x;
  cabSeatEyeScratch.y = cab.eyeY;
  cabSeatEyeScratch.z = eyeXZ.z;
  cab.pose = cabRigPose(cabSeatEyeScratch, cab.heading, cab.calib, cab.metresPerUnit, cabRigPoseScratch);
  applyCabPose(rig, room, cab.pose);
  cabFrame.position.set(cab.calib.x, cab.calib.y, cab.calib.z);
  cabFrame.rotation.set(0, cab.calib.yaw, 0);
  rig.updateMatrixWorld(true);
  // The brush stands on the street ahead of HYDRA-1 and follows its facing and the brushing hand (stage/
  // brushPose.ts); its head and the boom's end go with the bristles. The cab never turns by itself.
  const brush = stage.poseBrush(cab.heading, gestures.brush.sway, cab.metresPerUnit, reducedMotion, renderNowSec);
  if (brush) shell.setBrush(brush.root, brush.turn);
  const r = cab.reticle;
  // Show the 3D five-point star reticle either at the ray-aimed zip destination or at the nearby smart-zip far mouth.
  const reticleTarget = !overlay.isOpen ? (r?.shown && r.dest ? r.dest : cab.assists.guidance?.reticleDest ?? null) : null;
  if (reticleTarget) {
    reticleTargetScratch.x = reticleTarget.x;
    reticleTargetScratch.y = sampleTerrainHeight(city.cartridge, reticleTarget.x, reticleTarget.z);
    reticleTargetScratch.z = reticleTarget.z;
    shell.showReticle(reticleTargetScratch, cabFrame.getWorldPosition(seatEye));
  } else {
    shell.showReticle(null, cabFrame.getWorldPosition(seatEye));
  }
  // The vignette: none at rest, medium while moving, tighter toward Full (metres a second at this scale).
  // The speed is the seat's own, as drawn: a held, paused or finished run (whose last step speed stays
  // in the session) is at rest, and a blink's jump is not motion.
  const last = cab.lastSeat;
  const speedMps = last && dt > 0 && !f.arrived && !s.probeZip ? (Math.hypot(f.seat.x - last.x, f.seat.z - last.z) / dt) * cab.metresPerUnit : dt > 0 ? 0 : (cab.lastSpeedMps ?? 0);
  cabLastSeatScratch.x = f.seat.x;
  cabLastSeatScratch.z = f.seat.z;
  cab.lastSeat = cabLastSeatScratch;
  cab.lastSpeedMps = speedMps;
  const fullMps = Math.min(CAB_SPEED_MPS.full, PROBE_MOVE_SPEED * cab.metresPerUnit);
  cab.vignette = ease(
    cab.vignette,
    comfortVignetteTarget(comfortPrefs.vignette, speedMps, CAB_SPEED_MPS.cruise, fullMps, cab.smoothTurnRate),
    dt,
    VIGNETTE_TIME_CONSTANT_SEC,
  );
  if (TEST_HOOKS) {
    if (f.arrived) {
      cabLog.arrivals.push({ reason: f.arrived.reason, x: f.arrived.x, z: f.arrived.z });
      cabLog.arrivalCount++;
      if (cabLog.arrivals.length > 16) cabLog.arrivals.shift();
    }
    cabLog.frames.push({ x: f.seat.x, z: f.seat.z, eyeY: cab.eyeY, terrainY, clearM: (cab.eyeY - terrainY) * cab.metresPerUnit, level: f.level });
    if (cabLog.frames.length > 600) cabLog.frames.shift();
  }
}

if (TEST_HOOKS) {
  const IDENTITY = new THREE.Matrix4();
  const isIdentity = (o: THREE.Object3D) => o.matrixWorld.equals(IDENTITY);
  const savedPlaque = new WeakMap<object, Float32Array>();
  let heldBeforeWipe = false;
  /** Every skyline light mesh of a mounted city, found when first asked (their levels start below 1). */
  const lightsOf = new WeakMap<object, THREE.Mesh[]>();
  const v3 = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });
  /**
   * The mounted city's gum bed (the mesh drawn with its one gingiva material, materials[1]) and contact
   * ridges (the enamel mesh added just before it, CartridgeMeshBuilder, when the board has walls).
   */
  const gumMeshes = (): { bed: THREE.Mesh[]; ridges: THREE.Mesh[] } => {
    const c = stage.city;
    if (!c) return { bed: [], ridges: [] };
    const meshes = c.group.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh);
    const at = meshes.findIndex((m) => m.material === c.materials[1]);
    const before = meshes[at - 1];
    return { bed: at >= 0 ? [meshes[at]] : [], ridges: before && before.material === c.materials[0] ? [before] : [] };
  };
  /** G3.2: some of the mounted city's prop meshes (none before its props are built). */
  const propMeshes = (pick: (p: NonNullable<MountedCity['props']>) => Array<THREE.Object3D | null>): THREE.Object3D[] => {
    const p = stage.city?.props;
    return p ? pick(p).filter((o): o is THREE.Object3D => o !== null) : [];
  };
  /** An id per WorldSession object: the same run keeps its id, a new mount gets the next. */
  const sessionIds = new WeakMap<WorldSession, number>();
  let nextSessionId = 1;
  /** A plane mesh's corners (TL, TR, BR, BL) in world (cartridge) units. */
  const cornersOf = (mesh: THREE.Mesh<THREE.PlaneGeometry>): Vec3[] => {
    mesh.updateWorldMatrix(true, false);
    const { width, height } = mesh.geometry.parameters;
    return [
      [-width / 2, height / 2],
      [width / 2, height / 2],
      [width / 2, -height / 2],
      [-width / 2, -height / 2],
    ].map(([x, y]) => v3(new THREE.Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld)));
  };
  const hook: QuestTestHook = Object.freeze({
    get frames() {
      return state.frames;
    },
    get xrFrames() {
      return state.xrFrames;
    },
    get xrViews() {
      return state.xrViews;
    },
    get presenting() {
      return renderer.xr.isPresenting;
    },
    get mode() {
      return state.mode;
    },
    get support() {
      return { ...state.support };
    },
    get lastError() {
      return state.lastError;
    },
    get contextLost() {
      return state.contextLost;
    },
    get rigHeight() {
      return rigHeight;
    },
    get cityId() {
      return stage.city?.cartridge.id ?? null;
    },
    get stageLook() {
      return stageLook;
    },
    get museumMode() {
      return stage.city?.museumMode ?? false;
    },
    get cityIdentity() {
      const city = stage.city;
      if (!city) return false;
      scene.updateMatrixWorld(true);
      for (let o: THREE.Object3D | null = city.group; o; o = o.parent) {
        if (!isIdentity(o)) return false;
      }
      return true;
    },
    get cities() {
      return CITIES.map((c) => c.id);
    },
    get fit() {
      return fit ? { ...fit, anchor: { ...fit.anchor } } : null;
    },
    get rigScale() {
      return rig.scale.x;
    },
    get stand() {
      return currentStand();
    },
    get cityWorld() {
      const c = stage.city?.cartridge;
      return c ? { width: c.worldWidth, depth: c.worldDepth } : null;
    },
    get memory() {
      return { ...renderer.info.memory };
    },
    get previewCalls() {
      return counts.preview;
    },
    get xrCalls() {
      return counts.xr;
    },
    get orbitYaw() {
      return orbit.yaw;
    },
    project(x: number, y: number, z: number) {
      // Through the camera the preview draws with (the seat's in the cab, the orbiting one at the table).
      const cam = previewCam();
      scene.updateMatrixWorld(true);
      const p = new THREE.Vector3(x, y, z).project(cam);
      return { x: ((p.x + 1) / 2) * canvas.clientWidth, y: ((1 - p.y) / 2) * canvas.clientHeight };
    },
    plaqueSpot() {
      const city = stage.city;
      if (!city) return null;
      const { grid } = city.session;
      const density = savedPlaque.get(grid) ?? grid.density;
      const b = city.cartridge.playableMaskBoxes[0];
      const cx = (b.minX + b.maxX) / 2;
      const cz = (b.minZ + b.maxZ) / 2;
      // Plaque-covered paintable cells whose 5 x 5 neighbourhood is covered too, nearest the middle.
      const covered = (gx: number, gz: number) => {
        if (gx < 0 || gz < 0 || gx >= grid.gridW || gz >= grid.gridH) return false;
        const i = gz * grid.gridW + gx;
        return grid.rgbaBuffer[i * 4 + 3] !== 0 && density[i] >= 0.3;
      };
      const candidates: Array<{ i: number; d: number }> = [];
      for (let gz = 2; gz < grid.gridH - 2; gz++) {
        for (let gx = 2; gx < grid.gridW - 2; gx++) {
          const i = gz * grid.gridW + gx;
          if (density[i] < 0.4) continue;
          let ok = true;
          for (let dz = -2; dz <= 2 && ok; dz++) for (let dx = -2; dx <= 2 && ok; dx++) ok = covered(gx + dx, gz + dz);
          if (ok) candidates.push({ i, d: Math.hypot((gx + 0.5) * CELL_SIZE - cx, (gz + 0.5) * CELL_SIZE - cz) });
        }
      }
      candidates.sort((p, q) => p.d - q.d);
      // The first one the preview camera sees on the crown itself (the stage group's first child,
      // as CartridgeMeshBuilder builds it), not hidden behind a ridge, a wall or a hill.
      const crown = city.group.children[0];
      const from = previewCamera.getWorldPosition(new THREE.Vector3());
      const ray = new THREE.Raycaster();
      for (const { i } of candidates.slice(0, 600)) {
        const x = ((i % grid.gridW) + 0.5) * CELL_SIZE;
        const z = (Math.floor(i / grid.gridW) + 0.5) * CELL_SIZE;
        const down = new THREE.Raycaster(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0)).intersectObject(crown)[0];
        if (!down) continue;
        ray.set(from, down.point.clone().sub(from).normalize());
        const seen = ray.intersectObject(city.group, true)[0];
        if (seen && seen.object === crown && seen.point.distanceTo(down.point) < 0.3) {
          return { x, y: down.point.y, z, density: density[i] };
        }
      }
      return null;
    },
    setPlaqueCleared(cleared: boolean) {
      const grid = stage.city?.session.grid;
      if (!grid) return;
      // A rendering fixture, not play: the sim is held while the grid is wiped, so the wiped frames can
      // never restore colonies, seal zones or finish a run (and write that to the save).
      if (cleared) {
        if (!savedPlaque.has(grid)) {
          savedPlaque.set(grid, grid.density.slice());
          heldBeforeWipe = held.sim;
        }
        held.sim = true;
        grid.density.fill(0);
      } else {
        const saved = savedPlaque.get(grid);
        if (saved) grid.density.set(saved);
        if (savedPlaque.delete(grid)) held.sim = heldBeforeWipe;
        clock.loop.restart();
      }
      // Through the real path: the next frame's syncRgbaBuffer re-encodes and uploads the grid.
      grid.textureDirty = true;
    },
    xrEyes(points: readonly Vec3[]) {
      return renderer.xr.getCamera().cameras.map((cam) => ({
        eye: v3(new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)),
        ndc: points.map((p) => v3(new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix))),
      }));
    },
    xrOccluded(points: readonly Vec3[], eyeIndex = 0) {
      return hook.xrFirstHit(points, eyeIndex).map((h) => h !== null);
    },
    xrFirstHit(points: readonly Vec3[], eyeIndex = 0) {
      const cam = renderer.xr.getCamera().cameras[eyeIndex];
      if (!cam) return points.map(() => null);
      scene.updateMatrixWorld(true);
      const from = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const floss = (stage.entities as unknown as { flossMesh: THREE.Object3D }).flossMesh;
      const shown = (o: THREE.Object3D | null): boolean => {
        for (; o; o = o.parent) if (!o.visible) return false;
        return true;
      };
      const writesDepth = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]).some((x) => x.visible && x.depthWrite && x.depthTest);
      // An instanced mesh (germs, colonies, crystals, bristle tufts) keeps the bounding sphere it had on
      // its first raycast, and three.js tests that before any instance: it would miss every instance
      // that has moved since. Measure them where they are now.
      scene.traverse((o) => {
        const inst = o as THREE.InstancedMesh;
        if (inst.isInstancedMesh) {
          inst.computeBoundingSphere();
          inst.computeBoundingBox();
        }
      });
      const ray = new THREE.Raycaster();
      return points.map((p) => {
        const to = new THREE.Vector3(p.x, p.y, p.z);
        const dist = from.distanceTo(to);
        ray.set(from, to.clone().sub(from).normalize());
        ray.far = dist * 0.995;
        const hit = ray.intersectObject(scene, true).find((h) => {
          const mesh = h.object as THREE.Mesh;
          return mesh.isMesh && mesh !== floss && shown(mesh) && writesDepth(mesh.material);
        });
        if (!hit) return null;
        let cabPart = false;
        for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (o === shell.group) cabPart = true;
        // The merged shell and the merged skyline name the part their triangle came from.
        const part = hit.faceIndex == null ? null : cabPart ? shell.body.partOf(hit.object, hit.faceIndex) : (stage.city?.cabSkyline.partOf(hit.object, hit.faceIndex) ?? null);
        // G1 fix: an instanced hit says which instance (a bristle tuft's index, for the tuft round).
        const tufts = (stage.entities as unknown as { bristleTuftInst: THREE.Object3D }).bristleTuftInst;
        return { name: part ?? (hit.object.name || hit.object.parent?.name || hit.object.type), cab: cabPart, gap: dist - hit.distance, instance: hit.instanceId ?? null, tuft: hit.object === tufts };
      });
    },
    xrLineHits(points: readonly Vec3[], eyeIndex = 0) {
      const cam = renderer.xr.getCamera().cameras[eyeIndex];
      if (!cam) return points.map(() => []);
      scene.updateMatrixWorld(true);
      const from = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const shown = (o: THREE.Object3D | null): boolean => {
        for (; o; o = o.parent) if (!o.visible) return false;
        return true;
      };
      const mats = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]).filter((x) => x.visible);
      scene.traverse((o) => {
        const inst = o as THREE.InstancedMesh;
        if (inst.isInstancedMesh) {
          inst.computeBoundingSphere();
          inst.computeBoundingBox();
        }
      });
      const ray = new THREE.Raycaster();
      return points.map((p) => {
        const to = new THREE.Vector3(p.x, p.y, p.z);
        const dist = from.distanceTo(to);
        ray.set(from, to.clone().sub(from).normalize());
        ray.far = dist * 0.995;
        return ray
          .intersectObject(scene, true)
          .filter((h) => (h.object as THREE.Mesh).isMesh && shown(h.object) && mats((h.object as THREE.Mesh).material).length > 0)
          .map((h) => {
            const m = mats((h.object as THREE.Mesh).material);
            return {
              name: h.object.name || h.object.parent?.name || h.object.type,
              solid: m.some((x) => x.depthWrite && x.depthTest),
              blended: m.some((x) => x.transparent || x.blending !== THREE.NormalBlending),
              gap: dist - h.distance,
            };
          });
      });
    },
    get sim() {
      const city = stage.city;
      if (!city) return null;
      const s = city.session;
      return {
        running: s.isRunning(),
        simSec: s.getElapsedSec(),
        probe: { x: s.probePos.x, y: s.probeY, z: s.probePos.z, facing: s.probeFacingRad },
        probeSpeed: s.probeSpeed,
        zipping: s.probeZip !== null,
        sealed: city.cartridge.districts.map((_d, i) => Boolean(s.sealedDistricts[i])),
        districtClean: city.cartridge.districts.map((_d, i) => s.grid.getDistrictCleanRatio(i)),
        surgeMeter: s.surgeMeter,
        flossCooldown: s.flossCooldown,
        discloseCooldown: s.discloseCooldown,
        steps: stepsTaken,
        paused: clock.isPaused,
        held: { sim: held.sim, visuals: held.visuals },
      };
    },
    get events() {
      return run.events.map((e) => ({ ...e }));
    },
    get report() {
      return run.report ? { ...run.report } : null;
    },
    get input() {
      const f = input.latchedForward;
      const a = input.aimPoint;
      const fa = input.flossAimPoint;
      return {
        latchedForward: f ? { ...f } : null,
        scrubHeld: input.scrubHeld,
        lastCommand,
        aim: a ? { ...a } : null,
        taken: { ...taken },
        flossAim: fa ? { ...fa } : null,
        tier: input.speedTier,
        ramp: input.rampLevel,
        neutralWait: input.neutralWait,
        lastFlossAim: lastFlossAim ? { ...lastFlossAim } : null,
      };
    },
    get effects() {
      const city = stage.city;
      if (!city) return null;
      const u = city.enamel.material.uniforms;
      const v2 = (k: string) => u[k].value as THREE.Vector2;
      const fl = (stage.entities as unknown as { flossMesh: THREE.Mesh; flossMat: THREE.ShaderMaterial });
      const fu = fl.flossMat.uniforms;
      const lamp = (u.uHeadlamp.value as THREE.Vector4).toArray() as [number, number, number, number];
      return {
        disclose: { x: v2('uDiscloseOrigin').x, z: v2('uDiscloseOrigin').y, radius: u.uDiscloseRadius.value, strength: u.uDiscloseStrength.value },
        rinse: { x: v2('uRinseOrigin').x, z: v2('uRinseOrigin').y, radius: u.uRinseRadius.value, strength: u.uRinseStrength.value },
        floss: {
          visible: fl.flossMesh.visible,
          a: v3(fu.uA.value),
          b: v3(fu.uB.value),
          bend: fu.uBend.value,
          width: fu.uWidth.value,
          opacity: fu.uOpacity.value,
        },
        // Foam samples still showing (the shader draws one for 2.4 s after it was laid).
        foam: (u.uFoam.value as THREE.Vector4[]).filter((f) => f.w > 0 && u.uTime.value - f.z >= 0 && u.uTime.value - f.z <= 2.4).length,
        headlamp: lamp,
      };
    },
    get panel() {
      const m = panel.model;
      if (!m) return null;
      panel.mesh.updateMatrixWorld(true);
      const hw = PANEL.width / 2;
      const hh = PANEL.height / 2;
      const corners = [
        [-hw, hh],
        [hw, hh],
        [hw, -hh],
        [-hw, -hh],
      ].map(([x, y]) => v3(new THREE.Vector3(x, y, 0).applyMatrix4(panel.mesh.matrixWorld)));
      return {
        goal: m.goal,
        goalEnglish: m.goalEnglish,
        segments: m.segments.map((g) => ({ ...g })),
        fontPx: panel.fit.fontPx,
        lines: [...panel.fit.lines],
        widestPx: panel.widestLinePx(),
        maxPx: 960,
        language: getVrLanguage(),
        visible: panel.mesh.visible,
        corners,
        boxes: panel.boxes(),
        turning: panel.isTurning,
      };
    },
    get save() {
      const store = pageStorage();
      const keys: string[] = [];
      try {
        for (let i = 0; store && i < window.localStorage.length; i++) keys.push(window.localStorage.key(i) ?? '');
      } catch {
        /* no storage */
      }
      const s = saves.getSave();
      return {
        keys: keys.sort(),
        worlds: JSON.parse(JSON.stringify(s.worlds)),
        fluorideIons: s.fluorideIons,
        totalBrushStamps: s.totalBrushStamps,
        companion: { ...s.companion },
        unlockedUpgrades: [...s.unlockedUpgrades],
        pendingSupplyBeacons: s.pendingSupplyBeacons,
      };
    },
    skylineLights() {
      const city = stage.city;
      if (!city) return [];
      let meshes = lightsOf.get(city);
      if (!meshes) {
        meshes = [];
        city.skyline.group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          const mat = mesh.material as THREE.MeshBasicMaterial | undefined;
          if (mesh.isMesh && mat?.color && mat.color.r < 0.999) meshes!.push(mesh);
        });
        lightsOf.set(city, meshes);
      }
      city.group.updateMatrixWorld(true);
      return meshes.map((mesh) => {
        const b = new THREE.Box3().setFromObject(mesh);
        return { min: v3(b.min), max: v3(b.max), level: (mesh.material as THREE.MeshBasicMaterial).color.r };
      });
    },
    skylineLightPoints(max = 240) {
      const city = stage.city;
      if (!city) return [];
      hook.skylineLights();
      const meshes = lightsOf.get(city) ?? [];
      const p = new THREE.Vector3();
      return meshes.map((mesh) => {
        const pos = mesh.geometry.getAttribute('position');
        const stride = Math.max(1, Math.ceil(pos.count / max));
        const out: Vec3[] = [];
        for (let i = 0; i < pos.count; i += stride) out.push(v3(p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)));
        return out;
      });
    },
    density(x: number, z: number) {
      const grid = stage.city?.session.grid;
      if (!grid) return null;
      const gx = Math.floor(x / CELL_SIZE);
      const gz = Math.floor(z / CELL_SIZE);
      if (gx < 0 || gz < 0 || gx >= grid.gridW || gz >= grid.gridH) return null;
      return grid.density[gz * grid.gridW + gx];
    },
    terrainY(x: number, z: number) {
      const c = stage.city?.cartridge;
      return c ? sampleTerrainHeight(c, x, z) : null;
    },
    autopilotCartridge() {
      const c = stage.city?.cartridge;
      return c ? JSON.parse(JSON.stringify({ districts: c.districts, playableMaskBoxes: c.playableMaskBoxes, commensalSiteSpawns: c.commensalSiteSpawns })) : null;
    },
    densityGrid() {
      const grid = stage.city?.session.grid;
      if (!grid) return null;
      const paintable = Array.from({ length: grid.gridW * grid.gridH }, (_v, i) => (grid.rgbaBuffer[i * 4 + 3] === 0 ? 0 : 1));
      return { density: Array.from(grid.density), paintable, gridW: grid.gridW, gridH: grid.gridH, cellSize: CELL_SIZE };
    },
    holdSim(on: boolean) {
      held.sim = on;
      if (!on) clock.loop.restart();
    },
    holdVisuals(on: boolean) {
      held.visuals = on;
    },
    pinVisualClock(sec: number | null) {
      const now = renderNowSec;
      held.visualAt = sec;
      return now;
    },
    holdOn(type: string) {
      held.on = type;
    },
    hideFloss(on: boolean) {
      held.hideFloss = on;
    },
    hideOverlay(on: boolean) {
      held.hideOverlay = on;
    },
    get frameLog() {
      return frameLog.map((f) => ({ ...f }));
    },
    placeProbe(x: number, z: number, facingRad: number) {
      const city = stage.city;
      if (!city) return;
      const s = city.session as unknown as {
        probePos: { x: number; z: number };
        probeY: number;
        probeFacingRad: number;
        prevProbeX: number;
        prevProbeZ: number;
        prevProbeY: number;
      };
      s.probePos = { x, z };
      s.probeY = sampleTerrainHeight(city.cartridge, x, z);
      s.probeFacingRad = facingRad;
      s.prevProbeX = x;
      s.prevProbeZ = z;
      s.prevProbeY = s.probeY;
    },
    smartZipMouth() {
      const city = stage.city;
      if (!city) return null;
      const c = city.cartridge;
      const m = findNearestZipMouth(city.session.probePos, c.interdentalAlleys, c.wallBoxes, FLOSS_ZIP_ASSIST_ENTRY_DIST);
      return m ? { entry: { x: m.entry.x, z: m.entry.z }, exit: { x: m.exit.x, z: m.exit.z } } : null;
    },
    throwOnce() {
      held.throwFrame = true;
    },
    restartRun() {
      const id = stage.city?.cartridge.id;
      if (id) showCity(id);
    },
    winRun() {
      const city = stage.city;
      if (city) (city.session as unknown as { finishMission(won: boolean): void }).finishMission(true);
    },
    get finale() {
      return {
        ...finaleSession.progress,
        waiting: finaleSession.isWaitingForLaunch,
        speed: finaleSession.rideSpeedMps,
        paused: clock.isPaused,
        card: overlay.mode,
        view: overlay.victoryView,
        moreOpen: overlay.victoryMoreOpen,
        litStars: overlay.victoryLitStars,
        selected: overlay.selected,
        buttons: overlay.mode === 'pause' ? overlay.activePauseButtons.map((b) => b.id) : overlay.activeVictoryButtons.map((b) => b.id),
      };
    },
    flightPlaquePillForTest(id: 'views' | 'skip') {
      return finaleSession.pillWorldCentre(id);
    },
    async setLanguage(lang: string) {
      const resolved = await setVrLanguage(lang as LanguagePref);
      panelClock = PANEL_REFRESH_SEC;
      dash.invalidate();
      return resolved;
    },
    get view() {
      return viewSwitch.view;
    },
    get mapSwitch() {
      return { phase: viewSwitch.phase, level: viewSwitch.level };
    },
    get sessionId() {
      const s = stage.city?.session;
      if (!s) return 0;
      let id = sessionIds.get(s);
      if (id === undefined) sessionIds.set(s, (id = nextSessionId++));
      return id;
    },
    get cab() {
      const p = cab.pose;
      if (viewSwitch.view !== 'cab' || !p) return null;
      return {
        seatEye: v3(cabFrame.getWorldPosition(new THREE.Vector3())),
        heading: cab.heading,
        forward: headingVector(cab.heading),
        rigYaw: rig.rotation.y,
        scale: rig.scale.x,
        metresPerUnit: cab.metresPerUnit,
        calib: { ...cab.calib },
        glass: shell.glass,
        base: input.drive.base,
        snapDeg: cab.snapDeg,
        blink: { phase: cab.motion.phase, level: cab.motion.level, reason: cab.motion.reason },
        arrivals: cabLog.arrivals.map((a) => ({ ...a })),
        arrivalCount: cabLog.arrivalCount,
        floss: { kept: cabLog.flossKept, dropped: cabLog.flossDropped },
        lastKnockM: cab.motion.lastKnockM,
        lean: cab.lean,
        overlay: { ...shell.overlayState },
        eyeLog: cabLog.frames.map((e) => ({ ...e })),
        drawnEyes: cabLog.drawn.map((e) => ({ ...e })),
      };
    },
    get reticle() {
      const r = cab.reticle;
      if (viewSwitch.view !== 'cab' || !r) return null;
      const ray = cab.ray;
      return {
        shown: r.shown,
        reason: r.reason,
        aim: r.aim ? { ...r.aim } : null,
        dest: r.dest ? { ...r.dest } : null,
        lastShown: cabLog.shown ? { ...cabLog.shown } : null,
        ray: ray ? { origin: { ...ray.origin }, direction: { ...ray.direction } } : null,
        drawn: { ...shell.reticleState, marker: { ...shell.reticleState.marker } },
      };
    },
    get dash() {
      const m = dash.model;
      if (viewSwitch.view !== 'cab' || !m) return null;
      const w = dash.widestLinePx();
      return {
        visible: dash.group.visible && cabFrame.visible,
        goal: m.goal,
        segments: m.segments.map((g) => ({ ...g })),
        fontPx: dash.fit.fontPx,
        lines: [...dash.fit.lines],
        widestPx: w.widest,
        maxPx: w.max,
        overflow: dash.fit.overflow,
        glyphs: glyphMetrics(dash.textContext, dash.fit),
        corners: cornersOf(dash.panel),
        gaugeCorners: cornersOf(dash.gauges),
        boxes: dash.boxes(),
        gauges: dash.gaugeState ? { ...dash.gaugeState, city: dash.gaugeState.city ? { ...dash.gaugeState.city } : null } : null,
      };
    },
    placeCab(x: number, z: number, headingRad: number) {
      hook.placeProbe(x, z, headingRad);
      cab.heading = headingRad;
      input.setCabHeading(headingRad);
      cab.eyeY = null;
      cab.lastSeat = null;
      cabLog.frames.length = 0;
      cabLog.drawn.length = 0;
      cab.motion.place({ x, z });
      cab.assists.reset();
      input.resetTightSpace(cab.tightSpace.reset({ x, z }));
    },
    setComfort(c: { glass?: GlassMode; base?: 'cruise' | 'gentle'; snapDeg?: number; turnMode?: TurnMode; metresPerUnit?: number; hand?: HandPref; oneHanded?: boolean } & Partial<QuestGraphics>) {
      if (c.foveation !== undefined) cab.graphics.foveation = c.foveation;
      if (c.framebufferScale !== undefined) cab.graphics.framebufferScale = c.framebufferScale;
      if (c.detail !== undefined) cab.graphics.detail = c.detail;
      if (c.glass) shell.setGlass(c.glass);
      if (c.base) input.drive.base = c.base;
      if (c.turnMode) {
        input.turnMode = c.turnMode;
        cab.snapDeg = snapDegreesFor(c.turnMode);
      }
      if (c.snapDeg) cab.snapDeg = c.snapDeg;
      if (c.hand !== undefined || c.oneHanded !== undefined) {
        const cur = inputRouter.getPrefs();
        const nextHand = c.hand ?? cur.hand;
        const nextOne = c.oneHanded ?? cur.oneHanded;
        inputRouter.setPrefs({ hand: nextHand, oneHanded: nextOne });
        shell.controls.setHanded(nextHand === 'left');
        input.setFullSpeedMode(nextOne ? 'hold' : comfortPrefs.fullSpeed);
        panelClock = PANEL_REFRESH_SEC;
      }
      if (c.metresPerUnit) {
        cab.metresPerUnit = input.drive.metresPerUnit = c.metresPerUnit;
        cab.motion = new CabMotion(c.metresPerUnit);
        const s = stage.city?.session;
        if (s) cab.motion.place(s.probePos);
        cab.eyeY = null;
        cab.lastSeat = null;
        if (viewSwitch.view === 'cab') stage.setCulling(cabCulls());
      }
    },
    get rigYaw() {
      return rig.rotation.y;
    },
    cabToWorld(points: readonly Vec3[]) {
      scene.updateMatrixWorld(true);
      return points.map((p) => v3(cabFrame.localToWorld(new THREE.Vector3(p.x, p.y, p.z))));
    },
    refFromCartridge(p: Vec3) {
      rig.updateMatrixWorld(true);
      return v3(rig.worldToLocal(new THREE.Vector3(p.x, p.y, p.z)));
    },
    get graphicsSettings() {
      const detailDrawn = (stage.city?.enamel.material.uniforms.uDetail.value as number | undefined) ?? -1;
      return { ...cab.graphics, xrFoveation: renderer.xr.getFoveation() ?? -1, detailDrawn };
    },
    setStreetPatch(on: boolean) {
      stage.streetDetail = on;
    },
    setGumPatch(on: boolean) {
      stage.gumDetail = on;
    },
    get moundState() {
      const m = stage.mounds;
      return { drawn: m.drawn, count: m.mesh.count, maxCount: m.maxCount, cap: MOUND_CAP, visible: m.mesh.visible, pops: q3bLog.moundPops.map((p) => ({ ...p })) };
    },
    burstsNear(x: number, z: number, r: number) {
      const slots = (stage.entities as unknown as { particles: { active: boolean; ambient: boolean; x: number; z: number }[] }).particles;
      return slots.filter((p) => p.active && !p.ambient && Math.hypot(p.x - x, p.z - z) <= r).length;
    },
    get closeUpState() {
      const c = stage.closeUp;
      const defs = stage.city?.cartridge.epsDomes ?? [];
      return {
        cab: c.inCab,
        rings: c.drawnState.rings.map((r) => ({ ...r })),
        domes: defs.slice(0, 8).map((d, i) => ({ cx: d.cx, cz: d.cz, radius: d.radius, fade: c.drawnState.domeFades[i] ?? 0 })),
        nearFade: c.near.value.toArray(),
      };
    },
    tuftPoints() {
      const tufts = (stage.entities as unknown as { bristleTuftInst: THREE.InstancedMesh }).bristleTuftInst;
      tufts.updateWorldMatrix(true, false);
      const geo = tufts.geometry;
      geo.computeBoundingBox();
      const box = geo.boundingBox!;
      const m = new THREE.Matrix4();
      const out: { root: Vec3; tip: Vec3; radius: number; tipRadius: number }[] = [];
      // The tuft's radius at its two ends (it may taper), from the geometry's own end vertices.
      const pos = geo.getAttribute('position');
      let rRoot = 0;
      let rTip = 0;
      for (let k = 0; k < pos.count; k++) {
        const r = Math.hypot(pos.getX(k), pos.getZ(k));
        if (Math.abs(pos.getY(k) - box.min.y) < 1e-4) rRoot = Math.max(rRoot, r);
        if (Math.abs(pos.getY(k) - box.max.y) < 1e-4) rTip = Math.max(rTip, r);
      }
      for (let i = 0; i < tufts.count; i++) {
        tufts.getMatrixAt(i, m);
        m.premultiply(tufts.matrixWorld);
        const root = new THREE.Vector3(0, box.min.y, 0).applyMatrix4(m);
        const tip = new THREE.Vector3(0, box.max.y, 0).applyMatrix4(m);
        const side = new THREE.Vector3(rRoot, box.min.y, 0).applyMatrix4(m);
        const tipSide = new THREE.Vector3(rTip, box.max.y, 0).applyMatrix4(m);
        out.push({ root: v3(root), tip: v3(tip), radius: side.distanceTo(root), tipRadius: tipSide.distanceTo(tip) });
      }
      return out;
    },
    entitySpots(name: QuestFadeBatch) {
      const em = stage.city?.entityModels;
      const inst =
        em?.isActive && name === 'siteInst'
          ? em.colonyMesh
          : em?.isActive && name === 'sucroseInst'
            ? em.sugarMesh
            : name === 'springInst' && stage.city?.springs?.isActive
              ? stage.city.springs.basin
              : (stage.entities as unknown as Record<QuestFadeBatch, THREE.InstancedMesh>)[name];
      const out: { i: number; x: number; y: number; z: number; size: number; axis: number }[] = [];
      if (!inst?.isInstancedMesh || !inst.visible) return out;
      const m = new THREE.Matrix4();
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const sc = new THREE.Vector3();
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m);
        m.decompose(p, q, sc);
        const size = Math.max(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z));
        if (Math.abs(sc.x * sc.y * sc.z) < 1e-9) continue;
        out.push({ i, x: p.x, y: p.y, z: p.z, size, axis: Math.atan2(m.elements[2], m.elements[0]) });
      }
      return out;
    },
    germSpots() {
      return (stage.city?.session.mutans ?? []).map((g) => ({ x: g.pos.x, z: g.pos.z }));
    },
    placeGerm(i: number, x: number, z: number) {
      const g = stage.city?.session.mutans[i];
      if (!g) return;
      g.pos.x = x;
      g.pos.z = z;
      g.vel.x = 0;
      g.vel.z = 0;
    },
    get cabCityState() {
      const c = stage.city;
      if (!c) return null;
      const cc = c.cabCity;
      return cc
        ? { attached: true, settled: c.cabCitySettled, triangles: cc.triangles, rearZ: cc.rearZ, culled: cc.mesh.perObjectFrustumCulled, blocks: cc.blocks.length }
        : { attached: false, settled: c.cabCitySettled, triangles: 0, rearZ: 0, culled: false, blocks: 0 };
    },
    cabSkylineLights(max = 240) {
      const city = stage.city;
      if (!city) return [];
      if (city.cabCity) {
        return city.cabCity.windowPoints(Math.min(120, max));
      }
      const sky = city.cabSkyline;
      sky.group.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      return sky.lights.map((l) => {
        const pos = l.mesh.geometry.getAttribute('position');
        // Triangle middles (a light's corners sit on its edges, where a neighbour may cover them).
        const tris = Math.floor(pos.count / 3);
        const stride = Math.max(1, Math.ceil(tris / max));
        const points: Vec3[] = [];
        for (let t = 0; t < tris; t += stride) {
          const c = new THREE.Vector3();
          for (let k = 0; k < 3; k++) c.add(p.fromBufferAttribute(pos, t * 3 + k));
          points.push(v3(c.multiplyScalar(1 / 3).applyMatrix4(l.mesh.matrixWorld)));
        }
        return { district: l.district, step: l.step, level: (l.mesh.material as THREE.MeshBasicMaterial).color.r, points };
      });
    },
    cabSkylineBlocks() {
      const city = stage.city;
      if (!city) return [];
      if (city.cabCity) {
        return city.cabCity.blocks.map((b) => ({ district: b.district, min: { ...b.min }, max: { ...b.max }, top: { ...b.top } }));
      }
      const sky = city.cabSkyline;
      sky.group.updateMatrixWorld(true);
      return sky.blocks.map((b) => {
        const box = new THREE.Box3().setFromObject(b.mesh);
        const pos = b.mesh.geometry.getAttribute('position');
        const top = new THREE.Vector3(0, -Infinity, 0);
        const p = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(b.mesh.matrixWorld);
          if (p.y > top.y) top.copy(p);
        }
        return { district: b.district, min: v3(box.min), max: v3(box.max), top: v3(top) };
      });
    },
    get cullingState() {
      let culled = 0;
      let meshes = 0;
      stage.city?.group.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        meshes++;
        const isCulled = (o as THREE.BatchedMesh).isBatchedMesh ? (o as THREE.BatchedMesh).perObjectFrustumCulled : o.frustumCulled;
        if (isCulled) culled++;
      });
      const self = [stage.mounds.mesh, ...stage.closeUp.meshes].filter((m) => m.frustumCulled).length;
      return { on: stage.culling, culled, meshes, selfCulled: self };
    },
    forceNoCulling(on: boolean) {
      stage.setCulling(on ? false : viewSwitch.view === 'cab' && cabCulls());
      // The batches that keep their own bounds (mounds, colony rings, dome shells) are always culled by
      // three.js: uncull them too, so the unculled picture would show what a stale bound hides.
      for (const m of [stage.mounds.mesh, ...stage.closeUp.meshes]) m.frustumCulled = !on;
    },
    get drawBudget() {
      return { calls: counts.xr, triangles: counts.xrTris, programs: renderer.info.programs?.length ?? 0 };
    },
    get prewarmState() {
      const programs = (renderer.info.programs ?? []) as unknown as { id: number; name: string; cacheKey: string }[];
      return {
        ...prewarmRun,
        programIds: programs.map((p) => p.id),
        programNames: programs.map((p) => `${p.name} ${p.cacheKey}`),
        timings: {
          ...testPrewarmTimings,
          stages: { ...testPrewarmTimings.stages },
          totalMs:
            testPrewarmTimings.doneMs !== null && testPrewarmTimings.startMs > 0
              ? testPrewarmTimings.doneMs - testPrewarmTimings.startMs
              : null,
          toFirstInputMs:
            testPrewarmTimings.firstInputMs !== null && testPrewarmTimings.startMs > 0
              ? testPrewarmTimings.firstInputMs - testPrewarmTimings.startMs
              : null,
        },
      };
    },
    cabPaint(mode: 'paint' | 'lambert' | 'flat' | 'mask') {
      for (const [mesh, m] of paintLog.originals) mesh.material = m;
      paintLog.originals.clear();
      for (const r of paintLog.made) r.dispose();
      paintLog.made.length = 0;
      if (mode === 'paint') return;
      const hull = new THREE.Color(HYDRA_COLORS.hull);
      const flat = mode === 'flat' ? matcapTexture(flatMatcapPixels()) : null;
      if (flat) paintLog.made.push(flat);
      shell.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const m = mesh.material as THREE.MeshMatcapMaterial | undefined;
        if (!mesh.isMesh || !m || !shell.paint.owns(m)) return;
        const kind = m.name.replace('cab-paint-', '') as MatcapKind;
        let sub: THREE.Material;
        if (mode === 'lambert') {
          // The old shell's self-glow: on the merged meshes the hull's (the mask measures hull pixels only).
          sub = new THREE.MeshLambertMaterial({ color: m.color, vertexColors: m.vertexColors, map: m.map, emissive: (m.vertexColors ? hull.clone() : m.color.clone()).multiplyScalar(LAMBERT_GLOW[kind]) });
        } else if (mode === 'flat') {
          const f = new THREE.MeshMatcapMaterial({ matcap: flat, color: m.color, vertexColors: m.vertexColors, map: m.map });
          patchMatcap(f, shell.paint.tint, shell.paint.tintMix);
          sub = f;
        } else if (m.vertexColors) {
          sub = new THREE.ShaderMaterial({
            vertexColors: true,
            uniforms: { uHull: { value: hull } },
            vertexShader: 'uniform vec3 uHull; varying float vHull; void main() { vHull = distance(color, uHull) < 0.01 ? 1.0 : 0.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            fragmentShader: 'varying float vHull; void main() { gl_FragColor = vHull > 0.5 ? vec4(1.0, 0.0, 1.0, 1.0) : vec4(0.0, 0.0, 0.0, 1.0); }',
          });
        } else sub = new THREE.MeshBasicMaterial({ color: m.color.equals(hull) ? 0xff00ff : 0x000000 });
        paintLog.originals.set(mesh, m);
        paintLog.made.push(sub);
        mesh.material = sub;
      });
    },
    get lampState() {
      scene.updateMatrixWorld(true);
      const st = shell.lamps.state();
      const scale = cabFrame.getWorldScale(new THREE.Vector3()).x;
      const halos: Record<string, { centre: Vec3; radius: number; strength: number }> = {};
      for (const [name, h] of Object.entries(st.halos)) halos[name] = { centre: v3(cabFrame.localToWorld(h.centre.clone())), radius: h.radius * scale, strength: h.strength };
      return {
        colors: { ...st.colors },
        halos,
        starOutline: starOutline().map((p) => v3(cabFrame.localToWorld(p))),
        sizes: { jewel: LAMPS.jewel.radius * scale },
        flashAtSec: st.flashAtSec,
        flashes: st.flashes,
      };
    },
    get controlState() {
      return shell.controls.state();
    },
    controlPoints() {
      scene.updateMatrixWorld(true);
      const of = (m: THREE.Mesh) => {
        const pos = m.geometry.getAttribute('position');
        const out: Vec3[] = [];
        // Every vertex: the clearance hulls are the whole silhouette, not a sample of it.
        for (let i = 0; i < pos.count; i++) out.push(v3(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)));
        return out;
      };
      return { stick: of(shell.controls.stick), lever: of(shell.controls.lever) };
    },
    lampFlash() {
      shell.lamps.flash(renderNowSec);
    },
    setSurge(meter: number) {
      if (stage.city) stage.city.session.surgeMeter = meter;
    },
    emitForTest<K extends keyof AppEventMap>(type: K, payload: AppEventMap[K]) {
      stage.city?.bus.emit(type, payload);
    },
    haloFootprint(eyeIndex: number) {
      const cam = renderer.xr.getCamera().cameras[eyeIndex];
      if (!cam) return [];
      scene.updateMatrixWorld(true);
      const st = shell.lamps.state();
      const scale = cabFrame.getWorldScale(new THREE.Vector3()).x;
      const eyeAt = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
      const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).normalize();
      const ndc = (p: THREE.Vector3) => p.clone().applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
      return Object.entries(st.halos).map(([name, h]) => {
        const c = cabFrame.localToWorld(h.centre.clone());
        const r = h.radius * scale;
        const across = 2 * THREE.MathUtils.radToDeg(Math.atan(r / Math.max(1e-9, c.distanceTo(eyeAt))));
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c.clone().addScaledVector(right, a * r).addScaledVector(up, b * r));
        // A halo behind the eye covers nothing of its view; one by the edge counts only inside it.
        if (corners.some((p) => p.clone().applyMatrix4(cam.matrixWorldInverse).z >= 0)) return { name, deg: across, area: 0 };
        const clip = (v: number) => Math.max(-1, Math.min(1, v));
        const q = corners.map(ndc).map((p) => ({ x: clip(p.x), y: clip(p.y) }));
        let twice = 0;
        for (let k = 0; k < 4; k++) twice += q[k].x * q[(k + 1) % 4].y - q[(k + 1) % 4].x * q[k].y;
        // NDC spans 2 x 2: a quad's share of the eye's view is its NDC area over 4.
        return { name, deg: across, area: Math.abs(twice) / 2 / 4 };
      });
    },
    cabBezelRims() {
      scene.updateMatrixWorld(true);
      const world = (r: { inner: THREE.Vector3[]; outer: THREE.Vector3[] }) => ({ inner: r.inner.map((p) => v3(cabFrame.localToWorld(p))), outer: r.outer.map((p) => v3(cabFrame.localToWorld(p))) });
      return { goal: world(bezelRims(GOAL_CARD)), gauge: world(bezelRims(GAUGE_CARD)) };
    },
    programOwners(ids: number[]) {
      const out = ids.map((id) => ({ id, owners: [] as string[] }));
      const visit = (o: THREE.Object3D) => {
        const m = (o as THREE.Mesh).material;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) {
          const prog = (renderer.properties.get(mat) as { currentProgram?: { id: number } }).currentProgram;
          const hit = prog && out.find((e) => e.id === prog.id);
          if (!hit) continue;
          const chain: string[] = [];
          for (let p: THREE.Object3D | null = o; p && chain.length < 4; p = p.parent) chain.push(p.name || p.type);
          if (hit.owners.length < 6) hit.owners.push(`${mat.type}${mat.name ? ` ${mat.name}` : ''} on ${chain.join(' < ')}`);
        }
      };
      scene.traverse(visit);
      finaleSession.activeScene?.traverse(visit);
      return out;
    },
    readMsaa() {
      msaaLog.want = true;
      msaaLog.read = null;
    },
    get xrMsaa() {
      return msaaLog.read ? { ...msaaLog.read } : null;
    },
    hideLayer(name: QuestTestLayer, on: boolean) {
      // The merged shell's layers are not objects of their own: the livery is the gloss paint's map (a
      // white atlas stands in, so the program stays the same), the bezel and its rivets are triangle
      // ranges of the satin mesh (folded to nothing, then given back).
      if (name === 'cabLivery') {
        // All three paints wear it.
        const wear = (from: THREE.Texture, to: THREE.Texture) => {
          for (const mesh of Object.values(shell.body.meshes)) {
            const m = mesh.material as THREE.MeshMatcapMaterial;
            if (m.map === from) m.map = to;
          }
        };
        if (on && !layerLog.white) {
          layerLog.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
          layerLog.white.colorSpace = THREE.SRGBColorSpace;
          layerLog.white.needsUpdate = true;
          wear(shell.body.livery, layerLog.white);
        } else if (!on && layerLog.white) {
          wear(layerLog.white, shell.body.livery);
          layerLog.white.dispose();
          layerLog.white = null;
        }
        return;
      }
      if (name === 'cabBezel') {
        const geo = shell.body.meshes.satin.geometry;
        const index = geo.index!;
        if (on && !layerLog.bezel) {
          layerLog.bezel = (index.array as Uint16Array | Uint32Array).slice();
          for (const [a, b] of partTriangles(shell.body.ranges.satin, ['cab-bezel', 'cab-rivet'])) for (let k = a * 3; k < b * 3; k++) index.array[k] = index.array[a * 3];
          index.needsUpdate = true;
        } else if (!on && layerLog.bezel) {
          (index.array as Uint16Array | Uint32Array).set(layerLog.bezel);
          layerLog.bezel = null;
          index.needsUpdate = true;
        }
        return;
      }
      // The beacons are instances of the cab's halo batch: left out of it, not hidden with it.
      if (name === 'skyBeacons') {
        testLayers!.beaconsOff = on;
        return;
      }
      // G3.2: the kerb bulbs' halos are instances of the same halo batch.
      if (name === 'g3KerbHalos') {
        testLayers!.kerbHalosOff = on;
        return;
      }
      // G3.3: fresh-clean bubbles share the mote point batch; hide only the bubble slots while keeping all motes drawn.
      if (name === 'g3Bubbles') {
        setBubblesHiddenForTest(stage.motes, on);
        return;
      }
      // G4: mirror hideLayer('siteInst' | 'sucroseInst') to active G4 VR models so fadeBatchesAt5m tests them.
      if (stage.city?.entityModels?.isActive && name === 'siteInst') {
        stage.city.entityModels.hideColonyOverride = on;
        stage.city.entityModels.colonyMesh.visible = !on;
        return;
      }
      if (stage.city?.entityModels?.isActive && name === 'sucroseInst') {
        stage.city.entityModels.hideSugarOverride = on;
        stage.city.entityModels.sugarMesh.visible = !on;
        return;
      }
      if (stage.city?.springs?.isActive && name === 'springInst') {
        stage.city.springs.hidden = on;
        stage.city.springs.group.visible = !on;
        return;
      }
      // G4.3: colony light columns and binnacle goal needle layer toggles (for on/off picture checks).
      if (name === 'g4Columns') {
        stage.closeUp.columnsVisible = !on;
        return;
      }
      if (name === 'g4Needle') {
        shell.lamps.setNeedleVisible(!on);
        return;
      }
      // The ribbon is a term of the dome's shader: its colour goes to black (the program stays the same).
      if (name === 'skyRibbon') {
        const c = cabSky.dome.material.uniforms.uRibbonColor.value as THREE.Color;
        if (on && !testLayers!.ribbon) {
          testLayers!.ribbon = c.clone();
          c.setRGB(0, 0, 0);
        } else if (!on && testLayers!.ribbon) {
          c.copy(testLayers!.ribbon);
          testLayers!.ribbon = null;
        }
        return;
      }
      const objects: THREE.Object3D[] = {
        mounds: [stage.mounds.mesh],
        rings: [stage.closeUp.rings],
        domes: [stage.closeUp.domes],
        cabSkyline: stage.city ? [stage.city.cabSkyline.group] : [],
        sparks: [(stage.entities as unknown as { particleInst: THREE.Object3D }).particleInst],
        tufts: [(stage.entities as unknown as { bristleTuftInst: THREE.Object3D }).bristleTuftInst],
        dash: [dash.panel, dash.gauges],
        cabLamps: [shell.lamps.emissive],
        cabHalos: [shell.lamps.halos],
        cabControls: [shell.controls.group],
        gumSurface: gumMeshes().bed,
        ridgeSurface: gumMeshes().ridges,
        cabSkyDome: [cabSky.dome],
        cabSkyStars: [cabSky.stars],
        cabSkyArt: [cabSky.art],
        skyHaze: stage.city ? [stage.city.haze.mesh] : [],
        mouthArch: stage.city?.mouth ? [stage.city.mouth.arch.mesh] : [],
        districtGlow: stage.city ? [stage.city.skyGlow.mesh] : [],
        skyBeams: stage.city ? [stage.city.searchlights.mesh] : [],
        g3Batch: propMeshes((p) => [p.batch]),
        g3Hover: propMeshes((p) => [p.hover]),
        g3Bulbs: propMeshes((p) => [p.bulbs]),
        g3Crumbs: propMeshes((p) => [p.crumbMeshes.crumbCubes, p.crumbMeshes.crumbSweet]),
        g3Shadows: propMeshes((p) => [p.shadows]),
        g3Stars: propMeshes((p) => [p.stars]),
        g3Motes: [stage.motes.points],
        wakeRings: [(stage.entities as unknown as { wakeRingInst: THREE.Object3D }).wakeRingInst],
      }[name as string] ?? [(stage.entities as unknown as Record<QuestFadeBatch, THREE.Object3D>)[name as QuestFadeBatch]];
      const h = q3bLog.hidden.get(name);
      // (A layer hidden in a city that has since been unmounted is hidden again in this one.)
      if (on && (!h || h.objects.some((o, i) => o !== objects[i]))) q3bLog.hidden.set(name, { objects, was: objects.map((o) => o.visible) });
      if (!on && h) {
        h.objects.forEach((o, i) => (o.visible = h.was[i]));
        q3bLog.hidden.delete(name);
      }
    },
    liveSparks() {
      const slots = (stage.entities as unknown as { particles: { active: boolean; ambient: boolean; x: number; y: number; z: number; size: number }[] }).particles;
      const { sparks } = stage.closeUp;
      const kindOf = (slot: number): string => Object.entries(CAB_SPARK).find(([, k]) => k === sparks.kindOf(slot))?.[0] ?? '';
      const out: { slot: number; x: number; y: number; z: number; size: number; kind: string; cover: number }[] = [];
      slots.forEach((p, slot) => {
        if (p.active && !p.ambient) out.push({ slot, x: p.x, y: p.y, z: p.z, size: p.size, kind: kindOf(slot), cover: sparks.coverOf(slot) });
      });
      return out;
    },
    get cabSkyState() {
      scene.updateMatrixWorld(true);
      const m = new THREE.Matrix4();
      const items = skyArtItems();
      const art = items.map((it, k) => {
        cabSky.art.getMatrixAt(k, m);
        m.premultiply(cabSky.art.matrixWorld);
        const at = (x: number, y: number) => v3(new THREE.Vector3(x, y, 0).applyMatrix4(m));
        return { name: it.name, centre: at(0, 0), corners: [at(-0.5, 0.5), at(0.5, 0.5), at(0.5, -0.5), at(-0.5, -0.5)], size: it.size };
      });
      const eyes = renderer.xr.getCamera().cameras.map((c) => {
        const vp = (c as THREE.PerspectiveCamera & { viewport?: THREE.Vector4 }).viewport;
        return { viewport: vp ? { x: vp.x, y: vp.y, w: vp.z, h: vp.w } : { x: 0, y: 0, w: 0, h: 0 }, p11: c.projectionMatrix.elements[5] };
      });
      const horizon = (cabSky.dome.material.uniforms.uHorizon.value as THREE.Color).getHex();
      let shown = cabSky.group.visible && world.sky.visible;
      let tableShown = world.tableSky.visible && world.sky.visible;
      for (let o: THREE.Object3D | null = world.sky.parent; o; o = o.parent) if (!o.visible) shown = tableShown = false;
      // The gradient's own colours (skyLook.ts, ribbon left out) for this city at a few elevations.
      const hex = stage.city?.cartridge.palette.skyHorizonHex ?? 0x14304a;
      const skyTime = skyTimeFor(stage.city?.cartridge.hostId);
      const expected = [0, 4, 5, 25, 30, 60].map((el) => ({ el, hex: skyColourAt(hex, el, skyTime) }));
      const atlasUploaded = (renderer.properties.get(cabSky.atlas) as { __webglInit?: boolean }).__webglInit === true;
      return { shown, tableShown, yaw: cabSky.group.rotation.y, horizon, expected, atlasUploaded, art, eyes };
    },
    cabSkyStarList() {
      scene.updateMatrixWorld(true);
      const pos = cabSky.stars.geometry.getAttribute('position');
      const phase = cabSky.stars.geometry.getAttribute('aPhase');
      const sizes = cabSky.stars.geometry.getAttribute('aSizeDeg');
      const u = cabSky.stars.material.uniforms;
      const p = new THREE.Vector3();
      const out: { x: number; y: number; z: number; sizeDeg: number; bright: number }[] = [];
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(cabSky.stars.matrixWorld);
        const a = phase.getX(i);
        const f = a * 7.31 - Math.floor(a * 7.31);
        const bright = 1 + (u.uTwinkle.value as number) * Math.sin((u.uTime.value as number) * (0.6 + 0.8 * f) + a);
        out.push({ x: p.x, y: p.y, z: p.z, sizeDeg: sizes.getX(i), bright });
      }
      return out;
    },
    get hazeState() {
      const h = stage.city?.haze;
      if (!h) return { shown: false, strips: [], footColor: 0 };
      let shown = h.mesh.visible;
      for (let o: THREE.Object3D | null = h.mesh.parent; o; o = o.parent) if (!o.visible) shown = false;
      const u = h.mesh.material.uniforms;
      return { shown, strips: h.strips.map((s) => ({ ...s, columns: s.columns.map((c) => ({ ...c, y: [...c.y] as [number, number, number] })) })), footColor: (u.uGlow.value as THREE.Color).getHex() };
    },
    get skyGlowState() {
      const g = stage.city?.skyGlow;
      if (!g) return { shown: false, tops: [], dials: [], triangles: [] };
      let shown = g.mesh.visible;
      for (let o: THREE.Object3D | null = g.mesh.parent; o; o = o.parent) if (!o.visible) shown = false;
      g.mesh.updateWorldMatrix(true, false);
      const pos = g.mesh.geometry.getAttribute('position');
      const district = g.mesh.geometry.getAttribute('aDistrict');
      const tops = new Map<number, { district: number; x0: number; x1: number; y: number; z: number }>();
      const triangles: Vec3[][] = [];
      const p = new THREE.Vector3();
      for (let i = 0; i < (pos?.count ?? 0); i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(g.mesh.matrixWorld);
        if (i % 3 === 0) triangles.push([]);
        triangles[triangles.length - 1].push({ x: p.x, y: p.y, z: p.z });
        const d = district.getX(i);
        const t = tops.get(d);
        if (!t || p.y > t.y + 1e-6) tops.set(d, { district: d, x0: p.x, x1: p.x, y: p.y, z: p.z });
        else if (Math.abs(p.y - t.y) <= 1e-6) {
          t.x0 = Math.min(t.x0, p.x);
          t.x1 = Math.max(t.x1, p.x);
        }
      }
      return { shown, tops: [...tops.values()].sort((a, b) => a.x0 - b.x0), dials: g.dials.map((c) => c.r), triangles };
    },
    get skyLifeState() {
      const c = stage.city;
      if (!c) return { beacons: [], beams: [], beamsShown: false, reducedMotion };
      c.group.updateWorldMatrix(true, false);
      const world = (p: Vec3) => v3(new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(c.group.matrixWorld));
      // The beams as laid out in their mesh: per beam, its foot then its tip's corners (on the axis; the shader spreads them).
      const beamPos = c.searchlights.mesh.geometry.getAttribute('position');
      const beamWidth = c.searchlights.mesh.geometry.getAttribute('aWidth');
      const beamVertex = (i: number): Vec3 => ({ x: beamPos.getX(i), y: beamPos.getY(i), z: beamPos.getZ(i) });
      // The beacons as the halo batch draws them (the cab's frame), brought back into the world here.
      const lamps = shell.lamps;
      lamps.group.updateWorldMatrix(true, false);
      const cabScale = lamps.group.matrixWorld.getMaxScaleOnAxis();
      const drawn = lamps.beacons.slice(0, lamps.beaconCount).map((b) => ({ centre: lamps.group.localToWorld(b.centre.clone()), radius: b.radius * cabScale, strength: Math.max(b.color.r, b.color.g, b.color.b) }));
      let shown = c.searchlights.mesh.visible;
      for (let o: THREE.Object3D | null = c.searchlights.mesh.parent; o; o = o.parent) if (!o.visible) shown = false;
      return {
        beacons: drawn.map((b, i) => ({ centre: v3(b.centre), radius: b.radius, strength: b.strength, anchor: world(c.beacons[i].centre), phase: c.beacons[i].phase })),
        beams: BEAMS.map((_spec, b) => ({
          foot: world(beamVertex(b * BEAM_CORNERS)),
          tip: world(beamVertex(b * BEAM_CORNERS + 2)),
          base: beamWidth.getX(b * BEAM_CORNERS),
          width: beamWidth.getX(b * BEAM_CORNERS + 2),
        })),
        beamsShown: shown,
        reducedMotion,
      };
    },
    setSkyDials(level: number) {
      const backdrop = stage.city?.skyline as unknown as { dials: { level: number }[] } | undefined;
      for (const d of backdrop?.dials ?? []) d.level = level;
    },
    oldSkyInCab(on: boolean) {
      world.tableSky.visible = on;
      cabSky.group.visible = !on;
    },
    setPlainSky(on: boolean) {
      testPlainSky = on;
      showPaintedSky();
    },
    get paintedSkyState() {
      const p = cabSky.painted;
      return { id: p.id, settled: p.settled, mix: p.uniforms.uSkyMix.value, mirror: skyMirrorUniforms.uQuestMirrorOn.value };
    },
    paintedSkyAt(azimuthDeg: number, elevationDeg: number) {
      const cube = cabSky.painted.uniforms.uSky.value;
      if (!cube) return null;
      // The face, and the place on it, as WebGL looks a cube up.
      const { x, y, z } = bearingDirection(azimuthDeg, elevationDeg);
      const [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)];
      const [face, s, t, m] = ax >= ay && ax >= az ? (x > 0 ? [0, -z, -y, ax] : [1, z, -y, ax]) : ay >= az ? (y > 0 ? [2, x, z, ay] : [3, x, -z, ay]) : z > 0 ? [4, x, -y, az] : [5, -x, -y, az];
      const img = (cube.image as ImageBitmap[])[face];
      const c = new OffscreenCanvas(1, 1).getContext('2d')!;
      c.drawImage(img, -Math.floor(((s / m + 1) / 2) * img.width), -Math.floor(((t / m + 1) / 2) * img.height));
      return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    },
    binnacleStrutAxes() {
      scene.updateMatrixWorld(true);
      const scale = cabFrame.getWorldScale(new THREE.Vector3()).x;
      return binnacleStruts(DASH_SHELF).map(({ from, to }) => ({ from: v3(cabFrame.localToWorld(from.clone())), to: v3(cabFrame.localToWorld(to.clone())), radius: STRUT_RADIUS * scale }));
    },
    bristleFieldPoints(fan: 'base' | 'widest' = 'base') {
      const city = stage.city;
      if (stage.closeUp.inCab && city) {
        const reach = fan === 'widest' ? BRUSH_HYDROSONIC_RADIUS_MULT * BRUSH_OVERDRIVE_RADIUS_MULT : 1;
        const half = (fan === 'widest' ? BRUSH_BASS_ARC_RAD : BRUSH_BASE_ARC_RAD) / 2;
        const at = new THREE.Vector3();
        const out: Vec3[] = [];
        for (let i = 0; i <= 10; i++) {
          const r = (SWEEP.inner + ((SWEEP.outer - SWEEP.inner) * i) / 10) * reach;
          for (let j = 0; j <= 24; j++) out.push(v3(onStreet(stage.brush, city.drawnGround, r, ((j / 24) * 2 - 1) * half, at)));
        }
        return out;
      }
      const arc = (stage.entities as unknown as { bristleArcMesh: THREE.Mesh }).bristleArcMesh;
      arc.updateWorldMatrix(true, false);
      const parent = arc.parent ? arc.parent.matrixWorld : new THREE.Matrix4();
      // The fan's length (x) and width (z) at the scrub's peak wobble: the base brush, or the widest a
      // player can have (the Bass upgrade's wider arc and overdrive together).
      const F = SWEEP_FAN_REACH;
      const scale = fan === 'widest' ? new THREE.Vector3(F.overdrive, 1, F.overdrive * F.bassArc * F.scrubPeak) : new THREE.Vector3(1, 1, F.scrubPeak);
      const widest = new THREE.Matrix4().compose(arc.position, arc.quaternion, scale);
      const m = parent.clone().multiply(widest);
      // Points across the fan's surface (not only its outline): a check keeps the ones an eye can see.
      // The fan is a flat ring sector (RingGeometry turned flat): its radii and angles from its vertices.
      const pos = arc.geometry.getAttribute('position');
      const p = new THREE.Vector3();
      let rMin = Infinity;
      let rMax = 0;
      let aMin = Infinity;
      let aMax = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        const r = Math.hypot(p.x, p.z);
        rMin = Math.min(rMin, r);
        rMax = Math.max(rMax, r);
        const a = Math.atan2(p.z, p.x);
        aMin = Math.min(aMin, a);
        aMax = Math.max(aMax, a);
      }
      const y = pos.getY(0);
      const out: Vec3[] = [];
      for (let i = 0; i <= 10; i++) {
        for (let j = 0; j <= 24; j++) {
          const r = rMin + ((rMax - rMin) * i) / 10;
          const a = aMin + ((aMax - aMin) * j) / 24;
          out.push(v3(p.set(Math.cos(a) * r, y, Math.sin(a) * r).applyMatrix4(m)));
        }
      }
      return out;
    },
    sparkSlot(slot: number) {
      const ents = stage.entities as unknown as { particleInst: THREE.InstancedMesh; particles: { active: boolean }[] };
      const inst = ents.particleInst;
      const m = new THREE.Matrix4();
      inst.getMatrixAt(slot, m);
      const pos = new THREE.Vector3();
      const scl = new THREE.Vector3();
      m.decompose(pos, new THREE.Quaternion(), scl);
      let shown = true;
      for (let o: THREE.Object3D | null = inst; o; o = o.parent) if (!o.visible) shown = false;
      const color = new THREE.Color(1, 1, 1);
      if (inst.instanceColor) inst.getColorAt(slot, color);
      return { shown, count: inst.count, x: pos.x, y: pos.y, z: pos.z, scale: scl.x, active: Boolean(ents.particles[slot]?.active), color: `#${color.getHexString()}` };
    },
    hideTuft(i: number | null) {
      q3bLog.hiddenTuft = i;
    },
    soloSpark(slot: number | null) {
      q3bLog.soloSpark = slot;
    },
    sparkNearFade(on: boolean) {
      const mat = (stage.entities as unknown as { particleInst: THREE.InstancedMesh }).particleInst.material as THREE.ShaderMaterial;
      const fade = mat.uniforms?.uParticleFade?.value as THREE.Vector2 | undefined;
      if (!fade) throw new Error('sparkNearFade: the cab particle material is not on');
      if (!on && !q3bLog.sparkFade) q3bLog.sparkFade = fade.clone();
      // Faded from 0 to 0.0001 m: whole everywhere the eye can be.
      if (on && q3bLog.sparkFade) {
        fade.copy(q3bLog.sparkFade);
        q3bLog.sparkFade = null;
      } else if (!on) fade.set(0, 0.0001);
    },
    get propState() {
      const city = stage.city;
      const p = city?.props;
      if (!city || !p) return null;
      const P = p.placed;
      const world = (x: number, y: number, z: number) => v3(new THREE.Vector3(x, y, z));
      const starAt = (m: THREE.Matrix4, r: number) => ({ centre: v3(new THREE.Vector3().setFromMatrixPosition(m)), normal: v3(new THREE.Vector3(0, 0, 1).transformDirection(m)), radius: r });
      const gateStar = (g: (typeof P.gates)[number], z: number, turn: number) =>
        starAt(propMatrix(g).multiply(new THREE.Matrix4().compose(new THREE.Vector3(GATE_STAR.x, GATE_STAR.y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(1, 1, 1))), GATE_STAR.radius * g.scale);
      const draw = (m: THREE.Mesh | null) => {
        if (!m) return { visible: false, count: 0, triangles: 0 };
        const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
        const idx = m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count;
        const range = Math.min(idx, m.geometry.drawRange.count);
        return { visible: m.visible && p.group.visible, count: inst, triangles: (range / 3) * inst };
      };
      const lm = P.landmark;
      // The bulb's largest half-extent from its centre (its box's widest half), at source size.
      const bulbAsset = propAssetsNow()?.kerb_lamp_bulb;
      const bulbHalf = bulbAsset ? Math.max(...[0, 1, 2].map((k) => (bulbAsset.max[k] - bulbAsset.min[k]) / 2)) : 0.19;
      return {
        shown: p.group.visible,
        batchTriangles: batchTriangles(p),
        omitted: omittedBatchId(p),
        objects: p.objects.map((o) => {
          const c = new THREE.Vector3().setFromMatrixPosition(o.matrix);
          return { id: o.id, kind: o.kind, district: o.district, triangles: o.count / 3, inRange: o.inRange, centre: v3(c), top: c.y };
        }),
        lamps: P.lamps.map((l, i) => ({ id: l.id, district: l.district, lit: p.lit[i], inRange: p.objects.find((o) => o.id === l.id)?.inRange ?? true, bulb: v3(p.bulbCentres[i]), bulbRadius: bulbHalf * l.scale })),
        gates: P.gates.map((g) => ({ id: g.id, district: g.district, x: g.x, z: g.z, yaw: g.yaw, scale: g.scale, front: gateStar(g, GATE_STAR.z + 0.01, 0), rear: gateStar(g, GATE_STAR.rearZ - 0.01, Math.PI) })),
        landmark: lm ? { id: lm.id, asset: lm.asset!, x: lm.x, y: lm.y + (lm.hoverY ?? 0), z: lm.z, yaw: lm.yaw, scale: lm.scale, hover: p.hover !== null, corners: landmarkCorners({ asset: lm.asset!, x: lm.x, z: lm.z, yaw: lm.yaw, scale: lm.scale } as Parameters<typeof landmarkCorners>[0]).map(([x, z]) => world(x, lm.y, z)) } : null,
        pylons: P.pylons.map((y) => ({ id: y.id, gold: y.gold === true, x: y.x, z: y.z, height: y.height ?? 0 })),
        crumbs: drawnCrumbs(p).map((c) => {
          const gx = Math.floor(c.x / CELL_SIZE);
          const gz = Math.floor(c.z / CELL_SIZE);
          return { ...c, cell: gz * city.session.grid.gridW + gx };
        }),
        placedCrumbs: P.crumbs.length,
        crumbPops: testLayers!.crumbPops,
        stars: p.live
          .filter((t) => t.batchIndex === undefined || p.objects[t.batchIndex].inRange)
          .slice(0, STAR_CAP)
          .map((t) => ({ owner: t.owner, group: t.group, billboard: t.billboard, birthSec: t.birthSec, lifeSec: t.lifeSec, x: t.x, y: t.y, z: t.z, radius: t.radius })),
        kerbHalos: shell.lamps.kerbCount,
        draws: { batch: draw(p.batch), hover: draw(p.hover), bulbs: draw(p.bulbs), crumbCubes: draw(p.crumbMeshes.crumbCubes), crumbSweet: draw(p.crumbMeshes.crumbSweet), shadows: draw(p.shadows), stars: draw(p.stars) },
      };
    },
    omitProp(id: string | null) {
      return stage.city?.props ? omitBatchObject(stage.city.props, id) : false;
    },
    sealFixture(district: number, on: boolean, withBurst = false) {
      const city = stage.city;
      const session = city?.session;
      if (!city || !session || district < 0 || district >= session.sealedDistricts.length) throw new Error(`sealFixture: no district ${district}`);
      session.sealedDistricts[district] = on;
      panelClock = PANEL_REFRESH_SEC;
      if (on && withBurst) {
        city.bus.emit('district:sealed', { districtIdx: district, districtName: city.cartridge.districts[district].name, worldCleanRatio: session.grid.getWorldCleanRatio() });
      }
    },
    get moteState() {
      const shown = stage.motes.points.visible;
      return { shown, cap: MOTE_CAP, points: shown ? drawnMotes(stage.motes, eye, renderNowSec) : [] };
    },
    lightPoolLook(look: TestLightPool) {
      testLayers!.lightPool = look;
    },
    quietPlaqueLook(on: boolean) {
      testLayers!.quietPlaque = on;
    },
    hideRim(kind: 'rings' | 'domes', index: number, hide: boolean) {
      testLayers!.hiddenRim = hide ? { kind, index } : null;
      if (kind === 'rings') stage.closeUp.invalidateRings();
    },
    burstEventsNear(x: number, z: number, radius: number) {
      return testLayers!.burstLog.filter((b) => Math.hypot(b.x - x, b.z - z) <= radius);
    },
    clearBurstLog() {
      testLayers!.burstLog.length = 0;
    },
    setPlaqueCell(cell: number, density: number) {
      const grid = stage.city?.session.grid;
      if (!grid || cell < 0 || cell >= grid.density.length) throw new Error(`setPlaqueCell: no cell ${cell}`);
      grid.density[cell] = density;
      grid.textureDirty = true;
    },
    get sessionLifeState() {
      return sessionLifeSnapshot(life);
    },
    get recenterState() {
      return { count: recenterCount, phase: recenterFade.phase, level: recenterFade.level, attached: attachedRefSpace !== null };
    },
    get tablePoseState() {
      const c = stage.city?.boardBox;
      return {
        calib: { ...tablePose.calib },
        boardCentre: c ? { x: (c.min.x + c.max.x) / 2, y: (c.min.y + c.max.y) / 2, z: (c.min.z + c.max.z) / 2 } : null,
        rigYaw: rig.rotation.y,
      };
    },
    failNextSession(name = 'NotAllowedError') {
      held.failNextSession = name;
    },
    holdViewerPose(on: boolean) {
      held.nullViewer = on;
    },
    get tightSpaceState() {
      return {
        capped: cab.tightSpace.isCapped,
        capActive: input.speedCapped,
        capLevel: input.capLevel,
        effectiveMps: input.effectiveSpeedMps,
        passages: cab.tightSpace.passages.length,
        walkablePassages: cab.tightSpace.passages.filter((p) => p.walkable).length,
      };
    },
    mountCorridorFixture() {
      // Synthetic walkable corridor (2.4 u gap = 1.1 u free width < 1.5 u, 12 u long, east-west along z=20)
      // mounted through the real QuestStage + WorldSession collision pipeline for Q3c.3 smoke verification.
      const corridorCartridge = {
        ...FUTURE_CITY,
        id: 'future_city',
        wallBoxes: [
          { minX: 16, maxX: 28, minZ: 16.8, maxZ: 18.8 },
          { minX: 16, maxX: 28, minZ: 21.2, maxZ: 23.2 },
        ],
        probeSpawn: { x: 8, z: 20 },
      };
      mountChoice(cityChoice(corridorCartridge.id, corridorCartridge));
    },
    get audioState() {
      return {
        live: cabAudio.isLive,
        debug: soundEngine.getDebugInfo(),
        counters: { ...cabAudio.counters },
      };
    },
    resetAudioCounters() {
      cabAudio.resetCounters();
    },
    get scrubFeelState() {
      const l = stage.closeUp.currentTuftLoads;
      return {
        bite: scrubFeel.bite,
        fleckCount: scrubFeel.fleckCount,
        loads: [l[0], l[1], l[2]] as [number, number, number],
        synergyMultiplier: stage.city?.session.scoring.getSynergyMultiplier() ?? 1,
        synergyLit: shell.lamps.synergyLitCount,
        tuftFeedbackEnabled: stage.closeUp.tuftFeedbackEnabled,
      };
    },
    toggleTuftFeedback(on: boolean) {
      stage.closeUp.tuftFeedbackEnabled = on;
    },
    forceScrubSample(on: boolean, bite: number | null = null) {
      held.forceScrub = on;
      held.forceBite = bite;
    },
    tuftPoseWorld() {
      scene.updateMatrixWorld(true);
      return readTuftPoseWorld(stage.closeUp);
    },
    pulseSynergyTool(kind: 'brush' | 'floss' | 'rinse') {
      const s = stage.city?.session;
      if (!s) return;
      if (kind === 'brush') s.scoring.recordSweepingCellsCleaned(8, true);
      else if (kind === 'floss') s.scoring.recordFlossSlice(1, 5);
      else s.scoring.recordIonRinseSeal(15);
      shell.lamps.setSynergy(s.scoring.getSynergyMultiplier());
      panelClock = PANEL_REFRESH_SEC;
    },
    stepScoring(dt: number) {
      const s = stage.city?.session;
      if (!s) return;
      s.scoring.step(dt);
      shell.lamps.setSynergy(s.scoring.getSynergyMultiplier());
      panelClock = PANEL_REFRESH_SEC;
    },
    get guideState() {
      scene.updateMatrixWorld(true);
      const ns = shell.lamps.state().needle;
      const ds = stage.closeUp.drawnState;
      return {
        goal: lastGoal ? { ...lastGoal } : null,
        needle: {
          visible: ns.visible,
          targetRad: ns.targetRad,
          shownRad: ns.shownRad,
          nearlySealed: ns.nearlySealed,
          colorHex: ns.colorHex,
          pivot: v3(cabFrame.localToWorld(ns.pivotCab.clone())),
          tip: v3(cabFrame.localToWorld(ns.tipCab.clone())),
        },
        columns: ds.columns,
        rings: ds.rings,
        sectorCellsLastTick: ds.sectorCellsLastTick,
        sectorCellsMaxTick: ds.sectorCellsMaxTick,
      };
    },
    setColonyRestored(siteIdx: number, restored: boolean) {
      const site = stage.city?.session.sites[siteIdx];
      if (!site) throw new Error(`setColonyRestored: no site ${siteIdx}`);
      site.restored = restored;
      panelClock = PANEL_REFRESH_SEC;
    },
    sampleColonySectorsNow() {
      const s = stage.city?.session;
      if (!s) return;
      stage.closeUp.sectorSampler.sample(s.grid, s.sites, renderNowSec, true);
    },
    paintPlaqueRect(x0: number, z0: number, x1: number, z1: number, density: number) {
      const grid = stage.city?.session.grid;
      if (!grid) return;
      const setCell = (grid as unknown as { setCellDensity(idx: number, v: number): boolean }).setCellDensity.bind(grid);
      const minGx = Math.max(0, Math.floor(Math.min(x0, x1) / CELL_SIZE));
      const maxGx = Math.min(grid.gridW - 1, Math.floor(Math.max(x0, x1) / CELL_SIZE));
      const minGz = Math.max(0, Math.floor(Math.min(z0, z1) / CELL_SIZE));
      const maxGz = Math.min(grid.gridH - 1, Math.floor(Math.max(z0, z1) / CELL_SIZE));
      for (let gz = minGz; gz <= maxGz; gz++) {
        for (let gx = minGx; gx <= maxGx; gx++) {
          const idx = gz * grid.gridW + gx;
          if ((grid.flags[idx] & CellFlag.PAINTABLE) !== 0) setCell(idx, density);
        }
      }
      grid.textureDirty = true;
    },
    setGermMoving(i: number, x: number, z: number, vx: number, vz: number) {
      const s = stage.city?.session;
      if (!s) return;
      let g = s.mutans[i];
      if (!g) {
        g = {
          id: 9000 + i,
          pos: { x, z },
          vel: { x: vx, z: vz },
          hopPhase: 0,
          hp: 2,
          stunRemaining: 0,
          acidDropCooldown: 99,
          parentSucroseId: 'test',
        };
        s.mutans[i] = g;
      } else {
        g.pos.x = x;
        g.pos.z = z;
        g.vel.x = vx;
        g.vel.z = vz;
        g.stunRemaining = 0;
      }
    },
    get tuningState() {
      return { values: tuningSnapshot(), error: startupTuneError };
    },
    setTuning(name: string, value: number) {
      const error = setTuning(name, value);
      // The view's sharpness is a copy made when the quality is chosen; this copy applies at the next Enter VR.
      if (!error && (name === 'standardScale' || name === 'highScale')) cab.graphics.framebufferScale = graphicsForQuality(comfortPrefs.quality).framebufferScale;
      if (!error && name.startsWith('cabRelief')) shell.paint.syncRelief();
      return error;
    },
    get coachState() {
      const kind = activeControlNames().inputKind;
      return {
        active: vrCoach.isActive,
        done: vrCoach.isDone,
        step: lastCoachStep,
        ghostVisible: Boolean(coachGhostGlove?.visible),
        inputKind: kind,
        cleanedCells: vrCoach.snapshot.cleanedCells,
      };
    },
    get frameTimerState() {
      return {
        enabled: testTimerQueryOn,
        // Worked out only when asked: sorting every scene's samples would stall the frames being timed.
        get current() { return testFrameTimer?.currentStats() ?? null; },
        get scenes() { return testFrameTimer?.sceneStats() ?? []; },
        get overall() { return testFrameTimer?.overallStats() ?? null; },
        get footer() { return testFrameTimer?.formatScoreCardFooter() ?? null; },
        get copyTsv() { return testFrameTimer?.formatCopyTsv() ?? ''; },
        stripText: testTimerStrip?.lastText ?? '',
        warmStartMs: testWarmStartMs,
        warmActive: testWarmActive,
        requestedHz: TUNING.targetFrameRateHz.value,
        observedHz: testLastObservedHz,
        hasCompletedXrRun: testFrameTimer?.hasCompletedXrRun ?? false,
      };
    },
    cityBudgetPlaces() {
      const c = stage.city?.cartridge;
      if (!c) return [];
      const boxes = c.playableMaskBoxes.length > 0
        ? c.playableMaskBoxes
        : [{ minX: 1, maxX: c.worldWidth - 1, minZ: 1, maxZ: c.worldDepth - 1 }];
      const inPlayable = (x: number, z: number) =>
        boxes.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
      const inWall = (x: number, z: number) =>
        c.wallBoxes.some((w) => x > w.minX - 0.45 && x < w.maxX + 0.45 && z > w.minZ - 0.45 && z < w.maxZ + 0.45);
      const candidates: { x: number; z: number }[] = [];
      for (const b of boxes) {
        const padX = Math.min(1.0, Math.max(0.1, (b.maxX - b.minX) * 0.15));
        const padZ = Math.min(1.0, Math.max(0.1, (b.maxZ - b.minZ) * 0.15));
        const x0 = b.minX + padX;
        const x1 = b.maxX - padX;
        const z0 = b.minZ + padZ;
        const z1 = b.maxZ - padZ;
        const nx = Math.max(2, Math.round((x1 - x0) / 3.5));
        const nz = Math.max(2, Math.round((z1 - z0) / 3.5));
        for (let iz = 0; iz <= nz; iz++) {
          const z = Number((z0 + ((z1 - z0) * iz) / nz).toFixed(2));
          for (let ix = 0; ix <= nx; ix++) {
            const x = Number((x0 + ((x1 - x0) * ix) / nx).toFixed(2));
            if (inPlayable(x, z) && !inWall(x, z)) candidates.push({ x, z });
          }
        }
      }
      if (candidates.length === 0) {
        const b = boxes[0];
        const cx = Number(((b.minX + b.maxX) / 2).toFixed(2));
        const cz = Number(((b.minZ + b.maxZ) / 2).toFixed(2));
        return Array.from({ length: 12 }, () => ({ x: cx, z: cz }));
      }
      const picked: { x: number; z: number }[] = [];
      for (let k = 0; k < 12; k++) {
        const idx = Math.min(candidates.length - 1, Math.floor(((k + 0.5) * candidates.length) / 12));
        picked.push(candidates[idx]);
      }
      return picked;
    },
    primeCityBudgetPose(x: number, z: number, headingRad: number) {
      const city = stage.city;
      if (!city) return;
      const s = city.session;
      const c = city.cartridge;
      held.sim = true;
      held.visuals = false;
      held.forceScrub = true;
      hook.placeCab(x, z, headingRad);
      s.discloseOrigin.x = x;
      s.discloseOrigin.z = z;
      s.discloseActiveRemaining = DISCLOSE_DURATION_SEC * 0.5;
      (stage as unknown as { foamEmitTimer: number }).foamEmitTimer = 0;
      const boxes = c.playableMaskBoxes;
      const clampToPlay = (px: number, pz: number): { x: number; z: number } => {
        if (boxes.length === 0 || boxes.some((b) => px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ)) {
          return { x: px, z: pz };
        }
        const b = boxes[0];
        return {
          x: Math.min(b.maxX - 0.5, Math.max(b.minX + 0.5, px)),
          z: Math.min(b.maxZ - 0.5, Math.max(b.minZ + 0.5, pz)),
        };
      };
      const fx = Math.cos(headingRad);
      const fz = Math.sin(headingRad);
      const rx = -fz;
      const rz = fx;
      const offsets = [
        [2.2, -0.8],
        [2.8, 0.8],
        [4.0, -1.4],
        [4.6, 1.4],
      ];
      for (let i = 0; i < offsets.length; i++) {
        const [fwd, side] = offsets[i];
        const gp = clampToPlay(x + fx * fwd + rx * side, z + fz * fwd + rz * side);
        hook.setGermMoving(i, gp.x, gp.z, 0, 0);
      }
    },
    startFlightForTest(target: string) {
      held.forceScrub = false;
      // A flight follows a win in its own city, so that city's painted sky is up.
      finaleSession.exit();
      const own = QUEST_FLIGHT_HOST_IDS[QUEST_FLIGHT_WORLD_IDS.indexOf(target)] ?? cabSky.painted.id;
      void cabSky.painted.show(own).then(() => startFinaleFlightForTest(finaleSession, target));
    },
    jumpFlightTimeForTest(sec: number | null) {
      jumpFinaleFlightTimeForTest(finaleSession, sec);
    },
    addBudgetObjectsForTest(count: number) {
      if (extraBudgetGroup) {
        extraBudgetGroup.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          const mat = m.material;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
          else if (mat) mat.dispose();
        });
        extraBudgetGroup.removeFromParent();
        extraBudgetGroup = null;
      }
      if (count <= 0) return;
      const g = new THREE.Group();
      g.name = 'test-extra-budget-objects';
      for (let i = 0; i < count; i++) {
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 0.01, 0, -1, 0, 0.01, -1], 3));
        const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.01, depthWrite: false, depthTest: false });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.name = `test-extra-budget-${i}`;
        mesh.frustumCulled = false;
        g.add(mesh);
      }
      extraBudgetGroup = g;
      const hostScene = finaleSession.activeScene ?? scene;
      hostScene.add(g);
    },
    whatIsDrawn() {
      const activeFinale = finaleSession.activeScene;
      const rootScene = activeFinale ?? scene;
      const progIds = new Set<number>();
      rootScene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) {
          const prog = (renderer.properties.get(mat) as { currentProgram?: { id: number } }).currentProgram;
          if (prog) progIds.add(prog.id);
        }
      });
      const items: { name: string; type: string; instances: number; triangles: number }[] = [];
      const walk = (o: THREE.Object3D) => {
        if (!o.visible) return;
        const mesh = o as THREE.Mesh;
        const inst = o as THREE.InstancedMesh;
        const pts = o as THREE.Points;
        const line = o as THREE.Line;
        if (mesh.isMesh || pts.isPoints || line.isLine) {
          const geom = mesh.geometry;
          let primTris = 0;
          if (geom && mesh.isMesh) {
            const idx = geom.getIndex();
            const pos = geom.getAttribute('position');
            const drawRange = geom.drawRange;
            const totalVerts = idx ? idx.count : (pos ? pos.count : 0);
            const usedVerts = Number.isFinite(drawRange.count) ? Math.min(totalVerts, Math.max(0, drawRange.count)) : totalVerts;
            primTris = Math.floor(usedVerts / 3);
          }
          const instances = inst.isInstancedMesh ? inst.count : (pts.isPoints ? (geom?.getAttribute('position')?.count ?? 0) : 1);
          const triangles = inst.isInstancedMesh ? primTris * Math.max(0, inst.count) : primTris;
          if (!inst.isInstancedMesh || inst.count > 0) {
            const chain: string[] = [];
            for (let p: THREE.Object3D | null = o; p && p !== rootScene && chain.length < 3; p = p.parent) {
              if (p.name) chain.push(p.name);
            }
            items.push({
              name: chain.join(' < ') || o.type,
              type: inst.isInstancedMesh ? 'InstancedMesh' : o.type,
              instances,
              triangles,
            });
          }
        }
        for (const child of o.children) walk(child);
      };
      walk(rootScene);
      items.sort((a, b) => b.triangles - a.triangles || b.instances - a.instances);
      return { scene: activeFinale ? ('finale' as const) : ('city' as const), scenePrograms: progIds.size, items };
    },
    measureUiSlotsOnCanvas(slots: readonly UiSlotFitCheckInput[]) {
      const c = document.createElement('canvas');
      c.width = UI_CARD.px;
      c.height = UI_CARD.py;
      const g = c.getContext('2d')!;
      return verifyUiSlotsAtMaxScale(slots, canvasTextMeasure(g), g);
    },
    allocProbe(frames = 300): Promise<AllocProbeResult> {
      const count = Math.max(1, Math.floor(frames));
      return new Promise((resolve) => {
        startAllocProbe();
        let left = count;
        allocProbeTick = () => {
          left--;
          if (left <= 0) {
            allocProbeTick = null;
            resolve(stopAllocProbe(count));
          }
        };
      });
    },
    get handsState() {
      const l = lastRouted.hands.left;
      const r = lastRouted.hands.right;
      return {
        modality: lastRouted.modality,
        handSelect: lastRouted.handSelect,
        rays: lastRouted.rays.length,
        left: { tracked: l.tracked, pinching: l.pinching, grabbing: l.grabbing, palmYield: l.palmYield, gloveAlpha: l.gloveAlpha },
        right: { tracked: r.tracked, pinching: r.pinching, grabbing: r.grabbing, palmYield: r.palmYield, gloveAlpha: r.gloveAlpha },
      };
    },
    get wristState() {
      rig.updateMatrixWorld(true);
      const wn = wristPanel.getWorldNormal({ x: 0, y: 0, z: 0 });
      const buttons: Record<string, { refCentre: Vec3; refNormal: Vec3 }> = {};
      for (const id of WRIST_BUTTON_ORDER) {
        const wc = wristPanel.getButtonWorldCentre(id, { x: 0, y: 0, z: 0 });
        const refC = rig.worldToLocal(new THREE.Vector3(wc.x, wc.y, wc.z));
        const refTip = rig.worldToLocal(new THREE.Vector3(wc.x + wn.x * 0.1, wc.y + wn.y * 0.1, wc.z + wn.z * 0.1));
        const dn = refTip.sub(refC);
        const len = dn.length() || 1;
        buttons[id] = {
          refCentre: v3(refC),
          refNormal: { x: dn.x / len, y: dn.y / len, z: dn.z / len },
        };
      }
      return {
        shown: wristFacingState.shown,
        visible: wristPanel.mesh.visible,
        angleDeg: lastWristAngleDeg,
        redrawCount: wristPanel.redrawCount,
        buttons,
      };
    },
    get handState() {
      const pivotCab = shell.controls.stickGripPivotCab({ x: 0, y: 0, z: 0 });
      // Invert refPointToCab: ref = calib + Ry(+calib.yaw) * cab.
      const c = Math.cos(cab.calib.yaw);
      const s = Math.sin(cab.calib.yaw);
      const stickPivotRef = {
        x: cab.calib.x + c * pivotCab.x + s * pivotCab.z,
        y: cab.calib.y + pivotCab.y,
        z: cab.calib.z - s * pivotCab.x + c * pivotCab.z,
      };
      return {
        stickHeld: lastRouted.grab.stickHeld,
        leverHeld: lastRouted.grab.leverHeld,
        twistAxis: lastRouted.grab.twistAxis,
        stickPivotRef,
        leftPalmRef: { ...lastRouted.hands.left.palm.position },
        rightIndexTipRef: { ...lastRouted.hands.right.indexTip.position },
        driveAxes: [lastRouted.drive?.axes[2] ?? 0, lastRouted.drive?.axes[3] ?? 0] as [number, number],
        toolTrigger: Boolean(lastRouted.tool?.buttons[XR_BUTTON.trigger]?.pressed),
        toolPrimary: Boolean(lastRouted.tool?.buttons[XR_BUTTON.primary]?.pressed),
        toolTurnAxis: lastRouted.tool?.axes[2] ?? 0,
        gapOffered: lastGapOffered,
      };
    },
    get homeState() {
      const pins: Record<string, Vec3> = {};
      const pinList: Array<{ worldId: string; hostId: string; title: string; cityName: string; kind: 'earth' | 'station' | 'rescue'; accentHex: string; latDeg: number; lonDeg: number; pos: Vec3 }> = [];
      for (const id of [...QUEST_CAMPAIGN_WORLD_IDS, 'pulp_rescue']) {
        const pt = homeWorld.pinWorldCentre(id);
        if (pt) {
          pins[id] = pt;
          pinList.push({ worldId: id, hostId: id, title: id, cityName: id, kind: id === 'world_5' ? 'station' : id === 'pulp_rescue' ? 'rescue' : 'earth', accentHex: '#fff', latDeg: 0, lonDeg: 0, pos: pt });
        }
      }
      const buttons: Record<string, Vec3 | null> = {
        travel: homeWorld.cardButtonWorldCentre('travel'),
        settings: homeWorld.cardButtonWorldCentre('settings'),
        results: homeWorld.cardButtonWorldCentre('results'),
        continue: homeWorld.cardButtonWorldCentre('continue'),
        replay: homeWorld.cardButtonWorldCentre('replay'),
        acidRush: homeWorld.cardButtonWorldCentre('acidRush'),
        acidRushStart: homeWorld.cardButtonWorldCentre('acidRushStart'),
        acidRushBack: homeWorld.cardButtonWorldCentre('acidRushBack'),
        prev: homeWorld.cardButtonWorldCentre('prev'),
        next: homeWorld.cardButtonWorldCentre('next'),
      };
      return {
        active: homeWorld.isActive,
        awaitsSky: homeWorld.awaitsSky,
        selectedWorldId: homeWorld.selectedWorldId,
        pinCount: homeWorld.pinCount,
        globeDistanceM: homeWorld.globeDistanceM,
        hasRoomProps: homeWorld.hasRoomProps,
        hasMarkerModels: homeWorld.hasMarkerModels,
        balloon: homeWorld.balloonState,
        minPinSpacingM: pinList.length >= 2 ? minPinDistanceM(pinList) : HOME_MIN_PIN_SPACING_M,
        reach: comfortPrefs.reach,
        sparkleLitCount: sparkleLit(questMolarFinishes(saves.getSave())).filter((c) => c.lit).length,
        pins,
        buttons,
        tableHandBar: {
          visible: tableHandBar.mesh.visible,
          pause: (() => {
            const p = tableHandBar.buttonWorldCentre('pause');
            if (!p) return null;
            rig.updateMatrixWorld(true);
            return v3(rig.worldToLocal(new THREE.Vector3(p.x, p.y, p.z)));
          })(),
          cab: (() => {
            const p = tableHandBar.buttonWorldCentre('cab');
            if (!p) return null;
            rig.updateMatrixWorld(true);
            return v3(rig.worldToLocal(new THREE.Vector3(p.x, p.y, p.z)));
          })(),
          floss: (() => {
            const p = tableHandBar.buttonWorldCentre('floss');
            if (!p) return null;
            rig.updateMatrixWorld(true);
            return v3(rig.worldToLocal(new THREE.Vector3(p.x, p.y, p.z)));
          })(),
          rinse: (() => {
            const p = tableHandBar.buttonWorldCentre('rinse');
            if (!p) return null;
            rig.updateMatrixWorld(true);
            return v3(rig.worldToLocal(new THREE.Vector3(p.x, p.y, p.z)));
          })(),
          dye: (() => {
            const p = tableHandBar.buttonWorldCentre('dye');
            if (!p) return null;
            rig.updateMatrixWorld(true);
            return v3(rig.worldToLocal(new THREE.Vector3(p.x, p.y, p.z)));
          })(),
        },
      };
    },
    get prologueState() {
      return {
        active: prologueWorld.isActive,
        beat: prologueWorld.beatIndex,
        selectedSample: prologueWorld.selectedSample,
        crystalHeldBy: prologueWorld.crystalHeldBy,
        hasSampleProps: prologueWorld.hasSampleProps,
        openingSec: prologueWorld.openingSec,
        cardReadable: prologueWorld.cardReadable,
        hasSeenIntro: saves.getSave().hasSeenCosmicIntro,
        crystal: prologueWorld.crystalWorldCentre(),
        buttons: {
          next: prologueWorld.buttonWorldCentre('next'),
          skip: prologueWorld.buttonWorldCentre('skip'),
        },
        samples: [0, 1, 2, 3, 4].map((i) => prologueWorld.sampleWorldCentre(i)),
      };
    },
    openHomeForTest() {
      return openHome(false);
    },
    openPrologueForTest() {
      return openPrologue();
    },
    closePlacesForTest() {
      if (finaleSession.isActive) finaleSession.exit();
      if (homeWorld.isActive) homeWorld.exit();
      if (prologueWorld.isActive) prologueWorld.exit();
      syncPause();
      panelClock = PANEL_REFRESH_SEC;
    },
  });
  Object.defineProperty(window, '__MOUTHLIFE_QUEST__', { value: hook, configurable: false, writable: false });
}

async function boot(): Promise<void> {
  // Opt-in headset emulation for development only (`?iwer=1`); never part of a build.
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('iwer')) {
    const { installEmulatedQuest } = await import('./iwerDev');
    installEmulatedQuest();
  }
  state.support = await detectSupport(navigator.xr);
  refreshButtons();
  setStatus(idleStatus(state.support, Boolean(navigator.xr)));
  if (TEST_HOOKS && startupTuneError !== null) {
    setStatus(startupTuneError);
  }
}

let lastOfflineState: OfflineState | null = null;
const offlineLine = import.meta.env.PROD ? document.getElementById('quest-offline') : null;
function syncOfflineNotice(): void {
  if (offlineLine && lastOfflineState !== null) {
    offlineLine.textContent = vrT(OFFLINE_TEXT[lastOfflineState]);
  }
}

function refreshAllPageText(): void {
  applyPageText(document, vrT);
  syncCityPickerOptions();
  syncAudioControls();
  syncComfortControls();
  syncLookControl();
  syncEraseControl();
  refreshButtons();
  refreshSaveNotice();
  refreshStatusLine();
  syncVictoryBar();
  syncOfflineNotice();
}

onVrLanguageChange(() => {
  panelClock = PANEL_REFRESH_SEC;
  dash.invalidate();
  captionStrip.invalidate();
  refreshAllPageText();
});

// Every control's text, as on a language change: the page text alone would put the saved comfort
// toggles and the city look back to their first wording, and a language pack that fails to load
// never comes round to correct them.
refreshAllPageText();
setStatus('Looking for a headset…');
void setVrLanguage(comfortPrefs.language);
boot().catch(report);

// The published page keeps a copy of itself, so it opens again with no connection.
if (import.meta.env.PROD) {
  const installOfflineCopy = () => {
    void keepForOffline('serviceWorker' in navigator ? navigator.serviceWorker : undefined, (offline) => {
      lastOfflineState = offline;
      syncOfflineNotice();
    });
  };
  // The renderer starts before this module loads, so the load event may have passed.
  if (document.readyState === 'complete') installOfflineCopy();
  else window.addEventListener('load', installOfflineCopy, { once: true });
}
