// Pure Quest VR wall-aware city wayfinder (no DOM, no three.js, no WebXR).
// Built once on city mount from solidCabWalls(cartridge) and cartridge.interdentalAlleys,
// then updated on 10 Hz ticks only when HYDRA-1 changes cell via a zero-allocation Dial bucket-queue Dijkstra.
//
// Solves inter-section navigation across all 5 campaign cities + Pulp Rescue without hardcoding
// any city coordinates or modifying shared WorldSession / CollisionSystem physics:
// - Flood-fills true walkable areas (excluding narrow 0.90 u interdental alleys).
// - Registers an alley as a crossing gate ONLY when its two ends connect DIFFERENT walking areas
//   (automatically ignoring walkable-around stubs like Toronto's molar crevice & New Orleans's west stub).
// - Computes full walking + gate costs so multi-hop routes (e.g., Accra's north jetty + Gap 1 vs Gap 2,
//   New Orleans East -> Middle -> West) always choose the genuinely shortest path.
// - Traces line-of-sight waypoints around interior dividers so the cockpit compass needle never points
//   through a solid tooth wall.

import { PROBE_RADIUS } from '../../config/gameConfig';
import { circleIntersectsAABB, playableBounds } from '../../engine/physics/CollisionSystem';
import type { AABB2D, Vec2, WorldCartridge } from '../../engine/types';
import { zoneIndexAt } from '../../ui/hudHelpers';
import { solidCabWalls } from '../cockpit/cabWalls';

/** Grid resolution in cartridge units (128 x 64 = 8,192 cells on a 64 x 32 city). */
export const NAV_CELL_SIZE = 0.5;
/** Clearance radius for cell walkability (just inside PROBE_RADIUS = 0.65; cleanly blocks 0.90 u alleys). */
export const NAV_WALK_CLEARANCE = 0.63;
/** Cost units per cartridge unit (straight 0.5 u step = 10, diagonal 0.707 u = 14). */
const COST_PER_UNIT = 20;
const STEP_STRAIGHT = 10;
const STEP_DIAG = 14;
/** Extra cost penalty (units) for taking a Floss Zip gate so walking around open corridors is preferred. */
const GATE_PENALTY_UNITS = 2.0;
/** Hysteresis discount (units) applied to the previously active gate to prevent flip-flopping at midpoints. */
export const GATE_HYSTERESIS_UNITS = 1.5;
const GATE_HYSTERESIS_COST = Math.round(GATE_HYSTERESIS_UNITS * COST_PER_UNIT);
const INF_DIST = 0xffff;
const BUCKET_MOD = 256;
const MIN_REGION_CELLS = 4;

/** 8-neighbor offsets and their integer costs. */
const NBR_DX = [1, -1, 0, 0, 1, 1, -1, -1] as const;
const NBR_DZ = [0, 0, 1, -1, 1, -1, 1, -1] as const;
const NBR_COST = [
  STEP_STRAIGHT,
  STEP_STRAIGHT,
  STEP_STRAIGHT,
  STEP_STRAIGHT,
  STEP_DIAG,
  STEP_DIAG,
  STEP_DIAG,
  STEP_DIAG,
] as const;

export interface WayfinderGate {
  /** Index of this directed gate edge in `CityWayfinder.gates`. */
  readonly edgeIndex: number;
  /** Index of the underlying alley in `cartridge.interdentalAlleys`. */
  readonly alleyIndex: number;
  readonly alleyId: string;
  readonly fromCell: number;
  readonly toCell: number;
  readonly fromRegion: number;
  readonly toRegion: number;
  readonly entry: Vec2;
  readonly exit: Vec2;
  readonly approachX: number;
  readonly approachZ: number;
  /** District index containing the gate's far exit. */
  readonly toDistrict: number;
  /** Directed gate transition cost in integer nav units. */
  readonly baseCost: number;
}

