// I1: Results worth keeping — personal best completion times stored under Quest's own `shelf_v1` key,
// shelf display entries derived from the existing save + times, merged star geometry, and grab helper.

import * as THREE from 'three';
import { MOLAR_FINISH_COLORS, type MolarFinish } from '../../config/cityFinale';
import { fivePointStarShape } from '../cockpit/fivePointStar';
import type { StorageLike } from '../../engine/persistence/SaveSystem';
import type { MouthLifeSaveV2 } from '../../engine/types';
import { formatRunTime, gradeDisplay } from '../panel/victoryModel';
import { QUEST_CAMPAIGN_WORLD_IDS, questMolarFinishes } from '../run';
import { prefixedStorage } from '../save';
import { TUNING } from '../tuning';

export const SHELF_SUBKEY = 'shelf_v1';

export type ShelfTimesMap = Partial<Record<string, number>>;

const CITY_LABELS: Readonly<Record<string, string>> = {
  world_1: 'Toronto',
  world_2: 'New Orleans',
  world_3: 'Tokyo',
  world_4: 'Accra',
  world_5: 'Station Aurora',
};

export interface ShelfEntry {
  readonly worldId: string;
  readonly label: string;
  readonly state: 'empty' | 'completed';
  readonly gradeLabel: string;
  readonly score: number;
  readonly timeText: string;
  readonly stars: number;
  readonly finish: MolarFinish;
}

/** Loads best times from the Quest-prefixed `shelf_v1` subkey. Corrupt or unreadable data reads as empty `{}`. */
export function loadShelfTimes(base?: StorageLike | null): ShelfTimesMap {
  if (!base) return {};
  try {
    const raw = prefixedStorage(base).getItem(SHELF_SUBKEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: ShelfTimesMap = {};
    for (const id of QUEST_CAMPAIGN_WORLD_IDS) {
      const v = (parsed as Record<string, unknown>)[id];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 86_400) {
        out[id] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Records a completion time if it beats the stored best for `worldId`. Safe against write failures. */
export function recordShelfTime(base: StorageLike | null | undefined, worldId: string, elapsedSec: number): boolean {
  if (!base || !QUEST_CAMPAIGN_WORLD_IDS.includes(worldId)) return false;
  if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) return false;
  const current = loadShelfTimes(base);
  const prev = current[worldId];
  if (typeof prev === 'number' && prev <= elapsedSec) return false;
  current[worldId] = elapsedSec;
  try {
    prefixedStorage(base).setItem(SHELF_SUBKEY, JSON.stringify(current));
    return true;
  } catch {
    return false;
  }
}

/** Builds the 5 campaign trophy shelf entries from the save and optional personal best times map. */
export function buildShelf(save: MouthLifeSaveV2, times: ShelfTimesMap = {}): ShelfEntry[] {
  const finishes = questMolarFinishes(save);
  const out: ShelfEntry[] = [];
  for (let i = 0; i < QUEST_CAMPAIGN_WORLD_IDS.length; i++) {
    const worldId = QUEST_CAMPAIGN_WORLD_IDS[i];
    const rec = save.worlds[worldId];
    const finish: MolarFinish = finishes[i] ?? 'empty';
    const done = Boolean(rec?.completed);
    const bestTime = times[worldId];
    out.push({
      worldId,
      label: CITY_LABELS[worldId] ?? worldId,
      state: done ? 'completed' : 'empty',
      gradeLabel: done ? gradeDisplay(rec!.bestGrade, true, 'ARCADE').label : '—',
      score: done ? Math.max(0, Math.round(rec!.bestScore || 0)) : 0,
      timeText: done && typeof bestTime === 'number' && Number.isFinite(bestTime) && bestTime > 0 ? formatRunTime(bestTime) : '–',
      stars: done ? gradeDisplay(rec!.bestGrade, true, 'ARCADE').stars : 0,
      finish,
    });
  }
  return out;
}

/** Builds one InstancedMesh for the 5 campaign shelf stars (default fog:true matches prewarm basic instanced program). */
export function createShelfStars(entries: readonly ShelfEntry[], spacingM = 0.16): THREE.InstancedMesh {
  const outer = 0.026;
  const geo = new THREE.ExtrudeGeometry(fivePointStarShape(outer, 0.012), {
    depth: 0.006,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -0.003);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, entries.length));
  mesh.name = 'quest-home-shelf-stars';
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const u = entries.length > 1 ? i / (entries.length - 1) - 0.5 : 0;
    // An unearned star is a dark one, large enough to read as a place to fill. Each stands on its two lower points.
    const size = e.state === 'completed' ? 0.9 + Math.min(5, e.stars) * 0.09 : 0.7;
    pos.set(u * spacingM * Math.max(1, entries.length - 1), outer * Math.sin(Math.PI * 0.3) * size, 0);
    scale.setScalar(size);
    m.compose(pos, quat, scale);
    mesh.setMatrixAt(i, m);
    color.setHex(e.state === 'completed' ? (e.finish === 'pristine' ? 0xfacc15 : MOLAR_FINISH_COLORS[e.finish][0]) : 0x334155);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

export interface StarGrabHand {
  readonly pos: { readonly x: number; readonly y: number; readonly z: number };
  readonly held: boolean;
}

/** Pure helper: grip/pinch within `TUNING.shelfGrabCm` (12 cm) picks up an earned shelf star; releasing returns it. */
export class ShelfStarGrab {
  heldIndex: number | null = null;
  private prevHeld = false;

  reset(): void {
    this.heldIndex = null;
    this.prevHeld = true;
  }

  step(
    hand: StarGrabHand | null,
    starPositions: ReadonlyArray<{ readonly x: number; readonly y: number; readonly z: number }>,
    earnedFlags: readonly boolean[],
    grabRadiusM: number = TUNING.shelfGrabCm.value / 100,
  ): number | null {
    const down = Boolean(hand?.held);
    const rising = down && !this.prevHeld;
    this.prevHeld = down;

    if (!down) {
      this.heldIndex = null;
      return null;
    }
    if (this.heldIndex !== null) return this.heldIndex;
    if (!rising || !hand) return null;

    let bestIdx: number | null = null;
    let bestD = grabRadiusM;
    for (let i = 0; i < starPositions.length; i++) {
      if (!earnedFlags[i]) continue;
      const p = starPositions[i];
      const d = Math.hypot(p.x - hand.pos.x, p.y - hand.pos.y, p.z - hand.pos.z);
      if (d <= bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    this.heldIndex = bestIdx;
    return bestIdx;
  }
}
