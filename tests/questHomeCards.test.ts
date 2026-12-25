// What the player reads in the first places: Home's two side cards in view and clear of everything, the city
// card's Travel button seen together with the Earth, and the opening's five samples standing in one row above
// the story card.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { homeDistanceM } from '../src/quest/places/homeLayout';
import { HomeWorld } from '../src/quest/places/HomeWorld';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import { PrologueWorld, type PrologueStepContext } from '../src/quest/places/PrologueWorld';
import { TUNING } from '../src/quest/tuning';

let paint: CabPaint;
beforeEach(() => {
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy({}, {
    get: (_t, name) => (String(name).startsWith('create') ? () => gradient : name === 'measureText' ? (s: string) => ({ width: s.length * 14 }) : () => undefined),
    set: () => true,
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) });
  vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
  vi.stubGlobal('fetch', () => new Promise(() => undefined));
  paint = new CabPaint();
});
afterEach(() => {
  paint.dispose();
  vi.unstubAllGlobals();
});

const place = () => new PlaceSession({
  gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(),
  comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera(),
});
const head = new THREE.Vector3(0, 1.45, 0);
const viewer = { x: head.x, y: head.y, z: head.z, yaw: 0 };
const deg = THREE.MathUtils.radToDeg;

describe('Home\'s side cards', () => {
  it.each(['normal', 'near'] as const)('face the player, in view, and cover neither the globe nor a marker (%s reach)', (reach) => {
    const home = new HomeWorld({
      place: place(), paint, getSave: () => createDefaultSave(1_700_000_000_000), getFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'],
      getReach: () => reach, isReducedMotion: () => true, isPassthrough: () => false,
      onTravel: () => undefined, onOpenSettings: () => undefined, onOpenResults: () => undefined, onContinue: () => undefined, onReplayIntro: () => undefined, pulseUiTap: () => undefined,
    });
    expect(home.begin({ hasUnfinishedRun: false })).toBe(true);
    home.step({ dt: 0.05, presenting: true, viewer, rays: [], actionRay: null, selectPressed: false, confirmPressed: false, handTips: [], stickX: 0 });
    const scene = home.activeScene!;
    scene.updateMatrixWorld(true);
    const globe = new THREE.Vector3(0, -0.05, -homeDistanceM(reach)).add(head);
    const outline = Math.asin(TUNING.homeGlobeRadiusM.value / globe.distanceTo(head));
    const markers = ['world_5', 'pulp_rescue'].map((id) => scene.getObjectByName(`quest-home-pin-${id}`)!.getWorldPosition(new THREE.Vector3()));
    for (const [name, side] of [['quest-home-left-card', -1], ['quest-home-right-card', 1]] as const) {
      const card = scene.getObjectByName(name) as THREE.Mesh<THREE.PlaneGeometry>;
      const at = card.getWorldPosition(new THREE.Vector3()).sub(head);
      const bearing = deg(Math.atan2(at.x, -at.z)) * side;
      if (reach === 'normal') expect(bearing).toBeCloseTo(44.5, 1);
      expect(bearing).toBeLessThan(52);
      expect(new THREE.Vector3(0, 0, 1).applyQuaternion(card.quaternion).dot(at.clone().negate().normalize())).toBeGreaterThan(0.999);
      // Every point of the card, as the head sees it.
      const { width, height } = card.geometry.parameters;
      for (let u = -0.5; u <= 0.5; u += 0.1) {
        for (let v = -0.5; v <= 0.5; v += 0.1) {
          const dir = new THREE.Vector3(u * width, v * height, 0).applyMatrix4(card.matrixWorld).sub(head);
          expect(dir.angleTo(globe.clone().sub(head))).toBeGreaterThan(outline);
          // A marker is 5 cm to its edge at most, on a gentle bob.
          for (const m of markers) expect(dir.angleTo(m.clone().sub(head))).toBeGreaterThan(Math.asin(0.055 / m.distanceTo(head)));
        }
      }
    }
    home.exit();
  });
});

