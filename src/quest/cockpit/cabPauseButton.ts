// C3: Lit physical Pause button on HYDRA-1's dash shelf, merged into the existing CabBody (0 extra
// draw calls) with its own illuminated "||" pause pictogram merged into CabLamps.emissive (0 extra
// draw calls or shader programs). Also exports first-run pause hint state and D3 poke target geometry.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import type { MouthLifeSaveV2 } from '../../engine/types';
import type { PiecesByKind } from './cabParts';

/**
 * Physical dash Pause button geometry & D3 fingertip poke target (cab frame, metres; eye at origin).
 * Placed on the front-left of the dash shelf (-30.6 deg azimuth, 45.4 deg below horizon, 0.67 m from
 * the calibrated eye): inside seated arm reach (< 0.70 m), inside forward view without tilting the
 * head, well outside the +-16 deg brush column, and clear of the left drive stick and dash cards.
 */
export const PAUSE_BUTTON = {
  centre: new THREE.Vector3(-0.24, -0.478, -0.405),
  radius: 0.026,
  rimOuterRadius: 0.032,
  rimInnerRadius: 0.0265,
  capDepth: 0.008,
  rimDepth: 0.01,
  pressDepthM: 0.008,
  barWidth: 0.0055,
  barHeight: 0.022,
  barDepth: 0.0024,
  barHalfGap: 0.0068,
} as const;

/** Colours for the illuminated "||" pause pictogram inside `CabLamps.emissive`. */
export const PAUSE_LAMP_COLORS = {
  idle: 0x4cc9b8,
  highlighted: 0xa5f3fc,
  paused: 0xfacc15,
} as const;

/** Line shown once during a brand-new player's first VR run so they know how to pause. */
export const FIRST_RUN_PAUSE_LINE = 'Hold the left stick down to pause, or look for || on the dash.';

/** Button-local frame (+z facing the calibrated eye at the origin, +y up). */
export function pauseButtonMatrix(): THREE.Matrix4 {
  const o = new THREE.Object3D();
  o.position.copy(PAUSE_BUTTON.centre);
  o.lookAt(0, 0, 0);
  o.updateMatrix();
  return o.matrix.clone();
}

/** Outward unit normal of the Pause button's front face (cab frame, pointing toward the eye). */
export function pauseButtonNormal(out = new THREE.Vector3()): THREE.Vector3 {
  return out.copy(PAUSE_BUTTON.centre).negate().normalize();
}

/** Front face plane centre in cab metres (for D3 fingertip / controller-tip crossing tests). */
export function pauseButtonFaceCentre(out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(0, 0, PAUSE_BUTTON.capDepth * 0.5).applyMatrix4(pauseButtonMatrix());
}

/**
 * Static physical parts for the dash Pause button (`cab-pause-pod`, `cab-pause-rim`, `cab-pause-button`),
 * joined into `CabShell`'s merged `CabBody` so they add 0 draw calls while `body.partOf(mesh, tri)`
 * still identifies `'cab-pause-button'` on raycast or poke inspection.
 */
export function pauseButtonPieces(shelfTopY = -0.5): PiecesByKind {
  const out: PiecesByKind = { gloss: [], satin: [], rubber: [] };
  const P = PAUSE_BUTTON;
  const m = pauseButtonMatrix();

  // Angled rubber console plinth anchoring the button housing down into the dash shelf top.
  const podHeight = Math.max(0.024, P.centre.y - shelfTopY + 0.022);
  const pod = new THREE.CylinderGeometry(P.rimOuterRadius * 0.96, P.rimOuterRadius * 1.18, podHeight, 16)
    .translate(0, shelfTopY + podHeight * 0.5 - 0.008, P.centre.z + 0.006);
  out.rubber.push({
    name: 'cab-pause-pod',
    color: HYDRA_COLORS.strut,
    geometry: pod,
  });

  // Satin trim bezel collar around the button cap (+z faces the eye after rotateX(pi/2)).
  const rim = new THREE.CylinderGeometry(P.rimOuterRadius, P.rimOuterRadius * 1.04, P.rimDepth, 20)
    .rotateX(Math.PI / 2)
    .translate(0, 0, -0.002)
    .applyMatrix4(m);
  out.satin.push({
    name: 'cab-pause-rim',
    color: HYDRA_COLORS.trim,
    geometry: rim,
  });

  // Tactile round button cap standing proud of the collar so rays from the seat hit `'cab-pause-button'`.
  const cap = new THREE.CylinderGeometry(P.radius, P.radius * 1.02, P.capDepth, 20)
    .rotateX(Math.PI / 2)
    .translate(0, 0, 0.001)
    .applyMatrix4(m);
  out.gloss.push({
    name: 'cab-pause-button',
    color: HYDRA_COLORS.pod,
    geometry: cap,
  });

  return out;
}

