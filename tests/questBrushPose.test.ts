import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BRUSH_BASE_RADIUS, PROBE_MOVE_SPEED, PROBE_RADIUS } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { buildCartridgeStageGroup } from '../src/engine/render/CartridgeMeshBuilder';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { WorldSession } from '../src/engine/sim/WorldSession';
import type { WorldCartridge } from '../src/engine/types';
import { CabShell } from '../src/quest/cockpit/CabShell';
import { BRUSH, BrushPose, drawnStreet, gridGround, handOnStreet, type BrushDrive, type Ground } from '../src/quest/stage/brushPose';
import { CabCloseUp, readTuftPoseWorld } from '../src/quest/stage/closeUp';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Graphics night, lane B3: where the toothbrush stands on the street (src/quest/stage/brushPose.ts). Its
// bristles touch the enamel as it is drawn, on every city's floor, and head, bristles and boom are one brush.

const DT = 1 / 72;
const flat: Ground = () => 0;

const drive = (over: Partial<BrushDrive> = {}): BrushDrive => ({ x: 0, y: 0, z: 0, facing: 0, heading: 0, ahead: 0, side: 0, scrubbing: false, nowSec: 0, reducedMotion: false, ...over });

/** The street as the player sees it: the meshes the stage draws. */
function streetOf(c: WorldCartridge): { ground: Ground; dispose(): void } {
  const stage = buildCartridgeStageGroup(c, new THREE.ShaderMaterial());
  return { ground: drawnStreet(stage.group)!, dispose: () => stage.dispose() };
}

/** Whether HYDRA-1 (or, with no radius, its brush) can stand here. */
function onFloor(c: WorldCartridge, x: number, z: number, radius: number): boolean {
  const boxes = c.playableMaskBoxes.length ? c.playableMaskBoxes : [{ minX: 0, maxX: c.worldWidth, minZ: 0, maxZ: c.worldDepth }];
  return (
    boxes.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) &&
    !c.wallBoxes.some((w) => x > w.minX - radius && x < w.maxX + radius && z > w.minZ - radius && z < w.maxZ + radius)
  );
}

/** The cab's bristles as drawn, for a pose of the brush: every tuft's root and tip in the world. */
function bristlesOf(c: WorldCartridge) {
  const session = new WorldSession(new EventBus());
  session.loadCartridge(c, createDefaultSave(), 'ARCADE');
  const fx = new EntityBatchRenderer();
  const pass = new CabCloseUp(fx);
  return {
    at(brush: BrushPose, ground: Ground, nowSec: number, scrubbing: boolean) {
      pass.update({ cab: true, metresPerUnit: 1, eye: { x: brush.from.x, y: 1.6, z: brush.from.z }, session, cartridge: c, terrainY: ground, street: ground, brush, nowSec, reducedMotion: false, scrubbing });
      return readTuftPoseWorld(pass);
    },
    dispose() {
      pass.dispose();
      fx.dispose();
    },
  };
}

const MIDDLE = 10;

