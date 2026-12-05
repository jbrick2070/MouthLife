import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CELL_SIZE, CLEAN_THRESHOLD, DISTRICT_SEAL_CLEAN_RATIO, FLOSS_COOLDOWN_SEC, SURGE_MAX } from '../src/config/gameConfig';
import { surgeModeInForce } from '../src/engine/controls/controlBindings';
import type { WorldSession } from '../src/engine/sim/WorldSession';
import { CellFlag, type WorldCartridge } from '../src/engine/types';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { runCompletionBot } from './support/completionBot';
import { ControlStage, KEY, STAGE_DT } from './support/controlStage';
import { autoRepeatFireCommand } from './support/modeCommands';

// Slice 2.6a (lane T), session vectors through the real controls path (tests/support/controlStage.ts:
// resolver → mailbox → merge → WorldSession at 60 Hz): A7 Floss repeat and the zip rule, A8 Surge
// auto-fire (first full step, never twice per fill, press unchanged, the Fire when full hold-back,
// the owner's Overdrive rule, seal reachability in every city), and the hands-free rule (AGENTS §2.1).
// Its twin is native-apple/Tests/MouthLifeCoreTests/ControlSessionTests.swift; both read
// tests/fixtures/controlBindings.json, session.flossRepeat and session.sealReach (pinned per edition).

interface FlossPin { repeat: number; tap: number }
interface SealPin { steps: number; surgeFires: number }
const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  session: { flossRepeat: { web: FlossPin; swift: FlossPin }; sealReach: { web: Record<string, SealPin>; swift: Record<string, SealPin> } };
};

const world1 = PLAYABLE_CARTRIDGES.world_1; // Toronto
const CITIES = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'] as const;
const WEST = { x: -1, z: 0 };

/** Floss fires the 0.32 s cooldown allows in `steps` fixed steps, the first at once (as the session counts it down). */
function cooldownAllows(steps: number): number {
  let cd = 0;
  let fires = 0;
  for (let i = 0; i < steps; i++) {
    cd = Math.max(0, cd - STAGE_DT);
    if (cd <= 0) {
      fires++;
      cd = FLOSS_COOLDOWN_SEC;
    }
  }
  return fires;
}

/** A Toronto stage with Floss held toward a clear lane (west of the spawn, away from every gap). */
function clearLane(flossMode: 'tap' | 'repeat'): ControlStage {
  const stage = new ControlStage(world1, 'ARCADE', { scrubMode: 'hold', flossMode, surgeMode: 'press' });
  stage.analog = { stickX: 0, stickZ: 0, aimX: WEST.x, aimZ: WEST.z, aimLive: true };
  stage.press(KEY.floss, WEST);
  return stage;
}

describe('A7: Floss repeat (session vectors)', () => {
  it('Toronto, a clear lane: Floss held 1.00 s at 60 Hz fires as often as the 0.32 s cooldown allows', () => {
    const stage = clearLane('repeat');
    stage.run(60);
    expect(stage.slices.every((s) => !s.zipped)).toBe(true);
    expect(stage.slices.length).toBe(cooldownAllows(60));
    expect(stage.slices.length).toBe(fx.session.flossRepeat.web.repeat);
    expect(fx.session.flossRepeat.web.repeat).toBe(fx.session.flossRepeat.swift.repeat);
  });

  it('tap mode gives 1', () => {
    const stage = clearLane('tap');
    stage.run(60);
    expect(stage.slices.length).toBe(1);
    expect(fx.session.flossRepeat.web.tap).toBe(1);
    expect(fx.session.flossRepeat.swift.tap).toBe(1);
  });

  it('a hold across a let-go stops', () => {
    const stage = clearLane('repeat');
    stage.run(30);
    const before = stage.slices.length;
    expect(before).toBe(cooldownAllows(30));
    stage.letGo(); // the key is still down, but no release reaches the resolver
    stage.run(60);
    expect(stage.slices.length).toBe(before);
  });

  it('zip rule: a held Floss beside a gap mouth zips exactly once until released; press again for the next zip', () => {
    const alley = world1.interdentalAlleys[0];
    const along = { x: alley.endpointB.x - alley.endpointA.x, z: alley.endpointB.z - alley.endpointA.z };
    const len = Math.hypot(along.x, along.z);
    const dir = { x: along.x / len, z: along.z / len };
    const back = { x: -dir.x, z: -dir.z };
    const stage = new ControlStage(world1, 'ARCADE', { scrubMode: 'hold', flossMode: 'repeat', surgeMode: 'press' });
    stage.session.probePos = { x: alley.endpointA.x - dir.x * 0.8, z: alley.endpointA.z - dir.z * 0.8 };
    stage.analog = { stickX: 0, stickZ: 0, aimX: dir.x, aimZ: dir.z, aimLive: true };
    stage.press(KEY.floss, dir);
    stage.run(240); // 4 s held: the zip runs and completes, and nothing fires again
    expect(stage.slices).toEqual([{ step: 1, zipped: true }]);
    expect(stage.session.probeZip).toBeNull();
    expect(Math.hypot(stage.session.probePos.x - alley.endpointB.x, stage.session.probePos.z - alley.endpointB.z)).toBeLessThan(0.05);

    stage.release(KEY.floss);
    stage.run(1);
    stage.analog = { stickX: 0, stickZ: 0, aimX: back.x, aimZ: back.z, aimLive: true };
    stage.press(KEY.floss, back);
    stage.run(240);
    expect(stage.slices.map((s) => s.zipped)).toEqual([true, true]);
    expect(stage.session.probeZip).toBeNull();
    expect(Math.hypot(stage.session.probePos.x - alley.endpointA.x, stage.session.probePos.z - alley.endpointA.z)).toBeLessThan(0.05);
  });
});

