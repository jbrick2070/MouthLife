import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FINALE_HOST_IDS, FINALE_TIMES, finaleHash, finaleMountain, type MolarFinish } from '../src/config/cityFinale';
import { cityArtForHost } from '../src/config/citySkylines';
import { tallness } from '../src/config/finaleFraming';
import { finaleCamera3D, stageWorld, wormholeCenter } from '../src/config/finale3d';
import { cityKitNow, type CityKit } from '../src/engine/render/models/cityKits';
import { CITY_SKYLINE_MODELS, finaleStand, isPieceReplaced } from '../src/engine/render/models/citySkylineModels';
import {
  FinaleCityModels,
  drawnBesideModels,
  finaleCopies,
  finaleFootAlpha,
  finaleFootPicks,
  finaleFootSpot,
  finaleModelSource,
  finaleModelsShown,
} from '../src/engine/render/models/finaleCityModels';
import {
  DRIFT_LIFE,
  DRIFT_SIDES,
  DRIFT_SKY,
  FinaleDrift,
  RING_IN,
  RING_OUT,
  SETTLED_PIECES,
  driftCount,
  driftPiece,
  fallingPiece,
  finaleBaseAlpha,
  finaleDriftAlphas,
  nearFade,
  ringInPiece,
  ringOutPiece,
  settledPiece,
  stillPiece,
  type DriftPiece,
} from '../src/engine/render/models/finaleDrift';
import { driftNextCity, driftSheetNow } from '../src/engine/render/models/finaleDriftArt';
import { finaleShip, shipPictures } from '../src/engine/render/models/finaleShip';
import { decodeKit } from '../src/engine/render/models/modelFile';
import { COOL_RIM, WARM_RIM, createSpriteMaterial } from '../src/engine/render/models/spriteLook';
import { shipModelNow, type ShipModel } from '../src/engine/render/models/spriteModels';

const T = FINALE_TIMES;
const PHONE = 390 / 844;
const TABLET = 1024 / 1366;

const kits = new Map<string, CityKit>();
function kitOf(city: string): CityKit {
  let kit = kits.get(city);
  if (!kit) {
    const b = readFileSync(`src/quest/assets/ride/${city}.mlk`);
    kit = { city, models: decodeKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, city), picture: new THREE.Texture() };
    kits.set(city, kit);
  }
  return kit;
}
const uniforms = (): Record<string, THREE.IUniform> => ({ uT: { value: 0 }, uRm: { value: 0 } });
const build = (i: number, tier: 'medium' | 'ultra' = 'ultra') => {
  const source = finaleModelSource(i, tier, false, kitOf)!;
  return { source, models: new FinaleCityModels(source, cityArtForHost(FINALE_HOST_IDS[i])!, uniforms()) };
};

describe('whether a city ending stands its 3D models', () => {
  it('only a city ending on medium or ultra, with the kit in memory as it starts', () => {
    for (let i = 0; i < FINALE_HOST_IDS.length; i++) {
      expect(finaleModelSource(i, 'low', false, kitOf)).toBeNull();
      expect(finaleModelSource(i, 'medium', false, kitOf)).toMatchObject({ full: false });
      expect(finaleModelSource(i, 'ultra', false, kitOf)).toMatchObject({ full: true });
      // the grand ending's credits reuse the drawn reliefs
      expect(finaleModelSource(i, 'ultra', true, kitOf)).toBeNull();
      // a kit that is missing or late: the drawing, for the whole show
      expect(finaleModelSource(i, 'ultra', false, () => null)).toBeNull();
    }
  });

  it('asking for a kit as the ending starts loads nothing and lets nothing go', () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    expect(cityKitNow('toronto')).toBeNull();
    expect(driftSheetNow(0)).toBeNull();
    expect(driftSheetNow(-1)).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });
});

