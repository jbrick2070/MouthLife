// Pure tests for Quest VR wall-aware CityWayfinder across all 8 cities + Pulp Rescue.

import { describe, expect, it } from 'vitest';
import { PROBE_RADIUS } from '../src/config/gameConfig';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import {
  CityWayfinder,
  createRouteResultScratch,
  NAV_CELL_SIZE,
  segmentClearOfWalls,
} from '../src/quest/nav/wayfinding';

describe('CityWayfinder: walking areas, gates, stubs, LOS, multi-hop costs, and hysteresis across all 9 worlds', () => {
  it('detects exact walking areas, crossing gates, enclosed cores, and skips walkable-around stubs in every city', () => {
    const expected: Record<string, { regions: number; gateAlleys: number; cores: number }> = {
      world_1: { regions: 2, gateAlleys: 2, cores: 0 }, // skips molar crevice stub
      world_2: { regions: 3, gateAlleys: 2, cores: 0 }, // skips west x~12 stub
      world_3: { regions: 2, gateAlleys: 3, cores: 0 }, // 3 N-S gaps across E-W wall
      world_4: { regions: 3, gateAlleys: 3, cores: 0 }, // shore gaps 1 & 2 + north jetty
      world_5: { regions: 2, gateAlleys: 2, cores: 1 }, // outer ring + enclosed central core
      world_6: { regions: 3, gateAlleys: 4, cores: 0 }, // high and low bypass in both reef walls
      world_8: { regions: 4, gateAlleys: 3, cores: 0 }, // one zip to the next vault chamber
      world_7: { regions: 4, gateAlleys: 4, cores: 0 }, // two locks connecting the terraces
      pulp_rescue: { regions: 1, gateAlleys: 0, cores: 0 }, // open crown with stub
    };

    for (const [id, exp] of Object.entries(expected)) {
      const cart = PLAYABLE_CARTRIDGES[id];
      let t0 = performance.now();
      const wf = new CityWayfinder(cart);
      let buildMs = performance.now() - t0;
      // A build takes a few milliseconds. On a busy computer one can be held up, so a slow one is timed again.
      for (let again = 0; again < 4 && buildMs >= 40; again++) {
        t0 = performance.now();
        new CityWayfinder(cart);
        buildMs = Math.min(buildMs, performance.now() - t0);
      }

      expect(wf.regionCount, `${id} regions`).toBe(exp.regions);
      expect(wf.gateAlleyCount, `${id} gateAlleys`).toBe(exp.gateAlleys);
      expect(wf.regionTouchesBorder.filter((b) => !b).length, `${id} cores`).toBe(exp.cores);
      expect(buildMs, `${id} buildMs`).toBeLessThan(40);

      // Every walking area is reachable from probeSpawn via finite cost, and every gate exit snaps
      // cleanly to its destination walking area within 1.5 u (so landing banners & haptics never miss).
      wf.updateFrom(cart.probeSpawn.x, cart.probeSpawn.z);
      for (const s of cart.commensalSiteSpawns) {
        const c = wf.costTo(s.pos.x, s.pos.z);
        expect(c, `${id} site ${s.id}`).toBeLessThan(500);
      }
      for (const g of wf.gates) {
        expect(wf.regionAt(g.exit.x, g.exit.z, 1.5), `${id} gate ${g.alleyId} exit snap`).toBe(g.toRegion);
      }
    }
  });

  it('routes New Orleans East -> West via Gate 1 (x~42, z~10) first and bends cleanly around the x=32 divider', () => {
    const cart = PLAYABLE_CARTRIDGES.world_2;
    const wf = new CityWayfinder(cart);

    // East room spawn -> west room target: must route to East->Middle gate first.
    wf.updateFrom(cart.probeSpawn.x, cart.probeSpawn.z);
    const rEast = wf.route(8, 16);
    expect(rEast.kind).toBe('gate');
    expect(rEast.gate).not.toBeNull();
    expect(rEast.gate!.entry.x).toBeGreaterThan(40);
    expect(rEast.gate!.entry.z).toBeLessThan(12);

    // Middle room east side (37, 15) -> west side (26, 15) across the x=30.6..33.4 internal divider:
    // straight line hits the divider, so waypoint must detour around the corner with clear LOS!
    wf.clearPreferredGate();
    wf.updateFrom(37, 15);
    expect(segmentClearOfWalls(37, 15, 26, 15, wf.solidWalls, PROBE_RADIUS * 0.96)).toBe(false);
    const rMid = wf.route(26, 15);
    expect(rMid.kind).toBe('detour');
    expect(rMid.gate).toBeNull();
    expect(segmentClearOfWalls(37, 15, rMid.waypointX, rMid.waypointZ, wf.solidWalls, PROBE_RADIUS * 0.96)).toBe(true);
  });

  it('routes Accra by full multi-hop path cost (jetty + Gap 1 vs Gap 2 depending on target X)', () => {
    const cart = PLAYABLE_CARTRIDGES.world_4;
    const wf = new CityWayfinder(cart);

    // From District 1's low-z side (x=28, z=10) to high-z west-middle target (x=25, z=22):
    // Jetty (24,10) + Gap 1 (12,14->18) is shorter (~39 u) than going all the way east to Gap 2 (52,14->18) (~51 u).
    wf.updateFrom(28, 10);
    const toWestSide = wf.route(25, 22);
    expect(toWestSide.kind).toBe('gate');
    expect(toWestSide.gate).not.toBeNull();
    expect(toWestSide.gate!.entry.x).toBeLessThan(30); // uses jetty gate (x~26) first!

    // From District 1's low-z side (x=38, z=10) to high-z east target (x=54, z=22):
    // Gap 2 (52,14->18) is much closer!
    wf.clearPreferredGate();
    wf.updateFrom(38, 10);
    const toEastSide = wf.route(54, 22);
    expect(toEastSide.kind).toBe('gate');
    expect(toEastSide.gate).not.toBeNull();
    expect(toEastSide.gate!.entry.x).toBeGreaterThan(45); // uses Gap 2 (x~52) first!
  });

  it('guarantees clear line-of-sight from probe to waypoint across 500 sampled positions per city', () => {
    const scratch = createRouteResultScratch();
    for (const [id, cart] of Object.entries(PLAYABLE_CARTRIDGES)) {
      const wf = new CityWayfinder(cart);
      // Collect walkable cells.
      const cells: number[] = [];
      for (let c = 0; c < wf.cellCount; c++) {
        const wx = ((c % wf.cols) + 0.5) * NAV_CELL_SIZE;
        const wz = (Math.floor(c / wf.cols) + 0.5) * NAV_CELL_SIZE;
        if (wf.regionAt(wx, wz, 0) >= 0) cells.push(c);
      }
      expect(cells.length).toBeGreaterThan(50);

      let seed = 1337;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 0x100000000;
      };

      const targets = cart.commensalSiteSpawns.map((s) => s.pos);
      let checked = 0;
      for (let k = 0; k < 500; k++) {
        const cell = cells[Math.floor(rand() * cells.length)];
        const px = ((cell % wf.cols) + 0.5) * NAV_CELL_SIZE;
        const pz = (Math.floor(cell / wf.cols) + 0.5) * NAV_CELL_SIZE;
        // Skip probes whose own center is within PROBE_RADIUS of a wall (cell grid uses 0.63 < 0.65).
        if (!segmentClearOfWalls(px, pz, px, pz, wf.solidWalls, PROBE_RADIUS * 0.96)) continue;

        const target = targets[k % targets.length];
        wf.updateFrom(px, pz);
        const r = wf.route(target.x, target.z, scratch);
        expect(r).toBe(scratch);
        expect(
          segmentClearOfWalls(px, pz, r.waypointX, r.waypointZ, wf.solidWalls, PROBE_RADIUS * 0.96),
          `${id} sample ${k} (${px},${pz}) -> (${r.waypointX},${r.waypointZ})`,
        ).toBe(true);
        checked++;
      }
      expect(checked).toBeGreaterThan(300);
    }
  });

  it('wobbling across the point where the best gap changes keeps the gap already chosen', () => {
    const gateAt = (wf: CityWayfinder, z: number) => {
      wf.updateFrom(26, z);
      return wf.route(48, 16).gate?.alleyIndex ?? -1;
    };
    const fresh = (z: number) => gateAt(new CityWayfinder(PLAYABLE_CARTRIDGES.world_1), z);
    // Where a driver who has chosen nothing yet would be sent elsewhere.
    let at = -1;
    for (let z = 8; z < 24 && at < 0; z += 0.25) if (fresh(z) !== fresh(z + 0.25)) at = z + 0.125;
    expect(at).toBeGreaterThan(8);
    const held = new CityWayfinder(PLAYABLE_CARTRIDGES.world_1);
    const first = gateAt(held, at - 0.3);
    for (let i = 0; i < 12; i++) expect(gateAt(held, at + (i % 2 ? -0.3 : 0.3))).toBe(first);
    // Well past it, the nearer gap is taken.
    expect(gateAt(held, at + 4)).not.toBe(first);
  });

  it('hysteresis prevents gate flip-flopping when sweeping across Toronto and Aurora switch midpoints', () => {
    // Toronto: sweep probe from z=8 to z=24 at x=26 aiming at east-side target (48, 16).
    const toronto = new CityWayfinder(PLAYABLE_CARTRIDGES.world_1);
    let flips = 0;
    let prevAlley = -1;
    for (let z = 8; z <= 24; z += 0.5) {
      toronto.updateFrom(26, z);
      const r = toronto.route(48, 16);
      const cur = r.gate?.alleyIndex ?? -1;
      if (prevAlley !== -1 && cur !== prevAlley) flips++;
      prevAlley = cur;
    }
    expect(flips).toBeLessThanOrEqual(1);

    // Station Aurora: sweep probe inside core from z=13 to z=19 at x=32 aiming outside at (56, 16).
    const aurora = new CityWayfinder(PLAYABLE_CARTRIDGES.world_5);
    let auroraFlips = 0;
    let prevA = -1;
    for (let z = 13; z <= 19; z += 0.25) {
      aurora.updateFrom(32, z);
      const r = aurora.route(56, 16);
      const cur = r.gate?.alleyIndex ?? -1;
      if (prevA !== -1 && cur !== prevA) auroraFlips++;
      prevA = cur;
    }
    expect(auroraFlips).toBeLessThanOrEqual(1);
  });
});
