import { describe, expect, it } from 'vitest';
import {
  PROBE_SWEEP_SPEED_THRESHOLD,
  PULP_RESCUE_DURATION_SEC,
} from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { type WorldCartridge } from '../src/engine/types';
import { TightSpaceDetector } from '../src/quest/cockpit/tightSpace';
import { type SpeedTier } from '../src/quest/input/mapping';
import { QuestInput, XR_BUTTON } from '../src/quest/input/QuestInput';
import { QUEST_FIXED_DT } from '../src/quest/loop';
import { modeFor } from '../src/quest/stage/QuestStage';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { botPad as pad, CabPilot, driveCityToWin, placeProbe, roomsForCity } from './support/cityBot';

// Quest slice Q3c.4 (docs/quest-cockpit.md §2, "Per-city check"):
// Enumerates every shipped cartridge in PLAYABLE_CARTRIDGES plus FUTURE_CITY through the production
// mode selector (`modeFor`) and drives deterministic routes through real QuestInput, real tight-space
// capping, and real fixed-step WorldSession.step() at Gentle, Cruise, and Full:
// 1. Acid-pool sweep & wall-sliding sweep stay >= PROBE_SWEEP_SPEED_THRESHOLD (1.5 u/s) everywhere.
// 2. Tokyo's acid clock: witnesses a real `stephan:sip` and player-caused `stephan:buffered` + crystal cutoff.
// 3. Pulp Rescue: achieves `mission:complete.won === true` within 90 sim seconds at Gentle, Cruise, and Full.
// 4. Gentle can finish every city (`mission:complete.won === true`) via real Quest cab controls.

const ALL_CITIES: readonly [string, WorldCartridge][] = [
  ...(Object.entries(PLAYABLE_CARTRIDGES) as [string, WorldCartridge][]),
  [FUTURE_CITY.id, FUTURE_CITY],
];
const TIERS: readonly SpeedTier[] = ['gentle', 'cruise', 'full'];

interface WallSlideSpec {
  segment: string;
  start: { x: number; z: number };
  heading: number;
  wallKind: 'interior' | 'gum';
  /** Which world axis is normal to the wall face (blocked motion), so tests prove real wall contact. */
  normalAxis: 'x' | 'z';
}

