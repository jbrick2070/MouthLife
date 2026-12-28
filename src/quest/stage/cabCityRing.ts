// The rest of each town: buildings east, south and west of the board, so there is a city wherever the
// player looks and first of all where the ride starts looking (startViews.ts). These are the skyline's
// own models, drawn in its one batch
// (cabCity.ts): they cost triangles only, no draw call, program or download, and each is left out of a
// view it is not in, so the views that already hold the northern skyline stay as light as they were.
//
// The northern list (CAB_CITY) stays what the haze, the smoke, the beacons and the searchlights are built
// from. Every city keeps its best painted peaks open (scripts/quest/sky/<city>.glsl, PEAK_AZ), and a
// landmark there is only one of in the real place (a tower, a cathedral, a gate) never stands twice.

import type { WorldCartridge } from '../../engine/types';
import { skylineDistrictIndex } from '../../config/citySkylineGeometry';
import type { RideModel } from '../finale/rideKit';
import type { PropMesh } from './propAssets';

/**
 * Model, x (units, the board is 0 to 64), z (south is plus), largest side (units), turn (degrees; 0 faces
 * south), how high its foot floats over the skyline's ground (units) and lean (degrees). A floating one
 * turns slowly on its own axis, and stands still under Reduce Motion.
 */
export type CabRingSpot = readonly [model: string, x: number, z: number, size: number, turn?: number, lift?: number, lean?: number];

/** Every footprint keeps at least this far from the board's edge (units): clear behind the arch's teeth. */
export const RING_CLEAR = 10;
/** How fast a floating part turns (radians a second): once round in about three minutes. */
export const RING_TURN_SPEED = 0.035;

/**
 * The models drawn from their light far copies (a quarter of the triangles) east and west of the board, in the
 * views that hold a part of the heavy northern skyline too. Made that light, a glass front, a gallery or a
 * clock face looks broken from the board: those take their middle copy.
 */
export const RING_LIGHT_COPY: ReadonlySet<string> = new Set([
  'gr_vents', 'gr_lodge', 'lc_skipjack', 'pv_spire', 'pv_ferry',
  'brick_tower', 'row_house', 'no_oak', 'no_shotgun', 'tk_neon_b', 'ac_lodge', 'ac_palm', 'ac_red_rocks', 'aurora_satellite',
]);

/**
 * What the street draws of a model: its middle copy if it has one (from the board it looks like the full model),
 * else the full one. A far copy's windows are torn when seen large, so only a ring building `beside` the board
 * may be one: the views north are looked at most, and the views south are the lightest of all.
 */
export const streetCopy = (model: string, copies: RideModel, beside: boolean): PropMesh =>
  beside && RING_LIGHT_COPY.has(model) ? copies.far : copies.mid ?? copies.near;
/** A ring building east or west of the board, not south of it. */
export const isBeside = (spot: CabRingSpot, worldDepth: number): boolean => spot[2] < worldDepth;

