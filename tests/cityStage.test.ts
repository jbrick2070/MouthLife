import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKYLINE_PLACE, skylinePieceSpanY, skylineStepLevel } from '../src/config/citySkylineGeometry';
import { cityArtForHost } from '../src/config/citySkylines';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import { holdCityKit, loadCityKit, prefetchCityKit, releaseCityKit, type CityKit } from '../src/engine/render/models/cityKits';
import { CITY_SKYLINE_MODELS, skylineModelPlan, stageGroundingDrop } from '../src/engine/render/models/citySkylineModels';
import { CityStageSkyline, DISTANT_ROW, LATE_FADE_SEC, makesWayForEarth, makesWayForSky, makesWayOnStage, stageCityModelsSteps, type CityStageHands } from '../src/engine/render/models/cityStage';
import { runInSteps, runNow } from '../src/engine/render/models/inSteps';
import { decodeKit, decodeMesh, decodeMeshSteps } from '../src/engine/render/models/modelFile';
import { OPTIONAL_PICTURE_MS } from '../src/engine/render/models/modelFetch';
import { STAGE_EARTH_CENTER, STAGE_TOWN_BLEND, stageTownLevel } from '../src/engine/render/models/stageEarth';
import { loadCreditsCity } from '../src/engine/render/models/finaleDriftArt';
import { FINALE_EARTH } from '../src/engine/render/models/finaleEarth';
import { AT_THE_BACK, BACKDROP_ORDER, FADES_IN, DRAWN_UNDER_SKY, STAGE_SKY, stageSkyGain, STRIP_HAZE } from '../src/engine/render/models/stageSky';
import type { StreetPropFiles } from '../src/engine/render/models/streetProps';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const buffer = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const kits = new Map<string, CityKit['models']>();
function kitOf(city: string): CityKit {
  if (!kits.has(city)) kits.set(city, decodeKit(buffer(`src/assets/models/cities/${city}.mlk`), city));
  return { city, models: kits.get(city)!, picture: new THREE.Texture() };
}
const prop = (name: string) => decodeMesh(new Uint8Array(buffer(`src/assets/models/props/${name}.mlp`)), name);
const lampFiles = (): StreetPropFiles => ({ lamp: prop('kerb_lamp'), bulb: prop('kerb_lamp_bulb'), landmark: null });

const TORONTO = PLAYABLE_CARTRIDGES.world_1;
const progress = (ratio: number, sealed = false) => ({
  grid: { getDistrictCleanRatio: () => ratio },
  sealedDistricts: [sealed, sealed, sealed, sealed],
});

/** Hands whose loads finish when the test says so. */
function slowHands() {
  const log = { kits: [] as string[], landmarks: [] as boolean[], readied: 0 };
  const waiting: Array<() => void> = [];
  const later = <T>(value: () => T): Promise<T> => new Promise((resolve) => waiting.push(() => resolve(value())));
  const hands: CityStageHands = {
    loadKit: (city) => (log.kits.push(city), later(() => kitOf(city))),
    loadProps: (_host, landmarks) => (log.landmarks.push(landmarks), later(lampFiles)),
    ready: () => (log.readied++, Promise.resolve()),
    nextFrame: () => Promise.resolve(),
  };
  return { hands, log, finishLoads: () => waiting.splice(0).forEach((go) => go()) };
}
const settle = async (until: () => boolean): Promise<void> => {
  for (let i = 0; i < 2000 && !until(); i++) await new Promise((r) => setTimeout(r, 0));
};
/** Long enough for a build that should not happen to have happened. */
const quiet = async (): Promise<void> => {
  for (let i = 0; i < 60; i++) await new Promise((r) => setTimeout(r, 1));
};
const drawn = (sky: CityStageSkyline): number => {
  let triangles = 0;
  sky.drawing.group.traverseVisible((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g) triangles += Math.min(g.getAttribute('position').count, g.drawRange.count) / 3;
  });
  return triangles;
};

afterEach(() => vi.restoreAllMocks());

