import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CELL_SIZE,
  CLEAN_THRESHOLD,
  SYNERGY_DECAY_PER_SEC,
  SYNERGY_IDLE_DECAY_DELAY_SEC,
  SYNERGY_MAX,
  SYNERGY_MIN,
} from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { createCrystalLitMaterial, EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { ScoringEngine } from '../src/engine/scoring/ScoringEngine';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { CellFlag } from '../src/engine/types';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { CabControls, leverAngle } from '../src/quest/cockpit/cabControls';
import {
  BEACON_SLOTS,
  CabLamps,
  KERB_HALO_SLOTS,
  LAMP_COLORS,
  LAMP_ORDER,
  SYNERGY_LAMP_NAMES,
} from '../src/quest/cockpit/cabLamps';
import {
  LEVER_RATTLE_DEG,
  sampleTuftLoads,
  ScrubFeel,
  SYNERGY_LIGHT_COUNT,
  SYNERGY_LIGHT_THRESHOLDS,
  synergyLitCount,
  TUFT_FLEX_LIMIT,
  TUFT_LOCAL_OFFSETS,
  tuftLocalOffset,
  type TuftSampleGrid,
} from '../src/quest/scrubFeel';
import { scrubFleckBurst } from '../src/quest/stage/bursts';
import { CabCloseUp, readTuftPoseWorld, TUFT_FEEDBACK_VERT_PATCH, tuftFeedbackAnchorCounts } from '../src/quest/stage/closeUp';
import { patchShaderSource } from '../src/quest/stage/streetShader';

function makeSplitGrid(worldW: number, worldH: number, isDirtyCell: (wx: number, wz: number) => boolean, paintable = true): TuftSampleGrid {
  const gridW = Math.round(worldW / CELL_SIZE);
  const gridH = Math.round(worldH / CELL_SIZE);
  const density = new Float32Array(gridW * gridH);
  const flags = new Uint8Array(gridW * gridH);
  for (let gz = 0; gz < gridH; gz++) {
    const wz = (gz + 0.5) * CELL_SIZE;
    for (let gx = 0; gx < gridW; gx++) {
      const wx = (gx + 0.5) * CELL_SIZE;
      const idx = gz * gridW + gx;
      flags[idx] = paintable ? CellFlag.PAINTABLE : CellFlag.NONE;
      density[idx] = isDirtyCell(wx, wz) ? 0.9 : 0.0;
    }
  }
  return { gridW, gridH, density, flags };
}

describe('G4.2 sampleTuftLoads: split patch, reversed heading, release, clean pass', () => {
  it('detects the loaded half on a split patch and swaps left/right when heading reverses 180°', () => {
    const probe = { x: 20, z: 16 };
    // Dirty on the north side (wz < 16), clean on the south side (wz >= 16).
    const grid = makeSplitGrid(64, 32, (_wx, wz) => wz < 16);

    // Facing East (heading = 0): local -Z (left tufts) is North (wz < 16, DIRTY); local +Z (right) is South (CLEAN).
    const east = sampleTuftLoads(grid, probe, 0, true);
    expect(east[0]).toBeGreaterThan(0.8);
    expect(east[2]).toBe(0);

    // Facing West (heading = PI, reversed): local -Z (left tufts) is South (CLEAN); local +Z (right) is North (DIRTY)!
    const west = sampleTuftLoads(grid, probe, Math.PI, true);
    expect(west[0]).toBe(0);
    expect(west[2]).toBeGreaterThan(0.8);

    // Release (`scrubbing = false`): all three groups drop straight to 0.
    expect(sampleTuftLoads(grid, probe, 0, false)).toEqual([0, 0, 0]);
  });

  it('returns zero on clean enamel and ignores unpaintable cells', () => {
    const probe = { x: 20, z: 16 };
    const clean = makeSplitGrid(64, 32, () => false);
    expect(sampleTuftLoads(clean, probe, 0, true)).toEqual([0, 0, 0]);

    // Density at CLEAN_THRESHOLD still counts as clean.
    const atThreshold = makeSplitGrid(64, 32, () => false);
    (atThreshold.density as Float32Array).fill(CLEAN_THRESHOLD);
    expect(sampleTuftLoads(atThreshold, probe, 0, true)).toEqual([0, 0, 0]);

    // Unpaintable cells with high density produce zero load.
    const unpaintable = makeSplitGrid(64, 32, () => true, false);
    expect(sampleTuftLoads(unpaintable, probe, 0, true)).toEqual([0, 0, 0]);
  });
});

describe('G4.2 ScrubFeel envelope and isolated fleck throttle', () => {
  it('rises rapidly on newlyCleaned > 0, decays cleanly on release/clean pass, and caps flecks at <= 6/s', () => {
    const feel = new ScrubFeel();
    const dt = 1 / 60;

    // 2 s clean pass: bite stays 0, 0 flecks.
    for (let i = 0; i < 120; i++) {
      expect(feel.step(dt, true, 0, false)).toBe(false);
    }
    expect(feel.bite).toBe(0);
    expect(feel.fleckCount).toBe(0);

    // Attack: rises above 0.9 within 4 steps of positive cleaning.
    for (let i = 0; i < 4; i++) feel.step(dt, true, 3, false);
    expect(feel.bite).toBeGreaterThan(0.9);

    // Release: decays under 0.05 within 12 steps (< 20 steps) of clean pass.
    for (let i = 0; i < 12; i++) feel.step(dt, true, 0, false);
    expect(feel.bite).toBeLessThan(0.05);

    // Fleck rate cap across 1/60, 1/72, and 1/90 s steps: strictly <= 6 flecks in EVERY sliding 1.0 s window.
    for (const stepDt of [1 / 60, 1 / 72, 1 / 90]) {
      feel.reset();
      const emitTimes: number[] = [];
      const steps = Math.round(3.0 / stepDt);
      for (let i = 0; i < steps; i++) {
        const tSec = i * stepDt;
        if (feel.step(stepDt, true, 4, false)) emitTimes.push(tSec);
      }
      expect(emitTimes.length).toBe(feel.fleckCount);
      expect(emitTimes.length).toBeGreaterThanOrEqual(12);
      for (let i = 0; i < emitTimes.length; i++) {
        let inWindow = 0;
        for (let j = i; j < emitTimes.length && emitTimes[j] - emitTimes[i] < 1.0 - 1e-6; j++) inWindow++;
        expect(inWindow, `dt=${stepDt} at t=${emitTimes[i].toFixed(3)}`).toBeLessThanOrEqual(6);
      }
    }

    // Clean pass right inside the 0.18 s release tail (bite > 0.3, newlyCleaned === 0) NEVER emits a fleck.
    feel.reset();
    for (let i = 0; i < 4; i++) feel.step(dt, true, 4, false); // bite = 1.0
    for (let i = 0; i < 12; i++) {
      expect(feel.step(dt, true, 0, false)).toBe(false);
    }

    // Reduce Motion: bite envelope still tracks cleaning, but 0 flecks fly.
    feel.reset();
    for (let i = 0; i < 120; i++) {
      expect(feel.step(dt, true, 4, true)).toBe(false);
    }
    expect(feel.bite).toBe(1);
    expect(feel.fleckCount).toBe(0);
  });

  it('scrubFleckBurst flings flecks backward off the brush head and TUFT_LOCAL_OFFSETS match EntityBatchRenderer', () => {
    const entities = new EntityBatchRenderer();
    const internal = entities as unknown as {
      particles: Array<{ active: boolean; vx: number; vy: number; vz: number }>;
      particleCursor: number;
      activeParticleCap: number;
      tuftRest: Array<{ x: number; z: number }>;
    };

    // TUFT_LOCAL_OFFSETS match EntityBatchRenderer's actual 21 tuftRest positions exactly.
    expect(internal.tuftRest).toHaveLength(TUFT_LOCAL_OFFSETS.length);
    for (let i = 0; i < TUFT_LOCAL_OFFSETS.length; i++) {
      expect(TUFT_LOCAL_OFFSETS[i].x).toBeCloseTo(internal.tuftRest[i].x, 6);
      expect(TUFT_LOCAL_OFFSETS[i].z).toBeCloseTo(internal.tuftRest[i].z, 6);
    }

    // scrubFleckBurst sets backward velocity opposite probeFacingRad across multiple headings.
    for (const [k, facing] of [0, Math.PI / 2, -Math.PI / 3, Math.PI].entries()) {
      scrubFleckBurst(entities, 20, 0.5, 16, facing, 0x9aa32e, k);
      const slot = (internal.particleCursor - 1 + internal.activeParticleCap) % internal.activeParticleCap;
      const p = internal.particles[slot];
      expect(p.active).toBe(true);
      const fwdDot = p.vx * Math.cos(facing) + p.vz * Math.sin(facing);
      expect(fwdDot).toBeLessThan(-0.5);
      expect(p.vy).toBeGreaterThan(0);
    }
    entities.dispose();
  });

  it('caps tip flex and produces exact zero displacement at root, on clean enamel, or under Reduce Motion', () => {
    expect(tuftLocalOffset(0, 1, 1, 1, 0.25, 3, false)).toEqual({ dx: 0, dz: 0 });
    expect(tuftLocalOffset(1, 0, 1, 1, 0.25, 3, false)).toEqual({ dx: 0, dz: 0 });
    expect(tuftLocalOffset(1, 1, 1, 1, 0.25, 3, true)).toEqual({ dx: 0, dz: 0 });
    const peak = tuftLocalOffset(1, 1, 1, 1, 0, 0, false);
    expect(Math.abs(peak.dx)).toBeLessThanOrEqual(TUFT_FLEX_LIMIT + 1e-6);
    expect(Math.abs(peak.dx)).toBeGreaterThan(0.15);
  });
});

describe('G4.2 CabCloseUp tuft shader patch, root anchor, tint-only Reduce Motion, and feedback disable control', () => {
  it('tuft shader anchors appear exactly once on unpatched LIT_PROP_VERT', () => {
    const rawMat = createCrystalLitMaterial(0xffffff);
    expect(tuftFeedbackAnchorCounts(rawMat.vertexShader)).toEqual([1, 1]);
    const patched = patchShaderSource(rawMat.vertexShader, TUFT_FEEDBACK_VERT_PATCH);
    expect(patched).toContain('uTuftFeedback');
    expect(patched).toContain('aTipWeight');
    expect(patched).toContain('aTuftLoad');
    // Re-patching or patching missing anchor throws.
    expect(() => patchShaderSource('void main() {}', TUFT_FEEDBACK_VERT_PATCH)).toThrow();
    rawMat.dispose();
  });

  it('keeps physical roots fixed while flexing & tinting the loaded half, tint-only under Reduce Motion, and cleanly resets when disabled', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    session.probePos.x = 20;
    session.probePos.z = 16;
    session.probeFacingRad = 0; // facing East: left (-Z) = North (wz < 16), right (+Z) = South (wz >= 16)

    // Paint North dirty, South clean.
    const g = session.grid;
    for (let gz = 0; gz < g.gridH; gz++) {
      const wz = (gz + 0.5) * CELL_SIZE;
      for (let gx = 0; gx < g.gridW; gx++) {
        const idx = gz * g.gridW + gx;
        g.flags[idx] = CellFlag.PAINTABLE;
        g.density[idx] = wz < 16 ? 0.9 : 0.0;
      }
    }

    const fx = new EntityBatchRenderer();
    const closeUp = new CabCloseUp(fx);
    const stepFrame = (nowSec: number, reducedMotion: boolean, scrubbing: boolean, bite: number) => {
      fx.update({
        dt: 1 / 60,
        nowSec,
        mode: 'ARCADE',
        session,
        scrubbingActive: scrubbing,
        companionSmoothness: 0,
        reducedMotion,
        companionVisible: false,
      });
      closeUp.update({
        cab: true,
        metresPerUnit: 1,
        eye: { x: 20, z: 16 },
        session,
        cartridge: plaqueCityCartridge,
        terrainY: () => 0,
        nowSec,
        reducedMotion,
        scrubbing,
        bite,
      });
      return readTuftPoseWorld(closeUp);
    };

    // Baseline with feedback disabled on the EXACT same dirty grid and pose.
    closeUp.tuftFeedbackEnabled = false;
    const offPose = stepFrame(1.0, false, true, 0.8);

    // Feedback enabled on the same dirty-left grid.
    closeUp.tuftFeedbackEnabled = true;
    const leftDirty = stepFrame(1.0, false, true, 0.8);

    // Every tuft's physical root must remain strictly fixed (0 displacement).
    for (let i = 0; i < 21; i++) {
      expect(Math.hypot(leftDirty[i].root.x - offPose[i].root.x, leftDirty[i].root.y - offPose[i].root.y, leftDirty[i].root.z - offPose[i].root.z)).toBeLessThan(1e-6);
    }
    // Left group (group 0) has high load, darkened tint, and larger tip displacement than right group (group 2).
    const leftTipsDisp = leftDirty
      .filter((t) => t.group === 0)
      .map((t) => Math.hypot(t.tip.x - offPose[t.index].tip.x, t.tip.y - offPose[t.index].tip.y, t.tip.z - offPose[t.index].tip.z));
    const rightTipsDisp = leftDirty
      .filter((t) => t.group === 2)
      .map((t) => Math.hypot(t.tip.x - offPose[t.index].tip.x, t.tip.y - offPose[t.index].tip.y, t.tip.z - offPose[t.index].tip.z));
    expect(Math.min(...leftTipsDisp)).toBeGreaterThan(Math.max(...rightTipsDisp) + 0.05);
    expect(leftDirty[0].colorHex).not.toBe(offPose[0].colorHex);
    expect(leftDirty[20].colorHex).toBe(offPose[20].colorHex);

    // Reduce Motion with advancing visual time: 0 tip displacement vs disabled control, tint still shows loaded side!
    const rmT1 = stepFrame(1.0, true, true, 0.8);
    const rmT2 = stepFrame(2.35, true, true, 0.8);
    closeUp.tuftFeedbackEnabled = false;
    const rmOff = stepFrame(1.0, true, true, 0.8);
    for (let i = 0; i < 21; i++) {
      expect(Math.hypot(rmT1[i].tip.x - rmOff[i].tip.x, rmT1[i].tip.y - rmOff[i].tip.y, rmT1[i].tip.z - rmOff[i].tip.z)).toBeLessThan(1e-6);
      expect(Math.hypot(rmT2[i].tip.x - rmT1[i].tip.x, rmT2[i].tip.y - rmT1[i].tip.y, rmT2[i].tip.z - rmT1[i].tip.z)).toBeLessThan(1e-6);
    }
    expect(rmT1[0].colorHex).not.toBe(rmOff[0].colorHex);
    expect(rmT1[20].colorHex).toBe(rmOff[20].colorHex);

    closeUp.dispose();
    fx.dispose();
  });
});

