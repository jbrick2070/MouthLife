// A deterministic bot that plays a stage to the end by stepping the real session, used to prove
// that every city and Pulp Rescue can be finished, and to pin what that costs (steps, care
// warnings, gum irritation). Test-only. Its twin is
// native-apple/Tests/MouthLifeCoreTests/Support/CompletionBot.swift: the same policy, step for
// step. The two sessions are twins but not bit-identical, so each edition pins its own numbers
// (tests/fixtures/controlBindings.json, session.holdBaseline).
//
// Policy, the same in both editions, at a fixed dt of 1/60 s:
// 1. Hunt intact sugar crystals first (they keep breeding cocci that dirty the enamel again).
//    Otherwise steer toward the nearest cell the brush can clean now (paintable, dirty, not
//    interdental, not under EPS armour, above its critical pH, not tender gum; refused cells are
//    never targets), plain enamel before the slow margin fissures, by walking distance over a
//    0.5 u lattice of positions HYDRA-1 fits in, with Capillary Tether-Zip edges through every
//    alley. Ties go to the lowest index. When the cell being brushed comes clean, the next is the
//    nearest cleanable cell within LOCAL_RADIUS of the brush, before a full replan. Dirty
//    interdental cells are reached by zipping through their alley, and dirty armoured cells by
//    flossing at them, once nothing the brush can clean is left in reach. The plan is redone every
//    REPLAN_STEPS steps, or sooner when the zip it waits on fires.
// 2. Floss when a target is in range: a planned zip from its mouth, an intact sugar crystal,
//    a mutans coccus or a biofilm bridge within reach, or an armoured cell it was sent to crack.
// 3. Surge whenever the meter is full.
// 4. Scan whenever it is off cooldown.
// The bot always steers at full speed while it has a target, so "moving" holds on every step it
// wants to brush; hold mode feeds scrubHeld = true exactly then. A run "completes" only when it is
// won: Pulp Rescue can also end by running out of time, which is a loss.

import { CELL_SIZE, CLEAN_THRESHOLD, CRITICAL_PH_FLUORAPATITE, CRITICAL_PH_HYDROXYAPATITE, FLOSS_LENGTH, FLOSS_ZIP_ENTRY_DIST, GUM_TENDER_THRESHOLD, PROBE_RADIUS, SURGE_MAX } from '../../src/config/gameConfig';
import { EventBus } from '../../src/engine/EventBus';
import { SaveSystem } from '../../src/engine/persistence/SaveSystem';
import { circleIntersectsAABB, tryStartCapillaryZip } from '../../src/engine/physics/CollisionSystem';
import { type SessionInputCommand, WorldSession } from '../../src/engine/sim/WorldSession';
import { CellFlag, type Vec2, type WorldCartridge } from '../../src/engine/types';

export const BOT_DT = 1 / 60;
const LATTICE = 0.5;
const REPLAN_STEPS = 10;
const BRUSH_REACH = 1.25; // a cell counts as reachable from a lattice node this close to it
const FLOSS_REACH = FLOSS_LENGTH - 0.6;
const ZIP_EDGE_COST = 4;
const ARRIVE = 0.3;
const LOCAL_RADIUS = 2; // after a cell comes clean, the next is picked this close to the brush

/** What the bot wants on one step; turned into a session command by the scrub mode under test. */
export interface BotIntent {
  moveX: number;
  moveZ: number;
  aimWorldPos: Vec2 | null;
  fireFloss: boolean;
  fireRinse: boolean;
  fireDisclose: boolean;
}

/** Turns the bot's intent into the session command; `session` is read-only context (the zip, the meter). */
export type BotCommandFor = (intent: BotIntent, session: WorldSession) => SessionInputCommand;

/**
 * Optional hooks (2.6a): `prepare` runs once the stage is loaded, before the first step (a targeted
 * state, event listeners); `afterStep` runs after each step with the number of steps taken.
 */
export interface BotHooks {
  prepare?(session: WorldSession, bus: EventBus): void;
  afterStep?(session: WorldSession, steps: number): void;
}

/** Hold mode: the scrub button is held exactly while the bot steers. */
export const holdCommand: BotCommandFor = (intent) => ({
  moveX: intent.moveX,
  moveZ: intent.moveZ,
  scrubHeld: intent.moveX !== 0 || intent.moveZ !== 0,
  aimWorldPos: intent.aimWorldPos,
  fireFlossRequested: intent.fireFloss,
  fireRinseRequested: intent.fireRinse,
  fireDiscloseRequested: intent.fireDisclose,
});

