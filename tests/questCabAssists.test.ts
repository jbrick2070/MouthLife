// The cab's help at the gaps between teeth (cabAssists.ts), driven the way main.ts drives it: the prompt
// worked out 10 times a second, the command shaped every step, and the real WorldSession making every move.

import { describe, expect, it } from 'vitest';
import { FLOSS_ZIP_ASSIST_ENTRY_DIST, PROBE_KNOCKBACK_SEC, PROBE_MOVE_SPEED, PROBE_RADIUS } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession, type SessionInputCommand } from '../src/engine/sim/WorldSession';
import type { InterdentalAlleyDef, Vec2, WorldCartridge } from '../src/engine/types';
import { CabAssists } from '../src/quest/cockpit/cabAssists';
import { solidCabWalls } from '../src/quest/cockpit/cabWalls';
import { zipGuidanceFor, ZIP_GLIDE_MAX_DIST } from '../src/quest/cockpit/unwedge';
import { ZIP_GLIDE_TIMEOUT_SEC, ZipApproachAssist } from '../src/quest/cockpit/zipApproach';
import { CAB_RAMP_UP_SEC, CAB_SPEED_MPS, driveMagnitude } from '../src/quest/input/mapping';
import { CityWayfinder } from '../src/quest/nav/wayfinding';
import { CAB_METRES_PER_UNIT } from '../src/quest/rig';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const DT = 1 / 60;
const LEVELS = Object.values(PLAYABLE_CARTRIDGES);
const GENTLE = driveMagnitude(CAB_SPEED_MPS.gentle, CAB_METRES_PER_UNIT);

class Cab {
  readonly session = new WorldSession(new EventBus());
  readonly assists = new CabAssists();
  heading = 0;
  aim: Vec2 | null = null;
  maxMove = GENTLE;
  rampLevel = 1;
  knockedBack = false;
  private sinceGuidance = 1;

