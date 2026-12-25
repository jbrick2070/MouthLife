// The gum between two districts, as Quest draws it.
//
// The shared board runs one straight ridge of gum along the whole of every seam between two districts, 0.84 units
// above the street. Under a row of teeth that walls the two off that is right. But most of a seam is open: HYDRA-1
// drives over it, a district gate stands on it, and from the cab the ridge is a ruler-straight red wall across the
// view that the cab goes through. Here the open stretches get a low, soft fold of gum that follows the street, and
// the ridge rises to its full height again where teeth stand on it and where it meets the gum round the board.
//
// Only Quest's own copy of the board: the flat game keeps its ridge. Only heights and the baked shade change: the
// grid keeps its columns and rows (brushPose.ts reads the drawn street from them) and its triangles.

import * as THREE from 'three';
import type { AABB2D, WorldCartridge } from '../../engine/types';
import type { Ground } from './brushPose';

/** The fold's measures, in cartridge units. */
export const GUM_FOLD = {
  /** Its crest over the street, and how much that goes up and down along the seam. */
  height: 0.16,
  uneven: 0.04,
  /** Its half width. */
  wide: 0.95,
  /** From here to there, to each side, it goes down into the groove by the teeth. */
  tuck: [1.05, 2],
  deep: 1.5,
  /** The ridge comes down to it over this length, from the end of a row of teeth and from the board's edge. */
  slopeFromTeeth: [0.2, 1.8],
  slopeFromEdge: [0.4, 2.2],
  /** The baked shade at its crest and by the teeth (the ridge's own foot is 0.52: a dark red band across the street). */
  shade: [0.95, 0.68],
} as const;

const smoothstep = THREE.MathUtils.smoothstep;

/** The seams where two playable boxes meet side by side: at x, from z0 to z1. */
export function districtSeams(boxes: readonly AABB2D[]): { x: number; z0: number; z1: number }[] {
  const seams: { x: number; z0: number; z1: number }[] = [];
  for (const a of boxes) {
    for (const b of boxes) {
      const [z0, z1] = [Math.max(a.minZ, b.minZ), Math.min(a.maxZ, b.maxZ)];
      if (Math.abs(a.maxX - b.minX) < 1e-6 && z1 > z0) seams.push({ x: a.maxX, z0, z1 });
    }
  }
  return seams;
}

/** How open the seam is at z: 0 where teeth stand on it or it meets the board's edge, 1 where HYDRA-1 drives over it. */
export function seamOpen(seam: { x: number; z0: number; z1: number }, walls: readonly AABB2D[], z: number): number {
  let open = smoothstep(Math.min(z - seam.z0, seam.z1 - z), GUM_FOLD.slopeFromEdge[0], GUM_FOLD.slopeFromEdge[1]);
  for (const w of walls) {
    if (w.maxX < seam.x - 0.5 || w.minX > seam.x + 0.5) continue;
    open = Math.min(open, smoothstep(Math.max(w.minZ - z, z - w.maxZ), GUM_FOLD.slopeFromTeeth[0], GUM_FOLD.slopeFromTeeth[1]));
  }
  return open;
}

/** Lays the low fold into the open stretches of every seam. `street` is the height HYDRA-1 drives at. */
export function openGumRidges(gum: THREE.BufferGeometry, cartridge: Pick<WorldCartridge, 'playableMaskBoxes' | 'wallBoxes'>, street: Ground): void {
  const at = gum.getAttribute('position');
  const colour = gum.getAttribute('color');
  let changed = false;
  for (const seam of districtSeams(cartridge.playableMaskBoxes)) {
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i);
      const z = at.getZ(i);
      const d = Math.abs(x - seam.x);
      if (d > 2.6 || z <= seam.z0 || z >= seam.z1) continue;
      const open = seamOpen(seam, cartridge.wallBoxes, z);
      if (open <= 0) continue;
      const crest = GUM_FOLD.height + GUM_FOLD.uneven * Math.sin(z * 1.9 + seam.x);
      const fold = street(x, z) + crest * Math.exp(-((d / GUM_FOLD.wide) ** 2)) - GUM_FOLD.deep * smoothstep(d, GUM_FOLD.tuck[0], GUM_FOLD.tuck[1]);
      at.setY(i, THREE.MathUtils.lerp(at.getY(i), fold, open));
      const shade = THREE.MathUtils.lerp(GUM_FOLD.shade[0], GUM_FOLD.shade[1], smoothstep(d, 0.2, 1.4));
      colour.setX(i, THREE.MathUtils.lerp(colour.getX(i), shade, open));
      changed = true;
    }
  }
  if (!changed) return;
  at.needsUpdate = true;
  colour.needsUpdate = true;
  gum.computeVertexNormals();
  gum.computeBoundingBox();
  gum.computeBoundingSphere();
}
