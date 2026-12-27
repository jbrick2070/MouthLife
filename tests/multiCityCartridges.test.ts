import { describe, expect, it } from 'vitest';
import {
  CELL_SIZE,
  CRITICAL_PH_HYDROXYAPATITE,
  FLOSS_ZIP_ENTRY_DIST,
  PROBE_RADIUS,
  STEPHAN_RECOVERY_SEC,
  ZIP_PROMPT_RADIUS,
} from '../src/config/gameConfig';
import { ALL_CITIES, BONUS_CITIES, HOST_CITIES, getHistoryNoteById } from '../src/config/hostsAndHistory';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import {
  ActiveStageGuard,
  completeGuardedStageMission,
  consumeGuardedStageBeacon,
} from '../src/engine/persistence/activeStageGuard';
import {
  buildAlleyWalls,
  buildGumWalls,
  circleIntersectsAABB,
  findNearestZipMouth,
  moveCircleWithSlide,
  playableBounds,
  segmentsIntersect2D,
  tryStartCapillaryZip,
} from '../src/engine/physics/CollisionSystem';
import { type SessionInputCommand, WorldSession } from '../src/engine/sim/WorldSession';
import type { AABB2D, Vec2, WorldCartridge } from '../src/engine/types';
import { crescentSulcusCartridge } from '../src/worlds/crescentSulcusCartridge';
import { fluorapatiteCoastCartridge } from '../src/worlds/fluorapatiteCoastCartridge';
import { neonAcidClockCartridge } from '../src/worlds/neonAcidClockCartridge';
import { orbitalBiofilmDomeCartridge } from '../src/worlds/orbitalBiofilmDomeCartridge';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { BONUS_WORLD_IDS, getCartridgeById, isPlayableWorld, PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { holdCommand, runCompletionBot } from './support/completionBot';

const BONUS_CARTS = BONUS_WORLD_IDS.map(getCartridgeById);
const CITY_CARTS = [...HOST_CITIES.map((city) => getCartridgeById(city.worldId)), ...BONUS_CARTS];

const IDLE: SessionInputCommand = {
  moveX: 0,
  moveZ: 0,
  scrubHeld: false,
  aimWorldPos: null,
  fireFlossRequested: false,
  fireRinseRequested: false,
  fireDiscloseRequested: false,
};

function makeSession(cart: WorldCartridge, mutate?: (s: ReturnType<SaveSystem['getSave']>) => void) {
  const bus = new EventBus();
  const saveSys = new SaveSystem(bus);
  const save = saveSys.load(1_700_000_000_000);
  mutate?.(save);
  saveSys.save(save);
  const session = new WorldSession(bus);
  session.loadCartridge(cart, saveSys.getSave(), 'ARCADE');
  return { bus, saveSys, session };
}

function inAnyBox(boxes: readonly AABB2D[], p: Vec2): boolean {
  return boxes.some((b) => p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ);
}

/**
 * Flood-fills walkable HYDRA-1 positions on a 0.5u lattice (the gum is solid, as in the game),
 * adding Capillary Tether-Zip edges across each open alley. Closing a gap removes only
 * that edge in both directions, so the walking regions stay the same.
 */
function buildReachability(cart: WorldCartridge, closedGapId?: string): (p: Vec2, tol: number) => boolean {
  const walls = [...cart.wallBoxes, ...buildAlleyWalls(cart), ...buildGumWalls(cart)];
  const step = 0.5;
  const nx = Math.floor(cart.worldWidth / step);
  const nz = Math.floor(cart.worldDepth / step);
  const walkable = (x: number, z: number) =>
    x >= PROBE_RADIUS + 0.5 &&
    z >= PROBE_RADIUS + 0.5 &&
    x <= cart.worldWidth - PROBE_RADIUS - 0.5 &&
    z <= cart.worldDepth - PROBE_RADIUS - 0.5 &&
    !walls.some((w) => circleIntersectsAABB(x, z, PROBE_RADIUS, w));

  const seen = new Uint8Array(nx * nz);
  const queue: number[] = [];
  const push = (ix: number, iz: number) => {
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return;
    const k = iz * nx + ix;
    if (seen[k] || !walkable(ix * step, iz * step)) return;
    seen[k] = 1;
    queue.push(k);
  };
  push(Math.round(cart.probeSpawn.x / step), Math.round(cart.probeSpawn.z / step));

  const zipJump = (fromX: number, fromZ: number) => {
    for (const alley of cart.interdentalAlleys) {
      if (alley.id === closedGapId) continue;
      for (const [entry, exit] of [
        [alley.endpointA, alley.endpointB],
        [alley.endpointB, alley.endpointA],
      ] as const) {
        if (Math.hypot(fromX - entry.x, fromZ - entry.z) > FLOSS_ZIP_ENTRY_DIST) continue;
        const aim = { x: exit.x - fromX, z: exit.z - fromZ };
        if (tryStartCapillaryZip({ x: fromX, z: fromZ }, aim, cart.interdentalAlleys, cart.wallBoxes)?.alley.id === alley.id) {
          // Land on the nearest walkable lattice node around the exit
          for (let r = 0; r <= 3; r++) {
            for (let dx = -r; dx <= r; dx++) {
              for (let dz = -r; dz <= r; dz++) {
                push(Math.round(exit.x / step) + dx, Math.round(exit.z / step) + dz);
              }
            }
          }
        }
      }
    }
  };

  while (queue.length > 0) {
    const k = queue.shift()!;
    const ix = k % nx;
    const iz = Math.floor(k / nx);
    push(ix + 1, iz);
    push(ix - 1, iz);
    push(ix, iz + 1);
    push(ix, iz - 1);
    zipJump(ix * step, iz * step);
  }

  return (p, tol) => {
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        if (seen[iz * nx + ix] && Math.hypot(ix * step - p.x, iz * step - p.z) <= tol) return true;
      }
    }
    return false;
  };
}

/**
 * How many separate walking regions each city's walls make (each needs the floss to cross):
 * city 1 two halves; city 2 three rooms; city 3 north and south of its crossing wall; city 4 the
 * beach, the lagoon and the pocket behind the jetty; city 5 the ring and its core.
 * The reef has a central pool and two loops, the canals two banks and two locks,
 * and the vault four chambers.
 */
const WALK_REGIONS: Record<string, number> = {
  world_1: 2, world_2: 3, world_3: 2, world_4: 3, world_5: 2,
  world_6: 3, world_7: 4, world_8: 4,
};

