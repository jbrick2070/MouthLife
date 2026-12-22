import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WORLD_DENTAL_LESSONS } from '../src/config/dentalChart';
import { HISTORICAL_FIELD_NOTES } from '../src/config/hostsAndHistory';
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
  UI_BUTTON,
  UI_CARD,
  UI_TYPE,
  validateButtonRects,
  verifyUiSlotsAtMaxScale,
  wrapTextNoCut,
  type UiSlotFitCheckInput,
} from '../src/quest/panel/uiKit';

const ROOT = join(__dirname, '..');
const VR_EN_PATH = join(ROOT, 'src/quest/i18n/strings.en.json');
const VR_LOCALES_DIR = join(ROOT, 'src/quest/i18n/locales');
const SHARED_LOCALES_DIR = join(ROOT, 'src/i18n/locales');

interface SlotTemplate {
  readonly card: 'victory' | 'pause' | 'settings' | 'cities';
  readonly slot: string;
  readonly w: number;
  readonly h: number;
  readonly sizePx: number;
  readonly weight: number;
  readonly multiline?: boolean;
  readonly keys: readonly string[];
}

const CARD_SLOTS: readonly SlotTemplate[] = [
  {
    card: 'victory',
    slot: 'heroBadge',
    w: 620,
    h: 76,
    sizePx: UI_TYPE.small,
    weight: 800,
    keys: ['✓ ALL 5 ARCHES RESTORED', '✓ PULP PROTECTED', 'SAFE PATCH APPLIED', '✓ ARCH RESTORED'],
  },
  {
    card: 'victory',
    slot: 'title',
    w: 940,
    h: 164,
    sizePx: UI_TYPE.title,
    weight: 800,
    keys: ['All 5 Cities Cleared!', 'Pulp Stabilized!', 'Pulp Rescued!', '{0} Clear!'],
  },
  {
    card: 'victory',
    slot: 'praiseLine',
    w: 1360,
    h: 144,
    sizePx: UI_TYPE.body,
    weight: 600,
    keys: [
      'Tooth saved — enamel restored and pulp protected!',
      'Calcium hydroxide shielded the tooth at 50%.',
      'All zones sealed — Smooth Bask is back!',
      'ALL 5 CITIES CLEAN — YOU DID IT!',
      '5 Campaign Cities + Pulp Rescue • Starlight Sparkle: {0}/5 Cusps ({1} Pristine)',
    ],
  },
  {
    card: 'victory',
    slot: 'pillarLabel',
    w: 620,
    h: 116,
    sizePx: 34,
    weight: 700,
    keys: ['Surface Restoration', 'Gentle Brushing & Combos', 'Helper Germs ({0}/{1})', 'Par Time ({0})'],
  },
  {
    card: 'victory',
    slot: 'lessonTitle',
    w: 1320,
    h: 132,
    sizePx: 44,
    weight: 800,
    keys: [
      ...Object.values(WORLD_DENTAL_LESSONS).map((l) => l.headline),
      ...HISTORICAL_FIELD_NOTES.map((n) => n.title),
    ],
  },
  {
    card: 'victory',
    slot: 'lessonBody',
    w: 1320,
    h: 400,
    sizePx: UI_TYPE.body,
    weight: 500,
    multiline: true,
    keys: [
      ...Object.values(WORLD_DENTAL_LESSONS).map((l) => l.lesson),
      ...HISTORICAL_FIELD_NOTES.map((n) => n.enamelLesson),
      'Tip: Point at the Starlight Sparkle beside you to scatter stardust!',
    ],
  },
  {
    card: 'victory',
    slot: 'actionButton',
    w: 410,
    h: 108,
    sizePx: UI_TYPE.body,
    weight: 800,
    keys: [
      'Next city',
      'Try Pulp Rescue',
      'Try again',
      'Play Again',
      'More',
      'Watch the flight again',
      'All cities',
      'Back',
      'Result',
      'Details',
      'Did you know',
      'Replay',
      'All Cities',
      'Watch Finale',
      'Watch Ending',
      'Map Room',
      'Back to Cab',
    ],
  },
  {
    card: 'pause',
    slot: 'menuButton',
    w: 992,
    h: 102,
    sizePx: UI_TYPE.button,
    weight: 800,
    keys: ['Resume', 'Restart city', 'Cities', 'Settings', 'Home', 'Keep playing', 'Switch City', 'Cities, Comfort & Sound', 'Play Again'],
  },
  {
    card: 'settings',
    slot: 'tabButton',
    w: 289,
    h: 84,
    sizePx: UI_TYPE.body,
    weight: 800,
    keys: ['Play', 'Comfort', 'Sound', 'Access'],
  },
  {
    card: 'settings',
    slot: 'rowLabel',
    w: 650,
    h: 86,
    sizePx: UI_TYPE.button,
    weight: 700,
    keys: [
      'Hand',
      'One-handed',
      'Full speed',
      'Drive speed',
      'Quality',
      'City look',
      'Turning',
      'Comfort edge',
      'Glass',
      'Ending',
      'Seat height',
      'Reset my seat',
      'Music volume',
      'Effects volume',
      'Mono',
      'Mute',
      'Vibration',
      'Text size',
      'High contrast',
      'Captions',
      'Language',
    ],
  },
  {
    card: 'settings',
    slot: 'rowValue',
    w: 620,
    h: 86,
    sizePx: UI_TYPE.button,
    weight: 800,
    keys: [
      'Hold',
      'Toggle',
      'Gentle (3.5 m/s)',
      'Cruise (4.5 m/s)',
      'Standard (scale next VR)',
      'High (scale next VR)',
      'Canopy',
      'Porthole',
      'Flight',
      'Still views',
      'Still views (Reduce Motion)',
      'Muted',
      'Sound on',
      'Standard (100%)',
      'Medium (120%)',
      'Large (140%)',
    ],
  },
  {
    card: 'cities',
    slot: 'cityTileTitle',
    w: 612,
    h: 100,
    sizePx: UI_TYPE.button,
    weight: 800,
    keys: ['Toronto', 'New Orleans', 'Tokyo & Chicago', 'Accra & Colorado', 'Station Aurora', 'Pulp Rescue'],
  },
  {
    card: 'cities',
    slot: 'cityTileTagline',
    w: 468,
    h: 88,
    sizePx: UI_TYPE.small,
    weight: 600,
    keys: [
      'Lakefront Fireworks',
      'Mardi Gras Second Line',
      'Midnight Neon Pulse',
      'Coastal Lanterns & Balloons',
      'Orbital Northern Lights',
      'Emergency Enamel Shield',
    ],
  },
  {
    card: 'cities',
    slot: 'statusPill',
    w: 224,
    h: 72,
    sizePx: UI_TYPE.small,
    weight: 800,
    keys: ['Pristine', 'Polished', '✓ Clean', 'Ready', '✓ Rescued', 'Rescue Mode'],
  },
];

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
