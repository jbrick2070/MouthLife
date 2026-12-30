import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ENDING_CREDIT_TOP, ENDING_FLYOVER_MOLAR, ENDING_TIMES, CAMPAIGN_PIECES, FINALE_HOST_IDS, FINALE_TIMES, PRIZE_MOLAR, finaleMountain, finaleProbe } from '../src/config/cityFinale';
import { cityArtForHost, SKYLINE_HOST_IDS } from '../src/config/citySkylines';
import { EMBLEM_WORLD, STAGE, finaleCamera3D, ledge3D, skylineWorld, stageWorld, wormholeWindow, type Vec3 } from '../src/config/finale3d';
import {
  COIN_BOOST,
  FRAMING,
  FRAMING_EASE,
  HERO_KEYS,
  HERO_OUT,
  HERO_SKY,
  HERO_STILLS,
  HERO_STILL_AT,
  MAX_VFOV,
  PRIZE_LAG,
  SHAPED_BURST_DRAW_IN,
  SHAPED_BURST_LIFE,
  SIGN_BOOST,
  SKY_OPENS,
  SHIP_LEAVES,
  CREDITS_UPRIGHT,
  endingFraming,
  cityAurora,
  cityFraming,
  emblemOutline,
  finaleLens,
  hasAurora,
  heroLooksAt,
  heroShare,
  heroShot,
  heroSky,
  heroSkyAt,
  heroBurstX,
  heroSkyX,
  isShapedBurst,
  ledgeBoost,
  rocketTo,
  shapedBurst,
  signEmblem,
  tallness,
  type FramingAdjust,
} from '../src/config/finaleFraming';
import { stardustTouchRay, type StardustCamera, type StardustPose } from '../src/config/stardustSim';
import { FinaleStage3D } from '../src/engine/render/FinaleStage3D';

const T = FINALE_TIMES;
const CORE = readFileSync('native-apple/Sources/MouthLifeCore/Config/FinaleFraming.swift', 'utf8');
const SCENE = readFileSync('native-apple/MouthLifeApp/Render/CityFinaleScene.swift', 'utf8');
const DRIFT = readFileSync('native-apple/MouthLifeApp/Render/FinaleDrift.swift', 'utf8');

/** The numbers in the one place of a Swift file that `pattern` matches. */
function swift(text: string, pattern: RegExp): number[] {
  const all = [...text.matchAll(new RegExp(pattern.source, 'g'))];
  expect(all, `one match for ${pattern}`).toHaveLength(1);
  return all[0].slice(1).map(Number);
}

const UPRIGHT = 393 / 852;
/** Tall enough for the whole of an upright framing. */
const TALLEST = 0.45;
const PHONE_SIDEWAYS = 852 / 393;
const TABLET_SIDEWAYS = 1366 / 1024;
const SCREENS = [UPRIGHT, PHONE_SIDEWAYS, TABLET_SIDEWAYS];

