import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCartridgeStageGroup } from '../src/engine/render/CartridgeMeshBuilder';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
import { decodeMesh } from '../src/engine/render/models/modelFile';
import type { ToothModelName, ToothModels } from '../src/engine/render/models/mouthTeeth';
import { SceneManager } from '../src/engine/render/SceneManager';
import { SunShadowPass } from '../src/engine/render/SunShadowPass';
import * as stageSurface from '../src/engine/render/stageSurface';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// A Dive pressed at once: the stage is built before its own surface and the sculpted teeth are ready, and takes
// them as they come.

const NAMES: ToothModelName[] = ['incisor', 'canine', 'premolar', 'molar'];
const teeth: ToothModels = new Map(
  NAMES.map((n) => [n, decodeMesh(new Uint8Array(readFileSync(`src/assets/models/teeth/${n}_stage.mlp`)), n)])
);
const city = Object.values(PLAYABLE_CARTRIDGES)[0];

afterEach(() => vi.restoreAllMocks());

type Stage = ReturnType<typeof buildCartridgeStageGroup>;
const meshes = (s: Stage) => s.group.children as THREE.Mesh[];
/** Floor and walls: everything that is not the gum. */
const enamel = (s: Stage) => meshes(s).filter((m) => !s.gingivaMaterials.includes(m.material as THREE.ShaderMaterial));
const corners = (s: Stage) => enamel(s).reduce((n, m) => n + m.geometry.getAttribute('position').count, 0);

function game(warm: (stand: THREE.Object3D) => Promise<boolean> = async () => true) {
  const enamelMat = new EnamelBiophysicsMaterial();
  const stage = buildCartridgeStageGroup(city, enamelMat.material, null, false);
  const scene = Object.assign(Object.create(SceneManager.prototype), {
    webglAvailable: true, graphicsState: 'ready', stageSurface: null, stageTeeth: null, dressTurn: 0,
    enamelMat, cartridgeStage: stage, warmed: warm, renderer: {}, scene: new THREE.Scene(), camera: {},
  }) as {
    stageSurface: THREE.ShaderMaterial | null;
    stageTeeth: ToothModels | null;
    cartridgeStage: Stage | null;
    dressStage(): Promise<void>;
    warmStageSurface(): Promise<void>;
    updateOralLighting(time: number, stage: boolean, s: WorldSession): void;
  };
  return { scene, stage, shared: enamelMat.material };
}

