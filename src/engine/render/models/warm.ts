import * as THREE from 'three';

/**
 * Gets an object ready to be drawn while the game keeps running: its pictures are sent to the GPU and its
 * shaders compiled in the background (a phone's driver can stop for a good part of a second on a shader's
 * first use). Add the object to the scene, or make it visible, once this resolves.
 *
 * Both kinds of program are made: the one for the screen, and the one for the glow's off-screen picture, whose
 * colours are written differently (three keys a program by the target's colour space).
 */
export async function warmObject(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  object: THREE.Object3D
): Promise<void> {
  object.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) renderer.initTexture(value);
      const uniforms = (m as THREE.ShaderMaterial).uniforms as Record<string, THREE.IUniform> | undefined;
      for (const u of Object.values(uniforms ?? {})) if (u.value instanceof THREE.Texture) renderer.initTexture(u.value);
    }
  });
  const screen = renderer.compileAsync(object, camera, scene);
  const before = renderer.getRenderTarget();
  const offScreen = new THREE.WebGLRenderTarget(1, 1);
  let glow: Promise<unknown>;
  try {
    renderer.setRenderTarget(offScreen);
    glow = renderer.compileAsync(object, camera, scene);
  } finally {
    renderer.setRenderTarget(before);
  }
  await Promise.all([screen, glow]);
  offScreen.dispose();
}
