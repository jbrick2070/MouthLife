import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { crescentSulcusCartridge } from '../src/worlds/crescentSulcusCartridge';
import { fluorapatiteCoastCartridge } from '../src/worlds/fluorapatiteCoastCartridge';
import { neonAcidClockCartridge } from '../src/worlds/neonAcidClockCartridge';
import { orbitalBiofilmDomeCartridge } from '../src/worlds/orbitalBiofilmDomeCartridge';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { pulpRescueCartridge } from '../src/worlds/pulpRescueCartridge';
import { FUTURE_CITY } from '../src/quest/testCity';
import { paintedSkyUrls } from '../src/quest/stage/paintedSky';
import { buildCabSky, CAB_SKY_RADIUS, CAB_STAR_COUNT, SKY_ATLAS, skyArtItems } from '../src/quest/stage/cabSky';
import {
  bearingDirection,
  CITY_SKY_LIGHT,
  CITY_SKY_TIME,
  FEATURE_STARS,
  horizonGlow,
  hsl,
  MOON,
  pxPerDegree,
  RIBBON,
  ribbonElevation,
  SKY_MID,
  SKY_ZENITH,
  skyColourAt,
  skyStops,
  skyTimeFor,
  STAR_DEG,
  STAR_PX,
  starPixels,
  twinkleAmplitude,
} from '../src/quest/stage/skyLook';

// Quest graphics sprint G2.1: the cab's sky (skyLook.ts, pure numbers; cabSky.ts, its objects).

const CITIES = [plaqueCityCartridge, crescentSulcusCartridge, neonAcidClockCartridge, fluorapatiteCoastCartridge, orbitalBiofilmDomeCartridge, pulpRescueCartridge, FUTURE_CITY];
const sum = (hex: number) => ((hex >> 16) & 255) + ((hex >> 8) & 255) + (hex & 255);
/** The G1 dome's colour at an elevation (madeWorld.ts buildDome: horizon 0x14304a to zenith 0x02060f by height^0.6, in linear). */
function oldDome(elevationDeg: number): number {
  const c = new THREE.Color(0x14304a).lerp(new THREE.Color(0x02060f), Math.max(0, Math.sin((elevationDeg * Math.PI) / 180)) ** 0.6);
  return c.getHex();
}
/** The mid stop's hue band: teal-blue. */
const MID_HUE = { min: 182, max: 202 };

