import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CELL_SIZE } from '../src/config/gameConfig';
import { CellFlag, type WorldCartridge } from '../src/engine/types';
import { FUTURE_CITY } from '../src/quest/testCity';
import { buildMadeWorld, TABLE } from '../src/quest/madeWorld';
import {
  applyRigPose,
  cabLeanFromRaw,
  cabRigPose,
  cabToCartridge,
  cartridgeToRoom,
  cellAt,
  DRAWN_ACROSS_M,
  fitTable,
  previewFraming,
  roomToCartridge,
  seatCalibration,
  standFor,
  TABLE_CLEARANCE_M,
  TABLE_RIM_M,
  tableCell,
  type CabCalibration,
  type RigFit,
  type Vec3,
} from '../src/quest/rig';
import { LEAN_FADE_FULL_M, LEAN_FADE_START_M, leanFade } from '../src/quest/cockpit/comfort';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q1 (docs/quest-plan.md §3.1): the city stays at identity and the rig is fitted so the
// city appears as a table-top model. Checked for every registry city and a made-up future one of an
// unusual size (48 x 40) with no skyline drawing.

const CITIES: WorldCartridge[] = [...Object.values(PLAYABLE_CARTRIDGES), FUTURE_CITY];

function measured(cartridge: WorldCartridge) {
  const stage = new QuestStage();
  const city = stage.mount(cartridge, createDefaultSave());
  const out = { board: city.boardBox, skyline: city.skylineBox, grid: city.session.grid };
  stage.unmount();
  return out;
}

const near = (a: Vec3, b: Vec3, eps = 1e-9) =>
  expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z))).toBeLessThan(eps);

