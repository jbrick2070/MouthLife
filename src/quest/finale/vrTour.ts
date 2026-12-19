// Pure VR opening landmark tour (no DOM, no three.js, no WebXR).
// Brings the 2D edition's 12.5 s opening landmark flight (src/config/finaleTour.ts,
// src/config/finaleTourCities.ts, docs/scene-standard.md) into first-person Quest VR endings while
// staying strictly inside RIDE_COMFORT (speed <= 12.5 m/s, accel <= 3.6 m/s², yaw rate <= 15 deg/s,
// zero roll/pitch, never flying backwards, starts/ends at rest).
//
// Each city's 4 landmarks stand up close on alternating sides of a gentle zig-zag and up-and-down
// swoop ahead of the main canal (z in [+1, +104]), surrounded by the city's 3D scenery models on
// both flanks so there is city on every side. At t = 0 the flight glides smoothly into the canal
// right on beat 1 of the city's 30 s finale song; FINALE_TIMES is untouched.

import { FINALE_HOST_IDS } from '../../config/cityFinale';
import { tourLead } from '../../config/finaleTour';
import { FINALE_TOURS, type TourCity } from '../../config/finaleTourCities';
import type { RidePlace } from './rideLayout';
import { QUAY_Y } from './rideLayout';
import { CITY_RIDE, type RideKey } from './ridePath';

/** Number of featured landmarks per campaign city tour (matches FINALE_TOURS[i].stops.length). */
export const VR_TOUR_STOPS = 4;

/** Seconds before t = 0 when the VR city opening landmark tour begins (12.5 s, shared with 2D). */
export const VR_TOUR_LEAD = tourLead(VR_TOUR_STOPS);

/** Clock time (negative) when a campaign city's VR ending begins. */
export const VR_TOUR_START = -VR_TOUR_LEAD;

/** North-south extent of the VR tour lagoon ahead of the main canal (CITY_START_Z = -8). */
export const VR_TOUR_START_Z = 106;
export const VR_TOUR_SHORE_X = 17.5;

/** Water-borne models sit directly in the lagoon and bob gently rather than standing on a stone pier. */
const WATER_MODELS = new Set(['neworleans_riverboat', 'sailboat', 'accra_canoe', 'tooth_boat']);

/**
 * Full campaign city flight route from t = -12.5 s (at rest) through the 4 close-up landmarks
 * (zig-zag side-to-side + two full up-and-down vertical swoops) and seamlessly into CITY_RIDE's
 * canal, fireworks, emblem wreath, Starlight Sparkle, crystal mountain, and rings of teeth (36 s).
 */
export const CITY_RIDE_WITH_TOUR: readonly RideKey[] = [
  { t: VR_TOUR_START, x: -2.2, y: 3.3, z: 102.0, yaw: -12 },
  { t: -9.8, x: -2.4, y: 3.2, z: 93.0, yaw: -14 },
  { t: -6.4, x: 2.3, y: 7.4, z: 65.5, yaw: 13 },
  { t: -3.0, x: -2.3, y: 3.4, z: 36.0, yaw: -12 },
  { t: 0.2, x: 1.8, y: 7.7, z: 8.0, yaw: 13 },
  { t: 2.8, x: 0.5, y: 6.4, z: -13.0, yaw: -1 },
  ...CITY_RIDE.slice(2),
];

export interface VrTourSlot {
  readonly x: number;
  readonly z: number;
  /** Degrees about +y so the landmark's front faces the approaching pilot. */
  readonly turn: number;
  /** Route time (negative) for Reduce Motion / Lookouts close-up still view of this landmark. */
  readonly stillAt: number;
  /** Clock time when this landmark's still view begins in Lookouts mode. */
  readonly stillFrom: number;
  /** Pier half-width (metres) for land-based landmarks on water cities. */
  readonly pierHalf: number;
}

/**
 * The four close-up landmark positions along the VR opening tour (alternating right / left / right / left).
 * Placed so every city's 4 full 3D models sit up close inside the forward stereo view while clearing
 * the cockpit path cleanly across all 5 campaign kits.
 */
export const VR_TOUR_SLOTS: readonly VrTourSlot[] = [
  { x: 9.8, z: 79.0, turn: -32, stillFrom: VR_TOUR_START, stillAt: -10.8, pierHalf: 5.2 },
  { x: -9.6, z: 51.0, turn: 32, stillFrom: -9.4, stillAt: -7.1, pierHalf: 5.4 },
  { x: 10.4, z: 22.0, turn: -32, stillFrom: -6.3, stillAt: -3.7, pierHalf: 5.8 },
  { x: -9.8, z: -2.5, turn: 28, stillFrom: -3.2, stillAt: -0.4, pierHalf: 5.0 },
];

