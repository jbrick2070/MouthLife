// Per-city visual & celebratory themes for all 5 MouthLife Quest VR campaign cities + Pulp Rescue.
// Pure data & lookup helpers (no DOM, no three.js, no WebXR) shared by FinalePlaques,
// Victory Report cards, and the in-VR All-Cities selector.

import { FINALE_HOST_IDS } from '../../config/cityFinale';
import { QUEST_CAMPAIGN_WORLD_IDS } from '../run';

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
  pulp_rescue: {
    worldId: 'pulp_rescue',
    hostId: 'toronto',
    shortCity: 'Pulp Rescue',
    tagline: 'Emergency Enamel Shield',
    accentCss: '#5eead4',
    accentSecondaryCss: '#fb7185',
  },
};

export function cityThemeForWorld(worldId: string): QuestCityTheme {
  return QUEST_CITY_THEMES[worldId] ?? QUEST_CITY_THEMES.world_1;
}

export function cityThemeForIndex(cityIndex: number): QuestCityTheme {
  const worldId = QUEST_CAMPAIGN_WORLD_IDS[cityIndex];
  if (worldId && QUEST_CITY_THEMES[worldId]) return QUEST_CITY_THEMES[worldId];
  return QUEST_CITY_THEMES.pulp_rescue;
}

export function cityIndexForHost(hostId: string): number {
  return FINALE_HOST_IDS.indexOf(hostId as (typeof FINALE_HOST_IDS)[number]);
}
