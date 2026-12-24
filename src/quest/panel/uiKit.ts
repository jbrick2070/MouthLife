// Shared typography, spacing, WCAG-verified dark-glass colour palettes, button/pill primitives,
// and non-truncating text layout (`fitText`) for Quest VR cockpit overlay cards (Sprint C1).
// Pure helpers work without a DOM so unit tests can measure every language at 1.4x with a stub
// measure, while browser checks run the exact same layout through real 2D canvas `measureText`.

import type { TextSizePref } from '../comfortPrefs';
import { PANEL_FONT, panelText, roundRect } from './WorldPanel';

export { PANEL_FONT, roundRect };

/** Standard Quest VR cockpit card canvas resolution (about 1.24 m x 0.88 m in world space). */
export const UI_CARD = {
  px: 1536,
  py: 1088,
  padX: 60,
  padY: 36,
  shellInset: 12,
  shellRadius: 44,
} as const;

/**
 * Base type scale on a 1536 x 1088 card before multiplying by `textSize` (1 | 1.2 | 1.4).
 * Smallest text on any card is 32 px (~14 mm at 1 m); body is 38 px; titles are 60 px or more.
 */
export const UI_TYPE = {
  floor: 32,
  small: 32,
  body: 38,
  button: 40,
  value: 44,
  heading: 48,
  title: 64,
  hero: 78,
} as const;

/**
 * The least height of a text box that holds two lines at the 32 px floor (32 px and a 36 px step).
 * A label that may wrap in some language is given at least this; a pill adds its own 8 px.
 */
export const UI_TWO_LINE_H = UI_TYPE.floor + Math.round(UI_TYPE.floor * 1.13);
/** The same for three lines. */
export const UI_THREE_LINE_H = UI_TYPE.floor + 2 * Math.round(UI_TYPE.floor * 1.13);

/** Button geometry rules across all VR cards: at least 96 px high with at least 16 px between buttons. */
export const UI_BUTTON = {
  minHeight: 96,
  minWidth: 96,
  minGap: 16,
  radius: 26,
  idleBorderPx: 3,
  focusBorderPx: 6,
} as const;

export interface UiRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ScaledUiType {
  readonly textSize: TextSizePref;
  readonly floor: number;
  readonly small: number;
  readonly body: number;
  readonly button: number;
  readonly value: number;
  readonly heading: number;
  readonly title: number;
  readonly hero: number;
}

/** Multiplies a base card font size by `textSize`, never returning less than the 32 px floor. */
export function scaleUiPx(basePx: number, textSize: TextSizePref = 1): number {
  return Math.max(UI_TYPE.floor, Math.round(basePx * textSize));
}

/** Returns all card type tokens scaled by `textSize`. */
export function getScaledUiType(textSize: TextSizePref = 1): ScaledUiType {
  return {
    textSize,
    floor: UI_TYPE.floor,
    small: scaleUiPx(UI_TYPE.small, textSize),
    body: scaleUiPx(UI_TYPE.body, textSize),
    button: scaleUiPx(UI_TYPE.button, textSize),
    value: scaleUiPx(UI_TYPE.value, textSize),
    heading: scaleUiPx(UI_TYPE.heading, textSize),
    title: scaleUiPx(UI_TYPE.title, textSize),
    hero: scaleUiPx(UI_TYPE.hero, textSize),
  };
}

// ---- Colour & WCAG 2.1 Contrast Verification ----

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** Parses `#rgb`, `#rrggbb`, `rgb(r,g,b)`, or `rgba(r,g,b,a)` into 0..255 RGB + 0..1 alpha. */
export function parseCssColor(css: string): RgbColor {
  const s = css.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const raw = hex[1];
    if (raw.length === 3) {
      return {
        r: parseInt(raw[0] + raw[0], 16),
        g: parseInt(raw[1] + raw[1], 16),
        b: parseInt(raw[2] + raw[2], 16),
        a: 1,
      };
    }
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
      a: 1,
    };
  }
  const fn = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(s);
  if (fn) {
    return {
      r: Math.max(0, Math.min(255, Number(fn[1]))),
      g: Math.max(0, Math.min(255, Number(fn[2]))),
      b: Math.max(0, Math.min(255, Number(fn[3]))),
      a: fn[4] !== undefined ? Math.max(0, Math.min(1, Number(fn[4]))) : 1,
    };
  }
  throw new Error(`Invalid CSS colour: ${css}`);
}