describe('what the models replace', () => {
  it('leaves out exactly the replaced pieces, never a sky strip', () => {
    for (const host of FINALE_HOST_IDS) {
      const { skyline } = cityArtForHost(host)!;
      const plan = CITY_SKYLINE_MODELS[host];
      const drawn = drawnBesideModels(skyline, plan);
      const gone = skyline.filter((p) => !drawn.includes(p));
      expect(gone.length, host).toBeGreaterThan(20);
      expect(gone.every((p) => isPieceReplaced(p, plan) && p.topColor === null), host).toBe(true);
      expect(drawn.length, host).toBeGreaterThan(0);
      for (const group of plan.replacedGroups) expect(drawn.some((p) => p.group === group), `${host} ${group}`).toBe(false);
    }
  });

  it('every model with a motion rides it, in the water too except in orbit', () => {
    const moving = [[3, 1], [], [], [2, 3, 1, 4], [10]];
    FINALE_HOST_IDS.forEach((host, i) => {
      const { models } = build(i);
      const { motions } = cityArtForHost(host)!;
      expect(models.movers.map((m) => motions.indexOf(m.motion) + 1), host).toEqual(moving[i]);
      for (const m of models.movers) expect(m.nodes[1].children.length > 0, host).toBe(host !== 'orbit_aurora');
      models.dispose();
    });
  });
});

describe('what shows when', () => {
  const at = (t: number, rm: boolean, atBurst = false, handsOver = true) => ({ ...finaleModelsShown(t, rm, { finaleReflectionEndsAtBurst: atBurst }, handsOver) });

  it('full copies, then the light ones half a second into the burst, then nothing a second after the lift-off', () => {
    expect(at(0, false)).toEqual({ opening: true, light: false, movers: true, reflection: true });
    expect(at(14.49, false).opening).toBe(true);
    expect(at(14.5, false)).toEqual({ opening: false, light: true, movers: true, reflection: true });
    expect(at(26, false)).toEqual({ opening: false, light: true, movers: true, reflection: false });
    expect(at(27, false)).toEqual({ opening: false, light: false, movers: false, reflection: false });
    // New Orleans and Tokyo drop the reflection at the burst
    expect(at(13.99, false, true).reflection).toBe(true);
    expect(at(14, false, true).reflection).toBe(false);
    // the medium tier's only copies stay to the end
    expect(at(20, false, false, false)).toMatchObject({ opening: true, light: false });
  });

  it('under Reduce Motion everything changes at a cut of the camera', () => {
    const cuts: number[] = [T.showEnd, T.gatherEnd, T.portalOpen];
    for (const atBurst of [true, false]) {
      let before = at(0, true, atBurst);
      for (let t = 0; t <= T.end; t = Math.round((t + 0.05) * 100) / 100) {
        const now = at(t, true, atBurst);
        if (JSON.stringify(now) !== JSON.stringify(before)) {
          expect(cuts).toContain(t);
          expect(finaleCamera3D(t, true)).not.toEqual(finaleCamera3D(t - 0.01, true));
        }
        before = now;
      }
      expect(before).toEqual({ opening: false, light: false, movers: false, reflection: false });
    }
  });

  it('the nodes follow', () => {
    const { models } = build(0);
    const shown = (): number => models.root.children.filter((o) => o.visible).length;
    models.update(3, false);
    expect([shown(), models.water.visible]).toEqual([3, true]); // the full copies, the streetcar, the sailboat
    models.update(20, false);
    expect([shown(), models.water.visible]).toEqual([3, true]);
    models.update(27, false);
    expect([shown(), models.water.visible]).toEqual([0, false]);
    // a jump back looks as it did
    models.update(3, false);
    expect([shown(), models.water.visible]).toEqual([3, true]);
    models.dispose();
  });
});

