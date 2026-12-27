// One run of a city on the Quest, and what its end does to the Quest save. The web game's
// `mission:complete` handling lives in src/main.ts (the `bus.on('mission:complete', …)` handler, lines
// 770-837 at f671895), together with the supply beacon (`beacon:collected`, 757-768) and the list of
// upgrades earned during a run (`upgrade:unlocked`, 602-605). This file mirrors the parts that touch
// the save, in the same order:
// - Pulp Rescue: CompanionArchSim.resolvePulpRescue, its ions added, saved (won or timed out);
// - an Arcade win: CompanionArchSim.restoreFullSmoothBask;
// - SaveSystem.recordMissionCompletion with the emitted breakdown and the mounted cartridge's history
//   note ids (records, first-clear stamp, ions, the Overdrive charge, history notes, unlocks);
// - the report's facts (new best, next city, campaign mastered, upgrades earned this run);
// - a collected supply beacon is taken from the save (SaveSystem.consumeSingleSupplyBeacon).
// Left out: sounds, the companion's touch splats (`touch.clearAll`, the web Home's), the finale (Q8),
// the score screen (`switchMode('REPORT')`; Q2 shows the goal line's own "all sealed" line), and
// everything tied to Sync Codes, the watch or real brushing (none of it runs on the headset).

import { BONUS_WORLD_IDS } from '../worlds/worldRegistry';
import { getUpgradeById } from '../config/upgrades';
import { reportNextCity } from '../ui/hudHelpers';
import { molarFinishForGrade, type MolarFinish } from '../config/cityFinale';
import { withSaveWrite } from '../engine/persistence/saveWrite';
import type { EventBus, Unsubscribe } from '../engine/EventBus';
import type { SaveSystem } from '../engine/persistence/SaveSystem';
import { eraseIdOf } from '../engine/persistence/watchLocal';
import type { AppEventMap, MouthLifeSaveV2, WorldCartridge } from '../engine/types';

/** The five campaign cities in order (src/main.ts CAMPAIGN_WORLD_IDS; tests/questRun.test.ts checks they match). */
export const QUEST_CAMPAIGN_WORLD_IDS: readonly string[] = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'];

/** Flight indices include the bonus destinations. The five campaign indices alone own cusps. */
export const QUEST_FLIGHT_WORLD_IDS: readonly string[] = [...QUEST_CAMPAIGN_WORLD_IDS, ...BONUS_WORLD_IDS];

/** First unfinished campaign city in the Quest save, or the first campaign city when all five are finished. */
export function firstQuestStartCityId(save: MouthLifeSaveV2): string {
  return QUEST_CAMPAIGN_WORLD_IDS.find((id) => !save.worlds[id]?.completed) ?? QUEST_CAMPAIGN_WORLD_IDS[0];
}

/** Derives each campaign city's Starlight Sparkle cusp finish (empty / clean / polished / pristine) from the Quest save. */
export function questMolarFinishes(save: MouthLifeSaveV2): MolarFinish[] {
  return QUEST_CAMPAIGN_WORLD_IDS.map((id) =>
    molarFinishForGrade(save.worlds[id]?.bestGrade, Boolean(save.worlds[id]?.completed)),
  );
}

export type MissionComplete = AppEventMap['mission:complete'];

/** What a finished run reports (the web's MissionReport facts that the save decides). */
export interface QuestMissionReport extends MissionComplete {
  /** The medal used for this flight alone. It never becomes a sixth campaign cusp. */
  journeyFinish?: MolarFinish;
  bonusRescueIons: number;
  newBest: boolean;
  nextWorldId: string | null;
  campaignMastered: boolean;
  /** True only on the run that newly completes the 5th campaign city (triggers the 72 s Grand Ending once). */
  justMastered: boolean;
  /** Upgrades earned during the run, by name. */
  unlockedUpgradeNames: string[];
  /** I2: true when this report came from an Acid Rush run (awards no campaign ions/stars/flight). */
  acidRush?: boolean;
  /** I2: true when saving the Acid Rush personal best failed. */
  rushSaveFailed?: boolean;
  /** A rejected save must still lead out of the stopped simulation. */
  saveFailed?: boolean;
}

