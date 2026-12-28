// Where each city's buildings stand along the ending ride (pure). Metres; the player flies toward -z
// (ridePath.ts). `size` is the model's largest side.

export interface RidePlace {
  model: string;
  x: number;
  z: number;
  /** Height of the foot; the quay's top unless given. */
  y?: number;
  size: number;
  /** Degrees about +y. */
  turn?: number;
  /** Degrees of roll about the model's own front (solar wings tip their faces toward the route). */
  lean?: number;
  /** Metres each half moves outward, opening a way through the middle (City Hall's towers). */
  open?: number;
  /** Moves a little: a citizen's happy hop, a boat's bob, a balloon's or satellite's drift. */
  idle?: 'hop' | 'bob' | 'float';
}

/** The quays' top, above the water at 0. */
export const QUAY_Y = 0.9;
/** Half the canal's width at a place along it. */
export function canalHalf(z: number): number {
  const s = Math.min(1, Math.max(0, (-z - 6) / 16));
  return 15 - 6.5 * s * s * (3 - 2 * s);
}
/** The city stands between these two lines. */
export const CITY_START_Z = -8;
export const CITY_END_Z = -118;

/** A steady spread for repeated things: the same every time. */
const spread = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/** A model that fills the streets: its size, and how wide it stands as a share of it. */
interface RowModel {
  model: string;
  size: number;
  wide: number;
}

/** The ground a special piece keeps clear: half its width across and along the canal. */
type Special = RidePlace & { clearX?: number; clearZ?: number };

function streets(specials: readonly Special[], front: readonly RowModel[], back: readonly RowModel[], seed: number): RidePlace[] {
  const out: RidePlace[] = specials.map(({ clearX, clearZ, ...p }) => (void clearX, void clearZ, p));
  const taken = specials.filter((p) => p.clearX !== undefined);
  let n = seed;
  for (const side of [-1, 1]) {
    for (const row of [0, 1, 2]) {
      const pick = row === 0 ? front : back;
      for (let z = CITY_START_Z - 4 - row * 3; z > CITY_END_Z; ) {
        const kind = pick[Math.floor(spread(++n) * pick.length)];
        const size = kind.size * (0.92 + 0.25 * spread(n + 400)) * (1 + row * 0.12);
        const wide = size * kind.wide;
        z -= wide / 2 + 0.8;
        const x = side * (canalHalf(z) + 3.6 + wide / 2 + row * 13);
        const blocked = taken.some((t) => Math.abs(t.x - x) < t.clearX! + wide / 2 && Math.abs(t.z - z) < t.clearZ! + wide / 2);
        if (!blocked && z > CITY_END_Z + 2) out.push({ model: kind.model, x, z, size, turn: side < 0 ? 90 : -90 });
        z -= wide / 2 + 0.8 + spread(n + 900) * 2;
      }
    }
    // The tooth people who turned out to cheer, along the water's edge.
    for (let z = CITY_START_Z - 5; z > CITY_END_Z + 6; z -= 5.5 + 5 * spread(n + z)) {
      const x = side * (canalHalf(z) + 1.5);
      if (taken.some((t) => Math.abs(t.x - x) < t.clearX! && Math.abs(t.z - z) < t.clearZ!)) continue;
      out.push({ model: 'tooth_citizen', x, z, size: 1.5 + 0.5 * spread(z * 3 + side), turn: -side * (18 + 22 * spread(z + side)), idle: 'hop' });
    }
  }
  return out;
}

const boats = (model: string, size: number): RidePlace[] => [
  { model, x: -10.5, z: -13, y: -0.4, size, turn: 55, idle: 'bob' },
  { model, x: 11, z: -10, y: -0.4, size: size * 0.9, turn: -50, idle: 'bob' },
  { model: 'tooth_boat', x: -5.4, z: -27, y: -0.5, size: 5, turn: 95, idle: 'bob' },
  { model: 'tooth_boat', x: 6, z: -82, y: -0.5, size: 5.5, turn: 85, idle: 'bob' },
];

