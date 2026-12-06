// The cities the Quest preview can show: every playable cartridge in the shared registry. Development
// and test builds add the made-up future city from testCity.ts (main.ts does, behind the build flags,
// so the published build never carries it).

import type { WorldCartridge } from '../engine/types';
import { PLAYABLE_CARTRIDGES } from '../worlds/worldRegistry';

export interface CityChoice {
  id: string;
  /** The cartridge's own name (the English the game's catalogues translate), else its id. */
  label: string;
  cartridge: WorldCartridge;
}

/** A picker entry for a cartridge. */
export function cityChoice(id: string, cartridge: WorldCartridge): CityChoice {
  return { id, label: cartridge.title || id, cartridge };
}

/** The picker's list, in registry order. */
export function cityChoices(): CityChoice[] {
  return Object.entries(PLAYABLE_CARTRIDGES).map(([id, cartridge]) => cityChoice(id, cartridge));
}
