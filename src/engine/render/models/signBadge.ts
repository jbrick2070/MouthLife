/**
 * The finale's large sign as a thick, glossy badge: the drawing's own shapes, extruded (emblemGeometry), with a
 * gold bevel round each shape on its face and a light that follows the normal. No model file: it is built from the
 * same pieces as the flat sign.
 */
import * as THREE from 'three';
import { boundaryEdges } from '../../../config/finaleFraming';
import type { SkylinePiece } from '../../../config/citySkylineGeometry';

export const SIGN_BADGE = {
  /** How thick (the sign's own units; the flat one was 0.14). */
  depth: 0.22,
  /** The bevel's width, and its gold. */
  bevel: 0.04,
  gold: 0xf2b53c,
  /** The sides: a darker gold. */
  side: 0xa8741c,
} as const;

function inside(px: number, py: number, t: readonly number[]): boolean {
  for (let i = 0; i + 5 < t.length; i += 6) {
    const side = (ax: number, ay: number, bx: number, by: number): number => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    const a = side(t[i], t[i + 1], t[i + 2], t[i + 3]);
    const b = side(t[i + 2], t[i + 3], t[i + 4], t[i + 5]);
    const c = side(t[i + 4], t[i + 5], t[i], t[i + 1]);
    if ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) return true;
  }
  return false;
}

/** `body` (the extruded emblem, `SIGN_BADGE.depth` thick) with the bevel added on its face. `body` is let go. */
export function signBadge(body: THREE.BufferGeometry, emblem: readonly SkylinePiece[]): THREE.BufferGeometry {
  const pos = Array.from(body.getAttribute('position').array);
  const col = Array.from(body.getAttribute('color').array);
  const nor = Array.from(body.getAttribute('normal').array);
  body.dispose();
  const gold = new THREE.Color(SIGN_BADGE.gold);
  emblem.forEach((piece, k) => {
    const c = new THREE.Color(piece.color);
    const z = SIGN_BADGE.depth / 2 + k * 0.004 + 0.002;
    const same = emblem.filter((p) => p.color === piece.color);
    for (const [x1, y1, x2, y2] of boundaryEdges(piece.tris)) {
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      let nx = (y2 - y1) / len;
      let ny = -(x2 - x1) / len;
      // the normal points out of the shape, whichever way round its triangles go
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      // an edge with the same colour on both sides is a seam inside the shape (a leaf is several pieces)
      const there = (way: number): boolean => same.some((p) => inside(mx + nx * way, my + ny * way, p.tris));
      const ahead = there(0.008);
      if (ahead && there(-0.008)) continue;
      if (ahead) {
        nx = -nx;
        ny = -ny;
      }
      const w = SIGN_BADGE.bevel;
      const rim: [number, number, number, number][] = [
        [x1, y1, z, 0.75],
        [x2, y2, z, 0.75],
        [x2 - nx * w, y2 - ny * w, z, 0],
        [x1, y1, z, 0.75],
        [x2 - nx * w, y2 - ny * w, z, 0],
        [x1 - nx * w, y1 - ny * w, z, 0],
      ];
      for (const [x, y, zz, lean] of rim) {
        pos.push(x, y, zz);
        // gold at the edge, running into the shape's own colour
        const tone = lean > 0 ? gold : c.clone().lerp(gold, 0.35);
        col.push(tone.r, tone.g, tone.b);
        const out = new THREE.Vector3(nx * lean, ny * lean, 1).normalize();
        nor.push(out.x, out.y, out.z);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