export interface RouteGateInfo {
  readonly alleyIndex: number;
  readonly alleyId: string;
  readonly entry: Vec2;
  readonly exit: Vec2;
  readonly approachX: number;
  readonly approachZ: number;
  readonly toRegion: number;
  readonly toDistrict: number;
}

export type RouteKind = 'direct' | 'detour' | 'gate';

export interface RouteResult {
  waypointX: number;
  waypointZ: number;
  gate: RouteGateInfo | null;
  kind: RouteKind;
  /** Total path cost in cartridge units (or straight-line fallback if unreachable). */
  costUnits: number;
}

export function createRouteResultScratch(): RouteResult {
  return {
    waypointX: 0,
    waypointZ: 0,
    gate: null,
    kind: 'direct',
    costUnits: 0,
  };
}

/**
 * Exact 2D slab segment-vs-AABB intersection test against `box` expanded outward by `pad`.
 * Returns true if the open/closed segment `(ax, az) -> (bx, bz)` enters the padded box.
 */
export function segmentIntersectsExpandedAABB(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: AABB2D,
  pad: number,
): boolean {
  const minX = box.minX - pad;
  const maxX = box.maxX + pad;
  const minZ = box.minZ - pad;
  const maxZ = box.maxZ + pad;

  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-12) {
    if (ax <= minX || ax >= maxX) return false;
  } else {
    let t1 = (minX - ax) / dx;
    let t2 = (maxX - ax) / dx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin >= tMax) return false;
  }

  if (Math.abs(dz) < 1e-12) {
    if (az <= minZ || az >= maxZ) return false;
  } else {
    let t1 = (minZ - az) / dz;
    let t2 = (maxZ - az) / dz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin >= tMax) return false;
  }

  return tMax > 1e-5 && tMin < 1 - 1e-5;
}

/** True when the straight segment from `(ax, az)` to `(bx, bz)` clears every wall expanded by `pad`. */
export function segmentClearOfWalls(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  walls: readonly AABB2D[],
  pad: number = NAV_WALK_CLEARANCE * 0.96,
): boolean {
  for (let i = 0; i < walls.length; i++) {
    if (segmentIntersectsExpandedAABB(ax, az, bx, bz, walls[i], pad)) return false;
  }
  return true;
}

export class CityWayfinder {
  readonly cols: number;
  readonly rows: number;
  readonly cellCount: number;
  readonly worldWidth: number;
  readonly worldDepth: number;
  readonly solidWalls: readonly AABB2D[];
  /** Number of distinct connected walking areas (>= 4 cells each). */
  readonly regionCount: number;
  /** Distinct physical alley indices that connect two different walking areas (stubs excluded). */
  readonly gateAlleyCount: number;
  /** Directed gate edges between different walking areas. */
  readonly gates: readonly WayfinderGate[];
  /** Whether each walking area touches the outer playable border (false => enclosed core like Aurora's). */
  readonly regionTouchesBorder: readonly boolean[];

  private readonly walkable: Uint8Array;
  private readonly regionId: Int16Array;
  private readonly cellGateHead: Int32Array;
  private readonly gateNextForCell: Int32Array;
  private readonly gateInfoCache: readonly RouteGateInfo[];

  // Pre-allocated Dijkstra working buffers (zero per-tick allocations).
  private readonly dist: Uint16Array;
  private readonly parent: Int32Array;
  private readonly firstGate: Int16Array;
  private readonly bucketHead = new Int32Array(BUCKET_MOD);
  private readonly bucketNext: Int32Array;
  private readonly bucketPrev: Int32Array;
  private readonly bucketOf: Int16Array;
  private readonly pathTrace: Int32Array;
  private queuedCount = 0;

  // Cached source state so 10 Hz updates skip redundant searches when cell & preferred gate are unchanged.
  private lastSourceCell = -2;
  private lastPreferredAlley = -2;
  private lastProbeX = 0;
  private lastProbeZ = 0;
  private fieldReady = false;
  private preferredAlleyIndex = -1;