export function rgbToHex(c: { r: number; g: number; b: number }): string {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${ch(c.r)}${ch(c.g)}${ch(c.b)}`;
}

/** Alpha-composites `fg` over an opaque `bg` so translucent card surfaces report their true drawn RGB. */
export function compositeOver(fg: RgbColor | string, bg: RgbColor | string): RgbColor {
  const f = typeof fg === 'string' ? parseCssColor(fg) : fg;
  const b = typeof bg === 'string' ? parseCssColor(bg) : bg;
  const a = f.a;
  return {
    r: f.r * a + b.r * (1 - a),
    g: f.g * a + b.g * (1 - a),
    b: f.b * a + b.b * (1 - a),
    a: 1,
  };
}

/** WCAG 2.1 relative luminance for an opaque sRGB colour (0..1). */
export function relativeLuminance(color: RgbColor | string): number {
  const c = typeof color === 'string' ? parseCssColor(color) : color;
  const lin = (v255: number) => {
    const s = Math.max(0, Math.min(1, v255 / 255));
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** WCAG 2.1 contrast ratio (1..21) between a foreground and background colour. */
export function contrastRatio(fg: RgbColor | string, bg: RgbColor | string): number {
  const bgRgb = typeof bg === 'string' ? parseCssColor(bg) : bg;
  const fgParsed = typeof fg === 'string' ? parseCssColor(fg) : fg;
  const fgRgb = fgParsed.a < 1 ? compositeOver(fgParsed, bgRgb) : fgParsed;
  const l1 = relativeLuminance(fgRgb);
  const l2 = relativeLuminance(bgRgb);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/** Required WCAG contrast ratio: at least 4.5:1 normally, or 7:1 with `highContrast`. */
export function requiredContrastRatio(highContrast: boolean): number {
  return highContrast ? 7.0 : 4.5;
}

/**
 * Adjusts `fgCss` minimally toward white (on dark backgrounds) or black (on light backgrounds)
 * until its contrast against EVERY supplied background meets `minRatio`.
 */
export function ensureContrast(
  fgCss: string,
  backgrounds: readonly (RgbColor | string)[],
  minRatio: number,
): string {
  const base = parseCssColor(fgCss);
  const bgs = backgrounds.map((b) => (typeof b === 'string' ? parseCssColor(b) : b));
  const minAgainstAll = (cand: RgbColor) => Math.min(...bgs.map((b) => contrastRatio(cand, b)));
  if (minAgainstAll(base) >= minRatio) return rgbToHex(base);

  const avgBgLum = bgs.reduce((acc, b) => acc + relativeLuminance(b), 0) / Math.max(1, bgs.length);
  const target: RgbColor = avgBgLum < 0.35 ? { r: 255, g: 255, b: 255, a: 1 } : { r: 0, g: 0, b: 0, a: 1 };
  let lo = 0;
  let hi = 1;
  let best = target;
  const goal = minRatio + 0.04;
  for (let iter = 0; iter < 20; iter++) {
    const mid = (lo + hi) * 0.5;
    const cand: RgbColor = {
      r: base.r + (target.r - base.r) * mid,
      g: base.g + (target.g - base.g) * mid,
      b: base.b + (target.b - base.b) * mid,
      a: 1,
    };
    if (minAgainstAll(cand) >= goal) {
      best = cand;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return rgbToHex(best);
}

export interface UiPalette {
  readonly highContrast: boolean;
  readonly minContrast: number;
  readonly shellTop: string;
  readonly shellBottom: string;
  readonly shellBgRgb: RgbColor;
  readonly shellBorder: string;
  readonly innerRim: string;
  readonly washAlpha: number;
  readonly panelBg: string;
  readonly panelBgRgb: RgbColor;
  readonly panelBorder: string;
  readonly titleFg: string;
  readonly bodyFg: string;
  readonly mutedFg: string;
  readonly accentFg: string;
  readonly accentSecondaryFg: string;
  readonly primaryBg: string;
  readonly primaryFocusedBg: string;
  readonly primaryArmedDimBg: string;
  readonly primaryArmedDimFg: string;
  readonly primaryFg: string;
  readonly primaryBorder: string;
  readonly secondaryBg: string;
  readonly secondaryFocusedBg: string;
  readonly secondaryFg: string;
  readonly secondaryFocusedFg: string;
  readonly secondaryBorder: string;
  readonly secondaryFocusedBorder: string;
  readonly dangerBg: string;
  readonly dangerFocusedBg: string;
  readonly dangerFg: string;
  readonly dangerBorder: string;
  readonly pillBg: string;
  readonly pillBgRgb: RgbColor;
  readonly pillFg: string;
  readonly pillBorder: string;
  readonly accentPillBg: string;
  readonly accentPillBgRgb: RgbColor;
  readonly accentPillFg: string;
  readonly accentPillBorder: string;
}

const paletteCache = new Map<string, UiPalette>();
const PALETTE_CACHE_MAX = 64;

/**
 * Builds a dark-glass cockpit palette keyed to one city accent (`accentCss` + `secondaryCss`),
 * guaranteeing >= 4.5:1 contrast normally and >= 7:1 contrast when `highContrast` is enabled.
 * Cached by `(accentCss, secondaryCss, highContrast)`.
 */
export function getUiPalette(
  accentCss = '#5eead4',
  secondaryCss = '#67e8f9',
  highContrast = false,
): UiPalette {
  const cacheKey = `${accentCss}\0${secondaryCss}\0${highContrast ? 1 : 0}`;
  const cached = paletteCache.get(cacheKey);
  if (cached) return cached;
  const minC = requiredContrastRatio(highContrast);
  const shellTop = highContrast ? 'rgba(3, 8, 18, 0.98)' : 'rgba(8, 22, 46, 0.95)';
  const shellBottom = highContrast ? 'rgba(1, 4, 10, 0.99)' : 'rgba(4, 12, 26, 0.97)';
  const shellBgRgb = compositeOver(shellTop, '#050b16');

  const panelBg = highContrast ? 'rgba(5, 13, 28, 0.98)' : 'rgba(12, 30, 58, 0.93)';
  const panelBgRgb = compositeOver(panelBg, shellBgRgb);
  const textBgs = [shellBgRgb, panelBgRgb];

  const shellBorder = ensureContrast(accentCss, [shellBgRgb], highContrast ? 7.0 : 3.5);
  const innerRim = highContrast ? 'rgba(226, 232, 240, 0.55)' : 'rgba(148, 163, 184, 0.28)';

  const titleFg = ensureContrast('#ffffff', textBgs, minC);
  const bodyFg = ensureContrast(highContrast ? '#f8fafc' : '#e2e8f0', textBgs, minC);
  const mutedFg = ensureContrast(highContrast ? '#e2e8f0' : '#94a3b8', textBgs, minC);
  const accentFg = ensureContrast(accentCss, textBgs, minC);
  const accentSecondaryFg = ensureContrast(secondaryCss, textBgs, minC);

  const primaryBase = ensureContrast(accentCss, ['#090d16'], Math.max(minC, 7.5));
  const primaryFocusedBg = ensureContrast('#fef08a', ['#090d16'], Math.max(minC, 8.5));
  const primaryFg = ensureContrast('#0b101b', [primaryBase, primaryFocusedBg], minC);
  const primaryArmedDimBg = highContrast ? 'rgba(30, 41, 59, 0.96)' : 'rgba(24, 44, 74, 0.92)';
  const primaryArmedDimRgb = compositeOver(primaryArmedDimBg, shellBgRgb);
  const primaryArmedDimFg = ensureContrast('#fde68a', [primaryArmedDimRgb], minC);

  const secondaryBg = highContrast ? 'rgba(6, 16, 34, 0.98)' : 'rgba(18, 40, 74, 0.94)';
  const secondaryFocusedBg = highContrast ? 'rgba(14, 38, 68, 0.98)' : 'rgba(26, 62, 104, 0.95)';
  const secIdleRgb = compositeOver(secondaryBg, shellBgRgb);
  const secFocusRgb = compositeOver(secondaryFocusedBg, shellBgRgb);
  const secondaryFg = ensureContrast(highContrast ? '#ffffff' : '#f1f5f9', [secIdleRgb], minC);
  const secondaryFocusedFg = ensureContrast('#ffffff', [secFocusRgb], minC);

  const dangerBg = highContrast ? 'rgba(68, 12, 24, 0.98)' : 'rgba(88, 20, 36, 0.94)';
  const dangerFocusedBg = highContrast ? 'rgba(96, 18, 34, 0.99)' : 'rgba(118, 26, 48, 0.96)';
  const dangerIdleRgb = compositeOver(dangerBg, shellBgRgb);
  const dangerFocusRgb = compositeOver(dangerFocusedBg, shellBgRgb);
  const dangerFg = ensureContrast('#ffe4e6', [dangerIdleRgb, dangerFocusRgb], minC);
  const dangerBorder = ensureContrast('#fda4af', [dangerIdleRgb, dangerFocusRgb], highContrast ? 7.0 : 4.5);

  const pillBg = highContrast ? 'rgba(8, 20, 40, 0.98)' : 'rgba(22, 46, 82, 0.92)';
  const pillBgRgb = compositeOver(pillBg, panelBgRgb);
  const pillFg = ensureContrast(highContrast ? '#ffffff' : '#e2e8f0', [pillBgRgb], minC);
  const pillBorder = highContrast ? '#e2e8f0' : 'rgba(148, 163, 184, 0.55)';

  const accentRaw = parseCssColor(accentCss);
  const accentPillBg = highContrast
    ? 'rgba(8, 20, 38, 0.98)'
    : `rgba(${Math.round(accentRaw.r * 0.22)}, ${Math.round(accentRaw.g * 0.22)}, ${Math.round(accentRaw.b * 0.22)}, 0.94)`;
  const accentPillBgRgb = compositeOver(accentPillBg, panelBgRgb);
  const accentPillFg = ensureContrast(accentCss, [accentPillBgRgb], minC);
  const accentPillBorder = ensureContrast(accentCss, [accentPillBgRgb], highContrast ? 7.0 : 3.5);

  const palette: UiPalette = {
    highContrast,
    minContrast: minC,
    shellTop,
    shellBottom,
    shellBgRgb,
    shellBorder,
    innerRim,
    washAlpha: highContrast ? 0.05 : 0.13,
    panelBg,
    panelBgRgb,
    panelBorder: highContrast ? 'rgba(226, 232, 240, 0.72)' : 'rgba(125, 211, 252, 0.34)',
    titleFg,
    bodyFg,
    mutedFg,
    accentFg,
    accentSecondaryFg,
    primaryBg: primaryBase,
    primaryFocusedBg,
    primaryArmedDimBg,
    primaryArmedDimFg,
    primaryFg,
    primaryBorder: '#fef9c3',
    secondaryBg,
    secondaryFocusedBg,
    secondaryFg,
    secondaryFocusedFg,
    secondaryBorder: highContrast ? '#e2e8f0' : 'rgba(148, 163, 184, 0.58)',
    secondaryFocusedBorder: ensureContrast('#5eead4', [secFocusRgb], highContrast ? 7.0 : 3.5),
    dangerBg,
    dangerFocusedBg,
    dangerFg,
    dangerBorder,
    pillBg,
    pillBgRgb,
    pillFg,
    pillBorder,
    accentPillBg,
    accentPillBgRgb,
    accentPillFg,
    accentPillBorder,
  };
  if (paletteCache.size >= PALETTE_CACHE_MAX) paletteCache.clear();
  paletteCache.set(cacheKey, palette);
  return palette;
}

// ---- Non-Truncating Text Fitting (`fitText`: shrinks to a floor, then wraps, never cuts) ----

export type TextMeasureFn = (text: string, fontPx: number, weight: number) => number;

export interface FitTextOptions {
  /** Base font size at `textSize = 1` (clamped >= 32). */
  readonly sizePx: number;
  /** Preferred single-line shrink floor at `textSize = 1` before wrapping (clamped >= 32). */
  readonly floorPx?: number;
  /** Player text-size multiplier (1 | 1.2 | 1.4). */
  readonly textSize?: TextSizePref;
  /** Font weight (default 700). */
  readonly weight?: number;
  /** True for multi-sentence body paragraphs so wrapping starts at `sizePx * textSize` before shrinking. */
  readonly multiline?: boolean;
  /** Line-height multiplier (default 1.2, tightened automatically to 1.13 only when needed to fit vertically). */
  readonly lineHeight?: number;
}

export interface FittedText {
  readonly fontPx: number;
  readonly weight: number;
  readonly lines: readonly string[];
  readonly lineHeightPx: number;
  readonly widestPx: number;
  readonly totalHeightPx: number;
  readonly fits: boolean;
}

const CJK_OR_WIDE_RE =
  /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\ufe10-\ufe6f\uff01-\uff60\uffe0-\uffe6]/u;
/**
 * Scripts written with no spaces between words (Chinese, Japanese, full-width forms): a line may break
 * between any two of their characters. Hangul is left out: Korean puts spaces between its words.
 */
const UNSPACED_SCRIPT_RE =
  /[\u2e80-\u312f\u3190-\u9fff\uf900-\ufaff\ufe10-\ufe6f\uff01-\uff60\uffe0-\uffe6]/u;
/**
 * Characters that never start a line: closing punctuation (full-width and plain), the ellipsis, and in
 * Japanese the long-vowel mark and the small kana, which belong to the sound before them.
 */
const CJK_NO_START_RE = /^[。、．，！？：；）」』】〉》〕］｝›»,.!?:;)\]…ーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ]/u;

const NARROW_LATIN_RE = /^[ilI1|.,:;'!`]$/;
const WIDE_GLYPH_RE = /^[WMm@%—★✓•]$/u;

