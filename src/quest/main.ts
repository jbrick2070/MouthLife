// MouthLife for Meta Quest. Q0: a WebGL2 renderer with WebXR enabled, a desktop preview when no
// headset session runs, and Enter VR / Passthrough buttons shown only where the browser supports
// them. Q1: a city on the table at identity, the rig that scales the player to fit it, the made world
// hanging from that rig, and a city picker in the preview. Q2: driving HYDRA-1 (the fixed-step loop,
// controllers in a session and the keyboard in the preview), the world panel, the Quest save and what
// a finished run does to it. Nothing here talks to a network.

import * as THREE from 'three';
import { CELL_SIZE, FLOSS_ZIP_ASSIST_ENTRY_DIST } from '../config/gameConfig';
import { EventBus } from '../engine/EventBus';
import { findNearestZipMouth, sampleTerrainHeight } from '../engine/physics/CollisionSystem';
import { uiTranslator } from '../i18n/uiTranslator';
import { cityChoice, cityChoices } from './cities';
import { aimOnBoard, headInCartridge } from './input/aim';
import { KeyboardControls } from './input/keyboard';
import type { PadLike } from './input/QuestInput';
import { buildMadeWorld, TABLE } from './madeWorld';
import { panelModel } from './panel/panelModel';
import { PlayClock } from './playClock';
import { PANEL, panelPlacement, WorldPanel, type PanelBox } from './panel/WorldPanel';
import { applyRigPose, cartridgeToRoom, fitTable, previewFraming, standFor, type RigFit, type Vec3 } from './rig';
import { QuestRun, type QuestMissionReport, type RunEvent } from './run';
import { loadQuestSave, pageStorage } from './save';
import { QuestStage, type MountedCity } from './stage/QuestStage';
import { FUTURE_CITY } from './testCity';
import {
  buttonModel,
  describeError,
  detectSupport,
  GRAPHICS_PAUSED,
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
   * stands between the left eye of the last XR frame and the point, so the point cannot show.
   */
  xrOccluded(points: readonly Vec3[]): boolean[];

  // ---- Q2: play ----
  /** The mounted run's sim state. */
  readonly sim: QuestSimState | null;
  /** The run's recent events (district:sealed, floss:sliced, …), oldest first. */
  readonly events: readonly RunEvent[];
  /** What the last finished run did to the save, or null. */
  readonly report: QuestMissionReport | null;
  /** The bearing latched for the stick, the last command a sim step took, the aim, and presses the sim took. */
  readonly input: { latchedForward: { x: number; z: number } | null; scrubHeld: boolean; lastCommand: unknown; aim: { x: number; z: number } | null; taken: { floss: number; surge: number; scan: number } };
  /** The waves, the live foam samples, the floss ribbon and the headlamp as the shaders were last given them. */
  readonly effects: QuestEffects | null;
  /** The world panel: what it shows, how its goal line was fitted, and its corners in cartridge units. */
  readonly panel: QuestPanelState | null;
  /** The Quest save's keys in localStorage, and the save's progress. */
  readonly save: { keys: string[]; worlds: Record<string, unknown>; fluorideIons: number; totalBrushStamps: number; companion: unknown; unlockedUpgrades: string[]; pendingSupplyBeacons: number };
  /** Every skyline light mesh of the mounted city: its world box and its current level (0..1). */
  skylineLights(): { min: Vec3; max: Vec3; level: number }[];
  /** A grid cell's plaque density under cartridge (x, z), or null off the grid. */
  density(x: number, z: number): number | null;
  /** The board's surface height under cartridge (x, z) (the terrain the sim and the entities use). */
  terrainY(x: number, z: number): number | null;
  /** The mounted cartridge's zones, playable boxes and helper sites (what the smoke script's autopilot reads). */
  autopilotCartridge(): { districts: { bounds: { minX: number; maxX: number; minZ: number; maxZ: number } }[]; playableMaskBoxes: unknown[]; commensalSiteSpawns: unknown[] } | null;
  /** The whole density grid (a copy), for the smoke script's driver. */
  densityGrid(): { density: number[]; gridW: number; gridH: number; cellSize: number } | null;
  /** Test only: stops (true) or restarts (false) sim stepping; rendering goes on. */
  holdSim(on: boolean): void;
  /** Test only: stops the render clock (effects stay at their current moment) or lets it run. */
  holdVisuals(on: boolean): void;
  /**
   * Test only: holds the sim and the render clock straight after the step that emits `type`, or, for
   * `zip:ended`, the step where a Floss Zip lands HYDRA-1.
   */
  holdOn(type: string): void;
  /** Test only: a fresh run of the mounted city from the Quest save. */
  restartRun(): void;
  /** Test only: leaves the floss filament out of the picture (to see exactly which pixels it covers). */
  hideFloss(on: boolean): void;
  /** The last 240 frames that ran the clock: the XR frame count then, the sim steps taken, paused or not. */
  readonly frameLog: readonly { xrFrame: number; steps: number; paused: boolean }[];
  /** Test only: puts HYDRA-1 at cartridge (x, z) facing `facingRad` (0 = east), at rest, nothing to blend from. */
  placeProbe(x: number, z: number, facingRad: number): void;
  /** The alley mouth the floss's smart aim would pick from HYDRA-1's spot now (WorldSession.findSmartFlossDirection), or null. */
  smartZipMouth(): { entry: { x: number; z: number }; exit: { x: number; z: number } } | null;
  /** Test only: the next frame throws (the loop must report it and carry on). */
  throwOnce(): void;
  /** Test only: the panel's language (`en`, `de`, …); resolves once the pack is loaded. */
  setLanguage(lang: string): Promise<string>;
}