describe("the stage's city", () => {
  it('can hand over the plain paint while releasing the lights and geometry of each city', () => {
    const seen = new Set<THREE.Material>();
    for (const city of [PLAYABLE_CARTRIDGES.world_6, PLAYABLE_CARTRIDGES.world_8, PLAYABLE_CARTRIDGES.world_7]) {
      const sky = new CityStageSkyline(city, 'low', null);
      const paints = new Set<THREE.MeshBasicMaterial>();
      const geometries = new Set<THREE.BufferGeometry>();
      sky.drawing.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          paints.add(o.material);
          geometries.add(o.geometry);
        }
      });
      for (const paint of paints) {
        expect(seen.has(paint)).toBe(false);
        seen.add(paint);
      }
      const plain = sky.drawing.takePlainPaint()!;
      const released = vi.spyOn(plain, 'dispose');
      expect(sky.drawing.takePlainPaint()).toBeNull();
      expect(paints.delete(plain)).toBe(true);
      expect(paints.size).toBeGreaterThan(0);
      const levels = [...paints].map((m) => m.color.r);
      sky.update(1, 0, progress(1, true), true);
      expect([...paints].map((m) => m.color.r)).not.toEqual(levels);
      expect(plain.color.toArray()).toEqual([1, 1, 1]);
      const disposals = [...paints, ...geometries].map((resource) => vi.spyOn(resource, 'dispose'));
      sky.dispose();
      for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1);
      expect(released).not.toHaveBeenCalled();
      plain.dispose();
    }
  });

  it('keeps ownership of the plain material when the backdrop stands alone', () => {
    const sky = new CitySkylineBackdrop(PLAYABLE_CARTRIDGES.world_8);
    const base = sky.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    const release = vi.spyOn(base.material, 'dispose');
    sky.dispose();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('draws at once, and the models take the place of the drawn pieces when they are ready', async () => {
    const { hands, log, finishLoads } = slowHands();
    const sky = new CityStageSkyline(TORONTO, 'ultra', hands);
    const before = drawn(sky);
    expect(sky.standing).toBe(false);
    expect(before).toBeGreaterThan(0);
    finishLoads();
    await settle(() => sky.standing);
    expect(sky.standing).toBe(true);
    expect(log).toEqual({ kits: ['toronto'], landmarks: [true], readied: 1 });
    expect(sky.group.children.map((c) => c.name)).toEqual(['CitySkyline', 'CityModels', 'StreetProps']);

    const plan = skylineModelPlan('toronto')!;
    const art = cityArtForHost('toronto')!;
    const left = art.skyline.filter((p) => !makesWayOnStage(p, plan)).reduce((n, p) => n + p.tris.length / 6, 0);
    // and the flat roadside pieces are gone too; each lowest sky band goes on below its foot (no painted sky here)
    const skirts = art.skyline.filter((p) => p.topColor !== null && skylinePieceSpanY(p).minY === 0).length;
    expect(drawn(sky)).toBe(left + 2 * skirts);
    expect(drawn(sky)).toBeLessThan(before);
    sky.dispose();
  });

  it('a stage left, restarted or changed for another city never gets a late city', async () => {
    const first = slowHands();
    const old = new CityStageSkyline(TORONTO, 'medium', first.hands);
    const oldGroup = old.group;
    old.dispose();
    const second = slowHands();
    const sky = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_3, 'medium', second.hands);
    second.finishLoads();
    await settle(() => sky.standing);
    first.finishLoads(); // the old city arrives last
    await quiet();
    expect(old.standing).toBe(false);
    expect(oldGroup.children).toHaveLength(0);
    expect(first.log.readied).toBe(0);
    expect(sky.standing).toBe(true);
    expect(second.log.kits).toEqual(['tokyo']);
    sky.dispose();
  });

  it('a stage left while its models are being sent to the GPU frees them', async () => {
    const { hands, finishLoads } = slowHands();
    let letReady = (): void => undefined;
    let made: THREE.Object3D | null = null;
    hands.ready = (object) => ((made = object), new Promise((resolve) => (letReady = resolve)));
    const sky = new CityStageSkyline(TORONTO, 'medium', hands);
    finishLoads();
    await settle(() => made !== null);
    let freed = 0;
    let geometries = 0;
    made!.traverse((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (g) geometries++;
      g?.addEventListener('dispose', () => freed++);
    });
    expect(geometries).toBeGreaterThan(3);
    sky.dispose();
    letReady();
    await settle(() => freed === geometries);
    expect(freed).toBe(geometries);
    expect(sky.standing).toBe(false);
  });

  it('a stage left while its props are being built frees the landmark picture', async () => {
    const { hands } = slowHands();
    const landmark = { mesh: prop('toronto_watertower'), picture: new THREE.Texture() };
    let landmarkFreed = 0;
    landmark.picture.addEventListener('dispose', () => landmarkFreed++);
    hands.loadKit = (city) => Promise.resolve(kitOf(city));
    hands.loadProps = () => Promise.resolve({ ...lampFiles(), landmark });
    let letFrame: (() => void) | null = null;
    hands.nextFrame = () => new Promise((resolve) => (letFrame = resolve));
    const sky = new CityStageSkyline(TORONTO, 'ultra', hands);
    await settle(() => letFrame !== null); // the first slice of the props waits for its frame
    sky.dispose();
    letFrame!();
    await settle(() => landmarkFreed > 0);
    expect(landmarkFreed).toBe(1);
    expect(sky.standing).toBe(false);
  });

  it('the drawing stays when the files fail, and each half does without the other', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const [kit, props] of [[false, false], [true, false], [false, true]] as const) {
      const { hands, log } = slowHands();
      hands.loadKit = (city) => (kit ? Promise.resolve(kitOf(city)) : Promise.resolve(null));
      hands.loadProps = () => (props ? Promise.resolve(lampFiles()) : Promise.reject(new Error('no file')));
      const sky = new CityStageSkyline(TORONTO, 'medium', hands);
      const before = drawn(sky);
      if (kit || props) await settle(() => sky.standing);
      else await quiet();
      expect(sky.standing).toBe(kit || props);
      expect(sky.group.children.map((c) => c.name)).toEqual([
        'CitySkyline', ...(kit ? ['CityModels'] : []), ...(props ? ['StreetProps'] : []),
      ]);
      expect(log.readied).toBe(kit || props ? 1 : 0);
      if (!kit && !props) expect(drawn(sky)).toBe(before);
      sky.dispose();
    }
  });

  it('a build that throws leaves the drawing as it was', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { hands, finishLoads } = slowHands();
    hands.ready = () => Promise.reject(new Error('the context went'));
    const sky = new CityStageSkyline(TORONTO, 'medium', hands);
    const before = drawn(sky);
    finishLoads();
    await settle(() => vi.mocked(console.warn).mock.calls.length > 0);
    expect(sky.standing).toBe(false);
    expect(drawn(sky)).toBe(before);
    sky.dispose();
  });

  it('the low tier keeps the drawing; a rise of the quality in play still brings the models', async () => {
    const { hands, log, finishLoads } = slowHands();
    const sky = new CityStageSkyline(TORONTO, 'low', hands);
    await quiet();
    expect(log.kits).toEqual([]);
    sky.setTier('medium');
    sky.setTier('ultra'); // the quality moves on while the files load: the same load carries on
    expect(log).toMatchObject({ kits: ['toronto'], landmarks: [false] });
    finishLoads();
    await settle(() => sky.standing);
    expect(sky.standing).toBe(true);
    let triangles = 0;
    sky.group.children[1].traverse((o) => {
      if (o.name !== 'DistantRow') triangles += ((o as THREE.Mesh).geometry?.index?.count ?? 0) / 3;
    });
    const { models } = kitOf('toronto');
    const full = skylineModelPlan('toronto')!.placements.reduce((n, p) => n + models.get(p.model)!.near.indices.length / 3, 0);
    expect(triangles, 'full copies on medium too').toBe(full);
    sky.setTier('low'); // once they stand they stay, as in the app
    expect(sky.standing).toBe(true);
    sky.dispose();
  });

  it('a fall to the low tier while the files load keeps the drawing, and a later rise starts again', async () => {
    const { hands, log, finishLoads } = slowHands();
    const sky = new CityStageSkyline(TORONTO, 'medium', hands);
    sky.setTier('low');
    finishLoads();
    await quiet();
    expect(sky.standing).toBe(false);
    sky.setTier('medium');
    expect(log.kits).toEqual(['toronto', 'toronto']);
    finishLoads();
    await settle(() => sky.standing);
    expect(sky.standing).toBe(true);
    sky.dispose();
  });

  it('the windows come in as lit as the drawing has them, and wake district by district', async () => {
    const { hands, finishLoads } = slowHands();
    const sky = new CityStageSkyline(TORONTO, 'medium', hands);
    // the first district cleaned to a half, the second sealed, the third untouched, before the models are in
    const half = {
      grid: { getDistrictCleanRatio: (d: number) => [0.5, 1, 0][d] },
      sealedDistricts: [false, true, false],
    };
    for (let i = 0; i < 200; i++) sky.update(1 / 60, i / 60, half, true);
    finishLoads();
    await settle(() => sky.standing);
    const steps: number[][] = [];
    sky.group.children[1].traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (m) steps.push((m.uniforms.uWindowSteps.value as THREE.Vector4).toArray());
    });
    const want = [
      [0, 1, 2, 3].map((s) => skylineStepLevel(0.5, false, s)),
      [1, 1, 1, 1],
      [0, 1, 2, 3].map((s) => skylineStepLevel(0, false, s)),
    ];
    for (const w of want) {
      expect(steps.some((s) => s.every((v, i) => Math.abs(v - w[i]) < 1e-3)), String(w)).toBe(true);
    }
    sky.dispose();
  });

  it('models that move rest under Reduce Motion and keep to their place otherwise', async () => {
    const { hands, finishLoads } = slowHands();
    const sky = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_4, 'medium', hands);
    finishLoads();
    await settle(() => sky.standing);
    const nodes = sky.group.children[1].children.filter((c) => (c as THREE.Mesh).isMesh !== true);
    expect(nodes).toHaveLength(4); // three palms and the canoe
    const pose = () => nodes.map((n) => [...n.position.toArray(), n.quaternion.angleTo(new THREE.Quaternion())]);
    sky.update(1 / 60, 0.8, progress(0), true);
    const rest = pose();
    for (const p of rest) expect(p[3]).toBe(0);
    sky.update(1 / 60, 1.7, progress(0), true);
    expect(pose()).toEqual(rest);
    sky.update(1 / 60, 0.8, progress(0), false);
    const moved = pose();
    expect(moved).not.toEqual(rest);
    for (const [i, p] of moved.entries()) expect(p.slice(1, 3)).toEqual(rest[i].slice(1, 3));
    sky.dispose();
  });

  it('Pulp Rescue stands Toronto, centred on its shorter stage', async () => {
    const { hands, log, finishLoads } = slowHands();
    const sky = new CityStageSkyline(PLAYABLE_CARTRIDGES.pulp_rescue, 'medium', hands);
    finishLoads();
    await settle(() => sky.standing);
    expect(log.kits).toEqual(['toronto']);
    const tram = sky.group.children[1].children.find((c) => Math.abs(c.position.x - (11.3 - 16)) < 1e-6);
    expect(tram).toBeDefined();
    sky.dispose();
  });
});

