import * as THREE from 'three';

/** Consecutive triangles in a static, indexed stage mesh, in local space. */
export interface StagePart {
  bounds: THREE.Box3;
  count: number;
}

const transform = new THREE.Matrix4();
const view = new THREE.Frustum();

/**
 * Keep a single draw and the original buffers. Drop only whole parts off the
 * ends, retaining any hidden parts in the middle. Each pass has its own
 * camera (SunShadowPass uses renderer.render too). Only install on a
 * dedicated mesh that owns its full index buffer and both callbacks.
 */
export function limitStageDraw(mesh: THREE.Mesh, parts: readonly StagePart[]): void {
  const geometry = mesh.geometry;
  const count = geometry.index?.count;
  if (!count || parts.length < 2) return;
  // Allow for rounding at the edge of the frustum when positions are packed into Float32.
  for (const part of parts) part.bounds.expandByScalar(0.01);
  let limited = false;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    // The shader warm-up deliberately draws the full mesh.
    if (!mesh.frustumCulled || mesh.geometry !== geometry || geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return;
    transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    view.setFromProjectionMatrix(transform);
    let start = 0, end = count;
    let first = 0, last = parts.length - 1;
    while (first <= last && !view.intersectsBox(parts[first].bounds)) start += parts[first++].count;
    while (last > first && !view.intersectsBox(parts[last].bounds)) end -= parts[last--].count;
    if (start === 0 && end === count) return;
    geometry.setDrawRange(start, end - start);
    limited = true;
  };
  mesh.onAfterRender = () => {
    if (limited) geometry.setDrawRange(0, Infinity);
    limited = false;
  };
}

/** The floor and gum are horizontal planes sculpted only along Y. Their index buffers run row by row. */
export function limitStageRows(mesh: THREE.Mesh<THREE.PlaneGeometry>): void {
  const geometry = mesh.geometry;
  const { widthSegments, heightSegments } = geometry.parameters;
  geometry.computeBoundingBox();
  const position = geometry.attributes.position;
  const parts: StagePart[] = [];
  for (let row = 0; row < heightSegments; row += 4) {
    const next = Math.min(row + 4, heightSegments);
    const bounds = geometry.boundingBox!.clone();
    bounds.min.z = position.getZ(row * (widthSegments + 1));
    bounds.max.z = position.getZ(next * (widthSegments + 1));
    parts.push({ bounds, count: (next - row) * widthSegments * 6 });
  }
  limitStageDraw(mesh, parts);
}
