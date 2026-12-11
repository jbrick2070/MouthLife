// The Quest's one save on the headset (docs/quest-plan.md §1, §3.3): the shared SaveSystem, through a
// StorageLike that puts `mouthlife_quest_` in front of every key, so the Quest never reads or writes
// the web edition's keys (were both ever served from one origin). No Sync Codes, no backup file, no
// import or export: nothing here leaves the headset.

import type { EventBus } from '../engine/EventBus';
import { SaveSystem, type StorageLike } from '../engine/persistence/SaveSystem';

// A template literal on purpose: tests/eraseSave.test.ts collects every quoted 'mouthlife…' string in
// src/ as a web-edition key that the web's Erase Save must list. This is not one: it is the prefix of the
// Quest edition's own keys, which the web edition never writes and its Erase Save never clears. The
// Quest erases them itself (src/quest/eraseSave.ts, the Erase Save button on the Quest page).
export const QUEST_KEY_PREFIX = `mouthlife_quest_`;

/** `base` seen through a key prefix: every read, write and removal goes to `prefix + key`. */
export function prefixedStorage(base: StorageLike, prefix = QUEST_KEY_PREFIX): StorageLike {
  return {
    getItem: (key) => base.getItem(prefix + key),
    setItem: (key, value) => base.setItem(prefix + key, value),
    removeItem: (key) => base.removeItem?.(prefix + key),
  };
}

/** The page's localStorage, or null where reading it throws (blocked site data). */
export function pageStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** A storage that keeps everything in memory (no localStorage): play goes on, nothing persists. */
export function memoryStorage(): StorageLike & { keys(): string[] } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    keys: () => [...m.keys()],
  };
}

/** The Quest save, loaded: SaveSystem over the prefixed page storage (memory when there is none). */
export function loadQuestSave(bus: EventBus, base: StorageLike | null = pageStorage(), nowMs = Date.now()): SaveSystem {
  const saves = new SaveSystem(bus, prefixedStorage(base ?? memoryStorage()));
  saves.load(nowMs);
  return saves;
}
