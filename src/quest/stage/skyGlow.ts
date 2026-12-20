// G2 fix (Neon item 1): the district skies as a glow on the cab's sky, not a board in front of it.
//
// The skyline drawings paint each district's sky as stacked bands, pale at the foot, orange, then deep
// blue, fading to black at the top (7.6 drawing units up), all times the district's dial (0.14 dirty, 1
// sealed). On the table the flat backdrop stands against a black sky, so that black top is the sky. In
// the cab the same bands stood as opaque quads 18 units north, in front of the cab's own dome (G2.1),
// which is a lit teal there: from the start they covered 0-31° of the view, and their upper half (deep
// blue to black, times the dial) made a dark band, 1-18 in luminance, between the orange below (66)
// and the dome over them (42-50). The G2 smoke's trough gate measured it at 40-106 below both sides.
//
// So in the cab they are drawn as light added to the dome instead: one additive mesh of all the
// district skies' bands (the cab skyline's own sky geometry and colours), each district times its own
// dial's colour, read from the backdrop's dial material every frame (so a district still brightens as
// it is cleaned). Black adds nothing, so each band fades into the dome above it; but a colour falling
// in a straight line to black still shows a crease where it stops (the screen's sRGB curve is steepest
// near black: the smoke measured a step of 13 over a dark dome at the sealed level), so the top
// GLOW_TOP_FEATHER units also fade on a smoothstep, ending flat. Its two outer ends fade out over
// GLOW_FEATHER units. The opaque sky meshes stay in the cab skyline (they are
// its district lights' handles, and their material is the dial this reads) but are no longer drawn.
// One draw for all districts, depth-tested, writing no depth, behind the haze and the beams.
// The glow stands in the cab skyline group's parent, beside the group (QuestStage puts it there), so the
// sky meshes are taken in that frame: their whole chain, the group's own transform included.
//
// The glow is the largest blended layer the cab draws, so each district's sky is cut off where it adds
// less than GLOW_TRIM_LEVEL (of 255, in any channel, on screen) even at its brightest dial: its top rows,
// deep blue falling to black times the top feather. The screen's sRGB curve is steep near black, so that
// is only the top half unit or so (6 units down, the feather's foot, a sealed sky still adds about 100);
// the cut keeps each kept triangle's colours exactly, and the fade still runs from the district's own top.

import * as THREE from 'three';
import { CAB_SKYLINE_PLACE, type CabSkyline } from './cabSkyline';

/** Districts a city can have (one dial uniform each). */
export const GLOW_MAX_DISTRICTS = 6;
/** How far in from each outer end the glow fades out (cartridge units). */
export const GLOW_FEATHER = 24;
/** How far down from each district sky's top the glow also fades on a smoothstep (cartridge units). */
export const GLOW_TOP_FEATHER = 6;
/** A district sky's glow is cut off above the height where it adds less than this (levels of 255, any channel, on screen) at its brightest dial. */
export const GLOW_TRIM_LEVEL = 1;
/** The step (cartridge units) the cut is searched down in from each district sky's top. */
const TRIM_SEARCH_STEP = 0.01;

const VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aDistrict;
  attribute float aTop;
  uniform vec3 uDial[${GLOW_MAX_DISTRICTS}];
  varying vec3 vColor;
  varying float vX;
  varying float vBelowTop;
  void main() {
    vColor = aColor * uDial[int(aDistrict + 0.5)];
    vX = position.x;
    vBelowTop = aTop - position.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform vec2 uEnds;
  uniform float uFeather;
  uniform float uTopFeather;
  varying vec3 vColor;
  varying float vX;
  varying float vBelowTop;
  void main() {
    float fade = smoothstep(uEnds.x, uEnds.x + uFeather, vX) * (1.0 - smoothstep(uEnds.y - uFeather, uEnds.y, vX)) * smoothstep(0.0, uTopFeather, vBelowTop);
    gl_FragColor = vec4(vColor * fade, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface SkyGlow {
  /** The glow's mesh (no geometry for a city whose drawing has no district skies), hidden until the cab shows it. */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Each district's dial colour (linear) as drawn now, by district. */
  readonly dials: readonly THREE.Color[];
  /** Takes each district's light level from its dial (call after the backdrop has moved its dials this frame). */
  update(): void;
  dispose(): void;
}

/** A linear colour channel as the screen shows it, in levels of 255 (sRGB). */
function screenLevels(linear: number): number {
  return 255 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** One corner of a district sky's triangle: where it stands (in the glow's frame) and its colour (linear). */
interface Corner {
  p: THREE.Vector3;
  c: [number, number, number];
}

const lerpCorner = (a: Corner, b: Corner, t: number): Corner => ({
  p: a.p.clone().lerp(b.p, t),
  c: [a.c[0] + (b.c[0] - a.c[0]) * t, a.c[1] + (b.c[1] - a.c[1]) * t, a.c[2] + (b.c[2] - a.c[2]) * t],
});

/** The brightest channel any of these triangles has along height y (each triangle's colour is flat-interpolated, so it is at an edge). */
function brightestAt(tris: readonly Corner[][], y: number): number {
  let best = 0;
  for (const t of tris) {
    for (let k = 0; k < 3; k++) {
      const a = t[k];
      const b = t[(k + 1) % 3];
      const lo = Math.min(a.p.y, b.p.y);
      const hi = Math.max(a.p.y, b.p.y);
      if (y < lo - 1e-9 || y > hi + 1e-9) continue;
      const c = hi - lo < 1e-9 ? a.c.map((v, i) => Math.max(v, b.c[i])) : lerpCorner(a, b, (y - a.p.y) / (b.p.y - a.p.y)).c;
      best = Math.max(best, ...c);
    }
  }
  return best;
}

/**
 * The height above which a district sky adds less than GLOW_TRIM_LEVEL at its brightest dial (1): from its
 * top down, the colour there times the top feather, as the screen shows it. Its top when even the top row
 * adds that much.
 */
function glowTrimHeight(tris: readonly Corner[][], top: number, topFeather = GLOW_TOP_FEATHER): number {
  // Up to GLOW_TOP_FEATHER / TRIM_SEARCH_STEP (600) steps, each lerping a few corners: this runs once per
  // district sky when a city is built, never per frame.
  let cut = top;
  for (let y = top; y > top - topFeather; y -= TRIM_SEARCH_STEP) {
    if (screenLevels(brightestAt(tris, y) * smoothstep(0, topFeather, top - y)) >= GLOW_TRIM_LEVEL) break;
    cut = y;
  }
  return cut;
}

/** The part of a triangle at or under height y, as triangles (winding kept; colours interpolated along the cut edges). */
function clipUnder(t: readonly Corner[], y: number): Corner[][] {
  const out: Corner[] = [];
  for (let k = 0; k < 3; k++) {
    const a = t[k];
    const b = t[(k + 1) % 3];
    const aIn = a.p.y <= y;
    const bIn = b.p.y <= y;
    if (aIn) out.push(a);
    if (aIn !== bIn) out.push(lerpCorner(a, b, (y - a.p.y) / (b.p.y - a.p.y)));
  }
  const tris: Corner[][] = [];
  for (let k = 1; k + 1 < out.length; k++) {
    const tri = [out[0], out[k], out[k + 1]];
    const area = new THREE.Vector3().subVectors(tri[1].p, tri[0].p).cross(new THREE.Vector3().subVectors(tri[2].p, tri[0].p)).length();
    if (area > 1e-9) tris.push(tri);
  }
  return tris;
}

/** The glow for a mounted city's cab skyline, from its district sky meshes (which it stops drawing). It belongs in the cab skyline group's parent. */
export function buildSkyGlow(skyline: CabSkyline, zShift = 0): SkyGlow {
  const s = zShift < 0 ? (34 - zShift) / 34 : 1;
  const topFeather = GLOW_TOP_FEATHER * s;
  const feather = GLOW_FEATHER * s;
  const skies = skyline.lights.filter((l) => l.step === -1 && l.group === -1 && l.district < GLOW_MAX_DISTRICTS);
  const positions: number[] = [];
  const colors: number[] = [];
  const district: number[] = [];
  const tops: number[] = [];
  let x0 = Infinity;
  let x1 = -Infinity;
  // Each sky mesh's whole chain, the cab skyline group's own transform included, into the group's parent's frame.
  skyline.group.updateWorldMatrix(true, true);
  const fromWorld = new THREE.Matrix4();
  if (skyline.group.parent) fromWorld.copy(skyline.group.parent.matrixWorld).invert();
  const toGlow = new THREE.Matrix4();
  const rawSkies: Array<{ district: number; mesh: THREE.Mesh; tris: Corner[][] }> = [];
  let origX0 = Infinity;
  let origX1 = -Infinity;
  for (const l of skies) {
    // Drawn as a plain triangle list, so an indexed piece is unrolled first.
    const src = l.mesh.geometry.index ? l.mesh.geometry.toNonIndexed() : l.mesh.geometry;
    const pos = src.getAttribute('position');
    const col = src.getAttribute('color');
    toGlow.multiplyMatrices(fromWorld, l.mesh.matrixWorld);
    const tris: Corner[][] = [];
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const tri = [0, 1, 2].map((k) => {
        const p = new THREE.Vector3().fromBufferAttribute(pos, i + k).applyMatrix4(toGlow);
        if (p.x < origX0) origX0 = p.x;
        if (p.x > origX1) origX1 = p.x;
        return { p, c: [col.getX(i + k), col.getY(i + k), col.getZ(i + k)] as [number, number, number] };
      });
      tris.push(tri);
    }
    rawSkies.push({ district: l.district, mesh: l.mesh, tris });
  }
  const cx = Number.isFinite(origX0) && Number.isFinite(origX1) ? (origX0 + origX1) * 0.5 : 0;
  const baseY = CAB_SKYLINE_PLACE.baseY;
  for (const entry of rawSkies) {
    const tris = entry.tris;
    for (const t of tris) {
      for (const v of t) {
        if (s !== 1) {
          v.p.x = cx + (v.p.x - cx) * s;
          v.p.y = baseY + (v.p.y - baseY) * s;
        }
        v.p.z += zShift;
      }
    }
    const top = tris.reduce((m, t) => Math.max(m, ...t.map((v) => v.p.y)), -Infinity);
    const cut = glowTrimHeight(tris, top, topFeather);
    for (const t of tris) {
      for (const kept of clipUnder(t, cut)) {
        for (const v of kept) {
          // The fade runs from the district's own top, not the cut, so every kept pixel is as it was.
          tops.push(top);
          positions.push(v.p.x, v.p.y, v.p.z);
          colors.push(v.c[0], v.c[1], v.c[2]);
          district.push(entry.district);
          x0 = Math.min(x0, v.p.x);
          x1 = Math.max(x1, v.p.x);
        }
      }
    }
    entry.mesh.visible = false;
  }
  const dials = Array.from({ length: GLOW_MAX_DISTRICTS }, () => new THREE.Color(0, 0, 0));
  const material = new THREE.ShaderMaterial({
    uniforms: { uDial: { value: dials }, uEnds: { value: new THREE.Vector2(x0, x1) }, uFeather: { value: feather }, uTopFeather: { value: topFeather } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  material.name = 'quest-sky-glow';
  const geometry = new THREE.BufferGeometry();
  if (positions.length) {
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aDistrict', new THREE.Float32BufferAttribute(district, 1));
    geometry.setAttribute('aTop', new THREE.Float32BufferAttribute(tops, 1));
    geometry.computeBoundingSphere();
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'quest-sky-glow';
  mesh.visible = false;
  // The farthest blended layer: before the haze (−0.5) and the beams (−0.25).
  mesh.renderOrder = -0.75;
  const sources = skies.map((l) => ({ district: l.district, color: (l.mesh.material as THREE.MeshBasicMaterial).color }));

  const glow: SkyGlow = {
    mesh,
    dials,
    update() {
      for (let i = 0; i < sources.length; i++) dials[sources[i].district].copy(sources[i].color);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
  glow.update();
  return glow;
}
