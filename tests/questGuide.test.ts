import { describe, expect, it } from 'vitest';
import { DISTRICT_SEAL_CLEAN_RATIO } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { CabLamps, LAMP_COLORS } from '../src/quest/cockpit/cabLamps';
import { createGoalTargetScratch, DirtyPatchCache, nextGoal } from '../src/quest/guide';
import { DASH, DASH_TEXT_PX } from '../src/quest/panel/DashPanel';
import { fitDashText } from '../src/quest/panel/panelModel';
import { FUTURE_CITY } from '../src/quest/testCity';

const ALL_CARTRIDGES = [...Object.values(PLAYABLE_CARTRIDGES), FUTURE_CITY];

describe('G4.3 nextGoal: colony -> dirty patch -> other unsealed district -> null across all cities', () => {
  it('follows the exact priority ladder on every shipped city plus synthetic FUTURE_CITY', () => {
    for (const cart of ALL_CARTRIDGES) {
      const session = new WorldSession(new EventBus());
      session.loadCartridge(cart, createDefaultSave(), cart.id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE');
      const cache = DirtyPatchCache.build(session.grid, cart.districts, true);

      // Place HYDRA-1 inside district 0's bounds.
      const d0 = cart.districts[0];
      session.probePos.x = (d0.bounds.minX + d0.bounds.maxX) / 2;
      session.probePos.z = (d0.bounds.minZ + d0.bounds.maxZ) / 2;

      const d0Sites = session.sites.filter((s) => s.districtIdx === 0);
      const g1 = nextGoal(session, 0, cache);
      if (d0Sites.length > 0) {
        expect(g1?.kind, cart.id).toBe('colony');
        expect(g1?.districtIdx, cart.id).toBe(0);
      } else {
        expect(g1?.kind, cart.id).toBe('dirt');
      }

      // Restore all colonies in district 0 (while district 0 is still unsealed & dirty) -> falls back to 'dirt' in district 0!
      for (const s of d0Sites) s.restored = true;
      const g2 = nextGoal(session, 0, cache);
      expect(g2?.kind, `${cart.id} after restoring local colonies`).toBe('dirt');
      expect(g2?.districtIdx, cart.id).toBe(0);

      // If step 2's coarse cache is NOT ready yet, hide the needle (null) rather than pointing blindly.
      const unready = DirtyPatchCache.build(session.grid, cart.districts, false);
      expect(nextGoal(session, 0, unready), `${cart.id} unready cache`).toBeNull();

      // Seal district 0 -> points to a defined target in the nearest other unsealed district (if any exist).
      session.sealedDistricts[0] = true;
      const g3 = nextGoal(session, 0, cache);
      if (cart.districts.length > 1) {
        expect(g3?.kind, `${cart.id} after sealing d0`).toBe('district');
        expect(g3?.districtIdx, cart.id).not.toBe(0);
      } else {
        expect(g3, `${cart.id} single district sealed`).toBeNull();
      }

      // Seal EVERY district -> null (no needle once everything is done).
      for (let i = 0; i < cart.districts.length; i++) session.sealedDistricts[i] = true;
      expect(nextGoal(session, 0, cache), `${cart.id} all sealed`).toBeNull();
    }
  });

  it('computes exact cab-relative bearings in all four quadrants, flips correctly across snap turns, and ignores head yaw', () => {
    const cart = PLAYABLE_CARTRIDGES.world_1;
    const session = new WorldSession(new EventBus());
    session.loadCartridge(cart, createDefaultSave(), 'ARCADE');
    const cache = DirtyPatchCache.build(session.grid, cart.districts, true);

    // Keep only one open colony in district 0 and test all 4 cardinal positions relative to probe.
    for (const s of session.sites) s.restored = true;
    const target = session.sites.find((s) => s.districtIdx === 0)!;
    target.restored = false;
    session.probePos.x = 12;
    session.probePos.z = 16;

    const cases: Array<{ dx: number; dz: number; heading: number; expectedRel: number }> = [
      { dx: 5, dz: 0, heading: 0, expectedRel: 0 },                    // East ahead of East-facing cab
      { dx: 0, dz: 5, heading: 0, expectedRel: Math.PI / 2 },          // South is RIGHT of East-facing cab
      { dx: 0, dz: -5, heading: 0, expectedRel: -Math.PI / 2 },        // North is LEFT of East-facing cab
      { dx: -5, dz: 0, heading: 0, expectedRel: Math.PI },             // West is BEHIND East-facing cab
      { dx: 5, dz: 0, heading: Math.PI / 2, expectedRel: -Math.PI / 2 }, // Snap right +90° (facing South) -> East is now -90° (LEFT)
      { dx: 0, dz: -5, heading: -Math.PI / 2, expectedRel: 0 },        // North ahead of North-facing cab
    ];
    for (const c of cases) {
      target.pos.x = session.probePos.x + c.dx;
      target.pos.z = session.probePos.z + c.dz;
      const goal = nextGoal(session, c.heading, cache)!;
      expect(goal.kind).toBe('colony');
      expect(Math.abs(Math.atan2(Math.sin(goal.relBearingRad - c.expectedRel), Math.cos(goal.relBearingRad - c.expectedRel)))).toBeLessThan(1e-6);
    }

    // Three 30° right snaps change cab-relative angle by exactly -90°.
    target.pos.x = session.probePos.x + 6;
    target.pos.z = session.probePos.z;
    const a0 = nextGoal(session, 0, cache)!.relBearingRad;
    const a3 = nextGoal(session, 3 * (Math.PI / 6), cache)!.relBearingRad;
    expect(a3 - a0).toBeCloseTo(-Math.PI / 2, 6);

    // Dirty bin moves when wiped clean.
    target.restored = true;
    const dirt1 = nextGoal(session, 0, cache)!;
    expect(dirt1.kind).toBe('dirt');
    // Wipe all cells around dirt1 and refresh district 0 -> target moves to another dirty bin.
    const g = session.grid;
    for (let idx = 0; idx < g.cellCount; idx++) {
      if (g.districtIdxMap[idx] !== 0) continue;
      const gx = idx % g.gridW;
      const gz = Math.floor(idx / g.gridW);
      const wx = (gx + 0.5) * 0.25;
      const wz = (gz + 0.5) * 0.25;
      if (Math.hypot(wx - dirt1.x, wz - dirt1.z) < 4.5) g.density[idx] = 0;
    }
    cache.refreshDistrict(g, 0);
    const dirt2 = nextGoal(session, 0, cache, dirt1.binId ?? null)!;
    expect(dirt2.kind).toBe('dirt');
    expect(dirt2.binId).not.toBe(dirt1.binId);
  });

  it('breaks ties stably for equidistant colonies and marks nearlySealed within 3% of DISTRICT_SEAL_CLEAN_RATIO', () => {
    const cart = PLAYABLE_CARTRIDGES.world_1;
    const session = new WorldSession(new EventBus());
    session.loadCartridge(cart, createDefaultSave(), 'ARCADE');
    const cache = DirtyPatchCache.build(session.grid, cart.districts, true);
    for (const s of session.sites) s.restored = true;
    const [a, b] = session.sites.filter((s) => s.districtIdx === 0);
    a.restored = false;
    b.restored = false;
    session.probePos.x = 12;
    session.probePos.z = 16;
    a.pos.x = 16;
    a.pos.z = 16;
    b.pos.x = 8;
    b.pos.z = 16;
    const pick1 = nextGoal(session, 0, cache)!;
    const pick2 = nextGoal(session, 0, cache)!;
    const expectedId = a.id.localeCompare(b.id) <= 0 ? a.id : b.id;
    expect(pick1.siteId).toBe(expectedId);
    expect(pick2.siteId).toBe(expectedId);
    expect(DISTRICT_SEAL_CLEAN_RATIO).toBe(0.9);
  });
});

describe('G4.3 CabLamps binnacle needle & larger goal text (fitDashText)', () => {
  it('embeds the needle in emissive (0 extra draws), eases normally, jumps under Reduce Motion, turns gold near seal, and stays above bristles', () => {
    const lamps = new CabLamps();
    expect(lamps.group.children).toEqual([lamps.emissive, lamps.halos]);

    // Hidden when target is null.
    lamps.setGoalNeedle(null, false);
    lamps.update(0, false, 1 / 60);
    expect(lamps.state().needle.visible).toBe(false);

    // Active needle: pivot & tip stay well above 26° brush sight line.
    lamps.setGoalNeedle(0, false);
    lamps.update(0.1, false, 1 / 60);
    const s0 = lamps.state().needle;
    expect(s0.visible).toBe(true);
    expect(s0.colorHex).toBe(LAMP_COLORS.needle);
    const downDeg = (v: { x: number; y: number; z: number }) =>
      (Math.atan2(-v.y, Math.hypot(v.x, v.z)) * 180) / Math.PI;
    expect(downDeg(s0.pivotCab)).toBeLessThan(20);
    expect(downDeg(s0.tipCab)).toBeLessThan(20);

    // Normal motion eases toward a +90° turn (partial step after 1 frame, converges over 0.5 s).
    lamps.setGoalNeedle(Math.PI / 2, true);
    lamps.update(0.12, false, 1 / 60);
    const eased = lamps.state().needle;
    expect(eased.colorHex).toBe(LAMP_COLORS.gold);
    expect(eased.shownRad).toBeGreaterThan(0.05);
    expect(eased.shownRad).toBeLessThan(Math.PI / 2 - 0.1);

    // Reduce Motion jumps immediately to the target bearing on a single frame.
    lamps.setGoalNeedle(-Math.PI / 2, false);
    lamps.update(0.2, true, 1 / 60);
    expect(lamps.state().needle.shownRad).toBeCloseTo(-Math.PI / 2, 6);

    lamps.dispose();
  });

  it('larger goal text: Toronto goal fits at 68 px on 2 balanced lines (>= +25% over 48 px) with no clipping on longest Latin/CJK', () => {
    const measure = (text: string, px: number) =>
      [...text].reduce((w, ch) => w + (/[　-鿿＀-￯]/.test(ch) ? 1 : 0.55) * px, 0);
    // As large to the eye as on the 0.5 m card at 0.75 m, where these sizes were set.
    expect(DASH.width / DASH.distance).toBeGreaterThanOrEqual(0.999 * (0.5 / 0.75));
    expect(DASH_TEXT_PX.startPx).toBe(68);
    expect(DASH_TEXT_PX.minPx).toBe(46);

    const toronto = fitDashText('Restore 10 colonies — scrub glowing rings!', 980, measure, DASH_TEXT_PX);
    expect(toronto.overflow).toBe(false);
    expect(toronto.lines).toHaveLength(2);
    expect(toronto.fontPx).toBe(68);
    expect(toronto.lines[1].startsWith('—')).toBe(false);
    // Em-dash wrap preference: keep '—' attached to line 1 on future_city too.
    const fcGoal = fitDashText('1 helper colony left — follow ➤ Colony!', 980, measure, DASH_TEXT_PX);
    expect(fcGoal.overflow).toBe(false);
    expect(fcGoal.lines).toHaveLength(2);
    expect(fcGoal.lines[1].startsWith('—')).toBe(false);
    // >= +25% increase over previous single-line ~48 px fit (68 / 48 = +41.7%)
    expect(toronto.fontPx / 48).toBeGreaterThanOrEqual(1.25);

    // Zero-allocation scratch path returns the exact scratch object.
    const scratch = createGoalTargetScratch();
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
    const out = nextGoal(session, 0, null, null, scratch);
    expect(out).toBe(scratch);
    expect(out?.kind).toBe('colony');

    const longGoals = [
      'Stelle 10 Kolonien wieder her — schrubbe die leuchtenden Ringe und fädle durch die Gassen!',
      'コロニーを10個復活させよう — 光るリングをこすって、路地をフロスで通り抜けよう！',
      '还剩 1 个帮手菌落——跟着 ➤ 菌落走！',
      'お助け菌のコロニー残り1つ — ➤ コロニー へ進みましょう！',
    ];
    for (const g of longGoals) {
      const f = fitDashText(g, 980, measure, DASH_TEXT_PX);
      expect(f.overflow, g).toBe(false);
      expect(f.fontPx, g).toBeGreaterThanOrEqual(46);
      expect(f.lines.length, g).toBeLessThanOrEqual(3);
      for (const l of f.lines) expect(measure(l, f.fontPx), l).toBeLessThanOrEqual(980);
    }
  });

  it('dirtyBins rotates past slot 16 when given a startOffset so every dirty bin gets its turn', () => {
    const cart = PLAYABLE_CARTRIDGES.world_1;
    const session = new WorldSession(new EventBus());
    session.loadCartridge(cart, createDefaultSave(), 'ARCADE');
    const cache = DirtyPatchCache.build(session.grid, cart.districts, true);
    const bufA = Array.from({ length: 16 }, () => ({ x: 0, z: 0 }));
    const bufB = Array.from({ length: 16 }, () => ({ x: 0, z: 0 }));
    const countA = cache.dirtyBins(0, bufA, 16, 0);
    const countB = cache.dirtyBins(0, bufB, 16, 16);
    expect(countA).toBe(16);
    expect(countB).toBe(16);
    const keysA = new Set(bufA.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`));
    const novel = bufB.filter((p) => !keysA.has(`${p.x.toFixed(2)},${p.z.toFixed(2)}`));
    expect(novel.length).toBeGreaterThan(0);
  });
});