describe('every city fits the table', () => {
  it('lists five campaign cities, Pulp Rescue and three bonuses', () => {
    expect(Object.keys(PLAYABLE_CARTRIDGES)).toHaveLength(9);
  });

  for (const cartridge of CITIES) {
    describe(`${cartridge.id} (${cartridge.worldWidth} x ${cartridge.worldDepth})`, () => {
      const m = measured(cartridge);
      const fit = fitTable(m.board, TABLE.height);
      const stand = standFor(fit);

      it('the drawn board’s longer side (gum skirt included) is 1.1 m on the table', () => {
        expect(Math.max(fit.drawnWidthM, fit.drawnDepthM)).toBeCloseTo(DRAWN_ACROSS_M, 9);
        expect(fit.drawnWidthM).toBeCloseTo((m.board.max.x - m.board.min.x) * fit.metresPerUnit, 9);
        expect(fit.drawnDepthM).toBeCloseTo((m.board.max.z - m.board.min.z) * fit.metresPerUnit, 9);
        // The gum skirt is part of it: the drawn box is wider than the playable world.
        expect(m.board.min.x).toBeLessThan(0);
        expect(m.board.max.x).toBeGreaterThan(cartridge.worldWidth);
      });

      it('the table top is the drawn board plus a 5 cm rim on every side, at the made world’s height', () => {
        expect(fit.table.width).toBeCloseTo(fit.drawnWidthM + 2 * TABLE_RIM_M, 9);
        expect(fit.table.depth).toBeCloseTo(fit.drawnDepthM + 2 * TABLE_RIM_M, 9);
        expect(fit.table.height).toBe(TABLE.height);
      });

      it('all eight corners of the drawn board lie inside the table top, the rim clear on every side', () => {
        for (const x of [m.board.min.x, m.board.max.x]) {
          for (const y of [m.board.min.y, m.board.max.y]) {
            for (const z of [m.board.min.z, m.board.max.z]) {
              const r = cartridgeToRoom(fit, { x, y, z });
              expect(fit.table.width / 2 - Math.abs(r.x)).toBeCloseTo(TABLE_RIM_M, 9);
              expect(fit.table.depth / 2 - Math.abs(r.z)).toBeCloseTo(TABLE_RIM_M, 9);
              expect(r.y).toBeGreaterThan(fit.table.height);
            }
          }
        }
      });

      it('the made world’s table top, sized for the city, holds the whole drawn board with legs under it', () => {
        const room = new THREE.Group();
        const world = buildMadeWorld(room);
        world.sizeTable(fit.table.width, fit.table.depth);
        room.updateMatrixWorld(true);
        // Mesh positions are float32: compared to 1e-6 m.
        const top = new THREE.Box3().setFromObject(world.table.getObjectByName('quest-table-top')!);
        expect(top.max.x - top.min.x).toBeCloseTo(fit.table.width, 6);
        expect(top.max.z - top.min.z).toBeCloseTo(fit.table.depth, 6);
        expect(top.max.y).toBeCloseTo(TABLE.height, 6);
        for (const x of [m.board.min.x, m.board.max.x])
          for (const z of [m.board.min.z, m.board.max.z]) {
            const r = cartridgeToRoom(fit, { x, y: m.board.min.y, z });
            expect(top.containsPoint(new THREE.Vector3(r.x, top.max.y, r.z))).toBe(true);
          }
        // The legs stand under the top, inside its edge; the height is unchanged.
        const legs = world.table.children.filter((c) => c.name !== 'quest-table-top');
        expect(legs).toHaveLength(4);
        for (const leg of legs) {
          const b = new THREE.Box3().setFromObject(leg);
          expect(b.min.y).toBeCloseTo(0, 6);
          expect(b.max.y).toBeCloseTo(TABLE.height - TABLE.thickness, 6);
          expect(b.min.x).toBeGreaterThan(top.min.x);
          expect(b.max.x).toBeLessThan(top.max.x);
          expect(b.min.z).toBeGreaterThan(top.min.z);
          expect(b.max.z).toBeLessThan(top.max.z);
        }
        // Nothing round the rig is frustum-culled (three's XR frustum is wrong under a scaled rig).
        for (const g of [world.sky, world.table]) g.traverse((o) => expect(o.frustumCulled, o.name).toBe(false));
      });

      it('rests just above the wood: its lowest drawn point is the clearance above the table top', () => {
        expect(cartridgeToRoom(fit, { x: 0, y: m.board.min.y, z: 0 }).y).toBeCloseTo(TABLE.height + TABLE_CLEARANCE_M, 9);
        // Everything drawn on the board is above the wood.
        expect(cartridgeToRoom(fit, m.board.min).y).toBeGreaterThan(TABLE.height);
      });

      it('the rig is a uniform scale with no turn or shear, and puts the table top centre on the board centre', () => {
        // The scene graph main.ts builds: rig (posed) > room (at minus the stand) > table top.
        const rig = new THREE.Group();
        const room = new THREE.Group();
        rig.add(room);
        applyRigPose(rig, room, fit, stand);
        rig.updateMatrixWorld(true);
        const m4 = room.matrixWorld;
        const [ex, ey, ez] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        m4.extractBasis(ex, ey, ez);
        for (const v of [ex, ey, ez]) expect(v.length()).toBeCloseTo(fit.scale, 9);
        expect(ex.dot(ey)).toBeCloseTo(0, 9);
        expect(ey.dot(ez)).toBeCloseTo(0, 9);
        expect(ez.dot(ex)).toBeCloseTo(0, 9);
        // Axes parallel to the city's: no turn (the player looks north, as in the flat game).
        expect(ex.normalize().x).toBeCloseTo(1, 9);
        expect(ez.normalize().z).toBeCloseTo(1, 9);
        const centre = new THREE.Vector3(0, TABLE.height, 0).applyMatrix4(m4);
        const mid = { x: (m.board.min.x + m.board.max.x) / 2, z: (m.board.min.z + m.board.max.z) / 2 };
        near(centre, { x: mid.x, y: fit.anchor.y, z: mid.z }, 1e-6);
        // And the same mapping as roomToCartridge for a few room points.
        for (const p of [stand, { x: 0.3, y: 1.2, z: -0.1 }, { x: -0.5, y: 0.74, z: 0.4 }]) {
          near(new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m4), roomToCartridge(fit, p), 1e-6);
        }
      });

      it('table point -> cartridge (x, z) -> grid cell round-trips, matching the sim’s own cell lookup', () => {
        const { grid } = m;
        expect(grid.gridW * CELL_SIZE).toBeCloseTo(cartridge.worldWidth, 9);
        expect(grid.gridH * CELL_SIZE).toBeCloseTo(cartridge.worldDepth, 9);
        const h = CELL_SIZE / 2;
        const W = cartridge.worldWidth;
        const D = cartridge.worldDepth;
        const points: Array<[number, number]> = [
          [h, h], // the four corner cells, at their centres
          [W - h, h],
          [h, D - h],
          [W - h, D - h],
          [W / 2, D / 2],
          [W * 0.31 + 0.07, D * 0.62 + 0.03],
          [W * 0.77 + 0.11, D * 0.19 + 0.05],
          [5.1, D - 5.2],
        ];
        for (const [x, z] of points) {
          const room = cartridgeToRoom(fit, { x, y: 0, z });
          near(roomToCartridge(fit, room), { x, y: 0, z }, 1e-9);
          const cell = tableCell(fit, { ...room, y: TABLE.height }, grid.gridW, grid.gridH);
          expect(cell, `${x},${z}`).not.toBeNull();
          expect(cell!.gx).toBe(Math.floor(x / CELL_SIZE));
          expect(cell!.gz).toBe(Math.floor(z / CELL_SIZE));
          // The sim finds the very same cell: mark it and ask the grid about (x, z).
          const before = grid.flags[cell!.index];
          grid.flags[cell!.index] |= CellFlag.FLUORIDE_SEALED;
          expect(grid.isFluorideSealedAt(x, z)).toBe(true);
          grid.flags[cell!.index] = before;
          expect(grid.isFluorideSealedAt(x, z)).toBe((before & CellFlag.FLUORIDE_SEALED) !== 0);
        }
        // The last cell is found at its centre; the exact far edges are off the grid, as for the sim.
        expect(cellAt(W - h, D - h, grid.gridW, grid.gridH)).toEqual({ gx: grid.gridW - 1, gz: grid.gridH - 1, index: grid.cellCount - 1 });
        expect(cellAt(W, D / 2, grid.gridW, grid.gridH)).toBeNull();
        expect(cellAt(W / 2, D, grid.gridW, grid.gridH)).toBeNull();
        expect(cellAt(-0.01, D / 2, grid.gridW, grid.gridH)).toBeNull();
        // A point on the table beyond the board misses too.
        expect(tableCell(fit, { x: 0, y: TABLE.height, z: fit.table.depth / 2 - 0.01 }, grid.gridW, grid.gridH)).toBeNull();
      });

      it('the preview frames the board from a sensible distance', () => {
        const f = previewFraming(fit, m.board, m.skyline, 50, 960 / 600);
        expect(f.distance).toBeGreaterThan(0.6);
        expect(f.distance).toBeLessThan(3);
        expect(Math.abs(f.target.x)).toBeLessThan(0.05);
      });
    });
  }
});

