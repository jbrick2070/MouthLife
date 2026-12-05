import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BrushCoachCopy, COACH_LANGUAGES, COACH_LANGUAGE_INFO, detectCoachLanguage } from '../src/config/brushCoach';
import { pickVoice } from '../src/engine/audio/VoiceCoach';
import { documentLanguageTag, languageOfLocaleFile } from '../src/i18n/uiTranslator';

// Three Chinese locales (owner, 4 December 2026): `zh` stays Simplified (Mainland voice), `zh-Hant`
// is Traditional for Taiwan (Taiwan Mandarin voice), `zh-HK` is Traditional for Hong Kong and Macau
// (Cantonese voice). The language code is not in the ML2: Sync Code: it lives beside the save, in
// `mouthlife.voiceCoach.language` (web) and the app's UserDefaults. Native twin: ChineseLocaleTests.swift.

const ROOT = join(__dirname, '..');

describe('Chinese: three locales', () => {
  it('lists Simplified, Taiwan and Hong Kong, keeping the old code for Simplified', () => {
    expect(COACH_LANGUAGES).toEqual(expect.arrayContaining(['zh', 'zh-Hant', 'zh-HK']));
    expect(COACH_LANGUAGE_INFO.zh.nativeName).toBe('简体中文');
    expect(COACH_LANGUAGE_INFO['zh-Hant'].nativeName).toBe('繁體中文（台灣）');
    expect(COACH_LANGUAGE_INFO['zh-HK'].nativeName).toBe('繁體中文（香港）');
  });

  it('speaks Mainland Mandarin, Taiwan Mandarin and Cantonese', () => {
    expect(COACH_LANGUAGE_INFO.zh.bcp47VoiceCode).toBe('zh-CN');
    expect(COACH_LANGUAGE_INFO['zh-Hant'].bcp47VoiceCode).toBe('zh-TW');
    expect(COACH_LANGUAGE_INFO['zh-HK'].bcp47VoiceCode).toBe('zh-HK');
  });

  it('shows no flag beside any Chinese entry', () => {
    for (const code of ['zh', 'zh-Hant', 'zh-HK'] as const) expect(COACH_LANGUAGE_INFO[code].flagEmoji, code).toBe('');
  });
});

describe('Chinese: picking the locale from the browser list (script first, then region)', () => {
  const cases: [string, string][] = [
    ['zh-Hant-TW', 'zh-Hant'],
    ['ZH-Hant-TW', 'zh-Hant'],
    ['zh-TW', 'zh-Hant'],
    ['zh_TW', 'zh-Hant'],
    ['zh-Hant', 'zh-Hant'],
    ['zh-HK', 'zh-HK'],
    ['zh-Hant-HK', 'zh-HK'],
    ['zh-MO', 'zh-HK'],
    ['zh-Hant-MO', 'zh-HK'],
    ['yue', 'zh-HK'],
    ['yue-HK', 'zh-HK'],
    ['yue-Hant-HK', 'zh-HK'],
    ['zh-Hans-CN', 'zh'],
    ['zh-CN', 'zh'],
    ['zh-SG', 'zh'],
    ['zh-MY', 'zh'],
    ['zh', 'zh'],
    ['zh-Hans', 'zh'],
    ['zh-Hans-HK', 'zh'],
  ];
  it.each(cases)('%s -> %s', (tag, want) => {
    expect(detectCoachLanguage([tag])).toBe(want);
  });

  it('still takes the first supported language in the list', () => {
    expect(detectCoachLanguage(['it-IT', 'zh-TW', 'en-US'])).toBe('zh-Hant');
    expect(detectCoachLanguage(['en-US', 'zh-HK'])).toBe('en');
    // a two-letter prefix is not enough: "zu" is Zulu
    expect(detectCoachLanguage(['zu-ZA'])).toBe('en');
  });
});

describe('Chinese: choosing a voice', () => {
  const local = (lang: string) => ({ lang, localService: true });

  it('takes the exact region first', () => {
    const all = [local('zh-HK'), local('zh-CN'), local('zh-TW')];
    expect(pickVoice(all, 'zh-TW')).toBe(2);
    expect(pickVoice(all, 'zh-CN')).toBe(1);
    expect(pickVoice(all, 'zh-HK')).toBe(0);
  });

  it('for Mandarin, prefers the other Mandarin voice, and Cantonese only as a last resort', () => {
    expect(pickVoice([local('zh-HK'), local('zh-CN')], 'zh-TW')).toBe(1);
    expect(pickVoice([local('zh-HK'), local('zh-TW')], 'zh-CN')).toBe(1);
    expect(pickVoice([local('zh-HK')], 'zh-TW')).toBe(0);
    // Android reports cmn / yue tags
    expect(pickVoice([local('yue-HK'), local('cmn-TW')], 'zh-CN')).toBe(1);
  });

  it('for Cantonese, prefers another Cantonese voice, then Taiwan Mandarin (it reads Traditional), then Mainland', () => {
    expect(pickVoice([local('zh-CN'), local('yue-HK')], 'zh-HK')).toBe(1);
    expect(pickVoice([local('zh-CN'), local('zh-MO')], 'zh-HK')).toBe(1);
    expect(pickVoice([local('zh-CN'), local('zh-TW')], 'zh-HK')).toBe(1);
    expect(pickVoice([local('zh-CN')], 'zh-HK')).toBe(0);
  });

  it('never picks a Chinese voice that is not on the device', () => {
    expect(pickVoice([{ lang: 'zh-TW', localService: false }, local('en-US')], 'zh-TW')).toBe(-1);
  });
});

