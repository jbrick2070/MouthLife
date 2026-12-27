// G3.2: where a city's street props stand, as a pure function of its cartridge, its authored route
// (propRoutes.ts), its starting ground (terrain heights and plaque) and its authored landmark spot.
// No renderer, no randomness beyond a fixed hash: the same cartridge always gives the same props, so the
// vitest can check every rule without drawing anything (tests/questProps.test.ts).
//
// - Kerb lamps: every LAMP_SPACING_M along the south, east and west kerbs (LAMP_INSET_M in from the gum)
//   and along both sides of the city's own walls, on clean ground. Not on the north kerb: the skyline
//   stands north of the board, and lamps there would stand across its towers' feet, which G2's haze
//   grounds. At most LAMP_CAP, thinned evenly.
// - District gates: one where the route first crosses each district border on a driven segment, its
//   opening across the route; each pillar is checked on its own, so the route runs between them.
// - Crumbs (sugar cubes and wrapped sweets): along the margin bands, on dirty ground; they go when it is
//   cleaned (streetProps.ts pops them).
// - The no-art horizon ring: PYLON_COUNT pylons on the gum beyond the board, 4-9 m tall; the one due
//   north is gold and the tallest, with a five-point star on top.
// - The landmark: one per city with skyline art, at its authored spot (LANDMARKS), single instance.
//
// Every footprint keeps KIT_CLEARANCE_M (landmarks LANDMARK_CLEARANCE_M) from the route's segments,
// entity spawns and colony rings (their ring radius added), stays clear of walls and the gum, keeps
// alley mouths open (FLOSS_ZIP_ENTRY_DIST), and does not overlap another prop.

import { FLOSS_ZIP_ENTRY_DIST } from '../../config/gameConfig';
import { buildAlleyWalls, playableBounds } from '../../engine/physics/CollisionSystem';
import type { AABB2D, Vec2, WorldCartridge } from '../../engine/types';
import { COLONY_RING_DIAMETER_M } from './closeUp';
import { routeFor, segmentDistance, type PropRoute } from './propRoutes';

/** Kit props keep this far from the route, spawns and colony rings (metres; cab units are metres). */
export const KIT_CLEARANCE_M = 1.2;
/** Landmarks keep this far. */
export const LANDMARK_CLEARANCE_M = 3;
/** Ground at or over this starting plaque density is dirty (margin bands start at 0.8, the base pellicle is under 0.6). */
export const DIRTY_DENSITY = 0.7;
export const LAMP_SPACING_M = 6;
export const LAMP_INSET_M = 0.75;
export const LAMP_CAP = 30;
export const CRUMB_SPACING_M = 1.6;
export const CRUMB_PLACED_CAP = 80;
export const PYLON_COUNT = 16;
/** How far beyond the board's edge the pylons stand (metres). */
export const PYLON_RING_MARGIN_M = 6;
/** A landmark stands within this of the board's edge (metres, from its footprint): near the gum wall. */
export const LANDMARK_KERB_M = 4;
/** A landmark is seen from some route point within this far (metres), with no wall between. */
export const LANDMARK_SIGHT_M = 30;

/** Each kit shape's scale (Neon's art review; the gate is larger so its opening clears the route by 1.2 m). */
export const PROP_SCALE = { lamp: 1.45, gate: 1.6, crumbMin: 2.2, crumbMax: 2.5 } as const;

/**
 * Footprints at the source's own size (metres, from the converted props' bounds; the vitest checks them
 * against the decoded files): the lamp's widest part (the bulb) as a circle; each gate pillar's base as a
 * circle at ±x; a crumb's as a circle.
 */
export const FOOTPRINT = {
  lampRadius: 0.22,
  gatePillarX: 1.31,
  gatePillarRadius: 0.53,
  crumbRadius: 0.15,
} as const;

/** The gate's keystone disc (local metres at source size; its front faces +Z) and its star's radius. */
export const GATE_STAR = { x: 0, y: 3.3, z: 0.341, rearZ: -0.241, radius: 0.24 } as const;

export type LandmarkAsset = 'toronto_watertower' | 'tokyo_vending' | 'neworleans_riverboat' | 'accra_canoe' | 'aurora_satellite';