  /** Pre-bound zero-allocation cost callback suitable for passing directly into `nextGoal(..., costFn)`. */
  readonly costFn: (x: number, z: number) => number;
  /** Pre-bound zero-allocation region lookup suitable for passing into `DirtyPatchCache.mount(..., regionOf)`. */
  readonly regionOfFn: (x: number, z: number) => number;

  constructor(cartridge: WorldCartridge) {
    this.worldWidth = cartridge.worldWidth;
    this.worldDepth = cartridge.worldDepth;
    this.cols = Math.max(1, Math.ceil(cartridge.worldWidth / NAV_CELL_SIZE));
    this.rows = Math.max(1, Math.ceil(cartridge.worldDepth / NAV_CELL_SIZE));
    this.cellCount = this.cols * this.rows;
    this.solidWalls = solidCabWalls(cartridge);

    this.walkable = new Uint8Array(this.cellCount);
    this.regionId = new Int16Array(this.cellCount);
    this.regionId.fill(-1);
    this.dist = new Uint16Array(this.cellCount);
    this.dist.fill(INF_DIST);
    this.parent = new Int32Array(this.cellCount);
    this.parent.fill(-1);
    this.firstGate = new Int16Array(this.cellCount);
    this.firstGate.fill(-1);
    this.bucketNext = new Int32Array(this.cellCount);
    this.bucketNext.fill(-1);
    this.bucketPrev = new Int32Array(this.cellCount);
    this.bucketPrev.fill(-1);
    this.bucketOf = new Int16Array(this.cellCount);
    this.bucketOf.fill(-1);
    this.pathTrace = new Int32Array(this.cellCount);

    const clampPad = PROBE_RADIUS + 0.5;
    const minWorldX = clampPad;
    const maxWorldX = cartridge.worldWidth - clampPad;
    const minWorldZ = clampPad;
    const maxWorldZ = cartridge.worldDepth - clampPad;

    // 1. Mark walkable 0.5 u cells.
    for (let gz = 0; gz < this.rows; gz++) {
      const wz = (gz + 0.5) * NAV_CELL_SIZE;
      if (wz < minWorldZ || wz > maxWorldZ) continue;
      for (let gx = 0; gx < this.cols; gx++) {
        const wx = (gx + 0.5) * NAV_CELL_SIZE;
        if (wx < minWorldX || wx > maxWorldX) continue;
        let blocked = false;
        for (let wi = 0; wi < this.solidWalls.length; wi++) {
          if (circleIntersectsAABB(wx, wz, NAV_WALK_CLEARANCE, this.solidWalls[wi])) {
            blocked = true;
            break;
          }
        }
        if (!blocked) this.walkable[gz * this.cols + gx] = 1;
      }
    }

    // 2. 4-connected flood fill to assign region IDs (discard tiny disconnected pockets < 4 cells).
    const pb = playableBounds(cartridge);
    const borderMargin = 1.6;
    const queue = new Int32Array(this.cellCount);
    const touchesBorder: boolean[] = [];
    let nextRegion = 0;

    for (let c = 0; c < this.cellCount; c++) {
      if (!this.walkable[c] || this.regionId[c] !== -1) continue;
      let qHead = 0;
      let qTail = 0;
      queue[qTail++] = c;
      this.regionId[c] = nextRegion;
      let touches = false;

      while (qHead < qTail) {
        const cur = queue[qHead++];
        const cx = cur % this.cols;
        const cz = (cur - cx) / this.cols;
        const wx = (cx + 0.5) * NAV_CELL_SIZE;
        const wz = (cz + 0.5) * NAV_CELL_SIZE;
        if (
          wx <= pb.minX + borderMargin ||
          wx >= pb.maxX - borderMargin ||
          wz <= pb.minZ + borderMargin ||
          wz >= pb.maxZ - borderMargin
        ) {
          touches = true;
        }
        // 4 orthogonal neighbors.
        if (cx + 1 < this.cols) {
          const n = cur + 1;
          if (this.walkable[n] && this.regionId[n] === -1) {
            this.regionId[n] = nextRegion;
            queue[qTail++] = n;
          }
        }
        if (cx > 0) {
          const n = cur - 1;
          if (this.walkable[n] && this.regionId[n] === -1) {
            this.regionId[n] = nextRegion;
            queue[qTail++] = n;
          }
        }
        if (cz + 1 < this.rows) {
          const n = cur + this.cols;
          if (this.walkable[n] && this.regionId[n] === -1) {
            this.regionId[n] = nextRegion;
            queue[qTail++] = n;
          }
        }
        if (cz > 0) {
          const n = cur - this.cols;
          if (this.walkable[n] && this.regionId[n] === -1) {
            this.regionId[n] = nextRegion;
            queue[qTail++] = n;
          }
        }
      }

      if (qTail < MIN_REGION_CELLS) {
        for (let k = 0; k < qTail; k++) {
          const idx = queue[k];
          this.regionId[idx] = -1;
          this.walkable[idx] = 0;
        }
      } else {
        touchesBorder.push(touches);
        nextRegion++;
      }
    }

    this.regionCount = nextRegion;
    this.regionTouchesBorder = touchesBorder;

    // 3. Build directed crossing gates from cartridge.interdentalAlleys (ONLY when ends link DIFFERENT regions).
    const builtGates: WayfinderGate[] = [];
    const distinctAlleys = new Set<number>();
    for (let ai = 0; ai < cartridge.interdentalAlleys.length; ai++) {
      const alley = cartridge.interdentalAlleys[ai];
      const dx = alley.endpointB.x - alley.endpointA.x;
      const dz = alley.endpointB.z - alley.endpointA.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const ux = dx / len;
      const uz = dz / len;

      const rawAX = alley.endpointA.x - 0.75 * ux;
      const rawAZ = alley.endpointA.z - 0.75 * uz;
      const rawBX = alley.endpointB.x + 0.75 * ux;
      const rawBZ = alley.endpointB.z + 0.75 * uz;

      const cellA = this.nearestWalkableCell(rawAX, rawAZ, 1.5);
      const cellB = this.nearestWalkableCell(rawBX, rawBZ, 1.5);
      if (cellA < 0 || cellB < 0) continue;

      const regA = this.regionId[cellA];
      const regB = this.regionId[cellB];
      if (regA < 0 || regB < 0 || regA === regB) continue; // Walk-around stub: skip!

      const baseCost = Math.max(STEP_STRAIGHT, Math.round((len + GATE_PENALTY_UNITS) * COST_PER_UNIT));
      const exitBClear = !cartridge.wallBoxes.some((w) =>
        circleIntersectsAABB(alley.endpointB.x, alley.endpointB.z, PROBE_RADIUS * 0.95, w),
      );
      const exitAClear = !cartridge.wallBoxes.some((w) =>
        circleIntersectsAABB(alley.endpointA.x, alley.endpointA.z, PROBE_RADIUS * 0.95, w),
      );

      if (exitBClear) {
        const ax = (cellA % this.cols + 0.5) * NAV_CELL_SIZE;
        const az = (Math.floor(cellA / this.cols) + 0.5) * NAV_CELL_SIZE;
        builtGates.push({
          edgeIndex: builtGates.length,
          alleyIndex: ai,
          alleyId: alley.id,
          fromCell: cellA,
          toCell: cellB,
          fromRegion: regA,
          toRegion: regB,
          entry: alley.endpointA,
          exit: alley.endpointB,
          approachX: ax,
          approachZ: az,
          toDistrict: zoneIndexAt(alley.endpointB.x, alley.endpointB.z, cartridge.districts),
          baseCost,
        });
        distinctAlleys.add(ai);
      }
      if (exitAClear) {
        const bx = (cellB % this.cols + 0.5) * NAV_CELL_SIZE;
        const bz = (Math.floor(cellB / this.cols) + 0.5) * NAV_CELL_SIZE;
        builtGates.push({
          edgeIndex: builtGates.length,
          alleyIndex: ai,
          alleyId: alley.id,
          fromCell: cellB,
          toCell: cellA,
          fromRegion: regB,
          toRegion: regA,
          entry: alley.endpointB,
          exit: alley.endpointA,
          approachX: bx,
          approachZ: bz,
          toDistrict: zoneIndexAt(alley.endpointA.x, alley.endpointA.z, cartridge.districts),
          baseCost,
        });
        distinctAlleys.add(ai);
      }
    }

    this.gates = builtGates;
    this.gateAlleyCount = distinctAlleys.size;
    this.gateInfoCache = builtGates.map((g) => ({
      alleyIndex: g.alleyIndex,
      alleyId: g.alleyId,
      entry: g.entry,
      exit: g.exit,
      approachX: g.approachX,
      approachZ: g.approachZ,
      toRegion: g.toRegion,
      toDistrict: g.toDistrict,
    }));

    this.cellGateHead = new Int32Array(this.cellCount);
    this.cellGateHead.fill(-1);
    this.gateNextForCell = new Int32Array(builtGates.length);
    this.gateNextForCell.fill(-1);
    for (let i = builtGates.length - 1; i >= 0; i--) {
      const fc = builtGates[i].fromCell;
      this.gateNextForCell[i] = this.cellGateHead[fc];
      this.cellGateHead[fc] = i;
    }

    this.costFn = (x: number, z: number) => this.costTo(x, z);
    this.regionOfFn = (x: number, z: number) => this.regionAt(x, z);
  }