describe('G4.2 CabControls lever rattle', () => {
  it('rattles within ±1.5° while biting, stays still on clean pass and under Reduce Motion', () => {
    const mat = new THREE.MeshBasicMaterial();
    const ctrl = new CabControls(mat);
    // Settle lever to pulled state.
    for (let i = 0; i < 30; i++) ctrl.update(0.02, { x: 0, y: 0 }, true, 0, 0, false);
    const baseDeg = THREE.MathUtils.radToDeg(leverAngle(ctrl.state().lever.level));

    // Clean pass (bite = 0) across advancing time: zero rattle.
    ctrl.update(0, { x: 0, y: 0 }, true, 0, 0.01, false);
    expect(ctrl.state().lever.deg).toBeCloseTo(baseDeg, 6);
    ctrl.update(0, { x: 0, y: 0 }, true, 0, 0.03, false);
    expect(ctrl.state().lever.deg).toBeCloseTo(baseDeg, 6);

    // Active bite at quarter-cycle of 25 Hz (t = 0.01 s -> sin(pi/2) = +1): +1.5°.
    ctrl.update(0, { x: 0, y: 0 }, true, 1, 0.01, false);
    expect(ctrl.state().lever.deg - baseDeg).toBeCloseTo(LEVER_RATTLE_DEG, 4);

    // Reduce Motion with bite = 1 and advancing time: strictly still!
    ctrl.update(0, { x: 0, y: 0 }, true, 1, 0.01, true);
    expect(ctrl.state().lever.deg).toBeCloseTo(baseDeg, 6);
    ctrl.update(0, { x: 0, y: 0 }, true, 1, 0.03, true);
    expect(ctrl.state().lever.deg).toBeCloseTo(baseDeg, 6);

    ctrl.dispose();
    mat.dispose();
  });
});