/** A landmark's source bounds in x and z (metres, from the converted file; the vitest checks them). */
export const LANDMARK_BOUNDS: Readonly<Record<LandmarkAsset, { minX: number; maxX: number; minZ: number; maxZ: number }>> = {
  toronto_watertower: { minX: -2.582, maxX: 2.582, minZ: -3.8, maxZ: 3.8 },
  tokyo_vending: { minX: -1.876, maxX: 1.876, minZ: -1.323, maxZ: 1.323 },
  neworleans_riverboat: { minX: -5, maxX: 5, minZ: -1.683, maxZ: 1.683 },
  accra_canoe: { minX: -5, maxX: 5, minZ: -1.286, maxZ: 1.286 },
  aurora_satellite: { minX: -3.987, maxX: 3.987, minZ: -1.969, maxZ: 1.969 },
};

export interface LandmarkSpot {
  asset: LandmarkAsset;
  x: number;
  z: number;
  /** Turn about +y (radians; 0 keeps the model's +Z front facing +z). */
  yaw: number;
  /** A small nose-up tilt about the model's x (radians). */
  pitch: number;
  /** Height of its foot above the ground (metres): 0 grounded; Aurora's satellite hovers and bobs. */
  hoverY: number;
  scale: number;
}

/**
 * The authored landmark spots, by cartridge id (Neon's staging, inside the measured rules; the vitest
 * checks each one). The synthetic no-art city has none.
 */
export const LANDMARKS: Readonly<Record<string, LandmarkSpot>> = {
  // South of the route by the premolar district's south kerb: well off the CN Tower's bearing (north).
  world_1: { asset: 'toronto_watertower', x: 25.5, z: 23.5, yaw: 0.35, pitch: 0, hoverY: 0, scale: 0.72 },
  pulp_rescue: { asset: 'toronto_watertower', x: 6.5, z: 25.5, yaw: 0.78, pitch: 0, hoverY: 0, scale: 0.5 },
  // By the south kerb east of the central crossing, clear of colonies and turned to face the start seat inside G6's first view.
  world_3: { asset: 'tokyo_vending', x: 42.8, z: 25.6, yaw: Math.PI, pitch: 0, hoverY: 0, scale: 0.55 },
  // On the levee's west kerb, three-quarters broadside to the last leg of the route.
  world_2: { asset: 'neworleans_riverboat', x: 6, z: 20.5, yaw: 1.3, pitch: 0, hoverY: 0, scale: 0.75 },
  // By the south kerb in district 1, broadside to the shore street, clear of the x = 24 and x = 42 gate crossings.
  world_4: { asset: 'accra_canoe', x: 38.9, z: 26, yaw: 0, pitch: 0, hoverY: 0, scale: 0.5 },
  world_6: { asset: 'accra_canoe', x: 17.5, z: 6.5, yaw: 0, pitch: 0, hoverY: 0, scale: 0.35 },
  world_7: { asset: 'neworleans_riverboat', x: 28.25, z: 9.3, yaw: 0, pitch: 0, hoverY: 0, scale: 0.18 },
  world_8: { asset: 'aurora_satellite', x: 56.4, z: 5.8, yaw: 0, pitch: 0.12, hoverY: 3, scale: 0.32 },
  // Over the cupola deck's south side, hovering 3 m up, face turned north toward the route.
  world_5: { asset: 'aurora_satellite', x: 18, z: 24.5, yaw: Math.PI - 0.4, pitch: 0.12, hoverY: 3, scale: 0.6 },
};

export type PropKind = 'lamp' | 'gate' | 'crumbCubes' | 'crumbSweet' | 'pylon' | 'landmark';

export interface PlacedProp {
  /** Stable within the city: kind and index (`lamp-3`, `gate-0`, `landmark`). */
  id: string;
  kind: PropKind;
  /** The district it stands in (-1 outside every district: the pylons). */
  district: number;
  x: number;
  /** Its foot's height (cartridge units = metres in the cab). */
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  scale: number;
  /** The ground's normal at its foot (crumbs tilt to it). */
  normal: { x: number; y: number; z: number };
  /** Pylons: height (metres) and whether it is the gold north marker. */
  height?: number;
  gold?: boolean;
  /** Landmarks: which, and how high it hovers. */
  asset?: LandmarkAsset;
  hoverY?: number;
}

