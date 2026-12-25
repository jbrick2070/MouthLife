// D3: Physical dash buttons on HYDRA-1's console shelf (Pause, Dye, Surge, Map), copied from and
// extending `cabPauseButton.ts`. All pods, rims, and caps merge into `CabBody` (0 extra draw calls)
// and all 4 pictograms merge into `CabLamps.emissive` (0 extra draw calls or shader programs).
// Every button sits inside seated arm reach (< 0.70 m), outside the +-16 deg brush column, clear of
// the stick, lever, cyan shelf trim, slumped road sightlines, and gauges.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import { TUNING } from '../tuning';
import type { PiecesByKind } from './cabParts';
import {
  PAUSE_BUTTON,
  PAUSE_LAMP_COLORS,
  pauseButtonMatrix,
  pauseButtonPieces,
  pausePictogramGeometry,
  pausePictogramHex,
} from './cabPauseButton';

export type DashButtonId = 'pause' | 'dye' | 'surge' | 'map';

export const DASH_BUTTON_ORDER: readonly DashButtonId[] = ['pause', 'dye', 'surge', 'map'];

export interface DashButtonSpec {
  readonly id: DashButtonId;
  readonly partName: string;
  readonly podName: string;
  readonly rimName: string;
  readonly centre: THREE.Vector3;
  readonly radius: number;
  readonly rimOuterRadius: number;
  readonly capDepth: number;
  readonly rimDepth: number;
  readonly pressDepthM: number;
  readonly colors: {
    readonly idle: number;
    readonly near: number;
    readonly pressed: number;
    readonly off: number;
  };
}

// Build-time dash-button geometry start values sourced from `TUNING` defaults (merged into CabBody once at startup).
const DEFAULT_Y = TUNING.dashButtonY.default;
const DEFAULT_Z = TUNING.dashButtonZ.default;
const DEFAULT_R = TUNING.dashButtonRadiusM.default;
const DEFAULT_OUTER_X = TUNING.dashButtonOuterX.default;
const DEFAULT_INNER_X = TUNING.dashButtonInnerX.default;
const DEFAULT_RIM_R = PAUSE_BUTTON.rimOuterRadius;

/**
 * Symmetrical dash-shelf layout:
 * - Left pair: Pause (-0.23) & Dye (-0.14)
 * - Centre (-0.10 .. +0.10): clear for brush column and front cyan trim
 * - Right pair: Surge (+0.14) & Map (+0.23)
 */
export const DASH_BUTTONS: Readonly<Record<DashButtonId, DashButtonSpec>> = {
  pause: {
    id: 'pause',
    partName: 'cab-pause-button',
    podName: 'cab-pause-pod',
    rimName: 'cab-pause-rim',
    centre: PAUSE_BUTTON.centre,
    radius: PAUSE_BUTTON.radius,
    rimOuterRadius: PAUSE_BUTTON.rimOuterRadius,
    capDepth: PAUSE_BUTTON.capDepth,
    rimDepth: PAUSE_BUTTON.rimDepth,
    pressDepthM: PAUSE_BUTTON.pressDepthM,
    colors: {
      idle: PAUSE_LAMP_COLORS.idle,
      near: PAUSE_LAMP_COLORS.highlighted,
      pressed: 0xffffff,
      off: 0x1e3a5c,
    },
  },
  dye: {
    id: 'dye',
    partName: 'cab-dye-button',
    podName: 'cab-dye-pod',
    rimName: 'cab-dye-rim',
    centre: new THREE.Vector3(-DEFAULT_INNER_X, DEFAULT_Y, DEFAULT_Z),
    radius: DEFAULT_R,
    rimOuterRadius: DEFAULT_RIM_R,
    capDepth: PAUSE_BUTTON.capDepth,
    rimDepth: PAUSE_BUTTON.rimDepth,
    pressDepthM: PAUSE_BUTTON.pressDepthM,
    colors: {
      idle: 0xc084fc,
      near: 0xf0abfc,
      pressed: 0xffffff,
      off: 0x1e3a5c,
    },
  },
  surge: {
    id: 'surge',
    partName: 'cab-surge-button',
    podName: 'cab-surge-pod',
    rimName: 'cab-surge-rim',
    centre: new THREE.Vector3(DEFAULT_INNER_X, DEFAULT_Y, DEFAULT_Z),
    radius: DEFAULT_R,
    rimOuterRadius: DEFAULT_RIM_R,
    capDepth: PAUSE_BUTTON.capDepth,
    rimDepth: PAUSE_BUTTON.rimDepth,
    pressDepthM: PAUSE_BUTTON.pressDepthM,
    colors: {
      idle: 0xfacc15,
      near: 0xfef08a,
      pressed: 0xffffff,
      off: 0x1e3a5c,
    },
  },
  map: {
    id: 'map',
    partName: 'cab-map-button',
    podName: 'cab-map-pod',
    rimName: 'cab-map-rim',
    centre: new THREE.Vector3(DEFAULT_OUTER_X, DEFAULT_Y, DEFAULT_Z),
    radius: DEFAULT_R,
    rimOuterRadius: DEFAULT_RIM_R,
    capDepth: PAUSE_BUTTON.capDepth,
    rimDepth: PAUSE_BUTTON.rimDepth,
    pressDepthM: PAUSE_BUTTON.pressDepthM,
    colors: {
      idle: 0x38bdf8,
      near: 0xbae6fd,
      pressed: 0xffffff,
      off: 0x1e3a5c,
    },
  },
};