describe('Chinese: the page and its language packs', () => {
  it('tells the browser the script, so it draws the right glyphs', () => {
    expect(documentLanguageTag('zh')).toBe('zh-Hans');
    expect(documentLanguageTag('zh-Hant')).toBe('zh-Hant');
    expect(documentLanguageTag('zh-HK')).toBe('zh-HK');
    expect(documentLanguageTag('ja')).toBe('ja');
    expect(documentLanguageTag('en')).toBe('en');
  });

  it('finds language packs with a script or region in their name, never the glossaries', () => {
    expect(languageOfLocaleFile('./locales/zh.json')).toBe('zh');
    expect(languageOfLocaleFile('./locales/zh-Hant.json')).toBe('zh-Hant');
    expect(languageOfLocaleFile('./locales/zh-HK.json')).toBe('zh-HK');
    expect(languageOfLocaleFile('./locales/zh-Hant.glossary.json')).toBeNull();
    expect(languageOfLocaleFile('./locales/de.glossary.json')).toBeNull();
  });
});

describe('Chinese: the translation scripts know all three', () => {
  for (const script of ['i18n-translate.mjs', 'i18n-review.mjs']) {
    it(`${script} accepts zh-Hant and zh-HK`, () => {
      const res = spawnSync(process.execPath, [join(ROOT, 'scripts', script)], { encoding: 'utf8' });
      expect(res.status).toBe(2);
      expect(res.stderr).toMatch(/zh\|zh-Hant\|zh-HK/);
    });
  }

  it('the review script treats both Traditional files as CJK', () => {
    const src = readFileSync(join(ROOT, 'scripts/i18n-review.mjs'), 'utf8');
    expect(src).toMatch(/CJK = new Set\(\[[^\]]*'zh-Hant'[^\]]*'zh-HK'/);
  });

  it('the native generator accepts language files with a script or region', () => {
    const src = readFileSync(join(ROOT, 'scripts/i18n-native.mjs'), 'utf8');
    expect(src).not.toMatch(/\^\[a-z\]\{2\}\\\.json\$/);
  });
});

// Characters that only Simplified writes (each has a different Traditional form). Ambiguous ones
// such as 后, 里, 面 and 干 are left out: Traditional uses them too.
const SIMPLIFIED_ONLY = /[线齿侧龈钟备开点这们说话时为过还发让对动关门间问题么吗边应该样头学习种实现产买卖网络软件视频气爱书长张乐图币数据设录选择换复记忆护脸颊冲测试储传]/u;

describe('Traditional Chinese for Taiwan', () => {
  const zhHant: Record<string, string> = JSON.parse(readFileSync(join(ROOT, 'src/i18n/locales/zh-Hant.json'), 'utf8'));
  const en: string[] = JSON.parse(readFileSync(join(ROOT, 'src/i18n/strings.en.json'), 'utf8'));

  it('translates every on-screen string, with no Simplified characters left', () => {
    expect(en.filter((s) => !(s in zhHant))).toEqual([]);
    expect(Object.entries(zhHant).filter(([, v]) => SIMPLIFIED_ONLY.test(v))).toEqual([]);
  });

  it('has its own brushing-coach copy in Taiwan wording, not the Simplified rows', () => {
    const outside = BrushCoachCopy.surfaceActionBadge(0, 'zh-Hant');
    expect(outside.headline).toContain('牙齦邊緣');
    const lines = [
      ...[0, 1, 2, 3].map((q) => BrushCoachCopy.quadrantLabel(q, 'zh-Hant')),
      ...[0, 1, 2].flatMap((s) => Object.values(BrushCoachCopy.surfaceActionBadge(s, 'zh-Hant'))),
      ...[0, 1, 2].flatMap((i) => Object.values(BrushCoachCopy.flossHeadline(i === 0, 'flossPick', i, 'zh-Hant'))),
      ...Object.values(BrushCoachCopy.flossHeadline(true, 'stringFloss', 0, 'zh-Hant')),
      BrushCoachCopy.hubStartBrushLabel('zh-Hant', true),
      BrushCoachCopy.hubStartBrushLabel('zh-Hant', false),
      ...Object.values(BrushCoachCopy.actionButtonLabels('zh-Hant')),
      ...Object.values(BrushCoachCopy.mouthwashButtonLabels(true, 'zh-Hant')),
      ...Object.values(BrushCoachCopy.stageStartLabels('zh-Hant')),
      ...Object.values(BrushCoachCopy.skipToFlossLabels('zh-Hant')),
      ...[0, 1, 2].flatMap((i) => Object.values(BrushCoachCopy.mouthwashHeadline(i, 'zh-Hant'))),
      ...[0, 1, 2, 3].map((q) => BrushCoachCopy.spokenQuadrantNumber(q, 'zh-Hant')),
      ...(['floss', 'rinse', 'done'] as const).map((w) => BrushCoachCopy.spokenStageWord(w, 'zh-Hant')),
      BrushCoachCopy.gyroSwishStatusLabel(true, 'zh-Hant'),
      BrushCoachCopy.gyroSwishStatusLabel(false, 'zh-Hant'),
    ];
    expect(lines.filter((l) => !l || SIMPLIFIED_ONLY.test(l))).toEqual([]);
    expect(BrushCoachCopy.hubStartBrushLabel('zh-Hant')).not.toBe(BrushCoachCopy.hubStartBrushLabel('zh'));
    expect(BrushCoachCopy.spokenStageWord('floss', 'zh-Hant')).toBe('牙線。');
  });

  it('loads as a language pack', async () => {
    const { availableUiLanguages } = await import('../src/i18n/uiTranslator');
    expect(availableUiLanguages()).toContain('zh-Hant');
  });
});