/** Deterministic open-acid & wall-sliding segment per city (every wall is a real collision wall in that cartridge). */
const CITY_SEGMENTS: Record<string, { openStart: { x: number; z: number }; slide: WallSlideSpec }> = {
  world_1: {
    openStart: { x: 10, z: 16 },
    slide: { segment: 'central divider west face (x=30.59)', start: { x: 29.85, z: 19.2 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'x' },
  },
  world_2: {
    openStart: { x: 54, z: 16 },
    slide: { segment: 'east divider east face (x=43.41)', start: { x: 44.15, z: 22.0 }, heading: (-3 * Math.PI) / 4, wallKind: 'interior', normalAxis: 'x' },
  },
  world_3: {
    openStart: { x: 26, z: 21 },
    slide: { segment: 'crossing wall south face (z=15.66)', start: { x: 20.0, z: 16.4 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'z' },
  },
  world_4: {
    openStart: { x: 12, z: 22 },
    slide: { segment: 'shore wall south face (z=17.91)', start: { x: 22.0, z: 18.65 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'z' },
  },
  world_5: {
    openStart: { x: 52, z: 10 },
    slide: { segment: 'core east wall east face (x=43.0)', start: { x: 43.75, z: 18.0 }, heading: (-3 * Math.PI) / 4, wallKind: 'interior', normalAxis: 'x' },
  },
  world_6: {
    openStart: { x: 28, z: 22 },
    slide: { segment: 'reef tip south face', start: { x: 28.7, z: 18.16 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'z' },
  },
  world_7: {
    openStart: { x: 15, z: 16 },
    slide: { segment: 'west lock south face', start: { x: 16, z: 14.16 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'z' },
  },
  world_8: {
    openStart: { x: 9, z: 16 },
    slide: { segment: 'upper vault south face', start: { x: 23, z: 18.16 }, heading: -Math.PI / 4, wallKind: 'interior', normalAxis: 'z' },
  },
  pulp_rescue: {
    openStart: { x: 10, z: 16 },
    slide: { segment: 'north gum boundary (z=4.0)', start: { x: 10.0, z: 4.75 }, heading: -Math.PI / 4, wallKind: 'gum', normalAxis: 'z' },
  },
  future_city: {
    openStart: { x: 12, z: 20 },
    slide: { segment: 'north gum boundary (z=5.0)', start: { x: 12.0, z: 5.75 }, heading: -Math.PI / 4, wallKind: 'gum', normalAxis: 'z' },
  },
};

describe('Q3c.4 per-city timed mechanics and Gentle completion check', () => {
  it('enumerates all shipped cartridges plus FUTURE_CITY through production modeFor() and maintains >= 1.5 u/s sweep in acid and along walls across Gentle, Cruise, and Full', () => {
    expect(ALL_CITIES.map(([id]) => id)).toEqual([
      'world_1',
      'world_2',
      'world_3',
      'world_4',
      'world_5',
      'pulp_rescue',
      'world_6',
      'world_8',
      'world_7',
      'future_city',
    ]);
    const ledger: string[] = [];

    for (const [id, cartridge] of ALL_CITIES) {
      const mode = modeFor(cartridge);
      const spec = CITY_SEGMENTS[id];
      expect(spec, `missing segment spec for ${id}`).toBeDefined();

      for (const tier of TIERS) {
        let acidSpeed = 0;
        // A) Sideways sweep in a real acid pool with real QuestInput + TightSpaceDetector.
        {
          const session = new WorldSession(new EventBus());
          session.loadCartridge(cartridge, createDefaultSave(), mode);
          session.mutans = [];
          placeProbe(session, spec.openStart.x, spec.openStart.z);
          const pool = { id: 9001, pos: { ...spec.openStart }, radius: 12, remainingSec: 60 };
          session.acidPools.push(pool);
          const input = new QuestInput();
          input.drive.base = tier === 'gentle' ? 'gentle' : 'cruise';
          input.setView('cab');
          const tight = TightSpaceDetector.forCartridge(cartridge);
          input.resetTightSpace(tight.reset(session.probePos));
          const left = pad([0, 0, 1, 0], tier === 'full' ? [XR_BUTTON.squeeze] : []); // full right strafe
          const right = pad([0, 0, 0, 0], [XR_BUTTON.trigger]);
          const settledSpeeds: number[] = [];
          let inAcidStart = false;
          for (let i = 0; i < 30; i++) {
            input.setTightSpace(tight.update(session.probePos));
            input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: cartridge.worldWidth / 2, y: 0, z: cartridge.worldDepth / 2 }, aim: null, cabHeading: -Math.PI / 2 });
            session.step(QUEST_FIXED_DT, input.command(QUEST_FIXED_DT));
            if (i === 15) inAcidStart = Math.hypot(session.probePos.x - pool.pos.x, session.probePos.z - pool.pos.z) <= pool.radius;
            if (i >= 15) settledSpeeds.push(session.probeSpeed);
          }
          const inAcidEnd = Math.hypot(session.probePos.x - pool.pos.x, session.probePos.z - pool.pos.z) <= pool.radius;
          acidSpeed = Math.min(...settledSpeeds);
          expect(inAcidStart && inAcidEnd, `${id} tier=${tier}: probe must remain inside acid pool across settled window`).toBe(true);
          expect(
            acidSpeed,
            `${id} (${mode}) tier=${tier} segment="open acid strafe" t=${session.getElapsedSec().toFixed(2)}s measured=${acidSpeed.toFixed(3)} u/s`,
          ).toBeGreaterThanOrEqual(PROBE_SWEEP_SPEED_THRESHOLD);
        }

        // B) Wall-sliding sweep at 45 degrees along a real collision wall in this city (proving normal blockage + tangent slide).
        {
          const session = new WorldSession(new EventBus());
          session.loadCartridge(cartridge, createDefaultSave(), mode);
          session.mutans = [];
          placeProbe(session, spec.slide.start.x, spec.slide.start.z);
          const input = new QuestInput();
          input.drive.base = tier === 'gentle' ? 'gentle' : 'cruise';
          input.setView('cab');
          const tight = TightSpaceDetector.forCartridge(cartridge);
          input.resetTightSpace(tight.reset(session.probePos));
          const left = pad([0, 0, 0, -1], tier === 'full' ? [XR_BUTTON.squeeze] : []);
          const right = pad([0, 0, 0, 0], [XR_BUTTON.trigger]);
          let winStart = { x: 0, z: 0 };
          const settledSpeeds: number[] = [];
          for (let i = 0; i < 30; i++) {
            input.setTightSpace(tight.update(session.probePos));
            input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: cartridge.worldWidth / 2, y: 0, z: cartridge.worldDepth / 2 }, aim: null, cabHeading: spec.slide.heading });
            session.step(QUEST_FIXED_DT, input.command(QUEST_FIXED_DT));
            if (i === 15) winStart = { ...session.probePos };
            if (i >= 16) settledSpeeds.push(session.probeSpeed);
          }
          const winEnd = session.probePos;
          const dx = Math.abs(winEnd.x - winStart.x);
          const dz = Math.abs(winEnd.z - winStart.z);
          const normalTravel = spec.slide.normalAxis === 'x' ? dx : dz;
          const tangentTravel = spec.slide.normalAxis === 'x' ? dz : dx;
          const wallSpeed = Math.min(...settledSpeeds);
          expect(normalTravel, `${id} tier=${tier}: wall must block normal motion (${spec.slide.segment})`).toBeLessThan(0.05);
          expect(tangentTravel, `${id} tier=${tier}: probe must slide positively along wall (${spec.slide.segment})`).toBeGreaterThan(0.5);
          expect(
            wallSpeed,
            `${id} (${mode}) tier=${tier} segment="wall slide: ${spec.slide.segment}" t=${session.getElapsedSec().toFixed(2)}s measured=${wallSpeed.toFixed(3)} u/s`,
          ).toBeGreaterThanOrEqual(PROBE_SWEEP_SPEED_THRESHOLD);
          ledger.push(`${id.padEnd(11)} ${tier.padEnd(6)} acid=${acidSpeed.toFixed(2)} u/s  wall=${spec.slide.wallKind.padEnd(8)} slide=${wallSpeed.toFixed(2)} u/s (n=${normalTravel.toFixed(3)}, t=${tangentTravel.toFixed(2)}, ${spec.slide.segment})`);
        }
      }
    }
    console.log(`Q3c.4 per-city wall-slide & acid ledger:\n${ledger.join('\n')}`);
  });

  // These are fixed-step simulations. CI took 5.4 s for rescue and 41 s for all seven cities.
  // Allow slower runners time to finish while keeping the same in-game deadlines and assertions.
  it('Tokyo (world_3) acid clock: witnesses a real sip and player-caused spring buffer + sugar crystal cutoff at Gentle, Cruise, and Full', () => {
    const cartridge = PLAYABLE_CARTRIDGES.world_3;
    for (const tier of TIERS) {
      const bus = new EventBus();
      const session = new WorldSession(bus);
      session.loadCartridge(cartridge, createDefaultSave(), modeFor(cartridge));
      const pilot = new CabPilot(cartridge, tier, session.probeFacingRad);

      let sips = 0;
      let buffered = 0;
      let bufferedBeforeSec = 0;
      let bufferedAfterSec = 0;
      let shattered = 0;

      bus.on('stephan:sip', () => sips++);
      bus.on('stephan:buffered', (e) => {
        buffered++;
        bufferedAfterSec = e.remainingSec;
      });
      bus.on('sucrose:shattered', () => shattered++);

      // Phase 1: sweep south zone until the first real 22 s sip fires (while crystals are still intact).
      for (let i = 0; i < Math.ceil(28 / QUEST_FIXED_DT) && sips === 0; i++) {
        pilot.stepToward(session, { x: 26, z: 22 }, { scrub: true });
      }
      expect(sips, `world_3 tier=${tier}: real stephan:sip must fire`).toBeGreaterThanOrEqual(1);
      bufferedBeforeSec = session.chemistry.getStephanTimerSec();
      expect(bufferedBeforeSec, `world_3 tier=${tier}: acid timer active after sip`).toBeGreaterThan(10);

      // Phase 2: drive to the south-east Saliva Spring (41.0, 19.5) to trigger a player-caused buffer!
      const spring = cartridge.salivaSprings[2]; // (41.0, 19.5), south side of crossing wall
      for (let i = 0; i < Math.ceil(20 / QUEST_FIXED_DT) && buffered === 0; i++) {
        pilot.stepToward(session, spring, { scrub: false });
      }
      expect(buffered, `world_3 tier=${tier}: player-caused stephan:buffered at spring`).toBeGreaterThanOrEqual(1);
      expect(bufferedAfterSec, `world_3 tier=${tier}: spring shortened acid clock`).toBeLessThan(bufferedBeforeSec - 5);

      // Phase 3: shatter all remaining sugar crystals (south side, zip north, north side) to cut off sips for good.
      const rooms = roomsForCity('world_3');
      let roomIdx = 0;
      for (let i = 0; i < Math.ceil(90 / QUEST_FIXED_DT) && session.sucroseCrystals.some((c) => c.intact); i++) {
        const pos = session.probePos;
        if (roomIdx === 0 && rooms[1].inRoom(pos.x, pos.z)) roomIdx = 1;
        const room = rooms[roomIdx];
        const crystal = session.sucroseCrystals.find((c) => c.intact && room.inRoom(c.pos.x, c.pos.z));
        if (crystal) {
          const inRange = Math.hypot(pos.x - crystal.pos.x, pos.z - crystal.pos.z) <= 3.4 && session.flossCooldown <= 0;
          pilot.stepToward(session, crystal.pos, { scrub: true, floss: inRange });
        } else if (room.exitZip) {
          const near = Math.hypot(pos.x - room.exitZip.entry.x, pos.z - room.exitZip.entry.z) <= 1.2 && session.flossCooldown <= 0;
          pilot.stepToward(session, room.exitZip.entry, { scrub: false, floss: near, pointRayAt: near ? room.exitZip.exit : null });
        }
      }
      expect(shattered, `world_3 tier=${tier}: shattered all 4 sugar crystals`).toBe(cartridge.sucroseSpawns.length);
      // Confirm no more sips fire over the next 25 sim seconds once crystals are gone.
      const sipsAtCutoff = sips;
      for (let i = 0; i < Math.ceil(25 / QUEST_FIXED_DT); i++) {
        pilot.stepToward(session, null);
      }
      expect(sips, `world_3 tier=${tier}: no further sips after sugar cutoff`).toBe(sipsAtCutoff);
    }
  }, 15_000);

  it('Pulp Rescue (pulp_rescue): achieves mission:complete.won === true within 90 sim seconds at Gentle, Cruise, and Full', () => {
    const cartridge = PLAYABLE_CARTRIDGES.pulp_rescue;
    const rows: string[] = [];
    for (const tier of TIERS) {
      const out = driveCityToWin(cartridge, tier, PULP_RESCUE_DURATION_SEC + 1);
      expect(
        out.won,
        `pulp_rescue tier=${tier}: must win within ${PULP_RESCUE_DURATION_SEC}s (got won=${out.won}, t=${out.elapsedSec.toFixed(1)}s, clean=${(out.cleanRatio * 100).toFixed(1)}%)`,
      ).toBe(true);
      expect(out.elapsedSec).toBeLessThanOrEqual(PULP_RESCUE_DURATION_SEC);
      rows.push(`pulp_rescue ${tier.padEnd(6)} won=${out.won} in ${out.elapsedSec.toFixed(1)}s / ${PULP_RESCUE_DURATION_SEC}s (clean ${(out.cleanRatio * 100).toFixed(1)}%)`);
    }
    console.log(`Q3c.4 Pulp Rescue timed check:\n${rows.join('\n')}`);
  }, 15_000);

  it('Gentle can finish every shipped city plus FUTURE_CITY (real winning routes through QuestInput + TightSpaceDetector)', () => {
    const rows: string[] = [];
    for (const [id, cartridge] of ALL_CITIES) {
      const mechanics = {
        alleys: cartridge.interdentalAlleys.length > 0 ? `${cartridge.interdentalAlleys.length}` : 'absent',
        springs: cartridge.salivaSprings.length > 0 ? `${cartridge.salivaSprings.length}` : 'absent',
        sugar: cartridge.sucroseSpawns.length > 0 ? `${cartridge.sucroseSpawns.length}` : 'absent',
        acidClock: cartridge.stephanSipIntervalSec ? `${cartridge.stephanSipIntervalSec}s` : 'absent',
        erosion: cartridge.erosionZones?.length ? `${cartridge.erosionZones.length}` : 'absent',
        epsDomes: cartridge.epsDomes?.length ? `${cartridge.epsDomes.length}` : 'absent',
        rescue: modeFor(cartridge) === 'PULP_RESCUE' ? `${PULP_RESCUE_DURATION_SEC}s` : 'absent',
      };
      // Explicit absent-mechanic verification on FUTURE_CITY.
      if (id === 'future_city') {
        expect(mechanics.alleys).toBe('absent');
        expect(mechanics.springs).toBe('absent');
        expect(mechanics.sugar).toBe('absent');
      }
      // ARCADE stages are untimed (FUTURE_CITY spreads pulpRescue's parTimeSec=90 onto a 40x30 ARCADE board);
      // PULP_RESCUE keeps its strict 90 s countdown.
      const limit = modeFor(cartridge) === 'PULP_RESCUE' ? PULP_RESCUE_DURATION_SEC + 1 : Math.max(360, cartridge.parTimeSec * 1.5);
      const out = driveCityToWin(cartridge, 'gentle', limit);
      expect(
        out.won,
        `${id} tier=gentle must finish with won=true (t=${out.elapsedSec.toFixed(1)}s, clean=${(out.cleanRatio * 100).toFixed(1)}%, districts=${JSON.stringify(out.districtClean)}, unrestored=${out.unrestoredSites}, room=${out.roomIdx}, pos=${JSON.stringify(out.probePos)}, surges=${out.surges}, sealed=${JSON.stringify(out.sealed)})`,
      ).toBe(true);
      // Confirm each city's real mechanics actually fired during the winning Gentle route.
      if (id.startsWith('world_')) expect(out.zips, `${id}: expected >= 1 alley zip`).toBeGreaterThanOrEqual(1);
      if (cartridge.erosionZones?.length) expect(out.infusions, `${id}: expected Fluorapatite infusion`).toBeGreaterThanOrEqual(1);
      if (cartridge.epsDomes?.length) expect(out.domesCracked, `${id}: expected EPS domes cracked`).toBeGreaterThanOrEqual(1);
      rows.push(
        `${id.padEnd(11)} mode=${modeFor(cartridge).padEnd(11)} won=${out.won} t=${out.elapsedSec.toFixed(1)}s (par ${cartridge.parTimeSec}s) zips=${out.zips} domes=${out.domesCracked} inf=${out.infusions} surges=${out.surges} clean=${(out.cleanRatio * 100).toFixed(1)}% mechanics=${JSON.stringify(mechanics)}`,
      );
    }
    console.log(`Q3c.4 Gentle completion ledger (all ${ALL_CITIES.length} cities):\n${rows.join('\n')}`);
  }, 120_000);
});
