import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QUALITY_TIER_SPECS, SURGE_MAX } from '../src/config/gameConfig';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CAB_METRES_PER_UNIT } from '../src/quest/rig';
import { FOAM_CLUMP, helperWakeBurst, moundPopBurst } from '../src/quest/stage/bursts';
import { QuestStage, type StageFrame } from '../src/quest/stage/QuestStage';
import { CAB_SPARK, FOAM_TINT, SPARK_WIDEST, sparkPicture, sparkPose, type CabSpark, type SparkPose, type SparkSlot } from '../src/quest/stage/sparkShapes';
import { surgeStrip } from '../src/quest/stage/surgeWave';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// What a spark is in the cab (src/quest/stage/sparkShapes.ts), and what each event throws (bursts.ts).

const MPU = CAB_METRES_PER_UNIT;
const DT = 1 / 72;
const cartridge = PLAYABLE_CARTRIDGES.world_1;
const picture = { width: 512, height: 512, close: () => undefined } as unknown as ImageBitmap;
const load = async () => {
  await Promise.all([sparkPicture, surgeStrip].map((p) => p.load(async () => new ArrayBuffer(4), async () => picture)));
};

const IDLE = { moveX: 0, moveZ: 0, scrubHeld: false, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false, aimWorldPos: null };

interface Pool {
  particles: SparkSlot[];
  particleInst: THREE.InstancedMesh;
}

function ride(view: 'cab' | 'table' = 'cab', reducedMotion = false) {
  const stage = new QuestStage();
  const city = stage.mount(cartridge, createDefaultSave());
  const { session } = city;
  const pool = stage.entities as unknown as Pool;
  const heading = 0.4;
  const frame: StageFrame = {
    nowSec: 1,
    frameDt: DT,
    view,
    metresPerUnit: view === 'cab' ? MPU : 0.02,
    reducedMotion,
    seat: { ...session.probePos, heading },
    eye: { ...session.probePos, y: session.probeY + 1.6 },
  };
  stage.setCabView(view === 'cab');
  session.setRunning(true);
  /** One drawn frame; the game's own steps in it (seconds each) are one of the same length unless given. */
  const next = (input: Partial<typeof IDLE> = {}, steps: readonly number[] = [DT]) => {
    for (const dt of steps) session.step(dt, { ...IDLE, ...input });
    frame.nowSec += DT;
    frame.seat = { ...session.probePos, heading };
    frame.eye = { ...session.probePos, y: session.probeY + 1.6 };
    frame.scrubbing = input.scrubHeld === true;
    stage.update(frame);
  };
  next();
  /** Everything a burst or the brush threw (not the drifting motes) that this frame drew, with what it is. */
  const thrown = () => pool.particles.flatMap((p, i) => (p.active && !p.ambient && p.age > 0 ? [{ i, p, is: stage.closeUp.sparks.kindOf(i) }] : []));
  return {
    stage,
    city,
    session,
    pool,
    heading,
    next,
    thrown,
    clear: () => pool.particles.forEach((p) => (p.active = false)),
  };
}

/** One of each, thrown at `pos` by the event itself. */
const EVENTS: { type: string; payload: (pos: { x: number; z: number }) => object; is: CabSpark; atCab: boolean }[] = [
  { type: 'spring:triggered', payload: (pos) => ({ pos }), is: CAB_SPARK.bubble, atCab: true },
  { type: 'mutans:popped', payload: (pos) => ({ pos, via: 'brush' }), is: CAB_SPARK.jelly, atCab: false },
  { type: 'floss:sliced', payload: (to) => ({ from: to, to, targetsHit: 1, surgeDelta: 0, zipped: false, epsCellsCracked: 0 }), is: CAB_SPARK.drop, atCab: false },
  { type: 'disclose:pulsed', payload: (origin) => ({ origin, durationSec: 4 }), is: CAB_SPARK.drop, atCab: true },
  { type: 'site:restored', payload: (pos) => ({ siteId: 'x', pos, districtIdx: 0, surgeDelta: 0 }), is: CAB_SPARK.bubble, atCab: false },
  { type: 'sucrose:shattered', payload: (pos) => ({ crystalId: 'x', pos, via: 'brush' }), is: CAB_SPARK.sugar, atCab: false },
  { type: 'stephan:buffered', payload: (pos) => ({ pos, remainingSec: 1 }), is: CAB_SPARK.drop, atCab: true },
  { type: 'eps:deflected', payload: (pos) => ({ pos, warnings: 1 }), is: CAB_SPARK.shell, atCab: true },
  { type: 'eps:cracked', payload: (pos) => ({ pos, cellsCracked: 3, via: 'floss' }), is: CAB_SPARK.shell, atCab: false },
  { type: 'fluorapatite:infused', payload: (pos) => ({ pos, cellsConverted: 3, durationSec: 1 }), is: CAB_SPARK.crystal, atCab: true },
  { type: 'beacon:collected', payload: (pos) => ({ beaconIndex: 0, pos, surgeDelta: 0 }), is: CAB_SPARK.star, atCab: true },
];

