// How the controls lanes merge into the session's scrub (twin:
// native-apple/Sources/MouthLifeCore/Controls/ControlMerge.swift), pinned by
// tests/fixtures/controlBindings.json, merge.autoScrub.
//
// Auto-scrub ("Scrub automatically while moving", stored as scrubMode "auto"): the brush scrubs
// while the player moves. "Moving" means the final merged move: every lane applied (keys, the
// controller stick after its dead zone, the D-pad, the HUD stick, pointer steering), before the
// session clamps its length. The threshold and the strict > are the thumb stick's
// (`InputManager.setVirtualMove`).

/** A move longer than this counts as moving (compared with >). */
export const AUTO_SCRUB_MOVE_THRESHOLD = 0.06;

/** True when auto-scrub is on and the final move is long enough to count as moving. */
export function isAutoScrubbing(scrubWhileMoving: boolean, moveX: number, moveZ: number): boolean {
  return scrubWhileMoving && Math.hypot(moveX, moveZ) > AUTO_SCRUB_MOVE_THRESHOLD;
}

/**
 * The session's scrubHeld. `baseScrub`: the HUD stick, a finger or the pointer scrubbing;
 * `heldScrub`: a held scrub key or controller button. Scrub that comes from auto-scrub records care
 * warnings exactly like held scrub and touch (owner, 4 December 2026), so nothing tells the session
 * where the scrub came from.
 */
export function mergeScrub(p: {
  scrubWhileMoving: boolean;
  moveX: number;
  moveZ: number;
  baseScrub: boolean;
  heldScrub: boolean;
}): boolean {
  return p.baseScrub || p.heldScrub || isAutoScrubbing(p.scrubWhileMoving, p.moveX, p.moveZ);
}

// ---------------------------------------------------------------- the session command (§2.7, §2.8)

/** One aim point in world space. */
export interface MergeVec { x: number; z: number }

/** The command before the controls lanes: the HUD stick, the pointer, a finger on the tooth. */
export interface MergeCommand {
  moveX: number;
  moveZ: number;
  scrubHeld: boolean;
  aimWorldPos: MergeVec | null;
  fireFlossRequested: boolean;
  fireRinseRequested: boolean;
  fireDiscloseRequested: boolean;
}

/** What the mailbox hands one step (the fields the merge reads). */
export interface MergeMailbox {
  moveX: number;
  moveZ: number;
  stickX: number;
  stickZ: number;
  aimX: number;
  aimZ: number;
  aimLive: boolean;
  scrubHeld: boolean;
  scrubWhileMoving: boolean;
  flossHeld: boolean;
  surgeAuto: boolean;
  flossFire: boolean;
  flossAimSet: boolean;
  flossAimX: number;
  flossAimZ: number;
  surgeFire: boolean;
  scanFire: boolean;
}

/** Merge state kept with the step (plain values; zero on let-go). */
export interface MergeState {
  /** A held Floss zipped once: it does not zip again until released (F13). */
  zipConsumedHold: boolean;
}

export function emptyMergeState(): MergeState {
  return { zipConsumedHold: false };
}

/**
 * Merges the mailbox into the base command for one step.
 * - Movement: the digital move (keys and D-pad) wins when non-zero, then the analog stick, then the base.
 * - Scrub: base, or the mailbox's held scrub, or auto-scrub on the final move.
 * - Floss: base, or a Floss edge, or a held Floss in repeat mode (not while a zip runs, nor after a
 *   zip this hold already made). Aim: the base aim, then the pad aim (captured with the edge, or the
 *   live right stick for a repeat), else none.
 * - Surge: base, edge, or auto-fire once the session reports `surgeAutoReady` (its surgeAutoFireReady:
 *   the meter is full and filled during play, so an Overdrive run's starting full meter waits for the
 *   player's own press; owner, 4 December 2026). Without it auto-fire fires nothing. Scan: base or edge.
 */
export function mergeCommand(
  base: MergeCommand,
  mb: MergeMailbox,
  env: { probe: MergeVec; flossLength: number; zipActive: boolean; surgeAutoReady?: boolean },
  state: MergeState,
): MergeCommand {
  let moveX = base.moveX;
  let moveZ = base.moveZ;
  if (mb.moveX !== 0 || mb.moveZ !== 0) {
    moveX = mb.moveX;
    moveZ = mb.moveZ;
  } else if (mb.stickX !== 0 || mb.stickZ !== 0) {
    moveX = mb.stickX;
    moveZ = mb.stickZ;
  }
  const scrubHeld = mergeScrub({ scrubWhileMoving: mb.scrubWhileMoving, moveX, moveZ, baseScrub: base.scrubHeld, heldScrub: mb.scrubHeld });

  if (!mb.flossHeld) state.zipConsumedHold = false;
  else if (env.zipActive) state.zipConsumedHold = true;
  const repeatFire = mb.flossHeld && !env.zipActive && !state.zipConsumedHold;

  let aimWorldPos = base.aimWorldPos;
  let fireFlossRequested = base.fireFlossRequested;
  if (!base.fireFlossRequested && (mb.flossFire || repeatFire)) {
    fireFlossRequested = true;
    if (!aimWorldPos) {
      const dir = mb.flossFire && mb.flossAimSet ? { x: mb.flossAimX, z: mb.flossAimZ } : mb.aimLive ? { x: mb.aimX, z: mb.aimZ } : null;
      aimWorldPos = dir ? { x: env.probe.x + dir.x * env.flossLength, z: env.probe.z + dir.z * env.flossLength } : null;
    }
  }
  return {
    moveX,
    moveZ,
    scrubHeld,
    aimWorldPos,
    fireFlossRequested,
    fireRinseRequested: base.fireRinseRequested || mb.surgeFire || (mb.surgeAuto && env.surgeAutoReady === true),
    fireDiscloseRequested: base.fireDiscloseRequested || mb.scanFire,
  };
}
