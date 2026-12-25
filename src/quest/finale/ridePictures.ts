// The pictures only the ending's flights use. They load beside the city's kit, and a flight that has to do
// without one still flies: plain crystals, or open sea where the next city would stand.

import type * as THREE from 'three';
import { inTime, PICTURE_WAIT_MS } from '../stage/inTime';
import { loadArrival, loadCrystalFaces } from './rideKit';

export interface RidePictures {
  /** The painted faces of the crystal mountain. */
  faces: THREE.Texture | null;
  /** The next city, lit up across the water. */
  arrival: THREE.Texture | null;
}
export const NO_PICTURES: RidePictures = { faces: null, arrival: null };

/** The next city of the journey, which a flight ends on. The station's flight ends on the painted Earth, the Grand Ending on its hug. */
const ARRIVES_AT: Readonly<Record<string, string>> = { toronto: 'new_orleans', new_orleans: 'tokyo', tokyo: 'accra', accra: 'orbit_aurora' };
export function arrivalOf(city: string): string | null {
  return ARRIVES_AT[city] ?? null;
}

/**
 * `next` is the city the flight arrives at, if any. Never rejects, and never holds the curtain long: a picture
 * that is late is freed when it comes. The flight that is built with them disposes them.
 */
export async function loadRidePictures(next: string | null): Promise<RidePictures> {
  const soft = async (load: () => Promise<THREE.Texture | null>, name: string): Promise<THREE.Texture | null> => {
    try {
      const got = await inTime(load().then((picture) => ({ picture })), PICTURE_WAIT_MS, ({ picture }) => picture?.dispose());
      if (!got) console.warn(`finale: the picture ${name} is late; the flight goes without`);
      return got?.picture ?? null;
    } catch (err) {
      console.warn(`finale: the picture ${name} did not load; the flight goes without`, err);
      return null;
    }
  };
  const [faces, arrival] = await Promise.all([soft(() => loadCrystalFaces(), 'crystal-faces'), next ? soft(() => loadArrival(next), `arrival-${next}`) : null]);
  return { faces, arrival };
}

export function disposeRidePictures(pictures: RidePictures): void {
  pictures.faces?.dispose();
  pictures.arrival?.dispose();
}
