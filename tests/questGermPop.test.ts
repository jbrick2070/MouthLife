import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CAB_EYE_BACK_M, CAB_EYE_HEIGHT_M, CAB_METRES_PER_UNIT } from '../src/quest/rig';
import { GERM_LIGHT_CAP, nearLeft, type VrEntityModelSet } from '../src/quest/stage/germLook';
import { GERM_POP, GERM_POP_CAP, GERM_POP_STILL_SEC, germPopShape, type GermPopShape } from '../src/quest/stage/germPop';
import type { PropMesh } from '../src/quest/stage/propAssets';
import { QuestStage, type StageFrame } from '../src/quest/stage/QuestStage';
import { CAB_SPARK, sparkPicture, type SparkSlot } from '../src/quest/stage/sparkShapes';
import { TUNING } from '../src/quest/tuning';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// A popped germ's body in the cab (src/quest/stage/germPop.ts), and how germs, crystals and colonies leave
// as the eye comes close (germLook.ts).

const MPU = CAB_METRES_PER_UNIT;
const DT = 1 / 72;
const cartridge = PLAYABLE_CARTRIDGES.world_1;
const IDLE = { moveX: 0, moveZ: 0, scrubHeld: false, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false, aimWorldPos: null };

/** Models one unit across, so an instance's scale is its size. */
function models(): VrEntityModelSet {
  const mesh: PropMesh = {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    colors: new Float32Array(9).fill(1),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    mask: null,
    indices: new Uint16Array([0, 1, 2]),
    vertexCount: 3,
    indexCount: 3,
    min: [0, 0, 0],
    max: [1, 1, 0],
    materialCount: 1,
  };
  const pair = () => ({ mesh, color: new THREE.DataTexture(new Uint8Array(4).fill(255), 1, 1), normal: new THREE.DataTexture(new Uint8Array(4).fill(255), 1, 1) });
  return { germNear: pair(), germLight: pair(), sugarLight: pair(), colonyLight: pair() };
}

interface Batch {
  particles: SparkSlot[];
  mutansInst: THREE.InstancedMesh;
  mutansAuraInst: THREE.InstancedMesh;
}

const m = new THREE.Matrix4();
const e = new THREE.Vector3();
/** Every drawn instance: where it stands, and how wide and high it is. */
function drawn(mesh: THREE.InstancedMesh) {
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    // The wheel is turned about its own axle, so its height is the reach of its x and y axes upward.
    const up = Math.hypot(m.elements[1], m.elements[5]);
    const across = Math.hypot(m.elements[0], m.elements[2], m.elements[4], m.elements[6]);
    e.setFromMatrixPosition(m);
    return { x: e.x, y: e.y, z: e.z, up, across };
  });
}

function ride(view: 'cab' | 'table' = 'cab', reducedMotion = false) {
  const stage = new QuestStage();
  const city = stage.mount(cartridge, createDefaultSave());
  const { session } = city;
  const em = stage.attachEntityModels(models())!;
  const fx = stage.entities as unknown as Batch;
  const frame: StageFrame = {
    nowSec: 1,
    frameDt: DT,
    view,
    metresPerUnit: view === 'cab' ? MPU : 0.02,
    reducedMotion,
    seat: { ...session.probePos, heading: 0 },
    eye: { ...session.probePos, y: session.probeY + 1.6 },
  };
  stage.setCabView(view === 'cab');
  session.setRunning(true);
  session.mutans.length = 0;
  const draw = () => {
    frame.nowSec += DT;
    frame.seat = { ...session.probePos, heading: 0 };
    frame.eye = { ...session.probePos, y: session.probeY + 1.6 };
    stage.update(frame);
  };
  const next = (input: Partial<typeof IDLE> = {}) => {
    session.step(DT, { ...IDLE, ...input });
    draw();
  };
  /** A germ standing `metres` from the eye, `turn` radians to the side, one touch of the brush from popping. */
  const germ = (metres: number, turn = 0, id = 1) => {
    const g = { id, pos: { x: session.probePos.x + (Math.cos(turn) * metres) / MPU, z: session.probePos.z + (Math.sin(turn) * metres) / MPU }, vel: { x: 0, z: 0 }, hopPhase: 0, hp: 0.01, stunRemaining: 0, acidDropCooldown: 99, parentSucroseId: 'x' };
    session.mutans.push(g as unknown as (typeof session.mutans)[number]);
    return g;
  };
  const bodies = () => [...drawn(em.germNearMesh), ...drawn(em.germLightMesh)];
  const jelly = () => fx.particles.filter((p, i) => p.active && !p.ambient && p.age > 0 && stage.closeUp.sparks.kindOf(i) === CAB_SPARK.jelly);
  return { stage, city, session, em, fx, next, draw, germ, bodies, jelly };
}