/**
 * Deterministic glyph-width measure for unit tests (no DOM canvas required).
 * Intentionally slightly conservative for wide Latin capitals and full-width CJK/Kana/Hangul glyphs.
 */
export const stubTextMeasure: TextMeasureFn = (text: string, fontPx: number, weight = 700): number => {
  const boldBoost = weight >= 800 ? 1.05 : weight >= 700 ? 1.02 : 1.0;
  let units = 0;
  for (const ch of [...text]) {
    if (ch === ' ') units += 0.3;
    else if (CJK_OR_WIDE_RE.test(ch)) units += 1.02;
    else if (NARROW_LATIN_RE.test(ch)) units += 0.32;
    else if (WIDE_GLYPH_RE.test(ch)) units += 0.88;
    else if (ch >= 'A' && ch <= 'Z') units += 0.68;
    else units += 0.57;
  }
  return units * fontPx * boldBoost;
};

const canvasMeasureCache = new WeakMap<CanvasRenderingContext2D, Map<string, TextMeasureFn>>();

/** Wraps a real 2D canvas context's `measureText` into a cached `TextMeasureFn` so `fitText` hits its cache across repaints. */
export function canvasTextMeasure(
  g: CanvasRenderingContext2D,
  fontFamily = PANEL_FONT,
): TextMeasureFn {
  let byFont = canvasMeasureCache.get(g);
  if (!byFont) {
    byFont = new Map();
    canvasMeasureCache.set(g, byFont);
  }
  let fn = byFont.get(fontFamily);
  if (!fn) {
    fn = (text: string, fontPx: number, weight: number) => {
      g.font = `${weight} ${fontPx}px ${fontFamily}`;
      return g.measureText(text).width;
    };
    byFont.set(fontFamily, fn);
  }
  return fn;
}

