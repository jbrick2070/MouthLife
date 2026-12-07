// G2.3: skyline life (docs/quest-cockpit.md §1, far): red aircraft-warning beacons blinking on the
// tallest roofs, and two slow searchlight beams sweeping the sky behind the skyline. The far flyer of the
// art plan is left out (the plan's own first cut, to stay inside the draw budget).
//
// - Beacons: where they stand comes from the same drawing the skyline is built from (the cab skyline's
//   roofs, the tallest per district: tallestRoofs). They are drawn as instances of the cab's own halo
//   batch (CabLamps.setBeacons, G1.4): no draw of their own. That batch rides the cab, so each frame the
//   beacons' world places are brought into the cab's frame, and they stay on their roofs through a snap
//   turn or a drive.
// - Beams: two long thin additive triangles in one mesh (one draw), from the ground behind the back row
//   up past the skyline, turned to face the eye about their own axis in the vertex shader, fading along
//   their length and across. They stand in front of the district skies and behind every block, so the
//   towers hide their feet. Each is under 2° wide at its tip from anywhere on the board.
// - A city with no drawing gets fixed anchors (BARE_ANCHORS): low beacons and the same two beams, so the
//   bare city has a far layer too.
//
// Reduce Motion: the beacons hold steady (no blink) and the beams stand still at their resting angles.

import * as THREE from 'three';
import type { WorldCartridge } from '../../engine/types';
import type { Vec3 } from '../rig';
import { CAB_SKYLINE_PLACE, tallestRoofs, type CabSkyline } from './cabSkyline';

/**
 * The beacons: how many per district, at most in all (the halo batch's spare slots), their halo's radius
 * (cartridge units; drawn at most .maxDeg across from the eye, under the halo guard's 4°), how far over
 * the roof the light's middle stands (a share of the radius), their colour, the blink (period, seconds;
 * its low and high strengths, and its sharpness) and the strength under Reduce Motion.
 */
export const BEACON = {
  perDistrict: 2,
  max: 8,
  radius: 0.3,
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
 * the tip (units), its resting tilt across (degrees, toward +x) and how far it swings either side of it,
 * the swing's period (seconds) and phase (a share of it), and how far it leans back from the board (degrees).
 */
export interface BeamSpec {
  xShare: number;
  z: number;
  y: number;
  length: number;
  width: number;
  tilt: number;
  swing: number;
  period: number;
  phase: number;
  lean: number;
}

export const BEAMS: readonly [BeamSpec, BeamSpec] = [
  { xShare: 0.3, z: -11, y: CAB_SKYLINE_PLACE.baseY, length: 34, width: 1, tilt: -10, swing: 22, period: 26, phase: 0, lean: 8 },
  { xShare: 0.74, z: -11.5, y: CAB_SKYLINE_PLACE.baseY, length: 34, width: 1, tilt: 12, swing: 20, period: 34, phase: 0.4, lean: 7 },
];
/** The beams' colour (linear additive, sRGB hex) and their opacity at the foot (fading to 0 at the tip). */
export const BEAM_LOOK = { color: 0xd8ecff, alpha: 0.45 } as const;

/** The anchors for a city with no drawing: beacons low on the far horizon (x as a share of the board's width). */
export const BARE_ANCHORS: ReadonlyArray<{ xShare: number; y: number; z: number }> = [
  { xShare: 0.16, y: 2.4, z: -12 },
  { xShare: 0.5, y: 3.4, z: -13 },
  { xShare: 0.84, y: 2.2, z: -12 },
];

const D2R = Math.PI / 180;

/** The beacons for a mounted city (pure): on its tallest roofs, or at the bare anchors without a drawing. Each blinks out of step with the next. */
export function beaconAnchors(skyline: CabSkyline, cartridge: WorldCartridge): BeaconAnchor[] {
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

/** A beam's foot and tip now (cartridge units). */
export function beamAxis(spec: BeamSpec, worldWidth: number, timeSec: number, reducedMotion: boolean): { foot: Vec3; tip: Vec3 } {
  const foot = { x: spec.xShare * worldWidth, y: spec.y, z: spec.z };
  const a = beamTilt(spec, timeSec, reducedMotion) * D2R;
  const l = spec.lean * D2R;
  const L = spec.length;
  return { foot, tip: { x: foot.x + L * Math.sin(a) * Math.cos(l), y: foot.y + L * Math.cos(a) * Math.cos(l), z: foot.z - L * Math.sin(l) } };
}

const BEAM_VERT = /* glsl */ `
  attribute vec3 aAxis;
  attribute float aSide;
  attribute float aAlong;
  uniform float uWidth;
  varying float vSide;
  varying float vAlong;
  void main() {
    vSide = aSide;
    vAlong = aAlong;
    // Turned about the beam's own axis to face the eye: the tip's corners go out across the axis, in
    // the plane facing the eye.
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 axis = normalize(mat3(modelMatrix) * aAxis);
    vec3 across = normalize(cross(axis, world.xyz - cameraPosition));
    world.xyz += across * (0.5 * uWidth * aSide * aAlong);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vSide;
  varying float vAlong;
  void main() {
    // vSide runs -along..+along across the beam; the middle is brightest, the edges and the tip clear.
    float across = vAlong > 0.0 ? 1.0 - abs(vSide) / vAlong : 1.0;
    gl_FragColor = vec4(uColor, uAlpha * (1.0 - vAlong) * across * across);
    #include <colorspace_fragment>
  }
`;

export interface Searchlights {
  /** The two beams: one mesh, hidden until the cab shows it. */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The beams as last laid out: foot, tip (cartridge units) and width at the tip. */
  beams: { foot: Vec3; tip: Vec3; width: number }[];
  /** Lays the beams out for a time (seconds). */
  update(timeSec: number, reducedMotion: boolean): void;
  dispose(): void;
}

/** The two searchlight beams for a city (on the board's width), one draw. */
export function buildSearchlights(worldWidth: number): Searchlights {
  const n = BEAMS.length * 3;
  const positions = new Float32Array(n * 3);
  const axis = new Float32Array(n * 3);
  // Per beam: the foot (no width), then the tip's two corners.
  const side = new Float32Array(BEAMS.flatMap(() => [0, -1, 1]));
  const along = new Float32Array(BEAMS.flatMap(() => [0, 1, 1]));
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const axisAttr = new THREE.BufferAttribute(axis, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aAxis', axisAttr);
  geometry.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geometry.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
  // Round everything a beam can sweep through.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(worldWidth / 2, 12, -12), 80);
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(BEAM_LOOK.color) }, uAlpha: { value: BEAM_LOOK.alpha }, uWidth: { value: BEAMS[0].width } },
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

  const lights: Searchlights = {
    mesh,
    beams: [],
    update(timeSec, reducedMotion) {
      lights.beams = BEAMS.map((spec, b) => {
        const { foot, tip } = beamAxis(spec, worldWidth, timeSec, reducedMotion);
        const d = { x: tip.x - foot.x, y: tip.y - foot.y, z: tip.z - foot.z };
        const verts = [foot, tip, tip];
        for (let k = 0; k < 3; k++) {
          const i = (b * 3 + k) * 3;
          positions[i] = verts[k].x;
          positions[i + 1] = verts[k].y;
          positions[i + 2] = verts[k].z;
          axis[i] = d.x;
          axis[i + 1] = d.y;
          axis[i + 2] = d.z;
        }
        return { foot, tip, width: spec.width };
      });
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
