import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { CityStageSkyline } from '../src/engine/render/models/cityStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { checkArrivalPrograms } from '../src/engine/render/models/warm';

function arrival() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 2, 0.1, 100);
  camera.position.z = 6;
  const entities = new THREE.Group();
  scene.add(entities);
  const first = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  entities.add(first);
  const program = () => ({ isReady: vi.fn(() => true), getUniforms: vi.fn() });
  const glow = program();
  const screen = program();
  const held = { programs: new Map([['glow', glow], ['screen', screen]]), currentProgram: glow };
  let ready = true;
  let lost = false;
  const compile = vi.fn(() => { held.currentProgram = screen; });
  const target = vi.fn((): THREE.WebGLRenderTarget | null => null);
  const renderer = {
    getRenderTarget: target,
    getContext: () => ({ isContextLost: () => lost }),
    properties: { get: () => held },
    compile,
  } as unknown as THREE.WebGLRenderer;
  const check = (skyline?: CityStageSkyline) =>
    checkArrivalPrograms(renderer, scene, camera, entities, () => ready, skyline?.drawing.arrivalMesh(camera));
  return { entities, first, camera, scene, screen, glow, held, compile, target, check,
    fail: () => { ready = false; }, lose: () => { lost = true; } };
}

describe('HYDRA-II arrival shader checks', () => {
  it('asks three for the screen program of a visible leaf, leaving its glow and hidden siblings alone', () => {
    const a = arrival();
    const hidden = new THREE.Group();
    hidden.visible = false;
    hidden.add(a.first.clone());
    const behind = a.first.clone();
    behind.position.z = 12;
    const otherLayer = a.first.clone();
    otherLayer.layers.set(1);
    const transparent = a.first.clone();
    transparent.material = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
    a.entities.add(hidden, behind, otherLayer, transparent);
    a.check();
    expect(a.compile).toHaveBeenCalledTimes(1);
    expect(a.compile).toHaveBeenCalledWith(a.first, a.camera, a.scene);
    expect(a.screen.getUniforms).toHaveBeenCalledTimes(1);
    expect(a.glow.getUniforms).not.toHaveBeenCalled();
  });

  it.each(['world_6', 'world_8', 'world_7'] as const)('checks one remaining skyline batch in %s with or without models', id => {
    const a = arrival();
    a.first.visible = false;
    const city = new CityStageSkyline(PLAYABLE_CARTRIDGES[id], 'low', null);
    a.scene.add(city.group);
    for (const loaded of [false, true]) {
      if (loaded) city.drawing.makeRoom(true, true, true);
      const mesh = city.drawing.arrivalMesh(a.camera);
      expect(mesh?.visible).toBe(true);
      expect(mesh?.parent).toBe(city.drawing.group);
      a.check(city);
      expect(a.compile).toHaveBeenCalledExactlyOnceWith(mesh, a.camera, a.scene);
      a.compile.mockClear();
    }
    expect(a.screen.getUniforms).toHaveBeenCalledTimes(2);
    expect(a.glow.getUniforms).not.toHaveBeenCalled();
    city.dispose();
  });

  it('leaves a hidden, overridden or empty skyline alone and stops after an entity failure', () => {
    const a = arrival();
    const city = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_7, 'low', null);
    a.scene.add(city.group);
    a.first.visible = false;
    city.group.visible = false;
    a.check(city);
    city.group.visible = true;
    a.camera.layers.set(1);
    a.check(city);
    a.camera.layers.set(0);
    a.scene.overrideMaterial = a.first.material;
    a.check(city);
    a.scene.overrideMaterial = null;
    expect(a.compile).not.toHaveBeenCalled();
    a.first.visible = true;
    a.screen.getUniforms.mockImplementationOnce(a.fail);
    a.check(city);
    expect(a.compile).toHaveBeenCalledExactlyOnceWith(a.first, a.camera, a.scene);
    for (const mesh of city.drawing.group.children) {
      if (mesh instanceof THREE.Mesh) mesh.geometry.setDrawRange(0, 0);
    }
    expect(city.drawing.arrivalMesh(a.camera)).toBeUndefined();
    city.dispose();
  });

  it('leaves pending links, off-screen passes and uncompiled models to the regular renderer', () => {
    const a = arrival();
    a.target.mockReturnValueOnce(new THREE.WebGLRenderTarget());
    a.check();
    a.screen.isReady.mockReturnValue(false);
    a.check();
    a.held.programs.clear();
    a.check();
    expect(a.compile).toHaveBeenCalledTimes(1);
    expect(a.screen.getUniforms).not.toHaveBeenCalled();
  });

  it('stops checking when the first program fails or the context is lost', () => {
    const a = arrival();
    a.entities.add(a.first.clone());
    a.screen.getUniforms.mockImplementation(a.fail);
    a.check();
    expect(a.compile).toHaveBeenCalledTimes(1);
    const b = arrival();
    const city = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_6, 'low', null);
    b.scene.add(city.group);
    b.entities.add(b.first.clone());
    b.screen.isReady.mockImplementation(() => { b.lose(); return true; });
    b.check(city);
    expect(b.compile).toHaveBeenCalledExactlyOnceWith(b.first, b.camera, b.scene);
    expect(b.screen.getUniforms).not.toHaveBeenCalled();
    city.dispose();
  });

  it('draws the flat sweep and zip marker in one pass only on HYDRA-II stages', () => {
    const batch = new EntityBatchRenderer('packed');
    const { bristleArcMesh, zipReticle } = batch as unknown as {
      bristleArcMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      zipReticle: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    };
    // The Quest table uses the original defaults and never switches to the flat look.
    const materials = [bristleArcMesh.material, zipReticle.material];
    const colors = zipReticle.geometry.getAttribute('color');
    expect(colors.array.every(value => value === 1)).toBe(true);
    for (const material of materials) expect(material.forceSinglePass).toBe(false);
    for (const journey of [false, true, true, false]) {
      const versions = materials.map(m => m.version + Number(m.forceSinglePass !== journey));
      batch.useAppStageLook(journey);
      expect(zipReticle.material.vertexColors).toBe(!journey);
      expect(materials.map(m => m.version)).toEqual(versions);
      for (const material of materials) {
        expect(material.side).toBe(THREE.DoubleSide);
        expect(material.forceSinglePass).toBe(journey);
      }
    }
    batch.dispose();
  });
});
