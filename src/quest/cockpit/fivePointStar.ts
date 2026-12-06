// The one five-point star every Quest star is made from (the floss reticle's marker, the antenna lamp):
// ten outline points, alternating an outer and an inner radius, the first tip straight up. MouthLife's
// stars always have five points, never four (a four-point sparkle reads as another company's logo).

import * as THREE from 'three';

/** A star's outline: 10 points, outer radius at the even ones (the five tips), the first tip at +y. */
export function fivePointStar(outer: number, inner: number): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    out.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  return out;
}

/** The star as a shape (for a flat star, or one extruded). */
export function fivePointStarShape(outer: number, inner: number): THREE.Shape {
  return new THREE.Shape(fivePointStar(outer, inner));
}