  /** Returns the walking area id at world `(x, z)`, snapping within `snapRadius` (default 1.0 u), or `-1`. */
  regionAt(x: number, z: number, snapRadius = 1.0): number {
    const c = this.nearestWalkableCell(x, z, snapRadius);
    return c >= 0 ? this.regionId[c] : -1;
  }

  /** True when walking area `reg` is an enclosed interior core (does not touch the outer play bounds). */
  isEnclosedCoreRegion(reg: number): boolean {
    return reg >= 0 && reg < this.regionTouchesBorder.length && !this.regionTouchesBorder[reg];
  }

  /** Clears cached hysteresis (call on city mount or after crossing a gate). */
  clearPreferredGate(): void {
    this.preferredAlleyIndex = -1;
  }

  /** Cell index containing `(x, z)` clamped into grid bounds. */
  cellIndexOf(x: number, z: number): number {
    const gx = Math.max(0, Math.min(this.cols - 1, Math.floor(x / NAV_CELL_SIZE)));
    const gz = Math.max(0, Math.min(this.rows - 1, Math.floor(z / NAV_CELL_SIZE)));
    return gz * this.cols + gx;
  }

  /** Nearest walkable cell to `(x, z)` within `maxDist` cartridge units, or `-1`. */
  nearestWalkableCell(x: number, z: number, maxDist: number): number {
    const center = this.cellIndexOf(x, z);
    if (this.walkable[center]) return center;

    const rCells = Math.ceil(maxDist / NAV_CELL_SIZE);
    const cx = center % this.cols;
    const cz = (center - cx) / this.cols;
    const x0 = Math.max(0, cx - rCells);
    const x1 = Math.min(this.cols - 1, cx + rCells);
    const z0 = Math.max(0, cz - rCells);
    const z1 = Math.min(this.rows - 1, cz + rCells);
    const maxSq = maxDist * maxDist;

    let best = -1;
    let bestSq = Infinity;
    for (let gz = z0; gz <= z1; gz++) {
      const wz = (gz + 0.5) * NAV_CELL_SIZE;
      const dz = wz - z;
      const rowOff = gz * this.cols;
      for (let gx = x0; gx <= x1; gx++) {
        const idx = rowOff + gx;
        if (!this.walkable[idx]) continue;
        const wx = (gx + 0.5) * NAV_CELL_SIZE;
        const dx = wx - x;
        const dSq = dx * dx + dz * dz;
        if (dSq <= maxSq && (dSq < bestSq - 1e-9 || (Math.abs(dSq - bestSq) <= 1e-9 && idx < best))) {
          bestSq = dSq;
          best = idx;
        }
      }
    }
    return best;
  }

