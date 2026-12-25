import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { EventBus } from '../src/engine/EventBus';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { NO_SUN_SHADOW } from '../src/engine/render/SunShadowPass';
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
