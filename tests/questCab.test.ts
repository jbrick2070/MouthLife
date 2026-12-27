import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PROBE_MOVE_SPEED } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import type { WorldCartridge } from '../src/engine/types';
import { CabMotion } from '../src/quest/cockpit/cabMotion';
import { startView } from '../src/quest/cockpit/viewSwitch';
import { FixedStepLoop } from '../src/quest/loop';
import {
  applyCabPose,
  CAB_EYE_FLOOR_M,
  CAB_EYE_HEIGHT_M,
  cabEyeY,
  cabRigPose,
  cabScale,
  cabToCartridge,
  cartridgeToCab,
  headingToYaw,
  headingVector,
  type CabCalibration,
  type Vec3,
} from '../src/quest/rig';
import { cockpitDepthCue } from '../src/quest/stage/cockpitLook';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3a (docs/quest-cockpit.md §2): the cab rig. The calibrated eye sits on HYDRA-1's seat at
// the chosen scale, turned only about y; a snap pivots about the seat and keeps a lean a lean; the
// seat rides HYDRA-1's interpolated position (no sim-rate steps); the eye never comes within 0.8 m of
// the terrain under the seat, over every cartridge's hills at Full.

const SCALES = [0.8, 1.0, 1.25] as const;
const CITIES: WorldCartridge[] = [...Object.values(PLAYABLE_CARTRIDGES), FUTURE_CITY];
/** A seated player whose calibrated eye is off the reference origin and turned. */
const CALIB: CabCalibration = { x: 0.31, y: 1.14, z: -0.22, yaw: 0.4 };

const close = (a: Vec3, b: Vec3, eps = 1e-9) => {
  expect(a.x).toBeCloseTo(b.x, -Math.log10(eps));
  expect(a.y).toBeCloseTo(b.y, -Math.log10(eps));
  expect(a.z).toBeCloseTo(b.z, -Math.log10(eps));
};

/** A head pose in the reference space: the calibrated eye plus a lean (metres), facing the calibrated yaw. */
const headAt = (lean: Vec3): Vec3 => ({ x: CALIB.x + lean.x, y: CALIB.y + lean.y, z: CALIB.z + lean.z });

function session(cartridge: WorldCartridge): WorldSession {
  const s = new WorldSession(new EventBus());
  s.loadCartridge(cartridge, createDefaultSave(), cartridge.id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE');
  return s;
}

/** Puts HYDRA-1 at (x, z) facing `facing`, at rest, nothing to blend from (the hook's placeProbe). */
function place(s: WorldSession, x: number, z: number, facing: number): void {
  const p = s as unknown as { probePos: { x: number; z: number }; probeY: number; probeFacingRad: number; prevProbeX: number; prevProbeZ: number; prevProbeY: number };
  p.probePos = { x, z };
  p.probeY = sampleTerrainHeight(s.cartridge, x, z);
  p.probeFacingRad = facing;
  p.prevProbeX = x;
  p.prevProbeZ = z;
  p.prevProbeY = p.probeY;
}

describe('the cab rig', () => {
  for (const mpu of SCALES) {
    describe(`at ${mpu} m a unit`, () => {
      const seat = { x: 20.5, y: 2.1, z: 11.25 };
      const heading = 0.7;
      const pose = cabRigPose(seat, heading, CALIB, mpu);

      it('puts the calibrated eye on the seat, at 1/mpu units a metre', () => {
        expect(pose.scale).toBe(cabScale(mpu));
        expect(pose.scale).toBeCloseTo(1 / mpu, 12);
        close(cabToCartridge(pose, CALIB), seat);
        // A 0.1 m lean straight ahead of the calibrated head moves the eye 0.1/mpu units along the heading.
        const ahead = { x: -Math.sin(CALIB.yaw) * 0.1, y: 0, z: -Math.cos(CALIB.yaw) * 0.1 };
        const p = cabToCartridge(pose, headAt(ahead));
        const f = headingVector(heading);
        close(p, { x: seat.x + (f.x * 0.1) / mpu, y: seat.y, z: seat.z + (f.z * 0.1) / mpu });
        // And back again.
        close(cartridgeToCab(pose, p), headAt(ahead));
      });

      it('turns only about y: never a roll or a pitch', () => {
        const rig = new THREE.Group();
        const room = new THREE.Group();
        rig.add(room);
        for (const h of [0, 0.7, -2.4, Math.PI]) {
          applyCabPose(rig, room, cabRigPose(seat, h, CALIB, mpu));
          rig.updateMatrixWorld(true);
          const up = new THREE.Vector3(0, 1, 0).transformDirection(rig.matrixWorld);
          expect(up.y).toBeCloseTo(1, 12);
          expect(rig.rotation.x).toBe(0);
          expect(rig.rotation.z).toBe(0);
          expect(room.position.toArray()).toEqual([0, 0, 0]);
          // The three.js rig agrees with the pure transform.
          const p = new THREE.Vector3(CALIB.x, CALIB.y, CALIB.z).applyMatrix4(rig.matrixWorld);
          close({ x: p.x, y: p.y, z: p.z }, seat, 1e-9);
        }
      });

      it('a snap pivots about the off-origin seat and keeps a lean a lean', () => {
        const lean = { x: 0.18, y: -0.05, z: -0.12 };
        const before = cabToCartridge(cabRigPose(seat, heading, CALIB, mpu), headAt(lean));
        const snap = (30 * Math.PI) / 180;
        const turned = cabRigPose(seat, heading + snap, CALIB, mpu);
        const after = cabToCartridge(turned, headAt(lean));
        // The seat stays put.
        close(cabToCartridge(turned, CALIB), seat);
        // The lean keeps its length and height and turns by exactly the snap, about the seat.
        const a = { x: before.x - seat.x, z: before.z - seat.z };
        const b = { x: after.x - seat.x, z: after.z - seat.z };
        expect(Math.hypot(b.x, b.z)).toBeCloseTo(Math.hypot(a.x, a.z), 12);
        expect(after.y).toBeCloseTo(before.y, 12);
        const turn = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z);
        expect(turn).toBeCloseTo(snap, 12);
        // A snap right (heading up) turns clockwise seen from above: east becomes south-east.
        expect(headingToYaw(heading + snap)).toBeCloseTo(headingToYaw(heading) - snap, 12);
      });
    });
  }

  it('the eye height: a metre above HYDRA-1, low-passed, and never under the 0.8 m floor', () => {
    for (const mpu of SCALES) {
      const k = cabScale(mpu);
      // Fresh: straight onto the target.
      expect(cabEyeY(null, 1, 1, 0.014, mpu)).toBeCloseTo(1 + CAB_EYE_HEIGHT_M * k, 12);
      // A rise of 1 unit is followed, not jumped...
      const y = cabEyeY(1 + k, 2, 2, 1 / 72, mpu);
      expect(y).toBeGreaterThan(2 + CAB_EYE_FLOOR_M * k - 1e-12);
      // ...but the floor holds: the eye is at least 0.8 m above the terrain under the seat at once.
      expect(cabEyeY(1 + k, 3, 3, 1 / 72, mpu)).toBeCloseTo(3 + CAB_EYE_FLOOR_M * k, 12);
    }
  });
});

