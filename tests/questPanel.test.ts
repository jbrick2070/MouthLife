import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { fitGoalText, panelModel } from '../src/quest/panel/panelModel';
import { panelPlacement, panelText } from '../src/quest/panel/WorldPanel';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// The world panel (src/quest/panel/): the zone bar and the goal line from the shared HUD helpers,
// the goal fitted to the card without cutting it, and where the panel stands.

/** A stand-in for canvas measureText: every character `0.55 * px` wide. */
const measure = (text: string, px: number) => [...text].length * px * 0.55;

describe('fitting the goal line', () => {
  it('a short line stays one line at the starting size', () => {
    expect(fitGoalText('Restore 7 colonies', 960, measure)).toEqual({ fontPx: 52, lines: ['Restore 7 colonies'] });
  });

  it('a longer line shrinks on one line first', () => {
    const text = 'Restore 10 colonies — scrub glowing rings!'; // 42 characters
    const fit = fitGoalText(text, 960, measure);
    expect(fit.lines).toEqual([text]);
    expect(fit.fontPx).toBeLessThan(52);
    expect(fit.fontPx).toBeGreaterThanOrEqual(34);
    expect(measure(text, fit.fontPx)).toBeLessThanOrEqual(960);
  });

  it('a much longer line (another language) goes to two lines, broken at a space, never cut', () => {
    const text = 'Stelle 10 Kolonien wieder her — schrubbe die leuchtenden Ringe, bis alles glänzt!';
    const fit = fitGoalText(text, 960, measure);
    expect(fit.lines).toHaveLength(2);
    expect(fit.lines.join(' ')).toBe(text);
    for (const l of fit.lines) expect(measure(l, fit.fontPx)).toBeLessThanOrEqual(960);
  });

  it('a script without spaces breaks mid-string and keeps every character', () => {
    const text = '光る輪をこすって10個のコロニーを元に戻そう、全部きれいになるまでがんばろう';
    const fit = fitGoalText(text, 960, (s, px) => [...s].length * px);
    expect(fit.lines).toHaveLength(2);
    expect(fit.lines.join('')).toBe(text);
  });
});

describe('the panel model', () => {
  it("Toronto at the start: three zones as wide as they are, the goal translated through t()", () => {
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const m = panelModel(city.session, city.mode, (s) => `«${s}»`);
    expect(m.goalEnglish).toBe('Restore 10 colonies — scrub glowing rings!');
    expect(m.goal).toBe('«Restore 10 colonies — scrub glowing rings!»');
    expect(m.segments).toHaveLength(3);
    expect(m.segments.reduce((a, s) => a + s.width, 0)).toBeCloseTo(1, 9);
    expect(m.segments.map((s) => s.sealed)).toEqual([false, false, false]);
    // HYDRA-1 starts in the first zone.
    expect(m.segments.map((s) => s.here)).toEqual([true, false, false]);
    // No keyboard hints on the controller's goal line.
    expect(m.goalEnglish).not.toMatch(/\[/);
    stage.dispose();
  });

  it('Pulp Rescue: the countdown line', () => {
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.pulp_rescue, createDefaultSave());
    const m = panelModel(city.session, city.mode, (s) => s);
    expect(m.goalEnglish).toMatch(/^Pulp: \d+% more • \d+s left — scrub!$/);
    stage.dispose();
  });

  it('draws a five-point star where the shared line has a sparkle', () => {
    expect(panelText('✨ All zones sealed — you did it!')).toBe('★ All zones sealed — you did it!');
    expect(panelText('Restore 7 colonies')).toBe('Restore 7 colonies');
  });
});

describe('where the panel stands', () => {
  const table = { width: 1.2, depth: 0.75, height: 0.74 };
  it('just beyond the far edge of the table, its foot above the skyline', () => {
    const p = panelPlacement(table, 0.9);
    expect(p.z).toBeCloseTo(-table.depth / 2 - 0.02, 9);
    expect(p.y - 0.1).toBeGreaterThanOrEqual(0.9 + 0.04 - 1e-9);
  });

  it('with no skyline, a little above the table', () => {
    const p = panelPlacement(table, null);
    expect(p.y - 0.1).toBeGreaterThanOrEqual(table.height + 0.12 - 1e-9);
  });
});
