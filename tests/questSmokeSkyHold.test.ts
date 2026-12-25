import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PICTURE_WAIT_MS } from '../src/quest/stage/inTime';

// smoke.mjs runs as soon as it is loaded, so its two times are read from its text.
const ROOT = resolve(__dirname, '..');
const SMOKE = readFileSync(join(ROOT, 'scripts/quest/smoke.mjs'), 'utf8');
const lines = (SMOKE.match(/^const (PICTURE_WAIT_MS|SKY_HOLD_MS) = .*$/gm) ?? []).join('\n');

describe("the VR check's slow sky", () => {
  it('comes before the game stops waiting for it, whatever that limit is', () => {
    const [wait, hold] = new Function('readFileSync', 'join', 'ROOT', `${lines}\nreturn [PICTURE_WAIT_MS, SKY_HOLD_MS];`)(readFileSync, join, ROOT) as number[];
    expect(wait).toBe(PICTURE_WAIT_MS);
    // Long enough to be later than a warm-up without them, with a second left for the pictures to travel.
    expect(hold).toBeGreaterThan(2000);
    expect(PICTURE_WAIT_MS - hold).toBeGreaterThanOrEqual(1000);
  });
});
