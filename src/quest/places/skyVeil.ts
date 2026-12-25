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

export interface HomeSkyDeps {
  /** The card that is open now. */
  readonly card: () => OverlayMode;
  readonly presenting: () => boolean;
  /** False while a place is open, and until the first session has opened its own: their skies are not touched. */
  readonly inCity: () => boolean;
  readonly upload: UploadSky;
}

/** Home's sky while the city is played: there while a card is open that can lead Home (Pause, the report), and let go when it closes. */
export class HomeSky {
  private opening = false;

  constructor(private readonly deps: HomeSkyDeps) {}

  /** A card opened, changed or closed. */
  sync(): void {
    if (this.opening || !this.deps.inCity()) return;
    const card = this.deps.card();
    if (card === 'none') releasePlaceSky();
    else if (this.deps.presenting() && (card === 'pause' || card === 'victory')) fetchSky('home', this.deps.upload);
  }

  /** Runs `open`, which opens Home: the card that closes on the way there does not let the sky go. Without Home it does. */
  whileOpening(open: () => boolean): boolean {
    let ok = false;
    this.opening = true;
    try {
      ok = open();
    } finally {
      this.opening = false;
      if (!ok) this.sync();
    }
    return ok;
  }
}

/** A place has just opened. If its sky is still to come it opens in the dark, and main.ts keeps it so while it `awaitsSky`. */
export function skyOnOpening(place: SkyPlace, world: { readonly awaitsSky: boolean }, veil: RecenterFade, upload: UploadSky): void {
  if (!world.awaitsSky) return;
  veil.trigger();
  fetchSky(place, upload);
}
