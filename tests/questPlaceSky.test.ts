// The sky round Home and the opening: fetched ahead, there in the first frame, and let go again.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OverlayController, OverlayControllerDeps } from '../src/quest/panel/overlayController';
import type { HomeWorld as HomeWorldType } from '../src/quest/places/HomeWorld';

type PlaceSkyModule = typeof import('../src/quest/places/placeSky');
type Face = { url: string; close: ReturnType<typeof vi.fn> };

let asked: string[] = [];
let faces: Face[] = [];
let places: PlaceSkyModule;
/** Pictures arrive at once, or after `holdPictures` when the test lets them. */
let held: Promise<void> = Promise.resolve();
let arrive: () => void = () => undefined;
const holdPictures = () => {
  held = new Promise((r) => (arrive = r));
};

beforeEach(async () => {
  asked = [];
  faces = [];
  held = Promise.resolve();
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy({}, { get: (_t, name) => (String(name).startsWith('create') ? () => gradient : name === 'measureText' ? (s: string) => ({ width: s.length * 14 }) : () => undefined), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) });
  vi.stubGlobal('fetch', async (url: string) => {
    // Home's models are not what this is about: they never come.
    if (!url.includes('/sky/')) return new Promise(() => undefined);
    asked.push(url);
    return { ok: true, arrayBuffer: async () => Object.assign(new ArrayBuffer(4), { url }) };
  });
  vi.stubGlobal('Blob', class { readonly url: string; constructor(parts: Array<{ url: string }>) { this.url = parts[0].url; } });
  vi.stubGlobal('createImageBitmap', async (blob: { url: string }) => {
    await held;
    const face = { url: blob.url, width: 1024, height: 1024, close: vi.fn() };
    faces.push(face);
    return face;
  });
  // The decoder is chosen, and the one kept sky made, when the module loads.
  vi.resetModules();
  places = await import('../src/quest/places/placeSky');
});
afterEach(() => vi.unstubAllGlobals());

/** How much of the painted sky the dome in this group shows. */
const shows = (group: THREE.Group): number => {
  const dome = group.children.find((c) => c.name === 'quest-cab-sky-dome') as unknown as { material: THREE.ShaderMaterial };
  return dome.material.uniforms.uSkyMix.value as number;
};

/** Lets everything that has arrived be worked through. */
const settle = () => new Promise((r) => setTimeout(r, 0));

/** The real card controller and Home's sky, wired as main.ts wires them. */
async function inCity() {
  const [{ HomeSky }, { OverlayController }] = await Promise.all([import('../src/quest/places/skyVeil'), import('../src/quest/panel/overlayController')]);
  const upload = vi.fn();
  const quiet = () => undefined;
  const at = { city: true, presenting: true };
  const deps = { card: new Proxy({}, { get: () => quiet }), onStateChange: () => homeSky.sync(), rebuildVictoryModel: () => ({ buttons: [], moreButtons: [] }), isInSanctuary: () => true };
  const overlay: OverlayController = new OverlayController(new Proxy(deps, { get: (t, name) => t[name as keyof typeof t] ?? quiet }) as unknown as OverlayControllerDeps);
  const homeSky = new HomeSky({ card: () => overlay.mode, presenting: () => at.presenting, inCity: () => at.city, upload });
  return { overlay, homeSky, upload, at };
}