/** Splits the walkable enamel (gum solid, no floss) into regions and counts those holding a colony or sugar. */
function walkRegionsHoldingTargets(cart: WorldCartridge): number {
  const walls = [...cart.wallBoxes, ...buildAlleyWalls(cart), ...buildGumWalls(cart)];
  const step = 0.5;
  const nx = Math.floor(cart.worldWidth / step);
  const nz = Math.floor(cart.worldDepth / step);
  const ok = (x: number, z: number) =>
    x >= PROBE_RADIUS + 0.5 &&
    z >= PROBE_RADIUS + 0.5 &&
    x <= cart.worldWidth - PROBE_RADIUS - 0.5 &&
    z <= cart.worldDepth - PROBE_RADIUS - 0.5 &&
    !walls.some((w) => circleIntersectsAABB(x, z, PROBE_RADIUS, w));
  const region = new Int32Array(nx * nz).fill(-1);
  let count = 0;
  for (let k = 0; k < nx * nz; k++) {
    if (region[k] >= 0 || !ok((k % nx) * step, Math.floor(k / nx) * step)) continue;
    const stack = [k];
    region[k] = count;
    while (stack.length > 0) {
      const c = stack.pop()!;
      const ix = c % nx;
      const iz = Math.floor(c / nx);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const jx = ix + dx;
        const jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
        const j = jz * nx + jx;
        if (region[j] >= 0 || !ok(jx * step, jz * step)) continue;
        region[j] = count;
        stack.push(j);
      }
    }
    count++;
  }
  const targets = [...cart.commensalSiteSpawns.map((t) => t.pos), ...cart.sucroseSpawns.map((t) => t.pos)];
  return new Set(targets.map((p) => region[Math.round(p.z / step) * nx + Math.round(p.x / step)])).size;
}

