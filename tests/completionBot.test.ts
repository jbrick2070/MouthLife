import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mergeScrub } from '../src/engine/controls/controlMerge';
import { ScoringEngine } from '../src/engine/scoring/ScoringEngine';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { type BotCommandFor, holdCommand, runCompletionBot } from './support/completionBot';

// A14-hold (slice 1.3a): the completion bot plays every city and Pulp Rescue to a win in hold mode
// on the unmodified session, and each run matches its pin. Its twin is
// native-apple/Tests/MouthLifeCoreTests/CompletionBotTests.swift; both read
// tests/fixtures/controlBindings.json, session.holdBaseline and session.autoRuns (pinned per edition).

interface Pin { steps: number; careBonus: number; careWarnings: number; gumIrritationTotal: number }
interface AutoPin { steps: number; careBonus: number; careWarnings: number }
const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  session: {
    holdBaseline: { web: Record<string, Pin>; swift: Record<string, Pin> };
    autoRuns: { web: Record<string, AutoPin>; swift: Record<string, AutoPin> };
  };
};
const pins = fixture.session.holdBaseline.web;
const autoPins = fixture.session.autoRuns?.web ?? {};
const STAGES = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue'] as const;
/** 60 sim-minutes: a baseline run that reaches it has parked, and fails. */
const BASELINE_STEP_CAP = 216_000;

describe('completion bot, hold mode (A14-hold)', () => {
  it('pins every stage in both editions', () => {
    expect(Object.keys(pins).sort()).toEqual([...STAGES].sort());
    expect(Object.keys(fixture.session.holdBaseline.swift).sort()).toEqual([...STAGES].sort());
  });

  for (const id of STAGES) {
    it(`wins ${id} and matches its pin`, () => {
      const run = runCompletionBot(PLAYABLE_CARTRIDGES[id], id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE', holdCommand, BASELINE_STEP_CAP);
      expect(run.won, `${id} must be won, not timed out or capped`).toBe(true);
      expect(run.steps).toBeLessThan(BASELINE_STEP_CAP);
      expect(run.cleanPct).toBeGreaterThan(0);
      expect({
        steps: run.steps,
        careBonus: run.careBonus,
        careWarnings: run.careWarnings,
        gumIrritationTotal: run.gumIrritationTotal,
      }).toEqual(pins[id]);
    }, 60_000);
  }
});

/**
 * Auto mode (A14-auto): scrubHeld is never fed by hand. The bot's movement goes through the real
 * merge rule with no scrub button held, and only that rule turns scrubbing on. The stick magnitude
 * follows AUTO_MAGNITUDES step by step, so some steps move just under the 0.06 threshold (moving,
 * not scrubbing: hold would scrub there) and some just over it. Auto records care warnings like any
 * scrub (owner decision 2026-12-04), so they are pinned per edition in session.autoRuns.
 */
const AUTO_MAGNITUDES = [...Array<number>(27).fill(1), 0.5, 0.0601, 0.05] as const;
const autoCommand = (): BotCommandFor => {
  let step = 0;
  return (intent) => {
    const k = AUTO_MAGNITUDES[step++ % AUTO_MAGNITUDES.length];
    const moveX = intent.moveX * k;
    const moveZ = intent.moveZ * k;
    return {
      ...holdCommand(intent),
      moveX,
      moveZ,
      scrubHeld: mergeScrub({ scrubWhileMoving: true, moveX, moveZ, baseScrub: false, heldScrub: false }),
    };
  };
};

describe('completion bot, auto-scrub (A14-auto)', () => {
  it('exercises both sides of the 0.06 threshold', () => {
    const cmd = autoCommand();
    const seen = AUTO_MAGNITUDES.map(() => cmd({ moveX: 1, moveZ: 0, aimWorldPos: null, fireFloss: false, fireRinse: false, fireDisclose: false }));
    expect(seen.map((c) => c.scrubHeld)).toEqual(AUTO_MAGNITUDES.map((k) => k > 0.06));
    expect(seen.some((c) => c.moveX > 0 && !c.scrubHeld)).toBe(true); // moving, not scrubbing: differs from hold
    expect(Object.keys(autoPins).sort()).toEqual([...STAGES].sort());
    expect(Object.keys(fixture.session.autoRuns.swift).sort()).toEqual([...STAGES].sort());
  });

  for (const id of STAGES) {
    it(`wins ${id} within 1.25x the hold steps, under a cap of 2x, and matches its auto pin`, () => {
      const pin = pins[id];
      const run = runCompletionBot(PLAYABLE_CARTRIDGES[id], id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE', autoCommand(), 2 * pin.steps);
      console.info(
        `A14-auto web ${id}: steps ${run.steps} (hold ${pin.steps}), care warnings ${run.careWarnings} (hold ${pin.careWarnings}), ` +
          `care bonus ${run.careBonus} (hold ${pin.careBonus}), gum irritation ${run.gumIrritationTotal} (hold ${pin.gumIrritationTotal})`
      );
      expect(run.won, `${id} must be won`).toBe(true);
      expect(run.steps).toBeLessThanOrEqual(1.25 * pin.steps);
      expect({ steps: run.steps, careBonus: run.careBonus, careWarnings: run.careWarnings }).toEqual(autoPins[id]);
    }, 60_000);
  }
});

describe('ScoringEngine.careWarningCount', () => {
  it('reads the care warnings without changing them', () => {
    const scoring = new ScoringEngine();
    expect(scoring.careWarningCount).toBe(0);
    scoring.recordAcidAbrasionWarning(3);
    expect(scoring.careWarningCount).toBe(3);
    expect(scoring.careWarningCount).toBe(3);
    scoring.reset();
    expect(scoring.careWarningCount).toBe(0);
  });
});
