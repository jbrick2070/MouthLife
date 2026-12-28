import * as THREE from 'three';
import { LOSS_NOTICE_MS, shaderLog } from '../shaderLogs';
import { afterNextFrame, runInSteps } from './inSteps';

/**
 * Gets an object ready to be drawn while the game keeps running: its pictures are sent to the GPU a band at a
 * time and its shaders compiled in the background (a phone's driver can stop for a good part of a second on a shader's
 * first use). Add the object to the scene, or make it visible, once this resolves.
 *
 * Both kinds of program are made: the one for the screen, and the one for the glow's off-screen picture, whose
 * colours are written differently (three keys a program by the target's colour space).
 *
 * Resolves false when this device cannot run one of the shaders: the object must then never be drawn. The check is
 * made here, before any draw, because a shader that fails in a drawn frame ends the 3D for the whole visit
 * (`SceneManager.markGraphicsFailed`), and a model always has its drawing or built-up shape to fall back on. Also
 * false when `wanted` says no on the way.
 *
 * A phone may take the graphics away meanwhile, with all that was sent: it then starts again once they are back.
 */
export async function warmObject(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  object: THREE.Object3D,
  wanted: () => boolean = () => true
): Promise<boolean> {
  const materials = new Set<THREE.Material>();
  const pictures = new Set<THREE.Texture>();
  object.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      materials.add(m);
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) pictures.add(value);
      const uniforms = (m as THREE.ShaderMaterial).uniforms as Record<string, THREE.IUniform> | undefined;
      for (const u of Object.values(uniforms ?? {})) if (u.value instanceof THREE.Texture) pictures.add(u.value);
    }
  });
  for (;;) {
    const lost = graphicsWatch(renderer);
    for (const picture of pictures) await runInSteps(pictureSteps(renderer, picture), () => wanted() && !lost());
    await afterNextFrame();
    if (!wanted()) return false;
    if (!lost() && (await compileBoth(renderer, scene, camera, object, materials, () => wanted() && !lost()))) {
      const runs = shadersRun(renderer, materials);
      if (!runs) await pause(LOSS_NOTICE_MS);
      if (!lost()) return runs;
    }
    while (renderer.getContext().isContextLost()) {
      if (!wanted()) return false;
      await pause(250);
    }
    if (!wanted()) return false;
  }
}

/** Says whether the graphics have been lost since it was made, even if they are back: three.js then starts all its notes afresh. */
export function graphicsWatch(renderer: THREE.WebGLRenderer): () => boolean {
  const notes = renderer.properties;
  return () => renderer.getContext().isContextLost() || renderer.properties !== notes;
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * Compiles the object's shaders for the screen and for the glow's picture, and resolves once the GPU has linked
 * them; false if `going` says no first. Not with three's own `compileAsync`: when the graphics are lost and come
 * back while it waits, it throws from its timer and never resolves.
 */
async function compileBoth(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  object: THREE.Object3D,
  materials: Iterable<THREE.Material>,
  going: () => boolean
): Promise<boolean> {
  const before = renderer.getRenderTarget();
  const offScreen = new THREE.WebGLRenderTarget(1, 1);
  try {
    renderer.compile(object, camera, scene);
    renderer.setRenderTarget(offScreen);
    renderer.compile(object, camera, scene);
  } catch (error) {
    if (going()) throw error; // with the graphics gone, a shader cannot even be made
  } finally {
    renderer.setRenderTarget(before);
    offScreen.dispose();
  }
  while (going()) {
    await pause(10);
    if (going() && [...materials].every((m) => programsOf(renderer, m).every((p) => p.isReady()))) return true;
  }
  return false;
}

interface Program {
  isReady(): boolean;
  getUniforms(): unknown;
}
function programsOf(renderer: THREE.WebGLRenderer, material: THREE.Material): Program[] {
  const held = renderer.properties.get(material) as { programs?: Map<string, Program> };
  return [...(held.programs?.values() ?? [])];
}

/**
 * At the first HYDRA-II reveal, let three check the linked screen programs together.
 * Otherwise each first use can wait for every preceding draw. Keep the normal shader
 * failure handler and leave hidden objects, other targets and unfinished links alone.
 */
export function checkArrivalPrograms(
  renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
  entities: THREE.Group, ready: () => boolean, skyline?: THREE.Mesh
): void {
  if (!ready() || renderer.getRenderTarget() || scene.overrideMaterial) return;
  camera.updateMatrixWorld();
  entities.updateWorldMatrix(true, true);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  );
  const lost = graphicsWatch(renderer);
  const check = (node: THREE.Object3D) => {
    if (!ready() || !(node instanceof THREE.Mesh) || node.children.length || !node.layers.test(camera.layers)) return;
    const m = node.material;
    if (Array.isArray(m) || !m.visible || (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass)) return;
    if (node.frustumCulled && !frustum.intersectsObject(node)) return;
    // Three still uses the program when a dynamic batch has zero instances.
    // Select the variant for this exact mesh and camera, never the entire program cache.
    const held = renderer.properties.get(m) as { programs?: Map<string, Program>; currentProgram?: Program };
    if (!held.programs?.size || lost()) return;
    renderer.compile(node, camera, scene);
    const program = held.currentProgram;
    if (ready() && !lost() && program?.isReady() && !lost()) program.getUniforms();
  };
  entities.traverseVisible(check);
  if (skyline) check(skyline);
}