describe('the triangles stay in the share of the budget the Apple plan gives each city', () => {
  // while the full copies stand, and once the light ones do, both with the reflection
  const LIMITS = [[75_000, 36_000], [78_000, 45_000], [70_000, 45_000], [45_000, 25_000], [30_000, 30_000]];
  FINALE_HOST_IDS.forEach((host, i) => {
    it(host, () => {
      const { models } = build(i);
      const { opening, reflection, handed, foot } = models.triangles;
      expect(opening + reflection).toBeLessThan(LIMITS[i][0]);
      expect(handed + reflection).toBeLessThan(LIMITS[i][1]);
      expect(foot).toBeLessThan(8_000);
      expect(foot > 0).toBe(host !== 'orbit_aurora');
      models.dispose();
      const medium = build(i, 'medium').models;
      expect(medium.triangles.opening).toBeLessThanOrEqual(handed);
      medium.dispose();
    });
  });

  it('the riverboat keeps its full copy on every tier, and the stadium after the handover', () => {
    const boat = CITY_SKYLINE_MODELS.new_orleans.placements.find((p) => p.model === 'neworleans_riverboat')!;
    const model = kitOf('new_orleans').models.get(boat.model)!;
    for (const full of [true, false]) expect(finaleCopies(boat, model, full)).toEqual({ opening: model.near, water: model.near, handed: model.near });
    const stadium = CITY_SKYLINE_MODELS.toronto.placements.find((p) => p.model === 'stadium')!;
    const s = kitOf('toronto').models.get('stadium')!;
    expect(finaleCopies(stadium, s, true)).toEqual({ opening: s.near, water: s.far, handed: s.near });
  });
});

describe('where the models stand', () => {
  it('each on the water (a station in orbit hangs), turned once along the relief', () => {
    FINALE_HOST_IDS.forEach((_host, i) => {
      const { source, models } = build(i);
      const box = new THREE.Box3().setFromObject(models.root.children.find((o) => (o as THREE.Mesh).isMesh)!);
      if (source.plan.floats) expect(box.min.y).toBeGreaterThan(1);
      else expect(box.min.y).toBeCloseTo(-0.03, 2);
      for (const m of models.movers) {
        const p = source.plan.placements.find((q) => q.x === m.cx)!;
        const mesh = finaleCopies(p, source.kit.models.get(p.model)!, true).opening;
        const stand = finaleStand(p, { width: mesh.max[0] - mesh.min[0], height: mesh.max[1] - mesh.min[1], depth: mesh.max[2] - mesh.min[2], lowestShare: mesh.min[1] }, source.plan);
        expect(m.rest.toArray()).toEqual([...stand.position]);
      }
      models.dispose();
    });
  });

  it('the wings of Orbit Aurora stand on edge', () => {
    const { models } = build(4);
    const geometry = (models.root.children.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh).geometry;
    const wing = kitOf('orbit_aurora').models.get('au_wing')!.near;
    // the first placement is a wing: thin plate, so stood up it is taller than it is deep
    const first = new THREE.Box3().setFromArray((geometry.getAttribute('position').array as Float32Array).subarray(0, wing.vertexCount * 3));
    const size = first.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(1.5);
    expect(size.y).toBeGreaterThan(size.z * 1.5);
    models.dispose();
  });

  it('two different landmarks stand at the foot of the mountain, tallest first, none in orbit', () => {
    expect(finaleFootPicks(finaleModelSource(0, 'ultra', false, kitOf)!).map((p) => p.placement.model)[0]).toBe('cn_tower');
    for (let i = 0; i < 4; i++) {
      const names = finaleFootPicks(finaleModelSource(i, 'medium', false, kitOf)!).map((p) => p.placement.model);
      expect(new Set(names).size).toBe(2);
    }
    expect(finaleFootPicks(finaleModelSource(4, 'ultra', false, kitOf)!)).toEqual([]);
    const at = new THREE.Vector3();
    const foot = stageWorld(0, -1.1, 0);
    expect(finaleFootSpot(0, 1, at).x).toBeCloseTo(-3.4);
    expect(at.z - foot[2]).toBeCloseTo(7.5);
    expect(finaleFootSpot(1, 0, at).x).toBeCloseTo(6.4);
    expect(at.z - foot[2]).toBeCloseTo(2.5);
  });

  it('the landmarks come with the mountain, go before the ring, and only stand on a tall screen', () => {
    expect(finaleFootAlpha(21.9, PHONE, false)).toBe(0);
    expect(finaleFootAlpha(24, PHONE, false)).toBe(1);
    expect(finaleFootAlpha(26.5, PHONE, false)).toBe(0);
    expect(finaleFootAlpha(24, TABLET, false)).toBe(1);
    expect(finaleFootAlpha(24, 844 / 390, false)).toBe(0);
    expect(finaleFootAlpha(24, 1, false)).toBe(0);
    for (let t = 20; t < 30; t += 0.05) expect([0, 1]).toContain(finaleFootAlpha(t, PHONE, true));
  });

  it('the stage keeps its own picture when an ending lets its copy go', () => {
    const gone = vi.fn();
    kitOf('accra').picture.addEventListener('dispose', gone);
    build(3).models.dispose();
    expect(gone).not.toHaveBeenCalled();
  });
});