describe('cab sky colours (skyLook.ts)', () => {
  it('a painted sky lends every city its own light: no two alike, and each has its pictures', () => {
    const cities = Object.keys(CITY_SKY_TIME);
    expect(Object.keys(CITY_SKY_LIGHT).sort()).toEqual([...cities].sort());
    const apart = (a: number, b: number) => [16, 8, 0].reduce((t, s) => t + Math.abs(((a >> s) & 255) - ((b >> s) & 255)), 0);
    for (const c of cities) {
      expect(paintedSkyUrls(c), c).not.toBeNull();
      for (const d of cities) {
        if (c >= d) continue;
        expect(apart(CITY_SKY_LIGHT[c].up, CITY_SKY_LIGHT[d].up), `${c} and ${d}, 30 degrees up`).toBeGreaterThanOrEqual(40);
        expect(apart(CITY_SKY_LIGHT[c].horizon, CITY_SKY_LIGHT[d].horizon), `${c} and ${d}, the horizon`).toBeGreaterThanOrEqual(40);
      }
    }
  });

  it('gives every city a horizon glow brighter than the middle and the zenith, in its own colour', () => {
    const glows = CITIES.map((c) => horizonGlow(c.palette.skyHorizonHex));
    for (const [i, c] of CITIES.entries()) {
      const s = skyStops(c.palette.skyHorizonHex);
      expect(sum(s.horizon), c.id).toBeGreaterThan(sum(s.mid) + 40);
      expect(sum(s.mid), c.id).toBeGreaterThan(sum(s.zenith));
      expect(hsl(glows[i]).l, c.id).toBeGreaterThanOrEqual(0.3);
    }
    // Distinct cities (the test city borrows its host's palette) get distinct glows.
    expect(new Set(glows).size).toBe(new Set(CITIES.map((c) => c.palette.skyHorizonHex)).size);
    // The glow keeps the city's hue near enough to tell the cities apart: Tokyo's stays purple, Aurora's teal.
    expect(hsl(horizonGlow(neonAcidClockCartridge.palette.skyHorizonHex)).h).toBeGreaterThan(250);
    expect(hsl(horizonGlow(orbitalBiofilmDomeCartridge.palette.skyHorizonHex)).h).toBeGreaterThan(160);
    expect(hsl(horizonGlow(orbitalBiofilmDomeCartridge.palette.skyHorizonHex)).h).toBeLessThan(200);
  });

  it('falls in brightness from the horizon up (5, 25, 60 degrees), the 5-degree sample at least 40 over the 60', () => {
    for (const c of CITIES) {
      const [a, b, d] = [5, 25, 60].map((e) => sum(skyColourAt(c.palette.skyHorizonHex, e)));
      expect(a, c.id).toBeGreaterThan(b);
      expect(b, c.id).toBeGreaterThan(d);
      expect(a - d, c.id).toBeGreaterThanOrEqual(40);
    }
  });

  it('has a teal-blue middle, and the G1 dome (the control) fails that test', () => {
    expect(hsl(SKY_MID).h).toBeGreaterThanOrEqual(MID_HUE.min);
    expect(hsl(SKY_MID).h).toBeLessThanOrEqual(MID_HUE.max);
    for (const c of CITIES) {
      const h = hsl(skyColourAt(c.palette.skyHorizonHex, 30)).h;
      expect(h, c.id).toBeGreaterThanOrEqual(MID_HUE.min);
      expect(h, c.id).toBeLessThanOrEqual(MID_HUE.max);
    }
    expect(hsl(oldDome(30)).h).toBeGreaterThan(MID_HUE.max);
    expect(hsl(SKY_ZENITH).l).toBeLessThan(0.1);
  });

  it('shows the city at the horizon: Tokyo and Toronto differ there, and the G1 dome matches neither', () => {
    const tokyo = skyColourAt(neonAcidClockCartridge.palette.skyHorizonHex, 3);
    const toronto = skyColourAt(plaqueCityCartridge.palette.skyHorizonHex, 3);
    const dist = (a: number, b: number) => Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255));
    expect(dist(tokyo, toronto)).toBeGreaterThan(80);
    expect(dist(tokyo, oldDome(3))).toBeGreaterThan(80);
  });
});

describe('cab sky stars (skyLook.ts)', () => {
  it('sizes stars in degrees from each eye\'s pixels per degree, held to 2-9 px', () => {
    expect(pxPerDegree(600, 1)).toBeCloseTo((300 * Math.PI) / 180, 9);
    expect(starPixels(0.3, 20)).toBeCloseTo(6, 9);
    expect(starPixels(0.3, 18)).toBeCloseTo(5.4, 9);
    expect(starPixels(STAR_DEG.min, 5.24)).toBe(STAR_PX.min);
    expect(starPixels(STAR_DEG.max, 40)).toBe(STAR_PX.max);
  });

  it('twinkles softly, and not at all under Reduce Motion', () => {
    expect(twinkleAmplitude('dots', false)).toBe(0.15);
    expect(twinkleAmplitude('feature', false)).toBe(0.1);
    expect(twinkleAmplitude('dots', true)).toBe(0);
    expect(twinkleAmplitude('feature', true)).toBe(0);
  });

  it('hangs the moon and the feature stars in city bearings (north -z, east +x), above the skyline', () => {
    const n = bearingDirection(0, 0);
    expect([n.x, n.y, n.z].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 0, -1]);
    const e = bearingDirection(90, 0);
    expect(e.x).toBeCloseTo(1, 9);
    expect(e.z).toBeCloseTo(0, 9);
    expect(Math.abs(MOON.azimuth)).toBeLessThan(45);
    expect(MOON.elevation).toBeGreaterThan(30);
    expect(FEATURE_STARS.length).toBe(12);
    for (const s of FEATURE_STARS) expect(s.elevation).toBeGreaterThanOrEqual(25);
  });

  it('drifts the ribbon slowly, and holds it still at time 0', () => {
    expect(ribbonElevation(40, 0)).toBe(ribbonElevation(40, 0));
    expect(Math.abs(ribbonElevation(40, 10) - ribbonElevation(40, 0))).toBeLessThan(1.5);
    expect(Math.abs(ribbonElevation(40, 100) - ribbonElevation(40, 0))).toBeGreaterThan(0.5);
    for (let a = -180; a <= 180; a += 15) expect(Math.abs(ribbonElevation(a, 0) - RIBBON.elevation)).toBeLessThanOrEqual(RIBBON.swing + RIBBON.swing2);
  });
});

