import { describe, expect, it } from 'vitest';
import {
  CELL_SIZE,
  CLEAN_THRESHOLD,
  PROBE_RADIUS,
  PROBE_SWEEP_SPEED_THRESHOLD,
  PULP_RESCUE_DURATION_SEC,
  SURGE_MAX,
} from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { playableBounds, sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { CellFlag, type WorldCartridge } from '../src/engine/types';
import { AIM_REACH_M, aimWalls, flossStepCommand, reticleFor, type AimRay } from '../src/quest/cockpit/reticle';
import { TightSpaceDetector } from '../src/quest/cockpit/tightSpace';
import { type SpeedTier } from '../src/quest/input/mapping';
import { QuestInput, XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import { QUEST_FIXED_DT } from '../src/quest/loop';
import { CAB_METRES_PER_UNIT, wrapAngle } from '../src/quest/rig';
import { modeFor } from '../src/quest/stage/QuestStage';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3c.4 (docs/quest-cockpit.md §2, "Per-city check"):
// Enumerates every shipped cartridge in PLAYABLE_CARTRIDGES plus FUTURE_CITY through the production
// mode selector (`modeFor`) and drives deterministic routes through real QuestInput, real tight-space
// capping, and real fixed-step WorldSession.step() at Gentle, Cruise, and Full:
// 1. Acid-pool sweep & wall-sliding sweep stay >= PROBE_SWEEP_SPEED_THRESHOLD (1.5 u/s) everywhere.
// 2. Tokyo's acid clock: witnesses a real `stephan:sip` and player-caused `stephan:buffered` + crystal cutoff.
// 3. Pulp Rescue: achieves `mission:complete.won === true` within 90 sim seconds at Gentle, Cruise, and Full.
// 4. Gentle can finish every city (`mission:complete.won === true`) via real Quest cab controls.

const pad = (axes: number[] = [0, 0, 0, 0], pressed: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

const ALL_CITIES: readonly [string, WorldCartridge][] = [
  ...(Object.entries(PLAYABLE_CARTRIDGES) as [string, WorldCartridge][]),
  [FUTURE_CITY.id, FUTURE_CITY],
];
const TIERS: readonly SpeedTier[] = ['gentle', 'cruise', 'full'];
const SNAP_RAD = (30 * Math.PI) / 180;

interface WallSlideSpec {
  segment: string;
  start: { x: number; z: number };
  heading: number;
  wallKind: 'interior' | 'gum';
  /** Which world axis is normal to the wall face (blocked motion), so tests prove real wall contact. */
  normalAxis: 'x' | 'z';
}

/** Deterministic open-acid & wall-sliding segment per city (every wall is a real collision wall in that cartridge). */
const CITY_SEGMENTS: Record<string, { openStart: { x: number; z: number }; slide: WallSlideSpec }> = {
  world_1: {
    openStart: { x: 10, z: 16 },
    slide: { segment: 'central divider west face (x=30.59)', start: { x: 29.85, z: 19.2 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'x' },
  },
  world_2: {
    openStart: { x: 54, z: 16 },
    slide: { segment: 'east divider east face (x=43.41)', start: { x: 44.15, z: 22.0 }, heading: (-3 * Math.PI) / 4, wallKind: 'interior', normalAxis: 'x' },
  },
  world_3: {
    openStart: { x: 26, z: 21 },
    slide: { segment: 'crossing wall south face (z=15.66)', start: { x: 20.0, z: 16.4 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'z' },
  },
  world_4: {
    openStart: { x: 12, z: 22 },
    slide: { segment: 'shore wall south face (z=17.91)', start: { x: 22.0, z: 18.65 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'z' },
  },
  world_5: {
    openStart: { x: 52, z: 10 },
    slide: { segment: 'core east wall east face (x=43.0)', start: { x: 43.75, z: 18.0 }, heading: (-3 * Math.PI) / 4, wallKind: 'interior', normalAxis: 'x' },
  },
  pulp_rescue: {
    openStart: { x: 10, z: 16 },
    slide: { segment: 'north gum boundary (z=4.0)', start: { x: 10.0, z: 4.75 }, heading: -Math.PI / 4, wallKind: 'gum', normalAxis: 'z' },
  },
  future_city: {
    openStart: { x: 12, z: 20 },
    slide: { segment: 'north gum boundary (z=5.0)', start: { x: 12.0, z: 5.75 }, heading: -Math.PI / 4, wallKind: 'gum', normalAxis: 'z' },
  },
};

function placeProbe(s: WorldSession, x: number, z: number): void {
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
class CabPilot {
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
      left: pad([0, 0, stickX, stickY], leftDown),
      right: pad([0, 0, snapX, 0], rightDown),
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
interface RoomGoal {
  /** Predicate testing whether world point (x, z) lies inside this room. */
  inRoom: (x: number, z: number) => boolean;
  /** If true, shatter crystals in this room and immediately zip out without sweeping yet (Tokyo sugar cutoff). */
  crystalsOnly?: boolean;
  /** Districts wholly contained inside this room that must seal before leaving. */
  sealBeforeExit?: readonly number[];
  /** Alley entry & exit points to zip to the next room once this room is clean (null on final room). */
  exitZip?: { entry: { x: number; z: number }; exit: { x: number; z: number } };
}

function roomsForCity(id: string): RoomGoal[] {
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

interface RunOutcome {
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

function driveCityToWin(cartridge: WorldCartridge, tier: SpeedTier, maxSimSec: number): RunOutcome {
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

describe('Q3c.4 per-city timed mechanics and Gentle completion check', () => {
  it('enumerates all shipped cartridges plus FUTURE_CITY through production modeFor() and maintains >= 1.5 u/s sweep in acid and along walls across Gentle, Cruise, and Full', () => {
    expect(ALL_CITIES.map(([id]) => id)).toEqual([
      'world_1',
      'world_2',
      'world_3',
      'world_4',
      'world_5',
      'pulp_rescue',
      'future_city',
    ]);
    const ledger: string[] = [];

    for (const [id, cartridge] of ALL_CITIES) {
      const mode = modeFor(cartridge);
      const spec = CITY_SEGMENTS[id];
      expect(spec, `missing segment spec for ${id}`).toBeDefined();

      for (const tier of TIERS) {
        let acidSpeed = 0;
        // A) Sideways sweep in a real acid pool with real QuestInput + TightSpaceDetector.
        {
          const session = new WorldSession(new EventBus());
          session.loadCartridge(cartridge, createDefaultSave(), mode);
          session.mutans = [];
          placeProbe(session, spec.openStart.x, spec.openStart.z);
          const pool = { id: 9001, pos: { ...spec.openStart }, radius: 12, remainingSec: 60 };
          session.acidPools.push(pool);
          const input = new QuestInput();
          input.drive.base = tier === 'gentle' ? 'gentle' : 'cruise';
          input.setView('cab');
          const tight = TightSpaceDetector.forCartridge(cartridge);
          input.resetTightSpace(tight.reset(session.probePos));
          const left = pad([0, 0, 1, 0], tier === 'full' ? [XR_BUTTON.squeeze] : []); // full right strafe
          const right = pad([0, 0, 0, 0], [XR_BUTTON.trigger]);
          const settledSpeeds: number[] = [];
          let inAcidStart = false;
          for (let i = 0; i < 30; i++) {
            input.setTightSpace(tight.update(session.probePos));
            input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: cartridge.worldWidth / 2, y: 0, z: cartridge.worldDepth / 2 }, aim: null, cabHeading: -Math.PI / 2 });
            session.step(QUEST_FIXED_DT, input.command(QUEST_FIXED_DT));
            if (i === 15) inAcidStart = Math.hypot(session.probePos.x - pool.pos.x, session.probePos.z - pool.pos.z) <= pool.radius;
            if (i >= 15) settledSpeeds.push(session.probeSpeed);
          }
          const inAcidEnd = Math.hypot(session.probePos.x - pool.pos.x, session.probePos.z - pool.pos.z) <= pool.radius;
          acidSpeed = Math.min(...settledSpeeds);
          expect(inAcidStart && inAcidEnd, `${id} tier=${tier}: probe must remain inside acid pool across settled window`).toBe(true);
          expect(
            acidSpeed,
            `${id} (${mode}) tier=${tier} segment="open acid strafe" t=${session.getElapsedSec().toFixed(2)}s measured=${acidSpeed.toFixed(3)} u/s`,
          ).toBeGreaterThanOrEqual(PROBE_SWEEP_SPEED_THRESHOLD);
        }

        // B) Wall-sliding sweep at 45 degrees along a real collision wall in this city (proving normal blockage + tangent slide).
        {
          const session = new WorldSession(new EventBus());
          session.loadCartridge(cartridge, createDefaultSave(), mode);
          session.mutans = [];
          placeProbe(session, spec.slide.start.x, spec.slide.start.z);
          const input = new QuestInput();
          input.drive.base = tier === 'gentle' ? 'gentle' : 'cruise';
          input.setView('cab');
          const tight = TightSpaceDetector.forCartridge(cartridge);
          input.resetTightSpace(tight.reset(session.probePos));
          const left = pad([0, 0, 0, -1], tier === 'full' ? [XR_BUTTON.squeeze] : []);
          const right = pad([0, 0, 0, 0], [XR_BUTTON.trigger]);
          let winStart = { x: 0, z: 0 };
          const settledSpeeds: number[] = [];
          for (let i = 0; i < 30; i++) {
            input.setTightSpace(tight.update(session.probePos));
            input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: cartridge.worldWidth / 2, y: 0, z: cartridge.worldDepth / 2 }, aim: null, cabHeading: spec.slide.heading });
            session.step(QUEST_FIXED_DT, input.command(QUEST_FIXED_DT));
            if (i === 15) winStart = { ...session.probePos };
            if (i >= 16) settledSpeeds.push(session.probeSpeed);
          }
          const winEnd = session.probePos;
          const dx = Math.abs(winEnd.x - winStart.x);
          const dz = Math.abs(winEnd.z - winStart.z);
          const normalTravel = spec.slide.normalAxis === 'x' ? dx : dz;
          const tangentTravel = spec.slide.normalAxis === 'x' ? dz : dx;
          const wallSpeed = Math.min(...settledSpeeds);
          expect(normalTravel, `${id} tier=${tier}: wall must block normal motion (${spec.slide.segment})`).toBeLessThan(0.05);
          expect(tangentTravel, `${id} tier=${tier}: probe must slide positively along wall (${spec.slide.segment})`).toBeGreaterThan(0.5);
          expect(
            wallSpeed,
            `${id} (${mode}) tier=${tier} segment="wall slide: ${spec.slide.segment}" t=${session.getElapsedSec().toFixed(2)}s measured=${wallSpeed.toFixed(3)} u/s`,
          ).toBeGreaterThanOrEqual(PROBE_SWEEP_SPEED_THRESHOLD);
          ledger.push(`${id.padEnd(11)} ${tier.padEnd(6)} acid=${acidSpeed.toFixed(2)} u/s  wall=${spec.slide.wallKind.padEnd(8)} slide=${wallSpeed.toFixed(2)} u/s (n=${normalTravel.toFixed(3)}, t=${tangentTravel.toFixed(2)}, ${spec.slide.segment})`);
        }
      }
    }
    console.log(`Q3c.4 per-city wall-slide & acid ledger:\n${ledger.join('\n')}`);
  });

  // These are fixed-step simulations. CI took 5.4 s for rescue and 41 s for all seven cities.
  // Allow slower runners time to finish while keeping the same in-game deadlines and assertions.
  it('Tokyo (world_3) acid clock: witnesses a real sip and player-caused spring buffer + sugar crystal cutoff at Gentle, Cruise, and Full', () => {
    const cartridge = PLAYABLE_CARTRIDGES.world_3;
    for (const tier of TIERS) {
      const bus = new EventBus();
      const session = new WorldSession(bus);
      session.loadCartridge(cartridge, createDefaultSave(), modeFor(cartridge));
      const pilot = new CabPilot(cartridge, tier, session.probeFacingRad);

      let sips = 0;
      let buffered = 0;
      let bufferedBeforeSec = 0;
      let bufferedAfterSec = 0;
      let shattered = 0;

      bus.on('stephan:sip', () => sips++);
      bus.on('stephan:buffered', (e) => {
        buffered++;
        bufferedAfterSec = e.remainingSec;
      });
      bus.on('sucrose:shattered', () => shattered++);

      // Phase 1: sweep south zone until the first real 22 s sip fires (while crystals are still intact).
      for (let i = 0; i < Math.ceil(28 / QUEST_FIXED_DT) && sips === 0; i++) {
        pilot.stepToward(session, { x: 26, z: 22 }, { scrub: true });
      }
      expect(sips, `world_3 tier=${tier}: real stephan:sip must fire`).toBeGreaterThanOrEqual(1);
      bufferedBeforeSec = session.chemistry.getStephanTimerSec();
      expect(bufferedBeforeSec, `world_3 tier=${tier}: acid timer active after sip`).toBeGreaterThan(10);

      // Phase 2: drive to the south-east Saliva Spring (41.0, 19.5) to trigger a player-caused buffer!
      const spring = cartridge.salivaSprings[2]; // (41.0, 19.5), south side of crossing wall
      for (let i = 0; i < Math.ceil(20 / QUEST_FIXED_DT) && buffered === 0; i++) {
        pilot.stepToward(session, spring, { scrub: false });
      }
      expect(buffered, `world_3 tier=${tier}: player-caused stephan:buffered at spring`).toBeGreaterThanOrEqual(1);
      expect(bufferedAfterSec, `world_3 tier=${tier}: spring shortened acid clock`).toBeLessThan(bufferedBeforeSec - 5);

      // Phase 3: shatter all remaining sugar crystals (south side, zip north, north side) to cut off sips for good.
      const rooms = roomsForCity('world_3');
      let roomIdx = 0;
      for (let i = 0; i < Math.ceil(90 / QUEST_FIXED_DT) && session.sucroseCrystals.some((c) => c.intact); i++) {
        const pos = session.probePos;
        if (roomIdx === 0 && rooms[1].inRoom(pos.x, pos.z)) roomIdx = 1;
        const room = rooms[roomIdx];
        const crystal = session.sucroseCrystals.find((c) => c.intact && room.inRoom(c.pos.x, c.pos.z));
        if (crystal) {
          const inRange = Math.hypot(pos.x - crystal.pos.x, pos.z - crystal.pos.z) <= 3.4 && session.flossCooldown <= 0;
          pilot.stepToward(session, crystal.pos, { scrub: true, floss: inRange });
        } else if (room.exitZip) {
          const near = Math.hypot(pos.x - room.exitZip.entry.x, pos.z - room.exitZip.entry.z) <= 1.2 && session.flossCooldown <= 0;
          pilot.stepToward(session, room.exitZip.entry, { scrub: false, floss: near, pointRayAt: near ? room.exitZip.exit : null });
        }
      }
      expect(shattered, `world_3 tier=${tier}: shattered all 4 sugar crystals`).toBe(cartridge.sucroseSpawns.length);
      // Confirm no more sips fire over the next 25 sim seconds once crystals are gone.
      const sipsAtCutoff = sips;
      for (let i = 0; i < Math.ceil(25 / QUEST_FIXED_DT); i++) {
        pilot.stepToward(session, null);
      }
      expect(sips, `world_3 tier=${tier}: no further sips after sugar cutoff`).toBe(sipsAtCutoff);
    }
  }, 15_000);

  it('Pulp Rescue (pulp_rescue): achieves mission:complete.won === true within 90 sim seconds at Gentle, Cruise, and Full', () => {
    const cartridge = PLAYABLE_CARTRIDGES.pulp_rescue;
    const rows: string[] = [];
    for (const tier of TIERS) {
      const out = driveCityToWin(cartridge, tier, PULP_RESCUE_DURATION_SEC + 1);
      expect(
        out.won,
        `pulp_rescue tier=${tier}: must win within ${PULP_RESCUE_DURATION_SEC}s (got won=${out.won}, t=${out.elapsedSec.toFixed(1)}s, clean=${(out.cleanRatio * 100).toFixed(1)}%)`,
      ).toBe(true);
      expect(out.elapsedSec).toBeLessThanOrEqual(PULP_RESCUE_DURATION_SEC);
      rows.push(`pulp_rescue ${tier.padEnd(6)} won=${out.won} in ${out.elapsedSec.toFixed(1)}s / ${PULP_RESCUE_DURATION_SEC}s (clean ${(out.cleanRatio * 100).toFixed(1)}%)`);
    }
    console.log(`Q3c.4 Pulp Rescue timed check:\n${rows.join('\n')}`);
  }, 15_000);

  it('Gentle can finish every shipped city plus FUTURE_CITY (real winning routes through QuestInput + TightSpaceDetector)', () => {
    const rows: string[] = [];
    for (const [id, cartridge] of ALL_CITIES) {
      const mechanics = {
        alleys: cartridge.interdentalAlleys.length > 0 ? `${cartridge.interdentalAlleys.length}` : 'absent',
        springs: cartridge.salivaSprings.length > 0 ? `${cartridge.salivaSprings.length}` : 'absent',
        sugar: cartridge.sucroseSpawns.length > 0 ? `${cartridge.sucroseSpawns.length}` : 'absent',
        acidClock: cartridge.stephanSipIntervalSec ? `${cartridge.stephanSipIntervalSec}s` : 'absent',
        erosion: cartridge.erosionZones?.length ? `${cartridge.erosionZones.length}` : 'absent',
        epsDomes: cartridge.epsDomes?.length ? `${cartridge.epsDomes.length}` : 'absent',
        rescue: modeFor(cartridge) === 'PULP_RESCUE' ? `${PULP_RESCUE_DURATION_SEC}s` : 'absent',
      };
      // Explicit absent-mechanic verification on FUTURE_CITY.
      if (id === 'future_city') {
        expect(mechanics.alleys).toBe('absent');
        expect(mechanics.springs).toBe('absent');
        expect(mechanics.sugar).toBe('absent');
      }
      // ARCADE stages are untimed (FUTURE_CITY spreads pulpRescue's parTimeSec=90 onto a 40x30 ARCADE board);
      // PULP_RESCUE keeps its strict 90 s countdown.
      const limit = modeFor(cartridge) === 'PULP_RESCUE' ? PULP_RESCUE_DURATION_SEC + 1 : Math.max(360, cartridge.parTimeSec * 1.5);
      const out = driveCityToWin(cartridge, 'gentle', limit);
      expect(
        out.won,
        `${id} tier=gentle must finish with won=true (t=${out.elapsedSec.toFixed(1)}s, clean=${(out.cleanRatio * 100).toFixed(1)}%, districts=${JSON.stringify(out.districtClean)}, unrestored=${out.unrestoredSites}, room=${out.roomIdx}, pos=${JSON.stringify(out.probePos)}, surges=${out.surges}, sealed=${JSON.stringify(out.sealed)})`,
      ).toBe(true);
      // Confirm each city's real mechanics actually fired during the winning Gentle route.
      if (id.startsWith('world_')) expect(out.zips, `${id}: expected >= 1 alley zip`).toBeGreaterThanOrEqual(1);
      if (id === 'world_4') expect(out.infusions, `${id}: expected Fluorapatite infusion`).toBeGreaterThanOrEqual(1);
      if (id === 'world_5') expect(out.domesCracked, `${id}: expected EPS domes cracked`).toBeGreaterThanOrEqual(1);
      rows.push(
        `${id.padEnd(11)} mode=${modeFor(cartridge).padEnd(11)} won=${out.won} t=${out.elapsedSec.toFixed(1)}s (par ${cartridge.parTimeSec}s) zips=${out.zips} domes=${out.domesCracked} inf=${out.infusions} surges=${out.surges} clean=${(out.cleanRatio * 100).toFixed(1)}% mechanics=${JSON.stringify(mechanics)}`,
      );
    }
    console.log(`Q3c.4 Gentle completion ledger (all 7 cities):\n${rows.join('\n')}`);
  }, 120_000);
});
