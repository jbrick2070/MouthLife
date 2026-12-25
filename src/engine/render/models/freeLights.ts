/**
 * Which of a drawing's lights hang free (a lamp's bulb, a searchlight's beam) and which lie on a building (a
 * window). A window that is still off is a dark window; a free light that is off was a dark wedge in the sky.
 */
import type { SkylinePiece } from '../../../config/citySkylineGeometry';

/** Below this level a free light is not drawn yet (its night level is 0.06). */
export const FREE_LIGHT_FROM = 0.12;

function inTriangle(px: number, py: number, t: readonly number[], i: number): boolean {
  const side = (ax: number, ay: number, bx: number, by: number): number => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const a = side(t[i], t[i + 1], t[i + 2], t[i + 3]);
  const b = side(t[i + 2], t[i + 3], t[i + 4], t[i + 5]);
  const c = side(t[i + 4], t[i + 5], t[i], t[i + 1]);
  return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
}

/** Whether most of light `piece` has none of the drawing's solid pieces behind it. */
export function isFreeLight(piece: Readonly<SkylinePiece>, drawing: readonly SkylinePiece[]): boolean {
  if (!piece.light) return false;
  const solid = drawing.filter((p) => !p.light && p.order < piece.order);
  let covered = 0;
  let all = 0;
  const t = piece.tris;
  for (let i = 0; i + 5 < t.length; i += 6) {
    const x = (t[i] + t[i + 2] + t[i + 4]) / 3;
    const y = (t[i + 1] + t[i + 3] + t[i + 5]) / 3;
    all++;
    if (solid.some((p) => p.tris.some((_, j) => j % 6 === 0 && inTriangle(x, y, p.tris, j)))) covered++;
  }
  return covered * 2 < all;
}
