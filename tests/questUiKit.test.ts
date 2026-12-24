import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUEST_CITY_THEMES } from '../src/quest/finale/cityThemes';
import {
  compositeOver,
  contrastRatio,
  fitText,
  getScaledUiType,
  getUiPalette,
  layoutButtonRow,
  layoutButtonStack,
  requiredContrastRatio,
  scaleUiPx,
  stubTextMeasure,
  uiPillWidthFor,
  UI_BUTTON,
  UI_CARD,
  UI_TYPE,
  validateButtonRects,
  verifyUiSlotsAtMaxScale,
  wrapTextNoCut,
  type UiSlotFitCheckInput,
} from '../src/quest/panel/uiKit';

import { CARD_SLOTS } from './support/questCardSlots';
import { splitWordsOf } from './support/splitWords';

const ROOT = join(__dirname, '..');
const VR_EN_PATH = join(ROOT, 'src/quest/i18n/strings.en.json');
const VR_LOCALES_DIR = join(ROOT, 'src/quest/i18n/locales');
const SHARED_LOCALES_DIR = join(ROOT, 'src/i18n/locales');

function loadMergedVrPacks(): {
  enList: string[];
  packs: Record<string, Record<string, string>>;
} {
  const enList = JSON.parse(readFileSync(VR_EN_PATH, 'utf8')) as string[];
  const enMap = Object.fromEntries(enList.map((s) => [s, s]));
  const packs: Record<string, Record<string, string>> = { en: enMap };

  for (const file of readdirSync(VR_LOCALES_DIR).sort()) {
    const m = /^vr-(.+)\.json$/.exec(file);
    if (!m) continue;
    const lang = m[1];
    const sharedPath = join(SHARED_LOCALES_DIR, `${lang}.json`);
    let shared: Record<string, string> = {};
    try {
      shared = JSON.parse(readFileSync(sharedPath, 'utf8')) as Record<string, string>;
    } catch {
      shared = {};
    }
    const vr = JSON.parse(readFileSync(join(VR_LOCALES_DIR, file), 'utf8')) as Record<string, string>;
    packs[lang] = { ...shared, ...vr };
  }
  return { enList, packs };
}

function expandPlaceholders(template: string): string {
  return template
    .replace(/\{0\}/g, 'Accra & Colorado')
    .replace(/\{1\}/g, '10')
    .replace(/\{2\}/g, '13,700')
    .replace(/\{3\}/g, '98%')
    .replace(/\{4\}/g, '2:35');
}

function stripSpaces(s: string): string {
  return s.replace(/\u2728\uFE0F?/g, '\u2605').replace(/\s+/g, '');
}

