// Persisted Quest VR stage look preference (`classic` vs `museum` proof of concept on world_1).
// Stored under Quest's prefixed storage (never touching web keys). Pure module (no DOM/three/WebXR).

import type { StorageLike } from '../engine/persistence/SaveSystem';
import { memoryStorage, pageStorage, prefixedStorage } from './save';

export type StageLook = 'classic' | 'museum';

/** Subkey passed through `prefixedStorage` (stored under the Quest storage prefix). */
export const STAGE_LOOK_SUBKEY = 'stage_look_v1';

/** Default stage look stays Classic so existing smoke tests and visual feel are unchanged. */
export const DEFAULT_STAGE_LOOK: StageLook = 'classic';

export function sanitizeStageLook(raw: unknown): StageLook {
  return raw === 'museum' ? 'museum' : 'classic';
}

export function parseStageLookQuery(search: string): StageLook | null {
  if (!search) return null;
  const qs = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(qs);
  const raw = params.get('look');
  if (raw === 'museum' || raw === 'classic') return raw;
  return null;
}

export function loadStageLook(base: StorageLike | null = pageStorage()): StageLook {
  const store = prefixedStorage(base ?? memoryStorage());
  try {
    return sanitizeStageLook(store.getItem(STAGE_LOOK_SUBKEY));
  } catch {
    return DEFAULT_STAGE_LOOK;
  }
}

export function saveStageLook(look: StageLook, base: StorageLike | null = pageStorage()): void {
  const store = prefixedStorage(base ?? memoryStorage());
  try {
    store.setItem(STAGE_LOOK_SUBKEY, sanitizeStageLook(look));
  } catch {
    /* storage unavailable or full */
  }
}

/** Resolves initial look: explicit `?look=museum|classic` query overrides saved preference. */
export function resolveStageLook(
  search = typeof window !== 'undefined' ? window.location.search : '',
  base: StorageLike | null = pageStorage(),
): StageLook {
  return parseStageLookQuery(search) ?? loadStageLook(base);
}

export function toggleStageLook(look: StageLook): StageLook {
  return look === 'museum' ? 'classic' : 'museum';
}

export function stageLookLabel(look: StageLook): string {
  return look === 'museum' ? 'Museum Arch' : 'Classic';
}
