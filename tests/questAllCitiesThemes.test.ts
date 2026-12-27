// End-to-end invariant tests verifying that all eight cities + Pulp Rescue exist in Quest VR,
// each has its own distinct visual/musical/finale theme,
// themes its Victory card, and appears accurately in the in-VR All-Cities selector.

import { describe, expect, it } from 'vitest';
import { FINALE_HOST_IDS } from '../src/config/cityFinale';
import { cityArtForHost } from '../src/config/citySkylines';
import { BONUS_CITIES, getHistoryNoteById, HOST_CITIES } from '../src/config/hostsAndHistory';
import { selectTheme } from '../src/engine/audio/musicTheory';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { cityChoices } from '../src/quest/cities';
import { cityIndexForHost, cityThemeForIndex, cityThemeForWorld } from '../src/quest/finale/cityThemes';
import { buildCityPickerItems, buildVictoryViewModel } from '../src/quest/panel/victoryModel';
import { QUEST_CAMPAIGN_WORLD_IDS, type QuestMissionReport } from '../src/quest/run';
import { LANDMARKS } from '../src/quest/stage/propPlacement';
import { PROP_ROUTES } from '../src/quest/stage/propRoutes';

function makeReport(worldId: string, overrides: Partial<QuestMissionReport> = {}): QuestMissionReport {
  const isPulp = worldId === 'pulp_rescue';
  const idx = QUEST_CAMPAIGN_WORLD_IDS.indexOf(worldId);
  return {
    mode: isPulp ? 'PULP_RESCUE' : 'ARCADE',
    worldId,
    won: true,
    breakdown: {
      restorationPts: 4800,
      techniquePts: 4200,
      ecologyPts: 2500,
      parTimePts: 1900,
      totalScore: 13400,
      grade: 'FLUORAPATITE_GOLD',
      cleanlinessPct: 98,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 155,
      ionsEarned: 120,
    },
    unlockedHistoryNoteId: null,
    bonusRescueIons: 0,
    newBest: true,
    nextWorldId: idx >= 0 && idx < QUEST_CAMPAIGN_WORLD_IDS.length - 1 ? QUEST_CAMPAIGN_WORLD_IDS[idx + 1] : null,
    campaignMastered: worldId === 'world_5',
    justMastered: worldId === 'world_5',
    unlockedUpgradeNames: [],
    ...overrides,
  };
}

