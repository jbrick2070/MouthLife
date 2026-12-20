// I2: Acid Rush — an opt-in harder visit to a finished campaign city.
// Produces a changed descriptor-preserving copy of the VR cartridge (same pattern as F6 vrCartridge),
// keeps personal bests under its own Quest subkey, and never touches the shared cartridge or normal save.

import type { StorageLike } from '../../engine/persistence/SaveSystem';
import type { WorldCartridge } from '../../engine/types';
import { vrT } from '../i18n/vrText';
import { QUEST_CAMPAIGN_WORLD_IDS } from '../run';
import { prefixedStorage } from '../save';
import { TUNING } from '../tuning';

/** Subkey under Quest storage cleared by `eraseQuestSave` (never write full storage prefix here). */
export const ACID_RUSH_SUBKEY = 'acid_rush_v1';

export interface ExtraSugarSpot {
  readonly x: number;
  readonly z: number;
  readonly districtIdx: number;
}

/** Two extra sugar crystals per campaign city (plan §12 I2 start values, verified reachable by cityBot). */
export const ACID_RUSH_EXTRA_SUGARS: Readonly<Record<string, readonly ExtraSugarSpot[]>> = {
  world_1: [
    { x: 14, z: 22, districtIdx: 0 },
    { x: 47, z: 9, districtIdx: 2 },
  ],
  world_2: [
    { x: 9, z: 12, districtIdx: 0 },
    { x: 52, z: 22, districtIdx: 2 },
  ],
  world_3: [
    { x: 11, z: 22, districtIdx: 0 },
    { x: 50, z: 8, districtIdx: 2 },
  ],
  world_4: [
    { x: 35, z: 23, districtIdx: 1 },
    { x: 8, z: 9, districtIdx: 0 },
  ],
  world_5: [
    { x: 10, z: 8, districtIdx: 0 },
    { x: 52, z: 10, districtIdx: 2 },
  ],
};

export interface RushBestEntry {
  bestTimeSec: number;
  bestScore: number;
}

export type RushBestsMap = Record<string, RushBestEntry>;

/**
 * Returns a new descriptor-preserving copy of a VR cartridge configured for Acid Rush:
 * faster Stephan acid sip clock, extra sugar crystals from `ACID_RUSH_EXTRA_SUGARS`, and scaled par time.
 * Never mutates `vr`.
 */
export function acidRushCartridge(vr: WorldCartridge): WorldCartridge {
  const copy = Object.defineProperties({}, Object.getOwnPropertyDescriptors(vr)) as WorldCartridge;

  const sipSec = vr.id === 'world_3' ? TUNING.acidRushTokyoSipSec.value : TUNING.acidRushSipSec.value;
  Object.defineProperty(copy, 'stephanSipIntervalSec', {
    value: sipSec,
    enumerable: true,
    writable: true,
    configurable: true,
  });

  const parDesc = Object.getOwnPropertyDescriptor(vr, 'parTimeSec');
  if (parDesc && 'value' in parDesc && typeof parDesc.value === 'number') {
    Object.defineProperty(copy, 'parTimeSec', {
      value: Math.round(parDesc.value * TUNING.acidRushParScale.value * 100) / 100,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  const extraCount = Math.max(0, Math.round(TUNING.acidRushExtraSugars.value));
  const spots = (ACID_RUSH_EXTRA_SUGARS[vr.id] ?? []).slice(0, extraCount);
  const existing = Array.isArray(vr.sucroseSpawns) ? vr.sucroseSpawns : [];
  const nextSpawns = [
    ...existing,
    ...spots.map((s, idx) => ({
      id: `rush_sugar_${vr.id}_${idx + 1}`,
      pos: { x: s.x, z: s.z },
      districtIdx: s.districtIdx,
    })),
  ];
  Object.defineProperty(copy, 'sucroseSpawns', {
    value: nextSpawns,
    enumerable: true,
    writable: true,
    configurable: true,
  });

  return copy;
}

/** True when `worldId` is a campaign city that has already been completed in `worlds`. */
export function canPlayAcidRush(worldId: string, worlds: Readonly<Record<string, { completed?: boolean } | undefined>>): boolean {
  return QUEST_CAMPAIGN_WORLD_IDS.includes(worldId) && Boolean(worlds[worldId]?.completed);
}

/** Reads Acid Rush personal bests cleanly; returns `{}` on missing or corrupt data. */
export function loadRushBests(storage?: StorageLike | null): RushBestsMap {
  if (!storage) return {};
  try {
    const raw = prefixedStorage(storage).getItem(ACID_RUSH_SUBKEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: RushBestsMap = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const t = (entry as { bestTimeSec?: unknown }).bestTimeSec;
      const s = (entry as { bestScore?: unknown }).bestScore;
      if (typeof t === 'number' && Number.isFinite(t) && t >= 0 && typeof s === 'number' && Number.isFinite(s) && s >= 0) {
        out[id] = { bestTimeSec: t, bestScore: s };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Records a completed Acid Rush run (keeps fastest valid time and highest score separately). */
export function recordRushBest(
  storage: StorageLike | null | undefined,
  worldId: string,
  elapsedSec: number,
  score: number,
): { best: RushBestEntry; improvedTime: boolean; improvedScore: boolean; stored: boolean } {
  const safeTime = Number.isFinite(elapsedSec) && elapsedSec >= 0 ? elapsedSec : 0;
  const safeScore = Number.isFinite(score) && score >= 0 ? Math.round(score) : 0;
  const map = loadRushBests(storage);
  const prev = map[worldId];
  const improvedTime = !prev || safeTime < prev.bestTimeSec;
  const improvedScore = !prev || safeScore > prev.bestScore;
  const best: RushBestEntry = {
    bestTimeSec: prev ? Math.min(prev.bestTimeSec, safeTime) : safeTime,
    bestScore: prev ? Math.max(prev.bestScore, safeScore) : safeScore,
  };
  map[worldId] = best;
  let stored = false;
  if (storage) {
    try {
      const store = prefixedStorage(storage);
      const encoded = JSON.stringify(map);
      store.setItem(ACID_RUSH_SUBKEY, encoded);
      stored = store.getItem(ACID_RUSH_SUBKEY) === encoded;
    } catch {
      // Storage failure must never block finishing a run.
      stored = false;
    }
  }
  return { best, improvedTime, improvedScore, stored };
}

/** Three short rules lines shown on the Acid Rush card before starting. */
export function acidRushRules(): readonly [string, string, string] {
  return [
    vrT('Acid sweeps hit faster.'),
    vrT('Two extra sugar crystals.'),
    vrT('No supply beacons. Best time only.'),
  ];
}