describe('Home\'s city card', () => {
  it.each([['normal', false], ['normal', true], ['near', false], ['near', true]] as const)('has the whole Travel button just under the Earth (%s reach, Acid Rush offered: %s)', (reach, rush) => {
    const save = createDefaultSave(1_700_000_000_000);
    if (rush) for (const id of ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']) save.worlds[id].completed = true;
    let travels = 0;
    const home = new HomeWorld({
      place: place(), paint, getSave: () => save, getFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'],
      getReach: () => reach, isReducedMotion: () => true, isPassthrough: () => false, onAcidRush: () => undefined,
      onTravel: () => travels++, onOpenSettings: () => undefined, onOpenResults: () => undefined, onContinue: () => undefined, pulseUiTap: () => undefined,
    });
    expect(home.begin({ hasUnfinishedRun: false })).toBe(true);
    const idle = { dt: 2, presenting: true, viewer, rays: [], actionRay: null, selectPressed: false, confirmPressed: false, handTips: [], stickX: 0 };
    home.step(idle);
    home.step(idle);
    const at = new THREE.Vector3().copy(home.cardButtonWorldCentre('travel')! as THREE.Vector3).sub(head);
    /** Whether the trigger travels when pointed from the eyes this many degrees below straight ahead. */
    const travelsAt = (down: number): boolean => {
      const ray = { origin: head, direction: new THREE.Vector3(at.x / -at.z, -Math.tan(THREE.MathUtils.degToRad(down)), -1).normalize() };
      travels = 0;
      home.step({ ...idle, rays: [ray] });
      home.step({ ...idle, rays: [ray], actionRay: ray, selectPressed: true });
      return travels === 1;
    };
    const distM = homeDistanceM(reach);
    const earthsFoot = deg(Math.atan2(0.05, distM) + Math.asin(TUNING.homeGlobeRadiusM.value / Math.hypot(0.05, distM)));
    const hits: number[] = [];
    for (let down = earthsFoot + 0.25; down < 70; down += 0.25) if (travelsAt(down)) hits.push(down);
    expect(hits[0] - earthsFoot).toBeGreaterThan(2);
    expect(hits.at(-1)! - earthsFoot).toBeLessThan(10.5);
    // No smaller to hit than it was, and inside what the headset shows below eye level.
    expect(hits.at(-1)! - hits[0]).toBeGreaterThan(4);
    if (reach === 'normal') expect(hits.at(-1)!).toBeLessThan(45);
    if (rush) expect(home.cardButtonWorldCentre('acidRush')!.y).toBeCloseTo(home.cardButtonWorldCentre('travel')!.y, 6);
    else expect(home.cardButtonWorldCentre('acidRush')).toBeNull();
    home.exit();
  });
});

describe('the opening\'s five samples', () => {
  it.each(['normal', 'near'] as const)('stand on one line, clear of the story card and of the crystal at its lowest (%s reach)', (reach) => {
    let still = true;
    const world = new PrologueWorld({ place: place(), paint, getReach: () => reach, isReducedMotion: () => still, isPassthrough: () => false, onComplete: () => undefined, pulseUiTap: () => undefined });
    expect(world.begin()).toBe(true);
    const idle: PrologueStepContext = { dt: 0.05, presenting: true, viewer, rays: [], selectPressed: false, confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null };
    world.step(idle);
    world.step({ ...idle, confirmPressed: true });
    expect(world.beatIndex).toBe(1);
    still = false;
    let crystalLow = Infinity;
    const scene = world.activeScene!;
    const rods = scene.getObjectByName('quest-prologue-crystal') as THREE.Mesh;
    for (let t = 0; t < 6; t += 0.05) {
      world.step(idle);
      if (t < 1) continue;
      scene.updateMatrixWorld(true);
      rods.geometry.computeBoundingBox();
      crystalLow = Math.min(crystalLow, rods.geometry.boundingBox!.clone().applyMatrix4(rods.matrixWorld).min.y);
    }
    const card = scene.getObjectByName('quest-prologue-card')!;
    const edge = new THREE.Vector3(0, 0.19, 0).applyMatrix4(card.matrixWorld).sub(head);
    // Gold, iron and quartz are models with their foot on the row's line; the two drawn here must match them.
    for (const i of [2, 4]) {
      const root = scene.getObjectByName(`quest-prologue-sample-${i}`)!;
      const box = new THREE.Box3().setFromObject(root, true);
      const line = root.getWorldPosition(new THREE.Vector3());
      expect(box.min.y).toBeCloseTo(line.y, 4);
      expect(box.max.y).toBeLessThan(crystalLow);
      const foot = line.clone().sub(head);
      expect(deg(Math.atan2(foot.y, -foot.z) - Math.atan2(edge.y, -edge.z))).toBeGreaterThan(2);
      // Pointed at and touched at its middle, not at its foot.
      const mid = world.sampleWorldCentre(i)!;
      expect(mid.y).toBeGreaterThan(box.min.y + 0.02);
      expect(mid.y).toBeLessThan(box.max.y);
    }
    // Until those models are there a gem stands in for each: over the line too, and its middle is where it is picked.
    for (const i of [0, 1, 3]) {
      const gem = scene.getObjectByName(`quest-prologue-sample-marker-${i}`)!;
      const box = new THREE.Box3().setFromObject(gem, true);
      const mid = world.sampleWorldCentre(i)!;
      const centre = box.getCenter(new THREE.Vector3());
      expect(centre.distanceTo(new THREE.Vector3(mid.x, mid.y, mid.z)), `gem ${i}`).toBeLessThan(0.002);
      expect(box.min.y).toBeGreaterThan(gem.getWorldPosition(new THREE.Vector3()).y);
    }
    world.exit();
  });
});