describe("the endings' framing has the Apple app's numbers", () => {
  it('for each stage of the show', () => {
    for (const name of ['waveUpright', 'heroUpright', 'quietUpright', 'signUpright', 'prizeUpright', 'climbUpright', 'ringUpright', 'ringWide', 'ringSideways', 'prizeWide', 'creditsUpright'] as const) {
      const [zoom, lift] = swift(CORE, new RegExp(`static let ${name} = Adjust\\(zoom: ([-\\d.]+), lift: ([-\\d.]+)\\)`));
      expect(FRAMING[name], name).toEqual({ zoom, lift });
    }
    expect([FRAMING_EASE]).toEqual(swift(CORE, /static let ease = ([\d.]+)/));
    expect(SHIP_LEAVES).toEqual(swift(CORE, /static let shipLeaves = \(from: ([\d.]+), to: ([\d.]+)\)/));
    expect(SKY_OPENS).toEqual(swift(CORE, /static let skyOpens = \(from: ([\d.]+), to: ([\d.]+)\)/));
    const { molarGrow, molarUp, nameUp } = CREDITS_UPRIGHT;
    expect([molarGrow, molarUp, nameUp]).toEqual(swift(CORE, /static let credits = \(molarGrow: ([\d.]+), molarUp: ([\d.]+), nameUp: ([\d.]+)\)/));
    expect([PRIZE_LAG]).toEqual(swift(CORE, /static let prizeLag = ([\d.]+)/));
    // where each screen shape begins, and how early the climb's framing starts
    expect(swift(CORE, /let upright = aspect < ([\d.]+)/)).toEqual([1]);
    expect(swift(CORE, /let wide = aspect > ([\d.]+)/)).toEqual([1.9]);
    expect(cityFraming(17, 1.9, false)).toEqual(FRAMING.none);
    expect(cityFraming(17, 1.91, false)).toEqual(FRAMING.prizeWide);
    const [lead] = swift(CORE, /mix\(a, climb, step\(CityFinale\.molarEnd - \(reducedMotion \? 0 : ([\d.]+)\)\)\)/);
    expect(cityFraming(T.molarEnd - lead - 0.001, TALLEST, false)).toEqual(FRAMING.prizeUpright);
    expect(cityFraming(T.molarEnd - lead + 0.1, TALLEST, false).zoom).toBeGreaterThan(FRAMING.prizeUpright.zoom);
    expect(cityFraming(T.molarEnd - lead + FRAMING_EASE + 0.001, UPRIGHT, false)).toEqual(FRAMING.climbUpright);
  });

  it('for the show on a tall screen', () => {
    const [span] = swift(CORE, /\(1 - aspect\) \/ ([\d.]+)\)/);
    expect(tallness(1 - span / 2)).toBeCloseTo(0.5, 12);
    expect([SIGN_BOOST]).toEqual(swift(CORE, /static let signBoost = ([\d.]+)/));
    expect([COIN_BOOST]).toEqual(swift(CORE, /static let coinBoost = ([\d.]+)/));
    expect([ledgeBoost(0) - 1]).toEqual(swift(SCENE, /let ledgeBoost = Float\(1 \+ ([\d.]+) \* FinaleFraming\.tallness/));
    expect([0, 1, 2, 3, 4].filter(hasAurora)).toEqual(swift(CORE, /index == (\d) \|\| index == (\d)/));
  });

  it("for the city's hero shot and the fireworks in its sky", () => {
    const table = CORE.slice(CORE.indexOf('static let heroKeys'), CORE.indexOf('static let heroOut'));
    const keys = [...table.matchAll(/^\s*\[([-\d., ]+)\],$/gm)].map((m) => m[1].split(',').map(Number));
    expect(keys).toEqual(HERO_KEYS);
    expect(HERO_OUT).toEqual(swift(CORE, /static let heroOut = \(from: ([\d.]+), to: ([\d.]+)\)/));
    const stills = CORE.match(/static let heroStills:.* = \[(.*)\]/)![1];
    expect([...stills.matchAll(/\(([\d.]+), ([\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])])).toEqual(HERO_STILLS);
    expect([HERO_STILL_AT]).toEqual(swift(CORE, /static let heroStillAt = ([\d.]+)/));
    expect([HERO_SKY.back]).toEqual(swift(CORE, /static let back = ([\d.]+)/));
    for (const name of ['rise', 'spread', 'burst', 'shape', 'spark'] as const)
      expect(HERO_SKY[name], name).toEqual(swift(CORE, new RegExp(`static let ${name} = \\(wide: ([\\d.]+), upright: ([\\d.]+)\\)`)));
  });

  it('for the shells that bloom into the emblem', () => {
    const [every, which] = swift(DRIFT, /static func isShaped\(_ index: Int\) -> Bool \{ index % (\d) == (\d) \}/);
    expect([...Array(12).keys()].filter(isShapedBurst)).toEqual([...Array(12).keys()].filter((i) => i % every === which));
    expect([SHAPED_BURST_LIFE]).toEqual(swift(DRIFT, /static let life = ([\d.]+)/));
    expect([SHAPED_BURST_DRAW_IN]).toEqual(swift(CORE, /static let shapedBurstDrawIn = ([\d.]+)/));
  });

  it('for the aurora', () => {
    const [strong, faint] = swift(SCENE, /\(t < CityFinale\.showEnd \? ([\d.]+) : ([\d.]+)\) \+ climbGlow/);
    const [climb] = swift(SCENE, /let climbGlow = ([\d.]+) \*/);
    expect(cityAurora(0, 12, false)).toBeCloseTo(strong, 12);
    expect(cityAurora(4, 17, false)).toBeCloseTo(faint, 12);
    expect(cityAurora(0, 25, false)).toBeCloseTo(faint + climb, 12);
    expect(cityAurora(0, 25, true)).toBeCloseTo((faint + climb) * 0.6, 12);
    for (const city of [1, 2, 3]) expect(cityAurora(city, 12, false)).toBe(0);
  });

  it('for the widest lens', () => {
    expect([MAX_VFOV]).toEqual(swift(SCENE, /maxVFov = ([\d.]+)/));
  });
});

// The cases of native-apple/Tests/MouthLifeCoreTests/FinaleFramingTests.swift.
describe('the framing through the show', () => {
  it('keeps the shared framing before the emblem on a sideways screen', () => {
    for (const aspect of [PHONE_SIDEWAYS, TABLET_SIDEWAYS])
      for (let t = 0; t <= 13.4; t += 0.7)
        for (const rm of [false, true]) expect(cityFraming(t, aspect, rm), `t ${t} aspect ${aspect}`).toEqual(FRAMING.none);
  });

  // Owner 2026-12-29: "it needs to be more full frame", in every city.
  it('fills an upright screen from the first shot of the city to the last', () => {
    expect(cityFraming(3, TALLEST, false)).toEqual(FRAMING.waveUpright);
    expect(cityFraming(7, TALLEST, false)).toEqual(FRAMING.quietUpright);
    expect(cityFraming(3, TALLEST, true)).toEqual(FRAMING.quietUpright);
    expect(cityFraming(11, TALLEST, false)).toEqual(FRAMING.heroUpright);
    expect(cityFraming(15, TALLEST, false)).toEqual(FRAMING.signUpright);
    expect(cityFraming(17, TALLEST, false)).toEqual(FRAMING.signUpright);
    expect(cityFraming(20, TALLEST, false)).toEqual(FRAMING.prizeUpright);
    // less of it on a tablet, which has less height to fill
    expect(cityFraming(11, 3 / 4, false).zoom).toBeGreaterThan(1.2);
    expect(cityFraming(11, 3 / 4, false).zoom).toBeLessThan(cityFraming(11, UPRIGHT, false).zoom);
  });

  it('fills an upright screen over each city of the grand ending, and leaves its tooth and sideways screens alone', () => {
    expect(endingFraming(ENDING_TIMES.creditsStart, TALLEST)).toEqual(FRAMING.creditsUpright);
    expect(endingFraming(ENDING_TIMES.finaleStart - 0.01, TALLEST)).toEqual(FRAMING.creditsUpright);
    for (const t of [0, ENDING_TIMES.creditsStart - 0.01, ENDING_TIMES.finaleStart, 70]) expect(endingFraming(t, TALLEST)).toEqual(FRAMING.none);
    for (const aspect of [PHONE_SIDEWAYS, TABLET_SIDEWAYS]) expect(endingFraming(30, aspect)).toEqual(FRAMING.none);
    // the city's name keeps clear of the larger tooth: its middle, less the crown's lowest edge, in stage units
    const tooth = ENDING_FLYOVER_MOLAR.y + (0.25 * ENDING_FLYOVER_MOLAR.scale) / 0.34 + CREDITS_UPRIGHT.molarUp;
    const foot = tooth - 0.81 * ENDING_FLYOVER_MOLAR.scale * (1 + CREDITS_UPRIGHT.molarGrow);
    expect(ENDING_CREDIT_TOP + CREDITS_UPRIGHT.nameUp).toBeLessThan(foot - 0.05);
  });

  // The bonus cities have no opening flight: there the ship was cut by the top edge once the picture came closer.
  it('keeps the ship in an upright picture while it lights the city', () => {
    for (const [w, h] of [[390, 844], [360, 800], [1024, 1366]] as const) {
      for (let t = 2.2; t <= 4.6; t += 0.1) {
        const p = finaleProbe(t, false);
        const at = skylineWorld(p.x, p.y, 0);
        const { x, y } = shown(t, w, h, [at[0], at[1], at[2] + 3.5]);
        expect(y, `${w} x ${h} at ${t}`).toBeGreaterThan(0.2);
        expect(y, `${w} x ${h} at ${t}`).toBeLessThan(0.6);
        expect(x, `${w} x ${h} at ${t}`).toBeGreaterThan(0.12);
        expect(x, `${w} x ${h} at ${t}`).toBeLessThan(0.92);
      }
    }
  });

  it('fills an upright screen with the climb and the ring', () => {
    expect(cityFraming(24, UPRIGHT, false)).toEqual(FRAMING.climbUpright);
    expect(cityFraming(28, UPRIGHT, false)).toEqual(FRAMING.ringUpright);
  });

  it('on a phone held sideways lifts the prize and tightens the ring only', () => {
    expect(cityFraming(17, PHONE_SIDEWAYS, false)).toEqual(FRAMING.prizeWide);
    expect(cityFraming(24, PHONE_SIDEWAYS, false)).toEqual(FRAMING.none);
    expect(cityFraming(28, PHONE_SIDEWAYS, false)).toEqual(FRAMING.ringWide);
    expect(cityFraming(28, TABLET_SIDEWAYS, false)).toEqual(FRAMING.ringSideways);
    expect(cityFraming(17, TABLET_SIDEWAYS, false)).toEqual(FRAMING.none);
  });

  it('eases with no jump', () => {
    for (const aspect of SCREENS) {
      let last = cityFraming(0, aspect, false);
      expect(cityFraming(0, aspect, false), 'a fresh result each time').not.toBe(last);
      for (let t = 0; t <= 30; t += 1 / 60) {
        const now = cityFraming(t, aspect, false);
        expect(Math.abs(now.zoom - last.zoom), `zoom jumps at ${t}`).toBeLessThan(0.03);
        expect(Math.abs(now.lift - last.lift), `lift jumps at ${t}`).toBeLessThan(0.01);
        last = now;
      }
    }
  });

  it('cuts with the show under Reduce Motion', () => {
    expect(cityFraming(T.molarEnd - 0.01, TALLEST, true)).toEqual(FRAMING.prizeUpright);
    expect(cityFraming(T.molarEnd, UPRIGHT, true)).toEqual(FRAMING.climbUpright);
    expect(cityFraming(T.portalOpen, UPRIGHT, true)).toEqual(FRAMING.ringUpright);
    expect(cityFraming(T.showEnd, PHONE_SIDEWAYS, true)).toEqual(FRAMING.prizeWide);
    for (let t = 0; t <= 30; t += 0.05)
      expect(
        [FRAMING.quietUpright, FRAMING.heroUpright, FRAMING.signUpright, FRAMING.prizeUpright, FRAMING.climbUpright, FRAMING.ringUpright],
        `in-between framing at ${t}`
      ).toContainEqual(cityFraming(t, TALLEST, true));
  });

  it('still climbs a rocket from its start to its burst', () => {
    expect(rocketTo(2, 2, 14, 27)).toBeCloseTo(2, 9);
    expect(rocketTo(8, 2, 14, 27)).toBeCloseTo(14.5, 9);
    expect(rocketTo(14, 2, 14, 27)).toBeCloseTo(27, 9);
  });

  it('shows the sign as one large emblem that folds into the coin', () => {
    expect(signEmblem(T.emblemBurst - 0.01, false, 1.8)).toBeNull();
    const big = signEmblem(T.emblemBurst + 1, false, 1.8)!;
    expect(Math.abs(big.scale - EMBLEM_WORLD.unit * 1.8)).toBeLessThan(0.05);
    expect(big.level).toBe(0);
    const late = signEmblem(T.emblemEnd + 0.55 * (T.gatherEnd - T.emblemEnd), false, 1.8)!;
    expect(late.scale).toBeLessThan(big.scale * 0.3);
    expect(signEmblem(T.gatherEnd, false, 1.8)).toBeNull();
    // under Reduce Motion it does not move or change size: it only fades
    const still = signEmblem(T.emblemEnd + 0.3, true, 1.8)!;
    expect(still.x).toBe(EMBLEM_WORLD.center[0]);
    expect(still.yaw).toBe(0);
    expect(still.alpha).toBeLessThan(1);
    for (let t = T.emblemBurst; t < T.gatherEnd; t += 0.05) {
      const e = signEmblem(t, true, 1.8);
      if (e) expect(e.scale, `size changes at ${t}`).toBeCloseTo(EMBLEM_WORLD.unit * 1.8, 9);
    }
  });
});

describe('the emblem shells', () => {
  it("follow each city's emblem with about 90 points that fit the shell", () => {
    for (const host of FINALE_HOST_IDS) {
      const outline = emblemOutline(cityArtForHost(host)!.emblem);
      expect(Math.abs(outline.length / 2 - 90), host).toBeLessThanOrEqual(1);
      const reach = outline.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(reach, host).toBeCloseTo(1, 6);
    }
    expect(emblemOutline([])).toHaveLength(0);
  });

  it('fly, hold and fade, and under Reduce Motion only fade', () => {
    const s = { fade: 0, fly: 0, lag: 0, droop: 0, core: 0 };
    expect(shapedBurst(-0.01, false, s)).toBe(false);
    expect(shapedBurst(SHAPED_BURST_LIFE, false, s)).toBe(false);
    expect(shapedBurst(1, false, s)).toBe(true);
    expect(s).toMatchObject({ fade: 1, fly: 1, lag: 1 });
    for (let age = 0; age < SHAPED_BURST_LIFE; age += 0.1) {
      expect(shapedBurst(age, true, s)).toBe(true);
      expect(s).toMatchObject({ fly: 1, lag: 1, droop: 0, core: 0 });
      expect(s.fade).toBeGreaterThanOrEqual(0);
    }
  });
});

/** A stage with a real camera and no WebGL: what it projects is what the show draws. */
function stageAt(t: number, w: number, h: number, framing: FramingAdjust): FinaleStage3D {
  const stage = Object.assign(Object.create(FinaleStage3D.prototype), {
    camera: new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 900),
    lensNow: { pos: [0, 0, 0], target: [0, 0, 0], fov: 46 },
    molar: new THREE.Group(),
    stardustCam: { pos: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1], tanHalf: 0.4, width: 1, height: 1 },
    reducedMotion: false,
  });
  stage.setCamera(finaleCamera3D(t, false), w, h, framing);
  return stage;
}

