import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Japanese is standard, easy-to-read Japanese for all ages (owner decision, 4 December 2026):
// everyday Joyo kanji, plain polite です/ます, katakana for sounds like ピカピカ. Not the
// hiragana-heavy children's style the first translation pass used. Play-path words stay friendly:
// 菌 and 歯の神経 rather than 細菌 and 歯髄. "Good try!" reads お疲れさま！ on the watch and phone.

const ROOT = join(__dirname, '..');
const ja: Record<string, string> = JSON.parse(readFileSync(join(ROOT, 'src/i18n/locales/ja.json'), 'utf8'));
const glossary: Record<string, string> = JSON.parse(readFileSync(join(ROOT, 'src/i18n/locales/ja.glossary.json'), 'utf8'));

/** Spellings of the children's style, with the standard form the app uses instead. */
const CHILDISH: [RegExp, string][] = [
  [/歯みがき/, '歯磨き'],
  [/フッそ/, 'フッ素'],
  [/しゅうかん/, '習慣'],
  [/ばいきん/, '菌'],
  [/おさとう/, '糖分'],
  [/だよ！/, 'です！'],
  [/そうさ/, '操作'],
  [/みが[かきくけこ]/, '磨く'],
  [/いどう/, '移動'],
  [/へんこう/, '変更'],
  [/エナメルしつ/, 'エナメル質'],
  [/そめだし/, '染め出し'],
  [/Miswakのいずみ/, 'ミスワクの泉'],
  [/まんたん/, '満タン'],
];

describe('Japanese reads as standard Japanese for all ages', () => {
  it.each(CHILDISH)('no on-screen string uses %s (the app writes %s)', (pattern) => {
    const offenders = Object.entries(ja).filter(([, tr]) => pattern.test(tr));
    expect(offenders).toEqual([]);
  });

  it('the glossary the translator reads uses kanji for the game terms', () => {
    expect(glossary['Fluoride Ions']).toBe('フッ素イオン');
    expect(glossary['Habit Stamps']).toBe('習慣スタンプ');
    expect(glossary['Brush-Along']).toBe('一緒に歯磨き');
    expect(glossary['Sync Code']).toBe('同期コード');
    expect(glossary.enamel).toBe('エナメル質');
    expect(glossary['Pulp Rescue']).toBe('歯の神経レスキュー');
    for (const term of Object.values(glossary)) expect(term, term).not.toMatch(/フッそ|しゅうかん|みがき|ひろば/);
  });

  it('the play path says 歯の神経 and 菌, not the textbook 歯髄 and 細菌', () => {
    for (const english of ['Pulp', 'PULP RESCUED!', '🚨 90s Pulp Rescue!', 'Emergency Pulp Rescue!', 'Patching… the pulp is safe!', 'Pulp: {0}% more — scrub!']) {
      expect(ja[english], english).toContain('歯の神経');
      expect(ja[english], english).not.toContain('歯髄');
    }
    expect(ja['How Can Tiny Germs Melt Something Harder Than Iron?']).toContain('菌');
    expect(ja['How Can Tiny Germs Melt Something Harder Than Iron?']).not.toContain('細菌');
  });

  it('"Good try!" is お疲れさま！ on the phone, as on the watch', () => {
    expect(ja['🌱 GOOD TRY!']).toBe('🌱 お疲れさま！');
    expect(ja['🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.']).toMatch(/^🌱 お疲れさま！ /);
    const watch = readFileSync(join(ROOT, 'native-apple/Sources/MouthLifeCore/Watch/WatchCopy.swift'), 'utf8');
    expect(watch).toContain('.goodTry: "お疲れさま！"');
  });

  it('the widgets use kanji and polite words', () => {
    const widget = readFileSync(join(ROOT, 'native-apple/Sources/MouthLifeCore/Widget/WidgetCopy.swift'), 'utf8');
    expect(widget).toContain('.timeToBrush: "歯磨きの時間です！"');
    expect(widget).not.toMatch(/はみがき|きょう|だよ！/);
  });
});