export interface CityProps {
  route: PropRoute;
  lamps: PlacedProp[];
  gates: PlacedProp[];
  crumbs: PlacedProp[];
  pylons: PlacedProp[];
  landmark: PlacedProp | null;
}

/** The ground the props stand on, at the city's start. */
export interface PropGround {
  terrainY(x: number, z: number): number;
  /** The starting plaque density there (0..1). */
  density(x: number, z: number): number;
  /** Part of the paintable enamel. */
  paintable(x: number, z: number): boolean;
}

/** A small, stable hash in [0, 1). */
export function propHash(a: number, b: number, salt: number): number {
  let h = Math.imul((a | 0) * 374761393 + (b | 0) * 668265263 + salt * 2246822519, 1274126177) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The ground from a plaque grid (a WorldSession's, synced) and the cartridge's terrain. */
export function groundFromGrid(
  terrainY: (x: number, z: number) => number,
  grid: { gridW: number; gridH: number; density: ArrayLike<number>; rgbaBuffer: ArrayLike<number> },
  cellSize: number,
): PropGround {
  const cell = (x: number, z: number) => {
    const gx = Math.floor(x / cellSize);
    const gz = Math.floor(z / cellSize);
    return gx < 0 || gz < 0 || gx >= grid.gridW || gz >= grid.gridH ? -1 : gz * grid.gridW + gx;
  };
  // A copy: the starting state, whatever the run does to the grid afterwards.
  const density = Float32Array.from(grid.density as ArrayLike<number>);
  const alpha = Uint8Array.from({ length: grid.gridW * grid.gridH }, (_, i) => (grid.rgbaBuffer[i * 4 + 3] > 0 ? 1 : 0));
  return {
    terrainY,
    density: (x, z) => {
      const c = cell(x, z);
      return c < 0 ? 0 : density[c];
    },
    paintable: (x, z) => {
      const c = cell(x, z);
      return c >= 0 && alpha[c] === 1;
    },
  };
}

const COLONY_RING_M = COLONY_RING_DIAMETER_M / 2;

function boxDistance(x: number, z: number, b: AABB2D): number {
  const dx = Math.max(b.minX - x, 0, x - b.maxX);
  const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  return Math.hypot(dx, dz);
}

/** The things every footprint keeps clear of, for one city. */
interface Obstacles {
  route: PropRoute;
  spawns: Vec2[];
  /** Colony rings and EPS domes (entities: the clearance applies) and acid basins (ground: kept off only): centre and radius. */
  colonies: Array<{ x: number; z: number; r: number; entity: boolean }>;
  walls: AABB2D[];
  alleyEnds: Vec2[];
  bounds: AABB2D;
}

function obstaclesFor(c: WorldCartridge, route: PropRoute): Obstacles {
  return {
    route,
    spawns: [c.probeSpawn, ...c.sucroseSpawns.map((s) => s.pos), ...c.salivaSprings, ...c.beaconDropSlots, ],
    colonies: [
      ...c.commensalSiteSpawns.map((s) => ({ x: s.pos.x, z: s.pos.z, r: COLONY_RING_M, entity: true })),
      ...(c.epsDomes ?? []).map((d) => ({ x: d.cx, z: d.cz, r: d.radius, entity: true })),
      ...(c.erosionZones ?? []).map((d) => ({ x: d.cx, z: d.cz, r: d.radius, entity: false })),
    ],
    walls: [...c.wallBoxes, ...buildAlleyWalls(c)],
    alleyEnds: c.interdentalAlleys.flatMap((a) => [a.endpointA, a.endpointB]),
    bounds: playableBounds(c),
  };
}

/** Why a circle footprint (centre, radius, clearance) may not stand, or null if it may. */
function circleProblem(o: Obstacles, x: number, z: number, r: number, clear: number, skipRouteSegment = -1): string | null {
  const b = o.bounds;
  if (x - r < b.minX + 0.1 || x + r > b.maxX - 0.1 || z - r < b.minZ + 0.1 || z + r > b.maxZ - 0.1) return 'off the enamel';
  for (const w of o.walls) if (boxDistance(x, z, w) < r + 0.15) return 'in a wall';
  const pts = o.route.points;
  for (let i = 0; i + 1 < pts.length; i++) {
    if (i === skipRouteSegment) continue;
    if (segmentDistance(x, z, pts[i], pts[i + 1]) < r + clear) return `on the route (segment ${i})`;
  }
  for (const s of o.spawns) if (Math.hypot(x - s.x, z - s.z) < r + clear) return 'on a spawn';
  for (const s of o.colonies) if (Math.hypot(x - s.x, z - s.z) < r + s.r + (s.entity ? clear : 0.05)) return 'on a colony ring, dome or basin';
  for (const e of o.alleyEnds) if (Math.hypot(x - e.x, z - e.z) < r + FLOSS_ZIP_ENTRY_DIST) return 'in an alley mouth';
  return null;
}

/** The district holding (x, z), or -1. */
export function districtAt(c: WorldCartridge, x: number, z: number): number {
  return c.districts.findIndex((d) => x >= d.bounds.minX && x < d.bounds.maxX && z >= d.bounds.minZ && z < d.bounds.maxZ);
}

function groundNormal(g: PropGround, x: number, z: number): { x: number; y: number; z: number } {
  const e = 0.15;
  const dx = (g.terrainY(x + e, z) - g.terrainY(x - e, z)) / (2 * e);
  const dz = (g.terrainY(x, z + e) - g.terrainY(x, z - e)) / (2 * e);
  const len = Math.hypot(dx, 1, dz);
  return { x: -dx / len, y: 1 / len, z: -dz / len };
}

/** Clean, paintable ground at the point and round it (r). */
function cleanUnder(g: PropGround, x: number, z: number, r: number): boolean {
  for (const [ox, oz] of [
    [0, 0],
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r],
  ]) {
    if (!g.paintable(x + ox, z + oz) || g.density(x + ox, z + oz) >= DIRTY_DENSITY) return false;
  }
  return true;
}

/** The lowest ground under a footprint's samples (a prop stands on its lowest point, never floating). */
function footY(g: PropGround, pts: ReadonlyArray<readonly [number, number]>): number {
  let y = Infinity;
  for (const [x, z] of pts) y = Math.min(y, g.terrainY(x, z));
  return y;
}

interface Taken {
  x: number;
  z: number;
  r: number;
}
const overlaps = (taken: readonly Taken[], x: number, z: number, r: number) => taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r + 0.3);

