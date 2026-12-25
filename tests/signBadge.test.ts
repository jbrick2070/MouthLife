import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SIGN_BADGE, signBadge } from '../src/engine/render/models/signBadge';
import type { SkylinePiece } from '../src/config/citySkylineGeometry';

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
      // the bevel runs inward from the edges (it may pass a corner by its own width)
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(-SIGN_BADGE.bevel);
      expect(Math.max(x, y)).toBeLessThanOrEqual(1 + SIGN_BADGE.bevel);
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
