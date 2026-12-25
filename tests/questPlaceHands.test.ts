// The pilot's gloves outside the cab: on the player's hands in the opening and at Home.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CabControls } from '../src/quest/cockpit/cabControls';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { HOLD_SEAT } from '../src/quest/cockpit/gloveFingers';
import type { VrCabModelSet } from '../src/quest/cockpit/vrCabModels';
import { createPlaceHands, GLOVE_FADE_SEC } from '../src/quest/places/placeHands';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import { PrologueWorld, type PrologueHandPose, type PrologueStepContext } from '../src/quest/places/PrologueWorld';
import { decodeProp } from '../src/quest/stage/propAssets';

const file = (name: string) => {
  const b = readFileSync(new URL(`../src/quest/assets/vr/${name}.mlp`, import.meta.url));
  return decodeProp(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, name);
};
const glove = file('vr_cab_glove');
const models: VrCabModelSet = { glove, stick: file('vr_cab_stick'), lever: file('vr_cab_lever'), gloveTexture: null, stickTexture: null, leverTexture: null };

/** A hand at `at`, turned by `turn` from pointing straight ahead with its back up. */
function hand(at: THREE.Vector3, turn: THREE.Quaternion, held = false, tracked?: boolean): PrologueHandPose {
  const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(turn);
  return { pos: at, held, tracked, axes: { right: dir(1, 0, 0), up: dir(0, 1, 0), forward: dir(0, 0, -1) } };
}
const wrist = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, -0.4, 0.3));
const at = new THREE.Vector3(0.2, 1.1, -0.3);

describe('the gloves in the places', () => {
  it('are the cab\'s own gloves, posed as the cab poses them, a mirrored pair', () => {
    const paint = new CabPaint();
    const hands = createPlaceHands(paint, () => models, () => true);
    hands.step(1, hand(at, wrist), hand(at, wrist), false);
    const [left, right] = hands.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>[];

    const cab = new CabControls(paint.material('rubber', 0xffffff, { vertexColors: true }));
    cab.attachModels(models, paint);
    const axes = hand(at, wrist).axes!;
    const pose = { visible: true, snapped: false, alpha: 1, position: at, forward: axes.forward, up: axes.up };
    cab.updateGloves(pose, pose);
    for (const [mine, theirs] of [[left, cab.gloveDrive], [right, cab.gloveTool]] as const) {
      expect(mine.position.distanceTo(theirs.position)).toBeLessThan(1e-9);
      expect(mine.quaternion.angleTo(theirs.quaternion)).toBeLessThan(1e-6);
      expect(Array.from(mine.geometry.getAttribute('position').array)).toEqual(Array.from(theirs.geometry.getAttribute('position').array));
      // The flags that choose a shader program are the cab glove's, so it draws both.
      const m = mine.material;
      const c = theirs.material as THREE.MeshMatcapMaterial;
      expect([m.type, m.transparent, m.vertexColors, m.map !== null, m.fog, m.toneMapped, m.side, m.customProgramCacheKey()])
        .toEqual([c.type, c.transparent, c.vertexColors, true, c.fog, c.toneMapped, c.side, c.customProgramCacheKey()]);
    }
    left.geometry.computeBoundingBox();
    right.geometry.computeBoundingBox();
    expect(left.geometry.boundingBox!.min.x).toBeCloseTo(-right.geometry.boundingBox!.max.x, 6);
    hands.dispose();
    cab.dispose();
    paint.dispose();
  });

  it.each([[false, 'open'], [true, 'hold']] as const)('sit on a controller as in the cab, and in the palm of a bare hand (closed: %s)', (held, fingers) => {
    const paint = new CabPaint();
    const cab = new CabControls(paint.material('rubber', 0xffffff, { vertexColors: true }));
    cab.attachModels(models, paint);
    const axes = hand(at, wrist).axes!;
    for (const tracked of [false, true]) {
      const hands = createPlaceHands(paint, () => models, () => true);
      hands.step(1, hand(at, wrist, held, tracked), hand(at, wrist, held, tracked), false);
      const pose = { visible: true, snapped: false, alpha: 1, position: at, forward: axes.forward, up: axes.up, fingers, controller: !tracked };
      cab.updateGloves(pose, pose);
      for (const [mine, theirs] of [[hands.group.children[0], cab.gloveDrive], [hands.group.children[1], cab.gloveTool]]) {
        expect(mine.position.distanceTo(theirs.position)).toBeLessThan(1e-6);
        expect(mine.position.distanceTo(at)).toBeCloseTo(tracked ? 0 : HOLD_SEAT.length(), 5);
      }
      hands.dispose();
    }
    cab.dispose();
    paint.dispose();
  });

  it('come up over a fifth of a second, go the same way where the hand was last seen, and hide in passthrough', () => {
    const paint = new CabPaint();
    const hands = createPlaceHands(paint, () => models, () => true);
    const here = hand(at, wrist);
    hands.step(GLOVE_FADE_SEC / 2, here, null, false);
    const [left, right] = hands.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>[];
    expect(left.visible).toBe(true);
    expect(left.material.opacity).toBeCloseTo(0.5, 5);
    expect(right.visible).toBe(false);
    hands.step(GLOVE_FADE_SEC, here, null, false);
    expect(left.material.opacity).toBe(1);
    hands.step(GLOVE_FADE_SEC / 2, null, null, false);
    expect(left.visible).toBe(true);
    expect(left.position.distanceTo(at)).toBeLessThan(1e-9);
    hands.step(GLOVE_FADE_SEC, null, null, false);
    expect(left.visible).toBe(false);
    hands.step(1, here, here, true);
    expect(hands.group.visible).toBe(false);
    // In the opening's first moments they are as dark as the rest; anywhere else they have their own colours.
    hands.step(1, here, here, false, 0);
    expect(left.material.color.r).toBeLessThan(0.25);
    hands.step(1, here, here, false);
    expect(left.material.color.r).toBe(1);
    hands.step(0, here, here, false);
    expect(hands.group.visible).toBe(true);
    hands.dispose();
    paint.dispose();
  });

  it('wait for the model, then free what they made and nothing of the cab\'s', () => {
    const paint = new CabPaint();
    const made = (paint as unknown as { made: unknown[] }).made.length;
    let set: VrCabModelSet | null = null;
    const picture = new THREE.Texture();
    const hands = createPlaceHands(paint, () => set, () => false);
    hands.step(1, hand(at, wrist), null, false);
    expect(hands.group.children.length).toBe(0);
    set = { ...models, gloveTexture: picture };
    hands.step(1, hand(at, wrist), null, false);
    expect(hands.group.children.length).toBe(2);
    let freed = 0;
    let picturesFreed = 0;
    picture.addEventListener('dispose', () => picturesFreed++);
    for (const m of hands.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>[]) {
      expect(m.material.map).toBe(picture);
      m.geometry.addEventListener('dispose', () => freed++);
      m.material.addEventListener('dispose', () => freed++);
    }
    hands.dispose();
    expect([freed, picturesFreed]).toEqual([4, 0]);
    expect((paint as unknown as { made: unknown[] }).made.length).toBe(made);
    paint.dispose();
  });
});

