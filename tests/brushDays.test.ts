import { describe, expect, it } from 'vitest';
import {
  addingBrushTime,
  brushesCountedToday,
  nightEndMinutes,
  reminderTimeMs,
  wallClockMs,
  brushCount,
  brushWeek,
  clockToMinutes,
  DEFAULT_REMINDER_TIMES,
  dueReminder,
  minutesToClock,
  REMINDER_DAYS_AHEAD,
  reminderPlan,
} from '../src/config/brushDays';

const at = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi);

describe('brush log', () => {
  it('shows the last seven days, oldest first, counting up to two full brushes a day', () => {
    const week = brushWeek(
      {
        '2026-11-19': { fullRewards: 1, tips: 0 },
        '2026-11-18': { fullRewards: 3, tips: 1 },
        '2026-11-13': { fullRewards: 2, tips: 0 },
        '2026-11-12': { fullRewards: 2, tips: 0 },
      },
      at(2026, 11, 19, 9)
    );
    expect(week.map((d) => d.dateKey)).toEqual([
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
    ]);
    expect(week.map((d) => d.full)).toEqual([2, 0, 0, 0, 0, 2, 1]);
    expect(week[5].tries).toBe(1);
    expect(week[6].isToday).toBe(true);
    expect(brushCount(week)).toBe(5);
  });

  it('crosses months and years', () => {
    const week = brushWeek({}, at(2027, 1, 2));
    expect(week[0].dateKey).toBe('2026-12-27');
    expect(week[6].dateKey).toBe('2027-01-02');
  });
});

describe('brush reminders', () => {
  const times = DEFAULT_REMINDER_TIMES; // 07:30 and 19:30

  it('plans each morning and evening for 30 days, skipping what has passed today', () => {
    const plan = reminderPlan(at(2026, 11, 19, 8, 0), times, 0);
    expect(plan[0]).toEqual({ at: at(2026, 11, 19, 19, 30), slot: 'evening' });
    expect(plan[1]).toEqual({ at: at(2026, 11, 20, 7, 30), slot: 'morning' });
    // 30 days of two, less this morning's, which has passed
    expect(plan).toHaveLength(59);
    expect(plan[58]).toEqual({ at: at(2026, 12, 18, 19, 30), slot: 'evening' });
  });

  it('never plans more than 60 at once (an iPhone keeps 64 for one app)', () => {
    expect(REMINDER_DAYS_AHEAD).toBe(30);
    // the fullest plan there is: before the morning time, nothing brushed yet
    expect(reminderPlan(at(2026, 11, 19, 6, 0), times, 0)).toHaveLength(60);
  });

  it('stays quiet today once that brush is done', () => {
    // brushed once early: no morning nudge, the evening one stays
    expect(reminderPlan(at(2026, 11, 19, 6, 0), times, 1).slice(0, 2).map((r) => r.slot)).toEqual(['evening', 'morning']);
    // brushed twice already: nothing more today
    expect(reminderPlan(at(2026, 11, 19, 6, 0), times, 2)[0]).toEqual({ at: at(2026, 11, 20, 7, 30), slot: 'morning' });
  });

  it('knows which reminder is due while the page is open', () => {
    expect(dueReminder(at(2026, 11, 19, 7, 0), times, 0)).toBeNull();
    expect(dueReminder(at(2026, 11, 19, 7, 30), times, 0)).toBe('morning');
    expect(dueReminder(at(2026, 11, 19, 9, 0), times, 1)).toBeNull();
    expect(dueReminder(at(2026, 11, 19, 20, 0), times, 1)).toBe('evening');
    expect(dueReminder(at(2026, 11, 19, 20, 0), times, 2)).toBeNull();
  });

  it('reads and writes clock times', () => {
    expect(minutesToClock(450)).toBe('07:30');
    expect(minutesToClock(1170)).toBe('19:30');
    expect(clockToMinutes('07:30')).toBe(450);
    expect(clockToMinutes('7:05')).toBe(425);
    expect(clockToMinutes('24:00')).toBeNull();
    expect(clockToMinutes('')).toBeNull();
  });

  it('treats times set the wrong way round the same as the native widget does (M19)', () => {
    const reversed = { morning: 20 * 60, evening: 8 * 60 };
    const plan = reminderPlan(at(2026, 11, 19, 6, 0), reversed, 0);
    expect(plan[0]).toEqual({ at: at(2026, 11, 19, 8, 0), slot: 'morning' });
    expect(plan[1]).toEqual({ at: at(2026, 11, 19, 20, 0), slot: 'evening' });
    expect(dueReminder(at(2026, 11, 19, 9, 0), reversed, 0)).toBe('morning');
    expect(dueReminder(at(2026, 11, 19, 21, 0), reversed, 1)).toBe('evening');
  });
});

