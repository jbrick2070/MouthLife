// A small surprise at Home: now and then a tooth drifts past in a hot-air balloon, out beyond the deck, and around
// the holidays it wears a red hat. For show only. When it comes, its colours, sway and hat are the shared numbers
// (config/homeBalloon.ts) and its shape is the flat editions' (homeBalloonShape.ts); its way through the room is the
// headset's own.
//
// One shape, one draw, painted in the vertices with the paint Home's prize and furniture already use, so no shader
// program is added.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HOME_BALLOON, homeBalloonAt, homeBalloonHat } from '../../config/homeBalloon';
import { buildHomeBalloonShapes } from '../../engine/render/models/homeBalloonShape';
import { patchMatcap, type CabPaint } from '../cockpit/cabMaterials';
import type { PropMesh } from '../stage/propAssets';
import { WHITE_MAP } from '../stage/streetProps';
import { loadPrizeTooth } from './prizeTooth';

/**
 * The way past, at one distance from the head so it never comes nearer. It comes in from the right, lingers for its
 * middle third in the clear sky right of the little Earth and above "Your progress", then climbs out of view over the
 * Starlight Sparkle: straight across, it would pass behind the Sparkle, the station and the Earth.
 */
export const BALLOON_WAY = {
  distM: 8.2,
  heightM: 3,
  /** Degrees to the right of ahead and up from the eyes, at even steps of the way from its start to its end. */
  azDeg: [74, 54, 42, 38, 34, 12, -52],
  elDeg: [17, 22, 25, 26, 27, 55, 62],
} as const;
/** The share of the way at each end over which it grows from, and shrinks to, nothing: a turned head can see the ends. */
const END_SHARE = 0.08;
/** Under Reduce Motion it stands in the middle of the clear sky (on this way, `stillAt` would be half out of view). */
const STILL_AT = 0.5;

/** The basket on longer ropes, so the hat stands clear of the balloon's mouth, and enamel light enough for Home's paint. */
const SEEN_FROM_BELOW = { drop: 0.65, light: 1.4 };

/** How steeply a smooth line runs through step `k`; level where the steps turn back. */
function slope(steps: readonly number[], k: number): number {
  const last = steps.length - 1;
  const before = steps[k] - steps[Math.max(0, k - 1)];
  const after = steps[Math.min(last, k + 1)] - steps[k];
  if (k === 0) return after;
  if (k === last) return before;
  return before * after > 0 ? (2 * before * after) / (before + after) : 0;
}

/** A smooth line through the even steps that never swings past one of them. */
function along(steps: readonly number[], at: number): number {
  const last = steps.length - 1;
  const x = THREE.MathUtils.clamp(at, 0, 1) * last;
  const i = Math.min(last - 1, Math.floor(x));
  const t = x - i;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * steps[i] + (t3 - 2 * t2 + t) * slope(steps, i) + (3 * t2 - 2 * t3) * steps[i + 1] + (t3 - t2) * slope(steps, i + 1);
}

/** The middle of the balloon at `at` (0 to 1) of its way, from the player's head, ahead being -Z. */
export function homeBalloonPlace(at: number, out: THREE.Vector3): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(along(BALLOON_WAY.azDeg, at));
  const el = THREE.MathUtils.degToRad(along(BALLOON_WAY.elDeg, at));
  const flat = BALLOON_WAY.distM * Math.cos(el);
  return out.set(Math.sin(az) * flat, BALLOON_WAY.distM * Math.sin(el), -Math.cos(az) * flat);
}

/** The flat editions' balloon, its tooth and, when asked, the hat, as one shape `heightM` high, its middle at the origin. */
export function buildHomeBalloon(mesh: PropMesh, hat: boolean): THREE.BufferGeometry {
  const shapes = buildHomeBalloonShapes(mesh, SEEN_FROM_BELOW.drop, SEEN_FROM_BELOW.light);
  const g = hat ? mergeGeometries([shapes.body, shapes.hat]) : shapes.body.clone();
  shapes.body.dispose();
  shapes.hat.dispose();
  // The paint reads a map: plain white at every corner.
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  g.scale(BALLOON_WAY.heightM, BALLOON_WAY.heightM, BALLOON_WAY.heightM);
  g.computeBoundingSphere();
  return g;
}

