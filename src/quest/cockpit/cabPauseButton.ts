// C3: Lit physical Pause button on HYDRA-1's dash shelf, merged into the existing CabBody (0 extra
// draw calls) with its own illuminated "||" pause pictogram merged into CabLamps.emissive (0 extra
// draw calls or shader programs). Also exports first-run pause hint state and D3 poke target geometry.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import type { MouthLifeSaveV2 } from '../../engine/types';
import { vrT } from '../i18n/vrText';
import { DEFAULT_CONTROL_NAMES, formatFirstRunPauseLine, type ControlNames } from '../input/controlLabels';
import type { PiecesByKind } from './cabParts';

/**
 * Physical dash Pause button geometry & D3 fingertip poke target (cab frame, metres; eye at origin).
 * Placed on the front-left console shelf (-36.6 deg azimuth, 51.9 deg below horizon, 0.63 m from
 * the calibrated eye): inside seated arm reach (< 0.70 m), tucked low behind the front shelf edge so
 * it stays clear of the cyan shelf trim, forward road sightlines, left drive stick, and dash cards.
 */
export const PAUSE_BUTTON = {
  centre: new THREE.Vector3(-0.23, -0.488, -0.31),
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

/** Line shown once during a brand-new player's first VR run (right-handed default). */
export const FIRST_RUN_PAUSE_LINE = 'Hold the left stick down to pause, or look for || on the dash.';

/** Translated first-run pause instruction matching the player's current handedness / one-handed mode. */
export function firstRunPauseLine(
  names: ControlNames = DEFAULT_CONTROL_NAMES,
  t: (english: string, ...args: (string | number)[]) => string = vrT,
): string {
  return formatFirstRunPauseLine(names, t);
}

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

/** How far the pod's face stands out round the collar, and how deep the pod runs back into the shelf (metres). */
const POD = { lip: 0.0055, depth: 0.05, back: 0.006, ticks: 12, tickLength: 0.003, tickWidth: 0.0016 } as const;

/** A turned part on the button's own axis: the profile runs (radius, height toward the eye) from the outside in. */
function turned(profile: readonly (readonly [number, number])[], m: THREE.Matrix4, segments = 24): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(r, z)),
    segments,
  )
    .rotateX(Math.PI / 2)
    .applyMatrix4(m);
}

/** What one round dash button is made from: its cap and collar sizes (metres) and the names its parts report. */
export interface RoundButtonSpec {
  readonly partName: string;
  readonly podName: string;
  readonly rimName: string;
  readonly radius: number;
  readonly rimOuterRadius: number;
  readonly capDepth: number;
}

/**
 * One round button's solid parts, all turned in the button's own tilted frame `m` (+z to the eye): a
 * rubber pod that runs back into the shelf, a rounded collar and the cap. The pod stays behind the
 * collar at every angle. (It used to be an upright cylinder at the same spot, and cut a dark crescent
 * out of every cap.) Twelve printed ticks go round the pod's face.
 */
export function roundButtonPieces(B: RoundButtonSpec, m: THREE.Matrix4): PiecesByKind {
  const face = B.capDepth * 0.5 + 0.001;
  const r = B.radius;
  const R = B.rimOuterRadius * 1.04;
  const podR = R + POD.lip;
  const pod = turned([[podR + 0.0025, -POD.back - POD.depth], [podR, -POD.back - 0.0015], [podR - 0.0012, -POD.back], [r, -POD.back]], m);
  const rim = turned([[R, -POD.back - 0.001], [R, 0.0008], [R - 0.0015, 0.0032], [R - 0.0034, 0.0038], [r + 0.0019, 0.003], [r + 0.0012, 0.0006], [r + 0.0012, -POD.back]], m);
  const cap = turned([[r, -POD.back], [r, face - 0.0028], [r * 0.955, face - 0.0006], [r * 0.88, face], [0, face]], m);
  const ticks: THREE.BufferGeometry[] = [];
  for (let k = 0; k < POD.ticks; k++) {
    ticks.push(new THREE.PlaneGeometry(POD.tickWidth, POD.tickLength).translate(0, R + POD.lip * 0.45, 0).rotateZ((k / POD.ticks) * Math.PI * 2).translate(0, 0, 0.0004 - POD.back).applyMatrix4(m));
  }
  const tickRing = mergeGeometries(ticks, false);
  for (const t of ticks) t.dispose();
  if (!tickRing) throw new Error('cab dash button: the ticks could not be merged');
  return {
    gloss: [{ name: B.partName, color: HYDRA_COLORS.pod, geometry: cap }],
    satin: [
      { name: B.rimName, color: HYDRA_COLORS.trim, geometry: rim },
      { name: B.rimName, color: HYDRA_COLORS.trim, geometry: tickRing },
    ],
    rubber: [{ name: B.podName, color: HYDRA_COLORS.collar, geometry: pod }],
  };
}

/**
 * Static physical parts for the dash Pause button (`cab-pause-pod`, `cab-pause-rim`, `cab-pause-button`),
 * joined into `CabShell`'s merged `CabBody` so they add 0 draw calls while `body.partOf(mesh, tri)`
 * still identifies `'cab-pause-button'` on raycast or poke inspection.
 */
export function pauseButtonPieces(): PiecesByKind {
  const { radius, rimOuterRadius, capDepth } = PAUSE_BUTTON;
  return roundButtonPieces({ partName: 'cab-pause-button', podName: 'cab-pause-pod', rimName: 'cab-pause-rim', radius, rimOuterRadius, capDepth }, pauseButtonMatrix());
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

let cachedFirstRunRef: object | null = null;
let cachedFirstRunRev = -1;
let cachedFirstRunStamps = -1;
let cachedFirstRunVal = true;

/** True when `save` represents a fresh player who has not yet cleared any city or recorded a brush stamp. */
export function isFirstRunSave(save: Pick<MouthLifeSaveV2, 'totalBrushStamps' | 'worlds'> & { saveRevision?: number }): boolean {
  const rev = save.saveRevision ?? -1;
  if (rev >= 0 && save === cachedFirstRunRef && rev === cachedFirstRunRev && save.totalBrushStamps === cachedFirstRunStamps) {
    return cachedFirstRunVal;
  }
  let fresh = save.totalBrushStamps <= 0;
  if (fresh) {
    for (const k in save.worlds) {
      const w = save.worlds[k];
      if (w && (w.completed || w.timesCleared > 0)) {
        fresh = false;
        break;
      }
    }
  }
  if (rev >= 0) {
    cachedFirstRunRef = save;
    cachedFirstRunRev = rev;
    cachedFirstRunStamps = save.totalBrushStamps;
    cachedFirstRunVal = fresh;
  }
  return fresh;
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
