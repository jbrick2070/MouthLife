// The opening's first seconds: the star lights up, its light runs out over the sky, atoms leave its disc.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { ENAMEL_ATOMS } from '../src/quest/places/enamelCrystal';
import { OpeningShot, openingLook, SHOT, type OpeningLook } from '../src/quest/places/openingShot';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import { PrologueWorld } from '../src/quest/places/PrologueWorld';
import { ALL_LIT, buildCabSky, OPENING_STAR } from '../src/quest/stage/cabSky';
import { runGlslColour } from './support/glslChannel';

const blank = (): OpeningLook => ({ front: 0, crystalLight: 0, crystalSize: 0, card: 0, atoms: false });
const stubPage = () => {
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy({}, { get: (_t, name) => (String(name).startsWith('create') ? () => gradient : name === 'measureText' ? (s: string) => ({ width: s.length * 14 }) : () => undefined), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) });
};

describe('the opening shot\'s clock', () => {
  it('only ever rises, never in a jump, and ends just as every other sky is', () => {
    const now = openingLook(0, blank());
    expect(now).toMatchObject({ front: 0, crystalLight: 0, card: 0, atoms: false });
    const was = { ...now };
    for (let i = 1; i <= Math.ceil(SHOT.endSec * 10); i++) {
      openingLook(i / 10, now);
      for (const k of ['front', 'crystalLight', 'crystalSize', 'card'] as const) expect(now[k]).toBeGreaterThanOrEqual(was[k]);
      expect(now.crystalLight - was.crystalLight).toBeLessThan(0.2);
      expect(now.card - was.card).toBeLessThan(0.2);
      Object.assign(was, now);
    }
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

describe('the light on the sky, by the dome\'s own shader', () => {
  const luminance = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  /** Colours of the painted sky, linear: its dark, its blue and its brightest clouds. */
  const SKY = { dark: [0.004, 0.006, 0.015], blue: [0.02, 0.05, 0.12], bright: [0.35, 0.28, 0.3] };
  const AWAY = [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5, 1.7, 2];
  let shot = '';
  let reached = '';

  beforeEach(() => {
    stubPage();
    // The lines the headset runs, with the direction's distance from the star as a number.
    const glsl = buildCabSky().dome.material.fragmentShader;
    reached = /float reached\(vec3 dir\) \{\s*return ([^;]+);/.exec(glsl)![1].replace('fromStar(dir)', 'away');
    shot = /if \(uFront < 3\.0\) \{([\s\S]*?)\n {4}\}\n/.exec(glsl)![1].replace('fromStar(d)', 'away').replace('reached(d)', reached);
  });
  afterEach(() => vi.unstubAllGlobals());

  /** How bright a part of the sky is at each fiftieth of a second. */
  const overTime = (glsl: string, colour: number[], away: number): number[] => {
    const look = blank();
    return Array.from({ length: Math.round(SHOT.endSec * 50) + 1 }, (_, i) => {
      openingLook(i / 50, look);
      return look.front < ALL_LIT ? luminance(runGlslColour(glsl, 'col', colour, { uFront: look.front, away })) : luminance(colour);
    });
  };

  it('dawns: nowhere does it come fast, and it settles slowly', () => {
    // The ring is a thin line that passes; this is about the light that stays.
    expect(shot).toMatch(/float ring = /);
    const broad = shot.replace(/float ring = [^;]+;/, 'float ring = 0.0;');
    for (const [name, colour] of Object.entries(SKY)) {
      for (const away of AWAY) {
        const light = overTime(broad, colour, away);
        for (let i = 5; i < light.length; i++) {
          const gain = light[i] - light[i - 5];
          // In a tenth of a second: a fifth of the light this part of the sky will have, and a little more in the star's glow.
          expect(gain, `${name}, ${away} from the star`).toBeLessThan(0.23 * luminance(colour) + (away < 0.5 ? 0.07 : 0.002));
          expect(gain, `${name}, ${away} from the star`).toBeGreaterThan(-0.03);
        }
      }
    }
  });

  it('flashes nowhere: the ring passes every part of the sky once, and nothing else turns back', () => {
    for (const [name, colour] of Object.entries(SKY)) {
      for (const away of AWAY) {
        // A change counts once it is a tenth of white, which is where a flash begins.
        let falls = 0;
        let high = 0;
        let low = 0;
        let falling = false;
        for (const l of overTime(shot, colour, away)) {
          if (falling) {
            low = Math.min(low, l);
            if (l > low + 0.1) [falling, high] = [false, l];
          } else {
            high = Math.max(high, l);
            if (l < high - 0.1) [falling, low, falls] = [true, l, falls + 1];
          }
        }
        expect(falls, `${name}, ${away} from the star`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('is all there before the shaders drop the shot, so its end cannot be seen', () => {
    const { front } = openingLook(SHOT.endSec - 0.02, blank());
    for (const colour of Object.values(SKY)) {
      for (const away of AWAY) {
        runGlslColour(shot, 'col', colour, { uFront: front, away }).forEach((c, i) => expect(c).toBeCloseTo(colour[i], 4));
      }
    }
  });
});

describe('the opening', () => {
  let paint: CabPaint;
  let reduced = false;
  let passthrough = false;
  let reach: 'near' | 'normal' = 'normal';

  beforeEach(() => {
    reduced = false;
    passthrough = false;
    reach = 'normal';
    stubPage();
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
  const open = (onComplete: () => void = () => undefined): PrologueWorld => {
    const place = new PlaceSession({
      gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(),
      comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera(),
    });
    const world = new PrologueWorld({ place, paint, getReach: () => reach, isReducedMotion: () => reduced, isPassthrough: () => passthrough, onComplete, pulseUiTap: () => undefined });
    expect(world.begin()).toBe(true);
    return world;
  };
  const mesh = (world: PrologueWorld, name: string) => world.activeScene!.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  const domeOf = (world: PrologueWorld) => world.activeScene!.getObjectByName('quest-cab-sky-dome') as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  it('starts dark and small with no atom in sight, and all of it is there five seconds later', () => {
    const world = open();
    const front = domeOf(world).material.uniforms.uFront;
    const crystal = mesh(world, 'quest-prologue-crystal');
    // Before its first step: it is drawn like this until the head's place is known, and on the frame that opens it from Home.
    expect(front.value).toBe(0);
    expect(crystal.scale.x).toBeLessThan(0.6);
    expect(crystal.material.color.r).toBeLessThan(0.3);
    expect(mesh(world, 'quest-prologue-card').material.opacity).toBe(0);
    expect(mesh(world, 'quest-prologue-glow').material.opacity).toBe(0);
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

  it.each(['Reduce Motion', 'passthrough'])('is at its end before its first step under %s, and still after it', (which) => {
    reduced = which === 'Reduce Motion';
    passthrough = !reduced;
    const world = open();
    for (let frame = 0; frame < 2; frame++) {
      expect(domeOf(world).material.uniforms.uFront.value).toBe(ALL_LIT);
      expect(mesh(world, 'quest-prologue-card').material.opacity).toBe(1);
      expect(mesh(world, 'quest-prologue-crystal').scale.x).toBe(1);
      // In passthrough the player's own room is the background, from the first frame on.
      let seen: THREE.Object3D | null = domeOf(world);
      while (seen?.visible) seen = seen.parent;
      expect(seen === null).toBe(!passthrough);
      world.step(idle);
    }
    world.exit();
  });

  it.each(['skip', 'next'] as const)('does nothing for a press on "%s" while its card is dark, and all of it once the card can be read', (id) => {
    const done = vi.fn();
    const world = open(done);
    const origin = new THREE.Vector3(idle.viewer.x, 1.2, idle.viewer.z);
    const point = (selecting: boolean) => {
      const direction = new THREE.Vector3().copy(world.buttonWorldCentre(id)! as THREE.Vector3).sub(origin).normalize();
      world.step({ ...idle, rays: [{ hand: 'right', origin, direction, selecting }], selectPressed: selecting });
      return world.hitTestTarget({ origin, direction });
    };
    world.step(idle);
    expect(point(false)).toBe(false);
    expect(point(true)).toBe(false);
    // Held until long after the card has come up, it is still the press from the dark.
    for (let t = 0; t < SHOT.waitSec + 2; t += 0.05) point(true);
    expect(done).not.toHaveBeenCalled();
    expect(world.beatIndex).toBe(0);
    expect(point(false)).toBe(true);
    point(true);
    expect(done).toHaveBeenCalledTimes(id === 'skip' ? 1 : 0);
    expect(world.beatIndex).toBe(id === 'next' ? 1 : 0);
    world.exit();
  });

  it.each([['A', 'confirmPressed'], ['B or Y', 'skipPressed']] as const)('is as deaf to %s while its card is dark', (_name, button) => {
    const done = vi.fn();
    const world = open(done);
    const press = (down: boolean) => world.step({ ...idle, [button]: down });
    press(false);
    // Pressed again and again in the dark, and the last time held until long after the card has come up.
    for (let i = 0; i < 4; i++) {
      press(true);
      press(false);
    }
    for (let t = 0; t < SHOT.waitSec + 2; t += 0.05) press(true);
    expect(done).not.toHaveBeenCalled();
    expect(world.beatIndex).toBe(0);
    press(false);
    press(true);
    expect(done).toHaveBeenCalledTimes(button === 'skipPressed' ? 1 : 0);
    expect(world.beatIndex).toBe(button === 'confirmPressed' ? 1 : 0);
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
