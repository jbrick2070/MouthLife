import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRUSH_RESULT_HOLD_SEC, BRUSH_RESULT_SEPARATOR, brushResultParts } from '../src/config/brushResultCard';
import { CatalogMatcher } from '../src/i18n/uiTranslator';

/**
 * The card a finished brush shows on Home: the pill's own words, laid out as an emoji, a headline
 * and a second line. Twin of native-apple/Tests/MouthLifeCoreTests/BrushResultCardTests.swift: the
 * same cases, one for one.
 */
describe('brush result card', () => {
  it('stays eight seconds', () => {
    expect(BRUSH_RESULT_HOLD_SEC).toBe(8);
    expect(BRUSH_RESULT_SEPARATOR).toBe(' • ');
  });

  it('splits a good try with ions at the bullet', () => {
    const card = brushResultParts('🌱 Good try! +12 F⁻ • Brush the whole 2 minutes to earn a Habit Stamp.');
    expect(card.icon).toBe('🌱');
    expect(card.headline).toBe('Good try! +12 F⁻');
    expect(card.detail).toBe('Brush the whole 2 minutes to earn a Habit Stamp.');
    expect(card.text).toBe('🌱 Good try! +12 F⁻ • Brush the whole 2 minutes to earn a Habit Stamp.');
  });

  it('keeps a message without a bullet as all headline', () => {
    const goodTry = brushResultParts('🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.');
    expect(goodTry.icon).toBe('🌱');
    expect(goodTry.headline).toBe('Good try! Brush the whole 2 minutes to earn a Habit Stamp.');
    expect(goodTry.detail).toBeNull();

    const full = brushResultParts('🦷 Fresh Mint Smooth Bask! +100 F⁻ & +1 Habit Stamp!');
    expect(full.icon).toBe('🦷');
    expect(full.headline).toBe('Fresh Mint Smooth Bask! +100 F⁻ & +1 Habit Stamp!');
    expect(full.detail).toBeNull();
  });

  it('splits the rinse seal', () => {
    const card = brushResultParts('💜 Fluoride Rinse Seal! +100 F⁻ • Spit out, no water for 30 min!');
    expect(card.icon).toBe('💜');
    expect(card.headline).toBe('Fluoride Rinse Seal! +100 F⁻');
    expect(card.detail).toBe('Spit out, no water for 30 min!');
  });

  it('splits translations the same way', () => {
    const zh = brushResultParts('🌱 不错哦，继续加油！+12 F⁻ • 刷满整整 2 分钟，就能获得习惯印章。');
    expect(zh.icon).toBe('🌱');
    expect(zh.headline).toBe('不错哦，继续加油！+12 F⁻');
    expect(zh.detail).toBe('刷满整整 2 分钟，就能获得习惯印章。');

    const fr = brushResultParts("💜 Bain de bouche fluoré ! +100 F⁻ • Recrache, pas d'eau pendant 30 min !");
    expect(fr.icon).toBe('💜');
    expect(fr.headline).toBe('Bain de bouche fluoré ! +100 F⁻');
    expect(fr.detail).toBe("Recrache, pas d'eau pendant 30 min !");
  });

  it('takes only a word without letters or digits as the icon', () => {
    const words = brushResultParts('Code imported! Your save is updated.');
    expect(words.icon).toBeNull();
    expect(words.headline).toBe('Code imported! Your save is updated.');
    expect(words.detail).toBeNull();

    const number = brushResultParts('+12 F⁻ • Brush again tonight');
    expect(number.icon).toBeNull();
    expect(number.headline).toBe('+12 F⁻');
    expect(number.detail).toBe('Brush again tonight');

    // an emoji with its variation selector is still one icon
    const watch = brushResultParts('⌚️ Brushed on Apple Watch!');
    expect(watch.icon).toBe('⌚️');
    expect(watch.headline).toBe('Brushed on Apple Watch!');
  });

  it('handles the edges', () => {
    const alone = brushResultParts('🌱');
    expect(alone.icon).toBeNull();
    expect(alone.headline).toBe('🌱');
    expect(alone.detail).toBeNull();

    const padded = brushResultParts('  🦷 Done!  ');
    expect(padded.icon).toBe('🦷');
    expect(padded.headline).toBe('Done!');
    expect(padded.text).toBe('🦷 Done!');

    // only the first bullet splits
    const three = brushResultParts('💜 One • Two • Three');
    expect(three.headline).toBe('One');
    expect(three.detail).toBe('Two • Three');

    // a bullet at the very end is no break
    const trailing = brushResultParts('🌱 Good try! • ');
    expect(trailing.headline).toBe('Good try! •');
    expect(trailing.detail).toBeNull();

    const empty = brushResultParts('');
    expect(empty.icon).toBeNull();
    expect(empty.headline).toBe('');
    expect(empty.detail).toBeNull();
  });

  it('every language keeps the emoji and the break, so the card needs no new text', () => {
    const dir = join(__dirname, '..', 'src/i18n/locales');
    const catalogs = readdirSync(dir)
      .filter((f) => /^[a-z]{2}\.json$/.test(f))
      .map((f) => [f.slice(0, 2), new CatalogMatcher(JSON.parse(readFileSync(join(dir, f), 'utf8')))] as const);
    const english = { translate: (s: string) => s };
    for (const [code, matcher] of [['en', english] as const, ...catalogs]) {
      const split: [string, string][] = [
        ['🌱', matcher.translate('🌱 Good try! +12 F⁻ • Brush the whole 2 minutes to earn a Habit Stamp.')],
        ['💜', matcher.translate('💜 Fluoride Rinse Seal! +100 F⁻ • Spit out, no water for 30 min!')],
      ];
      for (const [icon, text] of split) {
        const card = brushResultParts(text);
        expect(card.icon, `${code}: ${text}`).toBe(icon);
        expect(card.detail, `${code}: ${text}`).not.toBeNull();
        expect(card.headline, `${code}: ${text}`).toContain('+');
      }
      const whole: [string, string][] = [
        ['🌱', matcher.translate('🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.')],
        ['🦷', matcher.translate('🦷 Fresh Mint Smooth Bask! +100 F⁻ & +1 Habit Stamp!')],
      ];
      for (const [icon, text] of whole) {
        const card = brushResultParts(text);
        expect(card.icon, `${code}: ${text}`).toBe(icon);
        expect(card.headline.length, `${code}: ${text}`).toBeGreaterThan(0);
      }
    }
  });
});
