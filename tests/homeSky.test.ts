import { describe, expect, it } from 'vitest';
import { buildDropGeometry, buildStarGeometry, STAR_COUNT, STAR_SIZES } from '../src/engine/render/models/homeSky';

describe("Home's stars", () => {
  const geometry = buildStarGeometry();
  const at = geometry.getAttribute('position');

  it('fill the sky: every eighth of the sphere has its share', () => {
    const counts = new Array<number>(8).fill(0);
    for (let i = 0; i < STAR_COUNT; i++) counts[(at.getX(i) > 0 ? 1 : 0) + (at.getY(i) > 10 ? 2 : 0) + (at.getZ(i) > 0 ? 4 : 0)]++;
    for (const n of counts) expect(n).toBeGreaterThan(STAR_COUNT / 16);
  });

  it("do not stand on one line: a star's turn says nothing about its height", () => {
    // The old sky's turn and height came from two numbers that always added up to a whole one.
    let onLine = 0;
    for (let i = 0; i < STAR_COUNT; i++) {
      const r = 95 + (i % 7) * 14;
      const u = (at.getY(i) - 10) / (r * 0.75);
      const turn = (Math.atan2(at.getZ(i), at.getX(i)) / (2 * Math.PI) + 1) % 1;
      const sum = turn + (u + 1) / 2;
      if (Math.abs(sum - Math.round(sum)) < 0.02) onLine++;
    }
    expect(onLine).toBeLessThan(STAR_COUNT / 8);
  });

  it('come in three sizes, mostly faint', () => {
    const sizes = Array.from(geometry.getAttribute('aSize').array, (v) => Math.round(v * 100) / 100);
    expect(new Set(sizes)).toEqual(new Set(STAR_SIZES));
    expect(sizes.filter((v) => v === STAR_SIZES[0]).length).toBeGreaterThan(STAR_COUNT / 2);
  });
});

describe("Home's city pins", () => {
  it('are drops that stand on their point', () => {
    const drop = buildDropGeometry();
    drop.computeBoundingBox();
    const p = drop.getAttribute('position');
    let widthAtFoot = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < drop.boundingBox!.min.y + 0.01) widthAtFoot = Math.max(widthAtFoot, Math.hypot(p.getX(i), p.getZ(i)));
    expect(widthAtFoot).toBeLessThan(0.01);
    expect(drop.boundingBox!.max.y).toBeGreaterThan(-drop.boundingBox!.min.y);
  });
});
