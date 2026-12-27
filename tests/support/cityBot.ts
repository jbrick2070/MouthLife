import {
  CELL_SIZE,
  CLEAN_THRESHOLD,
  PROBE_RADIUS,
  SURGE_MAX,
} from '../../src/config/gameConfig';
import { EventBus } from '../../src/engine/EventBus';
import { playableBounds, sampleTerrainHeight } from '../../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../../src/engine/persistence/SaveSystem';
import { WorldSession } from '../../src/engine/sim/WorldSession';
import { CellFlag, type WorldCartridge } from '../../src/engine/types';
import { AIM_REACH_M, aimWalls, flossStepCommand, reticleFor, type AimRay } from '../../src/quest/cockpit/reticle';
import { TightSpaceDetector } from '../../src/quest/cockpit/tightSpace';
import { type SpeedTier } from '../../src/quest/input/mapping';
import { QuestInput, XR_BUTTON, type PadLike } from '../../src/quest/input/QuestInput';
import { QUEST_FIXED_DT } from '../../src/quest/loop';
import { CAB_METRES_PER_UNIT, wrapAngle } from '../../src/quest/rig';
import { modeFor } from '../../src/quest/stage/QuestStage';

export const botPad = (axes: number[] = [0, 0, 0, 0], pressed: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

export const SNAP_RAD = (30 * Math.PI) / 180;

export function placeProbe(s: WorldSession, x: number, z: number): void {
  const p = s as unknown as { probePos: { x: number; z: number }; probeY: number; prevProbeX: number; prevProbeZ: number; prevProbeY: number };
  p.probePos = { x, z };
  p.probeY = p.prevProbeY = sampleTerrainHeight(s.cartridge, x, z);
  p.prevProbeX = x;
  p.prevProbeZ = z;
}

/**
 * Cab input driver wired through the EXACT production cab controls (`QuestInput`, 30-degree snap headings,
 * `TightSpaceDetector`, 6 m `reticleFor` ray aim, and `flossStepCommand` step validation).
 * Never injects arbitrary world aim coordinates: non-zip Floss casts always send `flossAim: null`, relying
 * strictly on production smart-aim / probe facing just like `src/quest/main.ts`.
 */
export class CabPilot {
  readonly input = new QuestInput();
  readonly tight: TightSpaceDetector;
  readonly walls;
  heading: number;
  private snapRest = false;
  private flossPulse = false;
  private surgePulse = false;
  private readonly full: boolean;

  constructor(cartridge: WorldCartridge, tier: SpeedTier, initialHeading: number) {
    this.input.drive.base = tier === 'gentle' ? 'gentle' : 'cruise';
    this.input.setView('cab');
    this.full = tier === 'full';
    this.heading = initialHeading;
    this.input.setCabHeading(this.heading);
    this.tight = TightSpaceDetector.forCartridge(cartridge);
    this.walls = aimWalls(cartridge);
  }

  /** Steps `session` by one QUEST_FIXED_DT using production cab reticle + flossStepCommand. */
  stepToward(
    session: WorldSession,
    target: { x: number; z: number } | null,
    opts: { scrub?: boolean; floss?: boolean; surge?: boolean; pointRayAt?: { x: number; z: number } | null } = {},
  ): void {
    const pos = session.probePos;
    let stickX = 0;
    let stickY = 0;
    let snapX = 0;

    if (target) {
      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const want = Math.atan2(dz, dx);
        const err = wrapAngle(want - this.heading);
        if (this.snapRest) {
          this.snapRest = false;
        } else if (Math.abs(err) > SNAP_RAD * 0.52) {
          snapX = err > 0 ? 1 : -1;
          this.snapRest = true;
        }
        // Express desired direction in cab frame (forward = (cos h, sin h), right = (-sin h, cos h)).
        const fx = Math.cos(this.heading);
        const fz = Math.sin(this.heading);
        const rx = -fz;
        const rz = fx;
        const ux = dx / dist;
        const uz = dz / dist;
        const fwd = ux * fx + uz * fz;
        const right = ux * rx + uz * rz;
        // Pad stick y is negative for forward.
        const len = Math.hypot(right, fwd) || 1;
        stickX = right / len;
        stickY = -fwd / len;
      }
    }

    // Production cab right-controller ray (from seat height ~1.0 m above probe to street target, 6 m reach).
    let ray: AimRay | null = null;
    if (opts.pointRayAt) {
      const origin = { x: pos.x, y: session.probeY + 1.0, z: pos.z };
      const ty = sampleTerrainHeight(session.cartridge, opts.pointRayAt.x, opts.pointRayAt.z);
      const rdx = opts.pointRayAt.x - origin.x;
      const rdy = ty - origin.y;
      const rdz = opts.pointRayAt.z - origin.z;
      const rLen = Math.hypot(rdx, rdy, rdz);
      if (rLen > 1e-4) {
        ray = { origin, direction: { x: rdx / rLen, y: rdy / rLen, z: rdz / rLen } };
      }
    }
    const ret = reticleFor({
      cartridge: session.cartridge,
      walls: this.walls,
      ray,
      reach: AIM_REACH_M / CAB_METRES_PER_UNIT,
      probe: pos,
      flossCooldown: session.flossCooldown,
      zipping: session.probeZip !== null,
    });
    const flossAim = ret.shown ? ret.aim : null;
    const flossDest = ret.shown ? ret.dest : null;

    const leftDown = this.full ? [XR_BUTTON.squeeze] : [];
    const rightDown: number[] = [];
    if (opts.scrub) rightDown.push(XR_BUTTON.trigger);
    if (opts.floss && !this.flossPulse) {
      rightDown.push(XR_BUTTON.primary);
      this.flossPulse = true;
    } else {
      this.flossPulse = false;
    }
    if (opts.surge && !this.surgePulse) {
      rightDown.push(XR_BUTTON.secondary);
      this.surgePulse = true;
    } else {
      this.surgePulse = false;
    }

    this.input.setTightSpace(this.tight.update(pos));
    this.input.sampleFrame({
      left: botPad([0, 0, stickX, stickY], leftDown),
      right: botPad([0, 0, snapX, 0], rightDown),
      keys: null,
      head: null,
      boardCentre: { x: session.cartridge.worldWidth / 2, y: 0, z: session.cartridge.worldDepth / 2 },
      aim: ret.aim,
      flossAim,
      flossDest,
      cabHeading: this.heading,
    });
    const acts = this.input.takeViewActions();
    if (acts.snap !== 0) {
      this.heading = wrapAngle(this.heading + acts.snap * SNAP_RAD);
      this.input.setCabHeading(this.heading);
    }
    const step = flossStepCommand(this.input.command(QUEST_FIXED_DT), this.input.firedFlossDest, {
      cartridge: session.cartridge,
      probe: pos,
      flossCooldown: session.flossCooldown,
      zipping: session.probeZip !== null,
      knockedBack: false,
    });
    session.step(QUEST_FIXED_DT, step.command);
  }
}

