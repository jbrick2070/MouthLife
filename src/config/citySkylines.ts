/**
 * The drawing for each host city, ready for the renderer. The geometry rules live in
 * citySkylineGeometry.ts; the drawings themselves are the text files in ./skylines.
 */
import { FINALE_HOST_IDS } from './cityFinale';
import geyserReefArt from './skylines/geyser_reef.txt?raw';
import lanternCanalsArt from './skylines/lantern_canals.txt?raw';
import prismVaultArt from './skylines/prism_vault.txt?raw';
import accraArt from './skylines/accra.txt?raw';
import newOrleansArt from './skylines/new_orleans.txt?raw';
import orbitAuroraArt from './skylines/orbit_aurora.txt?raw';
import tokyoArt from './skylines/tokyo.txt?raw';
import torontoArt from './skylines/toronto.txt?raw';
import { parseCityArt, type CityArt } from './citySkylineGeometry';

// A bonus city stages its own show on its host team's ledge. Its sign stays distinct
// from that team's campaign sign. The five-piece prize and ending are unchanged.
const BONUS_SLOTS = { geyser_reef: 3, lantern_canals: 1, prism_vault: 4 } as const;
export const SKYLINE_HOST_IDS: readonly string[] = [...FINALE_HOST_IDS, ...Object.keys(BONUS_SLOTS)];

export function skylineFinaleSlot(hostId: string): number {
  // not Object.hasOwn: a browser or web view from before 2021 has none, and showed no ending
  return Object.prototype.hasOwnProperty.call(BONUS_SLOTS, hostId)
    ? BONUS_SLOTS[hostId as keyof typeof BONUS_SLOTS]
    : (FINALE_HOST_IDS as readonly string[]).indexOf(hostId);
}

/** Raw drawings by host city id (WorldCartridge.hostId). */
export const CITY_SKYLINE_TEXT: Readonly<Record<string, string>> = {
  accra: accraArt,
  new_orleans: newOrleansArt,
  orbit_aurora: orbitAuroraArt,
  tokyo: tokyoArt,
  toronto: torontoArt,
  geyser_reef: geyserReefArt,
  lantern_canals: lanternCanalsArt,
  prism_vault: prismVaultArt,
};

const cache = new Map<string, CityArt>();

/** The skyline for a host city, or null for a host with no drawing. */
export function cityArtForHost(hostId: string): CityArt | null {
  const text = CITY_SKYLINE_TEXT[hostId];
  if (text === undefined) return null;
  let art = cache.get(hostId);
  if (!art) {
    art = parseCityArt(text);
    cache.set(hostId, art);
  }
  return art;
}