/** Where a world point lands on a screen through the lens alone, worked out without three.js (CSS pixels). */
function through(t: number, w: number, h: number, framing: FramingAdjust, p: Readonly<Vec3>, shot = finaleCamera3D(t, false)): { x: number; y: number } {
  const lens = finaleLens(shot, w, h, framing);
  const sub = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: Vec3): Vec3 => {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const f = unit(sub(lens.target, lens.pos));
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const d = sub(p, lens.pos);
  const k = h / 2 / Math.tan((lens.fov * Math.PI) / 360) / dot(d, f);
  return { x: w / 2 + dot(d, r) * k, y: h / 2 - dot(d, u) * k };
}

/** Where a world point lands (shares of the screen) as the city's ending is really shot at show time `t`. */
function shown(t: number, w: number, h: number, p: Readonly<Vec3>, reducedMotion = false, hero = true): { x: number; y: number } {
  const path = finaleCamera3D(t, reducedMotion);
  const at = through(t, w, h, cityFraming(t, w / h, reducedMotion), p, hero ? heroShot(path, t, w / h, reducedMotion) : path);
  return { x: at.x / w, y: at.y / h };
}

const PHONE: [number, number] = [390, 844];
const PHONE_WIDE: [number, number] = [844, 390];
const TABLET: [number, number] = [1024, 1366];

