// F1: Letting hand-brushing count as movement (`SessionInputCommand.brushSpeed`).
// 1. Without the field vs with `brushSpeed: 0`, recorded runs of every stage give identical steps,
//    care bonus, warnings and gum irritation total.
// 2. Parked HYDRA-1 with `brushSpeed: 2.0` cleans at `BRUSH_MOVING_RATE` (not `BRUSH_STATIONARY_RATE`)
//    and triggers zero `gum:tender` warnings on New Orleans' sulcus margins (`world_2`).

import { describe, expect, it } from 'vitest';
import {
  BRUSH_MOVING_RATE,
  BRUSH_STATIONARY_RATE,
  CELL_SIZE,
  PROBE_SWEEP_SPEED_THRESHOLD,
} from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession, type SessionInputCommand } from '../src/engine/sim/WorldSession';
import { CabAudioController, type CabSound } from '../src/quest/cabAudio';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { holdCommand, runCompletionBot, type BotCommandFor } from './support/completionBot';

const STAGES = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue'] as const;
const STEP_CAP = 216_000;

describe('F1: WorldSession.brushSpeed', () => {
  it('gives identical completion-bot results across all 6 stages with brushSpeed: 0 as without the field', () => {
    const withZero: BotCommandFor = (intent, session) => ({
      ...holdCommand(intent, session),
      brushSpeed: 0,
    });
    for (const id of STAGES) {
      const mode = id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE';
      const base = runCompletionBot(PLAYABLE_CARTRIDGES[id], mode, holdCommand, STEP_CAP);
      const zero = runCompletionBot(PLAYABLE_CARTRIDGES[id], mode, withZero, STEP_CAP);
      expect(base.won, `${id} won`).toBe(true);
      expect({
        won: zero.won,
        steps: zero.steps,
        careBonus: zero.careBonus,
        careWarnings: zero.careWarnings,
        gumIrritationTotal: zero.gumIrritationTotal,
        cleanPct: zero.cleanPct,
      }).toEqual({
        won: base.won,
        steps: base.steps,
        careBonus: base.careBonus,
        careWarnings: base.careWarnings,
        gumIrritationTotal: base.gumIrritationTotal,
        cleanPct: base.cleanPct,
      });
    }
  }, 60_000);

  it('cleans at BRUSH_MOVING_RATE while parked when brushSpeed >= PROBE_SWEEP_SPEED_THRESHOLD', () => {
    const runParked = (brushSpeed?: number) => {
      const bus = new EventBus();
      const session = new WorldSession(bus);
      session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
      session.setRunning(true);
      session.mutans.length = 0;
      const px = session.probePos.x;
      const pz = session.probePos.z;
      const gx = Math.floor(px / CELL_SIZE);
      const gz = Math.floor(pz / CELL_SIZE);
      const idx = gz * session.grid.gridW + gx;
      const before = session.grid.density[idx];
      expect(before).toBeGreaterThan(0.3);
      const dt = 0.05;
      const cmd: SessionInputCommand = {
        moveX: 0,
        moveZ: 0,
        scrubHeld: true,
        aimWorldPos: null,
        fireFlossRequested: false,
        fireRinseRequested: false,
        fireDiscloseRequested: false,
        ...(brushSpeed !== undefined ? { brushSpeed } : {}),
      };
      session.step(dt, cmd);
      const after = session.grid.density[idx];
      return { removed: before - after, probeSpeed: session.probeSpeed, dt };
    };

    const still = runParked(undefined);
    const brushed = runParked(2.0);
    expect(still.probeSpeed).toBe(0);
    expect(brushed.probeSpeed).toBe(0);
    expect(2.0).toBeGreaterThanOrEqual(PROBE_SWEEP_SPEED_THRESHOLD);
    expect(brushed.removed / still.removed).toBeCloseTo(BRUSH_MOVING_RATE / BRUSH_STATIONARY_RATE, 2);
  });

  it('causes no gum:tender irritation in New Orleans (world_2) when parked with brushSpeed = 2.0', () => {
    const runMargin = (brushSpeed?: number) => {
      const bus = new EventBus();
      let tenderEvents = 0;
      bus.on('gum:tender', () => {
        tenderEvents++;
      });
      const session = new WorldSession(bus);
      session.loadCartridge(PLAYABLE_CARTRIDGES.world_2, createDefaultSave(), 'ARCADE');
      session.setRunning(true);
      session.mutans.length = 0;
      // Place HYDRA-1 on a sulcus margin cell in New Orleans (world_2) where stationary scrubbing irritates gums.
      const g = session.grid;
      let targetX = session.probePos.x;
      let targetZ = session.probePos.z;
      outer: for (let gy = 0; gy < g.gridH; gy++) {
        for (let gx = 0; gx < g.gridW; gx++) {
          const wx = (gx + 0.5) * CELL_SIZE;
          const wz = (gy + 0.5) * CELL_SIZE;
          if (g.isSulcusAt(wx, wz)) {
            targetX = wx;
            targetZ = wz;
            break outer;
          }
        }
      }
      session.probePos.x = targetX;
      session.probePos.z = targetZ;
      const cmd: SessionInputCommand = {
        moveX: 0,
        moveZ: 0,
        scrubHeld: true,
        aimWorldPos: null,
        fireFlossRequested: false,
        fireRinseRequested: false,
        fireDiscloseRequested: false,
        ...(brushSpeed !== undefined ? { brushSpeed } : {}),
      };
      for (let i = 0; i < 180; i++) {
        session.step(1 / 60, cmd);
      }
      let gumTotal = 0;
      for (let i = 0; i < session.chemistry.gumIrritation.length; i++) {
        gumTotal += session.chemistry.gumIrritation[i];
      }
      return { tenderEvents, gumTotal };
    };

    const stationary = runMargin(undefined);
    const handBrushed = runMargin(2.0);
    expect(stationary.tenderEvents).toBeGreaterThan(0);
    expect(stationary.gumTotal).toBeGreaterThan(0);
    expect(handBrushed.tenderEvents).toBe(0);
    expect(handBrushed.gumTotal).toBe(0);
  });

  it('CabAudioController passes max(probeSpeed, brushSpeed) to updateScrub', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    const seenSpeeds: number[] = [];
    const sound = new Proxy(
      {
        updateScrub: (s: { probeSpeed: number }) => seenSpeeds.push(s.probeSpeed),
        stopScrub: () => undefined,
        setUrgency: () => undefined,
        setAcidTension: () => undefined,
        setPaused: () => undefined,
        setAppBackgrounded: () => undefined,
        setAmbientMode: () => undefined,
        setWorldContext: () => undefined,
      },
      { get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : () => undefined) },
    ) as unknown as CabSound;

    const ctrl = new CabAudioController(sound);
    ctrl.setLive(true);
    session.probeSpeed = 0;
    ctrl.beginStep();
    ctrl.afterStep({
      dt: 1 / 60,
      session,
      mode: 'ARCADE',
      brushEligible: true,
      listenerPos: session.probePos,
      headRight: { x: 1, y: 0, z: 0 },
      brushSpeed: 2.0,
    });
    session.probeSpeed = 4.5;
    ctrl.beginStep();
    ctrl.afterStep({
      dt: 1 / 60,
      session,
      mode: 'ARCADE',
      brushEligible: true,
      listenerPos: session.probePos,
      headRight: { x: 1, y: 0, z: 0 },
      brushSpeed: 2.0,
    });
    expect(seenSpeeds).toEqual([2.0, 4.5]);
  });
});