describe('Pulp Rescue under Toronto’s skyline', () => {
  const pulp = PLAYABLE_CARTRIDGES.pulp_rescue;
  const m = measured(pulp);
  const fit: RigFit = fitTable(m.board, TABLE.height);

  it('its 32 x 32 board, 46 x 46 with the gum skirt, is 1.1 m a side on a 1.2 m square table', () => {
    expect(m.board.max.x - m.board.min.x).toBeCloseTo(46, 6);
    expect(m.board.max.z - m.board.min.z).toBeCloseTo(46, 6);
    expect(fit.drawnWidthM).toBeCloseTo(1.1, 9);
    expect(fit.drawnDepthM).toBeCloseTo(1.1, 9);
    expect(fit.table.width).toBeCloseTo(1.2, 9);
    expect(fit.table.depth).toBeCloseTo(1.2, 9);
  });

  it('the skyline is drawn for Toronto’s 64-wide stage and reaches past the table on both sides (allowed: it is scenery)', () => {
    expect(m.skyline).not.toBeNull();
    const west = cartridgeToRoom(fit, m.skyline!.min).x;
    const east = cartridgeToRoom(fit, m.skyline!.max).x;
    // Toronto's sky strips run from x = -34 to 98 in the 64-wide drawing: -50 to 82 over a 32-wide board.
    expect(m.skyline!.min.x).toBeCloseTo(-50, 1);
    expect(m.skyline!.max.x).toBeCloseTo(82, 1);
    expect(west).toBeLessThan(-fit.table.width / 2);
    expect(east).toBeGreaterThan(fit.table.width / 2);
  });
});

describe('a future city with no skyline drawing', () => {
  it('has no skyline box, and the rig fits it from its own drawn board', () => {
    const m = measured(FUTURE_CITY);
    expect(m.skyline).toBeNull();
    const fit = fitTable(m.board, TABLE.height);
    // 48 x 40, 62 x 54 with the skirt: 1.1 m wide, 1.1 * 54 / 62 deep.
    expect(fit.drawnWidthM).toBeCloseTo(1.1, 9);
    expect(fit.drawnDepthM).toBeCloseTo((1.1 * 54) / 62, 9);
    expect(previewFraming(fit, m.board, null, 50, 1.6).distance).toBeGreaterThan(0.6);
  });
});

describe('Toronto’s table', () => {
  it('is 1.2 m wide and about 0.75 m deep (78 x 46 drawn, plus the rim)', () => {
    const m = measured(PLAYABLE_CARTRIDGES.world_1);
    const fit = fitTable(m.board, TABLE.height);
    expect(fit.table.width).toBeCloseTo(1.2, 9);
    expect(fit.table.depth).toBeCloseTo((1.1 * 46) / 78 + 0.1, 9);
    expect(standFor(fit, 1.6)).toEqual({ x: 0, y: 1.6, z: fit.table.depth / 2 + 0.45 });
  });
});

