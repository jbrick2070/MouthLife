import { describe, expect, it } from 'vitest';
import { PROBE_KNOCKBACK_SEC, PROBE_MOVE_SPEED } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession, type SessionInputCommand } from '../src/engine/sim/WorldSession';
import { CabMotion, KNOCK_BLINK_M, type CabArrival, type CabStep, type XZ } from '../src/quest/cockpit/cabMotion';
import { FixedStepLoop, QUEST_FIXED_DT } from '../src/quest/loop';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3a (docs/quest-cockpit.md §2): the cab never slides through a Floss Zip or a big
// knock-back. A blink closes the view, moves the seat once a fully closed frame has been drawn, and
// opens at the resolved position: exactly one arrival. A knock-back blinks only past 1.5 m of counted
// displacement (along the knock, beyond what the player's own drive asked that way).

const IDLE: SessionInputCommand = { moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };

function toronto(bus = new EventBus()): WorldSession {
  const s = new WorldSession(bus);
  s.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
  s.mutans = [];
  return s;
}

function place(s: WorldSession, x: number, z: number, facing: number): void {
  const p = s as unknown as { probePos: XZ; probeY: number; probeFacingRad: number; prevProbeX: number; prevProbeZ: number; prevProbeY: number };
  p.probePos = { x, z };
  p.probeY = p.prevProbeY = sampleTerrainHeight(s.cartridge, x, z);
  p.probeFacingRad = facing;
  p.prevProbeX = x;
  p.prevProbeZ = z;
}

/** Runs the real sim and the cab at 72 Hz; `cmdFor(step)` gives each step's command; `feed` says whether the cab hears steps (the cab view). */
function drive(s: WorldSession, motion: CabMotion, frames: number, cmdFor: (step: number) => SessionInputCommand, feed: (frame: number) => boolean = () => true, onBump?: () => XZ | null) {
  const loop = new FixedStepLoop();
  const out: { level: number; seat: XZ; probe: XZ; arrived: boolean; arrival: CabArrival | null; zipping: boolean }[] = [];
  let step = 0;
  let t = 0;
  for (let f = 0; f < frames; f++) {
    const lf = loop.frame(t, (dt) => {
      const before = { ...s.probePos };
      const cmd = cmdFor(step++);
      s.step(dt, cmd);
      if (feed(f)) motion.onStep({ before, after: { ...s.probePos }, commanded: { x: cmd.moveX, z: cmd.moveZ }, zipping: s.probeZip !== null, bumpedBy: onBump?.() ?? null, dt });
    });
    s.beginRenderInterpolation(lf.alpha);
    const fr = motion.frame(1 / 72, s.probePos);
    out.push({ level: fr.level, seat: fr.seat, probe: { ...s.probePos }, arrived: fr.arrived !== null, arrival: fr.arrived, zipping: s.probeZip !== null });
    s.endRenderInterpolation();
    t += 1000 / 72;
  }
  return out;
}