/** A landmark's footprint corners (world x, z) for its spot. */
export function landmarkCorners(spot: LandmarkSpot): Array<[number, number]> {
  const b = LANDMARK_BOUNDS[spot.asset];
  const c = Math.cos(spot.yaw);
  const s = Math.sin(spot.yaw);
  return [
    [b.minX, b.minZ],
    [b.maxX, b.minZ],
    [b.maxX, b.maxZ],
    [b.minX, b.maxZ],
  ].map(([lx, lz]) => {
    // three.js's rotation about +y: x' = x cos + z sin, z' = -x sin + z cos.
    const x = lx * spot.scale;
    const z = lz * spot.scale;
    return [spot.x + x * c + z * s, spot.z - x * s + z * c] as [number, number];
  });
}

/** Distance from a point to a convex polygon (0 inside). */
function polygonDistance(x: number, z: number, poly: ReadonlyArray<readonly [number, number]>): number {
  let inside = true;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cross = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (cross < 0) inside = false;
    best = Math.min(best, segmentDistance(x, z, { x: a[0], z: a[1] }, { x: b[0], z: b[1] }));
  }
  // Corners wind one way (counter-clockwise in x-z seen from above with +z down); test both ways.
  if (inside) return 0;
  let insideRev = true;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0) insideRev = false;
  }
  return insideRev ? 0 : best;
}