const TORONTO = streets(
  [
    { model: 'city_hall', x: 1, z: -38, y: -1.5, size: 32, open: 4.6, clearX: 21, clearZ: 11 },
    { model: 'cn_tower', x: 19, z: -66, size: 62, turn: 20, clearX: 12, clearZ: 12 },
    { model: 'stadium', x: -27, z: -72, size: 30, clearX: 15, clearZ: 15 },
    { model: 'toronto_watertower', x: -15, z: -98, size: 20, clearX: 7, clearZ: 7 },
    { model: 'streetcar', x: -12.6, z: -20, size: 7, turn: 90 },
    { model: 'streetcar', x: 10.9, z: -54, size: 7, turn: 90 },
    ...boats('sailboat', 6.5),
    { model: 'sailboat', x: -21, z: -3, y: -0.35, size: 7, turn: 30, idle: 'bob' },
  ],
  [{ model: 'row_house', size: 9.5, wide: 0.85 }, { model: 'maple_tree', size: 6, wide: 1 }, { model: 'brick_tower', size: 17, wide: 0.42 }, { model: 'bank_tower', size: 26, wide: 0.36 }, { model: 'glass_tower', size: 22, wide: 0.42 }],
  [{ model: 'brick_tower', size: 20, wide: 0.42 }, { model: 'bank_tower', size: 33, wide: 0.36 }, { model: 'glass_tower', size: 28, wide: 0.42 }, { model: 'bank_tower', size: 38, wide: 0.36 }],
  0,
);

const NEW_ORLEANS = streets(
  [
    { model: 'no_bridge', x: 1, z: -40, y: -1, size: 78, clearX: 45, clearZ: 8 },
    { model: 'no_cathedral', x: 27, z: -70, size: 36, turn: -50, clearX: 15, clearZ: 14 },
    { model: 'no_oak', x: 13.6, z: -57, size: 6.5, turn: 80 },
    { model: 'no_superdome', x: -38, z: -76, size: 36, clearX: 17, clearZ: 17 },
    { model: 'no_oak', x: -14.5, z: -70, size: 9, turn: 20 },
    { model: 'no_shotgun', x: -15, z: -60, size: 10, turn: 90 },
    { model: 'neworleans_riverboat', x: -17, z: -4, y: -0.6, size: 13, turn: 25, idle: 'bob' },
    ...boats('tooth_boat', 5),
  ],
  [{ model: 'no_townhouse', size: 13, wide: 0.92 }, { model: 'no_townhouse_teal', size: 14, wide: 0.85 }, { model: 'no_shotgun', size: 9, wide: 0.8 }, { model: 'no_oak', size: 10, wide: 0.9 }],
  [{ model: 'no_townhouse_teal', size: 20, wide: 0.85 }, { model: 'no_townhouse', size: 18, wide: 0.92 }, { model: 'no_oak', size: 15, wide: 0.9 }],
  2000,
);

const TOKYO = streets(
  [
    { model: 'tk_tower', x: 1, z: -40, y: 0, size: 112, turn: 0, clearX: 25, clearZ: 25 },
    { model: 'tk_pagoda', x: -24, z: -77, size: 30, turn: 45, clearX: 11, clearZ: 11 },
    { model: 'ch_deco', x: 22, z: -74, size: 46, turn: -90, clearX: 12, clearZ: 12 },
    { model: 'tk_bullet', x: -11.6, z: -95, size: 16, turn: 90 },
    { model: 'tokyo_vending', x: 11.2, z: -100, size: 4, turn: -60 },
    ...boats('tooth_boat', 5),
  ],
  [{ model: 'tk_neon_a', size: 20, wide: 0.44 }, { model: 'tk_neon_b', size: 15, wide: 0.75 }, { model: 'tk_cherry', size: 8, wide: 1 }, { model: 'tk_clock', size: 19, wide: 0.5 }, { model: 'tk_neon_a', size: 25, wide: 0.44 }],
  [{ model: 'ch_deco', size: 40, wide: 0.46 }, { model: 'ch_clock', size: 34, wide: 0.36 }, { model: 'tk_neon_a', size: 33, wide: 0.44 }, { model: 'tk_neon_b', size: 21, wide: 0.75 }],
  4000,
);

