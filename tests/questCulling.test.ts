import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3b: frustum culling is on for the city's static meshes in the cab and off at the table,
// switched with the view both ways; the moving entity batches stay unculled; the batches that keep
// their own bounds (mounds, colony rings, dome shells) may always be culled.

function culledStates(stage: QuestStage) {
  const city = stage.city!;
  const world: boolean[] = [];
  city.group.traverse((o) => world.push(o.frustumCulled));
  const own = new Set<THREE.Object3D>([stage.mounds.mesh, ...stage.closeUp.meshes]);
  const entities: boolean[] = [];
  for (const g of [stage.entities.arcadeEntitiesGroup, stage.entities.sharedFxGroup]) {
    g.traverse((o) => {
      if (!own.has(o)) entities.push(o.frustumCulled);
    });
  }
  return { world, entities, own: [...own].map((o) => o.frustumCulled) };
}

describe('culling on the view switch', () => {
  it('is off at the table, on in the cab, and off and on again: cab, table, cab', () => {
    const stage = new QuestStage();
    stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    // A start at the table (Reduce Motion, or passthrough): nothing culled.
    stage.setCabView(false);
    let s = culledStates(stage);
    expect(stage.culling).toBe(false);
    expect(s.world.every((c) => c === false)).toBe(true);
    for (const [cab, want] of [
      [true, true],
      [false, false],
      [true, true],
    ] as const) {
      stage.setCabView(cab);
      s = culledStates(stage);
      expect(stage.culling).toBe(want);
      expect(s.world.length).toBeGreaterThan(10);
      expect(s.world.every((c) => c === want)).toBe(true);
      expect(s.entities.every((c) => c === false)).toBe(true);
      expect(s.own.every((c) => c === true)).toBe(true);
    }
    stage.dispose();
  });

  it('keeps culling off in the cab when asked (a cab scale three.js cannot cull for), and through a city change', () => {
    const stage = new QuestStage();
    stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    stage.setCabView(true, false);
    expect(stage.culling).toBe(false);
    expect(culledStates(stage).world.every((c) => c === false)).toBe(true);
    stage.setCabView(true);
    stage.mount(PLAYABLE_CARTRIDGES.world_3, createDefaultSave());
    expect(stage.culling).toBe(true);
    expect(culledStates(stage).world.every((c) => c === true)).toBe(true);
    stage.dispose();
  });
});
