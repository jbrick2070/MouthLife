// One city's 3D models for the VR ending ride (scripts/quest/convertRide.mjs writes the files): every
// model with its light far copy, and the one picture they all share, whose alpha is the window light.
// Loaded only when an ending is coming, from the page's own origin.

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
import grandKitUrl from '../assets/ride/grand.mlk?url';
import grandPictureUrl from '../assets/ride/grand.webp?url';

/** The Grand Ending's own kit: the best of all five cities. */
export const GRAND_RIDE = 'grand';

export const RIDE_KIT_URLS: Readonly<Record<string, { kit: string; picture: string }>> = {
  toronto: { kit: torontoKitUrl, picture: torontoPictureUrl },
  new_orleans: { kit: newOrleansKitUrl, picture: newOrleansPictureUrl },
  tokyo: { kit: tokyoKitUrl, picture: tokyoPictureUrl },
  accra: { kit: accraKitUrl, picture: accraPictureUrl },
  orbit_aurora: { kit: orbitAuroraKitUrl, picture: orbitAuroraPictureUrl },
  grand: { kit: grandKitUrl, picture: grandPictureUrl },
};

export interface RideModel {
  near: PropMesh;
  far: PropMesh;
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
    out.set(name, { near, far });
  }
  return out;
}

export interface RideKit {
  models: Map<string, RideModel>;
  picture: ImageBitmap;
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