  constructor(readonly cartridge: WorldCartridge, readonly assisted = true) {
    this.session.loadCartridge(cartridge, createDefaultSave(), cartridge.id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE');
    this.session.setRunning(true);
    this.assists.mount(cartridge, solidCabWalls(cartridge));
  }

  place(x: number, z: number): void {
    this.session.probePos.x = x;
    this.session.probePos.z = z;
    this.session.probeZip = null;
    this.session.flossCooldown = 0;
    this.assists.reset();
    this.sinceGuidance = 1;
  }

  step(moveX: number, moveZ: number, pressA = false): void {
    const s = this.session;
    s.mutans.length = 0;
    this.sinceGuidance += DT;
    if (this.sinceGuidance >= 0.1) {
      this.sinceGuidance = 0;
      this.assists.refreshGuidance(s, this.heading, this.knockedBack);
    }
    let cmd: SessionInputCommand = { moveX, moveZ, scrubHeld: false, aimWorldPos: null, fireFlossRequested: pressA, fireRinseRequested: false, fireDiscloseRequested: false };
    if (this.assisted) {
      cmd = this.assists.shape(cmd, { session: s, headingRad: this.heading, aim: this.aim, maxMove: this.maxMove, rampLevel: this.rampLevel, knockedBack: this.knockedBack, dt: DT });
    }
    s.step(DT, cmd);
  }
}

/** A gap's mouth as the player meets it: where it is, and the way through. */
function mouthsOf(c: WorldCartridge): Array<{ alley: InterdentalAlleyDef; at: Vec2; to: Vec2; ux: number; uz: number }> {
  return c.interdentalAlleys.flatMap((alley) =>
    [[alley.endpointA, alley.endpointB], [alley.endpointB, alley.endpointA]].map(([at, to]) => {
      const len = Math.hypot(to.x - at.x, to.z - at.z);
      return { alley, at, to, ux: (to.x - at.x) / len, uz: (to.z - at.z) / len };
    }),
  );
}

/** Whether HYDRA-1 fits at a point with room to spare. */
function free(c: WorldCartridge, x: number, z: number, room = 0.02): boolean {
  return solidCabWalls(c).every((w) => Math.hypot(x - Math.max(w.minX, Math.min(x, w.maxX)), z - Math.max(w.minZ, Math.min(z, w.maxZ))) >= PROBE_RADIUS + room);
}

describe('pushing at walls and gap mouths', () => {
  it('never shakes the cab: a held stick reverses her at most twice, at every mouth and outer corner of every level', () => {
    let holds = 0;
    for (const c of LEVELS) {
      const starts: Array<{ x: number; z: number; angles: number[] }> = [];
      for (const m of mouthsOf(c).slice(0, 3)) {
        const into = Math.atan2(m.uz, m.ux);
        for (const side of [-0.9, 0, 0.9]) {
          const x = m.at.x - m.ux * 0.6 - m.uz * side;
          const z = m.at.z - m.uz * 0.6 + m.ux * side;
          if (free(c, x, z)) starts.push({ x, z, angles: [-70, -45, -30, -15, 0, 15, 30, 45, 70].map((d) => into + (d * Math.PI) / 180) });
        }
      }
      for (const [cx, cz, deg] of [[0, 0, 225], [1, 0, 315], [0, 1, 135], [1, 1, 45]]) {
        // The outer corners: from the middle of the level's end, straight into the corner.
        const x = cx ? c.worldWidth - 6 : 6;
        const z = cz ? c.worldDepth - 8 : 8;
        if (free(c, x, z)) starts.push({ x, z, angles: [-25, 0, 25].map((d) => ((deg + d) * Math.PI) / 180) });
      }
      const cab = new Cab(c);
      for (const s of starts) {
        for (const a of s.angles) {
          for (const mag of holds % 2 ? [GENTLE] : [GENTLE, 1]) {
            cab.place(s.x, s.z);
            cab.heading = a;
            let px = s.x;
            let pz = s.z;
            let lx = 0;
            let lz = 0;
            let reversals = 0;
            for (let i = 0; i < 120; i++) {
              cab.step(Math.cos(a) * mag, Math.sin(a) * mag);
              const { x, z } = cab.session.probePos;
              const dx = x - px;
              const dz = z - pz;
              if (Math.hypot(dx, dz) > 2e-3) {
                if (dx * lx + dz * lz < 0) reversals++;
                lx = dx;
                lz = dz;
              }
              px = x;
              pz = z;
            }
            expect(reversals, `${c.id} from (${s.x.toFixed(2)}, ${s.z.toFixed(2)}) stick ${((a * 180) / Math.PI).toFixed(0)} deg at ${mag.toFixed(2)}`).toBeLessThanOrEqual(2);
            holds++;
          }
        }
      }
    }
    expect(holds).toBeGreaterThan(500);
  }, 60_000);

  it('takes a diagonal push out of the notch and past the gap, where the raw stick stays stuck', () => {
    for (const c of LEVELS) {
      for (const m of mouthsOf(c).filter((m) => m.alley.width < PROBE_RADIUS * 2).slice(0, 4)) {
        // Driven straight in first, so she sits in the notch.
        const into = Math.atan2(m.uz, m.ux);
        for (const side of [-1, 1]) {
          const a = into + (side * 30 * Math.PI) / 180;
          const travel = (assisted: boolean) => {
            const cab = new Cab(c, assisted);
            cab.place(m.at.x - m.ux * 0.8, m.at.z - m.uz * 0.8);
            cab.heading = into;
            for (let i = 0; i < 40; i++) cab.step(m.ux * GENTLE, m.uz * GENTLE);
            for (let i = 0; i < 90; i++) cab.step(Math.cos(a) * GENTLE, Math.sin(a) * GENTLE);
            const p = cab.session.probePos;
            return Math.abs(-(p.x - m.at.x) * m.uz + (p.z - m.at.z) * m.ux);
          };
          expect(travel(false), `${c.id} raw`).toBeLessThan(0.3);
          expect(travel(true), `${c.id} ${m.alley.id} helped`).toBeGreaterThan(1.0);
        }
      }
    }
  }, 30_000);

  it('leaves a push straight at the gap alone (she waits at the mouth), and every push away from a mouth', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const m = mouthsOf(c)[0];
    const cab = new Cab(c);
    cab.place(m.at.x - m.ux * 0.8, m.at.z - m.uz * 0.8);
    for (let i = 0; i < 60; i++) cab.step(m.ux * 0.5, m.uz * 0.5);
    const rest = { ...cab.session.probePos };
    for (let i = 0; i < 60; i++) cab.step(m.ux * 0.5, m.uz * 0.5);
    expect(Math.hypot(cab.session.probePos.x - rest.x, cab.session.probePos.z - rest.z)).toBeLessThan(1e-3);
    expect(Math.hypot(rest.x - m.at.x, rest.z - m.at.z)).toBeLessThan(0.6);

    const own: SessionInputCommand = { moveX: 0.4, moveZ: 0.2, scrubHeld: false, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };
    cab.place(20, 16);
    cab.assists.refreshGuidance(cab.session, 0, false);
    expect(cab.assists.shape(own, { session: cab.session, headingRad: 0, aim: null, maxMove: 0.5, rampLevel: 1, knockedBack: false, dt: DT })).toBe(own);
  });
});

