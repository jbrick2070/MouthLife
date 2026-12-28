import * as THREE from 'three';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
/**
 * The camera's numbers (`brushCamera.ts`). Twin: `native-apple/Tests/MouthLifeCoreTests/BrushCameraTests.swift`
 * runs the same cases on the app's `BrushCamera.swift`, so both editions put the camera in the same
 * place. Change both test files together with both camera files. Browser-only cases include
 * the idle frame, rinse spacing and framing for the web arch, arrival between panels, and "starts every quadrant
 * zoomed out" (kept from the earlier web tests; the app checks the same numbers through the brushing
 * targets at each listed second).
 */
import { Box3, Group, Mesh, PerspectiveCamera, ShaderMaterial, Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FLOSS_ZIP_DURATION_SEC } from '../src/config/gameConfig';
import { stepCapillaryZip } from '../src/engine/physics/CollisionSystem';
import { buildCompanionArchGroup } from '../src/engine/render/CartridgeMeshBuilder';
import {
  advanceCameraClock,
  arrivalCamera,
  arrivalCameraInBand,
  arrivalOrbitDrag,
  brushCameraTarget,
  brushContactLocal,
  brushOrbitDrag,
  canalPanCatchUp,
  vaultPanCatchUp,
  lockFollowZ,
  fitHydraFrame,
  easeBackOffset,
  flossArchIntro01,
  flossCloseYaw,
  flossContactLocal,
  flossGapFrac,
  flossGapMotion,
  followFactor,
  followRate,
  fovDeg,
  HUB_CENTER,
  HUB_SIDE_AIR,
  HUB_REST_PITCH,
  HUB_REST_YAW,
  hubCamera,
  hubOrbitDrag,
  idleBrushCameraTarget,
  isPortrait,
  orbitPosition,
  quadrantIntro01,
  reportCamera,
  stageCamera,
  stageZoomNearness,
  easeStageZoom,
  nextStageZoom,
  STAGE_ZOOM_LEVELS,
  type BrushCameraTarget,
  type Vec3,
  type VecXZ,
} from '../src/engine/render/brushCamera';
import { evaluateBrushPhase, type PacerStage } from '../src/config/brushCoach';

const TOL = 1e-4;

function close(actual: number, expected: number, what = ''): void {
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(TOL);
}

function closeVec(actual: Vec3, expected: Vec3, what = ''): void {
  close(actual.x, expected.x, `${what} x`);
  close(actual.y, expected.y, `${what} y`);
  close(actual.z, expected.z, `${what} z`);
}

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const outward = (baseYaw: number): VecXZ => ({ x: Math.sin(baseYaw), z: Math.cos(baseYaw) });

function target(
  elapsedSec: number,
  stage: PacerStage = 'brushing',
  opts: {
    reducedMotion?: boolean;
    clockSec?: number;
    contact?: Vec3 | null;
    outward?: VecXZ | null;
    handheld?: number;
    slosh?: number;
  } = {}
): BrushCameraTarget {
  return brushCameraTarget({
    phase: evaluateBrushPhase(elapsedSec, stage, 60),
    reducedMotion: opts.reducedMotion ?? false,
    clockSec: opts.clockSec ?? 0,
    contactLocal: opts.contact ?? null,
    flossOutwardXZ: opts.outward ?? null,
    rinseHandheld01: opts.handheld ?? 0,
    rinseSlosh: opts.slosh ?? 0,
  });
}

describe('intro envelopes', () => {
  it('opens each quadrant zoomed out, holds, then eases in', () => {
    close(quadrantIntro01(0, 0.0, false), 1);
    close(quadrantIntro01(0, 1.05, false), 1);
    close(quadrantIntro01(0, 1.475, false), 0.84375);
    close(quadrantIntro01(0, 1.9, false), 0.5);
    close(quadrantIntro01(0, 2.325, false), 0.15625);
    close(quadrantIntro01(0, 2.75, false), 0);
    // only the outside step opens zoomed out, and never under Reduce Motion
    expect(quadrantIntro01(1, 0.2, false)).toBe(0);
    expect(quadrantIntro01(2, 0.2, false)).toBe(0);
    expect(quadrantIntro01(0, 0.2, true)).toBe(0);
    // kept from the earlier web tests
    expect(quadrantIntro01(0, 0.9, false)).toBe(1);
    expect(quadrantIntro01(0, 3.0, false)).toBe(0);
  });

  it('opens each floss arch zoomed out, holds, then eases in', () => {
    close(flossArchIntro01(0.55, false), 1);
    close(flossArchIntro01(0.85, false), 0.84375);
    close(flossArchIntro01(1.15, false), 0.5);
    close(flossArchIntro01(1.75, false), 0);
    expect(flossArchIntro01(0.2, true)).toBe(0);
    expect(flossArchIntro01(0.2, false)).toBe(1);
    expect(flossArchIntro01(2.2, false)).toBe(0);
  });
});

describe('brushing, moment by moment', () => {
  it('aims at every listed second', () => {
    // [session second, yaw, pitch, portrait distance, landscape distance, zoom-out]
    const rows: Array<[number, number, number, number, number, number]> = [
      [0.0, 0.22, -0.04, 29.8, 22.4, 1], // Q0 outside, zoomed out
      [1.9, 0.4544, -0.095, 24.7, 18.6, 0.5], // Q0 outside, half way in
      [5.0, 0.54, -0.15, 19.6, 14.8, 0], // Q0 outside
      [15.0, 0.26, -0.72, 19.0, 14.2, 0], // Q0 chewing tops
      [25.0, -0.31, -0.58, 19.4, 14.6, 0], // Q0 inside
      [30.0, -0.22, -0.04, 29.8, 22.4, 1], // Q1 outside, zoomed out
      [35.0, -0.54, -0.15, 19.6, 14.8, 0],
      [45.0, -0.26, -0.72, 19.0, 14.2, 0],
      [55.0, 0.31, -0.58, 19.4, 14.6, 0],
      [60.0, -0.22, 0.08, 29.8, 22.4, 1], // Q2 outside, zoomed out
      [65.0, -0.54, 0.22, 19.6, 14.8, 0],
      [75.0, -0.26, 0.76, 19.0, 14.2, 0],
      [85.0, 0.31, 0.62, 19.4, 14.6, 0],
      [90.0, 0.22, 0.08, 29.8, 22.4, 1], // Q3 outside, zoomed out
      [95.0, 0.54, 0.22, 19.6, 14.8, 0],
      [105.0, 0.26, 0.76, 19.0, 14.2, 0],
      [115.0, -0.31, 0.62, 19.4, 14.6, 0],
      [10.0, 0.16, -0.72, 19.0, 14.2, 0], // Q0 chewing starts
      [19.999, 0.3598, -0.72, 19.0, 14.2, 0], // Q0 chewing ends
      [20.0, -0.48, -0.58, 19.4, 14.6, 0], // Q0 inside starts
      [9.999, 0.3005, -0.15, 19.6, 14.8, 0], // Q0 outside ends
      [120.0, -0.1403, 0.62, 19.4, 14.6, 0], // held at 2:00 (floss Start card)
    ];
    for (const [sec, yaw, pitch, distP, distL, intro] of rows) {
      const t = target(sec);
      close(t.yaw, yaw, `yaw at ${sec}`);
      close(t.pitch, pitch, `pitch at ${sec}`);
      close(t.distPortrait, distP, `portrait distance at ${sec}`);
      close(t.distLandscape, distL, `landscape distance at ${sec}`);
      close(t.intro01, intro, `zoom-out at ${sec}`);
    }
  });

  it('looks at the wide point zoomed out, and leans to the contact close up', () => {
    const contact = v(5, 1.6, 4);
    // zoomed out, the look is the wide point on the active side, whatever the contact
    closeVec(target(0.0, 'brushing', { contact }).lookLocal, v(1.35, 0.25, 0.8));
    closeVec(target(60.0, 'brushing', { contact }).lookLocal, v(-1.35, 3.05, 0.8));
    // close up: 62% of the way from the arch's middle to the contact
    closeVec(target(5.0, 'brushing', { contact }).lookLocal, v(3.1, 1.714, 2.822));
    closeVec(target(65.0, 'brushing', { contact }).lookLocal, v(3.1, 1.486, 2.822));
    // no contact: the arch's middle
    closeVec(target(5.0).lookLocal, v(0, 1.9, 0.9));
  });

  it('shows the opposite jaw only on the outside step', () => {
    const wide = target(0.0);
    expect(wide.upperJaw.visible).toBe(true);
    closeVec(wide.upperJaw.offset, v(0, 0, 0));
    expect(wide.lowerJaw.visible).toBe(true);
    closeVec(wide.lowerJaw.offset, v(0, -3.8, -0.45));
    close(wide.lowerJaw.opacity, 0.86);
    const near = target(5.0);
    closeVec(near.lowerJaw.offset, v(0, -3.8, -0.7));
    close(near.lowerJaw.opacity, 0.38);
    expect(target(15.0).lowerJaw.visible).toBe(false);
    expect(target(25.0).lowerJaw.visible).toBe(false);
    // lower quadrants: the upper jaw swings up out of the way
    const lower = target(65.0);
    expect(lower.lowerJaw.visible).toBe(true);
    closeVec(lower.upperJaw.offset, v(0, 3.8, -0.7));
    expect(target(75.0).upperJaw.visible).toBe(false);
  });

  it('starts every quadrant zoomed out on both jaws, then comes in close (kept from the earlier web tests)', () => {
    for (const q of [0, 1, 2, 3]) {
      const start = target(q * 30 + 0.2);
      const near = target(q * 30 + 4.0);
      expect(start.distPortrait).toBeGreaterThan(near.distPortrait + 8);
      expect(start.distLandscape).toBeGreaterThan(near.distLandscape + 6);
      expect(start.upperJaw.visible && start.lowerJaw.visible).toBe(true);
      expect(start.intro01).toBe(1);
      expect(near.intro01).toBe(0);
    }
    // steep signed pitches on the chewing tops and inside, opposite jaw hidden
    expect(target(15).pitch).toBeLessThan(-0.6);
    expect(target(105).pitch).toBeGreaterThan(0.6);
    expect(target(55).pitch).toBeLessThan(-0.5);
    expect(target(85).pitch).toBeGreaterThan(0.5);
  });
});

