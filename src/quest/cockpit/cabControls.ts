// G1.5: a stubby drive stick on the left of the shelf and a scrub lever on the right, each with a chunky
// mitten glove on it (docs/quest-cockpit.md §3, "Hands"). Nothing is grabbed: they show what the cab is
// doing. The stick tilts with the left thumbstick; the lever follows the scrub action (held or not),
// eased over about 80 ms, and goes back to rest when scrub is let go or its controller is lost (the input
// reads every held control fresh each frame). The gloves stay as they are on their controls.
//
// Each control is one moving mesh (its shaft, knob or handle, and its glove merged, colours per vertex)
// on the shell's rubber paint, fixed to the cab's frame, so it never swims. Their rubber boots on the
// shelf are raw parts that join the merged shell. Both stand well out to the sides: from the seat they
// are about 50° off the nose, clear of the bristles, the patch where they meet the street and the cards.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import { leverRattleRad } from '../scrubFeel';
import type { PiecesByKind } from './cabParts';
import { ease } from './comfort';

/** Where the controls stand on the shelf (cab frame, metres): each one's pivot. */
export const CONTROLS = {
  stick: { x: -0.4, y: -0.5, z: -0.34 },
  lever: { x: 0.4, y: -0.5, z: -0.34 },
  /** The stick's tilt at full travel, degrees (each axis). */
  stickTiltDeg: 18,
  /** The lever at rest (leaning ahead) and pulled to its stop (toward the seat), degrees about x. */
  leverRestDeg: -12,
  leverPulledDeg: 22,
  /** How long the controls take to follow (about 95% of the way), seconds. */
  settleSec: 0.08,
} as const;

/** The glove's colour: HYDRA-1's trim. */
export const GLOVE_COLOR = HYDRA_COLORS.trim;

/** The stick's tilt for a thumbstick reading (x right, y down = pulled back), radians about x and z, written into `out`. */
export function stickTilt(x: number, y: number, out: { rx: number; rz: number }): { rx: number; rz: number } {
  const k = THREE.MathUtils.degToRad(CONTROLS.stickTiltDeg);
  const cx = Math.max(-1, Math.min(1, x));
  const cy = Math.max(-1, Math.min(1, y));
  // Pushed forward (y = −1) tips the top ahead (−z): a negative turn about x. Right tips it to +x.
  out.rx = cy * k;
  out.rz = -cx * k;
  return out;
}

/** The lever's angle about x for a pull level (0 at rest, 1 at its stop), radians. */
export function leverAngle(level: number): number {
  const l = Math.max(0, Math.min(1, level));
  return THREE.MathUtils.degToRad(CONTROLS.leverRestDeg + (CONTROLS.leverPulledDeg - CONTROLS.leverRestDeg) * l);
}

const kinds = (): PiecesByKind => ({ gloss: [], satin: [], rubber: [] });

