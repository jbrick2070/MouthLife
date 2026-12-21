// G1.1: shaders and textures ready before they are first seen, so the first Y press, blink, reticle,
// Porthole switch, burst, seal or disclose never compiles a program or uploads a texture mid-frame.
//
// three.js r174's compile() prepares the materials of every object in the scene, hidden or not, with
// the lights of the visible part of the scene. So nothing is made visible here (two views that never
// show together are never drawn together, not even across an await): the scene compiles as it stands,
// against the camera that will draw it (the XR camera in a session), and objects or variants that only
// appear later (made on an event, or switched to another shader variant) are compiled from
// representative stand-ins against the same scene's lights, never added to it. Textures are uploaded
// with initTexture, each once its image is painted.

import * as THREE from 'three';

/** The renderer's parts a prewarm uses: compile, its per-material state (each material's program), and texture upload. */
export type PrewarmRenderer = Pick<THREE.WebGLRenderer, 'compile' | 'initTexture'> & {
  properties: { get(material: THREE.Material): unknown };
};

/** What one prewarm does: the scene and camera it compiles for, and when it is out of date. */
export interface PrewarmJob {
  renderer: PrewarmRenderer;
  scene: THREE.Object3D;
  camera: THREE.Camera;
  /**
   * Stand-ins for objects or shader variants that appear only later, compiled with the scene's lights
   * and never added to the scene. They must share the materials the later objects use (a material of
   * their own, once disposed, would release the program with it). `dispose` runs once it is done.
   */
  warmups?: () => { objects: THREE.Object3D[]; dispose(): void };
  /** Textures the scene does not reach yet (or reaches before they are painted), uploaded once ready. */
  textures?: () => Iterable<THREE.Texture>;
  /** False once the job is stale (another city, the context lost, a newer prewarm): checked after each await. */
  current(): boolean;
  /** Optional timing hook for compile and texture upload phases (used only by test builds). */
  onPhase?: (phase: 'compile' | 'uploads', elapsedMs: number) => void;
}

export type PrewarmResult = 'done' | 'stale';

/**
 * A stand-in for an instanced batch's other look: the same geometry and material (so the program it
 * compiles is the one the batch will use, and stays cached), with an instance colour if the batch has
 * one. It is never drawn and owns nothing, so it is simply dropped afterwards.
 */
export function instancedStandIn(geometry: THREE.BufferGeometry, material: THREE.Material, instanceColor: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, 1);
  if (instanceColor) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
  mesh.name = 'prewarm-stand-in';
  return mesh;
}

const TEXTURE_KEYS = ['map', 'matcap', 'alphaMap', 'aoMap', 'bumpMap', 'emissiveMap', 'envMap', 'lightMap', 'normalMap', 'specularMap', 'gradientMap', 'displacementMap', 'roughnessMap', 'metalnessMap'] as const;

function addTexture(out: Set<THREE.Texture>, v: unknown): void {
  if (Array.isArray(v)) for (const x of v) addTexture(out, x);
  else if (v && (v as THREE.Texture).isTexture) out.add(v as THREE.Texture);
}

/** Every texture the materials under `root` read, hidden objects included (maps and shader uniforms). */
export function materialTextures(root: THREE.Object3D, out = new Set<THREE.Texture>()): Set<THREE.Texture> {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      const rec = mat as unknown as Record<string, unknown>;
      for (const k of TEXTURE_KEYS) addTexture(out, rec[k]);
      const uniforms = (mat as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const u of Object.values(uniforms)) addTexture(out, u?.value);
    }
  });
  return out;
}

/**
 * Whether a texture can be uploaded now: it has an image with a size (or data), it is not a render
 * target's, and it has been marked for upload at least once (a canvas not painted yet has version 0
 * and is left until it is).
 */
export function textureReady(t: THREE.Texture): boolean {
  if ((t as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) return false;
  if (t.version === 0) return false;
  const img = t.image as { width?: number; height?: number; data?: unknown } | null | undefined;
  if (!img) return false;
  if (Array.isArray(img)) return img.length > 0;
  return (img.width ?? 0) > 0 && (img.height ?? 0) > 0;
}

/**
 * three.js r174's compileAsync, made safe for a city that goes while it waits: compiles `scene` (lit by
 * `target`, if given) and polls every 10 ms until each material's program is ready. compileAsync reads
 * `currentProgram.isReady()` of every material it compiled, but a material disposed meanwhile (the city
 * changed during a parallel compile) has no program left, and the throw inside its timer was a page error
 * (seen once in the smoke's city-hopping G2 pictures). Here a material with no program has nothing to wait
 * for, and a stale job stops waiting.
 */
export function compileAndWait(renderer: PrewarmRenderer, scene: THREE.Object3D, camera: THREE.Camera, target: THREE.Scene | null, current: () => boolean): Promise<void> {
  const materials = renderer.compile(scene, camera, target);
  return new Promise((resolve) => {
    const check = () => {
      for (const m of materials) {
        const program = (renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram;
        if (!program || program.isReady()) materials.delete(m);
      }
      if (materials.size === 0 || !current()) resolve();
      else setTimeout(check, 10);
    };
    check();
  });
}

/**
 * Compiles every program the scene (and the job's stand-ins) will need for `camera`, waits for them to
 * be ready (parallel compile where the browser has it), then uploads every ready texture. Returns
 * 'stale' as soon as the job is out of date; a stale job uploads nothing.
 */
export async function prewarm(job: PrewarmJob): Promise<PrewarmResult> {
  const { renderer, scene, camera } = job;
  const stand = job.warmups?.() ?? null;
  try {
    const group = new THREE.Group();
    if (stand) for (const o of stand.objects) group.add(o);
    // The stand-ins compile with the scene's lights (targetScene), outside the scene. The scene's own
    // compile is synchronous, so this await can never leave anything shown or hidden in between.
    const compileT0 = job.onPhase ? performance.now() : 0;
    const waits: Promise<unknown>[] = [compileAndWait(renderer, scene, camera, null, job.current)];
    if (stand && stand.objects.length > 0) waits.push(compileAndWait(renderer, group, camera, scene as THREE.Scene, job.current));
    await Promise.all(waits);
    if (!job.current()) return 'stale';
    job.onPhase?.('compile', performance.now() - compileT0);
    const uploadT0 = job.onPhase ? performance.now() : 0;
    const textures = materialTextures(scene);
    if (stand) materialTextures(group, textures);
    if (job.textures) for (const t of job.textures()) textures.add(t);
    for (const t of textures) if (textureReady(t)) renderer.initTexture(t);
    job.onPhase?.('uploads', performance.now() - uploadT0);
    for (const o of [...group.children]) group.remove(o);
    return 'done';
  } finally {
    stand?.dispose();
  }
}
