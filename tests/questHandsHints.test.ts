// On-screen hints name only what the player holds, and two lines that stayed partly English or fixed to "A".

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getWorldDentalLesson } from '../src/config/dentalChart';
import { HISTORICAL_FIELD_NOTES } from '../src/config/hostsAndHistory';
import { FinalePlaques } from '../src/quest/finale/FinalePlaques';
import { setVrLanguage } from '../src/quest/i18n/vrText';
import { controlNames, nextInputKind, type ControlNames } from '../src/quest/input/controlLabels';
import { buildPauseButtons } from '../src/quest/panel/cards/pauseCard';
import { drawVictoryCard } from '../src/quest/panel/cards/victoryCard';
import { OverlayCard } from '../src/quest/panel/OverlayCard';
import { stubTextMeasure } from '../src/quest/panel/uiKit';
import { buildSettingsTabRows, buildVictoryViewModel, type SettingsMutationState } from '../src/quest/panel/victoryModel';
import { DEFAULT_COMFORT_PREFS } from '../src/quest/comfortPrefs';
import type { QuestMissionReport } from '../src/quest/run';

let texts: string[] = [];

function recordingContext(): CanvasRenderingContext2D {
  const state: Record<string, unknown> = {
    font: '',
    measureText: (s: string) => ({ width: [...s].length * 11 }),
    fillText: (s: string) => texts.push(String(s)),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  };
  return new Proxy(state, {
    get: (target, prop) => (prop in target ? target[prop as string] : () => undefined),
    set: (target, prop, value) => {
      target[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

let savedDocument: unknown;
beforeEach(() => {
  savedDocument = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    documentElement: { lang: 'en' },
    createElement: () => ({ width: 0, height: 0, getContext: () => recordingContext() }),
  };
});
afterEach(() => {
  (globalThis as { document?: unknown }).document = savedDocument;
});
afterAll(async () => {
  await setVrLanguage('en');
});

const PADS = controlNames({ hand: 'right', oneHanded: false });
const LEFT_PADS = controlNames({ hand: 'left', oneHanded: false });
const HANDS = controlNames({ hand: 'right', oneHanded: false, inputKind: 'hands' });
const GAZE = controlNames({ hand: 'left', oneHanded: false, inputKind: 'gaze' });

const CITIES = [
  { id: 'world_1', label: 'Plaque City' },
  { id: 'world_2', label: 'Gumline Crescent' },
];

function report(over: Partial<QuestMissionReport> = {}): QuestMissionReport {
  return {
    worldId: 'world_1',
    mode: 'ARCADE',
    won: true,
    nextWorldId: 'world_2',
    bonusRescueIons: 0,
    newBest: false,
    campaignMastered: false,
    justMastered: false,
    unlockedHistoryNoteId: null,
    unlockedUpgradeNames: [],
    breakdown: {
      restorationPts: 5000,
      techniquePts: 1500,
      ecologyPts: 2500,
      parTimePts: 1000,
      totalScore: 10000,
      grade: 'S',
      cleanlinessPct: 96,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 120,
      ionsEarned: 35,
    },
    ...over,
  };
}

const vm = buildVictoryViewModel(report(), CITIES[0], CITIES, true, true);

const SETTINGS: SettingsMutationState = {
  comfort: { ...DEFAULT_COMFORT_PREFS },
  muted: false,
  musicVolume: 0.35,
  sfxVolume: 0.65,
  musicSource: 'songs',
  finaleMode: 'ride',
  reducedMotion: false,
};

/** Each surface, shown on one OverlayCard so that a change of hands has to redraw it. */
function surfaces(): Record<string, (names: ControlNames) => void> {
  const card = new OverlayCard();
  const victory = (moreOpen: boolean) => (names: ControlNames) =>
    card.showVictory(vm, 1, 0, null, 1, false, { view: 'result', moreOpen, controlNames: names });
  const pause = (confirmRestart: boolean) => (names: ControlNames) =>
    card.showPause({
      cityId: 'world_1',
      cityTitle: 'Plaque City',
      buttons: buildPauseButtons(confirmRestart ? { confirmRestart } : {}),
      confirmRestart,
      selectedIndex: 0,
      pointer: null,
      controlNames: names,
    });
  return {
    pause: pause(false),
    'pause restart question': pause(true),
    cities: (names) => card.showCities([], '', 0, null, 1, false, names),
    settings: (names) =>
      card.showSettings(buildSettingsTabRows('play', { ...SETTINGS, currentCityLabel: 'Toronto' }), 0, null, 1, false, 'play', names),
    victory: victory(false),
    'victory More': victory(true),
  };
}

const drawnBy = (draw: () => void): string => {
  texts = [];
  draw();
  return texts.join(' ');
};

const FOOTER = { en: 'Point and pinch, or touch a button', de: 'Zeigen und kneifen oder eine Taste berühren' } as const;

describe('bare hands and look-and-pinch hints', () => {
  for (const lang of ['en', 'de'] as const) {
    for (const surface of ['pause', 'pause restart question', 'cities', 'settings', 'victory', 'victory More']) {
      it(`${surface} (${lang}) redraws its footer without Trigger or Stick when the controllers are put down`, async () => {
        await setVrLanguage(lang);
        const show = surfaces()[surface];
        expect(drawnBy(() => show(PADS))).toContain('Trigger');
        for (const names of [HANDS, GAZE]) {
          const drawn = drawnBy(() => show(names));
          expect(drawn.replace(/\s+/g, ' ')).toContain(FOOTER[lang]);
          expect(drawn).not.toMatch(/Trigger|\bStick\b/);
        }
      });
    }

    it(`the flight's take-off line (${lang}) names no Trigger or Stick for hands`, async () => {
      await setVrLanguage(lang);
      let now = 0;
      const plaques = new FinalePlaques(0, ['pristine', 'empty', 'empty', 'empty', 'empty'], 4, () => (now += 1000));
      const show = (names: ControlNames) => () => plaques.updateCityHud(0, false, 'ride', true, 0, true, names);
      expect(drawnBy(show(PADS))).toContain('Trigger');
      for (const names of [HANDS, GAZE]) {
        const drawn = drawnBy(show(names));
        expect(drawn).toContain(lang === 'en' ? 'Take off' : 'Abheben');
        // The banner is 900 px wide, less its margins, and draws this line at 600 25px.
        const line = texts.find((s) => s.includes(lang === 'en' ? 'Take off' : 'Abheben'))!;
        expect(stubTextMeasure(line, 25, 600)).toBeLessThanOrEqual(852);
        expect(drawn).not.toMatch(/Trigger|\bStick\b/);
      }
      plaques.dispose();
    });
  }
});

describe('left-handed controllers', () => {
  it('the victory card names X, not A, in every language', async () => {
    for (const lang of ['en', 'de', 'es', 'fr', 'ja', 'ko', 'pt', 'zh', 'zh-HK', 'zh-Hant'] as const) {
      await setVrLanguage(lang);
      const show = surfaces().victory;
      const footer = (names: ControlNames) => {
        drawnBy(() => show(names));
        return texts.filter((t) => /Trigger|Gatillo|Gâchette|トリガー|트리거|Gatilho|扳/.test(t)).join(' ');
      };
      const right = footer(PADS);
      const left = footer(LEFT_PADS);
      expect(left, lang).toMatch(/X/);
      expect(left, lang).not.toMatch(/(^|[^A-Za-z])A(?![A-Za-z])/);
      expect(right, lang).toMatch(/A/);
    }
  });
});

describe('the victory note line', () => {
  const ROOT = join(__dirname, '..');
  const pack = (path: string): Record<string, string> => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
  const squash = (s: string): string => s.replace(/\s+/g, '');
  const WORLDS = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue'];

  it('writes New Orleans wholly in German', async () => {
    await setVrLanguage('de');
    const note = buildVictoryViewModel(
      report({ worldId: 'world_2', unlockedHistoryNoteId: HISTORICAL_FIELD_NOTES[2].id }),
      CITIES[1],
      CITIES,
      true,
      true,
    );
    const drawn = drawnBy(() =>
      drawVictoryCard(recordingContext(), {
        vm: note, view: 'fact', moreOpen: false, armProgress: 1, selectedIndex: 0, reveal01: 1,
        litStars: 5, hasTrophyBeside: false, textSize: 1, highContrast: false,
      }),
    );
    expect(squash(drawn)).toContain(squash('1819 & 1948 New Orleans • Zahnfleischrand • Zähne #21–#28 (FDI 34–44)'));
    expect(drawn).not.toMatch(/Gumline|Teeth/);
  });

  it('translates the years and the teeth in every world and language, with and without a field note', async () => {
    for (const lang of ['en', 'de', 'es', 'fr', 'ja', 'ko', 'pt', 'zh', 'zh-HK', 'zh-Hant']) {
      await setVrLanguage(lang as 'de');
      const merged =
        lang === 'en' ? {} : { ...pack(`src/i18n/locales/${lang}.json`), ...pack(`src/quest/i18n/locales/vr-${lang}.json`) };
      const t = (s: string): string => (merged as Record<string, string>)[s] ?? s;
      for (const [i, worldId] of WORLDS.entries()) {
        const mode = worldId === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE';
        const teeth = getWorldDentalLesson(worldId, mode).focusTeethBadge;
        for (const note of [HISTORICAL_FIELD_NOTES[i], null]) {
          const model = buildVictoryViewModel(
            report({ worldId, mode, unlockedHistoryNoteId: note?.id ?? null }),
            CITIES[0],
            CITIES,
            true,
            true,
          );
          const drawn = drawnBy(() =>
            drawVictoryCard(recordingContext(), {
              vm: model, view: 'fact', moreOpen: false, armProgress: 1, selectedIndex: 0, reveal01: 1,
              litStars: 5, hasTrophyBeside: false, textSize: 1, highContrast: false,
            }),
          );
          const line = note ? `${t(note.yearLabel)} • ${t(teeth)}` : t(teeth);
          expect(squash(drawn), `${worldId} ${lang} ${note ? 'note' : 'pearl'}`).toContain(squash(line));
        }
      }
    }
  });
});

describe('what the hints name', () => {
  const none = { presenting: true, modality: 'none', hands: false, lookAndPinch: false } as const;
  it('stays the same while nothing is in view in VR, and follows what comes back', () => {
    expect(nextInputKind('hands', none)).toBe('hands');
    expect(nextInputKind('controllers', none)).toBe('controllers');
    expect(nextInputKind('hands', { ...none, modality: 'controllers' })).toBe('controllers');
    expect(nextInputKind('controllers', { ...none, modality: 'hands', hands: true })).toBe('hands');
  });
  it('is look-and-pinch once that was seen, and controllers outside VR', () => {
    expect(nextInputKind('controllers', { ...none, lookAndPinch: true })).toBe('gaze');
    expect(nextInputKind('hands', { ...none, presenting: false })).toBe('controllers');
  });
});