describe('the brush touches the street', () => {
  it.each(Object.keys(PLAYABLE_CARTRIDGES))('%s: parked anywhere on the floor, the middle tuft’s tip is within 5 cm of the enamel in 95 %% of poses', (id) => {
    const c = PLAYABLE_CARTRIDGES[id];
    const street = streetOf(c);
    const bristles = bristlesOf(c);
    const brush = new BrushPose();
    let poses = 0;
    let touching = 0;
    let before = 0;
    let all = 0;
    for (let x = 1.25; x < c.worldWidth; x += 2.5) {
      for (let z = 1.25; z < c.worldDepth; z += 2.5) {
        if (!onFloor(c, x, z, PROBE_RADIUS)) continue;
        const y = sampleTerrainHeight(c, x, z);
        for (let k = 0; k < 8; k++) {
          const facing = (k * Math.PI) / 4;
          if (!onFloor(c, x + Math.cos(facing) * BRUSH.reach, z + Math.sin(facing) * BRUSH.reach, 0)) continue;
          const nowSec = poses * 0.37;
          brush.step(drive({ x, y, z, facing, heading: facing, nowSec, scrubbing: k % 2 === 0 }), street.ground, 0);
          const tufts = bristles.at(brush, street.ground, nowSec, k % 2 === 0);
          const gap = (t: { x: number; y: number; z: number }) => Math.abs(t.y - street.ground(t.x, t.z));
          poses++;
          if (gap(tufts[MIDDLE].tip) <= 0.05) touching++;
          if (tufts.every((t) => gap(t.tip) <= 0.1)) all++;
          // The brush before this: at one height under HYDRA-1, wherever the ground ahead went.
          if (gap({ x: x + Math.cos(facing) * BRUSH.reach, y: y - 0.11, z: z + Math.sin(facing) * BRUSH.reach }) <= 0.05) before++;
        }
      }
    }
    expect(poses).toBeGreaterThan(200);
    expect(touching / poses).toBeGreaterThanOrEqual(0.95);
    expect(all / poses).toBeGreaterThanOrEqual(0.9);
    expect(before / poses).toBeLessThan(0.3); // the floor is no table: a fixed height misses it
    bristles.dispose();
    street.dispose();
  });

  it.each(['world_2', 'world_4', 'world_5'])('%s: riding over it at full speed it still does', (id) => {
    const c = PLAYABLE_CARTRIDGES[id];
    const street = streetOf(c);
    const bristles = bristlesOf(c);
    let poses = 0;
    let touching = 0;
    let jerk = 0;
    for (let z = 3; z < c.worldDepth - 2; z += 4) {
      const brush = new BrushPose();
      let nowSec = 0;
      let last = Number.NaN;
      for (let x = 2; x < c.worldWidth - 3; x += PROBE_MOVE_SPEED * DT) {
        nowSec += DT;
        if (!onFloor(c, x, z, PROBE_RADIUS) || !onFloor(c, x + BRUSH.reach, z, 0)) {
          last = Number.NaN;
          continue;
        }
        const y = sampleTerrainHeight(c, x, z);
        brush.step(drive({ x, y, z, nowSec }), street.ground, DT);
        const { tip } = bristles.at(brush, street.ground, nowSec, false)[MIDDLE];
        poses++;
        if (Math.abs(tip.y - street.ground(tip.x, tip.z)) <= 0.05) touching++;
        if (!Number.isNaN(last)) jerk = Math.max(jerk, Math.abs(brush.root.y - y - last));
        last = brush.root.y - y;
      }
    }
    expect(poses).toBeGreaterThan(1000);
    expect(touching / poses).toBeGreaterThanOrEqual(0.95);
    // Seen from the seat it never leaps, over the steep gum between two teeth neither (it was a third of a metre in one frame).
    expect(jerk).toBeLessThan(0.07);
    bristles.dispose();
    street.dispose();
  });

  it('reads the drawn triangles themselves, and says so when a board has none of the kind it knows', () => {
    const g = new THREE.PlaneGeometry(4, 2, 8, 4);
    g.rotateX(-Math.PI / 2);
    g.translate(5, 0, 3);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 2) + 0.4 * Math.cos(p.getZ(i) * 3));
    const ground = gridGround(g);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    const ray = new THREE.Raycaster();
    for (let i = 0; i < 60; i++) {
      const x = 3.05 + ((i * 0.617) % 1) * 3.9;
      const z = 2.05 + ((i * 0.333) % 1) * 1.9;
      ray.set(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0));
      expect(ground(x, z)).toBeCloseTo(ray.intersectObject(mesh)[0].point.y, 5);
    }
    expect(drawnStreet(new THREE.Group())).toBeNull();
    g.dispose();
  });
});

