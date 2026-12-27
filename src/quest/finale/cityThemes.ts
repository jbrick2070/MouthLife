// Per-city visual & celebratory themes for the campaign, bonus cities and Pulp Rescue.
// Pure data & lookup helpers (no DOM, no three.js, no WebXR) shared by FinalePlaques,
// Victory Report cards, and the in-VR All-Cities selector.

import { QUEST_FLIGHT_WORLD_IDS } from '../run';

export interface QuestCityTheme {
  readonly worldId: string;
  readonly hostId: string;
  readonly shortCity: string;
  readonly tagline: string;
  /** Primary & secondary UI accent CSS hexes for Finale banners, Victory cards, and City Select. */
  readonly accentCss: string;
  readonly accentSecondaryCss: string;
}

export const QUEST_CITY_THEMES: Readonly<Record<string, QuestCityTheme>> = {
  world_1: {
    worldId: 'world_1',
    hostId: 'toronto',
    shortCity: 'Toronto',
    tagline: 'Lakefront Fireworks',
    accentCss: '#facc15',
    accentSecondaryCss: '#f87171',
  },
  world_2: {
    worldId: 'world_2',
    hostId: 'new_orleans',
    shortCity: 'New Orleans',
    tagline: 'Mardi Gras Second Line',
    accentCss: '#fde047',
    accentSecondaryCss: '#c084fc',
  },
  world_3: {
    worldId: 'world_3',
    hostId: 'tokyo',
    shortCity: 'Tokyo & Chicago',
    tagline: 'Midnight Neon Pulse',
    accentCss: '#f472b6',
    accentSecondaryCss: '#67e8f9',
  },
  world_4: {
    worldId: 'world_4',
    hostId: 'accra',
    shortCity: 'Accra & Colorado',
    tagline: 'Coastal Lanterns & Balloons',
    accentCss: '#fbbf24',
    accentSecondaryCss: '#22c55e',
  },
  world_5: {
    worldId: 'world_5',
    hostId: 'orbit_aurora',
    shortCity: 'Station Aurora',
    tagline: 'Orbital Northern Lights',
    accentCss: '#67e8f9',
    accentSecondaryCss: '#34d399',
  },
  world_6: {
    worldId: 'world_6',
    hostId: 'geyser_reef',
    shortCity: 'Geyser Reef',
    tagline: 'Twin hot springs',
    accentCss: '#47f7df',
    accentSecondaryCss: '#ff9973',
  },
  world_7: {
    worldId: 'world_7',
    hostId: 'lantern_canals',
    shortCity: 'Baltimore',
    tagline: 'Lantern parade',
    accentCss: '#ffc65c',
    accentSecondaryCss: '#ff87bb',
  },
  world_8: {
    worldId: 'world_8',
    hostId: 'prism_vault',
    shortCity: 'Prism Vault',
    tagline: 'Crystal chambers',
    accentCss: '#b8a6ff',
    accentSecondaryCss: '#6be8ff',
  },
  pulp_rescue: {
    worldId: 'pulp_rescue',
    hostId: 'toronto',
    shortCity: 'Pulp Rescue',
    tagline: 'Emergency Enamel Shield',
    accentCss: '#5eead4',
    accentSecondaryCss: '#fb7185',
  },
};

export const QUEST_FLIGHT_HOST_IDS: readonly string[] = QUEST_FLIGHT_WORLD_IDS.map((id) => QUEST_CITY_THEMES[id].hostId);

export function cityThemeForWorld(worldId: string): QuestCityTheme {
  return QUEST_CITY_THEMES[worldId] ?? QUEST_CITY_THEMES.world_1;
}

export function cityThemeForIndex(cityIndex: number): QuestCityTheme {
  const worldId = QUEST_FLIGHT_WORLD_IDS[cityIndex];
  if (worldId && QUEST_CITY_THEMES[worldId]) return QUEST_CITY_THEMES[worldId];
  return QUEST_CITY_THEMES.pulp_rescue;
}

export function cityIndexForHost(hostId: string): number {
  return QUEST_FLIGHT_HOST_IDS.indexOf(hostId);
}
