import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { finaleCamera3D } from '../src/config/finale3d';
import { cityFraming, finaleLens, heroShot } from '../src/config/finaleFraming';
import {
  TOUR,
  tourHandOver,
  tourLead,
  tourNotes,
  tourPlan,
  tourShare,
  tourShip,
  tourShot,
  tourSky,
  tourStill,
  tourStopTurn,
  type TourPlan,
  type TourShot,
} from '../src/config/finaleTour';
import { FINALE_TOURS } from '../src/config/finaleTourCities';
import { decodeKitSteps, type KitModel } from '../src/engine/render/models/modelFile';
import { keepInPicture } from '../src/engine/render/models/shipInPicture';
import { runNow } from '../src/engine/render/models/inSteps';
import { TOUR_SAMPLES_PATH, TOUR_SWIFT_PATH, samplesSwift, tourSwift } from '../scripts/finale-tour-native';

const KITS = ['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora'];
const kits: Map<string, KitModel>[] = KITS.map((name) => {
  const file = readFileSync(`src/assets/models/cities/${name}.mlk`);
  return runNow(decodeKitSteps(Uint8Array.from(file).buffer, name));
});
const PLANS = FINALE_TOURS.map(tourPlan);
/** A phone held upright, a tablet both ways, a computer, a phone held sideways. */
const SCREENS = [393 / 852, 0.625, 3 / 4, 4 / 3, 1.6, 852 / 393];
const RAD = Math.PI / 180;

/** The flight's camera with its hand-over, as the stage draws it. */
function shotAt(plan: TourPlan, t: number, aspect: number, still = false): TourShot {
  const lens = finaleLens(heroShot(finaleCamera3D(t, still), t, aspect, still), aspect * 1000, 1000, cityFraming(t, aspect, still));
  return tourHandOver(tourShot(plan, t, aspect, still), lens, tourShare(t, still));
}

function cameraAt(plan: TourPlan, t: number, aspect: number, still = false): THREE.PerspectiveCamera {
  const s = shotAt(plan, t, aspect, still);
  const cam = new THREE.PerspectiveCamera(s.fov, aspect, 0.1, 900);
  cam.position.set(...s.pos);
  cam.lookAt(...s.target);
  cam.rotateZ(s.roll * RAD);
  cam.updateMatrixWorld();
  return cam;
}

interface Standing {
  name: string;
  x: number;
  z: number;
  y: number;
  turn: number;
  size: number;
  /** Its box round the middle of its foot, in the world's size. */
  half: [number, number];
  middle: [number, number];
  tall: number;
}

function standing(i: number): Standing[] {
  const plan = PLANS[i];
  const place = (name: string, x: number, z: number, size: number, turn: number, y: number): Standing => {
    const m = kits[i].get(name);
    if (!m) throw new Error(`${KITS[i]} has no ${name}`);
    const { min, max } = m.near;
    return {
      name, x, z, y, turn, size,
      half: [((max[0] - min[0]) / 2) * size, ((max[2] - min[2]) / 2) * size],
      middle: [((max[0] + min[0]) / 2) * size, ((max[2] + min[2]) / 2) * size],
      tall: (max[1] - Math.max(0, min[1])) * size,
    };
  };
  return [
    ...plan.circles.map((c, k) => place(plan.city.stops[k].model, c.x, c.z, plan.city.stops[k].size, tourStopTurn(plan, k), plan.city.stops[k].y ?? 0)),
    ...plan.city.scenery.map(([name, x, z, size, turn, , y]) => place(name, x, z, size, turn, y)),
  ];
}

/** How far a place is from a model's box, seen from above (0 inside it). */
function gapTo(s: Standing, x: number, z: number): number {
  const c = Math.cos(s.turn * RAD);
  const n = Math.sin(s.turn * RAD);
  const dx = x - s.x;
  const dz = z - s.z;
  const lx = dx * c - dz * n - s.middle[0];
  const lz = dx * n + dz * c - s.middle[1];
  return Math.hypot(Math.max(0, Math.abs(lx) - s.half[0]), Math.max(0, Math.abs(lz) - s.half[1]));
}