describe('Multi-City Cartridge Registry', () => {
  it('links five campaign cities and three bonus cities to playable stages and field notes', () => {
    expect(isPlayableWorld('world_2')).toBe(true);
    expect(isPlayableWorld('world_3')).toBe(true);
    expect(isPlayableWorld('world_4')).toBe(true);
    expect(isPlayableWorld('world_5')).toBe(true);
    expect(getCartridgeById('world_2').bChannelMode).toBe('gumIrritation');
    expect(getCartridgeById('world_3').bChannelMode).toBe('localPh');
    expect(getCartridgeById('world_4').bChannelMode).toBe('localPh');
    expect(getCartridgeById('world_5').bChannelMode).toBe('epsArmor');

    expect(HOST_CITIES.map((c) => c.worldId)).toEqual(['world_1', 'world_2', 'world_3', 'world_4', 'world_5']);
    expect(BONUS_CITIES.map((c) => c.worldId)).toEqual(BONUS_WORLD_IDS);
    expect(BONUS_CARTS.map((cart) => cart.bChannelMode)).toEqual(['localPh', 'epsArmor', 'gumIrritation']);
    expect(BONUS_CARTS.map((cart) => cart.historyNoteIds)).toEqual([
      ['2019_urchin_teeth'],
      ['2019_enamel_prisms'],
      ['1840_baltimore_college'],
    ]);
    for (const city of ALL_CITIES) {
      if (!city.playableInSlice) continue;
      const cart = PLAYABLE_CARTRIDGES[city.worldId];
      expect(cart, `playable city ${city.id} must resolve a cartridge`).toBeDefined();
      expect(cart.hostId).toBe(city.id);
      for (const noteId of cart.historyNoteIds) {
        expect(getHistoryNoteById(noteId)).toBeDefined();
      }
    }
    const playableIds = ALL_CITIES.filter((c) => c.playableInSlice).map((c) => c.worldId);
    expect(playableIds).toEqual(CITY_CARTS.map((cart) => cart.id));
  });

  for (const cart of CITY_CARTS) {
    it(`${cart.title}: every entity sits on playable enamel, clear of walls, and is reachable (walk + zip)`, () => {
      const walls = [...cart.wallBoxes, ...buildAlleyWalls(cart)];
      const reachable = buildReachability(cart);
      const pts: Array<[string, Vec2]> = [
        ['spawn', cart.probeSpawn],
        ...cart.commensalSiteSpawns.map((s) => [s.id, s.pos] as [string, Vec2]),
        ...cart.sucroseSpawns.map((s) => [s.id, s.pos] as [string, Vec2]),
        ...cart.salivaSprings.map((p, i) => [`spring_${i}`, p] as [string, Vec2]),
        ...cart.beaconDropSlots.map((p, i) => [`beacon_${i}`, p] as [string, Vec2]),
      ];
      for (const [id, p] of pts) {
        expect(inAnyBox(cart.playableMaskBoxes, p), `${id} on playable enamel`).toBe(true);
        expect(walls.some((w) => circleIntersectsAABB(p.x, p.z, 0.3, w)), `${id} clear of walls`).toBe(false);
        expect(reachable(p, 1.5), `${id} reachable`).toBe(true);
      }
      for (const s of [...cart.commensalSiteSpawns, ...cart.sucroseSpawns]) {
        expect(inAnyBox([cart.districts[s.districtIdx].bounds], s.pos)).toBe(true);
      }
      for (const br of cart.biofilmBridges) {
        const alley = cart.interdentalAlleys.find((a) => a.bridgeId === br.id);
        expect(alley, `${br.id} spans an alley`).toBeDefined();
        expect(segmentsIntersect2D(br.a, br.b, alley!.endpointA, alley!.endpointB)).toBe(true);
      }
    });
  }

  for (const cart of CITY_CARTS) {
    it(`${cart.title}: the gum is solid, so the far side of a divider needs the floss`, () => {
      // Every full divider splits the walkable enamel; one that could be walked round (on the gum,
      // say) would merge two of these regions.
      expect(walkRegionsHoldingTargets(cart), 'walking-only regions with colonies or sugar').toBe(
        WALK_REGIONS[cart.id]
      );
      const withFloss = buildReachability(cart);
      const targets = cart.commensalSiteSpawns.map((s) => s.pos);
      expect(targets.every((p) => withFloss(p, 1.5)), 'flossing reaches every colony').toBe(true);
      // Every floss gap lands back on the tooth surface, clear of the gum.
      const b = playableBounds(cart);
      for (const alley of cart.interdentalAlleys) {
        for (const end of [alley.endpointA, alley.endpointB]) {
          expect(end.x - PROBE_RADIUS >= b.minX && end.x + PROBE_RADIUS <= b.maxX, `${alley.id} x`).toBe(true);
          expect(end.z - PROBE_RADIUS >= b.minZ && end.z + PROBE_RADIUS <= b.maxZ, `${alley.id} z`).toBe(true);
        }
      }
    });
  }

  it('every city keeps the rules a layout must keep (AGENTS.md, "A City Is Written Once")', () => {
    for (const cart of CITY_CARTS) {
      const id = cart.id;
      // the same world and the same tooth outline in every city
      expect([cart.worldWidth, cart.worldDepth], id).toEqual([64, 32]);
      expect(playableBounds(cart), id).toEqual({ minX: 3, maxX: 61, minZ: 5, maxZ: 27 });
      // three zones, listed west to east, side by side with no gap or overlap, covering the tooth
      expect(cart.districts.length, id).toBe(3);
      expect(cart.districts[0].bounds.minX, id).toBe(2.5);
      expect(cart.districts[2].bounds.maxX, id).toBe(61.5);
      cart.districts.forEach((d, i) => {
        expect([d.bounds.minZ, d.bounds.maxZ], `${id} zone ${i}`).toEqual([4.5, 27.5]);
        expect(d.bounds.maxX - d.bounds.minX, `${id} zone ${i} width`).toBeGreaterThanOrEqual(6.2);
        if (i > 0) expect(d.bounds.minX, `${id} zone ${i} starts where the last ends`).toBe(cart.districts[i - 1].bounds.maxX);
      });
      // the start has room to turn: well clear of every wall, gap wall and the gum
      const solid = [...cart.wallBoxes, ...buildAlleyWalls(cart), ...buildGumWalls(cart)];
      expect(solid.some((w) => circleIntersectsAABB(cart.probeSpawn.x, cart.probeSpawn.z, PROBE_RADIUS + 1, w)), `${id} start`).toBe(false);
      // nothing to collect or restore sits where the ship cannot stand
      const things = [
        ...cart.commensalSiteSpawns.map((t) => t.pos),
        ...cart.sucroseSpawns.map((t) => t.pos),
        ...cart.salivaSprings,
        ...cart.beaconDropSlots,
      ];
      for (const p of things) {
        expect(solid.some((w) => circleIntersectsAABB(p.x, p.z, PROBE_RADIUS, w)), `${id} (${p.x}, ${p.z})`).toBe(false);
      }
      // every floss gap is one the ship cannot simply drive through, and has a slime bridge across it
      for (const alley of cart.interdentalAlleys) {
        expect(alley.width, alley.id).toBeLessThan(PROBE_RADIUS * 2);
        expect(alley.width, alley.id).toBeGreaterThanOrEqual(0.9);
        expect(cart.biofilmBridges.some((b) => b.id === alley.bridgeId), alley.id).toBe(true);
      }
      // a start heading, when given, points along the screen's axes
      const facing = cart.probeSpawnFacingRad ?? 0;
      expect([0, Math.PI, -Math.PI / 2, Math.PI / 2].some((a) => Math.abs(a - facing) < 1e-9), `${id} heading`).toBe(true);
    }
  });

  it('a slime dome never stands within reach of a gap mouth (a Floss cast there would zip, not cut)', () => {
    // Within ZIP_PROMPT_RADIUS of a mouth the game offers the zip, and within the zip's reach a cast
    // goes through the gap even when a dome is aimed at: a dome beside a mouth could not be opened.
    for (const cart of Object.values(PLAYABLE_CARTRIDGES)) {
      for (const dome of cart.epsDomes ?? []) {
        for (const alley of cart.interdentalAlleys) {
          for (const mouth of [alley.endpointA, alley.endpointB]) {
            const clear = Math.hypot(dome.cx - mouth.x, dome.cz - mouth.z) - dome.radius;
            expect(clear, `${cart.id} ${dome.id} from ${alley.id}`).toBeGreaterThanOrEqual(ZIP_PROMPT_RADIUS);
          }
        }
      }
    }
  });

  it('each city starts somewhere of its own and keeps its north-south crossings', () => {
    const starts = CITY_CARTS.map((c) => `${c.probeSpawn.x},${c.probeSpawn.z},${c.probeSpawnFacingRad ?? 0}`);
    expect(new Set(starts).size).toBe(CITY_CARTS.length);
    const northSouth = (c: WorldCartridge) => c.interdentalAlleys.filter((a) => Math.abs(a.endpointB.z - a.endpointA.z) > Math.abs(a.endpointB.x - a.endpointA.x)).length;
    expect(CITY_CARTS.map(northSouth)).toEqual([0, 0, 3, 2, 2, 0, 1, 4]);
    // City 1 is the teaching city and stays exactly as the How to Play pictures show it.
    expect(plaqueCityCartridge.probeSpawn).toEqual({ x: 7.5, z: 16 });
    expect(plaqueCityCartridge.probeSpawnFacingRad).toBeUndefined();
    expect(plaqueCityCartridge.wallBoxes).toHaveLength(3);
  });

  it('HYDRA-1 cannot drive along the gum round the end of a divider', () => {
    const cart = plaqueCityCartridge;
    const walls = [...cart.wallBoxes, ...buildAlleyWalls(cart), ...buildGumWalls(cart)];
    const b = playableBounds(cart);
    // West of the premolar divider, close to the north gumline, steering east and onto the gum.
    let pos: Vec2 = { x: 28.5, z: 6 };
    for (let i = 0; i < 400; i++) {
      pos = moveCircleWithSlide(pos, { x: 0.08, z: -0.04 }, PROBE_RADIUS, cart.worldWidth, cart.worldDepth, walls);
      expect(pos.z - PROBE_RADIUS).toBeGreaterThanOrEqual(b.minZ - 1e-6);
    }
    expect(pos.x).toBeLessThan(30.59);
  });

  it('germs bounce off the gum edge instead of wandering onto it', () => {
    const { session } = makeSession(plaqueCityCartridge);
    const b = playableBounds(plaqueCityCartridge);
    session.mutans.length = 0;
    session.mutans.push({
      id: 999,
      pos: { x: 12, z: b.maxZ - 0.6 },
      vel: { x: 0, z: 1.5 },
      hopPhase: 0,
      hp: 99,
      stunRemaining: 0,
      acidDropCooldown: 99,
      parentSucroseId: 'none',
    });
    const germ = session.mutans[0];
    let maxZ = 0;
    for (let i = 0; i < 180; i++) {
      session.step(1 / 60, IDLE);
      maxZ = Math.max(maxZ, germ.pos.z);
    }
    expect(maxZ + 0.45).toBeLessThanOrEqual(b.maxZ + 1e-6);
    expect(germ.vel.z).toBeLessThan(0); // it turned round rather than sticking to the edge
    expect(germ.pos.z).toBeLessThan(b.maxZ - 1);
  });

  it('a germ knocked back by the brush cannot be pushed onto the gum', () => {
    const { session } = makeSession(plaqueCityCartridge);
    const b = playableBounds(plaqueCityCartridge);
    session.mutans.length = 0;
    // Stunned, so only the brush moves it: right between HYDRA-1 and the gum edge.
    session.mutans.push({
      id: 998,
      pos: { x: 12, z: b.maxZ - 0.6 },
      vel: { x: 0, z: 0 },
      hopPhase: 0,
      hp: 999,
      stunRemaining: 999,
      acidDropCooldown: 99,
      parentSucroseId: 'none',
    });
    const germ = session.mutans[0];
    let maxZ = 0;
    for (let i = 0; i < 120; i++) {
      session.probePos = { x: 12, z: b.maxZ - 1.5 };
      session.step(1 / 60, { ...IDLE, scrubHeld: true });
      maxZ = Math.max(maxZ, germ.pos.z);
    }
    expect(germ.hp).toBeLessThan(999); // the brush really hit it
    expect(maxZ + 0.45).toBeLessThanOrEqual(b.maxZ + 1e-6);
  });

  it('findNearestZipMouth reports the near-side alley mouth, zip range and walking blockage', () => {
    const far = findNearestZipMouth({ x: 8, z: 16 }, plaqueCityCartridge.interdentalAlleys, plaqueCityCartridge.wallBoxes);
    expect(far).toBeNull();

    const near = findNearestZipMouth({ x: 28.2, z: 10.5 }, plaqueCityCartridge.interdentalAlleys, plaqueCityCartridge.wallBoxes);
    expect(near?.alley.id).toBe('alley_premolar_north');
    expect(near?.entry.x).toBeCloseTo(30.2);
    expect(near?.exit.x).toBeCloseTo(33.8);
    expect(near?.inZipRange).toBe(false);
    expect(near?.blockedToWalking).toBe(true);

    const inRange = findNearestZipMouth({ x: 29.6, z: 10.5 }, plaqueCityCartridge.interdentalAlleys, plaqueCityCartridge.wallBoxes);
    expect(inRange?.inZipRange).toBe(true);

    // From the east side, the mouth flips to endpointB
    const east = findNearestZipMouth({ x: 34.6, z: 21.5 }, plaqueCityCartridge.interdentalAlleys, plaqueCityCartridge.wallBoxes);
    expect(east?.alley.id).toBe('alley_premolar_south');
    expect(east?.entry.x).toBeCloseTo(33.8);
  });
});

