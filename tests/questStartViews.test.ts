import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../src/quest/rig';
import { LANDMARKS } from '../src/quest/stage/propPlacement';
import { routeFor } from '../src/quest/stage/propRoutes';
import { START_HEADINGS, startHeadingFor } from '../src/quest/stage/startViews';
import { FUTURE_CITY } from '../src/quest/testCity';
import { BONUS_WORLD_IDS, PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const CITY_IDS = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue'] as const;
const MAX_BEARING_RAD = Math.PI / 3; // 60 degrees
const MAX_CAPTURE_BYTES = 400 * 1024;
const CAPTURES_DIR = path.resolve(__dirname, '../docs/vr-captures');

describe('G6: VR first-view start headings and city captures', () => {
  for (const id of [...CITY_IDS, ...BONUS_WORLD_IDS]) {
    it(`${id}: places both the landmark and the first route leg within 60° of startHeadingFor`, () => {
      const cart = PLAYABLE_CARTRIDGES[id];
      expect(START_HEADINGS[id]).toBeDefined();
      const heading = startHeadingFor(cart);
      const start = cart.probeSpawn;
      const route = routeFor(cart);
      expect(route.points.length).toBeGreaterThanOrEqual(2);
      expect(route.points[0]).toEqual(start);
      const p1 = route.points[1];
      const legBearing = Math.atan2(p1.z - start.z, p1.x - start.x);
      const legDelta = Math.abs(wrapAngle(legBearing - heading));
      expect(legDelta, `${id} first leg delta ${(legDelta * 180) / Math.PI}°`).toBeLessThanOrEqual(MAX_BEARING_RAD);

      const lm = LANDMARKS[id];
      expect(lm, `${id} landmark`).toBeDefined();
      const lmBearing = Math.atan2(lm.z - start.z, lm.x - start.x);
      const lmDelta = Math.abs(wrapAngle(lmBearing - heading));
      expect(lmDelta, `${id} landmark delta ${(lmDelta * 180) / Math.PI}°`).toBeLessThanOrEqual(MAX_BEARING_RAD);
    });
  }

  it('falls back to probeSpawnFacingRad (or 0) for cartridges without an authored VR start heading', () => {
    expect(startHeadingFor(FUTURE_CITY)).toBe(FUTURE_CITY.probeSpawnFacingRad ?? 0);
    expect(startHeadingFor({ id: 'unknown_city', probeSpawnFacingRad: 1.23 })).toBe(1.23);
    expect(startHeadingFor({ id: 'unknown_city', probeSpawnFacingRad: undefined })).toBe(0);
  });

  it('keeps one capture per city in docs/vr-captures/, each <= 400 KB', () => {
    expect(fs.existsSync(CAPTURES_DIR), 'docs/vr-captures missing').toBe(true);
    const files = fs.readdirSync(CAPTURES_DIR);
    for (const id of CITY_IDS) {
      const match = files.find((f) => f.startsWith(`${id}.`) && /\.(jpe?g|png|webp)$/i.test(f));
      expect(match, `capture missing for ${id}`).toBeDefined();
      const size = fs.statSync(path.join(CAPTURES_DIR, match!)).size;
      expect(size, `${match} empty`).toBeGreaterThan(0);
      expect(size, `${match} exceeds 400 KB (${size} B)`).toBeLessThanOrEqual(MAX_CAPTURE_BYTES);
    }
  });
});
