// A scripted driver for HYDRA-1, shared by the sim-level test (tests/questDrive.test.ts) and the
// browser smoke script (scripts/quest/smoke.mjs), so both drive the same route through the same input
// mapping: a lawnmower sweep of one zone with the brush on, then each of its helper spots. It only
// decides where the stick points; the game's own input mapping turns that into a move.

/**
 * Waypoints sweeping a zone's playable box in rows (west-east and back), `spacing` apart and `margin`
 * in from its edges, then the zone's helper spots. Cartridge units.
 */
export function zoneRoute(cartridge, zone, { spacing = 1.2, margin = 0.6 } = {}) {
  const d = cartridge.districts[zone].bounds;
  const box = cartridge.playableMaskBoxes.find((b) => b.minX < d.maxX && b.maxX > d.minX) ?? d;
  const minX = Math.max(d.minX, box.minX) + margin;
  const maxX = Math.min(d.maxX, box.maxX) - margin;
  const minZ = Math.max(d.minZ, box.minZ) + margin;
  const maxZ = Math.min(d.maxZ, box.maxZ) - margin;
  const route = [];
  let east = true;
  for (let z = minZ; z <= maxZ + 1e-6; z += spacing) {
    route.push(east ? { x: minX, z } : { x: maxX, z }, east ? { x: maxX, z } : { x: minX, z });
    east = !east;
  }
  for (const s of cartridge.commensalSiteSpawns.filter((s) => s.districtIdx === zone)) route.push({ x: s.pos.x, z: s.pos.z });
  return route;
}

/**
 * The stick for heading from `probe` toward `target` when forward (stick up) is `forward` (a unit
 * x/z bearing from the head to the board): the inverse of the game's mapStick. Full deflection.
 */
export function stickToward(probe, target, forward = { x: 0, z: -1 }) {
  const dx = target.x - probe.x;
  const dz = target.z - probe.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  // mapStick: move = right * sx + forward * (-sy), right = (-forward.z, forward.x).
  const rx = -forward.z;
  const rz = forward.x;
  return { x: ux * rx + uz * rz, y: -(ux * forward.x + uz * forward.z) };
}

/** Follows a route: returns the stick for this moment and advances past waypoints it has reached. */
export class RouteFollower {
  constructor(route, { reach = 0.45, loop = true, patience = 300 } = {}) {
    this.route = route;
    this.reach = reach;
    this.loop = loop;
    /** Calls spent on one waypoint before giving it up (a wall in the way). */
    this.patience = patience;
    this.i = 0;
    this.laps = 0;
    this.tries = 0;
  }

  stick(probe, forward) {
    if (this.i >= this.route.length) {
      if (!this.loop) return { x: 0, y: 0 };
      this.i = 0;
      this.laps++;
    }
    const target = this.route[this.i];
    if (Math.hypot(target.x - probe.x, target.z - probe.z) < this.reach || ++this.tries > this.patience) {
      this.i++;
      this.tries = 0;
      return this.stick(probe, forward);
    }
    return stickToward(probe, target, forward);
  }
}

/**
 * The dirtiest spot of a zone: the centre of the disc (radius `radius`) holding the most plaque, from
 * a density grid (`density[gz * gridW + gx]`, cells `cellSize` across), kept `margin` inside the zone's
 * playable box so HYDRA-1 can reach it. Null when the zone is clean.
 */
export function dirtiestSpot(cartridge, zone, density, gridW, gridH, cellSize, { radius = 1.25, margin = 0.7 } = {}) {
  const d = cartridge.districts[zone].bounds;
  const box = cartridge.playableMaskBoxes.find((b) => b.minX < d.maxX && b.maxX > d.minX) ?? d;
  const lo = { x: Math.max(d.minX, box.minX) + margin, z: Math.max(d.minZ, box.minZ) + margin };
  const hi = { x: Math.min(d.maxX, box.maxX) - margin, z: Math.min(d.maxZ, box.maxZ) - margin };
  const r = Math.ceil(radius / cellSize);
  let best = null;
  let bestSum = 0.5;
  for (let gz = Math.floor(lo.z / cellSize); gz <= Math.ceil(hi.z / cellSize); gz += 2) {
    for (let gx = Math.floor(lo.x / cellSize); gx <= Math.ceil(hi.x / cellSize); gx += 2) {
      let sum = 0;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = gx + dx;
          const z = gz + dz;
          if (x < 0 || z < 0 || x >= gridW || z >= gridH || dx * dx + dz * dz > r * r) continue;
          const wx = (x + 0.5) * cellSize;
          const wz = (z + 0.5) * cellSize;
          if (wx < d.minX || wx > d.maxX || wz < d.minZ || wz > d.maxZ) continue;
          sum += density[z * gridW + x];
        }
      }
      if (sum > bestSum) {
        bestSum = sum;
        best = { x: Math.min(hi.x, Math.max(lo.x, (gx + 0.5) * cellSize)), z: Math.min(hi.z, Math.max(lo.z, (gz + 0.5) * cellSize)) };
      }
    }
  }
  return best;
}

/**
 * Sweeps a zone until it seals: one lawnmower lap (zoneRoute), then on to the dirtiest spot left, again
 * and again. `grid()` gives the current density grid ({ density, gridW, gridH, cellSize }) when asked.
 */
export class ZoneSweeper {
  constructor(cartridge, zone, grid, options = {}) {
    this.cartridge = cartridge;
    this.zone = zone;
    this.grid = grid;
    this.lap = new RouteFollower(zoneRoute(cartridge, zone, options), { loop: false });
    this.target = null;
    this.tries = 0;
  }

  stick(probe, forward) {
    if (this.lap.i < this.lap.route.length) return this.lap.stick(probe, forward);
    if (!this.target || Math.hypot(this.target.x - probe.x, this.target.z - probe.z) < 0.6 || ++this.tries > 240) {
      const g = this.grid();
      this.target = dirtiestSpot(this.cartridge, this.zone, g.density, g.gridW, g.gridH, g.cellSize);
      this.tries = 0;
      if (!this.target) return { x: 0, y: 0 };
    }
    return stickToward(probe, this.target, forward);
  }
}
