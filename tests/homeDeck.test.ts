import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BrushCoachCopy, COACH_LANGUAGES, type CoachLanguage } from '../src/config/brushCoach';
import { brushResultParts } from '../src/config/brushResultCard';
import {
  HOME_BRUSH_DETAIL_SIZE,
  HOME_BRUSH_HEADLINE_SIZE,
  HOME_BRUSH_ICON_SIZE,
  HOME_BRUSH_MIN_HEIGHT,
  HOME_CITY_COUNT_SIZE,
  HOME_CITY_MIN_HEIGHT,
  HOME_CITY_NAME_SIZE,
  homeBrushLabelLines,
  homeDeckIsSideBySide,
  homeDeckSideBySideWidths,
} from '../src/config/homeDeck';
import { CatalogMatcher } from '../src/i18n/uiTranslator';

/**
 * Home's two actions, brushing first (the owner, 28 November: "I want to emphasize brushing").
 * Twin of native-apple/Tests/MouthLifeCoreTests/HomeDeckTests.swift: the same deck cases, one for
 * one (the floss-only run's web side is tested in tests/pendingBrush.test.ts).
 */
const ROOT = join(__dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');

describe("Home's deck", () => {
  it('sizes', () => {
    expect(HOME_BRUSH_MIN_HEIGHT).toBe(64);
    expect(HOME_CITY_MIN_HEIGHT).toBe(48);
    expect(HOME_BRUSH_ICON_SIZE).toBe(20);
    expect(HOME_BRUSH_HEADLINE_SIZE).toBe(20);
    expect(HOME_BRUSH_DETAIL_SIZE).toBe(13);
    expect(HOME_CITY_NAME_SIZE).toBe(16);
    expect(HOME_CITY_COUNT_SIZE).toBe(12);
    // the brush is the bigger button, and its headline the bigger words
    expect(HOME_BRUSH_MIN_HEIGHT).toBeGreaterThan(HOME_CITY_MIN_HEIGHT);
    expect(HOME_BRUSH_HEADLINE_SIZE).toBeGreaterThan(HOME_CITY_NAME_SIZE);
    expect(HOME_CITY_MIN_HEIGHT, 'the city stays an easy tap').toBeGreaterThanOrEqual(44);
  });

  it('goes side by side from 480 at 2:1', () => {
    expect(homeDeckIsSideBySide(356)).toBe(false); // a phone in portrait
    expect(homeDeckIsSideBySide(479.5)).toBe(false);
    expect(homeDeckIsSideBySide(480)).toBe(true);
    expect(homeDeckIsSideBySide(800)).toBe(true);
    expect(homeDeckIsSideBySide(Number.NaN)).toBe(false);
    expect(homeDeckIsSideBySide(Number.POSITIVE_INFINITY)).toBe(false);

    expect(homeDeckSideBySideWidths(480)).toEqual({ brush: 320, city: 160 });
    expect(homeDeckSideBySideWidths(601)).toEqual({ brush: 400, city: 201 });
    expect(homeDeckSideBySideWidths(-5).brush).toBe(0);
  });

  it('splits the brush label in every language, rinse on and off: nothing new to translate', () => {
    const expected: Record<CoachLanguage, [head: string, noRinse: string, rinse: string]> = {
      en: ['2-Min Brush', 'Floss', 'Floss • Rinse'],
      es: ['2 min Cepillo', 'Hilo', 'Hilo • Enjuague'],
      fr: ['2 min Brosse', 'Fil', 'Fil • Rinçage'],
      ja: ['2分 歯磨き', 'フロス', 'フロス・うがい'],
      zh: ['2分钟 刷牙', '牙线', '牙线·漱口水'],
      'zh-Hant': ['2分鐘 刷牙', '牙線', '牙線·漱口水'],
      'zh-HK': ['2分鐘 刷牙', '牙線', '牙線·漱口水'],
      ko: ['2분 양치', '치실픽', '치실픽·가글'],
      pt: ['2 min Escova', 'Fio', 'Fio • Enxaguante'],
      de: ['2 min Putzen', 'Stick', 'Stick • Spülung'],
    };
    expect(Object.keys(expected).sort()).toEqual([...COACH_LANGUAGES].sort());
    for (const lang of COACH_LANGUAGES) {
      const [head, noRinse, rinse] = expected[lang];
      expect(homeBrushLabelLines(BrushCoachCopy.hubStartBrushLabel(lang, false)), lang).toEqual({ headline: head, detail: noRinse });
      expect(homeBrushLabelLines(BrushCoachCopy.hubStartBrushLabel(lang, true)), lang).toEqual({ headline: head, detail: rinse });
    }
  });

  it('handles the edges', () => {
    // the web's labels keep the toothbrush in front of the headline
    expect(homeBrushLabelLines('🪥 2 min Putzen • Zahnseide • Spülen')).toEqual({
      headline: '🪥 2 min Putzen',
      detail: 'Zahnseide • Spülen',
    });
    expect(homeBrushLabelLines('  2 min Brush ')).toEqual({ headline: '2 min Brush', detail: null });
    expect(homeBrushLabelLines('2 min Brush • ')).toEqual({ headline: '2 min Brush •', detail: null });
    expect(homeBrushLabelLines('• Pick')).toEqual({ headline: '• Pick', detail: null });
    expect(homeBrushLabelLines('').headline).toBe('');
  });

  it("splits the web's own translated labels too, the toothbrush in front of the headline", () => {
    const dir = join(ROOT, 'src/i18n/locales');
    const files = readdirSync(dir).filter((f) => /^[a-z]{2}\.json$/.test(f));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const english of ['🪥 2-Min Brush • Floss', '🪥 2-Min Brush • Floss • Rinse']) {
      const lines = homeBrushLabelLines(english);
      expect(lines.headline).toBe('🪥 2-Min Brush');
      for (const file of [null, ...files]) {
        const label = file ? new CatalogMatcher(JSON.parse(readFileSync(join(dir, file), 'utf8'))).translate(english) : english;
        const split = homeBrushLabelLines(label);
        expect(split.detail, `${file}: ${label}`).not.toBeNull();
        const head = brushResultParts(split.headline);
        expect(head.icon, `${file}: ${label}`).toBe('🪥');
        expect(head.headline.length, `${file}: ${label}`).toBeGreaterThan(0);
        // the rinse names a third part, which stays on the second line
        if (english.endsWith('Rinse')) expect(split.detail, `${file}: ${label}`).toContain('•');
      }
    }
  });
});

