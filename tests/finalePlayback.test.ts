import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cityArtForHost } from '../src/config/citySkylines';
import {
  ENDING_TIMES,
  FINALE_EFFECT_VOICES,
  FINALE_HOST_IDS,
  FINALE_TIMES,
  checksumFinishes,
  type FinaleNote,
} from '../src/config/cityFinale';
import { EARTH_BACKDROP_RADIUS, PROBE_RADIUS, ZOOM_TRANSITION_SEC } from '../src/config/gameConfig';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { FinaleStage3D } from '../src/engine/render/FinaleStage3D';
import { SceneManager, cameraGlide01, diveProgress01 } from '../src/engine/render/SceneManager';
import { groundUnder } from '../src/engine/physics/CollisionSystem';
import { fovDeg, isPortrait, stageCamera, fitHydraFrame } from '../src/engine/render/brushCamera';
import { getCartridgeById } from '../src/worlds/worldRegistry';
import { CityFinaleOverlay, FinaleSoundtrack, finaleScore, holdModalFocus } from '../src/ui/CityFinaleOverlay';

const plans = FINALE_HOST_IDS.map((h) => cityArtForHost(h)!.finale!);
const CITY: number = FINALE_TIMES.end;
const TOTAL: number = CITY + ENDING_TIMES.end;
const g = globalThis as Record<string, unknown>;

type Call = ['city' | 'ending' | null, number];

function soundtrack(city: boolean, ending: boolean, cityLength = CITY, total = TOTAL) {
  const calls: Call[] = [];
  const st = new FinaleSoundtrack(cityLength, total, { city, ending }, (part, offset) => calls.push([part, offset]));
  return { st, calls };
}

const COMBOS = [
  [true, true],
  [true, false],
  [false, true],
  [false, false],
] as const;

describe('M15: the city hands over to the ending by the show clock, whatever songs are ready', () => {
  for (const [city, ending] of COMBOS) {
    const name = `city song ${city ? 'ready' : 'missing'}, ending song ${ending ? 'ready' : 'missing'}`;

    it(`${name}: natural hand-over, once`, () => {
      const { st, calls } = soundtrack(city, ending);
      st.begin();
      for (let t = 0; t < CITY; t += 1 / 60) st.update(t);
      expect(st.playing()).toBe(city ? 'city' : null);
      for (let t = CITY; t < TOTAL; t += 1 / 60) st.update(t);
      expect(st.playing()).toBe(ending ? 'ending' : null);
      const starts = calls.filter(([p]) => p !== null);
      expect(starts.filter(([p]) => p === 'city')).toHaveLength(city ? 1 : 0);
      expect(starts.filter(([p]) => p === 'ending')).toHaveLength(ending ? 1 : 0);
      // the city's song never runs on under the ending
      if (city) expect(calls.findIndex(([p]) => p === null || p === 'ending')).toBeGreaterThan(0);
      st.stop();
      expect(st.playing()).toBe(null);
    });

    it(`${name}: Skip in the city part starts the ending once, and the clock then crossing 30 s does not again`, () => {
      const { st, calls } = soundtrack(city, ending);
      st.begin();
      st.update(5);
      st.beginEnding(0);
      st.update(CITY + 0.01);
      st.update(CITY + 10);
      st.beginEnding(3);
      expect(calls.filter(([p]) => p === 'ending')).toEqual(ending ? [['ending', 0]] : []);
      expect(st.playing()).toBe(ending ? 'ending' : null);
    });

    it(`${name}: a late frame across the boundary seeks into the ending`, () => {
      const { st, calls } = soundtrack(city, ending);
      st.begin();
      st.update(29.5);
      st.update(31.25);
      expect(calls.filter(([p]) => p === 'ending')).toEqual(ending ? [['ending', 1.25]] : []);
    });

    it(`${name}: synth instruments go silent only under a song that is ready`, () => {
      const finishes = checksumFinishes(4);
      const notes = finaleScore({ plan: plans[4], worldIndex: 4 }, { plans, allGold: false }, finishes, false, { city, ending });
      const melodic = (n: FinaleNote) => !FINALE_EFFECT_VOICES.includes(n.voice);
      const cityNotes = notes.filter((n) => n.t < CITY);
      const endingNotes = notes.filter((n) => n.t >= CITY);
      expect(cityNotes.some(melodic)).toBe(!city);
      const underEndingSong = endingNotes.filter((n) => n.t < CITY + ENDING_TIMES.songEnd);
      expect(underEndingSong.some(melodic)).toBe(!ending);
      // the lullaby under the long hug plays either way: the ending's song is written to end where it starts
      expect(endingNotes.some((n) => n.t >= CITY + ENDING_TIMES.songEnd && melodic(n))).toBe(true);
      // effects play either way, so neither part is ever silent
      expect(cityNotes.length).toBeGreaterThan(0);
      expect(endingNotes.length).toBeGreaterThan(0);
      expect(Math.max(...notes.map((n) => n.t))).toBeLessThan(TOTAL);
    });
  }

  it('the ending replay alone starts its own song, and a single city never reaches for the ending', () => {
    const replay = soundtrack(false, true, 0, ENDING_TIMES.end);
    replay.st.begin();
    replay.st.update(40);
    expect(replay.calls).toEqual([['ending', 0]]);
    const single = soundtrack(true, true, CITY, CITY);
    single.st.begin();
    single.st.update(29.99);
    single.st.beginEnding(0);
    expect(single.calls).toEqual([['city', 0]]);
  });

  it('Skip in the opening flight, before the city song began: an ending without a song gives the game music back', () => {
    // The show began silent for the city's song; nothing had started yet, so nothing told the game to come back.
    const early = soundtrack(true, false);
    early.st.beginEnding(0);
    early.st.update(CITY + 1);
    expect(early.calls).toEqual([[null, 0]]);
    expect(early.st.playing()).toBe(null);
  });
});

