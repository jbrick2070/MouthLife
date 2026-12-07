// G2.2: horizon haze and skyline grounding (docs/quest-cockpit.md §1, far). The cab skyline's blocks
// stand on nothing: their feet end in a hard line, and each district's flat sky ends in a straight top
// edge against the dome. The skyline's materials are the backdrop's own (they drive the window lights)
// and are not touched; this adds one mesh of soft strips instead:
// - the foot band: just in front of the standing blocks' front faces (CabSkyline.footFaces, the real
//   face depths, not a row's back plane), following them: at each x it stands before the frontmost face
//   there, and where a nearer face gives way to a deeper one it slants back across the gap on the deeper
//   side, so the nearer block's side wall is covered from the side that sees it. It runs from a little
//   under the feet to a few degrees over them, in the city's horizon glow (the dome's own colour there,
//   so under the feet it is the dome itself), opaque to just over the feet and fading out upward, so
//   the towers rise out of a glow instead of ending in a line;
// - the sky edges: just in front of each district sky (its opaque, depth-writing band), from a little
//   under its top edge (clear, so the band shows through) to the edge (the band's own top colour at its
//   district's light level, read from the district's dial each frame, so it covers the seam with the
//   same colour) and fading out over the dome above it.
// The fade is eased (smoothstep of the rows' interpolated opacity): the XR framebuffer blends in linear
// light, where a straight fade from an opaque dark glow still shows a step in its first rows.
// Both are sized in degrees from the eye (their heights are recomputed each frame from the eye's place),
// so a column of the view never crosses more than HAZE_MAX_COLUMN_DEG of haze, however close the seat
// is to the skyline. One draw, alpha-blended, depth-tested, writing no depth; hidden at the table.

import * as THREE from 'three';
import type { Vec3 } from '../rig';
import { CAB_SKYLINE_PLACE, type CabSkyline } from './cabSkyline';
import { horizonGlow } from './skyLook';

/**
 * The strips' angular heights (degrees from the eye): the foot band reaches .footBelow under the
 * blocks' feet, holds opaque .footHold over them and fades out over .footAbove more; the sky edge
 * starts .edgeBelow under the sky's top edge and fades out .edgeAbove over it. How far in front of the
 * faces they stand, the columns' spacing (the sky edges, farther off, half as close) and the foot
 * band's slant across a step in depth (units).
 */
export const HAZE = { footBelow: 0.4, footHold: 0.3, footAbove: 2.6, edgeBelow: 0.4, edgeAbove: 1.8, lift: 0.1, columnStep: 3, edgeStep: 6, slant: 0.3 } as const;
/** The most haze one column of the view can cross (the foot band and a sky edge together). */
export const HAZE_MAX_COLUMN_DEG = HAZE.footBelow + HAZE.footHold + HAZE.footAbove + HAZE.edgeBelow + HAZE.edgeAbove;
/** Districts a city can have (the sky edges' colours are one uniform each). */
export const HAZE_MAX_DISTRICTS = 6;

/** What the haze is laid out from: the standing blocks' front faces, their feet, the sky plane and the skies' top edges. */
export interface HazeSource {
  footFaces: ReadonlyArray<{ x0: number; x1: number; z: number }>;
  baseY: number;
  skyZ: number;
  skyTops: ReadonlyArray<{ x0: number; x1: number; y: number; district: number }>;
}

/** One strip: its kind (the foot band, or district `d`'s sky edge), and per column its x, z and three heights (bottom, line, top: opaque from bottom to line). */
export interface HazeStrip {
  kind: 'foot' | 'edge';
  district: number;
  columns: { x: number; z: number; y: [number, number, number] }[];
}

const D2R = Math.PI / 180;

/** The x of each column across [x0, x1], about `step` apart, both ends included. */
function columnsAcross(x0: number, x1: number, step: number): number[] {
  const n = Math.max(1, Math.ceil((x1 - x0) / step));
  return Array.from({ length: n + 1 }, (_v, i) => x0 + ((x1 - x0) * i) / n);
}

