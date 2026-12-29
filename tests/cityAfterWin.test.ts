import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import type { MouthLifeSaveV2 } from '../src/engine/types';
import {
  createDefaultSave, createDefaultWorldRecord, decodeSaveFromSyncCode, encodeSaveToSyncCode,
  SAVE_STORAGE_KEY, SaveSystem,
} from '../src/engine/persistence/SaveSystem';
import { BONUS_CITIES, getHistoryNoteById, HOST_CITIES } from '../src/config/hostsAndHistory';
import { getWorldDentalLesson } from '../src/config/dentalChart';
import { BONUS_WORLD_IDS, getCartridgeById } from '../src/worlds/worldRegistry';
import { cityAfterWin, isCampaignWorldUnlocked, reportNextCity } from '../src/ui/hudHelpers';
import transfers from './fixtures/cityTransfers.json';

const cleaned = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { completed: true }]));

// After a win the score screen points at the next city, never at the one just finished.
// Native twin: CityAfterWinTests.swift.
describe('the city after a win', () => {
  it('is the next one in the campaign', () => {
    expect(cityAfterWin('world_1', cleaned('world_1'))).toBe('world_2');
    expect(cityAfterWin('world_4', cleaned('world_1', 'world_2', 'world_3', 'world_4'))).toBe('world_5');
  });
  it('skips cities already finished when an earlier one is replayed', () => {
    expect(cityAfterWin('world_1', cleaned('world_1', 'world_2'))).toBe('world_3');
  });
  it('goes on in order once all five are clean, and stops at the last', () => {
    const all = cleaned('world_1', 'world_2', 'world_3', 'world_4', 'world_5');
    expect(cityAfterWin('world_1', all)).toBe('world_2');
    expect(cityAfterWin('world_5', all)).toBeNull();
  });
  it('is none for a rescue', () => {
    expect(cityAfterWin('pulp_rescue', {})).toBeNull();
  });
});

describe('the optional journeys after the five-city victory', () => {
  const campaign = HOST_CITIES.map((c) => c.worldId);
  const next = (id: string, ...done: string[]) => reportNextCity(id, cleaned(...done), campaign, BONUS_WORLD_IDS);
  it('offers the reef after the fifth clear in any order and finishes in Baltimore', () => {
    expect(next('world_4', ...campaign.slice(0, 4), ...BONUS_WORLD_IDS)).toBe('world_5');
    for (const id of campaign) expect(next(id, ...campaign)).toBe('world_6');
    expect(next('world_6', ...campaign, 'world_6')).toBe('world_8');
    expect(next('world_8', ...campaign, 'world_6', 'world_8')).toBe('world_7');
    expect(next('world_7', ...campaign, ...BONUS_WORLD_IDS)).toBeNull();
    expect(next('pulp_rescue', ...campaign)).toBeNull();
    expect(next('world_5', ...campaign, 'world_6')).toBe('world_8');
  });

  it('reveals the route in order, without making old clears depend on stamp counts', () => {
    const open = (id: string, ...done: string[]) => isCampaignWorldUnlocked(id, cleaned(...done), 999, 0);
    for (const [i, id] of BONUS_WORLD_IDS.entries()) {
      expect(open(id)).toBe(false);
      expect(open(id, ...campaign.slice(1), ...BONUS_WORLD_IDS.slice(0, i))).toBe(false);
      expect(open(id, ...campaign, ...BONUS_WORLD_IDS.slice(0, i))).toBe(true);
      expect(open(id, id)).toBe(true);
      if (i) expect(open(id, ...campaign)).toBe(false);
    }
  });

  it('links each stop to its own discovery, also on a replay', () => {
    expect(BONUS_CITIES.map((c) => c.worldId)).toEqual(BONUS_WORLD_IDS);
    const notes = BONUS_CITIES.map((c) => {
      const note = getHistoryNoteById(c.historyNoteId)!;
      expect(getCartridgeById(c.worldId).historyNoteIds).toEqual([note.id]);
      expect(getWorldDentalLesson(c.worldId)).toMatchObject({ headline: note.title, lesson: note.summary });
      return note;
    });
    expect(new Set(notes.map((note) => note.id)).size).toBe(3);
    expect(notes.at(-1)?.summary).toContain('University of Maryland School of Dentistry');
  });

  it('leaves older ML2 codes compact and keeps every new record through export and reload', () => {
    const old = createDefaultSave();
    const restored = decodeSaveFromSyncCode(encodeSaveToSyncCode(old));
    expect(Object.keys(restored.worlds)).toEqual(campaign);
    for (const id of BONUS_WORLD_IDS) {
      restored.worlds[id] = { ...createDefaultWorldRecord(true), completed: true, bestScore: 9642, bestGrade: 'S', timesCleared: 2 };
    }
    restored.unlockedHistoryNotes.push(...BONUS_CITIES.map((c) => c.historyNoteId));
    const code = encodeSaveToSyncCode(restored);
    expect(code).toMatch(/^ML2:[A-Za-z0-9_-]+$/);
    const reload = decodeSaveFromSyncCode(code);
    expect(reload.worlds).toEqual(restored.worlds);
    expect(reload.unlockedHistoryNotes).toEqual(restored.unlockedHistoryNotes);
  });
});

