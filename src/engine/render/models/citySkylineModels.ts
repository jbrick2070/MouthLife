import type { Vec3 } from '../../../config/finale3d';
import { FINALE_TIMES } from '../../../config/cityFinale';
import { skylineAngle, skylineWorld } from '../../../config/finale3d';
import { SKYLINE_ART_WIDTH, type SkylinePiece } from '../../../config/citySkylineGeometry';

/**
 * Where each city's 3D models stand, on the stage and in its ending. The checked twin of the Apple app's
 * `MouthLifeCore/Config/CitySkylineModels*.swift`, whose comments say why each number is what it is:
 * tests/citySkylineModels.test.ts reads the Swift files and compares every number, so change both together.
 */
export interface SkylineModelPlacement {
  /** The model's name in the city's kit. */
  readonly model: string;
  /** Its centre along the horizon, on the skyline drawing's own x axis. */
  readonly x: number;
  /** World height of its foot. */
  readonly y: number;
  /** World z of its centre (the play field starts at z = 5; north is smaller z). */
  readonly z: number;
  /** World length of its largest side. */
  readonly size: number;
  readonly turnDeg?: number;
  /** The drawing's moving group (1-based) it moves with; none when it stands still. */
  readonly group?: number;
  /** False when its picture has no windows or signs that light up. */
  readonly hasWindows?: boolean;
  /** Shown with its full copy on every tier (its light copy is broken in the kit). */
  readonly fullCopyOnly?: boolean;
  /** In the ending of a city that floats: the height of its foot on the skyline drawing. */
  readonly finaleY?: number;
  /** In the ending, a flat panel stood on its edge, facing the viewer. */
  readonly finaleStandsUp?: boolean;
}

/** minX, minY, maxX, maxY on the drawing: pieces wholly inside are left out, because a model stands there. */
export type SkylineDrawingBox = readonly [number, number, number, number];

export interface SkylineModelPlan {
  readonly kit: string;
  readonly placements: readonly SkylineModelPlacement[];
  readonly replacedBoxes: readonly SkylineDrawingBox[];
  /** Moving groups (1-based) whose drawn pieces are left out. */
  readonly replacedGroups: readonly number[];
  /** How far what is left of the drawing moves, to sit behind the models. */
  readonly backdropShift: Vec3;
  readonly leanDeg: number;
  /** The models hang in the sky (a station in orbit). */
  readonly floats?: boolean;
  /** The ending's reflection goes off at the emblem burst instead of at the portal. */
  readonly finaleReflectionEndsAtBurst?: boolean;
  /** Left out of the ending too, where the camera comes close: plain slabs and other bare shapes. */
  readonly finaleLeftOutBoxes?: readonly SkylineDrawingBox[];
  readonly finaleLeftOutGroups?: readonly number[];
  /** Left out of the ending when the real Earth is there (finaleEarth.ts). */
  readonly finaleEarthBox?: SkylineDrawingBox;
  /** What stands along the ending's waterfront instead of the pieces of the drawn roadside prop inside `box`. */
  readonly finaleRoadside?: FinaleRoadside;
  /** The ending has 3D mountains (`finaleRange.ts`) in place of the drawn ones. */
  readonly finaleRange?: boolean;
  /** The ending's sun: round and glowing, in place of the drawing's (whose straight edges show this close). */
  readonly finaleSun?: FinaleSun;
}

