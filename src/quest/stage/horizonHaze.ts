// G2.2: horizon haze and skyline grounding (docs/quest-cockpit.md §1, far). The cab skyline's blocks
// stand on nothing: their feet end in a hard line. The skyline's materials are the backdrop's own (they
// drive the window lights) and are not touched; this adds one mesh, the foot band: just in front of the
// standing blocks' front faces (CabSkyline.footFaces, the real face depths, not a row's back plane),
// following them: at each x it stands before the frontmost face there, and where a nearer face gives way
// to a deeper one it slants back across the gap on the deeper side, so the nearer block's side wall is
// covered from the side that sees it. It runs from a few degrees under the feet to a few degrees over them,
// in the city's horizon glow (the dome's own colour at the horizon, plain or painted),
// opaque round the feet and fading out upward, so the towers rise out of a glow instead of ending in a line.
// It fades out downward too: a painted sky is nearly dark just under its horizon, and there the band's own
// lower edge would be the line.
// The fades are eased (smoothstep of the rows' interpolated dial): the XR framebuffer blends in linear
// light, where a straight fade from an opaque glow still shows a step in its first rows.
// It is sized in degrees from the eye (its heights are recomputed each frame from the eye's place), so a
// column of the view never crosses more than HAZE_MAX_COLUMN_DEG of haze, however close the seat is to
// the skyline. One draw, alpha-blended, depth-tested, writing no depth; hidden at the table.
//
// G2 fix: the strips that covered the district skies' top edges are gone with those edges: the district
// skies are now light added to the dome (skyGlow.ts), whose black tops add nothing, so there is no seam
// left to cover, and an edge strip in that black would have drawn a dark line over the dome.

import * as THREE from 'three';
import type { Vec3 } from '../rig';
import { CAB_SKYLINE_PLACE } from './cabSkyline';
import { skyMirrorUniforms } from './paintedSky';
import { horizonGlow, type CitySkyLight, type CitySkyTime } from './skyLook';

/**
 * The foot band's angular heights (degrees from the eye): it is opaque from .footBelow under the blocks' feet
 * to .footHold over them, and fades out over .footFade more downward and .footAbove more upward. How far in front of the faces it
 * stands, the columns' spacing and its slant across a step in depth (units).
 */
export const HAZE = { footFade: 2.2, footBelow: 0.25, footHold: 1.65, footAbove: 1.6, lift: 0.1, columnStep: 3, slant: 0.3 } as const;
/** The most haze one column of the view can cross. */
export const HAZE_MAX_COLUMN_DEG = HAZE.footFade + HAZE.footBelow + HAZE.footHold + HAZE.footAbove;

/** What the haze is laid out from: the standing blocks' front faces and their feet. */
export interface HazeSource {
  footFaces: ReadonlyArray<{ x0: number; x1: number; z: number }>;
  baseY: number;
}

