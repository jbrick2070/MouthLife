import {
  BRUSH_ALONG_BOTH_EXTRAS_MULT,
  BRUSH_ALONG_FULL_IONS,
  BRUSH_ALONG_ONE_EXTRA_MULT,
  BRUSH_ALONG_TIP_IONS,
  DAILY_COURTESY_TIP_CAP,
  DAILY_FULL_REWARD_CAP,
  MAX_OVERDRIVE_RUNS,
  MAX_SUPPLY_BEACONS,
} from '../../config/gameConfig';
import { CompanionArchSim } from '../companion/CompanionArchSim';
import type { MouthLifeSaveV2 } from '../types';

export function formatLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * How far back a brush may be dated, in seconds: two days, the same limit the native app uses for
 * a brush arriving late from the Apple Watch (`WatchImportLedger.backdateLimit`).
 */
export const BRUSH_BACKDATE_LIMIT_SEC = 2 * 86_400;

/**
 * The day a brush is paid on: the day it really ended. A brush whose timer ran out behind a hidden
 * page or a locked phone ended back then, not when the page was opened again. One dated in the
 * future (a wrong clock) or more than two days old counts as now.
 */
export function brushRewardDay(endedAt: Date, now: Date): Date {
  const endedMs = endedAt.getTime();
  const nowMs = now.getTime();
  // Written so that a time that is not a real number also counts as now.
  const usable = endedMs <= nowMs && endedMs >= nowMs - BRUSH_BACKDATE_LIMIT_SEC * 1000;
  return usable ? endedAt : now;
}

/**
 * Fluoride Ions for one full brushing session. Brushing is the base reward; flossing and the
 * fluoride rinse multiply it: one of them x1.5, both x2 (50 / 75 / 100).
 */
export function brushAlongIons(withFloss: boolean, withMouthwash: boolean): number {
  const extras = (withFloss ? 1 : 0) + (withMouthwash ? 1 : 0);
  const mult = extras === 2 ? BRUSH_ALONG_BOTH_EXTRAS_MULT : extras === 1 ? BRUSH_ALONG_ONE_EXTRA_MULT : 1;
  return Math.round(BRUSH_ALONG_FULL_IONS * mult);
}

export function brushAlongMultiplier(withFloss: boolean, withMouthwash: boolean): number {
  return brushAlongIons(withFloss, withMouthwash) / BRUSH_ALONG_FULL_IONS;
}

/**
 * Whether the rinse counts toward the reward: it was done, or the rinse step is off (until a grown-up
 * says the brusher is 6 or older) and the floss was done, so younger children are not paid less.
 */
export function brushAlongRinseCredit(options: {
  withFlossBonus: boolean;
  withMouthwashBonus?: boolean;
  rinseStepOff?: boolean;
}): boolean {
  return (options.withMouthwashBonus ?? false) || ((options.rinseStepOff ?? false) && options.withFlossBonus);
}

export class HabitBank {
  /**
   * Records completion of a 2-Minute Sink Brush-Along session.
   * Never penalizes missed days; caps daily full rewards at 2 and courtesy tips at 3.
   * A full reward is 50 F-, +25 with the floss stage, +25 with the fluoride rinse stage (100 max),
   * plus one Habit Stamp, one Supply Beacon and one Overdrive run (same as the native app).
   *
   * Only the full 2-minute brush (`fullBrush`, the default) earns that. Tapping ahead to floss
   * before the brushing time is up is a "good try": a small courtesy tip of Ions, no stamp, beacon
   * or Overdrive run, and it leaves today's full rewards free for a full brush later.
   *
   * When the rinse step is off (`rinseStepOff`: it waits for a grown-up to say the brusher is 6 or
   * older), flossing pays what flossing and rinsing would, so younger children are not paid less.
   *
   * `rewardDay` (see `brushRewardDay`): a brush that ended earlier than now counts against the day
   * it was brushed, as in the native app. Everything else (the companion's polish, clearing out old
   * days) uses `date`, now.
   */
  static completeBrushAlong(
    save: MouthLifeSaveV2,
    options: {
      withFlossBonus: boolean;
      withMouthwashBonus?: boolean;
      fullBrush?: boolean;
      rinseStepOff?: boolean;
      date?: Date;
      rewardDay?: Date;
    }
  ): {
    ionsAwarded: number;
    stampAwarded: boolean;
    /** What really went into the supplies: none when they were already full. */
    beaconsAdded: number;
    overdriveRunsAdded: number;
    slotType: 'full' | 'tip' | 'capped';
    fullBrush: boolean;
  } {
    const now = options.date ?? new Date();
    const dateKey = formatLocalDateKey(options.rewardDay ?? now);
    const slot = save.dailySlotsByDate[dateKey] ?? { fullRewards: 0, tips: 0 };
    const fullBrush = options.fullBrush ?? true;

    let ionsAwarded = 0;
    let stampAwarded = false;
    let beaconsAdded = 0;
    let overdriveRunsAdded = 0;
    let slotType: 'full' | 'tip' | 'capped' = 'capped';

    if (fullBrush && slot.fullRewards < DAILY_FULL_REWARD_CAP) {
      slot.fullRewards += 1;
      slotType = 'full';
      stampAwarded = true;
      save.totalBrushStamps += 1;
      ionsAwarded = brushAlongIons(options.withFlossBonus, brushAlongRinseCredit(options));
      const beacons = Math.max(0, save.pendingSupplyBeacons);
      save.pendingSupplyBeacons = Math.min(MAX_SUPPLY_BEACONS, beacons + 1);
      beaconsAdded = Math.max(0, save.pendingSupplyBeacons - beacons);
      const runs = Math.max(0, save.remineralizedOverdriveRuns);
      save.remineralizedOverdriveRuns = Math.min(MAX_OVERDRIVE_RUNS, runs + 1);
      overdriveRunsAdded = Math.max(0, save.remineralizedOverdriveRuns - runs);
    } else if (slot.tips < DAILY_COURTESY_TIP_CAP) {
      slot.tips += 1;
      slotType = 'tip';
      ionsAwarded = BRUSH_ALONG_TIP_IONS;
    }

    save.fluorideIons += ionsAwarded;
    save.dailySlotsByDate[dateKey] = slot;
    CompanionArchSim.restoreFullSmoothBask(save.companion, now.getTime());

    HabitBank.pruneOldDailyLogs(save, now);
    return { ionsAwarded, stampAwarded, beaconsAdded, overdriveRunsAdded, slotType, fullBrush };
  }

  static pruneOldDailyLogs(save: MouthLifeSaveV2, refDate = new Date()): void {
    for (const key of Object.keys(save.dailySlotsByDate)) {
      if (isPrunedDailyLogDay(key, refDate)) delete save.dailySlotsByDate[key];
    }
  }
}

/** Days of brushing history a save keeps: each brush lets go of older days (Swift twin: `HabitBank.logRetentionDays`). */
export const DAILY_LOG_RETENTION_DAYS = 35;

/**
 * Whether a brush at `refDate` lets go of this day: its local midnight is more than
 * `DAILY_LOG_RETENTION_DAYS` before `refDate`, or the key is not a YYYY-MM-DD date. Swift twin:
 * `HabitBank.isPrunedDailyLogDay`.
 */
export function isPrunedDailyLogDay(dayKey: string, refDate: Date): boolean {
  // Only a YYYY-MM-DD key is a day (the same check as migrateSave and the Swift twin).
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return true;
  const cutoffMs = refDate.getTime() - DAILY_LOG_RETENTION_DAYS * 86_400_000;
  const parts = dayKey.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]).getTime() < cutoffMs;
}
