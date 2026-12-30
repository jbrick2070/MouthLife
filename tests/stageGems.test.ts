import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { EventBus } from '../src/engine/EventBus';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { NO_SUN_SHADOW } from '../src/engine/render/SunShadowPass';
import { acidPuddleMaterial } from '../src/engine/render/models/acidPuddle';
import { buildCutDiamondGeometry } from '../src/engine/render/models/cutDiamond';
import { lensGeometry, lensMaterial } from '../src/engine/render/models/stageGems';
import { CompactShip, type SpriteModels } from '../src/engine/render/models/spriteModels';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { WorldSession } from '../src/engine/sim/WorldSession';

const batch = (): THREE.InstancedMesh => new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 64);
const models = (): SpriteModels =>
  ({
    group: new THREE.Group(),
    ship: new THREE.Mesh(),
    core: new THREE.Mesh(),
    germs: batch(),
    sugars: batch(),
    sugarRings: batch(),
    colonies: batch(),
    setStage: () => undefined,
  }) as unknown as SpriteModels;

describe("the flat stage's gems", () => {
  it('are greys no brighter than white, so their instance colour is the only colour', () => {
    const color = buildCutDiamondGeometry(1, true).getAttribute('color');
    const tones = new Set<number>();
    for (let i = 0; i < color.count; i++) {
      expect(color.getX(i)).toBe(color.getY(i));
      expect(color.getX(i)).toBe(color.getZ(i));
      expect(color.getX(i)).toBeLessThanOrEqual(1);
      tones.add(Math.round(color.getX(i) * 20));
    }
    expect(tones.size).toBeGreaterThanOrEqual(3);
  });

  it('offers each new flat effect once, including the idle jets and a late Low orbit', () => {
    const session = new WorldSession(new EventBus());
    const fx = new EntityBatchRenderer();
    const view = fx as unknown as {
      foils: THREE.Mesh; jetWash: THREE.Mesh; sugarOrbits: THREE.InstancedMesh;
    };
    const frame = (renderer = fx) => renderer.update({
      dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
      companionSmoothness: 0, reducedMotion: true, companionVisible: false,
    });
    const enter = (id: string) => session.loadCartridge(PLAYABLE_CARTRIDGES[id], createDefaultSave(), 'ARCADE');
    fx.useAppStageLook();
    fx.setSpriteModels(models());
    fx.setQualityTier('ultra');
    enter('world_1');
    expect(frame()).toBeUndefined();
    enter('world_6');
    const ship = frame();
    expect(ship).toStrictEqual([view.foils, view.jetWash]);
    expect(view.jetWash.visible).toBe(false);
    expect(frame()).toBeUndefined();
    fx.setQualityTier('low');
    expect(frame()).toStrictEqual([view.sugarOrbits]);
    enter('world_8');
    expect(frame()).toBeUndefined();
    enter('world_1');
    expect(frame()).toBeUndefined();
    enter('world_7');
    expect(frame()).toStrictEqual([view.foils, view.jetWash, view.sugarOrbits]);
    expect(view.foils).not.toBe(ship![0]);
    const quest = new EntityBatchRenderer();
    expect(frame(quest)).toBeUndefined();
    quest.dispose();
    fx.dispose();
  });

  it('retains cut stones and one orbit per sugar in the light journey without turning on model bridges', () => {
    const session = new WorldSession(new EventBus());
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    const sprites = models();
    fx.setSpriteModels(sprites);
    const inner = fx as unknown as {
      siteInst: THREE.InstancedMesh; beaconInst: THREE.InstancedMesh;
      bridgeInst: THREE.InstancedMesh; sugarOrbits?: THREE.InstancedMesh;
    };
    const frame = (time: number, mode: 'ARCADE' | 'REPORT' = 'ARCADE') =>
      fx.update({ dt: 1 / 60, nowSec: time, mode, session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion: true, companionVisible: false });
    const start = (id: string) => {
      session.loadCartridge(PLAYABLE_CARTRIDGES[id], createDefaultSave(), 'ARCADE');
      fx.setQualityTier('low');
      frame(1);
    };
    start('world_1');
    const plain = inner.bridgeInst.geometry;
    const plainGem = inner.siteInst.geometry;
    expect(inner.sugarOrbits).toBeUndefined();
    for (const id of ['world_6', 'world_8', 'world_7']) {
      start(id);
      const gem = inner.siteInst.geometry;
      const ring = inner.sugarOrbits!;
      expect(gem).not.toBe(plainGem);
      expect(inner.beaconInst.geometry.getAttribute('position').count).toBe(144);
      expect(inner.bridgeInst.geometry).toBe(plain);
      expect(ring.count).toBe(session.sucroseCrystals.length);
      const still = ring.instanceMatrix.array.slice();
      frame(4);
      expect(ring.instanceMatrix.array).toEqual(still);
      session.sucroseCrystals[0].intact = false;
      frame(5);
      expect(ring.count).toBe(session.sucroseCrystals.length - 1);
      fx.setQualityTier('medium');
      frame(6);
      expect(inner.siteInst.geometry).toBe(gem);
      expect(inner.bridgeInst.geometry).not.toBe(plain);
      expect(ring.count).toBe(0);
      expect(sprites.sugarRings.count).toBe(session.sucroseCrystals.length - 1);
      fx.setQualityTier('low');
      frame(7);
      expect(inner.sugarOrbits).toBe(ring);
      expect(inner.siteInst.geometry).toBe(gem);
      expect(sprites.sugarRings.visible).toBe(false);
      expect(ring.count).toBe(session.sucroseCrystals.length - 1);
      frame(8, 'REPORT');
      expect(ring.count).toBe(0);
    }
    const ring = inner.sugarOrbits!;
    let freed = 0;
    ring.geometry.addEventListener('dispose', () => freed++);
    start('world_1');
    expect(inner.siteInst.geometry).toBe(plainGem);
    expect(ring.parent).toBeNull();
    expect(freed).toBe(1);
    fx.dispose();
  });

  it('shows just one hull, keeps the wings and Surge light, and restores the brush after unloading', () => {
    const session = new WorldSession(new EventBus());
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    const inner = fx as unknown as {
      builtUpShip: THREE.Object3D[]; bristleTuftInst: THREE.InstancedMesh; foils: THREE.Mesh; probeGroup: THREE.Group;
    };
    const light = new CompactShip({
      geometry: new THREE.BoxGeometry(),
      material: new THREE.ShaderMaterial({ uniforms: {
        uColour: { value: new THREE.Texture() }, uDetail: { value: new THREE.Texture() },
      } }),
    });
    const frame = () => fx.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
      companionSmoothness: 0, reducedMotion: true, companionVisible: false });
    fx.setQualityTier('low');
    fx.setCompactShip(light);
    for (const id of ['world_6', 'world_8', 'world_7']) {
      session.loadCartridge(PLAYABLE_CARTRIDGES[id], createDefaultSave());
      const version = inner.bristleTuftInst.instanceMatrix.version;
      frame();
      expect(inner.bristleTuftInst.instanceMatrix.version).toBe(version);
      expect(inner.builtUpShip.every(part => !part.visible)).toBe(true);
      expect(light.parent).toBe(inner.probeGroup);
      expect(light.visible && inner.foils.visible).toBe(true);
      const low = light.core.scale.x;
      session.surgeMeter = 100;
      frame();
      expect(light.core.scale.x).toBeGreaterThan(low);
    }
    for (const id of ['world_1', 'world_5']) {
      session.loadCartridge(PLAYABLE_CARTRIDGES[id], createDefaultSave());
      frame();
      expect(light.visible).toBe(false);
      expect(inner.builtUpShip.every(part => part.visible)).toBe(true);
    }
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_8, createDefaultSave());
    frame();
    fx.setCompactShip(null);
    frame();
    expect(light.parent).toBeNull();
    expect(inner.builtUpShip.every(part => part.visible)).toBe(true);
    fx.dispose();
  });

  it('keeps the light models on a bonus stage raised from Low while the full pack is still on its way', () => {
    const session = new WorldSession(new EventBus());
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    const hull = new CompactShip({
      geometry: new THREE.BoxGeometry(),
      material: new THREE.ShaderMaterial({ uniforms: {
        uColour: { value: new THREE.Texture() }, uDetail: { value: new THREE.Texture() },
      } }),
    });
    const light = { sugar: batch(), germ: batch(), colony: batch() };
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_6, createDefaultSave());
    session.sites[0].restored = true;
    session.mutans.push({ id: 702, pos: { ...session.probePos }, vel: { x: 1, z: 0 }, hopPhase: 1, hp: 2,
      stunRemaining: 0, acidDropCooldown: 4.5, parentSucroseId: session.sucroseCrystals[0].id });
    const drawn = () => {
      fx.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion: true, companionVisible: false });
      return [hull.visible, light.sugar.count, light.germ.count, light.colony.count];
    };
    fx.setQualityTier('low');
    fx.setCompactShip(hull);
    for (const kind of ['sugar', 'germ', 'colony'] as const) fx.setCompact(kind, light[kind]);
    const all = [true, session.sucroseCrystals.length, 1, 1];
    expect(drawn()).toEqual(all);
    fx.setQualityTier('medium');
    expect(drawn()).toEqual(all);
    fx.setSpriteModels(models());
    expect(drawn()).toEqual([false, 0, 0, 0]);
    fx.dispose();
  });

  it('draws each light crystal once, with the full cluster’s footing and damage, and retires its orbit on shatter', () => {
    const session = new WorldSession(new EventBus());
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    const full = models();
    fx.setSpriteModels(full);
    const light = batch();
    const inner = fx as unknown as { sucroseInst: THREE.InstancedMesh; sugarOrbits: THREE.InstancedMesh };
    let freed = 0;
    light.addEventListener('dispose', () => freed++);
    const frame = (time: number, mode: 'ARCADE' | 'REPORT' = 'ARCADE') =>
      fx.update({ dt: 1 / 60, nowSec: time, mode, session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion: true, companionVisible: false });
    fx.setCompact('sugar', light);
    for (const id of ['world_6', 'world_8', 'world_7']) {
      session.loadCartridge(PLAYABLE_CARTRIDGES[id], createDefaultSave());
      const n = session.sucroseCrystals.length;
      fx.setQualityTier('low');
      frame(1);
      expect([inner.sucroseInst.count, light.count, inner.sugarOrbits.count]).toEqual([0, n, n]);
      expect(light.userData[NO_SUN_SHADOW]).toBe(true);
      const still = light.instanceMatrix.array.slice();
      frame(3);
      expect(light.instanceMatrix.array).toEqual(still);
      session.sucroseCrystals[0].hp = 1;
      frame(4);
      const damaged = light.instanceMatrix.array.slice(0, 16);
      expect(damaged[0]).toBeLessThan(still[0]);
      expect(inner.sugarOrbits.instanceMatrix.array[13]).toBeCloseTo(damaged[13] + 0.58);
      fx.setQualityTier('medium');
      frame(5);
      expect(light.count).toBe(0);
      expect(full.sugars.instanceMatrix.array.slice(0, 16)).toEqual(damaged);
      expect(full.sugars.instanceColor!.array.slice(0, 3)).toEqual(light.instanceColor!.array.slice(0, 3));
      fx.setQualityTier('low');
      session.sucroseCrystals[0].intact = false;
      frame(6);
      expect([inner.sucroseInst.count, light.count, inner.sugarOrbits.count]).toEqual([0, n - 1, n - 1]);
      frame(7, 'REPORT');
      expect([inner.sucroseInst.count, light.count, inner.sugarOrbits.count]).toEqual([0, 0, 0]);
    }
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    frame(8);
    expect(light.count).toBe(0);
    expect(inner.sucroseInst.count).toBe(session.sucroseCrystals.length);
    fx.setCompact('sugar', null);
    expect(light.parent).toBeNull();
    fx.dispose();
    expect(freed).toBe(1);
  });

  it('rolls one compact germ per enemy, independently of crystal loading, and respects Reduce Motion', () => {
    const session = new WorldSession(new EventBus());
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    const full = models();
    fx.setSpriteModels(full);
    const light = batch();
    const inner = fx as unknown as { mutansInst: THREE.InstancedMesh; mutansAuraInst: THREE.InstancedMesh };
    const frame = (reducedMotion = true, mode: 'ARCADE' | 'REPORT' = 'ARCADE') => {
      fx.update({ dt: 1 / 60, nowSec: 3, mode, session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion, companionVisible: false });
      return [inner.mutansInst.count, inner.mutansAuraInst.count, light.parent ? light.count : 0,
        full.germs.visible ? full.germs.count : 0];
    };
    const spawn = () => {
      const germ = { id: 701, pos: { x: session.probePos.x - 0.85, z: session.probePos.z - 2.35 },
        vel: { x: 1, z: 0 }, hopPhase: 1, hp: 2, stunRemaining: 0, acidDropCooldown: 4.5,
        parentSucroseId: session.sucroseCrystals[0].id };
      session.mutans.push(germ);
      return germ;
    };
    let freed = 0;
    light.addEventListener('dispose', () => freed++);
    fx.setQualityTier('low');
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_6, createDefaultSave());
    const germ = spawn();
    expect(frame()).toEqual([1, 1, 0, 0]);
    fx.setCompact('germ', light);
    expect(frame()).toEqual([0, 0, 1, 0]);
    expect(light.userData[NO_SUN_SHADOW]).toBe(true);
    const rotation = () => light.instanceMatrix.array.slice(0, 12);
    const still = rotation();
    germ.pos.x += 0.35;
    expect(frame()).toEqual([0, 0, 1, 0]);
    expect(rotation()).toEqual(still);
    germ.pos.x += 0.35;
    frame(false);
    expect(rotation()).not.toEqual(still);
    germ.stunRemaining = 1;
    frame();
    expect(light.instanceColor!.array[2]).toBeGreaterThan(1);
    fx.setQualityTier('medium');
    expect(frame()).toEqual([0, 0, 0, 1]);
    expect(full.germs.instanceMatrix.array.slice(0, 16)).toEqual(light.instanceMatrix.array.slice(0, 16));
    expect(full.germs.instanceColor!.array.slice(0, 3)).toEqual(light.instanceColor!.array.slice(0, 3));
    fx.setQualityTier('low');
    expect(frame()).toEqual([0, 0, 1, 0]);
    expect(frame(true, 'REPORT')).toEqual([0, 0, 0, 0]);
    session.mutans.length = 0;
    expect(frame()).toEqual([0, 0, 0, 0]);
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    spawn();
    expect(frame()).toEqual([1, 1, 0, 0]);
    fx.setCompact('germ', null);
    expect(light.parent).toBeNull();
    fx.dispose();
    expect(freed).toBe(1);
  });

  it('replaces only restored gems with a flower through late loading, reports, quality switches and replay', () => {
    const session = new WorldSession(new EventBus());
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    fx.setQualityTier('low');
    const inner = fx as unknown as {
      siteInst: THREE.InstancedMesh; siteHaloInst: THREE.InstancedMesh; siteRingInst: THREE.InstancedMesh;
    };
    const full = models();
    const flower = batch();
    let freed = 0;
    flower.addEventListener('dispose', () => freed++);
    function draw(nowSec: number, reducedMotion = true, mode: 'ARCADE' | 'REPORT' = 'ARCADE') {
      fx.update({ dt: 1 / 60, nowSec, mode, session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion, companionVisible: false });
      return [inner.siteInst.count, inner.siteRingInst.count, inner.siteHaloInst.count,
        flower.parent ? flower.count : 0, full.colonies.parent ? full.colonies.count : 0];
    }
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_6, createDefaultSave());
    const n = session.sites.length;
    session.sites[0].restored = true;
    expect(draw(1, false)).toEqual([n, n - 1, 1, 0, 0]);
    fx.setCompact('colony', flower);
    expect(draw(3, false)).toEqual([n - 1, n - 1, 0, 1, 0]);
    expect(flower.instanceMatrix.array[5]).toBeCloseTo(1);
    expect(flower.userData[NO_SUN_SHADOW]).toBe(true);
    expect(draw(4, true, 'REPORT')).toEqual([0, 0, 0, 1, 0]);
    const still = flower.instanceMatrix.array.slice(0, 16);
    draw(6);
    expect(flower.instanceMatrix.array.slice(0, 16)).toEqual(still);
    fx.setSpriteModels(full);
    fx.setQualityTier('medium');
    expect(draw(7)).toEqual([n - 1, n - 1, 0, 0, 1]);
    expect(full.colonies.instanceMatrix.array.slice(0, 16)).toEqual(still);
    fx.setQualityTier('low');
    for (const id of ['world_6', 'world_8', 'world_7']) {
      session.loadCartridge(PLAYABLE_CARTRIDGES[id], createDefaultSave());
      const total = session.sites.length;
      expect(draw(10)).toEqual([total, total, 0, 0, 0]);
      session.sites.forEach(site => site.restored = true);
      expect(draw(11, false)).toEqual([0, 0, 0, total, 0]);
      expect(flower.instanceMatrix.array[5]).toBeCloseTo(0.05);
      draw(12, false);
      expect(flower.instanceMatrix.array[5]).toBeCloseTo(1);
    }
    session.loadCartridge(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    session.sites[0].restored = true;
    expect(draw(15)).toEqual([session.sites.length, session.sites.length - 1, 1, 0, 0]);
    fx.setCompact('colony', null);
    expect(flower.parent).toBeNull();
    fx.dispose();
    expect(freed).toBe(1);
  });

  it('leave no gem over a helper that is back, and take no shadow from its flower', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(Object.values(PLAYABLE_CARTRIDGES)[0], createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    session.sites.forEach((s, i) => (s.restored = i < 2));
    const fx = new EntityBatchRenderer();
    fx.useAppStageLook();
    const sprites = models();
    fx.setSpriteModels(sprites);
    fx.setQualityTier('ultra');
    fx.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false, companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    const inner = fx as unknown as { siteInst: THREE.InstancedMesh };
    expect(inner.siteInst.count).toBe(session.sites.length - 2);
    expect(sprites.colonies.count).toBe(2);
    expect(sprites.colonies.userData[NO_SUN_SHADOW]).toBe(true);
    // Every shape that material can draw carries the colours it reads.
    expect(inner.siteInst.geometry.getAttribute('color')).toBeTruthy();
    fx.setQualityTier('low');
    fx.update({ dt: 1 / 60, nowSec: 2, mode: 'ARCADE', session, scrubbingActive: false, companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    expect(inner.siteInst.geometry.getAttribute('color')).toBeTruthy();
    expect(inner.siteInst.count).toBe(session.sites.length);
  });
});