/** Just enough of an element tree for the modal: parents, children, inert, focus. */
class FakeEl {
  inert = false;
  focused = 0;
  isConnected = true;
  id = '';
  readonly children: FakeEl[] = [];
  parentElement: FakeEl | null = null;
  constructor(readonly tagName: string) {}
  add(...kids: FakeEl[]): this {
    for (const k of kids) {
      k.parentElement = this;
      this.children.push(k);
    }
    return this;
  }
  focus(): void {
    this.focused++;
  }
}

describe('the opening card gives the browser a turn between setup and playback', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // The no-WebGL path uses the same timers, clock and soundtrack as the 3D show.
  function mount() {
    vi.useFakeTimers();
    const prepare = vi.fn(() => ({}));
    const track = vi.fn();
    const frame = vi.fn(() => 1);
    const done = vi.fn();
    const shell = Object.assign(new EventTarget(), {
      setAttribute() {}, prepend() {}, remove() {}, querySelectorAll: () => [],
      querySelector: (s: string) => s === '.finale-canvas2d' ? { getContext: prepare } : null,
    });
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} });
    vi.stubGlobal('document', Object.assign(new EventTarget(), {
      createElement: () => shell, visibilityState: 'visible',
    }));
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('requestAnimationFrame', frame);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const overlay = new CityFinaleOverlay({
      kind: 'city', worldIndex: 0, reducedMotion: true, finishes: [], onNotes() {}, onDone: done,
      hasTrack: () => true, onTrack: track,
    });
    overlay.mount({ appendChild() {} } as unknown as HTMLElement);
    return { overlay, prepare, track, frame, done };
  }

  it('lets the card fade in, then prepares without starting Skip, the song or the clock early', () => {
    const { overlay, prepare, track, frame, done } = mount();
    vi.advanceTimersByTime(240);
    expect(prepare).not.toHaveBeenCalled();
    vi.advanceTimersByTime(59);
    expect(prepare).toHaveBeenCalledOnce();
    overlay.handleBackPress();
    expect(done).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    expect(frame).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(track.mock.calls).toEqual([['city', 0]]);
    expect(frame).toHaveBeenCalledOnce();
    overlay.dispose();
  });

  it.each([50, 280])('can leave the card at %i ms without starting a discarded show', (ms) => {
    const { overlay, frame, track } = mount();
    vi.advanceTimersByTime(ms);
    overlay.dispose();
    vi.runAllTimers();
    expect(frame).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it.each([50, 280])('a test seek at %i ms completes setup once and holds the requested pose', (ms) => {
    const { overlay, prepare, track, frame } = mount();
    vi.advanceTimersByTime(ms);
    overlay.seekForTesting(11);
    vi.advanceTimersByTime(2000);
    expect(prepare).toHaveBeenCalledOnce();
    expect(frame).toHaveBeenCalledOnce();
    expect(track.mock.calls).toEqual([['city', 0]]);
    expect((overlay as unknown as { elapsed(): number }).elapsed()).toBe(11);
    overlay.dispose();
  });

  it('respects an Android pause arriving after preparation and before playback', () => {
    const { overlay, prepare, track } = mount();
    vi.advanceTimersByTime(280);
    expect(prepare).toHaveBeenCalledOnce();
    overlay.setAppAway(true);
    vi.advanceTimersByTime(5000);
    expect(track).not.toHaveBeenCalled();
    overlay.setAppAway(false);
    expect((overlay as unknown as { elapsed(): number }).elapsed()).toBe(0);
    overlay.dispose();
  });
});

