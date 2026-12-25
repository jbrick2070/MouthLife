// A picture one of the cab's effects is drawn with (docs/vr-assets.md): one texture for the app, loaded
// before play, shared by every city and never disposed. A failed load is reported and never thrown: the effect
// then keeps its plain look, and a fresh warm-up asks again.
import * as THREE from 'three';

export type PictureDecoder = (bytes: ArrayBuffer) => Promise<ImageBitmap>;
const defaultDecoder: PictureDecoder | null =
  typeof createImageBitmap === 'function'
    ? (bytes) => createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    : null;

const fetchBytes = async (url: string): Promise<ArrayBuffer> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.arrayBuffer();
};

export class EffectPicture {
  readonly texture = new THREE.Texture();
  private done = false;
  private loading: Promise<void> | null = null;

  constructor(
    readonly url: string,
    name: string,
  ) {
    const t = this.texture;
    t.name = name;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    // An ImageBitmap is never flipped: the picture's top row is at 0.
    t.flipY = false;
  }

  /** Whether the load has finished, with the picture or without it (a platform that cannot decode one has nothing to wait for). */
  get settled(): boolean {
    return this.done || defaultDecoder === null;
  }

  /** The loaded picture, or null without it. */
  get loaded(): THREE.Texture | null {
    return this.texture.image ? this.texture : null;
  }

  /** Loads the picture once. Never rejects. */
  load(fetcher: (url: string) => Promise<ArrayBuffer> = fetchBytes, decode: PictureDecoder | null = defaultDecoder): Promise<void> {
    this.loading ??= (async () => {
      try {
        if (!decode) throw new Error('this platform cannot decode pictures');
        this.texture.image = await decode(await fetcher(this.url));
        this.texture.needsUpdate = true;
      } catch (err) {
        console.warn(`${this.texture.name} did not load; the effect keeps its plain look.`, err);
      } finally {
        this.done = true;
      }
    })();
    return this.loading;
  }

  /** For a fresh warm-up: a load that ended without the picture is forgotten, so `load` asks again. */
  retry(): void {
    if (!this.done || this.texture.image) return;
    this.done = false;
    this.loading = null;
  }

  /** Test-only: forgets the load, as in a fresh app. */
  resetForTest(): void {
    this.done = false;
    this.loading = null;
    (this.texture.image as ImageBitmap | null)?.close?.();
    this.texture.image = null;
  }
}