describe('the Press-A prompt and the glide', () => {
  /** Poses in front of a mouth: `back` units out from it and `side` along the wall. */
  const pose = (m: ReturnType<typeof mouthsOf>[number], back: number, side: number) => ({ x: m.at.x - m.ux * back - m.uz * side, z: m.at.z - m.uz * back + m.ux * side });

  it('zips whenever the dash says to press A, in every level, whichever way the stick is held and at every speed', () => {
    const seen = { ready: 0, glide: 0 };
    for (const c of LEVELS) {
      const cab = new Cab(c);
      for (const m of mouthsOf(c).slice(0, 4)) {
        const facing = Math.atan2(m.uz, m.ux);
        for (const [back, side] of [[1.0, 0], [1.9, 0.7], [2.15, 0], [2.6, 0.3], [3.0, -0.8], [3.6, 0]]) {
          const p = pose(m, back, side);
          if (!free(c, p.x, p.z)) continue;
          for (const turn of [0, 40, 180]) {
            for (const stick of [null, 0, 90, 180, 270]) {
              for (const tier of ['gentle', 'full'] as const) {
                cab.maxMove = driveMagnitude(CAB_SPEED_MPS[tier], CAB_METRES_PER_UNIT);
                cab.rampLevel = stick === null ? 0 : 1;
                cab.place(p.x, p.z);
                cab.heading = facing + (turn * Math.PI) / 180;
                const g = cab.assists.refreshGuidance(cab.session, cab.heading, false);
                if (g?.kind !== 'ready' && g?.kind !== 'glide') continue;
                expect(g.prompt).toContain('Press A');
                seen[g.kind]++;
                const a = stick === null ? 0 : cab.heading + (stick * Math.PI) / 180;
                const mag = stick === null ? 0 : cab.maxMove;
                cab.step(Math.cos(a) * mag, Math.sin(a) * mag, true);
                for (let i = 0; i < 90 && !cab.session.probeZip; i++) cab.step(Math.cos(a) * mag, Math.sin(a) * mag);
                expect(cab.session.probeZip, `${c.id} ${m.alley.id} ${g.kind} back ${back} side ${side} turned ${turn} stick ${stick} ${tier}`).not.toBeNull();
              }
            }
          }
        }
      }
    }
    expect(seen.ready).toBeGreaterThan(200);
    expect(seen.glide).toBeGreaterThan(200);
  }, 60_000);

  it('says the same thing facing away inside the zip range (A zips there too), and nothing during a knock-back', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const m = mouthsOf(c)[0];
    const at = (back: number, turnDeg: number, cooldown = 0, knocked = false) =>
      zipGuidanceFor(pose(m, back, 0), Math.atan2(m.uz, m.ux) + (turnDeg * Math.PI) / 180, c.interdentalAlleys, solidCabWalls(c), cooldown, false, knocked);
    expect(at(FLOSS_ZIP_ASSIST_ENTRY_DIST - 0.05, 0)?.kind).toBe('ready');
    expect(at(FLOSS_ZIP_ASSIST_ENTRY_DIST - 0.05, 180)?.kind).toBe('ready');
    expect(at(2.5, 0)?.kind).toBe('glide');
    expect(at(2.5, 180)?.kind).toBe('approach');
    expect(at(2.5, 180)?.prompt).not.toContain('Press A');
    expect(at(ZIP_GLIDE_MAX_DIST + 0.1, 0)).toBeNull();
    expect(at(2.0, 0, 0.2)?.kind).toBe('recharge');
    expect(at(2.5, 0, 0.2)?.kind).toBe('recharge');
    expect(at(2.0, 0, 0, true)).toBeNull();
  });

  it('drives at the speed the player chose, from the same start ramp as the stick', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const m = mouthsOf(c)[0];
    for (const tier of ['gentle', 'cruise', 'full'] as const) {
      const cab = new Cab(c);
      cab.maxMove = driveMagnitude(CAB_SPEED_MPS[tier], CAB_METRES_PER_UNIT);
      cab.rampLevel = 0;
      const p = pose(m, 3.6, 0);
      cab.place(p.x, p.z);
      cab.heading = Math.atan2(m.uz, m.ux);
      const speeds: number[] = [];
      let before = { ...cab.session.probePos };
      cab.step(0, 0, true);
      while (cab.assists.gliding && speeds.length < 200) {
        const now = cab.session.probePos;
        speeds.push(Math.hypot(now.x - before.x, now.z - before.z) / DT);
        before = { ...now };
        cab.step(0, 0);
      }
      const top = cab.maxMove * PROBE_MOVE_SPEED;
      for (let i = 0; i < speeds.length; i++) {
        expect(speeds[i], `${tier} step ${i}`).toBeLessThanOrEqual(top * Math.min(1, ((i + 1) * DT) / CAB_RAMP_UP_SEC) + 1e-6);
      }
      expect(speeds[0]).toBeGreaterThan(0);
    }
  });

  it('cuts the target the player points at instead of gliding past it', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    let tried = 0;
    for (const m of mouthsOf(c)) {
      const cab = new Cab(c);
      const p = pose(m, 3.0, 0);
      if (!free(c, p.x, p.z)) continue;
      cab.place(p.x, p.z);
      cab.heading = Math.atan2(m.uz, m.ux);
      // One crystal, a little off the way to the gap.
      cab.session.sucroseCrystals.length = 1;
      cab.session.bridges.length = 0;
      const crystal = cab.session.sucroseCrystals[0];
      crystal.pos.x = p.x + m.ux * 1.6 - m.uz * 1.2;
      crystal.pos.z = p.z + m.uz * 1.6 + m.ux * 1.2;
      cab.aim = { x: crystal.pos.x, z: crystal.pos.z };
      cab.step(0, 0, true);
      expect(cab.assists.gliding).toBe(false);
      cab.place(p.x, p.z);
      cab.aim = { x: m.at.x, z: m.at.z };
      cab.step(0, 0, true);
      expect(cab.assists.gliding).toBe(true);
      tried++;
    }
    expect(tried).toBeGreaterThan(1);
  });

  it('stops for a new push against it, a turn away, a knock-back or the timeout, but not for the stick held at the press', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const m = mouthsOf(c)[0];
    const at = pose(m, 3.2, 0);
    const mouth = zipGuidanceFor(at, Math.atan2(m.uz, m.ux), c.interdentalAlleys, solidCabWalls(c), 0, false)!.mouth;
    const facing = Math.atan2(m.uz, m.ux);
    const input = { dt: DT, probePos: at, cabHeadingRad: facing, playerMoveX: 0, playerMoveZ: 0, maxMove: GENTLE, flossCooldown: 0, zipping: false, knockedBack: false };
    const back = { playerMoveX: -m.ux * GENTLE, playerMoveZ: -m.uz * GENTLE };

    const held = new ZipApproachAssist();
    held.begin(mouth, back.playerMoveX, back.playerMoveZ, 1);
    expect(held.step({ ...input, ...back }).active).toBe(true);
    expect(held.step({ ...input, ...back }).active).toBe(true);
    // Let go, then pushed back again: a change of mind.
    expect(held.step(input).active).toBe(true);
    expect(held.step({ ...input, ...back }).active).toBe(false);

    const fresh = (over: Partial<typeof input>) => {
      const g = new ZipApproachAssist();
      g.begin(mouth);
      return g.step({ ...input, ...over }).active;
    };
    expect(fresh({})).toBe(true);
    expect(fresh(back)).toBe(false);
    expect(fresh({ cabHeadingRad: facing + Math.PI / 2 })).toBe(false);
    expect(fresh({ knockedBack: true })).toBe(false);
    expect(fresh({ zipping: true })).toBe(false);
    const slow = new ZipApproachAssist();
    slow.begin(mouth);
    let steps = 0;
    while (slow.step(input).active && steps < 1000) steps++;
    expect(steps * DT).toBeCloseTo(ZIP_GLIDE_TIMEOUT_SEC, 1);
    expect(PROBE_KNOCKBACK_SEC).toBeGreaterThan(0);
  });
});