export const CAB_CITY_RING: Readonly<Record<string, readonly CabRingSpot[]>> = {
  // East first: lit houses seen through the gate, a tower either side of it, the peaks open to the right.
  toronto: [
    ['row_house', 80, 7, 20, -90],
    ['row_house', 84, 25, 18, -80],
    ['glass_tower', 100, -4, 40, -75],
    ['bank_tower', 106, 34, 46, -100],
    ['brick_tower', 40, 70, 38, 180],
    ['row_house', 23, 51, 20, 170],
    ['glass_tower', 2, 55, 36, 165],
    ['bank_tower', -19, 57, 42, 150],
    ['brick_tower', -36, 28, 32, 100],
    ['row_house', -26, 8, 17, 90],
  ],
  // West first: the street the ride looks down, the peaks open to its left.
  new_orleans: [
    ['no_townhouse_teal', -34, 4, 28, 80],
    ['no_shotgun', -26, 44, 24, 60],
    ['no_townhouse', 17, 55, 26, 165],
    ['no_oak', 42, 45, 16, 180],
    ['no_townhouse_teal', 63, 51, 26, 190],
    ['no_shotgun', 93, 52, 24, 210],
    ['no_oak', 82, 31, 20, 250],
    ['no_shotgun', 90, 8, 24, 270],
  ],
  // Its north side is the heaviest of the five, so few here: Chicago east, and Mount Fuji's side open in the west.
  tokyo: [
    ['ch_deco', 98, 22, 44, -90],
    ['ch_clock', 84, 66, 48, 220],
    ['tk_neon_b', 26, 70, 32, 180],
    ['tk_cherry', 50, 46, 15, 190],
    ['tk_neon_a', -4, 56, 38, 150],
    ['tk_cherry', -20, 3, 15, 75],
  ],
  // East first: a lodge seen through the gate, then palms and red rock all the way round.
  accra: [
    ['ac_lodge', 86, 8, 28, -90],
    ['ac_palm', 79, 31, 19, -60],
    ['ac_red_rocks', 31, 82, 46, 190],
    ['ac_palm', 21, 50, 22, 180],
    ['ac_lodge', -12, 57, 27, 155],
    ['ac_palm', -44, 62, 21, 130],
    ['ac_red_rocks', -50, 30, 38, 100],
    ['ac_palm', -22, 10, 20, 90],
  ],
  geyser_reef: [
    ['gr_vents', -22, 10, 20, 90],
    ['gr_lodge', -55, 30, 31, 100],
    ['gr_vents', -15, 58, 23, 150],
    ['gr_vents', 14, 92, 36, 190],
    ['gr_lodge', 39, 58, 22, 180],
    ['gr_skiff', 66, 53, 17, -165],
    ['gr_vents', 109, 43, 44, -90],
    ['gr_vents', 87, 8, 20, -90],
  ],
  lantern_canals: [
    ['lc_skipjack', -31, 3, 20, 80],
    ['lc_row', -29, 34, 22, 90],
    ['lc_row', 1, 63, 22, 155],
    ['lc_skipjack', 28, 54, 18, 180],
    ['lc_row', 54, 60, 22, 180],
    ['lc_row', 87, 64, 24, 210],
    ['lc_skipjack', 85, 27, 17, 240],
    ['lc_row', 98, 3, 24, 270],
  ],
  prism_vault: [
    ['pv_lens', -29, 12, 22, 80, 18, -32],
    ['pv_spire', -50, 66, 35, 60, 25, 27],
    ['pv_ferry', 6, 58, 20, 120, 16, -5],
    ['pv_ferry', 65, 58, 19, 220, 15, 25],
    ['pv_spire', 112, 65, 34, -30, 25, -27],
    ['pv_lens', 94, 13, 21, 245, 18, 32],
  ],
  // Nothing stands in orbit: the station's other parts float round it, the cupolas' windows to the board.
  orbit_aurora: [
    ['au_wing', -44, -4, 40, 60, 24, 24],
    ['aurora_satellite', -26, 26, 20, 120, 16, 18],
    ['au_module', 34, 64, 38, 20, 14, 12],
    ['au_wing', 74, 71, 42, -30, 24, 32],
    ['au_cupola', -4, 58, 20, 234, 20, 62],
    ['au_module', 98, 22, 34, 80, 12, -14],
    ['aurora_satellite', 94, -4, 18, 200, 22, -20],
  ],
};

export interface RingPlace {
  readonly spot: CabRingSpot;
  /** The city's own x (Pulp Rescue's board is narrower, as for the northern list). */
  readonly x: number;
  readonly district: number;
  readonly step: number;
}

/** Each ring building's place and window dial: the nearest district's, one of its four steps in turn. */
export function placeRing(cartridge: Pick<WorldCartridge, 'hostId' | 'worldWidth' | 'districts'>, maxDistricts: number, dialSteps: number): RingPlace[] {
  const shift = (cartridge.worldWidth - 64) * 0.5;
  const last = Math.max(0, Math.min(maxDistricts, cartridge.districts.length) - 1);
  return (CAB_CITY_RING[cartridge.hostId] ?? []).map((spot, i) => {
    const x = spot[1] + shift;
    return { spot, x, district: Math.min(last, Math.max(0, skylineDistrictIndex(cartridge.districts, x))), step: i % dialSteps };
  });
}