describe('sparks in the cab', () => {
  afterEach(() => {
    sparkPicture.resetForTest();
    surgeStrip.resetForTest();
  });

  it('every event throws its own kind: from the thing itself, or beside the road where the pilot sees it when it happens at the cab', async () => {
    await load();
    const s = ride();
    const emit = s.city.bus.emit.bind(s.city.bus) as (type: string, payload: object) => void;
    for (const e of EVENTS) {
      s.clear();
      s.next();
      s.clear();
      const seat = s.session.probePos;
      const pos = e.atCab ? { x: seat.x + 0.4, z: seat.z } : { x: seat.x + 4, z: seat.z + 1 };
      emit(e.type, e.payload(pos));
      s.next();
      const sparks = s.thrown();
      expect(sparks.length, e.type).toBeGreaterThanOrEqual(6);
      for (const { p, is } of sparks) {
        expect(is, e.type).toBe(e.is);
        if (e.atCab) {
          const dx = p.x - seat.x;
          const dz = p.z - seat.z;
          expect(Math.hypot(dx, dz) * MPU, e.type).toBeGreaterThan(1.3);
          const side = Math.abs(Math.atan2(Math.sin(Math.atan2(dz, dx) - s.heading), Math.cos(Math.atan2(dz, dx) - s.heading)));
          expect(side, e.type).toBeGreaterThan(0.4);
          expect(side, e.type).toBeLessThan(1);
        } else expect(Math.hypot(p.x - pos.x, p.z - pos.z), e.type).toBeLessThan(0.3);
      }
    }
    s.clear();
    emit('district:sealed', { districtIdx: 0, districtName: 'D', worldCleanRatio: 0.3 });
    s.next();
    expect(s.thrown().every(({ is }) => is === CAB_SPARK.star)).toBe(true);
    s.clear();
    helperWakeBurst(s.stage.entities, 10, 0, 10);
    s.next();
    expect(s.thrown().map(({ is }) => is)).toEqual(new Array(14).fill(CAB_SPARK.glint));
    s.stage.dispose();
  });

  it('a name is for one spark only: what the brush throws next is grey-blue foam and suds, and a drifting mote stays a dot', async () => {
    await load();
    const s = ride();
    s.clear();
    s.city.bus.emit('beacon:collected', { beaconIndex: 0, pos: { ...s.session.probePos }, surgeDelta: 0 });
    s.next();
    const slots = s.thrown().map(({ i }) => i);
    expect(slots.length).toBe(16);
    const colour = s.pool.particleInst.instanceColor!;
    for (const i of slots) Object.assign(s.pool.particles[i], { age: 0, r: 1, g: 1, b: 1 });
    // Aged past the frame just drawn first, so the slots hold new sparks that nobody named.
    for (const i of slots) s.pool.particles[i].active = false;
    s.next();
    for (const i of slots) Object.assign(s.pool.particles[i], { active: true, age: 0, life: 0.42 });
    s.next();
    const kinds = new Set(slots.map((i) => s.stage.closeUp.sparks.kindOf(i)));
    expect(kinds).toEqual(new Set([CAB_SPARK.puff, CAB_SPARK.suds]));
    for (const i of slots) {
      // Foam's own colour in the very first picture it is in, and never white.
      expect(colour.getX(i)).toBeCloseTo(FOAM_TINT);
      expect(colour.getZ(i)).toBeGreaterThan(colour.getX(i));
      expect(s.pool.particles[i].b).toBeLessThan(0.8);
    }
    Object.assign(s.pool.particles[slots[0]], { active: true, ambient: true, age: 0, life: 5, r: 0.5, g: 0.6, b: 0.7 });
    s.pool.particles[slots[0]].named = null;
    s.next();
    expect(s.stage.closeUp.sparks.kindOf(slots[0])).toBe(CAB_SPARK.dot);
    expect(s.pool.particles[slots[0]].r).toBe(0.5);
    s.stage.dispose();
  });

  it('the table keeps the flat game’s sparks, and a name given there is not for the cab', async () => {
    await load();
    const s = ride('table');
    const own = s.stage.closeUp.sparks;
    expect(s.pool.particleInst.geometry).not.toBe(own.geometry);
    s.clear();
    const slots = s.pool.particles;
    s.city.bus.emit('beacon:collected', { beaconIndex: 0, pos: { ...s.session.probePos }, surgeDelta: 0 });
    helperWakeBurst(s.stage.entities, 10, 0, 10);
    expect(slots.filter((p) => p.named)).toHaveLength(14);
    // The table's speeds and places are the web game's: all from the one point of the event.
    expect(new Set(slots.filter((p) => p.active && !p.named).map((p) => `${p.x},${p.z}`)).size).toBe(1);
    s.stage.setCabView(true);
    expect(s.pool.particleInst.geometry).toBe(own.geometry);
    expect(slots.filter((p) => p.named)).toHaveLength(0);
    s.stage.dispose();
  });

  it('never loom: one that drifts past the eye gets smaller, and all of them together cover little of the view', async () => {
    await load();
    const s = ride();
    const wide = (i: number) => s.stage.closeUp.sparks.geometry.getAttribute('aSpark').getY(i);
    const slot = s.pool.particles[3];
    const width = (metres: number) => {
      s.clear();
      const eye = { x: s.session.probePos.x, y: s.session.probeY + 1.6, z: s.session.probePos.z };
      Object.assign(slot, { active: true, ambient: false, still: false, x: eye.x + metres / MPU, y: eye.y, z: eye.z, vx: 0, vy: 0, vz: 0, age: 0.1, life: 5, size: 0.3, named: CAB_SPARK.jelly });
      s.next();
      return wide(3);
    };
    expect(width(5)).toBe(width(3));
    expect(width(3)).toBeGreaterThan(0.1);
    expect(width(0.5)).toBeCloseTo(0.5 * SPARK_WIDEST, 3);
    /** What the quads of everything thrown cover, as a share of an eye's view (90 by 86 degrees), overlaps counted again. */
    const share = () => {
      const eye = { x: s.session.probePos.x, y: s.session.probeY + 1.6, z: s.session.probePos.z };
      let sum = 0;
      for (const { i, p } of s.thrown()) {
        const ahead = (p.x - eye.x) * Math.cos(s.heading) + (p.z - eye.z) * Math.sin(s.heading);
        const off = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) * MPU;
        if (ahead > 0 && off > 0.4) sum += (wide(i) / off) ** 2 / 3.74;
      }
      return sum;
    };
    s.clear();
    let scrubbing = 0;
    for (let t = 0; t < 4; t += DT) {
      s.next({ scrubHeld: true, moveX: 0.6 * Math.cos(s.heading), moveZ: 0.6 * Math.sin(s.heading) });
      scrubbing = Math.max(scrubbing, share());
    }
    expect(scrubbing).toBeGreaterThan(0.01);
    expect(scrubbing).toBeLessThan(0.14);
    const emit = s.city.bus.emit.bind(s.city.bus) as (type: string, payload: object) => void;
    for (const e of EVENTS) {
      s.clear();
      s.next();
      const seat = s.session.probePos;
      emit(e.type, e.payload(e.atCab ? { x: seat.x, z: seat.z } : { x: seat.x + 2 * Math.cos(s.heading), z: seat.z + 2 * Math.sin(s.heading) }));
      let most = 0;
      for (let t = 0; t < 1; t += DT) {
        s.next();
        most = Math.max(most, share());
      }
      expect(most, e.type).toBeLessThan(0.13);
    }
    s.stage.dispose();
  });

  it('are plain soft dots until their picture is there', async () => {
    const s = ride();
    const { uniforms } = s.stage.closeUp.sparks.material;
    expect(uniforms.uSparkPicture.value).toBe(0);
    await load();
    s.next();
    expect(uniforms.uSparkPicture.value).toBe(1);
    expect(uniforms.uSparkShapes.value).toBe(sparkPicture.texture);
    s.stage.dispose();
  });

  it('a sealed zone keeps its stars to the end while a Surge rolls, the brush foams and mounds pop; the table keeps its own number of sparks', async () => {
    await load();
    const s = ride();
    s.session.surgeMeter = SURGE_MAX;
    s.next({ fireRinseRequested: true, scrubHeld: true });
    s.city.bus.emit('district:sealed', { districtIdx: 0, sealedCount: 1 } as never);
    s.next({ scrubHeld: true });
    const stars = s.thrown().filter(({ is }) => is === CAB_SPARK.star);
    expect(stars).toHaveLength(60);
    const seat = s.session.probePos;
    for (let k = 0; k < 8; k++) moundPopBurst(s.stage.entities, seat.x + 2, s.session.probeY, seat.z + k * 0.3, 0x99aa33);
    const born = stars.map(({ p }) => p.life);
    for (let t = DT; t < 1.2; t += DT) {
      s.next({ scrubHeld: true });
      stars.forEach(({ i, p }, k) => {
        if (t < born[k] - 3 * DT) expect(p.active && s.stage.closeUp.sparks.kindOf(i) === CAB_SPARK.star, `star ${k} of ${born[k]} s, ${t.toFixed(2)} s on`).toBe(true);
      });
    }
    // At the table a spark is a little solid, and none of the cab's is left standing past its slots.
    s.stage.setCabView(false);
    expect(s.pool.particleInst.count).toBe(QUALITY_TIER_SPECS.medium.particleCap);
    expect(s.pool.particles.slice(QUALITY_TIER_SPECS.medium.particleCap).some((p) => p.active)).toBe(false);
    s.stage.dispose();
  });

  it('each one ends gone, and under Reduce Motion only its strength changes', () => {
    const pose: SparkPose = { size: 1, turn: 0, stretch: 1, cover: 1 };
    for (const spark of Object.values(CAB_SPARK) as CabSpark[]) {
      const life = 0.6;
      let last = 1;
      for (let age = life * 0.6; age <= life; age += DT) {
        const { cover } = sparkPose(spark.act, age, life, 3, false, pose);
        expect(cover).toBeLessThanOrEqual(last + 1e-9);
        last = cover;
      }
      expect(sparkPose(spark.act, life, life, 3, false, pose).cover).toBe(0);
      const first = { ...sparkPose(spark.act, 0.1, life, 3, true, pose) };
      for (let age = 0; age <= life; age += DT) {
        const p = sparkPose(spark.act, age, life, 3, true, pose);
        expect([p.size, p.turn, p.stretch]).toEqual([first.size, first.turn, first.stretch]);
        expect(p.cover).toBeGreaterThanOrEqual(0);
        expect(p.cover).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('foam round the brush', () => {
  afterEach(() => {
    sparkPicture.resetForTest();
    surgeStrip.resetForTest();
  });

  /** Scrubs for `sec` seconds driving forward; every clump as it is each frame. */
  function scrub(s: ReturnType<typeof ride>, sec: number, look: (clumps: { i: number; p: SparkSlot }[]) => void) {
    for (let t = 0; t < sec; t += DT) {
      s.next({ scrubHeld: true, moveX: 0.6 * Math.cos(s.heading), moveZ: 0.6 * Math.sin(s.heading) });
      look(s.thrown().filter(({ is }) => is === CAB_SPARK.clump));
    }
  }

  it('lies on the street in front of the brush and beside it, at most 12 clumps, and is pushed along', async () => {
    await load();
    const s = ride();
    const born = new Map<SparkSlot, { x: number; z: number }>();
    let most = 0;
    let pushed = 0;
    let sides = 0;
    scrub(s, 5, (clumps) => {
      most = Math.max(most, clumps.length);
      for (const { p } of clumps) {
        const up = (p.y - s.city.drawnGround(p.x, p.z)) * MPU;
        expect(up).toBeGreaterThan(0);
        expect(up).toBeLessThan(0.15);
        const at = born.get(p);
        if (p.age <= DT * 1.5) {
          born.set(p, { x: p.x, z: p.z });
          const dx = p.x - s.session.probePos.x;
          const dz = p.z - s.session.probePos.z;
          const ahead = (dx * Math.cos(s.session.probeFacingRad) + dz * Math.sin(s.session.probeFacingRad)) * MPU;
          const aside = (-dx * Math.sin(s.session.probeFacingRad) + dz * Math.cos(s.session.probeFacingRad)) * MPU;
          // Never under the pilot (hidden by the dash), never among the bristles (0.9 m ahead).
          expect(ahead).toBeGreaterThan(0.75);
          expect(Math.hypot(ahead - 0.9, aside)).toBeGreaterThan(0.35);
          sides |= aside > 0 ? 1 : 2;
        } else if (at) pushed = Math.max(pushed, Math.hypot(p.x - at.x, p.z - at.z));
      }
    });
    expect(most).toBeGreaterThanOrEqual(10);
    expect(most).toBeLessThanOrEqual(FOAM_CLUMP.max);
    expect(pushed).toBeGreaterThan(0.3);
    expect(sides).toBe(3);
    // The brush is lifted: no more foam, and what lies there goes.
    for (let t = 0; t < FOAM_CLUMP.lifeSec + 0.1; t += DT) s.next();
    expect(s.thrown().filter(({ is }) => is === CAB_SPARK.clump)).toHaveLength(0);
    s.stage.dispose();
  });

  it('lies on the street as it is drawn: in the grooves between teeth and on the gum folds', async () => {
    await load();
    const s = ride();
    // Along the groove of a molar, and up to the open seam between two zones.
    for (const [x, z, facing] of [[53, 19, -Math.PI / 2], [20.6, 18, 0]]) {
      let apart = 0;
      let seen = 0;
      for (let t = 0; t < 3; t += DT) {
        s.session.probePos.x = x;
        s.session.probePos.z = z;
        s.session.probeFacingRad = facing;
        s.next({ scrubHeld: true });
        for (const { p, is } of s.thrown()) {
          if (is !== CAB_SPARK.clump) continue;
          seen++;
          const street = s.city.drawnGround(p.x, p.z);
          apart = Math.max(apart, Math.abs(street - sampleTerrainHeight(cartridge, p.x, p.z)));
          expect(p.y - street, `${x}, ${z}`).toBeGreaterThan(0);
          expect(p.y - street, `${x}, ${z}`).toBeLessThan(0.12 / MPU);
        }
      }
      expect(seen).toBeGreaterThan(500);
      // The game's own smooth height is another one there.
      expect(apart).toBeGreaterThan(0.08);
    }
    s.stage.dispose();
  });

  it('is drawn on the street from its very first frame, whatever its slot last held', async () => {
    await load();
    const s = ride();
    const m = new THREE.Matrix4();
    let born = 0;
    for (const p of s.pool.particles) p.y = 40;
    scrub(s, 6, (clumps) => {
      for (const { i, p } of clumps) {
        if (p.age > DT * 1.5) continue;
        born++;
        s.pool.particleInst.getMatrixAt(i, m);
        const up = (m.elements[13] - s.city.drawnGround(m.elements[12], m.elements[14])) * MPU;
        expect(up).toBeGreaterThan(0);
        expect(up).toBeLessThan(0.12);
      }
    });
    expect(born).toBeGreaterThan(30);
    s.stage.dispose();
  });

  it('is pushed as fast as the craft goes, though the game steps 60 times a second and the headset draws 72; a jump pushes nothing', async () => {
    await load();
    const s = ride();
    const drive = { scrubHeld: true, moveX: 0.6 * Math.cos(s.heading), moveZ: 0.6 * Math.sin(s.heading) };
    let due = 0;
    const frame = () => {
      due += DT * 60;
      const steps = Math.floor(due + 1e-9);
      due -= steps;
      s.next(drive, new Array<number>(steps).fill(1 / 60));
    };
    const seen = new Set<string>();
    const speeds: number[] = [];
    for (let i = 0; i < 72 * 3; i++) {
      frame();
      if (i < 40) continue;
      for (const { i: slot, p, is } of s.thrown()) {
        if (is !== CAB_SPARK.clump || p.age > DT * 1.5 || seen.has(`${slot}@${i}`) || seen.has(`${slot}@${i - 1}`)) continue;
        seen.add(`${slot}@${i}`);
        speeds.push(Math.hypot(p.vx, p.vz) / s.session.probeSpeed);
      }
    }
    expect(speeds.length).toBeGreaterThan(8);
    for (const v of speeds) {
      expect(v).toBeGreaterThan(0.7);
      expect(v).toBeLessThan(1.05);
    }
    // The end of a zip: the craft stands somewhere else, and the foam laid there lies where it is laid.
    for (let k = 0; k < 12; k++) {
      s.clear();
      s.session.probePos.x += k % 2 ? 3 : -3;
      s.next({ scrubHeld: true }, []);
      for (const { p, is } of s.thrown()) if (is === CAB_SPARK.clump) expect(Math.hypot(p.vx, p.vz)).toBeLessThan(0.5);
    }
    s.stage.dispose();
  });

  it('under Reduce Motion lies still', async () => {
    await load();
    const s = ride('cab', true);
    const born = new Map<SparkSlot, string>();
    let seen = 0;
    scrub(s, 2, (clumps) => {
      for (const { p } of clumps) {
        const at = `${p.x.toFixed(6)},${p.z.toFixed(6)}`;
        if (p.age <= DT * 1.5) born.set(p, at);
        else if (born.has(p)) {
          seen++;
          expect(at).toBe(born.get(p));
        }
      }
    });
    expect(seen).toBeGreaterThan(50);
    s.stage.dispose();
  });

  it('takes over from the pale glow on the street in the cab; the table keeps its glow and has no clumps', async () => {
    await load();
    const glow = (view: 'cab' | 'table') => {
      const s = ride(view);
      let strongest = 0;
      let clumps = 0;
      scrub(s, 0.6, () => {
        clumps += s.pool.particles.filter((p) => p.active && p.life === FOAM_CLUMP.lifeSec).length;
        const foam = s.city.enamel.material.uniforms.uFoam.value as THREE.Vector4[];
        strongest = Math.max(strongest, ...foam.map((f) => f.w));
      });
      s.stage.dispose();
      return { strongest, clumps };
    };
    const table = glow('table');
    const cab = glow('cab');
    expect(table.strongest).toBeGreaterThan(0.8);
    expect(table.clumps).toBe(0);
    expect(cab.clumps).toBeGreaterThan(0);
    expect(cab.strongest).toBeGreaterThan(0);
    expect(cab.strongest).toBeLessThan(table.strongest / 2);
  });
});

describe('the Surge’s water', () => {
  afterEach(() => {
    sparkPicture.resetForTest();
    surgeStrip.resetForTest();
  });

  /** A Surge; everything thrown while it runs, by kind, and how often the old bursts were asked for. */
  function surge(reducedMotion: boolean) {
    const s = ride('cab', reducedMotion);
    s.clear();
    const burst = vi.spyOn(s.stage.entities, 'spawnBurst');
    s.session.surgeMeter = SURGE_MAX;
    s.next({ fireRinseRequested: true });
    const kinds = new Set<CabSpark>();
    let highest = -9;
    let nearest = 9;
    for (let t = 0; t < 1; t += DT) {
      for (const { p, is } of s.thrown()) {
        kinds.add(is);
        if (p.age > DT * 1.5) continue;
        highest = Math.max(highest, (p.y - sampleTerrainHeight(cartridge, p.x, p.z)) * MPU);
        nearest = Math.min(nearest, Math.hypot(p.x - s.session.probePos.x, p.z - s.session.probePos.z) * MPU);
      }
      s.next();
    }
    const old = burst.mock.calls.filter(([b]) => [0x2dd4bf, 0x5eead4, 0x99f6e4].includes(b.colorHex)).length;
    s.stage.dispose();
    return { kinds, highest, nearest, old };
  }

  it('flies off the wave’s lip, never from beside the pilot, and the old spray round the cab stays away', async () => {
    await load();
    const w = surge(false);
    expect(w.old).toBe(0);
    expect(w.kinds).toEqual(new Set([CAB_SPARK.spray, CAB_SPARK.puff]));
    expect(w.nearest).toBeGreaterThan(1.3);
    expect(w.highest).toBeGreaterThan(0.6);
  });

  it('is not thrown under Reduce Motion', async () => {
    await load();
    const w = surge(true);
    expect(w.old).toBe(0);
    expect(w.kinds.size).toBe(0);
  });

  it('comes from the old spray when the wave’s picture is missing', async () => {
    await sparkPicture.load(async () => new ArrayBuffer(4), async () => picture);
    const w = surge(false);
    expect(w.old).toBe(4);
    expect(w.kinds).toEqual(new Set([CAB_SPARK.drop]));
  });
});
