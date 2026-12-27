import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SKYLINE_PLACE, type SkylinePiece } from '../src/config/citySkylineGeometry';
import { CITY_SKYLINE_TEXT, cityArtForHost } from '../src/config/citySkylines';
import { FINALE_TIMES } from '../src/config/cityFinale';
import { decodeKit } from '../src/engine/render/models/modelFile';
import {
  CITY_SKYLINE_MODELS,
  FINALE_MODEL_SCALE,
  FINALE_ROADSIDE_SCALE,
  FINALE_STAND,
  FINALE_SUN_RINGS,
  FINALE_SUN_STEPS,
  finaleFrontLimit,
  finaleGoneTime,
  finaleReflectionGoneTime,
  finaleRoadsideSpots,
  finaleStand,
  isPieceInside,
  isPieceReplaced,
  isPieceReplacedInFinale,
} from '../src/engine/render/models/citySkylineModels';

const SWIFT = 'native-apple/Sources/MouthLifeCore/Config/';
const main = readFileSync(`${SWIFT}CitySkylineModels.swift`, 'utf8');
const FILES: Record<string, string> = {
  toronto: main,
  geyser_reef: readFileSync(`${SWIFT}CitySkylineModels+GeyserReef.swift`, 'utf8'),
  lantern_canals: readFileSync(`${SWIFT}CitySkylineModels+LanternCanals.swift`, 'utf8'),
  prism_vault: readFileSync(`${SWIFT}CitySkylineModels+PrismVault.swift`, 'utf8'),
  new_orleans: readFileSync(`${SWIFT}CitySkylineModels+NewOrleans.swift`, 'utf8'),
  tokyo: readFileSync(`${SWIFT}CitySkylineModels+Tokyo.swift`, 'utf8'),
  accra: readFileSync(`${SWIFT}CitySkylineModels+Accra.swift`, 'utf8'),
  orbit_aurora: readFileSync(`${SWIFT}CitySkylineModels+OrbitAurora.swift`, 'utf8'),
};
const nums = (s: string): number[] => s.trim() ? s.split(',').map((v) => Number(v.trim())) : [];
const kitOf = (host: string) => {
  const b = readFileSync(`src/assets/models/cities/${host}.mlk`);
  return decodeKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, host);
};

const boxesIn = (s: string): number[][] => [...s.matchAll(/SkylineDrawingBox\(([^)]*)\)/g)].map((m) => nums(m[1]));
const numberIn = (s: string, name: string): number => Number(s.match(new RegExp(`\\b${name}: ([-\\d.]+)`))![1]);
const roadsideIn = (s?: string) =>
  s ? { box: boxesIn(s)[0], ...(s.includes('model:') ? { model: s.match(/model: "(\w+)"/)![1], size: numberIn(s, 'size'), x: numberIn(s, 'x') } : {}) } : null;
const sunIn = (s?: string) => (s ? { box: boxesIn(s)[0], x: numberIn(s, 'x'), y: numberIn(s, 'y'), radius: numberIn(s, 'radius') } : null);

/** Reads one city's plan out of the Swift file. */
function swiftPlan(host: string) {
  const all = FILES[host];
  const text = all.slice(all.search(/static let \w+ = SkylineModelPlan\(/));
  const field = (line: string, name: string): string | undefined => line.match(new RegExp(`\\b${name}: ([^,)]+)`))?.[1];
  const placements = [...text.matchAll(/SkylineModelPlacement\("(\w+)", (.*)\)/g)].map((m) => ({
    model: m[1],
    x: Number(field(m[2], 'x')),
    y: Number(field(m[2], 'y')),
    z: Number(field(m[2], 'z')),
    size: Number(field(m[2], 'size')),
    turnDeg: Number(field(m[2], 'turnDeg') ?? 0),
    group: Number(field(m[2], 'group') ?? 0),
    hasWindows: field(m[2], 'hasWindows') !== 'false',
    finaleY: field(m[2], 'finaleY') === undefined ? null : Number(field(m[2], 'finaleY')),
    finaleStandsUp: field(m[2], 'finaleStandsUp') === 'true',
    fullCopyOnly: m[1] === 'neworleans_riverboat',
  }));
  return {
    kit: text.match(/kit: "(\w+)"/)![1],
    placements,
    boxes: boxesIn(text.slice(text.indexOf('replacedBoxes:'), text.indexOf('replacedGroups:'))),
    leftOutBoxes: boxesIn(text.match(/finaleLeftOutBoxes: \[([\s\S]*?)\n        \]/)?.[1] ?? ''),
    leftOutGroups: nums(text.match(/finaleLeftOutGroups: \[([^\]]*)\]/)?.[1] ?? '').filter(Boolean),
    earthBox: boxesIn(text.match(/finaleEarthBox: (.*)/)?.[1] ?? '')[0] ?? null,
    roadside: roadsideIn(text.match(/finaleRoadside: FinaleRoadside\((.*)\)/)?.[1]),
    range: /finaleRange: true/.test(text),
    sun: sunIn(text.match(/finaleSun: FinaleSun\((.*)\)/)?.[1]),
    groups: nums(text.match(/replacedGroups: \[([^\]]*)\]/)![1]),
    shift: nums(text.match(/backdropShift: SIMD3<Double>\(([^)]*)\)/)![1]),
    lean: Number(text.match(/leanDeg: ([-\d.]+)/)![1]),
    floats: /floats: true/.test(text),
    atBurst: /finaleReflectionEndsAtBurst: true/.test(text),
  };
}

