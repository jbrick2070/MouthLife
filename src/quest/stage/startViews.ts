// G6: VR first-view start headings, chosen so each city's first frame shows teeth reading as teeth,
// the city's landmark, and the way in (both within 60 degrees of the starting heading).
// The simulation's own spawn facing (`probeSpawnFacingRad`) never changes.

import type { WorldCartridge } from '../../engine/types';

/**
 * Authored starting headings (radians, sim convention: 0 = east, +pi/2 = south, -pi/2 = north)
 * keyed by cartridge id. Only the VR cab's initial heading reads this table.
 */
export const START_HEADINGS: Readonly<Record<string, number>> = {
  // Toronto: east along the street; route leg 0 deg, watertower 22.6 deg.
  world_1: 0,
  // New Orleans: west-northwest; route leg -144.8 deg (delta 20.2 deg), riverboat 174.9 deg (delta 20.1 deg).
  world_2: -2.88,
  // Tokyo: northeast toward the crossing gap & south-east kerb; route leg -90 deg (delta 55.5 deg),
  // vending machine at (42.8, 25.6) bearing +20.8 deg (delta 55.4 deg).
  world_3: -0.604,
  // Accra: east-northeast along shore street; route leg -49.2 deg (delta 28.6 deg), canoe 6.4 deg (delta 27.0 deg).
  world_4: -0.36,
  // Station Aurora: west-southwest across cupola deck; route leg 180 deg (delta 11 deg), satellite 157.2 deg (delta 11.8 deg).
  world_5: 2.95,
  // Look across the west reef at the canoe, down the canal at the riverboat and east into the vault.
  world_6: -2.62,
  world_7: 0.09,
  // Star Dock: split the view between the dome due north and the satellite to the east.
  world_8: -1.15,
  // Pulp Rescue: south-southeast toward the fissure stubs & watertower; route leg +49.4 deg (delta 24.6 deg), watertower +99.0 deg (delta 25.0 deg).
  pulp_rescue: 1.29,
};

/** Returns the VR cab's first-view heading for a city, falling back to the level's own spawn facing. */
export function startHeadingFor(cartridge: Pick<WorldCartridge, 'id' | 'probeSpawnFacingRad'>): number {
  return START_HEADINGS[cartridge.id] ?? cartridge.probeSpawnFacingRad ?? 0;
}
