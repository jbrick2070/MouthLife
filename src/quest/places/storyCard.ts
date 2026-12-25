// The opening's story card: how large its texts are and where they stand.
//
// All four pages share one size of type, the largest at which the longest of them still fits in the
// player's language, measured with the headset's own font. The text stands in the middle of the space
// between the title and the buttons.

import { vrT, vrTextKey } from '../i18n/vrText';
import { UI_TYPE, wrapTextNoCut, type TextMeasureFn } from '../panel/uiKit';
import { PROLOGUE_SAMPLES, prologueBeats, prologueBody } from './prologueModel';

/** The card's canvas, and the row its buttons stand in. */
export const STORY_CARD = { w: 896, h: 548, buttonsY0: 444, buttonsY1: 520 } as const;

/** The title: its top edge, its size, and the size below which it takes a second line instead. */
const TITLE = { y: 80, w: 808, px: 40, twoLinesBelowPx: 36, weight: 800, leading: 1.15 } as const;
/** The text: at most a title's full size, with open lines, and this much room above and below it. */
const BODY = { w: 784, maxPx: TITLE.px, weight: 600, leading: 1.3, clear: 18 } as const;
/** The sample's name on the second page: the space above it and below it. */
const SAMPLE = { above: 22, below: 12, weight: 800, minPx: 26 } as const;

/** Lines of one size, one under the other; `y` is the middle of the first. */
export interface StoryText {
  readonly lines: readonly string[];
  readonly px: number;
  readonly weight: number;
  readonly lead: number;
  readonly y: number;
  readonly color: string;
}

const heightOf = (lines: number, px: number): number => (lines - 1) * Math.round(px * BODY.leading) + px;

/** Stands for the space French sets before `:`, `!` and `?` while the lines are made, so that no line begins with one of them. */
const GLUE = '\uE000';
const unglued = (s: string): string => s.split(GLUE).join(' ');

/** The text in lines of at most `w`. */
function linesOf(text: string, px: number, weight: number, w: number, measure: TextMeasureFn): string[] {
  return wrapTextNoCut(text.replace(/ (?=[:;!?»])/g, GLUE), w, (s) => measure(unglued(s), px, weight)).map(unglued);
}

/** Chinese and Japanese, which are written without spaces and break anywhere. */
const UNSPACED = /[\u3040-\u30ff\u3400-\u9fff]/;

/** The text in as few lines as fit, evened out so that no word is left alone in the last one. */
function evenLines(text: string, px: number, weight: number, w: number, measure: TextMeasureFn): string[] {
  let best = linesOf(text, px, weight, w, measure);
  let lo = w / 2;
  let hi = w;
  while (hi - lo > 8) {
    const mid = (lo + hi) / 2;
    const lines = linesOf(text, px, weight, mid, measure);
    // A narrower line must not cut a word that was whole.
    if (lines.length === best.length && (UNSPACED.test(text) || lines.join(' ') === best.join(' '))) {
      best = lines;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return best;
}

const sampleName = (i: number): string => {
  const s = PROLOGUE_SAMPLES[i];
  return `${vrT(s.name)} (${s.hardness} • ${s.formula})`;
};

/** On one line if it fits a little smaller, else on two at the largest size that takes two. */
function titleOf(page: number, measure: TextMeasureFn): StoryText {
  const { w, weight } = TITLE;
  const title = vrT(prologueBeats()[page].title);
  const count = (px: number): number => linesOf(title, px, weight, w, measure).length;
  let px: number = TITLE.px;
  while (px > TITLE.twoLinesBelowPx && count(px) > 1) px--;
  if (count(px) > 1) {
    px = TITLE.px;
    while (px > UI_TYPE.floor && count(px) > 2) px--;
  }
  return { lines: evenLines(title, px, weight, w, measure), px, weight, lead: Math.round(px * TITLE.leading), y: TITLE.y + px / 2, color: '#f8fafc' };
}

/** The free space for a page's text, between its title and the buttons. */
function spaceUnder(title: StoryText): { readonly y0: number; readonly y1: number } {
  return { y0: title.y + (title.lines.length - 1) * title.lead + title.px / 2 + BODY.clear, y1: STORY_CARD.buttonsY0 - BODY.clear };
}

/** How high a page's text is at this size; on the second page with the longest of the samples' notes, so that choosing another moves nothing. */
function textHeight(page: number, px: number, measure: TextMeasureFn): number {
  const lines = (text: string): number => linesOf(text, px, BODY.weight, BODY.w, measure).length;
  const body = heightOf(lines(prologueBody(page)), px);
  if (page !== 1) return body;
  return body + SAMPLE.above + px + SAMPLE.below + heightOf(Math.max(...PROLOGUE_SAMPLES.map((s) => lines(vrT(s.note)))), px);
}

const sizes = new WeakMap<TextMeasureFn, { readonly language: string; readonly px: number }>();

/** The one size for all pages in the player's language, worked out once for each. */
function typeSize(measure: TextMeasureFn): number {
  const known = sizes.get(measure);
  if (known?.language === vrTextKey()) return known.px;
  const pages = prologueBeats().map((_, page) => {
    const { y0, y1 } = spaceUnder(titleOf(page, measure));
    return { page, h: y1 - y0 };
  });
  let px: number = BODY.maxPx;
  while (px > UI_TYPE.floor && pages.some(({ page, h }) => textHeight(page, px, measure) > h)) px--;
  sizes.set(measure, { language: vrTextKey(), px });
  return px;
}

/** Everything the page says between its number and its buttons. */
export function layoutStoryCard(page: number, sample: number, measure: TextMeasureFn): StoryText[] {
  const title = titleOf(page, measure);
  const px = typeSize(measure);
  const { y0, y1 } = spaceUnder(title);
  const lead = Math.round(px * BODY.leading);
  const block = (text: string, y: number, color: string): StoryText => ({
    lines: evenLines(text, px, BODY.weight, BODY.w, measure), px, weight: BODY.weight, lead, y, color,
  });
  const body = block(prologueBody(page), (y0 + y1 - textHeight(page, px, measure)) / 2 + px / 2, '#cbd5e1');
  if (page !== 1) return [title, body];

  // One size for all five names, so that it does not change from sample to sample.
  const widest = Math.max(...PROLOGUE_SAMPLES.map((_, i) => measure(sampleName(i), px, SAMPLE.weight)));
  const namePx = Math.max(SAMPLE.minPx, Math.min(px, Math.floor((px * BODY.w) / widest)));
  const nameY = body.y + (body.lines.length - 1) * lead + px + SAMPLE.above;
  const name: StoryText = { lines: [sampleName(sample)], px: namePx, weight: SAMPLE.weight, lead, y: nameY, color: '#facc15' };
  return [title, body, name, block(vrT(PROLOGUE_SAMPLES[sample].note), nameY + px + SAMPLE.below, '#e2e8f0')];
}