describe('a held crystal and the glove', () => {
  const before = { document: (globalThis as { document?: unknown }).document, window: (globalThis as { window?: unknown }).window, fetch: globalThis.fetch };
  const noop = () => undefined;
  beforeAll(() => {
    const gradient = () => ({ addColorStop: noop });
    const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 14 }), createRadialGradient: gradient, createLinearGradient: gradient } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? noop, set: () => true });
    Object.assign(globalThis, {
      document: { createElement: () => ({ width: 896, height: 548, getContext: () => ctx }) },
      window: { innerWidth: 1280, innerHeight: 720 },
      fetch: vi.fn().mockResolvedValue({ ok: false, status: 404 }),
    });
  });
  afterAll(() => void Object.assign(globalThis, before));

  it('comes to rest past the fingertips, or on an open palm, and stays there as the hand moves', () => {
    vi.spyOn(console, 'warn').mockImplementation(noop);
    for (const [name, turn, along] of [
      ['reaching out', new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, 0)), new THREE.Vector3(0, 0, -1)],
      ['palm up', new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI)), new THREE.Vector3(0, -1, 0)],
    ] as const) {
      const paint = new CabPaint();
      const pw = new PrologueWorld({
        place: new PlaceSession({ gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(), comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera() }),
        paint, getReach: () => 'normal', isReducedMotion: () => false, isPassthrough: () => false, onComplete: noop, pulseUiTap: noop,
      });
      expect(pw.begin()).toBe(true);
      const step = (over: Partial<PrologueStepContext> = {}) => pw.step({ dt: 1 / 72, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0.6 }, rays: [], selectPressed: false, confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null, ...over });
      for (let i = 0; i < 20; i++) step();
      const c = pw.crystalWorldCentre()!;
      const palm = new THREE.Vector3(c.x, c.y, c.z);
      let last = palm.clone();
      const centre = () => { const p = pw.crystalWorldCentre()!; return new THREE.Vector3(p.x, p.y, p.z); };
      for (let i = 0; i < 90; i++) {
        step({ rightHand: hand(palm, turn, true) });
        // It glides there: no jump out of the hand.
        expect(centre().distanceTo(last), name).toBeLessThan(0.02);
        last = centre();
      }
      expect(pw.crystalHeldBy).toBe('right');
      const out = centre().sub(palm).applyQuaternion(turn.clone().invert());
      expect(out.clone().normalize().dot(along), name).toBeGreaterThan(0.999);
      expect(out.length(), name).toBeGreaterThan(0.1);
      const moved = palm.clone().add(new THREE.Vector3(0.1, 0.05, 0.02));
      step({ rightHand: hand(moved, turn, true) });
      expect(centre().sub(moved).applyQuaternion(turn.clone().invert()).distanceTo(out), name).toBeLessThan(1e-3);
      pw.exit();
      paint.dispose();
    }
    vi.restoreAllMocks();
  });

  it('stands as far from the glove on a controller as from a bare hand\'s', () => {
    vi.spyOn(console, 'warn').mockImplementation(noop);
    const out = [true, false].map((tracked) => {
      const { step, centre, close } = openWithCrystal(false);
      const palm = centre();
      step({ rightHand: hand(palm, ahead, true, tracked) }, 90);
      const from = centre().sub(palm);
      close();
      return tracked ? from : from.sub(HOLD_SEAT);
    });
    expect(out[1].distanceTo(out[0])).toBeLessThan(1e-3);
    vi.restoreAllMocks();
  });

  /** The opening with its crystal floating, a frame at a time. */
  const openWithCrystal = (reduced: boolean) => {
    const paint = new CabPaint();
    const pw = new PrologueWorld({
      place: new PlaceSession({ gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(), comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera() }),
      paint, getReach: () => 'normal', isReducedMotion: () => reduced, isPassthrough: () => false, onComplete: noop, pulseUiTap: noop,
    });
    expect(pw.begin()).toBe(true);
    const step = (over: Partial<PrologueStepContext> = {}, frames = 1) => {
      for (let i = 0; i < frames; i++) pw.step({ dt: 1 / 72, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: false, confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null, ...over });
    };
    const centre = () => { const p = pw.crystalWorldCentre()!; return new THREE.Vector3(p.x, p.y, p.z); };
    step({}, 20);
    return { pw, step, centre, close: () => { pw.exit(); paint.dispose(); } };
  };
  const ahead = new THREE.Quaternion();

  it('holds still while the other hand is at it, and goes on to its place when that hand leaves', () => {
    vi.spyOn(console, 'warn').mockImplementation(noop);
    for (const reduced of [false, true]) {
      const { pw, step, centre, close } = openWithCrystal(reduced);
      const palm = centre();
      const rightHand = hand(palm, ahead, true);
      step({ rightHand }, 4);
      const seen = centre();
      step({ rightHand, leftHand: hand(seen, ahead) }, 80);
      expect(centre().distanceTo(seen), `reduced ${reduced}`).toBeLessThan(0.02);
      expect(pw.crystalHeldBy).toBe('right');
      step({ rightHand, leftHand: hand(seen.clone().add(new THREE.Vector3(-0.4, 0, 0)), ahead) }, 60);
      expect(centre().distanceTo(palm), `reduced ${reduced}`).toBeGreaterThan(0.1);
      close();
    }
    vi.restoreAllMocks();
  });

  it.each([false, true])('turns with the wrist at once (Reduce Motion: %s)', (reduced) => {
    vi.spyOn(console, 'warn').mockImplementation(noop);
    const { pw, step, centre, close } = openWithCrystal(reduced);
    const palm = centre();
    step({ rightHand: hand(palm, ahead, true) }, 60);
    const out = centre().sub(palm);
    const rods = pw.activeScene!.getObjectByName('quest-prologue-crystal')!;
    const was = rods.quaternion.clone();
    step({ rightHand: hand(palm, wrist, true) });
    expect(centre().sub(palm).distanceTo(out.applyQuaternion(wrist))).toBeLessThan(1e-3);
    expect(rods.quaternion.angleTo(wrist.clone().multiply(was))).toBeLessThan(1e-3);
    close();
    vi.restoreAllMocks();
  });

  it('passes to a hand that closes where the crystal was seen, just after it was taken and once it is at rest', () => {
    vi.spyOn(console, 'warn').mockImplementation(noop);
    for (const heldFrames of [1, 90]) {
      const { pw, step, centre, close } = openWithCrystal(false);
      const rightHand = hand(centre(), ahead, true);
      step({ rightHand }, heldFrames);
      const seen = centre();
      // The other hand takes a second to close on it.
      step({ rightHand, leftHand: hand(seen, ahead) }, 72);
      const before = centre();
      step({ rightHand, leftHand: hand(seen, ahead, true) });
      expect(pw.crystalHeldBy, `held ${heldFrames} frames`).toBe('left');
      expect(centre().distanceTo(before)).toBeLessThan(1e-3);
      close();
    }
    vi.restoreAllMocks();
  });
});
