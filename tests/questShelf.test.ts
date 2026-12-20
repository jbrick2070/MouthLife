import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import {
  SHELF_SUBKEY,
  ShelfStarGrab,
  buildShelf,
  createShelfStars,
  loadShelfTimes,
  recordShelfTime,
} from '../src/quest/places/shelf';
import { QUEST_KEY_PREFIX, memoryStorage } from '../src/quest/save';

describe('I1: Home trophy shelf times, entries, stars, and grab helper', () => {
  it('handles empty, partly full, full, old saves without times, and corrupt storage', () => {
    const store = memoryStorage();
    expect(loadShelfTimes(store)).toEqual({});

    const emptySave = createDefaultSave(1_700_000_000_000);
    const emptyShelf = buildShelf(emptySave, loadShelfTimes(store));
    expect(emptyShelf).toHaveLength(5);
    expect(emptyShelf.every((e) => e.state === 'empty' && e.timeText === '–' && e.stars === 0)).toBe(true);

    // Corrupt JSON reads cleanly as empty.
    store.setItem(QUEST_KEY_PREFIX + SHELF_SUBKEY, '{bad-json');
    expect(loadShelfTimes(store)).toEqual({});

    // Record best times keeping the lower time under Quest-prefixed key.
    expect(recordShelfTime(store, 'world_1', 125)).toBe(true);
    expect(recordShelfTime(store, 'world_1', 140)).toBe(false);
    expect(recordShelfTime(store, 'world_1', 98)).toBe(true);
    expect(recordShelfTime(store, 'world_2', 110)).toBe(true);
    expect(loadShelfTimes(store)).toEqual({ world_1: 98, world_2: 110 });

    const partial = createDefaultSave(1_700_000_000_000);
    partial.worlds.world_1 = { ...partial.worlds.world_1, completed: true, bestGrade: 'FLUORAPATITE_GOLD', bestScore: 1500 };
    partial.worlds.world_3 = { ...partial.worlds.world_3, completed: true, bestGrade: 'A', bestScore: 1100 }; // old save: no time
    const pShelf = buildShelf(partial, loadShelfTimes(store));
    expect(pShelf[0]).toMatchObject({ worldId: 'world_1', state: 'completed', timeText: '1:38', stars: 5, score: 1500 });
    expect(pShelf[2]).toMatchObject({ worldId: 'world_3', state: 'completed', timeText: '–', stars: 4, score: 1100 });

    const stars = createShelfStars(pShelf);
    expect(stars.count).toBe(5);
    stars.geometry.dispose();
    (stars.material as { dispose: () => void }).dispose();
  });

  it('picks up only earned stars within 12 cm and returns on release', () => {
    const grab = new ShelfStarGrab();
    grab.reset();
    const pts = [
      { x: 0, y: 0, z: 0 },
      { x: 0.2, y: 0, z: 0 },
    ];
    const earned = [true, false];
    // Held on reset does not pick up.
    expect(grab.step({ pos: pts[0], held: true }, pts, earned, 0.12)).toBeNull();
    // Release then squeeze on unearned star -> null.
    expect(grab.step({ pos: pts[1], held: false }, pts, earned, 0.12)).toBeNull();
    expect(grab.step({ pos: pts[1], held: true }, pts, earned, 0.12)).toBeNull();
    // Release then squeeze within 12 cm of earned star -> index 0.
    expect(grab.step({ pos: pts[0], held: false }, pts, earned, 0.12)).toBeNull();
    expect(grab.step({ pos: { x: 0.08, y: 0, z: 0 }, held: true }, pts, earned, 0.12)).toBe(0);
    expect(grab.step({ pos: { x: 0.5, y: 0, z: 0 }, held: true }, pts, earned, 0.12)).toBe(0);
    // Releasing returns star.
    expect(grab.step({ pos: { x: 0.5, y: 0, z: 0 }, held: false }, pts, earned, 0.12)).toBeNull();
  });
});