const MATRIX_CACHE: Partial<Record<DashButtonId, THREE.Matrix4>> = {};
const INV_FACE_MATRIX_CACHE: Partial<Record<DashButtonId, THREE.Matrix4>> = {};

/** Button-local frame (+z facing the calibrated eye at the origin, +y up). */
export function dashButtonMatrix(id: DashButtonId): THREE.Matrix4 {
  const cached = MATRIX_CACHE[id];
  if (cached) return cached;
  let mat: THREE.Matrix4;
  if (id === 'pause') {
    mat = pauseButtonMatrix();
  } else {
    const o = new THREE.Object3D();
    o.position.copy(DASH_BUTTONS[id].centre);
    o.lookAt(0, 0, 0);
    o.updateMatrix();
    mat = o.matrix.clone();
  }
  MATRIX_CACHE[id] = mat;
  return mat;
}

/** Cached inverse matrix of the button's FRONT FACE frame (origin at front face centre, +z toward eye). */
export function dashButtonInvFaceMatrix(id: DashButtonId): THREE.Matrix4 {
  const cached = INV_FACE_MATRIX_CACHE[id];
  if (cached) return cached;
  const spec = DASH_BUTTONS[id];
  const faceLocal = new THREE.Matrix4().makeTranslation(0, 0, spec.capDepth * 0.5 + 0.001);
  const faceWorld = dashButtonMatrix(id).clone().multiply(faceLocal);
  const inv = faceWorld.invert();
  INV_FACE_MATRIX_CACHE[id] = inv;
  return inv;
}

/** Front face plane centre in cab metres (for poke crossing and ray tests). */
export function dashButtonFaceCentre(id: DashButtonId, out = new THREE.Vector3()): THREE.Vector3 {
  const spec = DASH_BUTTONS[id];
  return out.set(0, 0, spec.capDepth * 0.5).applyMatrix4(dashButtonMatrix(id));
}

/** Outward unit normal of the button's front face (cab frame, pointing toward the eye). */
export function dashButtonNormal(id: DashButtonId, out = new THREE.Vector3()): THREE.Vector3 {
  return out.copy(DASH_BUTTONS[id].centre).negate().normalize();
}

/** Transforms a cab-frame tip point (metres) into button-face-local coordinates (+z in front of face) with zero allocs. */
export function cabTipToDashButtonLocal(
  id: DashButtonId,
  cabTip: { readonly x: number; readonly y: number; readonly z: number },
  out: { x: number; y: number; z: number },
): void {
  const e = dashButtonInvFaceMatrix(id).elements;
  const x = cabTip.x;
  const y = cabTip.y;
  const z = cabTip.z;
  out.x = e[0] * x + e[4] * y + e[8] * z + e[12];
  out.y = e[1] * x + e[5] * y + e[9] * z + e[13];
  out.z = e[2] * x + e[6] * y + e[10] * z + e[14];
}

/**
 * Static physical parts for all 4 dash buttons (`pause`, `dye`, `surge`, `map`), merged directly into
 * `CabShell`'s 3 `CabBody` meshes (0 extra draw calls) while `body.partOf(mesh, tri)` still names
 * each button cap (`cab-pause-button`, `cab-dye-button`, `cab-surge-button`, `cab-map-button`).
 */