const ACCRA = streets(
  [
    { model: 'ac_gate', x: 1, z: -38, y: -1, size: 52, clearX: 30, clearZ: 12 },
    { model: 'ac_lighthouse', x: 17, z: -68, size: 34, clearX: 9, clearZ: 9 },
    { model: 'ac_memorial', x: -27, z: -72, size: 32, clearX: 16, clearZ: 16 },
    { model: 'ac_balloon', x: -19, z: -92, y: 24, size: 15, idle: 'float' },
    { model: 'ac_balloon', x: 23, z: -104, y: 33, size: 13, idle: 'float' },
    { model: 'ac_balloon', x: -30, z: -56, y: 30, size: 12, idle: 'float' },
    ...boats('accra_canoe', 8),
  ],
  [{ model: 'ac_palm', size: 10, wide: 0.75 }, { model: 'ac_lodge', size: 11, wide: 1 }, { model: 'ac_miswak', size: 10, wide: 0.95 }, { model: 'ac_palm', size: 12, wide: 0.75 }],
  [{ model: 'ac_red_rocks', size: 24, wide: 1 }, { model: 'ac_red_rocks', size: 34, wide: 1 }, { model: 'ac_lodge', size: 15, wide: 1 }, { model: 'ac_miswak', size: 15, wide: 0.95 }],
  6000,
);

/** The Grand Ending: all five cities round one lagoon, the station drifting overhead. */
const GRAND = streets(
  [
    { model: 'tk_tower', x: 1, z: -40, y: 0, size: 112, clearX: 27, clearZ: 27 },
    { model: 'cn_tower', x: 20, z: -80, size: 62, turn: 20, clearX: 10, clearZ: 10 },
    { model: 'no_cathedral', x: -26, z: -82, size: 34, turn: 55, clearX: 14, clearZ: 13 },
    { model: 'ac_gate', x: 34, z: -106, size: 34, turn: -50, clearX: 17, clearZ: 10 },
    { model: 'au_skylab', x: -27, z: -118, y: 30, size: 32, turn: 35, idle: 'float' },
    ...boats('tooth_boat', 5.5),
  ],
  [{ model: 'row_house', size: 10, wide: 0.85 }, { model: 'no_townhouse', size: 13, wide: 0.92 }, { model: 'tk_neon_b', size: 15, wide: 0.75 }, { model: 'ac_lodge', size: 11, wide: 1 }, { model: 'ac_palm', size: 10, wide: 0.75 }],
  [{ model: 'bank_tower', size: 30, wide: 0.36 }, { model: 'no_townhouse', size: 18, wide: 0.92 }, { model: 'tk_neon_b', size: 22, wide: 0.75 }, { model: 'bank_tower', size: 38, wide: 0.36 }],
  8000,
);

/** Station Aurora hangs in space: modules, wings and satellites drift either side of the route. */
function stationPlaces(): RidePlace[] {
  const out: RidePlace[] = [
    { model: 'au_wing', x: -17, z: -37, y: 1, size: 30, turn: 0, lean: -38, idle: 'float' },
    { model: 'au_wing', x: 19, z: -39, y: 1, size: 30, turn: 180, lean: -38, idle: 'float' },
    { model: 'au_skylab', x: 24, z: -70, y: 2, size: 34, turn: -35, idle: 'float' },
    { model: 'aurora_satellite', x: -21, z: -74, y: 8, size: 19, turn: 35, idle: 'float' },
    { model: 'au_cupola', x: -10, z: -20, y: -3, size: 11, turn: 20, idle: 'float' },
  ];
  const KINDS: readonly [string, number][] = [['au_module', 15], ['au_wing', 19], ['au_module', 12], ['au_cupola', 9], ['aurora_satellite', 11]];
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -6 - i * 2.5;
    const ring = Math.floor(spread(i + 70) * 3);
    const [model, size] = KINDS[Math.floor(spread(i + 20) * KINDS.length)];
    const x = side * (19 + ring * 15 + 5 * spread(i + 40));
    const y = -16 + 46 * spread(i + 60);
    if (ring === 0 && out.slice(0, 4).some((t) => Math.abs(t.x - x) < 18 && Math.abs(t.z - z) < 17)) continue;
    out.push({ model, x, y, z, size: size * (1 + ring * 0.3), turn: model === 'au_wing' ? (side < 0 ? 0 : 180) : 360 * spread(i + 80), lean: model === 'au_wing' ? -38 : 0, idle: 'float' });
  }
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -10 - i * 7.6;
    const route = 4 + Math.min(19, Math.max(0, (-z - 20) * 0.24));
    out.push({ model: i % 3 ? 'tooth_citizen' : 'au_astronaut', x: side * (5.2 + 2.4 * spread(i + 5)), y: route - 2 + 3.5 * spread(i + 9), z, size: 2, turn: -side * 25, idle: 'float' });
  }
  return out;
}