/** The last shape built, kept between visits: working it out takes longer than a headset frame. */
let kept: { readonly mesh: PropMesh; readonly hat: boolean; readonly shape: THREE.BufferGeometry } | null = null;

function shapeOf(mesh: PropMesh, hat: boolean): THREE.BufferGeometry {
  if (kept?.mesh !== mesh || kept.hat !== hat) kept = { mesh, hat, shape: buildHomeBalloon(mesh, hat) };
  return kept.shape;
}

/** Whether the tooth wears its hat today. */
export function balloonHatToday(): boolean {
  const today = new Date();
  return homeBalloonHat(today.getMonth() + 1, today.getDate());
}

/** Fetches the tooth and works the shape out ahead, with the rest of Home's things. Never rejects. */
export async function prepareHomeBalloon(): Promise<void> {
  const mesh = await loadPrizeTooth();
  if (mesh) shapeOf(mesh, balloonHatToday());
}

export interface HomeBalloon {
  /** Add at the place's anchor, the player's head at its origin. */
  readonly object: THREE.Mesh;
  /** Once a frame. `hidden`: the real room is shown, or nothing is yet. */
  step(dt: number, reducedMotion: boolean, hidden: boolean): void;
  /** Seconds since Home opened. */
  readonly sec: number;
  dispose(): void;
}

/**
 * Taken up on a frame of its own once the tooth is there, drawn once at no size so nothing is uploaded mid-view.
 * Nothing waits for it: without the tooth there is no balloon, and one that comes late waits for the next pass.
 */
export function createHomeBalloon(paint: CabPaint, hat: boolean): HomeBalloon {
  const material = new THREE.MeshMatcapMaterial({ matcap: paint.matcaps.satin, vertexColors: true, map: WHITE_MAP });
  material.name = 'home-balloon';
  patchMatcap(material, paint.tint, paint.tintMix);
  const object = new THREE.Mesh(new THREE.BufferGeometry(), material);
  object.name = 'quest-home-balloon';
  object.visible = false;
  // Its first draw, at no size, must happen wherever the head is turned.
  object.frustumCulled = false;

  let sec = 0;
  let waiting: PropMesh | null = null;
  let builtAt = -1;
  let gone = false;
  void loadPrizeTooth().then((mesh) => {
    if (!gone) waiting = mesh;
  });

  return {
    object,
    step(dt, reducedMotion, hidden) {
      sec += Math.min(0.05, Math.max(0, dt));
      if (waiting) {
        object.geometry = shapeOf(waiting, hat);
        waiting = null;
        builtAt = sec;
        object.scale.setScalar(0);
        object.visible = true;
        return;
      }
      const pass = builtAt < 0 || hidden ? -1 : homeBalloonAt(sec, reducedMotion);
      const at = reducedMotion && pass >= 0 ? STILL_AT : pass;
      // The pass it would be part of must not have begun without it. Standing still, it may come at any time.
      object.visible = at >= 0 && (reducedMotion || builtAt <= sec - at * HOME_BALLOON.crossSec);
      if (!object.visible) return;
      const turn = reducedMotion ? 0 : (sec / HOME_BALLOON.swaySec) * Math.PI * 2;
      homeBalloonPlace(at, object.position);
      object.position.y += Math.sin(turn) * (HOME_BALLOON.bob / HOME_BALLOON.height) * BALLOON_WAY.heightM;
      // Its face to the player all the way, leaning a little as it sways.
      object.rotation.set(0, Math.atan2(-object.position.x, -object.position.z), reducedMotion ? 0 : Math.cos(turn) * HOME_BALLOON.sway, 'YXZ');
      const grown = reducedMotion ? 1 : THREE.MathUtils.smoothstep(Math.min(at, 1 - at), 0, END_SHARE);
      object.scale.setScalar(grown);
    },
    get sec() {
      return sec;
    },
    dispose() {
      gone = true;
      waiting = null;
      object.removeFromParent();
      // Off the GPU; the shape itself is kept, and goes up again on the next visit.
      object.geometry.dispose();
      material.dispose();
    },
  };
}
