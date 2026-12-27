import type * as THREE from 'three';

/** The rest of the buffer belongs to earlier frames. Only send the part drawn now. */
export function uploadPrefix(attribute: THREE.BufferAttribute, count: number): void {
  if (!count) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

export function showInstances(batch: THREE.InstancedMesh, count: number): void {
  batch.count = count;
  uploadPrefix(batch.instanceMatrix, count);
  if (batch.instanceColor) uploadPrefix(batch.instanceColor, count);
}