describe('a popped germ in the cab', () => {
  beforeEach(async () => {
    await sparkPicture.load(async () => new ArrayBuffer(4), async () => ({ width: 512, height: 512, close: () => undefined }) as unknown as ImageBitmap);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    sparkPicture.resetForTest();
  });

  it('swells, squashes flat and bursts into jelly, in about a quarter of a second and never missing before', () => {
    const s = ride();
    const g = s.germ(1.72);
    s.next();
    const [alive] = s.bodies();
    const popped: string[] = [];
    s.city.bus.on('mutans:popped', ({ via }) => popped.push(via));
    s.next({ scrubHeld: true });
    expect(popped).toEqual(['brush']);
    // The game has forgotten it at once; the picture has not, and it starts from what it was.
    expect(s.session.mutans).toHaveLength(0);
    expect(s.bodies()).toHaveLength(1);
    expect(s.bodies()[0].up).toBeCloseTo(alive.up, 2);
    expect(Math.hypot(s.bodies()[0].x - g.pos.x, s.bodies()[0].z - g.pos.z)).toBeLessThan(0.1);
    const shown: { t: number; up: number; across: number; drops: number }[] = [];
    for (let t = DT; t < 0.4; t += DT) {
      s.next();
      const [b] = s.bodies();
      shown.push({ t, up: (b?.up ?? 0) / alive.up, across: (b?.across ?? 0) / alive.across, drops: s.jelly().length });
    }
    const at = (from: number, to: number) => shown.filter((f) => f.t >= from && f.t <= to);
    expect(Math.max(...at(0.05, 0.1).map((f) => f.up))).toBeGreaterThan(1.2);
    expect(Math.min(...at(0.13, 0.18).map((f) => f.up))).toBeLessThan(0.45);
    expect(Math.max(...at(0.13, 0.18).map((f) => f.across))).toBeGreaterThan(1.2);
    expect(at(0, 0.2).every((f) => f.up > 0)).toBe(true);
    expect(at(0.28, 1).every((f) => f.up === 0)).toBe(true);
    // The drops fly as it is squashed, not before.
    expect(at(0, GERM_POP.burst - DT).every((f) => f.drops === 0)).toBe(true);
    expect(Math.max(...shown.map((f) => f.drops))).toBeGreaterThanOrEqual(10);
    s.stage.dispose();
  });

  it('throws its jelly out and away from the pilot, and it lands on the street', () => {
    // Each drop is thrown by chance: thirty pops, the same thirty in every run.
    let seed = 7;
    vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const s = ride();
    const probe = s.session.probePos;
    let nearest = 9;
    let lowest = 9;
    let highest = 0;
    let popped = 0;
    s.city.bus.on('mutans:popped', () => popped++);
    for (let pop = 0; pop < 30; pop++) {
      // Only this germ (the sugar breeds others as the run goes on).
      s.session.mutans.length = 0;
      s.germ(1.72, 0, 1000 + pop);
      s.next();
      s.next({ scrubHeld: true });
      for (let t = 0; t < 1.1; t += DT) {
        s.next();
        for (const p of s.jelly()) {
          const up = (p.y - sampleTerrainHeight(cartridge, p.x, p.z)) * MPU;
          // The eye sits over HYDRA-1's back; the germ stands ahead of it, along +x.
          const fromEye = Math.hypot((p.x - probe.x) * MPU + CAB_EYE_BACK_M, (p.z - probe.z) * MPU, CAB_EYE_HEIGHT_M - up);
          nearest = Math.min(nearest, fromEye);
          lowest = Math.min(lowest, up);
          highest = Math.max(highest, up);
        }
      }
    }
    expect(popped).toBe(30);
    expect(nearest).toBeGreaterThan(1.4);
    expect(lowest).toBeGreaterThan(0);
    // Below the eye.
    expect(highest).toBeLessThan(CAB_EYE_HEIGHT_M - 0.2);
    expect(highest).toBeGreaterThan(0.35);
    s.stage.dispose();
  });

  it('under Reduce Motion only shrinks away, and nothing flies', () => {
    const s = ride('cab', true);
    s.germ(1.72);
    s.next();
    const [alive] = s.bodies();
    s.next({ scrubHeld: true });
    let last = alive.up + 1e-6;
    for (let t = DT; t < 0.4; t += DT) {
      s.next();
      const up = s.bodies()[0]?.up ?? 0;
      expect(up).toBeLessThanOrEqual(last);
      if (t > GERM_POP_STILL_SEC + DT) expect(up).toBe(0);
      last = up;
      for (const p of s.jelly()) expect([p.vx, p.vy, p.vz]).toEqual([0, 0, 0]);
    }
    s.stage.dispose();
  });

  it('of many popped at once the four nearest keep a body; the others, and one under the cab, burst at once', () => {
    const s = ride();
    const far = [1.7, 2.4, 3, 3.6, 4.2, 5];
    far.forEach((d, i) => s.germ(d, i * 0.4, i + 1));
    s.germ(0.9, -0.5, 9);
    s.next();
    expect(s.bodies()).toHaveLength(far.length);
    const at = s.session.mutans.map((g) => ({ ...g.pos }));
    s.session.mutans.length = 0;
    // Farthest first: the pool is full before the near ones come.
    for (const pos of at.reverse()) s.city.bus.emit('mutans:popped', { pos, via: 'seal' });
    s.draw();
    const kept = s.bodies().map((b) => Math.hypot(b.x - s.session.probePos.x, b.z - s.session.probePos.z) * MPU);
    expect(kept).toHaveLength(GERM_POP_CAP);
    expect(Math.max(...kept)).toBeLessThan(3.7);
    // Every germ without a body has thrown its drops where it stood: the two that lost theirs to nearer ones too.
    const without = at.filter((p) => !s.bodies().some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.1));
    expect(without).toHaveLength(at.length - GERM_POP_CAP);
    for (const p of without) expect(s.jelly().filter((j) => Math.hypot(j.x - p.x, j.z - p.z) < 0.6).length, `drops at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBeGreaterThanOrEqual(6);
    // Once: the four that kept a body throw theirs as it bursts, and nobody throws twice.
    const thrown = s.jelly().length;
    s.draw();
    expect(s.jelly()).toHaveLength(thrown);
    expect(s.em.germLightMesh.instanceMatrix.count).toBe(GERM_LIGHT_CAP + GERM_POP_CAP);
    s.stage.dispose();
  });

  it('at the table is the flat game’s burst, at once and with no body', () => {
    const s = ride('table');
    s.germ(1.72);
    s.next();
    s.next({ scrubHeld: true });
    expect(s.session.mutans).toHaveLength(0);
    expect(s.em.pops.bodies.some((b) => b.live)).toBe(false);
    expect(s.fx.particles.filter((p) => p.active && !p.ambient && p.life === 0.4)).toHaveLength(6);
    s.stage.dispose();
  });

  it('has a shape that never jumps and ends at nothing', () => {
    const shape: GermPopShape = { wide: 1, high: 1, deep: 1, thin: 0 };
    for (const still of [false, true]) {
      let last = { ...germPopShape(0, still, shape) };
      expect(last).toEqual({ wide: 1, high: 1, deep: 1, thin: 0 });
      for (let t = 0.004; t <= GERM_POP.gone + 0.004; t += 0.004) {
        const now = germPopShape(t, still, shape);
        expect(Math.abs(now.high - last.high)).toBeLessThan(0.09);
        expect(Math.abs(now.wide - last.wide)).toBeLessThan(0.09);
        last = { ...now };
      }
      expect(last.high).toBe(0);
    }
  });
});

describe('things on the street close to the eye', () => {
  it('shrink and sink away whole, never thinned out into dots', () => {
    const gone = TUNING.germNearFadeGoneM.value;
    // The brush holds a germ at 1.76 m from HYDRA-1's middle: whole there.
    expect(TUNING.germNearFadeWholeM.value).toBeLessThanOrEqual(1.7);
    expect(nearLeft(1.7, gone, TUNING.germNearFadeWholeM.value)).toBe(1);
    const s = ride();
    const place = (metres: number) => {
      s.session.mutans.length = 0;
      s.germ(metres);
      const at = { x: s.session.probePos.x + metres / MPU, z: s.session.probePos.z };
      for (const site of s.session.sites) site.pos = { x: at.x + 60, z: at.z };
      for (const c of s.session.sucroseCrystals) c.pos = { x: at.x + 60, z: at.z };
      s.session.sites[0].pos = { ...at };
      s.session.sucroseCrystals[0].pos = { ...at };
      s.draw();
      const near = (mesh: THREE.InstancedMesh) => drawn(mesh).filter((i) => Math.abs(i.x - at.x) < 1);
      return [[...near(s.em.germNearMesh), ...near(s.em.germLightMesh)], near(s.em.sugarMesh), near(s.em.colonyMesh)];
    };
    // The brush reaches crystals and germs 2.2 m from HYDRA-1's middle, 2.5 m from the eye.
    const whole = place(2.5).map(([i]) => i);
    expect(place(9).map(([i]) => i.up)).toEqual(whole.map((i) => i.up));
    let last = whole.map((i) => i.up);
    for (const metres of [2.1, 1.9, 1.75, 1.6, 1.5, 1.4, 1.3, 1.2]) {
      const now = place(metres);
      now.forEach(([i], k) => {
        expect(i.up).toBeLessThanOrEqual(last[k] + 1e-6);
        // It goes down as it shrinks: its foot is never above the street.
        if (k > 0) expect(i.y).toBeLessThanOrEqual(sampleTerrainHeight(cartridge, i.x, i.z) + 0.05);
      });
      last = now.map(([i]) => i.up);
    }
    // Under the brush (1.4 m from the eye) little is left, inside 1.15 m nothing.
    expect(place(1.4).every(([i], k) => i.up < whole[k].up * 0.3)).toBe(true);
    expect(place(1.14).every((l) => l.length === 0)).toBe(true);
    for (const mesh of [s.em.germNearMesh, s.em.germLightMesh, s.em.sugarMesh, s.em.colonyMesh]) expect((mesh.material as THREE.ShaderMaterial).fragmentShader).not.toContain('discard');
    s.stage.dispose();
  });

  it('a germ has no flat ring under it in the cab; the table and the next city have it again', () => {
    const s = ride();
    s.germ(3);
    s.next();
    expect(s.fx.mutansAuraInst.visible).toBe(false);
    s.stage.setCabView(false);
    s.stage.unmount();
    expect(s.fx.mutansAuraInst.visible).toBe(true);
    expect(s.fx.mutansInst.visible).toBe(true);
    s.stage.dispose();
    const t = ride('table');
    t.germ(3);
    t.next();
    expect(t.fx.mutansAuraInst.visible).toBe(true);
    t.stage.dispose();
  });
});
