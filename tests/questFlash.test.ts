import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLASH_SEC, SEAL_FLASH_SEC } from '../src/quest/cockpit/cabLamps';
import { BLINK_CLOSE_SEC, BLINK_OPEN_SEC } from '../src/quest/cockpit/cabMotion';
import { MAP_FADE_SEC } from '../src/quest/cockpit/viewSwitch';
import { CITY_TRANSITION_FADE_SEC, revealedStarCount } from '../src/quest/panel/victoryModel';
import { LAST_BIT_GLINT_INTERVAL_SEC } from '../src/quest/scrubFeel';
import { MOMENT_DURATION_SEC } from '../src/quest/stage/bursts';
import { TUNING } from '../src/quest/tuning';

/**
 * J2: Flash-rate guard (W3C XAUR / photosensitive safety).
 * No flashing/blinking/repeating effect may cycle faster than 3 Hz (shortest repeat >= 0.334 s).
 */
const MIN_REPEAT_SEC = 0.334;

describe('J2: Flash-rate guard (< 3 Hz, repeat >= 0.334 s)', () => {
  it('keeps every VR lamp, star, fade, blink, glint, and moment duration at least 0.334 s', () => {
    const victoryStarStep = Math.max(0.34, TUNING.victoryStarStepSec.value);
    // Sanity check: revealedStarCount lands star 1 at firstAt and star 2 at firstAt + victoryStarStep.
    expect(revealedStarCount(TUNING.victoryFirstStarSec.value + 0.001, 5, false)).toBe(1);
    expect(revealedStarCount(TUNING.victoryFirstStarSec.value + victoryStarStep - 0.02, 5, false)).toBe(1);
    expect(revealedStarCount(TUNING.victoryFirstStarSec.value + victoryStarStep + 0.001, 5, false)).toBe(2);

    const effects: Array<[string, number]> = [
      ['FLASH_SEC (cabLamps)', FLASH_SEC],
      ['SEAL_FLASH_SEC (cabLamps)', SEAL_FLASH_SEC],
      ['victoryStarStepSec (victoryModel)', victoryStarStep],
      ['MAP_FADE_SEC round-trip (viewSwitch)', MAP_FADE_SEC * 2],
      ['BLINK_CLOSE_SEC + BLINK_OPEN_SEC (cabMotion)', BLINK_CLOSE_SEC + BLINK_OPEN_SEC],
      ['CITY_TRANSITION_FADE_SEC round-trip (victoryModel)', CITY_TRANSITION_FADE_SEC * 2],
      ['LAST_BIT_GLINT_INTERVAL_SEC (scrubFeel)', LAST_BIT_GLINT_INTERVAL_SEC],
      ['MOMENT_DURATION_SEC.dyeScan', MOMENT_DURATION_SEC.dyeScan],
      ['MOMENT_DURATION_SEC.surge', MOMENT_DURATION_SEC.surge],
      ['MOMENT_DURATION_SEC.zoneSeal', MOMENT_DURATION_SEC.zoneSeal],
      ['MOMENT_DURATION_SEC.cityWon', MOMENT_DURATION_SEC.cityWon],
    ];

    for (const [label, repeatSec] of effects) {
      expect(repeatSec, `${label} must be >= ${MIN_REPEAT_SEC} s (< 3 Hz)`).toBeGreaterThanOrEqual(MIN_REPEAT_SEC);
    }
  });

  it('keeps every city skyline ~blink period at least 0.334 s', () => {
    const dir = join(process.cwd(), 'src/config/skylines');
    const files = readdirSync(dir).filter((f) => f.endsWith('.txt'));
    expect(files.length).toBeGreaterThanOrEqual(5);
    let blinkCount = 0;
    for (const file of files) {
      const text = readFileSync(join(dir, file), 'utf8');
      for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^\s*~blink\s+([0-9.]+)/);
        if (!m) continue;
        blinkCount++;
        const periodSec = Number(m[1]);
        expect(periodSec, `${file}: ${line.trim()}`).toBeGreaterThanOrEqual(MIN_REPEAT_SEC);
      }
    }
    expect(blinkCount).toBeGreaterThan(0);
  });

  it('#12: keeps SPARK_VERT twinkle modulation strictly below 3 Hz', () => {
    const src = readFileSync(join(process.cwd(), 'src/quest/finale/rideShaders.ts'), 'utf8');
    const match = src.match(/sin\(uTime\s*\*\s*([0-9.]+)\s*\+\s*aLife\.w\s*\*\s*60\.0\)/);
    expect(match).not.toBeNull();
    const omega = Number(match![1]);
    expect((2 * Math.PI) / omega).toBeGreaterThanOrEqual(MIN_REPEAT_SEC);
  });
});
