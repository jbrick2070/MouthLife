import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { EventBus } from '../src/engine/EventBus';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { NO_SUN_SHADOW } from '../src/engine/render/SunShadowPass';
import { acidPuddleMaterial } from '../src/engine/render/models/acidPuddle';
import { buildCutDiamondGeometry } from '../src/engine/render/models/cutDiamond';
import type { SpriteModels } from '../src/engine/render/models/spriteModels';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { WorldSession } from '../src/engine/sim/WorldSession';

const batch = (): THREE.InstancedMesh => new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 64);
const models = (): SpriteModels =>
  ({
    group: new THREE.Group(),
    ship: new THREE.Mesh(),
    core: new THREE.Mesh(),
    germs: batch(),
    sugars: batch(),
    sugarRings: batch(),
    colonies: batch(),
    setStage: () => undefined,
  }) as unknown as SpriteModels;

describe("the flat stage's gems", () => {
  it('are greys no brighter than white, so their instance colour is the only colour', () => {
    const color = buildCutDiamondGeometry(1, true).getAttribute('color');
    const tones = new Set<number>();
    for (let i = 0; i < color.count; i++) {
      expect(color.getX(i)).toBe(color.getY(i));
      expect(color.getX(i)).toBe(color.getZ(i));
      expect(color.getX(i)).toBeLessThanOrEqual(1);
      tones.add(Math.round(color.getX(i) * 20));
    }
    expect(tones.size).toBeGreaterThanOrEqual(3);
  });

  it('leave no gem over a helper that is back, and take no shadow from its flower', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(Object.values(PLAYABLE_CARTRIDGES)[0], createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    session.sites.forEach((s, i) => (s.restored = i < 2));
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    const sprites = models();
    fx.setSpriteModels(sprites);
    fx.setQualityTier('ultra');
    fx.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false, companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    const inner = fx as unknown as { siteInst: THREE.InstancedMesh };
    expect(inner.siteInst.count).toBe(session.sites.length - 2);
    expect(sprites.colonies.count).toBe(2);
    expect(sprites.colonies.userData[NO_SUN_SHADOW]).toBe(true);
    // Every shape that material can draw carries the colours it reads.
    expect(inner.siteInst.geometry.getAttribute('color')).toBeTruthy();
    fx.setQualityTier('low');
    fx.update({ dt: 1 / 60, nowSec: 2, mode: 'ARCADE', session, scrubbingActive: false, companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    expect(inner.siteInst.geometry.getAttribute('color')).toBeTruthy();
    expect(inner.siteInst.count).toBe(session.sites.length);
  });
});

describe("the flat stage's acid puddle", () => {
  it('is round, keeps its size and tint, and stands still under Reduce Motion', async () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(Object.values(PLAYABLE_CARTRIDGES)[0], createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    session.acidPools.length = 0;
    session.acidPools.push({ id: 0, pos: { x: 20, z: 20 }, radius: 1.25, remainingSec: 999 });
    const fx = new EntityBatchRenderer();
    await fx.warmFineLook(async () => true);
    fx.useAppStageLook();
    const pool = (fx as unknown as { acidPoolInst: THREE.InstancedMesh }).acidPoolInst;
    const material = pool.material as THREE.ShaderMaterial;
    const draw = (nowSec: number, reducedMotion: boolean) => {
      fx.update({ dt: 1 / 60, nowSec, mode: 'ARCADE', session, scrubbingActive: false, companionSmoothness: 0, reducedMotion, companionVisible: false });
      const m = new THREE.Matrix4();
      pool.getMatrixAt(0, m);
      return { clock: material.uniforms.uTime.value as number, matrix: m.elements.slice() };
    };
    // The rim is finely divided, so no straight edge shows.
    const at = pool.geometry.getAttribute('position');
    let rim = 0;
    for (let i = 0; i < at.count; i++) if (Math.hypot(at.getX(i), at.getZ(i)) > 0.999) rim++;
    expect(rim).toBeGreaterThanOrEqual(48);
    const still = draw(3, true);
    expect(draw(7.7, true)).toEqual(still);
    expect(still.clock).toBe(0);
    expect(still.matrix[0]).toBeCloseTo(1.25);
    expect(draw(7.7, false).clock).toBeCloseTo(7.7);
    expect(pool.count).toBe(1);
    expect(material.blending).toBe(THREE.NormalBlending);
  });

  it('hashes one seed over the whole puddle, never one rounded anew in every pixel', () => {
    const { vertexShader, fragmentShader } = acidPuddleMaterial();
    for (const shader of [vertexShader, fragmentShader]) expect(shader.match(/^.*varying float vSeed;/m)?.[0].trim()).toBe('flat varying float vSeed;');
  });

  it('and the water lens wait until their shaders are known to run, each by itself, in either order', async () => {
    for (const lateLook of [true, false]) {
      for (const refused of ['none', 'lens', 'puddle']) {
        const fx = new EntityBatchRenderer();
        const inner = fx as unknown as { acidPoolInst: THREE.InstancedMesh; springLightInst: THREE.InstancedMesh };
        const plain = (inst: THREE.InstancedMesh) => inst.material instanceof THREE.MeshBasicMaterial;
        if (!lateLook) {
          fx.useAppStageLook();
          // What the scene draws before the check is plain, so nothing here can end the 3D.
          expect([plain(inner.springLightInst), plain(inner.acidPoolInst)]).toEqual([true, true]);
        }
        const asked: THREE.InstancedMesh[] = [];
        await fx.warmFineLook(async (object) => {
          const stand = object as THREE.InstancedMesh;
          asked.push(stand);
          const puddle = 'uHills' in (stand.material as THREE.ShaderMaterial).uniforms;
          return refused !== (puddle ? 'puddle' : 'lens');
        });
        // Checked as they are drawn: instanced, with a colour each.
        expect(asked.map((a) => a.isInstancedMesh && !!a.instanceColor)).toEqual([true, true]);
        if (lateLook) fx.useAppStageLook();
        expect([plain(inner.springLightInst), plain(inner.acidPoolInst)], refused).toEqual([refused === 'lens', refused === 'puddle']);
      }
    }
  });
});
