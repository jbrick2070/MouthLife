import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY_SKYLINE_TEXT, cityArtForHost } from '../src/config/citySkylines';
import { FINALE_TIMES } from '../src/config/cityFinale';
import { decodeKit } from '../src/engine/render/models/modelFile';
import {
  CITY_SKYLINE_MODELS,
  FINALE_KEEPS_FULL_COPY,
  FINALE_LIGHT_FROM_START,
  FINALE_MODEL_SCALE,
  FINALE_STAND,
  finaleFrontLimit,
  finaleGoneTime,
  finaleHandoverTime,
  finaleReflectionGoneTime,
  finaleStand,
  isPieceReplaced,
} from '../src/engine/render/models/citySkylineModels';

const SWIFT = 'native-apple/Sources/MouthLifeCore/Config/';
const main = readFileSync(`${SWIFT}CitySkylineModels.swift`, 'utf8');
const FILES: Record<string, string> = {
  toronto: main,
  new_orleans: readFileSync(`${SWIFT}CitySkylineModels+NewOrleans.swift`, 'utf8'),
  tokyo: readFileSync(`${SWIFT}CitySkylineModels+Tokyo.swift`, 'utf8'),
  accra: readFileSync(`${SWIFT}CitySkylineModels+Accra.swift`, 'utf8'),
  orbit_aurora: readFileSync(`${SWIFT}CitySkylineModels+OrbitAurora.swift`, 'utf8'),
};
const nums = (s: string): number[] => s.split(',').map((v) => Number(v.trim()));
const kitOf = (host: string) => {
  const b = readFileSync(`src/quest/assets/ride/${host}.mlk`);
  return decodeKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, host);
};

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
    boxes: [...text.matchAll(/SkylineDrawingBox\(([^)]*)\)/g)].map((m) => nums(m[1])),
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
      expect([...plan.backdropShift]).toEqual(swift.shift);
      expect(plan.leanDeg).toBe(swift.lean);
      expect(plan.floats ?? false).toBe(swift.floats);
      expect(plan.finaleReflectionEndsAtBurst ?? false).toBe(swift.atBurst);
    });

    it(`${host}: every model is in the kit, with a picture's UVs and both copies`, () => {
      const kit = kitOf(host);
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
      const kit = kitOf(host);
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

  it("the ending's rules are the Apple app's", () => {
    const scale = main.slice(main.indexOf('finaleModelScale'), main.indexOf('finaleKeepsFullCopy'));
    const swiftScale = Object.fromEntries([...scale.matchAll(/"(\w+)": ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
    expect(FINALE_MODEL_SCALE).toEqual(swiftScale);
    const set = (name: string): string[] =>
      [...main.match(new RegExp(`static let ${name}: Set<String> = \\[([^\\]]*)\\]`))![1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect([...FINALE_KEEPS_FULL_COPY]).toEqual(set('finaleKeepsFullCopy'));
    expect([...FINALE_LIGHT_FROM_START]).toEqual(set('finaleLightFromStart'));
    expect(set('finaleFullCopyOnly')).toEqual([]);
    const value = (name: string): number => Number(main.match(new RegExp(`static let ${name}: Double = ([\\d.]+)`))![1]);
    expect(FINALE_STAND).toEqual({
      rearGap: value('finaleRearGap'), footSink: value('finaleFootSink'), depthSpread: value('finaleDepthSpread'),
      propFreeHalfWidth: value('finalePropFreeHalfWidth'), frontLimitByProps: value('finaleFrontLimitByProps'),
      frontLimitInMiddle: value('finaleFrontLimitInMiddle'), maxBackSink: value('finaleMaxBackSink'),
    });
    expect(value('finaleSizeScale')).toBe(1);
  });

  it('under Reduce Motion the models change only with a cut of the camera', () => {
    expect(finaleHandoverTime(true)).toBe(FINALE_TIMES.showEnd);
    expect(finaleReflectionGoneTime(true, true)).toBe(FINALE_TIMES.showEnd);
    expect(finaleReflectionGoneTime(true, false)).toBe(FINALE_TIMES.portalOpen);
    expect(finaleGoneTime(true)).toBe(FINALE_TIMES.portalOpen);
    expect(finaleHandoverTime(false)).toBe(FINALE_TIMES.emblemBurst + 0.5);
    expect(finaleGoneTime(false)).toBe(FINALE_TIMES.portalOpen + 1);
  });
});
