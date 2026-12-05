import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BrushCoachCopy, COACH_LANGUAGE_INFO } from '../src/config/brushCoach';

// Hong Kong (zh-HK, owner 4 December 2026): Taiwan's Traditional text with Hong Kong wording where
// Hong Kong writes differently, in standard written Chinese on screen, and spoken Cantonese only in
// the cues the Cantonese voice reads. Native twin: ChineseHongKongTests.swift.

const ROOT = join(__dirname, '..');

/** Characters only Simplified writes (as in chineseLocales.test.ts). */
const SIMPLIFIED_ONLY = /[线齿侧龈钟备开点这们说话时为过还发让对动关门间问题么吗边应该样头学习种实现产买卖网络软视频气爱书长张乐图币数据设录选择换复记忆护脸颊冲测试储传]/u;

// Colloquial Cantonese that belongs in speech, not on screen (Hong Kong's interface is standard written Chinese).
const COLLOQUIAL_CANTONESE = /[唔嘅咗喺啲嘢喇冇嚟咁佢哋]/u;

describe('Traditional Chinese for Hong Kong', () => {
  const zhHK: Record<string, string> = JSON.parse(readFileSync(join(ROOT, 'src/i18n/locales/zh-HK.json'), 'utf8'));
  const zhHant: Record<string, string> = JSON.parse(readFileSync(join(ROOT, 'src/i18n/locales/zh-Hant.json'), 'utf8'));
  const en: string[] = JSON.parse(readFileSync(join(ROOT, 'src/i18n/strings.en.json'), 'utf8'));

  it('covers every string in standard written Chinese: no Simplified, no colloquial Cantonese', () => {
    expect(en.filter((s) => !(s in zhHK))).toEqual([]);
    expect(Object.entries(zhHK).filter(([, v]) => SIMPLIFIED_ONLY.test(v))).toEqual([]);
    expect(Object.entries(zhHK).filter(([, v]) => COLLOQUIAL_CANTONESE.test(v))).toEqual([]);
  });

  it('is Taiwan’s text with Hong Kong wording where Hong Kong writes it differently', () => {
    const same = en.filter((s) => zhHK[s] === zhHant[s]).length;
    // most of the game reads the same in both; a file that differs everywhere was translated afresh
    expect(same / en.length).toBeGreaterThan(0.5);
    expect(same).toBeLessThan(en.length);
  });

  it('keeps on-screen coach copy written, and gives the Cantonese voice spoken Cantonese cues', () => {
    expect(BrushCoachCopy.hubStartBrushLabel('zh-HK')).toBe(BrushCoachCopy.hubStartBrushLabel('zh-Hant'));
    expect(BrushCoachCopy.surfaceActionBadge(0, 'zh-HK')).toEqual(BrushCoachCopy.surfaceActionBadge(0, 'zh-Hant'));
    for (const i of [0, 1, 2]) {
      for (const line of Object.values(BrushCoachCopy.mouthwashHeadline(i, 'zh-HK'))) {
        expect(SIMPLIFIED_ONLY.test(line) || COLLOQUIAL_CANTONESE.test(line), line).toBe(false);
      }
    }
    const words = (['floss', 'rinse', 'done'] as const).map((w) => BrushCoachCopy.spokenStageWord(w, 'zh-HK'));
    expect(words).not.toEqual((['floss', 'rinse', 'done'] as const).map((w) => BrushCoachCopy.spokenStageWord(w, 'zh-Hant')));
    for (const w of words) expect(SIMPLIFIED_ONLY.test(w), w).toBe(false);
    expect(COACH_LANGUAGE_INFO['zh-HK'].bcp47VoiceCode).toBe('zh-HK');
  });

  it('loads as a language pack', async () => {
    const { availableUiLanguages } = await import('../src/i18n/uiTranslator');
    expect(availableUiLanguages()).toContain('zh-HK');
  });
});