describe('the painted evening behind the stage', () => {
  const painted = () => {
    const picture = new THREE.Texture();
    let freed = 0;
    picture.addEventListener('dispose', () => freed++);
    return { picture, freed: () => freed };
  };
  /** Corners of the drawing that are still somewhere: the ones the painted sky replaces are folded into nothing. */
  const standingCorners = (sky: CityStageSkyline): number => {
    let n = 0;
    sky.drawing.group.traverseVisible((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (!g) return;
      const p = g.getAttribute('position');
      for (let i = 0; i < Math.min(p.count, g.drawRange.count); i++) if (p.getX(i) || p.getY(i) || p.getZ(i)) n++;
    });
    return n;
  };
  const build = async (cartridge: typeof TORONTO, picture: THREE.Texture | null) => {
    const hands: CityStageHands = {
      loadKit: (city) => Promise.resolve(kitOf(city)),
      loadProps: () => Promise.resolve(lampFiles()),
      nextFrame: () => Promise.resolve(),
      ready: () => Promise.resolve(),
      loadSky: () => Promise.resolve(picture),
    };
    const sky = new CityStageSkyline(cartridge, 'medium', hands);
    await settle(() => sky.standing);
    return sky;
  };

  it('stands behind the city and takes the place of the drawn sky, sun, moon and water', async () => {
    for (const cartridge of Object.values(PLAYABLE_CARTRIDGES)) {
      const without = await build(cartridge, null);
      // Station Aurora's drawing has no sky bands
      const banded = cityArtForHost(cartridge.hostId)!.skyline.some((p) => p.topColor !== null);
      const firstBand = (s: CityStageSkyline) => s.drawing.group.children[1] as THREE.Mesh;
      if (banded) expect(firstBand(without).visible, `${cartridge.hostId}: no picture, so the drawn sky stays`).toBe(true);
      const before = standingCorners(without);

      const { picture, freed } = painted();
      const sky = await build(cartridge, picture);
      const mesh = sky.group.getObjectByName('PaintedSky') as THREE.Mesh;
      expect(mesh, cartridge.hostId).toBeDefined();
      // drawn after every solid thing of the city and behind it, so only what still shows of it is worked out
      const paint = mesh.material as THREE.ShaderMaterial;
      expect([paint.depthWrite, paint.depthTest, paint.transparent]).toEqual([false, true, false]);
      expect(paint.vertexShader).toContain(AT_THE_BACK);
      sky.group.traverse((o) => {
        const solid = o as THREE.Mesh;
        const look = solid.material as THREE.Material | undefined;
        if (!solid.isMesh || look!.transparent || o === mesh || o.parent?.name === 'StageEarth') return;
        expect(solid.renderOrder, `${cartridge.hostId}: ${o.name}`).toBeLessThan(mesh.renderOrder);
        expect(look!.depthWrite, `${cartridge.hostId}: ${o.name} would be painted over`).toBe(true);
      });
      // past both ends of the stage, and well below its foot, so no edge of it is in the picture
      mesh.geometry.computeBoundingBox();
      expect(mesh.geometry.boundingBox!.min.x).toBeLessThanOrEqual(-STAGE_SKY.beside);
      expect(mesh.geometry.boundingBox!.max.x).toBeGreaterThanOrEqual(cartridge.worldWidth + STAGE_SKY.beside);
      if (banded) expect(firstBand(sky).visible).toBe(false);
      // at least the sun's, moon's and water's triangles are gone as well as the bands
      if (DRAWN_UNDER_SKY[cartridge.hostId]) expect(before - standingCorners(sky)).toBeGreaterThan(30);
      sky.dispose();
      without.dispose();
      expect(freed()).toBe(1);
    }
  });

  it("Toronto's island comes down to the painted water with its lighthouse and lamp, once, also when the city comes later", async () => {
    const ISLAND = 0x15803d;
    const LAMP = 0xfde047;
    const plan = skylineModelPlan('toronto')!;
    /** World corners of the island and of the lamp: the yellow lights east of the sun. */
    const cornersOf = (sky: CityStageSkyline, hex: number): THREE.Vector3[] => {
      const out: THREE.Vector3[] = [];
      sky.update(0, 0, progress(0), true);
      sky.group.updateMatrixWorld(true);
      sky.drawing.group.traverseVisible((o) => {
        const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        if (!g) return;
        const at = g.getAttribute('position');
        const paint = g.getAttribute('color');
        for (let i = 0; i < Math.min(at.count, g.drawRange.count); i++) {
          const p = new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
          if (p.x > 60.5 && new THREE.Color(paint.getX(i), paint.getY(i), paint.getZ(i)).getHex() === hex) out.push(p);
        }
      });
      return out;
    };
    const foot = (sky: CityStageSkyline, hex: number) => Math.min(...cornersOf(sky, hex).map((p) => p.y));
    const plain = await build(TORONTO, null);
    const painted0 = await build(TORONTO, painted().picture);
    // The sky first, the city on a second try.
    let asked = 0;
    const late = new CityStageSkyline(TORONTO, 'medium', {
      loadKit: (city) => (asked++ === 0 ? Promise.resolve(null) : Promise.resolve(kitOf(city))),
      loadProps: () => (asked < 2 ? Promise.resolve(null) : Promise.resolve(lampFiles())),
      nextFrame: () => Promise.resolve(),
      ready: () => Promise.resolve(),
      loadSky: () => Promise.resolve(painted().picture),
    });
    await settle(() => late.standing);
    late.setTier('ultra');
    await settle(() => late.group.getObjectByName('CityModels') !== undefined);
    const waterLine = SKYLINE_PLACE.baseY + plan.backdropShift[1];
    expect(foot(plain, ISLAND)).toBeCloseTo(waterLine + 0.5 * Math.cos(SKYLINE_PLACE.tiltRad), 1);
    for (const sky of [painted0, late]) {
      expect(Math.abs(foot(sky, ISLAND) - waterLine)).toBeLessThan(0.05);
      const lamp = cornersOf(sky, LAMP);
      const before = cornersOf(plain, LAMP);
      expect(lamp.length).toBeGreaterThan(0);
      expect(lamp).toHaveLength(before.length);
      const moved = lamp[0].clone().sub(before[0]);
      expect(moved.x).toBeCloseTo(0, 4);
      expect(moved.y).toBeCloseTo(-0.5 * Math.cos(SKYLINE_PLACE.tiltRad), 4);
      expect(moved.z).toBeCloseTo(0.5 * Math.sin(SKYLINE_PLACE.tiltRad), 4);
    }
    for (const sky of [plain, painted0, late]) sky.dispose();
  });

  it('brightens district by district as the teeth get clean', async () => {
    const sky = await build(TORONTO, painted().picture);
    const mesh = sky.group.getObjectByName('PaintedSky') as THREE.Mesh;
    const levels = (mesh.material as THREE.ShaderMaterial).uniforms.uLevels.value as THREE.Vector4;
    expect(levels.x).toBeCloseTo(stageSkyGain(0.14), 3);
    const middle = { grid: { getDistrictCleanRatio: () => 0 }, sealedDistricts: [false, true, false] };
    for (let i = 0; i < 300; i++) sky.update(1 / 60, i / 60, middle, true);
    expect(levels.toArray().slice(0, 3).map((v) => +v.toFixed(2))).toEqual(
      [stageSkyGain(0.14), stageSkyGain(1), stageSkyGain(0.14)].map((v) => +v.toFixed(2))
    );
    sky.dispose();
  });

  it('a picture that arrives after the stage is left is freed', async () => {
    const { picture, freed } = painted();
    let arrive = (): void => undefined;
    const { hands, finishLoads } = slowHands();
    hands.loadSky = () => new Promise((resolve) => (arrive = () => resolve(picture)));
    const sky = new CityStageSkyline(TORONTO, 'medium', hands);
    sky.dispose();
    finishLoads();
    arrive();
    await settle(() => freed() > 0);
    expect(freed()).toBe(1);
    expect(sky.standing).toBe(false);
  });

  it('a sky that gets no answer does not hold the city back', async () => {
    const { hands, finishLoads } = slowHands();
    hands.loadSky = () => new Promise(() => undefined);
    hands.loadEarth = () => new Promise(() => undefined);
    const sky = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_5, 'medium', hands);
    finishLoads();
    const from = Date.now();
    while (!sky.standing && Date.now() - from < OPTIONAL_PICTURE_MS + 2000) await new Promise((r) => setTimeout(r, 20));
    expect(sky.standing).toBe(true);
    expect(sky.group.getObjectByName('CityModels')).toBeDefined();
    expect(sky.group.getObjectByName('PaintedSky')).toBeUndefined();
    sky.dispose();
  }, 10_000);

  it('a sky that comes a little after a slow city still stands', async () => {
    const { picture } = painted();
    const { hands, finishLoads } = slowHands();
    let arrive = (): void => undefined;
    hands.loadSky = () => new Promise((resolve) => (arrive = () => resolve(picture)));
    const sky = new CityStageSkyline(TORONTO, 'medium', hands);
    // The city's own files take longer than the wait for a picture.
    await new Promise((r) => setTimeout(r, OPTIONAL_PICTURE_MS + 200));
    finishLoads();
    await new Promise((r) => setTimeout(r, 100));
    arrive();
    await settle(() => sky.standing);
    expect(sky.group.getObjectByName('PaintedSky')).toBeDefined();
    sky.dispose();
  }, 10_000);

  it('a city whose buildings failed to load asks for them again, and keeps its one sky', async () => {
    const { picture, freed } = painted();
    let asked = 0;
    let skies = 0;
    const hands: CityStageHands = {
      loadKit: (city) => (asked++ === 0 ? Promise.reject(new Error('offline')) : Promise.resolve(kitOf(city))),
      loadProps: () => (asked < 2 ? Promise.reject(new Error('offline')) : Promise.resolve(lampFiles())),
      nextFrame: () => Promise.resolve(),
      ready: () => Promise.resolve(),
      loadSky: () => (skies++, Promise.resolve(picture)),
    };
    const sky = new CityStageSkyline(TORONTO, 'medium', hands);
    await settle(() => sky.standing);
    const pieces = sky.group.children.length;
    sky.setTier('ultra');
    await settle(() => sky.group.children.length > pieces);
    expect(asked).toBe(2);
    expect(skies).toBe(1);
    expect(sky.group.children.length).toBe(pieces + 2); // the city and its street, no second sky
    expect(freed()).toBe(0);
    for (const mesh of sky.drawing.group.children.slice(1, 2)) expect(mesh.visible, 'the drawn sky stays away').toBe(false);
    sky.dispose();
    expect(freed()).toBe(1);
  });

  it('every playable city has its strip', () => {
    for (const cartridge of Object.values(PLAYABLE_CARTRIDGES)) {
      const file = readFileSync(`src/assets/models/sky/${cartridge.hostId}.webp`);
      expect(file.subarray(8, 12).toString(), cartridge.hostId).toBe('WEBP');
    }
  });

  it('low quality keeps the drawing, with its sky carried on below its foot', () => {
    const lowest = (o: THREE.Object3D): number => {
      let y = Infinity;
      o.traverse((n) => {
        const g = (n as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        if (g) y = Math.min(y, new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute).min.y);
      });
      return y;
    };
    const low = new CityStageSkyline(TORONTO, 'low', slowHands().hands);
    const bare = new CitySkylineBackdrop(TORONTO);
    expect(lowest(low.drawing.group)).toBeLessThan(lowest(bare.group) - 8);
    low.dispose();
    bare.dispose();
  });
});

