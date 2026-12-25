// The night sky round Home and the prologue: the cab's own sky (the same programs, so none is new),
// with stars all the way round, since there is no floor to hide the lower half, and each place's own
// painted sky behind them. One sky, made once and kept; only one place shows it at a time.

import * as THREE from 'three';
import { ALL_LIT, buildCabSky, OPENING_STAR, type CabSky } from '../stage/cabSky';
import { instancedStandIn } from '../stage/prewarm';

export const PLACE_SKY = { horizon: 0x0b2447, mid: 0x071630, zenith: 0x030817, starFloorY: -1, starCount: 2200, starScale: 1.7 } as const;

/** Which lights each place's sky has. Home hangs over the night side of the Earth, whose edge is 20 degrees down. Neither has the city's drawn moon: beside a painted Milky Way it is a sticker, and the prologue is long before there was one. */
const LIGHTS = { home: { starFloorY: -0.325, moon: false }, prologue: { starFloorY: -1, moon: false } } as const;
export type SkyPlace = keyof typeof LIGHTS;

export interface PlaceSky {
  /** Add this at the place's anchor; hide it in passthrough. */
  readonly group: THREE.Group;
  /** The aurora's drift and the twinkles, both still under Reduce Motion. */
  update(nowSec: number, reducedMotion: boolean): void;
  /** True once the sky has loaded, or could not be. */
  readonly settled: boolean;
  /** Shows a sky that has just loaded at once, without its fade. */
  finish(): void;
  /** The opening: how far its star's light has come (cabSky.ts). A sky starts out with all of it. */
  setFront(front: number): void;
  /** Takes the sky out of its place (it is kept for the next one). */
  dispose(): void;
}

/**
 * The opening's stardust: this many of its stars hang between arm's length and a room's length away instead, so
 * each eye sees the nebula from its own place. Most are ahead, none drifts (cabSky.ts) before the star's face,
 * and all of them are well behind the story card.
 */
export const STARDUST = { count: 260, nearM: 1.6, farM: 8, clearOfStarDeg: 10 } as const;

/** The stars' places with the stardust pulled in: always the same ones, each along its own line of sight. */
export function stardustPlaces(stars: ArrayLike<number>): Float32Array {
  const out = Float32Array.from(stars);
  const part = (i: number, k: number) => {
    const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const face = Math.cos((STARDUST.clearOfStarDeg * Math.PI) / 180);
  let left: number = STARDUST.count;
  for (const chance of [0.17, 1]) {
    for (let i = 0; i < out.length && left > 0; i += 3) {
      const x = stars[i];
      const y = stars[i + 1];
      const z = stars[i + 2];
      const r = Math.hypot(x, y, z);
      if (Math.hypot(out[i], out[i + 1], out[i + 2]) < r - 1) continue;
      if ((x * OPENING_STAR.x + y * OPENING_STAR.y + z * OPENING_STAR.z) / r > face) continue;
      if (part(i, 1) > (z < 0 ? chance : chance * 0.4)) continue;
      // As many between 1.6 and 3.6 m as between 3.6 and 8: the near ones are what gives depth.
      const s = (STARDUST.nearM * (STARDUST.farM / STARDUST.nearM) ** part(i, 2)) / r;
      out[i] = x * s;
      out[i + 1] = y * s;
      out[i + 2] = z * s;
      left--;
    }
  }
  return out;
}

let shared: CabSky | null = null;
/** The same stars twice: where they are at Home, and in the opening with its stardust pulled in. */
let farStars: THREE.BufferGeometry;
let dustStars: THREE.BufferGeometry;

function sky(): CabSky {
  if (shared) return shared;
  shared = buildCabSky(undefined, { starFloorY: PLACE_SKY.starFloorY, starCount: PLACE_SKY.starCount, starScale: PLACE_SKY.starScale });
  const u = shared.dome.material.uniforms;
  (u.uHorizon.value as THREE.Color).setHex(PLACE_SKY.horizon);
  (u.uMid.value as THREE.Color).setHex(PLACE_SKY.mid);
  (u.uZenith.value as THREE.Color).setHex(PLACE_SKY.zenith);
  farStars = shared.stars.geometry;
  dustStars = new THREE.BufferGeometry();
  for (const name in farStars.attributes) dustStars.setAttribute(name, farStars.attributes[name]);
  dustStars.setAttribute('position', new THREE.BufferAttribute(stardustPlaces(farStars.getAttribute('position').array), 3));
  return shared;
}

/** Fetches a place's sky ahead, so that the place opens with it. Resolves once it has loaded or failed. */
export const readyPlaceSky = (place: SkyPlace): Promise<void> => sky().painted.show(place);
/** False while a sky is on its way. */
export const placeSkySettled = (): boolean => shared === null || shared.painted.settled;
/** The sky that has loaded, to be uploaded before anyone looks. */
export const placeSkyPicture = (): THREE.CubeTexture | null => shared?.painted.uniforms.uSky.value ?? null;
/** Lets go of a sky that was fetched ahead and is not needed after all. Not while its place is open. */
export const releasePlaceSky = (): void => void shared?.painted.show(null);

export function createPlaceSky(place: SkyPlace): PlaceSky {
  const s = sky();
  void s.painted.show(place);
  // Fetched ahead, it is there from the first frame; one that is still loading comes up softly.
  s.painted.finish();
  s.setLights(LIGHTS[place].starFloorY, LIGHTS[place].moon);
  s.setFront(ALL_LIT);
  s.stars.geometry = place === 'prologue' ? dustStars : farStars;
  s.group.visible = true;
  return {
    group: s.group,
    update: (nowSec, reducedMotion) => s.update(nowSec, reducedMotion),
    get settled() {
      return s.painted.settled;
    },
    finish: () => s.painted.finish(),
    setFront: (front) => s.setFront(front),
    dispose: () => {
      s.setFront(ALL_LIT);
      s.group.removeFromParent();
      // A place that has already taken the sky over keeps its own picture.
      if (s.painted.id === place) void s.painted.show(null);
    },
  };
}

/** Meshes sharing the place sky's geometry and materials, for the prewarm to compile and upload. */
export function placeSkyStandIns(): THREE.Object3D[] {
  const s = sky();
  return [
    new THREE.Mesh(s.dome.geometry, s.dome.material),
    new THREE.Points(farStars, s.stars.material),
    new THREE.Points(dustStars, s.stars.material),
    instancedStandIn(s.art.geometry, s.art.material, true),
  ];
}