/**
 * Illuminated two-bar ("||") pause pictogram standing proud of the button cap face.
 * Built from two boxes (no `THREE.Shape`, respecting `questCabLamps.test.ts` star-shape guard)
 * and merged directly into `CabLamps.emissive` (0 extra draw calls).
 */
export function pausePictogramGeometry(): THREE.BufferGeometry {
  const P = PAUSE_BUTTON;
  const m = pauseButtonMatrix();
  const z = P.capDepth * 0.5 + 0.001 + P.barDepth * 0.5;
  const leftBar = new THREE.BoxGeometry(P.barWidth, P.barHeight, P.barDepth)
    .translate(-P.barHalfGap, 0, z)
    .applyMatrix4(m);
  const rightBar = new THREE.BoxGeometry(P.barWidth, P.barHeight, P.barDepth)
    .translate(P.barHalfGap, 0, z)
    .applyMatrix4(m);
  const merged = mergeGeometries([leftBar, rightBar], false);
  leftBar.dispose();
  rightBar.dispose();
  if (!merged) throw new Error('cab pause button: pictogram bars could not be merged');
  return merged;
}

/** Resolves the sRGB hex colour for the dash Pause pictogram (`paused` > `highlighted` > steady lit `idle`). */
export function pausePictogramHex(paused: boolean, highlighted: boolean): number {
  if (paused) return PAUSE_LAMP_COLORS.paused;
  if (highlighted) return PAUSE_LAMP_COLORS.highlighted;
  return PAUSE_LAMP_COLORS.idle;
}

/** True when `save` represents a fresh player who has not yet cleared any city or recorded a brush stamp. */
export function isFirstRunSave(save: Pick<MouthLifeSaveV2, 'totalBrushStamps' | 'worlds'>): boolean {
  if (save.totalBrushStamps > 0) return false;
  for (const w of Object.values(save.worlds)) {
    if (w.completed || w.timesCleared > 0) return false;
  }
  return true;
}

/**
 * Pure one-shot tracker for C3's first-run "how to pause" dash line.
 * Shows once during `[delaySec, delaySec + holdSec)` on a fresh save, and dismisses permanently for
 * the session as soon as Pause is opened or the window finishes (resetting on Erase Save).
 */
export class FirstRunPauseHint {
  private dismissed = false;
  private shownOnce = false;

  get isDismissed(): boolean {
    return this.dismissed;
  }

  dismiss(): void {
    this.dismissed = true;
  }

  reset(): void {
    this.dismissed = false;
    this.shownOnce = false;
  }

  isActive(opts: {
    readonly firstRunSave: boolean;
    readonly elapsedSec: number;
    readonly delaySec: number;
    readonly holdSec: number;
  }): boolean {
    if (this.dismissed) return false;
    if (!opts.firstRunSave) {
      this.dismissed = true;
      return false;
    }
    const endSec = opts.delaySec + Math.max(0.5, opts.holdSec);
    if (opts.elapsedSec >= endSec) {
      if (this.shownOnce) this.dismissed = true;
      return false;
    }
    if (opts.elapsedSec >= opts.delaySec) {
      this.shownOnce = true;
      return true;
    }
    return false;
  }
}
