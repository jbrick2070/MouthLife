import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  pickReportPrimaryButtonId,
  reportRestoredWords,
  sampleScoreReveal,
} from '../src/ui/MissionReportOverlay';

describe('Mission report keyboard start & score celebration', () => {
  it('focuses the next dive after a win, replay after a loss, hub when there is no next world', () => {
    expect(pickReportPrimaryButtonId({ won: true, mode: 'ARCADE', nextWorldId: 'world_2', nextWorldTitle: 'Crescent Sulcus' })).toBe('btn-report-next');
    expect(pickReportPrimaryButtonId({ won: false, mode: 'ARCADE', nextWorldId: 'world_2', nextWorldTitle: 'Crescent Sulcus' })).toBe('btn-report-replay');
    expect(pickReportPrimaryButtonId({ won: true, mode: 'PULP_RESCUE', nextWorldId: null, nextWorldTitle: null })).toBe('btn-report-hub');
  });

  it('eases score numbers monotonically from 0 to target and lands immediately under reduced motion', () => {
    expect(sampleScoreReveal(2450, 0, false)).toBe(0);
    const quarter = sampleScoreReveal(2450, 0.25, false);
    const half = sampleScoreReveal(2450, 0.5, false);
    expect(quarter).toBeGreaterThan(2450 * 0.25); // ease-out leads linear
    expect(half).toBeGreaterThan(quarter);
    expect(sampleScoreReveal(2450, 1, false)).toBe(2450);

    // Reduced motion renders the final score on frame 0 with zero count-up
    expect(sampleScoreReveal(2450, 0, true)).toBe(2450);
    expect(sampleScoreReveal(2450, 0.3, true)).toBe(2450);
  });

});

describe('A finished city on the report: its name big, with a badge under it', () => {
  const ROOT = join(__dirname, '..');
  const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

  it('the badge is the first part of the translated "ARCH RESTORED • {0}", in every language', () => {
    expect(reportRestoredWords('ARCH RESTORED • PLAQUE CITY')).toBe('ARCH RESTORED');
    expect(reportRestoredWords('NO BREAK')).toBe('NO BREAK');
    const dir = join(ROOT, 'src/i18n/locales');
    const languages = readdirSync(dir).filter((f) => /^[a-z]{2}\.json$/.test(f));
    expect(languages.length).toBe(7); // English is the key itself
    for (const file of languages) {
      const table = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, string>;
      const whole = table['ARCH RESTORED • {0}'];
      expect(whole, file).toBeTruthy();
      expect(whole, file).toContain(' • {0}');
      const words = reportRestoredWords(whole.replace('{0}', 'X'));
      expect(words.length, file).toBeGreaterThan(0);
      expect(words, file).not.toContain('•');
    }
  });

  it('shows only for a city won, in both editions, and pops in only without Reduce Motion', () => {
    const web = read('src/ui/MissionReportOverlay.ts');
    expect(web).toContain("won && mode === 'ARCADE' && worldTitle");
    expect(web).toContain("this.isReducedMotionActive() ? '' : ' report-city-pop'");
    const css = read('src/styles/main.css');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n\s*\.report-city-pop \{\n\s*animation: none;/);
    const native = read('native-apple/MouthLifeApp/UI/MissionReportView.swift');
    expect(native).toContain('if won && mode != .pulpRescue {');
    expect(native).toContain('.components(separatedBy: " • ").first');
    expect(native).toContain('guard !reduceMotion else { return }');
  });
});
