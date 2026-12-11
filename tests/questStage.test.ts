import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import type { WorldCartridge } from '../src/engine/types';
import { FUTURE_CITY } from '../src/quest/testCity';
import { TABLE } from '../src/quest/madeWorld';
import { cartridgeToRoom, fitTable, roomToCartridge, standFor, type RigFit, type Vec3 } from '../src/quest/rig';
import { DEPTH_CUE_MARGIN_M, depthCueFor, headlampFor, TABLE_DETAIL } from '../src/quest/stage/tableLook';
import { modeFor, QuestStage, type MountedCity } from '../src/quest/stage/QuestStage';
import { NO_SUN_SHADOW } from '../src/engine/render/SunShadowPass';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q1: the Quest stage presenter (src/quest/stage/QuestStage.ts) mounts a city at
// identity, lights it for the table view, and disposes everything when the city changes. No WebGL:
// the presenter only builds three.js objects and sets uniforms.

const CITIES: WorldCartridge[] = [...Object.values(PLAYABLE_CARTRIDGES), FUTURE_CITY];
/** Two eyes over the rig's stand (main.ts): seated and standing. */
const seatedEye = (fit: RigFit): Vec3 => standFor(fit, 1.2);
const standingEye = (fit: RigFit): Vec3 => standFor(fit, 1.6);

const fitFor = (city: MountedCity) => fitTable(city.boardBox, TABLE.height);

const identity = new THREE.Matrix4();

/** Every geometry, material and texture the mounted city owns. */
function resources(city: MountedCity): Array<{ addEventListener(t: 'dispose', f: () => void): void }> {
  const out = new Set<THREE.EventDispatcher<{ dispose: object }>>();
  city.group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) out.add(mesh.geometry as never);
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) out.add(m as never);
  });
  for (const m of city.materials) out.add(m as never);
  out.add(city.enamel.material.uniforms.uSurfaceTex.value as never);
  return [...out] as never;
}