// The cases of FinaleFramingTests.swift, "the city's hero moment".
describe("the city's hero moment", () => {
  const SIZES: [string, [number, number]][] = [['a phone upright', PHONE], ['a phone sideways', PHONE_WIDE], ['a tablet', TABLET], ['a computer', [1920, 1080]]];
  /** The tallest landmark of every city stands about this high (drawing units). */
  const TOP = 7.6;

  for (const [name, [w, h]] of SIZES) {
    it(`${name}: the lit buildings stand large and whole in the picture, and every one of them passes`, () => {
      let from = 64;
      let to = 0;
      for (let t = 7.2; t <= 12.1; t += 0.1) {
        const x = heroLooksAt(t, false);
        const foot = shown(t, w, h, skylineWorld(x, 0, 0));
        const top = shown(t, w, h, skylineWorld(x, TOP, 0));
        expect(foot.x).toBeCloseTo(0.5, 6);
        // clear of the host's bubble at the bottom (it comes with the fireworks), with the sky over the roofs for those
        expect(foot.y, `foot at ${t}`).toBeLessThan(t < SKY_OPENS[1] ? 0.88 : 0.84);
        expect(top.y, `top at ${t}`).toBeGreaterThan(t < SKY_OPENS[1] ? 0.12 : 0.2);
        const size = foot.y - top.y;
        // the close-up is the opening flight's (finaleTour.ts); this is the full view of the whole city
        expect(size, `size at ${t}`).toBeGreaterThan(0.26);
        const shared = shown(t, w, h, skylineWorld(32, 0, 0), false, false).y - shown(t, w, h, skylineWorld(32, TOP, 0), false, false).y;
        if (t > 7.9) expect(size / shared, `against the shared shot at ${t}`).toBeGreaterThan(1.7);
      }
      // from the end of the opening flight; the camera turns back a little after 12 s
      for (let t = 7; t <= 12.6; t += 0.1) {
        for (let k = 0; k <= 64; k++) {
          const at = shown(t, w, h, skylineWorld(k, 0, 0)).x;
          if (at > 0.02 && at < 0.98) {
            from = Math.min(from, k);
            to = Math.max(to, k);
          }
        }
      }
      expect(from).toBeLessThanOrEqual(10);
      expect(to).toBeGreaterThanOrEqual(56);
    });

    it(`${name}: every shell bursts in the picture, large`, () => {
      const tall = tallness(w / h);
      SKYLINE_HOST_IDS.forEach((host) => {
        const plan = cityArtForHost(host)!.finale!;
        plan.bursts.forEach((burst, b) => {
          const at = T.blazeEnd + burst.t + (plan.show === 'meteors' ? 0 : 0.9);
          if (at > 12.5) return;
          for (const rm of [false, true]) {
            const x = heroBurstX(burst.x, isShapedBurst(b));
            for (const later of rm ? [0] : [0, 0.5]) {
              const p = shown(at + later, w, h, heroSkyAt(x, burst.y, at, tall, rm), rm);
              expect(p.x, `${host} shell ${b}`).toBeGreaterThan(0.05);
              expect(p.x, `${host} shell ${b}`).toBeLessThan(0.95);
              expect(p.y, `${host} shell ${b}`).toBeGreaterThan(0.04);
              expect(p.y, `${host} shell ${b}`).toBeLessThan(0.5);
            }
          }
        });
      });
      expect(heroSky('burst', tall) * cityFraming(11, w / h, false).zoom).toBeGreaterThanOrEqual(2);
    });

    it(`${name}: the camera flies with no jump, and hands over to the shared path for the sign`, () => {
      const lens = (t: number, hero = true): number[] => {
        const path = finaleCamera3D(t, false);
        const l = finaleLens(hero ? heroShot(path, t, w / h, false) : path, w, h);
        return [...l.pos, ...l.target, l.fov];
      };
      let last = lens(0);
      for (let t = 0; t <= 16; t += 1 / 60) {
        const now = lens(t);
        now.forEach((v, i) => expect(Math.abs(v - last[i]), `jump at ${t}`).toBeLessThan(0.75));
        last = now;
      }
      expect(lens(HERO_OUT[1])).toEqual(lens(HERO_OUT[1], false));
      expect(lens(20)).toEqual(lens(20, false));
    });
  }

  it('under Reduce Motion it stands still and cuts along the city', () => {
    const at = (t: number): string => JSON.stringify(heroShot(finaleCamera3D(t, true), t, UPRIGHT, true));
    const shots = new Set<string>();
    for (let t = 0; t < T.showEnd; t += 0.05) shots.add(at(t));
    expect(shots.size).toBe(3);
    expect(at(T.blazeEnd + 0.1)).toBe(at(T.blazeEnd + 1.8));
    expect(heroShare(T.showEnd, true)).toBe(0);
  });

  it("throws the fireworks' light on the buildings in the picture", () => {
    for (const at of [8.5, 10, 12]) expect(Math.abs(heroSkyX(60, at, 1, false) - heroLooksAt(at, false))).toBeLessThan(HERO_SKY.spread[1]);
  });
});