describe('bonus city routes', () => {
  it('puts five helpers in the acid pools and gives both reef tips a working spring', () => {
    const { session } = makeSession(getCartridgeById('world_6'));
    const { chemistry } = session;
    const inAcid = session.sites.filter(({ pos }) => {
      const cell = Math.floor(pos.z / CELL_SIZE) * chemistry.gridW + Math.floor(pos.x / CELL_SIZE);
      return chemistry.getCellPh(cell) < CRITICAL_PH_HYDROXYAPATITE;
    });
    expect(inAcid).toHaveLength(5);
    for (const x of [7, 57]) {
      const { session: dive } = makeSession(getCartridgeById('world_6'));
      dive.probePos = { x, z: 16 };
      dive.step(1 / 60, IDLE);
      expect(dive.getFluorapatiteInfusionSec()).toBeGreaterThan(0);
    }
  });

  it('runs the reef spray clock from actual washes and resets it across dives', () => {
    const reef = getCartridgeById('world_6');
    const { session, bus, saveSys } = makeSession(reef);
    const events: number[] = [];
    bus.on('erosion:wash', e => events.push(e.washIndex));
    for (let i = 0; i < 2; i++) {
      for (let frame = 0; frame < 12 * 60 - 1; frame++) session.step(1 / 60, IDLE);
      if (i === 0) {
        expect(session.erosionWashAgeSec).toBeLessThan(0);
        expect(events).toHaveLength(0);
      }
      session.step(1 / 60, IDLE);
      expect(events).toHaveLength(i + 1);
      expect(session.erosionWashAgeSec).toBe(0);
      session.setRunning(false);
      session.step(1 / 60, IDLE);
      expect(session.erosionWashAgeSec).toBe(0);
      session.setRunning(true);
    }
    for (let frame = 0; frame < 36; frame++) session.step(1 / 60, IDLE);
    expect(session.erosionWashAgeSec).toBeCloseTo(0.6);
    session.loadCartridge(reef, saveSys.getSave(), 'ARCADE');
    expect(session.erosionWashAgeSec).toBeLessThan(0);
    expect(events).toEqual([1, 2]);
  });

  it('faces the first vault dome without auto-scrubbing it, then cracks it with a tap', () => {
    const vault = getCartridgeById('world_8');
    const dock = vault.epsDomes![0];
    const { session, bus } = makeSession(vault, save => {
      save.unlockedUpgrades.push('hydro_sonic_pulse');
      save.equippedUpgrades.brush = 'hydro_sonic_pulse';
      save.remineralizedOverdriveRuns = 1;
    });
    expect(session.hasHydroSonicUpgrade && session.overdriveActive).toBe(true);
    expect(session.probeFacingRad).toBeCloseTo(-Math.PI / 2);
    expect(session.probePos.x).toBe(dock.cx);
    expect(session.probePos.z).toBeGreaterThan(dock.cz + dock.radius);
    let blocked = 0;
    bus.on('eps:deflected', () => blocked++);
    for (let i = 0; i < 180; i++) session.step(1 / 60, { ...IDLE, scrubHeld: true });
    expect(blocked).toBe(0);
    expect(session.grid.isEpsArmoredAt(dock.cx, dock.cz)).toBe(true);
    session.step(1 / 60, { ...IDLE, fireFlossRequested: true });
    expect(session.grid.isEpsArmoredAt(dock.cx, dock.cz)).toBe(false);
    // Both flanks are beyond the tip, but the normal fracture wave still reaches.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 20; i++) session.step(1 / 60, IDLE);
      const before = session.grid.getEpsArmorRemainingRatio();
      session.step(1 / 60, { ...IDLE, fireFlossRequested: true });
      expect(session.grid.getEpsArmorRemainingRatio()).toBeLessThan(before);
      expect(side * Math.cos(session.probeFacingRad)).toBeGreaterThan(0);
    }
  });

  it('gives the opening view of the pier a quiet start before the first zip prompt', () => {
    const canal = getCartridgeById('world_7');
    const { session } = makeSession(canal);
    const hint = () => findNearestZipMouth(session.probePos, canal.interdentalAlleys, canal.wallBoxes);
    expect(hint()).toBeNull();
    // Let the player read the goal with auto-scrub on, without inflaming the bank.
    for (let i = 0; i < 180; i++) session.step(1 / 60, { ...IDLE, scrubHeld: true });
    expect(session.chemistry.getMaxGumIrritation()).toBe(0);
    expect(hint()).toBeNull();
    // A short move toward the foreground brings the lock into range.
    for (let i = 0; i < 12; i++) session.step(1 / 60, { ...IDLE, moveZ: 1 });
    expect(hint()?.alley.id).toBe('alley_pier');
  });

  it('keeps both canal banks tender and leaves the lock floors safe for scrubbing', () => {
    const { session } = makeSession(getCartridgeById('world_7'));
    for (const x of [10, 54]) {
      expect(session.grid.isSulcusAt(x, 5.8)).toBe(true);
      expect(session.grid.isSulcusAt(x, 16)).toBe(false);
      expect(session.grid.isSulcusAt(x, 26.2)).toBe(true);
    }
  });

  it('shields four helpers in the vault, including two on opposite sides of the middle wall', () => {
    const { session } = makeSession(getCartridgeById('world_8'));
    const covered = session.sites.filter(({ pos }) => session.grid.isEpsArmoredAt(pos.x, pos.z));
    expect(covered.map((s) => s.districtIdx)).toEqual([0, 1, 1, 2]);
    expect(covered[1].pos.z).toBeLessThan(16);
    expect(covered[2].pos.z).toBeGreaterThan(16);
  });

  for (const cart of BONUS_CARTS) {
    const hasDetour = cart.id !== 'world_8';
    it(`${cart.title}: ${hasDetour ? 'each crossing has a detour' : 'all three gates are necessary'}`, () => {
      // Remove only the zip edge, leaving both flanking walls in place.
      for (const gap of cart.interdentalAlleys) {
        const reachable = buildReachability(cart, gap.id);
        const allHelpers = cart.commensalSiteSpawns.every((s) => reachable(s.pos, 1.5));
        expect(allHelpers, gap.id).toBe(hasDetour);
      }
    });

    it(`${cart.title}: the completion bot can seal every zone using real inputs`, () => {
      const run = runCompletionBot(cart, 'ARCADE', holdCommand, 60 * 60 * 10);
      expect(run.won, JSON.stringify(run)).toBe(true);
    }, 60_000);
  }
});

