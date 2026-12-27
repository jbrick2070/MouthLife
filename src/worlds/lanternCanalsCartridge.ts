import type { WorldCartridge } from '../engine/types';
import { flossCrossings } from './flossCrossings';

/**
 * Two long banks and a pair of offset locks. A full circuit crosses the
 * terraces at x=10, 25, 54 and 39 in turn. The step at x=32 closes the
 * middle lane, leaving the two outside gumlines open for long sweeps.
 */
export const lanternCanalsCartridge: WorldCartridge = {
  id: 'world_7',
  title: 'Lantern Canals',
  subtitle: 'Baltimore, Maryland • A night market on three terraces',
  hostId: 'lantern_canals',
  historyNoteIds: ['1840_baltimore_college'],
  worldWidth: 64,
  worldDepth: 32,
  bChannelMode: 'gumIrritation',
  parTimeSec: 320,
  basePellicleDensity: 0.49,
  baselinePh: 7,
  // See the first lock between the teeth. Face away from the tender bank,
  // just outside the zip prompt so the player can see both wings at launch.
  probeSpawn: { x: 9, z: 7.4 },
  probeSpawnFacingRad: Math.PI / 2,
  challengeBlurb:
    'Keep moving as you brush the pink banks. Zip down through one canal lock and back up through the other.',
  districts: [
    {
      id: 'canal_west',
      name: 'College Wharf',
      subtitle: 'First lock',
      bounds: { minX: 2.5, maxX: 17.5, minZ: 4.5, maxZ: 27.5 },
    },
    {
      id: 'canal_centre',
      name: 'Harbor Market',
      subtitle: 'Cross the terraces',
      bounds: { minX: 17.5, maxX: 46.5, minZ: 4.5, maxZ: 27.5 },
    },
    {
      id: 'canal_east',
      name: 'Moon Bridge',
      subtitle: 'Sweep the far bank',
      bounds: { minX: 46.5, maxX: 61.5, minZ: 4.5, maxZ: 27.5 },
    },
  ],
  playableMaskBoxes: [
    { minX: 3, maxX: 17.5, minZ: 5, maxZ: 27 },
    { minX: 17.5, maxX: 46.5, minZ: 5, maxZ: 27 },
    { minX: 46.5, maxX: 61, minZ: 5, maxZ: 27 },
  ],
  wallBoxes: [
    // West lock. Enter near the wharf, leave near the middle of the market.
    { minX: 2.5, maxX: 6.7, minZ: 10.59, maxZ: 13.41 },
    { minX: 13.3, maxX: 32, minZ: 10.59, maxZ: 13.41 },
    { minX: 2.5, maxX: 21.7, minZ: 19.59, maxZ: 22.41 },
    { minX: 28.3, maxX: 32, minZ: 19.59, maxZ: 22.41 },
    // East lock, one unit further north. Drop in at the bridge for the return trip.
    { minX: 32, maxX: 35.7, minZ: 9.59, maxZ: 12.41 },
    { minX: 42.3, maxX: 61.5, minZ: 9.59, maxZ: 12.41 },
    { minX: 32, maxX: 50.7, minZ: 18.59, maxZ: 21.41 },
    { minX: 57.3, maxX: 61.5, minZ: 18.59, maxZ: 21.41 },
    { minX: 30.59, maxX: 33.41, minZ: 11, maxZ: 21 },
  ],
  ...flossCrossings([
    ['pier', 'north-south', 10, 12],
    ['market_west', 'north-south', 25, 21],
    ['moon_bridge', 'north-south', 54, 20],
    ['market_east', 'north-south', 39, 11],
  ]),
  marginBands: [
    { a: { x: 6, z: 16.5 }, b: { x: 27, z: 16.5 }, radius: 1, initialDensity: 0.8 },
    { a: { x: 37, z: 15.5 }, b: { x: 58, z: 15.5 }, radius: 1, initialDensity: 0.8 },
  ],
  sulcusBands: [
    { a: { x: 4, z: 5.8 }, b: { x: 29, z: 5.8 }, radius: 1.1, initialDensity: 0.8 },
    { a: { x: 35, z: 5.8 }, b: { x: 60, z: 5.8 }, radius: 1.1, initialDensity: 0.8 },
    { a: { x: 4, z: 26.2 }, b: { x: 29, z: 26.2 }, radius: 1.1, initialDensity: 0.8 },
    { a: { x: 35, z: 26.2 }, b: { x: 60, z: 26.2 }, radius: 1.1, initialDensity: 0.8 },
  ],
  heightCuspHills: [
    { cx: 15, cz: 8, radius: 5, height: 1 },
    { cx: 16, cz: 16.5, radius: 5.5, height: 1.4 },
    { cx: 10, cz: 24, radius: 5, height: 1.1 },
    { cx: 24, cz: 8, radius: 5, height: 1.2 },
    { cx: 32, cz: 24, radius: 6, height: 1.3 },
    { cx: 40, cz: 24, radius: 5, height: 1.2 },
    { cx: 54, cz: 8, radius: 5, height: 1.1 },
    { cx: 48, cz: 15.5, radius: 5.5, height: 1.4 },
    { cx: 49, cz: 24, radius: 5, height: 1 },
  ],
  commensalSiteSpawns: [
    { id: 'canal_d0_1', pos: { x: 15, z: 7.5 }, districtIdx: 0 },
    { id: 'canal_d0_2', pos: { x: 6, z: 16.5 }, districtIdx: 0 },
    { id: 'canal_d0_3', pos: { x: 10, z: 24.5 }, districtIdx: 0 },
    { id: 'canal_d1_1', pos: { x: 23, z: 8 }, districtIdx: 1 },
    { id: 'canal_d1_2', pos: { x: 21, z: 16.5 }, districtIdx: 1 },
    { id: 'canal_d1_3', pos: { x: 32, z: 24.5 }, districtIdx: 1 },
    { id: 'canal_d1_4', pos: { x: 43, z: 15.5 }, districtIdx: 1 },
    { id: 'canal_d2_1', pos: { x: 49, z: 24 }, districtIdx: 2 },
    { id: 'canal_d2_2', pos: { x: 58, z: 15.5 }, districtIdx: 2 },
    { id: 'canal_d2_3', pos: { x: 54, z: 7.5 }, districtIdx: 2 },
  ],
  sucroseSpawns: [
    { id: 'canal_sweet_w', pos: { x: 15, z: 16.5 }, districtIdx: 0 },
    { id: 'canal_sweet_n', pos: { x: 32, z: 7.5 }, districtIdx: 1 },
    { id: 'canal_sweet_s', pos: { x: 40, z: 24.5 }, districtIdx: 1 },
    { id: 'canal_sweet_e', pos: { x: 49, z: 15.5 }, districtIdx: 2 },
  ],
  salivaSprings: [
    { x: 18, z: 24.5 },
    { x: 27.5, z: 16.5 },
    { x: 36.5, z: 15.5 },
    { x: 46, z: 7.5 },
  ],
  beaconDropSlots: [
    { x: 5.5, z: 24.5 },
    { x: 19, z: 8.5 },
    { x: 45, z: 23.5 },
    { x: 58.5, z: 7.5 },
  ],
  palette: {
    enamelBaseHex: 0xfff6e5,
    pellicleSlimeHex: 0xf7c456,
    matureBiofilmHex: 0xae682b,
    gingivaHex: 0xce526a,
    skyTopHex: 0x211334,
    skyHorizonHex: 0x89344d,
  },
};
