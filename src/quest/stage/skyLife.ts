// G2.3: skyline life (docs/quest-cockpit.md §1, far): red aircraft-warning beacons blinking on the
// tallest roofs, and two slow searchlight beams sweeping the sky behind the skyline. The far flyer of the
// art plan is left out (the plan's own first cut, to stay inside the draw budget).
//
// - Beacons: where they stand comes from the same drawing the skyline is built from (the cab skyline's
//   roofs, the tallest per district: tallestRoofs). They are drawn as instances of the cab's own halo
//   batch (CabLamps.setBeacons, G1.4): no draw of their own. That batch rides the cab, so each frame the
//   beacons' world places are brought into the cab's frame, and they stay on their roofs through a snap
//   turn or a drive.
// - Beams: two tapered soft quads in one mesh (one draw), from the ground behind the back row up past
//   the skyline, turned to face the eye about their own axis in the vertex shader, fading along their
//   length and across (pow(across, 1.35), soft to the edges). They stand in front of the district skies
//   and behind every block, so the towers hide their feet. (G2 fix, Neon item 5: they were one triangle
//   each, zero wide at the foot with an across² falloff, and read as 1 px wires: 3-4 px across in the
//   smoke's cross-section; now 10-12 px at its pinned pose.) The plan held them under 2° wide at the tip;
//   a soft band that reads at all is wider than that at the tip, where it has faded out: the tip is
//   under 5° from anywhere on the board, the foot under 2°.
// - A city with no drawing gets fixed anchors (BARE_ANCHORS): low beacons and the same two beams, so the
//   bare city has a far layer too.
//
// Reduce Motion: the beacons hold steady (no blink) and the beams stand still at their resting angles.

import * as THREE from 'three';
import type { WorldCartridge } from '../../engine/types';
import type { Vec3 } from '../rig';
import { CAB_SKYLINE_PLACE, tallestRoofs, type SkylineRoof } from './cabSkyline';

/**
 * The beacons: how many per district, at most in all (the halo batch's spare slots), their halo's radius
 * (cartridge units; drawn at most .maxDeg across from the eye, under the halo guard's 4°), how far over
 * the roof the light's middle stands (a share of the radius), their colour, the blink (period, seconds;
 * its low and high strengths, and its sharpness) and the strength under Reduce Motion.
 */
export const BEACON = {
  perDistrict: 2,
  max: 8,
  radius: 0.55,
  maxDeg: 3,
  lift: 0.8,
  color: 0xff3b30,
  period: 2.4,
  low: 0.08,
  high: 1,
  sharp: 3,
  steady: 0.8,
} as const;

/** A beacon: its middle (cartridge units) and its blink's phase (a share of the period). */
export interface BeaconAnchor {
  centre: Vec3;
  phase: number;
}

/**
 * A beam: its foot (x as a share of the board's width, z and y cartridge units), its length, its width at
 * the foot and at the tip (units), its resting tilt across (degrees, toward +x) and how far it swings either side of it,
 * the swing's period (seconds) and phase (a share of it), and how far it leans back from the board (degrees).
 */
export interface BeamSpec {
  xShare: number;
  z: number;
  y: number;
  length: number;
  base: number;
  width: number;
  tilt: number;
  swing: number;
  period: number;
  phase: number;
  lean: number;
}

export const BEAMS: readonly [BeamSpec, BeamSpec] = [
  { xShare: 0.3, z: -11, y: CAB_SKYLINE_PLACE.baseY, length: 34, base: 0.35, width: 2.4, tilt: -10, swing: 22, period: 26, phase: 0, lean: 8 },
  { xShare: 0.74, z: -11.5, y: CAB_SKYLINE_PLACE.baseY, length: 34, base: 0.35, width: 2.4, tilt: 12, swing: 20, period: 34, phase: 0.4, lean: 7 },
];
/**
 * The beams' colour (linear additive, sRGB hex) and their opacity at the foot (fading to 0 at the tip). G2 had raised it to
 * 0.45 for the thin triangles; the quads read without that (the smoke's cross-sections 10-11 px at 0.32), so it is back.
 */
export const BEAM_LOOK = { color: 0xd8ecff, alpha: 0.32 } as const;

