import type { ScoreBreakdown } from '../types';
import type { SaveSystem } from './SaveSystem';
import { withSaveWrite } from './saveWrite';

/**
 * Binds an active Arcade Dive or Pulp Rescue run to the save erase lineage it launched from.
 * A cross-tab erase replaces storage with a new erase ID; checking this guard before every
 * beacon debit, companion update, reward save, or report keeps an old run out of the fresh save.
 */
export class ActiveStageGuard {
  private eraseId: string | null = null;
  private token = 0;
  private completedToken = -1;
  private retriedToken = -1;

  takeCompletion(token: number): boolean {
    if (token !== this.token || token === this.completedToken || this.eraseId === null) return false;
    this.completedToken = token;
    return true;
  }

  /** The save refused this finish, so nothing was paid: it may be taken once more, and only once. */
  returnCompletion(token: number): void {
    if (token !== this.completedToken || token === this.retriedToken) return;
    this.retriedToken = token;
    this.completedToken = -1;
  }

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

  if (!guard.takeCompletion(token)) return null;

  const current = saveSys.getSave();
  const prevBest = current.worlds[worldId]?.bestScore ?? 0;
  const clearedBefore = campaignWorldIds.filter((id) => current.worlds[id]?.completed).length;
  const applied = saveSys.recordMissionCompletion({
    resolveCompanion: true,
    mode,
    worldId,
    won,
    breakdown,
    historyNoteIds,
    overdriveActive: params.overdriveActive,
    nowEpochMs: nowMs,
  });

  if (!applied) {
    guard.returnCompletion(token);
    return null;
  }
  if (!guard.matchesToken(token, saveSys, nowMs)) return null;
  return { ...applied, prevBest, clearedBefore };
}

/**
 * Ends a finished stage: records it under the save lock and hands `done` the outcome, or null when
 * the stage no longer belongs to this save or its save was refused. A refused save (a last read that
 * failed, a store that kept changing) paid nothing and is tried once more. The guard never lets a
 * stage that was paid, or one from before an erase, through again. `done` is not called for a stage
 * that was left while it waited for the lock.
 */
export function finishGuardedStageMission(
  params: GuardedMissionParams,
  campaignWorldIds: readonly string[],
  done: (outcome: GuardedMissionOutcome | null) => void
): void {
  const { guard, saveSys, token } = params;
  const finish = (): void => {
    // A tab may have erased the save or a different dive may have started while queued.
    if (guard.currentToken() !== token) return;
    done(completeGuardedStageMission(params, campaignWorldIds) ?? completeGuardedStageMission(params, campaignWorldIds));
  };
  void withSaveWrite(finish, () => {
    // A browser that blocks storage refuses its locks too. Nothing is written then, so the stage can
    // end in memory without one.
    if (saveSys.isPersistenceSuspended()) finish();
    else if (guard.currentToken() === token) done(null);
  });
}
