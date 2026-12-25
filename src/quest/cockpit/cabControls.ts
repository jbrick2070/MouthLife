// G1.5 + D4: HYDRA-1's drive stick, scrub lever, and separate hand-following pilot gloves
// (docs/quest-cockpit.md §3, docs/vr-sprint-plan.md D4, docs/vr-patches/NOTE-models.md).
// - The stick and lever stand on the shelf posts (`CONTROLS`) without baked gloves, staying > 36 deg
//   off the nose at every tilt.
// - Two separate glove meshes (`cab-glove-drive`, `cab-glove-tool`) live in `CabControls.group`,
//   hidden whenever no hand/controller pose exists, following the player's hands in cab metres,
//   fading smoothly via `gloveAlpha`, and snapping onto the stick knob or lever handle when grabbed.
// - Procedural geometries are built synchronously for Node/vitest and instant boot; `attachModels()`
//   upgrades all four meshes to the Meshy 7.5 baked models (`vr_cab_stick`, `vr_cab_lever`,
//   `vr_cab_glove`) on shared `CabPaint` matcap+map materials (0 extra WebGL shader programs).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import type { Vec3 } from '../rig';
import { leverRattleRad } from '../scrubFeel';
import { TUNING } from '../tuning';
import { DASH_BUTTON_ORDER, DASH_BUTTONS } from './cabDashButtons';
import type { CabPaint } from './cabMaterials';
import type { PiecesByKind } from './cabParts';
import { ease } from './comfort';
import { addFingers, bendFingers, cuffRing, GLOVE_DROP_M, GLOVE_SCALE_M, seatOnController, type GlovePose } from './gloveFingers';
import { buildPropGeometry, type VrCabModelSet } from './vrCabModels';

/** Where the controls stand on the shelf (cab frame, metres): each one's pivot. */
export const CONTROLS = {
  stick: { x: -0.4, y: -0.5, z: -0.34 },
  lever: { x: 0.4, y: -0.5, z: -0.34 },
  /** Height of the stick grip centre above its shelf pivot, metres. */
  stickGripY: 0.108,
  /** Height of the lever T-bar grip centre above its shelf pivot, metres. */
  leverGripY: 0.122,
  /** The stick's tilt at full travel, degrees (each axis). */
  stickTiltDeg: 18,
  /** The lever at rest (leaning ahead) and pulled to its stop (toward the seat), degrees about x. */
  leverRestDeg: -12,
  leverPulledDeg: 22,
  /** How long the controls take to follow (about 95% of the way), seconds. */
  settleSec: 0.08,
} as const;

/**
 * Where a glove holding a control sits, metres above the grip point (with `gloveSnapLiftM`) and behind it:
 * the knob and the T-bar lie in the hollow of the closed hand. `turn` is how far the hand turns out round
 * the control, radians, so the arm comes from the player and not from the sill.
 */
const GLOVE_HOLD = { stick: { up: 0.001, back: 0.021, turn: 0.35 }, lever: { up: -0.009, back: 0.028, turn: 0.16 } } as const;
/** A fingertip this near a dash button's middle makes the glove point, and it goes on until this far. */
const POINT_NEAR_M = 0.08;
const POINT_FAR_M = 0.1;

/** The glove's fallback colour: HYDRA-1's trim. */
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
 * Fallback procedural mitten glove round a grip point (local origin at palm centre, fingers -z, wrist +z).
 * `inner`: +1 for a left hand (thumb on +x), -1 for a right hand (thumb on -x).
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

/** The stick without a glove, pivot at the origin: shaft, cyan collar, and knob. */
export function stickGeometry(): THREE.BufferGeometry {
  const knob = new THREE.Vector3(0, 0.105, 0);
  return mergeParts([
    { geometry: new THREE.CylinderGeometry(0.009, 0.012, 0.1, 10).translate(0, 0.05, 0), color: HYDRA_COLORS.strut },
    { geometry: new THREE.CylinderGeometry(0.013, 0.013, 0.012, 12).translate(0, 0.086, 0), color: HYDRA_COLORS.trim },
    { geometry: new THREE.SphereGeometry(0.02, 12, 8).translate(knob.x, knob.y, knob.z), color: HYDRA_COLORS.hull },
  ]);
}