/** One strip (the foot band), and per column its x, z and three heights (bottom, line, top: opaque just under the line, faded out at both ends). */
export interface HazeStrip {
  kind: 'foot';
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

/** The strips' shape (pure): the foot band along the blocks' faces (its columns from footColumns, worked out once per city); empty without a drawing. Heights are zero until layOutStrips fills them. */
export function stripShape(src: HazeSource, foot: ReadonlyArray<{ x: number; z: number }> = footColumns(src.footFaces)): HazeStrip[] {
  if (foot.length === 0) return [];
  return [{ kind: 'foot', columns: foot.map(({ x, z }) => ({ x, z, y: [0, 0, 0] })) }];
}

/** Fills a shape's heights for an eye, in place (no allocation: the mesh calls it every frame): from under the feet to over them. */
export function layOutStrips(src: HazeSource, strips: HazeStrip[], eye: Vec3): HazeStrip[] {
  const H = HAZE;
  for (let si = 0; si < strips.length; si++) {
    const s = strips[si];
    for (let ci = 0; ci < s.columns.length; ci++) {
      const c = s.columns[ci];
      const d = Math.max(0.5, Math.hypot(c.x - eye.x, c.z - eye.z));
      const e = elevationTo(eye, d, src.baseY);
      c.y[0] = heightAt(eye, d, e - H.footBelow - H.footFade);
      c.y[1] = heightAt(eye, d, e + H.footHold);
      c.y[2] = heightAt(eye, d, e + H.footHold + H.footAbove);
    }
  }
  return strips;
}

/** The strips for an eye (pure: a new shape, laid out; the tests use it, the mesh lays out its own shape in place). */
export function hazeStrips(src: HazeSource, eye: Vec3): HazeStrip[] {
  return layOutStrips(src, stripShape(src), eye);
}

/**
 * Each row's dial (bottom, line, top), one way down the band, so the fragment knows where between the rows it is:
 * it fades in from the top to the line, is opaque down to HAZE_FADE_FROM, and fades out to the bottom.
 * (The G2 fix tried 0.6 at the feet, as Neon item 1 suggested: the smoke's foot gate, under 60 with the haze, read 93 at
 * Toronto's tower feet, so the feet stay opaque.)
 */
export const HAZE_ROW_DIAL = { foot: [2, 1, 0] } as const;
/** The dial .footBelow under the feet, where the band starts to fade out downward. */
export const HAZE_FADE_FROM = 2 - HAZE.footFade / (HAZE.footFade + HAZE.footBelow + HAZE.footHold);

const VERT = /* glsl */ `
  attribute float aDial;
  varying float vDial;
  void main() {
    vDial = aDial;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uGlow;
  uniform vec3 uPainted;
  uniform float uQuestMirrorOn;
  varying float vDial;
  void main() {
    float alpha = smoothstep(0.0, 1.0, vDial) * (1.0 - smoothstep(${HAZE_FADE_FROM.toFixed(4)}, 2.0, vDial));
    gl_FragColor = vec4(mix(uGlow, uPainted, uQuestMirrorOn), alpha);
    #include <colorspace_fragment>
  }
`;

export interface HorizonHaze {
  /** The haze's mesh (empty for a city with no drawing), hidden until the cab shows it. */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The strips as last laid out (world units). */
  strips: HazeStrip[];
  /**
   * Lays the strips out for the eye (cartridge units). One eye lays them out for both XR eyes: the other eye is about 3 cm away at cab scale, which
   * moves a strip's edge by far less than its 0.4° margins (the smoke measures both eyes). Allocates
   * nothing: the shape is fixed per city and the heights are written in place.
   */
  update(eye: Vec3): void;
  dispose(): void;
}

/** Builds the haze for a mounted city's cab skyline (or 3D street city), in the city's horizon glow; as its painted sky comes up (`light`), in that sky's own. */
export function buildHorizonHaze(
  skyline: { readonly footFaces: HazeSource['footFaces'] },
  skyHorizonHex: number,
  time?: CitySkyTime,
  light?: CitySkyLight,
): HorizonHaze {
  const src: HazeSource = { footFaces: skyline.footFaces, baseY: CAB_SKYLINE_PLACE.baseY };
  const glow = new THREE.Color(horizonGlow(skyHorizonHex, time));
  const material = new THREE.ShaderMaterial({
    uniforms: { uGlow: { value: glow }, uPainted: { value: light ? new THREE.Color(light.horizon) : glow }, uQuestMirrorOn: skyMirrorUniforms.uQuestMirrorOn },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  material.name = 'quest-horizon-haze';

  // The layout's shape (its strips and columns, from the faces alone) is worked out once; each update
  // only lays its heights out again, in place.
  const first = layOutStrips(src, stripShape(src), { x: 0, y: 0, z: 1e3 });
  const count = first.reduce((n, s) => n + s.columns.length * 3, 0);
  const positions = new Float32Array(count * 3);
  const dial = new Float32Array(count);
  const index: number[] = [];
  let v = 0;
  for (const s of first) {
    const rows = HAZE_ROW_DIAL[s.kind];
    s.columns.forEach((_c, i) => {
      for (let r = 0; r < 3; r++) dial[v + r] = rows[r];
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
  geometry.setAttribute('aDial', new THREE.BufferAttribute(dial, 1));
  if (index.length) geometry.setIndex(index);
  // Bounds round everything the strips can cover from any seat (they move every frame).
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(32, 10, CAB_SKYLINE_PLACE.backRowZ / 2), 250);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'quest-horizon-haze';
  mesh.visible = false;

  const haze: HorizonHaze = {
    mesh,
    strips: first,
    update(eye) {
      const strips = layOutStrips(src, first, eye);
      let w = 0;
      for (let si = 0; si < strips.length; si++) {
        const s = strips[si];
        for (let ci = 0; ci < s.columns.length; ci++) {
          const c = s.columns[ci];
          for (let r = 0; r < 3; r++) {
            positions[w++] = c.x;
            positions[w++] = c.y[r];
            positions[w++] = c.z;
          }
        }
      }
      posAttr.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
  return haze;
}