describe('floss', () => {
  it('turns at each gap about 24 degrees off the teeth', () => {
    close(flossCloseYaw(12, outward(1.605)), 0.92);
    close(flossCloseYaw(9, outward(0.6854)), 0.2654);
    close(flossCloseYaw(7, outward(0.2325)), -0.1875);
    close(flossCloseYaw(6, outward(1.0)), 0.38);
    close(flossCloseYaw(5, outward(-0.2325)), 0.1875);
    close(flossCloseYaw(0, outward(-1.605)), -0.92);
  });

  it('aims through both arches', () => {
    // upper arch opens zoomed out
    const start = target(120.0, 'flossBonus', { outward: outward(1.605) });
    close(start.yaw, 0.18);
    close(start.pitch, -0.06);
    close(start.distPortrait, 27.0);
    close(start.distLandscape, 20.6);
    close(start.intro01, 1);
    closeVec(start.lookLocal, v(1.1, 1.8, 0.9));
    // half way in on the first gap
    const half = target(121.15, 'flossBonus', { outward: outward(1.605) });
    close(half.yaw, 0.55);
    close(half.pitch, -0.16);
    close(half.distPortrait, 22.065);
    close(half.distLandscape, 16.9);
    close(half.intro01, 0.5);
    // gap 7|8 (the sixth stop)
    const mid = target(130.0, 'flossBonus', { outward: outward(0.2325) });
    close(mid.yaw, -0.1875);
    close(mid.pitch, -0.26);
    close(mid.distPortrait, 17.13);
    close(mid.distLandscape, 13.2);
    close(mid.intro01, 0);
    // the lower arch opens zoomed out again
    const lowerStart = target(142.5, 'flossBonus', { outward: outward(1.605) });
    close(lowerStart.yaw, 0.18);
    close(lowerStart.pitch, 0.1);
    close(lowerStart.distPortrait, 27.0);
    close(lowerStart.distLandscape, 20.6);
    close(lowerStart.intro01, 1);
    closeVec(lowerStart.lookLocal, v(1.1, 1.4, 0.9));
    // held at the end of floss (rinse Start card): the last gap, lower left
    const held = target(165.0, 'flossBonus', { outward: outward(-1.605) });
    close(held.yaw, -0.92);
    close(held.pitch, 0.3);
    close(held.distPortrait, 17.13);
    close(held.distLandscape, 13.2);
  });

  it('tracks the contact more closely across the arch without amplifying up and down motion', () => {
    const contact = v(2, 2.5, 5);
    closeVec(target(130.0, 'flossBonus', { contact, outward: outward(0.2325) }).lookLocal, v(1.616, 2.292, 4.232));
    closeVec(target(150.0, 'flossBonus', { contact, outward: outward(0.2325) }).lookLocal, v(1.616, 2.132, 4.232));
  });

  it('frames the first molar on the way in for both arches', () => {
    const contact = v(9, 2, 3);
    for (const t of [120, 142.5]) {
      const pose = target(t, 'flossBonus', { contact });
      close(pose.lookLocal.x, 6.48);
      close(pose.yaw, 0.81);
      close(pose.distPortrait, 27);
      close(target(t, 'flossBonus', { contact, reducedMotion: true }).lookLocal.x, 6.48);
    }
  });

  it('opens the opposite jaw only while zoomed out', () => {
    const start = target(120.0, 'flossBonus');
    expect(start.lowerJaw.visible).toBe(true);
    closeVec(start.lowerJaw.offset, v(0, -3.8, -0.6));
    close(start.lowerJaw.opacity, 0.74);
    expect(target(130.0, 'flossBonus').lowerJaw.visible).toBe(false);
    expect(target(150.0, 'flossBonus').lowerJaw.visible).toBe(true);
    expect(target(150.0, 'flossBonus').upperJaw.visible).toBe(false);
    // kept from the earlier web tests: zoomed out well back from the close-up
    expect(target(120.2, 'flossBonus').distPortrait).toBeGreaterThan(target(123.0, 'flossBonus').distPortrait + 6);
  });

  it('moves through a gap in three parts, and the camera follows the same point as the app', () => {
    close(flossGapFrac(evaluateBrushPhase(130.0, 'flossBonus')), 0.77778);
    const slide = flossGapMotion(0.0375, 0.7, false);
    close(slide.depthIntoGap, -0.83918);
    close(slide.leanSide, 0);
    close(slide.sawZ, 0.15);
    expect(flossGapMotion(0.0375, 0.7, true).sawZ).toBe(0);
    const right = flossGapMotion(0.475, 0.7, false);
    close(right.depthIntoGap, 0.266);
    close(right.leanSide, 1);
    const left = flossGapMotion(0.776, 0.7, false);
    close(left.depthIntoGap, 0.266);
    close(left.leanSide, -1);
    const lift = flossGapMotion(0.951, 0.7, false);
    close(lift.depthIntoGap, -0.415);
    close(lift.leanSide, -0.5);
    close(lift.sawZ, 0);

    const motion = { depthIntoGap: 0.266, leanSide: 1, sawZ: 0.15 };
    const mid = v(1, 2, 3);
    const out = { x: 0.6, z: 0.8 };
    const along = { x: 0.8, z: -0.6 };
    closeVec(flossContactLocal(mid, out, along, true, motion), v(1.21, 2.266, 3.03));
    closeVec(flossContactLocal(mid, out, along, false, motion), v(1.21, 1.734, 3.03));
  });
});

describe('the contact the close-up follows while brushing', () => {
  const center = v(1, 2, 3);
  const out = { x: 0.6, z: 0.8 };
  const contact = (surface: number, upper = true, dist = 1, clock = 0, rm = false): Vec3 =>
    brushContactLocal(center, out, 0.5, 0.7, surface, upper, dist, clock, rm);

  it('sits on each surface as the app has it', () => {
    closeVec(contact(0), v(1.294, 2.346, 3.392));
    closeVec(contact(0, false), v(1.294, 1.814, 3.392));
    closeVec(contact(1), v(1, 1.286, 3));
    closeVec(contact(2, true, 5), v(0.712, 2.276, 2.616));
    // the scrub, a quarter turn in: along the arch, no lift
    closeVec(contact(0, true, 1, Math.PI / 18), v(1.502, 2.266, 3.236));
    // no scrub under Reduce Motion
    closeVec(contact(0, true, 1, Math.PI / 18, true), v(1.294, 2.266, 3.392));
  });
});