describe('a place\'s painted sky', () => {
  it('is whole in the first frame when it was fetched ahead, and is not asked for twice', async () => {
    const done = places.readyPlaceSky('prologue');
    expect(places.placeSkySettled()).toBe(false);
    expect(places.placeSkyPicture()).toBeNull();
    await done;
    expect(places.placeSkySettled()).toBe(true);
    expect(places.placeSkyPicture()).toHaveProperty('isCubeTexture', true);
    expect(asked).toHaveLength(6);
    const sky = places.createPlaceSky('prologue');
    expect(shows(sky.group)).toBe(1);
    expect(asked).toHaveLength(6);
    expect(asked.every((u) => u.includes('/prologue/'))).toBe(true);
  });

  it('comes up softly when it was not', async () => {
    const sky = places.createPlaceSky('home');
    expect(shows(sky.group)).toBe(0);
    await places.readyPlaceSky('home');
    sky.update(1, false);
    expect(shows(sky.group)).toBe(0);
    sky.update(1.6, false);
    expect(shows(sky.group)).toBeGreaterThan(0.3);
    expect(shows(sky.group)).toBeLessThan(0.7);
    sky.update(3, false);
    expect(shows(sky.group)).toBe(1);
  });

  it('is put on the GPU behind Pause, kept while a card is open, and let go when the card closes', async () => {
    const { overlay, upload } = await inCity();

    overlay.openPause();
    await places.readyPlaceSky('home');
    await settle();
    const picture = places.placeSkyPicture()!;
    expect(upload.mock.calls).toEqual([[picture]]);
    const freed = vi.fn();
    picture.addEventListener('dispose', freed);
    overlay.openSettings(0.25, false, 'pause');
    expect(freed).not.toHaveBeenCalled();
    overlay.close();
    expect(freed).toHaveBeenCalledTimes(1);
    expect(faces.every((f) => f.close.mock.calls.length === 1)).toBe(true);
    expect(places.placeSkyPicture()).toBeNull();
    expect(places.placeSkySettled()).toBe(true);

    // Closed before the pictures are there: they are let go as they come, and nothing is uploaded.
    holdPictures();
    overlay.openPause();
    overlay.close();
    arrive();
    await settle();
    expect(faces).toHaveLength(12);
    expect(faces.every((f) => f.close.mock.calls.length === 1)).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('goes with the player from the report to Home, and is let go when Home does not open', async () => {
    const { overlay, homeSky, at } = await inCity();
    overlay.enterSanctuary();
    await places.readyPlaceSky('home');
    const picture = places.placeSkyPicture()!;
    const freed = vi.fn();
    picture.addEventListener('dispose', freed);
    let shown = 0;
    // As main.ts opens Home: leaving the ending closes its card first.
    const opened = homeSky.whileOpening(() => {
      overlay.exitSanctuary();
      expect(overlay.mode).toBe('none');
      shown = shows(places.createPlaceSky('home').group);
      at.city = false;
      return true;
    });
    expect(opened).toBe(true);
    expect(shown).toBe(1);
    expect(freed).not.toHaveBeenCalled();
    expect(asked).toHaveLength(6);
    overlay.close();
    expect(freed).not.toHaveBeenCalled();

    at.city = true;
    expect(homeSky.whileOpening(() => false)).toBe(false);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(() => homeSky.whileOpening(() => { throw new Error('no rig'); })).toThrow('no rig');
    overlay.openPause();
    await places.readyPlaceSky('home');
    overlay.close();
    expect(places.placeSkyPicture()).toBeNull();
  });

  it('is let go when VR ends or the city starts again with a card open', async () => {
    const { overlay, homeSky, at } = await inCity();
    // What main.ts calls after each of the two: neither tells of the card it drops.
    for (const drop of [() => { at.presenting = false; overlay.onSessionEnd(false); }, () => overlay.reset()]) {
      at.presenting = true;
      overlay.openPause();
      await places.readyPlaceSky('home');
      expect(places.placeSkyPicture()).not.toBeNull();
      drop();
      homeSky.sync();
      expect(places.placeSkyPicture()).toBeNull();
    }
    // Before the first session its place's sky is fetched ahead, and a city that is mounted then leaves it.
    at.city = false;
    await places.readyPlaceSky('prologue');
    overlay.reset();
    homeSky.sync();
    expect(places.placeSkyPicture()!.name).toContain('prologue');
  });

  it('is asked for by main.ts at each of those moments, and the first session\'s own only before a session', () => {
    const main = readFileSync(join(__dirname, '../src/quest/main.ts'), 'utf8');
    expect(main).toMatch(/onStateChange: \(\) => \{\s*syncPause\(\);\s*homeSky\.sync\(\);/);
    expect(main).toMatch(/overlay\.onSessionEnd\(abortedTransition\);\s*homeSky\.sync\(\);/);
    expect(main).toMatch(/overlay\.reset\(\);\s*homeSky\.sync\(\);/);
    expect(main).toMatch(/homeSky\.whileOpening\(\(\) => \{\s*if \(finaleSession\.stage !== 'idle'\) finaleSession\.exit\(\);[^}]*return homeWorld\.begin\(/);
    // An erase in another tab forgets the first session while one runs: the open place keeps its own sky.
    expect(main.match(/readyPlaceSky\(/g)).toHaveLength(1);
    expect(main).toMatch(/const place = enteredVrOnce \|\| presenting \? null : firstPlace\(\);/);
    expect(main).toContain('inCity: () => (enteredVrOnce || (renderer.xr.isPresenting && !state.starting)) && !homeWorld.isActive && !prologueWorld.isActive,');
  });

  it.each(['home', 'prologue'] as const)('has no drawn moon over the painted %s', (place) => {
    const sky = places.createPlaceSky(place);
    const art = sky.group.children.find((c) => c.name === 'quest-cab-sky-art') as unknown as { material: THREE.ShaderMaterial };
    expect(art.material.uniforms.uMoonShows.value).toBe(0);
  });

  it('hangs stardust near the player in the opening alone, clear of the star and behind the card', () => {
    // What the prewarm draws is what is on the GPU before anyone looks.
    const warmed = places.placeSkyStandIns().map((o) => (o as THREE.Points).geometry);
    const starsOf = (place: 'home' | 'prologue'): THREE.Vector3[] => {
      const { geometry } = places.createPlaceSky(place).group.children.find((c) => c.name === 'quest-cab-sky-stars') as THREE.Points;
      expect(warmed).toContain(geometry);
      const p = geometry.getAttribute('position');
      return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i));
    };
    const { STARDUST } = places;
    const opening = starsOf('prologue');
    const dust = opening.filter((v) => v.length() < 30);
    expect(dust).toHaveLength(STARDUST.count);
    const star = new THREE.Vector3(0, 0.5736, -0.8192);
    for (const v of dust) {
      // The story card is 0.72 m away; the farthest corner of it 0.85.
      expect(v.length()).toBeGreaterThanOrEqual(STARDUST.nearM - 1e-4);
      expect(v.length()).toBeLessThanOrEqual(STARDUST.farM + 1e-4);
      // The star's disc is 5.4 degrees in radius; a mote drifts 7 cm each way along each axis at most.
      const drift = Math.asin((0.07 * Math.sqrt(3)) / v.length());
      expect(THREE.MathUtils.radToDeg(v.angleTo(star) - drift)).toBeGreaterThan(5.4);
    }
    // Most of it is where the player looks, and it is spread over all distances.
    expect(dust.filter((v) => v.z < 0).length).toBeGreaterThan(dust.length * 0.6);
    expect(dust.filter((v) => v.length() < 3).length).toBeGreaterThan(dust.length * 0.25);
    expect(dust.filter((v) => v.length() > 5).length).toBeGreaterThan(dust.length * 0.15);
    const home = starsOf('home');
    expect(home.every((v) => Math.abs(v.length() - 38) < 0.01)).toBe(true);
    // Pulled along its own line of sight, so the picture is the same from the middle of the room.
    home.forEach((v, i) => expect(v.angleTo(opening[i])).toBeLessThan(1e-3));
  });
});

describe('Home when nothing led there, as after the opening', () => {
  const FRAME = 1 / 72;
  const open = async (passthrough = false) => {
    const [{ HomeWorld }, { PlaceSession }, { RecenterFade }, { skyOnOpening }, { CabPaint }, { createDefaultSave }] = await Promise.all([
      import('../src/quest/places/HomeWorld'), import('../src/quest/places/PlaceSession'), import('../src/quest/sessionLife'),
      import('../src/quest/places/skyVeil'), import('../src/quest/cockpit/cabMaterials'), import('../src/engine/persistence/SaveSystem'),
    ]);
    const quiet = () => undefined;
    const paint = new CabPaint();
    const travel = vi.fn();
    const home = new HomeWorld({
      place: new PlaceSession({ gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(), comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera() }),
      paint, getSave: () => createDefaultSave(1_700_000_000_000), getFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'], getReach: () => 'normal',
      isReducedMotion: () => false, isPassthrough: () => passthrough, onTravel: travel, onOpenSettings: quiet, onOpenResults: quiet, onContinue: quiet, onReplayIntro: quiet, pulseUiTap: quiet,
    });
    const veil = new RecenterFade();
    /** How dark it was each time a picture went to the GPU. */
    const uploadedAt: number[] = [];
    expect(home.begin({ hasUnfinishedRun: false })).toBe(true);
    skyOnOpening('home', home, veil, () => uploadedAt.push(veil.level));
    const ray = { origin: { x: 0, y: 1.2, z: 0 }, direction: { x: 0, y: 1, z: 0 } } as Parameters<HomeWorldType['step']>[0]['rays'][number];
    /** One frame as main.ts runs it: Home steps, then the veil stays closed or lifts. Returns how dark it is. */
    const frame = (pressA = false): number => {
      home.step({ dt: FRAME, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [ray], actionRay: pressA ? ray : null, selectPressed: false, confirmPressed: pressA, handTips: [], stickX: 0 });
      return veil.frame(FRAME, !home.awaitsSky);
    };
    const painted = () => (home.activeScene!.getObjectByName('quest-cab-sky-dome') as unknown as { material: THREE.ShaderMaterial }).material.uniforms.uSkyMix.value as number;
    return { frame, painted, travel, uploadedAt, close: () => { home.exit(); paint.dispose(); } };
  };

  it('stays dark until its sky is there, takes it to the GPU behind the dark, and then shows all of it', async () => {
    holdPictures();
    const { frame, painted, travel, uploadedAt, close } = await open();
    // A press in the dark does nothing, however often.
    for (let i = 0; i < 40; i++) expect(frame(i % 4 < 2)).toBe(1);
    expect(travel).not.toHaveBeenCalled();
    arrive();
    await places.readyPlaceSky('home');
    await settle();
    expect(uploadedAt).toEqual([1]);
    let frames = 0;
    for (let dark = 1; dark > 0 && frames < 60; frames++) {
      dark = frame();
      if (dark < 1) expect(painted()).toBe(1);
    }
    expect(frames * FRAME).toBeLessThan(0.3);
    frame(true);
    expect(travel).toHaveBeenCalledTimes(1);
    close();
  });

  it('is not kept dark for long by a sky that does not come, which fades in when it does', async () => {
    holdPictures();
    const { frame, painted, close } = await open();
    let sec = 0;
    while (frame() === 1 && sec < 10) sec += FRAME;
    expect(sec).toBeGreaterThan(1.4);
    expect(sec).toBeLessThan(1.6);
    expect(painted()).toBe(0);
    arrive();
    await places.readyPlaceSky('home');
    for (let t = 0; t < 0.6; t += FRAME) frame();
    expect(painted()).toBeGreaterThan(0.3);
    expect(painted()).toBeLessThan(0.7);
    close();
  });

  it('is never dark when its sky was fetched ahead, or in passthrough, which shows none', async () => {
    holdPictures();
    const room = await open(true);
    expect(room.frame()).toBe(0);
    room.close();
    arrive();
    await places.readyPlaceSky('home');
    const { frame, painted, uploadedAt, close } = await open();
    expect(frame()).toBe(0);
    expect(painted()).toBe(1);
    expect(uploadedAt).toEqual([]);
    close();
  });
});

describe('the opening, replayed from Home, when its sky was let go', () => {
  const FRAME = 1 / 72;
  const open = async (reduced: boolean) => {
    const [{ PrologueWorld }, { PlaceSession }, { RecenterFade }, { skyOnOpening }, { CabPaint }] = await Promise.all([
      import('../src/quest/places/PrologueWorld'), import('../src/quest/places/PlaceSession'), import('../src/quest/sessionLife'),
      import('../src/quest/places/skyVeil'), import('../src/quest/cockpit/cabMaterials'),
    ]);
    const paint = new CabPaint();
    const done = vi.fn();
    const intro = new PrologueWorld({
      place: new PlaceSession({ gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(), comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera() }),
      paint, getReach: () => 'normal', isReducedMotion: () => reduced, isPassthrough: () => false, onComplete: done, pulseUiTap: () => undefined,
    });
    const veil = new RecenterFade();
    const uploadedAt: number[] = [];
    expect(intro.begin()).toBe(true);
    skyOnOpening('prologue', intro, veil, () => uploadedAt.push(veil.level));
    const uniforms = (intro.activeScene!.getObjectByName('quest-cab-sky-dome') as unknown as { material: THREE.ShaderMaterial }).material.uniforms;
    const eye = new THREE.Vector3(0, 1.45, 0);
    /** One frame as main.ts runs it, pointing at Skip, with the trigger or with B. Returns how dark the veil is. */
    const frame = (selecting = false, pressB = false): number => {
      const direction = new THREE.Vector3().copy(intro.buttonWorldCentre('skip')! as THREE.Vector3).sub(eye).normalize();
      intro.step({ dt: FRAME, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [{ hand: 'right', origin: eye, direction, selecting }], selectPressed: selecting, confirmPressed: false, skipPressed: pressB, handTips: [], leftHand: null, rightHand: null });
      return veil.frame(FRAME, !intro.awaitsSky);
    };
    return { frame, uniforms, done, uploadedAt, close: () => { intro.exit(); paint.dispose(); } };
  };

  it('stays dark under Reduce Motion until its sky is there, and then shows all of it', async () => {
    holdPictures();
    const { frame, uniforms, done, uploadedAt, close } = await open(true);
    for (let i = 0; i < 40; i++) expect(frame(i % 4 < 2, i % 4 === 1)).toBe(1);
    expect(done).not.toHaveBeenCalled();
    arrive();
    await places.readyPlaceSky('prologue');
    await settle();
    expect(uploadedAt).toEqual([1]);
    let frames = 0;
    for (let dark = 1; dark > 0 && frames < 60; frames++) {
      dark = frame();
      if (dark < 1) expect(uniforms.uSkyMix.value).toBe(1);
    }
    expect(frames * FRAME).toBeLessThan(0.3);
    frame(true);
    expect(done).toHaveBeenCalledTimes(1);
    close();
  });

  it('is not kept dark for longer than a second and a half', async () => {
    holdPictures();
    const { frame, close } = await open(true);
    let sec = 0;
    while (frame() === 1 && sec < 10) sec += FRAME;
    expect(sec).toBeGreaterThan(1.4);
    expect(sec).toBeLessThan(1.6);
    close();
    arrive();
  });

  it('needs no veil otherwise: the shot itself starts dark, and waits for the sky', async () => {
    holdPictures();
    const { frame, uniforms, close } = await open(false);
    for (let i = 0; i < 70; i++) {
      expect(frame()).toBe(0);
      expect(uniforms.uFront.value).toBe(0);
    }
    arrive();
    await places.readyPlaceSky('prologue');
    for (let i = 0; i < 72; i++) frame();
    expect(uniforms.uFront.value).toBeGreaterThan(0.1);
    expect(uniforms.uSkyMix.value).toBe(1);
    close();
  });
});