/** The crystal mountain the route climbs: it rises out of the open water, and no boat floats where it will stand. */
export const PEAK = { x: 3, y: 35, z: -180, foot: 34 } as const;

/** A crystal islet standing in the open water: its middle, its height and how wide its foot reaches. */
export interface RideIslet {
  x: number;
  y: number;
  z: number;
  foot: number;
}
const ISLETS: readonly RideIslet[] = [
  { x: -19, y: 15, z: -139, foot: 9 }, { x: 22, y: 19, z: -152, foot: 11 }, { x: -42, y: 24, z: -160, foot: 13 }, { x: 48, y: 27, z: -170, foot: 15 },
];
const [LEFT_NEAR, RIGHT_NEAR, LEFT_FAR, RIGHT_FAR] = ISLETS;
/** The islets of each sea: none where bigger things stand in their place, or over the station's Earth. */
const SEA_ISLETS: Readonly<Record<string, readonly RideIslet[]>> = {
  toronto: [LEFT_FAR, RIGHT_FAR],
  new_orleans: [LEFT_FAR, RIGHT_FAR],
  tokyo: [RIGHT_NEAR, RIGHT_FAR],
  accra: [],
  geyser_reef: [],
  lantern_canals: [LEFT_FAR, RIGHT_FAR],
  prism_vault: [],
  orbit_aurora: [],
  grand: [LEFT_NEAR, RIGHT_NEAR, LEFT_FAR, RIGHT_FAR],
};
export const rideIslets = (city: string): readonly RideIslet[] => SEA_ISLETS[city] ?? ISLETS;

/** Stone islands out on the open water, for what cannot float. */
export interface RidePier {
  x: number;
  z: number;
  half: number;
}
const SEA_PIERS: Readonly<Record<string, readonly RidePier[]>> = {
  tokyo: [{ x: -13.4, z: -135, half: 12 }, { x: 14, z: -128, half: 7 }, { x: 27, z: -141, half: 8 }, { x: -27, z: -147, half: 8 }],
};
export const ridePiers = (city: string): readonly RidePier[] => SEA_PIERS[city] ?? [];

/**
 * Past the city the route climbs over open water (there x -8 to 0, y 21 to 43, z -118 to -186), and every
 * flight has a sea of its own, with big things that pass two or three metres away.
 */
