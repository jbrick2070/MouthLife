/**
 * What a finished brush says on Home, as a card: bigger than the status pill and up for longer
 * (the owner, 28 November, on build 5: the message was small and gone before a screenshot). The
 * words are the pill's own, already translated; the card only lays them out: the emoji they start
 * with, large in front, then the headline, then the part after " • " as a smaller second line.
 * No new text, so nothing to translate (every language keeps the emoji and the " • ").
 *
 * Pure, the same numbers and rules as its Swift twin `BrushResultCard.swift`;
 * `tests/brushResultCard.test.ts` has the same cases as `BrushResultCardTests`.
 */

/** Seconds the card stays up unless tapped away (native's toast stayed 3.2 s). */
export const BRUSH_RESULT_HOLD_SEC = 8;
/** Where a message splits into its headline and its second line. */
export const BRUSH_RESULT_SEPARATOR = ' • ';

export interface BrushResultParts {
  /** The whole message (what a screen reader reads). */
  text: string;
  /** The emoji in front: the first word, when it has no letters or digits; null otherwise. */
  icon: string | null;
  headline: string;
  /** What follows the first " • "; null when there is no break. */
  detail: string | null;
}

/** Letters and digits by Unicode category, as the Swift twin checks them. */
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

export function brushResultParts(text: string): BrushResultParts {
  const whole = text.trim();
  let rest = whole;
  let icon: string | null = null;
  const space = whole.indexOf(' ');
  if (space >= 0) {
    const first = whole.slice(0, space);
    const after = whole.slice(space).trim();
    if (first && after && !LETTER_OR_DIGIT.test(first)) {
      icon = first;
      rest = after;
    }
  }
  const sep = rest.indexOf(BRUSH_RESULT_SEPARATOR);
  if (sep >= 0) {
    const head = rest.slice(0, sep).trim();
    const tail = rest.slice(sep + BRUSH_RESULT_SEPARATOR.length).trim();
    if (head && tail) return { text: whole, icon, headline: head, detail: tail };
  }
  return { text: whole, icon, headline: rest, detail: null };
}