describe('World 2 - Crescent Sulcus (1819 Parmly & 1948 Bass gumIrritation)', () => {
  it('heavy stationary scrubbing inflames the sulcus until tender lockout, while moving sweeps stay gentle', () => {
    const { bus, session } = makeSession(crescentSulcusCartridge);
    expect(session.hasSulcusCare()).toBe(true);
    expect(session.grid.isSulcusAt(10, 26.2)).toBe(true);
    expect(session.grid.isSulcusAt(10, 16)).toBe(false);

    const tender: number[] = [];
    bus.on('gum:tender', ({ warnings }) => tender.push(warnings));

    // Park HYDRA-1 on the south gumline facing the margin and scrub without moving
    session.probePos = { x: 10, z: 25.4 };
    session.probeFacingRad = Math.PI / 2;
    for (let i = 0; i < 90; i++) {
      session.step(1 / 60, { ...IDLE, scrubHeld: true, aimWorldPos: { x: 10, z: 27 } });
    }
    const stationaryPeak = session.chemistry.getMaxGumIrritation();
    expect(stationaryPeak).toBeGreaterThan(0.72);
    expect(tender.length).toBeGreaterThan(0);

    // Fresh session: gentle moving sweep along the same gumline barely irritates
    const gentle = makeSession(crescentSulcusCartridge).session;
    gentle.probePos = { x: 5, z: 25.2 };
    for (let i = 0; i < 90; i++) {
      gentle.step(1 / 60, { ...IDLE, moveX: 1, scrubHeld: true });
    }
    expect(gentle.chemistry.getMaxGumIrritation()).toBeLessThan(stationaryPeak * 0.5);
  });

  it('Hydro-Sonic Bubbles halves sulcus pressure buildup and Saliva springs soothe gums', () => {
    const base = makeSession(crescentSulcusCartridge).session;
    const hydro = makeSession(crescentSulcusCartridge, (s) => {
      s.unlockedUpgrades.push('hydro_sonic_pulse');
      s.equippedUpgrades.brush = 'hydro_sonic_pulse';
    }).session;
    expect(hydro.getSulcusIrritationRate()).toBeCloseTo(base.getSulcusIrritationRate() * 0.5, 5);
    expect(makeSession(plaqueCityCartridge).session.getSulcusIrritationRate()).toBe(0);

    base.chemistry.addGumIrritation(12.5, 24.5, 1.5, 0.9);
    const before = base.chemistry.getMaxGumIrritation();
    base.probePos = { x: 12.5, z: 21.5 }; // Saliva spring
    base.step(1 / 60, IDLE);
    expect(base.chemistry.getMaxGumIrritation()).toBeLessThan(before - 0.4);
  });

  it('is fully clearable: seals all districts, unlocks the Parmly/Bass note and Hydro-Sonic upgrade', () => {
    // Real progress to keep (below the 6-stamp Hydro-Sonic threshold, so the clear must unlock it).
    const SEEDED_STAMPS = 2;
    const { bus, saveSys, session } = makeSession(crescentSulcusCartridge, (s) => {
      s.totalBrushStamps = SEEDED_STAMPS;
    });
    expect(saveSys.getSave().totalBrushStamps).toBe(SEEDED_STAMPS);
    let won = false;
    const cleared: { worldId: string; breakdown: Parameters<SaveSystem['recordMissionCompletion']>[0]['breakdown'] }[] = [];
    bus.on('mission:complete', ({ won: w, breakdown, worldId }) => {
      won = w;
      cleared.push({ worldId, breakdown });
      saveSys.recordMissionCompletion({
        mode: 'ARCADE',
        worldId,
        won: w,
        breakdown,
        historyNoteIds: crescentSulcusCartridge.historyNoteIds,
      });
    });
    for (let z = 5.0; z <= 27.0; z += 1.0) session.grid.applyFlossSegment(2.5, z, 61.5, z, 0.75);
    session.step(1 / 60, IDLE);
    expect(session.sealedDistricts).toEqual([true, true, true]);
    expect(won).toBe(true);
    expect(saveSys.getSave().unlockedHistoryNotes).toContain('1819_1948_new_orleans');
    expect(saveSys.getSave().unlockedUpgrades).toContain('hydro_sonic_pulse');
    // Zero streak loss (L07): the stamps already earned stay, and the first clear adds exactly one.
    expect(saveSys.getSave().totalBrushStamps).toBe(SEEDED_STAMPS + 1);

    // Clearing the same city again pays no second first-clear stamp.
    expect(cleared).toHaveLength(1);
    const { worldId, breakdown } = cleared[0];
    const replay = { mode: 'ARCADE' as const, worldId, breakdown, historyNoteIds: crescentSulcusCartridge.historyNoteIds };
    saveSys.recordMissionCompletion({ ...replay, won: true });
    expect(saveSys.getSave().worlds[worldId].timesCleared).toBe(2);
    expect(saveSys.getSave().totalBrushStamps).toBe(SEEDED_STAMPS + 1);

    // A lost or abandoned run takes nothing away.
    saveSys.recordMissionCompletion({ ...replay, won: false });
    expect(saveSys.getSave().totalBrushStamps).toBe(SEEDED_STAMPS + 1);
  });
});

