/**
 * The way from the web game to the VR edition, which the website publishes next to it at `vr/`.
 *
 * Home shows the link only in the website build (VITE_VR_PAGE, set by scripts/build-pages.mjs; the
 * Windows and Android packages have no VR page) and only once the browser has said that it can start
 * an immersive VR session. Everyone else sees Home exactly as before.
 */

interface XrSupport {
  isSessionSupported(mode: 'immersive-vr'): Promise<boolean>;
}

export const VR_PAGE_PUBLISHED = import.meta.env.VITE_VR_PAGE === '1';

let headsetFound = false;

/** Asks the browser once whether it can start VR; `onFound` runs only if it can. */
export async function findHeadset(
  onFound: () => void,
  xr: XrSupport | undefined = (navigator as Navigator & { xr?: XrSupport }).xr,
  published = VR_PAGE_PUBLISHED
): Promise<void> {
  if (!published || headsetFound || !xr) return;
  try {
    if (!(await xr.isSessionSupported('immersive-vr'))) return;
  } catch {
    return; // the browser refuses to say (a permissions policy): no headset can be used here
  }
  headsetFound = true;
  onFound();
}

export function vrLinkHtml(found = headsetFound): string {
  return found ? `<a id="link-play-vr" class="btn btn-sm" href="./vr/">Play in VR</a>` : '';
}