/**
 * Connected room classification per city so the headless pilot clears each reachable room completely
 * before zipping across the divider into the next room.
 */
export interface RoomGoal {
  /** Predicate testing whether world point (x, z) lies inside this room. */
  inRoom: (x: number, z: number) => boolean;
  /** If true, shatter crystals in this room and immediately zip out without sweeping yet (Tokyo sugar cutoff). */
  crystalsOnly?: boolean;
  /** Districts wholly contained inside this room that must seal before leaving. */
  sealBeforeExit?: readonly number[];
  /** Alley entry & exit points to zip to the next room once this room is clean (null on final room). */
  exitZip?: { entry: { x: number; z: number }; exit: { x: number; z: number } };
}

export function roomsForCity(id: string): RoomGoal[] {
  if (id === 'world_1') {
    return [
      { inRoom: (x) => x < 30.6, sealBeforeExit: [0], exitZip: { entry: { x: 29.8, z: 10.5 }, exit: { x: 33.8, z: 10.5 } } },
      { inRoom: (x) => x > 33.4 },
    ];
  }
  if (id === 'world_2') {
    return [
      { inRoom: (x) => x > 43.4, sealBeforeExit: [2], exitZip: { entry: { x: 44.2, z: 10.0 }, exit: { x: 40.2, z: 10.0 } } },
      { inRoom: (x) => x > 23.4 && x < 40.6, sealBeforeExit: [1], exitZip: { entry: { x: 24.2, z: 22.0 }, exit: { x: 20.2, z: 22.0 } } },
      { inRoom: (x) => x < 20.6 },
    ];
  }
  if (id === 'world_3') {
    // Cut off Tokyo's acid clock first: shatter south crystals -> zip north -> shatter north crystals & scrub north -> zip south & scrub south.
    return [
      { inRoom: (_x, z) => z > 15.6, crystalsOnly: true, exitZip: { entry: { x: 32.0, z: 16.4 }, exit: { x: 32.0, z: 12.45 } } },
      { inRoom: (_x, z) => z < 12.9, exitZip: { entry: { x: 32.0, z: 12.45 }, exit: { x: 32.0, z: 16.4 } } },
      { inRoom: (_x, z) => z > 15.6 },
    ];
  }
  if (id === 'world_4') {
    return [
      // Start on south beach (z > 17.9) -> zip north into west pocket (x < 22.6, z < 15.1) -> zip east across jetty into lagoon (x > 25.4, z < 15.1).
      { inRoom: (_x, z) => z > 17.8, exitZip: { entry: { x: 12.0, z: 18.6 }, exit: { x: 12.0, z: 14.7 } } },
      { inRoom: (x, z) => x < 22.7 && z < 15.2, sealBeforeExit: [0], exitZip: { entry: { x: 21.8, z: 10.0 }, exit: { x: 25.8, z: 10.0 } } },
      { inRoom: (x, z) => x > 25.3 && z < 15.2 },
    ];
  }
  if (id === 'world_5') {
    // Ring outside walled core (core footprint including walls: x in [20.3, 43.7], z in [9.1, 22.9]), then zip into core through north alley.
    const inCore = (x: number, z: number) => x > 23.4 && x < 40.6 && z > 12.2 && z < 19.8;
    const inCoreBox = (x: number, z: number) => x >= 20.3 && x <= 43.7 && z >= 9.1 && z <= 22.9;
    return [
      { inRoom: (x, z) => !inCoreBox(x, z), sealBeforeExit: [0, 2], exitZip: { entry: { x: 32.0, z: 8.9 }, exit: { x: 32.0, z: 12.39 } } },
      { inRoom: inCore },
    ];
  }
  if (id === 'world_6') {
    // Visit the west reef through the low gap, return high, then leave the pool heading east.
    const centre = (x: number) => x > 22.71 && x < 41.29;
    return [
      { inRoom: centre, sealBeforeExit: [1], exitZip: { entry: { x: 23.5, z: 22 }, exit: { x: 19.5, z: 22 } } },
      { inRoom: (x) => x < 19.89, sealBeforeExit: [0], exitZip: { entry: { x: 19.1, z: 10 }, exit: { x: 23.1, z: 10 } } },
      { inRoom: centre, exitZip: { entry: { x: 40.5, z: 10 }, exit: { x: 44.5, z: 10 } } },
      { inRoom: (x) => x > 44.11 },
    ];
  }
  if (id === 'world_7') {
    // The top and bottom terraces each span both banks, but the middle lock has a dry divider.
    return [
      { inRoom: (x, z) => z < (x < 32 ? 10.6 : 9.6), exitZip: { entry: { x: 10, z: 9.8 }, exit: { x: 10, z: 13.8 } } },
      { inRoom: (x, z) => x < 30.6 && z > 13.4 && z < 19.6, exitZip: { entry: { x: 25, z: 18.8 }, exit: { x: 25, z: 22.8 } } },
      { inRoom: (x, z) => z > (x < 32 ? 22.4 : 21.4), sealBeforeExit: [0], exitZip: { entry: { x: 54, z: 22.2 }, exit: { x: 54, z: 18.2 } } },
      { inRoom: (x, z) => x > 33.4 && z > 12.4 && z < 18.6, exitZip: { entry: { x: 39, z: 13.2 }, exit: { x: 39, z: 9.2 } } },
      // Revisit the still-live middle district after the full loop to sweep up any regrowth.
      { inRoom: (x, z) => z < (x < 32 ? 10.6 : 9.6), exitZip: { entry: { x: 10, z: 9.8 }, exit: { x: 10, z: 13.8 } } },
      { inRoom: (x, z) => x < 30.6 && z > 13.4 && z < 19.6 },
    ];
  }
  if (id === 'world_8') {
    return [
      { inRoom: (x) => x < 17.6, sealBeforeExit: [0], exitZip: { entry: { x: 16.8, z: 10 }, exit: { x: 20.8, z: 10 } } },
      { inRoom: (x, z) => x > 20.4 && x < 43.6 && z < 14.6, exitZip: { entry: { x: 38, z: 13.8 }, exit: { x: 38, z: 17.8 } } },
      { inRoom: (x, z) => x > 20.4 && x < 43.6 && z > 17.4, sealBeforeExit: [1], exitZip: { entry: { x: 42.8, z: 22 }, exit: { x: 46.8, z: 22 } } },
      { inRoom: (x) => x > 46.4 },
    ];
  }
  return [{ inRoom: () => true }];
}

