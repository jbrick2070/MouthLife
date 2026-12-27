// The sky over a VR ending: the city's own painted evening (stage/paintedSky.ts). It is still on the GPU
// from the streets the player has just saved, so the flight only turns it, to have its finest side ahead,
// and dims it to a night the fireworks can shine in. While it is not there (it did not load, the museum look,
// or the Grand Ending, which visits every city) the flight keeps the sky it draws itself (rideShaders.ts).

import * as THREE from 'three';

/** The painted sky that is up, shared by reference. */
export interface RideSky {
  /** Whose sky it is. */
  readonly id: string | null;
  /** The cube of pictures, for the dome. */
  readonly cube: THREE.IUniform<THREE.CubeTexture | null>;
  /** Its small copy with soft smaller sizes, for the water. */
  readonly small: THREE.IUniform<THREE.CubeTexture | null>;
}

interface PaintedNight {
  /** This spot of the painted sky (degrees: right of its north, and up) … */
  spot: readonly [az: number, el: number];
  /** … is seen here in the flight (right of straight ahead, and up). */
  seen: readonly [az: number, el: number];
  /** Turned clockwise round that spot by this many degrees. */
  roll?: number;
  /** How much of the evening's light is left. */
  light: number;
  /** The colour far things fade into: a part of the light along the horizon ahead (linear). */
  haze: readonly [r: number, g: number, b: number];
}
/**
 * By the city's host id: peaks and clouds ahead. For the station the Earth stands below the way ahead, rolled so
 * that the sunlit rim is on top and the northern lights and the cities' lamps run down its right side.
 * Tokyo's way ahead is 8 degrees right of its painted Mount Fuji (scripts/quest/sky/tokyo.glsl, CONE_AZ).
 */
const NIGHTS: Readonly<Record<string, PaintedNight>> = {
  toronto: { spot: [102, 0], seen: [0, 0], light: 0.4, haze: [0.02, 0.029, 0.052] },
  new_orleans: { spot: [-95, 0], seen: [0, 0], light: 0.47, haze: [0.07, 0.026, 0.045] },
  tokyo: { spot: [-100, 0], seen: [0, 0], light: 0.52, haze: [0.082, 0.022, 0.078] },
  accra: { spot: [88, 0], seen: [0, 0], light: 0.38, haze: [0.112, 0.04, 0.024] },
  // Frame the Reef's aurora and the canal's evening glow down the length of each flight.
  geyser_reef: { spot: [104, 0], seen: [0, 0], light: 0.38, haze: [0.025, 0.086, 0.09] },
  lantern_canals: { spot: [95, 0], seen: [0, 0], light: 0.42, haze: [0.098, 0.039, 0.045] },
  prism_vault: { spot: [36, 0], seen: [0, 0], light: 0.92, haze: [0.032, 0.022, 0.098] },
  orbit_aurora: { spot: [-125, -12], seen: [-4, -43], roll: 45, light: 1.1, haze: [0.012, 0.022, 0.042] },
};

/** What the ride's shaders need of a city's painted sky, or null for a flight without one. */
export interface PaintedNightLook {
  /** From a direction in the flight to the one to look up in the cube. */
  turn: THREE.Matrix3;
  light: number;
  haze: THREE.Color;
}
export function paintedNight(city: string): PaintedNightLook | null {
  const own = NIGHTS[city];
  if (!own) return null;
  const rad = Math.PI / 180;
  const m = new THREE.Matrix4()
    .makeRotationY(-own.spot[0] * rad)
    .multiply(new THREE.Matrix4().makeRotationX(own.spot[1] * rad))
    .multiply(new THREE.Matrix4().makeRotationZ((own.roll ?? 0) * rad))
    .multiply(new THREE.Matrix4().makeRotationX(-own.seen[1] * rad))
    .multiply(new THREE.Matrix4().makeRotationY(own.seen[0] * rad));
  return { turn: new THREE.Matrix3().setFromMatrix4(m), light: own.light, haze: new THREE.Color().setRGB(...own.haze, THREE.LinearSRGBColorSpace) };
}