export interface QuestSimState {
  running: boolean;
  simSec: number;
  probe: { x: number; y: number; z: number; facing: number };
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
  setStatus(describeError(err));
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
const saves = loadQuestSave(saveBus);
const run = new QuestRun(saves, saveBus, undefined, TEST_HOOKS);
// Page hide: write only what the store lacks (SaveSystem.flushIfChanged).
window.addEventListener('pagehide', () => saves.flushIfChanged());

/** The run's fixed-step clock and its input, paused and resumed together. */
const clock = new PlayClock();
const input = clock.input;
const keyboard = new KeyboardControls(window);
const t = (english: string) => uiTranslator.t(english);
/** Test hooks: sim stepping and the render clock can be held (dev and test builds only). */
const held = { sim: false, visuals: false, on: null as string | null, hideFloss: false, throwFrame: false };
/** The render clock the effects read (seconds); it stands still while the test hook holds the visuals. */
let renderNowSec = 0;
let stepsTaken = 0;
/** Test hooks: the sim steps each recent frame took, and whether the run was paused then. */
const frameLog: { xrFrame: number; steps: number; paused: boolean }[] = [];
let lastCommand: unknown = null;
/** Presses the sim has taken, per action (for the test hook). */
const taken = { floss: 0, surge: 0, scan: 0 };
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
const panel = new WorldPanel();
room.add(panel.mesh);
const xrCamera = new THREE.PerspectiveCamera(70, 1, 0.05, 100);
rig.add(xrCamera);
let fit: RigFit | null = null;
/** The rig's height above the made world's floor (0 on local-floor, the eye height on local). */
let rigHeight = 0;

/** Where the rig stands in the room: south of the table, looking north; y is the rig height. */
function currentStand(): Vec3 {
  return fit ? standFor(fit, rigHeight) : { x: 0, y: rigHeight, z: TABLE.depth / 2 + 0.45 };
}

/** Places the rig for the mounted city and the current stand, and the room inside it. */
function applyRig(): void {
  const stand = currentStand();
  if (fit) applyRigPose(rig, room, fit, stand);
  else room.position.set(-stand.x, -stand.y, -stand.z);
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
  previewCamera.aspect = window.innerWidth / window.innerHeight;
  previewCamera.updateProjectionMatrix();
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
});
canvas.addEventListener('webglcontextrestored', () => {
  if (!state.contextLost) return;
  state.contextLost = false;
  // Re-upload the plaque grid and the entity textures, as SceneManager does on restore (414-418).
  stage.city?.enamel.markTextureNeedsUpdate();
  stage.entities.markTexturesNeedsUpdate();
  setStatus(state.statusBeforeLoss);
});

function refreshButtons(): void {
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
  refreshButtons();
  setStatus(mode === 'immersive-vr' ? 'Starting VR…' : 'Starting passthrough…');
  let session: XRSession | null = null;
  try {
    // Requested straight from the click, so the browser sees the user gesture.
    session = await xr.requestSession(mode, sessionInit());
    // From here on an 'end' event always follows, and onSessionEnd tidies up.
    session.addEventListener('end', onSessionEnd, { once: true });
    // The headset's system menu or taking it off: the run pauses, and picks up with no time jump.
    const started = session;
    started.addEventListener('visibilitychange', () => clock.setPaused(started.visibilityState !== 'visible'));
    state.mode = mode;
    // The XR frame's clock replaces window rAF's: count from zero, holding nothing.
    clock.restart();
    const space = referenceSpaceFor(session.enabledFeatures);
    renderer.xr.setReferenceSpaceType(space.type);
    rigHeight = space.rigHeight;
    applyRig();
    applyLook(mode);
    await renderer.xr.setSession(session);
    // The session may have ended while three.js was setting up (headset taken off, system menu).
    if (renderer.xr.getSession() === session && state.mode === mode) {
      setStatus(mode === 'immersive-vr' ? 'In VR.' : 'In passthrough.');
    }
  } catch (err) {
    report(err);
    if (session) {
      // Never leave a session open that the page cannot draw into. If it has already ended, its
      // 'end' event has run onSessionEnd and end() rejects harmlessly.
      session.end().catch(() => undefined);
    } else {
      state.mode = null;
      applyLook(null);
    }
  } finally {
    state.starting = false;
    refreshButtons();
  }
}

