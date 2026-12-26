// Home's balloon in the headset: its way past, when it is out, its hat, and what it costs.

import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { HOME_BALLOON } from '../src/config/homeBalloon';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { BALLOON_WAY, buildHomeBalloon, createHomeBalloon, homeBalloonPlace } from '../src/quest/places/homeBalloon';
import { decodeProp } from '../src/quest/stage/propAssets';

const shipped = () => {
  const b = readFileSync(new URL('../src/quest/assets/vr/vr_home_tooth.mlp', import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const tooth = () => decodeProp(shipped());
/** Steps in the small pieces a headset's frames come in. */
const run = (step: (dt: number) => void, sec: number) => {
  for (let i = 0; i < Math.round(sec / 0.05); i++) step(0.05);
};
/** A balloon whose tooth has come, stepped once so that it is built. */
const ready = async () => {
  vi.stubGlobal('fetch', async () => new Response(shipped()));
  const balloon = createHomeBalloon(new CabPaint(), true);
  await new Promise((r) => setTimeout(r, 20));
  balloon.step(0, false, false);
  return balloon;
};
const shown = (m: THREE.Object3D) => m.visible && m.scale.x > 0;

afterEach(() => vi.unstubAllGlobals());

describe("Home's balloon", () => {
  it('stays 6 m or more from the head, slower than 1.5 m/s, never coming nearer', () => {
    const p = buildHomeBalloon(tooth(), true).getAttribute('position');
    const at = new THREE.Vector3();
    const was = new THREE.Vector3();
    const v = new THREE.Vector3();
    const turned = new THREE.Matrix4();
    for (let i = 0; i <= 260; i++) {
      homeBalloonPlace(i / 260, at);
      expect(at.length()).toBeCloseTo(BALLOON_WAY.distM);
      if (i > 0) expect(at.distanceTo(was) / (HOME_BALLOON.crossSec / 260)).toBeLessThan(1.5);
      was.copy(at);
      if (i % 5) continue;
      turned.makeRotationY(Math.atan2(-at.x, -at.z)).setPosition(at);
      // The head half a metre toward it is still 6 m off, at the bottom of its bob too.
      const toward = at.clone().setLength(0.5);
      let nearest = Infinity;
      for (let k = 0; k < p.count; k += 7) {
        v.fromBufferAttribute(p, k).applyMatrix4(turned);
        v.y -= (HOME_BALLOON.bob / HOME_BALLOON.height) * BALLOON_WAY.heightM;
        nearest = Math.min(nearest, v.distanceTo(toward));
      }
      expect(nearest).toBeGreaterThan(6);
    }
    // From right to left.
    expect(homeBalloonPlace(0, at).x).toBeGreaterThan(0);
    expect(homeBalloonPlace(1, at).x).toBeLessThan(0);
  });

  it('passes its middle third in clear sky: wholly in view, beside the Earth and above the card', () => {
    const p = buildHomeBalloon(tooth(), true).getAttribute('position');
    const at = new THREE.Vector3();
    const v = new THREE.Vector3();
    const turned = new THREE.Matrix4();
    const deg = THREE.MathUtils.radToDeg;
    // The Earth as the eyes see it (homeDistanceM, a little below them), and the right-hand card's top edge.
    const earth = new THREE.Vector3(0, -0.05, -0.65);
    const earthHalf = Math.asin(0.32 / earth.length());
    // The extremes of every corner, checked once at the end: an `expect` per corner took seconds on GitHub.
    const seen = new THREE.Box2();
    const dir = new THREE.Vector2();
    let nearEarth = Infinity;
    for (let i = 0; i <= 20; i++) {
      homeBalloonPlace(1 / 3 + i / 60, at);
      turned.makeRotationY(Math.atan2(-at.x, -at.z)).setPosition(at);
      for (let k = 0; k < p.count; k += 3) {
        v.fromBufferAttribute(p, k).applyMatrix4(turned);
        seen.expandByPoint(dir.set(deg(Math.atan2(v.x, -v.z)), deg(Math.asin(v.y / v.length()))));
        nearEarth = Math.min(nearEarth, v.angleTo(earth));
      }
    }
    // Across, then up, in degrees.
    expect(seen.min.x).toBeGreaterThan(20);
    expect(seen.max.x).toBeLessThan(52);
    expect(seen.min.y).toBeGreaterThan(11);
    expect(seen.max.y).toBeLessThan(42);
    expect(nearEarth).toBeGreaterThan(earthHalf);
  });

  it('comes when the config says, grows in and shrinks away, and faces the player', async () => {
    const balloon = await ready();
    const step = (dt: number) => balloon.step(dt, false, false);
    // Built at no size, so that it is on the GPU before anyone can see it.
    expect([balloon.object.visible, balloon.object.scale.x]).toEqual([true, 0]);
    run(step, HOME_BALLOON.firstSec - 0.5);
    expect(balloon.object.visible).toBe(false);
    run(step, 1);
    expect(shown(balloon.object)).toBe(true);
    expect(balloon.object.scale.x).toBeLessThan(1);
    run(step, HOME_BALLOON.crossSec / 2);
    expect(balloon.object.scale.x).toBe(1);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(balloon.object.quaternion);
    expect(front.dot(balloon.object.position.clone().setY(0).normalize().negate())).toBeGreaterThan(0.99);
    run(step, HOME_BALLOON.crossSec / 2);
    expect(balloon.object.visible).toBe(false);
    run(step, HOME_BALLOON.everySec - HOME_BALLOON.crossSec);
    expect(shown(balloon.object)).toBe(true);
    balloon.step(0.01, false, true);
    expect(balloon.object.visible).toBe(false);
  });

  it('comes under Reduce Motion however late its tooth is; in motion, a late one waits for the next pass', async () => {
    for (const still of [true, false]) {
      vi.stubGlobal('fetch', async () => new Response(shipped()));
      const balloon = createHomeBalloon(new CabPaint(), true);
      // No promise settles in here: the tooth has not come yet.
      run((dt) => balloon.step(dt, still, false), HOME_BALLOON.firstSec + 4);
      await new Promise((r) => setTimeout(r, 20));
      run((dt) => balloon.step(dt, still, false), 1);
      expect(shown(balloon.object)).toBe(still);
    }
  });

  it('stands still, full size, under Reduce Motion', async () => {
    const balloon = await ready();
    balloon.step(0.01, true, false);
    const at = balloon.object.position.clone();
    const lean = balloon.object.rotation.z;
    run((dt) => balloon.step(dt, true, false), 9);
    expect(shown(balloon.object)).toBe(true);
    expect([balloon.object.scale.x, lean, balloon.object.rotation.z]).toEqual([1, 0, 0]);
    expect(balloon.object.position.equals(at)).toBe(true);
    expect(at.distanceTo(homeBalloonPlace(0.5, new THREE.Vector3()))).toBeLessThan(1e-6);
  });

  it('is one draw under 6,000 triangles, with the hat only when asked', () => {
    const bare = buildHomeBalloon(tooth(), false);
    const hatted = buildHomeBalloon(tooth(), true);
    expect(hatted.getAttribute('position').count).toBeGreaterThan(bare.getAttribute('position').count);
    expect(hatted.getAttribute('position').count / 3).toBeLessThanOrEqual(6000);
    expect(hatted.groups).toHaveLength(0);
    for (const name of ['position', 'normal', 'color'] as const) expect([...hatted.getAttribute(name).array].every(Number.isFinite)).toBe(true);
  });

  it('a tooth that comes late waits for the next pass, and one that never comes means no balloon', async () => {
    vi.resetModules();
    const { createHomeBalloon: create } = await import('../src/quest/places/homeBalloon');
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal('fetch', () => new Promise<Response>((r) => (answer = r)));
    const late = create(new CabPaint(), false);
    const step = (dt: number) => late.step(dt, false, false);
    run(step, HOME_BALLOON.firstSec + 2);
    expect(late.object.visible).toBe(false);
    answer(new Response(shipped()));
    await new Promise((r) => setTimeout(r, 20));
    run(step, 1);
    expect(late.object.visible).toBe(false);
    run(step, HOME_BALLOON.everySec);
    expect(shown(late.object)).toBe(true);

    vi.resetModules();
    const again = await import('../src/quest/places/homeBalloon');
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const none = again.createHomeBalloon(new CabPaint(), false);
    await new Promise((r) => setTimeout(r, 20));
    run((dt) => none.step(dt, false, false), HOME_BALLOON.firstSec + 2);
    expect(none.object.visible).toBe(false);
    vi.restoreAllMocks();
  });

  it('is worked out before Home opens and kept between visits; no frame there builds it', async () => {
    vi.resetModules();
    const { balloonHatToday, createHomeBalloon: create, prepareHomeBalloon } = await import('../src/quest/places/homeBalloon');
    vi.stubGlobal('fetch', async () => new Response(shipped()));
    await prepareHomeBalloon();
    const built = vi.spyOn(THREE.BufferGeometry.prototype, 'scale');
    const visit = async (hat: boolean) => {
      const balloon = create(new CabPaint(), hat);
      built.mockClear();
      await new Promise((r) => setTimeout(r, 20));
      balloon.step(0, false, false);
      expect([balloon.object.visible, balloon.object.scale.x]).toEqual([true, 0]);
      balloon.dispose();
      return { shape: balloon.object.geometry, builds: built.mock.calls.length };
    };
    const first = await visit(balloonHatToday());
    const second = await visit(balloonHatToday());
    expect([first.builds, second.builds]).toEqual([0, 0]);
    expect(second.shape).toBe(first.shape);
    // The day the hat comes or goes, the other shape.
    const other = await visit(!balloonHatToday());
    expect(other.builds).toBeGreaterThan(0);
    expect(other.shape.getAttribute('position').count).not.toBe(first.shape.getAttribute('position').count);
    vi.restoreAllMocks();
  });

  it('frees its shape and paint', async () => {
    const balloon = await ready();
    const freed: string[] = [];
    balloon.object.geometry.addEventListener('dispose', () => freed.push('shape'));
    (balloon.object.material as THREE.Material).addEventListener('dispose', () => freed.push('paint'));
    new THREE.Group().add(balloon.object);
    balloon.dispose();
    expect(freed).toEqual(['shape', 'paint']);
    expect(balloon.object.parent).toBeNull();
  });
});
