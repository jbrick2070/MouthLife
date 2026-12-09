// Poses from the headset into cartridge space (docs/quest-plan.md §3.1, §3.4). Pure, so vitest can
// check it. WebXR gives the head and each controller's target ray in the session's reference space,
// in metres. three.js puts that space under the XR camera's parent, the rig (main.ts), so a pose
// reaches the city through the rig's forward world matrix: rig.matrixWorld * pose. The city sits at
// identity, so the result is in cartridge units. (Three.js objects already in world space, such as a
// controller Group added under the rig, are in cartridge units as they are.)
//
// Matrices are column-major 4x4 arrays, as three.js `Matrix4.elements` and `XRRigidTransform.matrix`.

import type { Vec3 } from '../rig';
import type { Vec2 } from './mapping';

export type Mat4 = ArrayLike<number>;

/** `m * (p, 1)`. */
export function transformPoint(m: Mat4, p: Vec3): Vec3 {
  return {
    x: m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12],
    y: m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13],
    z: m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14],
  };
}

/** `m * (d, 0)`, normalised (the rig's uniform scale drops out). Optional `out` avoids per-frame allocations. */
export function transformDirection(m: Mat4, d: Vec3, out?: { x: number; y: number; z: number }): Vec3 {
  const x = m[0] * d.x + m[4] * d.y + m[8] * d.z;
  const y = m[1] * d.x + m[5] * d.y + m[9] * d.z;
  const z = m[2] * d.x + m[6] * d.y + m[10] * d.z;
  const len = Math.hypot(x, y, z) || 1;
  if (out) {
    out.x = x / len;
    out.y = y / len;
    out.z = z / len;
    return out;
  }
  return { x: x / len, y: y / len, z: z / len };
}

/** A pose's position (the matrix's translation). */
export function poseOrigin(pose: Mat4): Vec3 {
  return { x: pose[12], y: pose[13], z: pose[14] };
}

/** A target ray's direction: the pose's −z axis (WebXR targetRaySpace convention). */
export function poseForward(pose: Mat4): Vec3 {
  return { x: -pose[8], y: -pose[9], z: -pose[10] };
}

/** A pose's right direction: the pose's +x axis (WebXR convention). */
export function poseRight(pose: Mat4): Vec3 {
  return { x: pose[0], y: pose[1], z: pose[2] };
}

/** The head (a viewer pose in reference space) in cartridge units. */
export function headInCartridge(rigWorld: Mat4, viewerPose: Mat4): Vec3 {
  return transformPoint(rigWorld, poseOrigin(viewerPose));
}

/** The head's right direction (a viewer pose in reference space) in cartridge units (normalised). */
export function headRightInCartridge(rigWorld: Mat4, viewerPose: Mat4, out?: { x: number; y: number; z: number }): Vec3 {
  const rx = viewerPose[0];
  const ry = viewerPose[1];
  const rz = viewerPose[2];
  const x = rigWorld[0] * rx + rigWorld[4] * ry + rigWorld[8] * rz;
  const y = rigWorld[1] * rx + rigWorld[5] * ry + rigWorld[9] * rz;
  const z = rigWorld[2] * rx + rigWorld[6] * ry + rigWorld[10] * rz;
  const len = Math.hypot(x, y, z) || 1;
  if (out) {
    out.x = x / len;
    out.y = y / len;
    out.z = z / len;
    return out;
  }
  return { x: x / len, y: y / len, z: z / len };
}

/** A world-space transform's +x right direction, normalised (drops uniform scale). */
export function worldRightOf(matrixWorld: Mat4, out?: { x: number; y: number; z: number }): Vec3 {
  const x = matrixWorld[0];
  const y = matrixWorld[1];
  const z = matrixWorld[2];
  const len = Math.hypot(x, y, z) || 1;
  if (out) {
    out.x = x / len;
    out.y = y / len;
    out.z = z / len;
    return out;
  }
  return { x: x / len, y: y / len, z: z / len };
}

export interface Ray {
  origin: Vec3;
  direction: Vec3;
}

/** A target ray (pose in reference space) in cartridge units. */
export function rayInCartridge(rigWorld: Mat4, targetRayPose: Mat4): Ray {
  return { origin: transformPoint(rigWorld, poseOrigin(targetRayPose)), direction: transformDirection(rigWorld, poseForward(targetRayPose)) };
}

/** Where a ray meets the horizontal plane at height `y`, ahead of its origin; null when it never does. */
export function hitPlaneY(ray: Ray, y: number): Vec3 | null {
  const dy = ray.direction.y;
  if (Math.abs(dy) < 1e-9) return null;
  const t = (y - ray.origin.y) / dy;
  if (!(t > 0)) return null;
  return { x: ray.origin.x + ray.direction.x * t, y, z: ray.origin.z + ray.direction.z * t };
}

/**
 * The floss aim point for a target ray: where it meets the board's plane at HYDRA-1's height (as the
 * web game aims at the plane through the probe), if that is on the board (0..width, 0..depth); null
 * when the ray misses the board.
 */
export function aimOnBoard(rigWorld: Mat4, targetRayPose: Mat4, planeY: number, world: { width: number; depth: number }): Vec2 | null {
  const hit = hitPlaneY(rayInCartridge(rigWorld, targetRayPose), planeY);
  if (!hit || hit.x < 0 || hit.z < 0 || hit.x > world.width || hit.z > world.depth) return null;
  return { x: hit.x, z: hit.z };
}