/** Returns clean ratio and remaining dirty count of paintable enamel inside `room` (unsealed districts only). */
function roomDirtyStats(session: WorldSession, room: RoomGoal, from: { x: number; z: number }): { cleanRatio: number; total: number; dirty: number; nearest: { x: number; z: number } | null } {
  const { grid, cartridge, sealedDistricts } = session;
  const b = playableBounds(cartridge);
  const padWall = PROBE_RADIUS + 0.08;
  let total = 0;
  let dirty = 0;
  let best: { x: number; z: number } | null = null;
  let bestD2 = Infinity;

  for (let gz = 0; gz < grid.gridH; gz += 2) {
    const z = (gz + 0.5) * CELL_SIZE;
    if (z < b.minZ || z > b.maxZ) continue;
    for (let gx = 0; gx < grid.gridW; gx += 2) {
      const idx = gz * grid.gridW + gx;
      const f = grid.flags[idx];
      if ((f & CellFlag.PAINTABLE) === 0 || (f & CellFlag.INTERDENTAL) !== 0) continue;
      const x = (gx + 0.5) * CELL_SIZE;
      if (x < b.minX || x > b.maxX) continue;
      if (!room.inRoom(x, z)) continue;
      const di = grid.districtIdxMap[idx];
      if (di >= 0 && sealedDistricts[di]) continue;
      total++;
      if (grid.density[idx] > CLEAN_THRESHOLD) {
        dirty++;
        const tx = Math.max(b.minX + padWall, Math.min(b.maxX - padWall, x));
        const tz = Math.max(b.minZ + padWall, Math.min(b.maxZ - padWall, z));
        const d2 = (tx - from.x) ** 2 + (tz - from.z) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = { x: tx, z: tz };
        }
      }
    }
  }
  return { cleanRatio: total > 0 ? (total - dirty) / total : 1, total, dirty, nearest: best };
}

