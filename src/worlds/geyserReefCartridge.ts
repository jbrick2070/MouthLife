import { HIBISCUS_EROSION_PH } from '../config/gameConfig';
import type { WorldCartridge } from '../engine/types';
import { flossCrossings } from './flossCrossings';

/**
 * Two bypass loops. From the south of the central pool, take either low
 * gap, round the tip of the reef at a spring and return through the high
 * gap. The central rock splits the approach to the two upper crossings.
 */
export const geyserReefCartridge: WorldCartridge = {
  id: 'world_6',
  title: 'Geyser Reef',
  subtitle: 'Hot springs and twin coral reefs',
  hostId: 'geyser_reef',
  historyNoteIds: ['2019_urchin_teeth'],
  worldWidth: 64,
  worldDepth: 32,
  bChannelMode: 'localPh',
  parTimeSec: 330,
  basePellicleDensity: 0.48,
  baselinePh: 6.65,
  probeSpawn: { x: 32, z: 23.5 },
  probeSpawnFacingRad: -Math.PI / 2,
  erosionPulseIntervalSec: 12,
  challengeBlurb:
    'Zip out to either reef. Touch a spring at the bend to coat your brush with fluoride, then sweep the acid pools.',
  districts: [
    {
      id: 'reef_west',
      name: 'Coral Hook',
      subtitle: 'Round the spring',
      bounds: { minX: 2.5, maxX: 21.3, minZ: 4.5, maxZ: 27.5 },
    },
    {
      id: 'reef_centre',
      name: 'Steam Garden',
      subtitle: 'Choose a reef',
      bounds: { minX: 21.3, maxX: 42.7, minZ: 4.5, maxZ: 27.5 },
    },
    {
      id: 'reef_east',
      name: 'Bubble Point',
      subtitle: 'Sweep both pools',
      bounds: { minX: 42.7, maxX: 61.5, minZ: 4.5, maxZ: 27.5 },
    },
  ],
  playableMaskBoxes: [
    { minX: 3, maxX: 21.3, minZ: 5, maxZ: 27 },
    { minX: 21.3, maxX: 42.7, minZ: 5, maxZ: 27 },
    { minX: 42.7, maxX: 61, minZ: 5, maxZ: 27 },
  ],
  wallBoxes: [
    // West and east dividers, with gaps at z=10 and z=22 on each.
    { minX: 19.89, maxX: 22.71, minZ: 4.5, maxZ: 6.7 },
    { minX: 19.89, maxX: 22.71, minZ: 13.3, maxZ: 18.7 },
    { minX: 19.89, maxX: 22.71, minZ: 25.3, maxZ: 27.5 },
    { minX: 41.29, maxX: 44.11, minZ: 4.5, maxZ: 6.7 },
    { minX: 41.29, maxX: 44.11, minZ: 13.3, maxZ: 18.7 },
    { minX: 41.29, maxX: 44.11, minZ: 25.3, maxZ: 27.5 },
    // Reef tips face outwards. The island in between stands free.
    { minX: 11, maxX: 19.89, minZ: 14.59, maxZ: 17.41 },
    { minX: 44.11, maxX: 53, minZ: 14.59, maxZ: 17.41 },
    { minX: 28, maxX: 36, minZ: 14.59, maxZ: 17.41 },
  ],
  ...flossCrossings([
    ['reef_sw', 'east-west', 21.3, 22],
    ['reef_nw', 'east-west', 21.3, 10],
    ['reef_se', 'east-west', 42.7, 22],
    ['reef_ne', 'east-west', 42.7, 10],
  ]),
  marginBands: [
    { a: { x: 4.5, z: 12 }, b: { x: 4.5, z: 20 }, radius: 1.1, initialDensity: 0.8 },
    { a: { x: 25, z: 25.5 }, b: { x: 39, z: 25.5 }, radius: 1, initialDensity: 0.82 },
    { a: { x: 59.5, z: 12 }, b: { x: 59.5, z: 20 }, radius: 1.1, initialDensity: 0.8 },
  ],
  erosionZones: [
    { id: 'geyser_nw', cx: 13, cz: 10, radius: 3.5, targetPh: HIBISCUS_EROSION_PH },
    { id: 'geyser_sw', cx: 11, cz: 22, radius: 3.8, targetPh: HIBISCUS_EROSION_PH },
    { id: 'geyser_centre', cx: 32, cz: 9.5, radius: 4, targetPh: HIBISCUS_EROSION_PH },
    { id: 'geyser_ne', cx: 53, cz: 10, radius: 3.8, targetPh: HIBISCUS_EROSION_PH },
    { id: 'geyser_se', cx: 51, cz: 22, radius: 3.5, targetPh: HIBISCUS_EROSION_PH },
  ],
  heightCuspHills: [
    { cx: 13, cz: 10, radius: 6, height: 1.8 },
    { cx: 11, cz: 22, radius: 6, height: 1.4 },
    { cx: 25.5, cz: 16, radius: 5, height: 1.1 },
    { cx: 32, cz: 9.5, radius: 6, height: 2.1 },
    { cx: 38.5, cz: 16, radius: 5, height: 1.1 },
    { cx: 53, cz: 10, radius: 6, height: 1.4 },
    { cx: 51, cz: 22, radius: 6, height: 1.8 },
  ],
  commensalSiteSpawns: [
    { id: 'reef_d0_1', pos: { x: 11, z: 22 }, districtIdx: 0 },
    { id: 'reef_d0_2', pos: { x: 6, z: 9 }, districtIdx: 0 },
    { id: 'reef_d0_3', pos: { x: 13, z: 10 }, districtIdx: 0 },
    { id: 'reef_d1_1', pos: { x: 26, z: 22 }, districtIdx: 1 },
    { id: 'reef_d1_2', pos: { x: 32, z: 9.5 }, districtIdx: 1 },
    { id: 'reef_d1_3', pos: { x: 38, z: 22 }, districtIdx: 1 },
    { id: 'reef_d2_1', pos: { x: 51, z: 22 }, districtIdx: 2 },
    { id: 'reef_d2_2', pos: { x: 58, z: 23.5 }, districtIdx: 2 },
    { id: 'reef_d2_3', pos: { x: 53, z: 10 }, districtIdx: 2 },
  ],
  sucroseSpawns: [
    { id: 'reef_pearl_w', pos: { x: 16, z: 24 }, districtIdx: 0 },
    { id: 'reef_pearl_c', pos: { x: 32, z: 19.5 }, districtIdx: 1 },
    { id: 'reef_pearl_e', pos: { x: 48, z: 8 }, districtIdx: 2 },
  ],
  salivaSprings: [
    { x: 7, z: 16 },
    { x: 25.5, z: 15 },
    { x: 38.5, z: 15 },
    { x: 57, z: 16 },
  ],
  beaconDropSlots: [
    { x: 6, z: 23.5 },
    { x: 26, z: 8 },
    { x: 38, z: 8 },
    { x: 58.5, z: 8 },
  ],
  palette: {
    enamelBaseHex: 0xf1fffa,
    pellicleSlimeHex: 0xffac86,
    matureBiofilmHex: 0xb74739,
    gingivaHex: 0xdd5a70,
    skyTopHex: 0x032333,
    skyHorizonHex: 0x09676c,
  },
};