describe('M17: the ending replay holds keyboard focus until it ends', () => {
  function page() {
    const html = new FakeEl('HTML');
    const head = new FakeEl('HEAD');
    const body = new FakeEl('BODY');
    const app = new FakeEl('DIV');
    const canvas = new FakeEl('CANVAS');
    const uiRoot = new FakeEl('DIV');
    const brush = new FakeEl('BUTTON');
    const molarBtn = new FakeEl('BUTTON');
    const script = new FakeEl('SCRIPT');
    const shell = new FakeEl('DIV');
    const skip = new FakeEl('BUTTON');
    html.add(head, body);
    uiRoot.add(brush, molarBtn);
    app.add(canvas, uiRoot);
    shell.add(skip);
    body.add(app, script, shell); // the replay is mounted on <body>, over Home
    return { html, head, body, app, uiRoot, brush, molarBtn, script, shell, skip };
  }
  const asEl = (e: FakeEl) => e as unknown as HTMLElement;

  it('makes Home inert, focuses the show, and gives focus back to the Starlight Sparkle button after', () => {
    const p = page();
    const release = holdModalFocus(asEl(p.shell), asEl(p.molarBtn));
    expect(p.app.inert).toBe(true); // Home, its brush button and the 3D canvas are out of reach
    expect(p.shell.inert).toBe(false);
    expect(p.skip.inert).toBe(false);
    expect(p.head.inert).toBe(false); // nothing above <body> is touched
    expect(p.script.inert).toBe(false);
    expect(p.shell.focused).toBe(1);
    release();
    expect(p.app.inert).toBe(false);
    expect(p.molarBtn.focused).toBe(1);
    release(); // Skip, the end and a dispose may all call it: it undoes once
    expect(p.molarBtn.focused).toBe(1);
  });

  it('leaves alone what was inert already, and skips a trigger that has gone', () => {
    const p = page();
    const other = new FakeEl('DIV');
    other.inert = true;
    p.body.add(other);
    const release = holdModalFocus(asEl(p.shell), asEl(p.molarBtn));
    p.molarBtn.isConnected = false; // the menu redrew meanwhile (no id to find it again by)
    release();
    expect(other.inert).toBe(true);
    expect(p.molarBtn.focused).toBe(0);
  });

  it('for a city finale inside the game screen, walks up and inerts the canvas beside it', () => {
    const p = page();
    p.body.children.splice(p.body.children.indexOf(p.shell), 1);
    p.uiRoot.children.length = 0;
    p.uiRoot.add(p.shell);
    const release = holdModalFocus(asEl(p.shell), null);
    expect(p.app.children[0].inert).toBe(true); // the canvas
    expect(p.uiRoot.inert).toBe(false);
    expect(p.app.inert).toBe(false);
    release();
    expect(p.app.children[0].inert).toBe(false);
  });
});

describe('L08: the wormhole meshes are disposed with the 3D finale', () => {
  it('disposes the Clean and Polished accent teeth exactly once', () => {
    const porcelain = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 4);
    const accent = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 4);
    const disposed = { porcelain: 0, accent: 0 };
    porcelain.addEventListener('dispose', () => disposed.porcelain++);
    accent.addEventListener('dispose', () => disposed.accent++);
    const noop = { dispose() {} };
    const stage = Object.assign(Object.create(FinaleStage3D.prototype), {
      disposed: false,
      reliefs: new Map(),
      disposables: [],
      sparks: noop,
      streaks: noop,
      glow: noop,
      beads: noop,
      mountain: new THREE.Group(),
      wormholePorcelain: porcelain,
      wormholeAccent: accent,
      envTarget: null,
      env: null,
      renderer: null,
    }) as FinaleStage3D;
    stage.dispose();
    stage.dispose();
    expect(disposed).toEqual({ porcelain: 1, accent: 1 });
  });
});

