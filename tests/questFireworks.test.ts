import { describe, expect, it } from 'vitest';
import { BURSTS } from '../src/quest/finale/RideWorld';
import { colouredOf, FIREWORKS, fireworkColours, fireworkSparks, ROCKET, SPARK_LIFE_MAX, SPARKS_EACH, type FireworkSpark } from '../src/quest/finale/rideFireworks';

// The endings' fireworks: rockets that climb to where they open, and shapes a player can name.

const CITY = [0xff4d4d, 0xffffff, 0xffd23d, 0x5ee7ff, 0xff7ad9];
const each = BURSTS.map((burst, k) => {
  const sparks = fireworkSparks(k, burst, CITY);
  return { k, burst, kind: FIREWORKS[k], rocket: sparks.slice(0, 1 + ROCKET.trail), opened: sparks.slice(1 + ROCKET.trail) };
});
/** Where the shader puts a spark `age` seconds after its birth (SPARK_VERT). */
const heightAt = (s: FireworkSpark, age: number) => s.from[1] + (s.go[1] * (1 - Math.exp(-2.6 * age))) / 2.6 - 0.75 * age * age;

describe('the fireworks of the flight', () => {
  it('every burst is climbed to by a rocket that leaves the water and arrives as it opens', () => {
    for (const { burst, rocket, opened } of each) {
      const [head, ...trail] = rocket;
      expect(head.from[1]).toBe(ROCKET.fromY);
      expect(head.birth).toBeCloseTo(burst.t - ROCKET.climbSec, 6);
      expect(heightAt(head, ROCKET.climbSec)).toBeCloseTo(burst.y, 3);
      // The trail is left along the way: each spark starts where the head was at that moment.
      for (const s of trail) {
        expect(s.birth).toBeGreaterThan(head.birth);
        expect(s.birth).toBeLessThan(burst.t);
        expect(s.from[1]).toBeCloseTo(heightAt(head, s.birth - head.birth), 3);
      }
      expect(opened).toHaveLength(SPARKS_EACH);
      for (const s of opened) expect([s.birth, ...s.from]).toEqual([burst.t, burst.x, burst.y, burst.z]);
    }
  });

  it('opens as balls, rings, willows, a tooth and five-pointed stars, never a star of four points', () => {
    expect(new Set(FIREWORKS)).toEqual(new Set(['ball', 'ring', 'willow', 'star', 'tooth']));
    expect(FIREWORKS).toHaveLength(BURSTS.length);
    for (const { kind, burst, opened } of each) {
      const reach = opened.map((s) => Math.hypot(...s.go) / burst.size);
      if (kind === 'star') {
        // Round the star the outline comes to a point five times, and one of the points is straight up.
        const tips = opened.filter((_s, i) => reach[i] > 0.97 * Math.max(...reach)).map((s) => Math.round((Math.atan2(s.go[0], s.go[1]) * 180) / Math.PI));
        const points = [...new Set(tips.map((deg) => Math.round(deg / 72)))];
        expect(points.sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
        for (const deg of tips) expect(Math.abs(deg - 72 * Math.round(deg / 72))).toBeLessThan(8);
      }
      if (kind === 'star' || kind === 'tooth') for (const s of opened) expect(Math.abs(s.go[2])).toBeLessThan(0.1 * burst.size * 2.9);
      if (kind === 'willow') for (const s of opened) expect(s.mark).toBeGreaterThanOrEqual(1);
    }
  });

  it('no spark outlives its burst by more than three seconds, and stars, teeth and willows keep a colour', () => {
    for (const { k, kind, burst, rocket, opened } of each) {
      for (const s of [...rocket, ...opened]) expect(s.birth + s.life).toBeLessThanOrEqual(burst.t + SPARK_LIFE_MAX + 1e-9);
      for (const s of opened) expect(colouredOf([s.first[0], s.last[0]])).toHaveLength(2);
      if (kind === 'willow') expect(fireworkColours(k, CITY).outer).toBe(0xffd98a);
    }
  });
});