describe('World 3 - Neon Acid Clock (1940 Stephan Curve localPh)', () => {
  it('sweet sips plunge plaque pH below 5.5, acid-shield brushing, and springs/rinse buffer the clock', () => {
    const { bus, session } = makeSession(neonAcidClockCartridge);
    expect(session.hasStephanClock()).toBe(true);
    const sips: number[] = [];
    const buffered: number[] = [];
    bus.on('stephan:sip', ({ sipIndex }) => sips.push(sipIndex));
    bus.on('stephan:buffered', ({ remainingSec }) => buffered.push(remainingSec));

    // Wait out the 6 s opening countdown parked away from springs
    session.probePos = { x: 6, z: 7 };
    for (let i = 0; i < 6.2 * 60; i++) session.step(1 / 60, IDLE);
    expect(sips).toEqual([1]);
    expect(session.chemistry.getAveragePh()).toBeLessThan(5.5);
    expect(session.getStephanSipCountdown()).toBeGreaterThan(20);

    // Brushing during the acid window is shielded (acid abrasion warnings, no cleaning)
    const warns: boolean[] = [];
    bus.on('actuator:scrub', ({ acidWarn }) => warns.push(acidWarn));
    session.step(1 / 60, { ...IDLE, scrubHeld: true, moveX: 1 });
    expect(warns).toContain(true);

    // Salivary bicarbonate spring shortens the acid clock
    const before = session.chemistry.getStephanTimerSec();
    session.probePos = { x: 10, z: 20 };
    session.step(1 / 60, IDLE);
    expect(buffered.length).toBe(1);
    expect(session.chemistry.getStephanTimerSec()).toBeLessThan(before - 5);
    expect(before).toBeLessThanOrEqual(STEPHAN_RECOVERY_SEC);
  });

  it('shattering every Sucrose soda-sip crystal cuts off the sugar supply and stops the acid clock', () => {
    const { bus, session } = makeSession(neonAcidClockCartridge);
    const shattered: string[] = [];
    let sipCount = 0;
    bus.on('sucrose:shattered', ({ crystalId }) => shattered.push(crystalId));
    bus.on('stephan:sip', () => sipCount++);

    for (const c of session.sucroseCrystals) {
      session.probePos = { x: c.pos.x - 2.5, z: c.pos.z };
      session.flossCooldown = 0;
      session.step(1 / 60, { ...IDLE, fireFlossRequested: true, aimWorldPos: { x: c.pos.x, z: c.pos.z } });
    }
    expect(shattered.length).toBe(neonAcidClockCartridge.sucroseSpawns.length);
    expect(session.getStephanSipCountdown()).toBe(0);
    session.probePos = { x: 6, z: 7 };
    for (let i = 0; i < 30 * 60; i++) session.step(1 / 60, IDLE);
    expect(sipCount).toBe(0);
  });

  it('is fully clearable and unlocks the Stephan field note', () => {
    const { bus, saveSys, session } = makeSession(neonAcidClockCartridge);
    let won = false;
    bus.on('mission:complete', ({ won: w, breakdown, worldId }) => {
      won = w;
      saveSys.recordMissionCompletion({
        mode: 'ARCADE',
        worldId,
        won: w,
        breakdown,
        historyNoteIds: neonAcidClockCartridge.historyNoteIds,
      });
    });
    for (let z = 5.0; z <= 27.0; z += 1.0) session.grid.applyFlossSegment(2.5, z, 61.5, z, 0.75);
    session.step(1 / 60, IDLE);
    expect(won).toBe(true);
    expect(saveSys.getSave().unlockedHistoryNotes).toContain('1940_chicago_stephan');
  });
});

describe('World 4 - Fluorapatite Coast (Hibiscus Erosion & Miswak/1901–1945 F⁻ Conversion)', () => {
  it('hibiscus pH 4.95 basins shield unsealed Hydroxyapatite, while Miswak-Saliva F⁻ infusion converts enamel to Fluorapatite and scrubs cleanly', () => {
    const { bus, session } = makeSession(fluorapatiteCoastCartridge);
    expect(session.hasErosionChallenge()).toBe(true);

    // Move directly into District 0 hibiscus basin (14.0, 11.5) where pH = 4.95 (< 5.5 HA, > 4.5 FA)
    session.probePos = { x: 14.0, z: 11.5 };
    const scrubEvents: Array<{ newlyCleaned: number; acidWarn: boolean }> = [];
    bus.on('actuator:scrub', ({ newlyCleaned, acidWarn }) =>
      scrubEvents.push({ newlyCleaned, acidWarn })
    );

    session.step(0.1, { ...IDLE, scrubHeld: true, moveX: 1 });
    expect(scrubEvents.some((e) => e.acidWarn)).toBe(true);
    expect(session.grid.isFluorideSealedAt(14.0, 11.5)).toBe(false);

    // Touch Miswak-Saliva spring at (11.0, 20.5) to gain F⁻ lattice infusion
    let infusedCount = 0;
    bus.on('fluorapatite:infused', ({ cellsConverted }) => {
      infusedCount += cellsConverted;
    });
    session.probePos = { x: 11.0, z: 20.5 };
    session.step(1 / 60, IDLE);
    expect(infusedCount).toBeGreaterThan(0);
    expect(session.getFluorapatiteInfusionSec()).toBeGreaterThan(8.0);

    // Re-enter pH 4.95 hibiscus basin while F⁻-infused: converts enamel to Fluorapatite & cleans without acid warning!
    scrubEvents.length = 0;
    session.probePos = { x: 14.0, z: 11.5 };
    for (let i = 0; i < 30; i++) {
      session.step(1 / 30, { ...IDLE, scrubHeld: true, moveX: i % 2 === 0 ? 0.5 : -0.5 });
    }
    expect(session.grid.isFluorideSealedAt(14.0, 11.5)).toBe(true);
    expect(scrubEvents.every((e) => !e.acidWarn)).toBe(true);
    expect(scrubEvents.reduce((acc, e) => acc + e.newlyCleaned, 0)).toBeGreaterThan(0);

    // Advance past erosionPulseIntervalSec (14s) so periodic hibiscus wash fires and verify Fluorapatite stays stable
    let washes = 0;
    bus.on('erosion:wash', () => washes++);
    session.probePos = { x: 7.0, z: 24.0 };
    for (let i = 0; i < 14.5 * 30; i++) session.step(1 / 30, IDLE);
    expect(washes).toBeGreaterThanOrEqual(1);
    expect(session.grid.isFluorideSealedAt(14.0, 11.5)).toBe(true);
  });

  it('is fully clearable and unlocks the Miswak/Colorado F⁻ note plus Bicarbonate Buffer Jet upgrade', () => {
    const { bus, saveSys, session } = makeSession(fluorapatiteCoastCartridge);
    let won = false;
    bus.on('mission:complete', ({ won: w, breakdown, worldId }) => {
      won = w;
      saveSys.recordMissionCompletion({
        mode: 'ARCADE',
        worldId,
        won: w,
        breakdown,
        historyNoteIds: fluorapatiteCoastCartridge.historyNoteIds,
      });
    });
    for (let z = 5.0; z <= 27.0; z += 1.0) session.grid.applyFlossSegment(2.5, z, 61.5, z, 0.75);
    session.step(1 / 60, IDLE);
    expect(won).toBe(true);
    expect(saveSys.getSave().unlockedHistoryNotes).toContain('1901_colorado_accra_miswak');
    expect(saveSys.getSave().unlockedUpgrades).toContain('bicarb_buffer_jet');
  });
});