describe('the drift', () => {
  const boxes = [...DRIFT_SKY, ...DRIFT_SIDES];

  it('the repeatable numbers are the Apple app’s', () => {
    expect(finaleHash(3, 501)).toBeCloseTo(0.6762187022250146, 12);
    expect(finaleHash(57, 502)).toBeCloseTo(0.4059476328548044, 12);
    expect(finaleHash(21, 301)).toBeCloseTo(0.9840873202774674, 12);
  });

  it('a piece is where the show time says, whatever was drawn before', () => {
    const a = driftPiece();
    const b = driftPiece();
    boxes.forEach((box, seed) => {
      for (let k = 0; k < driftCount(box, 1, false); k += 3) {
        for (const t of [0, 7.31, 12, 29.9]) {
          fallingPiece(box, seed, k, t, a);
          fallingPiece(box, seed, k, 30 - t, b);
          fallingPiece(box, seed, k, t, b);
          expect(b).toEqual(a);
        }
      }
    });
  });

  it('every piece stays in its box as it falls, and none pops', () => {
    const p = driftPiece();
    const fall = 1.8 * (DRIFT_LIFE + 1) + 0.03 * (DRIFT_LIFE + 1) ** 2;
    boxes.forEach((box, seed) => {
      for (let k = 0; k < driftCount(box, 1, false); k++) {
        let last = { ...fallingPiece(box, seed, k, 0, p) };
        for (let t = 0.05; t <= T.end; t += 0.05) {
          fallingPiece(box, seed, k, t, p);
          expect(p.x).toBeGreaterThanOrEqual(box.middle[0] - box.size[0] / 2);
          expect(p.x).toBeLessThanOrEqual(box.middle[0] + box.size[0] / 2 + 10.1);
          expect(p.y).toBeLessThanOrEqual(box.middle[1] + box.size[1] / 2);
          expect(p.y).toBeGreaterThanOrEqual(box.middle[1] - box.size[1] / 2 - fall);
          expect(Math.abs(p.z - box.middle[2])).toBeLessThanOrEqual(box.size[2] / 2);
          expect(p.alpha).toBeGreaterThanOrEqual(0);
          expect(p.alpha).toBeLessThanOrEqual(1);
          expect(Number.isInteger(p.cell) && p.cell >= 0 && p.cell < 8).toBe(true);
          // a piece only ever jumps back to the top while it cannot be seen
          if (p.y > last.y) expect(Math.max(p.alpha, last.alpha)).toBeLessThan(0.06);
          expect(Math.abs(p.alpha - last.alpha)).toBeLessThan(0.07);
          last = { ...p };
        }
      }
    });
  });

  it('keeps clear of the route during the climb', () => {
    const p = driftPiece();
    for (const seed of [1, 2]) {
      const box = boxes[seed];
      for (let k = 0; k < driftCount(box, 1, true); k++) expect(Math.abs(stillPiece(box, seed, k, p).x)).toBeGreaterThan(10);
    }
    // what falls behind the mountain stays behind it (its middle is at z 10)
    for (let k = 0; k < driftCount(boxes[3], 1, false); k++) expect(fallingPiece(boxes[3], 3, k, 24, p).z).toBeLessThan(4);
  });

  it('thin in the fly-by, full for the show, down the sides in the climb, gone before the ring', () => {
    const at = (t: number, rm = false) => ({ ...finaleDriftAlphas(t, rm) });
    expect(at(2)).toEqual({ sky: 0, sides: 0 });
    expect(at(6).sky).toBeCloseTo(0.45);
    expect(at(12)).toEqual({ sky: 1, sides: 0 });
    expect(at(24)).toEqual({ sky: 0, sides: 1 });
    expect(at(26)).toEqual({ sky: 0, sides: 0 });
    // Reduce Motion: whole steps only
    for (let t = 0; t < 30; t += 0.05) {
      const s = at(t, true);
      expect([0, 0.5, 1]).toContain(s.sky);
      expect([0, 1]).toContain(s.sides);
      expect(s.sky * s.sides).toBe(0);
      expect([0, 1]).toContain(finaleBaseAlpha(t, true));
    }
  });

  it('the mist comes and goes with the mountain', () => {
    for (let t = 20; t < T.portalOpen - 0.4; t += 0.1) {
      expect(finaleBaseAlpha(t, false)).toBeCloseTo(finaleMountain(t, false).alpha, 12);
      expect(finaleBaseAlpha(t, true)).toBe(finaleMountain(t, true).alpha > 0.5 ? 1 : 0);
    }
    expect(finaleBaseAlpha(T.portalOpen + 0.4, false)).toBe(0);
    expect(finaleBaseAlpha(T.portalOpen, true)).toBe(0);
  });

  it('the settled pieces lie on the water in front of the mountain', () => {
    const p = driftPiece();
    for (let k = 0; k < SETTLED_PIECES; k++) {
      settledPiece(k, p);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(0.1);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(15);
      expect(p.z).toBeGreaterThan(12);
      expect(p.z).toBeLessThan(21);
    }
  });

  it('sixteen of the city’s pieces go into the ring and ten of the next city’s come out of its window', () => {
    const p = driftPiece();
    const ring = wormholeCenter();
    const away = (q: DriftPiece): number => Math.hypot(q.x - ring[0], q.y - ring[1], q.z - ring[2]);
    for (let k = 0; k < RING_IN.count; k++) {
      const from = RING_IN.from + RING_IN.gap * k;
      expect(ringInPiece(k, from, p).alpha).toBe(0);
      const start = away(ringInPiece(k, from + 0.01, p));
      expect(start).toBeLessThan(5);
      expect(start).toBeGreaterThan(4.5);
      // it ends in the tunnel's middle, down the tunnel
      expect(away(ringInPiece(k, from + RING_IN.seconds - 0.01, p))).toBeLessThan(3.2);
      expect(ringInPiece(k, from + RING_IN.seconds, p).alpha).toBe(0);
    }
    for (let k = 0; k < RING_OUT.count; k++) {
      const from = RING_OUT.from + RING_OUT.gap * k;
      const start = away(ringOutPiece(k, from + 0.01, p));
      expect(away(ringOutPiece(k, from + 1, p))).toBeLessThan(start);
      expect(p.alpha).toBeGreaterThan(0.9);
      expect(ringOutPiece(k, from + RING_OUT.seconds, p).alpha).toBe(0);
    }
    expect(nearFade({ ...p, x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 })).toBe(0);
    expect(nearFade({ ...p, x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 5 })).toBe(1);
  });

  it('the next city is the first still to clean, this one counted', () => {
    const none: MolarFinish[] = ['empty', 'empty', 'empty', 'empty', 'empty'];
    expect(driftNextCity(0, none)).toBe(1);
    expect(driftNextCity(2, none)).toBe(0);
    expect(driftNextCity(4, ['clean', 'clean', 'polished', 'pristine', 'empty'])).toBe(-1);
  });

  it('how tall a screen is', () => {
    expect(tallness(0.45)).toBe(1);
    expect(tallness(1)).toBe(0);
    expect(tallness(2)).toBe(0);
    expect(tallness(TABLET)).toBeCloseTo(0.456, 2);
  });
});