describe("the water in the flat stage's springs", () => {
  it("catches the light where the flattened dome really faces it: its normals are right once, not corrected twice", () => {
    const lens = lensGeometry();
    const at = lens.getAttribute('position');
    const normal = lens.getAttribute('normal');
    const height = Math.max(...Array.from({ length: at.count }, (_, i) => at.getY(i)));
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i) / 0.72 ** 2, at.getY(i) / height ** 2, at.getZ(i) / 0.72 ** 2];
      const long = Math.hypot(x, y, z);
      expect(normal.getX(i)).toBeCloseTo(x / long, 4);
      expect(normal.getY(i)).toBeCloseTo(y / long, 4);
      expect(normal.getZ(i)).toBeCloseTo(z / long, 4);
    }
    expect(lensMaterial().vertexShader).toContain('vNormal = mat3(modelMatrix) * mat3(instanceMatrix) * normal;');
  });

  it('is never near white, not even its glint over clean enamel', () => {
    const { fragmentShader } = lensMaterial();
    const most = Number(fragmentShader.match(/glint, 0\.0, (0\.\d+)\)/)![1]);
    const colours = [...fragmentShader.matchAll(/vec3\((0\.\d+), (0\.\d+), (0\.\d+)\)/g)].map((m) => new THREE.Color(+m[1], +m[2], +m[3]).convertLinearToSRGB());
    expect(colours).toHaveLength(3);
    for (const c of colours) {
      const luma = 255 * (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
      expect(most * luma + (1 - most) * 245).toBeLessThan(235);
    }
  });
});