// Real exports from synthetic profiles. c493f136 made the five-city legacy codes and relayed
// the other edition's eight-city original from 08de8db5. The relay has already lost three records.
describe('five-city transfers and eight-city recovery', () => {
  const now = 1_798_466_410_000;
  const campaign = HOST_CITIES.map((c) => c.worldId);
  const route = [...campaign, ...BONUS_WORLD_IDS];
  // A web backup has the ML2 payload as plain JSON. Unwrap independently of the game decoder.
  const json = (code: string) => Buffer.from(code.slice(4), 'base64url').toString('utf8');
  const web = transfers.ts;
  const backups = { legacy: json(web.legacy), original: json(web.original), relay: json(web.relay) };
  const reference: MouthLifeSaveV2 = JSON.parse(backups.original);

  function device(initial?: string) {
    const data = new Map<string, string>();
    if (initial) data.set(SAVE_STORAGE_KEY, initial);
    return function reopen() {
      const system = new SaveSystem(new EventBus(), {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => data.set(key, value),
      });
      system.load(now);
      expect(system.isPersistenceSuspended()).toBe(false);
      return system;
    };
  }

  function check(saved: MouthLifeSaveV2, cities: 5 | 8, quality = 'low', spent = false) {
    // Compare every record, including score, grade, clear count, best clean and sites restored.
    expect(saved.worlds).toEqual(Object.fromEntries(route.slice(0, cities).map((id) => [id, reference.worlds[id]])));
    expect([...saved.unlockedHistoryNotes].sort()).toEqual(reference.unlockedHistoryNotes.slice(0, cities + 1).sort());
    expect(saved.dailySlotsByDate).toEqual(reference.dailySlotsByDate);
    expect(saved.totalBrushStamps).toBe(17);
    expect(saved.pendingSupplyBeacons).toBe(spent ? 2 : 3);
    expect(saved.fluorideIons).toBe(spent ? 143 : 168);
    expect(saved.remineralizedOverdriveRuns).toBe(spent ? 1 : 2);
    expect(saved.qualityPreference).toBe(quality);
    const open = BONUS_WORLD_IDS.filter((id) => isCampaignWorldUnlocked(id, saved.worlds));
    expect(open).toEqual(cities === 5 ? ['world_6'] : ['world_6', 'world_8', 'world_7']);
    expect(reportNextCity(route[cities - 1], saved.worlds, campaign, BONUS_WORLD_IDS)).toBe(cities === 5 ? 'world_6' : null);
  }

  it('opens the legacy save in place with Reef next', () => {
    expect(Object.keys(reference.worlds)).toHaveLength(8);
    expect(reference.unlockedHistoryNotes).toHaveLength(9);
    const reopen = device(backups.legacy);
    check(reopen().getSave(), 5, 'ultra');
  });

  for (const [source, copy] of Object.entries({ 'Swift ML2': transfers.swift, 'web ML2': web, 'web JSON': backups })) {
    it(`imports five original clears from ${source}`, () => {
      const reopen = device();
      const fresh = reopen();
      fresh.setQualityPreference('low', now);
      fresh.importSyncCode(copy.legacy, now, true);
      check(reopen().getSave(), 5);
    });

    it.each([false, true])(`retains all eight from ${source} (relay first = %s) without refilling on replay`, (recover) => {
      const reopen = device();
      const target = reopen();
      target.setQualityPreference('low', now);
      if (recover) {
        target.importSyncCode(copy.relay, now, true);
        check(reopen().getSave(), 5);
      }
      target.importSyncCode(copy.original, now, !recover);
      const complete = reopen();
      check(complete.getSave(), 8);
      complete.importSyncCode(copy.relay, now);
      check(reopen().getSave(), 8);

      complete.consumeSingleSupplyBeacon(now);
      const spent = complete.getSave();
      spent.fluorideIons -= 25;
      spent.remineralizedOverdriveRuns -= 1;
      complete.save(spent, now);
      for (const stale of [copy.original, copy.original, copy.relay]) {
        reopen().importSyncCode(stale, now);
        check(reopen().getSave(), 8, 'low', true);
      }
    });
  }
});
