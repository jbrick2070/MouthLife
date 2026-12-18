import * as THREE from 'three';

/**
 * Gets parts of the finale ready before its clock starts: every one of them shown and drawn once, so their
 * pictures and shapes are on the GPU and their shaders linked (a part hidden at the start would otherwise do that
 * at the moment it first shows). Drawn twice, into a tiny buffer and onto the screen's own (still its default
 * small size, and painted over by the show's first frame), because three.js keys a program by the target's colours.
 * Unlike `warmObject` it does not return until it is done: the finale already takes its set-up time here.
 */
export function warmForFinale(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, parts: readonly THREE.Object3D[]): void {
  const hidden: THREE.Object3D[] = [];
  const empty: THREE.InstancedBufferGeometry[] = [];
  for (const part of parts) {
    part.traverse((o) => {
      if (!o.visible) {
        o.visible = true;
        hidden.push(o);
      }
      const geometry = (o as THREE.Mesh).geometry;
      if (geometry instanceof THREE.InstancedBufferGeometry && geometry.instanceCount === 0) {
        geometry.instanceCount = 1;
        empty.push(geometry);
      }
    });
  }
  const before = renderer.getRenderTarget();
  const small = new THREE.WebGLRenderTarget(4, 4);
  try {
    renderer.setRenderTarget(small);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(before);
    small.dispose();
    for (const o of hidden) o.visible = false;
    for (const geometry of empty) geometry.instanceCount = 0;
  }
}