describe('Prism Vault smart Floss', () => {
  const vault = getCartridgeById('world_8');
  const tap = { ...IDLE, fireFlossRequested: true };
  const ready = (s: WorldSession) => {
    for (let i = 0; i < 20; i++) s.step(1 / 60, IDLE);
  };

  it('opens both sides after the center, with a fresh press and a normal length cast each time', () => {
    for (const { cx, cz } of vault.epsDomes!) {
      const { bus, session: s } = makeSession(vault);
      s.probePos = { x: cx, z: cz + 3.55 };
      s.probeFacingRad = -Math.PI / 2;
      const cracks: number[] = [];
      bus.on('floss:sliced', ({ from, to, epsCellsCracked, zipped }) => {
        expect(zipped).toBe(false);
        expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeCloseTo(4, 8);
        cracks.push(epsCellsCracked);
      });
      s.step(1 / 60, tap);
      expect(s.grid.isEpsArmoredAt(cx, cz)).toBe(false);
      expect(s.probeFacingRad).toBeCloseTo(-Math.PI / 2);
      s.step(1 / 60, tap);
      expect(cracks).toHaveLength(1);
      ready(s);
      s.step(1 / 60, tap);
      expect(Math.cos(s.probeFacingRad)).toBeLessThan(0);
      ready(s);
      s.step(1 / 60, tap);
      expect(Math.cos(s.probeFacingRad)).toBeGreaterThan(0);
      expect(cracks).toHaveLength(3);
      expect(cracks.every(n => n > 0)).toBe(true);
    }
  });

  it('preserves a productive heading and only turns toward reachable armor', () => {
    const { session: s } = makeSession(vault);
    const dome = vault.epsDomes![0];
    const north = { x: 0, z: -1 };
    const aim = (x: number, z: number) => s.grid.aimAtDomeEdge(dome, { x, z }, north);
    expect(aim(10.125, 20.125)).toEqual(north); // an armored cell centered on the probe
    expect(aim(10, 25)).toEqual(north); // the existing shockwave reaches beyond the tip
    s.grid.applyFlossSegment(10, 23.55, 10, 19.55, 0.16);
    expect(aim(10, 25)?.x).toBeLessThan(0); // a side is within the tip's fracture radius
    expect(aim(10, 28)).toBeNull();
    expect(aim(7.5, 23)).toEqual(north); // already aimed at the left edge
    s.grid.applyFlossSegment(10, 20, 10, 20, 3);
    expect(aim(10, 23)).toBeNull();
  });

  it('keeps a deliberate cast, keeps an empty heading facing away and leaves Aurora alone', () => {
    for (const [city, x, z] of [[vault, 10, 20], [orbitalBiofilmDomeCartridge, 15.5, 16]] as const) {
      const { session: s } = makeSession(city);
      s.probePos = { x, z: z + 3.55 };
      s.step(1 / 60, tap);
      const left = s.grid.getEpsArmorRemainingRatio();
      ready(s);
      s.step(1 / 60, { ...tap, aimWorldPos: { x, z } });
      expect(s.grid.getEpsArmorRemainingRatio()).toBe(left);
      ready(s);
      s.probeFacingRad = city === vault ? Math.PI / 2 : -Math.PI / 2;
      s.step(1 / 60, tap);
      expect(s.grid.getEpsArmorRemainingRatio()).toBe(left);
    }
  });
});

describe('World 5 - Quorum Dome (1973 Skylab & 1978 EPS Biofilm Armor)', () => {
  it('EPS domes deflect raw Sonic Bristles until fractured by Polymer Floss or Fluoride Surge', () => {
    const { bus, session } = makeSession(orbitalBiofilmDomeCartridge);
    expect(session.hasEpsDomes()).toBe(true);
    expect(session.grid.getInitialEpsArmorCount()).toBeGreaterThan(200);
    expect(session.grid.isEpsArmoredAt(15.5, 16.0)).toBe(true);

    let deflections = 0;
    const crackedVia: Array<'floss' | 'rinse'> = [];
    bus.on('eps:deflected', ({ warnings }) => {
      deflections += warnings;
    });
    bus.on('eps:cracked', ({ via }) => crackedVia.push(via));

    // Raw brushing bounces off the Cupola EPS dome
    session.probePos = { x: 15.5, z: 16.0 };
    const cleanBefore = session.grid.getAreaCleanRatio(15.5, 16.0, 2.0);
    for (let i = 0; i < 15; i++) {
      session.step(1 / 30, { ...IDLE, scrubHeld: true, moveX: 0.4 });
    }
    expect(deflections).toBeGreaterThan(0);
    expect(session.grid.isEpsArmoredAt(15.5, 16.0)).toBe(true);
    expect(session.grid.getAreaCleanRatio(15.5, 16.0, 2.0)).toBeCloseTo(cleanBefore, 4);

    // Quick-tap Polymer Floss auto-aims & fractures the EPS dome
    session.probePos = { x: 13.0, z: 16.0 };
    session.flossCooldown = 0;
    session.step(1 / 30, { ...IDLE, fireFlossRequested: true });
    expect(crackedVia).toContain('floss');
    expect(session.grid.isEpsArmoredAt(15.5, 16.0)).toBe(false);

    // Now Sonic Bristles orbit around (15.5, 16.0) and restore the commensal site!
    for (let i = 0; i < 75; i++) {
      const ang = (i / 75) * Math.PI * 2;
      session.probePos = {
        x: 15.5 + Math.cos(ang) * 0.7,
        z: 16.0 + Math.sin(ang) * 0.7,
      };
      session.step(1 / 30, {
        ...IDLE,
        scrubHeld: true,
        moveX: -Math.sin(ang) * 0.5,
        moveZ: Math.cos(ang) * 0.5,
      });
    }
    expect(session.grid.getAreaCleanRatio(15.5, 16.0, 2.0)).toBeGreaterThan(0.85);
    expect(session.sites.find((s) => s.id === 'aurora_d0_2')?.restored).toBe(true);

    // Fluoride-Bicarb Surge wave cracks the District 2 fortress dome at (55.0, 16.0)
    expect(session.grid.isEpsArmoredAt(55.0, 16.0)).toBe(true);
    session.probePos = { x: 55.0, z: 16.0 };
    session.surgeMeter = 100;
    session.step(1 / 30, { ...IDLE, fireRinseRequested: true });
    expect(crackedVia).toContain('rinse');
    expect(session.grid.isEpsArmoredAt(55.0, 16.0)).toBe(false);
  });

  it('is fully clearable and unlocks the 1973 Skylab & 1978 Biofilm field note', () => {
    const { bus, saveSys, session } = makeSession(orbitalBiofilmDomeCartridge);
    let won = false;
    bus.on('mission:complete', ({ won: w, breakdown, worldId }) => {
      won = w;
      saveSys.recordMissionCompletion({
        mode: 'ARCADE',
        worldId,
        won: w,
        breakdown,
        historyNoteIds: orbitalBiofilmDomeCartridge.historyNoteIds,
      });
    });
    for (let z = 5.0; z <= 27.0; z += 1.0) session.grid.applyFlossSegment(2.5, z, 61.5, z, 0.75);
    session.step(1 / 60, IDLE);
    expect(won).toBe(true);
    expect(saveSys.getSave().unlockedHistoryNotes).toContain('1973_skylab_orbit');
  });
});