describe("Home's deck on the page (source text)", () => {
  const hub = read('src/ui/CompanionHubOverlay.ts');
  const css = read('src/styles/main.css');

  it('puts Brush first, across the deck, then the city and More; side by side at 2:1 from 480 px', () => {
    const deck = hub.slice(hub.indexOf('<div class="hub-dock-row">'), hub.indexOf('<div class="hub-drawer-collapsible">'));
    expect(deck.indexOf('this.brushButtonHtml()')).toBeGreaterThan(0);
    expect(deck.indexOf('this.brushButtonHtml()')).toBeLessThan(deck.indexOf('id="btn-launch-arcade"'));
    expect(deck.indexOf('id="btn-launch-arcade"')).toBeLessThan(deck.indexOf('id="btn-toggle-hub-drawer"'));
    // the phone-only "2m Brush" is retired: the same two lines everywhere
    expect(hub).not.toContain('2m Brush');
    expect(css).toMatch(/\.hub-dock-row \{\n\s*container-type: inline-size;/);
    expect(css).toMatch(/grid-template-areas:\n\s*'brush brush'\n\s*'city more';/);
    // 480 px for the two buttons, plus More (about 90 px) and two 8 px gaps
    expect(css).toMatch(/@container \(min-width: 600px\) \{\n\s*\.hub-dock-actions \{\n\s*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 1fr\) auto;\n\s*grid-template-areas: 'brush city more';/);
  });

  it('uses the shared sizes', () => {
    const rule = (sel: string) => {
      const at = css.indexOf(`${sel} {`);
      expect(at, sel).toBeGreaterThan(0);
      return css.slice(at, css.indexOf('}', at));
    };
    expect(rule('.hub-dock-actions #btn-start-brush-along')).toContain(`min-height: ${HOME_BRUSH_MIN_HEIGHT}px;`);
    expect(rule('.brush-cta-icon')).toContain(`font-size: ${HOME_BRUSH_ICON_SIZE}px;`);
    expect(rule('.brush-cta-head')).toContain(`font-size: ${HOME_BRUSH_HEADLINE_SIZE / 16}rem;`);
    expect(rule('.brush-cta-sub')).toContain(`font-size: ${HOME_BRUSH_DETAIL_SIZE / 16}rem;`);
    expect(rule('.hub-dock-actions #btn-launch-arcade,\n.hub-dock-actions #btn-launch-rescue')).toContain(`min-height: ${HOME_CITY_MIN_HEIGHT}px;`);
    expect(rule('.hub-dock-actions #btn-launch-arcade,\n.hub-dock-actions #btn-launch-rescue')).toContain(`font-size: ${HOME_CITY_NAME_SIZE / 16}rem;`);
    expect(rule('.hub-dock-actions #btn-launch-arcade .dive-stage')).toContain(`font-size: ${HOME_CITY_COUNT_SIZE / 16}rem;`);
    // the headline is never shrunk to fit
    expect(rule('.brush-cta-head')).not.toMatch(/clamp|vw|ellipsis/);
  });

  it('native lays the deck out with the same rules', () => {
    const view = read('native-apple/MouthLifeApp/UI/CompanionHubView.swift');
    expect(view).toContain('HomeDeck.brushLabelLines(brushLabel)');
    expect(view).toContain('HomeDeck.isSideBySide(buttonsWidth:');
    expect(view).toContain('minHeight: CGFloat(HomeDeck.brushMinHeight)');
    expect(view).toContain('minHeight: CGFloat(HomeDeck.cityMinHeight)');
    expect(view).not.toContain('12.5');
    // the brush button comes first in the layout
    const layout = view.slice(view.indexOf('HomeActionsLayout(spacing:'));
    expect(layout.indexOf('HomeBrushButtonFace')).toBeLessThan(layout.indexOf('HomeCityButtonFace'));
  });
});
