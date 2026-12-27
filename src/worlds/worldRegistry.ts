import type { WorldCartridge } from '../engine/types';
import { crescentSulcusCartridge } from './crescentSulcusCartridge';
import { fluorapatiteCoastCartridge } from './fluorapatiteCoastCartridge';
import { geyserReefCartridge } from './geyserReefCartridge';
import { lanternCanalsCartridge } from './lanternCanalsCartridge';
import { neonAcidClockCartridge } from './neonAcidClockCartridge';
import { orbitalBiofilmDomeCartridge } from './orbitalBiofilmDomeCartridge';
import { plaqueCityCartridge } from './plaqueCityCartridge';
import { prismVaultCartridge } from './prismVaultCartridge';
import { pulpRescueCartridge } from './pulpRescueCartridge';

// Visit Baltimore last. Keep IDs stable for saves and leave the five-city climb intact.
export const BONUS_WORLD_IDS = ['world_6', 'world_8', 'world_7'] as const;

export const PLAYABLE_CARTRIDGES: Record<string, WorldCartridge> = {
  world_1: plaqueCityCartridge,
  world_2: crescentSulcusCartridge,
  world_3: neonAcidClockCartridge,
  world_4: fluorapatiteCoastCartridge,
  world_5: orbitalBiofilmDomeCartridge,
  pulp_rescue: pulpRescueCartridge,
  world_6: geyserReefCartridge,
  world_8: prismVaultCartridge,
  world_7: lanternCanalsCartridge,
};

export function isPlayableWorld(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(PLAYABLE_CARTRIDGES, id);
}

export function getCartridgeById(id: string): WorldCartridge {
  return PLAYABLE_CARTRIDGES[id] ?? plaqueCityCartridge;
}