function openWater(city: string): RidePlace[] {
  const out: RidePlace[] = [];
  const balloon = (x: number, y: number, z: number, size: number) => {
    out.push({ model: 'ac_balloon', x, y, z, size, turn: x * 4, idle: 'float' });
    out.push({ model: 'tooth_citizen', x, y: y + size * 0.08, z, size: size * 0.2, turn: x > 0 ? -35 : 35, idle: 'float' });
  };
  const ship = (model: string, x: number, y: number, z: number, size: number, turn: number, lean = 0) => out.push({ model, x, y, z, size, turn, lean, idle: 'bob' });
  const stand = (model: string, x: number, y: number, z: number, size: number, turn: number) => out.push({ model, x, y, z, size, turn });
  /** Little boats on the free water between the big things. */
  const boats = (model: string, size: number, at: readonly (readonly [x: number, z: number])[]) => at.forEach(([x, z], i) => ship(model, x, -0.55, z, size * (0.85 + 0.3 * spread(i + 320)), 360 * spread(i + 340)));
  // On the climb one balloon hangs right over the ship, its rider waving, clear of the tooth that leads the way.
  balloon(-3, 31.5, -149.5, 14);
  switch (city) {
    case 'toronto':
      // A tall-ship race: the way leads between their sails.
      ship('sailboat', -10.2, -0.6, -138, 37, 82, -3);
      ship('sailboat', 11.5, -0.6, -131, 35, 100, 3);
      ship('sailboat', -30, -0.6, -134, 27, 70, -5);
      ship('sailboat', 33, -0.6, -141, 29, 95, 5);
      ship('sailboat', -27, -0.6, -156, 24, 60, 5);
      boats('tooth_boat', 7, [[0.5, -124], [-1.5, -139], [22.5, -132], [-20.5, -146], [24, -120.5], [-41, -127], [44, -126], [2.5, -131]]);
      balloon(24, 25, -152, 13);
      break;
    case 'new_orleans':
      // A riverboat parade: the first passes close on the left, its funnels at eye height.
      ship('neworleans_riverboat', -10.8, -1.8, -137, 46, 84);
      ship('neworleans_riverboat', 23, -1.4, -143, 34, 108);
      ship('neworleans_riverboat', -31, -1.2, -160, 30, 66);
      boats('tooth_boat', 7, [[4, -123], [9, -130], [3, -136], [8, -142], [37, -126], [-27, -127], [-33, -138], [42, -139]]);
      balloon(28, 25, -158, 13);
      break;
    case 'tokyo':
      // A lantern garden: the pagoda's eaves pass close on the left, blossom trees stand on stone islands.
      stand('tk_pagoda', -13.4, QUAY_Y, -135, 45, 45);
      stand('tk_cherry', 14, QUAY_Y, -128, 15, 40);
      stand('tk_cherry', 27, QUAY_Y, -141, 18, 200);
      stand('tk_cherry', -27, QUAY_Y, -147, 17, 120);
      boats('tooth_boat', 6, [[3, -122], [2.5, -130], [4, -137], [8, -143], [29, -124], [39, -129], [-32, -129], [-39, -137], [43, -142]]);
      break;
    case 'accra':
      // The red rocks stand in the sea like a canyon, and balloons rise between them.
      stand('ac_red_rocks', -22.5, -3, -133, 44, 20);
      stand('ac_red_rocks', 23.5, -3, -128, 42, 200);
      stand('ac_red_rocks', -44, -3, -154, 50, 140);
      stand('ac_red_rocks', 44, -3, -160, 46, 10);
      balloon(24, 25, -146, 13);
      balloon(-30, 19, -158, 15);
      balloon(13, 9, -138, 10);
      balloon(-12, 34, -166, 12);
      balloon(17, 33, -158, 12);
      boats('accra_canoe', 7.5, [[0.5, -122], [-1.5, -129], [2, -135], [-0.5, -142], [-47, -124], [47, -129]]);
      break;
    default:
      // The Grand Ending: two lines of boats make an avenue to the mountain, under a sky of balloons.
      for (let i = 0; i < 10; i++) ship('tooth_boat', (i % 2 ? 1 : -1) * 7.5, -0.55, -121.5 - Math.floor(i / 2) * 5.9, 5.4, 90);
      for (const [x, y, z, size] of [[-15, 18, -131, 12], [17, 24, -141, 13], [-24, 27, -152, 14], [27, 15, -160, 13], [-33, 13, -166, 15], [36, 32, -172, 16], [-13, 7, -145, 10], [15, 8, -134, 10]]) balloon(x, y, z, size);
  }
  return out;
}

