import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

type Batches = Record<string, THREE.InstancedMesh> & { probeGroup: THREE.Group; zipReticle: THREE.Mesh; flossMesh: THREE.Mesh };

describe('the flat game’s sparks', () => {
  it('are switched on by the flat scene only, in the same batch, and cover the page behind the canvas as they cover the stage', () => {
    const fx = new EntityBatchRenderer();
    const batch = (fx as unknown as Batches).particleInst;
    const lumps = batch.geometry;
    const colours = batch.instanceColor;
    const slots = batch.instanceMatrix.count;
    // As built, for the VR edition's table: opaque lumps.
    expect((batch.material as THREE.Material).transparent).toBe(false);

    fx.useSoftSparks();
    expect((fx as unknown as Batches).particleInst).toBe(batch);
    expect(batch.instanceMatrix.count).toBe(slots);
    expect(batch.instanceColor).toBe(colours);
    expect(batch.geometry).not.toBe(lumps);
    const m = batch.material as THREE.ShaderMaterial;
    expect([m.blending, m.blendSrcAlpha, m.blendDstAlpha, m.depthWrite]).toEqual([
      THREE.CustomBlending, m.blendSrc, m.blendDst, false,
    ]);
  });
});

describe('the stage behind the score screen', () => {
  it('keeps HYDRA-1 and the restored colonies, and nothing else', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(Object.values(PLAYABLE_CARTRIDGES)[0], createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    session.mutans = [{ id: 1, pos: { x: 12, z: 14 }, vel: { x: 0, z: 0 }, stunRemaining: 0, hopPhase: 0 }] as unknown as WorldSession['mutans'];
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    const inner = fx as unknown as Batches;
    const frame = (mode: 'ARCADE' | 'REPORT') =>
      fx.update({ dt: 1 / 60, nowSec: 1, mode, session, scrubbingActive: false, companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    session.sites.forEach((s, i) => (s.restored = i < 2));
    frame('ARCADE');
    expect(inner.siteInst.count).toBe(session.sites.length);
    expect(inner.mutansInst.count).toBe(1);

    frame('REPORT');
    expect(inner.siteInst.count).toBe(2);
    expect(inner.siteHaloInst.count).toBe(2);
    expect(inner.probeGroup.visible).toBe(true);
    for (const gone of ['mutansInst', 'mutansAuraInst', 'sucroseInst', 'bridgeInst', 'springInst', 'springLightInst', 'beaconInst', 'acidPoolInst', 'siteRingInst']) {
      expect(inner[gone].count, gone).toBe(0);
    }
    expect([inner.zipReticle.visible, inner.flossMesh.visible, inner.wakeRingInst.visible]).toEqual([false, false, false]);
    // The ship and the two colonies cast the only shadows.
    expect(fx.contactShadowCount).toBe(3);

    // Playing again brings the rest back.
    frame('ARCADE');
    expect(inner.siteInst.count).toBe(session.sites.length);
    expect(inner.mutansInst.count).toBe(1);
  });
});
