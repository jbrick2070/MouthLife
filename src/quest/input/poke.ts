// Pure fingertip and controller-tip poke button state machine (Sprint D3 [H]).
// Zero three.js, zero DOM, zero per-frame heap allocations.
// Coordinates are in each button face's own local space (metres): +z points out of the face toward
// the player, z <= 0 is pushed into/behind the face, and (x, y) lies on the button face plane.
// Edge cases handled:
// - Approach from behind (z <= 0 without prior front-side arming): never triggers.
// - Resting a finger on a button: fires `justPressed` once and stays held without re-triggering.
// - Sliding between buttons: a finger that started a press owns that button until pulled back past
//   `pokeRearmM`, and neighboring buttons never arm while z <= 0.
// - Two hands at once: each hand has its own PokeState, and `combineButtonPoke` ensures one logical
//   button fires at most once while any hand holds it down.

import type { Vec3 } from '../rig';
import { TUNING } from '../tuning';

export type PokePhase = 'idle' | 'near' | 'pressed' | 'cooldown';

export interface PokeBounds {
  readonly halfW: number;
  readonly halfH: number;
  /** Maximum visual sink depth in metres (default 0.008 m). */
  readonly maxDepthM?: number;
}

export interface PokeState {
  phase: PokePhase;
  /** True only while the tip has been observed inside bounds on the front side (+z > 0). */
  armed: boolean;
  /** Last observed local z coordinate (NaN when untracked/reset). */
  prevZ: number;
  depthM: number;
}

export interface PokeStepResult {
  phase: PokePhase;
  depthM: number;
  pressed: boolean;
  justPressed: boolean;
  justReleased: boolean;
}

/** Maximum rear penetration slab where a continuous crossing from +z is accepted as a button press, metres. */
const MAX_CROSSING_BACK_M = 0.08;
const DEFAULT_PRESS_DEPTH_M = 0.008;

export function createPokeState(): PokeState {
  return {
    phase: 'idle',
    armed: false,
    prevZ: Number.NaN,
    depthM: 0,
  };
}

export function resetPokeState(state: PokeState): void {
  state.phase = 'idle';
  state.armed = false;
  state.prevZ = Number.NaN;
  state.depthM = 0;
}

export function createPokeResult(): PokeStepResult {
  return {
    phase: 'idle',
    depthM: 0,
    pressed: false,
    justPressed: false,
    justReleased: false,
  };
}

/**
 * Advances one fingertip/controller-tip poke state against a single button face.
 * Pass `out` in hot loops to avoid allocating a result object.
 */