describe('A8: Surge auto-fire (session vectors)', () => {
  it('fires on the first full step and never twice for the same fill', () => {
    const stage = new ControlStage(world1, 'ARCADE', { scrubMode: 'hold', flossMode: 'tap', surgeMode: 'autoFire' });
    stage.session.surgeMeter = SURGE_MAX - 1;
    stage.run(3);
    expect(stage.rinses).toEqual([]);
    expect(stage.session.surgeAutoFireReady).toBe(false);
    stage.session.addSurge(1); // crosses to full during play
    expect(stage.session.surgeAutoFireReady).toBe(true);
    stage.run(1);
    expect(stage.rinses).toEqual([4]);
    expect(stage.session.surgeAutoFireReady).toBe(false);
    stage.run(60);
    expect(stage.rinses).toEqual([4]);
    stage.session.addSurge(SURGE_MAX);
    stage.run(2);
    expect(stage.rinses).toEqual([4, 65]);
  });

  it('press mode is unchanged: a full meter waits for the press', () => {
    const stage = new ControlStage(world1, 'ARCADE', { scrubMode: 'hold', flossMode: 'tap', surgeMode: 'press' });
    stage.session.addSurge(SURGE_MAX);
    stage.run(60);
    expect(stage.rinses).toEqual([]);
    stage.press(KEY.surge);
    stage.run(1);
    expect(stage.rinses).toEqual([61]);
  });

  it('held back, a stored autoFire acts as press', () => {
    const stage = new ControlStage(world1, 'ARCADE', { scrubMode: 'hold', flossMode: 'tap', surgeMode: surgeModeInForce('autoFire', false) });
    stage.session.addSurge(SURGE_MAX);
    stage.run(60);
    expect(stage.rinses).toEqual([]);
    stage.press(KEY.surge);
    stage.run(1);
    expect(stage.rinses).toEqual([61]);
  });

  it('owner rule (2026-12-04): an Overdrive run starts full and auto-fire waits for the player; a later fill fires by itself', () => {
    const stage = new ControlStage(world1, 'ARCADE', { scrubMode: 'hold', flossMode: 'tap', surgeMode: 'autoFire' }, (save) => {
      save.remineralizedOverdriveRuns = 1;
    });
    expect(stage.session.overdriveActive).toBe(true);
    expect(stage.session.surgeMeter).toBe(SURGE_MAX);
    expect(stage.session.surgeAutoFireReady).toBe(false);
    stage.run(300); // 5 s on a full meter
    expect(stage.rinses).toEqual([]);
    expect(stage.session.surgeMeter).toBe(SURGE_MAX);
    stage.press(KEY.surge);
    stage.release(KEY.surge);
    stage.run(1);
    expect(stage.rinses).toEqual([301]);
    stage.session.addSurge(SURGE_MAX); // the next fill, during play
    stage.run(1);
    expect(stage.rinses).toEqual([301, 302]);
  });

  /**
   * Seal reachability: from a state where every zone is at or above the seal ratio less 0.12 and the
   * meter is empty, the bot in auto + repeat + auto-fire refills the meter (Surge fires by itself at
   * least once) and seals every zone. Pinned per edition in session.sealReach.
   */
  function nearSeal(cart: WorldCartridge) {
    return (session: WorldSession) => {
      const g = session.grid;
      const target = DISTRICT_SEAL_CLEAN_RATIO - 0.12;
      for (let di = 0; di < cart.districts.length; di++) {
        for (let c = 0; c < g.gridW * g.gridH && g.getDistrictCleanRatio(di) < target; c++) {
          const f = g.flags[c];
          if (g.districtIdxMap[c] !== di || (f & CellFlag.PAINTABLE) === 0 || (f & (CellFlag.INTERDENTAL | CellFlag.EPS_ARMOR)) !== 0) continue;
          if (g.density[c] <= CLEAN_THRESHOLD) continue;
          const x = ((c % g.gridW) + 0.5) * CELL_SIZE;
          const z = (Math.floor(c / g.gridW) + 0.5) * CELL_SIZE;
          g.applyFlossSegment(x, z, x, z, CELL_SIZE * 0.3, 0);
        }
        expect(g.getDistrictCleanRatio(di), `${cart.id} zone ${di}`).toBeGreaterThanOrEqual(target);
      }
      session.surgeMeter = 0;
    };
  }

  for (const id of CITIES) {
    it(`seal reachability: ${id} near seal with an empty meter refills, auto-fires and seals`, () => {
      const cart = PLAYABLE_CARTRIDGES[id];
      let fires = 0;
      const run = runCompletionBot(cart, 'ARCADE', autoRepeatFireCommand(), 216_000, {
        prepare: (session, bus) => {
          nearSeal(cart)(session);
          expect(session.surgeAutoFireReady).toBe(false);
          bus.on('rinse:surged', () => fires++);
        },
      });
      console.info(`A8 seal reachability web ${id}: steps ${run.steps}, Surge fired ${fires} times`);
      expect(run.won, `${id} must seal every zone`).toBe(true);
      expect(fires).toBeGreaterThan(0);
      expect({ steps: run.steps, surgeFires: fires }).toEqual(fx.session.sealReach.web[id]);
    }, 60_000);
  }
});