describe('a full brush before 5 AM belongs to the night before (the owner, 29 November)', () => {
  const day = (h: number, mi = 0): Date => new Date(2026, 10, 20, h, mi);
  const ms = (h: number, mi = 0): number => day(h, mi).getTime();
  /** A brush time as it is kept: the clock's own reading. */
  const kept = (h: number, mi = 0): number => wallClockMs(ms(h, mi));
  const times = { morning: 7 * 60 + 30, evening: 19 * 60 + 30 };

  it('does not cancel the morning or the bedtime reminder', () => {
    expect(brushesCountedToday(1, [kept(0, 20)], day(8))).toBe(0);
    expect(dueReminder(day(8), times, brushesCountedToday(1, [kept(0, 20)], day(8)))).toBe('morning');
    // after the morning brush too: the bedtime one is still asked for
    expect(brushesCountedToday(2, [kept(0, 20), kept(7, 40)], day(20))).toBe(1);
    expect(dueReminder(day(20), times, 1)).toBe('evening');
    // two night brushes
    expect(brushesCountedToday(2, [kept(0, 20), kept(0, 50)], day(8))).toBe(0);
  });

  it('counts the day’s brushes as before', () => {
    // 5:00 is the day
    expect(brushesCountedToday(1, [kept(5, 0)], day(8))).toBe(1);
    // a third brush the save no longer counts: morning and evening after a night one are both done
    expect(brushesCountedToday(2, [kept(0, 20), kept(7, 40), kept(20)], day(21))).toBe(2);
    // no times (a Sync Code, a brush from before this): the save's count
    expect(brushesCountedToday(1, [], day(8))).toBe(1);
    expect(brushesCountedToday(2, [], day(8))).toBe(2);
    // yesterday's night brush says nothing about today
    expect(brushesCountedToday(1, [wallClockMs(new Date(2026, 10, 19, 0, 20).getTime())], day(8))).toBe(1);
  });

  it('ends the night an hour before an early morning time', () => {
    expect(nightEndMinutes(times.morning)).toBe(5 * 60);
    expect(nightEndMinutes(4 * 60 + 30)).toBe(3 * 60 + 30);
    expect(nightEndMinutes(30)).toBe(0);
    expect(brushesCountedToday(1, [kept(4, 35)], day(12), 4 * 60 + 30)).toBe(1);
    expect(brushesCountedToday(1, [kept(0, 20)], day(12), 4 * 60 + 30)).toBe(0);
  });

  it('keeps when the brushing ended; one brushed before the paid day is its night brush', () => {
    expect(reminderTimeMs(ms(4, 58), ms(5, 1))).toBe(kept(4, 58));
    // floss ran over midnight, or a payment days late (it counts as now)
    expect(reminderTimeMs(new Date(2026, 10, 19, 23, 58).getTime(), ms(0, 1))).toBe(kept(0));
    expect(reminderTimeMs(new Date(2026, 10, 17, 20, 0).getTime(), ms(10))).toBe(kept(0));
    // two brushes paid late on one day stay two, both in the night
    let late: number[] = [];
    for (const t of [new Date(2026, 10, 16, 20, 0, 7), new Date(2026, 10, 17, 8, 0, 31)]) {
      late = addingBrushTime(reminderTimeMs(t.getTime(), ms(6)), late);
    }
    expect(late).toHaveLength(2);
    expect(brushesCountedToday(2, late, day(7))).toBe(0);
  });

  it('keeps the clock’s own reading, so a time-zone change does not move a brush into the night', () => {
    // the reading is stored as if it were UTC
    expect(new Date(kept(7, 0)).toISOString()).toBe('2026-11-20T07:00:00.000Z');
  });

  it('keeps the newest six times, each once', () => {
    let kept: number[] = [];
    for (const t of [5, 1, 3, 3, 2, 4, 7, 6]) kept = addingBrushTime(t, kept);
    expect(kept).toEqual([2, 3, 4, 5, 6, 7]);
  });
});