/** Past Station Aurora: two rings of modules to fly through, and one beside the mountain, clear of the way to its summit. */
function stationGates(): RidePlace[] {
  const GATES = [[-0.3, 24.2, -116, 8.2, 6.6], [0.2, 22.9, -129, 6.6, 5.4], [-17, 33.5, -172, 8, 6.4]];
  return GATES.flatMap(([x, y, z, radius, size]) =>
    Array.from({ length: 8 }, (_, k) => {
      const a = (k / 8) * Math.PI * 2;
      return { model: 'au_module', x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius, z, size, lean: k * 45 + 90 };
    }),
  );
}

export const RIDE_PLACES: Readonly<Record<string, readonly RidePlace[]>> = {
  toronto: [...TORONTO, ...openWater('toronto')],
  new_orleans: [...NEW_ORLEANS, ...openWater('new_orleans')],
  tokyo: [...TOKYO, ...openWater('tokyo')],
  accra: [...ACCRA, ...openWater('accra')],
  // Pass the low shell village, then climb between the two thermal beacons.
  geyser_reef: streets(
    [
      { model: 'gr_crown', x: -22, z: -44, size: 29, clearX: 9, clearZ: 9 },
      { model: 'gr_crown', x: 24, z: -77, size: 39, clearX: 11, clearZ: 11 },
      { model: 'gr_skiff', x: -10, z: -12, y: -0.4, size: 8, turn: 50, idle: 'bob' },
      { model: 'gr_skiff', x: 8, z: -23, y: -0.4, size: 6, turn: -57, idle: 'bob' },
      { model: 'gr_skiff', x: -6, z: -62, y: -0.4, size: 7, turn: 103, idle: 'bob' },
    ],
    [{ model: 'gr_lodge', size: 11, wide: 0.94 }, { model: 'gr_vents', size: 14, wide: 0.6 }],
    [{ model: 'gr_vents', size: 23, wide: 0.61 }, { model: 'gr_lodge', size: 14, wide: 0.93 }],
    8100,
  ),
  // The arch frames the college on the far bank. Keep the masts clear of the low approach.
  lantern_canals: streets(
    [
      { model: 'lc_bridge', x: 1, z: -39, y: -0.5, size: 84, clearX: 43, clearZ: 16 },
      { model: 'lc_college', x: -24, z: -77, size: 29, turn: 46, clearX: 16, clearZ: 17 },
      { model: 'lc_skipjack', x: 13, z: -8, y: -0.55, size: 11, turn: -32, idle: 'bob' },
      { model: 'lc_skipjack', x: -10, z: -16, y: -0.45, size: 8, turn: 47, idle: 'bob' },
      { model: 'lc_skipjack', x: 7, z: -79, y: -0.6, size: 9, turn: -71, idle: 'bob' },
    ],
    [{ model: 'lc_row', size: 15, wide: 0.7 }],
    [{ model: 'lc_row', size: 19, wide: 0.72 }, { model: 'lc_row', size: 16, wide: 0.72 }],
    8800,
  ),
  // Each diamond surrounds a different point on CITY_RIDE. Tilt the last one to reveal the mountain.
  prism_vault: [
    { model: 'pv_gate', x: 1, y: -1, z: -37, size: 23 },
    { model: 'pv_gate', x: 3, y: 7, z: -83, size: 23 },
    { model: 'pv_gate', x: 0, y: 13, z: -124, size: 20, turn: 14 },
    ...[-14, -55, -98, -143].flatMap((z, i) => [-1, 1].map((side): RidePlace => ({
      model: 'pv_spire', x: side * (18 + i * 2), y: i * 4 - 9, z, size: 26 + i * 2,
      lean: side * (i % 2 ? -12 : 11), idle: 'float',
    }))),
    ...[-25, -69, -110].flatMap((z, i) => [-1, 1].map((side): RidePlace => ({
      model: side === (i % 2 ? 1 : -1) ? 'pv_lens' : 'pv_ferry', x: side * 21, y: i * 7 + 2, z,
      size: 16, turn: -side * 39, lean: side * 9, idle: 'float',
    }))),
  ],
  orbit_aurora: [...stationPlaces(), ...stationGates()],
  grand: [...GRAND, ...openWater('grand')],
};