describe('the Earth under Station Aurora', () => {
  const STATION = PLAYABLE_CARTRIDGES.world_5;
  const hands = (picture: THREE.Texture, asked: { n: number }, kit = true): CityStageHands => ({
    loadKit: (city) => Promise.resolve(kit ? kitOf(city) : null),
    loadProps: () => Promise.resolve(lampFiles()),
    nextFrame: () => Promise.resolve(),
    ready: () => Promise.resolve(),
    loadEarth: () => (asked.n++, Promise.resolve(picture)),
  });

  it('takes the place of the flat Earth, the bent ribbons, the square stars and the drawn tooth', () => {
    const plan = skylineModelPlan('orbit_aurora')!;
    const art = cityArtForHost('orbit_aurora')!;
    const stays = art.skyline.filter((p) => !makesWayOnStage(p, plan) && !makesWayForSky(p, plan, 'orbit_aurora') && !makesWayForEarth(p, plan));
    const colours = new Set(stays.map((p) => p.color));
    for (const gone of [0x1d4ed8, 0x14532d, 0x34d399, 0xf8fafc, 0x93c5fd]) {
      expect(art.skyline.some((p) => p.color === gone), gone.toString(16)).toBe(true);
    }
    for (const gone of [0x1d4ed8, 0x93c5fd]) expect(colours.has(gone), gone.toString(16)).toBe(false);
    // no star-sized square is left, and the Moon is
    expect(stays.filter((p) => p.color === 0xf8fafc && p.tris.length === 12 && p.tris[2] - p.tris[0] <= 0.15)).toHaveLength(0);
    expect(colours.has(0xcbd5e1)).toBe(true);
  });

  it('the flat Earth goes only for the real one, the ribbons and stars only for the painted sky', async () => {
    /** Colours of the drawing that are still on screen; a piece folded into nothing or a hidden group has none. */
    const coloursOf = (sky: CityStageSkyline): Set<number> => {
      const seen = new Set<number>();
      sky.drawing.group.traverseVisible((o) => {
        const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        if (!g) return;
        const at = g.getAttribute('position');
        const paint = g.getAttribute('color');
        for (let i = 0; i < Math.min(at.count, g.drawRange.count); i++) {
          if (at.getX(i) || at.getY(i) || at.getZ(i)) seen.add(new THREE.Color(paint.getX(i), paint.getY(i), paint.getZ(i)).getHex());
        }
      });
      return seen;
    };
    for (const hasSky of [true, false]) {
      for (const hasEarth of [true, false]) {
        const sky = new CityStageSkyline(STATION, 'medium', {
          ...hands(new THREE.Texture(), { n: 0 }),
          loadSky: () => (hasSky ? Promise.resolve(new THREE.Texture()) : Promise.reject(new Error('offline'))),
          loadEarth: () => Promise.resolve(hasEarth ? new THREE.Texture() : null),
        });
        await settle(() => sky.standing);
        const what = `sky ${hasSky}, Earth ${hasEarth}`;
        expect(!!sky.group.getObjectByName('PaintedSky'), what).toBe(hasSky);
        expect(!!sky.group.getObjectByName('StageEarth'), what).toBe(hasEarth);
        const left = coloursOf(sky);
        // A district's lights that are all gone cost no draw call.
        sky.drawing.group.traverseVisible((o) => {
          const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
          const drawn = g && (g.getAttribute('position').array as Float32Array).slice(0, Math.min(g.drawRange.count, 1e6) * 3);
          if (drawn) expect(drawn.some((v) => v !== 0), `${what}: an empty mesh is drawn`).toBe(true);
        });
        expect(left.has(0x1d4ed8), `${what}: the flat Earth`).toBe(!hasEarth);
        expect(left.has(0x2dd4bf), `${what}: the ribbons`).toBe(!hasSky);
        expect(left.has(0x93c5fd), `${what}: the tooth of stars`).toBe(!hasSky);
        expect(left.has(0xf8fafc), `${what}: the stars, blinking ones too`).toBe(!hasSky);
        expect(left.has(0xcbd5e1), `${what}: the Moon`).toBe(true);
        sky.dispose();
      }
    }
  });

  it('stands below the board under the station only, and its towns wake as the stage gets clean', async () => {
    const picture = new THREE.Texture();
    let freed = 0;
    picture.addEventListener('dispose', () => freed++);
    const asked = { n: 0 };
    const sky = new CityStageSkyline(STATION, 'medium', hands(picture, asked));
    await settle(() => sky.standing);
    const earth = sky.group.getObjectByName('StageEarth')!;
    expect(earth).toBeDefined();
    const meshes = earth.children as THREE.Mesh[];
    expect(meshes).toHaveLength(2);
    for (const m of meshes) {
      expect((m.material as THREE.ShaderMaterial).depthWrite).toBe(false);
    }
    // the ground over the painted sky and behind everything solid; its air before anything else that is see-through
    const [ground, air] = meshes.map((m) => ({ order: m.renderOrder, look: m.material as THREE.ShaderMaterial }));
    expect(ground.look.transparent).toBe(false);
    expect(ground.order).toBeGreaterThan(BACKDROP_ORDER.sky);
    expect(ground.look.vertexShader).toContain(AT_THE_BACK);
    expect(air.look.transparent).toBe(true);
    expect(air.order).toBeLessThan(0);
    expect(air.look.vertexShader).not.toContain(AT_THE_BACK);
    // its highest point is well under the ground
    expect(STAGE_EARTH_CENTER[1] + FINALE_EARTH.radius).toBeLessThan(-8);
    const { uLevel: whole, uLevels: towns, uEdges: edges } = (meshes[0].material as THREE.ShaderMaterial).uniforms;
    const lit = () => (towns.value as THREE.Vector4).toArray().map((v) => +v.toFixed(3));
    expect(whole.value).toBe(0);
    expect(lit(), 'untouched: only the few that burn from the start').toEqual([0, 0, 0, 0]);
    // only the west district is sealed: its towns burn fully, the others' stay as they were, and the air is a third up
    const west = { grid: { getDistrictCleanRatio: () => 0 }, sealedDistricts: [true, false, false] };
    for (let i = 0; i < 300; i++) sky.update(1 / 60, i / 60, west, true);
    expect(lit()).toEqual([1, 0, 0, 0]);
    expect((edges.value as THREE.Vector3).toArray()).toEqual([19, 45, 1e6]);
    expect(whole.value).toBeCloseTo(1 / 3, 2);
    for (let i = 0; i < 300; i++) sky.update(1 / 60, i / 60, progress(0.5), true);
    expect(lit()).toEqual(Array(4).fill(+stageTownLevel(0.5, false).toFixed(3)));
    expect(whole.value).toBeCloseTo(0.5, 2);
    // the shader lights land and towns by where they lie, not by the whole stage
    expect(ground.look.fragmentShader).toContain('float lit = districtLight(vWorld.x);');
    expect(ground.look.fragmentShader).toContain('tex * (0.6 + 0.45 * lit) + tex * towns * (0.35 + 1.85 * lit)');
    sky.dispose();
    expect(freed, 'the picture is the ending\'s to let go').toBe(0);

    const toronto = new CityStageSkyline(TORONTO, 'medium', hands(picture, asked));
    await settle(() => toronto.standing);
    expect(toronto.group.getObjectByName('StageEarth')).toBeUndefined();
    expect(asked.n).toBe(1);
    toronto.dispose();
  });

  it("wakes a district's towns in its four steps, fully once it is sealed", () => {
    // [clean ratio, sealed, level], the same rows as StageSkyTests.swift
    const rows: [number, boolean, number][] = [
      [0, false, 0], [0.17, false, 0], [0.18, false, 0.1977], [0.37, false, 0.3953], [0.55, false, 0.593],
      [0.72, false, 0.7907], [1, false, 0.7907], [0, true, 1], [0.95, true, 1],
    ];
    for (const [ratio, sealed, level] of rows) expect(stageTownLevel(ratio, sealed), `${ratio} ${sealed}`).toBeCloseTo(level, 4);
    expect(STAGE_TOWN_BLEND).toBe(6);
    // the app's shader has the same numbers
    const app = readFileSync('native-apple/MouthLifeApp/Render/CitySkylineBuilder.swift', 'utf8');
    expect(app).toContain('earthTex * (0.6 + 0.45 * earthLit) + earthTex * earthTowns * (0.35 + 1.85 * earthLit)');
    expect(app).toContain('blend: StageSky.townBlend, x: "in.earthWorld.x"');
  });

  it('is left out when the models are not there, so the flat Earth is never under a second one', async () => {
    const sky = new CityStageSkyline(STATION, 'medium', hands(new THREE.Texture(), { n: 0 }, false));
    await settle(() => sky.standing);
    expect(sky.group.getObjectByName('StageEarth')).toBeUndefined();
    sky.dispose();
  });
});

