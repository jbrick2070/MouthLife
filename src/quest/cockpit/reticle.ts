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
import { countAlloc } from '../allocCount';
import type { Vec3 } from '../rig';
import type { ZipGuidance } from './unwedge';

const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === '1';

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

export interface AimWall extends AABB2D {
  /** Pre-sampled ridge top height (`sampleTerrainHeight(mid) + RIDGE_TOP`), computed once by `aimWalls()`. */
  readonly ridgeTop?: number;
}

/** The walls a ray can meet: the cartridge's contact walls and its alleys' side walls (as the stage builds them). */
export function aimWalls(cartridge: WorldCartridge): AimWall[] {
  const raw = [...cartridge.wallBoxes, ...buildAlleyWalls(cartridge)];
  return raw.map((w) => ({
    ...w,
    ridgeTop: sampleTerrainHeight(cartridge, (w.minX + w.maxX) * 0.5, (w.minZ + w.maxZ) * 0.5) + RIDGE_TOP,
  }));
}

function insidePlayable(cartridge: WorldCartridge, x: number, z: number): boolean {
  const boxes = cartridge.playableMaskBoxes;
  if (boxes.length === 0) return x >= 0 && z >= 0 && x <= cartridge.worldWidth && z <= cartridge.worldDepth;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true;
  }
  return false;
}

function inAlley(cartridge: WorldCartridge, x: number, z: number): boolean {
  const alleys = cartridge.interdentalAlleys;
  for (let i = 0; i < alleys.length; i++) {
    const a = alleys[i];
    const hw = a.width * 0.5;
    if (distancePointToSegmentSq2D(x, z, a.endpointA.x, a.endpointA.z, a.endpointB.x, a.endpointB.z) <= hw * hw) {
      return true;
    }
  }
  return false;
}

/** Where a ray enters a wall's ridge (a box from below the board to RIDGE_TOP over its terrain), or Infinity. */
function wallEntry(
  cartridge: WorldCartridge,
  w: AimWall,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
): number {
  const top =
    w.ridgeTop !== undefined
      ? w.ridgeTop
      : sampleTerrainHeight(cartridge, (w.minX + w.maxX) * 0.5, (w.minZ + w.maxZ) * 0.5) + RIDGE_TOP;
  let t0 = 0;
  let t1 = Infinity;

  // X slab
  if (Math.abs(dx) < 1e-12) {
    if (ox < w.minX || ox > w.maxX) return Infinity;
  } else {
    let a = (w.minX - ox) / dx;
    let b = (w.maxX - ox) / dx;
    if (a > b) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return Infinity;
  }

  // Y slab
  if (Math.abs(dy) < 1e-12) {
    if (oy < -10 || oy > top) return Infinity;
  } else {
    let a = (-10 - oy) / dy;
    let b = (top - oy) / dy;
    if (a > b) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return Infinity;
  }

  // Z slab
  if (Math.abs(dz) < 1e-12) {
    if (oz < w.minZ || oz > w.maxZ) return Infinity;
  } else {
    let a = (w.minZ - oz) / dz;
    let b = (w.maxZ - oz) / dz;
    if (a > b) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return Infinity;
  }

  return t0;
}

/**
 * The first thing the ray meets within `maxDist` units: the terrain (the sim's own sampler) or a
 * contact wall. Null when it meets nothing that close. Writes into `out` when provided (zero allocations).
 */
