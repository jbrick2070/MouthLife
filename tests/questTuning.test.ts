import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyTuneSearch, resetTuning, TUNING, tuningSnapshot, type TuningName } from '../src/quest/tuning';

describe('Quest headset tuning table (A1)', () => {
  afterEach(() => {
    expect(applyTuneSearch('?tune=pinchCloseCm:3,pinchOpenCm:1.8,stickDeadZoneCm:4,stickFullTiltCm:2')).toBeNull();
    expect(TUNING.pinchOpenCm.value).toBeGreaterThan(TUNING.pinchCloseCm.value);
    expect(TUNING.stickFullTiltCm.value).toBeGreaterThan(TUNING.stickDeadZoneCm.value);

    resetTuning();
  });

  it('keeps every default inside its safe range with a unit and one-line reason', () => {
    const keys = Object.keys(TUNING) as TuningName[];
    expect(keys.length).toBeGreaterThanOrEqual(20);
    expect(keys).toContain('strokeCm');
    expect(keys).toContain('pinchCloseCm');
    expect(keys).toContain('targetFrameRateHz');
    expect(keys).toContain('standardScale');
    expect(keys).toContain('highScale');

    for (const key of keys) {
      const entry = TUNING[key];
      expect(entry.name).toBe(key);
      expect(Number.isFinite(entry.default)).toBe(true);
      expect(Number.isFinite(entry.value)).toBe(true);
      expect(entry.value).toBe(entry.default);
      const [min, max] = entry.range;
      expect(Number.isFinite(min)).toBe(true);
      expect(Number.isFinite(max)).toBe(true);
      expect(min).toBeLessThanOrEqual(max);
      expect(entry.default).toBeGreaterThanOrEqual(min);
      expect(entry.default).toBeLessThanOrEqual(max);
      expect(entry.unit.trim().length).toBeGreaterThan(0);
      expect(entry.reason.trim().length).toBeGreaterThan(0);
      expect(entry.reason.includes('\n')).toBe(false);
    }
  });

  it('parses ?tune overrides and clamps values to each safe range', () => {
    const err = applyTuneSearch('?iwer=1&tune=strokeCm:5,pinchCloseCm:1.8');
    expect(err).toBeNull();
    expect(TUNING.strokeCm.value).toBe(5);
    expect(TUNING.pinchCloseCm.value).toBe(1.8);

    const clampErr = applyTuneSearch('?tune=strokeCm:999,pinchCloseCm:-4,standardScale:0.2');
    expect(clampErr).toBeNull();
    expect(TUNING.strokeCm.value).toBe(TUNING.strokeCm.range[1]);
    expect(TUNING.pinchCloseCm.value).toBe(TUNING.pinchCloseCm.range[0]);
    expect(TUNING.standardScale.value).toBe(TUNING.standardScale.range[0]);

    resetTuning();
    const snap = tuningSnapshot();
    expect(snap.strokeCm).toBe(TUNING.strokeCm.default);
    expect(snap.pinchCloseCm).toBe(TUNING.pinchCloseCm.default);
  });

  it('leaves defaults untouched when ?tune is absent or blank', () => {
    const before = tuningSnapshot();
    expect(applyTuneSearch('')).toBeNull();
    expect(applyTuneSearch('?iwer=1')).toBeNull();
    expect(applyTuneSearch('?tune=')).toBeNull();
    expect(tuningSnapshot()).toEqual(before);
  });

  it('reports an error for unknown names, prototype keys, and non-numeric values while applying valid pairs', () => {
    const err = applyTuneSearch('?tune=strokeCm:6,notARealName:2');
    expect(err).toContain('Unknown ?tune name: notARealName');
    expect(TUNING.strokeCm.value).toBe(6);

    const protoErr = applyTuneSearch('?tune=__proto__:1,constructor:2,toString:3');
    expect(protoErr).toContain('Unknown ?tune name: __proto__');
    expect(protoErr).toContain('Unknown ?tune name: constructor');
    expect(protoErr).toContain('Unknown ?tune name: toString');

    const badValErr = applyTuneSearch('?tune=strokeCm:abc,pinchCloseCm:,targetFrameRateHz:NaN,highScale:Infinity,notReal');
    expect(badValErr).toContain('Invalid ?tune value for strokeCm: abc');
    expect(badValErr).toContain('Invalid ?tune value for pinchCloseCm');
    expect(badValErr).toContain('Invalid ?tune value for targetFrameRateHz: NaN');
    expect(badValErr).toContain('Invalid ?tune value for highScale: Infinity');
    expect(badValErr).toContain('Unknown ?tune name: notReal');
    expect(TUNING.strokeCm.value).toBe(6);
  });

  it('excludes ?tune parsing from a built dist-quest release bundle when present', () => {
    const distDir = join(process.cwd(), 'dist-quest');
    if (!existsSync(distDir)) return;
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const p = join(dir, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    const textFiles = walk(distDir).filter((p) => /\.(js|mjs|html|css|json)$/i.test(p));
    expect(textFiles.length).toBeGreaterThan(0);
    for (const file of textFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toContain('Unknown ?tune');
      expect(content).not.toContain('Invalid ?tune');
      expect(content).not.toContain('tuningState');
    }
  });
});
