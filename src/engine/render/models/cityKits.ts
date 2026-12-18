/**
 * Each city's 3D models and the one picture they share: the VR edition's own files, which the Apple app ships
 * too. Fetched when a city is wanted, one city at a time; nothing waits on them.
 */
import type * as THREE from 'three';
import accraKitUrl from '../../../quest/assets/ride/accra.mlk?url';
import accraPictureUrl from '../../../quest/assets/ride/accra.webp?url';
import newOrleansKitUrl from '../../../quest/assets/ride/new_orleans.mlk?url';
import newOrleansPictureUrl from '../../../quest/assets/ride/new_orleans.webp?url';
import orbitAuroraKitUrl from '../../../quest/assets/ride/orbit_aurora.mlk?url';
import orbitAuroraPictureUrl from '../../../quest/assets/ride/orbit_aurora.webp?url';
import tokyoKitUrl from '../../../quest/assets/ride/tokyo.mlk?url';
import tokyoPictureUrl from '../../../quest/assets/ride/tokyo.webp?url';
import torontoKitUrl from '../../../quest/assets/ride/toronto.mlk?url';
import torontoPictureUrl from '../../../quest/assets/ride/toronto.webp?url';
import { fetchModelBytes, fetchModelTexture } from './modelFetch';
import { decodeKit, type KitModel } from './modelFile';

export const CITY_KIT_URLS: Readonly<Record<string, { kit: string; picture: string }>> = {
  toronto: { kit: torontoKitUrl, picture: torontoPictureUrl },
  new_orleans: { kit: newOrleansKitUrl, picture: newOrleansPictureUrl },
  tokyo: { kit: tokyoKitUrl, picture: tokyoPictureUrl },
  accra: { kit: accraKitUrl, picture: accraPictureUrl },
  orbit_aurora: { kit: orbitAuroraKitUrl, picture: orbitAuroraPictureUrl },
};

export interface CityKit {
  readonly city: string;
  readonly models: ReadonlyMap<string, KitModel>;
  /** The walls' colours; the alpha is the window light. */
  readonly picture: THREE.Texture;
}

let current: { city: string; kit: Promise<CityKit | null>; ready: CityKit | null } | null = null;

/**
 * A city's models: from memory when it is the city loaded last (the stage, then its ending). Null when the
 * files are missing or unreadable, and the flat drawing is used instead. Asking for another city lets the last
 * one go: its texture is freed once whoever still shows it has had the new stage mounted in its place.
 */
export function loadCityKit(city: string): Promise<CityKit | null> {
  if (current?.city === city) return current.kit;
  const urls = CITY_KIT_URLS[city];
  if (!urls) return Promise.resolve(null);
  releaseCityKit();
  const kit = Promise.all([fetchModelBytes(urls.kit), fetchModelTexture(urls.picture, 'colour')])
    .then(([bytes, picture]): CityKit => ({ city, models: decodeKit(bytes, city), picture }))
    .catch((error: unknown) => {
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

/**
 * The city's models if they are in memory this very moment, else null; loads nothing and lets nothing go. A
 * city's ending asks once, as it starts, because it never waits.
 */
export function cityKitNow(city: string): CityKit | null {
  return current?.city === city ? current.ready : null;
}

/** Frees the loaded city's picture. Call only when nothing on screen uses it. */
export function releaseCityKit(): void {
  const last = current;
  current = null;
  void last?.kit.then((kit) => kit?.picture.dispose());
}