describe('replaying a flat HYDRA-II city', () => {
  it('copies only the static surfaces before disposal, with full draw ranges and fresh materials', () => {
    const map = PLAYABLE_CARTRIDGES.world_7;
    const oldPaint = new THREE.ShaderMaterial(), paint = new THREE.ShaderMaterial();
    const first = buildCartridgeStageGroup(map, oldPaint, null, false, 'flat');
    const original = meshes(first);
    for (const i of [0, 2]) original[i].geometry.setDrawRange(6, 12);
    const copy = first.copyTerrain!(map)!;
    first.dispose();
    const replay = buildCartridgeStageGroup(map, paint, teeth, true, 'flat', copy);
    const release = vi.fn();
    copy.floor.addEventListener('dispose', release);
    copy.gum.addEventListener('dispose', release);
    try {
      const next = meshes(replay);
      expect(next[0].geometry).toBe(copy.floor);
      expect(next[2].geometry).toBe(copy.gum);
      expect(next[0].material).toBe(paint);
      expect(next[2].material).not.toBe(original[2].material);
      expect(original[1].geometry.index).toBeNull();
      expect(next[1].geometry.index).not.toBeNull();
      for (const i of [0, 2]) {
        const a = original[i].geometry, b = next[i].geometry;
        expect(b.drawRange).toEqual({ start: 0, count: Infinity });
        expect(b.index!.array.buffer).not.toBe(a.index!.array.buffer);
        expect(next[i].onBeforeRender).not.toBe(original[i].onBeforeRender);
        for (const name of ['position', 'normal', 'color', 'uv']) {
          const left = a.getAttribute(name).array, right = b.getAttribute(name).array;
          expect(right.buffer).not.toBe(left.buffer);
          expect(Buffer.from(right.buffer).equals(Buffer.from(left.buffer))).toBe(true);
        }
      }
    } finally {
      replay.dispose();
      oldPaint.dispose();
      paint.dispose();
    }
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('rejects a different city and edits to the same cartridge, including changed tooth seams', () => {
    const map = structuredClone(PLAYABLE_CARTRIDGES.world_8);
    const paint = new THREE.ShaderMaterial();
    const stage = buildCartridgeStageGroup(map, paint, null, false, 'flat');
    try {
      expect(stage.copyTerrain!(PLAYABLE_CARTRIDGES.world_6)).toBeUndefined();
      const edge = map.districts[1].bounds.minX;
      map.districts[1].bounds.minX += 1;
      expect(stage.copyTerrain!(map)).toBeUndefined();
      map.districts[1].bounds.minX = edge;
      map.heightCuspHills[0].height += 0.5;
      expect(stage.copyTerrain!(map)).toBeUndefined();
    } finally {
      stage.dispose();
      paint.dispose();
    }
  });

  it('hands the copy to the next mount before a failed warm-up and can restart again', () => {
    const map = PLAYABLE_CARTRIDGES.world_6;
    const paint = new THREE.ShaderMaterial();
    const first = buildCartridgeStageGroup(map, paint, teeth, true, 'flat');
    const order: string[] = [];
    meshes(first)[0].geometry.addEventListener('dispose', () => order.push('dispose'));
    const copy = first.copyTerrain!;
    first.copyTerrain = (next) => {
      order.push('copy');
      return copy(next);
    };
    const manager = Object.assign(Object.create(SceneManager.prototype), {
      scene: new THREE.Scene(), cartridgeStage: first,
      buildCartridgeMesh(_city: typeof map, _session: WorldSession, replay: ReturnType<typeof copy>) {
        expect(replay).toBeDefined();
        this.cartridgeStage = buildCartridgeStageGroup(map, paint, teeth, true, 'flat', replay);
      },
      prewarmShaders: vi.fn().mockImplementationOnce(() => { throw new Error('warm'); }),
    });
    try {
      expect(() => manager.mountCartridgeMesh(map, {})).toThrow('warm');
      expect(order).toEqual(['copy', 'dispose']);
      const failed = manager.cartridgeStage;
      const release = vi.spyOn(failed, 'dispose');
      manager.mountCartridgeMesh(map, {});
      expect(release).toHaveBeenCalledTimes(1);
      expect(manager.cartridgeStage).not.toBe(failed);
    } finally {
      manager.cartridgeStage.dispose();
      paint.dispose();
    }
  });

  it('leaves campaign and Quest terrain on their normal build path', () => {
    const paint = new THREE.ShaderMaterial();
    for (const [id, view] of [['world_1', 'flat'], ['world_7', 'quest']] as const) {
      const stage = buildCartridgeStageGroup(PLAYABLE_CARTRIDGES[id], paint, null, false, view);
      expect(stage.copyTerrain).toBeUndefined();
      stage.dispose();
    }
    paint.dispose();
  });
});

describe('skyline material ownership between dives', () => {
  it.each(['success', 'build', 'warm'])('holds the old paint through the next draw and releases it on %s', (path) => {
    const paint = new THREE.MeshBasicMaterial();
    const release = vi.spyOn(paint, 'dispose');
    const skyline = {
      group: new THREE.Group(), dispose: vi.fn(), drawing: { takePlainPaint: () => paint },
    };
    const manager = Object.assign(Object.create(SceneManager.prototype), {
      citySkyline: skyline,
      buildCartridgeMesh() {
        expect(release).not.toHaveBeenCalled();
        if (path === 'build') throw new Error('build');
      },
      prewarmShaders() {
        expect(release).not.toHaveBeenCalled();
        if (path === 'warm') throw new Error('warm');
      },
    });
    // Going through Home removes the skyline early. A direct swap removes it inside mount.
    if (path !== 'warm') manager.removeCitySkyline();
    const mount = () => manager.mountCartridgeMesh(city, {});
    if (path === 'success') mount();
    else expect(mount).toThrow(path);
    expect(skyline.dispose).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
    expect(manager.previousSkylinePaint).toBeNull();
  });
});

describe('shadow checks on stage entry', () => {
  it('draws even a hidden caster at startup and on Low, reserving full maps for shadowed stages', () => {
    const sunShadow = new SunShadowPass();
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    mesh.visible = false;
    scene.add(mesh);
    const initial = new THREE.WebGLRenderTarget(8, 8);
    let target = initial;
    const widths: number[] = [];
    const renderer = {
      getRenderTarget: () => target,
      setRenderTarget: (next: THREE.WebGLRenderTarget) => { target = next; },
      compile: vi.fn(),
      clear: vi.fn(),
      render: (_scene: THREE.Scene, camera: THREE.Camera) => {
        expect(mesh.visible && mesh.layers.test(camera.layers)).toBe(true);
        expect(mesh.frustumCulled).toBe(false);
        expect(target.depthTexture).toBe(sunShadow.texture);
        widths.push(target.width);
      },
    };
    const glow = { strength: 0, prepare: vi.fn(), discardPrepared: vi.fn() };
    const manager = Object.assign(Object.create(SceneManager.prototype), {
      webglAvailable: true, graphicsState: 'ready', camera: new THREE.PerspectiveCamera(),
      currentLookAt: new THREE.Vector3(), applySunUniforms: vi.fn(), scene, renderer, sunShadow, glow,
    });
    for (const [activeTier, cartridgeStage] of [
      ['medium', null], ['low', {}], ['medium', {}], ['ultra', {}], ['low', {}],
    ]) {
      Object.assign(manager, { activeTier, cartridgeStage });
      manager.prewarmShaders();
      expect(mesh.visible).toBe(false);
      expect(mesh.frustumCulled).toBe(true);
      expect(target).toBe(initial);
      expect(glow.strength).toBe(0);
    }
    expect(widths).toEqual([1, 1, 1024, 2048, 1]);
    expect(glow.prepare).toHaveBeenCalledTimes(widths.length);
    expect(glow.discardPrepared).toHaveBeenCalledTimes(widths.length);
    sunShadow.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
    initial.dispose();
  });
});

describe('a stage built before its surface and teeth were ready', () => {
  it('gets the surface, then the teeth and the arch, each compiled before it is shown', async () => {
    const seen: string[] = [];
    const { scene, stage, shared } = game(async () => {
      seen.push(enamel(stage).some((m) => m.material !== shared) ? 'shown' : 'not yet');
      return true;
    });
    const drawn = corners(stage);
    const surface = stageSurface.createStageSurface(shared)!;
    scene.stageSurface = surface;
    await scene.dressStage();
    expect(seen).toEqual(['not yet']);
    expect(enamel(stage).map((m) => m.material)).toEqual([surface, surface]);
    expect(corners(stage)).toBe(drawn);

    scene.stageTeeth = teeth;
    await scene.dressStage();
    expect(enamel(stage)).toHaveLength(2);
    // The same enamel as a stage built with both from the start, arch and all.
    const ready = buildCartridgeStageGroup(city, surface, teeth, true);
    expect(corners(stage)).toBe(corners(ready));
    expect(corners(stage)).toBeGreaterThan(corners(buildCartridgeStageGroup(city, surface, teeth, false)));
    // Nothing left to change.
    await scene.dressStage();
    expect(seen).toHaveLength(2);
  });

  it('focuses only the nearby open Vault dome without scanning its cells on each frame', () => {
    const { scene, stage, shared } = game();
    const surface = stageSurface.createStageSurface(shared)!;
    const session = new WorldSession(new EventBus());
    const view = Object.assign(scene, {
      rigPos: new THREE.Vector3(0, 10, 14), currentLookAt: new THREE.Vector3(),
      stageSurface: surface, entityBatch: { hullHeight: 1 }, companionArch: { gingivaMaterial: shared },
      currentMode: 'ARCADE',
    });
    const rim = surface.uniforms.uVaultRim.value as THREE.Vector3;
    const read = () => {
      view.updateOralLighting(1, true, session);
      return rim.toArray();
    };
    const vault = PLAYABLE_CARTRIDGES.world_8;
    session.loadCartridge(vault, createDefaultSave(), 'ARCADE');
    const scan = vi.spyOn(session.grid, 'hasEpsArmorIn');
    for (const { cx, cz, radius } of vault.epsDomes!) {
      session.probePos = { x: cx, z: cz };
      expect(read()).toEqual([0, 0, 0]);
      session.grid.applyFlossSegment(cx, cz, cx, cz, 0.16);
      expect(read()).toEqual([cx, cz, radius + 0.4]);
      session.probePos.z += 5.21;
      expect(read()).toEqual([0, 0, 0]);
      session.probePos.z -= 5.21;
      expect(read()[2]).toBeGreaterThan(0);
      view.currentMode = 'REPORT';
      expect(read()).toEqual([0, 0, 0]);
      view.currentMode = 'ARCADE';
    }
    expect(scan).not.toHaveBeenCalled();
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_5, createDefaultSave(), 'ARCADE');
    expect(read()).toEqual([0, 0, 0]);
    expect(shared.uniforms.uVaultRim).toBeUndefined();
    stage.dispose();
    surface.dispose();
  });

  it('tracks the actual hull when the wall surface arrives, and clears the mark on reports and old cities', async () => {
    const { scene, stage, shared } = game();
    const batch = new EntityBatchRenderer();
    const session = new WorldSession(new EventBus());
    const view = Object.assign(scene, {
      rigPos: new THREE.Vector3(0, 10, 14), currentLookAt: new THREE.Vector3(),
      entityBatch: batch, companionArch: { gingivaMaterial: shared }, currentMode: 'ARCADE',
    });
    const start = (id: string) => {
      session.loadCartridge(PLAYABLE_CARTRIDGES[id], createDefaultSave(), 'ARCADE');
      view.currentMode = 'ARCADE';
      batch.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion: true, companionVisible: false });
      view.updateOralLighting(1, true, session);
    };
    start('world_6');
    const surface = stageSurface.createStageSurface(shared)!;
    scene.stageSurface = surface;
    await scene.dressStage();
    const center = surface.uniforms.uHydraCenter.value as THREE.Vector3;
    const axis = surface.uniforms.uHydraAxis.value as THREE.Vector2;
    for (const id of ['world_6', 'world_8', 'world_7']) {
      start(id);
      expect(center.toArray()).toEqual([session.probePos.x, session.probeY + 0.62, session.probePos.z]);
      expect(axis.x).toBeCloseTo(Math.cos(session.probeFacingRad));
      expect(axis.y).toBeCloseTo(Math.sin(session.probeFacingRad));
      view.currentMode = 'REPORT';
      view.updateOralLighting(2, true, session);
      expect(center.lengthSq()).toBe(0);
    }
    start('world_7');
    start('world_1');
    expect(center.lengthSq()).toBe(0);
    expect(shared.uniforms.uHydraCenter).toBeUndefined();
    expect(shared.fragmentShader).not.toContain('hydraSight');
    stage.dispose();
    batch.dispose();
    surface.dispose();
  });

  it('numbers the drawn ridges like the sculpted crowns: the stage surface paints what has no number as gum', () => {
    for (const cartridge of Object.values(PLAYABLE_CARTRIDGES)) {
      const stage = buildCartridgeStageGroup(cartridge, new THREE.ShaderMaterial(), null);
      const [floor, walls] = enamel(stage);
      expect(floor.geometry.getAttribute('aToothId'), cartridge.id).toBeUndefined();
      if (!walls) continue;
      const ids = walls.geometry.getAttribute('aToothId');
      expect(ids, cartridge.id).toBeDefined();
      expect((ids.array as Float32Array).every((id) => id > 0.5), cartridge.id).toBe(true);
      stage.dispose();
    }
  });

  it('keeps the arch off the shared shader, which would paint the board’s plaque on it', async () => {
    const { scene, stage, shared } = game();
    scene.stageTeeth = teeth;
    await scene.dressStage();
    expect(corners(stage)).toBe(corners(buildCartridgeStageGroup(city, shared, teeth, false)));
  });

  it('leaves a stage alone when the shaders cannot run or it has been replaced meanwhile', async () => {
    for (const fail of [true, false]) {
      let replace = () => {};
      const { scene, stage, shared } = game(async () => {
        replace();
        return !fail;
      });
      if (!fail) replace = () => (scene.cartridgeStage = null);
      scene.stageSurface = stageSurface.createStageSurface(shared);
      scene.stageTeeth = teeth;
      const before = corners(stage);
      await scene.dressStage();
      expect(corners(stage)).toBe(before);
      expect(enamel(stage).every((m) => m.material === shared)).toBe(true);
    }
  });

  it('dresses the stage already up when the surface arrives, and frees the film picture if it cannot run', async () => {
    for (const ok of [true, false]) {
      const film = new THREE.Texture();
      const freed = vi.fn();
      film.addEventListener('dispose', freed);
      vi.spyOn(stageSurface, 'loadStageFilm').mockImplementation(async (m) => {
        m.uniforms.uStageFilm.value = film;
      });
      const { scene, stage, shared } = game(async () => ok);
      await scene.warmStageSurface();
      expect(enamel(stage).every((m) => m.material !== shared)).toBe(ok);
      expect(freed).toHaveBeenCalledTimes(ok ? 0 : 1);
    }
  });
});
