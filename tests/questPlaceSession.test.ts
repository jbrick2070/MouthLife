import * as THREE from 'three';
import { FINALE_TIMES, type MolarFinish } from '../src/config/cityFinale';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FinalePlaques } from '../src/quest/finale/FinalePlaques';
import { FinaleSession } from '../src/quest/finale/finaleSession';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import { saveFinaleViewMode } from '../src/quest/comfortPrefs';
import type { QuestMissionReport } from '../src/quest/run';

vi.mock('../src/quest/finale/rideKit', () => ({
  GRAND_RIDE: 'grand',
  acquireRideKit: () =>
    Promise.resolve({
      city: 'toronto',
      picture: { close: () => undefined },
      texture: new THREE.Texture(),
      models: new Map(),
    }),
  releaseRideKit: () => undefined,
  markRideKitTexturesDirty: () => undefined,
}));

vi.mock('../src/quest/finale/RideWorld', () => ({
  RideWorld: class {
    readonly root = new THREE.Group();
    readonly pose = { x: 0, y: 3, z: 0, yaw: 0, speed: 9.5 };
    step(): void {}
    celebrate(): void {}
    hug(): void {}
    poke(): boolean {
      return false;
    }
    dispose(): void {
      this.root.removeFromParent();
    }
  },
}));

function makeStubCtx2D(): CanvasRenderingContext2D {
  return {
    clearRect: () => undefined,
    fillRect: () => undefined,
    strokeRect: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    quadraticCurveTo: () => undefined,
    arc: () => undefined,
    arcTo: () => undefined,
    ellipse: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    clip: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    fillText: () => undefined,
    measureText: (txt: string) => ({ width: txt.length * 11 }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

beforeAll(() => {
  if (typeof document === 'undefined') {
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 1280,
        height: 720,
        getContext: () => makeStubCtx2D(),
      }),
    });
  }
  if (typeof window === 'undefined') {
    vi.stubGlobal('window', {
      innerWidth: 1280,
      innerHeight: 720,
      localStorage: {
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => undefined,
      },
    });
  }
});

function makeRigSetup() {
  const gameplayScene = new THREE.Scene();
  const rig = new THREE.Group();
  rig.position.set(12, 3, -4);
  rig.rotation.set(0.1, 0.7, -0.05);
  rig.scale.set(2, 2, 2);

  const room = new THREE.Group();
  room.visible = true;
  const cabFrame = new THREE.Group();
  cabFrame.visible = true;
  cabFrame.position.set(5, 1.2, 8);
  cabFrame.rotation.set(0, 1.1, 0);

  const comfortOverlay = new THREE.Object3D();
  gameplayScene.add(rig, comfortOverlay, room, cabFrame);

  const xrCamera = new THREE.PerspectiveCamera(70, 1, 0.05, 120);
  xrCamera.updateProjectionMatrix();

  const place = new PlaceSession({
    gameplayScene,
    rig,
    room,
    cabFrame,
    comfortOverlay,
    xrCamera,
  });

  return { gameplayScene, rig, room, cabFrame, comfortOverlay, xrCamera, place };
}