function unpaidReport(done: MissionComplete): QuestMissionReport {
  return {
    ...done, saveFailed: true, breakdown: { ...done.breakdown, ionsEarned: 0 },
    bonusRescueIons: 0, unlockedHistoryNoteId: null, unlockedUpgradeNames: [],
    newBest: false, nextWorldId: null, campaignMastered: false, justMastered: false,
  };
}

/** Applies a finished run to the Quest save, as src/main.ts does on the web (see the top of this file). */
export function recordQuestMission(
  saves: SaveSystem,
  done: MissionComplete,
  cartridge: WorldCartridge,
  unlockedUpgradeIds: readonly string[],
  nowMs: number,
  overdriveActive?: boolean,
): QuestMissionReport {
  const { mode, worldId, won, breakdown } = done;
  const prevBest = saves.getSave().worlds[worldId]?.bestScore ?? 0;
  const clearedBefore = QUEST_CAMPAIGN_WORLD_IDS.filter((id) => saves.getSave().worlds[id]?.completed).length;
  const applied = saves.recordMissionCompletion({
    resolveCompanion: true,
    mode,
    worldId,
    won,
    breakdown,
    historyNoteIds: cartridge.historyNoteIds,
    overdriveActive,
    nowEpochMs: nowMs,
  });
  if (!applied) return unpaidReport(done);
  const { unlockedHistoryNoteId, bonusRescueIons } = applied;
  const after = saves.getSave();
  const cleared = QUEST_CAMPAIGN_WORLD_IDS.filter((id) => after.worlds[id]?.completed).length;
  const allCampaignDone = QUEST_CAMPAIGN_WORLD_IDS.includes(worldId) && cleared >= QUEST_CAMPAIGN_WORLD_IDS.length;
  const nextWorldId = mode === 'ARCADE' && won
    ? reportNextCity(worldId, after.worlds, QUEST_CAMPAIGN_WORLD_IDS, BONUS_WORLD_IDS)
    : null;
  return {
    ...done,
    ...(won && QUEST_FLIGHT_WORLD_IDS.indexOf(worldId) >= QUEST_CAMPAIGN_WORLD_IDS.length
      ? { journeyFinish: molarFinishForGrade(after.worlds[worldId]?.bestGrade ?? breakdown.grade, true) }
      : {}),
    unlockedHistoryNoteId,
    bonusRescueIons,
    newBest: mode === 'ARCADE' && won && breakdown.totalScore > prevBest,
    nextWorldId,
    campaignMastered: mode === 'ARCADE' && won && allCampaignDone,
    justMastered:
      mode === 'ARCADE' &&
      won &&
      allCampaignDone &&
      clearedBefore < QUEST_CAMPAIGN_WORLD_IDS.length,
    unlockedUpgradeNames: unlockedUpgradeIds.map((id) => getUpgradeById(id)?.name ?? id),
  };
}

/** An event the run saw, for the dev/test hook. */
export interface RunEvent {
  type: string;
  simSec: number;
  payload: unknown;
}

/** The run's events the hook keeps (the last 64). */
const LOGGED: ReadonlyArray<keyof AppEventMap> = [
  'district:sealed',
  'site:restored',
  'floss:sliced',
  'rinse:surged',
  'disclose:pulsed',
  'surge:ready',
  'sucrose:shattered',
  'beacon:collected',
  'eps:cracked',
  'mission:complete',
];

/**
 * Wires the mounted city's run to the Quest save: one subscription per run (attach replaces the last
 * one), so a finished run is recorded exactly once and an old city's events are never heard.
 */
export class QuestRun {
  private stop: Unsubscribe[] = [];
  private readonly upgrades: string[] = [];
  private cartridge: WorldCartridge | null = null;
  private eraseId: string | null = null;
  private simSec: () => number = () => 0;
  report: QuestMissionReport | null = null;
  readonly events: RunEvent[] = [];
  /** How many events this run has logged in all (events keeps only the last 64). */
  eventCount = 0;