describe("a city's models on the stage", () => {
  for (const [host, plan] of Object.entries(CITY_SKYLINE_MODELS)) {
    it(`${host}: one mesh for each district, in full or light copies`, () => {
      const cartridge = Object.values(PLAYABLE_CARTRIDGES).find((c) => c.hostId === host)!;
      const steps = cartridge.districts.map(() => new THREE.Vector4());
      const kit = kitOf(plan.kit);
      for (const full of [false, true]) {
        const built = runNow(stageCityModelsSteps(cartridge, plan, cityArtForHost(host)!, kit, full, steps));
        const movers = plan.placements.filter((p) => p.group).length;
        expect(built.movers).toHaveLength(movers);
        const row = built.group.children.filter((c) => c.name === 'DistantRow');
        expect(row, 'a row far behind where the drawing had only slabs').toHaveLength(DISTANT_ROW[plan.kit] ? 1 : 0);
        expect(built.group.children.length - row.length).toBeLessThanOrEqual(cartridge.districts.length + movers);
        let triangles = 0;
        built.group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (mesh.name === 'DistantRow') expect(mesh.geometry.index!.count / 3).toBeLessThan(30_000);
          else triangles += mesh.geometry.index!.count / 3;
          expect(mesh.geometry.boundingSphere, 'known before the first draw').not.toBeNull();
          const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
          expect(mesh.geometry.boundingBox!.containsBox(box.expandByScalar(-1e-3))).toBe(true);
        });
        const want = plan.placements.reduce((n, p) => {
          const m = kit.models.get(p.model)!;
          return n + (full || p.fullCopyOnly ? m.near : m.far).indices.length / 3;
        }, 0);
        expect(triangles).toBe(want);
        built.dispose();
        expect(built.group.children).toHaveLength(0);
      }
    });
  }

  it('the far row stands in the haze of the painted sky, not of the drawing', () => {
    const toronto = PLAYABLE_CARTRIDGES.world_1;
    const steps = toronto.districts.map(() => new THREE.Vector4());
    const built = runNow(stageCityModelsSteps(toronto, CITY_SKYLINE_MODELS.toronto, cityArtForHost('toronto')!, kitOf('toronto'), false, steps));
    const row = built.group.getObjectByName('DistantRow') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const haze = row.material.uniforms.uHaze.value as THREE.Vector4;
    expect(new THREE.Color(haze.x, haze.y, haze.z).getHex()).toBe(STRIP_HAZE.toronto);
    expect(Object.keys(STRIP_HAZE).sort()).toEqual(Object.keys(DISTANT_ROW).sort());
    built.dispose();
  });

  it("a light copy's piers are lowered to the ground", () => {
    const far = kitOf('new_orleans').models.get('no_bridge')!.far;
    expect(stageGroundingDrop(far.min[1], 5.8)).toBeGreaterThan(0.5);
  });
});