export function pokeStep(
  state: PokeState,
  tipLocal: Readonly<Vec3> | null,
  bounds: PokeBounds,
  _dt: number,
  out: PokeStepResult = createPokeResult(),
): PokeStepResult {
  const nearM = TUNING.pokeNearM.value;
  const releaseM = TUNING.pokeReleaseM.value;
  const rearmM = TUNING.pokeRearmM.value;
  const maxDepthM = bounds.maxDepthM ?? DEFAULT_PRESS_DEPTH_M;

  out.justPressed = false;
  out.justReleased = false;

  if (!tipLocal || !Number.isFinite(tipLocal.x) || !Number.isFinite(tipLocal.y) || !Number.isFinite(tipLocal.z)) {
    if (state.phase === 'pressed') {
      out.justReleased = true;
    }
    resetPokeState(state);
    out.phase = 'idle';
    out.depthM = 0;
    out.pressed = false;
    return out;
  }

  const x = tipLocal.x;
  const y = tipLocal.y;
  const z = tipLocal.z;
  const inside = Math.abs(x) <= bounds.halfW && Math.abs(y) <= bounds.halfH;

  if (state.phase === 'pressed') {
    if (z >= releaseM || !inside) {
      out.justReleased = true;
      state.depthM = 0;
      if (z >= rearmM) {
        state.armed = inside;
        state.phase = inside && z <= nearM ? 'near' : 'idle';
      } else {
        state.armed = false;
        state.phase = 'cooldown';
      }
    } else {
      state.depthM = Math.max(0, Math.min(maxDepthM, -z));
    }
    state.prevZ = z;
    out.phase = state.phase;
    out.depthM = state.depthM;
    out.pressed = state.phase === 'pressed';
    return out;
  }

  if (state.phase === 'cooldown') {
    state.depthM = 0;
    if (z >= rearmM) {
      state.armed = inside;
      state.phase = inside && z <= nearM ? 'near' : 'idle';
    }
    state.prevZ = z;
    out.phase = state.phase;
    out.depthM = 0;
    out.pressed = false;
    return out;
  }

  // Idle or near: trigger ONLY on a crossing from the front side (prevZ > 0 -> z <= 0) while armed inside bounds.
  if (
    state.armed &&
    inside &&
    Number.isFinite(state.prevZ) &&
    state.prevZ > 0 &&
    z <= 0 &&
    z >= -MAX_CROSSING_BACK_M
  ) {
    state.phase = 'pressed';
    state.depthM = Math.max(0, Math.min(maxDepthM, -z));
    state.prevZ = z;
    out.phase = 'pressed';
    out.depthM = state.depthM;
    out.pressed = true;
    out.justPressed = true;
    return out;
  }

  // Arm only when inside the button's footprint on the front side (+z > 0).
  // Approaches from behind (z <= 0) or outside bounds never arm.
  if (inside && z > 0) {
    state.armed = true;
    state.phase = z <= nearM ? 'near' : 'idle';
  } else {
    state.armed = false;
    state.phase = 'idle';
  }
  state.depthM = 0;
  state.prevZ = z;
  out.phase = state.phase;
  out.depthM = 0;
  out.pressed = false;
  return out;
}

/**
 * Multi-button ownership & two-hand deduplication helper for a single finger/tip sliding across a
 * surface (e.g. a card's buttons or the 4 dash buttons).
 * - While a finger owns button `k`, other buttons are blocked from pressing until the finger lifts
 *   back past `pokeRearmM` (prevents accidental double-presses when sliding between buttons).
 */
export interface FingerPokeOwnership {
  /** Index of the button currently pressed/owned by this finger, or -1 if free. */
  lockedButton: number;
  /** True while waiting for the finger to clear `pokeRearmM` after releasing/sliding off. */
  needsPullback: boolean;
}

export function createFingerOwnership(): FingerPokeOwnership {
  return { lockedButton: -1, needsPullback: false };
}

export function resetFingerOwnership(own: FingerPokeOwnership): void {
  own.lockedButton = -1;
  own.needsPullback = false;
}

/**
 * Runs `pokeStep` for one button on a multi-button surface while enforcing per-finger ownership:
 * once a finger presses `buttonIndex`, other buttons on the surface are ignored until the tip
 * pulls back past `TUNING.pokeRearmM`.
 */
export function stepOwnedPoke(
  own: FingerPokeOwnership,
  buttonIndex: number,
  state: PokeState,
  tipLocal: Readonly<Vec3> | null,
  bounds: PokeBounds,
  dt: number,
  out: PokeStepResult = createPokeResult(),
): PokeStepResult {
  if (!tipLocal && own.lockedButton === buttonIndex) {
    own.lockedButton = -1;
  }
  if (tipLocal && own.lockedButton === buttonIndex && tipLocal.z >= TUNING.pokeRearmM.value) {
    own.lockedButton = -1;
  }
  const allowed = tipLocal !== null && buttonIndex >= 0 && (own.lockedButton === -1 || own.lockedButton === buttonIndex);
  pokeStep(state, allowed ? tipLocal : null, bounds, dt, out);
  if (out.justPressed) {
    own.lockedButton = buttonIndex;
  }
  return out;
}

/**
 * Combines two hands' poke states for one shared button so two hands poking the same button at
 * once never fire two actions: `justPressed` fires only on the 0 -> >=1 hands-pressed transition.
 */
export interface SharedButtonPoke {
  wasHeld: boolean;
  near: boolean;
  pressed: boolean;
  justPressed: boolean;
  justReleased: boolean;
  depthM: number;
}

