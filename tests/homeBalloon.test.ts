import { describe, expect, it } from 'vitest';
import { HOME_BALLOON, homeBalloonAt, homeBalloonHat } from '../src/config/homeBalloon';

describe("Home's balloon", () => {
  it('sets off a little after Home opens, passes once a minute, and is away in between', () => {
    expect(homeBalloonAt(0, false)).toBe(-1);
    expect(homeBalloonAt(HOME_BALLOON.firstSec, false)).toBe(0);
    expect(homeBalloonAt(HOME_BALLOON.firstSec + HOME_BALLOON.crossSec / 2, false)).toBeCloseTo(0.5);
    expect(homeBalloonAt(HOME_BALLOON.firstSec + HOME_BALLOON.crossSec, false)).toBe(-1);
    expect(homeBalloonAt(HOME_BALLOON.firstSec + HOME_BALLOON.everySec, false)).toBe(0);
  });

  it('stands still beside the Earth under Reduce Motion', () => {
    expect(homeBalloonAt(0, true)).toBe(homeBalloonAt(33.3, true));
    const x = HOME_BALLOON.from[0] + (HOME_BALLOON.to[0] - HOME_BALLOON.from[0]) * HOME_BALLOON.stillAt;
    expect(x).toBeGreaterThan(1.3);
  });

  it('wears the hat from 1 December to 6 January', () => {
    expect([[11, 30], [12, 1], [12, 31], [1, 6], [1, 7], [7, 4]].map(([m, d]) => homeBalloonHat(m, d))).toEqual([false, true, true, true, false, false]);
  });
});
