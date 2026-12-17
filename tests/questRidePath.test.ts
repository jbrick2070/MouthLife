import { describe, expect, it } from 'vitest';
import { FINALE_TIMES } from '../src/config/cityFinale';
import { RIDE_COMFORT, RING_FLIGHT, RidePath, CITY_RIDE, type RidePose } from '../src/quest/finale/ridePath';

const pose = (): RidePose => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 });
const DT = 1 / 120;

/** The worst speed, acceleration and turn rate anywhere on a route, measured from its positions. */
function worst(path: RidePath) {
  const out = { speed: 0, accel: 0, yawRate: 0, lowest: Infinity, backwards: 0 };
  const [a, b, c] = [pose(), pose(), pose()];
  for (let t = DT; t < path.duration - DT; t += DT) {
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

describe('the VR ending ride', () => {
  const path = new RidePath(CITY_RIDE);

  it('stays inside every comfort limit from start to end', () => {
    const w = worst(path);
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
    for (let t = RING_FLIGHT.start; t <= RING_FLIGHT.end; t += DT) expect(path.at(t, pose()).speed / RING_FLIGHT.spacing).toBeLessThanOrEqual(RIDE_COMFORT.maxRingsPerSec);
  });

  it('refuses a route whose times run backwards', () => {
    expect(() => new RidePath([CITY_RIDE[1], CITY_RIDE[0]])).toThrow(/not later/);
  });
});