export function createSharedButtonPoke(): SharedButtonPoke {
  return {
    wasHeld: false,
    near: false,
    pressed: false,
    justPressed: false,
    justReleased: false,
    depthM: 0,
  };
}

export function combineTwoHandPoke(
  shared: SharedButtonPoke,
  left: Readonly<PokeStepResult>,
  right: Readonly<PokeStepResult>,
): SharedButtonPoke {
  const held = left.pressed || right.pressed;
  shared.justPressed = held && !shared.wasHeld && (left.justPressed || right.justPressed);
  shared.justReleased = !held && shared.wasHeld;
  shared.wasHeld = held;
  shared.pressed = held;
  shared.near = !held && (left.phase === 'near' || right.phase === 'near');
  shared.depthM = Math.max(left.depthM, right.depthM);
  return shared;
}

export type PokeFinger = 'none' | 'left' | 'right';

export interface CardPokePressResult {
  finger: PokeFinger;
  buttonIndex: number;
  localX: number;
  localY: number;
  pressed: boolean;
  justPressed: boolean;
  justReleased: boolean;
  near: boolean;
  depthM: number;
}

export function createCardPokePressResult(): CardPokePressResult {
  return {
    finger: 'none',
    buttonIndex: -1,
    localX: 0,
    localY: 0,
    pressed: false,
    justPressed: false,
    justReleased: false,
    near: false,
    depthM: 0,
  };
}

export function resetCardPokePressResult(out: CardPokePressResult): void {
  out.finger = 'none';
  out.buttonIndex = -1;
  out.localX = 0;
  out.localY = 0;
  out.pressed = false;
  out.justPressed = false;
  out.justReleased = false;
  out.near = false;
  out.depthM = 0;
}

/**
 * Sprint 07: Resolves a two-hand direct poke against an overlay card with strict per-finger ownership.
 * Only a finger that both fired `justPressed` this frame and owns `hitIdx` via `lockedButton === hitIdx`
 * may claim the press. On simultaneous edges the configured `toolHand` wins. Preserves `shared` hold
 * latching until both hands release (zero allocations).
 */
export function resolveTwoHandCardPoke(
  shared: SharedButtonPoke,
  leftRes: Readonly<PokeStepResult>,
  leftOwn: Readonly<FingerPokeOwnership>,
  leftHitIdx: number,
  leftLocalX: number,
  leftLocalY: number,
  rightRes: Readonly<PokeStepResult>,
  rightOwn: Readonly<FingerPokeOwnership>,
  rightHitIdx: number,
  rightLocalX: number,
  rightLocalY: number,
  toolHand: 'left' | 'right',
  out: CardPokePressResult = createCardPokePressResult(),
): CardPokePressResult {
  combineTwoHandPoke(shared, leftRes, rightRes);
  out.pressed = shared.pressed;
  out.justReleased = shared.justReleased;
  out.near = shared.near;
  out.depthM = shared.depthM;
  out.justPressed = false;
  out.finger = 'none';
  out.buttonIndex = -1;
  out.localX = 0;
  out.localY = 0;

  if (!shared.justPressed) return out;

  const leftCanPress = leftRes.justPressed && leftHitIdx >= 0 && leftOwn.lockedButton === leftHitIdx;
  const rightCanPress = rightRes.justPressed && rightHitIdx >= 0 && rightOwn.lockedButton === rightHitIdx;
  if (!leftCanPress && !rightCanPress) return out;

  let winner: 'left' | 'right';
  if (leftCanPress && rightCanPress) winner = toolHand;
  else winner = leftCanPress ? 'left' : 'right';

  out.finger = winner;
  out.justPressed = true;
  if (winner === 'left') {
    out.buttonIndex = leftHitIdx;
    out.localX = leftLocalX;
    out.localY = leftLocalY;
  } else {
    out.buttonIndex = rightHitIdx;
    out.localX = rightLocalX;
    out.localY = rightLocalY;
  }
  return out;
}