function segmentHitsBox(a: { x: number; z: number }, b: { x: number; z: number }, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-8) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, a.x - minX) && clip(dx, maxX - a.x) && clip(-dz, a.z - minZ) && clip(dz, maxZ - a.z);
}

/**
 * Simple wall-avoiding waypoint steering for open rooms with a central obstacle (e.g. world_2 middle
 * ridge, world_5 ring around core, world_1/world_2 small crevices).
 */
function steerAroundObstacle(cartridge: WorldCartridge, pos: { x: number; z: number }, target: { x: number; z: number }): { x: number; z: number } {
  if (cartridge.id === 'world_6' && (pos.z - 16) * (target.z - 16) < 0) {
    // Clear the reef tips before turning north or south. A pair of waypoints prevents a
    // diagonal approach from getting pinned halfway along a spur.
    const x = pos.x < 21 ? 8.5 : pos.x > 43 ? 55.5 : pos.x < 32 ? 25.5 : 38.5;
    const west = pos.x < 21 ? 11 : pos.x > 43 ? 44.11 : 28;
    const east = pos.x < 21 ? 19.89 : pos.x > 43 ? 53 : 36;
    if (segmentHitsBox(pos, target, west - 0.7, east + 0.7, 13.9, 18.1)) {
      return { x, z: Math.abs(pos.x - x) > 1.5 ? (pos.z < 16 ? 12 : 20) : target.z };
    }
  }
  if (cartridge.id === 'world_5') {
    const inCore = (p: { x: number; z: number }) => p.x > 23.2 && p.x < 40.8 && p.z > 12.0 && p.z < 20.0;
    if (!inCore(pos) && !inCore(target) && segmentHitsBox(pos, target, 20.3, 43.7, 9.1, 22.9)) {
      const NW = { x: 18.6, z: 7.4 };
      const NE = { x: 45.4, z: 7.4 };
      const SE = { x: 45.4, z: 24.6 };
      const SW = { x: 18.6, z: 24.6 };
      if (pos.z <= 9.2) return target.x < 32 ? NW : NE;
      if (pos.z >= 22.8) return target.x < 32 ? SW : SE;
      if (pos.x <= 20.4) return target.z < 16 ? NW : SW;
      return target.z < 16 ? NE : SE;
    }
  }
  if (cartridge.id === 'world_2') {
    if (pos.x > 23.4 && pos.x < 40.6 && target.x > 23.4 && target.x < 40.6) {
      if ((pos.x < 30.6 && target.x > 33.4) || (pos.x > 33.4 && target.x < 30.6)) {
        if (pos.z > 9.5 && pos.z < 22.5) {
          const laneZ = pos.z < 16 ? 7.8 : 24.2;
          return { x: pos.x, z: laneZ };
        }
      }
    }
  }
  for (const a of cartridge.interdentalAlleys) {
    if (a.id === 'alley_molar_crevice' || a.id === 'alley_bayou_crevice' || a.id === 'rescue_fissure_vent') {
      const cx = (a.endpointA.x + a.endpointB.x) * 0.5;
      const cz = (a.endpointA.z + a.endpointB.z) * 0.5;
      if ((pos.x < cx - 1.5 && target.x > cx + 1.5) || (pos.x > cx + 1.5 && target.x < cx - 1.5)) {
        if (Math.abs(pos.z - cz) < 2.8) return { x: pos.x, z: pos.z < cz ? cz - 3.6 : cz + 3.6 };
      }
    }
  }
  return target;
}

export interface RunOutcome {
  won: boolean;
  elapsedSec: number;
  sealed: boolean[];
  districtClean: number[];
  unrestoredSites: number;
  roomIdx: number;
  probePos: { x: number; z: number };
  surges: number;
  cleanRatio: number;
  sips: number;
  buffers: number;
  sugarsShattered: number;
  domesCracked: number;
  zips: number;
  infusions: number;
}

