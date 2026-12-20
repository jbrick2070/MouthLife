// Quest-side help at a gap between two teeth: steering past its mouth, and the Floss Zip prompt
// (pure: no DOM, no three.js).
//
// Why this exists: narrow interdental gaps are 0.90 u wide while HYDRA-1's hull diameter is 1.30 u
// (PROBE_RADIUS = 0.65). Driving into a gap's mouth sinks her about 0.18 u into the V-notch between the
// two flanking corners, where a diagonal push cancels out against the corner and feels stuck.
// Only the Quest move command is shaped (WorldSession and CollisionSystem are untouched, and the sim
// still makes every move), so a gap is still crossed by the Floss Zip and nothing else.

import { FLOSS_ZIP_ASSIST_ENTRY_DIST, PROBE_RADIUS, ZIP_PROMPT_RADIUS } from '../../config/gameConfig';
import { findNearestZipMouth, type ZipMouthHint } from '../../engine/physics/CollisionSystem';
import type { AABB2D, InterdentalAlleyDef, Vec2 } from '../../engine/types';
import { vrT } from '../i18n/vrText';
import { segmentClearOfWalls } from '../nav/wayfinding';

/** A wall this close beyond PROBE_RADIUS counts as touched (cartridge units). */
export const UNWEDGE_CONTACT_PAD = 0.09;
/** The slide past a narrow gap's mouth starts this close to it (cartridge units)... */
export const UNWEDGE_REACH = 1.0;
/** ...and hands back to the stick this far from it, once no corner is in the way any more. */
export const UNWEDGE_KEEP_REACH = 1.6;
/** How much of the push has to be sideways to mean "past the gap" and start the slide... */
export const UNWEDGE_SIDE_START = 0.22;
/** ...and to keep it going (a thumb's wobble round one threshold must not switch it on and off). */
export const UNWEDGE_SIDE_KEEP = 0.15;
/** A wall facing this little against the slide is beside her, not in the way. */
const UNWEDGE_CLEAR = 0.02;
/** A wall squarely across the way (the slide would gain less than this share sideways) stops the slide. */
const UNWEDGE_SQUARE = 0.2;
/** Maximum distance (cartridge units) at which pressing A glides cleanly into a faced interdental gap and zips. */
export const ZIP_GLIDE_MAX_DIST = 3.8;
/** Cosine of the largest angle (75 degrees) between the cab's forward and the gap for a glide. */
const ZIP_FACING_MIN_COS = Math.cos((75 * Math.PI) / 180);
/** Cosine of maximum heading offset (±60°) to offer a gentle Press-A glide into a gap. */
export const ZIP_GLIDE_FACING_COS = Math.cos((60 * Math.PI) / 180);

export interface UnwedgeResult {
  moveX: number;
  moveZ: number;
  /** The command was changed. */
  wedged: boolean;
}

export type ZipGuidanceKind = 'ready' | 'glide' | 'recharge' | 'approach';

export interface ZipGuidance {
  mouth: ZipMouthHint;
  kind: ZipGuidanceKind;
  prompt: string;
  /** English prompt before translation (for test hooks / goalEnglish). */
  promptEnglish?: string;
  /** Far mouth to mark with the 3D reticle when ready to zip immediately (null otherwise). */
  reticleDest: Vec2 | null;
}

/**
 * What the dash says near a gap, matching what the Floss button does there:
 * - `ready`: within the sim's own assist range (2.2 u), whichever way the cab faces: Floss zips.
 * - `glide`: 2.2 to 3.8 u, facing the gap within 60 degrees with a clear way to it: Floss glides in and zips.
 * - `recharge`: either of those while the floss is still winding back.
 * - `approach`: a narrow gap within 2.9 u that Floss does not reach from here.
 * Nothing while she zips or is being knocked back (the sim refuses a zip then).
 */