describe('M10: Reduce Motion follows the system, live', () => {
  const saved = { window: g.window, localStorage: g.localStorage };
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete g[k];
      else g[k] = v;
    }
  });

  function fakeSystem(reduce: boolean) {
    const listeners: ((e: { matches: boolean }) => void)[] = [];
    const mq = {
      matches: reduce,
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.push(fn),
    };
    g.window = { matchMedia: () => mq };
    return {
      set(next: boolean) {
        mq.matches = next;
        for (const fn of listeners) fn({ matches: next });
      },
      listeners,
    };
  }
  function store(value: string | null) {
    g.localStorage = { getItem: () => value, setItem: () => undefined };
  }

  it('starts on when the system asks, even if the in-app switch was saved off', () => {
    fakeSystem(true);
    store('0');
    expect(SceneManager.readInitialReducedMotion()).toBe(true);
  });

  it('otherwise keeps the in-app choice', () => {
    fakeSystem(false);
    store('1');
    expect(SceneManager.readInitialReducedMotion()).toBe(true);
    store('0');
    expect(SceneManager.readInitialReducedMotion()).toBe(false);
    store(null);
    expect(SceneManager.readInitialReducedMotion()).toBe(false);
  });

  it('switches with the system while the game runs, and every change goes out to the skyline and finale', () => {
    const system = fakeSystem(false);
    const emitted: boolean[] = [];
    const fake = {
      reducedMotion: false,
      applyReducedMotion(reduced: boolean) {
        this.reducedMotion = reduced;
        emitted.push(reduced);
      },
    };
    (SceneManager.prototype as unknown as { followSystemReducedMotion(this: unknown): void }).followSystemReducedMotion.call(fake);
    expect(system.listeners).toHaveLength(1);
    system.set(true);
    expect(fake.reducedMotion).toBe(true);
    system.set(true); // no change, no event
    system.set(false);
    expect(fake.reducedMotion).toBe(false);
    expect(emitted).toEqual([true, false]);
  });

  it('never stores what the system asked for, and goes back to the saved choice when it stops asking', () => {
    const system = fakeSystem(false);
    store('1');
    const written: string[] = [];
    const scene = Object.assign(Object.create(SceneManager.prototype), {
      reducedMotion: false,
      bus: { emit: () => undefined },
    }) as unknown as { followSystemReducedMotion(): void; isReducedMotion(): boolean; setReducedMotion(on: boolean): void };
    const storage = globalThis.localStorage as unknown as { setItem(k: string, v: string): void };
    storage.setItem = (_k, v) => { written.push(v); };
    scene.followSystemReducedMotion();
    system.set(true);
    expect(scene.isReducedMotion()).toBe(true);
    system.set(false);
    expect(scene.isReducedMotion()).toBe(true); // the in-app switch was on
    expect(written).toEqual([]);
    scene.setReducedMotion(false);
    expect(written).toEqual(['0']);
  });
});