describe('Sprint 14: active Dive, beacon and Pulp Rescue guards across cross-tab erase', () => {
  const memoryStore = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  };
  const BREAKDOWN = {
    restorationPts: 500,
    techniquePts: 300,
    ecologyPts: 200,
    parTimePts: 200,
    totalScore: 1200,
    grade: 'S' as const,
    cleanlinessPct: 100,
    sitesRestored: 1,
    sitesTotal: 1,
    ionsEarned: 50,
    elapsedSec: 12,
  };

  it.each([false, true])('blocks stale beacon debit, Arcade clear and history notes after erase (fromErased=%s)', (fromErased) => {
    const store = memoryStore();
    const owner = new SaveSystem(new EventBus(), store);
    owner.load(1000);
    if (fromErased) owner.eraseSaveAndKeptCopies(1500);
    owner.getSave().pendingSupplyBeacons = 1;
    owner.save(owner.getSave(), 2000);

    const bus = new EventBus();
    const tabB = new SaveSystem(bus, store);
    tabB.load(2000);
    const guard = new ActiveStageGuard();
    const token = guard.begin(tabB, 2000);

    // Tab A erases and grants 2 fresh beacons on the new save.
    const fresh = owner.eraseSaveAndKeptCopies(3000);
    fresh.pendingSupplyBeacons = 2;
    owner.save(fresh, 3001);

    expect(consumeGuardedStageBeacon(guard, tabB, 3500)).toBe(false);
    expect(
      completeGuardedStageMission(
        {
          token,
          guard,
          saveSys: tabB,
          mode: 'ARCADE',
          worldId: 'world_1',
          won: true,
          breakdown: BREAKDOWN,
          historyNoteIds: plaqueCityCartridge.historyNoteIds,
          nowMs: 3600,
        },
        ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']
      )
    ).toBeNull();

    const stored = new SaveSystem(new EventBus(), store).load(4000);
    expect(stored.localEraseId).toBe(fresh.localEraseId);
    expect(stored.pendingSupplyBeacons).toBe(2);
    expect(stored.totalBrushStamps).toBe(0);
    expect(stored.fluorideIons).toBe(0);
    expect(stored.worlds.world_1.completed).toBe(false);
    expect(stored.unlockedHistoryNotes).toEqual(fresh.unlockedHistoryNotes);
  });

  it('blocks stale Pulp Rescue ions and companion mutation after erase', () => {
    const store = memoryStore();
    const owner = new SaveSystem(new EventBus(), store);
    owner.load(1000);
    const bus = new EventBus();
    const tabB = new SaveSystem(bus, store);
    tabB.load(1000);
    const guard = new ActiveStageGuard();
    const token = guard.begin(tabB, 1000);

    const fresh = owner.eraseSaveAndKeptCopies(2000);
    fresh.companion.pulpIntegrity = 40;
    owner.save(fresh, 2001);

    expect(
      completeGuardedStageMission(
        {
          token,
          guard,
          saveSys: tabB,
          mode: 'PULP_RESCUE',
          worldId: 'pulp_rescue',
          won: true,
          breakdown: BREAKDOWN,
          historyNoteIds: [],
          nowMs: 2500,
        },
        ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']
      )
    ).toBeNull();

    const stored = new SaveSystem(new EventBus(), store).load(3000);
    expect(stored.localEraseId).toBe(fresh.localEraseId);
    expect(stored.fluorideIons).toBe(0);
    expect(stored.companion.pulpIntegrity).toBe(40);
  });

  it('records one eligible clear on a fresh Dive and preserves an unrelated same-identity Profile edit', () => {
    const store = memoryStore();
    const owner = new SaveSystem(new EventBus(), store);
    owner.load(1000);
    const bus = new EventBus();
    const tabB = new SaveSystem(bus, store);
    tabB.load(1000);
    const guard = new ActiveStageGuard();
    const token = guard.begin(tabB, 1000);

    owner.getSave().playerProfile.displayName = 'SamePlayer';
    owner.save(owner.getSave(), 1500);

    const outcome = completeGuardedStageMission(
      {
        token,
        guard,
        saveSys: tabB,
        mode: 'ARCADE',
        worldId: 'world_1',
        won: true,
        breakdown: BREAKDOWN,
        historyNoteIds: plaqueCityCartridge.historyNoteIds,
        nowMs: 2000,
      },
      ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']
    );
    expect(outcome).not.toBeNull();
    const stored = new SaveSystem(new EventBus(), store).load(2500);
    expect(stored.playerProfile.displayName).toBe('SamePlayer');
    expect(stored.worlds.world_1.completed).toBe(true);
    expect(stored.totalBrushStamps).toBe(1);
    expect(stored.fluorideIons).toBe(50);
  });

  it('rejects a stale launch token after remount or cross-tab erase (protects Report launches and late completions)', () => {
    const store = memoryStore();
    const owner = new SaveSystem(new EventBus(), store);
    owner.load(1000);
    const bus = new EventBus();
    const tabB = new SaveSystem(bus, store);
    tabB.load(1000);
    const guard = new ActiveStageGuard();
    const oldToken = guard.begin(tabB, 1000);

    // Remounting mints a new token, invalidating the old launch token even on the same lineage.
    const nextToken = guard.begin(tabB, 1200);
    expect(guard.matchesToken(oldToken, tabB, 1200)).toBe(false);
    expect(guard.matchesToken(nextToken, tabB, 1200)).toBe(true);
    expect(
      completeGuardedStageMission(
        {
          token: oldToken,
          guard,
          saveSys: tabB,
          mode: 'ARCADE',
          worldId: 'world_1',
          won: true,
          breakdown: BREAKDOWN,
          historyNoteIds: plaqueCityCartridge.historyNoteIds,
          nowMs: 1300,
        },
        ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']
      )
    ).toBeNull();

    // After a cross-tab erase, the current Report token is also rejected before launching or completing.
    const fresh = owner.eraseSaveAndKeptCopies(2000);
    expect(guard.matchesToken(nextToken, tabB, 2100)).toBe(false);
    const stored = new SaveSystem(new EventBus(), store).load(2200);
    expect(stored.localEraseId).toBe(fresh.localEraseId);
    expect(stored.worlds.world_1.completed).toBe(false);
    expect(stored.worlds.world_2.completed).toBe(false);
  });
});