describe("the flat stage's acid puddle", () => {
  it('is round, keeps its size and tint, and stands still under Reduce Motion', async () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(Object.values(PLAYABLE_CARTRIDGES)[0], createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    session.acidPools.length = 0;
    session.acidPools.push({ id: 0, pos: { x: 20, z: 20 }, radius: 1.25, remainingSec: 999 });
    const fx = new EntityBatchRenderer();
    await fx.warmFineLook(async () => true);
    fx.useAppStageLook();
    const pool = (fx as unknown as { acidPoolInst: THREE.InstancedMesh }).acidPoolInst;
    const material = pool.material as THREE.ShaderMaterial;
    const draw = (nowSec: number, reducedMotion: boolean) => {
      fx.update({ dt: 1 / 60, nowSec, mode: 'ARCADE', session, scrubbingActive: false, companionSmoothness: 0, reducedMotion, companionVisible: false });
      const m = new THREE.Matrix4();
      pool.getMatrixAt(0, m);
      return { clock: material.uniforms.uTime.value as number, matrix: m.elements.slice() };
    };
    // The rim is finely divided, so no straight edge shows.
    const at = pool.geometry.getAttribute('position');
    let rim = 0;
    for (let i = 0; i < at.count; i++) if (Math.hypot(at.getX(i), at.getZ(i)) > 0.999) rim++;
    expect(rim).toBeGreaterThanOrEqual(48);
    const still = draw(3, true);
    expect(draw(7.7, true)).toEqual(still);
    expect(still.clock).toBe(0);
    expect(still.matrix[0]).toBeCloseTo(1.25);
    expect(draw(7.7, false).clock).toBeCloseTo(7.7);
    expect(pool.count).toBe(1);
    expect(material.blending).toBe(THREE.NormalBlending);
  });

  it('hashes one seed over the whole puddle, never one rounded anew in every pixel', () => {
    const { vertexShader, fragmentShader } = acidPuddleMaterial();
    for (const shader of [vertexShader, fragmentShader]) expect(shader.match(/^.*varying float vSeed;/m)?.[0].trim()).toBe('flat varying float vSeed;');
  });

  it('and the water lens wait until their shaders are known to run, each by itself, in either order', async () => {
    for (const lateLook of [true, false]) {
      for (const refused of ['none', 'lens', 'puddle']) {
        const fx = new EntityBatchRenderer();
        const inner = fx as unknown as { acidPoolInst: THREE.InstancedMesh; springLightInst: THREE.InstancedMesh };
        const plain = (inst: THREE.InstancedMesh) => inst.material instanceof THREE.MeshBasicMaterial;
        if (!lateLook) {
          fx.useAppStageLook();
          // What the scene draws before the check is plain, so nothing here can end the 3D.
          expect([plain(inner.springLightInst), plain(inner.acidPoolInst)]).toEqual([true, true]);
        }
        const asked: THREE.InstancedMesh[] = [];
        await fx.warmFineLook(async (object) => {
          const stand = object as THREE.InstancedMesh;
          asked.push(stand);
          const puddle = 'uHills' in (stand.material as THREE.ShaderMaterial).uniforms;
          return refused !== (puddle ? 'puddle' : 'lens');
        });
        // Checked as they are drawn: instanced, with a colour each.
        expect(asked.map((a) => a.isInstancedMesh && !!a.instanceColor)).toEqual([true, true]);
        if (lateLook) fx.useAppStageLook();
        expect([plain(inner.springLightInst), plain(inner.acidPoolInst)], refused).toEqual([refused === 'lens', refused === 'puddle']);
      }
    }
  });
});