describe('The camera cuts to a new screen (as in the app); the dive into a city flies, except under Reduce Motion', () => {
  type Rig = {
    updateCameraRig(this: unknown, dt: number, nowSec: number, session: unknown, quadrant: number,
      pacer?: null, deckTop?: number, keysTop?: number): void;
    syncStageVisibility(this: unknown): void;
    fitStage(this: unknown, session: unknown): void;
    frameDiveEnd(this: unknown, x: number, z: number, width: number, depth: number): void;
  };
  const rig = SceneManager.prototype as unknown as Rig;
  const FRAME = 1 / 60;

  /** Just the parts of the scene the dive touches, with the Home screen showing. */
  function sceneAboutToDive(reducedMotion: boolean, aspect = 1, zoom = 1, x = 10, z = 12, id = 'world_1', height = 720) {
    const arrived = vi.fn();
    const scene = {
      reducedMotion,
      currentMode: 'ARCADE',
      hubFocus: 'companion',
      cosmicBeat: 0,
      screenChanged: true,
      diveActive: false,
      diveElapsed: 0,
      diveSwapped: false,
      diveOnComplete: null as (() => void) | null,
      diveStartPos: new THREE.Vector3(),
      diveStartLook: new THREE.Vector3(),
      diveEndPos: new THREE.Vector3(),
      diveEndLook: new THREE.Vector3(),
      rigPos: new THREE.Vector3(32, 20, 40),
      currentLookAt: new THREE.Vector3(32, 2, 16),
      camera: new THREE.PerspectiveCamera(fovDeg(aspect), aspect, 0.5, 320),
      stageZoomChoice: zoom,
      canvas: { classList: { toggle: vi.fn() } },
      companionArch: { group: { visible: true } },
      cartridgeStage: { cartridge: getCartridgeById(id), group: { visible: true } },
      earthBackdrop: { placeInSpace: () => {}, rootGroup: { visible: false }, setCosmicIntroState: () => undefined },
      stageViewHeight: height,
      stageViewTop: 0,
      entityBatch: { sweepHullHeight: groundUnder(getCartridgeById(id), x, z, PROBE_RADIUS) + 0.52 },
      fitStage: rig.fitStage,
      frameDiveEnd: rig.frameDiveEnd,
      syncStageVisibility: rig.syncStageVisibility,
    };
    SceneManager.prototype.beginDiveTransition.call(scene as unknown as SceneManager, x, z, 64, 32, arrived);
    return { scene, arrived };
  }

  it('the flight into a city takes 1.35 s; under Reduce Motion it is over at once', () => {
    expect(diveProgress01(0, false)).toBe(0);
    expect(diveProgress01(ZOOM_TRANSITION_SEC / 2, false)).toBeCloseTo(0.5, 6);
    expect(diveProgress01(ZOOM_TRANSITION_SEC, false)).toBe(1);
    expect(diveProgress01(60, false)).toBe(1);
    expect(diveProgress01(0, true)).toBe(1);
    expect(diveProgress01(FRAME, true)).toBe(1);
    expect(diveProgress01(ZOOM_TRANSITION_SEC / 2, true)).toBe(1);
  });

  it('under Reduce Motion the first frame of the dive is already the city: stage in, Earth out, dive over', () => {
    const { scene, arrived } = sceneAboutToDive(true);
    // the dive has been asked for: until the next frame the Earth is what would be drawn
    expect(scene.diveActive).toBe(true);
    expect(scene.earthBackdrop.rootGroup.visible).toBe(true);
    expect(scene.cartridgeStage.group.visible).toBe(false);

    rig.updateCameraRig.call(scene, FRAME, 0, null, -1);

    expect(scene.diveActive).toBe(false);
    expect(SceneManager.prototype.isTransitioning.call(scene as unknown as SceneManager)).toBe(false);
    expect(arrived).toHaveBeenCalledTimes(1);
    expect(scene.cartridgeStage.group.visible).toBe(true);
    expect(scene.earthBackdrop.rootGroup.visible).toBe(false);
    expect(scene.companionArch.group.visible).toBe(false);
    // the camera stands where the flight would have ended: the stage camera over the start of the
    // stage (the same pose a normal dive ends on, so nothing glides afterwards)
    const end = stageCamera(10, 12, isPortrait(scene.camera.aspect));
    expect(scene.camera.position.distanceTo(new THREE.Vector3(end.pos.x, end.pos.y, end.pos.z))).toBeLessThan(1e-9);
    expect(scene.currentLookAt.distanceTo(new THREE.Vector3(end.look.x, end.look.y, end.look.z))).toBeLessThan(1e-9);
  });

  it('a frame of no length still cuts (the cut does not depend on the clock)', () => {
    const { scene, arrived } = sceneAboutToDive(true);
    rig.updateCameraRig.call(scene, 0, 0, null, -1);
    expect(scene.diveActive).toBe(false);
    expect(arrived).toHaveBeenCalledTimes(1);
  });

  it('without Reduce Motion the flight is unchanged: Earth first, the stage from 55%, done at 1.35 s', () => {
    const { scene, arrived } = sceneAboutToDive(false);
    rig.updateCameraRig.call(scene, FRAME, 0, null, -1);
    expect(scene.diveActive).toBe(true);
    expect(arrived).not.toHaveBeenCalled();
    expect(scene.earthBackdrop.rootGroup.visible).toBe(true);
    expect(scene.cartridgeStage.group.visible).toBe(false);
    expect(scene.camera.position.y).toBeGreaterThan(117); // still up at the Earth

    const wholeFlight = Math.round(ZOOM_TRANSITION_SEC * 60); // 81 frames at 60 a second
    let frames = 1;
    while (scene.diveActive && frames < 600) {
      rig.updateCameraRig.call(scene, FRAME, frames * FRAME, null, -1);
      frames++;
      if (frames === Math.floor(wholeFlight / 2)) {
        expect(scene.earthBackdrop.rootGroup.visible).toBe(true);
        expect(scene.cartridgeStage.group.visible).toBe(false);
      }
    }
    expect(arrived).toHaveBeenCalledTimes(1);
    expect(frames).toBeGreaterThanOrEqual(wholeFlight);
    expect(frames).toBeLessThanOrEqual(wholeFlight + 1);
    expect(scene.cartridgeStage.group.visible).toBe(true);
    expect(scene.earthBackdrop.rootGroup.visible).toBe(false);
  });

  it.each(['world_6', 'world_8', 'world_7'])('keeps Earth, then the ship, in frame all the way into %s', (id) => {
    const { x, z } = getCartridgeById(id).probeSpawn;
    for (const [width, height] of [[320, 568], [390, 844], [1280, 720], [844, 390], [568, 320]]) for (const zoom of [1, 2]) {
      const aspect = width / height;
      const { scene, arrived } = sceneAboutToDive(false, aspect, zoom, x, z, id, height);
      const end = stageCamera(x, z, isPortrait(aspect), 64, 32, zoom, getCartridgeById(id).hostId, aspect, height);
      fitHydraFrame(end.pos, end.look, z, scene.entityBatch.sweepHullHeight, aspect, height);
      const look = new THREE.Vector3(end.look.x, end.look.y, end.look.z);
      const eye = new THREE.Vector3(end.pos.x, end.pos.y, end.pos.z);
      let previous = Infinity;
      for (const u of [0, 0.3, 0.54, 0.55, 0.75, 0.99, 1]) {
        scene.diveElapsed = u * ZOOM_TRANSITION_SEC;
        rig.updateCameraRig.call(scene, 0, 0, { hydraII: true, probePos: { x, z } }, -1);
        scene.camera.updateMatrixWorld();
        expect(scene.earthBackdrop.rootGroup.visible).toBe(u < 0.55);
        expect(scene.cartridgeStage.group.visible).toBe(u >= 0.55);
        expect(arrived).toHaveBeenCalledTimes(u === 1 ? 1 : 0);
        if (u < 0.55) {
          expect(scene.currentLookAt.equals(scene.diveStartLook)).toBe(true);
          const distance = scene.camera.position.distanceTo(scene.diveStartLook);
          expect(distance).toBeLessThan(previous);
          previous = distance;
          const radius = EARTH_BACKDROP_RADIUS / Math.sqrt(distance ** 2 - EARTH_BACKDROP_RADIUS ** 2);
          const share = radius / (Math.tan(THREE.MathUtils.degToRad(scene.camera.fov / 2)) * Math.min(1, aspect));
          expect(share).toBeGreaterThan(0.7);
          expect(share).toBeLessThan(u === 0 ? 0.85 : 1.2);
        } else {
          expect(scene.currentLookAt.equals(look)).toBe(true);
          const ship = new THREE.Vector3(x, 0.6, z).project(scene.camera);
          expect(Math.abs(ship.x)).toBeLessThan(0.5);
          expect(Math.abs(ship.y)).toBeLessThan(0.7);
          expect(Math.abs(ship.z)).toBeLessThan(1);
          const remaining = scene.camera.position.distanceTo(eye);
          expect(remaining).toBeLessThan(previous);
          previous = remaining;
        }
      }
      expect(scene.camera.position.equals(eye)).toBe(true);
    }
  });

  it('tracks the current keyboard row when it wraps and shrinks again during a reef dive', () => {
    const { x, z } = getCartridgeById('world_6').probeSpawn;
    const { scene } = sceneAboutToDive(false, 1280 / 720, 2, x, z, 'world_6');
    scene.stageViewTop = 24;
    const session = { hydraII: true, probePos: { x, z } };
    const target = scene.diveEndLook.clone();
    const aim = (u: number, top: number) => {
      scene.diveElapsed = u * ZOOM_TRANSITION_SEC;
      rig.updateCameraRig.call(scene, 0, 0, session, -1, null, 590, top + scene.stageViewTop);
      return scene.currentLookAt.z;
    };
    const start = aim(0.6, 666);
    expect(start).toBeGreaterThan(target.z);
    expect(aim(0.8, 605)).toBeGreaterThan(start);
    expect(aim(1, 666)).toBeCloseTo(start, 10);
    expect(scene.diveEndLook.equals(target)).toBe(true);
  });

  it('cuts straight to HYDRA-II under Reduce Motion and discards an interrupted flight', () => {
    const { scene, arrived } = sceneAboutToDive(true);
    rig.updateCameraRig.call(scene, 0, 0, { hydraII: true, probePos: { x: 10, z: 12 } }, -1);
    expect(scene.camera.position.equals(scene.diveEndPos)).toBe(true);
    expect(scene.currentLookAt.equals(scene.diveEndLook)).toBe(true);
    expect(arrived).toHaveBeenCalledOnce();
    const interrupted = sceneAboutToDive(false);
    rig.updateCameraRig.call(interrupted.scene, 0.8, 0, { hydraII: true, probePos: { x: 10, z: 12 } }, -1);
    SceneManager.prototype.setMode.call(interrupted.scene as unknown as SceneManager, 'HUB');
    expect(interrupted.scene.diveActive).toBe(false);
    expect(interrupted.scene.diveOnComplete).toBeNull();
    expect(interrupted.arrived).not.toHaveBeenCalled();
  });

  it('a change of screen is a cut, as in the app; inside a screen the camera follows at the app rates', () => {
    // another mode or the other Home tab: all the way in one frame, with or without Reduce Motion
    expect(cameraGlide01(FRAME, false, true, true)).toBe(1);
    expect(cameraGlide01(FRAME, true, true, true)).toBe(1);
    expect(cameraGlide01(FRAME, false, false, true)).toBe(1);
    expect(cameraGlide01(FRAME, true, false, true)).toBe(1);
    // same screen: the follow (brushCamera.ts), softer in Brush-Along and slow there under Reduce Motion
    const follow = 1 - Math.exp(-7.5 * FRAME);
    const brushing = 1 - Math.exp(-6.8 * FRAME);
    const brushingCalm = 1 - Math.exp(-2.4 * FRAME);
    expect(cameraGlide01(FRAME, false, false, false)).toBeCloseTo(follow, 12);
    expect(cameraGlide01(FRAME, false, true, false)).toBeCloseTo(follow, 12);
    expect(cameraGlide01(FRAME, true, false, false)).toBeCloseTo(brushing, 12);
    expect(cameraGlide01(FRAME, true, true, false)).toBeCloseTo(brushingCalm, 12);
    expect(brushingCalm).toBeLessThan(brushing);
    expect(brushing).toBeLessThan(follow);
  });

  it('a new mode or the other Home tab marks the change; the same one again does not', () => {
    const scene = {
      currentMode: 'HUB',
      hubFocus: 'companion',
      screenChanged: false,
      cosmicYaw: 0,
      hubInsetTimer: 1,
      canvas: { classList: { toggle: () => undefined } },
      syncStageVisibility: () => undefined,
    };
    const as = scene as unknown as SceneManager;
    SceneManager.prototype.setMode.call(as, 'HUB');
    SceneManager.prototype.setHubFocus.call(as, 'companion');
    expect(scene.screenChanged).toBe(false);
    SceneManager.prototype.setHubFocus.call(as, 'globe');
    expect(scene.screenChanged).toBe(true);
    scene.screenChanged = false;
    SceneManager.prototype.setMode.call(as, 'BRUSH_ALONG');
    expect(scene.screenChanged).toBe(true);
  });

  it('the camera takes the change in on its next step: a cut to the globe, then gliding again', () => {
    // Home, on the globe tab, in a landscape window with no hub chrome to measure
    const scene = {
      reducedMotion: true,
      screenChanged: true,
      diveActive: false,
      currentMode: 'HUB',
      hubFocus: 'globe',
      hubSideFrac: 0,
      hubBandFrac: 1,
      baseFov: 46,
      measureHubBand: () => undefined,
      rigPos: new THREE.Vector3(32, 15, 36), // where the camera was, looking at the teeth
      currentLookAt: new THREE.Vector3(32, 1.05, 18.2),
      camera: new THREE.PerspectiveCamera(46, 16 / 9, 0.5, 320),
    };
    rig.updateCameraRig.call(scene, FRAME, 0, null, -1);
    // in front of the Earth at once (it hangs at y 110), not somewhere on the way up
    expect(scene.camera.position.distanceTo(new THREE.Vector3(32, 115.5, 65))).toBeLessThan(1e-9);
    expect(scene.screenChanged).toBe(false);

    // the same jump without Reduce Motion is a cut too, as the app makes it
    const cutting = { ...scene, reducedMotion: false, screenChanged: true };
    cutting.rigPos = new THREE.Vector3(32, 15, 36);
    cutting.currentLookAt = new THREE.Vector3(32, 1.05, 18.2);
    cutting.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.5, 320);
    rig.updateCameraRig.call(cutting, FRAME, 0, null, -1);
    expect(cutting.camera.position.distanceTo(new THREE.Vector3(32, 115.5, 65))).toBeLessThan(1e-9);
    expect(cutting.screenChanged).toBe(false);

    // within the screen it follows again: one frame covers about a tenth of the way
    cutting.rigPos.set(32, 15, 36);
    rig.updateCameraRig.call(cutting, FRAME, 0, null, -1);
    expect(cutting.camera.position.y).toBeGreaterThan(15);
    expect(cutting.camera.position.y).toBeLessThan(30);
  });
});