describe('the brush on hills', () => {
  it('leaves HYDRA-1’s own height by at most 0.75 and tips by at most 20°, whatever the ground does', () => {
    const brush = new BrushPose();
    for (const step of [-6, -2, -0.9, 0.9, 2, 6]) {
      for (let facing = 0; facing < 6.2; facing += 0.4) {
        const cliff: Ground = (x, z) => (x + 0.3 * z > 0.7 ? step : 0);
        brush.step(drive({ facing, heading: facing }), cliff, 0);
        expect(Math.abs(brush.foot.y)).toBeLessThanOrEqual(BRUSH.maxLift + 1e-9);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(brush.turn);
        const ahead = new THREE.Vector3(1, 0, 0).applyQuaternion(brush.turn);
        expect(Math.abs(Math.asin(ahead.y))).toBeLessThanOrEqual(THREE.MathUtils.degToRad(20) + 1e-6);
        expect(up.y).toBeGreaterThan(Math.cos(THREE.MathUtils.degToRad(27)));
        for (const b of brush.bristles) expect(b).toBeGreaterThanOrEqual(BRUSH.give.least - 1e-6);
      }
    }
  });

  it('takes a step in the street in a quick hop, not in one frame; put down in another place it stands there at once', () => {
    const step: Ground = (x) => (x > 1.3 ? 0.5 : 0);
    const brush = new BrushPose();
    brush.step(drive(), step, DT);
    const heights: number[] = [];
    for (let i = 1; i <= 30; i++) heights.push(brush.step(drive({ x: i * 0.05 }), step, DT).foot.y);
    for (let i = 1; i < heights.length; i++) expect(heights[i] - heights[i - 1]).toBeLessThanOrEqual(BRUSH.hop * DT + 1e-9);
    expect(heights.at(-1)!).toBeCloseTo(0.5, 6);
    expect(heights.filter((h) => h > 0.01 && h < 0.49).length).toBeLessThan(16); // under a quarter of a second
    expect(new BrushPose().step(drive({ x: 5 }), step, DT).foot.y).toBeCloseTo(0.5, 6);
    expect(brush.step(drive({ x: -20 }), step, DT).foot.y).toBe(0);
    expect(brush.step(drive({ x: -20.5, reducedMotion: true }), () => 0.4, DT).foot.y).toBeCloseTo(0.4, 6);
  });

  it('lies along the slope, and its arm draws in uphill and reaches out downhill, inside what the sim cleans', () => {
    const on = (slope: number) => {
      const brush = new BrushPose();
      brush.step(drive(), (x) => x * slope, 0);
      const ahead = new THREE.Vector3(1, 0, 0).applyQuaternion(brush.turn);
      return { reach: Math.hypot(brush.foot.x, brush.foot.z), tilt: ahead.y / ahead.x };
    };
    const level = on(0);
    const up = on(0.3);
    const down = on(-0.3);
    expect(level.reach).toBeCloseTo(BRUSH.reach, 5);
    expect(up.reach).toBeLessThan(level.reach - 0.2);
    expect(down.reach).toBeGreaterThan(level.reach + 0.2);
    expect(up.tilt).toBeCloseTo(0.3, 2);
    expect(down.tilt).toBeCloseTo(-0.3, 2);
    for (const slope of [-3, -1, 1, 3]) {
      expect(on(slope).reach).toBeGreaterThanOrEqual(BRUSH.arm.near - 1e-6);
      expect(on(slope).reach).toBeLessThanOrEqual(BRUSH.arm.far + 1e-6);
    }
    expect(BRUSH.arm.far + 0.18).toBeLessThanOrEqual(BRUSH_BASE_RADIUS); // the head's far edge too
  });
});

describe('the brush at work', () => {
  it('never hovers: its tips keep to the enamel through a whole second of scrubbing, as at rest', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const bristles = bristlesOf(c);
    const brush = new BrushPose();
    for (const scrubbing of [false, true]) {
      const heights: number[] = [];
      for (let i = 0; i < 90; i++) {
        const nowSec = 4 + i * DT;
        brush.step(drive({ x: 20, z: 16, scrubbing, nowSec }), flat, DT);
        if (i >= 30) heights.push(...bristles.at(brush, flat, nowSec, scrubbing).map((t) => t.tip.y));
      }
      expect(Math.max(...heights)).toBeLessThanOrEqual(0.03);
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(-0.05);
    }
    bristles.dispose();
  });

  it('turns to a new driving direction over about 70 ms, turns with the cab at once, and is placed at once under Reduce Motion', () => {
    const brush = new BrushPose();
    brush.step(drive(), flat, DT);
    brush.step(drive({ facing: 1 }), flat, 0.07);
    expect(brush.yaw).toBeCloseTo(1 - Math.exp(-1), 2);
    const snapped = new BrushPose();
    snapped.step(drive(), flat, DT);
    snapped.step(drive({ facing: 0.5, heading: 0.5 }), flat, DT);
    expect(snapped.yaw).toBeCloseTo(0.5, 6);
    const still = new BrushPose();
    still.step(drive({ reducedMotion: true }), flat, DT);
    still.step(drive({ facing: 1, reducedMotion: true }), flat, DT);
    expect(still.yaw).toBeCloseTo(1, 6);
    // The long way round is never taken.
    const back = new BrushPose();
    back.step(drive({ facing: 3, heading: 3 }), flat, 0);
    back.step(drive({ facing: -3, heading: 3 }), flat, 0.02);
    expect(Math.abs(back.yaw)).toBeGreaterThan(3);
  });

  it('drags its bristles behind it while it rides: not at rest, not on the first frame, not after a jump, not under Reduce Motion', () => {
    const ride = (reducedMotion: boolean) => {
      const brush = new BrushPose();
      const seen: number[] = [];
      for (let i = 0; i < 40; i++) {
        brush.step(drive({ x: i * PROBE_MOVE_SPEED * DT, nowSec: i * DT, reducedMotion }), flat, DT);
        seen.push(brush.drag.ahead);
      }
      return { brush, seen };
    };
    const { brush, seen } = ride(false);
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)!).toBeGreaterThan(0.15);
    expect(Math.max(...seen)).toBeLessThanOrEqual(BRUSH.drag.most);
    expect(Math.abs(brush.drag.side)).toBeLessThan(1e-9);
    for (let i = 0; i < 60; i++) brush.step(drive({ x: 39 * PROBE_MOVE_SPEED * DT }), flat, DT);
    expect(Math.abs(brush.drag.ahead)).toBeLessThan(1e-3);
    brush.step(drive({ x: 300 }), flat, DT);
    expect(Math.abs(brush.drag.ahead)).toBeLessThan(1e-3);
    expect(Math.max(...ride(true).seen.map(Math.abs))).toBe(0);
  });

  it('strokes with the player’s own hand, along the ground, and only reads what it is given', () => {
    const out = { ahead: 0, side: 0 };
    handOnStreet({ x: 0.1, y: 0.2, z: -0.05 }, 1, out);
    expect(out.side).toBeCloseTo(0.1, 6);
    expect(out.ahead).toBeCloseTo(0.17, 6);
    handOnStreet(null, 1, out);
    expect(out).toEqual({ ahead: 0, side: 0 });
    const still = new BrushPose().step(drive(), flat, 0).foot.clone();
    const d = Object.freeze(drive({ side: 0.12, ahead: 0.1 }));
    const moved = new BrushPose().step(d, flat, 0).foot;
    expect(moved.z).toBeCloseTo(0.12, 1);
    expect(moved.x).toBeGreaterThan(still.x + 0.08);
    expect(moved.y).toBe(still.y);
  });
});

