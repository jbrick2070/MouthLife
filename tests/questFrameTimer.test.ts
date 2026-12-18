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
    expect(fl.frameMs.longest).toBeCloseTo(19.0, 4);

    const tsv = timer.formatCopyTsv();
    expect(tsv).toContain('world_1');
    expect(tsv).toContain('flight:world_1');
    expect(tsv).toContain('ALL');
    expect(timer.formatScoreCardFooter()).toContain('miss 3/112');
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
});