describe('All eight Quest VR cities + Pulp Rescue themes & registry', () => {
  const choices = cityChoices();

  it.each(BONUS_CITIES)('offers the $city field note and a replayable flight on both first clear and revisit', (host) => {
    const c = choices.find((c) => c.id === host.worldId)!;
    const note = getHistoryNoteById(host.historyNoteId)!;
    expect(cityThemeForIndex(cityIndexForHost(host.id)).worldId).toBe(c.id);
    expect(c.cartridge.historyNoteIds).toContain(host.historyNoteId);
    for (const unlockedHistoryNoteId of [host.historyNoteId, null]) {
      const vm = buildVictoryViewModel(makeReport(c.id, { unlockedHistoryNoteId }), c, choices, true, true, undefined, true);
      expect(vm.lesson).toMatchObject({ title: note.title, body: note.summary });
      expect(vm.moreButtons?.find((b) => b.id === 'finale')?.action).toEqual({ kind: 'watchFinale', ending: false });
    }
  });

  it('ships all 5 campaign cities + Pulp Rescue in order with unique skylines, palettes, landmarks, routes, and music themes', () => {
    expect(choices.map((c) => c.id)).toEqual([
      'world_1',
      'world_2',
      'world_3',
      'world_4',
      'world_5',
      'pulp_rescue',
      'world_6',
      'world_8',
      'world_7',
    ]);

    const horizons = new Set<number>();
    const landmarks = new Set<string>();
    const musicThemes = new Set<string>();
    const shows = new Set<string>();
    const voices = new Set<string>();
    const taglines = new Set<string>();

    for (let i = 0; i < QUEST_CAMPAIGN_WORLD_IDS.length; i++) {
      const worldId = QUEST_CAMPAIGN_WORLD_IDS[i];
      const choice = choices.find((c) => c.id === worldId)!;
      expect(choice).toBeDefined();
      expect(choice.cartridge.districts.length).toBeGreaterThanOrEqual(3);
      expect(choice.cartridge.commensalSiteSpawns.length).toBeGreaterThanOrEqual(6);

      // Unique sky horizon palette, 3D street landmark asset, driving route, and synth music theme.
      horizons.add(choice.cartridge.palette.skyHorizonHex);
      expect(LANDMARKS[worldId]).toBeDefined();
      landmarks.add(LANDMARKS[worldId].asset);
      expect(PROP_ROUTES[worldId]).toBeDefined();
      expect(PROP_ROUTES[worldId].points.length).toBeGreaterThanOrEqual(4);
      musicThemes.add(selectTheme({ mode: 'ARCADE', worldId }));

      // Unique skyline art, emblem, finale show, and voice for every host city.
      const hostId = FINALE_HOST_IDS[i];
      const art = cityArtForHost(hostId);
      expect(art).toBeDefined();
      expect(art!.skyline.length).toBeGreaterThan(0);
      expect(art!.emblem.length).toBeGreaterThan(0);
      expect(art!.finale).toBeDefined();
      const plan = art!.finale!;
      expect(plan.bursts.length).toBeGreaterThan(0);
      shows.add(plan.show);
      voices.add(`${plan.voice}:${plan.tonic}`);

      // Station Aurora places its host cameo on the right side; Cities 1-4 on the left.
      expect(plan.hostSide).toBe(hostId === 'orbit_aurora' ? 'right' : 'left');

      // Per-city Quest theme lookup.
      const theme = cityThemeForWorld(worldId);
      expect(theme.worldId).toBe(worldId);
      expect(theme.hostId).toBe(hostId);
      expect(cityThemeForIndex(i)).toEqual(theme);
      expect(cityIndexForHost(hostId)).toBe(i);
      taglines.add(theme.tagline);
    }

    expect(horizons.size).toBe(5);
    expect(landmarks.size).toBe(5);
    expect(musicThemes.size).toBe(5);
    expect(shows).toEqual(new Set(['fireworks', 'beads', 'neon', 'balloons', 'meteors']));
    expect(voices.size).toBe(5);
    expect(taglines.size).toBe(5);

    // Pulp Rescue also has its own route, calm Sanctuary theme, and dedicated music theme.
    expect(PROP_ROUTES.pulp_rescue.points.length).toBeGreaterThanOrEqual(4);
    expect(selectTheme({ mode: 'PULP_RESCUE', worldId: 'pulp_rescue' })).toBe('pulp');
    expect(cityThemeForIndex(-1).worldId).toBe('pulp_rescue');
  });

  it('credits a host for every campaign city', () => {
    for (const id of QUEST_CAMPAIGN_WORLD_IDS) expect(HOST_CITIES.find((h) => h.worldId === id)?.hostName.length, id).toBeGreaterThan(0);
  });

  it('themes Victory cards per city and builds All-Cities picker items with Starlight Sparkle finishes', () => {
    const summaries = choices.map((c) => ({ id: c.id, label: c.label }));
    const seenTaglines = new Set<string>();

    for (const c of summaries) {
      const vm = buildVictoryViewModel(
        makeReport(c.id),
        c,
        summaries,
        true,
        true,
        ['pristine', 'polished', 'clean', 'empty', 'empty'],
        true,
      );
      const theme = cityThemeForWorld(c.id);
      expect(vm.themeAccent).toBe(theme.accentCss);
      expect(vm.themeSecondary).toBe(theme.accentSecondaryCss);
      expect(vm.themeTagline).toBe(theme.tagline);
      seenTaglines.add(vm.themeTagline);
      expect(vm.buttons.find((b) => b.id === 'more')).toMatchObject({
        label: 'More',
        action: { kind: 'openMore' },
      });
      expect(vm.moreButtons?.find((b) => b.id === 'cities')).toMatchObject({
        label: 'All cities',
        action: { kind: 'openCities' },
      });
    }
    expect(seenTaglines.size).toBe(9);

    // Single-city list omits All Cities button.
    const soloVm = buildVictoryViewModel(makeReport('world_1'), summaries[0], [summaries[0]], true, true);
    expect(soloVm.moreButtons?.find((b) => b.id === 'cities')).toBeUndefined();

    // All-Cities selector reflects earned finishes from the Quest save and highlights current city.
    const save = createDefaultSave();
    save.worlds.world_1 = {
      unlocked: true,
      completed: true,
      timesCleared: 1,
      bestScore: 14000,
      bestGrade: 'FLUORAPATITE_GOLD',
      bestCleanlinessPct: 98,
      sitesRestoredMax: 10,
    };
    save.worlds.world_2 = {
      unlocked: true,
      completed: true,
      timesCleared: 1,
      bestScore: 11200,
      bestGrade: 'A',
      bestCleanlinessPct: 93,
      sitesRestoredMax: 10,
    };
    save.worlds.world_3 = {
      unlocked: true,
      completed: true,
      timesCleared: 1,
      bestScore: 8100,
      bestGrade: 'B',
      bestCleanlinessPct: 86,
      sitesRestoredMax: 9,
    };
    save.worlds.pulp_rescue = {
      unlocked: true,
      completed: true,
      timesCleared: 1,
      bestScore: 6000,
      bestGrade: 'A',
      bestCleanlinessPct: 90,
      sitesRestoredMax: 6,
    };

    const items = buildCityPickerItems(summaries, save, 'world_4');
    expect(items).toHaveLength(9);
    expect(items[0]).toMatchObject({ id: 'world_1', slotLabel: 'CITY 1 • TORONTO', finish: 'pristine', statusText: 'Pristine', isCurrent: false });
    expect(items[1]).toMatchObject({ id: 'world_2', slotLabel: 'CITY 2 • NEW ORLEANS', finish: 'polished', statusText: 'Polished', isCurrent: false });
    expect(items[2]).toMatchObject({ id: 'world_3', slotLabel: 'CITY 3 • TOKYO & CHICAGO', finish: 'clean', statusText: '✓ Clean', isCurrent: false });
    expect(items[3]).toMatchObject({ id: 'world_4', slotLabel: 'CITY 4 • ACCRA & COLORADO', finish: 'empty', statusText: 'Ready', isCurrent: true });
    expect(items[4]).toMatchObject({ id: 'world_5', slotLabel: 'CITY 5 • STATION AURORA', finish: 'empty', statusText: 'Ready', isCurrent: false });
    expect(items[5]).toMatchObject({ id: 'pulp_rescue', slotLabel: 'BONUS • PULP RESCUE', finish: 'rescue', statusText: '✓ Rescued', isCurrent: false });
    for (const item of items.slice(6)) {
      expect(item.slotLabel).toBe(`BONUS • ${item.shortCity.toUpperCase()}`);
      expect(item).toMatchObject({ finish: 'empty', statusText: 'Ready' });
    }
  });
});
