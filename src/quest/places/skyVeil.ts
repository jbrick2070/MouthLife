// When a place's painted sky is fetched, put on the GPU and let go. The player never sees a place without its
// sky, and no visible frame waits for its 25 MB: that happens behind the cards that lead to Home or, when
// nothing led there (Home after the opening, the opening from Home), behind the dark the place then opens in.
// A city that is travelled to opens in the dark too, until its own sky is up.

import type * as THREE from 'three';
import type { OverlayMode } from '../panel/overlayController';
import type { RecenterFade } from '../sessionLife';
import type { PaintedSky } from '../stage/paintedSky';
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

/** How long a city may be kept dark for its sky (seconds), as Home is. */
const CITY_SKY_WAIT_SEC = 1.5;

/** Keeps a city that has just been mounted dark until its painted sky is up. One that takes longer fades in later. */
export class CitySkyVeil {
  private leftSec = 0;

  /** `pictures`: the sky's cube and the street's small copy, once loaded. */
  constructor(
    private readonly sky: Pick<PaintedSky, 'settled' | 'finish'>,
    private readonly pictures: () => readonly (THREE.CubeTexture | null)[],
    private readonly veil: RecenterFade,
    private readonly upload: UploadSky,
  ) {}

  /** A city has just been mounted and its sky asked for. `inView`: a headset shows it, and not over the real room. */
  open(inView: boolean): void {
    this.leftSec = inView && !this.sky.settled ? CITY_SKY_WAIT_SEC : 0;
    if (this.leftSec > 0) this.veil.trigger();
  }

  /** True while the city is to be kept dark. */
  get awaitsSky(): boolean {
    return this.leftSec > 0;
  }

  /** Once a frame while the city is drawn, before the veil's own step. */
  step(dt: number): void {
    if (this.leftSec <= 0) return;
    if (!this.sky.settled) {
      this.leftSec = Math.max(0, this.leftSec - Math.max(0, dt));
      return;
    }
    this.leftSec = 0;
    // The veil may have been lifted by another place in between: then the sky comes up softly.
    if (this.veil.level < 1) return;
    for (const picture of this.pictures()) if (picture) this.upload(picture);
    this.sky.finish();
  }
}
