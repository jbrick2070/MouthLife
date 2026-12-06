import { describe, expect, it } from 'vitest';
import { ACID_POOL_SLOW_MULT, PROBE_MOVE_SPEED, PROBE_SWEEP_SPEED_THRESHOLD } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { CAB_SPEED_MPS, CAB_STRAFE, type SpeedTier } from '../src/quest/input/mapping';
import { QuestInput, XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import { QUEST_FIXED_DT } from '../src/quest/loop';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3a: the cab's speed tiers against the game's own rules, through the real QuestInput and
// WorldSession and the real constants. A Bristle sweep needs HYDRA-1 moving at PROBE_SWEEP_SPEED_THRESHOLD
// (1.5 units/s) or more; an acid pool slows it to ACID_POOL_SLOW_MULT; a wall at 45° keeps cos 45° of it.
// The speeds are not changed here: a tier that falls under the sweep threshold is a finding, listed
// below and in the report, for Q4 to judge on the headset.

const pad = (axes: number[], pressed: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

type Way = 'forward' | 'strafe' | 'forward-acid' | 'strafe-acid' | 'wall-45';

/** Units a second the cab asks of the sim for a tier, way and scale (the analytic expectation). */
function expected(tier: SpeedTier, way: Way, mpu: number): number {
  const u = Math.min(PROBE_MOVE_SPEED, CAB_SPEED_MPS[tier] / mpu);
  const side = way.startsWith('strafe') ? CAB_STRAFE : 1;
  const acid = way.endsWith('acid') ? ACID_POOL_SLOW_MULT : 1;
  const wall = way === 'wall-45' ? Math.SQRT1_2 : 1;
  return u * side * acid * wall;
}

/** Drives the real sim from the cab for 0.5 s (well past the 0.2 s ramp) and returns HYDRA-1's speed then. */
function measure(tier: SpeedTier, way: Way, mpu: number): number {
  const s = new WorldSession(new EventBus());
  s.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
  s.mutans = []; // no germ bumps in the way
  // Open enamel in Toronto's first zone, or beside the central divider's west face (x 30.59) for the wall.
  const start = way === 'wall-45' ? { x: 29.9, z: 19.5 } : { x: 7.5, z: 16 };
  const p = s as unknown as { probePos: { x: number; z: number }; probeY: number; prevProbeX: number; prevProbeZ: number; prevProbeY: number };
  p.probePos = { ...start };
  p.probeY = p.prevProbeY = sampleTerrainHeight(s.cartridge, start.x, start.z);
  p.prevProbeX = start.x;
  p.prevProbeZ = start.z;
  if (way.endsWith('acid')) s.acidPools.push({ id: 999, pos: { ...start }, radius: 40, remainingSec: 999 });
  // Forward runs east; a strafe faces north and slides right (east); the wall drive heads north-east into the wall.
  const heading = way.startsWith('strafe') ? -Math.PI / 2 : way === 'wall-45' ? -Math.PI / 4 : 0;
  const stick = way.startsWith('strafe') ? [1, 0] : [0, -1];
  const input = new QuestInput();
  input.drive.base = tier === 'gentle' ? 'gentle' : 'cruise';
  input.drive.metresPerUnit = mpu;
  input.setView('cab');
  const left = pad([0, 0, stick[0], stick[1]], tier === 'full' ? [XR_BUTTON.squeeze] : []);
  const right = pad([0, 0, 0, 0]);
  for (let i = 0; i < 30; i++) {
    input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: heading });
    s.step(QUEST_FIXED_DT, input.command(QUEST_FIXED_DT));
  }
  if (way === 'wall-45') expect(s.probePos.x).toBeCloseTo(30.59 - 0.65, 2); // pressed against the wall, sliding
  return s.probeSpeed;
}

const SCALES = [0.8, 1.0, 1.25] as const;
const TIERS: SpeedTier[] = ['gentle', 'cruise', 'full'];
const WAYS: Way[] = ['forward', 'strafe', 'forward-acid', 'strafe-acid', 'wall-45'];

/** The cases under the sweep threshold, worked out from the constants (the finding). */
const UNDER_THRESHOLD = ['gentle strafe-acid at 1 m/u (1.47 u/s)', 'gentle strafe-acid at 1.25 m/u (1.18 u/s)'];

describe('the cab speed tiers against the game', () => {
  it('each tier, way and scale moves HYDRA-1 exactly as asked, in the real sim', () => {
    const table: string[] = [];
    const under: string[] = [];
    for (const mpu of SCALES) {
      for (const tier of TIERS) {
        for (const way of WAYS) {
          const got = measure(tier, way, mpu);
          const want = expected(tier, way, mpu);
          expect(got, `${tier} ${way} at ${mpu}`).toBeCloseTo(want, 6);
          table.push(`${mpu} m/u ${tier.padEnd(6)} ${way.padEnd(12)} ${got.toFixed(3)} u/s = ${(got * mpu).toFixed(2)} m/s`);
          if (got < PROBE_SWEEP_SPEED_THRESHOLD) under.push(`${tier} ${way} at ${mpu} m/u (${got.toFixed(2)} u/s)`);
        }
      }
    }
    console.log(`cab speeds (sweep threshold ${PROBE_SWEEP_SPEED_THRESHOLD} u/s):\n${table.join('\n')}`);
    // Every way sweeps but these two (Gentle sideways in acid): recorded as a finding, speeds unchanged.
    expect(under).toEqual(UNDER_THRESHOLD);
  });

  it('expected displacement a second per tier at each scale (units), as mapping.ts publishes', () => {
    const rows = SCALES.map((mpu) => TIERS.map((t) => +expected(t, 'forward', mpu).toFixed(3)));
    expect(rows).toEqual([
      [4.375, 5.625, 9.2],
      [3.5, 4.5, 9.2],
      [2.8, 3.6, 7.36],
    ]);
  });
});
