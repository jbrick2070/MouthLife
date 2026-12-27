import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import type { SessionInputCommand, WorldSession } from '../src/engine/sim/WorldSession';
import { buildVictoryViewModel, type CitySummary } from '../src/quest/panel/victoryModel';
import { firstQuestStartCityId, QUEST_CAMPAIGN_WORLD_IDS, QuestRun, recordQuestMission } from '../src/quest/run';
import { eraseQuestSave } from '../src/quest/eraseSave';
import { acidRushCartridge, loadRushBests, recordRushBest } from '../src/quest/modes/acidRush';
import { loadShelfTimes, recordShelfTime } from '../src/quest/places/shelf';
import { SAVE_GENERATION_KEY } from '../src/engine/persistence/SaveSystem';
import { loadQuestSave, memoryStorage, QUEST_KEY_PREFIX } from '../src/quest/save';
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
    run.attach(city.bus, city.cartridge, () => city.session.getElapsedSec(), 'normal', undefined, city.session.overdriveActive);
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
    expect(src).toMatch(/const saves = loadQuestSave\(saveBus,/);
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
    while (city.session.isRunning() && guard++ < 60 * 130) city.session.step(1 / 60, IDLE);
    const r = q.run.report!;
    expect(r).toMatchObject({ mode: 'PULP_RESCUE', won: false, bonusRescueIons: 0 });
    const s = quest(q.base).saves.getSave();
    expect(s.fluorideIons).toBe(ions);
    expect(s.companion.pulpIntegrity).toBeGreaterThan(5);
    expect(s.companion.enamelShield).toBe(90);
    q.stage.dispose();
  });

  it('reports an unpaid finish if the final save generation cannot be read', () => {
    const q = quest();
    const city = q.show('world_1');
    const ready = vi.fn();
    const onWin = vi.fn();
    const run = new QuestRun(q.saves, new EventBus(), () => T0, false, onWin);
    q.run.detach();
    run.attach(city.bus, city.cartridge, () => 0, 'normal', undefined, false, ready);
    const read = q.base.getItem;
    q.base.getItem = key => {
      if (key === QUEST_KEY_PREFIX + SAVE_GENERATION_KEY) {
        q.base.getItem = read;
        throw new Error('storage unavailable');
      }
      return read(key);
    };
    try {
      finishClean(city.session);
      expect(ready).toHaveBeenCalledOnce();
      expect(run.report).toMatchObject({ won: true, saveFailed: true, newBest: false,
        breakdown: { ionsEarned: 0 }, nextWorldId: null, unlockedUpgradeNames: [] });
      expect(onWin).not.toHaveBeenCalled();
      expect(q.saves.getSave().fluorideIons).toBe(0);
      expect(quest(q.base).saves.getSave().totalBrushStamps).toBe(0);
    } finally {
      q.stage.dispose();
    }
  });

  it('leaves a completed simulation with an unpaid report when the write lock is refused', async () => {
    const q = quest();
    const city = q.show('world_1');
    const ready = vi.fn();
    q.run.attach(city.bus, city.cartridge, () => 0, 'normal', undefined, false, ready);
    vi.stubGlobal('window', { navigator: { locks: { request: () => Promise.reject(new Error('refused')) } } });
    try {
      finishClean(city.session);
      await Promise.resolve();
      await Promise.resolve();
      expect(ready).toHaveBeenCalledOnce();
      expect(q.run.report).toMatchObject({ won: true, saveFailed: true, newBest: false, breakdown: { ionsEarned: 0 } });
      expect(q.saves.getSave().totalBrushStamps).toBe(0);
    } finally {
      vi.unstubAllGlobals();
      q.stage.dispose();
    }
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

  it.each([
    ['normal', false], ['normal', true], ['acidRush', false], ['acidRush', true],
  ] as const)('discards a pre-erase %s finish, including shelf and rush records (flush before finish: %s)', (variant, flush) => {
    const base = memoryStorage();
    const owner = loadQuestSave(new EventBus(), base, T0);
    owner.getSave().worlds.world_1.completed = true;
    owner.save(owner.getSave(), T0);
    const bus = new EventBus();
    const saves = loadQuestSave(bus, base, T0);
    const run = new QuestRun(saves, bus, () => T0 + 2000, false, (r) => {
      recordShelfTime(base, r.worldId, r.breakdown.elapsedSec);
    });
    const stage = new QuestStage();
    const mount = (mode: 'normal' | 'acidRush') => {
      const rush = mode === 'acidRush';
      const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, saves.getSave(), 'classic', rush ? acidRushCartridge : undefined, rush);
      run.attach(city.bus, city.cartridge, () => city.session.getElapsedSec(), mode, (r) => {
        recordRushBest(base, r.worldId, city.session.getElapsedSec(), r.breakdown.totalScore);
      });
      for (let i = 0; i < 180; i++) city.session.step(1 / 60, IDLE);
      return city.session;
    };
    try {
      const old = mount(variant);
      expect(eraseQuestSave(owner, T0 + 1000, base)).toBe(true);
      if (flush) saves.flushIfChanged(T0 + 1500);
      finishClean(old);
      expect(old.isRunning()).toBe(false);
      const clean = loadQuestSave(new EventBus(), base, T0 + 2000).getSave();
      expect(clean.totalBrushStamps).toBe(0);
      expect(clean.fluorideIons).toBe(0);
      expect(clean.worlds.world_1.completed).toBe(false);
      expect(loadShelfTimes(base)).toEqual({});
      expect(loadRushBests(base)).toEqual({});
      expect(run.report).toBeNull();
      // The next run can earn again. It also unlocks a legitimate challenge on this save.
      finishClean(mount('normal'));
      expect(saves.getSave().totalBrushStamps).toBe(1);
      expect(loadShelfTimes(base).world_1).toBeGreaterThan(0);
      finishClean(mount('acidRush'));
      expect(loadRushBests(base).world_1.bestScore).toBeGreaterThan(0);
      expect(saves.getSave().totalBrushStamps).toBe(1);
    } finally {
      stage.dispose();
    }
  });

  it('checks the erase identity again before recording a shelf time after the save notification', () => {
    const base = memoryStorage();
    const owner = loadQuestSave(new EventBus(), base, T0);
    const bus = new EventBus();
    const saves = loadQuestSave(bus, base, T0);
    const run = new QuestRun(saves, bus, () => T0 + 1000, false, (r) => {
      recordShelfTime(base, r.worldId, r.breakdown.elapsedSec);
    });
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, saves.getSave());
    run.attach(city.bus, city.cartridge, () => city.session.getElapsedSec());
    city.session.step(1, IDLE);
    bus.on('save:updated', () => {
      expect(eraseQuestSave(owner, T0 + 1001, base)).toBe(true);
    });
    finishClean(city.session);
    expect(loadShelfTimes(base)).toEqual({});
    expect(run.report).toBeNull();
    stage.dispose();
  });

  it('does not spend a beacon earned after another tab erased the mounted run', () => {
    const q = quest();
    q.saves.getSave().pendingSupplyBeacons = 1;
    q.saves.save(q.saves.getSave(), T0);
    const city = q.show('world_1');
    const owner = loadQuestSave(new EventBus(), q.base, T0);
    expect(eraseQuestSave(owner, T0 + 1000, q.base)).toBe(true);
    owner.getSave().pendingSupplyBeacons = 2;
    owner.save(owner.getSave(), T0 + 2000);
    q.advance(3000);
    q.saves.refreshFromStorage(T0 + 3000);
    const beacon = city.session.beacons[0];
    city.session.probePos.x = beacon.pos.x;
    city.session.probePos.z = beacon.pos.z;
    city.session.step(1 / 60, IDLE);
    expect(q.run.events.some((e) => e.type === 'beacon:collected')).toBe(true);
    expect(loadQuestSave(new EventBus(), q.base, T0 + 3000).getSave().pendingSupplyBeacons).toBe(2);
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

  it('A10: nextWorldId follows cityAfterWin until all 5 are done (then offers a bonus city), null on loss/Pulp Rescue, and start city picks first unfinished', () => {
    const cities: CitySummary[] = [
      ...[...QUEST_CAMPAIGN_WORLD_IDS, 'world_6', 'world_8', 'world_7'].map((id) => ({ id, label: PLAYABLE_CARTRIDGES[id].title })),
      { id: 'pulp_rescue', label: PLAYABLE_CARTRIDGES.pulp_rescue.title },
    ];

    // 1. Start city on fresh save -> world_1
    const q = quest();
    expect(firstQuestStartCityId(q.saves.getSave())).toBe('world_1');

    // 2. Win 1 with 2 already done -> gives 3 (world_3), and start city becomes world_3.
    finishClean(q.show('world_2').session);
    finishClean(q.show('world_1').session);
    expect(q.run.report?.nextWorldId).toBe('world_3');
    expect(firstQuestStartCityId(q.saves.getSave())).toBe('world_3');

    // 3. Win 5 with 2 open (e.g. 1, 3, 4 done, 2 still open) -> gives 2 (world_2), and start city is world_2.
    const q2 = quest();
    finishClean(q2.show('world_1').session);
    finishClean(q2.show('world_3').session);
    finishClean(q2.show('world_4').session);
    expect(firstQuestStartCityId(q2.saves.getSave())).toBe('world_2');
    finishClean(q2.show('world_5').session);
    expect(q2.run.report?.nextWorldId).toBe('world_2');
    expect(q2.run.report?.campaignMastered).toBe(false);

    // 4. Win 4 last of all (with 1, 2, 3, 5 already done) -> offers Geyser Reef and "All 5 Cities Cleared!", and start city wraps to world_1.
    const q3 = quest();
    for (const id of ['world_1', 'world_2', 'world_3', 'world_5']) {
      finishClean(q3.show(id).session);
    }
    expect(firstQuestStartCityId(q3.saves.getSave())).toBe('world_4');
    finishClean(q3.show('world_4').session);
    const lastReport = q3.run.report!;
    expect(lastReport.nextWorldId).toBe('world_6');
    expect(lastReport.campaignMastered).toBe(true);
    expect(lastReport.justMastered).toBe(true);
    const vm = buildVictoryViewModel(lastReport, cities[3], cities, true, true, undefined, true, undefined, true);
    expect(vm.subtitle).toBe('For the bold adventurer');
    expect(vm.nextDestination).toBe('Geyser Reef');
    expect(vm.buttons[0]).toMatchObject({ label: 'Keep exploring', action: { kind: 'city', cityId: 'world_6' } });
    expect(vm.moreButtons?.map((button) => button.id)).toEqual(['finale', 'cities', 'rescue', 'view', 'home', 'back']);
    expect(vm.title).toBe('All 5 Cities Cleared!');
    expect(firstQuestStartCityId(q3.saves.getSave())).toBe('world_1');

    // Replaying world_1 when all 5 are already done still offers Geyser Reef and "All 5 Cities Cleared!".
    finishClean(q3.show('world_1').session);
    expect(q3.run.report?.nextWorldId).toBe('world_6');
    expect(buildVictoryViewModel(q3.run.report!, cities[0], cities, true, true).title).toBe('All 5 Cities Cleared!');

    // Bonus wins never award a sixth cusp. Baltimore is the last stop, even with its stable world_7 id.
    for (const [id, nextWorldId] of [['world_6', 'world_8'], ['world_8', 'world_7'], ['world_7', null]] as const) {
      finishClean(q3.show(id).session);
      expect(q3.run.report).toMatchObject({ worldId: id, won: true, campaignMastered: false, justMastered: false, nextWorldId });
      expect(q3.saves.getSave().worlds[id]?.completed).toBe(true);
    }
    finishClean(q3.show('world_5').session);
    expect(q3.run.report).toMatchObject({ campaignMastered: true, justMastered: false, nextWorldId: 'world_6' });

    // 5. An Arcade loss and Pulp Rescue (win or loss) give nextWorldId = null.
    const q4 = quest();
    const lossReport = recordQuestMission(
      q4.saves,
      {
        mode: 'ARCADE',
        worldId: 'world_1',
        won: false,
        breakdown: lastReport.breakdown,
        unlockedHistoryNoteId: null,
      },
      PLAYABLE_CARTRIDGES.world_1,
      [],
      T0 + 5000,
    );
    expect(lossReport.nextWorldId).toBeNull();

    const pulpWin = q4.show('pulp_rescue');
    pulpWin.session.cartridge.districts.forEach((_d, i) => pulpWin.session.grid.sealDistrict(i));
    pulpWin.session.step(1 / 60, IDLE);
    expect(q4.run.report?.nextWorldId).toBeNull();

    const src = readFileSync(new URL('../src/quest/main.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/showCity\(firstQuestStartCityId\(saves\.getSave\(\)\)\)/);

    q.stage.dispose();
    q2.stage.dispose();
    q3.stage.dispose();
    q4.stage.dispose();
  });

  it('keeps an Overdrive charge earned during an ordinary Dive for the next Dive', () => {
    const q = quest();
    const { session } = q.show('world_1');
    expect(session.overdriveActive).toBe(false);
    expect(q.saves.getSave().remineralizedOverdriveRuns).toBe(0);

    // Mid-Dive Watch brush with floss earns 1 Overdrive charge.
    const mid = q.saves.getSave();
    mid.remineralizedOverdriveRuns = 1;
    q.saves.save(mid, T0 + 1000);

    finishClean(session);
    expect(q.run.report?.won).toBe(true);
    expect(q.saves.getSave().remineralizedOverdriveRuns).toBe(1);

    q.stage.dispose();
  });
});
