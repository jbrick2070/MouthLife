// MouthLife for Meta Quest. Q0: a WebGL2 renderer with WebXR enabled, a desktop preview when no
// headset session runs, and Enter VR / Passthrough buttons shown only where the browser supports
// them. Q1: a city on the table at identity, the rig that scales the player to fit it, the made world
// hanging from that rig, and a city picker in the preview. Nothing here talks to a network.

import * as THREE from 'three';
import { CELL_SIZE } from '../config/gameConfig';
import { cityChoice, cityChoices } from './cities';
import { buildMadeWorld, TABLE } from './madeWorld';
import { applyRigPose, fitTable, previewFraming, standFor, type RigFit, type Vec3 } from './rig';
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
}

declare global {
  interface Window {
    __MOUTHLIFE_QUEST__?: QuestTestHook;
  }
}

const PREVIEW_CLEAR = 0x050b16;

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
scene.add(stage.root);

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
    state.mode = mode;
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
if (import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD) CITIES.push(cityChoice(FUTURE_CITY.id, FUTURE_CITY));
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
    city = stage.mount(choice.cartridge);
  } catch (err) {
    report(err);
    cityPicker.value = stage.city?.cartridge.id ?? '';
    return;
  }
  // The new city is mounted: fit the table and rig to it at once, so nothing after can leave them stale.
  fit = fitTable(city.boardBox, TABLE.height);
  world.sizeTable(fit.table.width, fit.table.depth);
  applyRig();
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
let lastTimeMs: number | null = null;
const counts = { preview: 0, xr: 0 };

// One loop for both: three.js drives it from the XR session while presenting, window rAF otherwise.
renderer.setAnimationLoop((timeMs: number) => {
  const presenting = renderer.xr.isPresenting;
  const frameDt = lastTimeMs === null ? 0 : Math.min(0.1, Math.max(0, (timeMs - lastTimeMs) / 1000));
  lastTimeMs = timeMs;
  if (fit) {
    // The XR camera holds last frame's head pose; a frame late is well inside the depth cue's margin.
    (presenting ? xrCamera : previewCamera).getWorldPosition(eye);
    stage.update({ nowSec: timeMs / 1000, frameDt, eye, metresPerUnit: fit.metresPerUnit, reducedMotion: reducedMotionQuery.matches });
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
});

if (import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD) {
  const IDENTITY = new THREE.Matrix4();
  const isIdentity = (o: THREE.Object3D) => o.matrixWorld.equals(IDENTITY);
  const savedPlaque = new WeakMap<object, Float32Array>();
  const toVec = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });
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
      if (cleared) {
        if (!savedPlaque.has(grid)) savedPlaque.set(grid, grid.density.slice());
        grid.density.fill(0);
      } else {
        const saved = savedPlaque.get(grid);
        if (saved) grid.density.set(saved);
        savedPlaque.delete(grid);
      }
      // Through the real path: the next frame's syncRgbaBuffer re-encodes and uploads the grid.
      grid.textureDirty = true;
    },
    xrEyes(points: readonly Vec3[]) {
      return renderer.xr.getCamera().cameras.map((cam) => ({
        eye: toVec(new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)),
        ndc: points.map((p) => toVec(new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix))),
      }));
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