describe('rinse', () => {
  it('keeps a small gap at the tallest web crowns and frames the incisors through the sway', () => {
    const enamel = new ShaderMaterial();
    const arch = buildCompanionArchGroup(enamel);
    try {
      const still = target(170, 'mouthwashBonus');
      arch.group.position.copy(still.lowerJaw.offset);
      arch.upperGroup.position.copy(still.upperJaw.offset);
      const lowerTip = new Box3().setFromObject(arch.group).max.y;
      const upperTip = new Box3().setFromObject(arch.upperGroup).min.y;
      close((upperTip + lowerTip) / 2, still.lookLocal.y);

      // Canines overlap in height. Project every triangle that reaches the overlap
      // onto a slanted axis in the side view. Disjoint intervals prove clearance.
      const axis = new Vector3(0, 1, 1.5).normalize();
      function profile(jaw: Group) {
        const front = new Box3();
        const tri = new Triangle();
        let min = Infinity, max = -Infinity;
        for (const mesh of jaw.children) {
          if (!(mesh instanceof Mesh)) continue;
          const vertices = mesh.geometry.getAttribute('position');
          const ids = mesh.geometry.getAttribute('aToothId');
          const index = mesh.geometry.index;
          for (let i = 0; i < (index?.count ?? vertices.count); i += 3) {
            tri.setFromAttributeAndIndices(vertices, index?.getX(i) ?? i, index?.getX(i + 1) ?? i + 1, index?.getX(i + 2) ?? i + 2);
            const { a, b, c } = tri;
            a.applyMatrix4(mesh.matrixWorld);
            b.applyMatrix4(mesh.matrixWorld);
            c.applyMatrix4(mesh.matrixWorld);
            const tooth = ids?.getX(index?.getX(i) ?? i);
            if (tooth === 7 || tooth === 8) front.expandByPoint(a).expandByPoint(b).expandByPoint(c);
            if (Math.max(a.y, b.y, c.y) < upperTip || Math.min(a.y, b.y, c.y) > lowerTip) continue;
            min = Math.min(min, axis.dot(a), axis.dot(b), axis.dot(c));
            max = Math.max(max, axis.dot(a), axis.dot(b), axis.dot(c));
          }
        }
        return { min, max, front };
      }
      const lower = profile(arch.group);
      const upper = profile(arch.upperGroup);
      expect(upper.min - lower.max).toBeGreaterThan(0.05);
      const gap = upper.front.min.y - lower.front.max.y;
      const fraction = gap / (lower.front.max.y - lower.front.min.y);
      expect(fraction).toBeGreaterThan(0.15);
      expect(fraction).toBeLessThan(0.30);

      // Project the real enamel vertices before the additional dolly for small screens.
      for (const aspect of [412 / 915, 820 / 1024, 1200 / 720]) {
        for (const clockSec of [0, 3.0208, 9.0623]) {
          const t = target(170, 'mouthwashBonus', { clockSec });
          const camera = new PerspectiveCamera(fovDeg(aspect), aspect);
          const dist = isPortrait(aspect) ? t.distPortrait : t.distLandscape;
          const pos = orbitPosition(t.lookLocal, t.yaw, t.pitch, dist);
          camera.position.set(pos.x, pos.y, pos.z);
          camera.lookAt(t.lookLocal.x, t.lookLocal.y, t.lookLocal.z);
          camera.updateMatrixWorld();

          const point = new Vector3();
          const crowns = new Box3();
          let incisorEdge = 0;
          for (const mesh of [...arch.group.children, ...arch.upperGroup.children]) {
            if (!(mesh instanceof Mesh)) continue;
            const ids = mesh.geometry.getAttribute('aToothId');
            if (!ids) continue;
            const vertices = mesh.geometry.getAttribute('position');
            for (let i = 0; i < vertices.count; i++) {
              point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).project(camera);
              crowns.expandByPoint(point);
              // The four front teeth in each arch use one-based IDs 6 through 9.
              if (ids.getX(i) >= 6 && ids.getX(i) <= 9) incisorEdge = Math.max(incisorEdge, Math.abs(point.x));
            }
          }
          expect(incisorEdge).toBeGreaterThan(0.2);
          expect(incisorEdge).toBeLessThan(0.97);
          expect(Math.max(crowns.max.y, -crowns.min.y)).toBeLessThan(0.56);
        }
      }
    } finally {
      arch.dispose();
      enamel.dispose();
    }
  });

  it('sways slowly, and a held phone swings it toward the rinse', () => {
    const still = target(170, 'mouthwashBonus');
    close(still.yaw, 0);
    close(still.pitch, 0.04);
    closeVec(still.lookLocal, v(0, 1.85, 1.1));
    close(target(200, 'mouthwashBonus', { clockSec: 3.0208 }).yaw, 0.16);
    close(target(200, 'mouthwashBonus', { clockSec: 3.0208, handheld: 1, slosh: 1 }).yaw, 0.156);
    close(target(220, 'mouthwashBonus', { clockSec: 0, handheld: 1, slosh: -1 }).yaw, -0.1);
    close(target(220, 'mouthwashBonus', { clockSec: 0, handheld: 0.5, slosh: 1 }).yaw, 0.05);
    expect(still.upperJaw.visible && still.lowerJaw.visible).toBe(true);
    // Reduce Motion: no sway and no tilt
    expect(target(200, 'mouthwashBonus', { reducedMotion: true, clockSec: 3.0208 }).yaw).toBe(0);
    expect(target(200, 'mouthwashBonus', { reducedMotion: true, clockSec: 3.0208, handheld: 1, slosh: 1 }).yaw).toBe(0);
    expect(target(220, 'mouthwashBonus', { reducedMotion: true, handheld: 1, slosh: -1 }).yaw).toBe(0);
    // the three swish steps share one camera
    expect(target(190, 'mouthwashBonus', { clockSec: 2 })).toEqual(target(170, 'mouthwashBonus', { clockSec: 2 }));
    expect(target(210, 'mouthwashBonus', { clockSec: 2 })).toEqual(target(170, 'mouthwashBonus', { clockSec: 2 }));
  });
});

describe('Reduce Motion: straight on, never flying', () => {
  it('keeps brushing and floss straight on, further back, leaning a little to the contact', () => {
    const contact = v(5, 1.6, 4);
    const upper = target(5.0, 'brushing', { reducedMotion: true, contact });
    expect(upper.yaw).toBe(0);
    close(upper.pitch, -0.1);
    close(upper.distPortrait, 22.8);
    close(upper.distLandscape, 16.8);
    expect(upper.intro01).toBe(0);
    // a quarter of the way to the contact
    closeVec(upper.lookLocal, v(1.25, 1.825, 1.675));
    const lower = target(65.0, 'brushing', { reducedMotion: true, contact });
    expect(lower.yaw).toBe(0);
    close(lower.pitch, 0.2);
    // no zoom-out as a quadrant starts, and the opposite jaw stays dimmed
    const opening = target(0.0, 'brushing', { reducedMotion: true });
    expect(opening.yaw).toBe(0);
    close(opening.distPortrait, 22.8);
    close(opening.lowerJaw.opacity, 0.38);
    // every step looks the same way
    for (let sec = 0; sec < 120; sec += 2.5) {
      expect(target(sec, 'brushing', { reducedMotion: true }).yaw, `yaw at ${sec}`).toBe(0);
    }
    // Floss stays straight on. Follow the back teeth across a narrow screen.
    const floss = target(130.0, 'flossBonus', { reducedMotion: true, contact: v(2, 2.5, 5), outward: outward(0.2325) });
    expect(floss.yaw).toBe(0);
    close(floss.pitch, -0.14);
    close(floss.distPortrait, 22.0);
    close(floss.distLandscape, 16.0);
    closeVec(floss.lookLocal, v(1.44, 2.032, 2.12));
    close(target(150.0, 'flossBonus', { reducedMotion: true }).pitch, 0.18);
    expect(target(120.0, 'flossBonus', { reducedMotion: true }).intro01).toBe(0);
    // and a slow follow
    expect(followRate(true, true)).toBe(2.4);
  });
});

