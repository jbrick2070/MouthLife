import { describe, expect, it } from 'vitest';
import { FINALE_HOST_IDS, FINALE_TIMES } from '../src/config/cityFinale';
import { FINALE_TOURS } from '../src/config/finaleTourCities';
import { comfortVignetteTarget, FLIGHT_EDGE_FROM, flightVignetteTarget } from '../src/quest/cockpit/comfort';
import { BURSTS, PEAK, SIGN, TOOTH } from '../src/quest/finale/RideWorld';
import { CITY_RIDE, RIDE_COMFORT, RIDE_STILLS, RING_FLIGHT, RidePath, type RidePose } from '../src/quest/finale/ridePath';
import { CITY_RIDE_WITH_TOUR, VR_TOUR_LEAD, VR_TOUR_SLOTS, VR_TOUR_START, VR_TOUR_STILLS, vrTourPlaces } from '../src/quest/finale/vrTour';

const pose = (): RidePose => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 });
const DT = 1 / 120;

/** The worst speed, acceleration and turn rate anywhere on a route, measured from its positions. */
function worst(path: RidePath) {
  const out = { speed: 0, accel: 0, yawRate: 0, lowest: Infinity, backwards: 0 };
  const [a, b, c] = [pose(), pose(), pose()];
  for (let t = path.start + DT; t < path.duration - DT; t += DT) {
    path.at(t - DT, a);
    path.at(t, b);
    path.at(t + DT, c);
    out.speed = Math.max(out.speed, Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) / DT);
    out.accel = Math.max(out.accel, Math.hypot(c.x - 2 * b.x + a.x, c.y - 2 * b.y + a.y, c.z - 2 * b.z + a.z) / DT ** 2);
    out.yawRate = Math.max(out.yawRate, (Math.abs(c.yaw - b.yaw) / DT) * (180 / Math.PI));
    out.lowest = Math.min(out.lowest, b.y);
    out.backwards = Math.max(out.backwards, (c.z - b.z) / DT);
  }
  return out;
}

/** Transforms a world point into the seated rider's eye frame (forward > 0 is ahead, angles in degrees). */
function riderView(p: RidePose, world: { x: number; y: number; z: number }) {
  const dx = world.x - p.x;
  const dy = world.y - p.y;
  const dz = world.z - p.z;
  const forward = -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw);
  const right = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
  const up = dy;
  return {
    forward,
    right,
    up,
    horizDeg: (Math.atan2(Math.abs(right), forward) * 180) / Math.PI,
    vertDeg: (Math.atan2(Math.abs(up), forward) * 180) / Math.PI,
  };
}

