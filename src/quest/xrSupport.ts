// Pure helpers for the Quest entry: which immersive modes the browser offers, what the two buttons
// show, and what a session asks for. No three.js here, so vitest can load it cheaply.

export type QuestMode = 'immersive-vr' | 'immersive-ar';

export interface XRSupport {
  vr: boolean;
  ar: boolean;
}

/** The slice of `navigator.xr` the page uses (an interface so tests can pass a fake). */
export interface XRSystemLike {
  isSessionSupported(mode: QuestMode): Promise<boolean>;
}

/** Asks for both modes; a missing `navigator.xr` or a refused query counts as unsupported. */
export async function detectSupport(xr: XRSystemLike | undefined | null): Promise<XRSupport> {
  if (!xr) return { vr: false, ar: false };
  const ask = async (mode: QuestMode) => {
    try {
      return (await xr.isSessionSupported(mode)) === true;
    } catch {
      return false;
    }
  };
  const [vr, ar] = await Promise.all([ask('immersive-vr'), ask('immersive-ar')]);
  return { vr, ar };
}

export interface ButtonState {
  visible: boolean;
  /** False while a session is starting or the other mode is presenting. */
  enabled: boolean;
  label: string;
}

export interface ButtonModel {
  vr: ButtonState;
  ar: ButtonState;
}

/**
 * What the Enter VR and Passthrough buttons show. A button appears only when its mode is
 * supported; while a mode is presenting its button ends the session and the other one waits.
 */
export function buttonModel(support: XRSupport, presenting: QuestMode | null, starting = false): ButtonModel {
  const one = (mode: QuestMode, supported: boolean, enter: string, exit: string): ButtonState => ({
    visible: supported,
    enabled: supported && !starting && (presenting === null || presenting === mode),
    label: presenting === mode ? exit : enter,
  });
  return {
    vr: one('immersive-vr', support.vr, 'Enter VR', 'Exit VR'),
    ar: one('immersive-ar', support.ar, 'Passthrough', 'Exit passthrough'),
  };
}

/** The status line when no session is running. */
export function idleStatus(support: XRSupport, hasWebXr = true): string {
  if (support.vr && support.ar) return 'Ready. Choose Enter VR or Passthrough.';
  if (support.vr) return 'Ready. Choose Enter VR.';
  if (support.ar) return 'Ready. Choose Passthrough.';
  if (!hasWebXr) return 'Preview only: this browser does not support WebXR.';
  return 'Preview only: this browser has no VR headset to use.';
}

/**
 * Options for `navigator.xr.requestSession`: floor-level space, layers, and hand tracking, all optional.
 * Controllers remain supported alongside tracked hands (`hasUsableInput`, SessionLife's 'no-controller' pause).
 */
export function sessionInit(): XRSessionInit {
  return { optionalFeatures: ['local-floor', 'layers', 'hand-tracking'] };
}

/** The slice of an `XRInputSource` the controller check reads (an interface so tests can pass a fake). */
export interface InputSourceLike {
  readonly handedness: string;
  readonly targetRayMode?: string;
  readonly gamepad?: { readonly mapping: string } | null;
  readonly hand?: unknown;
  readonly profiles?: readonly string[];
}

/** A hand's input profile ('generic-hand', 'generic-hand-select', 'oculus-hand'), not a controller's. */
const HAND_PROFILE = /(^|-)hand(-|$)/;

/**
 * True for a held controller the game can read: a left or right source with an `xr-standard`
 * gamepad that is not a tracked hand. A hand is never a controller here, even if a browser gives it a
 * gamepad for its pinch, so the prompt and the input reading (main.ts `readControllers`) agree.
 */
export function isUsableController(source: InputSourceLike): boolean {
  if (source.handedness !== 'left' && source.handedness !== 'right') return false;
  if (!source.gamepad || source.gamepad.mapping !== 'xr-standard') return false;
  if (source.hand) return false;
  return !(source.profiles ?? []).some((p) => HAND_PROFILE.test(p));
}

/** True when at least one usable controller is present (one-handed play counts). */
export function hasUsableController(sources: Iterable<InputSourceLike>): boolean {
  for (const source of sources) if (isUsableController(source)) return true;
  return false;
}

/** True when at least one usable controller or tracked hand is present (D2). */
export function hasUsableInput(sources: Iterable<InputSourceLike>): boolean {
  for (const source of sources) {
    if (source.targetRayMode === 'transient-pointer') continue;
    if (isUsableController(source) || Boolean(source.hand)) return true;
  }
  return false;
}

/** Eye height assumed when the headset gives no floor (a `local` space starts at the head). */
export const ASSUMED_EYE_HEIGHT_M = 1.6;

export interface ReferenceSpaceChoice {
  type: 'local-floor' | 'local';
  /**
   * How far to raise the camera rig, in metres, so the made world's floor (y = 0) lands under the
   * player: 0 on `local-floor`, the assumed eye height on `local`, whose origin is the head.
   */
  rigHeight: number;
}

/**
 * The reference space to use once a session has started: `local-floor` unless the session says it
 * was not granted (a browser that does not list `enabledFeatures` is trusted to have it).
 */
export function referenceSpaceFor(enabledFeatures: readonly string[] | undefined): ReferenceSpaceChoice {
  return enabledFeatures === undefined || enabledFeatures.includes('local-floor')
    ? { type: 'local-floor', rigHeight: 0 }
    : { type: 'local', rigHeight: ASSUMED_EYE_HEIGHT_M };
}

/** A short, friendly reason a session could not start or ran into trouble. */
export function describeError(err: unknown): string {
  const name = err instanceof Error || (typeof DOMException !== 'undefined' && err instanceof DOMException) ? (err as Error).name : '';
  if (name === 'NotSupportedError') return 'This headset cannot open that mode.';
  if (name === 'SecurityError' || name === 'NotAllowedError') return 'The browser did not allow it. Try the button again.';
  if (name === 'InvalidStateError') return 'Another session is still open. Try again in a moment.';
  return 'Something went wrong. Try the button again.';
}

/** Status lines while the browser has taken the 3D graphics away and after they return. */
export const GRAPHICS_PAUSED = 'Graphics paused. They will come back in a moment.';
