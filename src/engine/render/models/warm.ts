import * as THREE from 'three';

/**
 * Gets an object ready to be drawn while the game keeps running: its pictures are sent to the GPU and its
 * shaders compiled in the background (a phone's driver can stop for a good part of a second on a shader's
 * first use). Add the object to the scene, or make it visible, once this resolves.
 *
 * Both kinds of program are made: the one for the screen, and the one for the glow's off-screen picture, whose
 * colours are written differently (three keys a program by the target's colour space).
 *
 * Resolves false when this device cannot run one of the shaders: the object must then never be drawn. The check is
 * made here, before any draw, because a shader that fails in a drawn frame ends the 3D for the whole visit
 * (`SceneManager.markGraphicsFailed`), and a model always has its drawing or built-up shape to fall back on.
 */
export async function warmObject(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  object: THREE.Object3D
): Promise<boolean> {
  const materials = new Set<THREE.Material>();
  object.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      materials.add(m);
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
  return shadersRun(renderer, materials);
}

/** Asks for each program's uniforms, which is when three looks whether it linked, with the failure kept to here. */
function shadersRun(renderer: THREE.WebGLRenderer, materials: Iterable<THREE.Material>): boolean {
  const before = renderer.debug.onShaderError;
  let failed = false;
  renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
    failed = true;
    console.warn('models: a shader cannot run here', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertexShader), gl.getShaderInfoLog(fragmentShader));
  };
  try {
    for (const material of materials) {
      const held = renderer.properties.get(material) as { programs?: Map<string, { getUniforms(): unknown }> };
      for (const program of held.programs?.values() ?? []) program.getUniforms();
    }
  } finally {
    renderer.debug.onShaderError = before;
  }
  return !failed;
}
