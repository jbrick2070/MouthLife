// A made-up future city for development and test builds only: an unusual size (48 x 40) and a host
// with no skyline drawing and no finale, to prove such a city mounts and draws cleanly (Q1).

import type { WorldCartridge } from '../engine/types';
import { pulpRescueCartridge } from '../worlds/pulpRescueCartridge';
import type { PropRoute } from './stage/propRoutes';

/** Route for the synthetic test city; registered only in development and test builds (if TEST_HOOKS). */
export const FUTURE_CITY_ROUTE: PropRoute = {
  points: [
    { x: 8, z: 20 },
    { x: 40, z: 20 },
  ],
  zips: [],
};

/** A 48 x 40 stage hosted by a city with no skyline drawing and no finale. Never shipped. */
export const FUTURE_CITY: WorldCartridge = {
  ...pulpRescueCartridge,
  id: 'future_city',
  title: 'Future City',
  subtitle: 'A test stage',
  hostId: 'future_host',
  worldWidth: 48,
  worldDepth: 40,
  probeSpawn: { x: 8, z: 20 },
  districts: [
    { id: 'future_west', name: 'West', subtitle: '', bounds: { minX: 3.5, maxX: 24, minZ: 4.5, maxZ: 35.5 } },
    { id: 'future_east', name: 'East', subtitle: '', bounds: { minX: 24, maxX: 44.5, minZ: 4.5, maxZ: 35.5 } },
  ],
  playableMaskBoxes: [
    { minX: 4, maxX: 24, minZ: 5, maxZ: 35 },
    { minX: 24, maxX: 44, minZ: 5, maxZ: 35 },
  ],
  wallBoxes: [],
  interdentalAlleys: [],
  marginBands: [{ a: { x: 6, z: 33.5 }, b: { x: 42, z: 33.5 }, radius: 1.4, initialDensity: 0.85 }],
  heightCuspHills: [
    { cx: 14, cz: 20, radius: 8, height: 1.8 },
    { cx: 34, cz: 20, radius: 8, height: 1.8 },
  ],
  commensalSiteSpawns: [{ id: 'future_site', pos: { x: 34, z: 20 }, districtIdx: 1 }],
  sucroseSpawns: [],
  biofilmBridges: [],
  salivaSprings: [],
  beaconDropSlots: [],
};
