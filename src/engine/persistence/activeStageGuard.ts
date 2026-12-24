import { CompanionArchSim } from '../companion/CompanionArchSim';
import type { ScoreBreakdown } from '../types';
import type { SaveSystem } from './SaveSystem';

/**
 * Binds an active Arcade Dive or Pulp Rescue run to the save erase lineage it launched from.
 * A cross-tab erase replaces storage with a new erase ID; checking this guard before every
 * beacon debit, companion update, reward save, or report keeps an old run out of the fresh save.
 */
export class ActiveStageGuard {
  private eraseId: string | null = null;
  private token = 0;

  begin(saveSys: SaveSystem, nowMs = Date.now()): number {
    this.eraseId = saveSys.currentEraseId(nowMs);
    this.token += 1;
    return this.token;
  }

  currentToken(): number {
    return this.token;
  }

  matches(saveSys: SaveSystem, nowMs = Date.now()): boolean {
    return this.eraseId !== null && this.eraseId === saveSys.currentEraseId(nowMs);
  }

  matchesToken(token: number, saveSys: SaveSystem, nowMs = Date.now()): boolean {
    return token === this.token && this.matches(saveSys, nowMs);
  }

  clear(): void {
    this.eraseId = null;
    this.token += 1;
  }
}

export function consumeGuardedStageBeacon(
  guard: ActiveStageGuard,
  saveSys: SaveSystem,
  nowMs = Date.now()
): boolean {
  if (!guard.matches(saveSys, nowMs)) return false;
  saveSys.consumeSingleSupplyBeacon(nowMs);
  return true;
}

export interface GuardedMissionParams {
  token: number;
  guard: ActiveStageGuard;
  saveSys: SaveSystem;
  mode: 'ARCADE' | 'PULP_RESCUE';
  worldId: string;
  won: boolean;
  breakdown: ScoreBreakdown;
  historyNoteIds: string[];
  overdriveActive?: boolean;
  nowMs?: number;
}

export interface GuardedMissionOutcome {
  bonusRescueIons: number;
  prevBest: number;
  clearedBefore: number;
  unlockedHistoryNoteId: string | null;
}

export function completeGuardedStageMission(
  params: GuardedMissionParams,
  campaignWorldIds: readonly string[]
): GuardedMissionOutcome | null {
  const nowMs = params.nowMs ?? Date.now();
  const { guard, saveSys, token, mode, worldId, won, breakdown, historyNoteIds } = params;
  if (!guard.matchesToken(token, saveSys, nowMs)) return null;

  const save = saveSys.getSave();
  let bonusRescueIons = 0;

  if (mode === 'PULP_RESCUE') {
    const rescueOutcome = CompanionArchSim.resolvePulpRescue(save.companion, won, nowMs);
    bonusRescueIons = rescueOutcome.ionsAwarded;
    save.fluorideIons += bonusRescueIons;
    saveSys.save(save, nowMs);
  } else if (won) {
    CompanionArchSim.restoreFullSmoothBask(save.companion, nowMs);
  }

  if (!guard.matchesToken(token, saveSys, nowMs)) return null;

  const current = saveSys.getSave();
  const prevBest = current.worlds[worldId]?.bestScore ?? 0;
  const clearedBefore = campaignWorldIds.filter((id) => current.worlds[id]?.completed).length;
  const { unlockedHistoryNoteId } = saveSys.recordMissionCompletion({
    mode,
    worldId,
    won,
    breakdown,
    historyNoteIds,
    overdriveActive: params.overdriveActive,
    nowEpochMs: nowMs,
  });

  if (!guard.matchesToken(token, saveSys, nowMs)) return null;

  return {
    bonusRescueIons,
    prevBest,
    clearedBefore,
    unlockedHistoryNoteId,
  };
}