/** Still viewpoints for Reduce Motion / Lookouts covering all 4 opening tour landmarks before t = 0. */
export const VR_TOUR_STILLS: readonly { from: number; at: number }[] = VR_TOUR_SLOTS.map((s) => ({
  from: s.stillFrom,
  at: s.stillAt,
}));

/** Scale multiplier lifting 2D diorama landmark sizes to heroic life-size stereo VR close-up scale. */
const VR_STOP_SCALE = 1.65;
const VR_STOP_MAX_SIZE = 20;
const VR_SCENERY_SCALE = 1.6;
const VR_SCENERY_MAX_SIZE = 18;

/** Returns the campaign city index (0..4) for a ride city name, or -1 for 'grand' / unknown. */
export function tourCityIndex(city: string): number {
  return FINALE_HOST_IDS.indexOf(city as (typeof FINALE_HOST_IDS)[number]);
}

/** True when a ride world includes the opening landmark tour (all 5 campaign cities, not Grand Ending). */
export function hasVrTour(city: string): boolean {
  return tourCityIndex(city) >= 0;
}

/**
 * Builds the VR opening tour's 4 featured landmarks plus surrounding 3D city scenery for `city`,
 * mapped directly from `FINALE_TOURS[index]` (zero extra asset files or draw calls).
 */
export function vrTourPlaces(city: string): RidePlace[] {
  const idx = tourCityIndex(city);
  if (idx < 0) return [];
  const tour: TourCity = FINALE_TOURS[idx];
  const isSpace = city === 'orbit_aurora';
  const out: RidePlace[] = [];

  // 1. The four featured landmarks from FINALE_TOURS, in the same order as docs/scene-standard.md.
  for (let i = 0; i < Math.min(tour.stops.length, VR_TOUR_SLOTS.length); i++) {
    const stop = tour.stops[i];
    const slot = VR_TOUR_SLOTS[i];
    const size = Math.min(VR_STOP_MAX_SIZE, stop.size * VR_STOP_SCALE);
    const isWater = !isSpace && WATER_MODELS.has(stop.model);
    const y = isSpace ? (stop.y ?? 2) * 1.15 : isWater ? -0.4 : QUAY_Y;
    out.push({
      model: stop.model,
      x: slot.x,
      z: slot.z,
      y,
      size,
      turn: slot.turn,
      idle: isSpace ? 'float' : isWater ? 'bob' : undefined,
    });
  }

  // 2. Surrounding city scenery from FINALE_TOURS[idx].scenery distributed along both tour flanks,
  //    guaranteed outside the flight lagoon (|x| >= 20 m, or water vessels tucked safely near the bank).
  const count = tour.scenery.length;
  for (let i = 0; i < count; i++) {
    const [model, sx, sz, rawSize, turn, _near, footY] = tour.scenery[i];
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2) % 2; // 0 = waterfront front row, 1 = tall back row
    const along = count > 1 ? i / (count - 1) : 0.5;
    // Spread smoothly from z = +98 down to z = +4 (clear of CITY_START_Z = -8).
    const zJitter = ((sx * 1.37 + sz * 0.73) % 4) - 2;
    const z = Math.max(4, Math.min(100, 98 - along * 92 + zJitter));
    const size = Math.min(VR_SCENERY_MAX_SIZE, rawSize * VR_SCENERY_SCALE * (row === 1 ? 1.2 : 1.0));
    const isWater = !isSpace && WATER_MODELS.has(model);
    // Keep every building clear of the lagoon edge (VR_TOUR_SHORE_X = 17.5 m) and landmarks (|x| <= 10.4 m).
    const bankOffset = isWater ? 14.8 : VR_TOUR_SHORE_X + 3.8 + size * 0.32 + row * 12.5;
    const x = side * bankOffset;
    const y = isSpace ? footY * 1.6 - 1.5 + (row === 1 ? 4.0 : 0) : isWater ? -0.35 : QUAY_Y;
    out.push({
      model,
      x,
      z,
      y,
      size,
      turn: isSpace ? turn : side < 0 ? 90 + ((turn % 30) - 15) : -90 + ((turn % 30) - 15),
      idle: isSpace ? 'float' : isWater ? 'bob' : undefined,
    });
  }

  return out;
}

/** Stone island piers under land-based tour landmarks (skipped for water vessels and Station Aurora). */
export function vrTourPiers(city: string): { x: number; z: number; half: number }[] {
  const idx = tourCityIndex(city);
  if (idx < 0 || city === 'orbit_aurora') return [];
  const tour = FINALE_TOURS[idx];
  const piers: { x: number; z: number; half: number }[] = [];
  for (let i = 0; i < Math.min(tour.stops.length, VR_TOUR_SLOTS.length); i++) {
    if (WATER_MODELS.has(tour.stops[i].model)) continue;
    const slot = VR_TOUR_SLOTS[i];
    piers.push({ x: slot.x, z: slot.z, half: slot.pierHalf });
  }
  return piers;
}
