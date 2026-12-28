// One city's 3D models for the VR ending ride (scripts/quest/convertRide.mjs writes the files): every
// model with its light far copy, and the one picture they all share, whose alpha is the window light.
// Loaded only when an ending is coming, from the page's own origin.

import * as THREE from 'three';
import { decodeProp, type PropMesh } from '../stage/propAssets';
import torontoKitUrl from '../assets/ride/toronto.mlk?url';
import torontoPictureUrl from '../assets/ride/toronto.webp?url';
import newOrleansKitUrl from '../assets/ride/new_orleans.mlk?url';
import newOrleansPictureUrl from '../assets/ride/new_orleans.webp?url';
import tokyoKitUrl from '../assets/ride/tokyo.mlk?url';
import tokyoPictureUrl from '../assets/ride/tokyo.webp?url';
import accraKitUrl from '../assets/ride/accra.mlk?url';
import accraPictureUrl from '../assets/ride/accra.webp?url';
import orbitAuroraKitUrl from '../assets/ride/orbit_aurora.mlk?url';
import orbitAuroraPictureUrl from '../assets/ride/orbit_aurora.webp?url';
import geyserReefKitUrl from '../assets/ride/geyser_reef.mlk?url';
import geyserReefPictureUrl from '../assets/ride/geyser_reef.webp?url';
import prismVaultKitUrl from '../assets/ride/prism_vault.mlk?url';
import prismVaultPictureUrl from '../assets/ride/prism_vault.webp?url';
import lanternCanalsKitUrl from '../assets/ride/lantern_canals.mlk?url';
import lanternCanalsPictureUrl from '../assets/ride/lantern_canals.webp?url';
import grandKitUrl from '../assets/ride/grand.mlk?url';
import grandPictureUrl from '../assets/ride/grand.webp?url';
import crystalFacesUrl from '../assets/ride/crystal_faces.webp?url';
import arrivalNewOrleansUrl from '../assets/ride/arrival_new_orleans.webp?url';
import arrivalTokyoUrl from '../assets/ride/arrival_tokyo.webp?url';
import arrivalAccraUrl from '../assets/ride/arrival_accra.webp?url';
import arrivalOrbitAuroraUrl from '../assets/ride/arrival_orbit_aurora.webp?url';

/** The Grand Ending's own kit: the best of all five cities. */
export const GRAND_RIDE = 'grand';

export const RIDE_KIT_URLS: Readonly<Record<string, { kit: string; picture: string }>> = {
  toronto: { kit: torontoKitUrl, picture: torontoPictureUrl },
  new_orleans: { kit: newOrleansKitUrl, picture: newOrleansPictureUrl },
  tokyo: { kit: tokyoKitUrl, picture: tokyoPictureUrl },
  accra: { kit: accraKitUrl, picture: accraPictureUrl },
  orbit_aurora: { kit: orbitAuroraKitUrl, picture: orbitAuroraPictureUrl },
  geyser_reef: { kit: geyserReefKitUrl, picture: geyserReefPictureUrl },
  prism_vault: { kit: prismVaultKitUrl, picture: prismVaultPictureUrl },
  lantern_canals: { kit: lanternCanalsKitUrl, picture: lanternCanalsPictureUrl },
  grand: { kit: grandKitUrl, picture: grandPictureUrl },
};

/** What a flight arrives at: this city lit up across the water, its foot the waterline (scripts/quest/paintArrivals.mjs). */
export const ARRIVAL_URLS: Readonly<Record<string, string>> = {
  new_orleans: arrivalNewOrleansUrl,
  tokyo: arrivalTokyoUrl,
  accra: arrivalAccraUrl,
  orbit_aurora: arrivalOrbitAuroraUrl,
};

export interface RideModel {
  near: PropMesh;
  far: PropMesh;
  /**
   * A second light copy for the middle distance, for the models whose far copy lost too much (scripts/quest/rideFar.mjs).
   * The tooth's is its crown alone, for the portal, whose gums hide the rest. Its painted shade is in the lower half
   * of the picture's alpha (scripts/quest/paintTooth.mjs): 1/2 is none, and at 0.23 the crown is darkest.
   */
  mid?: PropMesh;
}

/** Splits a kit file into its models; throws on a bad header or a model without its far copy. */
export function decodeRideKit(data: ArrayBuffer): Map<string, RideModel> {
  const bytes = new Uint8Array(data);
  if (bytes.length < 8 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'MLK1') throw new Error('ride: not an MLK1 file');
  const jsonLength = new DataView(data).getUint32(4, true);
  const list = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + jsonLength))) as { name: string; offset: number; bytes: number }[];
  const base = Math.ceil((8 + jsonLength) / 4) * 4;
  const meshes = new Map(list.map((e) => [e.name, decodeProp(bytes.slice(base + e.offset, base + e.offset + e.bytes), e.name)]));
  const out = new Map<string, RideModel>();
  for (const [name, near] of meshes) {
    if (name.endsWith('_far')) continue;
    const far = meshes.get(`${name}_far`);
    if (!far) throw new Error(`ride: ${name} has no far copy`);
    const mid = meshes.get(`${name}_mid_far`);
    out.set(name, mid ? { near, far, mid } : { near, far });
  }
  return out;
}

