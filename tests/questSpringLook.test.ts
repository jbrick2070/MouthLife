import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { decodeProp, type PropMesh } from '../src/quest/stage/propAssets';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { QuestSprings, springBaseY, springFill, SPRING_LEVEL, SPRING_RECHARGE_SEC, SPRING_RIM, SPRING_SINK } from '../src/quest/stage/springLook';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const ROOT = path.resolve(__dirname, '..');
const shipped = (name: string): PropMesh => {
  const b = fs.readFileSync(path.join(ROOT, 'src/quest/assets/vr', `${name}.mlp`));
  return decodeProp(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), name);
};
const points = (m: PropMesh) => Array.from({ length: m.vertexCount }, (_, i) => ({ x: m.positions[i * 3], y: m.positions[i * 3 + 1], z: m.positions[i * 3 + 2], r: Math.hypot(m.positions[i * 3], m.positions[i * 3 + 2]) }));
const everySpring = Object.values(PLAYABLE_CARTRIDGES).flatMap((c) => c.salivaSprings.map((s, i) => ({ c, s, i })));

describe('the spring models as shipped', () => {
  const basin = points(shipped('vr_spring'));
  const water = points(shipped('vr_spring_water'));

  it('are a low basin no wider than the old ring, with the water inside it, for about 1,500 triangles', () => {
    expect((shipped('vr_spring').indexCount + shipped('vr_spring_water').indexCount) / 3).toBeLessThanOrEqual(1600);
    expect(Math.max(...basin.map((p) => p.r))).toBeLessThanOrEqual(1);
    expect(Math.max(...basin.map((p) => p.y))).toBeCloseTo(SPRING_RIM, 1);
    expect(Math.max(...water.map((p) => p.r))).toBeLessThanOrEqual(0.84);
    // The water's own zero is its level, so it can be flattened there; its edge lies on it, under the rim.
    expect(Math.min(...water.map((p) => p.y))).toBeGreaterThanOrEqual(-0.001);
    for (const p of water.filter((q) => q.r > 0.8)) expect(p.y).toBeLessThan(0.02);
    expect(SPRING_LEVEL).toBeLessThan(SPRING_RIM - 0.05);
    // It wells up over the rim: a full spring is seen from afar.
    expect(SPRING_LEVEL + Math.max(...water.map((p) => p.y))).toBeGreaterThan(SPRING_RIM + 0.1);
  });

  it('keep the inner wall down past the level of a used spring', () => {
    const wall = basin.filter((p) => p.r > 0.7 && p.r < 0.84 && p.y > 0);
    expect(Math.min(...wall.map((p) => p.y))).toBeLessThan(SPRING_LEVEL - SPRING_SINK);
  });

  it('stand level in every city: the rim clear of the street all round, the foot in it all round', () => {
    const foot = basin.filter((p) => p.y < -0.5);
    const footY = Math.max(...foot.map((p) => p.y));
    const footR = Math.max(...foot.map((p) => p.r));
    expect(foot.length).toBeGreaterThan(8);
    expect(everySpring.length).toBeGreaterThan(15);
    for (const { c, s, i } of everySpring) {
      const base = springBaseY(c, s.x, s.z);
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        const at = (r: number) => sampleTerrainHeight(c, s.x + Math.cos(a) * r, s.z + Math.sin(a) * r);
        expect(base + SPRING_RIM - at(0.97), `${c.id} spring ${i}: the rim over the street`).toBeGreaterThan(0.15);
        expect(at(footR) - (base + footY), `${c.id} spring ${i}: the foot in the street`).toBeGreaterThan(0.05);
      }
    }
  });

  it('stand with their foot in the street as it is drawn too, whose cracks lie lower than the game’s ground, in a soft shade that lies on it', () => {
    for (const c of Object.values(PLAYABLE_CARTRIDGES)) {
      const stage = new QuestStage();
      const city = stage.mount(c, createDefaultSave());
      const street = city.drawnGround;
      const model = shipped('vr_spring');
      const pair = { mesh: model, color: new THREE.Texture(), normal: new THREE.Texture() };
      const springs = new QuestSprings({ basin: pair, water: pair }, c, 0xffffff, street);
      const stands = springs.basin.geometry.getAttribute('position');
      const foot = Array.from({ length: stands.count }, (_v, i) => ({ x: stands.getX(i), y: stands.getY(i), z: stands.getZ(i), r: Math.hypot(stands.getX(i), stands.getZ(i)) })).filter((p) => p.y < -0.5);
      for (const s of c.salivaSprings) for (const p of foot) expect(street(s.x + p.x, s.z + p.z) - springBaseY(c, s.x, s.z) - p.y).toBeGreaterThan(0.1);
      const at = springs.shade.geometry.getAttribute('position');
      const dark = springs.shade.geometry.getAttribute('aShade');
      expect(at.count).toBeGreaterThan(40 * c.salivaSprings.length);
      const footR = Math.max(...foot.map((p) => p.r));
      for (let i = 0; i < at.count; i++) {
        expect(at.getY(i) - street(at.getX(i), at.getZ(i))).toBeCloseTo(0.015, 3);
        const r = Math.min(...c.salivaSprings.map((s) => Math.hypot(at.getX(i) - s.x, at.getZ(i) - s.z)));
        // Darkest where the foot stands in the street, nothing left at its edge.
        if (r < footR) expect(dark.getX(i)).toBe(1);
        if (r > 1.7) expect(dark.getX(i)).toBe(0);
      }
      expect(springs.shade.renderOrder).toBeLessThan(0);
      springs.dispose({ springInst: {} });
      stage.dispose();
    }
  });
});

