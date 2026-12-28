/**
 * Each city's 3D models and the one picture they share: the files the VR edition and the Apple app ship, in
 * this game's own copies (src/assets/models/cities, from src/quest/assets/ride), so neither game can break the other.
 * Fetched when a city is wanted, one city at a time; nothing waits on them.
 */
import type * as THREE from 'three';
import accraKitUrl from '../../../assets/models/cities/accra.mlk?url&no-inline';
import accraPictureUrl from '../../../assets/models/cities/accra.webp?url&no-inline';
import geyserReefKitUrl from '../../../assets/models/cities/geyser_reef.mlk?url&no-inline';
import geyserReefPictureUrl from '../../../assets/models/cities/geyser_reef.webp?url&no-inline';
import lanternCanalsKitUrl from '../../../assets/models/cities/lantern_canals.mlk?url&no-inline';
import lanternCanalsPictureUrl from '../../../assets/models/cities/lantern_canals.webp?url&no-inline';
import newOrleansKitUrl from '../../../assets/models/cities/new_orleans.mlk?url&no-inline';
import newOrleansPictureUrl from '../../../assets/models/cities/new_orleans.webp?url&no-inline';
import orbitAuroraKitUrl from '../../../assets/models/cities/orbit_aurora.mlk?url&no-inline';
import orbitAuroraPictureUrl from '../../../assets/models/cities/orbit_aurora.webp?url&no-inline';
import prismVaultKitUrl from '../../../assets/models/cities/prism_vault.mlk?url&no-inline';
import prismVaultPictureUrl from '../../../assets/models/cities/prism_vault.webp?url&no-inline';
import tokyoKitUrl from '../../../assets/models/cities/tokyo.mlk?url&no-inline';
import tokyoPictureUrl from '../../../assets/models/cities/tokyo.webp?url&no-inline';
import torontoKitUrl from '../../../assets/models/cities/toronto.mlk?url&no-inline';
import torontoPictureUrl from '../../../assets/models/cities/toronto.webp?url&no-inline';
import { runInSteps } from './inSteps';
import { fetchModelBytes, fetchModelTexture } from './modelFetch';
import { decodeKitSteps, type KitModel } from './modelFile';

export const CITY_KIT_URLS: Readonly<Record<string, { kit: string; picture: string }>> = {
  toronto: { kit: torontoKitUrl, picture: torontoPictureUrl },
  new_orleans: { kit: newOrleansKitUrl, picture: newOrleansPictureUrl },
  tokyo: { kit: tokyoKitUrl, picture: tokyoPictureUrl },
  accra: { kit: accraKitUrl, picture: accraPictureUrl },
  orbit_aurora: { kit: orbitAuroraKitUrl, picture: orbitAuroraPictureUrl },
  geyser_reef: { kit: geyserReefKitUrl, picture: geyserReefPictureUrl },
  prism_vault: { kit: prismVaultKitUrl, picture: prismVaultPictureUrl },
  lantern_canals: { kit: lanternCanalsKitUrl, picture: lanternCanalsPictureUrl },
};

export interface CityKit {
  readonly city: string;
  readonly models: ReadonlyMap<string, KitModel>;
  /** The walls' colours; the alpha is the window light. */
  readonly picture: THREE.Texture;
}

let current: { city: string; kit: Promise<CityKit | null>; ready: CityKit | null } | null = null;
/** How many screens show a kit now, and the kits that were let go while one still did. */
const holders = new Map<CityKit, number>();
const letGo = new WeakSet<CityKit>();

/**
 * A city's models: from memory when it is the city loaded last (the stage, then its ending). Null when the
 * files are missing or unreadable, and the flat drawing is used instead. Asking for another city lets the last
 * one go: its picture is freed as soon as nothing holds it (`holdCityKit`). The models are read a little after
 * each frame, so the game keeps running.
 */
export function loadCityKit(city: string): Promise<CityKit | null> {
  if (current?.city === city) return current.kit;
  const urls = CITY_KIT_URLS[city];
  if (!urls) return Promise.resolve(null);
  releaseCityKit();
  const kit: Promise<CityKit | null> = readCityKit(city, urls, () => current?.kit === kit).catch((error: unknown) => {
    console.warn(`models: ${city} could not be loaded; the drawing is used`, error);
    // A failed load is not kept, so the next stage tries again.
    if (current?.kit === kit) current = null;
    return null;
  });
  const entry: NonNullable<typeof current> = { city, kit, ready: null };
  current = entry;
  void kit.then((loaded) => {
    entry.ready = loaded;
  });
  return kit;
}

async function readCityKit(
  city: string,
  urls: { kit: string; picture: string },
  wanted: () => boolean
): Promise<CityKit | null> {
  const pictureComing = fetchModelTexture(urls.picture, 'colour');
  try {
    const bytes = await fetchModelBytes(urls.kit);
    const models = await runInSteps(decodeKitSteps(bytes, city), wanted);
    if (models) return { city, models, picture: await pictureComing };
  } catch (error) {
    freeLater(pictureComing);
    throw error;
  }
  freeLater(pictureComing);
  return null;
}

function freeLater(picture: Promise<THREE.Texture>): void {
  picture.then((texture) => texture.dispose(), () => undefined);
}

/** Keeps a kit's picture while a screen shows it. Call the answer once when that screen is gone. */
export function holdCityKit(kit: CityKit): () => void {
  holders.set(kit, (holders.get(kit) ?? 0) + 1);
  let holding = true;
  return () => {
    if (!holding) return;
    holding = false;
    const others = (holders.get(kit) ?? 1) - 1;
    if (others > 0) {
      holders.set(kit, others);
      return;
    }
    holders.delete(kit);
    if (letGo.has(kit)) kit.picture.dispose();
  };
}

/**
 * The city's models if they are in memory this very moment, else null; loads nothing and lets nothing go. A
 * city's ending asks once, as it starts, because it never waits.
 */
export function cityKitNow(city: string): CityKit | null {
  return current?.city === city ? current.ready : null;
}

/** Lets the loaded city go: its picture (about 22 MB of graphics memory) is freed once nothing holds it. */
export function releaseCityKit(): void {
  const last = current;
  current = null;
  void last?.kit.then((kit) => {
    if (!kit) return;
    letGo.add(kit);
    if (!holders.has(kit)) kit.picture.dispose();
  });
}

/**
 * Brings a city's files near before its stage is picked (the browser's own cache; nothing is decoded or kept).
 * Cheap enough for Home to call for the city most likely played next.
 */
export function prefetchCityKit(city: string): void {
  const urls = CITY_KIT_URLS[city];
  if (!urls || current?.city === city) return;
  for (const url of [urls.kit, urls.picture]) void fetchModelBytes(url).catch(() => undefined);
}