describe('the lens', () => {
  it('is the shared one wherever there is no framing', () => {
    // the sums FinaleStage3D did before the framing came
    for (const [w, h] of [PHONE, PHONE_WIDE, TABLET, [1366, 1024], [1920, 1080]])
      for (const t of [0, 8, 17, 24, 28]) {
        const shot = finaleCamera3D(t, false);
        const aspect = w / h;
        const coverage = aspect >= 1 ? 1 : Math.min(1, Math.max(0.42, 0.42 + (0.58 * (aspect - 0.45)) / 0.55));
        const hTan = Math.tan(((shot.fov * Math.PI) / 180) / 2) * (16 / 9) * coverage;
        const wanted = aspect < 16 / 9 ? Math.max(shot.fov, (2 * Math.atan(Math.min(2.4, hTan / aspect)) * 180) / Math.PI) : shot.fov;
        const fov = Math.min(76, wanted);
        const back = Math.tan((wanted * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360);
        const lens = finaleLens(shot, w, h);
        expect(lens.fov).toBeCloseTo(fov, 9);
        const dist = back * Math.hypot(...([0, 1, 2] as const).map((i) => shot.target[i] - shot.pos[i]));
        for (const i of [0, 1, 2]) expect(lens.pos[i]).toBeCloseTo(shot.target[i] + (shot.pos[i] - shot.target[i]) * back, 9);
        const raise = aspect < 1 ? dist * Math.tan(((fov - shot.fov) * 0.2 * Math.PI) / 180) : 0;
        expect(lens.target[1]).toBeCloseTo(shot.target[1] + raise, 9);
        expect([lens.target[0], lens.target[2]]).toEqual([shot.target[0], shot.target[2]]);
      }
  });

  it('moves the picture up by the lift and widens it by the zoom', () => {
    const [w, h] = PHONE;
    const shot = finaleCamera3D(24, false);
    const shared = finaleLens(shot, w, h);
    const aim = shared.target;
    expect(through(24, w, h, FRAMING.none, aim).y).toBeCloseTo(h / 2, 6);
    expect(through(24, w, h, { zoom: 1, lift: 0.2 }, aim).y).toBeCloseTo(h / 2 - 0.2 * h, 6);
    expect(through(24, w, h, { zoom: 1.25, lift: 0.2 }, aim).y).toBeCloseTo(h / 2 - 0.2 * h, 6);
    const off: Vec3 = [aim[0] + 1, aim[1], aim[2]];
    const before = through(24, w, h, FRAMING.none, off).x - through(24, w, h, FRAMING.none, aim).x;
    const after = through(24, w, h, { zoom: 1.25, lift: 0 }, off).x - through(24, w, h, { zoom: 1.25, lift: 0 }, aim).x;
    expect(after / before).toBeCloseTo(1.25, 6);
  });

  it('puts the summit near a fifth of the way down an upright phone, and the ring across most of its width', () => {
    const [w, h] = PHONE;
    // the peak, where placeMountain puts it: the molar stands on it
    const l = ledge3D(CAMPAIGN_PIECES);
    const summit = stageWorld(l[0], l[1] + finaleMountain(24, false).dy, l[2] * STAGE.unit);
    expect(through(24, w, h, FRAMING.none, summit).y / h).toBeGreaterThan(0.38);
    const framed = through(24, w, h, FRAMING.climbUpright, summit).y / h;
    expect(framed).toBeGreaterThan(0.15);
    expect(framed).toBeLessThan(0.32);
    const stage = stageAt(T.dive, w, h, FRAMING.ringUpright);
    const win = stage.wormholeWindowOnScreen(T.dive, w, h)!;
    expect(win.x).toBeGreaterThan(w * 0.4);
    expect(win.x).toBeLessThan(w * 0.6);
  });
});

describe('what is drawn or touched over the 3D show takes the same framing', () => {
  for (const [name, [w, h]] of Object.entries({ 'a phone upright': PHONE, 'a phone sideways': PHONE_WIDE, 'a tablet': TABLET })) {
    it(`${name}: the window onto the next city is where the 3D ring is`, () => {
      for (const t of [T.portalOpen + 1, T.dive]) {
        const framing = cityFraming(t, w / h, false);
        const win = stageAt(t, w, h, framing).wormholeWindowOnScreen(t, w, h)!;
        const centre = wormholeWindow(t, false)!.center;
        const at = through(t, w, h, framing, centre);
        expect(win.x).toBeCloseTo(at.x, 4);
        expect(win.y).toBeCloseTo(at.y, 4);
        // and it is not where the shared framing had it: it grew with the ring
        const shared = stageAt(t, w, h, FRAMING.none).wormholeWindowOnScreen(t, w, h)!;
        expect(win.r / shared.r).toBeCloseTo(framing.zoom, 1);
      }
    });

    it(`${name}: the molar's pieces and face, and a finger on them, meet where they are drawn`, () => {
      for (const framing of [FRAMING.none, FRAMING.climbUpright, FRAMING.prizeWide]) {
        const stage = stageAt(24, w, h, framing);
        const molar = (stage as unknown as { molar: THREE.Group }).molar;
        molar.position.set(...stageWorld(0, 0.7, 0.3));
        molar.scale.setScalar(2);
        molar.rotation.set(-1.08, 0.1, 0);
        molar.updateMatrixWorld(true);
        const face = stage.molarFaceOnScreen(w, h)!;
        const bubbles = stage.cuspBubblesOnScreen(w, h);
        expect(bubbles).toHaveLength(5);
        const camera = (stage as unknown as { fillStardustCamera(w: number, h: number): StardustCamera }).fillStardustCamera(w, h);
        const pose: StardustPose = { position: molar.position.toArray() as [number, number, number], scale: 2, pitch: -1.08, yaw: 0.1 };
        const ray = new Float64Array(10);
        // a finger at the middle of the tooth: its ray passes through the same point of the tooth
        const middle = new THREE.Vector3(PRIZE_MOLAR.bodyCenter.x, PRIZE_MOLAR.bodyCenter.y, 0);
        const world = molar.localToWorld(middle.clone());
        const spot = through(24, w, h, framing, [world.x, world.y, world.z]);
        stardustTouchRay(spot.x, spot.y, camera, pose, ray);
        const from = new THREE.Vector3(ray[0], ray[1], ray[2]);
        const along = new THREE.Vector3(ray[3], ray[4], ray[5]).normalize();
        expect(new THREE.Ray(from, along).distanceToPoint(middle)).toBeLessThan(1e-4);
        expect(ray[9], 'the finger lands on the stardust').toBeGreaterThan(0.5);
        // the face and the bubbles sit round that same spot, as large as the tooth is drawn there
        const size = face.u * 2.5;
        expect(Math.hypot(face.x - spot.x, face.y - spot.y)).toBeLessThan(size);
        for (const b of bubbles) expect(Math.hypot(b.x - spot.x, b.y - spot.y)).toBeLessThan(size);
      }
    });
  }

  it('keeps the whole HYDRA-II firework in portrait as the skyline pans or cuts beneath it', () => {
    for (const [w, h] of [PHONE, [320, 568], [360, 800], [320, 740], [412, 700], TABLET]) {
      const tall = tallness(w / h);
      for (const host of SKYLINE_HOST_IDS.slice(FINALE_HOST_IDS.length)) {
        const plan = cityArtForHost(host)!.finale!;
        plan.bursts.forEach((burst, b) => {
          if (!isShapedBurst(b)) return;
          const at = T.blazeEnd + burst.t + (plan.show === 'meteors' ? 0 : 0.9);
          const shape = { fly: 0, lag: 0, core: 0, fade: 0, droop: 0 };
          for (const still of [false, true]) {
            for (let age = 0; age < SHAPED_BURST_LIFE; age += 0.05) {
              if (!shapedBurst(age, still, shape) || !shape.fade) continue;
              const t = at + age;
              const [x, y, z] = heroSkyAt(heroBurstX(burst.x, true), burst.y, at, tall, still, t);
              const extent = 2.1 * heroSky('burst', tall) * heroSky('shape', tall) * shape.fly;
              const left = shown(t, w, h, [x - extent, y - shape.droop, z], still);
              const right = shown(t, w, h, [x + extent, y - shape.droop, z], still);
              const label = [host, b, w, h, still, t].join(' ');
              expect(left.x * w, label).toBeGreaterThan(4);
              expect(right.x * w, label).toBeLessThan(w - 4);
            }
          }
        });
      }
    }
  });

  it('keeps the bursts and the sign on an upright screen', () => {
    const [w, h] = PHONE;
    const tall = tallness(w / h);
    for (const host of FINALE_HOST_IDS) {
      cityArtForHost(host)!.finale!.bursts.forEach((burst, b) => {
        if (!isShapedBurst(b)) return;
        const at = T.blazeEnd + burst.t + (cityArtForHost(host)!.finale!.show === 'meteors' ? 0 : 0.9);
        const c = heroSkyAt(heroBurstX(burst.x, true), burst.y, at, tall, false);
        const t = Math.min(T.emblemBurst, at + 0.4);
        const reach = 2.1 * heroSky('burst', tall) * heroSky('shape', tall);
        const shot = (): ReturnType<typeof finaleCamera3D> => heroShot(finaleCamera3D(t, false), t, w / h, false);
        const left = through(t, w, h, FRAMING.none, [c[0] - reach, c[1], c[2]], shot());
        const right = through(t, w, h, FRAMING.none, [c[0] + reach, c[1] + reach, c[2]], shot());
        expect(left.x, `${host} shell ${b}`).toBeGreaterThan(0);
        expect(right.x, `${host} shell ${b}`).toBeLessThan(w);
        expect(right.y, `${host} shell ${b}`).toBeGreaterThan(0);
      });
    }
    const sign = signEmblem(15, false, SIGN_BOOST)!;
    const span = through(15, w, h, FRAMING.none, [sign.scale, sign.y, sign.z]).x - through(15, w, h, FRAMING.none, [-sign.scale, sign.y, sign.z]).x;
    expect(span / w).toBeGreaterThan(0.5);
    expect(span / w).toBeLessThan(0.75);
  });
});