/** Rows of a picture sent to the GPU at a time. */
export const PICTURE_BAND_ROWS = 128;

/**
 * Sends a picture to the GPU band by band, as a job that can be spread over frames. In one piece a 2048 picture
 * holds the game up while the browser hands it over (10 ms on a fast Mac, several times that on a phone); a band
 * takes a fraction of a millisecond. A job ended half-way leaves the picture to be sent whole when it is next used.
 * Not with three's own `copyTextureToTexture`: it reads settings back from the GPU, which waits for all the rest.
 */
export function* pictureSteps(renderer: THREE.WebGLRenderer, picture: THREE.Texture): Generator<void, void> {
  const held = (): { __version?: number; __webglTexture?: WebGLTexture } =>
    renderer.properties.get(picture) as { __version?: number; __webglTexture?: WebGLTexture };
  if (held().__version === picture.version) return;
  const image = picture.image as ImageBitmap;
  const inBands =
    typeof ImageBitmap !== 'undefined' &&
    image instanceof ImageBitmap &&
    picture.format === THREE.RGBAFormat &&
    picture.type === THREE.UnsignedByteType &&
    image.height > PICTURE_BAND_ROWS &&
    Math.max(image.width, image.height) <= renderer.capabilities.maxTextureSize;
  if (!inBands) {
    renderer.initTexture(picture);
    return;
  }
  const { width, height } = image;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let whole = false;
  try {
    // Room on this renderer's GPU, nothing in it yet. Said for this one call only: the ending has a renderer of its
    // own, and if it starts while the bands are on their way, it would take the picture as empty and keep it (black
    // buildings to the end of the show).
    picture.source.dataReady = false;
    try {
      renderer.initTexture(picture);
    } finally {
      picture.source.dataReady = true;
    }
    const store = held().__webglTexture;
    for (let y = 0; y < height; y += PICTURE_BAND_ROWS) {
      yield;
      if (!store || held().__webglTexture !== store) return; // the graphics were lost and came back on the way
      const rows = Math.min(PICTURE_BAND_ROWS, height - y);
      renderer.state.bindTexture(gl.TEXTURE_2D, store);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, rows, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      if (y + rows === height && picture.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D);
      renderer.state.unbindTexture();
    }
    whole = true;
  } finally {
    if (!whole) picture.needsUpdate = true;
  }
}

/** Asks for each program's uniforms, which is when three looks whether it linked, with the failure kept to here. */
function shadersRun(renderer: THREE.WebGLRenderer, materials: Iterable<THREE.Material>): boolean {
  const before = renderer.debug.onShaderError;
  let failed = false;
  renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
    failed = true;
    console.warn('models: a shader cannot run here', gl.getProgramInfoLog(program), shaderLog(gl, vertexShader), shaderLog(gl, fragmentShader));
  };
  try {
    for (const material of materials) for (const program of programsOf(renderer, material)) program.getUniforms();
  } finally {
    renderer.debug.onShaderError = before;
  }
  return !failed;
}