describe('the VR ending ride', () => {
  const path = new RidePath(CITY_RIDE);

  it('stays inside every comfort limit from start to end', () => {
    const w = worst(path);
    expect(RIDE_COMFORT).toEqual({ maxSpeed: 12.5, maxAccel: 3.6, maxYawRate: 15, maxRingsPerSec: 3 });
    expect(w.speed, 'm/s').toBeLessThanOrEqual(RIDE_COMFORT.maxSpeed);
    expect(w.accel, 'm/s2').toBeLessThanOrEqual(RIDE_COMFORT.maxAccel);
    expect(w.yawRate, 'degrees/s').toBeLessThanOrEqual(RIDE_COMFORT.maxYawRate);
  });

  it('keeps above the water and never flies backwards', () => {
    const w = worst(path);
    expect(w.lowest).toBeGreaterThan(2);
    expect(w.backwards).toBeLessThan(0.05);
  });

  it('starts and ends at rest, and reports the speed it really has', () => {
    expect(path.at(0, pose()).speed).toBeCloseTo(0, 6);
    expect(path.at(path.duration, pose()).speed).toBeCloseTo(0, 6);
    const [a, b] = [path.at(12 - DT, pose()), path.at(12 + DT, pose())];
    expect(path.at(12, pose()).speed).toBeCloseTo(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (2 * DT), 3);
  });

  it('enters the rings when the shared show ends, and passes at most three a second', () => {
    expect(RING_FLIGHT.start).toBe(FINALE_TIMES.climbEnd);
    expect(path.duration).toBe(RING_FLIGHT.arrive);
    for (let t = RING_FLIGHT.start; t <= RING_FLIGHT.end; t += DT) {
      expect(path.at(t, pose()).speed / RING_FLIGHT.spacing).toBeLessThanOrEqual(RIDE_COMFORT.maxRingsPerSec);
    }
  });

  it('frames SIGN, TOOTH and PEAK inside the view from their RIDE_STILLS viewpoints', () => {
    // Still 2 (from 9 s, at 10 s): frames the city's SIGN wreath.
    const signPose = path.at(RIDE_STILLS[2].at, pose());
    const signView = riderView(signPose, SIGN);
    expect(signView.forward).toBeGreaterThan(15);
    expect(signView.horizDeg).toBeLessThan(20);
    expect(signView.vertDeg).toBeLessThan(25);

    // Still 3 (from 13.5 s, at 15.5 s): frames the hero TOOTH (base at TOOTH.y, crown ~TOOTH.y + TOOTH.scale * 0.6).
    const toothPose = path.at(RIDE_STILLS[3].at, pose());
    const toothView = riderView(toothPose, { x: TOOTH.x, y: TOOTH.y + TOOTH.scale * 0.35, z: TOOTH.z });
    expect(toothView.forward).toBeGreaterThan(15);
    expect(toothView.horizDeg).toBeLessThan(20);
    expect(toothView.vertDeg).toBeLessThan(25);

    // Still 4 (from 21.4 s, at 22 s): frames the crystal mountain PEAK (base y = -1 up to summit y = PEAK.y).
    const peakPose = path.at(RIDE_STILLS[4].at, pose());
    const peakMidView = riderView(peakPose, { x: PEAK.x, y: PEAK.y * 0.5, z: PEAK.z });
    const peakTopView = riderView(peakPose, PEAK);
    expect(peakMidView.forward).toBeGreaterThan(20);
    expect(peakMidView.horizDeg).toBeLessThan(20);
    expect(peakMidView.vertDeg).toBeLessThan(25);
    expect(peakTopView.horizDeg).toBeLessThan(20);
    expect(peakTopView.vertDeg).toBeLessThan(25);
  });

  it('opens every firework in BURSTS ahead of the rider inside the forward view', () => {
    expect(BURSTS.length).toBeGreaterThan(0);
    for (const burst of BURSTS) {
      const p = path.at(burst.t, pose());
      const v = riderView(p, burst);
      expect(v.forward, `burst at t=${burst.t}`).toBeGreaterThan(15);
      expect(v.horizDeg, `burst horiz deg at t=${burst.t}`).toBeLessThan(40);
      expect(v.vertDeg, `burst vert deg at t=${burst.t}`).toBeLessThan(40);
    }
  });

  it('refuses a route whose times run backwards', () => {
    expect(() => new RidePath([CITY_RIDE[1], CITY_RIDE[0]])).toThrow(/not later/);
  });
});