  private pushBucket(cell: number, d: number): void {
    const bucketOf = this.bucketOf;
    const bucketPrev = this.bucketPrev;
    const bucketNext = this.bucketNext;
    const bucketHead = this.bucketHead;
    const oldB = bucketOf[cell];
    if (oldB !== -1) {
      // Unlink from old bucket in O(1) (decrease-key).
      const prev = bucketPrev[cell];
      const next = bucketNext[cell];
      if (prev !== -1) bucketNext[prev] = next;
      else bucketHead[oldB] = next;
      if (next !== -1) bucketPrev[next] = prev;
    } else {
      this.queuedCount++;
    }
    const b = d & (BUCKET_MOD - 1);
    const oldHead = bucketHead[b];
    bucketPrev[cell] = -1;
    bucketNext[cell] = oldHead;
    if (oldHead !== -1) bucketPrev[oldHead] = cell;
    bucketHead[b] = cell;
    bucketOf[cell] = b;
  }

  /**
   * Recomputes the walking-distance & gate field from HYDRA-1's current position `(probeX, probeZ)`.
   * Skips work if the probe cell and active hysteresis gate are unchanged (zero allocations).
   */
  updateFrom(probeX: number, probeZ: number, force = false): void {
    this.lastProbeX = probeX;
    this.lastProbeZ = probeZ;
    const rawCell = this.cellIndexOf(probeX, probeZ);
    if (!force && this.fieldReady && rawCell === this.lastSourceCell && this.preferredAlleyIndex === this.lastPreferredAlley) {
      return;
    }
    this.lastSourceCell = rawCell;
    this.lastPreferredAlley = this.preferredAlleyIndex;

    const dist = this.dist;
    const parent = this.parent;
    const firstGate = this.firstGate;
    const bucketHead = this.bucketHead;
    const bucketNext = this.bucketNext;
    const bucketPrev = this.bucketPrev;
    const bucketOf = this.bucketOf;

    dist.fill(INF_DIST);
    parent.fill(-1);
    firstGate.fill(-1);
    bucketHead.fill(-1);
    bucketOf.fill(-1);
    this.queuedCount = 0;

    if (this.walkable[rawCell]) {
      dist[rawCell] = 0;
      this.pushBucket(rawCell, 0);
    } else {
      // Probe perched in a V-notch or hugging a wall: seed from all walkable cells within 1.0 u.
      const cx = rawCell % this.cols;
      const cz = (rawCell - cx) / this.cols;
      const rCells = Math.ceil(1.0 / NAV_CELL_SIZE);
      const x0 = Math.max(0, cx - rCells);
      const x1 = Math.min(this.cols - 1, cx + rCells);
      const z0 = Math.max(0, cz - rCells);
      const z1 = Math.min(this.rows - 1, cz + rCells);
      for (let gz = z0; gz <= z1; gz++) {
        const wz = (gz + 0.5) * NAV_CELL_SIZE;
        const rowOff = gz * this.cols;
        for (let gx = x0; gx <= x1; gx++) {
          const idx = rowOff + gx;
          if (!this.walkable[idx]) continue;
          const wx = (gx + 0.5) * NAV_CELL_SIZE;
          const dUnits = Math.hypot(wx - probeX, wz - probeZ);
          if (dUnits <= 1.05) {
            const initD = Math.min(40, Math.round(dUnits * COST_PER_UNIT));
            if (initD < dist[idx]) {
              dist[idx] = initD;
              this.pushBucket(idx, initD);
            }
          }
        }
      }
      if (this.queuedCount === 0) {
        const snap = this.nearestWalkableCell(probeX, probeZ, 2.5);
        if (snap >= 0) {
          dist[snap] = 0;
          this.pushBucket(snap, 0);
        }
      }
    }

    const cols = this.cols;
    const rows = this.rows;
    const walkable = this.walkable;
    const gates = this.gates;
    const cellGateHead = this.cellGateHead;
    const gateNextForCell = this.gateNextForCell;
    const prefAlley = this.preferredAlleyIndex;

    let curDist = 0;
    let maxGuard = 0;
    while (this.queuedCount > 0 && maxGuard < 16384) {
      const b = curDist & (BUCKET_MOD - 1);
      if (bucketHead[b] === -1) {
        curDist++;
        maxGuard++;
        continue;
      }
      maxGuard = 0;
      while (bucketHead[b] !== -1) {
        const u = bucketHead[b];
        const nextU = bucketNext[u];
        bucketHead[b] = nextU;
        if (nextU !== -1) bucketPrev[nextU] = -1;
        bucketNext[u] = -1;
        bucketPrev[u] = -1;
        bucketOf[u] = -1;
        this.queuedCount--;

        const du = dist[u];

        const ux = u % cols;
        const uz = (u - ux) / cols;
        const uGate = firstGate[u];

        // 8-connected walk edges (diagonals require both orthogonal neighbors walkable so corners never leak).
        for (let k = 0; k < 8; k++) {
          const nx = ux + NBR_DX[k];
          const nz = uz + NBR_DZ[k];
          if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
          const v = nz * cols + nx;
          if (!walkable[v]) continue;
          if (k >= 4) {
            if (!walkable[uz * cols + nx] || !walkable[nz * cols + ux]) continue;
          }
          const nd = du + NBR_COST[k];
          if (nd < dist[v]) {
            dist[v] = nd;
            parent[v] = u;
            firstGate[v] = uGate;
            this.pushBucket(v, nd);
          } else if (nd === dist[v] && uGate >= 0 && firstGate[v] >= 0) {
            // Deterministic tie-break: lower alleyIndex wins (Aurora symmetric airlocks / Tokyo gaps).
            if (gates[uGate].alleyIndex < gates[firstGate[v]].alleyIndex) {
              parent[v] = u;
              firstGate[v] = uGate;
            }
          }
        }

        // Directed crossing gate edges leaving cell `u`.
        for (let gi = cellGateHead[u]; gi !== -1; gi = gateNextForCell[gi]) {
          const g = gates[gi];
          const edgeCost =
            g.alleyIndex === prefAlley ? Math.max(STEP_STRAIGHT, g.baseCost - GATE_HYSTERESIS_COST) : g.baseCost;
          const nd = du + edgeCost;
          const v = g.toCell;
          const nextFirst = uGate >= 0 ? uGate : gi;
          if (nd < dist[v]) {
            dist[v] = nd;
            parent[v] = u;
            firstGate[v] = nextFirst;
            this.pushBucket(v, nd);
          } else if (nd === dist[v] && firstGate[v] >= 0 && gates[nextFirst].alleyIndex < gates[firstGate[v]].alleyIndex) {
            parent[v] = u;
            firstGate[v] = nextFirst;
          }
        }
      }
      curDist++;
    }

    this.fieldReady = true;
  }