describe('what the drift draws', () => {
  const camera = { x: 0, y: 12, z: 40 };
  const make = (sheet = true, nextSheet = true, tier: 'medium' | 'ultra' = 'ultra') =>
    new FinaleDrift({ tier, inSpace: !sheet, sheet: sheet ? new THREE.Texture() : null, nextSheet: nextSheet ? new THREE.Texture() : null });
  const draws = (d: FinaleDrift): number => (d.root.visible ? d.root.children.filter((o) => o.visible).length : 0);

  it('one draw for each kind, and none before the fly-by', () => {
    const d = make();
    for (const [t, n] of [[0, 0], [12, 1], [24, 4], [27.5, 2], [29.95, 0]]) {
      d.update(t, false, camera);
      expect(draws(d), `${t} s`).toBe(n);
    }
    d.dispose();
  });

  it('nothing goes into the ring under Reduce Motion, and nothing moves', () => {
    const d = make();
    d.update(27.5, true, camera);
    expect(draws(d)).toBe(0);
    const air = (d.root.children as THREE.Mesh[]).find((m) => m.renderOrder === 5)!;
    const place = air.geometry.getAttribute('aPlace').array as Float32Array;
    d.update(10, true, camera);
    const before = place.slice();
    d.update(20, true, camera);
    expect(place).toEqual(before);
    d.dispose();
  });

  it('a city in orbit, or one whose pictures are late, still has its mist', () => {
    const d = make(false, false);
    d.update(12, false, camera);
    expect(draws(d)).toBe(0);
    d.update(24, false, camera);
    expect(draws(d)).toBe(2);
    d.dispose();
  });

  it('never runs out of room', () => {
    for (const tier of ['medium', 'ultra'] as const) {
      const d = make(true, true, tier);
      const air = (d.root.children as THREE.Mesh[]).find((m) => m.renderOrder === 5)!;
      const room = air.geometry.getAttribute('aPlace').count;
      for (const rm of [true, false]) for (let t = 0; t < 30; t += 0.1) {
        d.update(t, rm, camera);
        expect((air.geometry as THREE.InstancedBufferGeometry).instanceCount).toBeLessThan(room + 1);
      }
      d.dispose();
    }
  });
});