/** The nearest distance between a segment and a convex polygon. */
function segmentPolygonDistance(a: Vec2, b: Vec2, poly: ReadonlyArray<readonly [number, number]>): number {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(len / 0.05));
  let best = Infinity;
  for (let s = 0; s <= steps; s++) best = Math.min(best, polygonDistance(a.x + ((b.x - a.x) * s) / steps, a.z + ((b.z - a.z) * s) / steps, poly));
  for (const [x, z] of poly) best = Math.min(best, segmentDistance(x, z, a, b));
  return best;
}

/** Points across a polygon's area and edges (for ground and clearance samples). */
function polygonSamples(poly: ReadonlyArray<readonly [number, number]>, step = 0.5): Array<[number, number]> {
  const [p0, p1, , p3] = poly;
  const ux = [p1[0] - p0[0], p1[1] - p0[1]];
  const uz = [p3[0] - p0[0], p3[1] - p0[1]];
  const nu = Math.max(1, Math.ceil(Math.hypot(ux[0], ux[1]) / step));
  const nv = Math.max(1, Math.ceil(Math.hypot(uz[0], uz[1]) / step));
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) out.push([p0[0] + (ux[0] * i) / nu + (uz[0] * j) / nv, p0[1] + (ux[1] * i) / nu + (uz[1] * j) / nv]);
  return out;
}

/**
 * Why a landmark spot breaks the rules (empty if it keeps them): its footprint on clean, paintable
 * enamel within LANDMARK_KERB_M of the board's edge, LANDMARK_CLEARANCE_M from every route segment, spawn
 * and colony ring, clear of walls and alley mouths, and seen from a route point within LANDMARK_SIGHT_M
 * with no wall between.
 */
export function landmarkProblems(c: WorldCartridge, ground: PropGround, spot: LandmarkSpot, route: PropRoute = routeFor(c)): string[] {
  const o = obstaclesFor(c, route);
  const poly = landmarkCorners(spot);
  const out: string[] = [];
  const b = o.bounds;
  for (const [x, z] of poly) if (x < b.minX + 0.1 || x > b.maxX - 0.1 || z < b.minZ + 0.1 || z > b.maxZ - 0.1) out.push(`corner (${x.toFixed(2)}, ${z.toFixed(2)}) off the enamel`);
  const edge = Math.min(...poly.map(([x, z]) => Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z)));
  if (edge > LANDMARK_KERB_M) out.push(`${edge.toFixed(2)} m from the board's edge (over ${LANDMARK_KERB_M})`);
  const pts = route.points;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = segmentPolygonDistance(pts[i], pts[i + 1], poly);
    if (d < LANDMARK_CLEARANCE_M) out.push(`${d.toFixed(2)} m from route segment ${i}`);
  }
  for (const s of o.spawns) {
    const d = polygonDistance(s.x, s.z, poly);
    if (d < LANDMARK_CLEARANCE_M) out.push(`${d.toFixed(2)} m from a spawn at (${s.x}, ${s.z})`);
  }
  for (const s of o.colonies) {
    const d = polygonDistance(s.x, s.z, poly) - s.r;
    if (d < (s.entity ? LANDMARK_CLEARANCE_M : 0.05)) out.push(`${d.toFixed(2)} m from the colony ring, dome or basin at (${s.x}, ${s.z})`);
  }
  for (const e of o.alleyEnds) if (polygonDistance(e.x, e.z, poly) < FLOSS_ZIP_ENTRY_DIST) out.push(`in the alley mouth at (${e.x}, ${e.z})`);
  const samples = polygonSamples(poly);
  for (const w of o.walls) if (samples.some(([x, z]) => boxDistance(x, z, w) < 0.15)) out.push(`in a wall ${JSON.stringify(w)}`);
  const dirty = samples.filter(([x, z]) => !ground.paintable(x, z) || ground.density(x, z) >= DIRTY_DENSITY);
  if (dirty.length > 0) out.push(`${dirty.length} of ${samples.length} ground samples dirty or off the enamel`);
  // Seen from the route: some route point within range with no wall crossing the sight line.
  let seen = false;
  for (let i = 0; i + 1 < pts.length && !seen; i++) {
    if (route.zips.includes(i)) continue;
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    for (let s = 0; s <= Math.ceil(len); s++) {
      const t = len > 0 ? Math.min(1, s / len) : 0;
      const qx = pts[i].x + (pts[i + 1].x - pts[i].x) * t;
      const qz = pts[i].z + (pts[i + 1].z - pts[i].z) * t;
      if (Math.hypot(qx - spot.x, qz - spot.z) > LANDMARK_SIGHT_M) continue;
      const blocked = o.walls.some((w) => {
        for (let k = 1; k < 40; k++) if (boxDistance(qx + ((spot.x - qx) * k) / 40, qz + ((spot.z - qz) * k) / 40, w) === 0) return true;
        return false;
      });
      if (!blocked) {
        seen = true;
        break;
      }
    }
  }
  if (!seen) out.push(`not seen from the route within ${LANDMARK_SIGHT_M} m`);
  return out;
}