interface WrapAtom {
  readonly str: string;
  readonly sep: string;
}

/** A word's pieces at its own hyphens, each keeping its hyphen. */
function hyphenParts(word: string): string[] {
  return word.split(/(?<=-)/);
}

/**
 * False when wrapping `text` at this width would cut a word in the middle: a word wider than the line
 * whose hyphen parts do not all fit either. Chinese and Japanese break anywhere by their own rules.
 */
function keepsWordsWhole(text: string, maxWidth: number, measure: (s: string) => number): boolean {
  for (const word of text.split(/\s+/)) {
    if (!word || UNSPACED_SCRIPT_RE.test(word) || measure(word) <= maxWidth) continue;
    const parts = hyphenParts(word);
    if (parts.length < 2 || !parts.every((p) => measure(p) <= maxWidth)) return false;
  }
  return true;
}

/**
 * Splits a single paragraph into wrap atoms: words for spaced scripts (Korean among them), characters
 * for Chinese and Japanese and for any word wider than the line (at its hyphens first, if that fits).
 */
function tokenizeParagraph(paragraph: string, maxWidth: number, measure: (s: string) => number): WrapAtom[] {
  const words = paragraph.trim().split(/\s+/).filter(Boolean);
  const atoms: WrapAtom[] = [];
  for (let wi = 0; wi < words.length; wi++) {
    const word = words[wi];
    const wordSep = wi === 0 ? '' : ' ';
    const breaksAnywhere = UNSPACED_SCRIPT_RE.test(word);
    if (!breaksAnywhere && measure(word) <= maxWidth) {
      atoms.push({ str: word, sep: wordSep });
      continue;
    }
    // a hyphenated word breaks at its hyphens when its parts fit ("Notfall-Zahnmark-" / "Rettung!")
    const parts = breaksAnywhere ? [] : hyphenParts(word);
    if (parts.length > 1 && parts.every((p) => measure(p) <= maxWidth)) {
      parts.forEach((p, k) => atoms.push({ str: p, sep: k === 0 ? wordSep : '' }));
      continue;
    }
    const chars = [...word];
    let idx = 0;
    let firstInWord = true;
    while (idx < chars.length) {
      let token = chars[idx];
      idx++;
      while (idx < chars.length && CJK_NO_START_RE.test(chars[idx])) {
        if (measure(token + chars[idx]) <= maxWidth) {
          token += chars[idx];
          idx++;
        } else {
          break;
        }
      }
      atoms.push({ str: token, sep: firstInWord ? wordSep : '' });
      firstInWord = false;
    }
  }
  return atoms;
}

/**
 * Wraps `text` into lines inside `maxWidth` without EVER dropping, cutting, or ellipsizing a character.
 * If an unspaced compound token is wider than `maxWidth`, breaks cleanly at character boundaries.
 */
