// The Press-A glide into a gap (pure, allocates nothing per step, never turns the cab).
// When the player presses A facing a gap 2.2 to 3.8 u away (the `glide` prompt), this shapes only the
// Quest move command: it drives onto the gap's centreline at the player's own speed, from the same
// start ramp as the stick, and fires the ordinary Floss Zip once inside ZIP_GLIDE_TRIGGER_DIST.
// The sim's own rules make every move. A new push against the glide, turning away (> 75 degrees), a
// knock-back, a card opening or the safety timeout stops it.

import { FLOSS_LENGTH } from '../../config/gameConfig';
import { segmentsIntersect2D, type ZipMouthHint } from '../../engine/physics/CollisionSystem';
import { distancePointToSegmentSq2D } from '../../engine/surface/OralSurfaceGrid';
import type { Vec2 } from '../../engine/types';
import { DriveRamp } from '../input/mapping';

/** Distance from the gap's mouth at which the glide fires the Floss Zip (inside the sim's 2.2 u range). */
export const ZIP_GLIDE_TRIGGER_DIST = 2.0;
/** Lateral centerline alignment weight so HYDRA-1 never clips a flanking corner. */
export const ZIP_GLIDE_CENTERLINE_WEIGHT = 0.35;
/** Hard safety timeout (seconds): twice what the longest glide takes at Gentle through acid. */
export const ZIP_GLIDE_TIMEOUT_SEC = 2.0;
/** A push opposes the glide when its direction falls below this cosine from the way to the mouth... */
export const ZIP_GLIDE_COUNTER_DOT = 0.3;
/** ...and it is at least this share of the player's full speed. */
export const ZIP_GLIDE_COUNTER_PUSH = 0.35;
/** The stick still counts as the push held when A went down while it stays within 35 degrees of it. */
const SAME_PUSH_COS = Math.cos((35 * Math.PI) / 180);
/** Cancel if player turns the cab more than ±75° away from the mouth. */
const ZIP_GLIDE_CONE_COS = Math.cos((75 * Math.PI) / 180);

export interface ZipGlideTargetCheck {
  readonly sucroseCrystals: readonly { readonly intact: boolean; readonly pos: Vec2 }[];
  readonly bridges: readonly { readonly intact: boolean; readonly a: Vec2; readonly b: Vec2 }[];
}

const rayEndScratch: Vec2 = { x: 0, z: 0 };

/**
 * Matches WorldSession.fireFlossActuator's exact check so a player intentionally aiming their controller ray
 * at an intact sucrose crystal or biofilm bridge near a gap slices that target instead of gliding.
 */
export function isAimingAtOtherFlossTarget(
  probePos: Vec2,
  aimWorldPos: Readonly<Vec2> | null,
  targets: ZipGlideTargetCheck,
): boolean {
  if (!aimWorldPos) return false;
  const dx = aimWorldPos.x - probePos.x;
  const dz = aimWorldPos.z - probePos.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.25) return false;
  const endX = probePos.x + (dx / len) * FLOSS_LENGTH;
  const endZ = probePos.z + (dz / len) * FLOSS_LENGTH;
  rayEndScratch.x = endX;
  rayEndScratch.z = endZ;

  for (let i = 0; i < targets.sucroseCrystals.length; i++) {
    const c = targets.sucroseCrystals[i];
    if (!c.intact) continue;
    if (distancePointToSegmentSq2D(c.pos.x, c.pos.z, probePos.x, probePos.z, endX, endZ) <= 0.85) {
      return true;
    }
  }
  for (let i = 0; i < targets.bridges.length; i++) {
    const b = targets.bridges[i];
    if (!b.intact) continue;
    if (
      segmentsIntersect2D(probePos, rayEndScratch, b.a, b.b) ||
      distancePointToSegmentSq2D(
        (b.a.x + b.b.x) * 0.5,
        (b.a.z + b.b.z) * 0.5,
        probePos.x,
        probePos.z,
        endX,
        endZ,
      ) <= 0.65
    ) {
      return true;
    }
  }
  return false;
}

export interface ZipGlideStepInput {
  dt: number;
  probePos: Vec2;
  cabHeadingRad: number;
  /** The player's own move command this step. */
  playerMoveX: number;
  playerMoveZ: number;
  /** The command length that drives at the player's chosen speed (Gentle, Cruise or Full). */
  maxMove: number;
  flossCooldown: number;
  zipping: boolean;
  knockedBack: boolean;
}

export interface ZipGlideStepResult {
  /** True while glide is overriding movement (or firing on this step). */
  active: boolean;
  moveX: number;
  moveZ: number;
  /** True on the single step when HYDRA-1 reaches `<= ZIP_GLIDE_TRIGGER_DIST` with cooldown 0. */
  fireZip: boolean;
  aimX: number;
  aimZ: number;
}

export class ZipApproachAssist {
  private active = false;
  private elapsedSec = 0;
  private entryX = 0;
  private entryZ = 0;
  private exitX = 0;
  private exitZ = 0;
  private alleyUX = 1;
  private alleyUZ = 0;
  /** The push held when A went down (unit), until the stick is let go or turned. */
  private heldX = 0;
  private heldZ = 0;
  private held = false;
  private readonly ramp = new DriveRamp();
  private readonly out: ZipGlideStepResult = { active: false, moveX: 0, moveZ: 0, fireZip: false, aimX: 0, aimZ: 0 };