describe('C1: Quest VR UI Kit typography, button rules, WCAG contrast, and 1.4x 10-language fit', () => {
  it('enforces >= 32 px text floor, 38 px body, >= 60 px titles, >= 96 px button height, >= 16 px gap, and textSize scaling', () => {
    expect(UI_CARD.px).toBe(1536);
    expect(UI_CARD.py).toBe(1088);
    expect(UI_TYPE.floor).toBe(32);
    expect(UI_TYPE.small).toBeGreaterThanOrEqual(32);
    expect(UI_TYPE.body).toBe(38);
    expect(UI_TYPE.title).toBeGreaterThanOrEqual(60);
    expect(UI_BUTTON.minHeight).toBeGreaterThanOrEqual(96);
    expect(UI_BUTTON.minGap).toBeGreaterThanOrEqual(16);

    const s1 = getScaledUiType(1);
    const s12 = getScaledUiType(1.2);
    const s14 = getScaledUiType(1.4);
    expect(s1.body).toBe(38);
    expect(s12.body).toBe(Math.round(38 * 1.2));
    expect(s14.body).toBe(Math.round(38 * 1.4));
    expect(s14.small).toBe(Math.round(32 * 1.4));
    expect(s14.title).toBe(Math.round(UI_TYPE.title * 1.4));
    expect(scaleUiPx(18, 1)).toBe(32);
  });

  it('guarantees >= 4.5:1 contrast normally and >= 7:1 in highContrast across every city theme and UI surface', () => {
    const cityThemes = Object.values(QUEST_CITY_THEMES);
    expect(cityThemes.length).toBeGreaterThanOrEqual(6);

    for (const highContrast of [false, true]) {
      const minRatio = requiredContrastRatio(highContrast);
      expect(minRatio).toBe(highContrast ? 7.0 : 4.5);

      for (const theme of cityThemes) {
        const p = getUiPalette(theme.accentCss, theme.accentSecondaryCss, highContrast);

        for (const bg of [p.shellBgRgb, p.panelBgRgb]) {
          expect(contrastRatio(p.titleFg, bg)).toBeGreaterThanOrEqual(minRatio);
          expect(contrastRatio(p.bodyFg, bg)).toBeGreaterThanOrEqual(minRatio);
          expect(contrastRatio(p.mutedFg, bg)).toBeGreaterThanOrEqual(minRatio);
          expect(contrastRatio(p.accentFg, bg)).toBeGreaterThanOrEqual(minRatio);
          expect(contrastRatio(p.accentSecondaryFg, bg)).toBeGreaterThanOrEqual(minRatio);
        }

        expect(contrastRatio(p.primaryFg, p.primaryBg)).toBeGreaterThanOrEqual(minRatio);
        expect(contrastRatio(p.primaryFg, p.primaryFocusedBg)).toBeGreaterThanOrEqual(minRatio);
        const dimBg = compositeOver(p.primaryArmedDimBg, p.shellBgRgb);
        expect(contrastRatio(p.primaryArmedDimFg, dimBg)).toBeGreaterThanOrEqual(minRatio);

        const secIdle = compositeOver(p.secondaryBg, p.shellBgRgb);
        const secFocus = compositeOver(p.secondaryFocusedBg, p.shellBgRgb);
        expect(contrastRatio(p.secondaryFg, secIdle)).toBeGreaterThanOrEqual(minRatio);
        expect(contrastRatio(p.secondaryFocusedFg, secFocus)).toBeGreaterThanOrEqual(minRatio);

        const danIdle = compositeOver(p.dangerBg, p.shellBgRgb);
        const danFocus = compositeOver(p.dangerFocusedBg, p.shellBgRgb);
        expect(contrastRatio(p.dangerFg, danIdle)).toBeGreaterThanOrEqual(minRatio);
        expect(contrastRatio(p.dangerFg, danFocus)).toBeGreaterThanOrEqual(minRatio);

        expect(contrastRatio(p.pillFg, p.pillBgRgb)).toBeGreaterThanOrEqual(minRatio);
        expect(contrastRatio(p.accentPillFg, p.accentPillBgRgb)).toBeGreaterThanOrEqual(minRatio);
      }
    }
  });

  it('fitText shrinks to floor, then wraps without ever cutting characters, dropping below 32 px, or leaving 4-point sparkles', () => {
    const shortFit = fitText('Toronto Clear!', { w: 900, h: 120 }, { sizePx: 64, textSize: 1 }, stubTextMeasure);
    expect(shortFit.lines).toEqual(['Toronto Clear!']);
    expect(shortFit.fontPx).toBe(64);
    expect(shortFit.fits).toBe(true);

    const mediumText = 'Restore 10 helper colonies along the gumline';
    const shrinkFit = fitText(mediumText, { w: 860, h: 120 }, { sizePx: 54, floorPx: 32, textSize: 1 }, stubTextMeasure);
    expect(shrinkFit.lines.length).toBe(1);
    expect(shrinkFit.fontPx).toBeGreaterThanOrEqual(32);
    expect(shrinkFit.fontPx).toBeLessThan(54);
    expect(shrinkFit.fits).toBe(true);

    const longGerman = '✨ Zahnschmelzwiederherstellungsfortschrittsanzeige und Interdentalreinigung';
    const wrapFit = fitText(longGerman, { w: 520, h: 240 }, { sizePx: 40, textSize: 1.4 }, stubTextMeasure);
    expect(wrapFit.lines.length).toBeGreaterThan(1);
    expect(wrapFit.fontPx).toBeGreaterThanOrEqual(32);
    expect(wrapFit.widestPx).toBeLessThanOrEqual(520.5);
    expect(wrapFit.totalHeightPx).toBeLessThanOrEqual(240.5);
    expect(wrapFit.fits).toBe(true);
    expect(wrapFit.lines.join(' ')).not.toContain('…');
    expect(wrapFit.lines.join(' ')).not.toContain('✨');
    expect(wrapFit.lines.join(' ')).toContain('★');
    expect(stripSpaces(wrapFit.lines.join(''))).toBe(stripSpaces(longGerman));

    const cjk = '歯垢の細菌は数分で糖を酸に変えます。歯ぐきの境目と溝をやさしく磨いてエナメル質を守りましょう。';
    const cjkFit = fitText(cjk, { w: 620, h: 260 }, { sizePx: 38, textSize: 1.4, multiline: true }, stubTextMeasure);
    expect(cjkFit.fits).toBe(true);
    expect(cjkFit.fontPx).toBeGreaterThanOrEqual(32);
    expect(stripSpaces(cjkFit.lines.join(''))).toBe(stripSpaces(cjk));
  });

  it('validates button rows and stacks (>= 96 px height, >= 16 px gap, zero overlap)', () => {
    const row = layoutButtonRow({ x: 60, y: 920, w: 1416, h: 112 }, 3, 20, [1.3, 1, 1]);
    expect(row).toHaveLength(3);
    expect(validateButtonRects(row)).toEqual({ ok: true, errors: [] });

    const stack = layoutButtonStack({ x: 180, y: 200, w: 1176 }, 5, 100, 18);
    expect(stack).toHaveLength(5);
    expect(validateButtonRects(stack)).toEqual({ ok: true, errors: [] });

    const bad = validateButtonRects([
      { x: 60, y: 200, w: 400, h: 88 },
      { x: 470, y: 200, w: 400, h: 96 },
    ]);
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('rect_0_h:88<96'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('_gap:10.0<16'))).toBe(true);
  });

  it('fits every language’s longest string on every card slot at textSize = 1.4 using stubTextMeasure', () => {
    const { enList, packs } = loadMergedVrPacks();
    const locales = Object.keys(packs).sort();
    expect(locales).toEqual(['de', 'en', 'es', 'fr', 'ja', 'ko', 'pt', 'zh', 'zh-HK', 'zh-Hant']);

    const inputs: UiSlotFitCheckInput[] = [];
    for (const locale of locales) {
      const dict = packs[locale];
      for (const slot of CARD_SLOTS) {
        inputs.push({
          id: `${slot.card}.${slot.slot}[${locale}]`,
          w: slot.w,
          h: slot.h,
          sizePx: slot.sizePx,
          weight: slot.weight,
          multiline: slot.multiline,
          strings: slot.keys.map((k) => expandPlaceholders(dict[k] ?? k)),
        });
      }
      // Also test the single longest string in the entire VR pack for this language inside the card body box.
      inputs.push({
        id: `vrPackLongest[${locale}]`,
        w: 1320,
        h: 400,
        sizePx: UI_TYPE.body,
        weight: 500,
        multiline: true,
        strings: enList.map((k) => expandPlaceholders(dict[k] ?? k)),
      });
    }

    const result = verifyUiSlotsAtMaxScale(inputs, stubTextMeasure);
    expect(result.failures).toEqual([]);
    expect(result.checked).toBeGreaterThan(locales.length * (CARD_SLOTS.length + 1));
  });
});

