// The emblem moment of the ending's flight: as the ship flies through the wreath, more of the city's own
// emblems (maple leaves, trumpets, cherry blossoms, gold stars) let go, race ahead, whirl round the ship
// and fall behind. Pure numbers (no three.js, no DOM); RideWorld draws them with the wreath, in one draw.

import { finaleHash, smooth01 } from '../../config/cityFinale';

/** In ride seconds: the first ones let go this long before the ship is at the wreath, and all are gone this long after. */
export const STORM = { lead: 0.6, lasts: 5.6 } as const;
/** How many let go, and how big they fly. The trumpet is the one heavy emblem, and a thin one: fewer fly, but larger. */
export const looseOf = (sign: string): Loose => (sign === 'no_trumpet' ? { count: 26, scale: 1.3 } : { count: 36, scale: 1 });
export interface Loose {
  readonly count: number;
  readonly scale: number;
}
/** No loose emblem's middle comes nearer to the ship's own line than this (metres). */
const NEAREST_M = 3.5;

export interface LooseEmblem {
  x: number;
  y: number;
  z: number;
  /** How it is turned, radians about x, y and z: it rocks both ways but keeps its painted face toward the player. */
  tumble: number;
  spin: number;
  roll: number;
  size: number;
}

/** The route's height past the wreath: the whirl's middle, so the ship stays inside it. */
const routeY = (z: number): number => 24.2 - 0.0028 * Math.min(0, z + 112) ** 2;

/**
 * Loose emblem `i`, `since` ride seconds after the ship reached the wreath (its middle at `wreath`),
 * written into `out`. Its size is 0 before it lets go and once it has faded.
 */
export function looseEmblem(i: number, loose: Loose, since: number, clock: number, wreath: { readonly x: number; readonly z: number }, out: LooseEmblem): LooseEmblem {
  const h = (k: number) => finaleHash(i + 900, k);
  const age = Math.max(0, since + STORM.lead - 0.35 * h(1));
  const around = (i / loose.count) * Math.PI * 2 + clock * 0.18 + 1.7 * (1 - Math.exp(-0.8 * age)) * (0.7 + 0.6 * h(5));
  const radius = NEAREST_M + 4 * Math.exp(-0.9 * age) + 2.4 * h(3) * Math.min(1, age);
  out.z = wreath.z - 26 * (1 - Math.exp(-0.55 * age)) * (0.55 + 0.75 * h(2));
  out.x = wreath.x + Math.cos(around) * radius;
  out.y = routeY(out.z) + Math.sin(around) * radius;
  out.tumble = Math.sin(age * 1.9 + h(6) * 6.3) * 0.85;
  out.spin = Math.sin(age * 1.5 + h(7) * 6.3) * 0.95;
  out.roll = around + (h(8) - 0.5) * 2.6 * age;
  out.size = (0.65 + 0.75 * h(4)) * loose.scale * smooth01(age / 0.35) * (1 - smooth01((age - 4.4) / 1.1));
  return out;
}
