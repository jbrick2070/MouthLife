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

/** Past the city the route climbs over open water: lantern-bright balloons with tooth people aboard, and little boats below. */
function openWater(): RidePlace[] {
  const out: RidePlace[] = [];
  const BALLOONS: readonly (readonly [x: number, y: number, z: number, size: number])[] = [
    [-15, 18, -131, 12], [17, 24, -141, 13], [-24, 27, -149, 14], [27, 15, -157, 13], [-33, 13, -163, 15], [36, 32, -172, 16], [-13, 7, -145, 10],
  ];
  for (const [x, y, z, size] of BALLOONS) {
    out.push({ model: 'ac_balloon', x, y, z, size, turn: x * 4, idle: 'float' });
    out.push({ model: 'tooth_citizen', x, y: y + size * 0.08, z, size: size * 0.2, turn: x > 0 ? -35 : 35, idle: 'float' });
  }
  for (let i = 0; i < 12; i++) {
    out.push({ model: 'tooth_boat', x: (i % 2 ? 1 : -1) * (5 + 26 * spread(i + 300)), y: -0.6, z: -126 - i * 4.6, size: 7 + 2 * spread(i + 320), turn: 360 * spread(i + 340), idle: 'bob' });
  }
  return out;
}

export const RIDE_PLACES: Readonly<Record<string, readonly RidePlace[]>> = {
  toronto: [...TORONTO, ...openWater()],
  new_orleans: [...NEW_ORLEANS, ...openWater()],
  tokyo: [...TOKYO, ...openWater()],
  accra: [...ACCRA, ...openWater()],
  orbit_aurora: stationPlaces(),
  grand: [...GRAND, ...openWater()],
};
