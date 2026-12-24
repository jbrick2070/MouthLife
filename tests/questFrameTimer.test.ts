import { describe, expect, it } from 'vitest';
import { FrameTimer, isTimerQueryEnabled } from '../src/quest/frameTimer';

describe('A8: FrameTimer ring buffer, percentiles, missed frames, first frame, and pause', () => {
  it('parses ?timer=1 query flag strictly', () => {
    expect(isTimerQueryEnabled('')).toBe(false);
    expect(isTimerQueryEnabled('?iwer=1')).toBe(false);
    expect(isTimerQueryEnabled('?timer=0')).toBe(false);
    expect(isTimerQueryEnabled('?timer=1')).toBe(true);
    expect(isTimerQueryEnabled('?iwer=1&timer=1')).toBe(true);
  });

  it('ignores the first frame interval, skips paused gaps cleanly, and computes exact median/p95/p99/longest and missed frames per scene', () => {
    const timer = new FrameTimer(128);

    // Build a deterministic 101-interval series in world_1 at 72 Hz (budget 13.889 ms, missed threshold > 20.833 ms):
    let t = 5000;
    // First frame at t = 5000 anchors the clock and records 0 intervals.
    timer.recordFrame('world_1', t, 99.0, 72, false);
    expect(timer.statsForScene('world_1')).toBeNull();

    for (let i = 0; i < 49; i++) {
      t += 13.8;
      timer.recordFrame('world_1', t, 1.5, 72, false);
    }
    // Insert a 12-second pause (system menu / blur): neither paused frames nor the first resumed frame record the 12 s gap!
    timer.recordFrame('world_1', t + 4000, 0.2, 72, true);
    timer.recordFrame('world_1', t + 8000, 0.2, 72, true);
    t += 12000;
    // First frame back after pause re-anchors timestamp without adding a 12,000 ms spike.
    timer.recordFrame('world_1', t, 1.6, 72, false);
    expect(timer.statsForScene('world_1')!.totalFrames).toBe(49);

    for (let i = 0; i < 50; i++) {
      t += 14.0;
      timer.recordFrame('world_1', t, 2.5, 72, false);
    }
    // Two late frames exceeding 1.5 * (1000 / 72) = 20.833 ms:
    t += 22.0;
    timer.recordFrame('world_1', t, 6.0, 72, false);
    t += 35.0;
    timer.recordFrame('world_1', t, 9.5, 72, false);

    // Separate scene (flight:world_1) at 90 Hz (budget 11.111 ms, missed threshold > 16.667 ms):
    for (let i = 0; i < 10; i++) {
      t += 11.0;
      timer.recordFrame('flight:world_1', t, 1.2, 90, false);
    }
    t += 19.0; // missed at 90 Hz (> 16.67 ms), though it wouldn't be missed at 72 Hz!
    timer.recordFrame('flight:world_1', t, 3.8, 90, false);

    const w1 = timer.statsForScene('world_1')!;
    expect(w1.samples).toBe(101);
    expect(w1.totalFrames).toBe(101);
    expect(w1.missedFrames).toBe(2);
    expect(w1.overBudgetFrames).toBe(52);
    expect(w1.onTimePct).toBeCloseTo((49 / 101) * 100);
    expect(w1.frameMs.median).toBeCloseTo(14.0, 4);
    expect(w1.frameMs.p95).toBeCloseTo(14.0, 4);
    expect(w1.frameMs.p99).toBeCloseTo(22.0, 4);
    expect(w1.frameMs.longest).toBeCloseTo(35.0, 4);
    expect(w1.jsMs.median).toBeCloseTo(2.5, 4);
    expect(w1.jsMs.p99).toBeCloseTo(6.0, 4);
    expect(w1.jsMs.longest).toBeCloseTo(9.5, 4);

    const fl = timer.statsForScene('flight:world_1')!;
    expect(fl.totalFrames).toBe(11);
    expect(fl.targetHz).toBe(90);
    expect(fl.missedFrames).toBe(1);
    expect(timer.overallStats()!.onTimePct).toBeCloseTo((59 / 112) * 100);
    expect(fl.frameMs.longest).toBeCloseTo(19.0, 4);

    const tsv = timer.formatCopyTsv();
    expect(tsv).toContain('world_1');
    expect(tsv).toContain('flight:world_1');
    expect(tsv).toContain('ALL');
    expect(timer.formatScoreCardFooter()).toContain('miss 3/112');
  });

  it('reports five minutes of 50 Hz callbacks against 72 Hz as over budget even without a 1.5× late interval', () => {
    const timer = new FrameTimer(4320);
    timer.beginXrRun();
    for (let i = 0; i < 15000; i++) timer.recordInterval('city', 20, 3, 72);
    const expected = { achievedHz: 50, totalFrames: 15000, lostSlots: 6600, overBudgetFrames: 15000, missedFrames: 0, onTimePct: 0 };
    expect(timer.currentStats()).toMatchObject(expected);
    expect(timer.overallStats()).toMatchObject(expected);
    timer.endXrRun();
    expect(timer.tableRowsForPage().overall).toMatchObject(expected);
    const [header, city, all] = timer.formatCopyTsv().split('\n');
    const pct = header.split('\t').indexOf('on_time_pct');
    expect([city, all].map((line) => line.split('\t')[pct])).toEqual(['0.00', '0.00']);
  });

  it('wraps the fixed ring buffer cleanly without losing cumulative missed frames or all-time longest spike', () => {
    const timer = new FrameTimer(10);
    timer.recordInterval('world_2', 42.0, 8.0, 72);
    for (let i = 0; i < 20; i++) {
      timer.recordInterval('world_2', 13.8, 1.8, 72);
    }
    const st = timer.statsForScene('world_2')!;
    expect(st.samples).toBe(10);
    expect(st.totalFrames).toBe(21);
    expect(st.missedFrames).toBe(1);
    expect(st.frameMs.median).toBeCloseTo(13.8, 4);
    expect(st.frameMs.p99).toBeCloseTo(13.8, 4);
    expect(st.frameMs.longest).toBeCloseTo(42.0, 4);
    expect(st.jsMs.longest).toBeCloseTo(8.0, 4);
  });

  it('includes more than 8 scenes in overallStats and skips hidden-session gaps when pause() is called', () => {
    const timer = new FrameTimer(16);
    timer.beginXrRun();
    let t = 100;
    for (let s = 1; s <= 12; s++) {
      const name = `scene_${s}`;
      for (let f = 0; f < 6; f++) {
        t += 13.8;
        timer.recordFrame(name, t, 2.0, 72, false);
      }
    }
    // Simulate visibilitychange -> hidden (no paused frames arrive for 30 s, only pause() is called):
    timer.pause();
    t += 30000;
    timer.recordFrame('scene_12', t, 2.0, 72, false); // re-anchors clock
    t += 13.8;
    timer.recordFrame('scene_12', t, 2.0, 72, false); // 1 normal interval

    const all = timer.overallStats()!;
    expect(all.totalFrames).toBe(12 * 6); // first frame in scene_1 anchored, + 1 resumed interval = 72 total
    expect(all.samples).toBe(12 * 6);
    expect(all.missedFrames).toBe(0);
    expect(all.frameMs.longest).toBeCloseTo(13.8, 4);

    timer.endXrRun();
    expect(timer.hasCompletedXrRun).toBe(true);
  });

  it('Sprint 15: reports achieved callbacks/s, estimated lost slots, over-budget intervals, and mixed targets', () => {
    const timer = new FrameTimer(128);
    for (let i = 0; i < 999; i++) {
      timer.recordInterval('stall_72', 1000 / 72, 2.0, 72);
    }
    timer.recordInterval('stall_72', 1000, 12.0, 72);
    const s = timer.statsForScene('stall_72')!;
    expect(s.achievedHz).toBeCloseTo(67.23, 2);
    expect(s.lostSlots).toBe(71);
    expect(s.missedFrames).toBe(1);
    expect(s.frameMs.longest).toBeCloseTo(1000, 4);

    // 60 equal intervals over 1 second at target 72 Hz -> 60 callbacks/s, 12 lost slots, 60 over-budget
    for (let i = 0; i < 60; i++) {
      timer.recordInterval('slow_60', 1000 / 60, 3.0, 72);
    }
    const s60 = timer.statsForScene('slow_60')!;
    expect(s60.achievedHz).toBeCloseTo(60, 2);
    expect(s60.lostSlots).toBe(12);
    expect(s60.overBudgetFrames).toBe(60);

    // Mixed target rates flagged in overallStats with unrounded period sums
    for (let i = 0; i < 90; i++) {
      timer.recordInterval('fast_90', 1000 / 90, 1.5, 90);
    }
    const all = timer.overallStats()!;
    expect(all.mixedTargets).toBe(true);
    expect(all.lostSlots).toBe(71 + 12);
    const footer = timer.formatScoreCardFooter()!;
    expect(footer).toContain('cb/s');
    expect(footer).toContain('lost');
    expect(footer).not.toContain('% ok');
    const tsv = timer.formatCopyTsv();
    expect(tsv).toContain('achieved_hz');
    expect(tsv).toContain('lost_slots');
    expect(tsv).toContain('over_budget');
    expect(tsv).toContain('elapsed_ms');
    expect(tsv).toContain('expected_periods');
    expect(tsv).toContain('percentiles_scope');
    expect(tsv).toContain('retained');

    // Ring wrap keeps lifetime elapsed/expected/lost/overBudget intact
    const wrap = new FrameTimer(10);
    for (let i = 0; i < 20; i++) {
      wrap.recordInterval('wrap_72', 1000 / 60, 2.0, 72);
    }
    const ws = wrap.statsForScene('wrap_72')!;
    expect(ws.samples).toBe(10);
    expect(ws.totalFrames).toBe(20);
    expect(ws.achievedHz).toBeCloseTo(60, 2);
    expect(ws.overBudgetFrames).toBe(20);
    expect(ws.lostSlots).toBe(4);

    // Zero elapsed time across pause-only calls
    const p = new FrameTimer(16);
    p.recordFrame('world_1', 1000, 1.0, 72, false);
    p.recordFrame('world_1', 5000, 1.0, 72, true);
    p.recordFrame('world_1', 9000, 1.0, 72, false);
    expect(p.statsForScene('world_1')).toBeNull();

    // Single scene changing target rate flags mixedTargets on that ring and in overallStats
    const singleMix = new FrameTimer(16);
    for (let i = 0; i < 10; i++) singleMix.recordInterval('city', 1000 / 72, 2.0, 72);
    for (let i = 0; i < 10; i++) singleMix.recordInterval('city', 1000 / 90, 2.0, 90);
    expect(singleMix.statsForScene('city')!.mixedTargets).toBe(true);
    expect(singleMix.overallStats()!.mixedTargets).toBe(true);

    // Fast scene must not offset lost slots of a slower scene in overallStats
    const noOffset = new FrameTimer(128);
    for (let i = 0; i < 120; i++) noOffset.recordInterval('fast_120_at_72', 1000 / 120, 1.0, 72);
    for (let i = 0; i < 60; i++) noOffset.recordInterval('slow_60_at_72', 1000 / 60, 1.0, 72);
    expect(noOffset.statsForScene('fast_120_at_72')!.lostSlots).toBe(0);
    expect(noOffset.statsForScene('slow_60_at_72')!.lostSlots).toBe(12);
    expect(noOffset.overallStats()!.lostSlots).toBe(12);
  });
});