/** The lever without a glove, pivot at the origin: arm and horizontal T-bar handle. */
export function leverGeometry(): THREE.BufferGeometry {
  const top = new THREE.Vector3(0, 0.12, 0);
  return mergeParts([
    { geometry: new THREE.CylinderGeometry(0.008, 0.011, 0.12, 10).translate(0, 0.06, 0), color: HYDRA_COLORS.trim },
    { geometry: new THREE.CylinderGeometry(0.012, 0.012, 0.07, 12).rotateZ(Math.PI / 2).translate(top.x, top.y, top.z), color: HYDRA_COLORS.hull },
  ]);
}

/** Standalone fallback glove geometry (origin at palm grip centre, fingers -z, wrist +z). */
export function standaloneGloveGeometry(inner: 1 | -1): THREE.BufferGeometry {
  return mergeParts(
    gloveGeometry(new THREE.Vector3(0, 0, 0), inner).map((geometry) => ({ geometry, color: GLOVE_COLOR })),
  );
}

/** Meshy 7.5 stick geometry scaled into cab metres (12.8 cm tall, pivot at y = 0). */
function buildMeshyStickGeometry(models: VrCabModelSet): THREE.BufferGeometry {
  return buildPropGeometry(models.stick, { scaleX: 0.128, scaleY: 0.128, scaleZ: 0.128, offsetY: 0 });
}

/** Meshy 7.5 lever geometry scaled into cab metres (13.0 cm tall, 9.5 cm wide T-bar, pivot at y = 0). */
function buildMeshyLeverGeometry(models: VrCabModelSet): THREE.BufferGeometry {
  return buildPropGeometry(models.lever, { scaleX: 0.102, scaleY: 0.13, scaleZ: 0.112, offsetY: 0 });
}

/**
 * Meshy 7.5 glove geometry scaled to real 15.5 cm length, centred at palm grip (`inner: 1` left, `-1` right).
 * The model is a right hand (palm down, fingers toward -z, thumb toward -x), so the left one is mirrored.
 * A ring closes the cuff, and the fingers bend (gloveFingers.ts); they start at rest.
 */
export function buildMeshyGloveGeometry(models: VrCabModelSet, inner: 1 | -1): THREE.BufferGeometry {
  const hand = buildPropGeometry(models.glove, {
    scaleX: GLOVE_SCALE_M,
    scaleY: GLOVE_SCALE_M,
    scaleZ: GLOVE_SCALE_M,
    offsetY: -GLOVE_DROP_M,
    mirrorX: inner === 1,
  });
  const ring = cuffRing(inner === 1);
  const glove = mergeGeometries([hand, ring], false);
  hand.dispose();
  ring.dispose();
  if (!glove) throw new Error('cab controls: the glove and its cuff could not be merged');
  glove.computeBoundingSphere();
  addFingers(glove, inner === 1);
  bendFingers(glove, 'open', 1);
  return glove;
}

const gloveRight = new THREE.Vector3();
const gloveUp = new THREE.Vector3();
const gloveBack = new THREE.Vector3();
const gloveBasis = new THREE.Matrix4();

/**
 * Puts a glove on a hand, in the cab and in the places outside it (placeHands.ts): fingers along `forward`,
 * the back of the hand toward `up`, in the metres of the mesh's parent. `fingers` is what they do, and `dt`
 * the frame's time, over which they bend toward it (left out: at once). No allocations.
 */
