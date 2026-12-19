import { afterEach, describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession, type SessionInputCommand } from '../src/engine/sim/WorldSession';
import type { WorldCartridge } from '../src/engine/types';
import { vrCartridge } from '../src/quest/stage/QuestStage';
import { resetTuning } from '../src/quest/tuning';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const IDLE: SessionInputCommand = {
  moveX: 0,
  moveZ: 0,
  scrubHeld: false,
  aimWorldPos: null,
  fireFlossRequested: false,
  fireRinseRequested: false,
  fireDiscloseRequested: false,
};

afterEach(() => {
  resetTuning();
});

describe('F6: VR clock for Pulp Rescue (flat unchanged at 90 s; VR 120 s and 1.15x par)', () => {
  it('leaves the shared pulp_rescue cartridge untouched (90 s timeout, par 90, no rescueDurationSec field)', () => {
    const raw = PLAYABLE_CARTRIDGES.pulp_rescue;
    expect('rescueDurationSec' in raw).toBe(false);
    expect(raw.parTimeSec).toBe(90);

    const session = new WorldSession(new EventBus());
    session.loadCartridge(raw, createDefaultSave(), 'PULP_RESCUE');
    expect(session.rescueDurationSec).toBe(90);
    expect(session.getRemainingRescueSec()).toBe(90);

    let steps = 0;
    while (session.isRunning() && steps < 60 * 100) {
      session.step(1 / 60, IDLE);
      steps++;
    }
    expect(session.isRunning()).toBe(false);
    expect(session.getElapsedSec()).toBeCloseTo(90, 1);
    expect(session.getRemainingRescueSec()).toBe(0);
  });

  it('gives a vrCartridge Pulp Rescue run 120 s, par 103.5 s, 20 s warning starting at 100 s, and VR par scoring', () => {
    const raw = PLAYABLE_CARTRIDGES.pulp_rescue;
    const vr = vrCartridge(raw);
    expect('rescueDurationSec' in raw).toBe(false);
    expect(vr.rescueDurationSec).toBe(120);
    expect(vr.parTimeSec).toBeCloseTo(103.5, 6);

    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(vr, createDefaultSave(), 'PULP_RESCUE');
    expect(session.rescueDurationSec).toBe(120);

    // Step to 99 s: still running and NOT yet inside the 20 s urgency window.
    for (let i = 0; i < 60 * 99; i++) session.step(1 / 60, IDLE);
    expect(session.isRunning()).toBe(true);
    expect(session.getRemainingRescueSec()).toBeGreaterThan(20);

    // Step 1 more second (to 100 s): enters the <= 20 s urgency window cleanly.
    for (let i = 0; i < 60; i++) session.step(1 / 60, IDLE);
    expect(session.isRunning()).toBe(true);
    expect(session.getRemainingRescueSec()).toBeCloseTo(20, 1);

    // Step the remaining 20 s (to 120 s): times out right at 120 s.
    let guard = 0;
    while (session.isRunning() && guard++ < 60 * 25) session.step(1 / 60, IDLE);
    expect(session.isRunning()).toBe(false);
    expect(session.getElapsedSec()).toBeCloseTo(120, 1);

    // Scoring at 95 s (past flat 90 s par, within VR 103.5 s par): VR earns full parTimePts!
    const winBus = new EventBus();
    let vrParTimePts95 = -1;
    winBus.on('mission:complete', (ev) => {
      vrParTimePts95 = ev.breakdown.parTimePts;
    });
    const winSession = new WorldSession(winBus);
    winSession.loadCartridge(vr, createDefaultSave(), 'PULP_RESCUE');
    for (let i = 0; i < 60 * 95; i++) winSession.step(1 / 60, IDLE);
    winSession.cartridge.districts.forEach((_d, i) => winSession.grid.sealDistrict(i));
    winSession.step(1 / 60, IDLE);

    const lateBus = new EventBus();
    let vrParTimePts110 = -1;
    lateBus.on('mission:complete', (ev) => {
      vrParTimePts110 = ev.breakdown.parTimePts;
    });
    const lateSession = new WorldSession(lateBus);
    lateSession.loadCartridge(vr, createDefaultSave(), 'PULP_RESCUE');
    for (let i = 0; i < 60 * 110; i++) lateSession.step(1 / 60, IDLE);
    lateSession.cartridge.districts.forEach((_d, i) => lateSession.grid.sealDistrict(i));
    lateSession.step(1 / 60, IDLE);

    expect(vrParTimePts95).toBeGreaterThan(0);
    expect(vrParTimePts95).toBeGreaterThan(vrParTimePts110);
  });

  it('copies by property descriptors so lazy or throwing getters (e.g. hostId) are preserved without throwing early', () => {
    const broken = { ...PLAYABLE_CARTRIDGES.world_1 } as WorldCartridge;
    Object.defineProperty(broken, 'hostId', {
      get() {
        throw new Error('no host');
      },
      enumerable: true,
      configurable: true,
    });
    const copy = vrCartridge(broken);
    expect(copy.rescueDurationSec).toBe(120);
    expect(() => copy.hostId).toThrow('no host');
  });
});