/** Counts dirty paintable cells within `radius` of (x, z), optionally restricted to unsealed districts. */
function dirtyCountNear(session: WorldSession, x: number, z: number, radius: number): number {
  const { grid, sealedDistricts } = session;
  const r2 = radius * radius;
  const minGx = Math.max(0, Math.floor((x - radius) / CELL_SIZE));
  const maxGx = Math.min(grid.gridW - 1, Math.ceil((x + radius) / CELL_SIZE));
  const minGz = Math.max(0, Math.floor((z - radius) / CELL_SIZE));
  const maxGz = Math.min(grid.gridH - 1, Math.ceil((z + radius) / CELL_SIZE));
  let count = 0;
  for (let gz = minGz; gz <= maxGz; gz += 2) {
    const cz = (gz + 0.5) * CELL_SIZE;
    const dz2 = (cz - z) ** 2;
    for (let gx = minGx; gx <= maxGx; gx += 2) {
      const cx = (gx + 0.5) * CELL_SIZE;
      if ((cx - x) ** 2 + dz2 > r2) continue;
      const idx = gz * grid.gridW + gx;
      const f = grid.flags[idx];
      if ((f & CellFlag.PAINTABLE) === 0 || (f & CellFlag.INTERDENTAL) !== 0) continue;
      if (grid.density[idx] <= CLEAN_THRESHOLD) continue;
      const di = grid.districtIdxMap[idx];
      if (di >= 0 && sealedDistricts[di]) continue;
      count++;
    }
  }
  return count;
}

/**
 * Builds deterministic sweep waypoints covering the playable enamel inside `room`, grouped by district
 * so each district seals promptly (purging Mutans before moving on) and spaced by 1.75 u so two adjacent
 * Gentle passes leave no uncleaned stripes.
 */
function roomSweepWaypoints(cartridge: WorldCartridge, room: RoomGoal): { x: number; z: number }[] {
  if (room.crystalsOnly) return [];
  const b = playableBounds(cartridge);
  // Pulp Rescue: vertical serpentine lanes flanking the central fissure vent (x=14.2..17.8, z=14.05..17.95)
  // so Gentle cleans >= 85% cleanly inside 90 s with zero obstacle detours or corner backtracking.
  if (cartridge.id === 'pulp_rescue') {
    const zMin = b.minZ + 1.05; // 5.05
    const zMax = b.maxZ - 1.05; // 26.95
    const pts: { x: number; z: number }[] = [];
    // West half: sweep x = 5.05, 7.05, 9.05, 11.05, 13.05 cleanly without jumping back over visited cols.
    const westCols = [5.05, 7.05, 9.05, 11.05, 13.05];
    westCols.forEach((x, idx) => {
      const up = idx % 2 === 1;
      const zs = up ? [zMax, 21.5, 16.0, 10.5, zMin] : [zMin, 10.5, 16.0, 21.5, zMax];
      for (const z of zs) pts.push({ x, z });
    });
    // Center band south of rescue_fissure_vent, then east half (x = 18.95..26.95), then center north band.
    pts.push({ x: 15.05, z: zMax }, { x: 15.05, z: 19.0 }, { x: 17.05, z: 19.0 }, { x: 17.05, z: zMax });
    const eastCols = [18.95, 20.95, 22.95, 24.95, 26.95];
    eastCols.forEach((x, idx) => {
      const up = idx % 2 === 0;
      const zs = up ? [zMax, 21.5, 16.0, 10.5, zMin] : [zMin, 10.5, 16.0, 21.5, zMax];
      for (const z of zs) pts.push({ x, z });
    });
    pts.push({ x: 17.05, z: zMin }, { x: 17.05, z: 13.0 }, { x: 15.05, z: 13.0 }, { x: 15.05, z: zMin });
    return pts;
  }
  const padWall = PROBE_RADIUS + 0.08;
  const xMin = b.minX + padWall;
  const xMax = b.maxX - padWall;
  const zMin = b.minZ + padWall;
  const zMax = b.maxZ - padWall;
  const stepZ = 1.8;
  const stepX = 2.0;
  const pts: { x: number; z: number }[] = [];

  // Order districts in natural progression from spawn side so each seals before moving to the next.
  const districtOrder = cartridge.districts
    .map((d, i) => ({ d, i }))
    .sort((a, b) => Math.abs((a.d.bounds.minX + a.d.bounds.maxX) * 0.5 - cartridge.probeSpawn.x) - Math.abs((b.d.bounds.minX + b.d.bounds.maxX) * 0.5 - cartridge.probeSpawn.x));

  for (const { d } of districtOrder) {
    const dxMin = Math.max(xMin, d.bounds.minX + 0.25);
    const dxMax = Math.min(xMax, d.bounds.maxX - 0.25);
    const dzMin = Math.max(zMin, d.bounds.minZ + 0.25);
    const dzMax = Math.min(zMax, d.bounds.maxZ - 0.25);
    let row = 0;
    for (let z = dzMin; z <= dzMax + 0.01; z += stepZ) {
      const cz = Math.min(z, dzMax);
      const xs: number[] = [];
      for (let x = dxMin; x <= dxMax + 0.01; x += stepX) {
        const cx = Math.min(x, dxMax);
        if (room.inRoom(cx, cz)) xs.push(cx);
      }
      if (xs.length === 0) continue;
      if (row % 2 === 1) xs.reverse();
      // Place intermediate waypoints every 4 u so already-clean Surge craters are skipped cleanly.
      for (let k = 0; k < xs.length; k++) {
        if (k === 0 || k === xs.length - 1 || k % 2 === 0) pts.push({ x: xs[k], z: cz });
      }
      row++;
    }
  }
  return pts;
}

