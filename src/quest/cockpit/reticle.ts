// The cab's floss reticle (docs/quest-cockpit.md §3): where a controller-aimed Floss Zip would land.
// Deliberate pointing is the right controller's ray meeting the street (crown enamel or an alley floor)
// within AIM_REACH_M, with nothing in the way: a crown's hill or a contact wall that the ray meets
// first blocks it, so the aim never passes through either. That street point turns the boom at rest.
//
// The reticle shows only when pressing A now would zip along that aim, exactly as the sim decides its
// first choice: the exported `tryStartCapillaryZip` from HYDRA-1's position toward the aim point with
// the sim's own assist angle, entry distance and wall list (WorldSession.fireFlossActuator's first
// call). It marks the zip's far mouth. With no reticle a floss press carries no aim point, so the sim's
// smart aim decides (Q6 adds a smart-aim reticle through a reviewed read-only accessor); a press never
// reaches the sim's travel-heading or nearest-mouth fallbacks with an aim the marker did not show.
// The press latches the aim and destination it was pressed on, and the step that takes it fires from
// exactly the reticle's pose (flossStepCommand), so the zip lands where the marker showed.
// Pure (the sim's terrain sampler and wall boxes, no three.js), so vitest can check it.

import { FLOSS_ZIP_ASSIST_ANGLE_RAD, FLOSS_ZIP_ASSIST_ENTRY_DIST } from '../../config/gameConfig';
import { buildAlleyWalls, sampleTerrainHeight, tryStartCapillaryZip } from '../../engine/physics/CollisionSystem';
import { distancePointToSegmentSq2D } from '../../engine/surface/OralSurfaceGrid';
import type { SessionInputCommand } from '../../engine/sim/WorldSession';
import type { AABB2D, WorldCartridge } from '../../engine/types';
import type { Vec3 } from '../rig';

/** Deliberate pointing reaches this far along the controller's ray, metres. */
export const AIM_REACH_M = 6;
/** A street point closer than this to HYDRA-1 (units) gives no direction, so it is no aim. */
export const AIM_MIN_FROM_PROBE = 0.5;
/** The ray is stepped this finely over the terrain (units) before the hit is refined. */
const MARCH_STEP = 0.04;
/** A contact wall's sculpted ridge rises this far above the terrain at its middle (CartridgeMeshBuilder's ridge). */
const RIDGE_TOP = 2.1;

export interface AimRay {
  origin: Vec3;
  /** Unit direction. */
  direction: Vec3;
}

export interface StreetHit {
  point: Vec3;
  /** Units along the ray. */
  distance: number;
  /** What the ray met first: the street, a contact wall, or ground that is not street (the gum's side). */
  kind: 'street' | 'wall' | 'off-street';
}

/** The walls a ray can meet: the cartridge's contact walls and its alleys' side walls (as the stage builds them). */
export function aimWalls(cartridge: WorldCartridge): AABB2D[] {
  return [...cartridge.wallBoxes, ...buildAlleyWalls(cartridge)];
}

function insidePlayable(cartridge: WorldCartridge, x: number, z: number): boolean {
  if (cartridge.playableMaskBoxes.length === 0) return x >= 0 && z >= 0 && x <= cartridge.worldWidth && z <= cartridge.worldDepth;
  return cartridge.playableMaskBoxes.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
}

function inAlley(cartridge: WorldCartridge, x: number, z: number): boolean {
  return cartridge.interdentalAlleys.some((a) => distancePointToSegmentSq2D(x, z, a.endpointA.x, a.endpointA.z, a.endpointB.x, a.endpointB.z) <= (a.width * 0.5) ** 2);
}

/** Where a ray enters a wall's ridge (a box from below the board to RIDGE_TOP over its terrain), or Infinity. */
function wallEntry(cartridge: WorldCartridge, w: AABB2D, ray: AimRay): number {
  const top = sampleTerrainHeight(cartridge, (w.minX + w.maxX) / 2, (w.minZ + w.maxZ) / 2) + RIDGE_TOP;
  const lo = [w.minX, -10, w.minZ];
  const hi = [w.maxX, top, w.maxZ];
  const o = [ray.origin.x, ray.origin.y, ray.origin.z];
  const d = [ray.direction.x, ray.direction.y, ray.direction.z];
  let t0 = 0;
  let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      if (o[i] < lo[i] || o[i] > hi[i]) return Infinity;
      continue;
    }
    let a = (lo[i] - o[i]) / d[i];
    let b = (hi[i] - o[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return Infinity;
  }
  return t0;
}

/**
 * The first thing the ray meets within `maxDist` units: the terrain (the sim's own sampler) or a
 * contact wall. Null when it meets nothing that close.
 */
export function streetHit(cartridge: WorldCartridge, walls: readonly AABB2D[], ray: AimRay, maxDist: number): StreetHit | null {
  const at = (t: number): Vec3 => ({ x: ray.origin.x + ray.direction.x * t, y: ray.origin.y + ray.direction.y * t, z: ray.origin.z + ray.direction.z * t });
  const below = (t: number) => {
    const p = at(t);
    return p.y <= sampleTerrainHeight(cartridge, p.x, p.z);
  };
  let ground = Infinity;
  if (!below(0)) {
    for (let t = MARCH_STEP; t <= maxDist + MARCH_STEP; t += MARCH_STEP) {
      if (below(t)) {
        // Refine between the last step above and this one.
        let lo = t - MARCH_STEP;
        let hi = t;
        for (let i = 0; i < 20; i++) {
          const mid = (lo + hi) / 2;
          if (below(mid)) hi = mid;
          else lo = mid;
        }
        ground = hi;
        break;
      }
    }
  }
  let wall = Infinity;
  for (const w of walls) wall = Math.min(wall, wallEntry(cartridge, w, ray));
  const t = Math.min(ground, wall);
  if (!(t <= maxDist)) return null;
  const point = at(t);
  if (wall <= ground) return { point, distance: t, kind: 'wall' };
  return { point, distance: t, kind: insidePlayable(cartridge, point.x, point.z) || inAlley(cartridge, point.x, point.z) ? 'street' : 'off-street' };
}