/** The kerb lines lamps stand along: the south, east and west kerbs and both faces of every city wall. */
function lampLines(c: WorldCartridge): Array<{ a: Vec2; b: Vec2; face: Vec2 }> {
  const b = playableBounds(c);
  const i = LAMP_INSET_M;
  const lines = [
    { a: { x: b.minX + i, z: b.maxZ - i }, b: { x: b.maxX - i, z: b.maxZ - i }, face: { x: 0, z: -1 } },
    { a: { x: b.maxX - i, z: b.minZ + i }, b: { x: b.maxX - i, z: b.maxZ - i }, face: { x: -1, z: 0 } },
    { a: { x: b.minX + i, z: b.minZ + i }, b: { x: b.minX + i, z: b.maxZ - i }, face: { x: 1, z: 0 } },
  ];
  for (const w of c.wallBoxes) {
    const long = w.maxX - w.minX >= w.maxZ - w.minZ;
    if (long) {
      lines.push({ a: { x: w.minX, z: w.maxZ + i }, b: { x: w.maxX, z: w.maxZ + i }, face: { x: 0, z: 1 } });
      lines.push({ a: { x: w.minX, z: w.minZ - i }, b: { x: w.maxX, z: w.minZ - i }, face: { x: 0, z: -1 } });
    } else {
      lines.push({ a: { x: w.maxX + i, z: w.minZ }, b: { x: w.maxX + i, z: w.maxZ }, face: { x: 1, z: 0 } });
      lines.push({ a: { x: w.minX - i, z: w.minZ }, b: { x: w.minX - i, z: w.maxZ }, face: { x: -1, z: 0 } });
    }
  }
  return lines;
}