describe('the zip blink', () => {
  /** HYDRA-1 at Toronto's north alley's west mouth, facing east, with an aimed floss on the first step. */
  function zipFixture() {
    const s = toronto();
    place(s, 28.48, 10.54, 0);
    const motion = new CabMotion();
    motion.place(s.probePos);
    const cmd = (step: number): SessionInputCommand => (step === 0 ? { ...IDLE, aimWorldPos: { x: 33.8, z: 10.5 }, fireFlossRequested: true } : IDLE);
    return { s, motion, cmd };
  }

  it('closes on the zip, holds the seat, and opens once at the landing', () => {
    const { s, motion, cmd } = zipFixture();
    const frames = drive(s, motion, 60, cmd);
    expect(frames.some((f) => f.zipping)).toBe(true);
    const arrivals = frames.map((f, i) => (f.arrived ? i : -1)).filter((i) => i >= 0);
    expect(arrivals.length).toBe(1);
    const a = arrivals[0];
    // The frame before the arrival was drawn fully closed; the arrival frame is still closed.
    expect(frames[a - 1].level).toBe(1);
    expect(frames[a].level).toBe(1);
    // Until then the seat never left the mouth (no slide through the zip)...
    for (const f of frames.slice(0, a)) expect(f.seat).toEqual({ x: 28.48, z: 10.54 });
    // ...then it is on HYDRA-1's landing, past the alley's far mouth, and stays with it as the view opens.
    expect(frames[a].zipping).toBe(false);
    expect(frames[a].seat).toEqual(frames[a].probe);
    expect(frames[a].seat.x).toBeGreaterThan(33.4);
    expect(frames[a].arrival).toMatchObject({ reason: 'zip', x: frames[a].seat.x, z: frames[a].seat.z });
    const after = frames.slice(a + 1);
    for (let i = 1; i < after.length; i++) expect(after[i].level).toBeLessThanOrEqual(after[i - 1].level);
    expect(after[after.length - 1].level).toBe(0);
    expect(motion.phase).toBe('open');
  });

  it('Y mid-zip: coming back to the cab before the landing waits closed and arrives once', () => {
    const { s, motion, cmd } = zipFixture();
    // Cab for the first frames (the zip starts), the table for a few (no steps heard), the cab again mid-zip.
    const zipFrames = drive(s, motion, 4, cmd);
    expect(zipFrames[3].zipping).toBe(true);
    const away = new CabMotion();
    drive(s, away, 2, () => IDLE, () => false);
    expect(s.probeZip).not.toBeNull();
    const back = new CabMotion();
    back.enter(s.probePos, true);
    expect(back.phase).toBe('closed');
    const rest = drive(s, back, 40, () => IDLE);
    expect(rest.filter((f) => f.arrived)).toHaveLength(1);
    expect(rest[rest.length - 1].level).toBe(0);
  });

  it('Y mid-zip, back after the landing: no blink at all', () => {
    const { s, motion, cmd } = zipFixture();
    drive(s, motion, 3, cmd);
    drive(s, new CabMotion(), 30, () => IDLE, () => false);
    expect(s.probeZip).toBeNull();
    const back = new CabMotion();
    back.enter(s.probePos, false);
    const rest = drive(s, back, 10, () => IDLE);
    expect(rest.filter((f) => f.arrived)).toHaveLength(0);
    expect(rest.every((f) => f.level === 0)).toBe(true);
  });

  it('#13: repeated floss zips every 20 sim steps never interrupt opening (< 3 Hz)', () => {
    const motion = new CabMotion();
    const pos = { x: 10, z: 10 };
    motion.place(pos);
    const closes: number[] = [];
    let prevPhase = motion.phase;
    let t = 0;
    for (let i = 0; i < 180; i++) {
      const dt = 1 / 72;
      const zipping = i === 0 || i === 1 || i === 24 || i === 25 || i === 48 || i === 49;
      const cur = { x: pos.x + (i > 24 ? 2 : 0), z: pos.z };
      motion.onStep({ before: cur, after: cur, commanded: { x: 0, z: 0 }, zipping, bumpedBy: null, dt: QUEST_FIXED_DT });
      motion.frame(dt, cur);
      if (prevPhase !== 'closing' && motion.phase === 'closing') closes.push(t);
      prevPhase = motion.phase;
      t += dt;
    }
    expect(closes.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < closes.length; i++) {
      expect(closes[i] - closes[i - 1]).toBeGreaterThan(1 / 3);
    }
  });
});

