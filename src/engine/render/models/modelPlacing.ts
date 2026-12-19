import * as THREE from 'three';
import { runNow } from './inSteps';
import type { ModelMesh } from './modelFile';

/** One model placed in the world. */
export interface ModelInstance {
  mesh: ModelMesh;
  transform: THREE.Matrix4;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Stands a unit model at (x, y, z), `size` across, turned about the upright axis and then leaned back (its top
 * toward the north) about its foot. `outerTurnDeg` turns the whole leaned model once more about the upright
 * axis (a city ending's facing along the relief). Twin: `CityModelLibrary.transform` in the app.
 */
export function modelTransform(p: {
  x: number;
  y: number;
  z: number;
  size: number;
  turnDeg: number;
  leanDeg?: number;
  outerTurnDeg?: number;
}): THREE.Matrix4 {
  const rad = Math.PI / 180;
  const turn = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, (p.outerTurnDeg ?? 0) * rad);
  turn.multiply(new THREE.Quaternion().setFromAxisAngle(X_AXIS, -(p.leanDeg ?? 0) * rad));
  turn.multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, p.turnDeg * rad));
  return new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), turn, new THREE.Vector3(p.size, p.size, p.size));
}

/** Vertices placed between two points where the work may be interrupted. */
const VERTICES_PER_STEP = 2000;

/** Bakes every instance into one geometry, so models that never move cost one draw between them. */
export function mergeModels(instances: readonly ModelInstance[]): THREE.BufferGeometry | null {
  return runNow(mergeModelsSteps(instances));
}

/** The same, as a job that can be spread over frames (inSteps.ts). The bounding sphere is worked out too. */
export function* mergeModelsSteps(instances: readonly ModelInstance[]): Generator<void, THREE.BufferGeometry | null> {
  let vertexCount = 0;
  let indexCount = 0;
  for (const { mesh } of instances) {
    vertexCount += mesh.vertexCount;
    indexCount += mesh.indices.length;
  }
  if (vertexCount === 0 || indexCount === 0) return null;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  const bounds = new THREE.Box3();
  const corner = new THREE.Vector3();
  let base = 0;
  let at = 0;
  for (const { mesh, transform } of instances) {
    const m = transform.elements;
    // sizes are the same on every axis, so the turn alone carries the normals
    const unit = 1 / Math.hypot(m[0], m[1], m[2]);
    for (let from = 0; from < mesh.vertexCount; from += VERTICES_PER_STEP) {
      const to = Math.min(mesh.vertexCount, from + VERTICES_PER_STEP);
      for (let i = from * 3; i < to * 3; i += 3) {
        const out = base * 3 + i;
        const x = mesh.positions[i], y = mesh.positions[i + 1], z = mesh.positions[i + 2];
        positions[out] = m[0] * x + m[4] * y + m[8] * z + m[12];
        positions[out + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        positions[out + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        const nx = mesh.normals[i], ny = mesh.normals[i + 1], nz = mesh.normals[i + 2];
        const len = unit / (Math.hypot(nx, ny, nz) || 1);
        normals[out] = (m[0] * nx + m[4] * ny + m[8] * nz) * len;
        normals[out + 1] = (m[1] * nx + m[5] * ny + m[9] * nz) * len;
        normals[out + 2] = (m[2] * nx + m[6] * ny + m[10] * nz) * len;
      }
      yield;
    }
    if (mesh.uvs) uvs.set(mesh.uvs, base * 2);
    for (let i = 0; i < mesh.indices.length; i++) indices[at++] = base + mesh.indices[i];
    for (let c = 0; c < 8; c++) {
      corner.set(mesh[c & 1 ? 'max' : 'min'][0], mesh[c & 2 ? 'max' : 'min'][1], mesh[c & 4 ? 'max' : 'min'][2]);
      bounds.expandByPoint(corner.applyMatrix4(transform));
    }
    base += mesh.vertexCount;
    yield;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  // Known from the models' own bounds, so three never has to walk every vertex on the first draw.
  geometry.boundingBox = bounds;
  geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
  return geometry;
}
