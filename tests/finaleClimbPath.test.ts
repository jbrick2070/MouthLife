import { describe, expect, it } from 'vitest';
import { climbStretch, columnFront, CLIMB_PATH } from '../src/engine/render/models/finaleClimbPath';
import { isFreeLight } from '../src/engine/render/models/freeLights';
import { ledge3D, mountainColumns, type Vec3 } from '../src/config/finale3d';
import type { SkylinePiece } from '../src/config/citySkylineGeometry';

const columns = mountainColumns();
const stops = [-1, 0, 1, 2, 3, 4, 5].map((i) => ledge3D(i));

/** How many points along the way have rock in front of them. */
function buried(points: readonly Vec3[]): number {
  return points.filter(([x, y, z]) => z + CLIMB_PATH.radius < columnFront(columns, x, y)).length;
}

describe('the way up the finale mountain', () => {
  it('runs in front of the crystal columns from ledge to ledge', () => {
    let hidden = 0;
    let straight = 0;
    for (let k = 0; k + 1 < stops.length; k++) {
      const [a, b] = [stops[k], stops[k + 1]];
      const way = climbStretch(a, b, columns);
      const end = way[way.length - 1];
      expect(Math.hypot(way[0][0] - a[0], way[0][1] - a[1])).toBeLessThan(1e-9);
      expect(Math.hypot(end[0] - b[0], end[1] - b[1])).toBeLessThan(1e-9);
      hidden += buried(way);
      straight += buried(way.map((_, i) => a.map((v, j) => v + ((b[j] - v) * i) / (way.length - 1)) as unknown as Vec3));
    }
    expect(hidden).toBe(0);
    // the straight bars it replaces did run through the rock
    expect(straight).toBeGreaterThan(5);
  });
});

describe('a free light and a window', () => {
  const piece = (light: boolean, order: number, tris: number[]): SkylinePiece => ({ light, order, tris, color: 0, topColor: null, group: 0 }) as unknown as SkylinePiece;
  const house = piece(false, 0, [0, 0, 8, 0, 0, 8]);
  const lamp = (light: boolean, x: number, y: number): SkylinePiece => piece(light, 1, [x, y, x + 1, y, x, y + 1]);

  it('are told apart by what stands behind them', () => {
    expect(isFreeLight(lamp(true, 1, 1), [house])).toBe(false);
    expect(isFreeLight(lamp(true, 20, 9), [house])).toBe(true);
    expect(isFreeLight(lamp(false, 20, 9), [house])).toBe(false);
  });
});
