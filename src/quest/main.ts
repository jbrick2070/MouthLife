// MouthLife for Meta Quest. Q0: a WebGL2 renderer with WebXR enabled, a desktop preview when no
// headset session runs, and Enter VR / Passthrough buttons shown only where the browser supports
// them. Q1: a city on the table at identity, the rig that scales the player to fit it, the made world
// hanging from that rig, and a city picker in the preview. Q2: driving HYDRA-1 (the fixed-step loop,
// controllers in a session and the keyboard in the preview), the world panel, the Quest save and what
// a finished run does to it. Q3a: HYDRA-1's cab (docs/quest-cockpit.md): the seat on the street, the
// cab-relative drive and snap turns, the dash, the blink across zips, the floss reticle, and Y to the
// table and back on the same live run. Nothing here talks to a network.

import * as THREE from 'three';
import { CELL_SIZE, FLOSS_ZIP_ASSIST_ENTRY_DIST, PROBE_KNOCKBACK_SEC, PROBE_MOVE_SPEED } from '../config/gameConfig';
import { EventBus } from '../engine/EventBus';
import { HYDRA_COLORS } from '../engine/render/EntityBatchRenderer';
import { findNearestZipMouth, sampleTerrainHeight } from '../engine/physics/CollisionSystem';
import { uiTranslator } from '../i18n/uiTranslator';
import { cityChoice, cityChoices } from './cities';
import { CellFlag, type AABB2D, type AppMode } from '../engine/types';
import type { WorldSession } from '../engine/sim/WorldSession';
import { CabMotion, type CabArrival } from './cockpit/cabMotion';
import { CabShell, DASH_SHELF, type GlassMode } from './cockpit/CabShell';
import { BEACON_SLOTS, HALO_KERB_MAX_DEG, KERB_HALO_SLOTS, LAMPS, starOutline, type BeaconHalo } from './cockpit/cabLamps';
import { bezelRims, binnacleStruts, GAUGE_CARD, GOAL_CARD, partTriangles, STRUT_RADIUS, SWEEP_FAN_REACH } from './cockpit/cabParts';
import { flatMatcapPixels, LAMBERT_GLOW, matcapTexture, patchMatcap, type MatcapKind } from './cockpit/cabMaterials';
import { ease, leanFade, vignetteTarget, VIGNETTE_TIME_CONSTANT_SEC } from './cockpit/comfort';
import { AIM_REACH_M, aimWalls, flossStepCommand, reticleFor, type AimRay, type Reticle } from './cockpit/reticle';
import { TightSpaceDetector } from './cockpit/tightSpace';
import { startView, ViewSwitch } from './cockpit/viewSwitch';
import { aimOnBoard, headInCartridge, headRightInCartridge, rayInCartridge, worldRightOf } from './input/aim';
import { KeyboardControls } from './input/keyboard';
import { CAB_SPEED_MPS, type SpeedTier } from './input/mapping';
import type { HeldControl, PadLike, View } from './input/QuestInput';
import { buildMadeWorld, TABLE } from './madeWorld';
import { DashPanel } from './panel/DashPanel';
import { glyphMetrics, type GlyphMetrics } from './panel/dashGlyphs';
import { gaugeModel, panelModel, type GaugeModel } from './panel/panelModel';
import { PlayClock } from './playClock';
import { PANEL, panelPlacement, WorldPanel, type PanelBox } from './panel/WorldPanel';
import {
  applyCabPose,
  applyRigPose,
  CAB_METRES_PER_UNIT,
  cabEyeY,
  cabRigPose,
  cartridgeToRoom,
  DEFAULT_TABLE_CALIB,
  fitTable,
  headingVector,
  previewFraming,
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
import { createGoalTargetScratch, DirtyPatchCache, nextGoal, type GoalTarget } from './guide';
import { ScrubFeel } from './scrubFeel';
import { scrubFleckBurst } from './stage/bursts';
import { exitedStatus, RecenterFade, reentryView, SessionLife, sessionLifeSnapshot, type SessionLifeSnapshot, type SessionVisibility } from './sessionLife';
import { QuestRun, type QuestMissionReport, type RunEvent } from './run';
import { eraseQuestSave, QuestEraseSteps } from './eraseSave';
import { loadQuestSave, pageStorage } from './save';
import { askGrownUp } from '../ui/parentGate';
import { QuestStage, type MountedCity } from './stage/QuestStage';
import { readTuftPoseWorld, type NEAR_FADE_BASIC, type NEAR_FADE_LIT } from './stage/closeUp';
import { buildCabSky, skyArtItems } from './stage/cabSky';
import { skyColourAt } from './stage/skyLook';
import { BEACON, BEAM_CORNERS, BEAMS, beaconStrength } from './stage/skyLife';
import { MOUND_CAP } from './stage/mounds';
import { decodePropPicture, loadPropAssets, propAssetsNow } from './stage/propAssets';
import { GATE_STAR, landmarkCorners } from './stage/propPlacement';
import { registerTestRoute } from './stage/propRoutes';
import { setStreetLookForTest, type TestLightPool } from './stage/streetShader';
import { batchTriangles, drawnCrumbs, omitBatchObject, omittedBatchId, propMatrix, STAR_CAP, WHITE_MAP } from './stage/streetProps';
import { drawnMotes, MOTE_CAP, setBubblesHiddenForTest } from './stage/ambientMotes';
import { instancedStandIn, prewarm, type PrewarmResult } from './stage/prewarm';
import { FUTURE_CITY, FUTURE_CITY_ROUTE } from './testCity';
import { beginXrSession, DEFAULT_GRAPHICS, nextDetail, nextFramebufferScale, type QuestGraphics } from './xrGraphics';
import {
  buttonModel,
  describeError,
  detectSupport,
  GRAPHICS_PAUSED,
  hasUsableController,
  idleStatus,
  isUsableController,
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
  /** Test only: leaves the floss filament out of the picture (to see exactly which pixels it covers). */
  hideFloss(on: boolean): void;
  /** Test only: leaves the vignette and fade overlay out of the picture (its state still updates), to see exactly what it darkens. */
  hideOverlay(on: boolean): void;
  /** The last 240 frames that ran the clock: the XR frame count then, the sim steps taken, paused or not. */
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
  /** Test only: the comfort options (glass, base speed, snap angle, metres per unit) and the graphics settings. */
  setComfort(c: { glass?: GlassMode; base?: 'cruise' | 'gentle'; snapDeg?: number; metresPerUnit?: number } & Partial<QuestGraphics>): void;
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
  /** Live burst and spark particles (not ambient motes): their slot, position (cartridge units) and size. */
  liveSparks(): { slot: number; x: number; y: number; z: number; size: number }[];
  /**
   * G1 fix: the bristles' sweep fan (the translucent field round the tufts) as world points across its
   * surface, at its widest while scrubbing (SWEEP_FAN_REACH): the base brush's, or with `widest` the
   * Bass upgrade's arc and overdrive as well, for clearance checks.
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
export type QuestTestLayer = 'mounds' | 'rings' | 'domes' | 'cabSkyline' | 'sparks' | 'tufts' | 'dash' | 'cabLivery' | 'cabBezel' | 'cabLamps' | 'cabHalos' | 'cabControls' | 'gumSurface' | 'ridgeSurface' | 'cabSkyDome' | 'cabSkyStars' | 'cabSkyArt' | 'skyHaze' | 'districtGlow' | 'skyBeacons' | 'skyBeams' | 'skyRibbon' | 'g3Batch' | 'g3Hover' | 'g3Bulbs' | 'g3Crumbs' | 'g3Shadows' | 'g3Stars' | 'g3KerbHalos' | 'g3Motes' | 'g3Bubbles' | 'wakeRings' | 'g4Columns' | 'g4Needle' | QuestFadeBatch;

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

const state = {
  frames: 0,
  xrFrames: 0,
  xrViews: 0,
  mode: null as QuestMode | null,
  starting: false,
  support: { vr: false, ar: false } as XRSupport,
  lastError: null as string | null,
  contextLost: false,
  /** The status line to put back when the graphics return. */
  statusBeforeLoss: '',
};

const canvas = document.getElementById('quest-canvas') as HTMLCanvasElement;
const vrButton = document.getElementById('quest-enter-vr') as HTMLButtonElement;
const arButton = document.getElementById('quest-enter-ar') as HTMLButtonElement;
const statusLine = document.getElementById('quest-status') as HTMLElement;

function setStatus(text: string): void {
  // While the graphics are away the paused line stays; the newest message shows on their return.
  if (state.contextLost) {
    state.statusBeforeLoss = text;
    return;
  }
  statusLine.textContent = text;
}

/** Records a problem for the hook and the status line without throwing. */
function report(err: unknown): void {
  state.lastError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  setStatus(life.isExited ? exitedStatus(state.support, err) : describeError(err));
}

/** three.js r174 is WebGL2 only: its constructor throws where WebGL2 is missing. */
function createRenderer(): THREE.WebGLRenderer {
  try {
    // alpha: true so passthrough can clear to transparent; the preview clears opaque.
    return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    setStatus('This browser cannot show 3D graphics.');
    throw err;
  }
}

const renderer = createRenderer();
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
const saves = loadQuestSave(saveBus, pageStorage(), Date.now(), (stored) => {
  saveWriteFailed = !stored;
});
const saveStatus = document.getElementById('quest-save-status');
function saveNotice(): string | null {
  if (saves.isPersistenceSuspended()) return 'Update MouthLife to save progress.';
  return saveWriteFailed ? 'Progress will not be saved.' : null;
}
function refreshSaveNotice(): void {
  if (!saveStatus) return;
  const notice = saveNotice();
  saveStatus.textContent = notice ?? '';
  saveStatus.hidden = notice === null;
}
saveBus.on('save:updated', refreshSaveNotice);
refreshSaveNotice();
const run = new QuestRun(saves, saveBus, undefined, TEST_HOOKS);
// G4.1: One SoundEngine for the Quest page, synth-only, Quest-prefixed storage, gated by SessionLife.
const soundEngine = createQuestSoundEngine();
const cabAudio = new CabAudioController(soundEngine);
/** G4.2: scrub-bite envelope and throttled fleck emitter (isolated from mound bursts & glints). */
const scrubFeel = new ScrubFeel();
/** G4.3: coarse cached dirty-patch finder & latest goal target for the binnacle needle. */
const dirtyCache = new DirtyPatchCache();
let dirtyCacheDistrictCursor = 0;
let lastGoal: GoalTarget | null = null;
let lastGoalBinId: number | null = null;
/** Pre-allocated hot-loop scratch objects (zero per-frame/per-step heap allocations in drawFrame). */
const goalTargetScratch = createGoalTargetScratch();
const headRightScratch = { x: 1, y: 0, z: 0 };
const audioStepScratch: CabAudioStepInput = {
  dt: 0,
  session: null as unknown as WorldSession,
  mode: 'ARCADE' as AppMode,
  brushEligible: false,
  listenerPos: { x: 0, z: 0 },
  headRight: headRightScratch,
};
/** Brief in-VR confirmation banner on the dash when muting/unmuting from the controller. */
let muteNoticeText: string | null = null;
let muteNoticeUntilMs = 0;
const soundMuteBtn = document.getElementById('quest-sound-mute') as HTMLButtonElement | null;
const musicVolInput = document.getElementById('quest-music-vol') as HTMLInputElement | null;
const sfxVolInput = document.getElementById('quest-sfx-vol') as HTMLInputElement | null;
function syncAudioControls(): void {
  const prefs = soundEngine.getPrefs();
  if (soundMuteBtn) {
    soundMuteBtn.textContent = prefs.muted ? 'Sound: Off' : 'Sound: On';
    soundMuteBtn.setAttribute('aria-pressed', String(prefs.muted));
  }
  if (musicVolInput) musicVolInput.value = String(Math.round(prefs.musicVolume * 100));
  if (sfxVolInput) sfxVolInput.value = String(Math.round(prefs.sfxVolume * 100));
}
soundEngine.onPrefsChanged = () => syncAudioControls();
syncAudioControls();
soundMuteBtn?.addEventListener('click', () => soundEngine.setMuted(!soundEngine.isMuted()));
musicVolInput?.addEventListener('input', () => soundEngine.setMusicVolume(Number(musicVolInput.value) / 100));
sfxVolInput?.addEventListener('input', () => soundEngine.setSfxVolume(Number(sfxVolInput.value) / 100));
// Page hide: write only what the store lacks (SaveSystem.flushIfChanged).
window.addEventListener('pagehide', () => {
  saves.flushIfChanged();
  refreshSaveNotice();
});
// Erase Save (docs/quest-plan.md O6): the grown-up question, then a second tap. The mounted city is
// mounted again on the fresh save, so the old run can never record into it.
const eraseBtn = document.getElementById('quest-erase') as HTMLButtonElement | null;
const eraseSteps = new QuestEraseSteps({
  askGrownUp: (onPass) => askGrownUp(onPass),
  erase: () => {
    if (state.starting || state.mode) return;
    if (!eraseQuestSave(saves)) {
      refreshSaveNotice();
      setStatus('The save could not be erased. Try again when storage is available.');
      return;
    }
    const current = CITIES.find((c) => c.id === stage.city?.cartridge.id) ?? CITIES[0];
    mountChoice(current);
    setStatus('Save erased.');
  },
  onLabelChanged: () => {
    if (eraseBtn) eraseBtn.textContent = eraseSteps.label();
  },
});
eraseBtn?.addEventListener('click', () => {
  if (state.starting || state.mode) return;
  eraseSteps.tap();
});

/** The run's fixed-step clock and its input, paused and resumed together. */
const clock = new PlayClock();
const input = clock.input;
/** Q3c.1: dedicated session-life pause state (visibility, startup, exit, awaiting pose) and recenter fade. */
const life = new SessionLife();
const recenterFade = new RecenterFade();
let recenterCount = 0;
let activeSession: XRSession | null = null;
let attachedRefSpace: XRReferenceSpace | null = null;

function syncPause(): void {
  const paused = life.isPaused || state.contextLost;
  clock.setPaused(paused);
  if (paused) scrubFeel.reset();
  cabAudio.setLive(life.isPresenting && !paused);
}

/** Reads whether the session has a usable controller and pauses or resumes the run for it. */
function syncControllerPresence(session: XRSession): void {
  if (life.onControllerPresence(hasUsableController(session.inputSources))) {
    syncPause();
    panelClock = PANEL_REFRESH_SEC;
  }
}

function onReferenceSpaceReset(): void {
  if (TEST_HOOKS) recenterCount++;
  recenterFade.trigger();
  input.releaseAll();
  life.onPresentingFrame(false);
  syncPause();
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
// The graphics settings' keyboard preview (no menu yet): G cycles the cab's shader detail (now), V the
// framebuffer scale (from the next session).
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = e.target as HTMLElement | null;
  if (el && typeof el.tagName === 'string' && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName)) return;
  if (e.code === 'KeyG') cab.graphics.detail = nextDetail(cab.graphics.detail);
  else if (e.code === 'KeyV') cab.graphics.framebufferScale = nextFramebufferScale(cab.graphics.framebufferScale);
  else if (e.code === 'KeyN') soundEngine.setMuted(!soundEngine.isMuted());
});
const t = (english: string) => uiTranslator.t(english);
/** Reduce Motion: a city starts at the table instead of in the cab. */
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
/** Test hooks: sim stepping and the render clock can be held (dev and test builds only). */
const held = { sim: false, visuals: false, on: null as string | null, hideFloss: false, hideOverlay: false, throwFrame: false, visualAt: null as number | null, failNextSession: null as string | null, nullViewer: false, forceScrub: false, forceBite: null as number | null };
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
const cabSky = buildCabSky();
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
cabFrame.add(shell.group);
const dash = new DashPanel(renderer.capabilities.getMaxAnisotropy());
cabFrame.add(dash.group);
scene.add(shell.reticle);
scene.add(shell.overlay);
/** Scratch: the seat's eye in cartridge units (the reticle's marker turns to face it). */
const seatEye = new THREE.Vector3();
// The preview's cab camera sits on the seat eye; dragging looks round.
const cabCamera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, FAR_CAB_M);
cabFrame.add(cabCamera);
const viewSwitch = new ViewSwitch('table');
const cab = {
  metresPerUnit: CAB_METRES_PER_UNIT,
  calib: { ...PREVIEW_CALIB } as CabCalibration,
  /** A session's first cab frame takes the head's pose as the seat (Q3c adds a recenter). */
  needsCalib: false,
  heading: 0,
  eyeY: null as number | null,
  motion: new CabMotion(CAB_METRES_PER_UNIT),
  snapDeg: 30,
  vignette: 0,
  lean: 0,
  pose: null as CabRigPose | null,
  look: { yaw: 0, pitch: -0.22 },
  reticle: null as Reticle | null,
  ray: null as AimRay | null,
  walls: [] as AABB2D[],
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
  graphics: { ...DEFAULT_GRAPHICS } as QuestGraphics,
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
const collar = new THREE.Vector3();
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

/**
 * Puts a view in place: what is drawn (the cab and dash, or the table and its panel), the sky's size
 * and the far plane, and the input's mode. After a map switch every held control must come back to
 * rest before it acts. Entering the cab seats it on HYDRA-1 (mid-zip, the view waits closed until the
 * zip lands) with the saved heading; in a headset the next frame takes the head as the seat.
 */
function applyView(view: View, fromSwitch: boolean): void {
  const inCab = view === 'cab';
  input.setView(view);
  if (fromSwitch) input.holdUntilNeutral();
  stage.setCabView(inCab, cabCulls());
  world.table.visible = !inCab;
  panel.mesh.visible = !inCab && panel.model !== null;
  cabFrame.visible = inCab;
  world.sky.scale.setScalar(inCab ? SKY_SCALE_CAB : 1);
  world.tableSky.visible = !inCab;
  cabSky.group.visible = inCab;
  xrCamera.far = inCab ? FAR_CAB_M : FAR_TABLE_M;
  xrCamera.updateProjectionMatrix();
  shell.showReticle(null, seatEye);
  cab.reticle = null;
  cab.ray = null;
  panelClock = PANEL_REFRESH_SEC;
  if (inCab) {
    cab.eyeY = null;
    cab.lastSeat = null;
    cab.needsCalib = renderer.xr.isPresenting;
    if (!renderer.xr.isPresenting) cab.calib = { ...PREVIEW_CALIB };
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

// The browser can take the GPU away (memory pressure, a driver reset). three.js stops drawing and
// rebuilds on restore; the page says what is happening and the loop carries on afterwards.
canvas.addEventListener('webglcontextlost', () => {
  if (state.contextLost) return;
  state.statusBeforeLoss = statusLine.textContent ?? '';
  statusLine.textContent = GRAPHICS_PAUSED;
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
    button.textContent = s.label;
  }
}

/** Passthrough shows the room: no sky, transparent clear. The made world returns afterwards. */
function applyLook(mode: QuestMode | null): void {
  const passthrough = mode === 'immersive-ar';
  world.sky.visible = !passthrough;
  renderer.setClearColor(PREVIEW_CLEAR, passthrough ? 0 : 1);
}

async function startSession(mode: QuestMode): Promise<void> {
  const xr = navigator.xr;
  if (!xr || state.starting || state.mode) return;
  state.starting = true;
  state.lastError = null;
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
    started.addEventListener('end', () => onSessionEnd(started), { once: true });
    // The headset's system menu or taking it off: the run pauses, and picks up with no time jump.
    started.addEventListener('visibilitychange', () => {
      if (activeSession !== started) return;
      life.onVisibilityChange(started.visibilityState as SessionVisibility);
      syncPause();
      panelClock = PANEL_REFRESH_SEC;
    });
    // Controllers put down (the headset switches to hands) or picked up again: the run pauses at once
    // with held controls let go, the panel asks for the controllers after a moment, and a controller's
    // return resumes once every held control is back at rest.
    started.addEventListener('inputsourceschange', () => {
      if (activeSession !== started) return;
      syncControllerPresence(started);
    });
    state.mode = mode;
    // The XR frame's clock replaces window rAF's: count from zero, holding nothing.
    clock.restart();
    const space = referenceSpaceFor(started.enabledFeatures);
    renderer.xr.setReferenceSpaceType(space.type);
    rigHeight = space.rigHeight;
    // Q3c.1 re-entry view policy: passthrough and Reduce Motion select the table; normal VR keeps the
    // player's current view (cab stays cab with preserved heading and live WorldSession; table stays table).
    const targetView = reentryView(viewSwitch.view, reducedMotionQuery.matches, mode);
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
    applyLook(mode);
    // The framebuffer scale and foveation go to three.js before the session: it builds the layer with them.
    await beginXrSession(renderer.xr, started, cab.graphics);
    // The session may have ended while three.js was setting up (headset taken off, system menu).
    if (renderer.xr.getSession() === started && activeSession === started && state.mode === mode) {
      attachReferenceSpace(renderer.xr.getReferenceSpace());
      life.onSessionReady();
      syncControllerPresence(started);
      syncPause();
      // The session's own target and cameras now exist: warm the city against them.
      startPrewarm();
      setStatus(mode === 'immersive-vr' ? 'In VR.' : 'In passthrough.');
    }
  } catch (err) {
    if (session) {
      // Never leave a session open that the page cannot draw into. If it has already ended, its
      // 'end' event has run onSessionEnd and end() rejects harmlessly.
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
  const hadError = state.lastError !== null;
  activeSession = null;
  detachReferenceSpace();
  recenterFade.reset();
  if (viewSwitch.switching) viewSwitch.set(viewSwitch.view);
  state.mode = null;
  // Q3c.1: ending a session parks the live run in its own exited pause state (same WorldSession, rescue
  // clock, zip and cab heading kept) while the desktop preview keeps rendering.
  life.onSessionEnd();
  syncPause();
  clock.restart();
  rigHeight = 0;
  // Back in the preview, the cab's and table's calibration return to preview defaults (cab.heading kept).
  cab.calib = { ...PREVIEW_CALIB };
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
if (TEST_HOOKS) {
  CITIES.push(cityChoice(FUTURE_CITY.id, FUTURE_CITY));
  registerTestRoute(FUTURE_CITY.id, FUTURE_CITY_ROUTE);
}
for (const c of CITIES) cityPicker.add(new Option(c.label, c.id));

/**
 * Mounts a city (disposing the last one), sizes the table and fits the rig to it, frames the preview
 * on it and compiles its shaders now, so its first frame (in the headset too) does not hitch. A city
 * that fails to build leaves the last one, its fit and the picker as they were; a failed prewarm
 * after a good mount keeps the new city, its fit and the picker.
 */
function showCity(id: string): void {
  const choice = CITIES.find((c) => c.id === id) ?? CITIES[0];
  mountChoice(choice);
}

function mountChoice(choice: (typeof CITIES)[number]): void {
  let city: MountedCity;
  try {
    city = stage.mount(choice.cartridge, saves.getSave());
  } catch (err) {
    report(err);
    cityPicker.value = stage.city?.cartridge.id ?? '';
    return;
  }
  // The new city is mounted: fit the table and rig to it at once, so nothing after can leave them stale.
  fit = fitTable(city.boardBox, TABLE.height);
  world.sizeTable(fit.table.width, fit.table.depth);
  applyRig();
  // Its run writes to the Quest save from now on (one subscription per run), and starts from rest.
  const session = city.session;
  run.attach(city.bus, city.cartridge, () => session.getElapsedSec());
  cabAudio.attach(city.bus, session, city.mode, city.cartridge.id);
  scrubFeel.reset();
  dirtyCache.mount(session.grid, city.cartridge.districts, true);
  dirtyCacheDistrictCursor = 0;
  lastGoal = null;
  lastGoalBinId = null;
  shell.lamps.setSynergy(session.scoring.getSynergyMultiplier());
  life.onNewRun();
  syncPause();
  clock.restart();
  recenterFade.reset();
  tablePose.calib = { ...DEFAULT_TABLE_CALIB };
  tablePose.needsCalib = false;
  // The cab: parked on HYDRA-1's start, facing its heading (in normal motion; the table under Reduce
  // Motion or in passthrough).
  cab.walls = aimWalls(city.cartridge);
  cab.tightSpace = TightSpaceDetector.forCartridge(city.cartridge);
  input.resetTightSpace(cab.tightSpace.reset(session.probePos));
  shell.setCity(city.cartridge.palette.skyHorizonHex);
  cabSky.setCity(city.cartridge.palette.skyHorizonHex);
  cab.heading = session.probeFacingRad;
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
  // G1.4: a district sealed flashes the antenna star gold.
  city.bus.on('district:sealed', () => shell.lamps.flash(renderNowSec));
  city.bus.on('mutans:bumped', (e) => {
    cab.bump = { x: e.pos.x, z: e.pos.z };
    // The knock moves HYDRA-1 on the steps that follow, for PROBE_KNOCKBACK_SEC of sim time.
    cab.knockUntilSec = session.getElapsedSec() + PROBE_KNOCKBACK_SEC;
  });
  const view = startView(reducedMotionQuery.matches, state.mode === 'immersive-ar');
  viewSwitch.set(view);
  applyView(view, false);
  panel.place(panelPlacement(fit.table, city.skylineBox ? cartridgeToRoom(fit, city.skylineBox.max).y : null));
  panelClock = PANEL_REFRESH_SEC;
  const framing = previewFraming(fit, city.boardBox, city.skylineBox, previewCamera.fov, previewCamera.aspect);
  previewTarget.set(framing.target.x, framing.target.y, framing.target.z);
  orbit.distance = framing.distance;
  placePreviewCamera();
  cityPicker.value = choice.id;
  startPrewarm();
}

/** The prewarm under way or last finished: its number, what it came to, and whether it was for a session. */
const prewarmRun = { gen: 0, state: 'idle' as 'idle' | 'running' | PrewarmResult | 'failed', presenting: false };

/**
 * G1.1: compiles every program the mounted city will need and uploads its textures, against the camera
 * that draws it now (the XR camera in a session), so no first view or first effect compiles or uploads
 * mid-frame. Run on mount, when a session starts and after a lost context comes back. A newer run, a
 * city change or a lost context makes an older one stale; a failed prewarm is reported, and the mounted
 * city, its fit and the picker stay as they are.
 */
function startPrewarm(): void {
  const city = stage.city;
  if (!city || state.contextLost) return;
  const gen = ++prewarmRun.gen;
  const presenting = renderer.xr.isPresenting;
  prewarmRun.state = 'running';
  prewarmRun.presenting = presenting;
  // G3.2: the street props are part of what is compiled, so the prop files are decoded first (once for
  // the page); a city mounted before they were gets its props now. A newer prewarm or another city
  // makes this wait stale: that one waits on the same files.
  if (!city.props) {
    const assets = propAssetsNow();
    const picture = assets ? stage.landmarkPicture(assets) : null;
    if (assets && picture) {
      // The landmark's picture is decoded for this city first (and closed with it), so the prewarm uploads it.
      decodePropPicture(assets[picture], picture).then((bitmap) => {
        if (gen !== prewarmRun.gen || stage.city !== city || state.contextLost) {
          bitmap?.close();
          return;
        }
        stage.attachProps(assets, bitmap);
        startPrewarm();
      });
      return;
    }
    if (assets) stage.attachProps(assets);
    else {
      loadPropAssets().then(
        (loaded) => {
          if (gen !== prewarmRun.gen || stage.city !== city || state.contextLost || !loaded) return;
          // Now decoded: this prewarm builds the props (after the landmark's picture, if it has one).
          startPrewarm();
        },
        (err) => {
          if (gen === prewarmRun.gen) prewarmRun.state = 'failed';
          report(err);
        },
      );
      return;
    }
  }
  // The panels' canvases are painted now, hidden, so their first upload is of what they will show.
  const model = panelModel(city.session, city.mode, t);
  dash.paint(model, gaugeModel(city.session, city.mode));
  panel.paint(model);
  const current = () => gen === prewarmRun.gen && stage.city === city && !state.contextLost;
  prewarm({
    renderer,
    scene,
    camera: presenting ? renderer.xr.getCamera() : previewCam(),
    // The view not in use draws the particles with another look: compiled from stand-ins.
    warmups: () => ({ objects: stage.closeUp.otherLooks.map((l) => instancedStandIn(l.geometry, l.material, l.instanceColor)), dispose: () => undefined }),
    textures: () => [...dash.canvasTextures, panel.canvasTexture, WHITE_MAP],
    current,
  }).then(
    (result) => {
      if (gen === prewarmRun.gen) prewarmRun.state = result;
    },
    (err) => {
      if (gen === prewarmRun.gen) prewarmRun.state = 'failed';
      report(err);
    },
  );
}
cityPicker.addEventListener('change', () => showCity(cityPicker.value));
showCity(CITIES[0].id);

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
      h.radius = BEACON.radius * scale;
      h.color.copy(beaconRed).multiplyScalar(beaconStrength(b.phase, renderNowSec, reducedMotionQuery.matches));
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
  left: PadLike | null;
  right: PadLike | null;
  head: Vec3 | null;
  /** Viewer's right axis in cartridge units (for head-relative spatial germ cues). */
  headRight: Vec3 | null;
  aim: { x: number; z: number } | null;
  /** The right controller's ray in cartridge units (the cab's aim), or null. */
  ray: AimRay | null;
  /** The head in the reference space (metres) and its yaw: the cab's seat calibration and lean. */
  viewer: CabCalibration | null;
}

interface ViewerSample {
  pose: XRViewerPose;
  calib: CabCalibration;
}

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
  return { pose, calib: { x: p.x, y: p.y, z: p.z, yaw: yawOf({ x: -m[8], y: -m[9], z: -m[10] }) } };
}

/** Syncs the cab rig matrix immediately upon calibration so controller rays on this frame use the new rig. */
function syncCabRigForCalib(city: MountedCity): void {
  const s = city.session;
  const seat = cab.motion.currentSeat ?? s.probePos;
  const terrainY = sampleTerrainHeight(city.cartridge, seat.x, seat.z);
  cab.eyeY = cabEyeY(null, s.probeY, terrainY, 0, cab.metresPerUnit);
  cab.pose = cabRigPose({ x: seat.x, y: cab.eyeY, z: seat.z }, cab.heading, cab.calib, cab.metresPerUnit);
  applyCabPose(rig, room, cab.pose);
  cabFrame.position.set(cab.calib.x, cab.calib.y, cab.calib.z);
  cabFrame.rotation.set(0, cab.calib.yaw, 0);
  rig.updateMatrixWorld(true);
}

/** The handed controllers' gamepads and the right one's aim this frame (a session only, after rig calibration). */
function readControllers(frame: XRFrame | null, space: XRReferenceSpace | null, city: MountedCity, viewer: ViewerSample | null): Controllers {
  const out: Controllers = { left: null, right: null, head: null, headRight: null, aim: null, ray: null, viewer: viewer ? viewer.calib : null };
  const session = renderer.xr.getSession();
  if (!frame || !space || !session) return out;
  rig.updateMatrixWorld();
  const rigWorld = rig.matrixWorld.elements;
  if (viewer) {
    out.head = headInCartridge(rigWorld, viewer.pose.transform.matrix);
    out.headRight = headRightInCartridge(rigWorld, viewer.pose.transform.matrix, headRightScratch);
  }
  for (const source of session.inputSources) {
    if (!source.gamepad || !isUsableController(source)) continue;
    if (source.handedness === 'left') out.left = source.gamepad;
    else if (source.handedness === 'right') {
      out.right = source.gamepad;
      const pose = frame.getPose(source.targetRaySpace, space);
      if (pose) {
        const c = city.cartridge;
        out.aim = aimOnBoard(rigWorld, pose.transform.matrix, city.session.probeY, { width: c.worldWidth, depth: c.worldDepth });
        out.ray = rayInCartridge(rigWorld, pose.transform.matrix);
      }
    }
  }
  return out;
}

// One loop for both: three.js drives it from the XR session while presenting, window rAF otherwise.
// three.js asks for the next frame only after this returns, so a thrown error is caught here: it is
// reported (status line, hook lastError) and the next frame runs as usual.
renderer.setAnimationLoop((timeMs: number, frame?: XRFrame) => {
  try {
    drawFrame(timeMs, frame ?? null);
  } catch (err) {
    report(err);
  }
});

function drawFrame(timeMs: number, frame: XRFrame | null): void {
  const presenting = renderer.xr.isPresenting;
  const rawDt = lastTimeMs === null ? 0 : Math.min(0.1, Math.max(0, (timeMs - lastTimeMs) / 1000));
  lastTimeMs = timeMs;
  if (state.contextLost) return;
  // No controller for a moment: the panel's next refresh asks for them (the run is already paused).
  if (presenting && life.advanceControllerClock(rawDt)) panelClock = PANEL_REFRESH_SEC;
  const city = stage.city;
  // Test hooks only (each `if (TEST_HOOKS)` statement is dropped from the shipping build).
  let simHeld = false;
  if (TEST_HOOKS) {
    simHeld = held.sim;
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
    if (presenting && viewer && !life.isStarting && life.visibilityState === 'visible') {
      if (inCab && cab.needsCalib) {
        cab.calib = { ...viewer.calib };
        cab.needsCalib = false;
        syncCabRigForCalib(city);
      } else if (!inCab && tablePose.needsCalib) {
        tablePose.calib = { ...viewer.calib };
        tablePose.needsCalib = false;
        applyRig();
        panel.place(panelPlacement(fit.table, city.skylineBox ? cartridgeToRoom(fit, city.skylineBox.max).y : null));
      }
    }
    const calibPending = presenting && (inCab ? cab.needsCalib : tablePose.needsCalib);
    // Input: the controllers in a session (transformed against the already-calibrated rig), keyboard always.
    // While reset/entry calibration is still pending (e.g. a tracking gap with null viewer pose), defer
    // pose-dependent input so stale rig transforms or TableSteer's fallback bearing are never latched.
    const pads: Controllers =
      presenting && !calibPending
        ? readControllers(frame, refSpace, city, viewer)
        : { left: null, right: null, head: null, headRight: null, aim: null, ray: null, viewer: viewer ? viewer.calib : null };
    // Pause on tracking loss. The first visible, calibrated frame back takes no steps and waits
    // for held controls to return to neutral.
    if (presenting && life.onPresentingFrame(!calibPending && pads.viewer !== null)) {
      syncPause();
      panelClock = PANEL_REFRESH_SEC;
    }
    const v = pads.viewer;
    cab.lean = inCab && v && !calibPending ? Math.hypot(v.x - cab.calib.x, v.y - cab.calib.y, v.z - cab.calib.z) : 0;
    // The cab aims with the right controller's ray on the street; a floss press carries that aim only
    // when the reticle showed where it zips (else none, and the sim's smart aim decides).
    let aim = pads.aim;
    let flossAim: { x: number; z: number } | null | undefined;
    let flossDest: { x: number; z: number } | null = null;
    if (inCab) {
      cab.ray = pads.ray;
      const r = reticleFor({
        cartridge: city.cartridge,
        walls: cab.walls,
        ray: pads.ray,
        reach: AIM_REACH_M / cab.metresPerUnit,
        probe: session.probePos,
        flossCooldown: session.flossCooldown,
        zipping: session.probeZip !== null,
      });
      cab.reticle = r;
      if (TEST_HOOKS) {
        if (r.shown && r.dest) cabLog.shown = { ...r.dest };
      }
      aim = r.aim;
      flossAim = r.shown ? r.aim : null;
      flossDest = r.shown ? r.dest : null;
    }
    // At the table, forward is the head's (or the preview camera's) bearing to the board.
    const cam = previewCam();
    if (!presenting) cam.updateMatrixWorld();
    const head = presenting ? pads.head : toVec(cam.getWorldPosition(eye));
    let headRight: Vec3;
    if (presenting) {
      if (pads.headRight) {
        headRight = pads.headRight;
      } else {
        headRightScratch.x = -Math.sin(cab.heading);
        headRightScratch.y = 0;
        headRightScratch.z = Math.cos(cab.heading);
        headRight = headRightScratch;
      }
    } else {
      headRight = worldRightOf(cam.matrixWorld.elements, headRightScratch);
    }
    if (!calibPending) {
      clock.sample({ left: pads.left, right: pads.right, keys: keyboard.levels(), head, boardCentre, aim, flossAim, flossDest, cabHeading: cab.heading });
    }
    // View actions, once a frame: a snap turns the cab about the seat; Y (M) starts the map switch,
    // and from then on every held control must come back to rest before it acts.
    const acts = input.takeViewActions();
    if (acts.mute) {
      const nextMuted = !soundEngine.isMuted();
      soundEngine.setMuted(nextMuted);
      muteNoticeText = nextMuted ? 'Sound muted' : 'Sound on';
      muteNoticeUntilMs = timeMs + 1500;
      panelClock = PANEL_REFRESH_SEC;
    }
    if (acts.snap !== 0 && inCab && !viewSwitch.switching) {
      cab.heading = wrapAngle(cab.heading + acts.snap * THREE.MathUtils.degToRad(cab.snapDeg));
      input.setCabHeading(cab.heading);
    }
    if (acts.map && state.mode !== 'immersive-ar' && viewSwitch.press()) input.holdUntilNeutral();
    if (!simHeld) {
      const lf = clock.frame(timeMs, (dt, take) => {
        // A step after the one that emitted a held-for event waits (test builds hold the sim on it).
        if (TEST_HOOKS) {
          if (held.sim) return;
        }
        // Q3c.3: update tight-space cap state from HYDRA-1's position before taking this fixed step's command.
        if (viewSwitch.view === 'cab') {
          input.setTightSpace(cab.tightSpace.update(session.probePos));
        }
        // A floss press latched with the reticle's destination fires from the reticle's own pose (this
        // step holds still), and keeps its aim only if the zip from here lands there (flossStepCommand).
        const step = flossStepCommand(take(), input.firedFlossDest, {
          cartridge: city.cartridge,
          probe: session.probePos,
          flossCooldown: session.flossCooldown,
          zipping: session.probeZip !== null,
          knockedBack: session.getElapsedSec() < cab.knockUntilSec - 1e-9,
        });
        const cmd = step.command;
        if (TEST_HOOKS) {
          if (step.kept === true) cabLog.flossKept++;
          if (step.kept === false) cabLog.flossDropped++;
          lastCommand = cmd;
          if (cmd.fireFlossRequested) {
            taken.floss++;
            lastFlossAim = cmd.aimWorldPos ? { ...cmd.aimWorldPos } : null;
          }
          if (cmd.fireRinseRequested) taken.surge++;
          if (cmd.fireDiscloseRequested) taken.scan++;
        }
        let seen = 0;
        let wasZipping = false;
        if (TEST_HOOKS) {
          seen = run.eventCount;
          wasZipping = session.probeZip !== null;
        }
        const before = { x: session.probePos.x, z: session.probePos.z };
        cab.bump = null;
        cabAudio.beginStep();
        session.step(dt, cmd);
        const brushEligible = session.isRunning() && cmd.scrubHeld && session.probeZip === null;
        audioStepScratch.dt = dt;
        audioStepScratch.session = session;
        audioStepScratch.mode = city.mode;
        audioStepScratch.brushEligible = brushEligible;
        audioStepScratch.listenerPos = head ?? session.probePos;
        audioStepScratch.headRight = headRight;
        const newlyCleaned = cabAudio.afterStep(audioStepScratch);
        // G4.2: bite envelope + throttled biofilm flecks flung backward off the brush head.
        if (scrubFeel.step(dt, brushEligible, newlyCleaned, reducedMotionQuery.matches)) {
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
          cab.motion.onStep({
            before,
            after: { x: session.probePos.x, z: session.probePos.z },
            commanded: { x: cmd.moveX, z: cmd.moveZ },
            zipping: session.probeZip !== null,
            bumpedBy: cab.bump,
            dt,
          });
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
      });
      alpha = lf.alpha;
      if (TEST_HOOKS) {
        if (held.sim) alpha = 1;
        frameLog.push({ xrFrame: state.xrFrames, steps: lf.steps, paused: clock.isPaused, timeMs, frameDt: lf.frameDt });
        if (frameLog.length > 240) frameLog.shift();
      }
    }
  }
  let visualsHeld = false;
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
    const camera = presenting ? xrCamera : previewCam();
    if (city && fit) {
      const inCab = viewSwitch.view === 'cab';
      if (inCab) seatCab(city, frameDt);
      if (inCab) syncBeacons();
      if (inCab) {
        lastGoal = nextGoal(city.session, cab.heading, dirtyCache, lastGoalBinId, goalTargetScratch);
        lastGoalBinId = lastGoal?.kind === 'dirt' ? (lastGoal.binId ?? null) : null;
        shell.lamps.setGoalNeedle(lastGoal ? lastGoal.relBearingRad : null, lastGoal?.nearlySealed ?? false);
        shell.lamps.setSpeedCapped(input.speedCapped);
        shell.lamps.update(renderNowSec, reducedMotionQuery.matches, frameDt);
      }
      // The cab's sky hangs in city bearings (turned against the cab's yaw), on the render clock.
      if (inCab && cab.pose) cabSky.setYaw(cab.pose.yaw);
      if (inCab) cabSky.update(renderNowSec, reducedMotionQuery.matches);
      // G1.5 + G4.2: the stick and the lever follow the input on real frame time; lever rattles with scrub bite.
      let scrubForStage = city.session.isRunning() && !simHeld && input.scrubHeld && city.session.probeZip === null;
      let biteForStage = scrubFeel.bite;
      if (TEST_HOOKS) {
        if (held.forceScrub) scrubForStage = true;
        if (held.forceBite !== null) biteForStage = held.forceBite;
      }
      if (inCab) shell.controls.update(rawDt, input.stickHeld, input.scrubHeld || scrubForStage, biteForStage, renderNowSec, reducedMotionQuery.matches);
      // One fade over the view: the largest of the map switch, recenter comfort fade, blink and lean.
      // Hold recenterFade closed until the newly calibrated pose has been captured and drawn once.
      const calibReady = !(inCab ? cab.needsCalib : tablePose.needsCalib);
      const recenterLevel = recenterFade.frame(frameDt, calibReady);
      const fade = Math.max(viewSwitch.level, recenterLevel, inCab ? Math.max(cab.motion.level, leanFade(cab.lean)) : 0);
      shell.setOverlay(inCab ? cab.vignette : 0, fade);
      if (TEST_HOOKS) {
        if (held.hideOverlay) shell.overlay.visible = false;
      }
      if (panelClock >= PANEL_REFRESH_SEC) {
        panelClock = 0;
        // G4.3: refresh one district's coarse dirty bins per 10 Hz tick (bounded work).
        const nDist = city.cartridge.districts.length;
        if (nDist > 0) {
          dirtyCache.refreshDistrict(city.session.grid, dirtyCacheDistrictCursor % nDist);
          dirtyCacheDistrictCursor = (dirtyCacheDistrictCursor + 1) % nDist;
        }
        const rawModel = panelModel(city.session, city.mode, t);
        if (muteNoticeText && timeMs >= muteNoticeUntilMs) muteNoticeText = null;
        const notice = life.pauseNotice ?? saveNotice() ?? muteNoticeText;
        const model = notice ? { ...rawModel, goal: t(notice), goalEnglish: notice } : rawModel;
        if (inCab) {
          // The gauges the dash draws, and the jewels that mirror them (G1.4 + G4.2 synergy): one read of the sim.
          const gauges = gaugeModel(city.session, city.mode);
          dash.show(model, gauges);
          shell.lamps.setGauges(gauges, renderNowSec);
          shell.lamps.setSynergy(city.session.scoring.getSynergyMultiplier());
        } else panel.show(model);
      }
      // The XR camera holds last frame's head pose; a frame late is well inside the depth cue's margin.
      camera.getWorldPosition(eye);
      if (!inCab) {
        // The panel turns to face the player (room frame), wherever they stand round the table. The
        // room's world matrix is brought up to date first: straight after a city change the rig has a
        // new scale and stand, and the snap that follows a place() must use them, not the last city's.
        room.updateWorldMatrix(true, false);
        panel.faceToward(room.worldToLocal(headInRoom.copy(eye)), rawDt);
      }
      const staged = stage.update({
        nowSec: renderNowSec,
        frameDt,
        eye,
        metresPerUnit: inCab ? cab.metresPerUnit : fit.metresPerUnit,
        view: viewSwitch.view,
        reducedMotion: reducedMotionQuery.matches,
        scrubbing: scrubForStage,
        bite: biteForStage,
        cabDetail: cab.graphics.detail,
        seat: stageSeat(),
      });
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
  } finally {
    city?.session.endRenderInterpolation();
  }
}

/**
 * Seats the cab for this frame (between the session's begin and endRenderInterpolation, so it rides
 * HYDRA-1's interpolated position): the blink's seat, the eye's height (low-passed, never under the
 * floor), the rig turned to the cab's heading about the seat, the boom to the brush head, the reticle
 * and the vignette.
 */
function seatCab(city: MountedCity, dt: number): void {
  const s = city.session;
  const f = cab.motion.frame(dt, s.probePos);
  const terrainY = sampleTerrainHeight(city.cartridge, f.seat.x, f.seat.z);
  // A blink's arrival (the view is closed) starts the eye's height afresh at the new seat.
  cab.eyeY = cabEyeY(f.arrived ? null : cab.eyeY, s.probeY, terrainY, dt, cab.metresPerUnit);
  cab.pose = cabRigPose({ x: f.seat.x, y: cab.eyeY, z: f.seat.z }, cab.heading, cab.calib, cab.metresPerUnit);
  applyCabPose(rig, room, cab.pose);
  cabFrame.position.set(cab.calib.x, cab.calib.y, cab.calib.z);
  cabFrame.rotation.set(0, cab.calib.yaw, 0);
  rig.updateMatrixWorld(true);
  // The boom follows HYDRA-1's own facing to the brush head's collar; the cab never turns by itself.
  const fv = headingVector(s.probeFacingRad);
  collar.set(s.probePos.x + fv.x * 0.94, s.probeY + 0.26, s.probePos.z + fv.z * 0.94);
  shell.setBoom(cabFrame.worldToLocal(collar));
  const r = cab.reticle;
  // The marker faces the seat's eye (the calibrated head, near enough for a billboard's turn).
  shell.showReticle(r?.shown && r.dest ? { x: r.dest.x, y: sampleTerrainHeight(city.cartridge, r.dest.x, r.dest.z), z: r.dest.z } : null, cabFrame.getWorldPosition(seatEye));
  // The vignette: none at rest, medium while moving, tighter toward Full (metres a second at this scale).
  // The speed is the seat's own, as drawn: a held, paused or finished run (whose last step speed stays
  // in the session) is at rest, and a blink's jump is not motion.
  const last = cab.lastSeat;
  const speedMps = last && dt > 0 && !f.arrived && !s.probeZip ? (Math.hypot(f.seat.x - last.x, f.seat.z - last.z) / dt) * cab.metresPerUnit : dt > 0 ? 0 : (cab.lastSpeedMps ?? 0);
  cab.lastSeat = { x: f.seat.x, z: f.seat.z };
  cab.lastSpeedMps = speedMps;
  const fullMps = Math.min(CAB_SPEED_MPS.full, PROBE_MOVE_SPEED * cab.metresPerUnit);
  cab.vignette = ease(cab.vignette, vignetteTarget(speedMps, CAB_SPEED_MPS.cruise, fullMps), dt, VIGNETTE_TIME_CONSTANT_SEC);
  if (TEST_HOOKS) {
    if (f.arrived) {
      cabLog.arrivals.push({ ...f.arrived });
      cabLog.arrivalCount++;
      if (cabLog.arrivals.length > 16) cabLog.arrivals.shift();
    }
    cabLog.frames.push({ x: f.seat.x, z: f.seat.z, eyeY: cab.eyeY, terrainY, clearM: (cab.eyeY - terrainY) * cab.metresPerUnit, level: f.level });
    if (cabLog.frames.length > 600) cabLog.frames.shift();
  }
}

function toVec(v: THREE.Vector3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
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
        // The merged shell names the part its triangle came from.
        const part = cabPart && hit.faceIndex != null ? shell.body.partOf(hit.object, hit.faceIndex) : null;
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
        language: uiTranslator.getLanguage(),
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
    async setLanguage(lang: string) {
      await uiTranslator.setLanguage(lang as Parameters<typeof uiTranslator.setLanguage>[0]);
      panelClock = PANEL_REFRESH_SEC;
      dash.invalidate();
      return uiTranslator.getLanguage();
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
      input.resetTightSpace(cab.tightSpace.reset({ x, z }));
    },
    setComfort(c: { glass?: GlassMode; base?: 'cruise' | 'gentle'; snapDeg?: number; metresPerUnit?: number } & Partial<QuestGraphics>) {
      if (c.foveation !== undefined) cab.graphics.foveation = c.foveation;
      if (c.framebufferScale !== undefined) cab.graphics.framebufferScale = c.framebufferScale;
      if (c.detail !== undefined) cab.graphics.detail = c.detail;
      if (c.glass) shell.setGlass(c.glass);
      if (c.base) input.drive.base = c.base;
      if (c.snapDeg) cab.snapDeg = c.snapDeg;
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
      const inst = (stage.entities as unknown as Record<QuestFadeBatch, THREE.InstancedMesh>)[name];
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
    cabSkylineLights(max = 240) {
      const sky = stage.city?.cabSkyline;
      if (!sky) return [];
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
      const sky = stage.city?.cabSkyline;
      if (!sky) return [];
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
        if (o.frustumCulled) culled++;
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
      return { ...prewarmRun, programIds: programs.map((p) => p.id), programNames: programs.map((p) => `${p.name} ${p.cacheKey}`) };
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
      scene.traverse((o) => {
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
      });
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
        const m = shell.body.meshes.gloss.material as THREE.MeshMatcapMaterial;
        if (on && !layerLog.white) {
          layerLog.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
          layerLog.white.colorSpace = THREE.SRGBColorSpace;
          layerLog.white.needsUpdate = true;
          m.map = layerLog.white;
        } else if (!on && layerLog.white) {
          m.map = shell.body.livery;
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
      if (on && !h) q3bLog.hidden.set(name, { objects, was: objects.map((o) => o.visible) });
      if (!on && h) {
        h.objects.forEach((o, i) => (o.visible = h.was[i]));
        q3bLog.hidden.delete(name);
      }
    },
    liveSparks() {
      const slots = (stage.entities as unknown as { particles: { active: boolean; ambient: boolean; x: number; y: number; z: number; size: number }[] }).particles;
      const out: { slot: number; x: number; y: number; z: number; size: number }[] = [];
      slots.forEach((p, slot) => {
        if (p.active && !p.ambient) out.push({ slot, x: p.x, y: p.y, z: p.z, size: p.size });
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
      const expected = [0, 4, 5, 25, 30, 60].map((el) => ({ el, hex: skyColourAt(hex, el) }));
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
      if (!c) return { beacons: [], beams: [], beamsShown: false, reducedMotion: reducedMotionQuery.matches };
      c.group.updateWorldMatrix(true, false);
      const world = (p: Vec3) => v3(new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(c.group.matrixWorld));
      // The beams as laid out in their mesh: per beam, its foot then its tip's corners (on the axis; the shader spreads them).
      const beamPos = c.searchlights.mesh.geometry.getAttribute('position');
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
        beams: BEAMS.map((spec, b) => ({ foot: world(beamVertex(b * BEAM_CORNERS)), tip: world(beamVertex(b * BEAM_CORNERS + 2)), base: spec.base, width: spec.width })),
        beamsShown: shown,
        reducedMotion: reducedMotionQuery.matches,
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
    binnacleStrutAxes() {
      scene.updateMatrixWorld(true);
      const scale = cabFrame.getWorldScale(new THREE.Vector3()).x;
      return binnacleStruts(DASH_SHELF).map(({ from, to }) => ({ from: v3(cabFrame.localToWorld(from.clone())), to: v3(cabFrame.localToWorld(to.clone())), radius: STRUT_RADIUS * scale }));
    },
    bristleFieldPoints(fan: 'base' | 'widest' = 'base') {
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
  setStatus(idleStatus(state.support));
}

refreshButtons();
setStatus('Looking for a headset…');
boot().catch(report);