export type ReticleReason = 'shown' | 'no-ray' | 'out-of-range' | 'blocked' | 'off-street' | 'too-close' | 'cooldown' | 'zipping' | 'no-zip';

export interface Reticle {
  /** The reticle is drawn (pressing A now zips to `dest`). */
  shown: boolean;
  /** Why it is or is not. */
  reason: ReticleReason;
  /** The deliberate aim point on the street (turns the boom at rest), or null. */
  aim: { x: number; z: number } | null;
  /** The zip's far mouth, when shown. */
  dest: { x: number; z: number } | null;
  /** What the ray met first, if anything within reach. */
  hit: StreetHit | null;
}

export interface ReticleInput {
  cartridge: WorldCartridge;
  walls: readonly AABB2D[];
  /** The right controller's ray in cartridge units, or null. */
  ray: AimRay | null;
  /** AIM_REACH_M in cartridge units at the cab's scale. */
  reach: number;
  /** HYDRA-1 (the sim's pose). */
  probe: { x: number; z: number };
  flossCooldown: number;
  zipping: boolean;
}

/** The reticle for this frame (see the top of this file). */
export function reticleFor(r: ReticleInput): Reticle {
  const none = (reason: ReticleReason, hit: StreetHit | null = null, aim: Reticle['aim'] = null): Reticle => ({ shown: false, reason, aim, dest: null, hit });
  if (!r.ray) return none('no-ray');
  const hit = streetHit(r.cartridge, r.walls, r.ray, r.reach);
  if (!hit) return none('out-of-range');
  if (hit.kind === 'wall') return none('blocked', hit);
  if (hit.kind === 'off-street') return none('off-street', hit);
  const dx = hit.point.x - r.probe.x;
  const dz = hit.point.z - r.probe.z;
  const len = Math.hypot(dx, dz);
  if (len < AIM_MIN_FROM_PROBE) return none('too-close', hit);
  const aim = { x: hit.point.x, z: hit.point.z };
  if (r.zipping) return none('zipping', hit, aim);
  if (r.flossCooldown > 0) return none('cooldown', hit, aim);
  const zip = tryStartCapillaryZip(r.probe, { x: dx / len, z: dz / len }, r.cartridge.interdentalAlleys, r.cartridge.wallBoxes, FLOSS_ZIP_ASSIST_ANGLE_RAD, FLOSS_ZIP_ASSIST_ENTRY_DIST);
  if (!zip) return none('no-zip', hit, aim);
  return { shown: true, reason: 'shown', aim, dest: { x: zip.zip.to.x, z: zip.zip.to.z }, hit };
}

/**
 * The step that takes a floss press (docs/quest-cockpit.md §3). In the cab a press carries an aim only
 * when the reticle showed a zip, and QuestInput latches that aim with the reticle's destination on the
 * frame A went down. That reticle was worked out from HYDRA-1's pose as it stands at the start of this
 * step (no step runs between the reticle and the press being taken), but the sim fires the floss after
 * it moves HYDRA-1 within a step, and at Full that move can carry it across the assist's entry distance
 * or angle. So the step that fires holds still (no move: it starts a zip, and the cab blinks to the far
 * mouth anyway), and fires from exactly the reticle's pose. It keeps the aim only when the sim's first
 * choice from that pose lands on the latched destination; if not (knocked back by a germ, so HYDRA-1
 * moves anyway, or on cooldown, or zipping) the aim is dropped and the sim's smart aim decides, as for
 * a press with no reticle. `kept` is null when the step fires no aimed floss press.
 */
export function flossStepCommand(
  cmd: SessionInputCommand,
  latchedDest: { x: number; z: number } | null,
  s: { cartridge: WorldCartridge; probe: { x: number; z: number }; flossCooldown: number; zipping: boolean; knockedBack: boolean },
): { command: SessionInputCommand; kept: boolean | null } {
  if (!cmd.fireFlossRequested || !cmd.aimWorldPos || !latchedDest) return { command: cmd, kept: null };
  if (zipsTo(cmd.aimWorldPos, latchedDest, s)) return { command: { ...cmd, moveX: 0, moveZ: 0 }, kept: true };
  return { command: { ...cmd, aimWorldPos: null }, kept: false };
}

function zipsTo(aim: { x: number; z: number }, dest: { x: number; z: number }, s: { cartridge: WorldCartridge; probe: { x: number; z: number }; flossCooldown: number; zipping: boolean; knockedBack: boolean }): boolean {
  if (s.knockedBack || s.zipping || s.flossCooldown > 0) return false;
  const dx = aim.x - s.probe.x;
  const dz = aim.z - s.probe.z;
  const len = Math.hypot(dx, dz);
  // The sim turns an aim this close into its travel heading (fireFlossActuator); the reticle never shows one.
  if (len < AIM_MIN_FROM_PROBE) return false;
  const zip = tryStartCapillaryZip(s.probe, { x: dx / len, z: dz / len }, s.cartridge.interdentalAlleys, s.cartridge.wallBoxes, FLOSS_ZIP_ASSIST_ANGLE_RAD, FLOSS_ZIP_ASSIST_ENTRY_DIST);
  return !!zip && zip.zip.to.x === dest.x && zip.zip.to.z === dest.z;
}
