import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { type SessionInputCommand, WorldSession } from '../src/engine/sim/WorldSession';
import { crescentSulcusCartridge } from '../src/worlds/crescentSulcusCartridge';

const SCRUB: SessionInputCommand = {
  moveX: 0,
  moveZ: 0,
  scrubHeld: true,
  aimWorldPos: { x: 10, z: 27 },
  fireFlossRequested: false,
  fireRinseRequested: false,
  fireDiscloseRequested: false,
};

/** HYDRA-1 parked at `z`, facing the south gum, in city 2 (the one with tender gums). */
function parked(z: number) {
  const bus = new EventBus();
  const saveSys = new SaveSystem(bus);
  const session = new WorldSession(bus);
  session.loadCartridge(crescentSulcusCartridge, saveSys.load(1_700_000_000_000), 'ARCADE');
  session.probeFacingRad = Math.PI / 2;
  const seen = { acidScrubs: 0, gumWarnings: 0 };
  bus.on('actuator:scrub', ({ acidWarn }) => {
    if (acidWarn) seen.acidScrubs++;
  });
  bus.on('gum:tender', () => seen.gumWarnings++);
  const scrub = (seconds: number, acid: boolean) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      session.probePos = { x: 10, z };
      if (acid) session.chemistry.applyAcidZone(10, z, 5, 4.2);
      session.step(1 / 60, SCRUB);
    }
  };
  const bonus = () => Math.max(0, 250 - session.scoring.careWarningCount * 25);
  return { session, saveSys, seen, scrub, bonus };
}

describe('care points on an acidic spot', () => {
  it('cost 25 at the first touch, then 25 for each further 0.6 s, down to nothing', () => {
    const run = parked(16);
    run.scrub(0.5, true);
    expect(run.bonus()).toBe(225);
    run.scrub(0.8, true);
    expect(run.bonus()).toBe(175);
    run.scrub(4.7, true);
    expect(run.bonus()).toBe(0);
    // the sound and the HUD still hear of every acidic frame
    expect(run.seen.acidScrubs).toBe(360);
    expect(run.seen.gumWarnings).toBe(0);
  });

  it('are counted apart from tender gums, and start afresh with the stage', () => {
    const run = parked(25.4);
    run.scrub(1.5, false);
    expect(run.seen.gumWarnings).toBeGreaterThan(0);
    const gumOnly = run.session.scoring.careWarningCount;
    expect(gumOnly).toBe(run.seen.gumWarnings);
    // the gum has just warned; the acid's first touch still counts, once, in its own 0.6 s
    run.scrub(0.5, true);
    expect(run.session.scoring.careWarningCount - run.seen.gumWarnings).toBe(1);

    run.session.loadCartridge(crescentSulcusCartridge, run.saveSys.getSave(), 'ARCADE');
    run.scrub(1 / 60, true);
    expect(run.session.scoring.careWarningCount).toBe(1);
  });
});