/** A 2D context stand-in that records the paths drawn (node has no canvas). */
function fakeCanvas(w: number, h: number) {
  const calls: { op: string; args: number[] }[] = [];
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy(
    {},
    {
      get(_t, key: string) {
        if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => gradient;
        return (...args: number[]) => calls.push({ op: key, args });
      },
      set: () => true,
    },
  );
  return { canvas: { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement, calls };
}

describe('cab sky objects (cabSky.ts)', () => {
  let recorded: ReturnType<typeof fakeCanvas> | null = null;
  const sky = buildCabSky((w, h) => {
    recorded = fakeCanvas(w, h);
    return recorded.canvas;
  });

  it('is one hidden group of a dome, the round stars and the art, none culled, none writing depth', () => {
    expect(sky.group.visible).toBe(false);
    expect(sky.group.children).toEqual([sky.dome, sky.stars, sky.art]);
    for (const o of [sky.dome, sky.stars, sky.art]) {
      expect(o.frustumCulled, o.name).toBe(false);
      expect(o.material.depthWrite, o.name).toBe(false);
      expect(o.material.depthTest, o.name).toBe(true);
    }
    // Last among the opaque things: behind it nothing is shaded twice (E4).
    expect(sky.dome.renderOrder).toBeGreaterThan(0);
    expect(sky.dome.material.transparent).toBe(false);
    expect(sky.dome.material.side).toBe(THREE.BackSide);
    expect(sky.stars.material.blending).toBe(THREE.AdditiveBlending);
    expect(sky.dome.geometry.parameters.radius).toBe(CAB_SKY_RADIUS.dome);
  });

  it('has 1200 round stars sized between the angles, and their sizes in the clamp', () => {
    expect(sky.stars.geometry.getAttribute('position').count).toBe(CAB_STAR_COUNT);
    const sizes = sky.stars.geometry.getAttribute('aSizeDeg').array as Float32Array;
    expect(sizes.length).toBe(CAB_STAR_COUNT);
    for (const d of sizes) {
      expect(d).toBeGreaterThanOrEqual(STAR_DEG.min);
      expect(d).toBeLessThanOrEqual(STAR_DEG.max);
    }
    expect(sky.stars.material.vertexShader).toContain(`clamp(aSizeDeg * pxPerDeg, ${STAR_PX.min.toFixed(1)}, ${STAR_PX.max.toFixed(1)})`);
  });

  it('places the moon and the twelve five-point stars on their bearings, facing the eye, sized by their angle', () => {
    const items = skyArtItems();
    expect(sky.art.count).toBe(items.length);
    expect(items[0]).toMatchObject({ name: 'moon', cell: 0 });
    expect(items.slice(1).every((i) => i.cell === 1)).toBe(true);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    items.forEach((it, k) => {
      sky.art.getMatrixAt(k, m);
      m.decompose(p, q, s);
      const d = bearingDirection(it.azimuth, it.elevation);
      expect(p.x / CAB_SKY_RADIUS.art).toBeCloseTo(d.x, 6);
      expect(p.y / CAB_SKY_RADIUS.art).toBeCloseTo(d.y, 6);
      expect(p.z / CAB_SKY_RADIUS.art).toBeCloseTo(d.z, 6);
      // Its face looks back at the centre, and it spans its angle there.
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      expect(normal.dot(p.clone().normalize().negate())).toBeCloseTo(1, 6);
      expect(2 * Math.atan(s.x / 2 / CAB_SKY_RADIUS.art) * (180 / Math.PI)).toBeCloseTo(it.size, 6);
    });
  });

  it('paints the atlas with a cratered moon and one five-point star (ten outline points)', () => {
    expect(sky.atlas.image.width).toBe(SKY_ATLAS.cell * SKY_ATLAS.cells);
    const calls = recorded!.calls;
    const fills = calls.filter((c) => c.op === 'arc');
    expect(fills.length).toBeGreaterThanOrEqual(1 + 4);
    // The star: a path of one moveTo and nine lineTos in the second cell, closed and filled.
    const starPath = calls.filter((c) => (c.op === 'moveTo' || c.op === 'lineTo') && c.args[0] >= SKY_ATLAS.cell);
    expect(starPath.length).toBe(10);
    expect(starPath.filter((c) => c.op === 'moveTo').length).toBe(1);
    expect(sky.atlas.colorSpace).toBe(THREE.SRGBColorSpace);
  });

  it('turns against the cab\'s yaw, takes the city\'s horizon glow, and holds still under Reduce Motion', () => {
    sky.setYaw(0.7);
    expect(sky.group.rotation.y).toBeCloseTo(-0.7, 12);
    sky.setMuseumGallery(true, neonAcidClockCartridge.palette.skyHorizonHex);
    expect(sky.dome.material.defines).toHaveProperty('QUEST_MUSEUM');
    expect(sky.stars.visible).toBe(false);
    sky.setMuseumGallery(false, neonAcidClockCartridge.palette.skyHorizonHex);
    expect(sky.dome.material.defines).not.toHaveProperty('QUEST_MUSEUM');
    expect(sky.stars.visible && sky.art.visible).toBe(true);
    expect((sky.dome.material.uniforms.uHorizon.value as THREE.Color).getHex()).toBe(horizonGlow(neonAcidClockCartridge.palette.skyHorizonHex));
    const tokyoTime = skyTimeFor(neonAcidClockCartridge.hostId);
    sky.setMuseumGallery(false, neonAcidClockCartridge.palette.skyHorizonHex, tokyoTime);
    expect((sky.dome.material.uniforms.uHorizon.value as THREE.Color).getHex()).toBe(horizonGlow(neonAcidClockCartridge.palette.skyHorizonHex, tokyoTime));
    expect((sky.dome.material.uniforms.uZenith.value as THREE.Color).getHex()).toBe(tokyoTime!.zenithHex);
    sky.update(42, false);
    expect(sky.dome.material.uniforms.uTime.value).toBe(42);
    expect(sky.stars.material.uniforms.uTwinkle.value).toBe(0.15);
    expect(sky.art.material.uniforms.uTwinkle.value).toBe(0.1);
    sky.update(42, true);
    for (const m of [sky.dome.material, sky.stars.material, sky.art.material]) expect(m.uniforms.uTime.value).toBe(0);
    expect(sky.stars.material.uniforms.uTwinkle.value).toBe(0);
    expect(sky.art.material.uniforms.uTwinkle.value).toBe(0);
  });

  it('G3: gives each of the 8 host cities its own time of day, zenith lightness < 0.1, mid hue 182..202', () => {
    expect(Object.keys(CITY_SKY_TIME).sort()).toEqual(['accra', 'geyser_reef', 'lantern_canals', 'new_orleans', 'orbit_aurora', 'prism_vault', 'tokyo', 'toronto']);
    expect(skyTimeFor(undefined)).toBeUndefined();
    for (const c of CITIES) {
      const t = skyTimeFor(c.hostId);
      if (c.id === 'future_city') {
        expect(t).toBeUndefined();
        continue;
      }
      expect(t, c.id).toBeDefined();
      expect(hsl(t!.zenithHex).l, c.id).toBeLessThan(0.1);
      const s = skyStops(c.palette.skyHorizonHex, t);
      expect(s.mid).toBe(SKY_MID);
      expect(hsl(s.mid).h).toBeGreaterThanOrEqual(MID_HUE.min);
      expect(hsl(s.mid).h).toBeLessThanOrEqual(MID_HUE.max);
      expect(s.zenith).toBe(t!.zenithHex);
      expect(skyColourAt(c.palette.skyHorizonHex, 5, t)).not.toBe(0);
      expect(skyStops(c.palette.skyHorizonHex).zenith).toBe(SKY_ZENITH);
    }
    expect(hsl(horizonGlow(neonAcidClockCartridge.palette.skyHorizonHex, skyTimeFor('tokyo'))).h).toBeGreaterThan(250);
    const auroraH = hsl(horizonGlow(orbitalBiofilmDomeCartridge.palette.skyHorizonHex, skyTimeFor('orbit_aurora'))).h;
    expect(auroraH).toBeGreaterThan(160);
    expect(auroraH).toBeLessThan(200);
  });

  it('disposes everything it made', () => {
    const disposed: string[] = [];
    for (const o of [sky.dome.geometry, sky.dome.material, sky.stars.geometry, sky.stars.material, sky.art.geometry, sky.art.material, sky.atlas]) o.addEventListener('dispose', () => disposed.push(String(o.uuid)));
    sky.dispose();
    expect(disposed.length).toBe(7);
  });
});
