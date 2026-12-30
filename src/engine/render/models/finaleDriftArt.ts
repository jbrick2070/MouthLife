/**
 * The drift's pictures: each city's own things (maple leaves; beads and doubloons; cherry blossom; kente), a
 * 4 x 2 sheet of 256-pixel cells with straight alpha, the colour bled into the clear pixels. The Apple app's art
 * (`AppleModels/drift/*.png`) as WebP: `cwebp -q 90 -alpha_q 100 -exact -m 6 -sharp_yuv` (`-exact` keeps the colour
 * under the clear pixels, so no dark edge shows when a piece is drawn small). Orbit Aurora has none.
 */
import type * as THREE from 'three';
import { CAMPAIGN_PIECES, FINALE_HOST_IDS, finaleClimbStatus, type MolarFinish } from '../../../config/cityFinale';
import type { EventBus } from '../../EventBus';
import type { QualityTier } from '../../types';
import accraUrl from '../../../assets/models/drift/accra.webp?url&no-inline';
import newOrleansUrl from '../../../assets/models/drift/new_orleans.webp?url&no-inline';
import tokyoUrl from '../../../assets/models/drift/tokyo.webp?url&no-inline';
import torontoUrl from '../../../assets/models/drift/toronto.webp?url&no-inline';
import earthUrl from '../../../assets/models/earth.webp?url&no-inline';
import { loadCityKit, type CityKit } from './cityKits';
import { skylineModelPlan } from './citySkylineModels';
import { fetchModelTexture, inTime } from './modelFetch';
import { FINALE_SKIES } from './finaleSkyStrip';
import { loadStageSky } from './stageSky';

const ART: Readonly<Record<string, string>> = {
  toronto: torontoUrl,
  new_orleans: newOrleansUrl,
  tokyo: tokyoUrl,
  accra: accraUrl,
  // not drift: the Earth under Orbit Aurora's ending (finaleEarth.ts)
  earth: earthUrl,
};

interface Sheet {
  picture: THREE.Texture | null;
  loading: Promise<void>;
  wanted: boolean;
}
const sheets = new Map<string, Sheet>();

/** `sky:<city>`: the city's painted evening (the stage's strip, a copy of its own). */
function load(city: string): Promise<void> {
  const sky = city.startsWith('sky:') ? city.slice(4) : null;
  const url = ART[city];
  if (!url && !(sky && FINALE_SKIES[sky])) return Promise.resolve();
  const have = sheets.get(city);
  if (have) return have.loading;
  const sheet: Sheet = { picture: null, loading: Promise.resolve(), wanted: true };
  sheet.loading = (sky ? loadStageSky(sky) : fetchModelTexture(url, 'colour'))
    .then((picture) => {
      if (sheet.wanted) sheet.picture = picture;
      else picture?.dispose();
    })
    .catch((error: unknown) => {
      console.warn(`models: the ending's ${city} picture could not be loaded; it goes without`, error);
      // a failed load is not kept, so the next stage tries again
      if (sheets.get(city) === sheet) sheets.delete(city);
    });
  sheets.set(city, sheet);
  return sheet.loading;
}

/** The city whose pieces come out of the ring's window once city `worldIndex` is clean (-1: none). */
export function driftNextCity(worldIndex: number, finishes: readonly MolarFinish[]): number {
  const after = Array.from({ length: CAMPAIGN_PIECES }, (_, i): MolarFinish => (i === worldIndex ? 'clean' : finishes[i] ?? 'empty'));
  return finaleClimbStatus(after).next;
}

/**
 * Gets a city's ending ready while its stage is played: the city's models (the ones its stage shows), its drift
 * and the next city's, which comes out of the ring. Call once the stage is on screen: asking for a city lets the
 * last one's files go. Nothing waits for it; the ending takes what is in memory as it starts.
 */
export function preloadCityEnding(worldIndex: number, finishes: readonly MolarFinish[], tier: QualityTier): Promise<unknown> {
  const city = FINALE_HOST_IDS[worldIndex];
  if (!city || tier === 'low') return Promise.resolve();
  const next = FINALE_HOST_IDS[driftNextCity(worldIndex, finishes)];
  const earth = skylineModelPlan(city)?.finaleEarthBox ? 'earth' : undefined;
  for (const [name, sheet] of sheets) {
    if (name === city || name === next || name === earth || name === `sky:${city}`) continue;
    sheet.wanted = false;
    sheet.picture?.dispose();
    sheets.delete(name);
  }
  return Promise.all([loadCityKit(city), load(city), next ? load(next) : null, earth ? load(earth) : null, load(`sky:${city}`)]);
}

/** Lets every picture here go: the ending watched from Home loads them all, and no stage follows to free them. */
export function releaseFinaleArt(): void {
  for (const sheet of sheets.values()) {
    sheet.wanted = false;
    sheet.picture?.dispose();
  }
  sheets.clear();
}

/**
 * Keeps the ending of the stage in play ready: a stage that opened on the low level loaded nothing for it, so it is
 * asked for again when the quality changes. `stageNow`: the city's campaign index, or -1 when no city is being played.
 */
export function followQuality(bus: EventBus, stageNow: () => number, finishes: () => readonly MolarFinish[]): void {
  bus.on('quality:changed', ({ tier }) => {
    const worldIndex = stageNow();
    if (worldIndex >= 0) void preloadCityEnding(worldIndex, finishes(), tier);
  });
}

/**
 * A city of the grand ending's credits: its models, with the station's Earth unless it is long in coming. Its painted
 * evening is asked for too but not waited for: the show takes it if it is there as the city appears. Null when the
 * models cannot be had.
 */
export async function loadCreditsCity(worldIndex: number): Promise<CityKit | null> {
  const city = FINALE_HOST_IDS[worldIndex];
  if (!city) return null;
  void load(`sky:${city}`);
  const earth = skylineModelPlan(city)?.finaleEarthBox ? load('earth').then(() => null) : null;
  const kit = await loadCityKit(city);
  if (kit) await inTime(earth);
  return kit;
}

/** The Earth's picture, loaded if need be: the station's stage stands over it, and its ending needs it anyway. */
export async function loadFinaleEarth(): Promise<THREE.Texture | null> {
  await load('earth');
  return finaleEarthNow();
}

/** The Earth's picture if it is in memory this very moment, else null. */
export function finaleEarthNow(): THREE.Texture | null {
  return sheets.get('earth')?.picture ?? null;
}

/** City `worldIndex`'s drift if it is in memory this very moment, else null. */
export function driftSheetNow(worldIndex: number): THREE.Texture | null {
  return sheets.get(FINALE_HOST_IDS[worldIndex] ?? '')?.picture ?? null;
}

/** City `worldIndex`'s painted evening if it is in memory this very moment, else null. */
export function skyStripNow(worldIndex: number): THREE.Texture | null {
  return sheets.get(`sky:${FINALE_HOST_IDS[worldIndex] ?? ''}`)?.picture ?? null;
}
