import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CELL_SIZE } from '../src/config/gameConfig';
import { CellFlag, type WorldCartridge } from '../src/engine/types';
import { FUTURE_CITY } from '../src/quest/testCity';
import { TABLE } from '../src/quest/madeWorld';
import {
  cartridgeToRoom,
  cellAt,
  fitTable,
  previewFraming,
  rigPose,
  roomToCartridge,
  TABLE_CLEARANCE_M,
  TABLE_TARGET_ACROSS_M,
  tableCell,
  type RigFit,
  type Vec3,
} from '../src/quest/rig';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q1 (docs/quest-plan.md §3.1): the city stays at identity and the rig is fitted so the
// city appears as a table-top model. Checked for every registry city and a made-up future one of an
// unusual size (48 x 40) with no skyline drawing.

const CITIES: WorldCartridge[] = [...Object.values(PLAYABLE_CARTRIDGES), FUTURE_CITY];
const STAND: Vec3 = { x: 0, y: 0, z: TABLE.depth / 2 + 0.45 };

function measured(cartridge: WorldCartridge) {
  const stage = new QuestStage();
  const city = stage.mount(cartridge);
  const out = { board: city.boardBox, skyline: city.skylineBox, grid: city.session.grid };
  stage.unmount();
  return out;
}

const near = (a: Vec3, b: Vec3, eps = 1e-9) =>
  expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z))).toBeLessThan(eps);

describe('every city fits the table', () => {
  it('lists all six registry cities', () => {
    expect(Object.keys(PLAYABLE_CARTRIDGES)).toHaveLength(6);
  });

  for (const cartridge of CITIES) {
    describe(`${cartridge.id} (${cartridge.worldWidth} x ${cartridge.worldDepth})`, () => {
      const m = measured(cartridge);
      const fit = fitTable({ worldWidth: cartridge.worldWidth, worldDepth: cartridge.worldDepth, floorY: m.board.min.y }, TABLE);

      it('is about a metre across: its longer side is 1.0 m, or less only where the 0.8 m table depth limits it', () => {
        const across = Math.max(fit.boardWidthM, fit.boardDepthM);
        // Tolerance: 0.8 m <= across <= 1.0 m, and exactly 1.0 m (to 1e-9) unless the depth is full.
        expect(across).toBeGreaterThanOrEqual(0.8 - 1e-9);
        expect(across).toBeLessThanOrEqual(TABLE_TARGET_ACROSS_M + 1e-9);
        if (Math.abs(fit.boardDepthM - TABLE.depth) > 1e-9) expect(across).toBeCloseTo(TABLE_TARGET_ACROSS_M, 9);
      });

      it('the whole board (not only its playable area) lies on the table top', () => {
        for (const [x, z] of [
          [0, 0],
          [cartridge.worldWidth, 0],
          [0, cartridge.worldDepth],
          [cartridge.worldWidth, cartridge.worldDepth],
        ]) {
          const r = cartridgeToRoom(fit, { x, y: 0, z });
          expect(Math.abs(r.x)).toBeLessThanOrEqual(TABLE.width / 2 + 1e-9);
          expect(Math.abs(r.z)).toBeLessThanOrEqual(TABLE.depth / 2 + 1e-9);
        }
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
        const pose = rigPose(fit, STAND);
        rig.position.set(pose.position.x, pose.position.y, pose.position.z);
        rig.scale.setScalar(pose.scale);
        room.position.set(-STAND.x, -STAND.y, -STAND.z);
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
        near(centre, { x: cartridge.worldWidth / 2, y: fit.anchor.y, z: cartridge.worldDepth / 2 }, 1e-6);
        // And the same mapping as roomToCartridge for a few room points.
        for (const p of [STAND, { x: 0.3, y: 1.2, z: -0.1 }, { x: -0.5, y: 0.74, z: 0.4 }]) {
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
        expect(tableCell(fit, { x: 0, y: TABLE.height, z: TABLE.depth }, grid.gridW, grid.gridH)).toBeNull();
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
  const fit: RigFit = fitTable({ worldWidth: 32, worldDepth: 32, floorY: m.board.min.y }, TABLE);

  it('its 32 x 32 board fits the table at 0.8 m a side (the table depth limits it)', () => {
    expect(fit.boardWidthM).toBeCloseTo(0.8, 9);
    expect(fit.boardDepthM).toBeCloseTo(TABLE.depth, 9);
  });

  it('the skyline is drawn for Toronto’s 64-wide stage and reaches past the table on both sides (allowed: it is scenery)', () => {
    expect(m.skyline).not.toBeNull();
    const west = cartridgeToRoom(fit, m.skyline!.min).x;
    const east = cartridgeToRoom(fit, m.skyline!.max).x;
    // Toronto's sky strips run from x = -34 to 98 in the 64-wide drawing: -50 to 82 over a 32-wide board.
    expect(m.skyline!.min.x).toBeCloseTo(-50, 1);
    expect(m.skyline!.max.x).toBeCloseTo(82, 1);
    expect(west).toBeLessThan(-TABLE.width / 2);
    expect(east).toBeGreaterThan(TABLE.width / 2);
  });
});

describe('a future city with no skyline drawing', () => {
  it('has no skyline box, and the rig fits it from its own extents', () => {
    const m = measured(FUTURE_CITY);
    expect(m.skyline).toBeNull();
    const fit = fitTable({ worldWidth: 48, worldDepth: 40, floorY: m.board.min.y }, TABLE);
    // 48 x 40: depth-limited to 0.8 m, so 0.96 m wide.
    expect(fit.boardDepthM).toBeCloseTo(0.8, 9);
    expect(fit.boardWidthM).toBeCloseTo(0.96, 9);
    expect(previewFraming(fit, m.board, null, 50, 1.6).distance).toBeGreaterThan(0.6);
  });
});