/** The anchors for a city with no drawing: beacons low on the far horizon (x as a share of the board's width). */
export const BARE_ANCHORS: ReadonlyArray<{ xShare: number; y: number; z: number }> = [
  { xShare: 0.16, y: 2.4, z: -12 },
  { xShare: 0.5, y: 3.4, z: -13 },
  { xShare: 0.84, y: 2.2, z: -12 },
];

const D2R = Math.PI / 180;

/** The beacons for a mounted city (pure): on its tallest roofs, or at the bare anchors without a drawing. Each blinks out of step with the next. */
export function beaconAnchors(skyline: { readonly roofs: readonly SkylineRoof[] }, cartridge: WorldCartridge): BeaconAnchor[] {
  const lift = BEACON.radius * BEACON.lift;
  const roofs = tallestRoofs(skyline.roofs, BEACON.perDistrict).slice(0, BEACON.max);
  const places = roofs.length > 0 ? roofs.map((r) => ({ x: r.x, y: r.y + lift, z: r.z })) : BARE_ANCHORS.map((a) => ({ x: a.xShare * cartridge.worldWidth, y: a.y, z: a.z }));
  return places.map((centre, i) => ({ centre, phase: (i * 0.37) % 1 }));
}

/** A beacon's strength at a time (seconds): a sharp blink between BEACON.low and .high; steady under Reduce Motion. */
export function beaconStrength(phase: number, timeSec: number, reducedMotion: boolean): number {
  if (reducedMotion) return BEACON.steady;
  const c = Math.cos(2 * Math.PI * (timeSec / BEACON.period + phase));
  const pulse = Math.max(0, c) ** BEACON.sharp;
  return BEACON.low + (BEACON.high - BEACON.low) * pulse;
}

/** A beam's tilt across now (degrees): its resting tilt, swinging slowly; at rest under Reduce Motion. */
export function beamTilt(spec: BeamSpec, timeSec: number, reducedMotion: boolean): number {
  const t = reducedMotion ? 0 : timeSec;
  return spec.tilt + spec.swing * Math.sin(2 * Math.PI * (t / spec.period + spec.phase));
}

/** A beam's foot and tip now (cartridge units), written into `foot` and `tip`. */
export function beamAxisInto(spec: BeamSpec, worldWidth: number, timeSec: number, reducedMotion: boolean, foot: Vec3, tip: Vec3): void {
  foot.x = spec.xShare * worldWidth;
  foot.y = spec.y;
  foot.z = spec.z;
  const a = beamTilt(spec, timeSec, reducedMotion) * D2R;
  const l = spec.lean * D2R;
  const L = spec.length;
  tip.x = foot.x + L * Math.sin(a) * Math.cos(l);
  tip.y = foot.y + L * Math.cos(a) * Math.cos(l);
  tip.z = foot.z - L * Math.sin(l);
}

/** A beam's foot and tip now (cartridge units). */
export function beamAxis(spec: BeamSpec, worldWidth: number, timeSec: number, reducedMotion: boolean): { foot: Vec3; tip: Vec3 } {
  const out = { foot: { x: 0, y: 0, z: 0 }, tip: { x: 0, y: 0, z: 0 } };
  beamAxisInto(spec, worldWidth, timeSec, reducedMotion, out.foot, out.tip);
  return out;
}

const BEAM_VERT = /* glsl */ `
  attribute vec3 aAxis;
  attribute float aSide;
  attribute float aAlong;
  attribute float aWidth;
  varying float vSideW;
  varying float vWidth;
  varying float vAlong;
  void main() {
    // Across the beam as side times width, and the width, both straight-line in the world over each
    // triangle: their ratio is the true share across at every fragment, with no crease at the quad's
    // diagonal (a plain side would bend there, as the quad is a trapezoid).
    vSideW = aSide * aWidth;
    vWidth = aWidth;
    vAlong = aAlong;
    // Turned about the beam's own axis to face the eye: each end's two corners go out across the axis,
    // in the plane facing the eye.
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 axis = normalize(mat3(modelMatrix) * aAxis);
    vec3 across = normalize(cross(axis, world.xyz - cameraPosition));
    world.xyz += across * (0.5 * aWidth * aSide);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vSideW;
  varying float vWidth;
  varying float vAlong;
  void main() {
    // The middle is brightest, soft out to the edges; clear at the tip.
    float across = 1.0 - min(1.0, abs(vSideW) / vWidth);
    gl_FragColor = vec4(uColor, uAlpha * (1.0 - vAlong) * pow(across, 1.35));
    #include <colorspace_fragment>
  }
`;

