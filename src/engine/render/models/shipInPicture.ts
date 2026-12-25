/**
 * The ship stays whole in the picture on the flight that opens a city's finale. On an upright screen the picture is
 * narrow and the ship, leading round the landmarks, flew half out of its side. The Apple app uses the same formula.
 */
import * as THREE from 'three';
import { smooth01 } from '../../../config/cityFinale';

export const SHIP_IN_PICTURE = {
  /** Never nearer the camera than about this (world units), and how softly it gets there. */
  near: 2.4,
  soft: 3,
  /** The share of the half picture the ship's middle keeps to. */
  side: 0.42,
  /** Full below the first aspect (width over height), gone at the second. */
  aspects: [1, 1.3],
  /** Let go between these show times, before the camera hands over to the hero shot (5.2 to 7 s). */
  letGo: [4.2, 5.2],
} as const;

const ahead = new THREE.Vector3();
const right = new THREE.Vector3();
const moved = new THREE.Vector3();

/** Moves `at` (world) sideways, and away from the lens, so that it stays in `camera`'s picture. */
export function keepInPicture(at: THREE.Vector3, camera: THREE.PerspectiveCamera, t: number): void {
  const { near, soft, side, aspects, letGo } = SHIP_IN_PICTURE;
  const strength = (1 - smooth01((camera.aspect - aspects[0]) / (aspects[1] - aspects[0]))) * (1 - smooth01((t - letGo[0]) / (letGo[1] - letGo[0])));
  if (strength <= 0) return;
  camera.getWorldDirection(ahead);
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  moved.subVectors(at, camera.position);
  const z = moved.dot(ahead);
  const x = moved.dot(right);
  const z2 = near + Math.log1p(Math.exp((z - near) * soft)) / soft;
  const limit = side * z2 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
  at.addScaledVector(ahead, (z2 - z) * strength).addScaledVector(right, (limit * Math.tanh(x / limit) - x) * strength);
}