  get isActive(): boolean {
    return this.active;
  }

  /**
   * Starts a glide toward `mouth.entry`, firing a Floss Zip to `mouth.exit` at `<= 2.0 u`.
   * `moveX`, `moveZ`: the move command on the step that took the press (a stick already held, whichever
   * way, is not a change of mind). `rampLevel`: how far up to speed she is already (0 at rest, 1 at speed).
   */
  begin(mouth: ZipMouthHint, moveX = 0, moveZ = 0, rampLevel = 0): boolean {
    const vx = mouth.exit.x - mouth.entry.x;
    const vz = mouth.exit.z - mouth.entry.z;
    const len = Math.hypot(vx, vz);
    if (len < 1e-5) return false;
    this.entryX = mouth.entry.x;
    this.entryZ = mouth.entry.z;
    this.exitX = mouth.exit.x;
    this.exitZ = mouth.exit.z;
    this.alleyUX = vx / len;
    this.alleyUZ = vz / len;
    const push = Math.hypot(moveX, moveZ);
    this.held = push > 1e-3;
    this.heldX = this.held ? moveX / push : 0;
    this.heldZ = this.held ? moveZ / push : 0;
    this.ramp.level = Math.max(0, Math.min(1, rampLevel));
    this.elapsedSec = 0;
    this.active = true;
    return true;
  }

  cancel(): void {
    this.active = false;
    this.elapsedSec = 0;
    this.ramp.stop();
  }

  /**
   * Advances the active glide by one fixed step. Returns a reused scratch object (do not retain across steps).
   */
  step(input: ZipGlideStepInput): ZipGlideStepResult {
    const out = this.out;
    out.active = false;
    out.moveX = 0;
    out.moveZ = 0;
    out.fireZip = false;

    if (!this.active) return out;
    this.elapsedSec += Math.max(0, input.dt);
    if (input.zipping || input.knockedBack || this.elapsedSec > ZIP_GLIDE_TIMEOUT_SEC) {
      this.cancel();
      return out;
    }

    const toEntryX = this.entryX - input.probePos.x;
    const toEntryZ = this.entryZ - input.probePos.z;
    const dist = Math.hypot(toEntryX, toEntryZ);
    const toDirX = dist > 1e-5 ? toEntryX / dist : this.alleyUX;
    const toDirZ = dist > 1e-5 ? toEntryZ / dist : this.alleyUZ;

    // Turned away from the gap, or pushing the stick against the glide: the player wants something else.
    const facing = toDirX * Math.cos(input.cabHeadingRad) + toDirZ * Math.sin(input.cabHeadingRad);
    if ((facing < ZIP_GLIDE_CONE_COS && dist > 1.35) || this.opposed(input, toDirX, toDirZ)) {
      this.cancel();
      return out;
    }

    // Reached guaranteed zip range (<= 2.0 u < 2.2 u): fire zip once cooldown is ready!
    if (dist <= ZIP_GLIDE_TRIGGER_DIST) {
      out.active = true;
      if (input.flossCooldown <= 0) {
        out.fireZip = true;
        out.aimX = this.exitX;
        out.aimZ = this.exitZ;
        this.cancel();
      }
      // Else the cooldown is still ticking within the timeout: hold at the mouth until it is ready.
      return out;
    }

    // Blend direct pull to entry mouth with a gentle lateral pull onto the alley centerline.
    // Signed lateral offset of probe from the alley centerline:
    const perpX = -this.alleyUZ;
    const perpZ = this.alleyUX;
    const lateral = -(toEntryX * perpX + toEntryZ * perpZ);
    const centerPull = Math.max(-1, Math.min(1, -lateral)) * ZIP_GLIDE_CENTERLINE_WEIGHT;
    let gx = toDirX + perpX * centerPull;
    let gz = toDirZ + perpZ * centerPull;
    const gLen = Math.hypot(gx, gz);
    if (gLen > 1e-5) {
      gx /= gLen;
      gz /= gLen;
    } else {
      gx = toDirX;
      gz = toDirZ;
    }
    const speed = Math.max(0, Math.min(1, input.maxMove)) * this.ramp.step(true, input.dt);
    out.active = true;
    out.moveX = gx * speed;
    out.moveZ = gz * speed;
    return out;
  }

  /** Whether the stick now pushes against the glide, other than the push already held at the press. */
  private opposed(input: ZipGlideStepInput, toDirX: number, toDirZ: number): boolean {
    const push = Math.hypot(input.playerMoveX, input.playerMoveZ);
    const ux = push > 1e-3 ? input.playerMoveX / push : 0;
    const uz = push > 1e-3 ? input.playerMoveZ / push : 0;
    if (this.held && ux * this.heldX + uz * this.heldZ < SAME_PUSH_COS) this.held = false;
    if (this.held || push <= ZIP_GLIDE_COUNTER_PUSH * input.maxMove) return false;
    return ux * toDirX + uz * toDirZ < ZIP_GLIDE_COUNTER_DOT;
  }
}