describe('H1: PlaceSession rig borrowing & restoration', () => {
  it('borrows, gives back, and borrows again restoring every saved field verbatim', () => {
    const { gameplayScene, rig, room, cabFrame, comfortOverlay, xrCamera, place } = makeRigSetup();
    const homeScene = new THREE.Scene();

    expect(place.holder).toBeNull();
    expect(place.borrow('home', homeScene, { far: 900 })).toBe(true);
    expect(place.holder).toBe('home');
    expect(rig.parent).toBe(homeScene);
    expect(comfortOverlay.parent).toBe(homeScene);
    expect(room.visible).toBe(false);
    expect(cabFrame.visible).toBe(false);
    expect(rig.position.toArray()).toEqual([0, 0, 0]);
    expect(rig.scale.toArray()).toEqual([1, 1, 1]);
    expect(xrCamera.far).toBe(900);

    place.giveBack('home');
    expect(place.holder).toBeNull();
    expect(rig.parent).toBe(gameplayScene);
    expect(comfortOverlay.parent).toBe(gameplayScene);
    expect(room.visible).toBe(true);
    expect(cabFrame.visible).toBe(true);
    expect(rig.position.toArray()).toEqual([12, 3, -4]);
    expect(rig.scale.toArray()).toEqual([2, 2, 2]);
    expect(rig.rotation.y).toBeCloseTo(0.7, 6);
    expect(cabFrame.position.toArray()).toEqual([5, 1.2, 8]);
    expect(cabFrame.rotation.y).toBeCloseTo(1.1, 6);
    expect(xrCamera.far).toBe(120);

    // Borrow again cleanly.
    const finaleScene = new THREE.Scene();
    expect(place.borrow('finale', finaleScene, { far: 500 })).toBe(true);
    expect(place.holder).toBe('finale');
    expect(rig.parent).toBe(finaleScene);
    expect(xrCamera.far).toBe(500);
    place.giveBack('finale');
    expect(rig.parent).toBe(gameplayScene);
    expect(xrCamera.far).toBe(120);
  });

  it('refuses a second holder without mutating state and ignores wrong-holder giveBack', () => {
    const { rig, comfortOverlay, xrCamera, place } = makeRigSetup();
    const first = new THREE.Scene();
    const second = new THREE.Scene();

    expect(place.borrow('finale', first, { far: 900 })).toBe(true);
    expect(place.borrow('home', second, { far: 400 })).toBe(false);
    expect(place.holder).toBe('finale');
    expect(rig.parent).toBe(first);
    expect(comfortOverlay.parent).toBe(first);
    expect(xrCamera.far).toBe(900);

    place.giveBack('home');
    expect(place.holder).toBe('finale');
    expect(rig.parent).toBe(first);
    expect(xrCamera.far).toBe(900);

    place.giveBack('finale');
    expect(place.holder).toBeNull();
  });

  it('withGameplayRig temporarily restores gameplay state, preserves updates, and re-borrows', () => {
    const { gameplayScene, rig, room, cabFrame, comfortOverlay, xrCamera, place } = makeRigSetup();
    const placeScene = new THREE.Scene();
    place.borrow('finale', placeScene, { far: 900 });

    // Unrelated holder runs directly without disturbing the active borrower.
    let ranOther = false;
    place.withGameplayRig('home', () => {
      ranOther = true;
      expect(rig.parent).toBe(placeScene);
    });
    expect(ranOther).toBe(true);

    // Active holder restores gameplay during fn, sees updated pose on return, and keeps place active.
    place.withGameplayRig('finale', () => {
      expect(rig.parent).toBe(gameplayScene);
      expect(comfortOverlay.parent).toBe(gameplayScene);
      expect(xrCamera.far).toBe(120);
      rig.position.set(22, 4, 15);
      room.visible = false;
      cabFrame.visible = false;
    });
    expect(place.holder).toBe('finale');
    expect(rig.parent).toBe(placeScene);
    expect(xrCamera.far).toBe(900);

    // Leaving VR halfway calls giveBack -> picks up the updated gameplay pose.
    place.giveBack('finale');
    expect(rig.parent).toBe(gameplayScene);
    expect(rig.position.toArray()).toEqual([22, 4, 15]);
    expect(room.visible).toBe(false);
    expect(cabFrame.visible).toBe(false);
    expect(xrCamera.far).toBe(120);
  });
});

