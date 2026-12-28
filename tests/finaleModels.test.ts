import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FINALE_HOST_IDS, FINALE_TIMES, finaleHash, finaleMountain, type MolarFinish } from '../src/config/cityFinale';
import { cityArtForHost } from '../src/config/citySkylines';
import { tallness } from '../src/config/finaleFraming';
import { finaleCamera3D, skylineWorld, stageWorld, wormholeCenter } from '../src/config/finale3d';
import { cityKitNow, type CityKit } from '../src/engine/render/models/cityKits';
import { CITY_SKYLINE_MODELS, finaleRoadsideSpots, finaleStand, finaleSunCorners, isPieceReplacedInFinale } from '../src/engine/render/models/citySkylineModels';
import {
  FinaleCityModels,
  drawnBesideModels,
  drawnRoadside,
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
import { BALLOON_PROFILE, finaleBalloonGeometry, finaleBalloonShape } from '../src/engine/render/models/finaleBalloon';
import { finaleRangeCorners } from '../src/engine/render/models/finaleRange';
import { FINALE_EARTH, finaleEarthGeometry } from '../src/engine/render/models/finaleEarth';
import { driftNextCity, driftSheetNow, finaleEarthNow } from '../src/engine/render/models/finaleDriftArt';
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
    const b = readFileSync(`src/assets/models/cities/${city}.mlk`);
    kit = { city, models: decodeKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, city), picture: new THREE.Texture() };
    kits.set(city, kit);
  }
  return kit;
}
const uniforms = (): Record<string, THREE.IUniform> => ({ uT: { value: 0 }, uRm: { value: 0 } });
const build = (i: number, tier: 'medium' | 'ultra' = 'ultra') => {
  const source = finaleModelSource(i, tier, kitOf)!;
  return { source, models: new FinaleCityModels(source, cityArtForHost(FINALE_HOST_IDS[i])!, uniforms()) };
};