describe('QuestStage', () => {
  const stage = new QuestStage();
  const scene = new THREE.Scene();
  scene.add(stage.root);

  for (const cartridge of CITIES) {
    describe(cartridge.id, () => {
      it('mounts at identity, in the right play mode, with its starting plaque on the grid', () => {
        const city = stage.mount(cartridge, createDefaultSave());
        scene.updateMatrixWorld(true);
        expect(stage.root.children).toEqual([city.group]);
        for (let o: THREE.Object3D | null = city.group; o; o = o.parent) expect(o.matrixWorld.equals(identity)).toBe(true);
        // The session keeps its mode private; a cast reads it for this check only.
        const mode = (city.session as unknown as { activeMode: string }).activeMode;
        expect(mode).toBe(cartridge.id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE');
        expect(modeFor(cartridge)).toBe(mode);
        // As in SceneManager: the skyline casts no sun shadow, and nothing is frustum-culled.
        expect(city.skyline.group.userData[NO_SUN_SHADOW]).toBe(true);
        city.group.traverse((o) => expect(o.frustumCulled).toBe(false));
        // The texture the enamel samples is the session grid's own buffer, encoded with plaque.
        const tex = city.enamel.material.uniforms.uSurfaceTex.value as THREE.DataTexture;
        expect(tex.image.data).toBe(city.session.grid.rgbaBuffer);
        expect(Math.max(...city.session.grid.rgbaBuffer.filter((_v, i) => i % 4 === 0))).toBeGreaterThan(100);
        // G2.4: the board has one gingiva material, and it carries the gum walls patch (a second would draw unpatched gum).
        expect(city.materials).toHaveLength(2);
        expect(city.materials[1].uniforms.uQuestGum).toBe(city.gum.uQuestGum);
      });

      it('after a frame from the seated eye: no fog on the board or the table, the lamp on HYDRA-1, the dive look', () => {
        const city = stage.city!;
        const fit = fitFor(city);
        const eye = roomToCartridge(fit, seatedEye(fit));
        stage.update({ nowSec: 3, frameDt: 1 / 72, eye, metresPerUnit: fit.metresPerUnit, reducedMotion: false });
        // The farthest point of the board's drawn box, and of the table top itself, from the eye.
        let farBoard = 0;
        for (const x of [city.boardBox.min.x, city.boardBox.max.x])
          for (const y of [city.boardBox.min.y, city.boardBox.max.y])
            for (const z of [city.boardBox.min.z, city.boardBox.max.z]) farBoard = Math.max(farBoard, Math.hypot(x - eye.x, y - eye.y, z - eye.z));
        let farTable = 0;
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            const p = roomToCartridge(fit, { x: (sx * fit.table.width) / 2, y: fit.table.height, z: (sz * fit.table.depth) / 2 });
            farTable = Math.max(farTable, Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z));
          }
        const session = city.session;
        // HYDRA-1's headlamp, from the probe (SceneManager.updateOralLighting's arcade placement).
        const f = session.probeFacingRad;
        const lamp = [session.probePos.x + Math.cos(f) * 0.95, session.probeY + 1.35, session.probePos.z + Math.sin(f) * 0.95, 1];
        // Enamel and every gingiva material the stage returned.
        expect(city.materials.length).toBeGreaterThanOrEqual(2);
        for (const m of city.materials) {
          const u = m.uniforms;
          const cue = u.uDepthCue.value as THREE.Vector2;
          expect(cue.x).toBeGreaterThan(farBoard);
          expect(cue.x).toBeGreaterThan(farTable);
          expect(cue.x - farBoard).toBeCloseTo(DEPTH_CUE_MARGIN_M / fit.metresPerUnit, 6);
          // Far beyond the flat game's 16-unit start: the eye is 40 to 100 units away here.
          expect(cue.x).toBeGreaterThan(40);
          expect((u.uHeadlamp.value as THREE.Vector4).toArray()).toEqual(lamp);
          expect(u.uDiveLook.value).toBe(1);
          expect((u.uSunShadow.value as THREE.Vector4).x).toBe(0);
          expect(u.uDetail.value).toBe(TABLE_DETAIL);
          expect(u.uMotionTime.value).toBe(3);
        }
        expect(headlampFor(session.probePos, session.probeY, session.probeFacingRad)).toEqual(lamp);
        // HYDRA-1's own lamp, as the flat game places it: 0.95 ahead of the probe and 1.35 above it (w = 1).
        expect(Math.hypot(lamp[0] - session.probePos.x, lamp[2] - session.probePos.z)).toBeCloseTo(0.95, 9);
        expect(lamp[1]).toBeCloseTo(session.probeY + 1.35, 9);
        expect(lamp[3]).toBe(1);
        // On the board, in cartridge units.
        expect(lamp[0]).toBeGreaterThan(0);
        expect(lamp[0]).toBeLessThan(city.cartridge.worldWidth);
        expect(lamp[2]).toBeGreaterThan(0);
        expect(lamp[2]).toBeLessThan(city.cartridge.worldDepth);
      });

      it('standing, or leaning over the board, still leaves the board unfogged', () => {
        const city = stage.city!;
        const fit = fitFor(city);
        for (const room of [standingEye(fit), { x: 0.4, y: 1.0, z: 0 }, { x: 0, y: 0.9, z: -fit.table.depth / 2 }]) {
          const eye = roomToCartridge(fit, room);
          const cue = depthCueFor(eye, city.boardBox, fit.metresPerUnit);
          stage.update({ nowSec: 4, frameDt: 1 / 72, eye, metresPerUnit: fit.metresPerUnit, reducedMotion: true });
          for (const m of city.materials) expect((m.uniforms.uDepthCue.value as THREE.Vector2).x).toBeCloseTo(cue.start, 9);
          for (const x of [city.boardBox.min.x, city.boardBox.max.x])
            for (const z of [city.boardBox.min.z, city.boardBox.max.z]) expect(Math.hypot(x - eye.x, city.boardBox.max.y - eye.y, z - eye.z)).toBeLessThan(cue.start);
          // Reduce Motion holds the shaders' motion clock still.
          for (const m of city.materials) expect(m.uniforms.uMotionTime.value).toBe(0);
        }
        // Past the start the light halves every 0.5 m (in cartridge units).
        expect(depthCueFor({ x: 0, y: 0, z: 0 }, city.boardBox, fit.metresPerUnit).density).toBeCloseTo(fit.metresPerUnit / 0.5, 12);
        expect(cartridgeToRoom(fit, roomToCartridge(fit, seatedEye(fit))).y).toBeCloseTo(1.2, 9);
      });

      it('district seals start open and the frame uniforms are empty (no play yet)', () => {
        const u = stage.city!.enamel.material.uniforms;
        expect(u.uSealAge.value).toEqual([-1, -1, -1, -1]);
        expect(u.uDiscloseStrength.value).toBe(0);
        expect(u.uRinseStrength.value).toBe(0);
        expect((u.uFoam.value as THREE.Vector4[]).every((f) => f.z === -99)).toBe(true);
        expect(u.uGlobalSmoothnessOverride.value).toBe(-1);
      });
    });
  }

  it('switching city disposes every geometry, material and texture of the last one', () => {
    let previous = stage.mount(CITIES[CITIES.length - 1], createDefaultSave());
    for (const next of CITIES) {
      const owned = resources(previous);
      expect(owned.length).toBeGreaterThan(3);
      let disposed = 0;
      for (const r of owned) r.addEventListener('dispose', () => disposed++);
      const city = stage.mount(next, createDefaultSave());
      expect(disposed).toBe(owned.length);
      expect(stage.root.children).toEqual([city.group]);
      previous = city;
    }
    stage.unmount();
    expect(stage.root.children).toEqual([]);
    expect(stage.city).toBeNull();
  });

  it('unmounting lets go of the last city’s session, cartridge and grid held by the reused frames', () => {
    const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const fit = fitFor(city);
    stage.update({ nowSec: 1, frameDt: 0.02, eye: roomToCartridge(fit, seatedEye(fit)), metresPerUnit: fit.metresPerUnit, reducedMotion: false });
    const frames = stage as unknown as {
      entityFrame: { session: unknown };
      closeUpFrame: { session: unknown; cartridge: unknown };
      moundFrame: { grid: unknown };
    };
    expect(frames.entityFrame.session).toBeTruthy();
    expect(frames.closeUpFrame.cartridge).toBeTruthy();
    expect(frames.moundFrame.grid).toBeTruthy();
    stage.unmount();
    expect(frames.entityFrame.session).toBeNull();
    expect(frames.closeUpFrame.session).toBeNull();
    expect(frames.closeUpFrame.cartridge).toBeNull();
    expect(frames.moundFrame.grid).toBeNull();
  });

  it('a city with no skyline drawing mounts, updates, measures and switches away cleanly', () => {
    const city = stage.mount(FUTURE_CITY, createDefaultSave());
    expect(city.skyline.group.children).toEqual([]);
    expect(city.skylineBox).toBeNull();
    expect(city.boardBox.max.x).toBeGreaterThan(FUTURE_CITY.worldWidth);
    const fit = fitFor(city);
    expect(() =>
      stage.update({ nowSec: 1, frameDt: 0.02, eye: roomToCartridge(fit, seatedEye(fit)), metresPerUnit: fit.metresPerUnit, reducedMotion: false }),
    ).not.toThrow();
    expect(() => stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave())).not.toThrow();
    expect(stage.city!.skylineBox).not.toBeNull();
    stage.unmount();
  });

  it('a city that fails to build leaves the last one mounted and leaks nothing it had built', () => {
    const before = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const children = [...stage.root.children];
    // The skyline reads the host id after the enamel and the stage group are built.
    const broken = { ...FUTURE_CITY } as WorldCartridge;
    Object.defineProperty(broken, 'hostId', {
      get() {
        throw new Error('no host');
      },
    });
    // three numbers geometries, materials and textures from three counters; a probe of each before
    // and after brackets every id the failed mount made.
    const probe = () => {
      const g = new THREE.BufferGeometry();
      const m = new THREE.MeshBasicMaterial();
      const t = new THREE.Texture();
      const ids = { g: g.id, m: m.id, t: t.id };
      g.dispose();
      m.dispose();
      t.dispose();
      return ids;
    };
    const disposed = { g: new Set<number>(), m: new Set<number>(), t: new Set<number>() };
    const spies = [
      [THREE.BufferGeometry.prototype, disposed.g],
      [THREE.Material.prototype, disposed.m],
      [THREE.Texture.prototype, disposed.t],
    ] as const;
    const originals = spies.map(([proto, set]) => {
      const original = proto.dispose;
      proto.dispose = function (this: { id: number }) {
        set.add(this.id);
        return original.call(this);
      } as never;
      return original;
    });
    let lo: ReturnType<typeof probe>;
    let hi: ReturnType<typeof probe>;
    try {
      lo = probe();
      expect(() => stage.mount(broken, createDefaultSave())).toThrow('no host');
      hi = probe();
    } finally {
      spies.forEach(([proto], i) => (proto.dispose = originals[i] as never));
    }
    expect(stage.city).toBe(before);
    expect(stage.root.children).toEqual(children);
    // It got far enough to build something, and disposed all of it.
    let made = 0;
    for (const k of ['g', 'm', 't'] as const) {
      for (let id = lo[k] + 1; id < hi[k]; id++) {
        made++;
        expect(disposed[k].has(id), `${k} ${id}`).toBe(true);
      }
    }
    expect(made).toBeGreaterThan(3);
    // The last city still runs.
    const fit = fitFor(before);
    expect(() =>
      stage.update({ nowSec: 2, frameDt: 0.02, eye: roomToCartridge(fit, seatedEye(fit)), metresPerUnit: fit.metresPerUnit, reducedMotion: false }),
    ).not.toThrow();
    stage.unmount();
  });

  it('dispose() disposes the mounted city and the stand-in shadow texture', () => {
    const own = new QuestStage();
    const city = own.mount(PLAYABLE_CARTRIDGES.pulp_rescue, createDefaultSave());
    const shadow = city.materials[0].uniforms.uSunShadowMap.value as THREE.DepthTexture;
    expect(shadow).toBeInstanceOf(THREE.DepthTexture);
    const all = [...resources(city), shadow];
    let disposed = 0;
    for (const r of all) r.addEventListener('dispose', () => disposed++);
    own.dispose();
    expect(disposed).toBe(all.length);
    expect(own.city).toBeNull();
    expect(own.root.children).toEqual([]);
  });

  it('dispose() disposes the plaque mounds: geometry, material and the instanced mesh, out of the scene', () => {
    const own = new QuestStage();
    own.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const mesh = own.mounds.mesh;
    const seen: string[] = [];
    mesh.geometry.addEventListener('dispose', () => seen.push('geometry'));
    (mesh.material as THREE.Material).addEventListener('dispose', () => seen.push('material'));
    mesh.addEventListener('dispose', () => seen.push('mesh'));
    own.dispose();
    expect(seen.sort()).toEqual(['geometry', 'material', 'mesh']);
    expect(mesh.parent).toBeNull();
  });
});
