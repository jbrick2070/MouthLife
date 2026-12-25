// The pictures only the ending's flights use. They load beside the city's kit, and a flight that has to do
// without one still flies: plain crystals, or open sea where the next city would stand.

import type * as THREE from 'three';
import { loadCrystalFaces } from './rideKit';

export interface RidePictures {
  /** The painted faces of the crystal mountain. */
  faces: THREE.Texture | null;
}
export const NO_PICTURES: RidePictures = { faces: null };

/** Never rejects. The flight that is built with them disposes them. */
export async function loadRidePictures(): Promise<RidePictures> {
  const soft = async (load: () => Promise<THREE.Texture | null>, name: string): Promise<THREE.Texture | null> => {
    try {
      return await load();
    } catch (err) {
      console.warn(`finale: the picture ${name} did not load; the flight goes without`, err);
      return null;
    }
  };
  return { faces: await soft(() => loadCrystalFaces(), 'crystal-faces') };
}

export function disposeRidePictures(pictures: RidePictures): void {
  pictures.faces?.dispose();
}
