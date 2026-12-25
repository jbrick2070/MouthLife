// The night sky round Home and the prologue: the cab's own sky (the same programs, so none is new),
// with stars all the way round, since there is no floor to hide the lower half, and each place's own
// painted sky behind them. One sky, made once and kept; only one place shows it at a time.

import * as THREE from 'three';
import { buildCabSky, type CabSky } from '../stage/cabSky';
import { instancedStandIn } from '../stage/prewarm';

export const PLACE_SKY = { horizon: 0x0b2447, mid: 0x071630, zenith: 0x030817, starFloorY: -1, starCount: 2200, starScale: 1.7 } as const;

/** Which lights each place's sky has. Home hangs over the night side of the Earth, whose edge is 20 degrees down; the prologue is long before there was a moon. */
const LIGHTS = { home: { starFloorY: -0.325, moon: true }, prologue: { starFloorY: -1, moon: false } } as const;

export interface PlaceSky {
  /** Add this at the place's anchor; hide it in passthrough. */
  readonly group: THREE.Group;
  /** The aurora's drift and the twinkles, both still under Reduce Motion. */
  update(nowSec: number, reducedMotion: boolean): void;
  /** Takes the sky out of its place (it is kept for the next one). */
  dispose(): void;
}

let shared: CabSky | null = null;

function sky(): CabSky {
  if (shared) return shared;
  shared = buildCabSky(undefined, { starFloorY: PLACE_SKY.starFloorY, starCount: PLACE_SKY.starCount, starScale: PLACE_SKY.starScale });
  const u = shared.dome.material.uniforms;
  (u.uHorizon.value as THREE.Color).setHex(PLACE_SKY.horizon);
  (u.uMid.value as THREE.Color).setHex(PLACE_SKY.mid);
  (u.uZenith.value as THREE.Color).setHex(PLACE_SKY.zenith);
  return shared;
}

export function createPlaceSky(place: 'home' | 'prologue'): PlaceSky {
  const s = sky();
  void s.painted.show(place);
  s.setLights(LIGHTS[place].starFloorY, LIGHTS[place].moon);
  s.group.visible = true;
  return {
    group: s.group,
    update: (nowSec, reducedMotion) => s.update(nowSec, reducedMotion),
    dispose: () => {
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
    new THREE.Points(s.stars.geometry, s.stars.material),
    instancedStandIn(s.art.geometry, s.art.material, true),
  ];
}
