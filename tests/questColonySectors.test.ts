import { describe, expect, it } from 'vitest';
import { CELL_SIZE, CLEAN_THRESHOLD, SITE_RESTORE_RADIUS } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { CellFlag } from '../src/engine/types';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import {
  ColonySectorSampler,
  SECTOR_SAMPLE_INTERVAL_SEC,
  sectorOfDelta,
  type SectorSampleGrid,
} from '../src/quest/colonySectors';
import { CabCloseUp, COLUMN_CAP } from '../src/quest/stage/closeUp';
import { FUTURE_CITY } from '../src/quest/testCity';

function makeGrid(
  worldW: number,
  worldH: number,
  cellFn: (wx: number, wz: number) => { paintable: boolean; density: number },
): SectorSampleGrid {
  const gridW = Math.round(worldW / CELL_SIZE);
  const gridH = Math.round(worldH / CELL_SIZE);
  const density = new Float32Array(gridW * gridH);
  const flags = new Uint8Array(gridW * gridH);
  for (let gz = 0; gz < gridH; gz++) {
    const wz = (gz + 0.5) * CELL_SIZE;
    for (let gx = 0; gx < gridW; gx++) {
      const wx = (gx + 0.5) * CELL_SIZE;
      const idx = gz * gridW + gx;
      const c = cellFn(wx, wz);
      flags[idx] = c.paintable ? CellFlag.PAINTABLE : CellFlag.NONE;
      density[idx] = c.density;
    }
  }
  return { gridW, gridH, density, flags };
}