describe('M16: Watch the Ending from Home gets its recording ready first', () => {
  const savedFetch = g.fetch;
  afterEach(() => {
    if (savedFetch === undefined) delete g.fetch;
    else g.fetch = savedFetch;
    vi.useRealTimers();
  });

  function memStore() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  }
  function engine(decode: () => Promise<unknown>) {
    const sound = new SoundEngine(memStore());
    (sound as unknown as { ctx: unknown }).ctx = { state: 'running', currentTime: 0, decodeAudioData: decode };
    return sound;
  }

  it('a cold page: the bundled ending decodes, then the replay knows it can play it', async () => {
    const fetches: string[] = [];
    g.fetch = (url: string) => {
      fetches.push(url);
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    };
    const sound = engine(() => Promise.resolve({ duration: 60 }));
    expect(sound.hasFinaleTrack(-1)).toBe(false);
    await expect(sound.prepareFinaleTrack(-1, 1500)).resolves.toBe(true);
    expect(sound.hasFinaleTrack(-1)).toBe(true);
    expect(fetches).toHaveLength(1);
    expect(fetches[0]).toContain('finale_ending');
    await expect(sound.prepareFinaleTrack(-1, 1500)).resolves.toBe(true); // ready now: no second load
    expect(fetches).toHaveLength(1);
  });

  it('offline or broken: the synth plays the ending', async () => {
    g.fetch = () => Promise.reject(new Error('offline'));
    const sound = engine(() => Promise.resolve({ duration: 60 }));
    await expect(sound.prepareFinaleTrack(-1, 1500)).resolves.toBe(false);
    expect(sound.hasFinaleTrack(-1)).toBe(false);
  });

  it('slow: the replay waits no longer than its limit, and the song is kept for next time', async () => {
    vi.useFakeTimers();
    let finishDecode: (b: unknown) => void = () => undefined;
    g.fetch = () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    const sound = engine(() => new Promise((r) => (finishDecode = r)));
    const ready = sound.prepareFinaleTrack(-1, 1500);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(ready).resolves.toBe(false);
    finishDecode({ duration: 60 });
    await vi.advanceTimersByTimeAsync(0);
    expect(sound.hasFinaleTrack(-1)).toBe(true);
  });

  it('with the sound off it is got ready too, so turning the sound on brings the song in', async () => {
    g.fetch = () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    const sound = engine(() => Promise.resolve({ duration: 60 }));
    (sound as unknown as { prefs: { muted: boolean } }).prefs.muted = true;
    await expect(sound.prepareFinaleTrack(-1, 1500)).resolves.toBe(true);
    expect(sound.hasFinaleTrack(-1)).toBe(true);
  });

  it('before the first tap there is nothing to decode with: the song waits for that tap', () => {
    const sound = new SoundEngine(memStore());
    sound.preloadFinaleTrack(-1);
    expect((sound as unknown as { finaleWanted: Set<string> }).finaleWanted.size).toBe(1);
  });
});
