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

/** The authored routes for shipped cities, by cartridge id. */
export const PROP_ROUTES: Readonly<Record<string, PropRoute>> = {
  // Toronto: east along the middle, zip through the premolar wall's north alley, then the south side of
  // the molar crevice's stubs to the far end.
  world_1: { points: [p(7.5, 16), p(27.5, 16), p(29.2, 10.5), p(34.8, 10.5), p(40, 20.5), p(57, 20.5)], zips: [2] },
  // New Orleans: west from the spawn through the north silk alley into district 1 (welcomed by the east gate
  // right inside district 1), round the middle ridge, through the south silk alley into district 0 (welcomed by
  // the west gate right inside district 0).
  world_2: { points: [p(56.5, 16), p(48, 10), p(44.8, 10), p(39.2, 10), p(39.4, 14.5), p(37.5, 17.8), p(35.5, 23.5), p(25, 23.5), p(24.8, 22), p(19.2, 22), p(19.8, 18.0), p(15.2, 13.4)], zips: [2, 8] },
  // Tokyo: out from the spawn to the south half's street, west to the end, then back east to the far end.
  world_3: { points: [p(32, 21.5), p(32, 19.5), p(6, 19.5), p(58, 19.5)], zips: [] },
  // Accra: the south shore street, west to east, crossing border 0 right on x = 24 at (24, 20.8) and border 1
  // right on x = 42 at (42, 22.25); the approach past the canoe (38.9, 26, yaw 0) runs at 27.9° (25-35° brief).
  world_4: { points: [p(7.5, 22.5), p(10, 19.6), p(19.0, 19.6), p(22.2, 22.3), p(25.8, 19.3), p(28, 19.6), p(35.5, 19.6), p(40.5, 22.25), p(44, 22.25), p(48, 19.6), p(58, 19.6)], zips: [] },
  // Aurora: west from spawn crossing border 1 right on x = 45 at (45, 8.5), along the north ring, then crossing
  // border 0 right on x = 19 at (19, 9.80) and down the west deck.
  world_5: { points: [p(56, 8.5), p(42, 8.5), p(39, 7.4), p(23.8, 7.4), p(14.2, 12.2), p(12, 16), p(8, 22)], zips: [] },
  // Reef: round the west spur and cross to the east spring by the upper pair of gaps.
  world_6: {
    points: [p(32, 23.5), p(24.1, 22), p(18.5, 22), p(11.5, 23.125), p(7, 16), p(9, 10), p(18.5, 10), p(24.1, 10), p(39.9, 10), p(45.5, 10), p(52.5, 7.875), p(57, 16), p(55, 22)],
    zips: [1, 6, 8],
  },
  // Canals: descend the west locks and double back through the upper terrace to the east pair.
  world_7: {
    points: [
      p(9, 7.4), p(10, 9.2), p(10, 14.8), p(14.5, 15.5), p(20.5, 17.5), p(25, 18.2), p(25, 23.8),
      p(25, 18.2), p(20.5, 17.5), p(14.5, 15.5), p(10, 14.8), p(10, 9.2), p(20, 5.7), p(34, 5.7),
      p(39, 8.2), p(39, 13.8), p(43.5, 14.5), p(49.5, 16.5), p(54, 17.2), p(54, 22.8),
    ],
    zips: [1, 5, 6, 10, 14, 18],
  },
  // Vault: enter high, cut across the inner prism, then take the lower exit.
  world_8: {
    points: [p(10, 25.18), p(10, 20), p(12, 10), p(16.2, 10), p(21.8, 10), p(32, 10), p(38, 13.2), p(38, 18.8), p(39, 22), p(42.2, 22), p(47.8, 22), p(53.3, 23.5), p(54, 13)],
    zips: [3, 6, 9],
  },
  // Pulp Rescue: round the fissure vent's stubs and a loop of the crown.
  pulp_rescue: { points: [p(8, 16), p(11, 19.5), p(21, 19.5), p(25, 12), p(16, 8.5), p(8, 12)], zips: [] },
};

const extraRoutes = new Map<string, PropRoute>();

/** Test-only helper (tree-shaken out of shipping builds when called only inside `if (TEST_HOOKS)`). */
export function registerTestRoute(id: string, route: PropRoute): void {
  extraRoutes.set(id, route);
}

/** A city's route: its authored one, or (a cartridge without one) a stub at its spawn. */
export function routeFor(cartridge: WorldCartridge): PropRoute {
  return PROP_ROUTES[cartridge.id] ?? extraRoutes.get(cartridge.id) ?? { points: [cartridge.probeSpawn, cartridge.probeSpawn], zips: [] };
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
