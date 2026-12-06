// MouthLife for Meta Quest, slice Q0: the build skeleton. A WebGL2 renderer with WebXR enabled,
// the placeholder made world, a desktop preview when no headset session runs, and Enter VR /
// Passthrough buttons shown only where the browser supports them. Nothing here talks to a network.

import * as THREE from 'three';
import { buildMadeWorld, TABLE } from './madeWorld';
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
const world = buildMadeWorld(scene);

// Two cameras, so a session never leaves its head pose on the preview view. The XR camera sits at
// the rig's origin; three.js places the eyes from the headset pose relative to its parent.
const rig = new THREE.Group();
rig.name = 'quest-rig';
const xrCamera = new THREE.PerspectiveCamera(70, 1, 0.05, 100);
rig.add(xrCamera);
const RIG_HOME = new THREE.Vector3(0, 0, TABLE.depth / 2 + 0.45);
rig.position.copy(RIG_HOME);
scene.add(rig);

const previewCamera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 100);
const previewTarget = new THREE.Vector3(0, TABLE.height, 0);
const orbit = { yaw: 0, pitch: 0.55, distance: 1.9 };

function placePreviewCamera(): void {
  const { yaw, pitch, distance } = orbit;
  previewCamera.position.set(
    previewTarget.x + Math.sin(yaw) * Math.cos(pitch) * distance,
    previewTarget.y + Math.sin(pitch) * distance,
    previewTarget.z + Math.cos(yaw) * Math.cos(pitch) * distance,
  );
  previewCamera.lookAt(previewTarget);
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
    rig.position.set(RIG_HOME.x, space.rigHeight, RIG_HOME.z);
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
  rig.position.copy(RIG_HOME);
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

// One loop for both: three.js drives it from the XR session while presenting, window rAF otherwise.
renderer.setAnimationLoop(() => {
  if (renderer.xr.isPresenting) {
    state.xrFrames++;
    renderer.render(scene, xrCamera);
    state.xrViews = renderer.xr.getCamera().cameras.length;
  } else {
    if (!state.contextLost) state.frames++; // frames counts pictures actually drawn
    renderer.render(scene, previewCamera);
  }
});

if (import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD) {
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
      return rig.position.y;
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