function onSessionEnd(): void {
  const hadError = state.lastError !== null;
  state.mode = null;
  clock.setPaused(false);
  clock.restart();
  rigHeight = 0;
  applyRig();
  applyLook(null);
  if (!hadError) setStatus(idleStatus(state.support));
  refreshButtons();
}

function onButton(mode: QuestMode): void {
  if (state.mode === mode) {
    renderer.xr.getSession()?.end().catch(report);
    return;
  }
  void startSession(mode);
}
vrButton.addEventListener('click', () => onButton('immersive-vr'));
arButton.addEventListener('click', () => onButton('immersive-ar'));

// The city picker (preview only; choosing a city in the headset comes with Home, Q9). Development and
// test builds also list a made-up future city with no skyline drawing.
const cityPicker = document.getElementById('quest-city') as HTMLSelectElement;
const CITIES = cityChoices();
if (TEST_HOOKS) CITIES.push(cityChoice(FUTURE_CITY.id, FUTURE_CITY));
for (const c of CITIES) cityPicker.add(new Option(c.label, c.id));

/**
 * Mounts a city (disposing the last one), sizes the table and fits the rig to it, frames the preview
 * on it and compiles its shaders now, so its first frame (in the headset too) does not hitch. A city
 * that fails to build leaves the last one, its fit and the picker as they were; a failed prewarm
 * after a good mount keeps the new city, its fit and the picker.
 */
function showCity(id: string): void {
  const choice = CITIES.find((c) => c.id === id) ?? CITIES[0];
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
  clock.restart();
  panel.place(panelPlacement(fit.table, city.skylineBox ? cartridgeToRoom(fit, city.skylineBox.max).y : null));
  panelClock = PANEL_REFRESH_SEC;
  const framing = previewFraming(fit, city.boardBox, city.skylineBox, previewCamera.fov, previewCamera.aspect);
  previewTarget.set(framing.target.x, framing.target.y, framing.target.z);
  orbit.distance = framing.distance;
  placePreviewCamera();
  cityPicker.value = choice.id;
  // A failed shader prewarm is reported, but the mounted city, its fit and the picker stay as they are.
  try {
    if (!state.contextLost) renderer.compile(scene, renderer.xr.isPresenting ? xrCamera : previewCamera);
  } catch (err) {
    report(err);
  }
}
cityPicker.addEventListener('change', () => showCity(cityPicker.value));
showCity(CITIES[0].id);

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const eye = new THREE.Vector3();
const headInRoom = new THREE.Vector3();
const boardCentre = new THREE.Vector3();
let lastTimeMs: number | null = null;
const counts = { preview: 0, xr: 0 };