export interface FinaleSun {
  /** The drawn pieces it stands for. */
  readonly box: SkylineDrawingBox;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface FinaleRoadside {
  readonly box: SkylineDrawingBox;
  /** None: the pieces are only left out. */
  readonly model?: string;
  readonly size?: number;
  /** Its place in the prop's own drawing. */
  readonly x?: number;
}

const TORONTO: SkylineModelPlan = {
  kit: 'toronto',
  placements: [
    { model: 'row_house', x: -4.9, y: -0.55, z: 0.9, size: 2.1, turnDeg: 8 },
    { model: 'row_house', x: -2.0, y: -0.6, z: 0.6, size: 2.5, turnDeg: -10 },
    { model: 'maple_tree', x: 1.0, y: -0.45, z: 1.0, size: 2.2, turnDeg: 15, hasWindows: false },
    { model: 'maple_tree', x: 3.2, y: -0.45, z: 1.15, size: 1.9, turnDeg: -25, hasWindows: false },
    { model: 'brick_tower', x: 5.3, y: -0.7, z: 0.5, size: 2.6 },
    { model: 'glass_tower', x: 7.4, y: -0.8, z: 0.2, size: 3.0 },
    { model: 'streetcar', x: 11.3, y: -0.35, z: 1.5, size: 4.2, group: 3 },
    { model: 'city_hall', x: 18.2, y: -0.8, z: 0.0, size: 4.3 },
    { model: 'stadium', x: 25.4, y: -1.1, z: -0.8, size: 5.4 },
    { model: 'cn_tower', x: 30.0, y: -0.9, z: -0.2, size: 5.6, turnDeg: 15 },
    { model: 'glass_tower', x: 33.15, y: -1.0, z: -0.6, size: 4.0, turnDeg: 90 },
    { model: 'bank_tower', x: 35.8, y: -1.2, z: -1.2, size: 4.6 },
    { model: 'brick_tower', x: 38.45, y: -1.0, z: -0.9, size: 4.2 },
    { model: 'glass_tower', x: 41.2, y: -0.9, z: -0.5, size: 3.8 },
    { model: 'row_house', x: 44.0, y: -0.6, z: 0.6, size: 2.6, turnDeg: 6 },
    { model: 'toronto_watertower', x: 47.6, y: -0.8, z: -0.2, size: 3.4, turnDeg: 20, hasWindows: false },
    { model: 'row_house', x: 50.6, y: -0.6, z: 0.7, size: 2.2, turnDeg: -12 },
    { model: 'sailboat', x: 58.3, y: -0.5, z: 0.9, size: 2.3, group: 1, hasWindows: false },
  ],
  replacedBoxes: [
    [-6.5, 0, -0.5, 2.4], // the two houses and their windows
    [0, 0, 4.0, 2.4], // the two maples
    [4.2, 0, 8.3, 2.5], // the low blocks behind the streetcar stop
    [15.3, 0, 21.1, 3.9], // City Hall
    [22.5, 0, 28.2, 1.8], // the stadium
    [28.9, 0, 31.1, 7.4], // the CN Tower
    [31.9, 0, 45.3, 6.5], // the bank towers and the block east of them
  ],
  replacedGroups: [1, 3, 4, 5],
  backdropShift: [0, -1.6, -5.4],
  leanDeg: 0,
  // the far-off towers
  finaleLeftOutBoxes: [[14.7, 0, 17.3, 2.7], [21.3, 0, 23.5, 3.2], [31.1, 0, 32.9, 3.9]],
  finaleRoadside: { box: [-1.9, 0, 0, 2.3], model: 'maple_tree', size: 2.3, x: -0.9 },
  finaleSun: { box: [48.5, 0.15, 57.5, 4.7], x: 53, y: 0.2, radius: 4.4 },
};

const NEW_ORLEANS: SkylineModelPlan = {
  kit: 'new_orleans',
  placements: [
    { model: 'no_shotgun', x: -4.7, y: -0.55, z: 0.9, size: 3.0, turnDeg: 10 },
    { model: 'no_shotgun', x: -1.6, y: -0.55, z: 0.9, size: 3.0, turnDeg: -8 },
    { model: 'no_shotgun', x: 1.5, y: -0.55, z: 0.9, size: 3.0, turnDeg: 6 },
    { model: 'no_oak', x: 4.6, y: -0.5, z: 0.9, size: 3.0, turnDeg: 15, hasWindows: false },
    // Far back, so its dome shows over the townhouses in front of it.
    { model: 'no_superdome', x: 17.6, y: -1.9, z: -3.0, size: 8.0 },
    { model: 'no_townhouse', x: 14.0, y: -0.6, z: 0.7, size: 3.0, turnDeg: 6 },
    { model: 'no_townhouse_teal', x: 17.5, y: -0.47, z: 1.0, size: 3.0 },
    { model: 'no_townhouse', x: 21.0, y: -0.62, z: 0.6, size: 3.0, turnDeg: -8 },
    // Live oaks shade Jackson Square in front of the cathedral's two halls.
    { model: 'no_oak', x: 27.4, y: -0.44, z: 1.15, size: 2.4, turnDeg: -20, hasWindows: false },
    { model: 'no_cathedral', x: 32.0, y: -0.8, z: 0.0, size: 3.7 },
    { model: 'no_oak', x: 36.6, y: -0.44, z: 1.15, size: 2.4, turnDeg: 160, hasWindows: false },
    { model: 'no_townhouse', x: 42.3, y: -0.6, z: 0.7, size: 3.0, turnDeg: 4 },
    { model: 'no_townhouse_teal', x: 45.8, y: -0.47, z: 1.0, size: 3.0, turnDeg: -6 },
    { model: 'no_trumpet', x: 48.6, y: -0.4, z: 1.3, size: 2.4, turnDeg: -15, hasWindows: false },
    // Its far copy in the kit is broken (coloured shards on the medium tier): always the full one.
    { model: 'neworleans_riverboat', x: 55.0, y: -0.62, z: 0.8, size: 5.2, fullCopyOnly: true },
    // Set back so its top clears the HUD, and its piers sunk a little: the far copy's piers
    // stop 0.185 of its size above its foot.
    { model: 'no_bridge', x: 63.4, y: -1.75, z: -1.4, size: 5.8, hasWindows: false },
  ],
  replacedBoxes: [
    [-6.5, 0, 3.2, 2.3], // the three shotgun houses
    [2.65, 0, 5.75, 2.95], // the live oak
    [12.0, 0, 23.2, 3.95], // the Superdome and the townhouses in front of it
    [28.5, 0, 35.5, 7.2], // St. Louis Cathedral
    [40.3, 0, 48.1, 3.6], // the east townhouses and the club's neon trumpet
    [50.7, 0.1, 60.2, 3.7], // the riverboat, its paddle wheel and its lights on the water
    [62.5, 0, 63.2, 2.2], // the bridge's west pier
    [67.1, 0, 67.8, 2.2], // its east pier
    [60.3, 1.3, 70.0, 3.45], // its trusses and lamps
  ],
  replacedGroups: [1, 5, 6],
  backdropShift: [0, -2.3, -7.4],
  leanDeg: 0,
  finaleReflectionEndsAtBurst: true,
};

const TOKYO: SkylineModelPlan = {
  kit: 'tokyo',
  placements: [
    { model: 'tk_neon_a', x: -4.8, y: -0.6, z: 0.6, size: 2.8, turnDeg: 20 },
    { model: 'tk_neon_a', x: -2.3, y: -0.6, z: 0.6, size: 3.0, turnDeg: -15 },
    // Turned to point east, as in the drawing.
    { model: 'tk_bullet', x: 2.6, y: -0.4, z: 1.3, size: 6.5, turnDeg: 180 },
    { model: 'tk_cherry', x: 7.4, y: -0.5, z: 1.0, size: 2.6, turnDeg: 15, hasWindows: false },
    { model: 'tk_pagoda', x: 10.3, y: -0.62, z: 0.6, size: 3.2, turnDeg: 10 },
    { model: 'tk_cherry', x: 12.5, y: -0.48, z: 0.9, size: 2.2, turnDeg: 40, hasWindows: false },
    { model: 'tk_neon_a', x: 14.2, y: -0.62, z: 0.6, size: 3.0, turnDeg: 10 },
    { model: 'tk_neon_b', x: 16.8, y: -0.62, z: 0.6, size: 3.2 },
    { model: 'tk_neon_a', x: 19.4, y: -0.62, z: 0.6, size: 2.8, turnDeg: 30 },
    { model: 'tk_tower', x: 23.0, y: -1.0, z: -0.6, size: 4.0 },
    { model: 'tk_neon_a', x: 28.4, y: -0.62, z: 0.6, size: 3.0, turnDeg: -10 },
    // Two set back either side of the clock fill out the drawing's wide clock building.
    { model: 'tk_neon_b', x: 30.1, y: -1.1, z: -1.0, size: 2.6, turnDeg: 25 },
    { model: 'tk_neon_a', x: 34.9, y: -1.1, z: -1.0, size: 2.8, turnDeg: 15 },
    { model: 'tk_clock', x: 32.5, y: -0.8, z: 0.0, size: 4.0 },
    { model: 'tk_neon_a', x: 36.6, y: -0.62, z: 0.6, size: 2.8, turnDeg: -25 },
    { model: 'ch_deco', x: 50.5, y: -0.9, z: -0.2, size: 3.8 },
    { model: 'ch_clock', x: 54.5, y: -0.8, z: 0.0, size: 3.8, hasWindows: false },
  ],
  replacedBoxes: [
    [-6.1, 0, -1.1, 2.5], // the neon side street
    [-1.1, 0.4, 6.6, 1.1], // the bullet train (its track stays)
    [6.5, 0, 8.6, 2.15], // the west cherry tree
    [8.7, 0, 11.9, 4.0], // the pagoda
    [11.55, 0, 12.85, 1.7], // the east cherry tree
    [12.75, 0, 20.8, 4.75], // Shibuya and its silver cylinder
    [21.0, 0, 25.0, 7.4], // Tokyo Tower
    [26.7, 0, 35.65, 5.5], // the neon acid clock and its west neighbour
    [35.55, 0, 38.05, 2.25], // its east neighbour
    [48.3, 0, 52.7, 6.0], // the Board of Trade
    [53.0, 0, 56.0, 6.35], // the Wrigley clock tower
  ],
  replacedGroups: [1, 2, 3, 4, 5],
  backdropShift: [0, -2.3, -7.4],
  leanDeg: 0,
  finaleReflectionEndsAtBurst: true,
};

const ACCRA: SkylineModelPlan = {
  kit: 'accra',
  placements: [
    { model: 'ac_palm', x: -2.7, y: -0.45, z: 0.9, size: 2.9, turnDeg: 10, group: 2, hasWindows: false },
    { model: 'ac_palm', x: 1.2, y: -0.45, z: 0.8, size: 2.7, turnDeg: -20, group: 3, hasWindows: false },
    { model: 'accra_canoe', x: 9.5, y: -0.4, z: 1.3, size: 4.4, group: 1, hasWindows: false },
    { model: 'ac_palm', x: 13.6, y: -0.45, z: 0.6, size: 2.9, turnDeg: 35, group: 4, hasWindows: false },
    { model: 'ac_lighthouse', x: 17.0, y: -0.6, z: 0.3, size: 3.7 },
    { model: 'ac_memorial', x: 22.9, y: -0.7, z: -0.2, size: 4.2 },
    { model: 'ac_gate', x: 32.0, y: -0.8, z: -0.3, size: 4.0 },
    { model: 'ac_miswak', x: 38.2, y: -0.45, z: 0.6, size: 3.2, turnDeg: -8, hasWindows: false },
    { model: 'ac_red_rocks', x: 42.9, y: -0.55, z: 0.2, size: 3.2, turnDeg: 20, hasWindows: false },
    { model: 'ac_red_rocks', x: 46.9, y: -0.55, z: 0.0, size: 2.9, turnDeg: -35, hasWindows: false },
    { model: 'ac_lodge', x: 62.5, y: -0.7, z: -0.3, size: 4.4 },
  ],
  replacedBoxes: [
    [16.1, 0, 17.9, 4.5], // Jamestown Lighthouse
    [20.9, 0.3, 24.9, 3.7], // the mausoleum (its pools stay)
    [28.6, 0, 35.4, 6.6], // Black Star Gate and its star
    [36.1, 0, 39.9, 2.5], // the miswak tree
    [41.1, 0, 48.9, 2.9], // the red rocks
    [59.3, 0, 65.7, 2.6], // the lodge
  ],
  replacedGroups: [1, 2, 3, 4, 5],
  backdropShift: [0, -1.6, -5.4],
  leanDeg: 0,
  finaleRoadside: { box: [-2.1, 0, 2.1, 3.3], model: 'ac_palm', size: 3, x: 0 },
  finaleSun: { box: [0.2, 0.25, 7.8, 4.1], x: 4, y: 0.3, radius: 3.7 },
  finaleLeftOutBoxes: [[40.4, 0, 69.9, 6.7]],
  finaleLeftOutGroups: [6, 9],
  finaleRange: true,
};

const ORBIT_AURORA: SkylineModelPlan = {
  kit: 'orbit_aurora',
  placements: [
    // In the ending (`finaleY`, the drawing's own y of each foot, from the pieces they replace): the
    // wings stand on their edge facing the viewer from y 2.1 up (the drawn panels run 2.1 to 5.25),
    // the modules sit on the hull's line (3.2 to 4.0), the cupola hangs under it (2.7 to 3.2), the
    // astronaut floats a little under the airlock (1.1 up) and Skylab over the limb.
    { model: 'au_wing', x: 14.6, y: -0.2, z: -0.6, size: 5.2, finaleY: 2.1, finaleStandsUp: true },
    { model: 'au_cupola', x: 20.6, y: -0.6, z: -0.4, size: 1.8, finaleY: 2.55 },
    { model: 'au_module', x: 24.8, y: -0.5, z: -0.8, size: 4.0, finaleY: 2.7 },
    { model: 'au_module', x: 29.2, y: -0.5, z: -0.8, size: 3.8, turnDeg: 180, finaleY: 2.75 },
    { model: 'au_astronaut', x: 35.6, y: -0.4, z: -0.2, size: 1.4, turnDeg: -20, group: 10, hasWindows: false, finaleY: 1.15 },
    { model: 'au_wing', x: 40.4, y: -0.2, z: -0.6, size: 5.2, turnDeg: 180, finaleY: 2.1, finaleStandsUp: true },
    { model: 'au_skylab', x: 55.2, y: -0.5, z: -0.9, size: 5.4, turnDeg: 90, finaleY: 1.95 },
  ],
  replacedBoxes: [
    [11.1, 2.0, 44.0, 5.3], // the truss, the solar wings, the hull, cupola, arm and airlock
    [49.3, 1.8, 62.0, 6.0], // Skylab, its wing and the Apollo capsule
  ],
  replacedGroups: [8, 9, 10, 11],
  backdropShift: [0, -1.6, -5.4],
  leanDeg: 0,
  floats: true,
  // the bent aurora lines (real curtains hang behind), and the little satellites on masts
  finaleLeftOutGroups: [1, 2, 3],
  finaleEarthBox: [-24.2, -6.1, 88.2, 2.8],
  finaleRoadside: { box: [-1.8, 0, 1.8, 3.1] },
};

// Shell houses and basalt chimneys frame the three jets. The skiff rides the western inlet.
const GEYSER_REEF: SkylineModelPlan = {
  kit: 'geyser_reef',
  placements: [
    { model: 'gr_lodge', x: -2.2, y: -0.59, z: 0, size: 3.8, turnDeg: 20 },
    { model: 'gr_vents', x: 3.4, y: -0.45, z: 0, size: 2.9, turnDeg: 8, hasWindows: false },
    { model: 'gr_skiff', x: 9.2, y: -0.42, z: 1.1, size: 3.2, turnDeg: -18, hasWindows: false },
    { model: 'gr_lodge', x: 14.1, y: -0.55, z: 0.1, size: 3.15, turnDeg: -16 },
    { model: 'gr_vents', x: 21.2, y: -0.51, z: 0.33, size: 2.9, turnDeg: 21, hasWindows: false },
    { model: 'gr_vents', x: 26.7, y: -0.48, z: 0.1, size: 2.1, turnDeg: -32, hasWindows: false },
    { model: 'gr_vents', x: 37.3, y: -0.45, z: 0, size: 2.75, turnDeg: 18, hasWindows: false },
    { model: 'gr_crown', x: 43.6, y: -0.49, z: -0.21, size: 5.8, turnDeg: -12 },
    { model: 'gr_lodge', x: 48.1, y: -0.6, z: 0.32, size: 3.1, turnDeg: -20 },
    { model: 'gr_vents', x: 54.4, y: -0.49, z: 0.45, size: 2.6, turnDeg: 38, hasWindows: false },
    { model: 'gr_skiff', x: 59, y: -0.45, z: 1.05, size: 3.5, turnDeg: 162, hasWindows: false },
    { model: 'gr_lodge', x: 64.4, y: -0.58, z: 0, size: 3.5, turnDeg: 16 },
  ],
  replacedBoxes: [[19.79, 0, 22.9, 1.23], [25.9, 0, 28, 1.1], [36, 0, 38.2, 1.1]],
  replacedGroups: [],
  backdropShift: [0, -1.6, -5.4],
  leanDeg: 0,
};

// A Chesapeake skipjack passes the dental college. Rows of stepped brick houses lead to the lantern bridge.
const LANTERN_CANALS: SkylineModelPlan = {
  kit: 'lantern_canals',
  placements: [
    { model: 'lc_row', x: -1.8, y: -0.6, z: 0.1, size: 3.5, turnDeg: 15 },
    { model: 'lc_row', x: 2.1, y: -0.55, z: 0.14, size: 3.25, turnDeg: 9 },
    { model: 'lc_skipjack', x: 12, y: -0.45, z: 0.92, size: 2.85, turnDeg: 4, group: 4, hasWindows: false },
    { model: 'lc_college', x: 8.8, y: -0.5, z: 0.04, size: 4.45, turnDeg: 4 },
    { model: 'lc_row', x: 17.7, y: -0.55, z: 0.12, size: 3.5, turnDeg: -7 },
    { model: 'lc_row', x: 22.8, y: -0.52, z: 0.27, size: 3.1, turnDeg: -14 },
    { model: 'lc_bridge', x: 32, y: -0.45, z: 0.34, size: 9.2, turnDeg: 0 },
    { model: 'lc_row', x: 40.3, y: -0.55, z: 0.22, size: 3.3, turnDeg: 12 },
    { model: 'lc_row', x: 45.9, y: -0.57, z: 0.12, size: 4.25, turnDeg: -8 },
    { model: 'lc_skipjack', x: 50.1, y: -0.42, z: 0.95, size: 2.6, turnDeg: 177, group: 5, hasWindows: false },
    { model: 'lc_row', x: 59.8, y: -0.55, z: 0.46, size: 3.4, turnDeg: 7 },
    { model: 'lc_row', x: 63.6, y: -0.57, z: 0.23, size: 3.25, turnDeg: -12 },
  ],
  replacedBoxes: [[2.2, 1.9, 10.9, 7.7], [15.37, 2.37, 20.04, 4.91], [44.04, 2.35, 47.83, 5.2]],
  replacedGroups: [4, 5],
  backdropShift: [0, -1.6, -5.4],
  leanDeg: 0,
};

// Crystal pylons flank the locks. Two light ferries run in opposite directions along the guideway.
const PRISM_VAULT: SkylineModelPlan = {
  kit: 'prism_vault',
  placements: [
    { model: 'pv_spire', x: 3.4, y: -0.45, z: 0, size: 3.55, turnDeg: 20 },
    { model: 'pv_gate', x: 17.85, y: -0.46, z: -0.4, size: 4.2, turnDeg: 9 },
    { model: 'pv_lens', x: 22.5, y: -0.47, z: -0.42, size: 3.2, turnDeg: 16 },
    { model: 'pv_spire', x: 26.8, y: -0.37, z: 0, size: 2.65, turnDeg: -13 },
    { model: 'pv_ferry', x: 16.6, y: -0.35, z: 0.18, size: 2.85, turnDeg: 155, group: 3 },
    { model: 'pv_ferry', x: 47, y: -0.35, z: 0.18, size: 2.8, turnDeg: -23, group: 4 },
    { model: 'pv_spire', x: 37.2, y: -0.37, z: 0, size: 2.65, turnDeg: 13 },
    { model: 'pv_lens', x: 41.5, y: -0.45, z: -0.45, size: 3.2, turnDeg: -18 },
    { model: 'pv_gate', x: 46.15, y: -0.45, z: -0.42, size: 4.2, turnDeg: -9 },
    { model: 'pv_spire', x: 59.7, y: -0.47, z: 0, size: 3.85, turnDeg: -25 },
  ],
  replacedBoxes: [[15.1, 1, 25.3, 2.86], [38.78, 1, 48.95, 2.86]],
  replacedGroups: [3, 4],
  backdropShift: [0, -1.6, -5.4],
  leanDeg: 0,
  floats: true,
};

export const CITY_SKYLINE_MODELS: Readonly<Record<string, SkylineModelPlan>> = {
  toronto: TORONTO,
  new_orleans: NEW_ORLEANS,
  tokyo: TOKYO,
  accra: ACCRA,
  orbit_aurora: ORBIT_AURORA,
  geyser_reef: GEYSER_REEF,
  lantern_canals: LANTERN_CANALS,
  prism_vault: PRISM_VAULT,
};

export function skylineModelPlan(hostId: string): SkylineModelPlan | null {
  return CITY_SKYLINE_MODELS[hostId] ?? null;
}

/** How far a light copy that stops short of its foot (a bridge's piers) is lowered to touch it on the stage. */
export function stageGroundingDrop(lowestShare: number, size: number): number {
  return Math.max(0, lowestShare) * size;
}

/** World position of a placement's foot centre, for a stage `worldWidth` wide. */
export function modelWorldPosition(p: SkylineModelPlacement, worldWidth: number): Vec3 {
  return [p.x + (worldWidth - SKYLINE_ART_WIDTH) * 0.5, p.y, p.z];
}

/** Whether a drawn piece is left out under this plan. A sky strip never is. */
export function isPieceReplaced(piece: SkylinePiece, plan: SkylineModelPlan): boolean {
  if (piece.topColor !== null) return false;
  if (piece.group > 0) return plan.replacedGroups.includes(piece.group);
  return plan.replacedBoxes.some((box) => isPieceInside(piece, box));
}

/** Whether a drawn piece lies wholly inside a box. */
export function isPieceInside(piece: SkylinePiece, [minX, minY, maxX, maxY]: SkylineDrawingBox): boolean {
  const t = piece.tris;
  if (t.length < 2) return false;
  for (let i = 0; i + 1 < t.length; i += 2) {
    if (t[i] < minX || t[i] > maxX || t[i + 1] < minY || t[i + 1] > maxY) return false;
  }
  return true;
}

/** Whether a drawn piece is left out of the ending under this plan. `earth`: the real Earth is there. */
export function isPieceReplacedInFinale(piece: SkylinePiece, plan: SkylineModelPlan, earth = false): boolean {
  if (isPieceReplaced(piece, plan)) return true;
  if (piece.topColor !== null) return false;
  if (piece.group > 0) return plan.finaleLeftOutGroups?.includes(piece.group) ?? false;
  if (earth && plan.finaleEarthBox && isPieceInside(piece, plan.finaleEarthBox)) return true;
  return plan.finaleLeftOutBoxes?.some((box) => isPieceInside(piece, box)) ?? false;
}

/** Where the roadside props stand along the ending's waterfront: drawing x, and how far in front of the city. */
export function finaleRoadsideSpots(): { x: number; row: number }[] {
  const spots: { x: number; row: number }[] = [];
  for (const row of [3.5, 6.5]) {
    for (let x = -36; x <= 36; x += 8) {
      const dx = x + (row === 6.5 ? 4 : 0);
      // the middle is left open for the stage
      if (Math.abs(dx) >= 9) spots.push({ x: 32 + dx, row });
    }
  }
  return spots;
}

/** The ending's sun from its middle to its edge: how far out, and the colour there. */
export const FINALE_SUN_RINGS: readonly (readonly [number, number])[] = [[0, 0xfff7d6], [0.5, 0xffe9a3], [0.8, 0xffc857], [1, 0xff8f3c]];
export const FINALE_SUN_STEPS = 90;

/** The sun as triangles on the drawing: x, y and colour of every corner. */
export function finaleSunCorners({ x, y, radius }: FinaleSun): { x: number; y: number; color: number }[] {
  const out: { x: number; y: number; color: number }[] = [];
  for (let k = 0; k < FINALE_SUN_STEPS; k++) {
    const corner = (step: number, ring: number): { x: number; y: number; color: number } => {
      const a = (step / FINALE_SUN_STEPS) * Math.PI;
      const [share, color] = FINALE_SUN_RINGS[ring];
      return { x: x + Math.cos(a) * radius * share, y: y + Math.sin(a) * radius * share, color };
    };
    for (let ring = 1; ring < FINALE_SUN_RINGS.length; ring++) {
      const [a, b, c, d] = [corner(k, ring - 1), corner(k, ring), corner(k + 1, ring), corner(k + 1, ring - 1)];
      out.push(a, b, c);
      if (ring > 1) out.push(a, c, d);
    }
  }
  return out;
}

/** The roadside props are drawn this much of their size. */
export const FINALE_ROADSIDE_SCALE = 0.8;

/** Half the footprint a model covers along z once turned, as a share of its size. */
export function modelHalfDepth(width: number, depth: number, turnDeg: number): number {
  const a = (turnDeg * Math.PI) / 180;
  return 0.5 * (Math.abs(Math.sin(a)) * width + Math.abs(Math.cos(a)) * depth);
}

// In a city's ending. The grand ending's credits stand them too, one city at a time.

/** How much each landmark grows from its stage size (the ending has no bar to stay under). */
export const FINALE_MODEL_SCALE: Readonly<Record<string, number>> = {
  cn_tower: 1.3, bank_tower: 1.2,
  no_cathedral: 1.7,
  tk_tower: 1.8, tk_clock: 1.35, ch_deco: 1.5, ch_clock: 1.6, tk_pagoda: 1.2, tk_neon_b: 1.3,
  ac_lighthouse: 1.35, ac_gate: 1.4, ac_memorial: 1.15,
  au_wing: 0.8,
};

/** When the reflection goes off. */
export function finaleReflectionGoneTime(reducedMotion: boolean, atBurst: boolean): number {
  if (!atBurst) return FINALE_TIMES.portalOpen;
  return reducedMotion ? FINALE_TIMES.showEnd : FINALE_TIMES.emblemBurst;
}

/** When the models go off altogether. */
export function finaleGoneTime(reducedMotion: boolean): number {
  return reducedMotion ? FINALE_TIMES.portalOpen : FINALE_TIMES.portalOpen + 1.0;
}

export const FINALE_STAND = {
  rearGap: 0.1,
  footSink: 0.03,
  depthSpread: 0.3,
  propFreeHalfWidth: 9,
  frontLimitByProps: 3.4,
  frontLimitInMiddle: 6.0,
  maxBackSink: 0.2,
} as const;

/** How far in front of the relief line a model's front may come at drawing x. */
export function finaleFrontLimit(x: number): number {
  return Math.abs(x - 32) >= FINALE_STAND.propFreeHalfWidth ? FINALE_STAND.frontLimitByProps : FINALE_STAND.frontLimitInMiddle;
}

/** Where and how large one model stands in a city's ending. */
export interface FinaleStand {
  readonly position: Vec3;
  readonly size: number;
  /** Its whole turn about the upright axis: the plan's, plus the relief's facing at that x. */
  readonly turnDeg: number;
  readonly frontOffset: number;
  readonly centreOffset: number;
  /** The relief's facing at that x alone. */
  readonly facingDeg: number;
  /** A lean about its own x axis, applied before the facing: -90 stands a flat panel on its edge. */
  readonly leanDeg: number;
}

/** `width`, `height`, `depth`: the mesh's own sides, as shares of its largest; `lowestShare`: its lowest point. */
export function finaleStand(
  p: SkylineModelPlacement,
  mesh: { width: number; depth: number; height?: number; lowestShare?: number },
  plan?: SkylineModelPlan
): FinaleStand {
  const size = p.size * (FINALE_MODEL_SCALE[p.model] ?? 1);
  const turn = p.turnDeg ?? 0;
  const facing = (skylineAngle(p.x) * 180) / Math.PI;
  const standsUp = !!p.finaleStandsUp;
  const half = modelHalfDepth(mesh.width, standsUp ? (mesh.height ?? 0) : mesh.depth, turn) * size;
  let centre = FINALE_STAND.rearGap + half + Math.max(0, p.z + 1.2) * FINALE_STAND.depthSpread;
  const limit = finaleFrontLimit(p.x);
  if (centre + half > limit) centre = Math.max(-half * FINALE_STAND.maxBackSink, limit - half);
  let foot = plan?.floats ? (p.finaleY ?? p.y) : -FINALE_STAND.footSink - Math.max(0, mesh.lowestShare ?? 0) * size;
  if (standsUp) foot += 0.5 * mesh.depth * size;
  return {
    position: skylineWorld(p.x, foot, 0, -centre),
    size,
    turnDeg: turn + facing,
    frontOffset: centre + half,
    centreOffset: centre,
    facingDeg: facing,
    leanDeg: standsUp ? -90 : 0,
  };
}