export function zipGuidanceFor(
  probePos: Vec2,
  cabHeadingRad: number,
  alleys: readonly InterdentalAlleyDef[],
  solidWalls: readonly AABB2D[],
  flossCooldown: number,
  zipping: boolean,
  knockedBack = false,
  flossButton = 'A',
): ZipGuidance | null {
  if (zipping || knockedBack || alleys.length === 0) return null;
  const searchRadius = Math.max(ZIP_GLIDE_MAX_DIST, ZIP_PROMPT_RADIUS, FLOSS_ZIP_ASSIST_ENTRY_DIST);
  const mouth = findNearestZipMouth(probePos, alleys, solidWalls, searchRadius);
  if (!mouth) return null;

  const toAlleyX = mouth.exit.x - mouth.entry.x;
  const toAlleyZ = mouth.exit.z - mouth.entry.z;
  const alleyLen = Math.hypot(toAlleyX, toAlleyZ);
  if (alleyLen < 1e-5) return null;
  const d = mouth.distToEntry;

  if (d <= FLOSS_ZIP_ASSIST_ENTRY_DIST) {
    if (flossCooldown > 0) return recharging(mouth);
    const hands = flossButton === 'Quick pinch';
    return {
      mouth,
      kind: 'ready',
      prompt: hands ? vrT('Quick pinch to Floss Zip!') : vrT('Press {0} to Floss Zip!', flossButton),
      promptEnglish: hands ? 'Quick pinch to Floss Zip!' : `Press ${flossButton} to Floss Zip!`,
      reticleDest: { x: mouth.exit.x, z: mouth.exit.z },
    };
  }

  if (d <= ZIP_GLIDE_MAX_DIST) {
    const alleyUX = toAlleyX / alleyLen;
    const alleyUZ = toAlleyZ / alleyLen;
    const headX = Math.cos(cabHeadingRad);
    const headZ = Math.sin(cabHeadingRad);
    const facingMouth = ((mouth.entry.x - probePos.x) * headX + (mouth.entry.z - probePos.z) * headZ) / d;
    const facingAlley = alleyUX * headX + alleyUZ * headZ;
    const approachX = mouth.entry.x - 0.75 * alleyUX;
    const approachZ = mouth.entry.z - 0.75 * alleyUZ;
    if (
      facingMouth >= ZIP_GLIDE_FACING_COS &&
      facingAlley >= ZIP_FACING_MIN_COS &&
      segmentClearOfWalls(probePos.x, probePos.z, approachX, approachZ, solidWalls, PROBE_RADIUS * 0.88)
    ) {
      if (flossCooldown > 0) return recharging(mouth);
      const hands = flossButton === 'Quick pinch';
      return {
        mouth,
        kind: 'glide',
        prompt: hands ? vrT('Quick pinch to glide into the gap') : vrT('Press {0} to glide into the gap', flossButton),
        promptEnglish: hands ? 'Quick pinch to glide into the gap' : `Press ${flossButton} to glide into the gap`,
        reticleDest: null,
      };
    }
  }

  if (mouth.blockedToWalking && d <= ZIP_PROMPT_RADIUS) {
    return {
      mouth,
      kind: 'approach',
      prompt: vrT('Narrow gap — face the glowing gap'),
      promptEnglish: 'Narrow gap — face the glowing gap',
      reticleDest: null,
    };
  }
  return null;
}

function recharging(mouth: ZipMouthHint): ZipGuidance {
  return {
    mouth,
    kind: 'recharge',
    prompt: vrT('Floss recharging…'),
    promptEnglish: 'Floss recharging…',
    reticleDest: null,
  };
}

/**
 * Takes a diagonal push past a narrow gap's mouth instead of letting it wedge HYDRA-1 in the notch.
 *
 * While she touches the teeth there and the stick leans sideways, the part of the push that goes into the
 * gap is dropped and the rest follows the wall, round the far corner when she already sits in the notch.
 * So she only ever moves the way the stick leans, and never back: an earlier version pushed her out along
 * the walls' normals in every inside corner, the stick drove her in again, and the cab shook for as long
 * as it was held. Anywhere but at a mouth the stick's own command is left alone.
 * Allocates nothing.
 */
