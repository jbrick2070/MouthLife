import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SIGN_BADGE, signBadge } from '../src/engine/render/models/signBadge';
import { mapleLeafOutline, signLines, solidSign } from '../src/engine/render/models/solidSigns';
import type { SkylinePiece } from '../src/config/citySkylineGeometry';
import { solidSignRows, type SolidSignRow } from '../scripts/solid-signs';
import pinned from './fixtures/solidSigns.json';

describe("the finale sign's bevel", () => {
  // a square, one triangle wound each way about
  const square = { tris: [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], color: 0xff0000 } as unknown as SkylinePiece;
  const empty = new THREE.BufferGeometry();
  for (const name of ['position', 'color', 'normal']) empty.setAttribute(name, new THREE.Float32BufferAttribute([], 3));
  const badge = signBadge(empty, [square]);
  const pos = badge.getAttribute('position');
  const nor = badge.getAttribute('normal');

  it('lies on the shape, on its face, and leans outward at its edge', () => {
    expect(pos.count).toBe(4 * 6);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      expect(pos.getZ(i)).toBeGreaterThan(SIGN_BADGE.depth / 2);
      // the bevel runs inward from the edges and meets at the corners
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x, y)).toBeLessThanOrEqual(1);
      const lean = Math.hypot(nor.getX(i), nor.getY(i));
      if (lean > 0.1) expect(nor.getX(i) * (x - 0.5) + nor.getY(i) * (y - 0.5)).toBeGreaterThan(0);
    }
  });

  it('draws no line where two pieces of one colour meet', () => {
    const left = { tris: [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], color: 0xff0000 } as unknown as SkylinePiece;
    const right = { tris: [1, 0, 2, 0, 2, 1, 1, 0, 2, 1, 1, 1], color: 0xff0000 } as unknown as SkylinePiece;
    const body = new THREE.BufferGeometry();
    for (const name of ['position', 'color', 'normal']) body.setAttribute(name, new THREE.Float32BufferAttribute([], 3));
    // six edges round the two squares together, not the eight of each alone
    expect(signBadge(body, [left, right]).getAttribute('position').count).toBe(6 * 6);
  });
});

describe("the cities' signs as solid shapes", () => {
  const area = (t: readonly number[]): number =>
    ((t[2] - t[0]) * (t[5] - t[1]) - (t[4] - t[0]) * (t[3] - t[1])) / 2;
  const drawn = [{ tris: [], color: 1, topColor: null, group: 0 } as unknown as SkylinePiece];
  const surface = (piece: SkylinePiece): number => {
    let sum = 0;
    for (let i = 0; i < piece.tris.length; i += 6) sum += Math.abs(area(piece.tris.slice(i, i + 6)));
    return sum;
  };

  it('fill each outline once and stay within about one unit', () => {
    for (let city = 0; city < pinned.length; city++) {
      const sign = solidSign(city, drawn);
      expect(sign.length).toBeGreaterThan(1);
      for (const piece of sign) {
        expect(piece.tris.length % 6).toBe(0);
        expect(surface(piece), `city ${city}`).toBeGreaterThan(0.005);
        expect(Math.max(...piece.tris.map(Math.abs)), `city ${city}`).toBeLessThanOrEqual(1.001);
      }
    }
    // the shoelace area of the leaf's outline is what its triangles cover
    const leaf = mapleLeafOutline();
    const lace = leaf.reduce((sum, [x, y], i) => sum + (x * leaf[(i + 1) % leaf.length][1] - leaf[(i + 1) % leaf.length][0] * y) / 2, 0);
    expect(surface(solidSign(0, drawn)[1])).toBeCloseTo(lace, 6);
    // the clock's rim is a circle, not a twenty-sided shape (which would cover 2.97)
    expect(surface(solidSign(2, drawn)[0])).toBeGreaterThan(3.0);
  });

  it('come from the drawing where there is no other, and only the leaf has veins', () => {
    expect(solidSign(9, drawn)).toBe(drawn);
    expect(solidSign(0, [])).toHaveLength(0);
    expect([0, 1, 2, 3, 4].map((city) => signLines(city).length > 0)).toEqual([true, false, false, false, false]);
    expect(Math.max(...signLines(0).map(Math.abs))).toBeLessThan(0.9);
  });

  // SolidSignsTests.swift reads the same file, so neither edition can change a sign alone.
  it('are the ones in the file both editions read (scripts/solid-signs.ts)', () => {
    const shapes = (rows: readonly SolidSignRow[]) => rows.map(({ host, shapes, lines }) => ({ host, shapes, lines }));
    expect(shapes(solidSignRows())).toEqual(shapes(pinned));
  });

  it.each(solidSignRows())("$host: the drawing's own sign is the one its solid sign was made for", ({ host, emblem }) => {
    const hint = `@emblem in src/config/skylines/${host}.txt changed: bring solidSigns.ts and SolidSigns.swift in line, then run scripts/solid-signs.ts --write`;
    expect(emblem, hint).toBe(pinned.find((row) => row.host === host)?.emblem);
  });
});