describe('whether a city ending stands its 3D models', () => {
  it('only a city ending on medium or ultra, with the kit in memory as it starts', () => {
    for (let i = 0; i < FINALE_HOST_IDS.length; i++) {
      expect(finaleModelSource(i, 'low', kitOf)).toBeNull();
      expect(finaleModelSource(i, 'medium', kitOf)).not.toBeNull();
      expect(finaleModelSource(i, 'ultra', kitOf)).not.toBeNull();
      // a kit that is missing or late: the drawing, for the whole show
      expect(finaleModelSource(i, 'ultra', () => null)).toBeNull();
    }
  });

  it.each(['geyser_reef', 'prism_vault', 'lantern_canals'])('%s victory stands its own city without borrowing a tour or extending the credits', (host) => {
    const source = finaleModelSource(1, 'medium', kitOf, undefined, false, host)!;
    expect(source.kit.city).toBe(host);
    expect(source.tour).toBeNull();
    expect(source.bonus).toBe(true);
    expect(finaleModelSource(1, 'low', kitOf, undefined, false, host)).toBeNull();
    expect(finaleModelSource(1, 'medium', () => kitOf('accra'), undefined, false, host)).toBeNull();
    expect(finaleModelSource(1, 'medium', kitOf, undefined, true, host)).toBeNull();
    const models = new FinaleCityModels(source, cityArtForHost(host)!, uniforms());
    expect(models.triangles.land).toBeGreaterThan(0);
    expect(models.triangles.foot).toBe(0);
    expect(models.triangles.tour).toBe(0);
    models.dispose();
  });

  it('asking for a kit as the ending starts loads nothing and lets nothing go', () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    expect(cityKitNow('toronto')).toBeNull();
    expect(driftSheetNow(0)).toBeNull();
    expect(driftSheetNow(-1)).toBeNull();
    expect(finaleEarthNow()).toBeNull();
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
      expect(gone.every((p) => isPieceReplacedInFinale(p, plan) && p.topColor === null), host).toBe(true);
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

describe('what the hero shot comes close to', () => {
  it("the Earth has the Apple app's numbers, under the station only, and only once its picture is in memory", () => {
    const swift = readFileSync('native-apple/MouthLifeApp/Render/FinaleEarth.swift', 'utf8');
    const value = (name: string): number => Number(swift.match(new RegExp(`static let ${name}: Double = ([\\d.]+)`))![1]);
    const list = (name: string): number[] => swift.match(new RegExp(`static let ${name} = SIMD\\d<Double>\\(([^)]*)\\)`))![1].split(',').map(Number);
    expect(FINALE_EARTH).toEqual({
      radius: value('radius'), center: list('center'), capDeg: value('capDeg'), picture: list('picture'),
      air: value('air'), sun: value('sun'), sunWidth: value('sunWidth'), reach: value('reach'),
    });
    const picture = new THREE.Texture();
    FINALE_HOST_IDS.forEach((host, i) => {
      const source = finaleModelSource(i, 'ultra', kitOf, () => picture)!;
      expect(source.earth === picture, host).toBe(host === 'orbit_aurora');
      const models = new FinaleCityModels(source, cityArtForHost(host)!, uniforms());
      const without = build(i);
      expect(models.root.children.length - without.models.root.children.length, host).toBe(host === 'orbit_aurora' ? 2 : 0);
      without.models.dispose();
      models.dispose();
    });
  });

  it('the Earth stays below the station and the camera, with no broken corner', () => {
    const at = finaleEarthGeometry().getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      expect(Number.isFinite(at.getX(i) + at.getY(i) + at.getZ(i))).toBe(true);
      expect(at.getY(i)).toBeLessThanOrEqual(-2 + 1e-6);
      // under the city's own curve it is far down
      if (Math.hypot(at.getX(i), at.getZ(i) + 70) > 69) expect(at.getY(i)).toBeLessThan(-30);
    }
  });

  it('trees stand along the waterfront in place of the drawn ones, clear of the stage', () => {
    for (const [i, gone] of [[0, 4], [3, 7], [4, 9]] as const) {
      const { prop } = cityArtForHost(FINALE_HOST_IDS[i])!;
      expect(prop.length - drawnRoadside(prop, CITY_SKYLINE_MODELS[FINALE_HOST_IDS[i]]).length, FINALE_HOST_IDS[i]).toBe(gone);
    }
    for (const { x, row } of finaleRoadsideSpots()) {
      expect(Math.abs(x - 32)).toBeGreaterThanOrEqual(9);
      expect([3.5, 6.5]).toContain(row);
    }
  });

  it("the hot-air balloons have the Apple app's shape, closed and facing outwards", () => {
    const swift = readFileSync('native-apple/Sources/MouthLifeCore/Config/FinaleBalloonShape.swift', 'utf8');
    const body = swift.slice(swift.indexOf('static let profile'), swift.indexOf('public static let gores'));
    expect(BALLOON_PROFILE.map((p) => [...p])).toEqual([...body.matchAll(/\(([\d.]+), (-?[\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]));
    const shape = finaleBalloonShape();
    let sum = 0;
    shape.forEach(({ at, normal, paint }, i) => {
      sum += ((i % 97) + 1) * (at[0] + 2 * at[1] + 3 * at[2] + 0.5 * normal[0] + 0.25 * normal[1] + 0.125 * normal[2] + paint);
    });
    const swiftTest = readFileSync('native-apple/Tests/MouthLifeCoreTests/CitySkylineModelsFinaleTests.swift', 'utf8');
    expect(sum).toBeCloseTo(Number(swiftTest.match(/FinaleBalloonShape\.checksum\(\), (-?[\d.]+)/)![1]), 4);
    expect(shape.length % 3).toBe(0);
    expect(shape.length / 3).toBeLessThan(800);
    for (const { at, normal, paint } of shape) {
      expect(Math.hypot(...normal)).toBeCloseTo(1, 9);
      if (paint < 2 && Math.hypot(at[0], at[2]) > 0.3) expect(at[0] * normal[0] + at[2] * normal[2]).toBeGreaterThan(0);
    }
    const geometry = finaleBalloonGeometry(0xf43f5e, 0xfde047);
    expect(geometry.getAttribute('color').count).toBe(shape.length);
  });

  it("the mountains have the Apple app's shape, stand behind the skyline and come out of the water", () => {
    const corners = finaleRangeCorners();
    let sum = 0;
    corners.forEach((c, i) => {
      sum += ((i % 97) + 1) * (0.1 * c.x + c.y + 2 * c.back + 3 * c.shade + (c.color % 251) / 251 + (c.light ? 1 : 0));
      expect(Number.isFinite(c.x + c.y + c.back)).toBe(true);
      expect(c.y).toBeGreaterThanOrEqual(-0.05 - 1e-9);
      expect(c.shade).toBeGreaterThanOrEqual(0.4);
      expect(c.shade).toBeLessThanOrEqual(1.04 + 1e-9);
      expect(c.back).toBeGreaterThan(0);
    });
    const swiftTest = readFileSync('native-apple/Tests/MouthLifeCoreTests/CitySkylineModelsFinaleTests.swift', 'utf8');
    expect(sum).toBeCloseTo(Number(swiftTest.match(/FinaleRange\.checksum\(\), (-?[\d.]+)/)![1]), 2);
    expect(corners.length / 3).toBeLessThan(2_200);
    // its left and right ends come down to the water
    expect(corners.filter((c) => c.x < 40.2 || c.x > 70.3).every((c) => c.y < 0.6)).toBe(true);
    // nothing of the drawing's own mountains is left beside them
    const { skyline } = cityArtForHost('accra')!;
    expect(drawnBesideModels(skyline, CITY_SKYLINE_MODELS.accra).filter((p) => p.group === 0 && p.topColor === null && Math.min(...p.tris.filter((_, i) => i % 2 === 0)) > 49)).toHaveLength(0);
  });

  it('the sun is round: no corner of its edge is off the circle, and its middle is the lightest', () => {
    const sun = CITY_SKYLINE_MODELS.toronto.finaleSun!;
    const corners = finaleSunCorners(sun);
    const far = corners.map((c) => Math.hypot(c.x - sun.x, c.y - sun.y));
    expect(Math.max(...far)).toBeCloseTo(sun.radius, 9);
    expect(Math.min(...corners.map((c) => c.y))).toBeGreaterThanOrEqual(sun.y - 1e-9);
    // between two corners of the edge the straight line leaves the circle by less than a pixel on a phone (about 60 a unit)
    expect(sun.radius * (1 - Math.cos(Math.PI / 90 / 2))).toBeLessThan(1 / 60);
    expect(skylineWorld(sun.x, sun.y + sun.radius, 0)[1]).toBeCloseTo(4.6, 6);
  });
});

describe('what shows when', () => {
  const at = (t: number, rm: boolean, atBurst = false) => ({ ...finaleModelsShown(t, rm, { finaleReflectionEndsAtBurst: atBurst }) });

  it('the same copies to the end, the reflection until the lift-off, nothing a second after it', () => {
    expect(at(0, false)).toEqual({ still: true, movers: true, reflection: true });
    expect(at(14.5, false)).toEqual({ still: true, movers: true, reflection: true });
    expect(at(26, false)).toEqual({ still: true, movers: true, reflection: false });
    expect(at(27, false)).toEqual({ still: false, movers: false, reflection: false });
    // New Orleans and Tokyo drop the reflection at the burst
    expect(at(13.99, false, true).reflection).toBe(true);
    expect(at(14, false, true).reflection).toBe(false);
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
      expect(before).toEqual({ still: false, movers: false, reflection: false });
    }
  });

  it('the nodes follow', () => {
    const { models } = build(0);
    const shown = (): number => models.root.children.filter((o) => o.visible).length;
    models.update(3, false);
    expect([shown(), models.water.visible]).toEqual([3, true]); // what stands still, the streetcar, the sailboat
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

describe('the triangles stay in budget', () => {
  // on the land and in the water: the app's own limits were for the light copies that take over at the burst
  // (Toronto's and Accra's 15 trees are 34,000 and 30,000 of theirs: the Pixel 8a keeps 110 to 119 frames a second with them)
  const LIMITS = [110_000, 90_000, 100_000, 68_000, 30_000];
  FINALE_HOST_IDS.forEach((host, i) => {
    it(host, () => {
      const { models } = build(i);
      const { land, reflection, foot } = models.triangles;
      expect(land + reflection).toBeLessThan(LIMITS[i]);
      expect(foot).toBeLessThan(16_000);
      expect(foot > 0).toBe(host !== 'orbit_aurora');
      models.dispose();
    });
  });

  it('the trees are light copies below the top tier', () => {
    for (const i of [0, 3]) {
      const [medium, ultra] = [build(i, 'medium').models, build(i).models];
      expect(ultra.triangles.land - medium.triangles.land, FINALE_HOST_IDS[i]).toBeGreaterThan(14_000);
      expect(medium.triangles.land + medium.triangles.reflection, FINALE_HOST_IDS[i]).toBeLessThan(90_000);
      expect(medium.triangles.reflection).toBe(ultra.triangles.reflection);
      medium.dispose();
      ultra.dispose();
    }
  });

  it('full copies on the land, light ones in the water; the riverboat has only the full one, the round trees the light one', () => {
    const copiesOf = (host: string, name: string) => {
      const plan = CITY_SKYLINE_MODELS[host];
      const model = kitOf(plan.kit).models.get(name)!;
      return { model, copies: finaleCopies(plan.placements.find((p) => p.model === name)!, model) };
    };
    const boat = copiesOf('new_orleans', 'neworleans_riverboat');
    expect(boat.copies).toEqual({ land: boat.model.near, water: boat.model.near });
    const stadium = copiesOf('toronto', 'stadium');
    expect(stadium.copies).toEqual({ land: stadium.model.near, water: stadium.model.far });
    const oak = copiesOf('new_orleans', 'no_oak');
    expect(oak.copies).toEqual({ land: oak.model.far, water: oak.model.far });
  });
});

describe('where the models stand', () => {
  it('each on the water (a station in orbit hangs), turned once along the relief', () => {
    FINALE_HOST_IDS.forEach((_host, i) => {
      const { source, models } = build(i);
      const box = new THREE.Box3().setFromObject(models.root.children.find((o) => (o as THREE.Mesh).isMesh)!);
      if (source.plan.floats) expect(box.min.y).toBeGreaterThan(1);
      else {
        // its foot just under the water; a few models reach up to 2 cm below their own base
        expect(box.min.y).toBeLessThan(-0.025);
        expect(box.min.y).toBeGreaterThan(-0.06);
      }
      for (const m of models.movers) {
        const p = source.plan.placements.find((q) => q.x === m.cx)!;
        const mesh = finaleCopies(p, source.kit.models.get(p.model)!).land;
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
    expect(finaleFootPicks(finaleModelSource(0, 'ultra', kitOf)!).map((p) => p.placement.model)[0]).toBe('cn_tower');
    for (let i = 0; i < 4; i++) {
      const names = finaleFootPicks(finaleModelSource(i, 'medium', kitOf)!).map((p) => p.placement.model);
      expect(new Set(names).size).toBe(2);
    }
    expect(finaleFootPicks(finaleModelSource(4, 'ultra', kitOf)!)).toEqual([]);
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
    // plain comparisons, and one expect at the end: an expect for each of them took seconds
    const wrong: string[] = [];
    let steps = 0;
    boxes.forEach((box, seed) => {
      const [mx, my, mz] = box.middle;
      const [w, h, d] = box.size;
      for (let k = 0; k < driftCount(box, 1, false); k++) {
        let last = { ...fallingPiece(box, seed, k, 0, p) };
        for (let t = 0.05; t <= T.end; t += 0.05) {
          fallingPiece(box, seed, k, t, p);
          steps++;
          const ok =
            p.x >= mx - w / 2 &&
            p.x <= mx + w / 2 + 10.1 &&
            p.y <= my + h / 2 &&
            p.y >= my - h / 2 - fall &&
            Math.abs(p.z - mz) <= d / 2 &&
            p.alpha >= 0 &&
            p.alpha <= 1 &&
            Number.isInteger(p.cell) &&
            p.cell >= 0 &&
            p.cell < 8 &&
            // a piece only ever jumps back to the top while it cannot be seen
            (p.y <= last.y || Math.max(p.alpha, last.alpha) < 0.06) &&
            Math.abs(p.alpha - last.alpha) < 0.07;
          if (!ok) wrong.push(`box ${seed} piece ${k} at ${t.toFixed(2)}: ${JSON.stringify({ last, p })}`);
          last = { ...p };
        }
      }
    });
    expect(steps).toBeGreaterThan(10_000);
    expect(wrong.slice(0, 5)).toEqual([]);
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
      expect(ringInPiece(k, from, p).alpha).toBeCloseTo(0, 9);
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
    expect(nearFade({ ...p, x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 5 }, 5, 5)).toBe(0);
    expect(nearFade({ ...p, x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, 5, 5)).toBe(1);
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
    for (const [t, n] of [[0, 0], [12, 1], [24, 4], [27.5, 2], [29.95, 1]]) {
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

  it('uses the full hull only on medium and ultra, and only if the stage has it in memory', () => {
    expect(shipModelNow()).toBeNull();
    expect(finaleShip('ultra')).toBeNull();
    expect(finaleShip('low', shipModel)).toBeNull();
    for (const tier of ['medium', 'ultra'] as const) expect(finaleShip(tier, shipModel)?.root.children.length).toBe(2);
  });

  it('uses the ready compact hull for a Low bonus flight without waiting for it or loading the full model', () => {
    const stage = shipModel();
    const full = vi.fn(shipModel);
    const light = vi.fn(() => stage);
    expect(finaleShip('low', full, () => null)).toBeNull();
    const flight = finaleShip('low', full, light)!;
    expect(light).toHaveBeenCalledOnce();
    expect(full).not.toHaveBeenCalled();
    const mesh = flight.root.children[0] as THREE.Mesh;
    expect(mesh.geometry).not.toBe(stage.geometry);
    expect(mesh.geometry.index).toBe(stage.geometry.index);
    flight.dispose();
    finaleShip('medium', full, light)!.dispose();
    expect(light).toHaveBeenCalledOnce();
    expect(full).toHaveBeenCalledOnce();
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