describe('the VR opening landmark tour flight (CITY_RIDE_WITH_TOUR)', () => {
  const tourPath = new RidePath(CITY_RIDE_WITH_TOUR);

  it('starts at -12.5 s (tourLead(4)) at rest, ends at 36 s at rest, and stays inside RIDE_COMFORT', () => {
    expect(VR_TOUR_LEAD).toBeCloseTo(12.5, 6);
    expect(tourPath.start).toBe(VR_TOUR_START);
    expect(tourPath.duration).toBe(RING_FLIGHT.arrive);
    expect(tourPath.at(tourPath.start, pose()).speed).toBeCloseTo(0, 6);
    expect(tourPath.at(tourPath.duration, pose()).speed).toBeCloseTo(0, 6);
    const w = worst(tourPath);
    expect(w.speed, 'm/s').toBeLessThanOrEqual(RIDE_COMFORT.maxSpeed);
    expect(w.accel, 'm/s2').toBeLessThanOrEqual(RIDE_COMFORT.maxAccel);
    expect(w.yawRate, 'degrees/s').toBeLessThanOrEqual(RIDE_COMFORT.maxYawRate);
    expect(w.lowest).toBeGreaterThan(2);
    expect(w.backwards).toBeLessThan(0.05);
  });

  it('weaves side to side AND swoops up and down past all four landmarks', () => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let climbs = 0;
    let dives = 0;
    let prevDy = 0;
    const p = pose();
    let lastY = tourPath.at(VR_TOUR_START, p).y;
    for (let t = VR_TOUR_START + 0.1; t <= 1.0; t += 0.1) {
      tourPath.at(t, p);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
      const dy = p.y - lastY;
      if (dy > 0.05 && prevDy <= 0.05) climbs++;
      if (dy < -0.05 && prevDy >= -0.05) dives++;
      if (Math.abs(dy) > 0.05) prevDy = dy;
      lastY = p.y;
    }
    expect(maxX - minX, 'zig-zag width (m)').toBeGreaterThanOrEqual(4.5);
    expect(maxY - minY, 'up-and-down swoop height (m)').toBeGreaterThanOrEqual(4.0);
    expect(climbs, 'vertical climbs').toBeGreaterThanOrEqual(2);
    expect(dives, 'vertical dives').toBeGreaterThanOrEqual(2);
  });

  it('frames all four landmarks close up in VR_TOUR_STILLS and keeps SIGN, TOOTH, PEAK and BURSTS framed', () => {
    expect(VR_TOUR_STILLS).toHaveLength(4);
    for (let c = 0; c < FINALE_HOST_IDS.length; c++) {
      const places = vrTourPlaces(FINALE_HOST_IDS[c]);
      const tour = FINALE_TOURS[c];
      expect(places.length).toBe(tour.stops.length + tour.scenery.length);
      for (let i = 0; i < 4; i++) {
        expect(places[i].model).toBe(tour.stops[i].model);
        const stillPose = tourPath.at(VR_TOUR_STILLS[i].at, pose());
        const slot = VR_TOUR_SLOTS[i];
        const midY = (places[i].y ?? 0.9) + tour.stops[i].lookY * 1.1;
        const v = riderView(stillPose, { x: slot.x, y: midY, z: slot.z });
        expect(v.forward, `${FINALE_HOST_IDS[c]} stop ${i}`).toBeGreaterThan(14);
        expect(v.forward, `${FINALE_HOST_IDS[c]} stop ${i}`).toBeLessThan(30);
        expect(v.horizDeg, `${FINALE_HOST_IDS[c]} stop ${i} horiz`).toBeLessThan(26);
        expect(v.vertDeg, `${FINALE_HOST_IDS[c]} stop ${i} vert`).toBeLessThan(22);
      }
    }
    // Existing canal/show landmarks remain framed on CITY_RIDE_WITH_TOUR too.
    expect(riderView(tourPath.at(RIDE_STILLS[2].at, pose()), SIGN).horizDeg).toBeLessThan(20);
    expect(riderView(tourPath.at(RIDE_STILLS[3].at, pose()), { x: TOOTH.x, y: TOOTH.y + TOOTH.scale * 0.35, z: TOOTH.z }).horizDeg).toBeLessThan(20);
    expect(riderView(tourPath.at(RIDE_STILLS[4].at, pose()), PEAK).horizDeg).toBeLessThan(20);
    for (const burst of BURSTS) {
      const v = riderView(tourPath.at(burst.t, pose()), burst);
      expect(v.forward).toBeGreaterThan(15);
      expect(v.horizDeg).toBeLessThan(40);
    }
  });
});

describe('the comfort edge in the flight', () => {
  const top = RIDE_COMFORT.maxSpeed;
  it('is open for at least two thirds of the way, closes over the fastest quarter, and is tight at the top speed', () => {
    for (const mps of [0, 1.5, top * 0.35, top * FLIGHT_EDGE_FROM]) expect(flightVignetteTarget('normal', mps, top), `${mps} m/s`).toBe(0);
    let last = 0;
    for (let mps = top * FLIGHT_EDGE_FROM + 0.1; mps < top; mps += 0.1) {
      const now = flightVignetteTarget('normal', mps, top);
      expect(now).toBeGreaterThan(last);
      last = now;
    }
    expect(flightVignetteTarget('normal', top, top)).toBe(1);
    const path = new RidePath(CITY_RIDE_WITH_TOUR);
    const at = pose();
    let open = 0;
    let all = 0;
    for (let t = path.start; t <= path.duration; t += 0.1, all++) if (flightVignetteTarget('normal', path.at(t, at).speed, top) === 0) open++;
    expect(open / all).toBeGreaterThan(2 / 3);
  });

  it('is never there when switched off, and the strong setting closes from the start as it does while driving', () => {
    for (const mps of [0, 4, 9, top]) {
      expect(flightVignetteTarget('off', mps, top)).toBe(0);
      expect(flightVignetteTarget('strong', mps, top)).toBe(comfortVignetteTarget('strong', mps, top * 0.35, top));
    }
    expect(flightVignetteTarget('strong', 4, top)).toBeGreaterThan(0.6);
  });
});
