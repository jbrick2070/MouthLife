// The head of HYDRA-1's toothbrush as the pilot sees it: a pearl-white back, a teal rubber edge and a coral
// collar (`vr_cab_brush_head`, made in Blender: docs/vr-assets.md), and the neck that joins it to the boom's
// housing at the dash. The bristles are HYDRA-1's own and are drawn with the city (stage/closeUp.ts); one
// pose places both, so they always read as one brush.
//
// The head's own frame, metres: the origin is the middle of the bristles at their roots, x to the right,
// y up, −z ahead. The brush's pose is given the way the sim gives headings: x ahead, y up, z to the right.

import * as THREE from 'three';
import type { PropMesh } from '../stage/propAssets';
import { MATCAP_PX, matcapTexture } from './cabMaterials';
import { buildPropGeometry } from './vrCabModels';

/** Where the neck ends inside the coral collar (the head's frame, metres). */
export const BRUSH_COLLAR = new THREE.Vector3(0, 0.046, 0.285);
/** Where the boom ends in the head that stands in for the model: inside its back, as that head has no collar. */
export const PLAIN_BRUSH_COLLAR = new THREE.Vector3(0, 0.046, 0.15);
/** Turns the head's frame (−z ahead) to the brush pose's (x ahead). */
export const BRUSH_HEAD_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);

const PEARL = new THREE.Color(0xeef2f6);
const TEAL = new THREE.Color(0x14ae9c);
const TEAL_DEEP = new THREE.Color(0x0b7f78);
/** Past this the boom's own model is a small spoon on a thin wire, which the head and the neck replace. */
const BOOM_KEEP_TO = 0.06;
/** A plain white spot of the boom's picture: the neck takes its colour from its vertices alone. */
const BOOM_WHITE_UV: readonly [number, number] = [0.636, 0.283];
const NECK_SIDES = 14;
/** The neck from the housing to the collar: how far along the boom (−0.5 to 0.5), radius (metres), colour. */
const NECK: ReadonlyArray<readonly [number, number, THREE.Color]> = [
  [-0.05, 0.026, TEAL_DEEP],
  [-0.03, 0.04, TEAL_DEEP],
  [0.0, 0.044, TEAL],
  [0.05, 0.042, TEAL],
  [0.075, 0.036, TEAL_DEEP],
  [0.075, 0.032, PEARL],
  [0.16, 0.028, PEARL],
  [0.3, 0.027, PEARL],
  [0.4, 0.029, PEARL],
  // It swells into the collar's mouth like a ball in its socket, so no gap shows at any angle of the brush.
  [0.45, 0.035, PEARL],
  [0.485, 0.045, PEARL],
  [0.51, 0.049, PEARL],
  [0.535, 0.044, PEARL],
];

/** The head's light and its one glint, as directions seen from the pilot: x right, y up, z to the eye. */
const PEARL_LIGHT = new THREE.Vector3(-0.35, 0.8, 0.5).normalize();
const PEARL_GLINT = new THREE.Vector3(-0.42, 0.2, 0.885).normalize();

/**
 * The head's own matcap, for the cab paint's shader (rgb the light, alpha the highlight added over it). The
 * gloss paint's highlight is a small spot on the cab's round parts, but it lit the brush's broad back all at
 * once, burnt out to white, whenever the brush tilted that way. Here the glint stands where only the round
 * shoulder on the pilot's side ever faces, the back stays under near-white however the brush turns, and a
 * breath of rose and ice blue runs over it, as over pearl.
 */
export function pearlPixels(px = MATCAP_PX): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      let x = ((i + 0.5) / px) * 2 - 1;
      let y = ((j + 0.5) / px) * 2 - 1;
      const r = Math.max(1, Math.hypot(x, y) / 0.999);
      x /= r;
      y /= r;
      n.set(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
      const lit = 0.32 + 0.56 * Math.max(0, n.dot(PEARL_LIGHT));
      const rose = THREE.MathUtils.smoothstep(n.z, 0.35, 0.95);
      // The street's warm light under the rim, as on the rest of the cab.
      const street = 0.35 * Math.pow(1 - n.z, 1.6) * (1 - THREE.MathUtils.smoothstep(n.y, -0.9, 0.25));
      c.setRGB(lit * (0.93 + 0.07 * rose) + street, lit * (0.98 - 0.02 * rose) + street * 0.74, lit + street * 0.46, THREE.LinearSRGBColorSpace);
      c.convertLinearToSRGB();
      const k = (j * px + i) * 4;
      out[k] = Math.round(Math.min(1, c.r) * 255);
      out[k + 1] = Math.round(Math.min(1, c.g) * 255);
      out[k + 2] = Math.round(Math.min(1, c.b) * 255);
      out[k + 3] = Math.round(0.55 * Math.pow(Math.max(0, n.dot(PEARL_GLINT)), 70) * 255);
    }
  }
  return out;
}