describe('gaps need the floss', () => {
  it('never lets her into another walking area without a zip, with the assists on and the stick held any way', () => {
    // A fixed sequence of pushes, so a failure repeats.
    let seed = 20261217;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (const c of LEVELS) {
      const wf = new CityWayfinder(c);
      const cab = new Cab(c);
      let region = wf.regionAt(cab.session.probePos.x, cab.session.probePos.z, 1.5);
      expect(region).toBeGreaterThanOrEqual(0);
      let crossings = 0;
      let a = 0;
      for (let i = 0; i < 8_000; i++) {
        if (i % 45 === 0) {
          // Half the time straight at the nearest gap's mouth, else anywhere.
          const p = cab.session.probePos;
          const near = mouthsOf(c).reduce((x, y) => (Math.hypot(x.at.x - p.x, x.at.z - p.z) <= Math.hypot(y.at.x - p.x, y.at.z - p.z) ? x : y));
          a = random() < 0.5 ? Math.atan2(near.at.z - p.z, near.at.x - p.x) + (random() - 0.5) : random() * Math.PI * 2;
          cab.heading = a;
        }
        const zipping = cab.session.probeZip !== null;
        // A only now and then, so there is plenty of pushing without it.
        cab.step(Math.cos(a), Math.sin(a), i % 1200 === 1199);
        const now = wf.regionAt(cab.session.probePos.x, cab.session.probePos.z, 0);
        if (zipping && cab.session.probeZip === null) {
          region = wf.regionAt(cab.session.probePos.x, cab.session.probePos.z, 1.5);
          crossings++;
        } else if (!zipping && cab.session.probeZip === null && now >= 0) {
          expect(now, `${c.id} step ${i} at (${cab.session.probePos.x.toFixed(2)}, ${cab.session.probePos.z.toFixed(2)})`).toBe(region);
        }
      }
      if (wf.regionCount > 1) expect(crossings, c.id).toBeGreaterThan(0);
    }
  }, 60_000);

  it('F1: preserves brushSpeed through replace() on ready-floss and glide assist steps', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const m = mouthsOf(c)[0];
    const cab = new Cab(c);
    // 1. Ready-floss step (within entry distance): holds moveX/moveZ at 0 while keeping brushSpeed.
    const readyX = m.at.x - m.ux * (FLOSS_ZIP_ASSIST_ENTRY_DIST * 0.5);
    const readyZ = m.at.z - m.uz * (FLOSS_ZIP_ASSIST_ENTRY_DIST * 0.5);
    cab.place(readyX, readyZ);
    cab.heading = Math.atan2(m.uz, m.ux);
    const readyCmd: SessionInputCommand = {
      moveX: 0.5,
      moveZ: 0,
      scrubHeld: true,
      aimWorldPos: null,
      fireFlossRequested: true,
      fireRinseRequested: false,
      fireDiscloseRequested: false,
      brushSpeed: 2.0,
    };
    const shapedReady = cab.assists.shape(readyCmd, {
      session: cab.session,
      headingRad: cab.heading,
      aim: null,
      maxMove: cab.maxMove,
      rampLevel: 1,
      knockedBack: false,
      dt: DT,
    });
    expect(shapedReady).not.toBe(readyCmd);
    expect(shapedReady.brushSpeed).toBe(2.0);

    // 2. Glide step (between entry distance and ZIP_GLIDE_MAX_DIST): carries brushSpeed too.
    const glideDist = (FLOSS_ZIP_ASSIST_ENTRY_DIST + ZIP_GLIDE_MAX_DIST) * 0.5;
    cab.place(m.at.x - m.ux * glideDist, m.at.z - m.uz * glideDist);
    const shapedGlide = cab.assists.shape(readyCmd, {
      session: cab.session,
      headingRad: cab.heading,
      aim: null,
      maxMove: cab.maxMove,
      rampLevel: 1,
      knockedBack: false,
      dt: DT,
    });
    expect(cab.assists.gliding).toBe(true);
    expect(shapedGlide).not.toBe(readyCmd);
    expect(shapedGlide.brushSpeed).toBe(2.0);
  });
});
