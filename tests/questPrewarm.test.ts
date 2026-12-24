import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compileAndWait, instancedStandIn, materialTextures, prewarm, textureReady } from '../src/quest/stage/prewarm';

// G1.1 (src/quest/stage/prewarm.ts): the city's programs compiled and its textures uploaded before
// they are first seen. Nothing is made visible to do it; stand-ins for later looks compile against the
// scene's lights outside it; a stale prewarm (another city, a lost context) uploads nothing.

function dataTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(4 * 4 * 4), 4, 4);
  t.needsUpdate = true;
  return t;
}

/** A renderer stand-in that records what it was asked to compile and upload. */
function fakeRenderer(onCompile?: () => void) {
  const compiled: { scene: THREE.Object3D; target: THREE.Object3D | null; visible: boolean[] }[] = [];
  const uploaded: THREE.Texture[] = [];
  return {
    compiled,
    uploaded,
    compile(scene: THREE.Object3D, _camera: THREE.Camera, target: THREE.Scene | null = null) {
      const visible: boolean[] = [];
      scene.traverse((o) => visible.push(o.visible));
      compiled.push({ scene, target, visible });
      onCompile?.();
      return new Set<THREE.Material>();
    },
    properties: { get: () => ({}) },
    initTexture(t: THREE.Texture) {
      uploaded.push(t);
    },
  };
}

describe('the prewarm', () => {
  it('compiles the scene as it stands (hidden objects stay hidden) and uploads every ready texture, hidden ones too', async () => {
    const scene = new THREE.Scene();
    const shown = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: dataTexture() }));
    const hidden = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({ uniforms: { uTex: { value: dataTexture() }, uList: { value: [dataTexture()] } } }));
    hidden.visible = false;
    const unpainted = new THREE.Texture();
    const late = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: unpainted }));
    late.visible = false;
    scene.add(shown, hidden, late);
    const r = fakeRenderer();
    const result = await prewarm({ renderer: r, scene, camera: new THREE.PerspectiveCamera(), current: () => true });
    expect(result).toBe('done');
    expect(r.compiled).toHaveLength(1);
    expect(r.compiled[0].visible).toEqual([true, true, false, false]);
    expect(hidden.visible).toBe(false);
    const want = [shown.material.map, hidden.material.uniforms.uTex.value, hidden.material.uniforms.uList.value[0]];
    expect(new Set(r.uploaded)).toEqual(new Set(want));
    // A texture never painted (version 0) waits for its paint.
    expect(r.uploaded).not.toContain(unpainted);
  });

  it('compiles stand-ins for later looks with the scene as the light source, never inside it, and lets them go', async () => {
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshLambertMaterial()));
    const geo = new THREE.PlaneGeometry();
    const mat = new THREE.MeshBasicMaterial();
    let disposed = 0;
    let matDisposed = 0;
    mat.addEventListener('dispose', () => matDisposed++);
    const stand = instancedStandIn(geo, mat, true);
    const r = fakeRenderer();
    await prewarm({ renderer: r, scene, camera: new THREE.PerspectiveCamera(), warmups: () => ({ objects: [stand], dispose: () => disposed++ }), current: () => true });
    expect(r.compiled).toHaveLength(2);
    expect(r.compiled[1].target).toBe(scene);
    expect(r.compiled[1].scene).not.toBe(scene);
    expect(stand.parent).toBeNull();
    expect(scene.children).toHaveLength(1);
    expect(disposed).toBe(1);
    // The stand-in shares the later object's material, which stays (its program with it).
    expect(stand.material).toBe(mat);
    expect(matDisposed).toBe(0);
    expect(stand.instanceColor).not.toBeNull();
    expect(instancedStandIn(geo, mat, false).instanceColor).toBeNull();
  });

  it('is stale, and uploads nothing, if the city changes or the context is lost while it compiles', async () => {
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: dataTexture() })));
    let live = true;
    const r = fakeRenderer(() => {
      live = false;
    });
    let disposed = 0;
    const result = await prewarm({ renderer: r, scene, camera: new THREE.PerspectiveCamera(), warmups: () => ({ objects: [], dispose: () => disposed++ }), current: () => live });
    expect(result).toBe('stale');
    expect(r.uploaded).toHaveLength(0);
    expect(disposed).toBe(1);
  });

  it('waits for each compiled program to be ready, and not for a material disposed meanwhile (no program left)', async () => {
    const [slow, gone] = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
    let polls = 0;
    const state = new Map<THREE.Material, { currentProgram?: { isReady(): boolean } }>([
      [slow, { currentProgram: { isReady: () => ++polls >= 3 } }],
      // three.js forgets a disposed material's state: a fresh, empty one comes back (compileAsync threw here).
      [gone, {}],
    ]);
    const r = { compile: () => new Set<THREE.Material>([slow, gone]), properties: { get: (m: THREE.Material) => state.get(m)! }, initTexture: () => undefined };
    await compileAndWait(r, new THREE.Scene(), new THREE.PerspectiveCamera(), null, () => true);
    expect(polls).toBe(3);
    // A stale job stops waiting at the next poll.
    let live = true;
    const never = { compile: () => new Set<THREE.Material>([slow]), properties: { get: () => ({ currentProgram: { isReady: () => false } }) }, initTexture: () => undefined };
    const done = compileAndWait(never, new THREE.Scene(), new THREE.PerspectiveCamera(), null, () => live);
    live = false;
    await done;
  });

  it('knows a ready texture: painted, sized, not a render target', () => {
    expect(textureReady(dataTexture())).toBe(true);
    expect(textureReady(new THREE.Texture())).toBe(false);
    const rt = new THREE.WebGLRenderTarget(4, 4);
    rt.texture.needsUpdate = true;
    expect(textureReady(rt.texture)).toBe(false);
    const empty = new THREE.DataTexture(new Uint8Array(0), 0, 0);
    empty.needsUpdate = true;
    expect(textureReady(empty)).toBe(false);
  });

  it('reports compile and upload phase timings and skips them when stale', async () => {
    const phases: string[] = [];
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: dataTexture() })));
    const r = fakeRenderer();
    const res = await prewarm({
      renderer: r,
      scene,
      camera: new THREE.PerspectiveCamera(),
      current: () => true,
      onPhase: (phase, ms) => {
        expect(ms).toBeGreaterThanOrEqual(0);
        phases.push(phase);
      },
    });
    expect(res).toBe('done');
    expect(phases).toEqual(['compile', 'uploads']);

    const stalePhases: string[] = [];
    let live = true;
    const r2 = fakeRenderer(() => {
      live = false;
    });
    const res2 = await prewarm({
      renderer: r2,
      scene,
      camera: new THREE.PerspectiveCamera(),
      current: () => live,
      onPhase: (phase) => stalePhases.push(phase),
    });
    expect(res2).toBe('stale');
    expect(stalePhases).toEqual([]);
  });

  it('finds textures in maps, matcaps and shader uniforms, under hidden parents too', () => {
    const root = new THREE.Group();
    const inner = new THREE.Group();
    inner.visible = false;
    const matcap = dataTexture();
    inner.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshMatcapMaterial({ matcap })));
    root.add(inner);
    expect([...materialTextures(root)]).toEqual([matcap]);
  });
});
