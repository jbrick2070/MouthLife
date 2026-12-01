/**
 * Home's two actions, brushing first (the owner, 28 November, on a real iPhone: "Can we make it
 * bigger than Toronto? I want to emphasize brushing."). The 2-Minute Brush is the big mint button;
 * the city's Dive sits under it as a smaller outlined one, with More at the end of its row. Where
 * there is room for both side by side (a phone on its side with a wide deck, a desktop window),
 * Brush takes two thirds.
 *
 * Pure, the same numbers and rules as its Swift twin `HomeDeck.swift`; `tests/homeDeck.test.ts`
 * has the same cases as `HomeDeckTests`. The page applies the sizes in `main.css` (CSS pixels).
 */

/** The brush button's least height. */
export const HOME_BRUSH_MIN_HEIGHT = 64;
/** The city button's least height: still an easy tap. */
export const HOME_CITY_MIN_HEIGHT = 48;
/** The brush button's icon and its two lines. */
export const HOME_BRUSH_ICON_SIZE = 20;
export const HOME_BRUSH_HEADLINE_SIZE = 20;
export const HOME_BRUSH_DETAIL_SIZE = 13;
/** The city button's name and its campaign count ("1/5"). */
export const HOME_CITY_NAME_SIZE = 16;
export const HOME_CITY_COUNT_SIZE = 12;
/** Brush and the city side by side once the two buttons together have this much width (after the gaps and More). */
export const HOME_SIDE_BY_SIDE_MIN_WIDTH = 480;
/** Side by side, Brush is twice as wide as the city. */
export const HOME_BRUSH_SHARE = 2 / 3;

/** Whether the two buttons go side by side, given the width they share. */
export function homeDeckIsSideBySide(buttonsWidth: number): boolean {
  return Number.isFinite(buttonsWidth) && buttonsWidth >= HOME_SIDE_BY_SIDE_MIN_WIDTH;
}

/** Side by side: the brush's and the city's widths out of the width they share. */
export function homeDeckSideBySideWidths(buttonsWidth: number): { brush: number; city: number } {
  const total = Math.max(0, buttonsWidth);
  const brush = Math.floor(total * HOME_BRUSH_SHARE);
  return { brush, city: total - brush };
}

/**
 * Where the label's first line ends: the bullet of the Latin scripts and Korean, the katakana middle
 * dot of Japanese ("・"), the middle dot of Chinese and Korean ("·").
 */
export const HOME_LABEL_SEPARATORS: readonly string[] = ['•', '・', '·'];

export interface HomeBrushLabelLines {
  headline: string;
  /** The second line; null when the label has no separator. */
  detail: string | null;
}

/**
 * The brush button's two lines, from its existing translated label split at its first separator:
 * "2-Min Brush" over "Floss" (or "Floss • Rinse" with the rinse on). Nothing new to translate. A label
 * without a separator is all headline.
 */
export function homeBrushLabelLines(label: string): HomeBrushLabelLines {
  const whole = label.trim();
  const chars = Array.from(whole);
  const at = chars.findIndex((c) => HOME_LABEL_SEPARATORS.includes(c));
  if (at < 0) return { headline: whole, detail: null };
  const head = chars.slice(0, at).join('').trim();
  const tail = chars.slice(at + 1).join('').trim();
  if (!head || !tail) return { headline: whole, detail: null };
  return { headline: head, detail: tail };
}