describe('Pause and a Start card: the picture stands still', () => {
  it('holds the look point while the clock is held', () => {
    const center = v(4, 1.5, 2);
    const out = { x: 0.6, z: 0.8 };
    const look = (clock: number, elapsed: number): Vec3 => {
      const contact = brushContactLocal(center, out, 0.5, 0.7, 0, true, 2, clock, false);
      return target(elapsed, 'brushing', { clockSec: clock, contact }).lookLocal;
    };
    // paused at 0:05 (or held at 2:00 on the floss Start card): the session clock stops and so does
    // the camera's, while frames keep coming
    let clock = 7.3;
    const before = look(clock, 5.0);
    for (let i = 0; i < 90; i++) {
      clock = advanceCameraClock(clock, 1 / 60, true);
      closeVec(look(clock, 5.0), before);
    }
    expect(clock).toBe(7.3);
    // running, the scrub moves the look point
    const running = advanceCameraClock(clock, 0.05, false);
    expect(Math.abs(running - 7.35)).toBeLessThan(1e-12);
    const after = look(running, 5.0);
    expect(Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z)).toBeGreaterThan(1e-3);
    // the rinse's sway follows the same clock: held, it holds; running, it sways
    expect(target(200, 'mouthwashBonus', { clockSec: clock }).yaw).not.toBe(
      target(200, 'mouthwashBonus', { clockSec: clock + 0.5 }).yaw
    );
  });
});

describe("the bathroom mirror: the patient's right is screen-right", () => {
  it('for every quadrant and for floss', () => {
    // quadrants 0 (upper right) and 3 (lower right) are the patient's right: positive yaw and a look
    // point on +X; 1 and 2 are the left
    for (const q of [0, 1, 2, 3]) {
      const right = q === 0 || q === 3;
      const start = q * 30;
      const wide = target(start);
      expect(wide.yaw > 0, `zoomed-out yaw, quadrant ${q}`).toBe(right);
      expect(wide.lookLocal.x > 0, `zoomed-out look, quadrant ${q}`).toBe(right);
      expect(target(start + 5).yaw > 0, `outside, quadrant ${q}`).toBe(right);
      expect(target(start + 15).yaw > 0, `chewing tops, quadrant ${q}`).toBe(right);
      // the inside is seen from across the mouth
      expect(target(start + 25).yaw < 0, `inside, quadrant ${q}`).toBe(right);
    }
    // floss starts on the patient's right of each arch and ends on the left
    for (const archStart of [120.0, 142.5]) {
      const opening = target(archStart, 'flossBonus');
      expect(opening.yaw).toBeGreaterThan(0);
      expect(opening.lookLocal.x).toBeGreaterThan(0);
    }
    expect(flossCloseYaw(12, outward(1.605))).toBeGreaterThan(0);
    expect(flossCloseYaw(0, outward(-1.605))).toBeLessThan(0);
    expect(target(165.0, 'flossBonus', { outward: outward(-1.605) }).yaw).toBeLessThan(0);
    // the rinse swings toward the cheek the rinse went to: right cheek, screen-right
    expect(target(170, 'mouthwashBonus', { handheld: 1, slosh: 1 }).yaw).toBeGreaterThan(0);
  });
});

describe('the picture and the rig', () => {
  it('widens the field of view for a portrait picture', () => {
    close(fovDeg(0.4), 64.5);
    close(fovDeg(0.4615), 63.871);
    close(fovDeg(0.5), 62.1);
    close(fovDeg(0.75), 50.6);
    close(fovDeg(0.9), 46.0);
    close(fovDeg(1.6), 46.0);
    expect(isPortrait(0.849)).toBe(true);
    expect(isPortrait(0.85)).toBe(false);
  });

  it('orbits, eases back and follows', () => {
    closeVec(orbitPosition(v(0, 0, 0), 0.5, -0.15, 20), v(9.4808, -2.9888, 17.3546));
    close(easeBackOffset(0.85, 0.5), 0.28294);
    close(easeBackOffset(0.85, 1.0), 0.09418);
    close(followFactor(6.8, 1 / 60), 0.10715);
    expect(followRate(true, false)).toBe(6.8);
    expect(followRate(false, false)).toBe(7.5);
    expect(followRate(false, true)).toBe(7.5);
  });

  it('keeps a finger within its limits', () => {
    const far = brushOrbitDrag(0, 0, -1000, 1000);
    close(far.yaw, 0.85);
    close(far.pitch, 0.45);
    const near = brushOrbitDrag(0, 0, 100, -100);
    close(near.yaw, -0.55);
    close(near.pitch, -0.35);
    const hubFar = hubOrbitDrag(0, 0.34, -1000, 1000);
    close(hubFar.yaw, 0.85);
    close(hubFar.pitch, 0.82);
    const hubLow = hubOrbitDrag(0, 0.34, 1000, -1000);
    close(hubLow.yaw, -0.85);
    close(hubLow.pitch, 0.18);
    const hubStep = hubOrbitDrag(0, 0.34, 20, 20);
    close(hubStep.yaw, -0.11);
    close(hubStep.pitch, 0.41);
    close(arrivalOrbitDrag(0, -1000), 0.75);
    close(arrivalOrbitDrag(0, 100), -0.5);
  });
});

