import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  blinkingId,
  ENTITY_MODEL_PROGRAM_KEY,
  GERM_NEAR_CAP,
  HELPER_WAKE_SEC,
  helperWakeScale,
  loadVrEntityModels,
  QuestEntityModels,
  resetVrEntityModelsForTest,
  selectNearGerms,
  stepGermMotion,
  vrEntityModelsNow,
  vrEntityModelsSettled,
  type GermMotionOut,
  type GermTrack,
  type VrEntityModelSet,
} from '../src/quest/stage/germLook';
import type { PropMesh } from '../src/quest/stage/propAssets';
import { TUNING } from '../src/quest/tuning';

function stubPropMesh(): PropMesh {
  return {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    colors: new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    mask: null,
    indices: new Uint16Array([0, 1, 2]),
    vertexCount: 3,
    indexCount: 3,
    min: [0, 0, 0],
    max: [1, 1, 0],
    materialCount: 1,
  };
}

function stubModelSet(): VrEntityModelSet {
  const m = stubPropMesh();
  const dummyTex = () => new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  return {
    germNear: { mesh: m, color: dummyTex(), normal: dummyTex() },
    germLight: { mesh: m, color: dummyTex(), normal: dummyTex() },
    sugarLight: { mesh: m, color: dummyTex(), normal: dummyTex() },
    colonyLight: { mesh: m, color: dummyTex(), normal: dummyTex() },
  };
}