describe('the drawing', () => {
  it('is the same with and without room for models, until they stand, with its sky in one plane', () => {
    const [cos, sin] = [Math.cos(SKYLINE_PLACE.tiltRad), Math.sin(SKYLINE_PLACE.tiltRad)];
    let below = 0;
    /** Each mesh's triangles: as they stand, as drawn on the panorama (no depth), and how far they stand off it. */
    const meshes = (sky: CitySkylineBackdrop) => {
      const out: Array<{ stands: string[]; drawn: string[]; depth: number }> = [];
      sky.group.traverse((o) => {
        const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        if (!g) return;
        const p = g.getAttribute('position').array;
        const c = g.getAttribute('color').array;
        const mesh = { stands: [] as string[], drawn: [] as string[], depth: 0 };
        for (let i = 0; i < p.length; i += 9) {
          const colours = c.slice(i, i + 9).join();
          const flat: string[] = [];
          for (let k = i; k < i + 9; k += 3) {
            const [y, z] = [p[k + 1] - SKYLINE_PLACE.baseY, p[k + 2] - SKYLINE_PLACE.baseZ];
            flat.push(p[k].toFixed(2), (Math.round((y * cos - z * sin) * 100) / 100 + 0).toFixed(2)); // + 0: no "-0.00"
            mesh.depth = Math.max(mesh.depth, Math.abs(y * sin + z * cos));
          }
          // the sky carried on below its foot, for the low tier: only where there is room for a painted sky
          if (flat.some((v, k) => k % 2 === 1 && v === '-14.00')) {
            below++;
            continue;
          }
          mesh.stands.push(`${p.slice(i, i + 9).join()} ${colours}`);
          mesh.drawn.push(`${flat.join()} ${colours}`);
        }
        out.push({ stands: mesh.stands.sort(), drawn: mesh.drawn.sort(), depth: mesh.depth });
      });
      return out;
    };
    for (const cartridge of Object.values(PLAYABLE_CARTRIDGES)) {
      const plan = skylineModelPlan(cartridge.hostId)!;
      const plain = meshes(new CitySkylineBackdrop(cartridge));
      const roomy = meshes(new CitySkylineBackdrop(cartridge, { replaces: (p) => makesWayOnStage(p, plan), shift: plan.backdropShift }));
      expect(roomy).toHaveLength(plain.length);
      let skies = 0;
      roomy.forEach((mesh, i) => {
        if (mesh.stands.join() === plain[i].stands.join()) return;
        skies++;
        expect(mesh.drawn).toEqual(plain[i].drawn);
        expect(mesh.depth).toBeLessThan(1e-3);
      });
      expect(skies).toBeLessThanOrEqual(cartridge.districts.length);
      expect(below, cartridge.hostId).toBeGreaterThanOrEqual(cartridge.hostId === 'orbit_aurora' ? 0 : 2);
    }
  });

  it('moves what is left behind the models', () => {
    const plan = skylineModelPlan('toronto')!;
    const sky = new CitySkylineBackdrop(TORONTO, { replaces: (p) => makesWayOnStage(p, plan), shift: plan.backdropShift });
    const sky0 = sky.group.children[1] as THREE.Mesh; // the first district's sky
    const before = [...(sky0.geometry.getAttribute('position').array as Float32Array)];
    sky.makeRoom(true, true);
    const after = [...(sky0.geometry.getAttribute('position').array as Float32Array)];
    after.forEach((v, i) => expect(v - before[i]).toBeCloseTo(plan.backdropShift[i % 3], 4));
    sky.dispose();
  });
});

describe('work in small steps', () => {
  it('gives the same mesh, and stops when it is no longer wanted', async () => {
    const bytes = new Uint8Array(buffer('src/assets/models/props/tokyo_vending.mlp'));
    const whole = decodeMesh(bytes);
    expect(await runInSteps(decodeMeshSteps(bytes))).toEqual(whole);
    let frames = 0;
    let closed = false;
    function* job(): Generator<void, number> {
      try {
        for (;;) yield;
      } finally {
        closed = true;
      }
    }
    const answer = await runInSteps(job(), () => ++frames < 3);
    expect(answer).toBeNull();
    expect(closed).toBe(true);
  });
});

describe('the city files', () => {
  /** The files from disk, as the running game would fetch them; counts the pictures let go. */
  function fromDisk(broken: string[] = []) {
    const asked: string[] = [];
    const closed: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(url);
      const path = url.replace(/^\//, '').replace(/\?.*$/, '');
      const ok = !broken.some((b) => path.includes(b));
      return Promise.resolve({ ok, status: ok ? 200 : 404, arrayBuffer: () => Promise.resolve(buffer(path)) });
    });
    vi.stubGlobal('createImageBitmap', () => {
      const name = asked.filter((u) => u.includes('.webp')).at(-1)!;
      return Promise.resolve({ width: 4, height: 4, close: () => closed.push(name.match(/(\w+)\.webp/)![1]) });
    });
    return { asked, closed };
  }
  afterEach(async () => {
    releaseCityKit();
    await quiet();
    vi.unstubAllGlobals();
  });

  it("a city on screen keeps its picture when another one is asked for, until it is gone", async () => {
    const { closed } = fromDisk();
    const toronto = (await loadCityKit('toronto'))!;
    expect(toronto.models.has('cn_tower')).toBe(true);
    expect(await loadCityKit('toronto')).toBe(toronto);
    const gone = holdCityKit(toronto);
    const tokyo = await loadCityKit('tokyo');
    expect(tokyo!.models.has('tk_tower')).toBe(true);
    await quiet();
    expect(closed).toEqual([]);
    gone();
    gone();
    expect(closed).toEqual(['toronto']);
    releaseCityKit();
    await quiet();
    expect(closed).toEqual(['toronto', 'tokyo']);
  });

  it('a city no longer wanted while it loads is dropped, picture and all', async () => {
    const { closed } = fromDisk();
    const coming = loadCityKit('toronto');
    releaseCityKit();
    expect(await coming).toBeNull();
    await quiet();
    expect(closed).toEqual(['toronto']);
  });

  it("a credits city does not wait on a painted evening that gets no answer", async () => {
    fromDisk();
    const fromFiles = globalThis.fetch as (url: string) => Promise<Response>;
    vi.stubGlobal('fetch', (url: string) => (url.includes('/sky/') ? new Promise(() => undefined) : fromFiles(url)));
    await loadCityKit('toronto');
    const kit = await Promise.race([loadCreditsCity(0), new Promise((r) => setTimeout(() => r('waiting'), OPTIONAL_PICTURE_MS / 2))]);
    expect(kit, 'the models are here: the dark moment they stand in may be next').toMatchObject({ city: 'toronto' });
  });

  it('a file that fails gives nothing, keeps nothing, and is tried again next time', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { closed } = fromDisk(['toronto.mlk']);
    expect(await loadCityKit('toronto')).toBeNull();
    expect(warn).toHaveBeenCalled();
    await quiet();
    expect(closed).toEqual(['toronto']);
    vi.unstubAllGlobals();
    fromDisk();
    expect(await loadCityKit('toronto')).not.toBeNull();
  });

  it('fetching ahead reads nothing and lets nothing go', async () => {
    const { asked, closed } = fromDisk();
    const toronto = await loadCityKit('toronto');
    prefetchCityKit('tokyo');
    prefetchCityKit('toronto');
    prefetchCityKit('nowhere');
    await quiet();
    expect(asked.filter((u) => u.includes('tokyo'))).toHaveLength(2);
    expect(asked.filter((u) => u.includes('toronto'))).toHaveLength(2);
    expect(closed).toEqual([]);
    expect(await loadCityKit('toronto')).toBe(toronto);
  });
});