describe('the 3D skylines', () => {
  it('cover every city with a drawing', () => {
    expect(Object.keys(CITY_SKYLINE_MODELS).sort()).toEqual(Object.keys(CITY_SKYLINE_TEXT).sort());
  });

  for (const [host, plan] of Object.entries(CITY_SKYLINE_MODELS)) {
    it(`${host}: every number is the Apple app's`, () => {
      const swift = swiftPlan(host);
      expect(plan.kit).toBe(swift.kit);
      expect(
        plan.placements.map((p) => ({
          model: p.model, x: p.x, y: p.y, z: p.z, size: p.size, turnDeg: p.turnDeg ?? 0, group: p.group ?? 0,
          hasWindows: p.hasWindows ?? true, finaleY: p.finaleY ?? null, finaleStandsUp: p.finaleStandsUp ?? false,
          fullCopyOnly: p.fullCopyOnly ?? false,
        }))
      ).toEqual(swift.placements);
      expect(plan.replacedBoxes.map((b) => [...b])).toEqual(swift.boxes);
      expect([...plan.replacedGroups]).toEqual(swift.groups);
      expect((plan.finaleLeftOutBoxes ?? []).map((b) => [...b])).toEqual(swift.leftOutBoxes);
      expect(plan.finaleLeftOutGroups ?? []).toEqual(swift.leftOutGroups);
      expect(plan.finaleEarthBox ?? null).toEqual(swift.earthBox);
      expect(plan.finaleRoadside ?? null).toEqual(swift.roadside);
      expect(plan.finaleSun ?? null).toEqual(swift.sun);
      expect(plan.finaleRange ?? false).toBe(swift.range);
      expect([...plan.backdropShift]).toEqual(swift.shift);
      expect(plan.leanDeg).toBe(swift.lean);
      expect(plan.floats ?? false).toBe(swift.floats);
      expect(plan.finaleReflectionEndsAtBurst ?? false).toBe(swift.atBurst);
    });

    it(`${host}: every model is in the kit, with a picture's UVs and both copies`, () => {
      const kit = kitOf(plan.kit);
      for (const p of plan.placements) {
        const model = kit.get(p.model);
        expect(model, p.model).toBeDefined();
        expect(model!.near.uvs, p.model).not.toBeNull();
        expect(model!.far.uvs, p.model).not.toBeNull();
      }
    });

    it(`${host}: every box and group takes something out of the drawing, and the sky stays`, () => {
      const art = cityArtForHost(host)!;
      const out = art.skyline.filter((p) => isPieceReplaced(p, plan));
      expect(out.length).toBeGreaterThan(0);
      expect(out.some((p) => p.topColor !== null)).toBe(false);
      for (const box of plan.replacedBoxes) {
        expect(art.skyline.some((p) => isPieceReplaced(p, { ...plan, replacedBoxes: [box], replacedGroups: [] })), String(box)).toBe(true);
      }
      for (const g of plan.replacedGroups) expect(art.skyline.some((p) => p.group === g), `group ${g}`).toBe(true);
    });

    it(`${host}: in the ending every model's front stays inside its limit`, () => {
      const kit = kitOf(plan.kit);
      for (const p of plan.placements) {
        const m = kit.get(p.model)!.near;
        const stand = finaleStand(p, { width: m.max[0] - m.min[0], depth: m.max[2] - m.min[2], height: m.max[1] - m.min[1] }, plan);
        const half = stand.frontOffset - stand.centreOffset;
        // as on Apple, a footprint broader than the limit keeps its middle near the relief line instead
        if (half * (1 - FINALE_STAND.maxBackSink) <= finaleFrontLimit(p.x)) {
          expect(stand.frontOffset, p.model).toBeLessThanOrEqual(finaleFrontLimit(p.x) + 1e-6);
        }
      }
    });
  }

  it('keeps new buildings grounded and behind the play field on both model tiers', () => {
    for (const host of ['geyser_reef', 'prism_vault', 'lantern_canals']) {
      const plan = CITY_SKYLINE_MODELS[host];
      const kit = kitOf(plan.kit);
      for (const p of plan.placements) {
        const model = kit.get(p.model)!;
        const angle = (p.turnDeg ?? 0) * Math.PI / 180;
        for (const mesh of [model.near, model.far]) {
          const width = mesh.max[0] - mesh.min[0];
          const depth = mesh.max[2] - mesh.min[2];
          const half = (Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * depth) * p.size / 2;
          expect.soft(p.z + half, p.model + ' @ ' + p.x).toBeLessThanOrEqual(SKYLINE_PLACE.baseZ);
        }
        expect(p.y, p.model).toBeLessThanOrEqual(SKYLINE_PLACE.baseY);
      }
    }
  });

  it("the ending's rules are the Apple app's", () => {
    const scale = main.slice(main.indexOf('finaleModelScale'), main.indexOf('finaleKeepsFullCopy'));
    const swiftScale = Object.fromEntries([...scale.matchAll(/"(\w+)": ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
    expect(FINALE_MODEL_SCALE).toEqual(swiftScale);
    const set = (name: string): string[] =>
      [...main.match(new RegExp(`static let ${name}: Set<String> = \\[([^\\]]*)\\]`))![1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect(set('finaleFullCopyOnly')).toEqual([]);
    const value = (name: string): number => Number(main.match(new RegExp(`static let ${name}: Double = ([\\d.]+)`))![1]);
    expect(FINALE_STAND).toEqual({
      rearGap: value('finaleRearGap'), footSink: value('finaleFootSink'), depthSpread: value('finaleDepthSpread'),
      propFreeHalfWidth: value('finalePropFreeHalfWidth'), frontLimitByProps: value('finaleFrontLimitByProps'),
      frontLimitInMiddle: value('finaleFrontLimitInMiddle'), maxBackSink: value('finaleMaxBackSink'),
    });
    expect(value('finaleSizeScale')).toBe(1);
  });

  it('the ending leaves out the bare shapes, and each rule takes something out', () => {
    for (const [host, plan] of Object.entries(CITY_SKYLINE_MODELS)) {
      const art = cityArtForHost(host)!;
      const gone = (p: SkylinePiece, earth = false): boolean => isPieceReplacedInFinale(p, plan, earth);
      for (const box of plan.finaleLeftOutBoxes ?? []) expect(art.skyline.some((p) => isPieceInside(p, box) && gone(p)), `${host} ${box}`).toBe(true);
      for (const g of plan.finaleLeftOutGroups ?? []) expect(art.skyline.some((p) => p.group === g && gone(p)), `${host} group ${g}`).toBe(true);
      if (plan.finaleSun) {
        const { box } = plan.finaleSun;
        expect(art.skyline.filter((p) => p.light && p.group === 0 && isPieceInside(p, box)).length, host).toBeGreaterThanOrEqual(2);
      }
      if (plan.finaleRoadside) {
        expect(art.prop.some((p) => isPieceInside(p, plan.finaleRoadside!.box)), host).toBe(true);
        if (plan.finaleRoadside.model) expect(kitOf(plan.kit).has(plan.finaleRoadside.model), host).toBe(true);
      }
      // the drawn Earth goes only when the real one is there
      const earth = art.skyline.filter((p) => gone(p, true) && !gone(p));
      expect(earth.length > 0, host).toBe(!!plan.finaleEarthBox);
      expect(art.skyline.some((p) => p.topColor !== null && gone(p, true)), host).toBe(false);
    }
    const swiftRings = [...main.match(/finaleSunRings:.* = \[(.*)\]/)![1].matchAll(/\(([\d.]+), 0x(\w+)\)/g)].map((m) => [Number(m[1]), parseInt(m[2], 16)]);
    expect(FINALE_SUN_RINGS.map((r) => [...r])).toEqual(swiftRings);
    expect(FINALE_SUN_STEPS).toBe(Number(main.match(/finaleSunSteps = (\d+)/)![1]));
    expect(FINALE_ROADSIDE_SCALE).toBe(Number(main.match(/finaleRoadsideScale: Double = ([\d.]+)/)![1]));
    expect(finaleRoadsideSpots()).toHaveLength(15);
  });

  it('under Reduce Motion the models change only with a cut of the camera', () => {
    expect(finaleReflectionGoneTime(true, true)).toBe(FINALE_TIMES.showEnd);
    expect(finaleReflectionGoneTime(true, false)).toBe(FINALE_TIMES.portalOpen);
    expect(finaleGoneTime(true)).toBe(FINALE_TIMES.portalOpen);
    expect(finaleGoneTime(false)).toBe(FINALE_TIMES.portalOpen + 1);
  });
});
