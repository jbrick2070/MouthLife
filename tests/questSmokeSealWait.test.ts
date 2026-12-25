import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// smoke.mjs runs as soon as it is loaded, so its waiting code is read from its text and run on a clock made here.
const SMOKE = readFileSync(resolve(__dirname, '../scripts/quest/smoke.mjs'), 'utf8');
const piece = (from: RegExp) => {
  const at = SMOKE.search(from);
  expect(at, String(from)).toBeGreaterThanOrEqual(0);
  return SMOKE.slice(at, SMOKE.indexOf('\n}\n', at) + 3);
};
const source = `${piece(/^async function until\(/m)}
${(SMOKE.match(/^const SEAL_\w+ = .*$/gm) ?? []).join('\n')}
${piece(/^async function untilSealed\(/m)}
return { untilSealed, SEAL_WAIT_MS: typeof SEAL_WAIT_MS === 'number' ? SEAL_WAIT_MS : NaN, SEAL_PIN_AHEAD_SEC: typeof SEAL_PIN_AHEAD_SEC === 'number' ? SEAL_PIN_AHEAD_SEC : NaN };`;

/** Runs the wait against a game clock given by wall time, and says when it gave up. */
async function wait(game: (ms: number) => { simSec: number; held: { sim: boolean } }) {
  let now = 0;
  const later = (done: () => void, ms: number) => {
    now += ms;
    done();
  };
  const code = new Function('sim', 'Date', 'setTimeout', source)(async () => game(now), { now: () => now }, later);
  return { sealed: (await code.untilSealed({})) as boolean, min: now / 60000, waitMs: code.SEAL_WAIT_MS as number, pinAheadSec: code.SEAL_PIN_AHEAD_SEC as number };
}

describe("the VR check's wait for the seal", () => {
  it('gives up about 2 minutes after the game clock stops, so its own named check can fail', async () => {
    const run = await wait((ms) => ({ simSec: Math.min(40, ms / 1000), held: { sim: false } }));
    expect(run.sealed).toBe(false);
    expect(run.min).toBeLessThan(3);
  });

  it('stays with a slow page until the seal, inside the 30 minutes a round is given', async () => {
    // Ten seconds of wall time for each second of the game: the seal at 71 s of it comes after 11.8 minutes.
    const run = await wait((ms) => ({ simSec: Math.min(71, Math.floor(ms / 10000)), held: { sim: ms >= 710000 } }));
    expect(run.sealed).toBe(true);
    expect(run.waitMs).toBeLessThanOrEqual(25 * 60000);
    // The pinned picture moment lies past the longest wait.
    expect(run.pinAheadSec * 1000).toBeGreaterThan(run.waitMs);
  });
});