describe('HYDRA-1 in the endings', () => {
  const shipModel = (): ShipModel => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * size), size));
    geometry.setIndex([0, 1, 2]);
    const material = createSpriteMaterial({ colour: new THREE.Texture(), normal: new THREE.Texture(), glow: 0.24, normalStrength: 1.25, roughness: 0.16, clearCoat: 0.85, clearCoatRoughness: 0.06, ship: true });
    (material.uniforms.uRimTint.value as THREE.Vector3).copy(WARM_RIM); // the stage was Orbit Aurora
    return { geometry, material };
  };

  it('is the 3D model only on medium and ultra, and only if the stage has it in memory', () => {
    expect(shipModelNow()).toBeNull();
    expect(finaleShip('ultra')).toBeNull();
    expect(finaleShip('low', shipModel)).toBeNull();
    for (const tier of ['medium', 'ultra'] as const) expect(finaleShip(tier, shipModel)?.root.children.length).toBe(2);
  });

  it('keeps the cool edge light, and lets go of its own copies only', () => {
    const model = shipModel();
    const gone = vi.fn();
    for (const d of [model.geometry, model.material, ...shipPictures(model.material)]) (d as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', gone);
    const ship = finaleShip('ultra', () => model)!;
    const paint = (ship.root.children[0] as THREE.Mesh).material as THREE.ShaderMaterial;
    expect((paint.uniforms.uRimTint.value as THREE.Vector3).toArray()).toEqual(COOL_RIM.toArray());
    expect((model.material.uniforms.uRimTint.value as THREE.Vector3).toArray()).toEqual(WARM_RIM.toArray());
    const own = vi.fn();
    const pictures = shipPictures(paint);
    expect(pictures.length).toBe(2);
    pictures.forEach((p, i) => {
      expect(p).not.toBe(shipPictures(model.material)[i]);
      expect(p.source).toBe(shipPictures(model.material)[i].source);
      p.addEventListener('dispose', own);
    });
    ship.dispose();
    ship.dispose();
    expect(own).toHaveBeenCalledTimes(2);
    expect(gone).not.toHaveBeenCalled();
  });
});
