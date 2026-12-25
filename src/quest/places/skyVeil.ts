// When a place's painted sky is fetched, put on the GPU and let go. The player never sees a place without its
// sky, and no visible frame waits for its 25 MB: that happens behind the cards that lead to Home or, when
// nothing led there (Home after the opening, the opening from Home), behind the dark the place then opens in.

import type * as THREE from 'three';
import type { OverlayMode } from '../panel/overlayController';
import type { RecenterFade } from '../sessionLife';
import { placeSkyPicture, readyPlaceSky, releasePlaceSky, type SkyPlace } from './placeSky';

/** Puts a picture on the GPU now. */
export type UploadSky = (picture: THREE.CubeTexture) => void;

function fetchSky(place: SkyPlace, upload: UploadSky): void {
  void readyPlaceSky(place).then(() => {
    const picture = placeSkyPicture();
    if (picture) upload(picture);
  });
}

/** A card opened, changed or closed while no place is open: Pause and the report can lead Home. */
export function homeSkyForCard(card: OverlayMode, presenting: boolean, upload: UploadSky): void {
  if (card === 'none') releasePlaceSky();
  else if (presenting && (card === 'pause' || card === 'victory')) fetchSky('home', upload);
}

/** A place has just opened. If its sky is still to come it opens in the dark, and main.ts keeps it so while it `awaitsSky`. */
export function skyOnOpening(place: SkyPlace, world: { readonly awaitsSky: boolean }, veil: RecenterFade, upload: UploadSky): void {
  if (!world.awaitsSky) return;
  veil.trigger();
  fetchSky(place, upload);
}