  constructor(
    private readonly saves: SaveSystem,
    saveBus: EventBus,
    private readonly now: () => number = () => Date.now(),
    /** Keep the event log the test hook reads (dev and test builds; the shipping build passes false). */
    private readonly logEvents = true,
    /** I1: optional hook invoked after `recordQuestMission` on a normal Arcade win. */
    private readonly onWin?: (report: QuestMissionReport) => void,
  ) {
    saveBus.on('upgrade:unlocked', ({ upgradeId }) => {
      if (this.cartridge && this.variant === 'normal' && !this.upgrades.includes(upgradeId)) this.upgrades.push(upgradeId);
    });
  }

  private variant: 'normal' | 'acidRush' = 'normal';
  private mountedOverdriveActive = false;
  private mountId = 0;

  /** Check only at writes and lifecycle boundaries. A flush in a hidden tab can
   * replace the save in place while leaving the original simulation alive. */
  belongsToCurrentSave(): boolean {
    return this.eraseId !== null && this.eraseId === this.saves.currentEraseId(this.now());
  }

  /** Starts listening to a freshly loaded run (its own bus), leaving the last one. */
  attach(
    bus: EventBus,
    cartridge: WorldCartridge,
    simSec: () => number,
    variant: 'normal' | 'acidRush' = 'normal',
    onRushWin?: (report: QuestMissionReport) => void,
    overdriveActive = false,
    onReportReady?: () => void,
  ): void {
    this.detach();
    const mountId = this.mountId;
    let completed = false;
    this.cartridge = cartridge;
    // Capture the identity the city was built from, before any further storage reads.
    this.eraseId = eraseIdOf(this.saves.getSave());
    this.simSec = simSec;
    this.variant = variant;
    this.mountedOverdriveActive = overdriveActive;
    this.report = null;
    this.events.length = 0;
    this.eventCount = 0;
    this.upgrades.length = 0;
    this.stop.push(
      bus.on('beacon:collected', () => {
        if (this.variant === 'normal' && this.belongsToCurrentSave()) this.saves.consumeSingleSupplyBeacon(this.now());
      }),
      bus.on('mission:complete', (done) => {
        if (completed || !this.belongsToCurrentSave()) return;
        completed = true;
        if (this.variant === 'acidRush') {
          this.report = {
            ...done,
            acidRush: true,
            breakdown: { ...done.breakdown, ionsEarned: 0 },
            unlockedHistoryNoteId: null,
            bonusRescueIons: 0,
            newBest: false,
            nextWorldId: null,
            campaignMastered: false,
            justMastered: false,
            unlockedUpgradeNames: [],
          };
          this.upgrades.length = 0;
          if (this.report.won) onRushWin?.(this.report);
          if (mountId === this.mountId) onReportReady?.();
          return;
        }
        void withSaveWrite(() => {
          if (mountId !== this.mountId || !this.belongsToCurrentSave()) return;
          const report = recordQuestMission(this.saves, done, cartridge, this.upgrades, this.now(), this.mountedOverdriveActive);
          this.upgrades.length = 0;
          // The save emits events before we write the shelf, which has its own storage key.
          if (mountId !== this.mountId || !this.belongsToCurrentSave()) return;
          this.report = report;
          if (!this.report.saveFailed && this.report.won && this.report.mode === 'ARCADE') {
            this.onWin?.(this.report);
          }
          if (mountId === this.mountId) onReportReady?.();
        }, () => {
          if (mountId !== this.mountId || !this.belongsToCurrentSave()) return;
          this.report = unpaidReport(done);
          onReportReady?.();
        });
      }),
    );
    for (const type of this.logEvents ? LOGGED : []) {
      this.stop.push(
        bus.on(type, (payload) => {
          this.events.push({ type, simSec: this.simSec(), payload });
          this.eventCount++;
          if (this.events.length > 64) this.events.shift();
        }),
      );
    }
  }

  detach(): void {
    this.mountId++;
    for (const s of this.stop) s();
    this.stop = [];
    this.cartridge = null;
    this.eraseId = null;
  }
}