export interface RideKit {
  models: Map<string, RideModel>;
  picture: ImageBitmap;
}

/** Ref-counted city kit sharing one decoded model map and one GPU texture across street and flights. */
export interface SharedRideKit extends RideKit {
  readonly city: string;
  readonly texture: THREE.Texture;
}

interface KitEntry {
  refs: number;
  promise: Promise<SharedRideKit>;
  resolved: SharedRideKit | null;
}

const sharedKits = new Map<string, KitEntry>();

function makeKitTexture(picture: ImageBitmap): THREE.Texture {
  const tex = new THREE.Texture(picture);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.premultiplyAlpha = false;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** One of the flights' painted pictures. Its first row is at v 0; `dispose()` on the texture frees the picture too. */
async function loadPicture(url: string): Promise<THREE.Texture> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`ride: ${url} answered ${r.status}`);
  const picture = await createImageBitmap(await r.blob(), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const tex = makeKitTexture(picture);
  tex.addEventListener('dispose', () => picture.close?.());
  return tex;
}

/**
 * The picture of the city a flight arrives at, or null where there is none (the Grand Ending). Not part of
 * `acquireRideKit`: the street during play uses the kits too and never shows this. The caller disposes the texture.
 * A sky shader has to look it up first and test for its edges after: the other way round leaves faint dashes along its top.
 */
export async function loadArrival(city: string): Promise<THREE.Texture | null> {
  const url = ARRIVAL_URLS[city];
  return url ? loadPicture(url) : null;
}

/**
 * Four painted crystal faces, one per quarter of the width, greys for the city's tint to colour. v is 0 at a crystal's
 * foot, 0.8 at its shoulder and 1 at its tip, where the picture's own edges lean in to the middle. It goes round
 * sideways, for the shifted second look into a crystal (rideShaders.ts), and not upward: its tips would show at the
 * feet. The caller disposes it.
 */
export async function loadCrystalFaces(): Promise<THREE.Texture> {
  const faces = await loadPicture(crystalFacesUrl);
  faces.wrapS = THREE.RepeatWrapping;
  return faces;
}

function disposeSharedKit(kit: SharedRideKit): void {
  kit.texture.dispose();
  kit.picture.close?.();
}

/**
 * Acquires a ref-counted city kit. Concurrent callers share one fetch/decode promise and one GPU
 * texture (including `'grand'`). Always pair every fulfilled acquire with `releaseRideKit(city)`.
 */
export function acquireRideKit(city: string, load: (c: string) => Promise<RideKit> = loadRideKit): Promise<SharedRideKit> {
  const existing = sharedKits.get(city);
  if (existing) {
    existing.refs++;
    return existing.promise;
  }
  const entry: KitEntry = {
    refs: 1,
    resolved: null,
    promise: Promise.resolve(null as unknown as SharedRideKit),
  };
  entry.promise = load(city).then(
    (raw) => {
      const shared: SharedRideKit = {
        city,
        models: raw.models,
        picture: raw.picture,
        texture: makeKitTexture(raw.picture),
      };
      entry.resolved = shared;
      if (entry.refs <= 0) {
        if (sharedKits.get(city) === entry) sharedKits.delete(city);
        disposeSharedKit(shared);
      }
      return shared;
    },
    (err) => {
      if (sharedKits.get(city) === entry) sharedKits.delete(city);
      throw err;
    },
  );
  sharedKits.set(city, entry);
  return entry.promise;
}

/** Releases one user of a shared city kit; frees its GPU texture and bitmap only when the last user leaves. */
export function releaseRideKit(city: string): void {
  const entry = sharedKits.get(city);
  if (!entry) return;
  entry.refs--;
  if (entry.refs > 0) return;
  if (entry.resolved) {
    sharedKits.delete(city);
    disposeSharedKit(entry.resolved);
    entry.resolved = null;
  }
  // If still loading, the `.then` handler sees `entry.refs <= 0` and disposes on arrival.
}

/** Re-marks every live shared kit texture for upload after WebGL context loss/restore. */
export function markRideKitTexturesDirty(): void {
  for (const entry of sharedKits.values()) {
    if (entry.resolved) entry.resolved.texture.needsUpdate = true;
  }
}

/** Current live ref count for a city kit (used by tests to prove sharing and zero leaks). */
export function rideKitRefCount(city: string): number {
  return sharedKits.get(city)?.refs ?? 0;
}

export async function loadRideKit(city: string): Promise<RideKit> {
  const urls = RIDE_KIT_URLS[city];
  if (!urls) throw new Error(`ride: no models for ${city}`);
  const get = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`ride: ${url} answered ${r.status}`);
    return r;
  };
  const kitPromise = get(urls.kit).then((r) => r.arrayBuffer());
  const picturePromise = get(urls.picture)
    .then((r) => r.blob())
    .then((b) => createImageBitmap(b, { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  const [kitRes, picRes] = await Promise.allSettled([kitPromise, picturePromise]);
  if (kitRes.status === 'rejected') {
    if (picRes.status === 'fulfilled') picRes.value.close?.();
    throw kitRes.reason;
  }
  if (picRes.status === 'rejected') {
    throw picRes.reason;
  }
  try {
    return { models: decodeRideKit(kitRes.value), picture: picRes.value };
  } catch (err) {
    picRes.value.close?.();
    throw err;
  }
}
