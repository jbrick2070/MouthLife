import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave, SaveSystem, type StorageLike } from '../src/engine/persistence/SaveSystem';
import { DEFAULT_CONTROL_NAMES } from '../src/quest/input/controlLabels';
import { acidRushCartridge, acidRushRules, canPlayAcidRush, ACID_RUSH_SUBKEY, loadRushBests, recordRushBest } from '../src/quest/modes/acidRush';
import { buildVictoryViewModel } from '../src/quest/panel/victoryModel';
import { QuestRun } from '../src/quest/run';
import { prefixedStorage } from '../src/quest/save';
import { vrCartridge } from '../src/quest/stage/QuestStage';
import { TUNING } from '../src/quest/tuning';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { driveCityToWin } from './support/cityBot';

function memStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

const CAMPAIGN = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'] as const;

describe('I2: Acid Rush cartridge, isolation, bests, and Gentle completion', () => {
  it('builds a changed copy without mutating the source cartridge or shared registries', () => {
    for (const id of CAMPAIGN) {
      const orig = PLAYABLE_CARTRIDGES[id];
      const before = JSON.stringify({
        par: orig.parTimeSec,
        sip: orig.stephanSipIntervalSec ?? null,
        sugars: orig.sucroseSpawns.length,
      });
      const vr = vrCartridge(orig);
      const rush = acidRushCartridge(vr);
      expect(rush).not.toBe(vr);
      expect(rush.stephanSipIntervalSec).toBe(
        id === 'world_3' ? TUNING.acidRushTokyoSipSec.value : TUNING.acidRushSipSec.value,
      );
      expect(rush.sucroseSpawns.length).toBe(vr.sucroseSpawns.length + TUNING.acidRushExtraSugars.value);
      expect(rush.parTimeSec).toBeCloseTo(vr.parTimeSec * TUNING.acidRushParScale.value, 2);
      const after = JSON.stringify({
        par: orig.parTimeSec,
        sip: orig.stephanSipIntervalSec ?? null,
        sugars: orig.sucroseSpawns.length,
      });
      expect(after).toBe(before);
    }
    expect(acidRushRules().length).toBe(3);
  });

  it('offers Acid Rush only on completed campaign cities', () => {
    expect(canPlayAcidRush('world_1', {})).toBe(false);
    expect(canPlayAcidRush('world_1', { world_1: { completed: true } })).toBe(true);
    expect(canPlayAcidRush('pulp_rescue', { pulp_rescue: { completed: true } })).toBe(false);
  });

  it('keeps normal save byte-for-byte identical across an Acid Rush win and stores bests separately', () => {
    const store = memStorage();
    const saveBus = new EventBus();
    const saves = new SaveSystem(saveBus, prefixedStorage(store));
    const s = saves.getSave();
    s.pendingSupplyBeacons = 2;
    s.fluorideIons = 150;
    s.worlds.world_1 = {
      unlocked: true,
      completed: true,
      timesCleared: 1,
      bestScore: 1234,
      bestGrade: 'A',
      bestCleanlinessPct: 95,
      sitesRestoredMax: 3,
    };
    saves.save(s, 1000);

    const saveBefore = JSON.stringify(saves.getSave());
    const runBus = new EventBus();
    const run = new QuestRun(saves, saveBus, () => 2000, false);
    let rushWinSeen = false;
    run.attach(runBus, acidRushCartridge(vrCartridge(PLAYABLE_CARTRIDGES.world_1)), () => 142.5, 'acidRush', (rep) => {
      rushWinSeen = true;
      recordRushBest(store, rep.worldId, 142.5, rep.breakdown.totalScore);
    });

    runBus.emit('beacon:collected', { beaconIndex: 0, pos: { x: 10, z: 10 }, surgeDelta: 100 });
    runBus.emit('mission:complete', {
      mode: 'ARCADE',
      worldId: 'world_1',
      won: true,
      breakdown: {
        restorationPts: 500,
        techniquePts: 200,
        ecologyPts: 100,
        parTimePts: 150,
        cleanlinessPct: 100,
        sitesRestored: 3,
        sitesTotal: 3,
        elapsedSec: 142.5,
        totalScore: 9999,
        grade: 'S',
        ionsEarned: 500,
      },
      unlockedHistoryNoteId: null,
    });

    expect(rushWinSeen).toBe(true);
    expect(JSON.stringify(saves.getSave())).toBe(saveBefore);
    expect(run.report?.acidRush).toBe(true);
    expect(run.report?.breakdown.ionsEarned).toBe(0);
    expect(run.report?.bonusRescueIons).toBe(0);
    expect(run.report?.nextWorldId).toBeNull();
    expect(run.report?.unlockedUpgradeNames).toEqual([]);
    expect(run.report?.justMastered).toBe(false);
    const vm = buildVictoryViewModel(
      run.report!,
      { id: 'world_1', label: 'Toronto' },
      [{ id: 'world_1', label: 'Toronto' }],
      true,
      true,
      ['clean', 'empty', 'empty', 'empty', 'empty'],
      true,
      DEFAULT_CONTROL_NAMES,
    );
    expect(vm.title).toBe('Acid Rush');
    expect(vm.starCount).toBe(0);
    expect(vm.ionsText).toBe('—');
    expect(vm.moreButtons?.some((b) => b.action.kind === 'watchFinale')).toBe(false);

    const bests = loadRushBests(store);
    expect(bests.world_1).toEqual({ bestTimeSec: 142.5, bestScore: 9999 });

    // Corrupt storage falls back cleanly.
    prefixedStorage(store).setItem(ACID_RUSH_SUBKEY, '{broken');
    expect(loadRushBests(store)).toEqual({});
    // Fresh best writes cleanly after corrupt value.
    const next = recordRushBest(store, 'world_2', 210, 500);
    expect(next.improvedTime).toBe(true);
    expect(next.best).toEqual({ bestTimeSec: 210, bestScore: 500 });
    expect(createDefaultSave().worlds.world_1?.completed).toBe(false);
  });

  it('wins all 5 campaign cities in Acid Rush at Gentle within max(360 s, 1.5 * par)', () => {
    const rows: string[] = [];
    for (const id of CAMPAIGN) {
      const rush = acidRushCartridge(vrCartridge(PLAYABLE_CARTRIDGES[id]));
      const limit = Math.max(360, rush.parTimeSec * 1.5);
      const out = driveCityToWin(rush, 'gentle', limit);
      expect(
        out.won,
        `Acid Rush ${id} must finish won=true within ${limit}s (got t=${out.elapsedSec.toFixed(1)}s, clean=${(out.cleanRatio * 100).toFixed(1)}%, sugars=${out.sugarsShattered}/${rush.sucroseSpawns.length}, sips=${out.sips}, sealed=${JSON.stringify(out.sealed)})`,
      ).toBe(true);
      rows.push(
        `rush ${id}: won=${out.won} t=${out.elapsedSec.toFixed(1)}s/${limit.toFixed(0)}s sugars=${out.sugarsShattered}/${rush.sucroseSpawns.length} sips=${out.sips} clean=${(out.cleanRatio * 100).toFixed(1)}%`,
      );
    }
    console.log(`I2 Acid Rush Gentle ledger:\n${rows.join('\n')}`);
  }, 120_000);
});