/** A height at the elevation `deg` (degrees) over the eye, `d` units away on the level. */
const heightAt = (eye: Vec3, d: number, deg: number) => eye.y + d * Math.tan(Math.max(-89, Math.min(89, deg)) * D2R);
const elevationTo = (eye: Vec3, d: number, y: number) => Math.atan2(y - eye.y, d) / D2R;

/**
 * The foot band's columns (x, z: before the frontmost face at each x, empty where no face is): runs of
 * constant depth, each spanned by columns about HAZE.columnStep apart; where a nearer run gives way to a
 * deeper one the band slants back over HAZE.slant on the deeper side. A gap between faces takes the
 * nearer of its neighbours' depths. Pure: the shape depends on the faces alone, never on the eye.
 */
export function footColumns(faces: HazeSource['footFaces']): { x: number; z: number }[] {
  if (faces.length === 0) return [];
  // The faces' ends, as breakpoints (ends within a millionth of a unit are one).
  const xs: number[] = [];
  for (const x of faces.flatMap((f) => [f.x0, f.x1]).sort((a, b) => a - b)) if (xs.length === 0 || x - xs[xs.length - 1] > 1e-6) xs.push(x);
  const runs: { a: number; b: number; z: number }[] = [];
  for (let i = 1; i < xs.length; i++) {
    const mid = (xs[i - 1] + xs[i]) / 2;
    let z = -Infinity;
    for (const f of faces) if (f.x0 < mid && f.x1 > mid) z = Math.max(z, f.z);
    runs.push({ a: xs[i - 1], b: xs[i], z });
  }
  runs.forEach((r, i) => {
    if (r.z > -Infinity) return;
    const left = runs.slice(0, i).reverse().find((q) => q.z > -Infinity)?.z ?? -Infinity;
    const right = runs.slice(i + 1).find((q) => q.z > -Infinity)?.z ?? -Infinity;
    r.z = Math.max(left, right);
  });
  const merged: typeof runs = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && last.z === r.z) last.b = r.b;
    else merged.push({ ...r });
  }
  const out: { x: number; z: number }[] = [];
  merged.forEach((r, i) => {
    // Each run gives up HAZE.slant (at most a third of itself) to a nearer neighbour on that side.
    const give = Math.min(HAZE.slant, (r.b - r.a) / 3);
    const a = i > 0 && merged[i - 1].z > r.z ? r.a + give : r.a;
    const b = i < merged.length - 1 && merged[i + 1].z > r.z ? r.b - give : r.b;
    for (const x of columnsAcross(a, b, HAZE.columnStep)) out.push({ x, z: r.z + HAZE.lift });
  });
  return out;
}

/**
 * The strips for an eye (pure: the mesh and the tests share it): the foot band along the blocks' faces,
 * and an edge for each district sky (a city whose drawing has no district skies gets the foot band
 * alone). Empty without a drawing.
 */
export function hazeStrips(src: HazeSource, eye: Vec3): HazeStrip[] {
  const foot = footColumns(src.footFaces);
  if (foot.length === 0) return [];
  const H = HAZE;
  const out: HazeStrip[] = [];
  out.push({
    kind: 'foot',
    district: -1,
    columns: foot.map(({ x, z }) => {
      const d = Math.max(0.5, Math.hypot(x - eye.x, z - eye.z));
      const e = elevationTo(eye, d, src.baseY);
      return { x, z, y: [heightAt(eye, d, e - H.footBelow), heightAt(eye, d, e + H.footHold), heightAt(eye, d, e + H.footHold + H.footAbove)] };
    }),
  });
  const sz = src.skyZ + H.lift;
  for (const t of src.skyTops) {
    out.push({
      kind: 'edge',
      district: t.district,
      columns: columnsAcross(t.x0, t.x1, H.edgeStep).map((x) => {
        const d = Math.max(0.5, Math.hypot(x - eye.x, sz - eye.z));
        const e = elevationTo(eye, d, t.y);
        return { x, z: sz, y: [heightAt(eye, d, e - H.edgeBelow), t.y, heightAt(eye, d, e + H.edgeAbove)] };
      }),
    });
  }
  return out;
}

