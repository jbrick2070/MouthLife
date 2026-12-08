// G3.2: a driving route per city, Quest-local (the shared cartridges have no centre line). The street
// props keep clear of it: kerb lamps, gates' pillars and crumbs by 1.2 m, landmarks by 3 m, measured
// from their footprints to the route's segments (propPlacement.ts). A route starts at HYDRA-1's spawn and
// is one polyline, which may double back over itself. A segment is driven, unless its index is in
// `zips`: then it is a floss zip through one of the city's interdental alleys (each end within the
// sim's FLOSS_ZIP_ENTRY_DIST of that alley's end, along its axis). tests/questProps.test.ts sweeps
// HYDRA-1's circle along every driven segment against the session's walls (the cartridge's own, the
// alley walls and the gum walls), so each route is one the cab can really drive.

import type { Vec2, WorldCartridge } from '../../engine/types';

export interface PropRoute {
  points: readonly Vec2[];
  /** Indices of the segments (points[i] to points[i + 1]) that are floss zips. */
  zips: readonly number[];
}

const p = (x: number, z: number): Vec2 => ({ x, z });

/** The authored routes, by cartridge id. */
export const PROP_ROUTES: Readonly<Record<string, PropRoute>> = {
  // Toronto: east along the middle, zip through the premolar wall's north alley, then the south side of
  // the molar crevice's stubs to the far end.
  world_1: { points: [p(7.5, 16), p(27.5, 16), p(29.2, 10.5), p(34.8, 10.5), p(40, 20.5), p(57, 20.5)], zips: [2] },
  // New Orleans: west from the spawn, zip the north silk alley, round the levee wall's north end, zip
  // the south silk alley, then on west toward the bayou crevice.
  world_2: { points: [p(56.5, 16), p(44.8, 10), p(39.2, 10), p(32, 8), p(26, 14), p(24.8, 22), p(19.2, 22), p(14, 19)], zips: [1, 5] },
  // Tokyo: out from the spawn to the south half's street, west to the end, then back east to the far end.
  world_3: { points: [p(32, 21.5), p(32, 19.5), p(6, 19.5), p(58, 19.5)], zips: [] },
  // Accra: the south shore street, west to east, close under the shore wall.
  world_4: { points: [p(7.5, 22.5), p(10, 19.6), p(58, 19.6)], zips: [] },
  // Aurora: west along the north corridor round the walled core, then down the west deck.
  world_5: { points: [p(56, 8.5), p(44.5, 7.4), p(20, 7.4), p(12, 16), p(8, 22)], zips: [] },
  // Pulp Rescue: round the fissure vent's stubs and a loop of the crown.
  pulp_rescue: { points: [p(8, 16), p(11, 19.5), p(21, 19.5), p(25, 12), p(16, 8.5), p(8, 12)], zips: [] },
  // The synthetic no-art city (test builds): straight across both districts.
  future_city: { points: [p(8, 20), p(40, 20)], zips: [] },
};

/** A city's route: its authored one, or (a cartridge without one) a stub at its spawn. */
export function routeFor(cartridge: WorldCartridge): PropRoute {
  return PROP_ROUTES[cartridge.id] ?? { points: [cartridge.probeSpawn, cartridge.probeSpawn], zips: [] };
}

/** The distance from (x, z) to the segment a-b. */
export function segmentDistance(x: number, z: number, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2)) : 0;
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
}

/** The distance from (x, z) to the nearest segment of the route. */
export function routeDistance(route: PropRoute, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < route.points.length; i++) best = Math.min(best, segmentDistance(x, z, route.points[i], route.points[i + 1]));
  return best;
}
