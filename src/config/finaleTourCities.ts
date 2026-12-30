/**
 * What each city's opening flight goes round (finaleTour.ts). `stops`: the landmarks, in order. `scenery`: the rest of
 * the city round about, placed once by a script clear of the flight. Twin of FinaleTourCities.swift.
 */
export interface TourStop {
  readonly model: string;
  /** World length of its largest side. */
  readonly size: number;
  /** The camera's circle round it. */
  readonly radius: number;
  /** The camera's height as it comes onto the circle, and half way round: it climbs past the roofs and dives between. */
  readonly camY: readonly [number, number];
  /** The height it looks at. */
  readonly lookY: number;
  /** How far the picture moves up round it on a phone held upright, as a share of its height (finaleTour.ts). */
  readonly lift?: number;
  /** The height of its foot (a city that floats). */
  readonly y?: number;
}

/** model, x, z, size, turn (degrees), 1 when near enough to need the full copy, height of its foot. */
export type TourScenery = readonly [string, number, number, number, number, 0 | 1, number];

export interface TourCity {
  readonly firstWay: 1 | -1;
  readonly stops: readonly TourStop[];
  readonly scenery: readonly TourScenery[];
}

export const FINALE_TOURS: readonly TourCity[] = [
  {
    firstWay: -1,
    stops: [
      { model: 'streetcar', size: 5.8, radius: 5.8, camY: [1.1, 4.6], lookY: 1.7, lift: 0.12 },
      { model: 'city_hall', size: 6.2, radius: 7, camY: [0.9, 7.2], lookY: 3, lift: 0.04 },
      { model: 'stadium', size: 6.8, radius: 7.2, camY: [6.4, 1.6], lookY: 1.7, lift: 0.08 },
      { model: 'cn_tower', size: 10, radius: 5.8, camY: [1, 8.6], lookY: 5.4 },
    ],
    scenery: [
      ['brick_tower', -14.3, 49.7, 6.5, 123, 1, 0],
      ['maple_tree', -7.9, 51.2, 3.4, 166, 1, 0],
      ['glass_tower', -20.9, 47.7, 8, 144, 1, 0],
      ['row_house', -10.8, 30, 4.2, 118, 1, 0],
      ['bank_tower', -8.2, 24, 9, 53, 1, 0],
      ['maple_tree', 6.8, 39.8, 3.8, -98, 1, 0],
      ['toronto_watertower', 13.6, 40.5, 6, 183, 1, 0],
      ['sailboat', 2.9, 35.8, 3.8, -72, 1, 0],
      ['row_house', 14.4, 24, 4, 68, 1, 0],
      ['glass_tower', 23.6, 25.6, 7, -118, 1, 0],
      ['maple_tree', -6.8, 35.3, 3.2, 154, 1, 0],
      ['brick_tower', -10.6, 34.3, 5.6, -48, 1, 0],
      ['brick_tower', 1.4, 48.8, 7.8, -125, 1, 0],
      ['maple_tree', 4.3, 44.6, 3.4, -126, 1, 0],
      ['glass_tower', -4.2, 19.5, 8.4, 34, 1, 0],
      ['row_house', 3.3, 17.5, 5.2, -33, 1, 0],
      ['bank_tower', -18.1, 29, 9.7, -24, 1, 0],
      ['maple_tree', -2.9, 51.3, 3.8, -166, 1, 0],
      ['toronto_watertower', 8.6, 20.1, 6.9, -34, 1, 0],
      ['sailboat', 5.6, 33.2, 3.4, 80, 1, 0],
      ['row_house', 12.5, 15.6, 4.9, 78, 1, 0],
      ['glass_tower', -26.3, 43.7, 7.2, 146, 1, 0],
      ['maple_tree', 21.9, 36.2, 3.1, -145, 1, 0],
      ['brick_tower', -22.4, 30.4, 6.7, 37, 1, 0],
      ['brick_tower', 18.7, 39.2, 7.6, -142, 1, 0],
      ['maple_tree', -26.1, 33.8, 3.2, 57, 1, 0],
      ['glass_tower', 29.3, 21.3, 9.2, -150, 1, 0],
      ['row_house', 22.9, 30.5, 4.1, -53, 1, 0],
      ['bank_tower', -28.2, 38.9, 10.7, 104, 1, 0],
      ['maple_tree', 32.5, 17.3, 4.1, -86, 1, 0],
      ['toronto_watertower', -25.7, 48.3, 6, 159, 1, 0],
      ['sailboat', -15.4, 45.5, 4.1, -88, 1, 0],
      ['row_house', 26.4, 35.1, 4.1, -119, 1, 0],
    ],
  },
  {
    firstWay: -1,
    stops: [
      { model: 'neworleans_riverboat', size: 7, radius: 6.2, camY: [1.1, 5], lookY: 2, lift: 0.1 },
      { model: 'no_townhouse', size: 5.2, radius: 5.8, camY: [0.9, 6.4], lookY: 2.6 },
      { model: 'no_trumpet', size: 5.6, radius: 5.6, camY: [5.6, 1.4], lookY: 1.4, lift: 0.12 },
      { model: 'no_cathedral', size: 8, radius: 6.8, camY: [1, 7.6], lookY: 4.2 },
    ],
    scenery: [
      ['no_townhouse_teal', -12.2, 47.6, 5, 156, 1, 0],
      ['no_oak', -5.3, 48.3, 4.6, 159, 1, 0],
      ['no_shotgun', -18.9, 46.5, 5, 146, 1, 0],
      ['no_superdome', -8.8, 20.8, 9, 45, 1, 0],
      ['no_townhouse', 5.4, 39.7, 5, -79, 1, 0],
      ['no_oak', 11.1, 41.3, 4.2, 163, 1, 0],
      ['no_shotgun', 14.1, 24.8, 4.6, 68, 1, 0],
      ['no_bridge', 24.2, 25.9, 9, -139, 1, 0],
      ['no_townhouse_teal', -7.8, 32.2, 4.6, -66, 1, 0],
      ['no_oak', 6.4, 20.7, 4.8, -23, 1, 0],
      ['no_townhouse_teal', 0, 47.6, 5.2, -135, 1, 0],
      ['no_oak', -20.7, 27, 5.4, 42, 1, 0],
      ['no_shotgun', 12.5, 16.9, 5.6, 121, 1, 0],
      ['no_superdome', -29.3, 34.3, 8.3, 91, 1, 0],
      ['no_townhouse', -0.1, 18.7, 5, 17, 1, 0],
      ['no_oak', 17.6, 41.2, 5, -162, 1, 0],
      ['no_shotgun', -25.2, 41.9, 5, 113, 1, 0],
      ['no_bridge', 25.3, 35.5, 9.6, -80, 1, 0],
      ['no_townhouse_teal', -15, 26.7, 5.4, -20, 1, 0],
      ['no_oak', 32.5, 17.1, 5.2, -87, 1, 0],
      ['no_townhouse_teal', 4.7, 46.3, 5, -143, 1, 0],
      ['no_oak', 31.7, 23.7, 5.1, -147, 1, 0],
      ['no_shotgun', -24.6, 48.5, 5.9, 145, 1, 0],
      ['no_superdome', 13.2, 49.8, 9.6, -204, 1, 0],
      ['no_townhouse', 5.8, 14.8, 5, 2, 1, 0],
      ['no_oak', -9.8, 52.2, 5, 182, 1, 0],
      ['no_shotgun', -2.5, 53.2, 5.6, -188, 1, 0],
    ],
  },
  {
    firstWay: -1,
    stops: [
      { model: 'tk_pagoda', size: 7, radius: 5.6, camY: [1.1, 7.4], lookY: 3.4 },
      { model: 'tk_neon_b', size: 6, radius: 6.2, camY: [0.9, 7], lookY: 3, lift: 0.04 },
      { model: 'ch_deco', size: 8.5, radius: 5.8, camY: [6.4, 1.6], lookY: 4.4 },
      { model: 'tk_tower', size: 10, radius: 6, camY: [1, 8.6], lookY: 5.2 },
    ],
    scenery: [
      ['tk_neon_a', -11.4, 48.1, 6.5, 150, 1, 0],
      ['tk_cherry', -5.5, 49, 4, 157, 1, 0],
      ['tk_neon_b', -18.1, 46.6, 5.4, 179, 1, 0],
      ['tk_clock', -9.2, 29, 7, -54, 1, 0],
      ['tk_neon_a', -4.7, 23.7, 5.6, 53, 1, 0],
      ['tk_cherry', 6.3, 39.8, 3.6, -88, 1, 0],
      ['ch_clock', 13.1, 40.1, 9, 180, 1, 0],
      ['tk_bullet', 23.8, 25.7, 8, -112, 1, 0],
      ['tk_neon_a', 5.4, 35.2, 7, 122, 1, 0],
      ['tk_cherry', -6.2, 33.5, 4.2, 94, 1, 0],
      ['tk_neon_b', -14.3, 26.8, 6, 14, 1, 0],
      ['tk_neon_a', 1.1, 47.6, 5.9, -150, 1, 0],
      ['tk_cherry', 5.7, 19.7, 4.8, -8, 1, 0],
      ['tk_neon_b', -21.8, 29.9, 5.6, 38, 1, 0],
      ['tk_clock', -0.2, 20, 7, 18, 1, 0],
      ['tk_neon_a', 10.2, 23.9, 6.9, -46, 1, 0],
      ['tk_cherry', 18, 40.1, 4.3, -153, 1, 0],
      ['ch_clock', 4.6, 43.5, 8.1, -116, 1, 0],
      ['tk_bullet', -25.6, 39.8, 7.8, 92, 1, 0],
      ['tk_neon_a', 13.1, 14.8, 7.3, 98, 1, 0],
      ['tk_cherry', 23.8, 33.9, 4.9, -110, 1, 0],
      ['tk_neon_b', 31.9, 20.4, 6.6, -106, 1, 0],
      ['tk_neon_a', 14.4, 26.3, 6.4, 102, 1, 0],
      ['tk_cherry', 14.6, 21.2, 4, 127, 1, 0],
      ['tk_neon_b', 6.2, 48.3, 5.9, -155, 1, 0],
      ['tk_clock', -9.1, 24.5, 8.6, 53, 1, 0],
      ['tk_neon_a', -12.5, 43.5, 5.2, -103, 1, 0],
      ['tk_cherry', 22.9, 39.1, 3.6, -136, 1, 0],
      ['ch_clock', -4.2, 19.4, 9.7, 35, 1, 0],
      ['tk_bullet', -2.2, 55.2, 9.2, -154, 1, 0],
      ['tk_neon_a', 32.7, 14.2, 7.4, -57, 1, 0],
    ],
  },
  {
    firstWay: -1,
    stops: [
      { model: 'ac_lighthouse', size: 7.5, radius: 5.6, camY: [1.1, 7.4], lookY: 3.7 },
      { model: 'ac_lodge', size: 6, radius: 6.2, camY: [0.9, 6.4], lookY: 2.2, lift: 0.06 },
      { model: 'ac_memorial', size: 6.4, radius: 6.4, camY: [5.8, 1.5], lookY: 2.3, lift: 0.06 },
      { model: 'ac_gate', size: 7, radius: 6.4, camY: [1, 7.4], lookY: 3.5, lift: 0.04 },
    ],
    scenery: [
      ['ac_palm', -13.2, 48.5, 5, 164, 1, 0],
      ['ac_red_rocks', -7.1, 50.2, 5, 151, 1, 0],
      ['ac_miswak', -19.8, 46.7, 5, 165, 1, 0],
      ['ac_palm', -10.9, 29.3, 4.4, -12, 1, 0],
      ['accra_canoe', -7.4, 23, 5, 60, 1, 0],
      ['ac_red_rocks', 5.6, 39.7, 4.2, -66, 1, 0],
      ['ac_palm', 11.7, 41.6, 5.4, 187, 1, 0],
      ['ac_miswak', 14.1, 24.7, 4.6, 91, 1, 0],
      ['ac_palm', 23.6, 25.6, 4.8, -118, 1, 0],
      ['ac_palm', 0.6, 48.3, 4.9, -146, 1, 0],
      ['ac_red_rocks', -2.8, 17.6, 6.2, 9, 1, 0],
      ['ac_miswak', 5.6, 19.2, 5.5, -33, 1, 0],
      ['ac_palm', -16.7, 27.3, 5.4, 21, 1, 0],
      ['accra_canoe', -7.7, 33.9, 4.5, 111, 1, 0],
      ['ac_red_rocks', 12.2, 18.5, 4.8, 90, 1, 0],
      ['ac_palm', -25.5, 32.4, 5.7, 80, 1, 0],
      ['ac_miswak', 21.3, 37.8, 4.8, -142, 1, 0],
      ['ac_palm', -26.3, 40.9, 5.2, 87, 1, 0],
      ['ac_palm', 30.3, 21.5, 5.6, -138, 1, 0],
      ['ac_red_rocks', 25.3, 32.5, 5.8, -89, 1, 0],
      ['ac_miswak', 18.3, 42.6, 5.4, -159, 1, 0],
      ['ac_palm', 33.2, 14.7, 4.8, -66, 1, 0],
      ['accra_canoe', 6.3, 45.6, 5.4, -117, 1, 0],
      ['ac_red_rocks', -23.8, 25.7, 4.4, 23, 1, 0],
      ['ac_palm', -1.2, 54, 5, -143, 1, 0],
      ['ac_miswak', -25.3, 46.6, 4.7, 137, 1, 0],
      ['ac_palm', 8.7, 12.9, 5.6, 63, 1, 0],
      ['ac_palm', -29.9, 36.4, 4.8, 61, 1, 0],
    ],
  },
  {
    firstWay: -1,
    stops: [
      { model: 'au_module', size: 6, radius: 5.8, camY: [1.6, 6.4], lookY: 3.4, y: 2 },
      { model: 'au_astronaut', size: 3.6, radius: 4.4, camY: [1.8, 6], lookY: 3.7, y: 2 },
      { model: 'au_cupola', size: 4.6, radius: 5, camY: [6.6, 2.2], lookY: 3.2, y: 2 },
      { model: 'au_skylab', size: 7.4, radius: 7.2, camY: [1.8, 7.6], lookY: 4, y: 2 },
    ],
    scenery: [
      ['au_module', -9.8, 45.1, 5.4, 132, 1, 2.8],
      ['aurora_satellite', -4.2, 45.7, 4.8, 186, 1, 2.5],
      ['au_wing', -16.5, 45.8, 6, 183, 1, 2.5],
      ['aurora_satellite', 0.7, 44.3, 4.4, -126, 1, 2.6],
      ['au_module', -21.8, 41.3, 5, 103, 1, 3.3],
      ['au_cupola', -8.7, 27.3, 3.6, -13, 1, 2.8],
      ['au_module', -5.8, 21.7, 6.6, 56, 1, 2.3],
      ['aurora_satellite', 0.4, 19.7, 5.2, 6, 1, 3],
      ['au_wing', 24, 25.7, 6.6, -121, 1, 2.9],
      ['aurora_satellite', 4.5, 50.7, 4.1, -152, 0, 1.9],
      ['au_module', 8.6, 24.8, 4.5, -69, 1, 6.4],
      ['au_cupola', 8.8, 18.5, 4, 84, 1, 3.9],
      ['au_module', -2.3, 12, 5.2, 5, 0, 3.1],
      ['aurora_satellite', 12.7, 42.3, 4.8, -191, 1, 4.2],
      ['au_wing', -17.8, 20.6, 6.4, 11, 1, 5.3],
      ['aurora_satellite', -14, 53, 4.7, -173, 0, 3.2],
      ['au_module', 5.2, 39.7, 5.2, 153, 1, 1.2],
      ['au_cupola', 9.3, 12.7, 3.7, 51, 1, 2.3],
    ],
  },
];