/** The handed controllers' gamepads and the right one's aim this frame (a session only). */
function readControllers(frame: XRFrame | null, space: XRReferenceSpace | null, city: MountedCity): { left: PadLike | null; right: PadLike | null; head: Vec3 | null; aim: { x: number; z: number } | null } {
  const out = { left: null as PadLike | null, right: null as PadLike | null, head: null as Vec3 | null, aim: null as { x: number; z: number } | null };
  const session = renderer.xr.getSession();
  if (!frame || !space || !session) return out;
  rig.updateMatrixWorld();
  const rigWorld = rig.matrixWorld.elements;
  const viewer = frame.getViewerPose(space);
  if (viewer) out.head = headInCartridge(rigWorld, viewer.transform.matrix);
  for (const source of session.inputSources) {
    if (!source.gamepad || source.gamepad.mapping !== 'xr-standard') continue;
    if (source.handedness === 'left') out.left = source.gamepad;
    else if (source.handedness === 'right') {
      out.right = source.gamepad;
      const pose = frame.getPose(source.targetRaySpace, space);
      if (pose) {
        const c = city.cartridge;
        out.aim = aimOnBoard(rigWorld, pose.transform.matrix, city.session.probeY, { width: c.worldWidth, depth: c.worldDepth });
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
  const city = stage.city;
  const camera = presenting ? xrCamera : previewCamera;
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
    // Input: the controllers in a session, the keyboard always (the preview's, or a desk's beside IWER).
    const pads = presenting ? readControllers(frame, renderer.xr.getReferenceSpace(), city) : { left: null, right: null, head: null, aim: null };
    // In the preview, forward is the preview camera's bearing to the board.
    const head = presenting ? pads.head : toVec(previewCamera.getWorldPosition(eye));
    clock.sample({ left: pads.left, right: pads.right, keys: keyboard.levels(), head, boardCentre, aim: pads.aim });
    if (!simHeld) {
      const lf = clock.frame(timeMs, (dt, take) => {
        // A step after the one that emitted a held-for event waits (test builds hold the sim on it).
        if (TEST_HOOKS) {
          if (held.sim) return;
        }
        const cmd = take();
        if (TEST_HOOKS) {
          lastCommand = cmd;
          if (cmd.fireFlossRequested) taken.floss++;
          if (cmd.fireRinseRequested) taken.surge++;
          if (cmd.fireDiscloseRequested) taken.scan++;
        }
        let seen = 0;
        let wasZipping = false;
        if (TEST_HOOKS) {
          seen = run.eventCount;
          wasZipping = session.probeZip !== null;
        }
        session.step(dt, cmd);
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
        frameLog.push({ xrFrame: state.xrFrames, steps: lf.steps, paused: clock.isPaused });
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
  const frameDt = visualsHeld ? 0 : rawDt;
  panelClock += rawDt;
  if (city) city.session.beginRenderInterpolation(alpha);
  try {
    if (city && fit) {
      if (panelClock >= PANEL_REFRESH_SEC) {
        panelClock = 0;
        panel.show(panelModel(city.session, city.mode, t));
      }
      // The XR camera holds last frame's head pose; a frame late is well inside the depth cue's margin.
      camera.getWorldPosition(eye);
      // The panel turns to face the player (room frame), wherever they stand round the table. The room's
      // world matrix is brought up to date first: straight after a city change the rig has a new scale
      // and stand, and the snap that follows a place() must use them, not the last city's.
      room.updateWorldMatrix(true, false);
      panel.faceToward(room.worldToLocal(headInRoom.copy(eye)), rawDt);
      stage.update({
        nowSec: renderNowSec,
        frameDt,
        eye,
        metresPerUnit: fit.metresPerUnit,
        reducedMotion: reducedMotionQuery.matches,
        scrubbing: city.session.isRunning() && !simHeld && input.scrubHeld,
      });
      if (TEST_HOOKS) {
        if (held.hideFloss) (stage.entities as unknown as { flossMesh: THREE.Object3D }).flossMesh.visible = false;
      }
    }
    if (presenting) {
      state.xrFrames++;
      renderer.render(scene, xrCamera);
      state.xrViews = renderer.xr.getCamera().cameras.length;
      counts.xr = renderer.info.render.calls;
    } else {
      if (!state.contextLost) state.frames++; // frames counts pictures actually drawn
      renderer.render(scene, previewCamera);
      counts.preview = renderer.info.render.calls;
    }
  } finally {
    city?.session.endRenderInterpolation();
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
      previewCamera.updateMatrixWorld(true);
      const p = new THREE.Vector3(x, y, z).project(previewCamera);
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
    xrOccluded(points: readonly Vec3[]) {
      const cam = renderer.xr.getCamera().cameras[0];
      if (!cam) return points.map(() => false);
      scene.updateMatrixWorld(true);
      const from = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const floss = (stage.entities as unknown as { flossMesh: THREE.Object3D }).flossMesh;
      const shown = (o: THREE.Object3D | null): boolean => {
        for (; o; o = o.parent) if (!o.visible) return false;
        return true;
      };
      const writesDepth = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]).some((x) => x.visible && x.depthWrite && x.depthTest);
      const ray = new THREE.Raycaster();
      return points.map((p) => {
        const to = new THREE.Vector3(p.x, p.y, p.z);
        const dist = from.distanceTo(to);
        ray.set(from, to.clone().sub(from).normalize());
        ray.far = dist * 0.995;
        return ray
          .intersectObject(scene, true)
          .some((hit) => {
            const mesh = hit.object as THREE.Mesh;
            return mesh.isMesh && mesh !== floss && shown(mesh) && writesDepth(mesh.material);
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
      return { latchedForward: f ? { ...f } : null, scrubHeld: input.scrubHeld, lastCommand, aim: a ? { ...a } : null, taken: { ...taken } };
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
      return grid ? { density: Array.from(grid.density), gridW: grid.gridW, gridH: grid.gridH, cellSize: CELL_SIZE } : null;
    },
    holdSim(on: boolean) {
      held.sim = on;
      if (!on) clock.loop.restart();
    },
    holdVisuals(on: boolean) {
      held.visuals = on;
    },
    holdOn(type: string) {
      held.on = type;
    },
    hideFloss(on: boolean) {
      held.hideFloss = on;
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
      return uiTranslator.getLanguage();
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