describe('Line breaks in Korean and Japanese (review fix 12)', () => {
  const at32 = (t: string) => stubTextMeasure(t, 32, 600);
  /** Every width from a few characters to a long line, so each break position is tried. */
  const widths = Array.from({ length: 90 }, (_, i) => 100 + i * 9);

  it('takes a smaller size, not under 32 px, when that keeps a word whole', () => {
    // At 45 px (1.4x) "Impeccable" is wider than the box and would be cut; at a smaller size it is not.
    const fit = fitText('Impeccable', { w: 200, h: 76 }, { sizePx: 32, textSize: 1.4, weight: 800 });
    expect(fit.lines).toEqual(['Impeccable']);
    expect(fit.fontPx).toBeLessThan(45);
    expect(fit.fontPx).toBeGreaterThanOrEqual(32);
    expect(stubTextMeasure('Impeccable', fit.fontPx + 1, 800)).toBeGreaterThan(200);
  });

  it('keeps each long card word whole in its real box, or cannot at 32 px and says so', () => {
    const whole: readonly [string, number, number][] = [
      // [text, box width, box height] as the cities card draws them.
      ['Makellos', 156, 68],
      ['Impeccable', 186, 68],
      ['Impecable', 166, 68],
      ['Impecável', 166, 68],
      ['VILLE 2 • LA NOUVELLE-ORLÉANS', 360, 76],
      ['BONUS • ZAHNMARK-RETTUNG', 390, 76],
    ];
    for (const textSize of [1, 1.2, 1.4] as const) {
      for (const [text, w, h] of whole) {
        const fit = fitText(text, { w, h }, { sizePx: 32, textSize, weight: 800 });
        expect(splitWordsOf(text, fit.lines), `${text} at ${textSize}`).toEqual([]);
        expect(fit.fits, text).toBe(true);
      }
      // The one word that cannot: 264 px wide at the floor, in a 188 px pill.
      expect(Math.ceil(stubTextMeasure('Rettungsmodus', 32, 800))).toBe(264);
      const cut = fitText('Rettungsmodus', { w: 188, h: 68 }, { sizePx: 32, textSize, weight: 800 });
      expect(cut.fontPx).toBe(32);
      expect(splitWordsOf('Rettungsmodus', cut.lines)).toEqual(['Rettungsmodus']);
    }
  });

  it('widens a pill for its longest word only when that word then fits', () => {
    expect(uiPillWidthFor('Clean', 228, 258, false, stubTextMeasure)).toBe(228);
    expect(uiPillWidthFor('Impeccable', 228, 258, true, stubTextMeasure)).toBe(258);
    expect(uiPillWidthFor('Rettungsmodus', 228, 258, false, stubTextMeasure)).toBe(228);
  });

  it('breaks a Korean sentence between its words, never inside one', () => {
    const { packs } = loadMergedVrPacks();
    const sentence = packs.ko['Your saved cities and upgrades stay safe. Only your progress in this run resets.'];
    expect(sentence).toMatch(/[\uac00-\ud7af]/);
    const words = sentence.trim().split(/\s+/);
    expect(words.length).toBeGreaterThan(5);
    const widestWord = Math.max(...words.map(at32));
    let wrapped = 0;
    for (const w of widths) {
      if (w < widestWord) continue;
      const lines = wrapTextNoCut(sentence, w, at32);
      if (lines.length > 1) wrapped++;
      // Joined by spaces the lines are the sentence again: every break fell at a space.
      expect(lines.join(' '), `width ${w}`).toBe(words.join(' '));
      for (const line of lines) expect(at32(line)).toBeLessThanOrEqual(w);
    }
    expect(wrapped).toBeGreaterThan(20);
  });

  it('still breaks a Korean word that is wider than the line, cutting nothing', () => {
    const word = '충치예방양치질연습시간입니다';
    const lines = wrapTextNoCut(`지금은 ${word}`, at32(word) * 0.6, at32);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('').replace(/\s/g, '')).toBe(`지금은${word}`);
    for (const line of lines) expect(at32(line)).toBeLessThanOrEqual(at32(word) * 0.6);
  });

  it('breaks a hyphenated word at its hyphen, and only inside a part when that is too wide itself', () => {
    const measure = (s: string): number => [...s].length * 10;
    expect(wrapTextNoCut('Notfall-Zahnmark-Rettung!', 190, measure)).toEqual(['Notfall-Zahnmark-', 'Rettung!']);
    expect(wrapTextNoCut('Zahnmark-Rettungsmission', 100, measure).join('')).toBe('Zahnmark-Rettungsmission');
  });

  it('never starts a Japanese line with a small kana, the long-vowel mark, an ellipsis or plain punctuation', () => {
    const noStart = /^[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮー…,.!?:;)\]。、！？）」]/u;
    const texts = [
      'キャッチャーがジュースをチョコっとキャッチしてシャワーへ',
      'ちょっとまって、きょうはしゅくだいをやっちゃったよ',
      'スーパーヒーローのハイドラ…ブラッシング,スタート!ほんとう?(たぶん)そう:これ;[メモ]',
    ];
    let breaks = 0;
    for (const text of texts) {
      for (const w of widths) {
        const lines = wrapTextNoCut(text, w, at32);
        expect(lines.join(''), `width ${w}`).toBe(text);
        for (let i = 1; i < lines.length; i++) {
          breaks++;
          expect(noStart.test(lines[i]), `"${lines[i]}" at width ${w}`).toBe(false);
        }
        for (const line of lines) expect(at32(line)).toBeLessThanOrEqual(w);
      }
    }
    expect(breaks).toBeGreaterThan(500);
  });

  it('leaves the test measure as it was: Hangul is still measured as a wide glyph', () => {
    expect(stubTextMeasure('한', 32, 600)).toBe(stubTextMeasure('漢', 32, 600));
    expect(stubTextMeasure('한', 32, 600)).toBeGreaterThan(stubTextMeasure('a', 32, 600) * 1.5);
  });
});