describe('a sky or Earth that comes after the city went up without it', () => {
  const STATION = PLAYABLE_CARTRIDGES.world_5;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  const picture = () => {
    const texture = new THREE.Texture();
    let freed = 0;
    texture.addEventListener('dispose', () => freed++);
    return { texture, freed: () => freed };
  };
  /** A picture that comes when the test says. */
  const held = () => {
    const made = picture();
    let arrive!: () => void;
    const coming = new Promise<THREE.Texture>((resolve) => (arrive = () => resolve(made.texture)));
    return { ...made, coming, arrive };
  };
  const stageHands = (over: Partial<CityStageHands> = {}) => {
    const readied: string[] = [];
    const hands: CityStageHands = {
      loadKit: (city) => Promise.resolve(kitOf(city)),
      loadProps: () => Promise.resolve(lampFiles()),
      nextFrame: () => Promise.resolve(),
      ready: (object) => (readied.push(object.name), Promise.resolve()),
      ...over,
    };
    return { hands, readied };
  };
  /** A stage that has gone up without the pictures that are still on their way. */
  const up = async (cartridge: typeof TORONTO, hands: CityStageHands, tier: 'medium' | 'ultra' = 'medium') => {
    const sky = new CityStageSkyline(cartridge, tier, hands);
    await wait(OPTIONAL_PICTURE_MS + 1000);
    return sky;
  };
  const play = (sky: CityStageSkyline, seconds: number, reducedMotion = false) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) sky.update(1 / 60, i / 60, progress(0), reducedMotion);
  };
  const part = (sky: CityStageSkyline, name: string) => sky.group.getObjectByName(name);
  const shown = (mesh: THREE.Object3D): number => ((mesh as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uFade.value as number;
  /** Everything about the drawing that reaches the screen. */
  const drawing = (sky: CityStageSkyline) => {
    sky.update(0, 10, progress(0), false); // the moving pieces at one same moment
    return sky.drawing.group.children.map((node) => {
      const mesh = node as THREE.Mesh;
      // a moving piece that has gone stops where it was, which is nowhere to be seen
      if (!mesh.isMesh) return node.visible ? { at: node.position.toArray() } : 'gone';
      if (!mesh.visible) return 'gone';
      return { count: mesh.geometry.drawRange.count, at: Array.from(mesh.geometry.getAttribute('position').array) };
    });
  };

  it('keeps a single compact journey sky on low and adds buildings independently on a rise', async () => {
    for (const id of ['world_6', 'world_8', 'world_7']) {
      const city = PLAYABLE_CARTRIDGES[id];
      const late = held();
      const { hands, log, finishLoads } = slowHands();
      const fetchSky = vi.fn(() => late.coming);
      hands.loadSky = fetchSky;
      const sky = new CityStageSkyline(city, 'low', hands);
      expect(fetchSky).toHaveBeenCalledWith(city.hostId, true);
      expect(log).toEqual({ kits: [], landmarks: [], readied: 0 });
      expect(drawn(sky)).toBeGreaterThan(0);
      late.arrive();
      await wait(5);
      play(sky, 0.1, true);
      expect(shown(part(sky, 'PaintedSky')!)).toBe(1);
      expect(part(sky, 'LeavingDrawing')).toBeUndefined();
      expect(log).toEqual({ kits: [], landmarks: [], readied: 1 });
      sky.setTier('medium');
      finishLoads();
      await wait(30);
      expect(part(sky, 'CityModels')).toBeDefined();
      sky.setTier('low');
      expect(sky.group.children.filter((c) => c.name === 'PaintedSky')).toHaveLength(1);
      expect(fetchSky).toHaveBeenCalledTimes(1);
      sky.dispose();
      expect(late.freed()).toBe(1);
    }
  });

  it('retries a missing journey strip on the next quality rise, even with buildings already up', async () => {
    const good = picture();
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(good.texture);
    const { hands } = stageHands({ loadSky: load });
    const sky = await up(PLAYABLE_CARTRIDGES.world_7, hands);
    expect(part(sky, 'CityModels')).toBeDefined();
    expect(part(sky, 'PaintedSky')).toBeUndefined();
    sky.setTier('ultra');
    await wait(20);
    expect(part(sky, 'PaintedSky')).toBeDefined();
    sky.setTier('low');
    expect(load).toHaveBeenCalledTimes(2);
    sky.dispose();
    expect(good.freed()).toBe(1);
  });

  it('retains an in-flight journey strip on downgrade without admitting canceled models', async () => {
    const late = held();
    const { hands, finishLoads } = slowHands();
    const load = vi.fn(() => late.coming);
    hands.loadSky = load;
    const sky = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_8, 'medium', hands);
    sky.setTier('low');
    finishLoads();
    late.arrive();
    await wait(50);
    play(sky, 1.2);
    expect(load).toHaveBeenCalledTimes(1);
    expect(sky.group.children.map((c) => c.name)).toEqual(['CitySkyline', 'PaintedSky']);
    sky.dispose();
    expect(late.freed()).toBe(1);
  });

  it('turns away a journey sky after disposal or graphics loss, and keeps the drawing when offline', async () => {
    for (const reason of ['leave', 'loss', 'offline']) {
      const late = held();
      let lost = false;
      const { hands, readied } = stageHands({
        lossWatch: () => () => lost,
        loadSky: () => reason === 'offline' ? Promise.reject(new Error('offline')) : late.coming,
      });
      const sky = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_6, 'low', hands);
      if (reason === 'leave') sky.dispose();
      if (reason === 'loss') lost = true;
      if (reason !== 'offline') late.arrive();
      await wait(10);
      expect(readied).toEqual([]);
      expect(sky.standing).toBe(false);
      if (reason !== 'leave') {
        expect(drawn(sky)).toBeGreaterThan(0);
        sky.dispose();
      }
      if (reason !== 'offline') expect(late.freed()).toBe(1);
    }
  });

  it('a sky after 3 s rises over the drawn one on the same stage, and then the drawn pieces are gone, once', async () => {
    for (const cartridge of Object.values(PLAYABLE_CARTRIDGES)) {
      const late = held();
      const { hands, readied } = stageHands({ loadSky: () => late.coming });
      const sky = await up(cartridge, hands);
      expect(sky.standing, cartridge.hostId).toBe(true);
      play(sky, 0.5);
      const before = drawing(sky);
      const makeRoom = vi.spyOn(sky.drawing, 'makeRoom');

      late.arrive();
      await wait(10);
      expect(readied, 'readied on its own, before it is added').toEqual(['', 'PaintedSky']);
      const mesh = part(sky, 'PaintedSky')!;
      expect(mesh).toBeDefined();
      expect(shown(mesh)).toBe(0);
      expect((mesh as THREE.Mesh).material).toMatchObject({ ...FADES_IN, transparent: false, depthWrite: false });
      // The drawn pieces stand in one copy that hides nothing of what rises behind it.
      const leaving = part(sky, 'LeavingDrawing') as THREE.Mesh;
      expect(leaving, cartridge.hostId).toBeDefined();
      expect((leaving.material as THREE.MeshBasicMaterial).depthWrite).toBe(false);
      expect(leaving.geometry.getAttribute('position').count).toBeGreaterThan(0);

      const steps: number[] = [];
      for (let i = 0; i < 90; i++) {
        sky.update(1 / 60, i / 60, progress(0), false);
        steps.push(shown(mesh));
      }
      expect(steps[0]).toBeGreaterThanOrEqual(0);
      expect(steps.every((v, i) => v <= 1 && v >= (steps[i - 1] ?? 0))).toBe(true);
      expect(steps.findIndex((v) => v === 1)).toBeGreaterThanOrEqual(Math.floor(LATE_FADE_SEC * 60) - 1);
      expect(steps.at(-1)).toBe(1);
      expect(part(sky, 'LeavingDrawing')).toBeUndefined();
      expect(makeRoom.mock.calls).toEqual([[false, false, true, false]]);

      // As a stage whose sky was there from the start has it.
      const first = await up(cartridge, stageHands({ loadSky: () => Promise.resolve(picture().texture) }).hands);
      play(first, 0.5);
      expect(drawing(sky), cartridge.hostId).toEqual(drawing(first));
      expect(drawing(sky)).not.toEqual(before);
      expect(late.freed()).toBe(0);
      sky.dispose();
      first.dispose();
      expect(late.freed()).toBe(1);
      makeRoom.mockRestore();
    }
  });

  it('under Reduce Motion it is there at the next frame', async () => {
    const late = held();
    const sky = await up(TORONTO, stageHands({ loadSky: () => late.coming }).hands);
    late.arrive();
    await wait(10);
    sky.update(1 / 60, 0, progress(0), true);
    expect(shown(part(sky, 'PaintedSky')!)).toBe(1);
    expect(part(sky, 'LeavingDrawing')).toBeUndefined();
    sky.dispose();
  });

  it('the Earth that comes late rises under the station, before or after its sky', async () => {
    const whole = await up(STATION, stageHands({ loadSky: () => Promise.resolve(picture().texture), loadEarth: () => Promise.resolve(picture().texture) }).hands);
    play(whole, 2);
    for (const first of ['sky', 'earth'] as const) {
      for (const gapMs of [10, 2000]) {
        const paint = held();
        const earth = held();
        const sky = await up(STATION, stageHands({ loadSky: () => paint.coming, loadEarth: () => earth.coming }).hands);
        const [one, two] = first === 'sky' ? [paint, earth] : [earth, paint];
        one.arrive();
        await wait(gapMs);
        play(sky, 0.5); // the second may land while the first is still rising
        two.arrive();
        await wait(10);
        play(sky, 2);
        const ground = part(sky, 'StageEarth')!;
        expect(ground, first).toBeDefined();
        for (const mesh of ground.children) expect(shown(mesh)).toBe(1);
        expect(shown(part(sky, 'PaintedSky')!)).toBe(1);
        expect(part(sky, 'LeavingDrawing')).toBeUndefined();
        expect(drawing(sky), first).toEqual(drawing(whole));
        sky.dispose();
        expect(earth.freed(), "the ending's picture").toBe(0);
        expect(paint.freed()).toBe(1);
      }
    }
    whole.dispose();
  });

  it('the drawn Earth holds its place on the painted sky while the real one rises over it', async () => {
    const earth = held();
    const sky = await up(STATION, stageHands({ loadSky: () => Promise.resolve(picture().texture), loadEarth: () => earth.coming }).hands);
    earth.arrive();
    await wait(10);
    const leaving = part(sky, 'LeavingDrawing') as THREE.Mesh;
    expect(leaving.renderOrder).toBeGreaterThan(part(sky, 'PaintedSky')!.renderOrder);
    // The ground is the one that stands at the back; the air shines over everything.
    expect(leaving.renderOrder).toBeLessThan(Math.max(...part(sky, 'StageEarth')!.children.map((mesh) => mesh.renderOrder)));
    // The drawn one is the larger: what the real one leaves uncovered goes softly, not in the last frame.
    const paint = leaving.material as THREE.MeshBasicMaterial;
    expect(paint.blending).not.toBe(THREE.NormalBlending);
    let was = paint.opacity;
    expect(was).toBe(1);
    for (let i = 0; i < 9; i++) {
      sky.update(0.1, 3 + i / 10, progress(0.5), false);
      expect(paint.opacity).toBeLessThan(was);
      was = paint.opacity;
    }
    expect(was).toBeLessThan(0.1);
    sky.dispose();
  });

  it('the Earth stays away where the models do not stand', async () => {
    const earth = held();
    const { hands, readied } = stageHands({ loadKit: () => Promise.resolve(null), loadEarth: () => earth.coming });
    const sky = await up(STATION, hands);
    earth.arrive();
    await wait(10);
    expect(part(sky, 'StageEarth')).toBeUndefined();
    expect(readied).toHaveLength(1);
    sky.dispose();
    expect(earth.freed()).toBe(0);
  });

  /** A late sky on a stage something happens to before it can be put up: freed once, and nowhere to be seen. */
  const turnedAway = async (
    happens: (sky: CityStageSkyline, lose: () => void) => void,
    when: 'before it comes' | 'while it is readied',
    over: Partial<CityStageHands> = {}
  ) => {
    const late = held();
    let lost = false;
    let asked = 0;
    let done!: () => void;
    const { hands } = stageHands({
      // only the first asking brings the picture
      loadSky: () => (asked++ === 0 ? late.coming : new Promise(() => undefined)),
      lossWatch: () => () => lost,
      ...over,
    });
    const ready = hands.ready;
    hands.ready = (object, wanted) =>
      object.name === 'PaintedSky' && when === 'while it is readied' ? new Promise<void>((resolve) => (done = resolve)) : ready(object, wanted);
    const sky = await up(TORONTO, hands);
    const group = sky.group;
    if (when === 'before it comes') happens(sky, () => (lost = true));
    late.arrive();
    await wait(10);
    if (when === 'while it is readied') {
      expect(late.freed()).toBe(0);
      happens(sky, () => (lost = true));
      done();
    }
    await wait(OPTIONAL_PICTURE_MS + 1000);
    expect(group.getObjectByName('PaintedSky'), when).toBeUndefined();
    expect(group.getObjectByName('LeavingDrawing'), when).toBeUndefined();
    expect(late.freed(), when).toBe(1);
    sky.dispose();
    expect(late.freed(), when).toBe(1);
  };

  for (const when of ['before it comes', 'while it is readied'] as const) {
    it(`a stage left ${when} frees it`, () => turnedAway((sky) => sky.dispose(), when));
    it(`a fall to the low tier ${when} frees it, the models standing`, () => turnedAway((sky) => sky.setTier('low'), when));
    it(`a newer attempt ${when} frees it`, () =>
      // nothing stood the first time, so a change of quality asks for everything again
      turnedAway((sky) => sky.setTier('ultra'), when, { loadKit: () => Promise.resolve(null), loadProps: () => Promise.resolve(null) }));
    it(`graphics lost ${when} frees it`, () => turnedAway((_sky, lose) => lose(), when));
  }

  it('a stage left while it rises frees it once, with the copy of the drawing', async () => {
    const late = held();
    const sky = await up(TORONTO, stageHands({ loadSky: () => late.coming }).hands);
    late.arrive();
    await wait(10);
    play(sky, 0.3);
    const leaving = part(sky, 'LeavingDrawing') as THREE.Mesh;
    let freed = 0;
    leaving.geometry.addEventListener('dispose', () => freed++);
    sky.dispose();
    expect([late.freed(), freed]).toEqual([1, 1]);
  });
});

describe('a request that never ends', () => {
  it('does not hold on to a stage the player has left', async () => {
    setFlagsFromString('--expose_gc');
    const collect = runInNewContext('gc') as () => void;
    const never = new Promise<THREE.Texture>(() => undefined); // one Earth for every visit, as loadFinaleEarth hands it out
    const visit = async (): Promise<WeakRef<CityStageSkyline>> => {
      const sky = new CityStageSkyline(PLAYABLE_CARTRIDGES.world_5, 'medium', {
        loadKit: (city) => Promise.resolve(kitOf(city)),
        loadProps: () => Promise.resolve(lampFiles()),
        nextFrame: () => Promise.resolve(),
        ready: () => Promise.resolve(),
        loadEarth: () => never,
      });
      await new Promise((r) => setTimeout(r, OPTIONAL_PICTURE_MS + 200));
      expect(sky.standing).toBe(true);
      sky.dispose();
      return new WeakRef(sky);
    };
    const left = await visit();
    for (let i = 0; i < 20 && left.deref(); i++) {
      await new Promise((r) => setTimeout(r, 5));
      collect();
    }
    expect(left.deref()).toBeUndefined();
    void never;
  });
});
