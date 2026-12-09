import { describe, expect, it } from 'vitest';
import { ACID_POOL_SLOW_MULT, PROBE_MOVE_SPEED, PROBE_SWEEP_SPEED_THRESHOLD } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import {
  CAB_ACID_SWEEP_MARGIN,
  CAB_MIN_LATERAL_CMD,
  CAB_SPEED_MPS,
  CAB_STRAFE,
  cabDrive,
  cabLateralMagnitude,
  driveMagnitude,
  type SpeedTier,
} from '../src/quest/input/mapping';
import { QuestInput, XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import { QUEST_FIXED_DT } from '../src/quest/loop';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3c.2 (owner decision 2026-12-06): Gentle (and every tier/scale) must clear acid with a
// moving sweep >= 1.1x PROBE_SWEEP_SPEED_THRESHOLD (1.65 u/s) in forward, sideways, and normalized
// diagonal stick directions through the real QuestInput.command() and WorldSession.step(), without
// changing forward speeds or shared sim rules.

const pad = (axes: number[], pressed: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

type Surface = 'open' | 'acid';
type Direction = 'forward' | 'sideways' | 'diag-fr' | 'diag-bl';

const DIR_STICKS: Record<Direction, [number, number]> = {
  forward: [0, -1],
  sideways: [1, 0],
  'diag-fr': [Math.SQRT1_2, -Math.SQRT1_2],
  'diag-bl': [-Math.SQRT1_2, Math.SQRT1_2],
};

/** Analytic expected probeSpeed (cartridge u/s) for a settled full stick deflection. */
function expectedSpeed(tier: SpeedTier, surface: Surface, dir: Direction, mpu: number): number {
  const fwdK = driveMagnitude(CAB_SPEED_MPS[tier], mpu);
  const sideK = cabLateralMagnitude(fwdK);
  const [sx, sy] = DIR_STICKS[dir];
  const cmdMag = Math.min(1, Math.hypot(sx * sideK, sy * fwdK));
  const acid = surface === 'acid' ? ACID_POOL_SLOW_MULT : 1;
  return cmdMag * PROBE_MOVE_SPEED * acid;
}

/** Drives the real sim from the cab for 0.5 s (well past the 0.2 s ramp) and returns HYDRA-1's settled probeSpeed. */
function measureSpeed(tier: SpeedTier, surface: Surface, dir: Direction, mpu: number, heading = 0): number {
  const s = new WorldSession(new EventBus());
  s.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
  s.mutans = []; // no germ bumps in the way
  const start = { x: 14, z: 16 };
  const p = s as unknown as { probePos: { x: number; z: number }; probeY: number; prevProbeX: number; prevProbeZ: number; prevProbeY: number };
  p.probePos = { ...start };
  p.probeY = p.prevProbeY = sampleTerrainHeight(s.cartridge, start.x, start.z);
  p.prevProbeX = start.x;
  p.prevProbeZ = start.z;
  if (surface === 'acid') s.acidPools.push({ id: 999, pos: { ...start }, radius: 40, remainingSec: 999 });
  const [sx, sy] = DIR_STICKS[dir];
  const input = new QuestInput();
  input.drive.base = tier === 'gentle' ? 'gentle' : 'cruise';
  input.drive.metresPerUnit = mpu;
  input.setView('cab');
  const left = pad([0, 0, sx, sy], tier === 'full' ? [XR_BUTTON.squeeze] : []);
  const right = pad([0, 0, 0, 0]);
  for (let i = 0; i < 30; i++) {
    input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: heading });
    s.step(QUEST_FIXED_DT, input.command(QUEST_FIXED_DT));
  }
  return s.probeSpeed;
}

const SCALES = [0.8, 1.0, 1.25] as const;
const TIERS: SpeedTier[] = ['gentle', 'cruise', 'full'];
const SURFACES: Surface[] = ['open', 'acid'];
const DIRECTIONS: Direction[] = ['forward', 'sideways', 'diag-fr', 'diag-bl'];
const SWEEP_TARGET = PROBE_SWEEP_SPEED_THRESHOLD * CAB_ACID_SWEEP_MARGIN;

