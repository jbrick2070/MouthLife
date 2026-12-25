// The diamond of the prologue's hardness samples: a round brilliant cut, each facet its own flat shade
// so that it glitters as it turns.

import * as THREE from 'three';

const SIDES = 8;
const TABLE_R = 0.56;
const TABLE_Y = 0.36;
const CULET_Y = -0.84;
/** Shades around the stone, bright beside dark; an odd count, so opposite facets never match. */
const FLASH: readonly number[] = [1.3, 0.55, 1.05, 0.72, 1.45, 0.48, 0.9];
const ICE = new THREE.Color(0xdbeafe);
const DEEP = new THREE.Color(0x60a5fa);

/** A stone `radius` wide at its girdle, centred, flat-shaded, with the attributes the gloss paint needs. */
export function buildCutDiamondGeometry(radius: number, neutral = false): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const midY = (TABLE_Y + CULET_Y) / 2;
  const at = (step: number, r: number, y: number): THREE.Vector3 => {
    const a = -(step / SIDES) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * r, y - midY, Math.sin(a) * r).multiplyScalar(radius);
  };
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const color = new THREE.Color();
  const facet = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, shade: number, depth: number): void => {
    const n = ab.subVectors(b, a).cross(ac.subVectors(c, a)).normalize();
    // `neutral`: greys no brighter than white, for a stone that takes its colour from whoever draws it.
    if (neutral) color.setScalar(Math.min(1, (shade / 1.3) * (1 - 0.3 * depth)));
    else color.lerpColors(ICE, DEEP, depth).multiplyScalar(shade);
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      colors.push(color.r, color.g, color.b);
    }
  };
  const top = at(0, 0, TABLE_Y);
  const culet = at(0, 0, CULET_Y);
  for (let k = 0; k < SIDES; k++) {
    const t0 = at(k, TABLE_R, TABLE_Y);
    const t1 = at(k + 1, TABLE_R, TABLE_Y);
    const g0 = at(k, 1, 0);
    const gm = at(k + 0.5, 1, 0);
    const g1 = at(k + 1, 1, 0);
    const flash = (i: number): number => FLASH[(k * 4 + i) % FLASH.length];
    facet(top, t0, t1, 1.15, 0);
    facet(t0, gm, t1, flash(0), 0.1);
    facet(t0, g0, gm, flash(1), 0.35);
    facet(t1, gm, g1, flash(2), 0.35);
    facet(g0, culet, gm, flash(3), 0.6);
    facet(gm, culet, g1, flash(4), 0.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeBoundingSphere();
  return g;
}
