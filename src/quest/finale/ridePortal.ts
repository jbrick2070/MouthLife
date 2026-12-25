// The portal at the top of the climb: twelve rings of pearly teeth, every ring set in a soft glowing gum, in
// the sky colours of the city behind, turning ring by ring to those of the next one.
//
// The teeth stand apart like teeth, so that each can be told from its neighbour. Bigger, they ran together
// into one scalloped band, with their roots sticking out behind like a cogwheel.

import * as THREE from 'three';
import { smooth01 } from '../../config/cityFinale';
import { RING_FLIGHT } from './ridePath';

export const RING_TEETH = 12;
/** A tooth of the rings from root to crown, in metres: its crown reaches in to 2.3 m from the ship's way. */
const TOOTH_M = 1.75;
/** The crowns lean toward the player, so that their rounded tops catch the light. */
const TOOTH_LEAN = 0.24;
/** The gum in metres from the ring's middle: its edge at a tooth, how far it rises between two, its outside, and half its depth. */
const GUM = { edge: 3.18, rise: 0.34, outside: 4.34, deep: 0.58, dip: 0.1 } as const;
/** Rings stay this far behind the ship, for a player who looks back. */
const BEHIND_M = 12;

/** How a ring opens: `gum` and `tooth(i)` go from 0 to 1, the gum first and then its teeth one after another. */
export function ringOpening(open: number, k: number): number {
  return Math.min(4, Math.max(0, open * (RING_FLIGHT.count + 4) - k));
}
export const gumGrowth = (opening: number): number => smooth01(opening / 1.6);
export const toothGrowth = (opening: number, i: number): number => smooth01((opening - 1 - (1.6 * i) / RING_TEETH) / 1.4);

/** How many rings are still drawn from `z`. They are stored last ring first, so the ones passed are simply not counted. */
export function ringsLeft(z: number): number {
  const passed = Math.ceil((RING_FLIGHT.firstZ - z - BEHIND_M) / RING_FLIGHT.spacing);
  return RING_FLIGHT.count - Math.min(RING_FLIGHT.count, Math.max(0, passed));
}

/** The gum of one ring, its teeth at every twelfth of the way round: its edge rises between two teeth, as a real one does. */
export function gumGeometry(): THREE.BufferGeometry {
  const round = RING_TEETH * 6;
  const sides = 8;
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < round; i++) {
    const a = (i / round) * Math.PI * 2;
    const between = Math.sin((a * RING_TEETH) / 2) ** 2;
    const inside = GUM.edge - GUM.rise * between;
    const deep = GUM.deep - GUM.dip * between;
    for (let j = 0; j < sides; j++) {
      const b = (j / sides) * Math.PI * 2;
      const r = (inside + GUM.outside) / 2 + ((GUM.outside - inside) / 2) * Math.cos(b);
      positions.push(Math.cos(a) * r, Math.sin(a) * r, deep * Math.sin(b));
      const [i1, j1] = [(i + 1) % round, (j + 1) % sides];
      index.push(i * sides + j, i1 * sides + j, i * sides + j1, i1 * sides + j, i1 * sides + j1, i * sides + j1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const _turn = new THREE.Euler(0, 0, 0, 'ZYX');
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Places tooth `i` in a ring whose middle is (x, y, z), turned by `spin`: root in the gum, crown toward the middle. */
export function ringTooth(out: THREE.Matrix4, i: number, x: number, y: number, z: number, spin: number, grown: number): THREE.Matrix4 {
  const a = (i / RING_TEETH) * Math.PI * 2 + spin;
  // It comes up out of the gum, small and deep in it at first.
  const root = RING_FLIGHT.radius + 0.25 * (1 - grown);
  _turn.set(TOOTH_LEAN, 0, a + Math.PI / 2);
  return out.compose(_p.set(x + Math.cos(a) * root, y + Math.sin(a) * root, z - 0.12), _q.setFromEuler(_turn), _s.setScalar(TOOTH_M * grown));
}

/** Places the gum of a ring. */
export function ringGum(out: THREE.Matrix4, x: number, y: number, z: number, spin: number, grown: number): THREE.Matrix4 {
  _turn.set(0, 0, spin);
  // It closes in from outside as it grows.
  return out.compose(_p.set(x, y, z), _q.setFromEuler(_turn), _s.set((1.4 - 0.4 * grown) * grown, (1.4 - 0.4 * grown) * grown, grown));
}