describe('the knock-back blink', () => {
  /** Synthetic steps: a bump from the west, then a knock that carries `metres` east over its window. */
  function knock(metres: number, mpu: number, commanded: XZ = { x: 0, z: 0 }) {
    const motion = new CabMotion(mpu);
    let p = { x: 10, z: 10 };
    motion.place(p);
    const steps = Math.round(PROBE_KNOCKBACK_SEC / QUEST_FIXED_DT);
    const step = (after: XZ, bumpedBy: XZ | null): CabStep => ({ before: p, after, commanded, zipping: false, bumpedBy, dt: QUEST_FIXED_DT });
    const frames: { level: number; arrived: boolean; arrival: CabArrival | null }[] = [];
    motion.onStep(step(p, { x: 9.5, z: 10 }));
    // The knock decays linearly, as the sim's impulse does; plus whatever the player's drive adds.
    const weights = Array.from({ length: steps }, (_v, i) => steps - i);
    const total = weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < steps; i++) {
      const own = commanded.x * PROBE_MOVE_SPEED * QUEST_FIXED_DT;
      const after = { x: p.x + (metres / mpu) * (weights[i] / total) + own, z: p.z };
      motion.onStep(step(after, null));
      p = after;
      const f = motion.frame(QUEST_FIXED_DT, p);
      frames.push({ level: f.level, arrived: f.arrived !== null, arrival: f.arrived });
    }
    for (let i = 0; i < 30; i++) {
      const f = motion.frame(QUEST_FIXED_DT, p);
      frames.push({ level: f.level, arrived: f.arrived !== null, arrival: f.arrived });
    }
    return { motion, frames };
  }

  for (const mpu of [0.8, 1.0, 1.25]) {
    it(`at ${mpu} m a unit: 1.4 m slides, 1.6 m blinks once`, () => {
      const under = knock(1.4, mpu);
      expect(under.motion.lastKnockM).toBeCloseTo(1.4, 9);
      expect(under.frames.every((f) => f.level === 0)).toBe(true);
      expect(under.frames.filter((f) => f.arrived)).toHaveLength(0);
      const over = knock(1.6, mpu);
      expect(over.motion.lastKnockM).toBeCloseTo(1.6, 9);
      expect(over.frames.filter((f) => f.arrived)).toHaveLength(1);
      expect(over.frames.find((f) => f.arrived)!.arrival!.reason).toBe('knock');
      expect(over.frames[over.frames.length - 1].level).toBe(0);
    });
  }

  it('the player\'s own Full drive along the knock is not counted', () => {
    const mpu = 1.25;
    // 1.4 m of knock plus a Full drive the same way (9.2 u/s for 0.25 s, 2.3 units more): still no blink.
    const r = knock(1.4, mpu, { x: 1, z: 0 });
    expect(r.motion.lastKnockM).toBeCloseTo(1.4, 6);
    expect(r.frames.filter((f) => f.arrived)).toHaveLength(0);
  });

  /** A real germ bump in the sim, with a command for every step; returns the counted metres and arrivals. */
  function realBump(mpu: number, cmd: SessionInputCommand, at = { x: 12, z: 16 }) {
    const bus = new EventBus();
    const s = toronto(bus);
    place(s, at.x, at.z, 0);
    const germ = { id: 1, pos: { x: at.x - 0.9, z: at.z }, vel: { x: 0, z: 0 }, hopPhase: 0, hp: 1, stunRemaining: 0, acidDropCooldown: 99, parentSucroseId: '' };
    s.mutans = [germ as (typeof s.mutans)[number]];
    let bump: XZ | null = null;
    bus.on('mutans:bumped', (e) => {
      bump = { ...e.pos };
    });
    const motion = new CabMotion(mpu);
    motion.place(s.probePos);
    let bumped = 0;
    const frames = drive(
      s,
      motion,
      60,
      () => cmd,
      () => true,
      () => {
        const b = bump;
        bump = null;
        if (b) {
          bumped++;
          s.mutans = []; // one bump only
        }
        return b;
      },
    );
    return { motion, frames, bumped, s };
  }

  it('a real germ bump carries about 1.13 units: under 1.5 m at every scale, so it slides (a finding)', () => {
    for (const mpu of [0.8, 1.0, 1.25]) {
      const r = realBump(mpu, IDLE);
      expect(r.bumped).toBe(1);
      expect(r.motion.lastKnockM / mpu).toBeCloseTo(8.5 * QUEST_FIXED_DT * 8, 2);
      expect(r.motion.lastKnockM).toBeLessThan(KNOCK_BLINK_M);
      expect(r.frames.filter((f) => f.arrived)).toHaveLength(0);
      expect(r.frames.every((f) => f.level === 0)).toBe(true);
    }
  });

  it('a bump during a Full drive, and a Full drive alone, never blink', () => {
    const full = { ...IDLE, moveX: 1 };
    const r = realBump(1.25, full);
    expect(r.bumped).toBe(1);
    expect(r.motion.lastKnockM).toBeLessThan(KNOCK_BLINK_M);
    expect(r.frames.filter((f) => f.arrived)).toHaveLength(0);
    const s = toronto();
    place(s, 7.5, 16, 0);
    const m = new CabMotion(1.25);
    m.place(s.probePos);
    const frames = drive(s, m, 72, () => full);
    expect(m.lastKnockM).toBe(0);
    expect(frames.every((f) => f.level === 0)).toBe(true);
  });
});