describe('hands-free: the hold options never reach 2-Min Brush (AGENTS §2.1)', () => {
  it('a mode change lets go of a toggle latch and a held Floss; with no stage meter, auto-fire fires nothing', () => {
    const stage = new ControlStage(world1, 'ARCADE', { scrubMode: 'toggle', flossMode: 'repeat', surgeMode: 'autoFire' });
    stage.press(KEY.scrub);
    stage.release(KEY.scrub);
    stage.press(KEY.floss);
    stage.resolver.publish(stage.mailbox);
    const live = { ...stage.mailbox.take() };
    expect([live.scrubHeld, live.flossHeld, live.surgeAuto]).toEqual([true, true, true]);
    stage.letGo(); // leaving the stage for 2-Min Brush
    stage.resolver.publish(stage.mailbox);
    const after = stage.mailbox.take();
    expect([after.scrubHeld, after.flossHeld, after.flossFire, after.surgeFire, after.scanFire]).toEqual([false, false, false, false, false]);
  });

  const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');
  it('2-Min Brush code never reads the controls lanes', () => {
    for (const file of ['src/ui/BrushAlongOverlay.ts', 'src/config/brushCoach.ts']) {
      const src = read(file);
      for (const name of ['ControlMailbox', 'ControlResolver', 'mergeCommand', 'surgeAuto', 'flossHeld', 'scrubWhileMoving', 'toggleAutoScrub', 'sampleSessionCommand', 'SessionInputCommand']) {
        expect(src.includes(name), `${file} reads ${name}`).toBe(false);
      }
    }
  });
  it('the web takes the controls command only in a stage, never in 2-Min Brush', () => {
    const main = read('src/main.ts');
    const calls = main.split('input.sampleSessionCommand(').length - 1;
    expect(calls).toBe(1);
    const at = main.indexOf('input.sampleSessionCommand(');
    const gate = main.lastIndexOf("(currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE')", at);
    expect(gate).toBeGreaterThan(0);
    expect(at - gate).toBeLessThan(200);
  });
});