export function driveCityToWin(cartridge: WorldCartridge, tier: SpeedTier, maxSimSec: number): RunOutcome {
  const bus = new EventBus();
  const session = new WorldSession(bus);
  const mode = modeFor(cartridge);
  session.loadCartridge(cartridge, createDefaultSave(), mode);
  const pilot = new CabPilot(cartridge, tier, session.probeFacingRad);
  const bounds = playableBounds(cartridge);
  const padWall = PROBE_RADIUS + 0.08;

  let won = false;
  let completed = false;
  let sips = 0;
  let buffers = 0;
  let sugarsShattered = 0;
  let domesCracked = 0;
  let surges = 0;
  let zips = 0;
  let infusions = 0;

  bus.on('mission:complete', (e) => {
    completed = true;
    won = e.won;
  });
  bus.on('stephan:sip', () => sips++);
  bus.on('stephan:buffered', () => buffers++);
  bus.on('sucrose:shattered', () => sugarsShattered++);
  bus.on('eps:cracked', () => domesCracked++);
  bus.on('rinse:surged', () => surges++);
  bus.on('floss:sliced', (e) => {
    if (e.zipped) zips++;
  });
  bus.on('fluorapatite:infused', () => infusions++);

  const rooms = roomsForCity(cartridge.id);
  const sweeps = rooms.map((r) => roomSweepWaypoints(cartridge, r));
  let roomIdx = 0;
  let sweepIdx = 0;
  let siteCrossIdx = 0;
  let cleanupTarget: { x: number; z: number } | null = null;
  let cleanupCell: { x: number; z: number } | null = null;
  let cleanupAge = 0;
  let stuckTicks = 0;
  let lastProgressPos = { ...session.probePos };
  let nudgeTicks = 0;
  let nudgeTarget: { x: number; z: number } | null = null;
  const maxSteps = Math.ceil(maxSimSec / QUEST_FIXED_DT);

  for (let step = 0; step < maxSteps && !completed; step++) {
    const pos = session.probePos;
    // Detect entry into the next room after a Floss zip.
    if (roomIdx + 1 < rooms.length && rooms[roomIdx + 1].inRoom(pos.x, pos.z) && !rooms[roomIdx].inRoom(pos.x, pos.z)) {
      roomIdx++;
      sweepIdx = 0;
      cleanupTarget = null;
      cleanupCell = null;
      stuckTicks = 0;
      nudgeTicks = 0;
    }
    const room = rooms[roomIdx];
    const roomSweep = sweeps[roomIdx];

    // Advance lawnmower waypoint when within reach, already clean (e.g. cleared by Surge), or district is sealed.
    while (sweepIdx < roomSweep.length) {
      const wp = roomSweep[sweepIdx];
      const di = cartridge.districts.findIndex((d) => wp.x >= d.bounds.minX && wp.x <= d.bounds.maxX && wp.z >= d.bounds.minZ && wp.z <= d.bounds.maxZ);
      const sealedHere = di >= 0 && session.sealedDistricts[di];
      const nearClean = dirtyCountNear(session, wp.x, wp.z, 1.35) === 0;
      if (sealedHere || nearClean || Math.hypot(pos.x - wp.x, pos.z - wp.z) < 1.05) {
        sweepIdx++;
      } else {
        break;
      }
    }

    // Anti-stall recovery if snagged on a divider/crevice corner.
    if (step % 40 === 0) {
      if (Math.hypot(pos.x - lastProgressPos.x, pos.z - lastProgressPos.z) < 0.35 && !session.probeZip) {
        stuckTicks++;
        if (stuckTicks >= 2) {
          if (sweepIdx < roomSweep.length) sweepIdx++;
          cleanupTarget = null;
          cleanupCell = null;
          const angle = ((step / 40) * 2.1) % (Math.PI * 2);
          nudgeTarget = {
            x: Math.max(bounds.minX + padWall, Math.min(bounds.maxX - padWall, pos.x + Math.cos(angle) * 3.5)),
            z: Math.max(bounds.minZ + padWall, Math.min(bounds.maxZ - padWall, pos.z + Math.sin(angle) * 3.5)),
          };
          nudgeTicks = 18;
          stuckTicks = 0;
        }
      } else {
        stuckTicks = 0;
      }
      lastProgressPos = { ...pos };
    }

    let target: { x: number; z: number } | null = null;
    let floss = false;
    let pointRayAt: { x: number; z: number } | null = null;
    let scrub = true;
    const nearArmor =
      cartridge.epsDomes?.some((d) => room.inRoom(d.cx, d.cz) && Math.hypot(d.cx - pos.x, d.cz - pos.z) <= 8.0 && session.grid.isEpsArmoredAt(d.cx, d.cz)) ?? false;
    const surge =
      session.surgeMeter >= SURGE_MAX &&
      (nearArmor ||
        (cartridge.id === 'pulp_rescue'
          ? dirtyCountNear(session, pos.x, pos.z, 8.5) >= 20
          : dirtyCountNear(session, pos.x, pos.z, 7.5) >= 45 || session.chemistry.getStephanTimerSec() > 0 || sweepIdx >= roomSweep.length));

    if (nudgeTicks > 0 && nudgeTarget) {
      nudgeTicks--;
      target = nudgeTarget;
    } else {
      // 0. Nearby uncollected Surge beacons in this room.
      const beaconRange = cartridge.id === 'pulp_rescue' ? 3.2 : 8.0;
      const beacon = !room.crystalsOnly
        ? session.beacons.find((bc) => !bc.collected && room.inRoom(bc.pos.x, bc.pos.z) && Math.hypot(bc.pos.x - pos.x, bc.pos.z - pos.z) <= beaconRange)
        : undefined;
      if (beacon) {
        target = beacon.pos;
      }

      const nearAlleyMouth = cartridge.interdentalAlleys.some(
        (a) => Math.hypot(pos.x - a.endpointA.x, pos.z - a.endpointA.z) < 2.4 || Math.hypot(pos.x - a.endpointB.x, pos.z - a.endpointB.z) < 2.4,
      );

      // 1. Armored EPS domes in this room (World 5): steer toward each armored point so probeFacingRad aligns,
      //    then fire production cab Floss with NO explicit world aim (`flossAim: null`, smart-aim / facing).
      if (!target && !room.crystalsOnly && cartridge.epsDomes) {
        let armorPt: { x: number; z: number } | null = null;
        for (const d of cartridge.epsDomes) {
          if (!room.inRoom(d.cx, d.cz)) continue;
          const off = d.radius * 0.58;
          const samples = [
            { x: d.cx, z: d.cz },
            { x: d.cx - off, z: d.cz },
            { x: d.cx + off, z: d.cz },
            { x: d.cx, z: d.cz - off },
            { x: d.cx, z: d.cz + off },
          ];
          const hit = samples.find((pt) => session.grid.isEpsArmoredAt(pt.x, pt.z));
          if (hit) {
            armorPt = hit;
            break;
          }
        }
        if (armorPt) {
          target = armorPt;
          const dist = Math.hypot(pos.x - armorPt.x, pos.z - armorPt.z);
          const aligned = dist > 0.2 && Math.abs(wrapAngle(Math.atan2(armorPt.z - pos.z, armorPt.x - pos.x) - session.probeFacingRad)) < 0.25;
          if (dist <= 3.6 && aligned && !nearAlleyMouth && session.flossCooldown <= 0) {
            floss = true;
          }
        }
      }

      // 2. Saliva springs: buffer active Stephan acid clock, or grab nearby Fluorapatite infusion in Accra (without cross-map backtracking).
      if (!target && !room.crystalsOnly) {
        const needSpring =
          session.chemistry.getStephanTimerSec() > 0 || (session.hasErosionChallenge() && session.fluorapatiteInfusionSec <= 0.3);
        if (needSpring) {
          const maxSpringDist = session.chemistry.getStephanTimerSec() > 0 ? Infinity : 12.0;
          const sp = cartridge.salivaSprings
            .filter((p, i) => room.inRoom(p.x, p.z) && session.springCooldowns[i] <= 0 && Math.hypot(p.x - pos.x, p.z - pos.z) <= maxSpringDist)
            .sort((a, b) => Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z))[0];
          if (sp) target = sp;
        }
      }

      // 3. Intact sugar crystals in this room: shatter with production cab Floss (`flossAim: null`, smart-aim).
      if (!target && cartridge.id !== 'pulp_rescue') {
        const crystal = session.sucroseCrystals.find((c) => c.intact && room.inRoom(c.pos.x, c.pos.z));
        if (crystal) {
          target = crystal.pos;
          if (Math.hypot(pos.x - crystal.pos.x, pos.z - crystal.pos.z) <= 3.4 && !nearAlleyMouth && session.flossCooldown <= 0) {
            floss = true;
          }
        }
      } else if (cartridge.id === 'pulp_rescue' && !nearAlleyMouth && session.flossCooldown <= 0) {
        const nearCrystal = session.sucroseCrystals.find((c) => c.intact && Math.hypot(pos.x - c.pos.x, pos.z - c.pos.z) <= 3.8);
        if (nearCrystal) {
          floss = true;
        }
      }

      // 4. Lawnmower sweep across the room (keeps moving sweep speed continuously high).
      if (!target && sweepIdx < roomSweep.length) {
        target = roomSweep[sweepIdx];
      }

      // 5. Any unrestored helper site in this room: sweep a 4-point cross across its 2.0 u circle to restore it.
      if (!target && !room.crystalsOnly) {
        const site = session.sites
          .filter((s) => !s.restored && !session.sealedDistricts[s.districtIdx] && room.inRoom(s.pos.x, s.pos.z))
          .sort((a, b) => Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z) - Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z))[0];
        if (site) {
          const offsets = [
            { x: -1.4, z: 0 },
            { x: 1.4, z: 0 },
            { x: 0, z: -1.4 },
            { x: 0, z: 1.4 },
          ];
          const pt = offsets[siteCrossIdx % offsets.length];
          const wp = {
            x: Math.max(bounds.minX + padWall, Math.min(bounds.maxX - padWall, site.pos.x + pt.x)),
            z: Math.max(bounds.minZ + padWall, Math.min(bounds.maxZ - padWall, site.pos.z + pt.z)),
          };
          if (Math.hypot(pos.x - wp.x, pos.z - wp.z) < 0.75) siteCrossIdx++;
          target = wp;
        }
      }

      // 6. Targeted cleanup: seal every district wholly inside this room AND reach >= 95% clean before zipping out.
      if (!target && !room.crystalsOnly) {
        const stats = roomDirtyStats(session, room, pos);
        const mustSealDone = (room.sealBeforeExit ?? []).every((di) => session.sealedDistricts[di]);
        const roomReadyToLeave = room.exitZip !== undefined && mustSealDone && stats.cleanRatio >= 0.95;
        if (!roomReadyToLeave && stats.nearest) {
          const cellStillDirty =
            cleanupCell !== null &&
            session.grid.density[Math.floor(cleanupCell.z / CELL_SIZE) * session.grid.gridW + Math.floor(cleanupCell.x / CELL_SIZE)] > CLEAN_THRESHOLD;
          if (!cleanupTarget || !cellStillDirty || cleanupAge > 45 || Math.hypot(pos.x - cleanupTarget.x, pos.z - cleanupTarget.z) < 0.7) {
            const dx = stats.nearest.x - pos.x;
            const dz = stats.nearest.z - pos.z;
            const len = Math.hypot(dx, dz) || 1;
            cleanupCell = stats.nearest;
            cleanupTarget = {
              x: Math.max(bounds.minX + padWall, Math.min(bounds.maxX - padWall, stats.nearest.x + (dx / len) * 0.7)),
              z: Math.max(bounds.minZ + padWall, Math.min(bounds.maxZ - padWall, stats.nearest.z + (dz / len) * 0.7)),
            };
            cleanupAge = 0;
          } else {
            cleanupAge++;
          }
          target = cleanupTarget;
        }
      }

      // 7. Room finished -> move to exit alley mouth, point the 6 m reticle ray at the far mouth, and Floss-zip!
      if (!target && room.exitZip) {
        target = room.exitZip.entry;
        scrub = false;
        if (Math.hypot(pos.x - room.exitZip.entry.x, pos.z - room.exitZip.entry.z) <= 1.2 && session.flossCooldown <= 0) {
          floss = true;
          pointRayAt = room.exitZip.exit;
        }
      }
    }

    if (target) target = steerAroundObstacle(cartridge, pos, target);
    pilot.stepToward(session, target, { scrub, floss, surge, pointRayAt });
  }

  return {
    won,
    elapsedSec: session.getElapsedSec(),
    sealed: [...session.sealedDistricts],
    districtClean: cartridge.districts.map((_d, i) => +session.grid.getDistrictCleanRatio(i).toFixed(3)),
    unrestoredSites: session.sites.filter((s) => !s.restored).length,
    roomIdx,
    probePos: { x: +session.probePos.x.toFixed(1), z: +session.probePos.z.toFixed(1) },
    surges,
    cleanRatio: session.grid.getWorldCleanRatio(),
    sips,
    buffers,
    sugarsShattered,
    domesCracked,
    zips,
    infusions,
  };
}