describe('G4: germLook pure math & single-program entity models', () => {
  it('blinks one germ at a time and holds still under Reduce Motion', () => {
    expect(blinkingId(0.05, 4, 3.2, 0.14, false)).toBe(0);
    expect(blinkingId(0.5, 4, 3.2, 0.14, false)).toBe(-1);
    expect(blinkingId(3.25, 4, 3.2, 0.14, false)).toBe(1);
    expect(blinkingId(0.05, 4, 3.2, 0.14, true)).toBe(-1);
  });

  it('selects at most 2 nearest germs with 5 m / 6 m hysteresis', () => {
    const out = new Uint8Array(4);
    const prev = new Uint8Array([1, 0, 0, 0]);
    // germ 0 is at 5.5 m (stays near because prev=1 and <= 6 m), germ 1 at 4.0 m enters, germ 2 at 4.5 m bumped by cap 2
    const n = selectNearGerms([5.5, 4.0, 4.5, 8.0], prev, 4, 5.0, 6.0, GERM_NEAR_CAP, out);
    expect(n).toBe(2);
    expect(Array.from(out)).toEqual([0, 1, 1, 0]);

    // When germ 0 is inside 6 m and only 1 other germ is within 5 m, germ 0 keeps full detail!
    const n2 = selectNearGerms([5.5, 4.0, 7.0, 8.0], prev, 4, 5.0, 6.0, GERM_NEAR_CAP, out);
    expect(n2).toBe(2);
    expect(Array.from(out)).toEqual([1, 1, 0, 0]);
  });

  it('caps wheel spin, holds still under Reduce Motion, and applies stunned squash/lean/icy tint', () => {
    const track: GermTrack = { x: 0, z: 0, yawRad: 0, rollRad: 0, initialized: false };
    const out: GermMotionOut = { yawRad: 0, rollRad: 0, leanRad: 0, squashY: 1, stunMix: 0 };

    stepGermMotion(10, 10, 2, 0, 0, track, 1 / 60, 10, 15, false, out);
    expect(out.squashY).toBe(1);
    expect(out.stunMix).toBe(0);

    // Huge teleport-free frame step capped by germMaxSpinRps * 2pi * dt.
    const roll0 = out.rollRad;
    stepGermMotion(11.5, 10, 2, 0, 0, track, 0.1, 10, 15, false, out);
    expect(Math.abs(out.rollRad - roll0)).toBeLessThanOrEqual(TUNING.germMaxSpinRps.value * Math.PI * 2 * 0.1 + 1e-6);

    // Reduce motion freezes spin.
    const roll1 = out.rollRad;
    stepGermMotion(12.0, 10, 2, 0, 0, track, 0.1, 10, 15, true, out);
    expect(out.rollRad).toBe(roll1);

    // Stunned: squashed, leaning, icy, no spin.
    stepGermMotion(12.2, 10, 2, 0, 1.5, track, 0.1, 10, 15, false, out);
    expect(out.rollRad).toBe(roll1);
    expect(out.squashY).toBeCloseTo(TUNING.germStunSquash.value, 6);
    expect(Math.abs(out.leanRad)).toBeGreaterThan(0);
    expect(out.stunMix).toBe(1);
  });

  it('stretches freshly restored helpers over 0.9 s and stays flat under Reduce Motion', () => {
    expect(helperWakeScale(0, false)).toBe(1);
    expect(helperWakeScale(0.3, false)).toBeGreaterThan(1.1);
    expect(helperWakeScale(HELPER_WAKE_SEC, false)).toBe(1);
    expect(helperWakeScale(0.3, true)).toBe(1);
  });

  it('shares one WebGL program key across all 4 meshes, keeps "germ" in germ names, and swaps visibility cleanly', () => {
    const set = stubModelSet();
    const em = new QuestEntityModels(set, 0xffd2a0, 0xd8b4fe);
    const meshes = [em.germNearMesh, em.germLightMesh, em.sugarMesh, em.colonyMesh];

    expect(em.germNearMesh.name).toContain('germ');
    expect(em.germLightMesh.name).toContain('germ');

    const firstMat = meshes[0].material as THREE.ShaderMaterial;
    for (const m of meshes) {
      const mat = m.material as THREE.ShaderMaterial;
      expect(mat.customProgramCacheKey()).toBe(ENTITY_MODEL_PROGRAM_KEY);
      expect(mat.vertexShader).toBe(firstMat.vertexShader);
      expect(mat.fragmentShader).toBe(firstMat.fragmentShader);
      expect(mat.transparent).toBe(false);
      expect(m.instanceColor).not.toBeNull();
      expect(m.geometry.getAttribute('aExtra')).toBeDefined();
    }

    const fakeFx = {
      mutansInst: { visible: true },
      mutansAuraInst: { visible: true },
      sucroseInst: { visible: true },
      siteInst: { visible: true },
      spawnBurst: vi.fn(),
    };
    const fakeSession = {
      mutans: [{ id: 'g1', pos: { x: 10, z: 10 }, vel: { x: 1, z: 0 }, stunRemaining: 0 }],
      sucroseCrystals: [{ id: 's1', pos: { x: 12, z: 10 }, intact: true }],
      sites: [{ id: 'c1', pos: { x: 14, z: 10 }, restored: true }],
    };

    em.update({
      session: fakeSession as never,
      eye: { x: 10, z: 13 },
      metresPerUnit: 1,
      nowSec: 1.0,
      dt: 1 / 60,
      inCab: true,
      reducedMotion: false,
      terrainY: () => 0,
      entities: fakeFx as never,
    });
    expect(em.isActive).toBe(true);
    expect(em.germNearMesh.count).toBe(1);
    expect(em.germLightMesh.count).toBe(0);
    expect(em.sugarMesh.count).toBe(1);
    expect(em.colonyMesh.count).toBe(1);
    expect(fakeFx.mutansInst.visible).toBe(false);
    expect(fakeFx.sucroseInst.visible).toBe(false);
    expect(fakeFx.siteInst.visible).toBe(false);

    // Trigger helper wake bubble ring + stretch.
    em.onSiteRestored(0, 14, 0, 10, 1.0, fakeFx as never, false);
    expect(fakeFx.spawnBurst).toHaveBeenCalledTimes(1);

    // Leaving cab restores EntityBatchRenderer fallback visibility.
    em.update({
      session: fakeSession as never,
      eye: { x: 10, z: 13 },
      metresPerUnit: 1,
      nowSec: 1.1,
      dt: 1 / 60,
      inCab: false,
      reducedMotion: false,
      terrainY: () => 0,
      entities: fakeFx as never,
    });
    expect(em.isActive).toBe(false);
    expect(fakeFx.mutansInst.visible).toBe(true);
    expect(fakeFx.sucroseInst.visible).toBe(true);
    expect(fakeFx.siteInst.visible).toBe(true);

    em.dispose();
  });

  it('uploads instance buffers only while there is something to draw (E4)', () => {
    const em = new QuestEntityModels(stubModelSet(), 0xffd2a0, 0xd8b4fe);
    const meshes = [em.germNearMesh, em.germLightMesh, em.sugarMesh, em.colonyMesh];
    const versions = () => meshes.flatMap((m) => [m.instanceMatrix.version, m.instanceColor!.version, (m.geometry.getAttribute('aExtra') as THREE.InstancedBufferAttribute).version]);
    const fx = { mutansInst: { visible: true }, mutansAuraInst: { visible: true }, sucroseInst: { visible: true }, siteInst: { visible: true }, spawnBurst: vi.fn() };
    const step = (session: unknown) =>
      em.update({ session: session as never, eye: { x: 10, z: 13 }, metresPerUnit: 1, nowSec: 1, dt: 1 / 60, inCab: true, reducedMotion: false, terrainY: () => 0, entities: fx as never });
    const empty = versions();
    step({ mutans: [], sucroseCrystals: [], sites: [] });
    expect(versions()).toEqual(empty);
    step({ mutans: [], sucroseCrystals: [{ id: 's1', pos: { x: 12, z: 10 }, intact: true }], sites: [] });
    const withSugar = versions();
    // Only the sugar's three buffers moved.
    expect(withSugar.map((v, i) => v > empty[i])).toEqual([0, 1, 2, 3].flatMap((m) => [m === 2, m === 2, m === 2]));
    step({ mutans: [], sucroseCrystals: [], sites: [] });
    expect(versions()).toEqual(withSugar);
    expect(em.sugarMesh.count).toBe(0);
    em.dispose();
  });

  it('snaps yaw immediately on teleport (>= 2.0 units)', () => {
    const track: GermTrack = { x: 0, z: 0, yawRad: 0, rollRad: 0, initialized: false };
    const out: GermMotionOut = { yawRad: 0, rollRad: 0, leanRad: 0, squashY: 1, stunMix: 0 };
    // First placement straight ahead (+Z from germ at (0, 0) to eye at (0, 5)) -> yaw 0.
    stepGermMotion(0, 0, 0, 0, 0, track, 1 / 60, 0, 5, false, out);
    expect(out.yawRad).toBeCloseTo(0, 5);
    // Teleport 10 units to the right: yaw to eye (0, 5) must snap cleanly, not inch by maxTurnStep.
    stepGermMotion(10, 5, 0, 0, 0, track, 1 / 60, 0, 5, false, out);
    expect(out.yawRad).toBeCloseTo(-Math.PI * 0.5, 5);
  });

  it('falls back cleanly without throwing when asset loading fails', async () => {
    resetVrEntityModelsForTest();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    try {
      const res = await loadVrEntityModels(1);
      expect(res).toBeNull();
      expect(vrEntityModelsSettled()).toBe(true);
      expect(vrEntityModelsNow()).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
      vi.unstubAllGlobals();
      resetVrEntityModelsForTest();
    }
  });
});