/** The rubber boots the stick and the lever stand in (raw parts for the merged shell). */
export function controlPieces(): PiecesByKind {
  const out = kinds();
  for (const [name, p] of [['cab-stick-boot', CONTROLS.stick], ['cab-lever-boot', CONTROLS.lever]] as const) {
    const boot = new THREE.SphereGeometry(0.034, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(p.x, p.y, p.z);
    out.rubber.push({ name, color: HYDRA_COLORS.strut, geometry: boot });
  }
  return out;
}

function capsule(radius: number, length: number, from: THREE.Vector3, to: THREE.Vector3): THREE.BufferGeometry {
  const g = new THREE.CapsuleGeometry(radius, length, 3, 10);
  const o = new THREE.Object3D();
  o.position.copy(from).add(to).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  o.updateMatrix();
  return g.applyMatrix4(o.matrix);
}

/**
 * A mitten glove round a grip point (control-local), the wrist toward the seat: a palm (a squashed
 * sphere), a fat finger capsule over the top, the thumb on the inner side, and the cuff.
 */
export function gloveGeometry(at: THREE.Vector3, inner: 1 | -1): THREE.BufferGeometry[] {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(at.x + x, at.y + y, at.z + z);
  return [
    new THREE.SphereGeometry(0.03, 12, 8).scale(1, 0.8, 1.15).translate(at.x, at.y, at.z + 0.008),
    capsule(0.018, 0.03, v(-0.018, 0.016, -0.012), v(0.018, 0.016, -0.012)),
    capsule(0.01, 0.018, v(inner * 0.024, -0.004, 0.006), v(inner * 0.034, 0.008, -0.012)),
    capsule(0.026, 0.02, v(0, -0.008, 0.03), v(0, -0.02, 0.06)),
  ];
}

/** Merges control-local parts, each with its own colour, into one geometry (position, normal, uv, colour). */
function mergeParts(parts: { geometry: THREE.BufferGeometry; color: number }[]): THREE.BufferGeometry {
  const c = new THREE.Color();
  const ready = parts.map(({ geometry, color }) => {
    const g = geometry.index ? geometry : geometry.setIndex(Array.from({ length: geometry.getAttribute('position').count }, (_v, i) => i));
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a);
    g.clearGroups();
    const n = g.getAttribute('position').count;
    c.setHex(color);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
  const merged = mergeGeometries(ready, false);
  for (const g of ready) g.dispose();
  if (!merged) throw new Error('cab controls: the parts could not be merged');
  merged.computeBoundingSphere();
  return merged;
}

/** The stick, pivot at the origin: its shaft, knob and a glove on the knob (`inner`: +1 left hand, -1 right hand). */
export function stickGeometry(inner: 1 | -1 = 1): THREE.BufferGeometry {
  const knob = new THREE.Vector3(0, 0.105, 0);
  return mergeParts([
    { geometry: new THREE.CylinderGeometry(0.009, 0.012, 0.1, 10).translate(0, 0.05, 0), color: HYDRA_COLORS.strut },
    { geometry: new THREE.SphereGeometry(0.02, 12, 8).translate(knob.x, knob.y, knob.z), color: HYDRA_COLORS.hull },
    ...gloveGeometry(knob.clone().add(new THREE.Vector3(0, 0.012, 0)), inner).map((geometry) => ({ geometry, color: GLOVE_COLOR })),
  ]);
}

/** The lever, pivot at the origin: its arm, the handle across its top and a glove on the handle (`inner`: -1 right hand, +1 left hand). */
export function leverGeometry(inner: 1 | -1 = -1): THREE.BufferGeometry {
  const top = new THREE.Vector3(0, 0.12, 0);
  return mergeParts([
    { geometry: new THREE.CylinderGeometry(0.008, 0.011, 0.12, 10).translate(0, 0.06, 0), color: HYDRA_COLORS.trim },
    { geometry: new THREE.CylinderGeometry(0.012, 0.012, 0.07, 12).rotateZ(Math.PI / 2).translate(top.x, top.y, top.z), color: HYDRA_COLORS.hull },
    ...gloveGeometry(top.clone().add(new THREE.Vector3(0, 0.01, 0)), inner).map((geometry) => ({ geometry, color: GLOVE_COLOR })),
  ]);
}

/** The controls as shown now (for the test hook): the stick's tilt and the lever's pull, degrees and 0..1. */
export interface ControlState {
  stickDeg: { x: number; z: number };
  lever: { level: number; deg: number };
}

export class CabControls {
  readonly group = new THREE.Group();
  readonly stick: THREE.Mesh;
  readonly lever: THREE.Mesh;
  private readonly tilt = { x: 0, y: 0 };
  /** The stick's turn this frame (scratch, so a frame builds no object). */
  private readonly tiltNow = { rx: 0, rz: 0 };
  private pull = 0;
  private rattleRad = 0;
  private leftHanded = false;
  private disposed = false;

  /** `material`: the shell's rubber paint (vertex colours); shared, so the paint disposes it. */
  constructor(material: THREE.Material, renderOrder = -10) {
    this.group.name = 'cab-controls';
    this.stick = new THREE.Mesh(stickGeometry(1), material);
    this.stick.name = 'cab-stick';
    this.lever = new THREE.Mesh(leverGeometry(-1), material);
    this.lever.name = 'cab-lever';
    const S = CONTROLS.stick;
    const L = CONTROLS.lever;
    this.stick.position.set(S.x, S.y, S.z);
    this.lever.position.set(L.x, L.y, L.z);
    for (const m of [this.stick, this.lever]) {
      m.renderOrder = renderOrder;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.apply();
  }

  get isLeftHanded(): boolean {
    return this.leftHanded;
  }

  /**
   * Swaps the drawn stick and scrub lever between left and right shelf posts and mirrors their gloves
   * so thumbs stay on the inner side (`CONTROLS` itself does not change).
   */
  setHanded(left: boolean): void {
    if (this.disposed || left === this.leftHanded) return;
    this.leftHanded = left;
    const S = left ? CONTROLS.lever : CONTROLS.stick;
    const L = left ? CONTROLS.stick : CONTROLS.lever;
    this.stick.position.set(S.x, S.y, S.z);
    this.lever.position.set(L.x, L.y, L.z);
    const oldStick = this.stick.geometry;
    const oldLever = this.lever.geometry;
    this.stick.geometry = stickGeometry(left ? -1 : 1);
    this.lever.geometry = leverGeometry(left ? 1 : -1);
    oldStick.dispose();
    oldLever.dispose();
  }

  /**
   * One frame: the stick eases toward the thumbstick, the lever toward held (1) or rest (0), and
   * while plaque is coming off (`bite > 0`, normal motion) the lever rattles gently at 25 Hz (±1.5°).
   */
  update(
    dt: number,
    stick: Readonly<{ x: number; y: number }>,
    scrubbing: boolean,
    bite = 0,
    nowSec = 0,
    reducedMotion = false,
  ): void {
    const tc = CONTROLS.settleSec / 3;
    this.tilt.x = ease(this.tilt.x, stick.x, dt, tc);
    this.tilt.y = ease(this.tilt.y, stick.y, dt, tc);
    this.pull = ease(this.pull, scrubbing ? 1 : 0, dt, tc);
    this.rattleRad = leverRattleRad(bite, nowSec, scrubbing, reducedMotion);
    this.apply();
  }

  private apply(): void {
    const t = stickTilt(this.tilt.x, this.tilt.y, this.tiltNow);
    this.stick.rotation.set(t.rx, 0, t.rz);
    this.lever.rotation.set(leverAngle(this.pull) + this.rattleRad, 0, 0);
  }

  state(): ControlState {
    const d = THREE.MathUtils.radToDeg;
    return { stickDeg: { x: d(this.stick.rotation.x), z: d(this.stick.rotation.z) }, lever: { level: this.pull, deg: d(this.lever.rotation.x) } };
  }

  /** Releases the two geometries (the material is the paint's). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stick.geometry.dispose();
    this.lever.geometry.dispose();
  }
}