export function streetHit(
  cartridge: WorldCartridge,
  walls: readonly AimWall[],
  ray: AimRay,
  maxDist: number,
  out?: StreetHit,
): StreetHit | null {
  const ox = ray.origin.x;
  const oy = ray.origin.y;
  const oz = ray.origin.z;
  const dx = ray.direction.x;
  const dy = ray.direction.y;
  const dz = ray.direction.z;

  let ground = Infinity;
  if (!(oy <= sampleTerrainHeight(cartridge, ox, oz))) {
    const limit = maxDist + MARCH_STEP;
    for (let t = MARCH_STEP; t <= limit; t += MARCH_STEP) {
      if (oy + dy * t <= sampleTerrainHeight(cartridge, ox + dx * t, oz + dz * t)) {
        // Refine between the last step above and this one.
        let lo = t - MARCH_STEP;
        let hi = t;
        for (let i = 0; i < 20; i++) {
          const mid = (lo + hi) * 0.5;
          if (oy + dy * mid <= sampleTerrainHeight(cartridge, ox + dx * mid, oz + dz * mid)) hi = mid;
          else lo = mid;
        }
        ground = hi;
        break;
      }
    }
  }
  let wall = Infinity;
  for (let i = 0; i < walls.length; i++) {
    const e = wallEntry(cartridge, walls[i], ox, oy, oz, dx, dy, dz);
    if (e < wall) wall = e;
  }
  const t = ground < wall ? ground : wall;
  if (!(t <= maxDist)) return null;
  const px = ox + dx * t;
  const py = oy + dy * t;
  const pz = oz + dz * t;
  const kind: StreetHit['kind'] =
    wall <= ground
      ? 'wall'
      : insidePlayable(cartridge, px, pz) || inAlley(cartridge, px, pz)
        ? 'street'
        : 'off-street';
  if (out) {
    out.point.x = px;
    out.point.y = py;
    out.point.z = pz;
    out.distance = t;
    out.kind = kind;
    return out;
  }
  if (TEST_HOOKS) countAlloc('streetHit');
  return { point: { x: px, y: py, z: pz }, distance: t, kind };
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

/** Pre-allocated scratch buffers so `reticleFor(input, scratch)` allocates nothing per frame. */
export interface ReticleScratch extends Reticle {
  readonly aimBuf: { x: number; z: number };
  readonly destBuf: { x: number; z: number };
  readonly hitBuf: StreetHit;
}

export function createReticleScratch(): ReticleScratch {
  return {
    shown: false,
    reason: 'no-ray',
    aim: null,
    dest: null,
    hit: null,
    aimBuf: { x: 0, z: 0 },
    destBuf: { x: 0, z: 0 },
    hitBuf: { point: { x: 0, y: 0, z: 0 }, distance: 0, kind: 'street' },
  };
}

export interface ReticleInput {
  cartridge: WorldCartridge;
  walls: readonly AimWall[];
  /** The right controller's ray in cartridge units, or null. */
  ray: AimRay | null;
  /** AIM_REACH_M in cartridge units at the cab's scale. */
  reach: number;
  /** HYDRA-1 (the sim's pose). */
  probe: { x: number; z: number };
  flossCooldown: number;
  zipping: boolean;
}

const zipDirScratch = { x: 0, z: 0 };

function finishReticle(
  out: ReticleScratch | undefined,
  shown: boolean,
  reason: ReticleReason,
  aim: { x: number; z: number } | null,
  dest: { x: number; z: number } | null,
  hit: StreetHit | null,
): Reticle {
  if (out) {
    out.shown = shown;
    out.reason = reason;
    out.aim = aim;
    out.dest = dest;
    out.hit = hit;
    return out;
  }
  if (TEST_HOOKS) countAlloc('reticleFor');
  return { shown, reason, aim, dest, hit };
}

/** The reticle for this frame (see the top of this file). Fills `out` when provided (zero allocations). */
export function reticleFor(r: ReticleInput, out?: ReticleScratch): Reticle {
  if (!r.ray) return finishReticle(out, false, 'no-ray', null, null, null);
  const hit = streetHit(r.cartridge, r.walls, r.ray, r.reach, out ? out.hitBuf : undefined);
  if (!hit) return finishReticle(out, false, 'out-of-range', null, null, null);
  if (hit.kind === 'wall') return finishReticle(out, false, 'blocked', null, null, hit);
  if (hit.kind === 'off-street') return finishReticle(out, false, 'off-street', null, null, hit);
  const dx = hit.point.x - r.probe.x;
  const dz = hit.point.z - r.probe.z;
  const len = Math.hypot(dx, dz);
  if (len < AIM_MIN_FROM_PROBE) return finishReticle(out, false, 'too-close', null, null, hit);
  let aim: { x: number; z: number };
  if (out) {
    out.aimBuf.x = hit.point.x;
    out.aimBuf.z = hit.point.z;
    aim = out.aimBuf;
  } else {
    aim = { x: hit.point.x, z: hit.point.z };
  }
  if (r.zipping) return finishReticle(out, false, 'zipping', aim, null, hit);
  if (r.flossCooldown > 0) return finishReticle(out, false, 'cooldown', aim, null, hit);
  zipDirScratch.x = dx / len;
  zipDirScratch.z = dz / len;
  const zip = tryStartCapillaryZip(
    r.probe,
    zipDirScratch,
    r.cartridge.interdentalAlleys,
    r.cartridge.wallBoxes,
    FLOSS_ZIP_ASSIST_ANGLE_RAD,
    FLOSS_ZIP_ASSIST_ENTRY_DIST,
  );
  if (!zip) return finishReticle(out, false, 'no-zip', aim, null, hit);
  let dest: { x: number; z: number };
  if (out) {
    out.destBuf.x = zip.zip.to.x;
    out.destBuf.z = zip.zip.to.z;
    dest = out.destBuf;
  } else {
    dest = { x: zip.zip.to.x, z: zip.zip.to.z };
  }
  return finishReticle(out, true, 'shown', aim, dest, hit);
}

export interface FlossStepState {
  cartridge: WorldCartridge;
  probe: { x: number; z: number };
  flossCooldown: number;
  zipping: boolean;
  knockedBack: boolean;
}

export interface FlossStepScratch {
  command: SessionInputCommand;
  kept: boolean | null;
  readonly cmdBuf: SessionInputCommand;
}

export function createFlossStepScratch(): FlossStepScratch {
  const cmdBuf: SessionInputCommand = {
    moveX: 0,
    moveZ: 0,
    scrubHeld: false,
    aimWorldPos: null,
    fireFlossRequested: false,
    fireRinseRequested: false,
    fireDiscloseRequested: false,
    brushSpeed: 0,
  };
  return { command: cmdBuf, kept: null, cmdBuf };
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
  s: FlossStepState,
  out?: FlossStepScratch,
): { command: SessionInputCommand; kept: boolean | null } {
  if (!cmd.fireFlossRequested || !cmd.aimWorldPos || !latchedDest) {
    if (out) {
      out.command = cmd;
      out.kept = null;
      return out;
    }
    return { command: cmd, kept: null };
  }
  const kept = zipsTo(cmd.aimWorldPos, latchedDest, s);
  if (out) {
    const b = out.cmdBuf;
    b.moveX = kept ? 0 : cmd.moveX;
    b.moveZ = kept ? 0 : cmd.moveZ;
    b.scrubHeld = cmd.scrubHeld;
    b.aimWorldPos = kept ? cmd.aimWorldPos : null;
    b.fireFlossRequested = cmd.fireFlossRequested;
    b.fireRinseRequested = cmd.fireRinseRequested;
    b.fireDiscloseRequested = cmd.fireDiscloseRequested;
    // Hand brushing goes on through the step that fires the floss, as it does without a scratch.
    b.brushSpeed = cmd.brushSpeed ?? 0;
    out.command = b;
    out.kept = kept;
    return out;
  }
  if (kept) return { command: { ...cmd, moveX: 0, moveZ: 0 }, kept: true };
  return { command: { ...cmd, aimWorldPos: null }, kept: false };
}

function zipsTo(aim: { x: number; z: number }, dest: { x: number; z: number }, s: FlossStepState): boolean {
  if (s.knockedBack || s.zipping || s.flossCooldown > 0) return false;
  const dx = aim.x - s.probe.x;
  const dz = aim.z - s.probe.z;
  const len = Math.hypot(dx, dz);
  // The sim turns an aim this close into its travel heading (fireFlossActuator); the reticle never shows one.
  if (len < AIM_MIN_FROM_PROBE) return false;
  zipDirScratch.x = dx / len;
  zipDirScratch.z = dz / len;
  const zip = tryStartCapillaryZip(
    s.probe,
    zipDirScratch,
    s.cartridge.interdentalAlleys,
    s.cartridge.wallBoxes,
    FLOSS_ZIP_ASSIST_ANGLE_RAD,
    FLOSS_ZIP_ASSIST_ENTRY_DIST,
  );
  return !!zip && zip.zip.to.x === dest.x && zip.zip.to.z === dest.z;
}

/**
 * F3: True when a floss crossing is currently offered to the player — either the aimed reticle is
 * shown or the cab's proximity guidance is in `'ready'` or `'glide'`.
 */
export function flossOffered(
  reticle: Pick<Reticle, 'shown'> | null | undefined,
  guidance: Pick<ZipGuidance, 'kind'> | null | undefined,
): boolean {
  return Boolean(reticle?.shown || guidance?.kind === 'ready' || guidance?.kind === 'glide');
}
