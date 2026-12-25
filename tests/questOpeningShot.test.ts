// The opening's first seconds: the star lights up, its light runs out over the sky, atoms leave its disc.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { ENAMEL_ATOMS } from '../src/quest/places/enamelCrystal';
import { OpeningShot, openingLook, SHOT, type OpeningLook } from '../src/quest/places/openingShot';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import { PrologueWorld } from '../src/quest/places/PrologueWorld';
import { ALL_LIT, OPENING_STAR } from '../src/quest/stage/cabSky';

const blank = (): OpeningLook => ({ front: 0, crystalLight: 0, crystalSize: 0, card: 0, atoms: false });
/** The dome's own sum: how much of the light has reached a direction `far` from the star. */
const reached = (front: number, far: number): number => THREE.MathUtils.smoothstep(front - far, 0, 0.5);

describe('the opening shot\'s clock', () => {
  it('only ever rises, never faster than a slow dawn, and ends just as every other sky is', () => {
    const now = openingLook(0, blank());
    expect(now).toMatchObject({ front: 0, crystalLight: 0, card: 0, atoms: false });
    const was = { ...now };
    for (let i = 1; i <= Math.ceil(SHOT.endSec * 10); i++) {
      openingLook(i / 10, now);
      for (const k of ['front', 'crystalLight', 'crystalSize', 'card'] as const) expect(now[k]).toBeGreaterThanOrEqual(was[k]);
      // In a tenth of a second no part of the picture may gain more than a fifth of its light.
      for (const far of [0, 0.5, 1, 1.5, 2]) expect(reached(now.front, far) - reached(was.front, far)).toBeLessThan(0.23);
      expect(now.crystalLight - was.crystalLight).toBeLessThan(0.2);
      expect(now.card - was.card).toBeLessThan(0.2);
      Object.assign(was, now);
    }
    // The farthest point of the sky is lit before the shaders drop the shot, so its end cannot be seen.
    expect(reached(openingLook(SHOT.endSec - 0.02, blank()).front, 2)).toBe(1);
    expect(openingLook(SHOT.endSec, now)).toEqual({ front: ALL_LIT, crystalLight: 1, crystalSize: 1, card: 1, atoms: true });
  });

  it('waits in the dark for a sky that is still loading, but not for ever', () => {
    const shot = new OpeningShot();
    // A sky that is there already: only the short dark a headset needs to fade in.
    shot.begin();
    for (let t = 0; t < SHOT.holdSec - 0.06; t += 0.05) shot.step(0.05, true, false);
    expect(shot.started).toBe(false);
    for (let i = 0; i < 3; i++) shot.step(0.05, true, false);
    expect(shot.sec).toBeGreaterThan(0);

    shot.begin();
    for (let t = 0; t < 1; t += 0.05) shot.step(0.05, false, false);
    expect(shot.started).toBe(false);
    expect(shot.look.front).toBe(0);
    shot.step(0.05, true, false);
    shot.step(0.05, true, false);
    expect(shot.sec).toBeCloseTo(0.05, 6);

    shot.begin();
    for (let t = 0; t < SHOT.waitSec + 0.2; t += 0.05) shot.step(0.05, false, false);
    expect(shot.started).toBe(true);
    // Back from a pause in the browser, a long frame counts as a short one.
    const before = shot.sec;
    shot.step(30, false, false);
    expect(shot.sec - before).toBeLessThanOrEqual(0.05 + 1e-9);
  });
});

