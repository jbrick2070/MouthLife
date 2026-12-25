import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import {
  acquireRideKit,
  decodeRideKit,
  markRideKitTexturesDirty,
  releaseRideKit,
  rideKitRefCount,
  type RideKit,
  type SharedRideKit,
} from '../src/quest/finale/rideKit';
import {
  assignCityDials,
  buildCabCity,
  CAB_CITY,
  CAB_CITY_DIAL_STEPS,
} from '../src/quest/stage/cabCity';
import { CAB_SKYLINE_PLACE, CabSkyline } from '../src/quest/stage/cabSkyline';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { skyMirrorUniforms } from '../src/quest/stage/paintedSky';
import * as skyGlowModule from '../src/quest/stage/skyGlow';
import { CITY_SKY_LIGHT } from '../src/quest/stage/skyLook';
import { BEAMS } from '../src/quest/stage/skyLife';
import { FUTURE_CITY } from '../src/quest/testCity';
import { TUNING } from '../src/quest/tuning';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const RIDE_DIR = path.resolve(__dirname, '../src/quest/assets/ride');
const CITY_WORLD_IDS = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue'] as const;

function loadRawKitFromDisk(hostId: string): RideKit {
  const buf = fs.readFileSync(path.join(RIDE_DIR, `${hostId}.mlk`));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return {
    models: decodeRideKit(ab),
    picture: { width: 1, height: 1, close: vi.fn() } as unknown as ImageBitmap,
  };
}

function makeFakeSharedKit(hostId: string): SharedRideKit {
  const raw = loadRawKitFromDisk(hostId);
  return {
    city: hostId,
    models: raw.models,
    picture: raw.picture,
    texture: new THREE.Texture(),
  };
}

describe('G1: CAB_CITY kits, dials, and exact vertex placement rules', () => {
  for (const worldId of CITY_WORLD_IDS) {
    const cart = PLAYABLE_CARTRIDGES[worldId];
    const hostId = cart.hostId;
    const spots = CAB_CITY[hostId];

    it(`${worldId} (${hostId}): every model exists, vertices sit north of z=-2.5, feet at baseY, no overlaps > 0.35`, () => {
      expect(spots, `CAB_CITY[${hostId}] missing`).toBeDefined();
      const kit = makeFakeSharedKit(hostId);
      const backdrop = new CitySkylineBackdrop(cart);
      const skyline = new CabSkyline(cart, backdrop);
      const cabCity = buildCabCity(cart, kit, skyline);

      try {
        expect(cabCity.mesh.name).toBe('cab-skyline-city');
        expect((cabCity.mesh.material as THREE.ShaderMaterial).name).toBe('quest-cab-city');
        // The far towers fade into their own painted sky, on the dial that sky comes up on.
        const u = (cabCity.mesh.material as THREE.ShaderMaterial).uniforms;
        expect((u.uPaintedHaze.value as THREE.Color).getHex()).toBe(CITY_SKY_LIGHT[hostId].horizon);
        expect((u.uPaintedSky.value as THREE.Color).getHex()).toBe(CITY_SKY_LIGHT[hostId].up);
        expect(u.uQuestMirrorOn).toBe(skyMirrorUniforms.uQuestMirrorOn);
        expect(cabCity.mesh.sortObjects).toBe(false);
        expect(cabCity.mesh.perObjectFrustumCulled).toBe(false);
        expect(cabCity.blocks).toHaveLength(spots.length);

        const { xShift, assignments } = assignCityDials(cart, spots);
        expect(xShift).toBeCloseTo((cart.worldWidth - 64) * 0.5, 6);

        // Every district represented by buildings spreads dials across valid 0..3 steps.
        const districtsSeen = new Set<number>();
        for (const a of assignments) {
          expect(a.step).toBeGreaterThanOrEqual(0);
          expect(a.step).toBeLessThan(CAB_CITY_DIAL_STEPS);
          districtsSeen.add(a.district);
        }
        expect(districtsSeen.size).toBeGreaterThan(0);

        for (let i = 0; i < cabCity.blocks.length; i++) {
          const b = cabCity.blocks[i];
          const [model] = spots[i];
          expect(kit.models.has(model), `${hostId} missing model ${model}`).toBe(true);
          expect(b.max.z, `${worldId} ${model}[${i}] max.z=${b.max.z.toFixed(2)}`).toBeLessThan(-2.5);
          expect(b.min.y, `${worldId} ${model}[${i}] min.y=${b.min.y.toFixed(2)}`).toBeCloseTo(CAB_SKYLINE_PLACE.baseY, 3);
        }

        // No two building footprints overlap by more than a sliver (0.35 units).
        for (let i = 0; i < cabCity.blocks.length; i++) {
          for (let j = i + 1; j < cabCity.blocks.length; j++) {
            const a = cabCity.blocks[i];
            const b = cabCity.blocks[j];
            const ox = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
            const oz = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
            expect(
              ox > 0.35 && oz > 0.35,
              `${worldId} overlap ${spots[i][0]}(${i}) x ${spots[j][0]}(${j}): ox=${ox.toFixed(2)} oz=${oz.toFixed(2)}`,
            ).toBe(false);
          }
        }

        // Toronto CN Tower top sits within 20 degrees of north from (32, 16).
        if (worldId === 'world_1') {
          const cnIdx = spots.findIndex(([m]) => m === 'cn_tower');
          expect(cnIdx).toBeGreaterThanOrEqual(0);
          const top = cabCity.blocks[cnIdx].top;
          const bearingDeg = (Math.atan2(top.x - 32, 16 - top.z) * 180) / Math.PI;
          expect(Math.abs(bearingDeg), `CN Tower bearing ${bearingDeg.toFixed(2)} deg`).toBeLessThanOrEqual(20);
          // Every Toronto district needs lit towers so cab:seal sees lights in both zones 1 and 2.
          for (let d = 0; d < cart.districts.length; d++) {
            const count = assignments.filter((a) => a.district === d).length;
            expect(count, `Toronto district ${d} building count`).toBeGreaterThanOrEqual(3);
          }
        }

        // Every district in the cartridge has all four stepped dials live, assigned left-to-right
        // via floor(i * 4 / n), and dials brighten clearly when cleaned.
        const byDist = new Map<number, typeof assignments>();
        for (const a of assignments) {
          let list = byDist.get(a.district);
          if (!list) {
            list = [];
            byDist.set(a.district, list);
          }
          list.push(a);
        }
        for (const [, list] of byDist) {
          list.sort((a, b) => a.x - b.x || a.spotIndex - b.spotIndex);
          list.forEach((a, i) => {
            expect(a.step).toBe(Math.min(CAB_CITY_DIAL_STEPS - 1, Math.floor((i * CAB_CITY_DIAL_STEPS) / list.length)));
          });
        }
        for (let d = 0; d < cart.districts.length; d++) {
          for (let s = 0; s < CAB_CITY_DIAL_STEPS; s++) {
            const exact = skyline.lights.find((l) => l.district === d && l.step === s);
            const fallback = skyline.lights.find((l) => l.district === d && l.step >= 0);
            const src = exact ?? fallback;
            expect(src, `${worldId} district ${d} step ${s} lacks live dial`).toBeDefined();
            expect(cabCity.dials[d * CAB_CITY_DIAL_STEPS + s]).toBe((src!.mesh.material as THREE.MeshBasicMaterial).color);
          }
          backdrop.update(10, 0, { grid: { getDistrictCleanRatio: () => 0 }, sealedDistricts: [] }, true);
          const dimR = cabCity.dials[d * CAB_CITY_DIAL_STEPS].r;
          backdrop.update(10, 0, { grid: { getDistrictCleanRatio: () => 1 }, sealedDistricts: cart.districts.map(() => true) }, true);
          const brightR = cabCity.dials[d * CAB_CITY_DIAL_STEPS].r;
          expect(brightR, `${worldId} district ${d} dial should brighten`).toBeGreaterThan(dimR);
        }
      } finally {
        cabCity.dispose();
        skyline.dispose();
        kit.texture.dispose();
      }
    });
  }
});

