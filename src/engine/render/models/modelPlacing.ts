import * as THREE from 'three';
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

/** Bakes every instance into one geometry, so models that never move cost one draw between them. */
export function mergeModels(instances: readonly ModelInstance[]): THREE.BufferGeometry | null {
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
  const v = new THREE.Vector3();
  let base = 0;
  let at = 0;
  for (const { mesh, transform } of instances) {
    for (let i = 0; i < mesh.vertexCount; i++) {
      v.fromArray(mesh.positions, i * 3).applyMatrix4(transform).toArray(positions, (base + i) * 3);
      // sizes are the same on every axis, so the turn alone carries the normals
      v.fromArray(mesh.normals, i * 3).transformDirection(transform).toArray(normals, (base + i) * 3);
    }
    if (mesh.uvs) uvs.set(mesh.uvs, base * 2);
    for (let i = 0; i < mesh.indices.length; i++) indices[at++] = base + mesh.indices[i];
    base += mesh.vertexCount;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}
