import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUTO_SCRUB_MOVE_THRESHOLD, mergeScrub } from '../src/engine/controls/controlMerge';

// A6-auto: the auto-scrub rule, `scrubWhileMoving && hypot(finalMove) > 0.06`, on the final merged
// move. Its twin is native-apple/Tests/MouthLifeCoreTests/ControlMergeTests.swift; both read
// tests/fixtures/controlBindings.json, merge.autoScrub.

interface Vector {
  name: string;
  scrubWhileMoving: boolean;
  moveX: number;
  moveZ: number;
  baseScrub: boolean;
  heldScrub: boolean;
  scrubHeld: boolean;
}
const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  merge: { autoScrub: Vector[] };
};

describe('auto-scrub merge rule (A6-auto)', () => {
  it('uses the web stick threshold, compared with >', () => {
    expect(AUTO_SCRUB_MOVE_THRESHOLD).toBe(0.06);
  });

  it.each(fixture.merge.autoScrub.map((v) => [v.name, v] as const))('%s', (_name, v) => {
    expect(
      mergeScrub({
        scrubWhileMoving: v.scrubWhileMoving,
        moveX: v.moveX,
        moveZ: v.moveZ,
        baseScrub: v.baseScrub,
        heldScrub: v.heldScrub,
      })
    ).toBe(v.scrubHeld);
  });
});