export function pearlMatcap(): THREE.DataTexture {
  return matcapTexture(pearlPixels());
}

/** The head's geometry from its model file (already in metres and in the head's own frame). */
export function buildBrushHeadGeometry(mesh: PropMesh): THREE.BufferGeometry {
  return buildPropGeometry(mesh, { scaleX: 1, scaleY: 1, scaleZ: 1 });
}

/** The head when its file did not load: the same slab with round edges, in one colour. */
export function plainBrushHead(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 28, 14);
  const p = g.getAttribute('position');
  const round = (v: number, power: number): number => Math.sign(v) * Math.pow(Math.abs(v), power);
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, round(p.getX(i), 0.5) * 0.31, 0.05 + round(p.getY(i), 0.6) * 0.05, round(p.getZ(i), 0.55) * 0.18);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * The boom with the brush head on it: the housing of the boom's own model (which `buildMeshyBoomGeometry`
 * put in the boom's frame, +y from the dash to the head), and a round neck from there to the collar in
 * place of the model's spoon. One geometry, so it stays one draw. Takes the place of `boom` and disposes it.
 */
export function withBrushNeck(boom: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = boom.getAttribute('position');
  const nor = boom.getAttribute('normal');
  const uv = boom.getAttribute('uv');
  const index = boom.getIndex()!;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    if (pos.getY(a) < BOOM_KEEP_TO && pos.getY(b) < BOOM_KEEP_TO && pos.getY(c) < BOOM_KEEP_TO) kept.push(a, b, c);
  }
  // Only the corners the housing still uses are carried over.
  const slot = new Map<number, number>();
  const from: number[] = [];
  for (const v of kept) {
    if (slot.has(v)) continue;
    slot.set(v, from.length);
    from.push(v);
  }
  const ring = NECK_SIDES + 1;
  const count = from.length + NECK.length * ring;
  const outPos = new Float32Array(count * 3);
  const outNor = new Float32Array(count * 3);
  const outCol = new Float32Array(count * 3).fill(1);
  const outUv = new Float32Array(count * 2);
  from.forEach((v, i) => {
    outPos.set([pos.getX(v), pos.getY(v), pos.getZ(v)], i * 3);
    outNor.set([nor.getX(v), nor.getY(v), nor.getZ(v)], i * 3);
    if (uv) outUv.set([uv.getX(v), uv.getY(v)], i * 2);
  });
  const out = kept.map((v) => slot.get(v)!);
  NECK.forEach(([along, radius, color], r) => {
    // The slope between the rings next to this one, for a smooth outline (a step in the colour keeps its edge).
    const before = NECK[Math.max(0, r - 1)];
    const after = NECK[Math.min(NECK.length - 1, r + 1)];
    const rise = after[0] - before[0] || 1;
    const slope = -(after[1] - before[1]) / rise;
    const len = Math.hypot(1, slope);
    for (let s = 0; s < ring; s++) {
      const a = (s / NECK_SIDES) * Math.PI * 2;
      const k = from.length + r * ring + s;
      outPos.set([Math.cos(a) * radius, along, Math.sin(a) * radius], k * 3);
      outNor.set([Math.cos(a) / len, slope / len, Math.sin(a) / len], k * 3);
      outCol.set([color.r, color.g, color.b], k * 3);
      outUv.set(BOOM_WHITE_UV, k * 2);
      if (r + 1 < NECK.length && s < NECK_SIDES) {
        const up = k + ring;
        out.push(k, up, k + 1, k + 1, up, up + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  g.setIndex(out);
  g.computeBoundingSphere();
  boom.dispose();
  return g;
}
