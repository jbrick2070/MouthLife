import { describe, expect, it, vi } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// G2 fix (should-fix 3): the gum walls patch goes on the board's one gingiva material. A board that
// came with a second one would draw far gum the patch never reached, so the stage refuses to build it.
// The shared builder is wrapped here (and only here) to hand back a second gingiva material.

vi.mock('../src/engine/render/CartridgeMeshBuilder', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/engine/render/CartridgeMeshBuilder')>();
  return {
    ...real,
    buildCartridgeStageGroup: (...args: Parameters<typeof real.buildCartridgeStageGroup>) => {
      const built = real.buildCartridgeStageGroup(...args);
      return { ...built, gingivaMaterials: [...built.gingivaMaterials, built.gingivaMaterials[0].clone()] };
    },
  };
});

describe('the gum walls patch and the gingiva materials', () => {
  it('will not build a board with a second gingiva material, and keeps the last city', () => {
    const stage = new QuestStage();
    expect(() => stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave())).toThrow('expects one gingiva material, the board has 2');
    expect(stage.city).toBeNull();
    stage.dispose();
  });
});