export function dashButtonPieces(shelfTopY = -0.5): PiecesByKind {
  const out = pauseButtonPieces(shelfTopY);
  const podHeight = 0.016;
  for (const id of DASH_BUTTON_ORDER) {
    if (id === 'pause') continue;
    const B = DASH_BUTTONS[id];
    const m = dashButtonMatrix(id);

    const pod = new THREE.CylinderGeometry(B.rimOuterRadius * 0.94, B.rimOuterRadius * 1.08, podHeight, 16)
      .translate(B.centre.x, shelfTopY + podHeight * 0.5 - 0.008, B.centre.z - 0.004);
    out.rubber.push({ name: B.podName, color: HYDRA_COLORS.strut, geometry: pod });

    const rim = new THREE.CylinderGeometry(B.rimOuterRadius, B.rimOuterRadius * 1.04, B.rimDepth, 20)
      .rotateX(Math.PI / 2)
      .translate(0, 0, -0.002)
      .applyMatrix4(m);
    out.satin.push({ name: B.rimName, color: HYDRA_COLORS.trim, geometry: rim });

    const cap = new THREE.CylinderGeometry(B.radius, B.radius * 1.02, B.capDepth, 20)
      .rotateX(Math.PI / 2)
      .translate(0, 0, 0.001)
      .applyMatrix4(m);
    out.gloss.push({ name: B.partName, color: HYDRA_COLORS.pod, geometry: cap });
  }
  return out;
}

/**
 * Illuminated pictograms of plain solids standing proud of each dash button face (no `THREE.Shape`,
 * respecting `questCabLamps.test.ts`'s star-shape guard) for merging into `CabLamps.emissive`:
 * - `pause`: two vertical bars ("||")
 * - `dye`: a drop (the old crossed diamond read as a four-point sparkle, which MouthLife does not use)
 * - `surge`: three rising chevron/wave bars
 * - `map`: 2x2 grid tiles
 */
export function dashButtonPictogramGeometry(id: DashButtonId): THREE.BufferGeometry {
  if (id === 'pause') return pausePictogramGeometry();
  const B = DASH_BUTTONS[id];
  const m = dashButtonMatrix(id);
  const z = B.capDepth * 0.5 + 0.001 + PAUSE_BUTTON.barDepth * 0.5;
  const d = PAUSE_BUTTON.barDepth;
  const boxes: THREE.BufferGeometry[] = [];

  if (id === 'dye') {
    // A drop of dye: a round body and the box corner that stands out of it as the tip.
    const r = 0.0078;
    boxes.push(
      new THREE.CylinderGeometry(r, r, d, 14).rotateX(Math.PI / 2).translate(0, -0.0024, z).applyMatrix4(m),
      new THREE.BoxGeometry(r, r, d).rotateZ(Math.PI / 4).scale(1, 1.25, 1).translate(0, -0.0024 + r * 0.88, z).applyMatrix4(m),
    );
  } else if (id === 'surge') {
    // Three stacked surge-wave bars (short, wide, short).
    boxes.push(
      new THREE.BoxGeometry(0.014, 0.0044, d).translate(0, 0.0085, z).applyMatrix4(m),
      new THREE.BoxGeometry(0.024, 0.0048, d).translate(0, 0, z).applyMatrix4(m),
      new THREE.BoxGeometry(0.014, 0.0044, d).translate(0, -0.0085, z).applyMatrix4(m),
    );
  } else {
    // Map: 2x2 tabletop grid squares.
    const s = 0.0085;
    const o = 0.0062;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        boxes.push(new THREE.BoxGeometry(s, s, d).translate(sx * o, sy * o, z).applyMatrix4(m));
      }
    }
  }

  const merged = mergeGeometries(boxes, false);
  for (const b of boxes) b.dispose();
  if (!merged) throw new Error(`cab dash button: pictogram for ${id} could not be merged`);
  return merged;
}

export interface DashButtonLampInput {
  readonly near: boolean;
  readonly pressed: boolean;
  /** False when Surge meter is not yet full (Surge lights ONLY when full). */
  readonly ready: boolean;
  /** Pause-only legacy states (`paused` and first-run `highlighted`). */
  readonly paused?: boolean;
  readonly highlighted?: boolean;
}

/** Resolves sRGB hex colour for one dash button pictogram. */
export function dashButtonHex(id: DashButtonId, state: DashButtonLampInput): number {
  const c = DASH_BUTTONS[id].colors;
  if (id === 'pause') {
    if (state.pressed) return c.pressed;
    if (state.paused) return pausePictogramHex(true, Boolean(state.highlighted));
    if (state.near || state.highlighted) return pausePictogramHex(false, true);
    return pausePictogramHex(false, false);
  }
  if (!state.ready) return c.off;
  if (state.pressed) return c.pressed;
  if (state.near) return c.near;
  return c.idle;
}