describe('the other screens', () => {
  it('frames Home', () => {
    const portrait = hubCamera(HUB_REST_YAW, HUB_REST_PITCH, true);
    closeVec(portrait.pos, v(32, 16.6842, 58.8079));
    closeVec(portrait.look, v(32, 3.2, 14.6));
    const landscape = hubCamera(0, 0.34, false);
    closeVec(landscape.pos, v(32, 8.7367, 36.3406));
    closeVec(landscape.look, v(32, 2.3, 14.6));
    // a held phone's tilt turns it a little
    closeVec(hubCamera(0, 0.34, false, 1, 1).pos, orbitPosition(HUB_CENTER, 0.085, 0.292, 22));
    // the web's own fit backs off along the same line
    closeVec(hubCamera(0, 0.34, false, 0, 0, 1.5).pos, orbitPosition(HUB_CENTER, 0, 0.34, 33));
  });

  it('shows the whole arch on an upright screen, with a little air at each side', () => {
    const arch = buildCompanionArchGroup(new EnamelBiophysicsMaterial().material);
    arch.group.updateMatrixWorld(true);
    const points: THREE.Vector3[] = [];
    arch.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const at = o.geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld));
    });
    // phones of 360x640, 390x844 and 412x892, a tablet and a narrow window
    for (const aspect of [360 / 640, 390 / 844, 412 / 892, 768 / 1024, 700 / 900]) {
      const pose = hubCamera(HUB_REST_YAW, HUB_REST_PITCH, true, 0, 0, 1, aspect);
      const camera = new THREE.PerspectiveCamera(fovDeg(aspect), aspect, 0.1, 500);
      camera.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
      camera.lookAt(pose.look.x, pose.look.y, pose.look.z);
      camera.updateMatrixWorld(true);
      const widest = Math.max(...points.map((p) => Math.abs(p.clone().project(camera).x)));
      expect(widest, `aspect ${aspect.toFixed(3)}`).toBeLessThanOrEqual(1 - 2 * HUB_SIDE_AIR + 1e-4);
      expect(widest, `aspect ${aspect.toFixed(3)}`).toBeGreaterThan(1 - 2 * HUB_SIDE_AIR - 0.015);
    }
  });

  it('frames each arrival beat', () => {
    const rows: Array<[number, boolean, Vec3, Vec3]> = [
      [0, true, v(32, 143.8, 36), v(32, 141.8, 16)],
      [0, false, v(32, 148.4, 31.5), v(32, 146.2, 16)],
      [1, true, v(32, 141.6, 39.7), v(32, 139.6, 18.2)],
      [1, false, v(32, 145.4, 33.2), v(32, 143.2, 18.2)],
      [2, true, v(32, 144.4, 33.5), v(32, 142.6, 16)],
      [2, false, v(32, 148.2, 29.5), v(32, 146.5, 16)],
      [3, true, v(32, 98.5, 90), v(32, 91.5, 16)],
      [3, false, v(32, 109, 64), v(32, 103.5, 16)],
    ];
    for (const [beat, portrait, pos, look] of rows) {
      const pose = arrivalCamera(beat, 0, portrait);
      closeVec(pose.pos, pos, `beat ${beat} ${portrait ? 'portrait' : 'landscape'} pos`);
      closeVec(pose.look, look, `beat ${beat} ${portrait ? 'portrait' : 'landscape'} look`);
    }
    // the hardness line-up only slides sideways when turned
    closeVec(arrivalCamera(1, 0.5, true).pos, v(36.6384, 141.6, 37.068));
  });

  it("aims arrival at its subject and fills the space between the browser's panels", () => {
    const fov = fovDeg(9 / 20);
    const tan = Math.tan((fov * Math.PI) / 360);
    const middles = [148, 146.9, 148, 110];
    const tall = [5.4, 8, 6.8, 36];
    for (const portrait of [true, false]) {
      for (const beat of [0, 1, 2, 3]) {
        const app = arrivalCamera(beat, 0.3, portrait);
        for (const band of [0.3, 0.45, 0.6, 0.75]) {
          const { pos, look } = arrivalCameraInBand(beat, 0.3, portrait, band, fov);
          closeVec(look, v(32, middles[beat], 16));
          // from the same side as the app sees it
          const away = Math.hypot(pos.x - look.x, pos.y - look.y, pos.z - look.z);
          const appAway = Math.hypot(app.pos.x - look.x, app.pos.y - look.y, app.pos.z - look.z);
          expect((pos.x - look.x) / away).toBeCloseTo((app.pos.x - look.x) / appAway, 6);
          // never taller than the free band, and upright nearer than the app where there is room
          expect(tall[beat] / (2 * away * tan)).toBeLessThanOrEqual(0.9 * band + 1e-9);
          if (!portrait) expect(away).toBeGreaterThanOrEqual(appAway - 1e-9);
          if (portrait && band >= 0.6) expect(away / appAway).toBeCloseTo([0.7, 1, 0.68, 0.86][beat], 1);
        }
      }
    }
  });

  it('comes nearer on a tablet, until the subject is as wide in the picture as on a phone', () => {
    // [aspect, beat, distance], the same rows as BrushCameraTests.swift
    const rows: [number, number, number][] = [
      [0.46, 0, 14.3054],
      [0.46, 1, 24.2854],
      [0.46, 2, 12.1492],
      [0.46, 3, 64.4039],
      [0.625, 0, 12.2685],
      [0.625, 1, 20.8275],
      [0.625, 2, 10.4193],
      [0.625, 3, 55.2338],
      [0.75, 0, 11.585],
      [0.75, 1, 19.6671],
      [0.75, 2, 10.6559],
      [0.75, 3, 56.4138],
    ];
    for (const [aspect, beat, away] of rows) {
      const { pos, look } = arrivalCameraInBand(beat, 0, true, 0.75, fovDeg(aspect), aspect);
      expect(Math.hypot(pos.x - look.x, pos.y - look.y, pos.z - look.z)).toBeCloseTo(away, 3);
    }
  });

  it('keeps the Star Dock gem ahead of both wings through zoom, then rejoins the normal camera', () => {
    const dock = (w: number, h: number, zoom: number) =>
      stageCamera(10, 25.18, w < h, 64, 32, zoom, 'prism_vault', w / h, h);
    // Same samples as BrushCameraTests.swift, including a frame mid-zoom.
    closeVec(dock(320, 568, 1).pos, v(10, 10.18, 34.87720));
    closeVec(dock(390, 844, 1.5).pos, v(10, 7.55, 31.80316));
    closeVec(dock(844, 390, 2).pos, v(10, 5.5, 31.26913));
    for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [844, 390], [568, 320], [768, 600], [1280, 720]]) {
      const upright = w < h;
      let last = Infinity;
      for (const zoom of [1, 1.25, 1.5, 1.75, 2]) {
        const { pos, look } = dock(w, h, zoom);
        expect(pos.x).toBe(look.x);
        close((pos.y - look.y) / (pos.z - look.z), upright ? 6.43 / 9.18 : 5.52 / 10.38);
        expect(pos.z).toBeLessThan(last);
        last = pos.z;
        const cam = new PerspectiveCamera(fovDeg(w / h), w / h);
        cam.position.set(pos.x, pos.y, pos.z);
        cam.lookAt(look.x, look.y, look.z);
        cam.updateMatrixWorld();
        const row = (y: number, z: number) => (1 - new Vector3(10, y, z).project(cam).y) / 2;
        expect(row(2.7, 20)).toBeGreaterThan(0.19);
        expect(row(1.4, 20) + 0.12).toBeLessThan(row(1.5, 25.18));
        expect(row(0.18, 25.45)).toBeLessThan(0.81);
        for (const [x, z] of [[10, 14], [17.2, 14], [18, 25.18], [32, 14]]) {
          expect(stageCamera(x, z, upright, 64, 32, zoom, 'prism_vault', w / h, h))
            .toEqual(stageCamera(x, z, upright, 64, 32, zoom));
        }
      }
    }
  });

  it('keeps both last Star Dock fragments on tall phones while approaching at 2×', () => {
    const dock = (w: number, h: number, z: number, zoom: number) =>
      stageCamera(10, z, true, 64, 32, zoom, 'prism_vault', w / h, h);
    closeVec(dock(390, 844, 20.58, 2).pos, v(10, 6.468052, 28.277679));
    for (const [w, h] of [[390, 844], [360, 820], [360, 720], [320, 568]]) {
      const fov = fovDeg(w / h);
      for (const zoom of [1, 1.25, 1.5, 1.75, 2]) {
        const { pos, look } = dock(w, h, 20.58, zoom);
        const camera = new PerspectiveCamera(fov, w / h);
        camera.position.set(pos.x, pos.y, pos.z);
        camera.lookAt(look.x, look.y, look.z);
        camera.updateMatrixWorld();
        // Outer cell on each side, just above the height of the enamel.
        for (const x of [7.375, 12.625]) {
          const screen = new Vector3(x, 1.45, 19.375).project(camera);
          expect((1 - Math.abs(screen.x)) * w / 2).toBeGreaterThan(10);
        }
        // No reversal or jump when the lane rejoins the normal camera.
        let previous = dock(w, h, 14, zoom).pos.z;
        for (let i = 1; i <= 100; i++) {
          const next = dock(w, h, 14 + i / 10, zoom).pos.z;
          expect(next - previous).toBeGreaterThan(0);
          expect(next - previous).toBeLessThan(0.21);
          previous = next;
        }
      }
    }
  });

  it('holds the first Baltimore lock and gem between the controls through the zoom and releases without reversing', () => {
    const pier = (w: number, h: number, z: number, zoom: number) =>
      stageCamera(9, z, w < h, 64, 32, zoom, 'lantern_canals', w / h, h);
    closeVec(pier(844, 390, 8.94, 1).pos, v(9.802222, 9.2, 15.45));
    closeVec(pier(844, 390, 7.4, 2).pos, v(9.802222, 8.45, 15.044651));
    closeVec(pier(390, 844, 7.4, 2).pos, v(11.4, 9.217203, 22.307873));
    for (const [w, h] of [[844, 390], [568, 320], [390, 844], [360, 820], [320, 568], [768, 1024], [768, 600], [840, 820], [1280, 720]]) {
      let last = Infinity;
      for (const zoom of [1, 1.25, 1.5, 1.75, 2]) {
        const { pos, look } = pier(w, h, 7.4, zoom);
        expect(pos.z).toBeLessThan(last);
        last = pos.z;
        const camera = new PerspectiveCamera(fovDeg(w / h), w / h);
        camera.position.set(pos.x, pos.y, pos.z);
        camera.lookAt(look.x, look.y, look.z);
        camera.updateMatrixWorld();
        // Outside wing, east face of the gem, low edge of the crossing.
        const wing = new Vector3(7.55, 1.7, 6.5).project(camera);
        const gem = new Vector3(15.65, 2.5, 7.65).project(camera);
        const bar = new Vector3(10, 0.4, 12.12).project(camera);
        expect((1 + wing.x) * w / 2).toBeGreaterThan(8);
        expect((1 - wing.y) * h / 2).toBeGreaterThan(81);
        expect((1 - gem.x) * w / 2).toBeGreaterThan(8);
        expect((1 + bar.y) * h / 2).toBeGreaterThan(h < 500 ? 14 : 54);
        let previous = pos.z;
        for (let i = 1; i <= 146; i++) {
          const next = pier(w, h, 7.4 + i / 10, zoom).pos.z;
          expect(next - previous).toBeGreaterThanOrEqual(-TOL);
          expect(next - previous).toBeLessThanOrEqual(0.1 + TOL);
          previous = next;
        }
      }
    }
  });

  it('keeps the first lock in view all the way to the College Wharf helper', () => {
    const pier = (w: number, h: number, x: number, z: number, zoom: number) =>
      stageCamera(x, z, isPortrait(w / h), 64, 32, zoom, 'lantern_canals', w / h, h);
    closeVec(pier(844, 390, 15, 7.5, 2).pos, v(12.543335, 9.777273, 15.506723));
    closeVec(pier(390, 844, 15, 7.5, 2).pos, v(12.543335, 8.856551, 22.760995));
    for (const [w, h] of [[844, 390], [568, 320], [390, 844], [320, 812], [320, 568], [768, 1024], [800, 820], [1280, 720]]) {
      const camera = new PerspectiveCamera(fovDeg(w / h), w / h);
      let last = Infinity;
      for (const zoom of [1, 1.25, 1.5, 1.75, 2]) {
        const gem = pier(w, h, 15, 7.5, zoom);
        expect(gem.pos.z).toBeLessThan(last);
        last = gem.pos.z;
        let previous = pier(w, h, 9, 7.4, zoom).pos.x;
        for (let i = 1; i <= 36; i++) {
          const x = 9 + i / 4;
          const z = 7.4 + (x - 9) / 60;
          const { pos, look } = pier(w, h, x, z, zoom);
          // Pan smoothly past the helper and resume normal follow in the next zone.
          expect(pos.x - previous).toBeGreaterThanOrEqual(-TOL);
          expect(pos.x - previous).toBeLessThan(0.65);
          previous = pos.x;
          if (x > 15) continue;
          camera.position.set(pos.x, pos.y, pos.z);
          camera.lookAt(look.x, look.y, look.z);
          camera.updateMatrixWorld();
          // Low near corners of the pulsing cord, then the opposite wing on the hill.
          for (const end of [9.3, 10.7]) {
            const bar = new Vector3(end, 0.18, 12.18).project(camera);
            expect((1 - Math.abs(bar.x)) * w / 2).toBeGreaterThan(8);
            expect((1 + bar.y) * h / 2).toBeGreaterThan(8);
          }
          const wing = new Vector3(x + 1.45, 2.4, z + 0.2).project(camera);
          expect((1 - wing.x) * w / 2).toBeGreaterThan(5);
        }
        expect(previous).toBeCloseTo(18);
      }
    }
  });

  it('frames the landing and both wings on both vault approaches and at each reef gap', () => {
    for (const [w, h] of [[390, 844], [320, 812], [568, 320], [844, 390], [1280, 720]]) {
      const camera = new PerspectiveCamera(fovDeg(w / h), w / h);
      const clearance = (point: Vector3) => (1 - Math.abs(point.project(camera).x)) * w / 2;
      for (const zoom of [1, 1.5, 2]) for (const dir of [-1, 1]) for (const z of [10, 22]) {
        for (const [host, center] of [['geyser_reef', 32 + dir * 10.7], ['prism_vault', z === 10 ? 19 : 45]] as const) {
          const x = center - dir * 3.4;
          const { pos, look } = stageCamera(x, z, isPortrait(w / h), 64, 32, zoom, host, w / h, h);
          expect(pos.x).toBe(look.x);
          expect(pos.z).toBeGreaterThan(look.z);
          camera.position.set(pos.x, pos.y, pos.z);
          camera.lookAt(look.x, look.y, look.z);
          camera.updateMatrixWorld();
          // The outer edge of the landing ring and the opposite wing just inside zip range.
          expect(clearance(new Vector3(center + dir * 2.34, 0.35, z))).toBeGreaterThan(5);
          expect(clearance(new Vector3(x - dir * 1.55, 1.35, z + 0.1))).toBeGreaterThan(5);
          if (host === 'geyser_reef' && zoom === 2 && w === 390 && dir < 0 && z === 22) closeVec(pos, v(22.65, 13.129600, 30.788507));
          if (host === 'geyser_reef' && zoom === 2 && w === 568 && dir > 0 && z === 10) closeVec(pos, v(41, 4.859835, 16.885342));
        }
      }
    }
  });

  it('follows the vault wings out of each gate and settles over the drop without steering', () => {
    for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
      expect(vaultPanCatchUp(10, 25.18, dt)).toBe(0);
      expect(vaultPanCatchUp(38, 16, dt)).toBe(0);
      for (const [x, z] of [[17.2, 10], [20.8, 10], [43.2, 22], [46.8, 22]]) {
        close(vaultPanCatchUp(x, z, dt), followFactor(18, dt));
      }
    }
    for (const [w, h, distance] of [[844, 390, 18 + 1.5 * 40 / 110], [390, 844, 15],
      [320, 812, 15], [768, 1024, 16.265625], [320, 568, 16.5]]) {
      for (const zoom of [1, 1.5, 2]) for (const z of [12.55, 14.2, 16, 17.8, 19.45]) {
        const { pos, look } = stageCamera(38, z, w < h, 64, 32, zoom, 'prism_vault', w / h, h);
        close(pos.x, 38);
        close(look.x, 38);
        close((pos.y - look.y) / (pos.z - look.z), w < h ? 6.43 / 9.18 : 5.52 / 10.38);
        close(Math.hypot(pos.y - look.y, pos.z - look.z), distance - 1.8 * (zoom - 1));
      }
    }
  });

  it('keeps the moving ship in frame past College Wharf and back without losing the lock', () => {
    for (const [w, h] of [[390, 844], [320, 812], [768, 1024]]) {
      const camera = new PerspectiveCamera(fovDeg(w / h), w / h);
      for (const zoom of [1, 1.25, 1.5, 1.75, 2]) for (const fps of [30, 60, 120]) {
        const at = (x: number) => stageCamera(x, 7.4, true, 64, 32, zoom, 'lantern_canals', w / h, h);
        const dt = 1 / fps, glide = followFactor(followRate(false, false), dt);
        const rig = at(9);
        let margin = Infinity, lock = Infinity;
        const clearance = (point: Vector3) => (1 - Math.abs(point.project(camera).x)) * w / 2;
        // Cross both hills at full stick speed. A static pose misses the lag during the descent.
        for (let i = 1; i <= 3 * fps; i++) {
          const x = 9 + 9.2 * (1.5 - Math.abs(i * dt - 1.5));
          const goal = at(x);
          const extra = canalPanCatchUp(goal.look.z, zoom, dt);
          for (const key of ['pos', 'look'] as const) {
            for (const axis of ['x', 'y', 'z'] as const) rig[key][axis] += (goal[key][axis] - rig[key][axis]) * glide;
            rig[key].x += (goal[key].x - rig[key].x) * extra;
          }
          const { pos, look } = rig;
          camera.position.set(pos.x, pos.y, pos.z);
          camera.lookAt(look.x, look.y, look.z);
          camera.updateMatrixWorld();
          margin = Math.min(margin, clearance(new Vector3(x - 1.25, 2.1, 7.6)), clearance(new Vector3(x + 1.25, 2.1, 7.6)));
          if (i * dt <= 1.5 && x <= 15) lock = Math.min(lock, clearance(new Vector3(9.3, 0.18, 12.18)));
          if (w === 390 && zoom === 2 && fps === 60 && i === 90) closeVec(pos, v(22.375428, 6.193586, 14.781761));
        }
        expect(margin).toBeGreaterThan(w === 320 ? 2 : 12);
        expect(lock).toBeGreaterThan(8);
      }
    }
    expect(canalPanCatchUp(7, 1, 1 / 60)).toBe(0);
    expect(canalPanCatchUp(16, 2, 1 / 60)).toBe(0);
  });

  it('keeps the normal sweep in view while steering south after landing', () => {
    // Same rows in BrushCameraTests. Touch, keys and a portrait thumb deck.
    for (const [w, h, bottom] of [[844, 390, 390], [1280, 720, 666], [390, 844, 750]]) {
      const aspect = w / h;
      const camera = new PerspectiveCamera(fovDeg(aspect), aspect);
      for (const host of ['lantern_canals', 'prism_vault', 'geyser_reef']) {
        for (const zoom of [1, 2]) for (const fps of [30, 60, 120]) {
          const at = (z: number) => stageCamera(38, z, isPortrait(aspect), 64, 32, zoom, host, aspect, h, bottom);
          const rig = at(17.8);
          const glide = followFactor(followRate(false, false), 1 / fps);
          let lowest = 0;
          for (let i = 0; i <= fps; i++) {
            const z = Math.min(26.35, 17.8 + i * 9.2 / fps);
            const goal = at(z);
            rig.pos.z += (goal.pos.z - rig.pos.z) * glide;
            rig.look.z += (goal.look.z - rig.look.z) * glide;
            fitHydraFrame(rig.pos, rig.look, z, 0.77, aspect, h, bottom);
            camera.position.set(rig.pos.x, rig.pos.y, rig.pos.z);
            camera.lookAt(rig.look.x, rig.look.y, rig.look.z);
            camera.updateMatrixWorld();
            const point = new Vector3(38, 0.39, z + 1.75).project(camera);
            lowest = Math.max(lowest, h * (1 - point.y) / 2);
          }
          expect(lowest).toBeLessThanOrEqual(bottom - 8 + 1e-6);
          const fitted = rig.pos.z;
          fitHydraFrame(rig.pos, rig.look, 26.35, 0.77, aspect, h, bottom);
          expect(rig.pos.z).toBeCloseTo(fitted, 9);
        }
      }
    }
    const shift = (y: number, overdrive = false) => {
      const { pos, look } = stageCamera(38, 17.8, false, 64, 32, 2);
      const start = pos.z;
      fitHydraFrame(pos, look, 17.8, y, 844 / 390, 390, 390, overdrive);
      return pos.z - start;
    };
    expect(shift(0.77)).toBeCloseTo(0.1919892224, 9);
    expect(shift(0.77, true)).toBeCloseTo(0.6294892224, 9);
    expect(shift(1.77)).toBe(0);
  });

  it('clears both the scoreboard and the full sweep on the steepest HYDRA-II hills', () => {
    // See testFoilClearance in Swift. Simulate the lag on either side of a crest.
    for (const [w, h, top, bottom] of [[844, 390, 81, 390], [568, 320, 81, 320],
      [1280, 720, 193, 666], [390, 844, 81, 750]]) {
      const aspect = w / h;
      const camera = new PerspectiveCamera(fovDeg(aspect), aspect);
      for (const host of ['geyser_reef', 'prism_vault', 'lantern_canals']) {
        for (const zoom of [1, 1.5, 2]) for (const lag of [-1.2, 0, 1.2]) {
          for (const overdrive of [false, true]) {
            const { pos, look } = stageCamera(30, 22 + lag, isPortrait(aspect), 64, 32, zoom, host, aspect, h, bottom);
            const pitch = (pos.y - look.y) / (pos.z - look.z);
            fitHydraFrame(pos, look, 22, 2.87, aspect, h, bottom, overdrive, top);
            expect((pos.y - look.y) / (pos.z - look.z)).toBeCloseTo(pitch, 10);
            camera.position.set(pos.x, pos.y, pos.z);
            camera.lookAt(look.x, look.y, look.z);
            camera.updateMatrixWorld();
            const row = (y: number, z: number) => h * (1 - new Vector3(30, y, z).project(camera).y) / 2;
            expect(row(2.87 + 0.62, 22 - 1.73)).toBeGreaterThanOrEqual(top + 6 - 1e-6);
            expect(row(2.87 - 0.38, 22 + (overdrive ? 2.1875 : 1.75))).toBeLessThanOrEqual(bottom - 8 + 1e-6);
            const fitted = { ...pos };
            fitHydraFrame(pos, look, 22, 2.87, aspect, h, bottom, overdrive, top);
            closeVec(pos, fitted);
          }
        }
      }
    }
  });

  it('keeps the brush tip and foils on screen through each vertical zip at both zooms', () => {
    const aspect = 844 / 390;
    const camera = new PerspectiveCamera(fovDeg(aspect), aspect);
    for (const [x, center] of [[10, 12], [25, 21], [54, 20], [39, 11], [38, 16]]) {
      const host = x === 38 ? 'prism_vault' : 'lantern_canals';
      for (const zoom of [1, 2]) for (const fps of [30, 60, 120]) for (const dir of [-1, 1]) {
        const at = (z: number) => stageCamera(x, z, false, 64, 32, zoom, host, aspect, 390);
        const dt = 1 / fps, glide = followFactor(followRate(false, false), dt);
        const from = { x, z: center - 3.4 * dir }, to = { x, z: center + 1.8 * dir };
        const zip = { from, to, elapsed: 0, duration: FLOSS_ZIP_DURATION_SEC };
        const rig = at(from.z);
        let clearance = 1;
        while (zip.elapsed < zip.duration) {
          const { pos: { z }, done } = stepCapillaryZip(zip, dt);
          const goal = at(z);
          for (const key of ['pos', 'look'] as const) {
            for (const axis of ['x', 'y', 'z'] as const) rig[key][axis] += (goal[key][axis] - rig[key][axis]) * glide;
          }
          const move = done ? 0 : lockFollowZ(zip, z, rig.look.z, goal.look.z, dt);
          rig.pos.z += move;
          rig.look.z += move;
          camera.position.set(rig.pos.x, rig.pos.y, rig.pos.z);
          camera.lookAt(rig.look.x, rig.look.y, rig.look.z);
          camera.updateMatrixWorld();
          const bow = new Vector3(x, 0.15, z + 1.24 * dir).project(camera);
          const wing = new Vector3(x, 1.2, z - dir).project(camera);
          clearance = Math.min(clearance, 1 - Math.abs(bow.y), 1 - Math.abs(wing.y));
        }
        expect(clearance, [host, x, zoom, fps, dir].join('/')).toBeGreaterThan(0);
      }
    }
    const zip = { from: { x: 15, z: 11 }, to: { x: 21, z: 10 }, elapsed: 0.11, duration: 0.22 };
    expect(lockFollowZ(zip, 10.5, 8, 10, 1 / 60)).toBe(0);
    zip.to = { x: 15, z: 17 };
    expect(lockFollowZ(zip, 14, 8, 10, 0)).toBe(0);
    expect(lockFollowZ(zip, 14, 8, 10, 1 / 60)).toBeCloseTo(2.675 * (1 - Math.exp(-95 / 60)), 10);
  });

  it('looks over the canal banks at one fixed pitch through both zooms and both zip directions', () => {
    const canal = (z: number, zoom: number, upright = false) => stageCamera(9, z, upright, 64, 32, zoom, 'lantern_canals', 844 / 390, 390);
    closeVec(canal(7.4, 1).pos, v(9.80222, 9.2, 15.45));
    closeVec(canal(7.4, 1).look, v(9.80222, 0.6, 8.05));
    for (const zoom of [1, 1.5, 2]) {
      for (const z of [5.65, 12, 21, 26.35]) {
        const { pos, look } = canal(z, zoom);
        expect(pos.x).toBe(look.x);
        expect(pos.z).toBeGreaterThan(look.z);
        expect((pos.y - look.y) / (pos.z - look.z)).toBeCloseTo(8.6 / 7.4, 8);
        if (z <= 21 && (zoom === 1 || z >= 18)) {
          // The upper canal only gets extra room in portrait close-ups.
          expect(stageCamera(18, z, true, 64, 32, zoom, 'lantern_canals', 390 / 844, 844))
            .toEqual(stageCamera(18, z, true, 64, 32, zoom));
        }
      }
    }
  });

  it('keeps the stern above the portrait controls without rushing past the last canal locks', () => {
    const pose = (x: number, z: number, zoom: number, w: number, h: number, deck: number) =>
      stageCamera(x, z, true, 64, 32, zoom, 'lantern_canals', w / h, h, deck);
    closeVec(pose(3.65, 26.35, 1, 320, 568, 474).pos, v(4.71690, 7.03, 32.26350));
    closeVec(pose(3.65, 26.35, 2, 390, 844, 750).pos, v(3.65, 4.61875, 30.08284));
    for (const [w, h, deck] of [[320, 568, 448], [390, 844, 750], [390, 844, 575], [768, 1024, 876], [768, 1024, 778]]) {
      for (const zoom of [1, 1.5, 2]) {
        const { pos, look } = pose(3.65, 26.35, zoom, w, h, deck);
        const cam = new PerspectiveCamera(fovDeg(w / h), w / h);
        cam.position.set(pos.x, pos.y, pos.z);
        cam.lookAt(look.x, look.y, look.z);
        cam.updateMatrixWorld();
        // The low stern at the south wall, including the full 1.24 unit overhang.
        const tip = new Vector3(3.65, 0.15, 26.35 + 1.24).project(cam);
        expect((1 - tip.y) * h / 2).toBeLessThanOrEqual(deck + TOL);
        close(pos.x + pose(60.35, 26.35, zoom, w, h, deck).pos.x, 64);
        close((pos.y - look.y) / (pos.z - look.z), 6.43 / 9.18);
        // At most 0.25 extra over 5.95 units, eased with peak slope 1.5.
        const pace = deck < 0.77 * h && zoom === 2 ? 1 + 1.5 * 0.25 / 5.95 : 1;
        let last = pose(25, 20, zoom, w, h, deck).pos.z;
        for (let i = 1; i <= 127; ++i) {
          const next = pose(25, 20 + i * 0.05, zoom, w, h, deck).pos.z;
          expect(next - last).toBeGreaterThanOrEqual(-TOL);
          expect(next - last).toBeLessThanOrEqual(0.05 * pace + TOL);
          last = next;
        }
      }
    }
  });

  it('eases into both canal banks and keeps the camera clear of the controls', () => {
    const eye = (x: number, z: number, zoom: number, w: number, h: number) =>
      stageCamera(x, z, false, 64, 32, zoom, 'lantern_canals', w / h, h).pos;
    closeVec(eye(3.65, 5.65, 1, 568, 320), v(6.90059, 9.2, 14.45));
    closeVec(eye(3.65, 5.65, 2, 844, 390), v(5.939027, 5.975, 10.64489));
    closeVec(eye(60.35, 26.35, 2, 1024, 768), v(58.912395, 5.975, 30.22917));
    for (const zoom of [1, 1.5, 2]) {
      let previous = eye(3.65, 16, zoom, 844, 390).x;
      for (let x = 3.75; x <= 14; x += 0.1) {
        const west = eye(x, 16, zoom, 844, 390).x;
        const east = eye(64 - x, 16, zoom, 844, 390).x;
        close(west + east, 64);
        expect(west).toBeGreaterThanOrEqual(previous);
        expect(west - previous).toBeLessThanOrEqual(0.1 + TOL);
        previous = west;
      }
      expect(eye(14, 16, zoom, 844, 390).x).toBe(14);
    }
  });

  it('frames a city stage and circles it on the score screen', () => {
    const upright = stageCamera(10, 16, true);
    closeVec(upright.pos, v(10, 7.03, 24.18));
    closeVec(upright.look, v(10, 0.6, 15));
    // upright: 35 degrees down, 11.2 from the look point
    const away = (p: { pos: Vec3; look: Vec3 }) => [p.pos.y - p.look.y, p.pos.z - p.look.z];
    const [uy, uz] = away(upright);
    expect(Math.abs(Math.hypot(uy, uz) - 11.2)).toBeLessThan(0.01);
    expect((Math.atan2(uy, uz) * 180) / Math.PI).toBeCloseTo(35, 1);
    // upright, the camera stops 10.4 from the north edge, 9.6 from the south edge and 4.8 from the sides
    closeVec(stageCamera(10, 5.65, true).look, v(10, 0.6, 9.4));
    closeVec(stageCamera(10, 26.35, true).look, v(10, 0.6, 21.4));
    closeVec(stageCamera(2.65, 16, true).pos, v(4.8, 7.03, 24.18));
    closeVec(stageCamera(61.35, 16, true).pos, v(59.2, 7.03, 24.18));
    closeVec(stageCamera(30, 16, true, 32, 32).pos, v(27.2, 7.03, 24.18));
    // sideways it stops 7.2 from the sides and the south edge and the same distance north, looking 3 ahead
    closeVec(stageCamera(3.65, 16, false).look, v(7.2, 0.6, 13));
    closeVec(stageCamera(10, 26.35, false).look, v(10, 0.6, 21.8));
    closeVec(stageCamera(10, 2, false).look, v(10, 0.6, 7.4));
    // the 2x choice comes 1.6 times as near: as near as 2x was before 1x came 20% nearer
    expect(stageZoomNearness(1)).toBe(1);
    expect(stageZoomNearness(2)).toBeCloseTo(1.6, 10);
    expect(stageZoomNearness(0.5)).toBe(1);
    const near = stageCamera(10, 16, true, 64, 32, 2);
    closeVec(near.look, v(10, 0.6, 16 - 1 / 1.6));
    closeVec(near.pos, v(10, 0.6 + (7.03 - 0.6) / 1.6, 16 - 1 / 1.6 + (8.18 + 1) / 1.6));
    const [ny, nz] = away(near);
    expect(Math.hypot(ny, nz)).toBeCloseTo(7.0, 1);
    // closer, it stops the same share short of the tooth's own edges (4.5 of gum south, 2.5 at the sides)
    closeVec(stageCamera(10, 30, true, 64, 32, 2).look, v(10, 0.6, 32 - 4.5 - 5.1 / 1.6 - 1 / 1.6));
    closeVec(stageCamera(1, 16, true, 64, 32, 2).look, v(2.5 + 2.3 / 1.6, 0.6, 16 - 1 / 1.6));
    const sideways = stageCamera(10, 16, false);
    closeVec(sideways.pos, v(10, 6.12, 23.38));
    closeVec(sideways.look, v(10, 0.6, 13));
    // sideways: 28 degrees down, 11.75 from the look point
    const [sy, sz] = away(sideways);
    expect(Math.abs(Math.hypot(sy, sz) - 11.75)).toBeLessThan(0.01);
    expect((Math.atan2(sy, sz) * 180) / Math.PI).toBeCloseTo(28, 1);

    const report = reportCamera(64, 32, 0, false);
    closeVec(report.pos, v(32, 24, 38));
    closeVec(report.look, v(32, 0.5, 16));
    closeVec(reportCamera(64, 32, 10, false).pos, v(49.7869, 24, 3.053));
    // Reduce Motion holds one angle
    const still = v(36.3707, 24, 37.5615);
    closeVec(reportCamera(64, 32, 0, true).pos, still);
    closeVec(reportCamera(64, 32, 99, true).pos, still);
    // the web's own fit backs off keeping the angle
    closeVec(reportCamera(64, 32, 0, false, 2).pos, v(32, 47.5, 60));
  });
});