describe('the opening', () => {
  let paint: CabPaint;
  let reduced = false;
  let reach: 'near' | 'normal' = 'normal';

  beforeEach(() => {
    reduced = false;
    reach = 'normal';
    const gradient = { addColorStop: () => undefined };
    const ctx = new Proxy({}, { get: (_t, name) => (String(name).startsWith('create') ? () => gradient : name === 'measureText' ? (s: string) => ({ width: s.length * 14 }) : () => undefined), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) });
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
    // Nothing ever arrives: the shot must not hang on it.
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    paint = new CabPaint();
  });
  afterEach(() => {
    paint.dispose();
    vi.unstubAllGlobals();
  });

  const idle = { dt: 0.05, presenting: true, viewer: { x: 0.3, y: 1.6, z: 0.2, yaw: 0 }, rays: [], selectPressed: false, confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null };
  const open = (): PrologueWorld => {
    const place = new PlaceSession({
      gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(),
      comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera(),
    });
    const world = new PrologueWorld({ place, paint, getReach: () => reach, isReducedMotion: () => reduced, isPassthrough: () => false, onComplete: () => undefined, pulseUiTap: () => undefined });
    expect(world.begin()).toBe(true);
    return world;
  };
  const mesh = (world: PrologueWorld, name: string) => world.activeScene!.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  const domeOf = (world: PrologueWorld) => world.activeScene!.getObjectByName('quest-cab-sky-dome') as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  it('starts dark and small with no atom in sight, and all of it is there five seconds later', () => {
    const world = open();
    const front = domeOf(world).material.uniforms.uFront;
    const crystal = mesh(world, 'quest-prologue-crystal');
    world.step(idle);
    expect(front.value).toBe(0);
    expect(crystal.scale.x).toBeLessThan(0.6);
    expect(crystal.material.color.r).toBeLessThan(0.3);
    expect(mesh(world, 'quest-prologue-card').material.opacity).toBe(0);
    const atoms = mesh(world, 'quest-prologue-atoms');
    atoms.geometry.computeBoundingBox();
    const p = atoms.geometry.getAttribute('position');
    const verts = p.count / ENAMEL_ATOMS.length;
    for (let a = 0; a < ENAMEL_ATOMS.length; a++) {
      const one = new THREE.Vector3().fromBufferAttribute(p, a * verts);
      for (let v = 1; v < verts; v++) expect(new THREE.Vector3().fromBufferAttribute(p, a * verts + v).distanceTo(one)).toBe(0);
    }
    for (let t = 0; t < SHOT.waitSec + SHOT.endSec + 0.2; t += 0.05) world.step(idle);
    expect(front.value).toBe(ALL_LIT);
    expect(crystal.scale.x).toBeCloseTo(1, 5);
    expect(crystal.material.color.r).toBe(1);
    expect(mesh(world, 'quest-prologue-card').material.opacity).toBe(1);
    world.exit();
  });

  it('is at its end in the very first frame under Reduce Motion', () => {
    reduced = true;
    const world = open();
    world.step(idle);
    expect(domeOf(world).material.uniforms.uFront.value).toBe(ALL_LIT);
    expect(mesh(world, 'quest-prologue-card').material.opacity).toBe(1);
    expect(mesh(world, 'quest-prologue-crystal').scale.x).toBe(1);
    world.exit();
  });

  it('leaves the shared sky lit for Home, however early the player goes', () => {
    const world = open();
    const front = domeOf(world).material.uniforms.uFront;
    for (let t = 0; t < 2; t += 0.05) world.step(idle);
    expect(front.value).toBeLessThan(ALL_LIT);
    world.exit();
    expect(front.value).toBe(ALL_LIT);
  });

  it('lets every atom out of the star\'s own disc, as the player sees it, at either reach', () => {
    const star = new THREE.Vector3(OPENING_STAR.x, OPENING_STAR.y, OPENING_STAR.z).normalize();
    for (const r of ['near', 'normal'] as const) {
      reach = r;
      const world = open();
      const halos = mesh(world, 'quest-prologue-halos');
      const head = new THREE.Vector3(idle.viewer.x, idle.viewer.y, idle.viewer.z);
      const seen = new Set<number>();
      const corner = [new THREE.Vector3(), new THREE.Vector3()];
      for (let t = 0; t < 5 && seen.size < ENAMEL_ATOMS.length; t += 0.02) {
        world.step({ ...idle, dt: 0.02 });
        world.activeScene!.updateMatrixWorld(true);
        const p = halos.geometry.getAttribute('position');
        for (let a = 0; a < ENAMEL_ATOMS.length; a++) {
          corner[0].fromBufferAttribute(p, a * 4).applyMatrix4(halos.matrixWorld);
          corner[1].fromBufferAttribute(p, a * 4 + 2).applyMatrix4(halos.matrixWorld);
          if (seen.has(a) || corner[0].distanceTo(corner[1]) < 1e-6) continue;
          seen.add(a);
          const from = corner[0].add(corner[1]).multiplyScalar(0.5).sub(head);
          expect(from.length()).toBeGreaterThan(1.6);
          expect(THREE.MathUtils.radToDeg(from.normalize().angleTo(star))).toBeLessThan(5.4);
        }
      }
      expect(seen.size).toBe(ENAMEL_ATOMS.length);
      world.exit();
    }
  });
});