describe('D6: seatCalibration, standing/seated eye heights (1.1 m, 1.6 m, 1.9 m), lean margin, and recentre persistence', () => {
  const seatEye = { x: 7.22, y: 1.3, z: 16.0 };

  it('frames 1.1 m, 1.6 m, and 1.9 m eye heights identically at offset 0 and shifts eye height by seatHeightM without eating lean margin', () => {
    for (const rawEyeY of [1.1, 1.6, 1.9]) {
      const raw: CabCalibration = { x: 0.12, y: rawEyeY, z: -0.08, yaw: 0.35 };

      // Offset 0: exact match with raw calibration; real head lands on seatEye regardless of player height!
      const c0 = seatCalibration(raw, 0);
      expect(c0).toEqual(raw);
      const pose0 = cabRigPose(seatEye, 0.2, c0, 1.0);
      const worldEye0 = cabToCartridge(pose0, { x: raw.x, y: raw.y, z: raw.z });
      expect(worldEye0.x).toBeCloseTo(seatEye.x, 6);
      expect(worldEye0.y).toBeCloseTo(seatEye.y, 6);
      expect(worldEye0.z).toBeCloseTo(seatEye.z, 6);

      // With +0.15 m and -0.20 m seat height offsets: eye lands at seatEye.y + offset while lean from raw stays 0!
      for (const offset of [0.15, -0.2, 0.25, -0.25]) {
        const c = seatCalibration(raw, offset);
        expect(c.x).toBe(raw.x);
        expect(c.y).toBeCloseTo(raw.y - offset, 9);
        expect(c.z).toBe(raw.z);
        expect(c.yaw).toBe(raw.yaw);

        const pose = cabRigPose(seatEye, 0.2, c, 1.0);
        const worldEye = cabToCartridge(pose, { x: raw.x, y: raw.y, z: raw.z });
        expect(worldEye.x).toBeCloseTo(seatEye.x, 6);
        expect(worldEye.y).toBeCloseTo(seatEye.y + offset, 6);
        expect(worldEye.z).toBeCloseTo(seatEye.z, 6);

        // Lean is measured from raw via cabLeanFromRaw (never from offset calib): staying at raw gives 0 lean & 0 fade even at +-25 cm!
        const leanStill = cabLeanFromRaw({ x: raw.x, y: raw.y, z: raw.z }, raw);
        expect(leanStill).toBe(0);
        expect(leanFade(leanStill)).toBe(0);
        // Contrast: had lean been measured from offset calib, +-0.25 m would already eat 0.25 m of margin.
        expect(Math.abs(raw.y - c.y)).toBeCloseTo(Math.abs(offset), 6);
        const leanForward = cabLeanFromRaw({ x: raw.x, y: raw.y, z: raw.z - LEAN_FADE_FULL_M }, raw);
        expect(leanFade(leanForward)).toBe(1);
      }

      // Leaning past LEAN_FADE_START_M from raw still triggers leanFade cleanly.
      expect(leanFade(cabLeanFromRaw({ x: raw.x, y: raw.y, z: raw.z - (LEAN_FADE_START_M - 0.01) }, raw))).toBe(0);
      expect(leanFade(cabLeanFromRaw({ x: raw.x, y: raw.y, z: raw.z - LEAN_FADE_FULL_M }, raw))).toBe(1);
    }
  });

  it('clamps extreme/non-finite offsets and preserves chosen height across a headset reference-space reset', () => {
    const chosenOffset = 0.15;
    // Before reset: seated at 1.1 m.
    const before = seatCalibration({ x: 0, y: 1.1, z: 0, yaw: 0 }, chosenOffset);
    expect(before.y).toBeCloseTo(0.95, 6);

    // Player stands up to 1.9 m and triggers headset recentre (reset keeps chosenOffset!).
    const afterRaw: CabCalibration = { x: 0.2, y: 1.9, z: -0.1, yaw: 0.5 };
    const after = seatCalibration(afterRaw, chosenOffset);
    expect(after.y).toBeCloseTo(1.75, 6);
    const pose = cabRigPose(seatEye, 0, after, 1.0);
    const worldEye = cabToCartridge(pose, { x: afterRaw.x, y: afterRaw.y, z: afterRaw.z });
    expect(worldEye.y).toBeCloseTo(seatEye.y + chosenOffset, 6);

    // Clamping & NaN safety.
    expect(seatCalibration(afterRaw, 0.9).y).toBeCloseTo(afterRaw.y - 0.25, 6);
    expect(seatCalibration(afterRaw, -0.9).y).toBeCloseTo(afterRaw.y + 0.25, 6);
    expect(seatCalibration(afterRaw, NaN).y).toBeCloseTo(afterRaw.y, 6);
  });
});