describe('the seat rides the interpolated probe', () => {
  it('a 72 Hz frame sees even steps, not the 60 Hz sim stepping', () => {
    const s = session(PLAYABLE_CARTRIDGES.world_1);
    s.mutans = [];
    place(s, 7.5, 16, 0);
    const loop = new FixedStepLoop();
    const motion = new CabMotion();
    motion.place(s.probePos);
    const seats: number[] = [];
    const raw: number[] = [];
    let t = 0;
    for (let f = 0; f < 90; f++) {
      const lf = loop.frame(t, (dt) => s.step(dt, { moveX: 4.5 / PROBE_MOVE_SPEED, moveZ: 0, scrubHeld: false, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false }));
      raw.push(s.probePos.x);
      s.beginRenderInterpolation(lf.alpha);
      seats.push(motion.frame(1 / 72, s.probePos).seat.x);
      s.endRenderInterpolation();
      t += 1000 / 72;
    }
    // Past the first frames, every frame's move is near 4.5 m/s / 72 Hz; the sim's own moves are 0 or one step.
    const per = 4.5 / 72;
    const seatSteps = seats.slice(10).map((x, i, a) => (i ? x - a[i - 1] : per)).slice(1);
    const rawSteps = raw.slice(10).map((x, i, a) => (i ? x - a[i - 1] : 0)).slice(1);
    for (const d of seatSteps) expect(Math.abs(d - per)).toBeLessThan(per * 0.25);
    expect(rawSteps.some((d) => d < per * 0.5 || d > per * 1.5)).toBe(true);
  });
});

