// The gum between two districts in Quest: a low fold where HYDRA-1 drives over it, the full ridge under the teeth.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { buildCartridgeStageGroup } from '../src/engine/render/CartridgeMeshBuilder';
import { drawnStreet } from '../src/quest/stage/brushPose';
import { districtSeams, GUM_FOLD, seamOpen } from '../src/quest/stage/gumRidge';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const cities = Object.values(PLAYABLE_CARTRIDGES).filter((c) => districtSeams(c.playableMaskBoxes).length > 0);

describe('the gum between two districts', () => {
  it('lies low where the seam is open, with no hole in the street, and HYDRA-1 no longer goes through a wall of it', () => {
    expect(cities.length).toBe(5);
    let before = 0;
    let after = 0;
    for (const c of cities) {
      const stage = new QuestStage();
      const street = stage.mount(c, createDefaultSave()).drawnGround;
      const enamel = new THREE.ShaderMaterial();
      const shared = buildCartridgeStageGroup(c, enamel);
      const old = drawnStreet(shared.group)!;
      let openAt = 0;
      for (const seam of districtSeams(c.playableMaskBoxes)) {
        for (let z = seam.z0; z <= seam.z1; z += 0.25) {
          if (seamOpen(seam, c.wallBoxes, z) < 1) continue;
          openAt++;
          for (let d = -2; d <= 2; d += 0.1) {
            const rise = street(seam.x + d, z) - sampleTerrainHeight(c, seam.x + d, z);
            after = Math.max(after, rise);
            before = Math.max(before, old(seam.x + d, z) - sampleTerrainHeight(c, seam.x + d, z));
            expect(rise, `${c.id} x ${(seam.x + d).toFixed(1)} z ${z}`).toBeGreaterThan(-0.42);
          }
        }
      }
      expect(openAt, c.id).toBeGreaterThan(8);
      shared.dispose();
      enamel.dispose();
      stage.dispose();
    }
    expect(before).toBeGreaterThan(0.8);
    expect(after).toBeLessThan(0.26);
  });

  it('keeps its full ridge under the rows of teeth and at the gum round the board, and never steps', () => {
    for (const c of cities) {
      const stage = new QuestStage();
      const street = stage.mount(c, createDefaultSave()).drawnGround;
      const enamel = new THREE.ShaderMaterial();
      const shared = buildCartridgeStageGroup(c, enamel);
      const old = drawnStreet(shared.group)!;
      for (const seam of districtSeams(c.playableMaskBoxes)) {
        for (const w of c.wallBoxes) {
          if (w.maxX < seam.x - 0.5 || w.minX > seam.x + 0.5 || w.maxZ - w.minZ < 3) continue;
          for (let z = Math.max(w.minZ, seam.z0) + 1; z <= Math.min(w.maxZ, seam.z1) - 1; z += 0.5) expect(street(seam.x, z), `${c.id} z ${z}`).toBeCloseTo(old(seam.x, z), 1);
        }
        for (const z of [seam.z0 - 1, seam.z0, seam.z1, seam.z1 + 1]) expect(street(seam.x, z)).toBeCloseTo(old(seam.x, z), 1);
        for (let z = seam.z0; z < seam.z1; z += 0.1) expect(Math.abs(street(seam.x, z + 0.1) - street(seam.x, z)), `${c.id} z ${z}`).toBeLessThan(0.2);
      }
      shared.dispose();
      enamel.dispose();
      stage.dispose();
    }
  });

  it('is open where nothing stands on it, and closed by teeth and by the board’s edge', () => {
    const seam = { x: 20, z0: 0, z1: 20 };
    const teeth = [{ minX: 18, maxX: 22, minZ: 8, maxZ: 12 }, { minX: 30, maxX: 32, minZ: 0, maxZ: 20 }];
    expect(seamOpen(seam, teeth, 10)).toBe(0);
    expect(seamOpen(seam, teeth, 0)).toBe(0);
    expect(seamOpen(seam, teeth, 20)).toBe(0);
    expect(seamOpen(seam, teeth, 5)).toBe(1);
    expect(seamOpen(seam, teeth, 8 - 1)).toBeGreaterThan(0.3);
    expect(seamOpen(seam, teeth, 8 - 1)).toBeLessThan(0.7);
    expect(GUM_FOLD.height).toBeLessThan(0.2);
  });
});