describe('H1: bare-hand flight plaque targeting and launch-pinch guard', () => {
  it('hits Views and Skip pills at 2.4 m from their drawn rects and misses outside', () => {
    const plaques = new FinalePlaques(0, ['pristine', 'empty', 'empty', 'empty', 'empty'], 1, () => 1000);
    plaques.placeHud(0, 1.45, 0, 0, 2.4);
    plaques.hudMesh.scale.setScalar(1.2);
    plaques.updateCityHud(5.0, false, 'ride', true, 0, false);

    const viewsCentre = plaques.pillWorldCentre('views');
    const skipCentre = plaques.pillWorldCentre('skip');
    expect(viewsCentre).not.toBeNull();
    expect(skipCentre).not.toBeNull();

    const aimAt = (target: { x: number; y: number; z: number }) => ({
      origin: { x: 0, y: 1.45, z: 0 },
      direction: { x: target.x, y: target.y - 1.45, z: target.z },
    });

    expect(plaques.hitTestPill(aimAt(viewsCentre!))).toBe('views');
    expect(plaques.hitTestPill(aimAt(skipCentre!))).toBe('skip');
    expect(plaques.hitTestPill(aimAt({ x: 0, y: 1.45, z: -2.4 }))).toBeNull();

    // Behind the ray origin must miss.
    expect(
      plaques.hitTestPill({
        origin: { x: 0, y: 1.45, z: 0 },
        direction: { x: -skipCentre!.x, y: -(skipCentre!.y - 1.45), z: -skipCentre!.z },
      }),
    ).toBeNull();

    plaques.dispose();
  });

  it('writes the flight\'s title above its subject and keeps the buttons under it, and leaves the opening rings clear', () => {
    const plaques = new FinalePlaques(0, ['pristine', 'empty', 'empty', 'empty', 'empty'], 1, () => 1000);
    const lines: { text: string; y: number }[] = [];
    const ctx = (plaques as unknown as { hudCtx: CanvasRenderingContext2D }).hudCtx;
    ctx.fillText = (text: string, _x: number, y: number) => void lines.push({ text, y });
    const canvas = plaques.hudMesh.material.map!.image as HTMLCanvasElement;
    const eyeY = 1.45;
    plaques.placeHud(0, eyeY, 0, 0, 2.4);
    /** How far above the horizon (degrees) the lines written by `draw` stand, by their text, at the plaque's size `scale`. */
    const written = (draw: () => void, scale = 1.2): Map<string, number> => {
      lines.length = 0;
      plaques.hudMesh.scale.setScalar(scale);
      draw();
      plaques.hudMesh.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromBufferAttribute(plaques.hudMesh.geometry.getAttribute('position') as THREE.BufferAttribute).applyMatrix4(plaques.hudMesh.matrixWorld);
      return new Map(lines.map((l) => [l.text, (Math.atan2(box.max.y - (l.y / canvas.height) * (box.max.y - box.min.y) - eyeY, 2.4) * 180) / Math.PI]));
    };
    const title = (t: number) => written(() => plaques.updateCityHud(t, false, 'ride', true, 0, false));

    const toronto = title(19);
    expect(toronto.get('Toronto Shines!')).toBeGreaterThan(17);
    expect(toronto.get('Toronto Shines!')).toBeLessThan(21);
    expect(toronto.get('Hold B to skip')).toBeLessThan(-12);
    // The climb's line comes with the mountain and is gone while the rings of teeth open in its place.
    expect([...title(24).keys()].some((l) => l.includes('to the Summit!'))).toBe(true);
    expect([...title(26.6).keys()].some((l) => l.includes('to the Summit!'))).toBe(false);
    // The take-off line, before anything flies, stands large and nearly level.
    const ready = written(() => plaques.updateCityHud(0, false, 'ride', false, 0, true), 1.7);
    expect(Math.abs(ready.get('Ready to Fly?')!)).toBeLessThan(15);
    plaques.dispose();
  });

  it.each([false, true])('keeps the summit\'s line up over the summit moment once every city is clean (Reduce Motion: %s)', (reduced) => {
    const shown = (finishes: readonly MolarFinish[], t: number): string[] => {
      const plaques = new FinalePlaques(0, finishes, 1, () => 1000);
      const lines: string[] = [];
      (plaques as unknown as { hudCtx: CanvasRenderingContext2D }).hudCtx.fillText = (text: string) => void lines.push(text);
      plaques.updateCityHud(t, reduced, 'ride', true, 0, false);
      plaques.dispose();
      return lines;
    };
    const all: MolarFinish[] = ['pristine', 'clean', 'clean', 'clean', 'pristine'];
    for (const t of [FINALE_TIMES.climbHop, FINALE_TIMES.summitHop, FINALE_TIMES.portalLift - 0.1]) expect(shown(all, t), `at ${t}`).toContain('You Reached the Summit!');
    // Not while the ship is still low on the mountain, nor in front of the rings it flies through.
    for (const t of [FINALE_TIMES.climbHop - 0.1, FINALE_TIMES.portalLift]) expect(shown(all, t), `at ${t}`).not.toContain('You Reached the Summit!');
    // With a city left, the line still makes way for the first ring.
    const four: MolarFinish[] = ['pristine', 'clean', 'clean', 'clean', 'empty'];
    expect(shown(four, 23)).toContain('1 More City to the Summit!');
    expect(shown(four, FINALE_TIMES.summitHop)).not.toContain('1 More City to the Summit!');
  });

  it('guards against the launch pinch skipping or toggling Views, then accepts fresh pinches', async () => {
    saveFinaleViewMode('ride');
    const { gameplayScene, rig, room, cabFrame, comfortOverlay, xrCamera, place } = makeRigSetup();
    const viewChanges = vi.fn();
    const session = new FinaleSession({
      renderer: {
        capabilities: { getMaxAnisotropy: () => 1 },
        xr: { isPresenting: true, getCamera: () => xrCamera },
        compile: () => new Set(),
        properties: { get: () => ({}) },
      } as unknown as THREE.WebGLRenderer,
      gameplayScene,
      rig,
      room,
      cabFrame,
      comfortOverlay,
      xrCamera,
      place,
      overlayCard: { hide: vi.fn(), attachToSanctuary: vi.fn(), hitTest: () => null } as never,
      soundEngine: {
        setFinaleDucked: vi.fn(),
        playFinaleNotes: vi.fn(),
        hasFinaleTrack: () => false,
        prepareFinaleTrack: () => Promise.resolve(false),
        getDebugInfo: () => ({ bundledTracks: 0 }),
      } as never,
      cabAudio: {} as never,
      haptics: {
        pulseUiTap: vi.fn(),
        pulseStardustTick: vi.fn(),
        pulseHugSqueeze: vi.fn(),
        pulseVictory: vi.fn(),
        pulseZoneSeal: vi.fn(),
        pulseSiteRestored: vi.fn(),
      } as never,
      isReducedMotion: () => false,
      isPassthrough: () => false,
      onEnterSanctuary: vi.fn(),
      onExitSanctuary: vi.fn(),
      onViewModeChange: viewChanges,
    });

    const report: QuestMissionReport = {
      mode: 'ARCADE',
      worldId: 'world_1',
      won: true,
      unlockedHistoryNoteId: null,
      breakdown: {
        restorationPts: 1000,
        techniquePts: 1000,
        ecologyPts: 1000,
        parTimePts: 1000,
        totalScore: 4000,
        grade: 'A',
        cleanlinessPct: 100,
        sitesRestored: 10,
        sitesTotal: 10,
        elapsedSec: 120,
        ionsEarned: 50,
      },
      bonusRescueIons: 0,
      newBest: true,
      nextWorldId: null,
      campaignMastered: false,
      justMastered: false,
      unlockedUpgradeNames: [],
    };
    session.begin({ report, finishes: ['polished', 'empty', 'empty', 'empty', 'empty'], forceKind: 'city' });
    // Flush async curtain compileAndWait + trackReady micro/macrotasks.
    await new Promise((r) => setTimeout(r, 30));
    for (let i = 0; i < 30; i++) {
      session.step({ dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: false, ray: null, handMode: true, handPinchHeld: false });
      if (session.stage === 'playing') break;
    }
    expect(session.stage).toBe('playing');
    expect(session.isWaitingForLaunch).toBe(true);

    // Launch pinch starts the flight cleanly.
    session.step({ dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: true, ray: null, handMode: true, handPinchHeld: true });
    expect(session.isWaitingForLaunch).toBe(false);

    // Advance past 1.5 s so Skip is visible WHILE pinch is still held from launch -> must NOT skip or toggle!
    for (let i = 0; i < 45; i++) {
      session.step({ dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: true, ray: null, handMode: true, handPinchHeld: true });
    }
    const skipPt = session.pillWorldCentre('skip');
    const viewsPt = session.pillWorldCentre('views');
    expect(skipPt).not.toBeNull();
    expect(viewsPt).not.toBeNull();

    const aimAt = (p: { x: number; y: number; z: number }) => ({
      origin: { x: 0, y: 1.45, z: 0 },
      direction: { x: p.x, y: p.y - 1.45, z: p.z },
    });

    // Still holding the launch pinch over Skip for 1 s must NOT skip!
    for (let i = 0; i < 20; i++) {
      session.step({ dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: true, ray: aimAt(skipPt!), handMode: true, handPinchHeld: true });
    }
    expect(session.stage).toBe('playing');

    // Release pinch, then fresh pinch on Views -> toggles view mode once.
    session.step({ dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: false, ray: aimAt(viewsPt!), handMode: true, handPinchHeld: false });
    session.step({ dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: true, ray: aimAt(viewsPt!), handMode: true, handPinchHeld: true });
    expect(viewChanges).toHaveBeenCalledTimes(1);

    // Release pinch, then fresh pinch held on Skip for >= 0.5 s -> completes flight to sanctuary!
    session.step({ dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: false, ray: aimAt(skipPt!), handMode: true, handPinchHeld: false });
    for (let i = 0; i < 16; i++) {
      session.step({ dt: 0.05, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: true, ray: aimAt(skipPt!), handMode: true, handPinchHeld: true });
      if (session.stage === 'sanctuary') break;
    }
    expect(session.stage).toBe('sanctuary');
    session.exit();
    expect(place.holder).toBeNull();
  });
});