describe('G4.3 ColonySectorSampler: four world-aligned sectors, empty=clean, 4 Hz cadence, worst-city bound', () => {
  it('rotates an asymmetric dirty patch through all four world bearings (E, S, W, N) and excludes unpaintable cells', () => {
    const cx = 20;
    const cz = 16;
    const site = { id: 's0', pos: { x: cx, z: cz }, restored: false };

    const bearings: Array<{ name: string; sectorIdx: 0 | 1 | 2 | 3; inHalf: (dx: number, dz: number) => boolean }> = [
      { name: 'East (+X)', sectorIdx: 0, inHalf: (dx, dz) => Math.abs(dx) >= Math.abs(dz) && dx > 0 },
      { name: 'South (+Z)', sectorIdx: 1, inHalf: (dx, dz) => Math.abs(dz) > Math.abs(dx) && dz > 0 },
      { name: 'West (-X)', sectorIdx: 2, inHalf: (dx, dz) => Math.abs(dx) >= Math.abs(dz) && dx < 0 },
      { name: 'North (-Z)', sectorIdx: 3, inHalf: (dx, dz) => Math.abs(dz) > Math.abs(dx) && dz < 0 },
    ];

    for (const b of bearings) {
      const grid = makeGrid(64, 32, (wx, wz) => {
        const dx = wx - cx;
        const dz = wz - cz;
        const dirty = b.inHalf(dx, dz);
        return { paintable: true, density: dirty ? 0.85 : 0.0 };
      });
      const sampler = new ColonySectorSampler();
      sampler.mount(grid, [site]);
      const sec = sampler.sectorsForSite(0);
      for (let q = 0; q < 4; q++) {
        if (q === b.sectorIdx) expect(sec[q], b.name).toBeCloseTo(1, 5);
        else expect(sec[q], b.name).toBe(0);
      }
    }

    // Unpaintable cells are excluded, and a sector with zero paintable cells counts as clean (0).
    const halfUnpaintable = makeGrid(64, 32, (wx, wz) => {
      const dx = wx - cx;
      const dz = wz - cz;
      // East sector is entirely unpaintable (even though density = 0.95) -> empty sector -> 0!
      if (sectorOfDelta(dx, dz) === 0) return { paintable: false, density: 0.95 };
      // South sector sits right at CLEAN_THRESHOLD -> clean (0)!
      if (sectorOfDelta(dx, dz) === 1) return { paintable: true, density: CLEAN_THRESHOLD };
      // West sector is outside SITE_RESTORE_RADIUS only -> clean inside radius!
      if (sectorOfDelta(dx, dz) === 2) {
        const inside = dx * dx + dz * dz <= SITE_RESTORE_RADIUS * SITE_RESTORE_RADIUS;
        return { paintable: true, density: inside ? 0.0 : 0.95 };
      }
      // North sector is paintable and dirty inside radius -> 1!
      return { paintable: true, density: 0.9 };
    });
    const sampler2 = new ColonySectorSampler();
    sampler2.mount(halfUnpaintable, [site]);
    expect(sampler2.sectorsForSite(0)).toEqual([0, 0, 0, 1]);
  });

  it('samples at 4 Hz (0.25 s interval) and records worst-city cells per tick across every shipped city + FUTURE_CITY', () => {
    const grid = makeGrid(64, 32, () => ({ paintable: true, density: 0.9 }));
    const site = { id: 's0', pos: { x: 20, z: 16 }, restored: false };
    const sampler = new ColonySectorSampler();
    sampler.mount(grid, [site]);
    expect(sampler.sectorsForSite(0)).toEqual([1, 1, 1, 1]);

    // Wipe grid at t = 0.1 s (before 0.25 s interval): sampler does NOT resample yet.
    (grid.density as Float32Array).fill(0);
    expect(sampler.sample(grid, [site], 0.1)).toBe(false);
    expect(sampler.sectorsForSite(0)).toEqual([1, 1, 1, 1]);

    // At t = 0.25 s: resamples and reads clean [0, 0, 0, 0].
    expect(sampler.sample(grid, [site], SECTOR_SAMPLE_INTERVAL_SEC)).toBe(true);
    expect(sampler.sectorsForSite(0)).toEqual([0, 0, 0, 0]);

    // Audit worst-city cells per tick across all shipped cartridges + FUTURE_CITY.
    const report: string[] = [];
    let worst = 0;
    for (const cart of [...Object.values(PLAYABLE_CARTRIDGES), FUTURE_CITY]) {
      const s = new WorldSession(new EventBus());
      s.loadCartridge(cart, createDefaultSave(), cart.id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE');
      const sp = new ColonySectorSampler();
      sp.mount(s.grid, s.sites);
      report.push(`${cart.id}: ${s.sites.length} sites, ${sp.maxCellsPerTick} cells/tick`);
      if (sp.maxCellsPerTick > worst) worst = sp.maxCellsPerTick;
      // Bounded: at most ~201 cells per circle (pi * (2/0.25)^2) * sites.
      expect(sp.maxCellsPerTick).toBeLessThanOrEqual(s.sites.length * 220);
    }
    console.log(`G4.3 colony sector cells/tick (worst=${worst}):\n${report.join('\n')}`);
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThan(2500);
  });
});

describe('G4.3 CabCloseUp instance compaction & light columns', () => {
  it('preserves surviving site sector values across instance compaction when site 0 restores between sampler ticks', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    expect(session.sites.length).toBeGreaterThanOrEqual(2);

    // Paint site 0 dirty ONLY on East (+X), site 1 dirty ONLY on West (-X).
    const s0 = session.sites[0];
    const s1 = session.sites[1];
    const g = session.grid;
    g.density.fill(0);
    for (let gz = 0; gz < g.gridH; gz++) {
      const wz = (gz + 0.5) * CELL_SIZE;
      for (let gx = 0; gx < g.gridW; gx++) {
        const wx = (gx + 0.5) * CELL_SIZE;
        const idx = gz * g.gridW + gx;
        if ((g.flags[idx] & CellFlag.PAINTABLE) === 0) continue;
        const d0x = wx - s0.pos.x;
        const d0z = wz - s0.pos.z;
        if (d0x * d0x + d0z * d0z <= SITE_RESTORE_RADIUS * SITE_RESTORE_RADIUS && sectorOfDelta(d0x, d0z) === 0) {
          g.density[idx] = 0.9;
        }
        const d1x = wx - s1.pos.x;
        const d1z = wz - s1.pos.z;
        if (d1x * d1x + d1z * d1z <= SITE_RESTORE_RADIUS * SITE_RESTORE_RADIUS && sectorOfDelta(d1x, d1z) === 2) {
          g.density[idx] = 0.9;
        }
      }
    }

    const fx = new EntityBatchRenderer();
    const closeUp = new CabCloseUp(fx);
    closeUp.mount(plaqueCityCartridge, { uSurfaceTex: { value: null }, uWorldSize: { value: null }, uEpsDomeTint: { value: null } }, session);

    // Frame at t = 0: slot 0 is s0 (dirty East), slot 1 is s1 (dirty West).
    closeUp.update({
      cab: true,
      metresPerUnit: 1,
      eye: { x: s0.pos.x, y: 1, z: s0.pos.z },
      session,
      cartridge: plaqueCityCartridge,
      terrainY: () => 0,
      nowSec: 0,
      reducedMotion: false,
    });
    const before = closeUp.drawnState.rings;
    expect(before[0].siteId).toBe(s0.id);
    expect(before[0].sectors[0]).toBeGreaterThan(0.8); // East dirty
    expect(before[0].sectors[2]).toBe(0);
    expect(before[1].siteId).toBe(s1.id);
    expect(before[1].sectors[2]).toBeGreaterThan(0.8); // West dirty
    expect(before[1].sectors[0]).toBe(0);

    // Restore site 0 BETWEEN 4 Hz ticks (at t = 0.05 < 0.25)!
    s0.restored = true;
    closeUp.update({
      cab: true,
      metresPerUnit: 1,
      eye: { x: s1.pos.x, y: 1, z: s1.pos.z },
      session,
      cartridge: plaqueCityCartridge,
      terrainY: () => 0,
      nowSec: 0.05,
      reducedMotion: false,
    });
    const after = closeUp.drawnState.rings;
    // Site 1 compacted into slot 0 and MUST keep its OWN West-dirty sector values!
    expect(after[0].siteId).toBe(s1.id);
    expect(after[0].sectors[2]).toBeGreaterThan(0.8);
    expect(after[0].sectors[0]).toBe(0);
    expect(after[0].sectors[1]).toBe(0);
    expect(after[0].sectors[3]).toBe(0);

    // Columns show only open colonies in current district, capped at COLUMN_CAP, and hide at table.
    const d0Open = session.sites.filter((s) => !s.restored && s.districtIdx === 0).length;
    expect(closeUp.drawnState.columns.length).toBeLessThanOrEqual(COLUMN_CAP);
    expect(closeUp.drawnState.columns.length).toBe(d0Open);
    expect(closeUp.drawnState.columns.some((c) => c.siteId === s0.id)).toBe(false);

    closeUp.setCab(false);
    expect(closeUp.columns.visible).toBe(false);
    expect(closeUp.drawnState.columns).toEqual([]);

    closeUp.dispose();
    fx.dispose();
  });
});
