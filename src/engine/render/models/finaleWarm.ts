import * as THREE from 'three';

/**
 * Gets parts of the finale ready before its clock starts: every one of them shown and drawn once, so their
 * pictures and shapes are on the GPU and their shaders linked (a part hidden at the start would otherwise do that
 * at the moment it first shows). Drawn twice, into a tiny buffer and onto the screen's own (still its default
 * small size, and painted over by the show's first frame), because three.js keys a program by the target's colours.
 * Unlike `warmObject` it does not return until it is done: the finale already takes its set-up time here.
 *
 * Only `parts` are drawn, under the scene's own lights (three.js also keys a program by those). It reports a shader
 * that cannot run just once, at its first draw, so anything else drawn here would be taken for one of the parts.
 */
export function warmForFinale(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, parts: readonly THREE.Object3D[]): void {
  const hidden: THREE.Object3D[] = [];
  const empty: THREE.InstancedBufferGeometry[] = [];
  const ours = new Set<THREE.Object3D>();
  for (const part of parts) {
    part.traverse((o) => {
      ours.add(o);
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
  // left out by layer, not by `visible`, which would take everything below them along
  const others: { o: THREE.Object3D; mask: number }[] = [];
  scene.traverse((o) => {
    if (ours.has(o) || !('material' in o)) return;
    others.push({ o, mask: o.layers.mask });
    o.layers.disableAll();
  });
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
    for (const { o, mask } of others) o.layers.mask = mask;
    for (const o of hidden) o.visible = false;
    for (const geometry of empty) geometry.instanceCount = 0;
  }
}

/**
 * Asks for every shader program of the show at once, so the phone can link them side by side instead of one at a
 * time when each is first drawn. three.js has a program per target colours (the glow draws into a linear buffer, the
 * screen is sRGB) and per solid or see-through material, so everything is asked for both targets, and the `fading`
 * materials (solid in between) both ways. Ends on the screen's versions, with every material as it was.
 */
export function requestPrograms(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, fading: Iterable<THREE.Material>): void {
  const before = renderer.getRenderTarget();
  const small = new THREE.WebGLRenderTarget(4, 4);
  const each = [...new Set(fading)];
  const flip = (): void => {
    for (const m of each) m.transparent = !m.transparent;
  };
  const both = (): void => {
    for (const target of [small, null]) {
      renderer.setRenderTarget(target);
      renderer.compile(scene, camera);
    }
  };
  try {
    flip();
    try {
      both();
    } finally {
      flip();
    }
    both();
  } finally {
    renderer.setRenderTarget(before);
    small.dispose();
  }
}
