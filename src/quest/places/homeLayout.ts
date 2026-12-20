// H2: Pure layout, pin picking, Starlight Sparkle cusp states, and Reach distance maths for Home in orbit.
// Zero three.js / DOM / OrbitalEarthBackdrop imports so `dist-quest` stays lean.

import { CAMPAIGN_PIECES, MOLAR_FINISH_COLORS, type MolarFinish } from '../../config/cityFinale';
import { HOST_CITIES } from '../../config/hostsAndHistory';
import { PLAYABLE_CARTRIDGES } from '../../worlds/worldRegistry';
import type { ReachPref } from '../comfortPrefs';
import { QUEST_CAMPAIGN_WORLD_IDS } from '../run';
import { TUNING } from '../tuning';

export interface Vec3Plain {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type HomePinKind = 'earth' | 'station' | 'rescue';

export interface HomePin {
  readonly worldId: string;
  readonly hostId: string;
  readonly title: string;
  readonly cityName: string;
  readonly kind: HomePinKind;
  readonly accentHex: string;
  readonly latDeg: number;
  readonly lonDeg: number;
  /** Local position relative to Home root (same space as globe centre). */
  readonly pos: Vec3Plain;
}

/**
 * Exact replica of `latLonToUnitVec3` in `src/engine/render/OrbitalEarthBackdrop.ts`
 * so Home never pulls `OrbitalEarthBackdrop` (or `CartridgeMeshBuilder`) into the VR bundle.
 */
export function latLonToUnitVec3Plain(latDeg: number, lonDeg: number): Vec3Plain {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  return {
    x: -Math.sin(phi) * Math.cos(theta),
    y: Math.cos(phi),
    z: Math.sin(phi) * Math.sin(theta),
  };
}

/** Distance from the viewer for cards, globe, and crystal under Normal vs Near reach comfort. */
export function reachDistanceM(reach: ReachPref, normalM: number): number {
  return reach === 'near' ? Math.min(normalM, TUNING.reachNearM.value) : normalM;
}

/**
 * Minimum Euclidean separation (metres) required between any two selectable pins/markers on Home.
 * §16.5 H2: New Orleans and Houston were 2.6 cm apart on a 0.32 m globe, so every target is >= 7 cm apart.
 */
export const HOME_MIN_PIN_SPACING_M = 0.07;

/**
 * Rotates Earth so Toronto, New Orleans, Accra, and Tokyo all sit clearly visible on the front
 * (player-facing, +Z) hemisphere of the globe with >= 7 cm between every target.
 * - `world_1`..`world_4`: pins on the globe surface (`radius + 0.015`).
 * - `world_5` (Station Aurora): orbital station hovering above the globe.
 * - `pulp_rescue` (Houston): rescue marker floating beside the globe.
 */
export function pinPositions(
  globeRadiusM: number = TUNING.homeGlobeRadiusM.value,
  globeCenter: Vec3Plain = { x: 0, y: 0, z: 0 },
): HomePin[] {
  const r = globeRadiusM + 0.015;
  const earthSpecs: ReadonlyArray<{ worldId: string; hostId: string; latDeg: number; lonDeg: number }> = [
    { worldId: 'world_1', hostId: 'toronto', latDeg: 43.65, lonDeg: -79.38 },
    { worldId: 'world_2', hostId: 'new_orleans', latDeg: 29.95, lonDeg: -90.07 },
    { worldId: 'world_3', hostId: 'tokyo', latDeg: 35.66, lonDeg: 139.7 },
    { worldId: 'world_4', hostId: 'accra', latDeg: 5.6, lonDeg: -0.19 },
  ];

  // Spread the 4 Earth cities evenly across the player-facing hemisphere so no city hides on the back
  // side of the table globe and every pair sits well beyond 7 cm (keeping real latitude ordering).
  const frontPlacements: ReadonlyArray<{ latDeg: number; lonDeg: number }> = [
    { latDeg: 38, lonDeg: -115 }, // Toronto (upper-left)
    { latDeg: 12, lonDeg: -96 },  // New Orleans (lower-left-centre)
    { latDeg: 26, lonDeg: -52 },  // Tokyo (upper-right)
    { latDeg: -8, lonDeg: -72 },  // Accra (lower-right-centre)
  ];

  const pins: HomePin[] = [];
  for (let i = 0; i < earthSpecs.length; i++) {
    const spec = earthSpecs[i];
    const host = HOST_CITIES.find((h) => h.id === spec.hostId);
    const cart = PLAYABLE_CARTRIDGES[spec.worldId];
    const fp = frontPlacements[i];
    const u = latLonToUnitVec3Plain(fp.latDeg, fp.lonDeg);
    pins.push({
      worldId: spec.worldId,
      hostId: spec.hostId,
      title: cart?.title ?? host?.city ?? spec.worldId,
      cityName: (host?.city ?? cart?.title ?? spec.worldId).replace(/\s*\(.*\)$/, ''),
      kind: 'earth',
      accentHex: host?.hostAccentHex ?? '#38bdf8',
      latDeg: spec.latDeg,
      lonDeg: spec.lonDeg,
      pos: {
        x: globeCenter.x + u.x * r,
        y: globeCenter.y + u.y * r,
        z: globeCenter.z + u.z * r,
      },
    });
  }

  // Station Aurora (world_5) hovers in orbit above the globe.
  const auroraHost = HOST_CITIES.find((h) => h.id === 'orbit_aurora');
  const auroraCart = PLAYABLE_CARTRIDGES.world_5;
  pins.push({
    worldId: 'world_5',
    hostId: 'orbit_aurora',
    title: auroraCart?.title ?? auroraHost?.city ?? 'Station Aurora',
    cityName: (auroraHost?.city ?? auroraCart?.title ?? 'Station Aurora').replace(/\s*\(.*\)$/, ''),
    kind: 'station',
    accentHex: auroraHost?.hostAccentHex ?? '#38bdf8',
    latDeg: 51.6,
    lonDeg: 0,
    pos: {
      x: globeCenter.x,
      y: globeCenter.y + globeRadiusM + 0.11,
      z: globeCenter.z + 0.04,
    },
  });

  // Pulp Rescue (Houston) sits as a dedicated rescue marker beside the globe, never overlapping New Orleans.
  const houstonHost = HOST_CITIES.find((h) => h.id === 'houston' || h.worldId === 'pulp_rescue');
  const rescueCart = PLAYABLE_CARTRIDGES.pulp_rescue;
  pins.push({
    worldId: 'pulp_rescue',
    hostId: houstonHost?.id ?? 'houston',
    title: rescueCart?.title ?? 'Pulp Rescue',
    cityName: 'Pulp Rescue',
    kind: 'rescue',
    accentHex: '#fb7185',
    latDeg: 29.55,
    lonDeg: -95.09,
    pos: {
      x: globeCenter.x + globeRadiusM + 0.14,
      y: globeCenter.y - 0.02,
      z: globeCenter.z + 0.06,
    },
  });

  return pins;
}

/** Smallest pairwise distance in metres across a list of pins. */
export function minPinDistanceM(pins: readonly HomePin[]): number {
  let best = Infinity;
  for (let i = 0; i < pins.length; i++) {
    for (let j = i + 1; j < pins.length; j++) {
      const a = pins[i].pos;
      const b = pins[j].pos;
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (d < best) best = d;
    }
  }
  return best;
}

/** Picks the nearest pin intersected by a world-space ray within `hitRadiusM`, or null. */
export function pickPin(
  rayOrigin: Vec3Plain,
  rayDir: Vec3Plain,
  pins: readonly HomePin[],
  hitRadiusM: number = TUNING.homePinHitRadiusM.value,
): HomePin | null {
  const len = Math.hypot(rayDir.x, rayDir.y, rayDir.z);
  if (len < 1e-6) return null;
  const dx = rayDir.x / len;
  const dy = rayDir.y / len;
  const dz = rayDir.z / len;

  let best: HomePin | null = null;
  let bestDist = Infinity;
  const r2 = hitRadiusM * hitRadiusM;
  for (let i = 0; i < pins.length; i++) {
    const p = pins[i].pos;
    const vx = p.x - rayOrigin.x;
    const vy = p.y - rayOrigin.y;
    const vz = p.z - rayOrigin.z;
    const t = vx * dx + vy * dy + vz * dz;
    if (t < 0) continue;
    const cx = rayOrigin.x + dx * t - p.x;
    const cy = rayOrigin.y + dy * t - p.y;
    const cz = rayOrigin.z + dz * t - p.z;
    const d2 = cx * cx + cy * cy + cz * cz;
    if (d2 <= r2 && t < bestDist) {
      bestDist = t;
      best = pins[i];
    }
  }
  return best;
}

/** Picks the nearest pin within direct fingertip reach `touchRadiusM`, or null. */
export function touchPin(
  tipPos: Vec3Plain,
  pins: readonly HomePin[],
  touchRadiusM: number = TUNING.homePinHitRadiusM.value * 1.15,
): HomePin | null {
  let best: HomePin | null = null;
  let bestD = touchRadiusM;
  for (let i = 0; i < pins.length; i++) {
    const p = pins[i].pos;
    const d = Math.hypot(p.x - tipPos.x, p.y - tipPos.y, p.z - tipPos.z);
    if (d <= bestD) {
      bestD = d;
      best = pins[i];
    }
  }
  return best;
}

export interface SparkleCuspState {
  readonly worldId: string;
  readonly finish: MolarFinish;
  readonly lit: boolean;
  readonly colorHex: number;
}

/** Maps the 5 campaign `MolarFinish` states to the Starlight Sparkle cusp lamps above the globe. */
export function sparkleLit(finishes: readonly MolarFinish[]): SparkleCuspState[] {
  const out: SparkleCuspState[] = [];
  for (let i = 0; i < CAMPAIGN_PIECES; i++) {
    const f: MolarFinish = finishes[i] ?? 'empty';
    const lit = f !== 'empty';
    const colorHex = lit ? MOLAR_FINISH_COLORS[f][0] : 0x334155;
    out.push({
      worldId: QUEST_CAMPAIGN_WORLD_IDS[i] ?? `world_${i + 1}`,
      finish: f,
      lit,
      colorHex,
    });
  }
  return out;
}