describe('a spring’s water', () => {
  it('drains at once when used, stays low, and is full again just as the spring is ready', () => {
    expect(springFill(0, false)).toBe(1);
    expect(springFill(SPRING_RECHARGE_SEC, false)).toBeCloseTo(1);
    expect(springFill(SPRING_RECHARGE_SEC - 0.4, false)).toBe(0);
    expect(springFill(1, false)).toBe(0);
    expect(springFill(0.02, false)).toBeGreaterThan(0.95);
    // Never a jump: at 60 frames a second no step is over a tenth.
    for (let t = SPRING_RECHARGE_SEC; t > 0; t -= 1 / 60) expect(Math.abs(springFill(t, false) - springFill(t - 1 / 60, false))).toBeLessThan(0.1);
  });

  it('is either full or low under Reduce Motion', () => {
    for (const left of [3, 2.9, 1, 0.3, 0.01]) expect(springFill(left, true)).toBe(0);
    expect(springFill(0, true)).toBe(1);
  });
});

describe('the springs on the stage', () => {
  let missing = '';
  beforeEach(() => {
    vi.resetModules();
    missing = '';
    // The loaders' own fetch, answered from the shipped files (no picture decoder here: the pictures stay null).
    vi.stubGlobal('fetch', async (url: string) => {
      if (missing && url.includes(missing)) return new Response(null, { status: 404 });
      return new Response(fs.readFileSync(path.join(ROOT, url.split('?')[0])));
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function city(id = 'world_1') {
    const { loadVrSpring, vrSpringNow, vrSpringSettled } = await import('../src/quest/stage/springLook');
    const { ENTITY_MODEL_PROGRAM_KEY, vrEntityModelsNow } = await import('../src/quest/stage/germLook');
    const { QuestStage } = await import('../src/quest/stage/QuestStage');
    expect(vrSpringSettled()).toBe(false);
    await loadVrSpring(1);
    expect(vrSpringSettled()).toBe(true);
    const stage = new QuestStage();
    const mounted = stage.mount(PLAYABLE_CARTRIDGES[id], createDefaultSave());
    stage.attachEntityModels(vrEntityModelsNow()!);
    const ring = (stage.entities as unknown as { springInst: THREE.InstancedMesh }).springInst;
    const frame = (nowSec: number, more: { view?: 'cab' | 'table'; reducedMotion?: boolean; eye?: { x: number; y: number; z: number } } = {}) =>
      stage.update({ nowSec, frameDt: 0.1, eye: { x: 30, y: 1, z: 20 }, metresPerUnit: 1, view: 'cab', reducedMotion: false, ...more });
    const water = (i: number) => {
      const w = mounted.springs!.water;
      const m = new THREE.Matrix4();
      const c = new THREE.Color();
      w.getMatrixAt(i, m);
      w.getColorAt(i, c);
      const p = new THREE.Vector3();
      const s = new THREE.Vector3();
      m.decompose(p, new THREE.Quaternion(), s);
      return { p, well: s.y, light: c.r + c.g + c.b, turn: Math.atan2(-m.elements[2], m.elements[0]) };
    };
    return { stage, mounted, ring, frame, water, spring: vrSpringNow(), key: ENTITY_MODEL_PROGRAM_KEY };
  }

  it('that stall hold the germs, the city and the cab back for three seconds at most, and are there for the next city', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.useFakeTimers();
    let answer = (): void => undefined;
    const held = new Promise<void>((r) => (answer = r));
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('vr_spring_water')) await held;
      return new Response(fs.readFileSync(path.join(ROOT, url.split('?')[0])));
    });
    try {
      const { loadVrSpring, vrSpringNow, vrSpringSettled } = await import('../src/quest/stage/springLook');
      const { vrEntityModelsNow } = await import('../src/quest/stage/germLook');
      void loadVrSpring(1);
      await vi.waitFor(() => expect(vrEntityModelsNow()).not.toBeNull());
      await vi.advanceTimersByTimeAsync(2800);
      expect(vrSpringSettled()).toBe(false);
      await vi.advanceTimersByTimeAsync(400);
      expect(vrSpringSettled()).toBe(true);
      expect(vrSpringNow()).toBeNull();
      answer();
      await vi.waitFor(() => expect(vrSpringNow()).not.toBeNull());
    } finally {
      vi.useRealTimers();
    }
  });

  it('take the rings’ place in the cab, one basin at each spring, on the entity models’ one program', async () => {
    const { stage, mounted, ring, frame, key } = await city();
    frame(1);
    const springs = mounted.springs!;
    expect(ring.visible).toBe(false);
    expect(springs.group.visible).toBe(true);
    expect(springs.basin.count).toBe(mounted.cartridge.salivaSprings.length);
    expect(springs.water.count).toBe(springs.basin.count);
    const m = new THREE.Matrix4();
    mounted.cartridge.salivaSprings.forEach((s, i) => {
      springs.basin.getMatrixAt(i, m);
      expect(m.elements[12]).toBeCloseTo(s.x);
      expect(m.elements[14]).toBeCloseTo(s.z);
      expect(m.elements[13]).toBeCloseTo(springBaseY(mounted.cartridge, s.x, s.z));
    });
    for (const mesh of [springs.basin, springs.water]) {
      expect((mesh.material as THREE.ShaderMaterial).customProgramCacheKey()).toBe(key);
      expect(mesh.instanceColor).not.toBeNull();
    }
    // The table keeps the rings, and so does the stage once the city is gone.
    frame(2, { view: 'table' });
    expect(ring.visible).toBe(true);
    expect(springs.group.visible).toBe(false);
    frame(3);
    expect(ring.visible).toBe(false);
    stage.unmount();
    expect(ring.visible).toBe(true);
    expect(springs.group.parent).toBeNull();
    stage.dispose();
  });

  it('show a used spring lower, flatter and darker than a ready one, and full again when it is ready', async () => {
    const { stage, mounted, frame, water } = await city();
    frame(1);
    const ready = water(0);
    mounted.session.springCooldowns[0] = SPRING_RECHARGE_SEC - 1;
    frame(1.1);
    const used = water(0);
    expect(ready.p.y - used.p.y).toBeCloseTo(SPRING_SINK, 2);
    expect(used.well).toBeLessThan(ready.well * 0.2);
    expect(used.light).toBeLessThan(ready.light * 0.5);
    // Only that one: its neighbour is as it was.
    expect(water(1).light).toBeCloseTo(ready.light);
    mounted.session.springCooldowns[0] = 0;
    frame(1.2);
    expect(water(0).p.y).toBeCloseTo(ready.p.y);
    expect(water(0).light).toBeCloseTo(ready.light);
    stage.dispose();
  });

  it('duck into the street under the cab, and stand again behind it', async () => {
    const { stage, mounted, frame, water } = await city();
    const s = mounted.cartridge.salivaSprings[0];
    const high = (metres: number) => {
      frame(1, { eye: { x: s.x + metres, y: 1, z: s.z }, reducedMotion: true });
      const m = new THREE.Matrix4();
      mounted.springs!.basin.getMatrixAt(0, m);
      return { basin: m.elements[5], y: m.elements[13], water: water(0).well };
    };
    const dark = mounted.springs!.shade.geometry.getAttribute('aShade') as THREE.BufferAttribute;
    const each = dark.count / mounted.cartridge.salivaSprings.length;
    const darkest = (i: number) => Math.max(...Array.from({ length: each }, (_v, k) => dark.getX(i * each + k)));
    const whole = high(4);
    expect(whole.basin).toBe(1);
    const gone = high(1);
    expect(gone.basin).toBe(0);
    expect(gone.water).toBe(0);
    expect(gone.y).toBeLessThan(whole.y);
    // Its shade goes with it, and only its own.
    expect(darkest(0)).toBe(0);
    expect(darkest(1)).toBe(1);
    const half = high(2);
    expect(half.basin).toBeGreaterThan(0);
    expect(half.basin).toBeLessThan(1);
    expect(darkest(0)).toBeCloseTo(half.basin, 5);
    expect(high(4)).toEqual(whole);
    expect(darkest(0)).toBe(1);
    // It goes to the GPU again only when it changes.
    const sent = dark.version;
    high(4.5);
    expect(dark.version).toBe(sent);
    stage.dispose();
  });

  it('turn slowly, and stand still under Reduce Motion', async () => {
    const { stage, frame, water } = await city('world_4');
    frame(1);
    const a = water(0);
    frame(1.1);
    expect(Math.abs(water(0).turn - a.turn)).toBeCloseTo(0.04, 3);
    frame(5, { reducedMotion: true });
    const still = water(0);
    frame(7.3, { reducedMotion: true });
    expect(water(0)).toEqual(still);
    stage.dispose();
  });

  it('that failed are asked for again at a fresh warm-up, once, with no picture left in the upload list meanwhile', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const closed: unknown[] = [];
    const asked: string[] = [];
    let down = true;
    vi.stubGlobal('createImageBitmap', async () => {
      const bitmap = { close: () => closed.push(bitmap) };
      return bitmap;
    });
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      if (down && url.includes('vr_spring_normal')) return new Response(null, { status: 503 });
      return new Response(fs.readFileSync(path.join(ROOT, url.split('?')[0])));
    });
    const { loadVrSpring, retryVrSpring, vrSpringNow } = await import('../src/quest/stage/springLook');
    const { vrEntityModelsTextures } = await import('../src/quest/stage/germLook');
    // Nothing was asked for yet, so there is nothing to ask again.
    retryVrSpring(1);
    expect(asked.length).toBe(0);
    expect(await loadVrSpring(1)).toBeNull();
    const germs = vrEntityModelsTextures().length;
    expect(closed.length).toBe(1);
    down = false;
    asked.length = 0;
    retryVrSpring(1);
    retryVrSpring(1);
    const set = await loadVrSpring(1);
    expect(set).not.toBeNull();
    expect(vrSpringNow()).toBe(set);
    expect(asked.length).toBe(4);
    expect(vrEntityModelsTextures().slice(germs)).toEqual([set!.basin.color, set!.basin.normal]);
    retryVrSpring(1);
    expect(asked.length).toBe(4);
  });

  it('leave the rings where they were when a spring file does not load', async () => {
    missing = 'vr_spring_water';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { stage, mounted, ring, frame, spring } = await city();
    expect(spring).toBeNull();
    expect(warn).toHaveBeenCalled();
    frame(1);
    expect(mounted.entityModels).not.toBeNull();
    expect(mounted.springs).toBeNull();
    expect(ring.visible).toBe(true);
    expect(ring.count).toBe(mounted.cartridge.salivaSprings.length);
    stage.dispose();
  });
});