/** Places a city's props (deterministic). `hasArt`: the city has a skyline drawing (else the pylon ring). */
export function placeProps(c: WorldCartridge, ground: PropGround, hasArt: boolean): CityProps {
  const route = routeFor(c);
  const o = obstaclesFor(c, route);
  const taken: Taken[] = [];

  // The landmark first (its spot is authored); kit props keep clear of its actual polygon footprint.
  let landmark: PlacedProp | null = null;
  let landmarkPoly: Array<[number, number]> | null = null;
  const spot = hasArt ? LANDMARKS[c.id] : undefined;
  if (spot && landmarkProblems(c, ground, spot, route).length === 0) {
    const poly = landmarkCorners(spot);
    const y = spot.hoverY > 0 ? ground.terrainY(spot.x, spot.z) : footY(ground, polygonSamples(poly));
    landmark = { id: 'landmark', kind: 'landmark', district: districtAt(c, spot.x, spot.z), x: spot.x, y, z: spot.z, yaw: spot.yaw, pitch: spot.pitch, scale: spot.scale, normal: { x: 0, y: 1, z: 0 }, asset: spot.asset, hoverY: spot.hoverY };
    landmarkPoly = poly;
  }
  const takenOrLandmark = (x: number, z: number, r: number) =>
    overlaps(taken, x, z, r) || (landmarkPoly !== null && polygonDistance(x, z, landmarkPoly) < r + 0.3);

  // Gates: at the first crossing of each district border. Prefer the exact border on a driven segment;
  // if a wall, alley zip, spawn or basin blocks the border itself, search outward along the driven route
  // approaching/leaving that crossing for the nearest legal spot whose pillars keep all clearances.
  const gates: PlacedProp[] = [];
  const gs = PROP_SCALE.gate;
  const pillarR = FOOTPRINT.gatePillarRadius * gs;
  const pillarX = FOOTPRINT.gatePillarX * gs;
  const gateAt = (segIdx: number, t: number, entered: number): { gate: PlacedProp; pillars: Array<[number, number]> } | null => {
    const a = route.points[segIdx];
    const b = route.points[segIdx + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-6) return null;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    const dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
    // The gate's local +z runs along the route; its pillars stand at ±x, across it.
    const yaw = Math.atan2(dir.x, dir.z);
    const across = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    const pillars: Array<[number, number]> = [
      [x + across.x * pillarX, z + across.z * pillarX],
      [x - across.x * pillarX, z - across.z * pillarX],
    ];
    const fine = pillars.every(([px, pz]) => circleProblem(o, px, pz, pillarR, KIT_CLEARANCE_M) === null && cleanUnder(ground, px, pz, pillarR) && !takenOrLandmark(px, pz, pillarR));
    if (!fine) return null;
    return { gate: { id: `gate-${gates.length}`, kind: 'gate', district: entered, x, y: footY(ground, pillars), z, yaw, pitch: 0, scale: gs, normal: { x: 0, y: 1, z: 0 } }, pillars };
  };
  const segLen = (k: number) => Math.hypot(route.points[k + 1].x - route.points[k].x, route.points[k + 1].z - route.points[k].z);
  for (let d = 0; d + 1 < c.districts.length; d++) {
    const border = c.districts[d].bounds.maxX;
    if (Math.abs(c.districts[d + 1].bounds.minX - border) > 1e-6) continue;
    const pts = route.points;
    let best: { dist: number; hit: { gate: PlacedProp; pillars: Array<[number, number]> } } | null = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if ((a.x - border) * (b.x - border) >= 0) continue;
      const entered = b.x > a.x ? d + 1 : d;
      if (!route.zips.includes(i)) {
        // Driven border crossing: the gate stands right on the district border (no off-border fallback).
        const t0 = (border - a.x) / (b.x - a.x);
        const hit = gateAt(i, t0, entered);
        if (hit) best = { dist: 0, hit };
      } else {
        // Walled floss-zip border (e.g. New Orleans): place the gate on the first legal driven spot past
        // the alley exit, strictly inside the entered district and within 5.0 m of the border.
        const bounds = c.districts[entered].bounds;
        for (const seg of [i + 1, i + 2, i + 3]) {
          if (seg < 0 || seg + 1 >= pts.length || route.zips.includes(seg)) continue;
          const len = segLen(seg);
          const steps = Math.max(1, Math.ceil(len / 0.25));
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const gx = pts[seg].x + (pts[seg + 1].x - pts[seg].x) * t;
            if (gx <= bounds.minX + 1e-6 || gx >= bounds.maxX - 1e-6) continue;
            const dist = Math.abs(gx - border);
            if (dist > 5.0 || (best && dist >= best.dist - 1e-6)) continue;
            const hit = gateAt(seg, t, entered);
            if (hit) best = { dist, hit };
          }
        }
      }
      break;
    }
    if (best) {
      gates.push(best.hit.gate);
      for (const [px, pz] of best.hit.pillars) taken.push({ x: px, z: pz, r: pillarR });
    }
  }

  // Kerb lamps.
  const lampR = FOOTPRINT.lampRadius * PROP_SCALE.lamp;
  let lamps: PlacedProp[] = [];
  for (const line of lampLines(c)) {
    const len = Math.hypot(line.b.x - line.a.x, line.b.z - line.a.z);
    const n = Math.floor(len / LAMP_SPACING_M);
    if (n < 1) continue;
    const start = (len - (n - 1) * LAMP_SPACING_M) / 2;
    for (let k = 0; k < n; k++) {
      const t = (start + k * LAMP_SPACING_M) / len;
      const x = line.a.x + (line.b.x - line.a.x) * t;
      const z = line.a.z + (line.b.z - line.a.z) * t;
      if (circleProblem(o, x, z, lampR, KIT_CLEARANCE_M) || !cleanUnder(ground, x, z, lampR) || takenOrLandmark(x, z, lampR) || overlaps(lamps.map((l) => ({ x: l.x, z: l.z, r: lampR })), x, z, lampR)) continue;
      const district = districtAt(c, x, z);
      if (district < 0) continue;
      lamps.push({ id: '', kind: 'lamp', district, x, y: ground.terrainY(x, z), z, yaw: Math.atan2(line.face.x, line.face.z), pitch: 0, scale: PROP_SCALE.lamp, normal: { x: 0, y: 1, z: 0 } });
    }
  }
  if (lamps.length > LAMP_CAP) {
    const keep: PlacedProp[] = [];
    for (let k = 0; k < LAMP_CAP; k++) keep.push(lamps[Math.floor((k * lamps.length) / LAMP_CAP)]);
    lamps = keep;
  }
  lamps.forEach((l, k) => {
    l.id = `lamp-${k}`;
    taken.push({ x: l.x, z: l.z, r: lampR });
  });

  // Crumbs along the margin bands, on dirty ground.
  const crumbs: PlacedProp[] = [];
  c.marginBands.forEach((band, bi) => {
    const len = Math.hypot(band.b.x - band.a.x, band.b.z - band.a.z);
    const n = Math.max(1, Math.floor(len / CRUMB_SPACING_M));
    const ux = len > 0 ? (band.b.x - band.a.x) / len : 1;
    const uz = len > 0 ? (band.b.z - band.a.z) / len : 0;
    for (let k = 0; k <= n && crumbs.length < CRUMB_PLACED_CAP; k++) {
      const side = (propHash(bi, k, 11) - 0.5) * 1.2 * band.radius;
      const along = Math.min(len, k * CRUMB_SPACING_M + (propHash(bi, k, 12) - 0.5) * 0.5);
      const x = band.a.x + ux * along - uz * side;
      const z = band.a.z + uz * along + ux * side;
      const scale = PROP_SCALE.crumbMin + (PROP_SCALE.crumbMax - PROP_SCALE.crumbMin) * propHash(bi, k, 13);
      const r = FOOTPRINT.crumbRadius * scale;
      if (!ground.paintable(x, z) || ground.density(x, z) < DIRTY_DENSITY) continue;
      if (circleProblem(o, x, z, r, KIT_CLEARANCE_M) || takenOrLandmark(x, z, r)) continue;
      const district = districtAt(c, x, z);
      if (district < 0) continue;
      const kind: PropKind = propHash(bi, k, 14) < 0.55 ? 'crumbCubes' : 'crumbSweet';
      crumbs.push({ id: `crumb-${crumbs.length}`, kind, district, x, y: ground.terrainY(x, z), z, yaw: propHash(bi, k, 15) * Math.PI * 2, pitch: 0, scale, normal: groundNormal(ground, x, z) });
      taken.push({ x, z, r });
    }
  });

  // The no-art horizon ring.
  const pylons: PlacedProp[] = [];
  if (!hasArt) {
    const b = o.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const rx = (b.maxX - b.minX) / 2 + PYLON_RING_MARGIN_M;
    const rz = (b.maxZ - b.minZ) / 2 + PYLON_RING_MARGIN_M;
    for (let k = 0; k < PYLON_COUNT; k++) {
      // k = 0 due north (-z), then round.
      const a = -Math.PI / 2 + (k * Math.PI * 2) / PYLON_COUNT;
      const x = cx + Math.cos(a) * rx;
      const z = cz + Math.sin(a) * rz;
      const gold = k === 0;
      const height = gold ? 9 : 4 + Math.round(propHash(k, 7, 21) * 40) / 10 + (k % 2) * 0.6;
      pylons.push({ id: `pylon-${k}`, kind: 'pylon', district: -1, x, y: ground.terrainY(x, z), z, yaw: -a, pitch: 0, scale: 1, normal: { x: 0, y: 1, z: 0 }, height: Math.min(9, height), gold });
    }
  }
  return { route, lamps, gates, crumbs, pylons, landmark };
}
