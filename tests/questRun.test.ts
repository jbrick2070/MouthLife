import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import type { SessionInputCommand, WorldSession } from '../src/engine/sim/WorldSession';
import { QUEST_CAMPAIGN_WORLD_IDS, QuestRun } from '../src/quest/run';
import { loadQuestSave, memoryStorage } from '../src/quest/save';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// What a finished run does to the Quest save (src/quest/run.ts), driven through the real sim's
// mission:complete: an Arcade first clear and a repeat clear, a Pulp Rescue win and a timeout; then a
// reload of the save from the same storage.

const IDLE: SessionInputCommand = { moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };
const T0 = 1_760_000_000_000;

/** The Quest page's wiring, as main.ts showCity does it: mount with the loaded save, attach the run. */
function quest(base = memoryStorage()) {
  let now = T0;
  const saveBus = new EventBus();
  const saves = loadQuestSave(saveBus, base, now);
  const run = new QuestRun(saves, saveBus, () => now);
  const stage = new QuestStage();
  const show = (id: string) => {
    const city = stage.mount(PLAYABLE_CARTRIDGES[id], saves.getSave());
    run.attach(city.bus, city.cartridge, () => city.session.getElapsedSec());
    return city;
  };
  return { base, saves, run, stage, show, advance: (ms: number) => (now += ms) };
}

/** Cleans the whole board and brings every colony back, then steps once: the sim finishes the run. */
function finishClean(session: WorldSession): void {
  // The grid keeps clean counts beside the densities; sealDistrict cleans through them.
  session.cartridge.districts.forEach((_d, i) => session.grid.sealDistrict(i));
  for (const s of session.sites) s.restored = true;
  for (let i = 0; i < 3 && session.isRunning(); i++) session.step(1 / 60, IDLE);
}