export function poseGlove(
  mesh: THREE.Mesh,
  position: Readonly<Vec3>,
  forward: Readonly<Vec3>,
  up: Readonly<Vec3>,
  fingers: GlovePose = 'open',
  dt = 1,
): void {
  mesh.position.set(position.x, position.y, position.z);
  // Orthonormal hand frame: fingers forward (-Z), dorsal up (+Y), right = up x back.
  gloveBack.set(-forward.x, -forward.y, -forward.z);
  if (gloveBack.lengthSq() < 1e-6) gloveBack.set(0, 0, 1);
  else gloveBack.normalize();
  gloveUp.set(up.x, up.y, up.z);
  if (gloveUp.lengthSq() < 1e-6) gloveUp.set(0, 1, 0);
  else gloveUp.normalize();
  gloveRight.crossVectors(gloveUp, gloveBack);
  if (gloveRight.lengthSq() < 1e-6) gloveRight.set(1, 0, 0);
  else gloveRight.normalize();
  gloveUp.crossVectors(gloveBack, gloveRight).normalize();
  mesh.quaternion.setFromRotationMatrix(gloveBasis.makeBasis(gloveRight, gloveUp, gloveBack));
  bendFingers(mesh.geometry, fingers, dt);
}

/** The controls as shown now (for the test hook): the stick's tilt and the lever's pull, degrees and 0..1. */
export interface ControlState {
  stickDeg: { x: number; z: number };
  lever: { level: number; deg: number };
}

/** One glove's cab-frame pose input for `CabControls.updateGloves` (zero allocations). */
export interface GlovePoseInput {
  readonly visible: boolean;
  readonly snapped: boolean;
  readonly alpha: number;
  readonly position: Readonly<Vec3>;
  readonly forward: Readonly<Vec3>;
  readonly up: Readonly<Vec3>;
  /** What the fingers of a free glove do (left out: at rest). Near a dash button it points whatever this says. */
  readonly fingers?: GlovePose;
  /** The pose is a controller's grip, not a tracked palm: the glove then sits as a hand does on a controller. */
  readonly controller?: boolean;
}

export class CabControls {
  readonly group = new THREE.Group();
  readonly stick: THREE.Mesh;
  readonly lever: THREE.Mesh;
  readonly gloveDrive: THREE.Mesh;
  readonly gloveTool: THREE.Mesh;
  private readonly tilt = { x: 0, y: 0 };
  /** The stick's turn this frame (scratch, so a frame builds no object). */
  private readonly tiltNow = { rx: 0, rz: 0 };
  private pull = 0;
  private rattleRad = 0;
  private leftHanded = false;
  private disposed = false;
  private models: VrCabModelSet | null = null;
  private ownedTextures: THREE.Texture[] = [];
  private gloveDriveMat: THREE.MeshMatcapMaterial | null = null;
  private gloveToolMat: THREE.MeshMatcapMaterial | null = null;

  // Scratch for zero-alloc glove placement.
  private readonly snapLocal = new THREE.Vector3();
  private readonly tip = new THREE.Vector3();
  /** Whether each glove points at a dash button now. */
  private readonly pointing = { drive: false, tool: false };