/** The same, to the model's own shape within `reach` of height `y`: its box's corners are empty when it is round. */
function gapToShape(i: number, s: Standing, x: number, y: number, z: number, reach: number): number {
  const mesh = kits[i].get(s.name)?.near;
  if (!mesh) return 0;
  const c = Math.cos(s.turn * RAD);
  const n = Math.sin(s.turn * RAD);
  const foot = s.y - Math.max(0, mesh.min[1]) * s.size;
  let least = Infinity;
  for (let k = 0; k < mesh.positions.length; k += 3) {
    if (Math.abs(foot + mesh.positions[k + 1] * s.size - y) > reach) continue;
    const lx = mesh.positions[k] * s.size;
    const lz = mesh.positions[k + 2] * s.size;
    least = Math.min(least, Math.hypot(s.x + lx * c + lz * n - x, s.z - lx * n + lz * c - z));
  }
  return least;
}

const END = TOUR.handOver[1];

describe('the flight that opens a city’s ending', () => {
  it('goes most of the way round each landmark, and each the other way round', () => {
    expect(TOUR.sweepDeg).toBeGreaterThanOrEqual(230);
    for (const plan of PLANS) {
      expect(plan.circles).toHaveLength(4);
      expect(plan.start).toBeCloseTo(-tourLead(4), 9);
      expect(plan.start).toBeCloseTo(TOUR.arcsEnd - 4 * TOUR.perStop, 9);
      plan.circles.forEach((c, i) => {
        const next = plan.circles[i + 1];
        if (!next) return;
        expect(Math.hypot(next.x - c.x, next.z - c.z)).toBeCloseTo(c.radius + next.radius, 6);
        expect(next.way).toBe(-c.way);
      });
    }
  });

  it('swoops: it climbs and dives at least twice by more than three units', () => {
    for (const plan of PLANS) {
      let turns = 0;
      let from = shotAt(plan, plan.start, 1).pos[1];
      let extreme = from;
      let up = true;
      for (let t = plan.start; t < TOUR.arcsEnd; t += 0.05) {
        const y = shotAt(plan, t, 1).pos[1];
        if (up ? y > extreme : y < extreme) extreme = y;
        else if (Math.abs(y - extreme) > 0.4) {
          if (Math.abs(extreme - from) > 3) turns++;
          from = extreme;
          extreme = y;
          up = !up;
        }
      }
      expect(turns).toBeGreaterThanOrEqual(3);
    }
  });

  it('never jumps: the place, the way it faces and the lean all move smoothly', () => {
    const step = 1 / 60;
    const aim = (s: TourShot): THREE.Vector3 => new THREE.Vector3(...s.target).sub(new THREE.Vector3(...s.pos)).normalize();
    for (const plan of PLANS) for (const aspect of [SCREENS[0], 1.6]) {
      const most = { speed: 0, turn: 0, roll: 0, lens: 0 };
      let last: TourShot | null = null;
      for (let t = plan.start; t < END + 0.5; t += step) {
        const now = shotAt(plan, t, aspect);
        if (last) {
          most.speed = Math.max(most.speed, Math.hypot(now.pos[0] - last.pos[0], now.pos[1] - last.pos[1], now.pos[2] - last.pos[2]) / step);
          most.turn = Math.max(most.turn, aim(now).angleTo(aim(last)) / RAD / step);
          most.roll = Math.max(most.roll, Math.abs(now.roll - last.roll) / step);
          most.lens = Math.max(most.lens, Math.abs(now.fov - last.fov) / step);
        }
        last = now;
      }
      expect(most.speed).toBeLessThan(16);
      expect(most.turn).toBeLessThan(165);
      expect(most.roll).toBeLessThan(30);
      expect(most.lens).toBeLessThan(45);
    }
  });

  // Owner 2026-12-29: HYDRA-1 "constantly stuttering during ending sequences". It jumped three units and spun half
  // round in a few frames wherever one circle handed it to the next.
  it('the ship never jumps or spins: it crosses the picture smoothly from landmark to landmark', () => {
    const step = 1 / 60;
    for (const plan of PLANS) {
      let last: { x: number; y: number; vx: number; vy: number; heading: number } | null = null;
      for (let t = plan.start + 0.5; t < TOUR.arcsEnd - 1; t += step) {
        const ship = tourShip(plan, t);
        const cam = cameraAt(plan, t, SCREENS[0]);
        const p = new THREE.Vector3(...ship.pos);
        keepInPicture(p, cam, t);
        p.project(cam);
        // on a phone, in points
        const now = { x: p.x * 196, y: p.y * 426, vx: 0, vy: 0, heading: ship.heading };
        if (last) {
          now.vx = now.x - last.x;
          now.vy = now.y - last.y;
          const turned = ((((now.heading - last.heading) % 360) + 540) % 360) - 180;
          expect(Math.abs(turned), `turned at ${t.toFixed(2)}`).toBeLessThan(3);
          if (last.vx !== 0) expect(Math.hypot(now.vx - last.vx, now.vy - last.vy), `jolt at ${t.toFixed(2)}`).toBeLessThan(3);
        }
        last = now;
      }
    }
  });

  it('keeps clear of every building, and so does the ship', () => {
    PLANS.forEach((plan, i) => {
      const all = standing(i);
      const tooNear: string[] = [];
      for (let t = plan.start; t < END; t += 0.05) {
        for (const aspect of t < TOUR.handOver[0] ? [1] : SCREENS) {
          const { pos } = shotAt(plan, t, aspect);
          for (const s of all) if (gapTo(s, pos[0], pos[2]) <= 1.1) tooNear.push(`${s.name} at ${t.toFixed(2)}`);
        }
        if (t >= TOUR.handOver[0]) continue;
        const { pos } = tourShip(plan, t);
        for (const s of all) {
          if (gapTo(s, pos[0], pos[2]) <= 0.5 && gapToShape(i, s, ...pos, 1) <= 0.5) tooNear.push(`the ship, ${s.name} at ${t.toFixed(2)}`);
        }
      }
      expect(tooNear, KITS[i]).toEqual([]);
    });
  });

  it('stands no building in another', () => {
    PLANS.forEach((_, i) => {
      const all = standing(i);
      all.forEach((a, k) => all.slice(k + 1).forEach((b) => expect(gapTo(a, b.x, b.z), `${KITS[i]}: ${a.name} and ${b.name}`).toBeGreaterThan(0)));
    });
  });

  it('lights each building before the camera is beside it', () => {
    PLANS.forEach((plan) => {
      plan.circles.forEach((c, i) => {
        const on = c.x * plan.light[0] + c.z * plan.light[1] + plan.light[2];
        expect(on).toBeLessThan(plan.start + i * TOUR.perStop - 0.5);
      });
    });
  });

  it('hands over to the show exactly, with its own city out of the picture', () => {
    PLANS.forEach((plan, i) => {
      for (const aspect of SCREENS) {
        const s = shotAt(plan, END, aspect);
        const lens = finaleLens(heroShot(finaleCamera3D(END, false), END, aspect, false), aspect * 1000, 1000, cityFraming(END, aspect, false));
        s.pos.forEach((v, k) => expect(v).toBeCloseTo(lens.pos[k], 6));
        expect(s.fov).toBeCloseTo(lens.fov, 6);
        expect(s.roll).toBeCloseTo(0, 9);
        const cam = cameraAt(plan, END, aspect);
        const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        for (const m of standing(i)) {
          const box = new THREE.Box3();
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [-m.tall, m.tall]) {
            const lx = m.middle[0] + sx * m.half[0];
            const lz = m.middle[1] + sz * m.half[1];
            const c = Math.cos(m.turn * RAD);
            const n = Math.sin(m.turn * RAD);
            box.expandByPoint(new THREE.Vector3(m.x + lx * c + lz * n, m.y + y, m.z - lx * n + lz * c));
          }
          expect(view.intersectsBox(box), `${KITS[i]}: ${m.name} at ${aspect.toFixed(2)}`).toBe(false);
        }
      }
    });
  });

  it('stands still under Reduce Motion: two views of each landmark, with cuts', () => {
    for (const plan of PLANS) {
      const views = new Set<string>();
      for (let t = plan.start; t < TOUR.handOver[0]; t += 0.05) {
        const s = shotAt(plan, t, 1, true);
        expect(s.roll).toBe(0);
        views.add(s.pos.map((v) => v.toFixed(4)).join());
      }
      expect(views.size).toBe(8);
      expect(tourShare(TOUR.handOver[0], true)).toBe(0);
      expect(tourStill(plan, plan.start - 5)).toBe(tourStill(plan, plan.start));
    }
  });

  it('is heard until the show’s own music starts', () => {
    const notes = tourNotes(60, tourLead(4), false);
    expect(notes[0].t).toBeGreaterThanOrEqual(-tourLead(4));
    for (const n of notes) {
      expect(n.t).toBeLessThan(0);
      expect(n.t + n.dur).toBeLessThan(0.75);
      if (n.voice !== 'whoosh') expect(n.midi).toBeGreaterThan(40);
    }
    expect(tourNotes(60, tourLead(4), true).some((n) => n.voice === 'whoosh')).toBe(false);
    expect(tourSky(PLANS[0], PLANS[0].start)).toBeCloseTo(TOUR.sky[0], 9);
    expect(tourSky(PLANS[0], END)).toBe(-1);
  });
});