  /**
   * Walking (+ gate) cost in cartridge units from the last `updateFrom` probe position to `(x, z)`.
   * Snaps targets inside walls/borders to the nearest walkable cell within 2.0 u; falls back to Euclidean distance.
   */
  costTo(x: number, z: number): number {
    if (!this.fieldReady) return Math.hypot(x - this.lastProbeX, z - this.lastProbeZ);
    const targetCell = this.nearestWalkableCell(x, z, 2.0);
    if (targetCell >= 0) {
      const d = this.dist[targetCell];
      if (d < INF_DIST) {
        const cx = (targetCell % this.cols + 0.5) * NAV_CELL_SIZE;
        const cz = (Math.floor(targetCell / this.cols) + 0.5) * NAV_CELL_SIZE;
        return d / COST_PER_UNIT + Math.hypot(x - cx, z - cz);
      }
    }
    return Math.hypot(x - this.lastProbeX, z - this.lastProbeZ) + 1000;
  }

  /**
   * Routes from the current probe position to `(goalX, goalZ)`, returning a line-of-sight safe waypoint
   * and the first crossing gate (if any). Pass a pre-allocated `out` scratch object for zero allocations.
   */
  route(goalX: number, goalZ: number, out?: RouteResult): RouteResult {
    const res = out ?? createRouteResultScratch();
    const px = this.lastProbeX;
    const pz = this.lastProbeZ;

    if (!this.fieldReady) {
      res.waypointX = goalX;
      res.waypointZ = goalZ;
      res.gate = null;
      res.kind = 'direct';
      res.costUnits = Math.hypot(goalX - px, goalZ - pz);
      return res;
    }

    const goalCell = this.nearestWalkableCell(goalX, goalZ, 2.0);
    if (goalCell < 0 || this.dist[goalCell] >= INF_DIST) {
      res.waypointX = goalX;
      res.waypointZ = goalZ;
      res.gate = null;
      res.kind = 'direct';
      res.costUnits = Math.hypot(goalX - px, goalZ - pz);
      this.preferredAlleyIndex = -1;
      return res;
    }

    const totalCost = this.dist[goalCell] / COST_PER_UNIT;
    const fgIdx = this.firstGate[goalCell];
    const activeGate = fgIdx >= 0 ? this.gateInfoCache[fgIdx] : null;
    this.preferredAlleyIndex = activeGate ? activeGate.alleyIndex : -1;

    // Trace cell chain inside our CURRENT walking region (either to the first gate's approach cell, or to goalCell).
    const localEndCell = activeGate ? this.gates[fgIdx].fromCell : goalCell;
    let traceLen = 0;
    let cur = localEndCell;
    while (cur >= 0 && traceLen < this.pathTrace.length) {
      this.pathTrace[traceLen++] = cur;
      const p = this.parent[cur];
      if (p < 0 || p === cur) break;
      cur = p;
    }

    // Desired exact endpoint inside our walking area (gate approach point or actual goal if clear).
    const exactEndX = activeGate ? activeGate.approachX : goalX;
    const exactEndZ = activeGate ? activeGate.approachZ : goalZ;

    // First check direct line-of-sight straight to the exact endpoint (most common open-street case).
    const losPad = PROBE_RADIUS * 0.96;
    if (segmentClearOfWalls(px, pz, exactEndX, exactEndZ, this.solidWalls, losPad)) {
      res.waypointX = exactEndX;
      res.waypointZ = exactEndZ;
      res.gate = activeGate;
      res.kind = activeGate ? 'gate' : 'direct';
      res.costUnits = totalCost;
      return res;
    }

    // Otherwise scan from the FARTHEST cell along the local path back toward the probe and pick the
    // farthest cell with clear line-of-sight (bends smoothly around dividers like New Orleans's x=32 wall!).
    let chosenX = exactEndX;
    let chosenZ = exactEndZ;
    let found = false;
    for (let i = 0; i < traceLen; i++) {
      const c = this.pathTrace[i];
      const wx = (c % this.cols + 0.5) * NAV_CELL_SIZE;
      const wz = (Math.floor(c / this.cols) + 0.5) * NAV_CELL_SIZE;
      if (segmentClearOfWalls(px, pz, wx, wz, this.solidWalls, losPad)) {
        chosenX = wx;
        chosenZ = wz;
        found = true;
        break;
      }
    }

    if (!found && traceLen > 0) {
      // Probe hugging a wall corner: step toward the closest cell on the path.
      const c = this.pathTrace[traceLen - 1];
      chosenX = (c % this.cols + 0.5) * NAV_CELL_SIZE;
      chosenZ = (Math.floor(c / this.cols) + 0.5) * NAV_CELL_SIZE;
    }

    res.waypointX = chosenX;
    res.waypointZ = chosenZ;
    res.gate = activeGate;
    res.kind = activeGate ? 'gate' : 'detour';
    res.costUnits = totalCost;
    return res;
  }
}