describe('G1: Shared rideKit ref-counting, context restore, and QuestStage lifecycle', () => {
  it('shares one load and one texture across two callers, survives cancelled ending, and frees at zero refs', async () => {
    const closeSpy = vi.fn();
    let loads = 0;
    const loader = async (_city: string): Promise<RideKit> => {
      loads++;
      await new Promise((r) => setTimeout(r, 5));
      return { models: new Map(), picture: { width: 1, height: 1, close: closeSpy } as unknown as ImageBitmap };
    };

    const p1 = acquireRideKit('__test_city_a__', loader);
    const p2 = acquireRideKit('__test_city_a__', loader);
    expect(rideKitRefCount('__test_city_a__')).toBe(2);
    const [k1, k2] = await Promise.all([p1, p2]);
    expect(loads).toBe(1);
    expect(k1.texture).toBe(k2.texture);

    const texDispose = vi.spyOn(k1.texture, 'dispose');
    // Cancelled ending releases its ref: street's texture and bitmap remain open!
    releaseRideKit('__test_city_a__');
    expect(rideKitRefCount('__test_city_a__')).toBe(1);
    expect(texDispose).not.toHaveBeenCalled();
    expect(closeSpy).not.toHaveBeenCalled();

    // Context restore marks live textures dirty for re-upload (version increments).
    const prevVer = k1.texture.version;
    markRideKitTexturesDirty();
    expect(k1.texture.version).toBe(prevVer + 1);

    // Street releases last ref: texture disposed and bitmap closed.
    releaseRideKit('__test_city_a__');
    expect(rideKitRefCount('__test_city_a__')).toBe(0);
    expect(texDispose).toHaveBeenCalledTimes(1);
    expect(closeSpy).toHaveBeenCalledTimes(1);

    // Failed load leaves no stuck cache entry so retry succeeds.
    let fail = true;
    const flakyLoader = async (): Promise<RideKit> => {
      if (fail) {
        fail = false;
        throw new Error('boom');
      }
      return { models: new Map(), picture: { width: 1, height: 1, close: vi.fn() } as unknown as ImageBitmap };
    };
    await expect(acquireRideKit('__test_city_fail__', flakyLoader)).rejects.toThrow('boom');
    expect(rideKitRefCount('__test_city_fail__')).toBe(0);
    const recovered = await acquireRideKit('__test_city_fail__', flakyLoader);
    expect(recovered.city).toBe('__test_city_fail__');
    releaseRideKit('__test_city_fail__');
    expect(rideKitRefCount('__test_city_fail__')).toBe(0);
  });

  it('attachCity detaches drawn blocks, moves beams/glow behind rearZ, keeps fallback, and leaks nothing over 10 mounts', () => {
    const stage = new QuestStage();
    const save = createDefaultSave();
    stage.setCabView(true, true);

    try {
      // Fallback: future_city has no CAB_CITY entry, keeps drawn skyline batch attached.
      const bare = stage.mount(FUTURE_CITY, save, 'classic');
      expect(bare.cabCity).toBeNull();
      const bareBatch = (bare.cabSkyline as unknown as { batch: { mesh: THREE.Object3D } | null }).batch;
      if (bareBatch) expect(bareBatch.mesh.parent).toBe(bare.cabSkyline.group);

      // Fallback: museum mode keeps cabCity null and marked settled.
      const museum = stage.mount(PLAYABLE_CARTRIDGES.world_1, save, 'museum');
      expect(museum.cabCity).toBeNull();
      expect(museum.cabCitySettled).toBe(true);

      // 10 city mount/attach/unmount cycles leak zero refs and replace sky/haze/beams cleanly.
      const texDisposes: number[] = [];
      for (let i = 0; i < 10; i++) {
        const worldId = CITY_WORLD_IDS[i % CITY_WORLD_IDS.length];
        const cart = PLAYABLE_CARTRIDGES[worldId];
        const city = stage.mount(cart, save, 'classic');
        const kit = makeFakeSharedKit(cart.hostId);
        const texDispose = vi.spyOn(kit.texture, 'dispose');
        let released = 0;

        const cabCity = stage.attachCity(kit, () => {
          released++;
          kit.texture.dispose();
        });
        expect(cabCity).not.toBeNull();
        expect(city.cabCity).toBe(cabCity);
        const cityBatch = (city.cabSkyline as unknown as { batch: { mesh: THREE.Object3D } | null }).batch;
        expect(cityBatch?.mesh.parent).toBeNull();
        expect(cabCity!.mesh.parent).toBe(city.cabSkyline.group);
        expect(cabCity!.mesh.perObjectFrustumCulled).toBe(true);

        // Beams stand behind the rearmost building.
        const beamPos = city.searchlights.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const maxBeamFootZ = Math.max(beamPos.getZ(0), beamPos.getZ(4));
        expect(maxBeamFootZ).toBeLessThanOrEqual(cabCity!.rearZ - TUNING.cityBeamsBehindM.value + 1e-4);
        expect(Math.max(BEAMS[0].z, BEAMS[1].z)).toBeGreaterThanOrEqual(-11);

        // Glow stands behind the rearmost building.
        const glowPos = city.skyGlow.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        if (glowPos && glowPos.count > 0) {
          let maxGlowZ = -Infinity;
          for (let k = 0; k < glowPos.count; k++) maxGlowZ = Math.max(maxGlowZ, glowPos.getZ(k));
          expect(maxGlowZ).toBeLessThanOrEqual(cabCity!.rearZ - TUNING.citySkyGlowBehindM.value + 1e-4);
        }

        stage.setCulling(false);
        expect(cabCity!.mesh.perObjectFrustumCulled).toBe(false);
        stage.setCulling(true);
        expect(cabCity!.mesh.perObjectFrustumCulled).toBe(true);

        stage.unmount();
        expect(released).toBe(1);
        texDisposes.push(texDispose.mock.calls.length);
      }
      // Rollback: if rebuilding glow/haze/beams throws, attachCity restores drawn blocks and releases kit.
      {
        const cart = PLAYABLE_CARTRIDGES.world_1;
        const city = stage.mount(cart, save, 'classic');
        const kit = makeFakeSharedKit(cart.hostId);
        let released = 0;
        const spy = vi.spyOn(skyGlowModule, 'buildSkyGlow').mockImplementationOnce(() => {
          throw new Error('simulated glow throw');
        });
        expect(() =>
          stage.attachCity(kit, () => {
            released++;
            kit.texture.dispose();
          }),
        ).toThrow('simulated glow throw');
        spy.mockRestore();
        expect(released).toBe(1);
        expect(city.cabCity).toBeNull();
        expect(city.cabCitySettled).toBe(true);
        const cityBatch = (city.cabSkyline as unknown as { batch: { mesh: THREE.Object3D } | null }).batch;
        expect(cityBatch?.mesh.parent).toBe(city.cabSkyline.group);
        stage.unmount();
      }
      expect(texDisposes.every((c) => c === 1)).toBe(true);
    } finally {
      stage.dispose();
    }
  });
});