export class CabUnwedgeAssist {
  /** Which way past the mouth she is sliding (along `mouth`'s sideways axis), or 0. */
  private side: -1 | 0 | 1 = 0;
  private mouthX = 0;
  private mouthZ = 0;
  private readonly result: UnwedgeResult = { moveX: 0, moveZ: 0, wedged: false };

  reset(): void {
    this.side = 0;
  }

  /**
   * Shapes one step's move command before `session.step()`. `mouth` is the nearest gap mouth
   * (ZipGuidance.mouth), or null. Returns a reused result (do not retain it across steps).
   */
  shapeCommand(pos: Vec2, moveX: number, moveZ: number, walls: readonly AABB2D[], mouth: ZipMouthHint | null): UnwedgeResult {
    const out = this.result;
    out.moveX = moveX;
    out.moveZ = moveZ;
    out.wedged = false;

    const cmdLen = Math.hypot(moveX, moveZ);
    if (!mouth || !mouth.blockedToWalking || cmdLen < 0.08) return this.leave(out);
    if (mouth.entry.x !== this.mouthX || mouth.entry.z !== this.mouthZ) {
      this.side = 0;
      this.mouthX = mouth.entry.x;
      this.mouthZ = mouth.entry.z;
    }
    const relX = pos.x - mouth.entry.x;
    const relZ = pos.z - mouth.entry.z;
    const ax = mouth.exit.x - mouth.entry.x;
    const az = mouth.exit.z - mouth.entry.z;
    const len = Math.hypot(ax, az);
    const away = Math.hypot(relX, relZ);
    if (len < 1e-5 || (this.side === 0 && away > UNWEDGE_REACH)) return this.leave(out);
    // Into the gap, and sideways across its mouth.
    const inX = ax / len;
    const inZ = az / len;
    const sideX = -inZ;
    const sideZ = inX;
    if (moveX * inX + moveZ * inZ <= 0) return this.leave(out);
    const lateral = moveX * sideX + moveZ * sideZ;
    const dir: -1 | 1 = lateral >= 0 ? 1 : -1;
    const share = Math.abs(lateral) / cmdLen;
    if (share < (this.side === dir ? UNWEDGE_SIDE_KEEP : UNWEDGE_SIDE_START)) return this.leave(out);
    // The touched wall most squarely in the way, going sideways.
    const goX = sideX * dir;
    const goZ = sideZ * dir;
    let touching = false;
    let blockDot = 0;
    let nx = 0;
    let nz = 0;
    const reach = PROBE_RADIUS + UNWEDGE_CONTACT_PAD;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const dx = pos.x - Math.max(w.minX, Math.min(pos.x, w.maxX));
      const dz = pos.z - Math.max(w.minZ, Math.min(pos.z, w.maxZ));
      const dSq = dx * dx + dz * dz;
      if (dSq >= reach * reach || dSq < 1e-9) continue;
      touching = true;
      const inv = 1 / Math.sqrt(dSq);
      const dot = (dx * goX + dz * goZ) * inv;
      if (dot < blockDot) {
        blockDot = dot;
        nx = dx * inv;
        nz = dz * inv;
      }
    }
    if (this.side !== dir && !touching) return this.leave(out);
    if (away > UNWEDGE_KEEP_REACH && blockDot > -UNWEDGE_CLEAR) return this.leave(out);
    this.side = dir;

    const speed = Math.abs(lateral);
    let tx = goX;
    let tz = goZ;
    if (blockDot < 0) {
      // Along that wall's face: what is left of "sideways" once the part into the wall is taken out.
      const along = Math.sqrt(Math.max(0, 1 - blockDot * blockDot));
      if (along >= UNWEDGE_SQUARE) {
        tx = (goX - nx * blockDot) / along;
        tz = (goZ - nz * blockDot) / along;
      }
    }
    out.moveX = tx * speed;
    out.moveZ = tz * speed;
    out.wedged = true;
    return out;
  }

  private leave(out: UnwedgeResult): UnwedgeResult {
    this.side = 0;
    return out;
  }
}
