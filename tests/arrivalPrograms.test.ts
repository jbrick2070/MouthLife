import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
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
  const check = () => checkArrivalPrograms(renderer, scene, camera, entities, () => ready);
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
    b.entities.add(b.first.clone());
    b.screen.isReady.mockImplementation(() => { b.lose(); return true; });
    b.check();
    expect(b.compile).toHaveBeenCalledTimes(1);
    expect(b.screen.getUniforms).not.toHaveBeenCalled();
  });

  it('draws both faces of the flat sweep together only for the extra cities', () => {
    const batch = new EntityBatchRenderer('packed');
    const arc = (batch as unknown as { bristleArcMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }).bristleArcMesh;
    for (const journey of [false, true, true, false]) {
      batch.useAppStageLook(journey);
      expect(arc.material.side).toBe(THREE.DoubleSide);
      expect(arc.material.forceSinglePass).toBe(journey);
    }
    batch.dispose();
  });
});
