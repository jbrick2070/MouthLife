import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EARTH_BACKDROP_RADIUS } from '../src/config/gameConfig';
import { HOME_BALLOON } from '../src/config/homeBalloon';
import { HomeBalloon, HOME_BALLOON_MOST_OF_PICTURE } from '../src/engine/render/HomeBalloon';
import { buildHomeBalloonShapes } from '../src/engine/render/models/homeBalloonShape';
import { decodeMesh } from '../src/engine/render/models/modelFile';
import { SceneManager } from '../src/engine/render/SceneManager';

const molar = decodeMesh(new Uint8Array(readFileSync(new URL('../src/assets/models/teeth/molar_stage.mlp', import.meta.url))), 'molar');
const R = EARTH_BACKDROP_RADIUS;
const mid = HOME_BALLOON.firstSec + HOME_BALLOON.crossSec / 2;

/** Home's camera looking at the Earth from the front; `aspect` wide or narrow. */
function view(aspect = 16 / 9) {
  const camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 1000);
  camera.position.set(0, 0, 130);
  camera.lookAt(0, 0, 0);
  return { camera, earth: new THREE.Object3D() };
}
const meshes = (b: HomeBalloon) => b.group.children as THREE.Mesh[];

describe("Home's balloon in the scene", () => {
  it('crosses the Earth on the screen\'s axes, and is away in between', () => {
    const balloon = new HomeBalloon(molar);
    const { camera, earth } = view();
    balloon.update(camera, earth, 0, false);
    expect(balloon.group.visible).toBe(false);
    balloon.update(camera, earth, mid, false);
    expect(balloon.group.visible).toBe(true);
    const { from, to, bob, swaySec } = HOME_BALLOON;
    const half = (i: number) => ((from[i] + to[i]) / 2) * R;
    expect(balloon.group.position.x).toBeCloseTo(half(0));
    expect(balloon.group.position.y).toBeCloseTo(half(1) + bob * R * Math.sin((mid / swaySec) * 2 * Math.PI));
    expect(balloon.group.position.z).toBeCloseTo(half(2));
    // one unit of the shape is basket to crown: the config's height in Earth radii
    expect(balloon.group.scale.x).toBeCloseTo(HOME_BALLOON.height * R);
  });

  it('is never taller than a small part of the picture, however near the camera stands', () => {
    const balloon = new HomeBalloon(molar);
    const near = view();
    near.camera.position.set(0, 0, 65);
    balloon.update(near.camera, near.earth, 1, true);
    const half = new THREE.Vector3(0, balloon.group.scale.y / 2, 0);
    const [top, bottom] = [1, -1].map((side) => balloon.group.position.clone().addScaledVector(half, side).project(near.camera).y);
    expect((top - bottom) / 2).toBeCloseTo(HOME_BALLOON_MOST_OF_PICTURE, 2);
    expect(balloon.group.scale.x).toBeLessThan(HOME_BALLOON.height * R);
  });

  it('grows from nothing only where the way\'s ends are in view', () => {
    const balloon = new HomeBalloon(molar);
    const full = HOME_BALLOON.height * R;
    const wide = view(3);
    balloon.update(wide.camera, wide.earth, HOME_BALLOON.firstSec + 0.01, false);
    expect(balloon.group.scale.x).toBeLessThan(full * 0.01);
    const narrow = view(0.46);
    balloon.update(narrow.camera, narrow.earth, HOME_BALLOON.firstSec + 0.01, false);
    expect(balloon.group.scale.x).toBeCloseTo(full);
  });

  it('stands still and upright under Reduce Motion, brought in from the edge of a narrow screen', () => {
    const balloon = new HomeBalloon(molar);
    const wide = view();
    balloon.update(wide.camera, wide.earth, 1, true);
    const at = balloon.group.position.clone();
    balloon.update(wide.camera, wide.earth, 44, true);
    expect(balloon.group.position.distanceTo(at)).toBe(0);
    expect(at.x).toBeCloseTo((HOME_BALLOON.from[0] + (HOME_BALLOON.to[0] - HOME_BALLOON.from[0]) * HOME_BALLOON.stillAt) * R);
    expect(balloon.group.quaternion.angleTo(wide.camera.quaternion)).toBeCloseTo(0);

    const narrow = view(0.55);
    balloon.update(narrow.camera, narrow.earth, 1, true);
    expect(balloon.group.visible).toBe(true);
    expect(balloon.group.position.x).toBeLessThan(at.x);
    expect(balloon.group.position.clone().project(narrow.camera).x).toBeLessThan(1);
    // no room beside the Earth: none, never parked on the globe
    const tight = view(0.2);
    balloon.update(tight.camera, tight.earth, 1, true);
    expect(balloon.group.visible).toBe(false);
  });

  it('is two draws, a few thousand triangles, nothing near white, every face turned out', () => {
    const balloon = new HomeBalloon(molar);
    expect(meshes(balloon)).toHaveLength(2);
    expect(new Set(meshes(balloon).map((m) => m.material)).size).toBe(1);
    let triangles = 0;
    for (const { geometry } of meshes(balloon)) {
      triangles += geometry.attributes.position.count / 3;
      const c = geometry.attributes.color.array;
      for (let i = 0; i < c.length; i += 3) expect(Math.min(c[i], c[i + 1], c[i + 2])).toBeLessThan(0.8);
    }
    expect(triangles).toBeGreaterThan(molar.indices.length / 3);
    expect(triangles).toBeLessThanOrEqual(6000);
  });

  it('wears its face on the tooth, never in it: every corner stands just in front of the foremost enamel there', () => {
    const { body } = buildHomeBalloonShapes(molar);
    const p = body.attributes.position;
    // The tooth's corners come after the balloon's, and the face's 600 last.
    const FACE = 600;
    const enamel = new THREE.BufferGeometry();
    enamel.setAttribute('position', new THREE.BufferAttribute(p.array.slice((p.count - FACE - molar.indices.length) * 3, (p.count - FACE) * 3), 3));
    const tooth = new THREE.Mesh(enamel, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const size = 0.98 + 1.56 + 0.45;
    const back = new THREE.Vector3(0, 0, -1);
    for (let i = p.count - FACE; i < p.count; i++) {
      const [hit] = new THREE.Raycaster(new THREE.Vector3(p.getX(i), p.getY(i), 9), back).intersectObject(tooth);
      const lift = (p.getZ(i) - hit.point.z) * size;
      expect(lift).toBeGreaterThan(0.0255);
      expect(lift).toBeLessThan(0.0425);
    }
  });

  it('frees its shapes and material', () => {
    const balloon = new HomeBalloon(molar);
    const freed = vi.fn();
    for (const m of meshes(balloon)) m.geometry.addEventListener('dispose', freed);
    (meshes(balloon)[0].material as THREE.Material).addEventListener('dispose', freed);
    new THREE.Group().add(balloon.group);
    balloon.dispose();
    expect(freed).toHaveBeenCalledTimes(3);
    expect(balloon.group.parent).toBeNull();
  });
});

describe('when Home flies it', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** SceneManager's own step, on just what it reads. */
  function home(month: number) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, month - 1, 10, 12));
    vi.stubGlobal('window', { requestIdleCallback: (run: () => void) => run() });
    const balloon = new HomeBalloon(molar);
    const { camera, earth } = view();
    const scene = {
      currentMode: 'HUB', diveActive: false, activeTier: 'ultra', reducedMotion: false, camera, earthBackdrop: { rootGroup: earth },
      homeBalloon: balloon as HomeBalloon | null, homeBalloonAsked: false, homeOpenedSec: -1, homeHat: false, standHomeBalloon: vi.fn(async () => {}),
    };
    const step = (sec: number) => (SceneManager.prototype as unknown as { stepHomeBalloon(sec: number): void }).stepHomeBalloon.call(scene, sec);
    return { scene, balloon, step };
  }

  it('wears the hat by the date Home opened, asks for the model once, and only on Home above low quality', () => {
    const { scene, balloon, step } = home(12);
    step(100);
    step(101);
    expect(scene.standHomeBalloon).not.toHaveBeenCalled();
    step(100 + mid);
    step(101 + mid);
    expect(scene.standHomeBalloon).toHaveBeenCalledTimes(1);
    expect(meshes(balloon)[1].visible).toBe(true);
    expect(balloon.group.visible).toBe(true);
    scene.activeTier = 'low';
    step(102 + mid);
    expect(balloon.group.visible).toBe(false);
    scene.activeTier = 'ultra';
    scene.currentMode = 'COSMIC_INTRO';
    step(103 + mid);
    expect(balloon.group.visible).toBe(false);
    // back on Home it counts from the start again, and reads the date again
    scene.currentMode = 'HUB';
    vi.setSystemTime(new Date(2027, 6, 10, 12));
    step(200);
    expect(meshes(balloon)[1].visible).toBe(false);
    expect(balloon.group.visible).toBe(false);
  });

  it('asks once a visit while there is none, and once more the next time Home opens', () => {
    const { scene, step } = home(12);
    scene.homeBalloon = null;
    for (const sec of [100, 103, 110]) step(sec);
    expect(scene.standHomeBalloon).toHaveBeenCalledTimes(1);
    scene.currentMode = 'ARCADE';
    step(111);
    scene.currentMode = 'HUB';
    for (const sec of [120, 123, 130]) step(sec);
    expect(scene.standHomeBalloon).toHaveBeenCalledTimes(2);
  });
});