describe('the eye floor over every hill at Full', () => {
  for (const cartridge of CITIES) {
    it(`${cartridge.id}: at least 0.8 m over the terrain under the seat, every frame, at every scale`, () => {
      for (const mpu of SCALES) {
        const speed = Math.min(9.2 / mpu, PROBE_MOVE_SPEED); // Full, units a second
        for (const hill of cartridge.heightCuspHills) {
          for (const dir of [0, Math.PI / 2, Math.PI / 4]) {
            // Straight across the hill through its top, a 72 Hz frame at a time.
            const d = headingVector(dir);
            const len = hill.radius * 2 + 4;
            let x = hill.cx - d.x * (len / 2);
            let z = hill.cz - d.z * (len / 2);
            let eye: number | null = null;
            let minClear = Infinity;
            let minTarget = Infinity;
            for (let s = 0; s <= len; s += speed / 72) {
              const ground = sampleTerrainHeight(cartridge, x, z);
              // HYDRA-1's height 0.5 m under the terrain (as a sunk or lagging pose would be): the eye
              // height alone would put the eye 0.5 m over the ground, so only the floor keeps it at 0.8 m.
              const probeY = ground - 0.5 / mpu;
              eye = cabEyeY(eye, probeY, ground, 1 / 72, mpu);
              minClear = Math.min(minClear, (eye - ground) * mpu);
              minTarget = Math.min(minTarget, (probeY - ground) * mpu + CAB_EYE_HEIGHT_M);
              x += (d.x * speed) / 72;
              z += (d.z * speed) / 72;
            }
            expect(minTarget).toBeLessThan(CAB_EYE_FLOOR_M - 0.2);
            expect(minClear).toBeGreaterThanOrEqual(CAB_EYE_FLOOR_M - 1e-9);
            expect(minClear).toBeLessThan(CAB_EYE_FLOOR_M + 1e-6);
          }
        }
      }
    });
  }

  it('Aurora: driving the sim at Full up over the 2.3-high hill at (58, 16) from its start', () => {
    const aurora = PLAYABLE_CARTRIDGES.world_5;
    expect(aurora.probeSpawn).toEqual({ x: 56, z: 8.5 });
    expect(aurora.heightCuspHills).toContainEqual({ cx: 58, cz: 16, radius: 5.5, height: 2.3 });
    for (const mpu of SCALES) {
      const s = session(aurora);
      s.mutans = [];
      place(s, 58, 10, Math.PI / 2);
      const loop = new FixedStepLoop();
      const motion = new CabMotion(mpu);
      motion.place(s.probePos);
      const full = Math.min(1, 9.2 / (mpu * PROBE_MOVE_SPEED));
      let eye: number | null = null;
      let t = 0;
      let minClear = Infinity;
      let topY = 0;
      for (let f = 0; f < 72 * 4 && s.probePos.z < 19; f++) {
        const lf = loop.frame(t, (dt) => s.step(dt, { moveX: 0, moveZ: full, scrubHeld: false, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false }));
        s.beginRenderInterpolation(lf.alpha);
        const seat = motion.frame(1 / 72, s.probePos).seat;
        const ground = sampleTerrainHeight(aurora, seat.x, seat.z);
        eye = cabEyeY(eye, s.probeY, ground, 1 / 72, mpu);
        minClear = Math.min(minClear, (eye - ground) * mpu);
        topY = Math.max(topY, ground);
        s.endRenderInterpolation();
        t += 1000 / 72;
      }
      // It crossed the top (z 16, 2.55 units up) and came down the far side.
      expect(s.probePos.z).toBeGreaterThanOrEqual(19);
      expect(topY).toBeGreaterThan(2.5);
      expect(minClear).toBeGreaterThanOrEqual(CAB_EYE_FLOOR_M - 1e-9);
    }
  });
});

describe('the cab around the rig', () => {
  it('a city starts in the cab, or at the table under Reduce Motion or in passthrough', () => {
    expect(startView(false, false)).toBe('cab');
    expect(startView(true, false)).toBe('table');
    expect(startView(false, true)).toBe('table');
  });

  it('the cab look: the depth cue starts 25 m out and halves every ~19 m, at any scale', () => {
    for (const mpu of SCALES) {
      const c = cockpitDepthCue(mpu);
      expect(c.start * mpu).toBeCloseTo(25, 9);
      expect((1 / c.density) * mpu).toBeCloseTo(1 / 0.053, 9);
    }
  });

  it('QuestStage finds HYDRA-1\'s outside hull and dome to hide in the cab, and only those', () => {
    const stage = new QuestStage();
    stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const { hull, dome } = stage.probeShell();
    expect(hull).not.toBeNull();
    expect(dome).not.toBeNull();
    expect(hull!.geometry.getAttribute('aProbePart')).toBeDefined();
    expect(dome!.geometry.type).toBe('SphereGeometry');
    const group = hull!.parent!;
    const others = group.children.filter((o) => o !== hull && o !== dome);
    // The bristle tufts (instanced) and their sweep arc stay.
    expect(others.length).toBe(2);
    stage.setCabView(true);
    // Updating the shared probe must never turn its outside hull back on around the player.
    stage.update({ frameDt: 1 / 72, nowSec: 1, eye: new THREE.Vector3(10, 2, 12), metresPerUnit: 1, reducedMotion: true });
    expect(hull!.visible).toBe(false);
    expect(dome!.visible).toBe(false);
    expect(others.every((o) => o.visible)).toBe(true);
    stage.setCabView(false);
    expect(hull!.visible && dome!.visible).toBe(true);
    stage.dispose();
  });
});
