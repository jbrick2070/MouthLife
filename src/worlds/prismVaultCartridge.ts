import type { WorldCartridge } from '../engine/types';
import { flossCrossings } from './flossCrossings';

/**
 * A chain of four chambers in orbit. All three gates are compulsory.
 * The upper chamber leads east to the drop, then the lower chamber's
 * dome lies behind the player. Each room has its own spring and dome.
 */
export const prismVaultCartridge: WorldCartridge = {
  id: 'world_8',
  title: 'Prism Vault',
  subtitle: 'Four crystal rooms in orbit',
  hostId: 'prism_vault',
  historyNoteIds: ['2019_enamel_prisms'],
  worldWidth: 64,
  worldDepth: 32,
  bChannelMode: 'epsArmor',
  parTimeSec: 345,
  basePellicleDensity: 0.5,
  baselinePh: 6.9,
  // Face the dome just inside smart aim (5.2). The closest armored row is at
  // z = 22.625, beyond even the 2.5375 reach of an overdriven Hydro-Sonic brush.
  probeSpawn: { x: 10, z: 25.18 },
  probeSpawnFacingRad: -Math.PI / 2,
  challengeBlurb:
    'Find a slime dome in each room. Cut it open with Floss or use Surge. Check behind you after the drop!',
  districts: [
    {
      id: 'vault_port',
      name: 'Star Dock',
      subtitle: 'Crack the first dome',
      bounds: { minX: 2.5, maxX: 19, minZ: 4.5, maxZ: 27.5 },
    },
    {
      id: 'vault_split',
      name: 'Split Prism',
      subtitle: 'One dome on each floor',
      bounds: { minX: 19, maxX: 45, minZ: 4.5, maxZ: 27.5 },
    },
    {
      id: 'vault_lens',
      name: 'Crystal Lens',
      subtitle: 'Break the big dome',
      bounds: { minX: 45, maxX: 61.5, minZ: 4.5, maxZ: 27.5 },
    },
  ],
  playableMaskBoxes: [
    { minX: 3, maxX: 19, minZ: 5, maxZ: 27 },
    { minX: 19, maxX: 45, minZ: 5, maxZ: 27 },
    { minX: 45, maxX: 61, minZ: 5, maxZ: 27 },
  ],
  wallBoxes: [
    { minX: 17.59, maxX: 20.41, minZ: 4.5, maxZ: 6.7 },
    { minX: 17.59, maxX: 20.41, minZ: 13.3, maxZ: 27.5 },
    { minX: 20.41, maxX: 34.7, minZ: 14.59, maxZ: 17.41 },
    { minX: 41.3, maxX: 43.59, minZ: 14.59, maxZ: 17.41 },
    { minX: 43.59, maxX: 46.41, minZ: 4.5, maxZ: 18.7 },
    { minX: 43.59, maxX: 46.41, minZ: 25.3, maxZ: 27.5 },
  ],
  ...flossCrossings([
    ['vault_entry', 'east-west', 19, 10],
    ['prism_drop', 'north-south', 38, 16],
    ['vault_exit', 'east-west', 45, 22],
  ]),
  marginBands: [
    { a: { x: 5, z: 6.5 }, b: { x: 15, z: 6.5 }, radius: 1, initialDensity: 0.82 },
    { a: { x: 23, z: 12.5 }, b: { x: 33, z: 7 }, radius: 1, initialDensity: 0.8 },
    { a: { x: 23, z: 19.5 }, b: { x: 33, z: 25 }, radius: 1, initialDensity: 0.8 },
    { a: { x: 49, z: 25.5 }, b: { x: 59, z: 25.5 }, radius: 1, initialDensity: 0.84 },
  ],
  epsDomes: [
    { id: 'dome_dock', cx: 10, cz: 20, radius: 2.8, initialDensity: 0.84 },
    { id: 'dome_upper_prism', cx: 28, cz: 10, radius: 3, initialDensity: 0.86 },
    { id: 'dome_lower_prism', cx: 30, cz: 22, radius: 3.2, initialDensity: 0.88 },
    { id: 'dome_lens', cx: 54, cz: 13, radius: 3.6, initialDensity: 0.9 },
  ],
  heightCuspHills: [
    { cx: 11, cz: 8, radius: 6, height: 1.1 },
    { cx: 10, cz: 20, radius: 7, height: 1.5 },
    { cx: 28, cz: 10, radius: 5.5, height: 1.6 },
    { cx: 30, cz: 22, radius: 5.5, height: 1.8 },
    { cx: 39, cz: 9, radius: 5, height: 1.1 },
    { cx: 39, cz: 23, radius: 5, height: 1.1 },
    { cx: 54, cz: 13, radius: 7, height: 2.1 },
    { cx: 54, cz: 23, radius: 5.5, height: 1.4 },
  ],
  commensalSiteSpawns: [
    { id: 'vault_d0_1', pos: { x: 10, z: 20 }, districtIdx: 0 },
    { id: 'vault_d0_2', pos: { x: 14, z: 13 }, districtIdx: 0 },
    { id: 'vault_d0_3', pos: { x: 6, z: 8 }, districtIdx: 0 },
    { id: 'vault_d1_1', pos: { x: 28, z: 10 }, districtIdx: 1 },
    { id: 'vault_d1_2', pos: { x: 40, z: 8 }, districtIdx: 1 },
    { id: 'vault_d1_3', pos: { x: 30, z: 22 }, districtIdx: 1 },
    { id: 'vault_d1_4', pos: { x: 23, z: 24 }, districtIdx: 1 },
    { id: 'vault_d2_1', pos: { x: 54, z: 13 }, districtIdx: 2 },
    { id: 'vault_d2_2', pos: { x: 49, z: 8 }, districtIdx: 2 },
    { id: 'vault_d2_3', pos: { x: 57, z: 23.5 }, districtIdx: 2 },
  ],
  sucroseSpawns: [
    { id: 'vault_shard_w', pos: { x: 11, z: 8 }, districtIdx: 0 },
    { id: 'vault_shard_n', pos: { x: 34, z: 8 }, districtIdx: 1 },
    { id: 'vault_shard_s', pos: { x: 36, z: 24 }, districtIdx: 1 },
    { id: 'vault_shard_e', pos: { x: 58, z: 18.5 }, districtIdx: 2 },
  ],
  salivaSprings: [
    { x: 15, z: 23.5 },
    { x: 23, z: 7 },
    { x: 24, z: 19.5 },
    { x: 50, z: 18 },
  ],
  beaconDropSlots: [
    { x: 6, z: 24 },
    { x: 33, z: 12 },
    { x: 40, z: 24 },
    { x: 53, z: 22 },
  ],
  palette: {
    enamelBaseHex: 0xf4f6ff,
    pellicleSlimeHex: 0xb2a1ff,
    matureBiofilmHex: 0x6740ab,
    gingivaHex: 0xdf547a,
    skyTopHex: 0x0b0c32,
    skyHorizonHex: 0x41308c,
  },
};