  /** `material`: the shell's rubber paint (vertex colours); shared, so the paint disposes it. */
  constructor(material: THREE.Material, renderOrder = -10) {
    this.group.name = 'cab-controls';
    this.stick = new THREE.Mesh(stickGeometry(), material);
    this.stick.name = 'cab-stick';
    this.lever = new THREE.Mesh(leverGeometry(), material);
    this.lever.name = 'cab-lever';
    this.gloveDrive = new THREE.Mesh(standaloneGloveGeometry(1), material);
    this.gloveDrive.name = 'cab-glove-drive';
    this.gloveDrive.visible = false;
    this.gloveTool = new THREE.Mesh(standaloneGloveGeometry(-1), material);
    this.gloveTool.name = 'cab-glove-tool';
    this.gloveTool.visible = false;
    const S = CONTROLS.stick;
    const L = CONTROLS.lever;
    this.stick.position.set(S.x, S.y, S.z);
    this.lever.position.set(L.x, L.y, L.z);
    for (const m of [this.stick, this.lever, this.gloveDrive, this.gloveTool]) {
      m.renderOrder = renderOrder;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.apply();
  }

  get isLeftHanded(): boolean {
    return this.leftHanded;
  }

  get hasMeshyModels(): boolean {
    return this.models !== null;
  }

  /** Baked Meshy textures currently attached (for prewarm upload, 0 mid-play uploads). */
  get textures(): readonly THREE.Texture[] {
    return this.ownedTextures;
  }

  /**
   * Upgrades stick, lever, and both gloves to the Meshy 7.5 baked models on `CabPaint` matcap+map
   * materials (sharing `cab-paint-gloss`'s prewarmed shader program: 0 extra WebGL programs).
   */
  attachModels(models: VrCabModelSet, paint: CabPaint): void {
    if (this.disposed || this.models === models) return;
    this.models = models;
    this.ownedTextures = [];
    if (models.stickTexture) this.ownedTextures.push(models.stickTexture);
    if (models.leverTexture) this.ownedTextures.push(models.leverTexture);
    if (models.gloveTexture) this.ownedTextures.push(models.gloveTexture);

    const plain = this.stick.material as THREE.Material;
    const oldStick = this.stick.geometry;
    const oldLever = this.lever.geometry;
    const oldGloveD = this.gloveDrive.geometry;
    const oldGloveT = this.gloveTool.geometry;

    this.stick.geometry = buildMeshyStickGeometry(models);
    this.lever.geometry = buildMeshyLeverGeometry(models);
    this.gloveDrive.geometry = buildMeshyGloveGeometry(models, this.leftHanded ? -1 : 1);
    this.gloveTool.geometry = buildMeshyGloveGeometry(models, this.leftHanded ? 1 : -1);
    oldStick.dispose();
    oldLever.dispose();
    oldGloveD.dispose();
    oldGloveT.dispose();

    this.stick.material = paint.material('satin', 0xffffff, { vertexColors: true, map: models.stickTexture });
    this.lever.material = paint.material('satin', 0xffffff, { vertexColors: true, map: models.leverTexture });
    const gDriveMat = paint.material('satin', 0xffffff, { vertexColors: true, map: models.gloveTexture, relief: false });
    gDriveMat.transparent = true;
    gDriveMat.opacity = 1;
    const gToolMat = paint.material('satin', 0xffffff, { vertexColors: true, map: models.gloveTexture, relief: false });
    gToolMat.transparent = true;
    gToolMat.opacity = 1;
    this.gloveDriveMat = gDriveMat;
    this.gloveToolMat = gToolMat;
    this.gloveDrive.material = gDriveMat;
    this.gloveTool.material = gToolMat;
    // Nothing wears the built-in parts' paint any more: this frees its shader program. The paint still owns it.
    plain.dispose();
  }

  /** Writes the stick's resting grip centre in cab metres (for D4 grab distance checks). */
  stickGripPivotCab(out: Vec3): Vec3 {
    out.x = this.stick.position.x;
    out.y = this.stick.position.y + CONTROLS.stickGripY;
    out.z = this.stick.position.z;
    return out;
  }

  /** Writes the lever's resting grip centre in cab metres (for D4 grab distance checks). */
  leverGripPivotCab(out: Vec3): Vec3 {
    out.x = this.lever.position.x;
    out.y = this.lever.position.y + CONTROLS.leverGripY;
    out.z = this.lever.position.z;
    return out;
  }

  /**
   * Swaps the drawn stick and scrub lever between left and right shelf posts and mirrors the two
   * separate glove meshes so thumbs stay on the inner side (`CONTROLS` itself does not change).
   */
  setHanded(left: boolean): void {
    if (this.disposed || left === this.leftHanded) return;
    this.leftHanded = left;
    const S = left ? CONTROLS.lever : CONTROLS.stick;
    const L = left ? CONTROLS.stick : CONTROLS.lever;
    this.stick.position.set(S.x, S.y, S.z);
    this.lever.position.set(L.x, L.y, L.z);
    const oldDrive = this.gloveDrive.geometry;
    const oldTool = this.gloveTool.geometry;
    const driveInner: 1 | -1 = left ? -1 : 1;
    const toolInner: 1 | -1 = left ? 1 : -1;
    if (this.models) {
      this.gloveDrive.geometry = buildMeshyGloveGeometry(this.models, driveInner);
      this.gloveTool.geometry = buildMeshyGloveGeometry(this.models, toolInner);
    } else {
      this.gloveDrive.geometry = standaloneGloveGeometry(driveInner);
      this.gloveTool.geometry = standaloneGloveGeometry(toolInner);
    }
    oldDrive.dispose();
    oldTool.dispose();
  }

  /**
   * One frame: the stick eases toward the thumbstick (or grabbed stick), the lever toward held (1)
   * or rest (0), and while plaque is coming off (`bite > 0`, normal motion) the lever rattles gently at 25 Hz (±1.5°).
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

  /**
   * Places the two separate pilot gloves in cab metres (zero allocations):
   * - Hidden when no hand/controller pose exists or `alpha <= 0.01`.
   * - Snapped cleanly onto the tilted stick knob / lever T-bar while grabbed.
   * - Following the tracked hand palm or controller grip pose freely otherwise.
   * The fingers close round a control, point near a dash button and else do as the pose says, over `dt`
   * (left out, or a whole second with Reduce Motion: at once).
   */
  updateGloves(drive: GlovePoseInput | null, tool: GlovePoseInput | null, dt = 1): void {
    this.placeGlove('drive', drive, dt);
    this.placeGlove('tool', tool, dt);
  }

  /** Puts the controls away for the ending's flight: no gloves, and the stick and the lever at rest at once. */
  rest(): void {
    this.tilt.x = this.tilt.y = this.pull = this.rattleRad = 0;
    this.apply();
    this.updateGloves(null, null);
  }

  private placeGlove(which: 'drive' | 'tool', pose: GlovePoseInput | null, frameDt: number): void {
    const isDrive = which === 'drive';
    const mesh = isDrive ? this.gloveDrive : this.gloveTool;
    const mat = isDrive ? this.gloveDriveMat : this.gloveToolMat;
    if (!pose || !pose.visible || pose.alpha <= 0.01) {
      mesh.visible = false;
      this.pointing[which] = false;
      return;
    }
    // A glove that was away comes back with its fingers already as they should be.
    const dt = mesh.visible ? frameDt : 1;
    mesh.visible = true;
    if (mat) {
      const a = Math.max(0, Math.min(1, pose.alpha));
      if (Math.abs(mat.opacity - a) > 1e-3) mat.opacity = a;
    }
    if (pose.snapped) {
      const control = isDrive ? this.stick : this.lever;
      const gripY = isDrive ? CONTROLS.stickGripY : CONTROLS.leverGripY;
      const hold = isDrive ? GLOVE_HOLD.stick : GLOVE_HOLD.lever;
      const turn = -Math.sign(control.position.x) * hold.turn;
      control.updateMatrix();
      this.snapLocal.set(hold.back * Math.sin(turn), gripY + TUNING.gloveSnapLiftM.value + hold.up, hold.back * Math.cos(turn));
      mesh.position.copy(this.snapLocal.applyMatrix4(control.matrix));
      mesh.quaternion.copy(control.quaternion);
      mesh.rotateY(turn);
      this.pointing[which] = false;
      bendFingers(mesh.geometry, 'grip', dt);
      return;
    }
    // A controller squeezed on purpose stays a fist; a tracked hand that points has its other fingers curled.
    const fist = pose.controller === true && pose.fingers === 'grip';
    this.pointing[which] = !fist && this.nearButton(pose, this.pointing[which] ? POINT_FAR_M : POINT_NEAR_M);
    poseGlove(mesh, pose.position, pose.forward, pose.up, this.pointing[which] ? 'point' : pose.fingers, dt);
    if (pose.controller) seatOnController(mesh);
  }

  /** Whether the point a hand presses with is within `reach` of a dash button's middle. */
  private nearButton(pose: GlovePoseInput, reach: number): boolean {
    this.tip.set(pose.forward.x, pose.forward.y, pose.forward.z).normalize().multiplyScalar(TUNING.pokeControllerTipM.value);
    this.tip.x += pose.position.x;
    this.tip.y += pose.position.y;
    this.tip.z += pose.position.z;
    for (const id of DASH_BUTTON_ORDER) if (this.tip.distanceToSquared(DASH_BUTTONS[id].centre) < reach * reach) return true;
    return false;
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

  /** Releases all four geometries once (the shared/painted materials belong to `CabPaint`). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stick.geometry.dispose();
    this.lever.geometry.dispose();
    this.gloveDrive.geometry.dispose();
    this.gloveTool.geometry.dispose();
  }
}
