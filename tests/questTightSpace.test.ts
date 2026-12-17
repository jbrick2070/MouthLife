import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PROBE_MOVE_SPEED, PROBE_RADIUS } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import type { AABB2D } from '../src/engine/types';
import { CabLamps, capLook, LAMP_COLORS, LAMP_ORDER } from '../src/quest/cockpit/cabLamps';
import { solidCabWalls } from '../src/quest/cockpit/cabWalls';
import {
  findNarrowPassages,
  PROBE_DIAMETER,
  TIGHT_ENTER_MARGIN,
  TIGHT_EXIT_MARGIN,
  TIGHT_FREE_WIDTH_MAX,
  TIGHT_MIN_OVERLAP,
  TightSpaceDetector,
} from '../src/quest/cockpit/tightSpace';
import { CAB_RAMP_DOWN_SEC, CAB_RAMP_UP_SEC, CAB_SPEED_MPS, SpeedCapRamp } from '../src/quest/input/mapping';
import { QuestInput, XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import { QUEST_FIXED_DT } from '../src/quest/loop';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const pad = (axes: number[], pressed: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

const CORRIDOR_WALLS: AABB2D[] = [
  // East-west walkable corridor from x=16..28, z=18.8..21.2 (gap = 2.4 u, free width = 1.1 u < 1.5 u)
  { minX: 16, maxX: 28, minZ: 16.8, maxZ: 18.8 },
  { minX: 16, maxX: 28, minZ: 21.2, maxZ: 23.2 },
];

describe('Q3c.3 TightSpaceDetector geometry and hysteresis', () => {
  it('uses imported probe diameter and brief thresholds (free width < 1.5 u, overlap >= 1.0 u, enter 1.0 u, exit 2.0 u)', () => {
    expect(PROBE_DIAMETER).toBeCloseTo(PROBE_RADIUS * 2, 9);
    expect(TIGHT_FREE_WIDTH_MAX).toBe(1.5);
    expect(TIGHT_MIN_OVERLAP).toBe(1.0);
    expect(TIGHT_ENTER_MARGIN).toBe(1.0);
    expect(TIGHT_EXIT_MARGIN).toBe(2.0);
  });

  it('detects narrow passages, ignores wide passages and short overlaps, and counts gum walls', () => {
    const narrow = findNarrowPassages(CORRIDOR_WALLS);
    expect(narrow).toHaveLength(1);
    expect(narrow[0]).toMatchObject({ axis: 'x', minX: 16, maxX: 28, minZ: 18.8, maxZ: 21.2, walkable: true });
    expect(narrow[0].gap).toBeCloseTo(2.4, 9);
    expect(narrow[0].freeWidth).toBeCloseTo(1.1, 9);

    // Wide corridor (gap = 3.0 u -> free width = 1.7 u >= 1.5 u): ignored.
    const wide = findNarrowPassages([
      { minX: 16, maxX: 28, minZ: 16, maxZ: 18 },
      { minX: 16, maxX: 28, minZ: 21, maxZ: 23 },
    ]);
    expect(wide).toHaveLength(0);

    // Short overlap (0.8 u < 1.0 u): ignored.
    const short = findNarrowPassages([
      { minX: 16, maxX: 16.8, minZ: 16.8, maxZ: 18.8 },
      { minX: 16, maxX: 16.8, minZ: 21.2, maxZ: 23.2 },
    ]);
    expect(short).toHaveLength(0);

    // Gum wall + one interior wall 2.2 u south of the north gum edge (z = 5.0 -> gap 2.2 u, free width 0.9 u).
    const withGum = {
      ...FUTURE_CITY,
      wallBoxes: [{ minX: 15, maxX: 25, minZ: 7.2, maxZ: 9.2 }],
    };
    const gumPassages = findNarrowPassages(solidCabWalls(withGum));
    expect(gumPassages.some((p) => p.walkable && Math.abs(p.minZ - 5.0) < 1e-6 && Math.abs(p.maxZ - 7.2) < 1e-6)).toBe(true);
  });

  it('enters 1.0 u before, holds through a slalom with zero pulsing, and releases 2.0 u after', () => {
    const det = new TightSpaceDetector(CORRIDOR_WALLS);
    // Walk from x=10 to x=35 weaving smoothly in z inside the corridor.
    let transitions = 0;
    let prev = false;
    let enteredAt: number | null = null;
    let releasedAt: number | null = null;
    for (let step = 0; step <= 500; step++) {
      const x = 10 + step * 0.05;
      const z = 20 + Math.sin(x * 1.3) * 0.45;
      const cur = det.update({ x, z });
      if (cur !== prev) {
        transitions++;
        if (cur) enteredAt = x;
        else releasedAt = x;
        prev = cur;
      }
    }
    expect(transitions).toBe(2); // strictly one engage and one release
    expect(enteredAt).not.toBeNull();
    expect(releasedAt).not.toBeNull();
    expect(enteredAt!).toBeGreaterThanOrEqual(15.0);
    expect(enteredAt!).toBeLessThanOrEqual(15.1);
    expect(releasedAt!).toBeGreaterThanOrEqual(30.0);
    expect(releasedAt!).toBeLessThanOrEqual(30.1);

    // Jitter right across the enter boundary (14.5 .. 15.8) after engaging: must NOT pulse!
    det.reset({ x: 14, z: 20 });
    expect(det.update({ x: 15.05, z: 20 })).toBe(true);
    for (let i = 0; i < 20; i++) {
      const x = i % 2 === 0 ? 14.3 : 15.5; // stays within exit margin (14.0..16.0)
      expect(det.update({ x, z: 20 })).toBe(true);
    }
    expect(det.update({ x: 13.95, z: 20 })).toBe(false);
  });

  it('never falsely triggers when driving outside a thin corridor wall', () => {
    const thinWalls: AABB2D[] = [
      { minX: 16, maxX: 28, minZ: 18.5, maxZ: 18.8 }, // 0.3 u thick wall
      { minX: 16, maxX: 28, minZ: 21.2, maxZ: 21.5 },
    ];
    const det = new TightSpaceDetector(thinWalls);
    for (let x = 16.5; x <= 27.5; x += 0.5) {
      // Probe hugging outside north face (z = 18.5 - 0.65 = 17.85 -> 0.95 u from passage minZ=18.8, but behind solid wall!)
      expect(det.update({ x, z: 17.85 })).toBe(false);
    }
  });
});

describe('Q3c.3 SpeedCapRamp and real WorldSession corridor speed check', () => {
  it('eases Full -> Cruise over CAB_RAMP_DOWN_SEC and Cruise -> Full over CAB_RAMP_UP_SEC with no step change', () => {
    const ramp = new SpeedCapRamp();
    const downSteps = Math.round(CAB_RAMP_DOWN_SEC / QUEST_FIXED_DT);
    const down: number[] = [];
    for (let i = 0; i < downSteps + 2; i++) down.push(ramp.step(true, QUEST_FIXED_DT));
    expect(down[0]).toBeCloseTo(QUEST_FIXED_DT / CAB_RAMP_DOWN_SEC, 9);
    expect(down[downSteps - 1]).toBeCloseTo(1, 9);
    for (let i = 1; i < down.length; i++) expect(down[i]).toBeGreaterThanOrEqual(down[i - 1]);

    const upSteps = Math.round(CAB_RAMP_UP_SEC / QUEST_FIXED_DT);
    const up: number[] = [];
    for (let i = 0; i < upSteps + 2; i++) up.push(ramp.step(false, QUEST_FIXED_DT));
    expect(up[0]).toBeCloseTo(1 - QUEST_FIXED_DT / CAB_RAMP_UP_SEC, 9);
    expect(up[upSteps - 1]).toBeCloseTo(0, 9);
    for (let i = 1; i < up.length; i++) expect(up[i]).toBeLessThanOrEqual(up[i - 1]);
  });

  it('drives Full continuously through a walkable corridor at every scale: settles to Cruise inside and Full after exit, while Gentle and Cruise are unaffected', () => {
    const corridorCartridge = { ...FUTURE_CITY, wallBoxes: CORRIDOR_WALLS, probeSpawn: { x: 7, z: 20 } };

    for (const mpu of [0.8, 1.0, 1.25]) {
      const fullTarget = Math.min(PROBE_MOVE_SPEED, CAB_SPEED_MPS.full / mpu);
      const cruiseTarget = Math.min(PROBE_MOVE_SPEED, CAB_SPEED_MPS.cruise / mpu);

      const session = new WorldSession(new EventBus());
      session.loadCartridge(corridorCartridge, createDefaultSave(), 'ARCADE');
      session.mutans = [];
      const det = TightSpaceDetector.forCartridge(corridorCartridge);
      const input = new QuestInput();
      input.drive.base = 'cruise';
      input.drive.metresPerUnit = mpu;
      input.setView('cab');
      input.resetTightSpace(det.reset(session.probePos));

      const left = pad([0, 0, 0, -1], [XR_BUTTON.squeeze]); // stick forward + Full grip held continuously
      const right = pad([0, 0, 0, 0]);
      const beforeSamples: number[] = [];
      const insideSamples: number[] = [];
      const afterSamples: number[] = [];
      let decelSteps = 0;
      let accelSteps = 0;
      let capTransitions = 0;
      let prevCapped = false;

      for (let i = 0; i < 420; i++) {
        const capped = det.update(session.probePos);
        if (capped !== prevCapped) {
          capTransitions++;
          prevCapped = capped;
        }
        input.setTightSpace(capped);
        input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: 24, y: 0, z: 20 }, aim: null, cabHeading: 0 });
        const cmd = input.command(QUEST_FIXED_DT);
        session.step(QUEST_FIXED_DT, cmd);
        if (input.capLevel > 0.05 && input.capLevel < 0.95) {
          if (capped) decelSteps++;
          else accelSteps++;
        }
        // Collect settled windows well clear of start/cap ramps.
        if (session.probePos.x >= 11 && session.probePos.x <= 14.5) beforeSamples.push(session.probeSpeed);
        if (session.probePos.x >= 18 && session.probePos.x <= 27) insideSamples.push(session.probeSpeed);
        if (session.probePos.x >= 33 && session.probePos.x <= 39) afterSamples.push(session.probeSpeed);
      }

      expect(capTransitions, `scale ${mpu}: must engage and release once`).toBe(2);
      expect(decelSteps, `scale ${mpu}: smooth deceleration steps`).toBeGreaterThanOrEqual(4);
      expect(accelSteps, `scale ${mpu}: smooth acceleration steps`).toBeGreaterThanOrEqual(8);
      expect(beforeSamples.length).toBeGreaterThan(5);
      expect(insideSamples.length).toBeGreaterThan(20);
      expect(afterSamples.length).toBeGreaterThan(10);

      for (const v of beforeSamples) expect(v, `before @ ${mpu}`).toBeCloseTo(fullTarget, 3);
      for (const v of insideSamples) {
        expect(v, `inside @ ${mpu}`).toBeGreaterThanOrEqual(cruiseTarget * 0.95);
        expect(v, `inside @ ${mpu}`).toBeLessThanOrEqual(cruiseTarget * 1.05);
      }
      for (const v of afterSamples) expect(v, `after @ ${mpu}`).toBeCloseTo(fullTarget, 3);
    }

    // Gentle and Cruise are unaffected inside the exact same corridor.
    for (const base of ['gentle', 'cruise'] as const) {
      const target = CAB_SPEED_MPS[base];
      const session = new WorldSession(new EventBus());
      session.loadCartridge(corridorCartridge, createDefaultSave(), 'ARCADE');
      session.mutans = [];
      const det = TightSpaceDetector.forCartridge(corridorCartridge);
      const input = new QuestInput();
      input.drive.base = base;
      input.setView('cab');
      const left = pad([0, 0, 0, -1]); // grip NOT held
      const right = pad([0, 0, 0, 0]);
      const inside: number[] = [];
      for (let i = 0; i < 420; i++) {
        input.setTightSpace(det.update(session.probePos));
        input.sampleFrame({ left, right, keys: null, head: null, boardCentre: { x: 24, y: 0, z: 20 }, aim: null, cabHeading: 0 });
        session.step(QUEST_FIXED_DT, input.command(QUEST_FIXED_DT));
        if (session.probePos.x >= 18 && session.probePos.x <= 27) inside.push(session.probeSpeed);
      }
      expect(inside.length).toBeGreaterThan(20);
      for (const v of inside) expect(v, `${base} inside`).toBeCloseTo(target, 4);
      expect(input.speedCapped).toBe(false);
    }
  });

  it('lights the amber dash pip in CabLamps when Full is capped and keeps it dark when uncapped, with zero extra draws', () => {
    expect(LAMP_ORDER).toContain('jewel-cap');
    const look = { color: new THREE.Color(), halo: 0 };
    expect(capLook(true, look).color.getHex()).toBe(LAMP_COLORS.cap);
    expect(look.halo).toBeGreaterThan(0);
    expect(capLook(false, look).color.getHex()).toBe(LAMP_COLORS.socket);
    expect(look.halo).toBe(0);

    const lamps = new CabLamps();
    expect(lamps.group.children).toHaveLength(2); // still 1 emissive + 1 halo instanced draw
    lamps.setSpeedCapped(false);
    lamps.update(0, true);
    expect(lamps.state().colors['jewel-cap']).toBe(LAMP_COLORS.socket);
    expect(lamps.state().halos['jewel-cap'].strength).toBe(0);

    lamps.setSpeedCapped(true);
    lamps.update(0, true);
    expect(lamps.state().colors['jewel-cap']).toBe(LAMP_COLORS.cap);
    expect(lamps.state().halos['jewel-cap'].strength).toBeGreaterThan(0);
    lamps.dispose();
  });

  it('audits narrow passages across all shipped cartridges + FUTURE_CITY and verifies Toronto north alley and Tokyo crossing gap approach-zip-release', () => {
    const summary: string[] = [];
    for (const [id, c] of [...Object.entries(PLAYABLE_CARTRIDGES), ['future_city', FUTURE_CITY] as const]) {
      const det = TightSpaceDetector.forCartridge(c);
      const walkable = det.passages.filter((p) => p.walkable);
      const alleys = det.passages.filter((p) => !p.walkable);
      // Every shipped cartridge's narrow passages are its 0.90 u interdental alleys (no false walkable gaps between overlapping flanks and dividers).
      expect(walkable, `${id}: walkable passages`).toHaveLength(0);
      expect(alleys, `${id}: impassable alleys`).toHaveLength(c.interdentalAlleys.length);
      summary.push(`${id}: ${det.passages.length} narrow (${walkable.length} walkable, ${alleys.length} impassable alleys)`);
    }
    console.log(`Q3c.3 city narrow passages:\n${summary.join('\n')}`);

    // Toronto north alley (x ~ 30.75..33.25, z ~ 10.05..10.95): approach engages, zip exit stays capped, driving 2 u clear releases.
    const tor = TightSpaceDetector.forCartridge(PLAYABLE_CARTRIDGES.world_1);
    expect(tor.reset({ x: 26, z: 10.5 })).toBe(false);
    expect(tor.update({ x: 29.8, z: 10.5 })).toBe(true); // approached west mouth within 1.0 u
    expect(tor.update({ x: 33.8, z: 10.5 })).toBe(true); // landed at east exit mouth (0.55 u from alley)
    expect(tor.update({ x: 35.5, z: 10.5 })).toBe(false); // 2.25 u clear of east exit -> released!

    // Tokyo west crossing gap (x ~ 11.55..12.45, z ~ 13.00..15.50): approach engages, zip north stays capped, driving 2 u north releases.
    const tok = TightSpaceDetector.forCartridge(PLAYABLE_CARTRIDGES.world_3);
    expect(tok.reset({ x: 12.0, z: 18.5 })).toBe(false);
    expect(tok.update({ x: 12.0, z: 16.3 })).toBe(true); // approached south mouth within 1.0 u
    expect(tok.update({ x: 12.0, z: 12.45 })).toBe(true); // landed at north exit mouth (0.55 u from gap)
    expect(tok.update({ x: 12.0, z: 10.8 })).toBe(false); // 2.20 u clear of north exit -> released!

    // Thin-wall U-turn (Astra Should-Fix 1): approaching a thin-wall corridor mouth engages the cap, then
    // turning around the outer corner onto the exterior flank must release promptly (not stay capped behind the wall).
    const thinWalls = [
      { minX: 16, maxX: 28, minZ: 18.2, maxZ: 18.8 }, // 0.6 u thin wall
      { minX: 16, maxX: 28, minZ: 21.2, maxZ: 21.8 },
    ];
    const thinDet = new TightSpaceDetector(thinWalls);
    expect(thinDet.passages).toHaveLength(1);
    expect(thinDet.reset({ x: 15.3, z: 20.0 })).toBe(true); // at west mouth (0.7 u, clear sightline) -> engaged
    // U-turn around the north-west corner onto the exterior of the north wall (z = 17.5, x = 17..27):
    // within 2 u of the interior passage box, yet separated by the solid thin wall -> must release!
    for (let x = 17; x <= 27; x += 2) {
      expect(thinDet.update({ x, z: 17.5 }), `exterior flank at x=${x}`).toBe(false);
    }
  });
});