export interface Searchlights {
  /** The two beams: one mesh, hidden until the cab shows it. */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Lays the beams out for a time (seconds). */
  update(timeSec: number, reducedMotion: boolean): void;
  dispose(): void;
}

/** Corners per beam: the foot's two, then the tip's two (BEAM_CORNER_ALONG and BEAM_CORNER_SIDE give each one's end and side). */
export const BEAM_CORNERS = 4;
export const BEAM_CORNER_ALONG = [0, 0, 1, 1] as const;
export const BEAM_CORNER_SIDE = [-1, 1, -1, 1] as const;

/** The two searchlight beams for a city (on the board's width), one draw. Optional `zShift` moves them behind a 3D street city. */
export function buildSearchlights(worldWidth: number, zShift = 0): Searchlights {
  const distScale = zShift < 0 ? ((27 - zShift) / 27) * 1.15 : 1;
  const n = BEAMS.length * BEAM_CORNERS;
  const positions = new Float32Array(n * 3);
  const axis = new Float32Array(n * 3);
  const side = new Float32Array(BEAMS.flatMap(() => [...BEAM_CORNER_SIDE]));
  const along = new Float32Array(BEAMS.flatMap(() => [...BEAM_CORNER_ALONG]));
  const width = new Float32Array(BEAMS.flatMap((b) => BEAM_CORNER_ALONG.map((a) => (a === 0 ? b.base : b.width) * distScale)));
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const axisAttr = new THREE.BufferAttribute(axis, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aAxis', axisAttr);
  geometry.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geometry.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
  geometry.setAttribute('aWidth', new THREE.BufferAttribute(width, 1));
  // Two triangles per beam: foot left, foot right, tip left; tip left, foot right, tip right.
  geometry.setIndex(BEAMS.flatMap((_b, k) => [0, 1, 2, 2, 1, 3].map((c) => k * BEAM_CORNERS + c)));
  // Round everything a beam can sweep through.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(worldWidth / 2, 12 * distScale, -12 + zShift), 80 * distScale);
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(BEAM_LOOK.color) }, uAlpha: { value: BEAM_LOOK.alpha } },
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  material.name = 'quest-searchlights';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'quest-searchlights';
  mesh.visible = false;
  // After the haze (which they stand in front of at the sky's edge), before the cab's halos.
  mesh.renderOrder = -0.25;

  // Scratch for the per-frame layout (no allocation per frame).
  const foot = { x: 0, y: 0, z: 0 };
  const tip = { x: 0, y: 0, z: 0 };
  const lights: Searchlights = {
    mesh,
    update(timeSec, reducedMotion) {
      for (let b = 0; b < BEAMS.length; b++) {
        beamAxisInto(BEAMS[b], worldWidth, timeSec, reducedMotion, foot, tip);
        const footZ = foot.z + zShift;
        const dx = (tip.x - foot.x) * distScale;
        const dy = (tip.y - foot.y) * distScale;
        const dz = (tip.z - foot.z) * distScale;
        const tipX = foot.x + dx;
        const tipY = foot.y + dy;
        const tipZ = footZ + dz;
        for (let k = 0; k < BEAM_CORNERS; k++) {
          const isFoot = BEAM_CORNER_ALONG[k] === 0;
          const i = (b * BEAM_CORNERS + k) * 3;
          positions[i] = isFoot ? foot.x : tipX;
          positions[i + 1] = isFoot ? foot.y : tipY;
          positions[i + 2] = isFoot ? footZ : tipZ;
          axis[i] = dx;
          axis[i + 1] = dy;
          axis[i + 2] = dz;
        }
      }
      posAttr.needsUpdate = true;
      axisAttr.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
  lights.update(0, true);
  return lights;
}
