// The biofilm bridges in the cab: a sticky strand drawn out between two teeth, in place of the flat game's
// capsule, which from the driver's seat was a plastic pipe. It flares where it clings to a tooth, sags thin
// between them with a bead gathering on it, and has a finer thread beside it.
//
// It takes the capsule's place in the same batch (closeUp.ts swaps it in for the cab): the bridge is one unit long
// along x, which the batch stretches to its length, so the strand's thickness and its sag are true units (metres).

import * as THREE from 'three';

/**
 * The strand: half its length (the bridge is 0.5: it reaches a little past, into the teeth, as the gap is often wider
 * than the bridge), its radius where it clings and in the middle, how far it sags, and its bead (how thick, and where
 * along it).
 */
export const STRAND = { half: 0.6, end: 0.2, middle: 0.045, sag: 0.15, bead: 0.035, beadAt: 0.13, sides: 7, rings: 13 } as const;
/** The finer thread beside it: its ends are inside the strand's flares, higher up, and it hangs less. */
const THREAD = { half: 0.55, end: 0.05, middle: 0.016, sag: 0.05, up: 0.085, aside: 0.085, sides: 4, rings: 8 } as const;

export function biofilmStrandGeometry(): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const cord = (half: number, sides: number, rings: number, at: (t: number) => { y: number; z: number; r: number }) => {
    const first = position.length / 3;
    for (let i = 0; i <= rings; i++) {
      // Rings gather toward the ends, where the shape bends.
      const t = half * Math.sin((i / rings - 0.5) * Math.PI);
      const { y, z, r } = at(t);
      const [t0, t1] = [Math.max(-half, t - 1e-3), Math.min(half, t + 1e-3)];
      const [p0, p1] = [at(t0), at(t1)];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        position.push(t, y + c * r, z + s * r);
        // The surface turns with the flare and with the way the cord itself runs.
        const slope = (p1.r - p0.r + c * (p1.y - p0.y) + s * (p1.z - p0.z)) / (t1 - t0);
        const len = Math.hypot(1, slope);
        normal.push(-slope / len, c / len, s / len);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let k = 0; k < sides; k++) {
        const a = first + i * sides + k;
        const b = first + i * sides + ((k + 1) % sides);
        index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  };
  /** A cord's end, closed by a low dome of its own points: where a gap is wider still, no open end shows. */
  const close = (t: number, sides: number, { y, z, r }: { y: number; z: number; r: number }) => {
    const out = Math.sign(t);
    const middle = position.length / 3;
    position.push(t + out * r * 0.12, y, z);
    normal.push(out, 0, 0);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      position.push(t, y + c * r, z + s * r);
      normal.push(out * 0.9, c * 0.436, s * 0.436);
      const [here, next] = [middle + 1 + k, middle + 1 + ((k + 1) % sides)];
      index.push(middle, out > 0 ? here : next, out > 0 ? next : here);
    }
  };
  const S = STRAND;
  const strand = (t: number) => ({
    y: -S.sag * (1 - (t * 2) ** 2),
    z: 0,
    r: S.middle + (S.end - S.middle) * (Math.abs(t) / S.half) ** 3.4 + S.bead * Math.exp(-(((t - S.beadAt) / 0.055) ** 2)),
  });
  cord(S.half, S.sides, S.rings, strand);
  for (const t of [-S.half, S.half]) close(t, S.sides, strand(t));
  const T = THREAD;
  cord(T.half, T.sides, T.rings, (t) => {
    const mid = 1 - (t / T.half) ** 2;
    return { y: T.up * (1 - mid * 0.4) - T.sag * mid, z: T.aside * mid * (0.85 - 0.25 * (t / T.half)), r: T.middle + (T.end - T.middle) * (1 - mid) ** 2 };
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