describe('one brush', () => {
  it('head, bristles and boom go by the same pose: the head sits on the bristles’ roots on any slope, turned as they are', () => {
    const c = PLAYABLE_CARTRIDGES.world_4;
    const bristles = bristlesOf(c);
    const shell = new CabShell();
    const cab = new THREE.Group();
    cab.position.set(19.7, 1.3, 15.8);
    cab.rotation.y = -1.1;
    cab.add(shell.group);
    cab.updateMatrixWorld(true);
    const brush = new BrushPose();
    const hill: Ground = (x, z) => 0.3 * (x - 20) - 0.15 * (z - 16);
    for (const [facing, scrubbing] of [[0.3, false], [1.4, true], [-2, true]] as const) {
      brush.step(drive({ x: 20, z: 16, facing, heading: facing, scrubbing, nowSec: 2 }), hill, 0);
      const tufts = bristles.at(brush, hill, 2, scrubbing);
      shell.setBrush(brush.root, brush.turn);
      shell.group.updateMatrixWorld(true);
      const inHead = tufts.map((t) => shell.head.worldToLocal(new THREE.Vector3(t.root.x, t.root.y, t.root.z)));
      // Every root is under the head: on its underside, inside its outline, and the row by row order is its own.
      for (const r of inHead) {
        expect(Math.abs(r.y)).toBeLessThan(0.002);
        expect(Math.abs(r.x)).toBeLessThan(0.29);
        expect(Math.abs(r.z)).toBeLessThan(0.17);
      }
      expect(inHead[18].x - inHead[0].x).toBeGreaterThan(0.4);
      expect(inHead[0].z - inHead[2].z).toBeGreaterThan(0.18);
    }
    shell.dispose();
    bristles.dispose();
  });

  it('has a shadow of its own at its feet, which stays while the creatures’ fade near the seat', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const session = new WorldSession(new EventBus());
    session.loadCartridge(c, createDefaultSave(), 'ARCADE');
    const pass = new CabCloseUp(new EntityBatchRenderer());
    const brush = new BrushPose().step(drive({ x: 20, z: 16, facing: 0.7, heading: 0.7 }), flat, 0);
    pass.update({ cab: true, metresPerUnit: 1, eye: { x: 20, y: 1.6, z: 16 }, session, cartridge: c, terrainY: flat, street: flat, brush, nowSec: 0, reducedMotion: false, scrubbing: false });
    const own = new THREE.Vector3(20, 16, 1); // HYDRA-1's, always the first
    const creature = new THREE.Vector3(20.3, 16.2, 0.5);
    const { list, count } = pass.contactShadows([own, creature], 2);
    expect(count).toBe(3);
    expect(list).not.toContain(own);
    expect(list[2]).toBe(creature);
    for (const spot of list.slice(0, 2)) expect(Math.hypot(spot.x - brush.foot.x, spot.y - brush.foot.z)).toBeLessThan(0.4);
    const drawn = list.slice(0, count).map((s) => new THREE.Vector4(s.x, s.y, s.z, 0.4));
    pass.fadeContactShadows(drawn);
    expect(drawn[0].w).toBeGreaterThan(0.4);
    expect(drawn[1].w).toBe(drawn[0].w);
    expect(drawn[2].w).toBe(0); // 0.36 m from the eye
    // The enamel has room for sixteen: a full street drops the last, never the brush's.
    const many = Array.from({ length: 16 }, () => new THREE.Vector3(1, 1, 1));
    expect(pass.contactShadows(many, 16).count).toBe(16);
    pass.setCab(false);
    expect(pass.contactShadows([own, creature], 2)).toEqual({ list: [own, creature], count: 2 });
    pass.dispose();
  });
});
