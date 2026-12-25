// Test hooks only: the dash goal line's glyph sizes as drawn (the 14 mm Latin / 18 mm CJK rule,
// docs/quest-cockpit.md §1). The rule is about what the eye sees, for letters 0.75 m away; the dash stands
// further out, so every millimetre here is the size that looks the same at 0.75 m. Referenced only from
// main.ts's TEST_HOOKS code, so the shipping build leaves it out.

import { DASH, DASH_TEXT_BOX } from './DashPanel';
import { PANEL_FONT } from './WorldPanel';
import type { DashTextFit } from './panelModel';

/** The distance the letter sizes are ruled at, metres. */
const RULED_AT_M = 0.75;

export interface GlyphMetrics {
  /** The goal line's size, pixels, and the canvas's pixels per metre (as seen from 0.75 m). */
  fontPx: number;
  pxPerMetre: number;
  /** The Latin cap height ("H") and a CJK glyph's height ("漢") at that size, millimetres. */
  capMm: number;
  cjkMm: number;
  /** Each drawn line's inked rows on the canvas (top and bottom pixel, inclusive), as drawn. */
  inkRows: { top: number; bottom: number }[];
}

/** The goal line's glyph sizes on the dash canvas `g`, at the fitted size `fit`. */
export function glyphMetrics(g: CanvasRenderingContext2D, fit: DashTextFit): GlyphMetrics {
  g.save();
  g.font = `600 ${fit.fontPx}px ${PANEL_FONT}`;
  // Measured from the alphabetic baseline: the cap height is the ascent of "H" above it.
  g.textBaseline = 'alphabetic';
  const pxPerMetre = (DASH.px / DASH.width) * (DASH.distance / RULED_AT_M);
  const h = g.measureText('H');
  const k = g.measureText('漢');
  g.restore();
  // Inked rows of the drawn goal lines: rows inside the text box with a near-white text pixel.
  const data = g.getImageData(DASH_TEXT_BOX.x, DASH_TEXT_BOX.y, DASH_TEXT_BOX.w, DASH_TEXT_BOX.h).data;
  const lineH = fit.fontPx * 1.2;
  const top0 = DASH_TEXT_BOX.h / 2 - (lineH * (fit.lines.length - 1)) / 2;
  const inkRows = fit.lines.map((_l, i) => {
    const lo = Math.max(0, Math.floor(top0 + i * lineH - lineH / 2));
    const hi = Math.min(DASH_TEXT_BOX.h - 1, Math.ceil(top0 + i * lineH + lineH / 2));
    let top = -1;
    let bottom = -1;
    for (let y = lo; y <= hi; y++) {
      for (let x = 0; x < DASH_TEXT_BOX.w; x++) {
        const j = (y * DASH_TEXT_BOX.w + x) * 4;
        if (data[j] > 200 && data[j + 1] > 200 && data[j + 2] > 200) {
          if (top < 0) top = y;
          bottom = y;
          break;
        }
      }
    }
    return { top: top + DASH_TEXT_BOX.y, bottom: bottom + DASH_TEXT_BOX.y };
  });
  return {
    fontPx: fit.fontPx,
    pxPerMetre,
    capMm: (h.actualBoundingBoxAscent / pxPerMetre) * 1000,
    cjkMm: ((k.actualBoundingBoxAscent + k.actualBoundingBoxDescent) / pxPerMetre) * 1000,
    inkRows,
  };
}