describe('the Apple app’s copy of the flight', () => {
  const read = (path: string): string => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  it('has the same cities, and moments of the flight to check itself against', () => {
    expect(read(TOUR_SWIFT_PATH), 'run npx vite-node scripts/finale-tour-native.ts --write').toBe(tourSwift());
    expect(read(TOUR_SAMPLES_PATH)).toBe(samplesSwift());
  });

  it('has the same numbers', () => {
    const swift = read('native-apple/Sources/MouthLifeCore/Config/FinaleTour.swift');
    const nums = (name: string): number[] => {
      const line = swift.match(new RegExp(`static let ${name}: [^=]+ = (.*)`));
      if (!line) throw new Error(`no ${name} in FinaleTour.swift`);
      return [...line[1].matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    };
    const { ship, sky, handOver, exit, exitY, fov, ...single } = TOUR;
    for (const [name, value] of Object.entries(single)) expect(nums(name), name).toEqual([value]);
    expect(nums('handOver')).toEqual([...handOver]);
    expect(nums('exit')).toEqual([...exit]);
    expect(nums('exitY')).toEqual([...exitY]);
    expect(nums('fov')).toEqual([...fov]);
    expect(nums('skyLevel')).toEqual([...sky]);
    expect(nums('ship')).toEqual([ship.ahead, ship.inward, ship.below, ship.scale, ship.lowest]);
  });
});

/** docs/scene-standard.md: every moment has one subject, in the middle of the free space and filling it. */
describe('the scene standard, in the flight', () => {
  it('each landmark is in the middle of the picture while the camera goes round it, and fills it', () => {
    PLANS.forEach((plan, i) => {
      const marks = standing(i).slice(0, 4);
      for (const aspect of SCREENS) marks.forEach((m, k) => {
        const from = k === 0 ? 0.05 : 0.36;
        for (let u = from; u <= 0.74; u += 0.05) {
          const t = plan.start + (k + u) * TOUR.perStop;
          if (t > TOUR.handOver[0]) break;
          const cam = cameraAt(plan, t, aspect);
          const centre = new THREE.Vector3(m.x, m.y + m.tall / 2, m.z).project(cam);
          const where = `${KITS[i]}: ${m.name} at ${t.toFixed(1)} on ${aspect.toFixed(2)}`;
          expect(Math.abs(centre.x), where).toBeLessThan(0.34);
          expect(Math.abs(centre.y), where).toBeLessThan(0.34);
          // at least a third of the picture's height, or of its width
          const dist = cam.position.distanceTo(new THREE.Vector3(m.x, m.y + m.tall / 2, m.z));
          const tall = m.tall / (2 * dist * Math.tan((cam.fov * RAD) / 2));
          const wide = (2 * Math.max(...m.half)) / (2 * dist * Math.tan((cam.fov * RAD) / 2) * aspect);
          expect(Math.max(tall, wide), where).toBeGreaterThan(0.33);
        }
      });
    });
  });

  it('between two landmarks a lit building is near the middle, but for a moment', () => {
    const longestGaps = PLANS.map((plan, i) => {
      const all = standing(i);
      return SCREENS.map((aspect) => {
        let gap = 0;
        let longest = 0;
        const step = 0.04;
        for (let t = plan.start; t < TOUR.handOver[0]; t += step) {
          const cam = cameraAt(plan, t, aspect);
          const near = all.some((m) => {
            const on = m.x * plan.light[0] + m.z * plan.light[1] + plan.light[2];
            const p = new THREE.Vector3(m.x, m.y + m.tall / 2, m.z);
            const ahead = p.clone().applyMatrix4(cam.matrixWorldInverse).z < 0;
            const dist = cam.position.distanceTo(p);
            const c = p.project(cam);
            // its own half width counts: a building beside the middle still covers it
            const half = Math.min(...m.half) / (dist * Math.tan((cam.fov * RAD) / 2) * aspect);
            return ahead && on < t && dist < 26 && Math.abs(c.x) - half < 0.4 && Math.abs(c.y) < 0.8;
          });
          gap = near ? 0 : gap + step;
          longest = Math.max(longest, gap);
        }
        return Number(longest.toFixed(2));
      });
    });
    expect(Math.max(...longestGaps.flat()), `seconds with nothing in the middle, by city and screen: ${JSON.stringify(longestGaps)}`).toBeLessThan(0.45);
  });
});
