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

import { BRUSH_ALONG_STAGE_WAIT_SEC } from './gameConfig';

/** Seconds the card stays up unless tapped away (native's toast stayed 3.2 s). */
export const BRUSH_RESULT_HOLD_SEC = 8;
/**
 * Seconds a card's "Start Flossing" stays on offer after its brush ended: as long as the floss
 * Start card waits (`BRUSH_ALONG_STAGE_WAIT_SEC`). Past that the card is put away, so a brush long
 * over (the page left in the background, a Watch brush arriving late) cannot start a floss.
 */
export const BRUSH_RESULT_FLOSS_OFFER_SEC = BRUSH_ALONG_STAGE_WAIT_SEC;

/** Whether a brush that ended at `endedAtMs` may still offer floss at `nowMs` (Swift twin: `BrushResultCard.flossOfferOpen`). */
export function brushResultFlossOfferOpen(endedAtMs: number, nowMs: number): boolean {
  const age = nowMs - endedAtMs;
  return age >= 0 && age < BRUSH_RESULT_FLOSS_OFFER_SEC * 1000;
}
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

/**
 * Whether a finished brush's card offers "Start Flossing" under its words (Swift twin:
 * `BrushResultCard.invitesFloss`): a "good try" (stopped before its 2 minutes) that never reached
 * floss. Not after a full brush (floss was already offered on the brush screen), nor after floss
 * done, started or skipped there. Only a brush's own card can carry it (`showBrushResult`), it
 * belongs to that one brush and is never stored. Such a card stays up until tapped or used.
 */
export function brushResultInvitesFloss(brush: { fullBrush: boolean; flossDone: boolean; flossStarted: boolean }): boolean {
  return !brush.fullBrush && !brush.flossDone && !brush.flossStarted;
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
