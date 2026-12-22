import { describe, expect, it } from 'vitest';
import { FLOSS_COOLDOWN_SEC, FLOSS_ZIP_ASSIST_ENTRY_DIST } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession, type SessionInputCommand } from '../src/engine/sim/WorldSession';
import type { WorldCartridge } from '../src/engine/types';
import { AIM_REACH_M, aimWalls, createFlossStepScratch, flossStepCommand, reticleFor, streetHit, type AimRay } from '../src/quest/cockpit/reticle';
import { CAB_SPEED_MPS, driveMagnitude } from '../src/quest/input/mapping';
import { CAB_METRES_PER_UNIT } from '../src/quest/rig';
import { QuestInput, XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import type { Vec3 } from '../src/quest/rig';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3a (docs/quest-cockpit.md §3): the floss reticle shows only where pressing A now zips,
// from the first street point the right controller's ray meets within 6 m (a wall or a hill in the way
// stops the ray), and the zip the sim then starts lands where it showed. No reticle, no aim: A then
// carries no aim point and the sim's smart aim decides.

const TORONTO = PLAYABLE_CARTRIDGES.world_1;
const IDLE: SessionInputCommand = { moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };
/** HYDRA-1 at the north alley's west mouth (Toronto), and the alley's far mouth. */
const MOUTH = { x: 28.48, z: 10.54 };
const FAR = { x: 33.8, z: 10.5 };

/** A ray from a controller held 0.7 units over HYDRA-1's seat toward a point on the terrain. */
function rayTo(cartridge: WorldCartridge, from: { x: number; z: number }, to: { x: number; z: number }, up = 0.7): AimRay {
  const o = { x: from.x, y: sampleTerrainHeight(cartridge, from.x, from.z) + up, z: from.z };
  const t = { x: to.x, y: sampleTerrainHeight(cartridge, to.x, to.z), z: to.z };
  const d = { x: t.x - o.x, y: t.y - o.y, z: t.z - o.z };
  const len = Math.hypot(d.x, d.y, d.z);
  return { origin: o, direction: { x: d.x / len, y: d.y / len, z: d.z / len } };
}

function session(cartridge: WorldCartridge, at: { x: number; z: number }): WorldSession {
  const s = new WorldSession(new EventBus());
  s.loadCartridge(cartridge, createDefaultSave(), 'ARCADE');
  s.mutans = [];
  const p = s as unknown as { probePos: Vec3 | { x: number; z: number }; probeY: number; prevProbeX: number; prevProbeZ: number; prevProbeY: number };
  p.probePos = { ...at };
  p.probeY = p.prevProbeY = sampleTerrainHeight(cartridge, at.x, at.z);
  p.prevProbeX = at.x;
  p.prevProbeZ = at.z;
  return s;
}

const base = (cartridge: WorldCartridge, ray: AimRay | null, probe = MOUTH, mpu = 1) => ({
  cartridge,
  walls: aimWalls(cartridge),
  ray,
  reach: AIM_REACH_M / mpu,
  probe,
  flossCooldown: 0,
  zipping: false,
});

describe('the floss reticle', () => {
  it('shows the far mouth for an aim down the alley, and the sim\'s zip lands exactly there', () => {
    // Aim at the alley floor a little way in (within reach), as a player points down it.
    const r = reticleFor(base(TORONTO, rayTo(TORONTO, MOUTH, { x: 31.0, z: 10.5 })));
    expect(r.reason).toBe('shown');
    expect(r.shown).toBe(true);
    expect(r.dest!.x).toBeGreaterThan(FAR.x - 0.5);
    // Press A with that aim: the sim zips, and lands on the marked destination.
    const s = session(TORONTO, MOUTH);
    s.step(1 / 60, { ...IDLE, aimWorldPos: r.aim, fireFlossRequested: true });
    expect(s.probeZip).not.toBeNull();
    expect(s.probeZip!.to).toEqual(r.dest);
    for (let i = 0; i < 30 && s.probeZip; i++) s.step(1 / 60, IDLE);
    expect(s.probeZip).toBeNull();
    expect(s.probePos.x).toBeCloseTo(r.dest!.x, 9);
    expect(s.probePos.z).toBeCloseTo(r.dest!.z, 9);
  });

  it('a contact wall in the way blocks the ray (it never aims through a wall)', () => {
    // From west of the divider, aiming at enamel east of it, low across the wall.
    const from = { x: 29.2, z: 16 };
    const ray = rayTo(TORONTO, from, { x: 34.5, z: 16 }, 0.9);
    const hit = streetHit(TORONTO, aimWalls(TORONTO), ray, 10);
    expect(hit?.kind).toBe('wall');
    expect(hit!.point.x).toBeCloseTo(30.59, 2);
    const r = reticleFor(base(TORONTO, ray, from));
    expect(r.reason).toBe('blocked');
    expect([r.shown, r.aim, r.dest]).toEqual([false, null, null]);
  });

  it('a crown\'s hill in the way takes the aim on its near side, not the point behind it', () => {
    const aurora = PLAYABLE_CARTRIDGES.world_5;
    // Low, from the hill's foot at (58, 10.6), toward the far side at (58, 20): the hill top (z 16) is in the way.
    const from = { x: 58, z: 10.6 };
    const ray = rayTo(aurora, from, { x: 58, z: 20 }, 0.6);
    const hit = streetHit(aurora, aimWalls(aurora), ray, 20);
    expect(hit?.kind).toBe('street');
    expect(hit!.point.z).toBeLessThan(16);
  });

  it('nothing within 6 m, ground off the street, or too close to HYDRA-1: no reticle', () => {
    // Pointing up: it never meets the street.
    const at = { x: 10, z: 16 };
    const o = { x: at.x, y: sampleTerrainHeight(TORONTO, at.x, at.z) + 0.7, z: at.z };
    const up = { origin: o, direction: { x: Math.cos(0.1), y: Math.sin(0.1), z: 0 } };
    expect(reticleFor(base(TORONTO, up, at)).reason).toBe('out-of-range');
    // A ray that meets the street between 6 and 7.5 units out: out of reach at 1 m a unit (6 units), in
    // reach at 0.8 m a unit (7.5 units).
    let mid: AimRay | null = null;
    for (let a = 0.02; a < 0.3 && !mid; a += 0.002) {
      const r = { origin: o, direction: { x: Math.cos(a), y: -Math.sin(a), z: 0 } };
      const h = streetHit(TORONTO, aimWalls(TORONTO), r, 20);
      if (h && h.distance > 6.3 && h.distance < 7.2) mid = r;
    }
    expect(mid).not.toBeNull();
    expect(reticleFor(base(TORONTO, mid, at, 1)).reason).toBe('out-of-range');
    expect(reticleFor(base(TORONTO, mid, at, 0.8)).reason).not.toBe('out-of-range');
    const gum = rayTo(TORONTO, { x: 10, z: 6 }, { x: 10, z: 3 });
    expect(reticleFor(base(TORONTO, gum, { x: 10, z: 6 })).reason).toBe('off-street');
    const near = rayTo(TORONTO, { x: 10, z: 16 }, { x: 10.2, z: 16 });
    expect(reticleFor(base(TORONTO, near, { x: 10, z: 16 })).reason).toBe('too-close');
    expect(reticleFor(base(TORONTO, null)).reason).toBe('no-ray');
  });

  it('open enamel with no alley that way: an aim (the boom turns) but no reticle', () => {
    const r = reticleFor(base(TORONTO, rayTo(TORONTO, { x: 10, z: 16 }, { x: 13, z: 16 }), { x: 10, z: 16 }));
    expect(r.reason).toBe('no-zip');
    expect(r.shown).toBe(false);
    expect(r.aim).toEqual({ x: expect.closeTo(13, 1), z: expect.closeTo(16, 1) });
  });

  it('on cooldown or mid-zip: no reticle', () => {
    const ray = rayTo(TORONTO, MOUTH, { x: 31.0, z: 10.5 });
    expect(reticleFor({ ...base(TORONTO, ray), flossCooldown: FLOSS_COOLDOWN_SEC }).reason).toBe('cooldown');
    expect(reticleFor({ ...base(TORONTO, ray), zipping: true }).reason).toBe('zipping');
  });

  it('a floss press with no reticle carries no aim (the smart aim), whatever the stick aim', () => {
    const pad = (pressed: number[] = []): PadLike => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })) });
    const input = new QuestInput();
    input.setView('cab');
    const frame = (pressed: number[]) => ({ left: pad(), right: pad(pressed), keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: { x: 13, z: 16 }, flossAim: null, cabHeading: 0 });
    input.sampleFrame(frame([]));
    // No press: the deliberate aim goes to the sim (it turns HYDRA-1 at rest).
    expect(input.command().aimWorldPos).toEqual({ x: 13, z: 16 });
    input.sampleFrame(frame([XR_BUTTON.primary]));
    const c = input.command();
    expect(c.fireFlossRequested).toBe(true);
    expect(c.aimWorldPos).toBeNull();
    // With a reticle the press carries its aim.
    input.sampleFrame({ ...frame([]), flossAim: { x: 31, z: 10.5 } });
    input.sampleFrame({ ...frame([XR_BUTTON.primary]), flossAim: { x: 31, z: 10.5 } });
    expect(input.command().aimWorldPos).toEqual({ x: 31, z: 10.5 });
  });

  it('A latches the aim and destination the reticle showed on the frame it went down', () => {
    const pad = (pressed: number[] = []): PadLike => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })) });
    const input = new QuestInput();
    input.setView('cab');
    const frame = (pressed: number[], flossAim: { x: number; z: number } | null, flossDest: { x: number; z: number } | null) => ({ left: pad(), right: pad(pressed), keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: flossAim, flossAim, flossDest, cabHeading: 0 });
    input.sampleFrame(frame([], { x: 31, z: 10.5 }, { x: 33.8, z: 10.5 }));
    input.sampleFrame(frame([XR_BUTTON.primary], { x: 31, z: 10.5 }, { x: 33.8, z: 10.5 }));
    // A frame with no sim step: the press waits, and the next frame's reticle (gone) does not change it.
    input.sampleFrame(frame([XR_BUTTON.primary], null, null));
    const c = input.command();
    expect(c.fireFlossRequested).toBe(true);
    expect(c.aimWorldPos).toEqual({ x: 31, z: 10.5 });
    expect(input.firedFlossDest).toEqual({ x: 33.8, z: 10.5 });
    // The next step carries no press, and the stick aim is this frame's again.
    const c2 = input.command();
    expect(c2.fireFlossRequested).toBe(false);
    expect(c2.aimWorldPos).toBeNull();
    expect(input.firedFlossDest).toBeNull();
  });

  it('A at Full near the entry distance: the zip lands exactly where the reticle showed, or the aim is dropped', () => {
    // Driving away from the north alley's west mouth at Full, from just inside the assist entry distance
    // to just outside it, with the ray down the alley. The sim fires the floss after it moves HYDRA-1 in
    // the step, so without the hold the step could leave the entry distance and miss the shown zip.
    const full = driveMagnitude(CAB_SPEED_MPS.full, CAB_METRES_PER_UNIT);
    const perStep = (full * 9.2) / 60;
    let shown = 0;
    let differedWithoutHold = 0;
    let westmost = Infinity;
    // From the mouth west past the entry distance, a quarter of a Full step apart.
    for (let x = MOUTH.x; x >= MOUTH.x - FLOSS_ZIP_ASSIST_ENTRY_DIST - 1; x -= perStep / 4) {
      const at = { x, z: MOUTH.z };
      const r = reticleFor(base(TORONTO, rayTo(TORONTO, at, { x: 31.0, z: 10.5 }), at));
      if (!r.shown) continue;
      shown++;
      westmost = Math.min(westmost, x);
      // Drive west (away from the mouth) at Full, A pressed, the reticle's aim and destination latched.
      const cmd: SessionInputCommand = { ...IDLE, moveX: -full, moveZ: 0, aimWorldPos: r.aim, fireFlossRequested: true };
      const s = session(TORONTO, at);
      const step = flossStepCommand(cmd, r.dest, { cartridge: TORONTO, probe: s.probePos, flossCooldown: s.flossCooldown, zipping: s.probeZip !== null, knockedBack: false });
      expect(step.kept).toBe(true);
      s.step(1 / 60, step.command);
      expect(s.probeZip).not.toBeNull();
      expect(s.probeZip!.to).toEqual(r.dest);
      // The same press without the hold (the old way): the step moves first, and near the boundary the
      // zip is missed or lands elsewhere.
      const old = session(TORONTO, at);
      old.step(1 / 60, cmd);
      if (!old.probeZip || old.probeZip.to.x !== r.dest!.x || old.probeZip.to.z !== r.dest!.z) differedWithoutHold++;
    }
    expect(shown).toBeGreaterThan(5);
    // The reticle stops showing at the entry distance, inside the swept span.
    expect(westmost).toBeGreaterThan(MOUTH.x - FLOSS_ZIP_ASSIST_ENTRY_DIST - 1 + perStep);
    expect(differedWithoutHold).toBeGreaterThan(0);
  });

  it('A with a latched aim that no longer zips there (knocked back, on cooldown or zipping): the aim is dropped', () => {
    const at = MOUTH;
    const r = reticleFor(base(TORONTO, rayTo(TORONTO, at, { x: 31.0, z: 10.5 }), at));
    expect(r.shown).toBe(true);
    const cmd: SessionInputCommand = { ...IDLE, moveX: 0.5, aimWorldPos: r.aim, fireFlossRequested: true };
    const ctx = { cartridge: TORONTO, probe: at, flossCooldown: 0, zipping: false, knockedBack: false };
    expect(flossStepCommand(cmd, r.dest, ctx)).toEqual({ command: { ...cmd, moveX: 0, moveZ: 0 }, kept: true });
    for (const bad of [{ knockedBack: true }, { flossCooldown: 0.2 }, { zipping: true }, { probe: { x: 20, z: 16 } }]) {
      const out = flossStepCommand(cmd, r.dest, { ...ctx, ...bad });
      expect(out.kept).toBe(false);
      expect(out.command).toEqual({ ...cmd, aimWorldPos: null });
    }
    // A press with no aim, no press, or no latched destination: the command goes as it is.
    expect(flossStepCommand({ ...cmd, aimWorldPos: null }, null, ctx)).toEqual({ command: { ...cmd, aimWorldPos: null }, kept: null });
    expect(flossStepCommand({ ...cmd, fireFlossRequested: false }, r.dest, ctx)).toEqual({ command: { ...cmd, fireFlossRequested: false }, kept: null });
    expect(flossStepCommand(cmd, null, ctx)).toEqual({ command: cmd, kept: null });
  });

  it('the frame loop\'s scratch carries hand brushing through the step that fires the floss, as the plain call does', () => {
    const at = MOUTH;
    const r = reticleFor(base(TORONTO, rayTo(TORONTO, at, { x: 31.0, z: 10.5 }), at));
    expect(r.shown).toBe(true);
    const ctx = { cartridge: TORONTO, probe: at, flossCooldown: 0, zipping: false, knockedBack: false };
    const brushing: SessionInputCommand = { ...IDLE, moveX: 0.5, scrubHeld: true, aimWorldPos: r.aim, fireFlossRequested: true, brushSpeed: 1.4 };
    const scratch = createFlossStepScratch();

    // Aim kept (the step holds still) and aim dropped (on cooldown): the brushing speed goes through both.
    const kept = flossStepCommand(brushing, r.dest, ctx, scratch);
    expect(kept.kept).toBe(true);
    expect(kept.command).toBe(scratch.cmdBuf);
    expect(kept.command).toEqual(flossStepCommand(brushing, r.dest, ctx).command);
    expect(kept.command.brushSpeed).toBe(1.4);
    const dropped = flossStepCommand(brushing, r.dest, { ...ctx, flossCooldown: 0.2 }, scratch);
    expect(dropped.kept).toBe(false);
    expect(dropped.command).toEqual(flossStepCommand(brushing, r.dest, { ...ctx, flossCooldown: 0.2 }).command);
    expect(dropped.command.brushSpeed).toBe(1.4);

    // A later press with no brushing does not inherit the speed left in the scratch.
    const still: SessionInputCommand = { ...IDLE, aimWorldPos: r.aim, fireFlossRequested: true };
    const after = flossStepCommand(still, r.dest, ctx, scratch);
    expect(after.kept).toBe(true);
    expect(after.command.brushSpeed ?? 0).toBe(0);

    // A step that fires no aimed floss passes the command itself on, brushing and all.
    const plain: SessionInputCommand = { ...IDLE, scrubHeld: true, brushSpeed: 0.9 };
    expect(flossStepCommand(plain, null, ctx, scratch).command).toBe(plain);
  });
});