describe('Q3c.2 cab speed tiers and acid-clearing sideways floor', () => {
  it('meets >= 1.1x sweep threshold (1.65 u/s) in acid across every tier, scale, and stick direction through real QuestInput + WorldSession', () => {
    const rows: string[] = [];
    for (const mpu of SCALES) {
      for (const tier of TIERS) {
        const fwdK = driveMagnitude(CAB_SPEED_MPS[tier], mpu);
        const sideK = cabLateralMagnitude(fwdK);
        // Report explicitly if any tier/scale would require lateral > forward to meet the acid target.
        expect(sideK, `${tier} at ${mpu} m/u: lateral floor must not exceed forward magnitude`).toBeLessThanOrEqual(fwdK);

        for (const surface of SURFACES) {
          for (const dir of DIRECTIONS) {
            const got = measureSpeed(tier, surface, dir, mpu);
            const want = expectedSpeed(tier, surface, dir, mpu);
            expect(got, `${tier} ${surface} ${dir} at ${mpu} m/u`).toBeCloseTo(want, 6);
            expect(got, `${tier} ${surface} ${dir} at ${mpu} m/u must stay >= ${SWEEP_TARGET.toFixed(3)} u/s`).toBeGreaterThanOrEqual(SWEEP_TARGET - 1e-9);
            if (dir === 'forward' || dir === 'sideways' || dir === 'diag-fr') {
              rows.push(`${mpu.toFixed(2)} m/u ${tier.padEnd(6)} ${surface.padEnd(4)} ${dir.padEnd(8)} ${got.toFixed(3)} u/s (${(got * mpu).toFixed(2)} m/s)`);
            }
          }
        }
      }
    }
    console.log(`Q3c.2 cab speeds (target >= ${SWEEP_TARGET.toFixed(2)} u/s):\n${rows.join('\n')}`);
  });

  it('keeps forward speeds unchanged across every tier and scale', () => {
    const rows = SCALES.map((mpu) => TIERS.map((t) => +expectedSpeed(t, 'open', 'forward', mpu).toFixed(3)));
    expect(rows).toEqual([
      [4.375, 5.625, 9.2],
      [3.5, 4.5, 9.2],
      [2.8, 3.6, 7.36],
    ]);
  });

  it('scales analog deflection smoothly and keeps neutral stick at exact zero', () => {
    const fwdK = driveMagnitude(CAB_SPEED_MPS.gentle, 1.25);
    const sideK = cabLateralMagnitude(fwdK);
    expect(cabDrive({ x: 0, y: 0 }, 0.7, fwdK, sideK)).toEqual({ moveX: 0, moveZ: 0 });
    const full = cabDrive({ x: 1, y: 0 }, 0, fwdK, sideK);
    const half = cabDrive({ x: 0.5, y: 0 }, 0, fwdK, sideK);
    expect(Math.hypot(half.moveX, half.moveZ)).toBeCloseTo(Math.hypot(full.moveX, full.moveZ) * 0.5, 9);
    expect(Math.hypot(full.moveX, full.moveZ)).toBeCloseTo(CAB_MIN_LATERAL_CMD, 9);
  });

  it('regression guard: fails if constants drop any unfloored or floored acid cell below threshold * 1.1', () => {
    // Verify the pre-Q3c.2 unfloored formula misses the 1.65 u/s target on Gentle 1.0, Gentle 1.25, and Cruise 1.25
    // (proving the floor is doing real work and the test is falsifiable).
    const unflooredMisses: string[] = [];
    for (const mpu of SCALES) {
      for (const tier of TIERS) {
        const k = driveMagnitude(CAB_SPEED_MPS[tier], mpu);
        const oldAcidSide = CAB_STRAFE * k * PROBE_MOVE_SPEED * ACID_POOL_SLOW_MULT;
        if (oldAcidSide < SWEEP_TARGET - 1e-9) unflooredMisses.push(`${tier}@${mpu}`);
        const newAcidSide = cabLateralMagnitude(k) * PROBE_MOVE_SPEED * ACID_POOL_SLOW_MULT;
        expect(newAcidSide, `${tier}@${mpu}`).toBeGreaterThanOrEqual(SWEEP_TARGET - 1e-9);
      }
    }
    expect(unflooredMisses).toEqual(['gentle@1', 'gentle@1.25', 'cruise@1.25']);
  });

  it('maintains moving sweep speed while sliding along a real wall at 45 degrees', () => {
    for (const mpu of SCALES) {
      for (const tier of TIERS) {
        const s = new WorldSession(new EventBus());
        s.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave(), 'ARCADE');
        s.mutans = [];
        const start = { x: 29.9, z: 19.5 }; // west face of Toronto central divider (x = 30.59)
        const p = s as unknown as { probePos: { x: number; z: number }; probeY: number; prevProbeX: number; prevProbeZ: number; prevProbeY: number };
        p.probePos = { ...start };
        p.probeY = p.prevProbeY = sampleTerrainHeight(s.cartridge, start.x, start.z);
        p.prevProbeX = start.x;
        p.prevProbeZ = start.z;
        const input = new QuestInput();
        input.drive.base = tier === 'gentle' ? 'gentle' : 'cruise';
        input.drive.metresPerUnit = mpu;
        input.setView('cab');
        const left = pad([0, 0, 0, -1], tier === 'full' ? [XR_BUTTON.squeeze] : []);
        const right = pad([0, 0, 0, 0]);
        for (let i = 0; i < 30; i++) {
          input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: -Math.PI / 4 });
          s.step(QUEST_FIXED_DT, input.command(QUEST_FIXED_DT));
        }
        expect(s.probePos.x).toBeCloseTo(30.59 - 0.65, 2);
        expect(s.probeSpeed, `${tier} wall-45 at ${mpu}`).toBeGreaterThanOrEqual(PROBE_SWEEP_SPEED_THRESHOLD);
      }
    }
  });
});