describe('G4.2 Synergy hood lights (ScoringEngine + CabLamps)', () => {
  it('derives five thresholds over SYNERGY_MIN..SYNERGY_MAX: 0 on brush-only, fills on alternation, decays in sim time, updates under Reduce Motion', () => {
    expect(SYNERGY_LIGHT_THRESHOLDS).toHaveLength(SYNERGY_LIGHT_COUNT);
    expect(SYNERGY_LIGHT_THRESHOLDS[0]).toBeGreaterThan(SYNERGY_MIN);
    expect(SYNERGY_LIGHT_THRESHOLDS[SYNERGY_LIGHT_COUNT - 1]).toBeLessThanOrEqual(SYNERGY_MAX);
    expect(synergyLitCount(SYNERGY_MIN)).toBe(0);
    expect(synergyLitCount(SYNERGY_MAX)).toBe(5);

    const scoring = new ScoringEngine();
    expect(synergyLitCount(scoring.getSynergyMultiplier())).toBe(0);

    // Continuous brush-only cleaning never raises synergy beyond 1.0x -> 0 lights!
    for (let i = 0; i < 30; i++) {
      scoring.recordSweepingCellsCleaned(10, true);
      scoring.step(0.1);
    }
    expect(scoring.getSynergyMultiplier()).toBe(SYNERGY_MIN);
    expect(synergyLitCount(scoring.getSynergyMultiplier())).toBe(0);

    // Productive alternation (brush <-> floss <-> rinse) fills all 5 lights up to 3.0x!
    const seenCounts = new Set<number>();
    for (let i = 0; i < 9; i++) {
      if (i % 3 === 0) scoring.recordFlossSlice(1, 5);
      else if (i % 3 === 1) scoring.recordSweepingCellsCleaned(8, true);
      else scoring.recordIonRinseSeal(15);
      seenCounts.add(synergyLitCount(scoring.getSynergyMultiplier()));
    }
    expect(scoring.getSynergyMultiplier()).toBe(SYNERGY_MAX);
    expect(synergyLitCount(scoring.getSynergyMultiplier())).toBe(5);
    expect(seenCounts.has(1)).toBe(true);
    expect(seenCounts.has(3)).toBe(true);
    expect(seenCounts.has(5)).toBe(true);

    // Decay in sim time: stays full before SYNERGY_IDLE_DECAY_DELAY_SEC (4 s), then drains at 0.15x/s.
    scoring.step(SYNERGY_IDLE_DECAY_DELAY_SEC - 0.5);
    expect(synergyLitCount(scoring.getSynergyMultiplier())).toBe(5);
    // Past idle delay: decays cleanly down to 0 lights after enough sim time.
    const fullDrainSec = (SYNERGY_MAX - SYNERGY_MIN) / SYNERGY_DECAY_PER_SEC + 1;
    for (let t = 0; t < fullDrainSec * 10; t++) scoring.step(0.1);
    expect(scoring.getSynergyMultiplier()).toBeCloseTo(SYNERGY_MIN, 6);
    expect(synergyLitCount(scoring.getSynergyMultiplier())).toBe(0);

    // CabLamps: zero extra draws, updated halo capacity, and Reduce Motion updates count statically.
    const lamps = new CabLamps();
    expect(lamps.group.children).toEqual([lamps.emissive, lamps.halos]);
    expect(lamps.halos.count).toBe(LAMP_ORDER.length + BEACON_SLOTS + KERB_HALO_SLOTS);
    expect(SYNERGY_LAMP_NAMES).toHaveLength(5);

    lamps.setSynergy(SYNERGY_MIN);
    lamps.update(0, true);
    expect(lamps.synergyLitCount).toBe(0);
    for (const n of SYNERGY_LAMP_NAMES) expect(lamps.state().colors[n]).toBe(LAMP_COLORS.socket);

    lamps.setSynergy(2.0);
    lamps.update(0.5, true);
    expect(lamps.synergyLitCount).toBe(3);
    const rmColorA = lamps.state().colors['jewel-syn-0'];
    const rmHaloA = lamps.state().halos['jewel-syn-0'].strength;
    lamps.update(1.7, true);
    expect(lamps.state().colors['jewel-syn-0']).toBe(rmColorA);
    expect(lamps.state().halos['jewel-syn-0'].strength).toBe(rmHaloA);

    lamps.setSynergy(SYNERGY_MAX);
    lamps.update(2.0, true);
    expect(lamps.synergyLitCount).toBe(5);
    for (const n of SYNERGY_LAMP_NAMES) expect(lamps.state().colors[n]).toBe(LAMP_COLORS.synMax);

    lamps.dispose();
  });
});