export interface BotRun {
  id: string;
  won: boolean;
  steps: number;
  careBonus: number;
  careWarnings: number;
  gumIrritationTotal: number;
  cleanPct: number;
}

interface ZipEdge { from: number; to: number; exit: Vec2 }

export function runCompletionBot(
  cart: WorldCartridge,
  mode: 'ARCADE' | 'PULP_RESCUE',
  commandFor: BotCommandFor,
  maxSteps: number,
  hooks: BotHooks = {},
): BotRun {
  const bus = new EventBus();
  const saveSys = new SaveSystem(bus);
  const save = saveSys.load(1_700_000_000_000);
  const session = new WorldSession(bus);
  let won: boolean | null = null;
  bus.on('mission:complete', (e) => {
    won = e.won;
  });
  session.loadCartridge(cart, save, mode);
  hooks.prepare?.(session, bus);

  // Lattice of positions HYDRA-1 fits in (the walls the session collides with, gum included).
  const nx = Math.floor(cart.worldWidth / LATTICE);
  const nz = Math.floor(cart.worldDepth / LATTICE);
  const nodeX = (n: number) => ((n % nx) + 0.5) * LATTICE;
  const nodeZ = (n: number) => (Math.floor(n / nx) + 0.5) * LATTICE;
  const walls = session.allCollisionWalls;
  const walkable = new Uint8Array(nx * nz);
  for (let n = 0; n < nx * nz; n++) {
    const x = nodeX(n);
    const z = nodeZ(n);
    if (x < PROBE_RADIUS || z < PROBE_RADIUS || x > cart.worldWidth - PROBE_RADIUS || z > cart.worldDepth - PROBE_RADIUS) continue;
    let free = true;
    for (const w of walls) {
      if (circleIntersectsAABB(x, z, PROBE_RADIUS, w)) { free = false; break; }
    }
    if (free) walkable[n] = 1;
  }
  const nearestNode = (x: number, z: number, maxDist: number): number => {
    const cx = Math.floor(x / LATTICE);
    const cz = Math.floor(z / LATTICE);
    const rings = Math.ceil(maxDist / LATTICE) + 1;
    let best = -1;
    let bestD = maxDist * maxDist;
    for (let dz = -rings; dz <= rings; dz++) {
      for (let dx = -rings; dx <= rings; dx++) {
        const ix = cx + dx;
        const iz = cz + dz;
        if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
        const n = iz * nx + ix;
        if (!walkable[n]) continue;
        const d = (nodeX(n) - x) ** 2 + (nodeZ(n) - z) ** 2;
        if (d < bestD || (d === bestD && n < best)) { bestD = d; best = n; }
      }
    }
    return best;
  };

  // Zip edges: from every walkable node the session would start a zip from, to the exit's node.
  const zipEdges: ZipEdge[] = [];
  const zipsFrom: number[][] = Array.from({ length: nx * nz }, () => []);
  const alleyMouths: number[][] = cart.interdentalAlleys.map(() => []); // zip edge indices per alley
  cart.interdentalAlleys.forEach((alley, ai) => {
    for (const [entry, exit] of [[alley.endpointA, alley.endpointB], [alley.endpointB, alley.endpointA]] as const) {
      const to = nearestNode(exit.x, exit.z, 1.5);
      if (to < 0) continue;
      for (let n = 0; n < nx * nz; n++) {
        if (!walkable[n]) continue;
        const x = nodeX(n);
        const z = nodeZ(n);
        if (Math.hypot(x - entry.x, z - entry.z) > FLOSS_ZIP_ENTRY_DIST - 0.2) continue;
        const start = tryStartCapillaryZip({ x, z }, { x: exit.x - x, z: exit.z - z }, cart.interdentalAlleys, cart.wallBoxes);
        if (!start || start.alley.id !== alley.id) continue;
        const e = zipEdges.length;
        zipEdges.push({ from: n, to, exit: { x: exit.x, z: exit.z } });
        zipsFrom[n].push(e);
        alleyMouths[ai].push(e);
      }
    }
  });

  // Each grid cell's lattice node for the brush, and each interdental cell's alley.
  const grid = session.grid;
  const cellCount = grid.gridW * grid.gridH;
  const cellNode = new Int32Array(cellCount).fill(-1);
  const cellAlley = new Int32Array(cellCount).fill(-1);
  for (let c = 0; c < cellCount; c++) {
    const f = grid.flags[c];
    if ((f & CellFlag.PAINTABLE) === 0) continue;
    const x = ((c % grid.gridW) + 0.5) * CELL_SIZE;
    const z = (Math.floor(c / grid.gridW) + 0.5) * CELL_SIZE;
    cellNode[c] = nearestNode(x, z, BRUSH_REACH);
    if ((f & CellFlag.INTERDENTAL) !== 0) {
      let best = -1;
      let bestD = Infinity;
      cart.interdentalAlleys.forEach((a, ai) => {
        const d = distToSegment(x, z, a.endpointA, a.endpointB);
        if (d < bestD) { bestD = d; best = ai; }
      });
      cellAlley[c] = best;
    }
  }

  const dist = new Int32Array(nx * nz);
  const parent = new Int32Array(nx * nz); // node index, or -(edge + 2) for a zip edge
  // Breadth-first with zip edges of fixed cost (a bucket queue keeps it exact and deterministic).
  const plan = (startNode: number) => {
    dist.fill(-1);
    parent.fill(-1);
    const buckets: number[][] = [];
    const push = (n: number, d: number, p: number) => {
      if (dist[n] !== -1 && dist[n] <= d) return;
      dist[n] = d;
      parent[n] = p;
      (buckets[d] ??= []).push(n);
    };
    push(startNode, 0, -1);
    for (let d = 0; d < buckets.length; d++) {
      const b = buckets[d];
      if (!b) continue;
      for (let i = 0; i < b.length; i++) {
        const n = b[i];
        if (dist[n] !== d) continue;
        const ix = n % nx;
        const iz = Math.floor(n / nx);
        if (ix + 1 < nx && walkable[n + 1]) push(n + 1, d + 1, n);
        if (ix > 0 && walkable[n - 1]) push(n - 1, d + 1, n);
        if (iz + 1 < nz && walkable[n + nx]) push(n + nx, d + 1, n);
        if (iz > 0 && walkable[n - nx]) push(n - nx, d + 1, n);
        for (const e of zipsFrom[n]) push(zipEdges[e].to, d + ZIP_EDGE_COST, -(e + 2));
      }
    }
  };

  const cleanableNow = (c: number): boolean => {
    const f = grid.flags[c];
    if ((f & CellFlag.PAINTABLE) === 0 || (f & (CellFlag.INTERDENTAL | CellFlag.EPS_ARMOR)) !== 0) return false;
    if (grid.density[c] <= CLEAN_THRESHOLD) return false;
    const critical = (f & CellFlag.FLUORIDE_SEALED) !== 0 ? CRITICAL_PH_FLUORAPATITE : CRITICAL_PH_HYDROXYAPATITE;
    if (session.chemistry.getCellPh(c) < critical) return false;
    if ((f & CellFlag.SULCUS) !== 0 && session.getSulcusIrritationRate() > 0 && session.chemistry.getGumIrritationCell(c) >= GUM_TENDER_THRESHOLD) return false;
    return true;
  };
  const districtOpen = (c: number): boolean => {
    const di = grid.districtIdxMap[c];
    if (mode === 'PULP_RESCUE') return true;
    return di >= 0 && !session.sealedDistricts[di];
  };

  // The current plan.
  type Goal = { kind: 'crystal'; pos: Vec2 } | { kind: 'brush'; cell: number } | { kind: 'zip'; edge: number } | { kind: 'crack'; cell: number } | null;
  let goal: Goal = null;
  let path: number[] = []; // nodes from the probe's node to the goal's node; a zip is entered as its edge
  let pathZip = -1; // zip edge the path waits on at its end (-1 none)

  const choose = (startNode: number) => {
    plan(startNode);
    goal = null;
    let bestCost = Infinity;
    let bestNode = -1;
    // 0. smash a sugar crystal first: they keep breeding cocci that dirty the enamel again
    for (const cr of session.sucroseCrystals) {
      if (!cr.intact) continue;
      const n = nearestNode(cr.pos.x, cr.pos.z, FLOSS_REACH - 1);
      if (n < 0 || dist[n] < 0 || dist[n] >= bestCost) continue;
      bestCost = dist[n];
      bestNode = n;
      goal = { kind: 'crystal', pos: cr.pos };
    }
    // 1. brush: plain enamel first, then the slow margin fissures
    for (const margins of [false, true]) {
      if (goal) break;
      for (let c = 0; c < cellCount; c++) {
        const n = cellNode[c];
        if (n < 0 || dist[n] < 0 || dist[n] >= bestCost) continue;
        if (((grid.flags[c] & CellFlag.MARGIN_FISSURE) !== 0) !== margins) continue;
        if (!districtOpen(c) || !cleanableNow(c)) continue;
        bestCost = dist[n];
        bestNode = n;
        goal = { kind: 'brush', cell: c };
      }
    }
    if (!goal) {
      // 2. zip through an alley holding dirty interdental cells
      const dirtyAlley = new Uint8Array(cart.interdentalAlleys.length);
      for (let c = 0; c < cellCount; c++) {
        if (cellAlley[c] >= 0 && grid.density[c] > CLEAN_THRESHOLD && districtOpen(c)) dirtyAlley[cellAlley[c]] = 1;
      }
      for (let ai = 0; ai < dirtyAlley.length; ai++) {
        if (!dirtyAlley[ai]) continue;
        for (const e of alleyMouths[ai]) {
          const n = zipEdges[e].from;
          if (dist[n] < 0 || dist[n] >= bestCost) continue;
          bestCost = dist[n];
          bestNode = n;
          goal = { kind: 'zip', edge: e };
        }
      }
    }
    if (!goal) {
      // 3. crack armour: a reachable node within floss reach of a dirty armoured cell
      for (let c = 0; c < cellCount; c++) {
        const f = grid.flags[c];
        if ((f & CellFlag.EPS_ARMOR) === 0 || !districtOpen(c)) continue;
        const x = ((c % grid.gridW) + 0.5) * CELL_SIZE;
        const z = (Math.floor(c / grid.gridW) + 0.5) * CELL_SIZE;
        const n = nearestNode(x, z, FLOSS_REACH);
        if (n < 0 || dist[n] < 0 || dist[n] >= bestCost) continue;
        bestCost = dist[n];
        bestNode = n;
        goal = { kind: 'crack', cell: c };
      }
    }
    path = [];
    pathZip = goal && goal.kind === 'zip' ? goal.edge : -1;
    if (bestNode < 0) return;
    // Walk parents back to the start; stop at the first zip so the bot zips, then replans.
    const rev: number[] = [];
    let n = bestNode;
    while (n !== startNode && n >= 0) {
      const p = parent[n];
      if (p <= -2) {
        const e = -p - 2;
        rev.length = 0;
        pathZip = e;
        n = zipEdges[e].from;
        continue;
      }
      rev.push(n);
      n = p;
    }
    path = rev.reverse();
  };

  // The nearest brushable cell within LOCAL_RADIUS of a point (plain enamel before margins).
  const nearestLocalCell = (x: number, z: number): number => {
    const r = Math.ceil(LOCAL_RADIUS / CELL_SIZE);
    const gx0 = Math.floor(x / CELL_SIZE);
    const gz0 = Math.floor(z / CELL_SIZE);
    for (const margins of [false, true]) {
      let best = -1;
      let bestD = LOCAL_RADIUS * LOCAL_RADIUS;
      for (let gz = Math.max(0, gz0 - r); gz <= Math.min(grid.gridH - 1, gz0 + r); gz++) {
        for (let gx = Math.max(0, gx0 - r); gx <= Math.min(grid.gridW - 1, gx0 + r); gx++) {
          const c = gz * grid.gridW + gx;
          if (cellNode[c] < 0) continue;
          if (((grid.flags[c] & CellFlag.MARGIN_FISSURE) !== 0) !== margins) continue;
          if (!districtOpen(c) || !cleanableNow(c)) continue;
          const d = ((gx + 0.5) * CELL_SIZE - x) ** 2 + ((gz + 0.5) * CELL_SIZE - z) ** 2;
          if (d < bestD) { bestD = d; best = c; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  };

  const cellPos = (c: number): Vec2 => ({ x: ((c % grid.gridW) + 0.5) * CELL_SIZE, z: (Math.floor(c / grid.gridW) + 0.5) * CELL_SIZE });

  let steps = 0;
  let lastMoveX = 1;
  let lastMoveZ = 0;
  while (won === null && steps < maxSteps) {
    const p = session.probePos;
    const intent: BotIntent = { moveX: 0, moveZ: 0, aimWorldPos: null, fireFloss: false, fireRinse: false, fireDisclose: false };
    if (!session.probeZip) {
      if (steps % REPLAN_STEPS === 0 || goal === null) {
        const start = nearestNode(p.x, p.z, 3);
        if (start >= 0) choose(start);
      }
      // The cell being brushed came clean: take the nearest one around the brush, or replan.
      if (goal && goal.kind === 'brush' && path.length === 0 && !cleanableNow(goal.cell)) {
        const near = nearestLocalCell(p.x, p.z);
        if (near >= 0) {
          goal = { kind: 'brush', cell: near };
        } else {
          const start = nearestNode(p.x, p.z, 3);
          if (start >= 0) choose(start);
        }
      }
      // Drop the path nodes already reached.
      while (path.length > 0 && Math.hypot(nodeX(path[0]) - p.x, nodeZ(path[0]) - p.z) <= ARRIVE) path.shift();
      let target: Vec2 | null = null;
      if (path.length > 0) {
        target = { x: nodeX(path[0]), z: nodeZ(path[0]) };
      } else if (pathZip >= 0) {
        // At the zip's mouth: floss toward the exit.
        const e = zipEdges[pathZip];
        const fx = nodeX(e.from);
        const fz = nodeZ(e.from);
        if (Math.hypot(fx - p.x, fz - p.z) > ARRIVE) {
          target = { x: fx, z: fz };
        } else if (session.flossCooldown <= 0) {
          intent.fireFloss = true;
          intent.aimWorldPos = e.exit;
          goal = null;
          pathZip = -1;
        }
      } else {
        const g = goal as Goal; // set inside choose(), which TypeScript's narrowing cannot see
        if (g && g.kind === 'brush') {
          target = cellPos(g.cell);
        } else if (g && g.kind === 'crystal') {
          target = g.pos;
        } else if (g && g.kind === 'crack' && session.flossCooldown <= 0) {
          intent.fireFloss = true;
          intent.aimWorldPos = cellPos(g.cell);
          goal = null;
        }
      }
      if (target) {
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const len = Math.hypot(dx, dz);
        if (len > 1e-6) {
          lastMoveX = dx / len;
          lastMoveZ = dz / len;
        }
        intent.moveX = lastMoveX;
        intent.moveZ = lastMoveZ;
      }
      // Floss a crystal, coccus or bridge in reach (never while waiting on a zip or cracking).
      if (!intent.fireFloss && session.flossCooldown <= 0 && pathZip < 0) {
        const t = flossTargetInReach(session, p);
        if (t) {
          intent.fireFloss = true;
          intent.aimWorldPos = t;
        }
      }
    }
    intent.fireRinse = session.surgeMeter >= SURGE_MAX;
    intent.fireDisclose = session.discloseCooldown <= 0;
    session.step(BOT_DT, commandFor(intent, session));
    steps++;
    hooks.afterStep?.(session, steps);
  }

  const breakdown = session.scoring.evaluateBreakdown({
    worldCleanRatio: grid.getWorldCleanRatio(),
    sitesTotal: session.sites.length,
    elapsedSec: session.getElapsedSec(),
    parTimeSec: cart.parTimeSec,
  });
  let gum = 0;
  for (let i = 0; i < session.chemistry.gumIrritation.length; i++) gum += session.chemistry.gumIrritation[i];
  return {
    id: cart.id,
    won: won === true,
    steps,
    careBonus: Math.max(0, 250 - session.scoring.careWarningCount * 25), // ScoringEngine's care rule
    careWarnings: session.scoring.careWarningCount,
    gumIrritationTotal: Math.round(gum * 1000) / 1000,
    cleanPct: breakdown.cleanlinessPct,
  };
}

function flossTargetInReach(session: WorldSession, p: Vec2): Vec2 | null {
  let best: Vec2 | null = null;
  let bestD = FLOSS_REACH;
  for (const c of session.sucroseCrystals) {
    if (!c.intact) continue;
    const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
    if (d < bestD && d > 0.1) { bestD = d; best = c.pos; }
  }
  for (const m of session.mutans) {
    const d = Math.hypot(m.pos.x - p.x, m.pos.z - p.z);
    if (d < bestD && d > 0.1) { bestD = d; best = m.pos; }
  }
  for (const b of session.bridges) {
    if (!b.intact) continue;
    const m = { x: (b.a.x + b.b.x) * 0.5, z: (b.a.z + b.b.z) * 0.5 };
    const d = Math.hypot(m.x - p.x, m.z - p.z);
    if (d < bestD && d > 0.1) { bestD = d; best = m; }
  }
  return best;
}

function distToSegment(x: number, z: number, a: Vec2, b: Vec2): number {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / l2)) : 0;
  return Math.hypot(x - (a.x + vx * t), z - (a.z + vz * t));
}