describe('browser only (no Swift twin)', () => {
  it('cycles the stage zoom 1x, 2x, 1x and eases to it, cutting under Reduce Motion', () => {
    expect(STAGE_ZOOM_LEVELS).toEqual([1, 2]);
    expect(nextStageZoom(1)).toBe(2);
    expect(nextStageZoom(2)).toBe(1);
    // anything the button does not know starts again at 1x
    expect(nextStageZoom(3)).toBe(1);
    expect(nextStageZoom(Number.NaN)).toBe(1);
    // the app's 12% a 60 Hz frame
    expect(easeStageZoom(1, 2, 1 / 60, false)).toBeCloseTo(1.12, 3);
    let shown = 1;
    for (let i = 0; i < 30; i++) shown = easeStageZoom(shown, 2, 1 / 60, false);
    expect(shown).toBeGreaterThan(1.9);
    expect(shown).toBeLessThan(2);
    expect(easeStageZoom(1.9995, 2, 1 / 60, false)).toBe(2);
    // Reduce Motion: there at once; the first frame (nothing shown yet) too
    expect(easeStageZoom(1, 2, 1 / 60, true)).toBe(2);
    expect(easeStageZoom(0, 2, 1 / 60, false)).toBe(2);
  });

  it('keeps its idle frame before any stage runs', () => {
    const idle = idleBrushCameraTarget(4.0);
    expect(idle.yaw).toBe(0);
    close(idle.pitch, 0.12);
    close(idle.distPortrait, 26.5);
    close(idle.distLandscape, 19.5);
    expect(idle.upperJaw.visible && idle.lowerJaw.visible).toBe(true);
    close(idle.upperJaw.offset.y, 2.08);
    close(idle.lowerJaw.offset.y, -1.92);
  });
});