describe('the Quest run and its save', () => {
  it('the campaign list matches the web (src/main.ts CAMPAIGN_WORLD_IDS)', () => {
    // src/main.ts starts the web app when imported, so its list is read from the source.
    const src = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const m = src.match(/export const CAMPAIGN_WORLD_IDS = \[([^\]]*)\];/);
    expect(m).not.toBeNull();
    const web = [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    expect([...QUEST_CAMPAIGN_WORLD_IDS]).toEqual(web);
  });

  it('main.ts mounts with the loaded Quest save and attaches the run to the mounted bus', () => {
    const src = readFileSync(new URL('../src/quest/main.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/stage\.mount\(choice\.cartridge, saves\.getSave\(\)\)/);
    expect(src).toMatch(/run\.attach\(city\.bus, city\.cartridge,/);
    expect(src).toMatch(/const saves = loadQuestSave\(saveBus\)/);
  });

  it('an Arcade first clear: record, stamp, ions, history note, upgrade, companion; then a reload keeps them', () => {
    const q = quest();
    const before = structuredClone(q.saves.getSave());
    // A tired companion, to see the clear restore it.
    q.saves.getSave().companion.smoothnessIndex = 40;
    q.saves.getSave().companion.pulpIntegrity = 50;
    const city = q.show('world_1');
    finishClean(city.session);
    const r = q.run.report!;
    expect(r).toMatchObject({ mode: 'ARCADE', worldId: 'world_1', won: true, newBest: true, nextWorldId: 'world_2', campaignMastered: false });
    expect(r.unlockedHistoryNoteId).toBe('1498_beijing_1683_delft');
    expect(r.unlockedUpgradeNames.length).toBe(1);
    const after = q.saves.getSave();
    expect(after.worlds.world_1).toMatchObject({ completed: true, timesCleared: 1, bestScore: r.breakdown.totalScore });
    expect(after.totalBrushStamps).toBe(before.totalBrushStamps + 1);
    expect(after.fluorideIons).toBe(before.fluorideIons + r.breakdown.ionsEarned);
    expect(after.unlockedHistoryNotes).toContain('1498_beijing_1683_delft');
    expect(after.unlockedUpgrades).toContain('angled_bass_array');
    expect(after.companion).toMatchObject({ smoothnessIndex: 100, pulpIntegrity: 100 });

    // Reload from the same storage: everything is there.
    const reloaded = quest(q.base);
    const s = reloaded.saves.getSave();
    expect(s.worlds.world_1).toMatchObject({ completed: true, timesCleared: 1, bestScore: r.breakdown.totalScore });
    expect(s.totalBrushStamps).toBe(after.totalBrushStamps);
    expect(s.fluorideIons).toBe(after.fluorideIons);
    expect(s.unlockedHistoryNotes).toContain('1498_beijing_1683_delft');
    expect(s.equippedUpgrades.brush).toBe('angled_bass_array');
    expect(s.companion).toMatchObject({ smoothnessIndex: 100, pulpIntegrity: 100 });
    // ...and the next run plays with the upgrade it earned (the session reads the loaded save).
    const next = reloaded.show('world_1');
    expect((next.session as unknown as { hasBassUpgrade: boolean }).hasBassUpgrade).toBe(true);
    q.stage.dispose();
    reloaded.stage.dispose();
  });

  it('a repeat clear: counts again, no second stamp or history note, best kept', () => {
    const q = quest();
    finishClean(q.show('world_1').session);
    const first = q.run.report!;
    const mid = structuredClone(q.saves.getSave());
    q.advance(60_000);
    finishClean(q.show('world_1').session);
    const second = q.run.report!;
    expect(second).not.toBe(first);
    expect(second.unlockedHistoryNoteId).toBeNull();
    expect(second.unlockedUpgradeNames).toEqual([]);
    const s = quest(q.base).saves.getSave();
    expect(s.worlds.world_1.timesCleared).toBe(2);
    expect(s.totalBrushStamps).toBe(mid.totalBrushStamps);
    expect(s.unlockedHistoryNotes.filter((n) => n === '1498_beijing_1683_delft')).toHaveLength(1);
    expect(s.worlds.world_1.bestScore).toBe(Math.max(first.breakdown.totalScore, second.breakdown.totalScore));
    expect(s.fluorideIons).toBe(mid.fluorideIons + second.breakdown.ionsEarned);
    q.stage.dispose();
  });

  it('a Pulp Rescue win: rescue ions, the companion restored, no city record; kept on reload', () => {
    const q = quest();
    q.saves.getSave().companion.pulpIntegrity = 20;
    const ions = q.saves.getSave().fluorideIons;
    const city = q.show('pulp_rescue');
    expect(city.mode).toBe('PULP_RESCUE');
    city.session.cartridge.districts.forEach((_d, i) => city.session.grid.sealDistrict(i));
    city.session.step(1 / 60, IDLE);
    const r = q.run.report!;
    expect(r).toMatchObject({ mode: 'PULP_RESCUE', won: true, nextWorldId: null, newBest: false });
    expect(r.bonusRescueIons).toBeGreaterThan(0);
    const s = quest(q.base).saves.getSave();
    expect(s.fluorideIons).toBe(ions + r.bonusRescueIons);
    expect(s.companion.pulpIntegrity).toBe(100);
    expect(s.worlds.pulp_rescue?.completed ?? false).toBe(false);
    q.stage.dispose();
  });

  it('a Pulp Rescue timeout: no ions, the companion lifted to the safe floor (never lowered); kept on reload', () => {
    const q = quest();
    q.saves.getSave().companion.pulpIntegrity = 5;
    q.saves.getSave().companion.enamelShield = 90;
    const ions = q.saves.getSave().fluorideIons;
    const city = q.show('pulp_rescue');
    let guard = 0;
    while (city.session.isRunning() && guard++ < 60 * 100) city.session.step(1 / 60, IDLE);
    const r = q.run.report!;
    expect(r).toMatchObject({ mode: 'PULP_RESCUE', won: false, bonusRescueIons: 0 });
    const s = quest(q.base).saves.getSave();
    expect(s.fluorideIons).toBe(ions);
    expect(s.companion.pulpIntegrity).toBeGreaterThan(5);
    expect(s.companion.enamelShield).toBe(90);
    q.stage.dispose();
  });

  it('one subscription per run: a city left behind is never heard, and a finish is recorded once', () => {
    const q = quest();
    const old = q.show('world_1');
    const fresh = q.show('world_2');
    // The old city's bus finishing (it would not, once unmounted; force it) records nothing.
    old.bus.emit('mission:complete', { mode: 'ARCADE', worldId: 'world_1', won: true, breakdown: q.run.report?.breakdown as never, unlockedHistoryNoteId: null });
    expect(q.run.report).toBeNull();
    expect(q.saves.getSave().worlds.world_1?.completed ?? false).toBe(false);
    finishClean(fresh.session);
    expect(q.run.report?.worldId).toBe('world_2');
    expect(q.saves.getSave().worlds.world_2.timesCleared).toBe(1);
    // Stepping on after the finish does not record it again.
    for (let i = 0; i < 30; i++) fresh.session.step(1 / 60, IDLE);
    expect(q.saves.getSave().worlds.world_2.timesCleared).toBe(1);
    q.stage.dispose();
  });

  it('a collected supply beacon is taken from the save', () => {
    const q = quest();
    const s = q.saves.getSave();
    s.pendingSupplyBeacons = 2;
    q.saves.save(s, T0);
    const city = q.show('world_1');
    const beacon = city.session.beacons[0];
    expect(beacon).toBeDefined();
    city.session.probePos.x = beacon.pos.x;
    city.session.probePos.z = beacon.pos.z;
    city.session.step(1 / 60, IDLE);
    expect(q.run.events.some((e) => e.type === 'beacon:collected')).toBe(true);
    expect(quest(q.base).saves.getSave().pendingSupplyBeacons).toBe(1);
    q.stage.dispose();
  });
});