/** Each row's opacity (bottom, line, top), eased in the fragment: the foot band is opaque under the feet and to just over them, and fades out above; the sky edge fades in to the top edge and out over it. */
export const HAZE_ROW_ALPHA = { foot: [1, 1, 0], edge: [0, 1, 0] } as const;

const VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aKind;
  uniform vec3 uGlow;
  uniform vec3 uTop[${HAZE_MAX_DISTRICTS}];
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    int k = int(aKind + 0.5);
    vColor = k == 0 ? uGlow : uTop[k - 1];
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(vColor, smoothstep(0.0, 1.0, vAlpha));
    #include <colorspace_fragment>
  }
`;

export interface HorizonHaze {
  /** The haze's mesh (empty for a city with no drawing), hidden until the cab shows it. */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The strips as last laid out (world units). */
  strips: HazeStrip[];
  /** Lays the strips out for the eye (cartridge units) and takes each district sky's light level from its dial. */
  update(eye: Vec3): void;
  dispose(): void;
}

/**
 * Builds the haze for a mounted city's cab skyline, in the city's horizon glow. The sky edges take each
 * district sky's top colour times its dial's colour (the backdrop's material: its light level and
 * twinkle) every update.
 */
export function buildHorizonHaze(skyline: CabSkyline, skyHorizonHex: number): HorizonHaze {
  const src: HazeSource = { footFaces: skyline.footFaces, baseY: CAB_SKYLINE_PLACE.baseY, skyZ: CAB_SKYLINE_PLACE.skyZ, skyTops: skyline.skyTops };
  const glow = new THREE.Color(horizonGlow(skyHorizonHex));
  const tops = Array.from({ length: HAZE_MAX_DISTRICTS }, () => new THREE.Color(0, 0, 0));
  const material = new THREE.ShaderMaterial({
    uniforms: { uGlow: { value: glow }, uTop: { value: tops } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  material.name = 'quest-horizon-haze';

  // The layout's shape (its strips and columns) never changes; only the heights do.
  const first = hazeStrips(src, { x: 0, y: 0, z: 1e3 });
  const count = first.reduce((n, s) => n + s.columns.length * 3, 0);
  const positions = new Float32Array(count * 3);
  const alpha = new Float32Array(count);
  const kind = new Float32Array(count);
  const index: number[] = [];
  let v = 0;
  for (const s of first) {
    const rows = HAZE_ROW_ALPHA[s.kind];
    s.columns.forEach((_c, i) => {
      for (let r = 0; r < 3; r++) {
        alpha[v + r] = rows[r];
        kind[v + r] = s.kind === 'foot' ? 0 : Math.min(HAZE_MAX_DISTRICTS, s.district + 1);
      }
      if (i > 0) {
        for (let r = 0; r < 2; r++) {
          // Column i-1 and i, rows r and r+1, wound to face +z (the seat's side).
          const a = v - 3 + r;
          const b = v + r;
          index.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
      v += 3;
    });
  }
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geometry.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  if (index.length) geometry.setIndex(index);
  // Bounds round everything the strips can cover from any seat (they move every frame).
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(32, 10, CAB_SKYLINE_PLACE.skyZ / 2), 200);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'quest-horizon-haze';
  mesh.visible = false;

  const dials = new Map<number, THREE.Color>();
  for (const l of skyline.lights) if (l.step === -1 && l.group === -1) dials.set(l.district, (l.mesh.material as THREE.MeshBasicMaterial).color);

  const haze: HorizonHaze = {
    mesh,
    strips: first,
    update(eye) {
      const strips = hazeStrips(src, eye);
      let w = 0;
      for (const s of strips) {
        for (const c of s.columns) {
          for (let r = 0; r < 3; r++) {
            positions[w++] = c.x;
            positions[w++] = c.y[r];
            positions[w++] = c.z;
          }
        }
      }
      posAttr.needsUpdate = true;
      for (const t of skyline.skyTops) {
        if (t.district >= HAZE_MAX_DISTRICTS) continue;
        const dial = dials.get(t.district);
        tops[t.district].copy(t.color);
        if (dial) tops[t.district].multiply(dial);
      }
      haze.strips = strips;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
  return haze;
}