export function wrapTextNoCut(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  const safeWidth = Math.max(1, maxWidth);

  for (const rawPara of paragraphs) {
    const trimmed = rawPara.trim();
    if (!trimmed) continue;
    const atoms = tokenizeParagraph(trimmed, safeWidth, measure);
    let cur = '';
    for (let i = 0; i < atoms.length; i++) {
      const a = atoms[i];
      const cand = cur ? `${cur}${a.sep}${a.str}` : a.str;
      if (!cur) {
        if (measure(a.str) <= safeWidth || [...a.str].length <= 1) {
          cur = a.str;
        } else {
          for (const ch of [...a.str]) {
            const nextCh = cur ? `${cur}${ch}` : ch;
            if (!cur || measure(nextCh) <= safeWidth) {
              cur = nextCh;
            } else {
              lines.push(cur);
              cur = ch;
            }
          }
        }
      } else if (measure(cand) <= safeWidth) {
        cur = cand;
      } else {
        lines.push(cur);
        if (measure(a.str) <= safeWidth || [...a.str].length <= 1) {
          cur = a.str;
        } else {
          cur = '';
          for (const ch of [...a.str]) {
            const nextCh = cur ? `${cur}${ch}` : ch;
            if (!cur || measure(nextCh) <= safeWidth) {
              cur = nextCh;
            } else {
              lines.push(cur);
              cur = ch;
            }
          }
        }
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

const fitTextCache = new WeakMap<TextMeasureFn, Map<string, FittedText>>();
const FIT_TEXT_CACHE_MAX = 512;

function trySingleLineRange(
  cleaned: string,
  boxW: number,
  boxH: number,
  hiPx: number,
  loPx: number,
  weight: number,
  baseLead: number,
  measure: TextMeasureFn,
): FittedText | null {
  if (hiPx < loPx) return null;
  const hiW = measure(cleaned, hiPx, weight);
  if (hiW <= boxW && hiPx <= boxH) {
    return {
      fontPx: hiPx,
      weight,
      lines: [cleaned],
      lineHeightPx: Math.round(hiPx * baseLead),
      widestPx: hiW,
      totalHeightPx: hiPx,
      fits: true,
    };
  }
  if (hiPx === loPx) return null;
  const loW = measure(cleaned, loPx, weight);
  if (!(loW <= boxW && loPx <= boxH)) return null;
  let lo = loPx;
  let hi = hiPx - 1;
  let bestPx = loPx;
  let bestW = loW;
  while (lo <= hi) {
    const mid = (lo + hi + 1) >> 1;
    const w = measure(cleaned, mid, weight);
    if (w <= boxW && mid <= boxH) {
      bestPx = mid;
      bestW = w;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return {
    fontPx: bestPx,
    weight,
    lines: [cleaned],
    lineHeightPx: Math.round(bestPx * baseLead),
    widestPx: bestW,
    totalHeightPx: bestPx,
    fits: true,
  };
}

function evalWrapped(
  cleaned: string,
  boxW: number,
  boxH: number,
  px: number,
  weight: number,
  baseLead: number,
  measure: TextMeasureFn,
): FittedText {
  const lines = wrapTextNoCut(cleaned, boxW, (s) => measure(s, px, weight));
  let widest = 0;
  for (let i = 0; i < lines.length; i++) {
    const lw = measure(lines[i], px, weight);
    if (lw > widest) widest = lw;
  }
  const lead1 = Math.round(px * baseLead);
  const h1 = lines.length <= 1 ? px : (lines.length - 1) * lead1 + px;
  if (widest <= boxW + 0.5 && h1 <= boxH + 0.5) {
    return { fontPx: px, weight, lines, lineHeightPx: lead1, widestPx: widest, totalHeightPx: h1, fits: true };
  }
  const lead2 = Math.round(px * 1.13);
  const h2 = lines.length <= 1 ? px : (lines.length - 1) * lead2 + px;
  return {
    fontPx: px,
    weight,
    lines,
    lineHeightPx: lead2,
    widestPx: widest,
    totalHeightPx: h2,
    fits: widest <= boxW + 0.5 && h2 <= boxH + 0.5,
  };
}

/**
 * The largest size from the 32 px floor up to `fitted` that fits and cuts no word, or `fitted` itself
 * when it cuts none or when no smaller size would keep them all whole.
 */
function preferWholeWords(
  cleaned: string,
  boxW: number,
  boxH: number,
  fitted: FittedText,
  baseLead: number,
  measure: TextMeasureFn,
): FittedText {
  const { weight } = fitted;
  const safeW = Math.max(1, boxW);
  const whole = (px: number) => keepsWordsWhole(cleaned, safeW, (s) => measure(s, px, weight));
  if (!fitted.fits || whole(fitted.fontPx)) return fitted;
  let lo: number = UI_TYPE.floor;
  let hi = fitted.fontPx - 1;
  let best = fitted;
  while (lo <= hi) {
    const mid = (lo + hi + 1) >> 1;
    const cand = whole(mid) ? evalWrapped(cleaned, boxW, boxH, mid, weight, baseLead, measure) : null;
    if (cand?.fits) {
      best = cand;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * Fits `rawText` inside `box` (`w` x `h` canvas pixels):
 * 1. Replaces any 4-point sparkle glyph (`✨`) with a 5-point star (`★`).
 * 2. Multiplies `sizePx` (and `floorPx`) by `textSize`.
 * 3. For single-line labels/titles/buttons, shrinks on one line down to the scaled floor first.
 * 4. If still wider than `box.w`, wraps across multiple lines without cutting any character, stepping
 *    down toward the hard 32 px card minimum until both width and height fit inside `box`.
 * 5. Takes a smaller size, still 32 px or more, when that keeps a word whole that would be cut.
 * Cached by inputs per `measure` function, searching sizes by binary halving.
 */
export function fitText(
  rawText: string,
  box: { readonly w: number; readonly h: number },
  opts: FitTextOptions,
  measure: TextMeasureFn = stubTextMeasure,
): FittedText {
  const cleaned = panelText(rawText).trim();
  const weight = opts.weight ?? 700;
  const textSize = opts.textSize ?? 1;
  const startPx = scaleUiPx(opts.sizePx, textSize);
  const preferredFloorPx = scaleUiPx(opts.floorPx ?? UI_TYPE.floor, textSize);
  const hardFloorPx = UI_TYPE.floor;
  const baseLead = opts.lineHeight ?? 1.2;

  let perMeasure = fitTextCache.get(measure);
  if (!perMeasure) {
    perMeasure = new Map();
    fitTextCache.set(measure, perMeasure);
  }
  const cacheKey = `${cleaned}\0${box.w}\0${box.h}\0${startPx}\0${preferredFloorPx}\0${weight}\0${opts.multiline ? 1 : 0}\0${baseLead}`;
  const cached = perMeasure.get(cacheKey);
  if (cached) return cached;

  let result: FittedText;
  if (!cleaned) {
    result = {
      fontPx: startPx,
      weight,
      lines: [],
      lineHeightPx: Math.round(startPx * baseLead),
      widestPx: 0,
      totalHeightPx: 0,
      fits: true,
    };
  } else {
    const hasNewline = /\r?\n/.test(cleaned);
    let single: FittedText | null = null;
    if (!opts.multiline && !hasNewline) {
      single = trySingleLineRange(cleaned, box.w, box.h, startPx, preferredFloorPx, weight, baseLead, measure);
      if (!single) {
        const canHoldTwoLinesAtFloor = UI_TYPE.floor + Math.round(UI_TYPE.floor * 1.12) <= box.h;
        if (!canHoldTwoLinesAtFloor) {
          single = trySingleLineRange(cleaned, box.w, box.h, preferredFloorPx - 1, hardFloorPx, weight, baseLead, measure);
        }
      }
    }
    if (single) {
      result = single;
    } else {
      const wrapStart = opts.multiline || hasNewline ? startPx : preferredFloorPx;
      if (wrapStart < hardFloorPx) {
        result = {
          fontPx: hardFloorPx,
          weight,
          lines: [cleaned],
          lineHeightPx: Math.round(hardFloorPx * 1.13),
          widestPx: measure(cleaned, hardFloorPx, weight),
          totalHeightPx: hardFloorPx,
          fits: false,
        };
      } else {
        const topCand = evalWrapped(cleaned, box.w, box.h, wrapStart, weight, baseLead, measure);
        if (topCand.fits || wrapStart === hardFloorPx) {
          result = topCand;
        } else {
          const floorCand = evalWrapped(cleaned, box.w, box.h, hardFloorPx, weight, baseLead, measure);
          if (!floorCand.fits) {
            result = floorCand;
          } else {
            let lo = hardFloorPx;
            let hi = wrapStart - 1;
            let best = floorCand;
            while (lo <= hi) {
              const mid = (lo + hi + 1) >> 1;
              const cand = evalWrapped(cleaned, box.w, box.h, mid, weight, baseLead, measure);
              if (cand.fits) {
                best = cand;
                lo = mid + 1;
              } else {
                hi = mid - 1;
              }
            }
            result = best;
          }
        }
      }
    }
  }

  result = preferWholeWords(cleaned, box.w, box.h, result, baseLead, measure);

  if (perMeasure.size >= FIT_TEXT_CACHE_MAX) perMeasure.clear();
  perMeasure.set(cacheKey, result);
  return result;
}

export interface DrawFittedTextOptions {
  readonly align?: 'left' | 'center' | 'right';
  readonly vAlign?: 'top' | 'middle';
  readonly color: string;
  readonly fontFamily?: string;
}

/** Draws `FittedText` inside `rect` without passing `maxWidth` horizontally-squishing distortion. */
export function drawFittedText(
  g: CanvasRenderingContext2D,
  fit: FittedText,
  rect: UiRect,
  opts: DrawFittedTextOptions,
): void {
  if (fit.lines.length === 0) return;
  const align = opts.align ?? 'left';
  const vAlign = opts.vAlign ?? 'middle';
  g.font = `${fit.weight} ${fit.fontPx}px ${opts.fontFamily ?? PANEL_FONT}`;
  g.fillStyle = opts.color;
  g.textAlign = align;
  g.textBaseline = 'middle';

  const anchorX =
    align === 'center' ? rect.x + rect.w * 0.5 : align === 'right' ? rect.x + rect.w : rect.x;
  const blockSpan = (fit.lines.length - 1) * fit.lineHeightPx;
  const firstMidY =
    vAlign === 'middle'
      ? rect.y + rect.h * 0.5 - blockSpan * 0.5
      : rect.y + fit.fontPx * 0.55;

  for (let i = 0; i < fit.lines.length; i++) {
    g.fillText(fit.lines[i], anchorX, firstMidY + i * fit.lineHeightPx);
  }
}

// ---- Button Layout & Non-Overlap Validation ----

/** Lays out `count` buttons horizontally inside `area` (`h >= 96`, `gap >= 16`). */
export function layoutButtonRow(
  area: UiRect,
  count: number,
  gap: number = 20,
  weights?: readonly number[],
): UiRect[] {
  if (count <= 0) return [];
  const safeH = Math.max(UI_BUTTON.minHeight, area.h);
  const safeGap = Math.max(UI_BUTTON.minGap, gap);
  const availW = Math.max(0, area.w - safeGap * (count - 1));
  const wts = weights && weights.length === count ? weights : Array<number>(count).fill(1);
  const sum = wts.reduce((a, b) => a + b, 0) || 1;
  const out: UiRect[] = [];
  let cx = area.x;
  for (let i = 0; i < count; i++) {
    const bw = Math.round((availW * wts[i]) / sum);
    out.push({ x: cx, y: area.y, w: bw, h: safeH });
    cx += bw + safeGap;
  }
  return out;
}

/** Lays out `count` stacked full-width buttons starting at `(x, y)` (`rowHeight >= 96`, `gap >= 16`). */
export function layoutButtonStack(
  area: { readonly x: number; readonly y: number; readonly w: number },
  count: number,
  rowHeight = 100,
  gap = 18,
): UiRect[] {
  const safeH = Math.max(UI_BUTTON.minHeight, rowHeight);
  const safeGap = Math.max(UI_BUTTON.minGap, gap);
  const out: UiRect[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: area.x,
      y: area.y + i * (safeH + safeGap),
      w: area.w,
      h: safeH,
    });
  }
  return out;
}

/** Verifies every interactive hit box meets the >= 96 px size rule, stays on-card, and keeps >= 16 px spacing. */
export function validateButtonRects(
  rects: readonly UiRect[],
  minGap: number = UI_BUTTON.minGap,
  minHeight: number = UI_BUTTON.minHeight,
): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.h < minHeight - 0.01) errors.push(`rect_${i}_h:${r.h}<${minHeight}`);
    if (r.w < UI_BUTTON.minWidth - 0.01) errors.push(`rect_${i}_w:${r.w}<${UI_BUTTON.minWidth}`);
    if (r.x < 0 || r.y < 0 || r.x + r.w > UI_CARD.px + 0.5 || r.y + r.h > UI_CARD.py + 0.5) {
      errors.push(`rect_${i}_oob:${r.x},${r.y},${r.w},${r.h}`);
    }
    for (let j = i + 1; j < rects.length; j++) {
      const o = rects[j];
      const sepX = Math.max(o.x - (r.x + r.w), r.x - (o.x + o.w));
      const sepY = Math.max(o.y - (r.y + r.h), r.y - (o.y + o.h));
      const sep = Math.max(sepX, sepY);
      if (sep < minGap - 0.5) {
        errors.push(`rect_${i}_${j}_gap:${sep.toFixed(1)}<${minGap}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

// ---- Shared Canvas Primitives (Dark Glass Shell, Five-Point Star, Pill, Button) ----

/** Draws a crisp five-point star centred at `(cx, cy)` (never a four-point sparkle). */
export function drawFivePointStar(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  fill: string,
  stroke?: string,
  strokeWidth = 2.5,
): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = strokeWidth;
    g.stroke();
  }
}

/** Draws the dark-glass cockpit card frame with per-city accent rim and subtle top glow. */
export function drawCardShell(
  g: CanvasRenderingContext2D,
  palette: UiPalette,
  accentSecondaryCss?: string,
): void {
  const W = UI_CARD.px;
  const H = UI_CARD.py;
  const inset = UI_CARD.shellInset;
  g.clearRect(0, 0, W, H);

  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, palette.shellTop);
  bg.addColorStop(1, palette.shellBottom);
  roundRect(g, inset, inset, W - inset * 2, H - inset * 2, UI_CARD.shellRadius);
  g.fillStyle = bg;
  g.fill();

  if (palette.washAlpha > 0) {
    g.save();
    roundRect(g, inset + 4, inset + 4, W - (inset + 4) * 2, 220, UI_CARD.shellRadius - 4);
    g.clip();
    const wash = g.createLinearGradient(0, inset, W, 232);
    wash.addColorStop(0, palette.shellBorder);
    wash.addColorStop(0.55, accentSecondaryCss ?? palette.accentSecondaryFg);
    wash.addColorStop(1, 'rgba(8, 22, 46, 0)');
    g.globalAlpha = palette.washAlpha;
    g.fillStyle = wash;
    g.fillRect(inset + 4, inset + 4, W - (inset + 4) * 2, 220);
    g.restore();
  }

  roundRect(g, inset, inset, W - inset * 2, H - inset * 2, UI_CARD.shellRadius);
  g.lineWidth = 8;
  g.strokeStyle = palette.shellBorder;
  g.stroke();

  roundRect(g, inset + 16, inset + 16, W - (inset + 16) * 2, H - (inset + 16) * 2, UI_CARD.shellRadius - 10);
  g.lineWidth = 2;
  g.strokeStyle = palette.innerRim;
  g.stroke();
}

export interface DrawUiPillOptions {
  readonly variant?: 'neutral' | 'accent';
  readonly textSize?: TextSizePref;
  readonly baseFontPx?: number;
  readonly leadingStar?: boolean;
  readonly align?: 'left' | 'center';
}

/** Room a pill keeps clear on its left for the five-point star. */
const PILL_STAR_SPACE = 32;
const PILL_PAD_X = 20;

/** Clear space a pill keeps above and below its text. */
const PILL_PAD_Y = 4;
/** The least height of a pill whose text may take two lines at the 32 px floor. */
export const UI_PILL_TWO_LINE_H = UI_TWO_LINE_H + PILL_PAD_Y * 2;

/**
 * A pill's width: `minW`, or what its longest word needs at the 32 px floor. A word that would not fit
 * even at `maxW` leaves the pill at `minW`, so its neighbour gives up room only when that helps.
 */
export function uiPillWidthFor(
  label: string,
  minW: number,
  maxW: number,
  leadingStar: boolean,
  measure: TextMeasureFn,
): number {
  let word = 0;
  for (const w of panelText(label).split(/\s+/)) word = Math.max(word, measure(w, UI_TYPE.floor, 800));
  const need = Math.ceil(word) + PILL_PAD_X * 2 + (leadingStar ? PILL_STAR_SPACE : 0);
  return need > maxW ? minW : Math.max(minW, need);
}

/** The box a pill's text is fitted into: the pill less its padding (and the star's room). */
export function uiPillTextRect(rect: UiRect, leadingStar = false): UiRect {
  const padX = PILL_PAD_X;
  const starSpace = leadingStar ? PILL_STAR_SPACE : 0;
  return {
    x: rect.x + padX + starSpace,
    y: rect.y + PILL_PAD_Y,
    w: Math.max(40, rect.w - padX * 2 - starSpace),
    h: Math.max(UI_TYPE.floor, rect.h - PILL_PAD_Y * 2),
  };
}

/** Draws a high-contrast rounded pill with fitted text (>= 32 px) and optional five-point star. */
export function drawUiPill(
  g: CanvasRenderingContext2D,
  rect: UiRect,
  label: string,
  palette: UiPalette,
  opts: DrawUiPillOptions = {},
): FittedText {
  const accent = (opts.variant ?? 'neutral') === 'accent';
  const bg = accent ? palette.accentPillBg : palette.pillBg;
  const fg = accent ? palette.accentPillFg : palette.pillFg;
  const border = accent ? palette.accentPillBorder : palette.pillBorder;

  roundRect(g, rect.x, rect.y, rect.w, rect.h, Math.min(28, rect.h * 0.5));
  g.fillStyle = bg;
  g.fill();
  g.lineWidth = palette.highContrast ? 3 : 2.5;
  g.strokeStyle = border;
  g.stroke();

  if (opts.leadingStar) {
    drawFivePointStar(
      g,
      rect.x + 28,
      rect.y + rect.h * 0.5,
      13,
      5.5,
      palette.accentPillFg,
      '#fef9c3',
      2,
    );
  }

  const textRect = uiPillTextRect(rect, opts.leadingStar);
  const fit = fitText(
    label,
    textRect,
    {
      sizePx: Math.max(UI_TYPE.floor, opts.baseFontPx ?? UI_TYPE.small),
      floorPx: UI_TYPE.floor,
      textSize: opts.textSize ?? 1,
      weight: 800,
    },
    canvasTextMeasure(g),
  );
  drawFittedText(g, fit, textRect, {
    align: opts.leadingStar ? 'left' : (opts.align ?? 'center'),
    vAlign: 'middle',
    color: fg,
  });
  return fit;
}

export interface DrawUiButtonOptions {
  readonly label: string;
  readonly value?: string;
  readonly variant?: 'primary' | 'secondary' | 'danger';
  readonly focused?: boolean;
  /** 0..1 arming progress on primary Victory buttons (1 = armed). */
  readonly armProgress?: number;
  readonly textSize?: TextSizePref;
  readonly baseFontPx?: number;
}

/** Side padding of a button that shows a setting value beside its label. */
const BUTTON_VALUE_PAD_X = 36;

/**
 * The box a button's label is fitted into: the whole button less its padding, or the left half when
 * the button shows a setting value on its right.
 */
export function uiButtonLabelRect(rect: UiRect, withValue = false): UiRect {
  if (withValue) {
    const innerW = Math.max(120, rect.w - BUTTON_VALUE_PAD_X * 2);
    return { x: rect.x + BUTTON_VALUE_PAD_X, y: rect.y + 6, w: Math.round(innerW * 0.5), h: rect.h - 12 };
  }
  const padX = 24;
  return { x: rect.x + padX, y: rect.y + 6, w: Math.max(60, rect.w - padX * 2), h: rect.h - 12 };
}

/** The box a button's setting value is fitted into, on the right of its label. */
export function uiButtonValueRect(rect: UiRect): UiRect {
  const innerW = Math.max(120, rect.w - BUTTON_VALUE_PAD_X * 2);
  return {
    x: rect.x + BUTTON_VALUE_PAD_X + Math.round(innerW * 0.52),
    y: rect.y + 6,
    w: Math.round(innerW * 0.48),
    h: rect.h - 12,
  };
}

/**
 * Draws an interactive cockpit card button (`rect.h >= 96`) with focus ring, optional right-hand
 * setting value (`label` on left, `value` on right), arming bar, and non-truncating `fitText` (>= 32 px).
 */
export function drawUiButton(
  g: CanvasRenderingContext2D,
  rect: UiRect,
  palette: UiPalette,
  opts: DrawUiButtonOptions,
): { labelFit: FittedText; valueFit: FittedText | null } {
  const variant = opts.variant ?? 'secondary';
  const focused = Boolean(opts.focused);
  const arm = opts.armProgress ?? 1;
  const armed = arm >= 1 - 1e-4;
  const textSize = opts.textSize ?? 1;
  const measure = canvasTextMeasure(g);

  let bg: string;
  let fg: string;
  let border: string;
  if (variant === 'primary') {
    bg = armed ? (focused ? palette.primaryFocusedBg : palette.primaryBg) : palette.primaryArmedDimBg;
    fg = armed ? palette.primaryFg : palette.primaryArmedDimFg;
    border = palette.primaryBorder;
  } else if (variant === 'danger') {
    bg = focused ? palette.dangerFocusedBg : palette.dangerBg;
    fg = palette.dangerFg;
    border = palette.dangerBorder;
  } else {
    bg = focused ? palette.secondaryFocusedBg : palette.secondaryBg;
    fg = focused ? palette.secondaryFocusedFg : palette.secondaryFg;
    border = focused ? palette.secondaryFocusedBorder : palette.secondaryBorder;
  }

  roundRect(g, rect.x, rect.y, rect.w, rect.h, UI_BUTTON.radius);
  g.fillStyle = bg;
  g.fill();
  g.lineWidth = focused ? UI_BUTTON.focusBorderPx : UI_BUTTON.idleBorderPx;
  g.strokeStyle = border;
  g.stroke();

  if (variant === 'primary' && !armed) {
    g.save();
    roundRect(g, rect.x, rect.y, rect.w, rect.h, UI_BUTTON.radius);
    g.clip();
    g.fillStyle = palette.primaryBg;
    g.fillRect(rect.x, rect.y + rect.h - 12, rect.w * Math.max(0, Math.min(1, arm)), 12);
    g.restore();
  }

  const basePx = Math.max(UI_TYPE.floor, opts.baseFontPx ?? UI_TYPE.button);
  if (opts.value !== undefined && opts.value !== '') {
    const labelRect = uiButtonLabelRect(rect, true);
    const valueRect = uiButtonValueRect(rect);
    const labelFit = fitText(opts.label, labelRect, { sizePx: basePx, textSize, weight: 700 }, measure);
    const valueFit = fitText(opts.value, valueRect, { sizePx: basePx, textSize, weight: 800 }, measure);
    drawFittedText(g, labelFit, labelRect, { align: 'left', vAlign: 'middle', color: fg });
    const valueColor = ensureContrast(
      palette.accentFg,
      [compositeOver(bg, palette.shellBgRgb)],
      palette.minContrast,
    );
    drawFittedText(g, valueFit, valueRect, { align: 'right', vAlign: 'middle', color: valueColor });
    return { labelFit, valueFit };
  }

  const textRect = uiButtonLabelRect(rect);
  const labelFit = fitText(opts.label, textRect, { sizePx: basePx, textSize, weight: 800 }, measure);
  drawFittedText(g, labelFit, textRect, { align: 'center', vAlign: 'middle', color: fg });
  return { labelFit, valueFit: null };
}

export interface UiSlotFitCheckInput {
  readonly id: string;
  readonly w: number;
  readonly h: number;
  readonly sizePx: number;
  readonly weight: number;
  readonly multiline?: boolean;
  readonly strings: readonly string[];
}

export interface UiSlotFitCheckResult {
  readonly checked: number;
  readonly failures: string[];
}

/**
 * Evaluates a list of card text slots at `textSize = 1.4` against `measure` (either `stubTextMeasure`
 * in unit tests or `canvasTextMeasure(g)` on a real browser 2D canvas), verifying that every
 * language's longest string stays inside its box with `fontPx >= 32` and zero cut characters.
 */
export function verifyUiSlotsAtMaxScale(
  slots: readonly UiSlotFitCheckInput[],
  measure: TextMeasureFn,
  g?: CanvasRenderingContext2D,
): UiSlotFitCheckResult {
  let checked = 0;
  const failures: string[] = [];
  const strip = (s: string) => panelText(s).replace(/\s+/g, '');

  for (const slot of slots) {
    if (slot.strings.length === 0) continue;
    for (const candidate of slot.strings) {
      const fit = fitText(
        candidate,
        { w: slot.w, h: slot.h },
        {
          sizePx: slot.sizePx,
          floorPx: UI_TYPE.floor,
          textSize: 1.4,
          weight: slot.weight,
          multiline: slot.multiline,
        },
        measure,
      );
      if (g) {
        drawFittedText(g, fit, { x: 0, y: 0, w: slot.w, h: slot.h }, { color: '#ffffff' });
      }
      checked++;
      const preserved = strip(fit.lines.join('')) === strip(candidate);
      if (
        !fit.fits ||
        fit.fontPx < UI_TYPE.floor ||
        fit.widestPx > slot.w + 0.5 ||
        fit.totalHeightPx > slot.h + 0.5 ||
        !preserved
      ) {
        failures.push(
          `${slot.id}: fits=${fit.fits} px=${fit.fontPx} w=${fit.widestPx.toFixed(1)}/${slot.w} h=${fit.totalHeightPx}/${slot.h} preserved=${preserved} ("${candidate}")`,
        );
      }
    }
  }
  return { checked, failures };
}
