import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { latLonToUnitVec3 } from '../src/engine/render/OrbitalEarthBackdrop';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { DEFAULT_COMFORT_PREFS, type ReachPref } from '../src/quest/comfortPrefs';
import { HomeInput } from '../src/quest/places/homeInput';
import { InputRouter, VirtualPad, type UiRay } from '../src/quest/input/router';
import { XR_BUTTON } from '../src/quest/input/QuestInput';
import { OverlayController } from '../src/quest/panel/overlayController';
import { buildVictoryViewModel } from '../src/quest/panel/victoryModel';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import { CAB_STAR_COUNT, buildCabSky } from '../src/quest/stage/cabSky';
import { HOME_SUN_DIR, homeEarth } from '../src/quest/places/earthGlobe';
import { createPlaceSky, PLACE_SKY } from '../src/quest/places/placeSky';
import {
  globeTurnFor,
  HOME_MIN_PIN_SPACING_M,
  HOME_PIN_STEM_M,
  pinFacesViewer,
  latLonToUnitVec3Plain,
  minPinDistanceM,
  pickPin,
  pinPositions,
  homeDistanceM,
  reachDistanceM,
  sparkleLit,
  touchPin,
} from '../src/quest/places/homeLayout';
import { disposeHomePropTextures, HomeWorld } from '../src/quest/places/HomeWorld';
import { fetchPropPair } from '../src/quest/places/homeMarkers';
import { fetchSamplePair } from '../src/quest/places/PrologueWorld';
import { startOverrideFromSearch } from '../src/quest/places/startPlace';
import { TUNING } from '../src/quest/tuning';
import * as THREE from 'three';

function makeStubCanvas() {
  const ctx = {
    clearRect: () => undefined,
    fillRect: () => undefined,
    strokeRect: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arcTo: () => undefined,
    ellipse: () => undefined,
    arc: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    translate: () => undefined,
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    globalCompositeOperation: 'source-over',
    fill: () => undefined,
    stroke: () => undefined,
    fillText: () => undefined,
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
  };
  return {
    width: 512,
    height: 256,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;
}

describe('H2: homeLayout pure geometry & comfort reach', () => {
  it('matches OrbitalEarthBackdrop.latLonToUnitVec3 without importing OrbitalEarthBackdrop into VR', () => {
    for (const [lat, lon] of [
      [43.65, -79.38],
      [29.95, -90.07],
      [35.66, 139.7],
      [5.6, -0.19],
      [0, 0],
    ] as const) {
      const a = latLonToUnitVec3(lat, lon);
      const b = latLonToUnitVec3Plain(lat, lon);
      expect(b.x).toBeCloseTo(a.x, 12);
      expect(b.y).toBeCloseTo(a.y, 12);
      expect(b.z).toBeCloseTo(a.z, 12);
    }
    const src = readFileSync(resolve('src/quest/places/homeLayout.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"][^'"]*OrbitalEarthBackdrop/);
  });

  it('keeps all 6 pins >= 7 cm apart with Station Aurora above and Pulp Rescue beside the globe', () => {
    const r = TUNING.homeGlobeRadiusM.value;
    const pins = pinPositions(r, { x: 0, y: 0, z: 0 });
    expect(pins.map((p) => p.worldId)).toEqual([
      'world_1',
      'world_2',
      'world_3',
      'world_4',
      'world_5',
      'pulp_rescue',
    ]);
    expect(minPinDistanceM(pins)).toBeGreaterThanOrEqual(HOME_MIN_PIN_SPACING_M);
    const aurora = pins.find((p) => p.worldId === 'world_5')!;
    const rescue = pins.find((p) => p.worldId === 'pulp_rescue')!;
    expect(aurora.kind).toBe('station');
    expect(aurora.pos.y).toBeGreaterThan(r);
    expect(rescue.kind).toBe('rescue');
    expect(rescue.pos.x).toBeGreaterThan(r);
  });

  it('stands each city pin at its real latitude and longitude', () => {
    const r = TUNING.homeGlobeRadiusM.value + HOME_PIN_STEM_M;
    const pins = pinPositions(TUNING.homeGlobeRadiusM.value);
    const real = { world_1: [43.65, -79.38], world_2: [29.95, -90.07], world_3: [35.66, 139.7], world_4: [5.6, -0.19] };
    for (const [id, [lat, lon]] of Object.entries(real)) {
      const pin = pins.find((p) => p.worldId === id)!;
      const u = latLonToUnitVec3Plain(lat, lon);
      expect([pin.latDeg, pin.lonDeg]).toEqual([lat, lon]);
      expect(pin.pos.x).toBeCloseTo(u.x * r, 10);
      expect(pin.pos.y).toBeCloseTo(u.y * r, 10);
      expect(pin.pos.z).toBeCloseTo(u.z * r, 10);
    }
  });

  it('turns each city to within 25 degrees of straight ahead, 7 cm clear of the two markers that stay', () => {
    const pins = pinPositions(TUNING.homeGlobeRadiusM.value);
    for (const city of pins.filter((p) => p.kind === 'earth')) {
      const turn = globeTurnFor(city.latDeg, city.lonDeg);
      const euler = new THREE.Euler(turn.x, turn.y, 0, 'XYZ');
      const turned = pins.map((p) => (p.kind === 'earth' ? { ...p, pos: new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z).applyEuler(euler) } : p));
      const v = turned.find((p) => p.worldId === city.worldId)!.pos;
      const offDeg = (Math.acos(v.z / Math.hypot(v.x, v.y, v.z)) * 180) / Math.PI;
      expect(offDeg).toBeLessThan(25);
      expect(minPinDistanceM(turned)).toBeGreaterThanOrEqual(HOME_MIN_PIN_SPACING_M);
    }
  });

  it('counts a pin gone round the globe as out of sight, with 5 degrees to spare', () => {
    const centre = { x: 0, y: 0, z: 0 };
    const viewer = { x: 0, y: 0, z: 1000 };
    const at = (deg: number) => ({ x: Math.sin((deg * Math.PI) / 180) * 0.35, y: 0, z: Math.cos((deg * Math.PI) / 180) * 0.35 });
    expect(pinFacesViewer(at(0), centre, viewer)).toBe(true);
    expect(pinFacesViewer(at(84), centre, viewer)).toBe(true);
    expect(pinFacesViewer(at(86), centre, viewer)).toBe(false);
    expect(pinFacesViewer(at(180), centre, viewer)).toBe(false);
  });

  it('picks pins by ray and fingertip touch, clamps Reach near distance, maps Starlight Sparkle cusps, and parses ?start=city', () => {
    const pins = pinPositions(TUNING.homeGlobeRadiusM.value);
    const target = pins[2];
    const hit = pickPin(
      { x: target.pos.x, y: target.pos.y, z: target.pos.z + 0.5 },
      { x: 0, y: 0, z: -1 },
      pins,
      TUNING.homePinHitRadiusM.value,
    );
    expect(hit?.worldId).toBe(target.worldId);
    expect(pickPin({ x: 5, y: 5, z: 5 }, { x: 0, y: 0, z: -1 }, pins)).toBeNull();
    expect(touchPin(target.pos, pins)?.worldId).toBe(target.worldId);
    expect(touchPin({ x: 2, y: 2, z: 2 }, pins)).toBeNull();

    expect(reachDistanceM('normal', 0.65)).toBeCloseTo(0.65, 6);
    expect(reachDistanceM('near', 0.65)).toBeCloseTo(TUNING.reachNearM.value, 6);
    expect(reachDistanceM('near', 0.4)).toBeCloseTo(0.4, 6);
    // The globe has a radius of its own: Near leaves its surface 28 cm from the eyes, not 18.
    expect(homeDistanceM('normal')).toBeCloseTo(0.65, 6);
    expect(homeDistanceM('near')).toBeCloseTo(0.6, 6);

    const cusps = sparkleLit(['pristine', 'polished', 'clean', 'empty', 'empty']);
    expect(cusps.map((c) => c.lit)).toEqual([true, true, true, false, false]);

    expect(startOverrideFromSearch('?start=city')).toBe('city');
    expect(startOverrideFromSearch('?iwer=1&start=city')).toBe('city');
    expect(startOverrideFromSearch('?start=home')).toBe('home');
    expect(startOverrideFromSearch('?start=other')).toBeNull();
    expect(startOverrideFromSearch('')).toBeNull();
  });
});

describe('H2: OverlayController Home return flows', () => {
  function makeHarness() {
    let returnedHome = 0;
    let wentHome = 0;
    let comfort = { ...DEFAULT_COMFORT_PREFS };
    const report = {
      worldId: 'world_1',
      mode: 'ARCADE' as const,
      won: true,
      nextWorldId: 'world_2',
      campaignMastered: false,
      bonusRescueIons: 0,
      unlockedHistoryNoteId: null,
      unlockedUpgradeNames: [],
      breakdown: {
        grade: 'A' as const,
        restorationPts: 500,
        techniquePts: 200,
        ecologyPts: 150,
        parTimePts: 100,
        totalScore: 950,
        ionsEarned: 100,
        sitesRestored: 2,
        sitesTotal: 2,
        elapsedSec: 90,
        parSec: 120,
        cleanRatio: 0.96,
      },
    };
    const ctrl = new OverlayController({
      card: {
        hide: () => undefined,
        hitTest: () => null,
        showVictory: () => undefined,
        showSettings: () => undefined,
        showCities: () => undefined,
      },
      getPlayableCities: () => [
        { id: 'world_1', label: 'Toronto' },
        { id: 'world_2', label: 'New Orleans' },
      ],
      getFallbackCityId: () => 'world_1',
      getCurrentCity: () => ({ id: 'world_1', title: 'Toronto', museumMode: false }),
      getComfortPrefs: () => comfort,
      applyComfortPrefs: (next) => {
        comfort = { ...next };
      },
      getStageLook: () => 'classic',
      toggleAndSaveStageLook: () => undefined,
      isMuted: () => false,
      setMuted: () => undefined,
      getSave: () => createDefaultSave(1_700_000_000_000),
      getMolarFinishes: () => ['polished', 'empty', 'empty', 'empty', 'empty'],
      rebuildVictoryModel: () =>
        buildVictoryViewModel(
          report as unknown as Parameters<typeof buildVictoryViewModel>[0],
          { id: 'world_1', label: 'Toronto' },
          [
            { id: 'world_1', label: 'Toronto' },
            { id: 'world_2', label: 'New Orleans' },
          ],
          true,
          true,
          ['polished', 'empty', 'empty', 'empty', 'empty'],
          true,
          undefined,
          true,
        ),
      isInSanctuary: () => false,
      attachOverlayToActiveView: () => undefined,
      startCityTransition: () => true,
      beginReplayFinale: () => false,
      exitFinaleKeepVictory: () => false,
      pressViewToggle: () => undefined,
      holdInputNeutral: () => undefined,
      pulseUiTap: () => undefined,
      canGoHome: () => true,
      goHome: () => {
        wentHome++;
        return true;
      },
      returnToHome: () => {
        returnedHome++;
      },
      onStateChange: () => undefined,
    });
    return { ctrl, getReturnedHome: () => returnedHome, getWentHome: () => wentHome };
  }

  it('returns to Home from Settings, Cities, Pause, and Victory More menu', () => {
    const h = makeHarness();
    h.ctrl.openSettings(0, false, 'home');
    h.ctrl.handleEscape();
    expect(h.getReturnedHome()).toBe(1);

    h.ctrl.openCitySelector('home');
    h.ctrl.handleEscape();
    expect(h.getReturnedHome()).toBe(2);

    h.ctrl.openPause(0, false);
    h.ctrl.executePauseAction('home', false);
    expect(h.getWentHome()).toBe(1);

    h.ctrl.enterSanctuary();
    expect(h.ctrl.victoryVm?.moreButtons?.find((b) => b.id === 'home')).toBeDefined();
    h.ctrl.executeVictoryAction({ kind: 'goHome' });
    expect(h.getWentHome()).toBe(2);
  });
});

describe('Acid Rush launch from the painted Home card', () => {
  it.each([
    ['select', -1, false], ['confirm', 1, false], ['select', 1, true],
    ['confirm', 0, false], ['select', 0, true],
  ] as const)('checks the displayed city and completion on %s (stick %i, still eligible %s)', (button, stickX, eligible) => {
    vi.stubGlobal('document', { createElement: makeStubCanvas });
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const paint = new CabPaint();
    const save = createDefaultSave(1_700_000_000_000);
    save.worlds.world_1.completed = true;
    // Changing to another completed city must not start a challenge there either.
    save.worlds.world_2.completed = eligible;
    const starts: string[] = [];
    const home = new HomeWorld({
      paint,
      place: new PlaceSession({
        gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(),
        cabFrame: new THREE.Group(), comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera(),
      }),
      getSave: () => save,
      getFinishes: () => ['clean', 'empty', 'empty', 'empty', 'empty'],
      getReach: () => 'normal',
      isReducedMotion: () => true,
      isPassthrough: () => false,
      onTravel: () => { throw new Error('Unexpected travel'); },
      onAcidRush: (id) => starts.push(id),
      onOpenSettings: () => undefined,
      onOpenResults: () => undefined,
      onContinue: () => undefined,
      pulseUiTap: () => undefined,
    });
    const viewer = { x: 0, y: 1.45, z: 0, yaw: 0 };
    const step = (target?: 'prev' | 'acidRush' | 'acidRushStart', axis = 0) => {
      const point = target && home.cardButtonWorldCentre(target);
      if (target) expect(point).toBeTruthy();
      const rays = point ? [{ origin: viewer, direction: { x: point.x, y: point.y - viewer.y, z: point.z } }] : [];
      home.step({
        dt: 1 / 72, presenting: true, viewer, rays, actionRay: rays[0] ?? null, handTips: [], stickX: axis,
        selectPressed: !!target && button === 'select', confirmPressed: !!target && button === 'confirm',
      });
    };
    try {
      expect(home.begin({ hasUnfinishedRun: false })).toBe(true);
      step();
      // Home opens on the first unfinished city. Use the card to return to Toronto
      // so the stick is ready to change cities on the same frame as Start.
      expect(home.selectedWorldId).toBe(eligible ? 'world_3' : 'world_2');
      for (let i = 0; i < home.pinCount && home.selectedWorldId !== 'world_1'; i++) {
        step('prev');
        step();
      }
      expect(home.selectedWorldId).toBe('world_1');
      step('acidRush');
      step();
      if (!stickX) save.worlds.world_1.completed = eligible;
      step('acidRushStart', stickX);
      expect(home.selectedWorldId).toBe(stickX < 0 ? 'pulp_rescue' : stickX > 0 ? 'world_2' : 'world_1');
      expect(starts).toEqual(!stickX && eligible ? ['world_1'] : []);
      step();
      expect(home.cardButtonWorldCentre('acidRushStart')).toBeNull();
    } finally {
      home.exit();
      paint.dispose();
      vi.unstubAllGlobals();
    }
  });
});

describe('H2: HomeWorld 10 mount/exit cycles dispose cleanly without leaking into CabPaint', () => {
  it('leaves zero retained materials in CabPaint after 10 cycles', () => {
    const origDoc = (globalThis as unknown as { document?: unknown }).document;
    const origWin = (globalThis as unknown as { window?: unknown }).window;
    const origFetch = globalThis.fetch;
    (globalThis as unknown as { document: unknown }).document = { createElement: makeStubCanvas };
    (globalThis as unknown as { window: unknown }).window = { innerWidth: 1280, innerHeight: 720 };
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch;

    try {
      const paint = new CabPaint();
      const baseMade = (paint as unknown as { made: unknown[] }).made.length;
      const scene = new THREE.Scene();
      const rig = new THREE.Group();
      const room = new THREE.Group();
      const cabFrame = new THREE.Group();
      const comfortOverlay = new THREE.Mesh();
      const xrCamera = new THREE.PerspectiveCamera();
      const place = new PlaceSession({ gameplayScene: scene, rig, room, cabFrame, comfortOverlay, xrCamera });
      const reach: ReachPref = 'normal';
      const home = new HomeWorld({
        place,
        paint,
        getSave: () => createDefaultSave(1_700_000_000_000),
        getFinishes: () => ['pristine', 'empty', 'empty', 'empty', 'empty'],
        getReach: () => reach,
        isReducedMotion: () => true,
        isPassthrough: () => false,
        onTravel: () => undefined,
        onOpenSettings: () => undefined,
        onOpenResults: () => undefined,
        onContinue: () => undefined,
        pulseUiTap: () => undefined,
      });

      for (let i = 0; i < 10; i++) {
        expect(home.begin({ hasUnfinishedRun: i % 2 === 0 })).toBe(true);
        expect(place.holder).toBe('home');
        expect(home.pinCount).toBe(6);
        home.exit();
        expect(place.holder).toBeNull();
      }
      expect((paint as unknown as { made: unknown[] }).made.length).toBe(baseMade);

      // Regression: A/trigger still held on the frame Home opens must not immediately travel out.
      let travelled = 0;
      const homeGuard = new HomeWorld({
        place,
        paint,
        getSave: () => createDefaultSave(1_700_000_000_000),
        getFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'],
        getReach: () => reach,
        isReducedMotion: () => true,
        isPassthrough: () => false,
        onTravel: () => {
          travelled++;
        },
        onOpenSettings: () => undefined,
        onOpenResults: () => undefined,
        onContinue: () => undefined,
        pulseUiTap: () => undefined,
      });
      expect(homeGuard.begin({ hasUnfinishedRun: false })).toBe(true);
      // Also verify a fingertip already inside a pin when Home opens does not travel immediately.
      const pin0 = homeGuard.pinWorldCentre('world_1')!;
      homeGuard.step({ dt: 0.016, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], actionRay: null, selectPressed: true, handTips: [pin0], stickX: 0, confirmPressed: true });
      expect(travelled).toBe(0);
      homeGuard.step({ dt: 0.016, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], actionRay: null, selectPressed: false, handTips: [], stickX: 0, confirmPressed: false });
      const away = { origin: { x: 0, y: 1.45, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
      homeGuard.step({ dt: 0.016, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [away], actionRay: away, selectPressed: false, handTips: [], stickX: 0, confirmPressed: true });
      expect(travelled).toBe(1);
      homeGuard.exit();
      paint.dispose();
    } finally {
      (globalThis as unknown as { document?: unknown }).document = origDoc;
      (globalThis as unknown as { window?: unknown }).window = origWin;
      globalThis.fetch = origFetch;
    }
  });
});

describe('Home: the globe that turns', () => {
  const viewer = { x: 0, y: 1.45, z: 0, yaw: 0 };
  const idle = { dt: 0.05, presenting: true, viewer, rays: [], actionRay: null, selectPressed: false, handTips: [], stickX: 0, confirmPressed: false };

  function withHome(save: ReturnType<typeof createDefaultSave>, reduced: boolean, run: (home: HomeWorld, travelled: string[]) => void): void {
    const g = globalThis as unknown as { document?: unknown; window?: unknown };
    const before = { document: g.document, window: g.window, fetch: globalThis.fetch };
    g.document = { createElement: makeStubCanvas };
    g.window = { innerWidth: 1280, innerHeight: 720 };
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch;
    const paint = new CabPaint();
    const place = new PlaceSession({
      gameplayScene: new THREE.Scene(),
      rig: new THREE.Group(),
      room: new THREE.Group(),
      cabFrame: new THREE.Group(),
      comfortOverlay: new THREE.Mesh(),
      xrCamera: new THREE.PerspectiveCamera(),
    });
    const travelled: string[] = [];
    const home = new HomeWorld({
      place,
      paint,
      getSave: () => save,
      getFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'],
      getReach: () => 'normal',
      isReducedMotion: () => reduced,
      isPassthrough: () => false,
      onTravel: (id) => travelled.push(id),
      onOpenSettings: () => undefined,
      onOpenResults: () => undefined,
      onContinue: () => undefined,
      pulseUiTap: () => undefined,
    });
    try {
      expect(home.begin({ hasUnfinishedRun: false })).toBe(true);
      home.step(idle);
      run(home, travelled);
    } finally {
      home.exit();
      paint.dispose();
      g.document = before.document;
      g.window = before.window;
      globalThis.fetch = before.fetch;
    }
  }

  const rayAt = (pt: { x: number; y: number; z: number }) => ({
    origin: { x: 0, y: 1.45, z: 0 },
    direction: { x: pt.x, y: pt.y - 1.45, z: pt.z },
  });
  /** Where the chosen city sits when it has come round: in front of the globe's centre. */
  const isFront = (home: HomeWorld, id: string) => {
    const p = home.pinWorldCentre(id)!;
    return Math.abs(p.x) < 0.01 && p.z > -0.65 + 0.3;
  };

  it('opens on the first city not yet completed, already facing it', () => {
    const save = createDefaultSave(1_700_000_000_000);
    withHome(save, false, (home) => {
      expect(home.selectedWorldId).toBe('world_1');
      expect(isFront(home, 'world_1')).toBe(true);
    });
    for (const id of ['world_1', 'world_2']) save.worlds[id] = { ...save.worlds[id], completed: true };
    withHome(save, false, (home) => {
      expect(home.selectedWorldId).toBe('world_3');
      expect(isFront(home, 'world_3')).toBe(true);
    });
  });

  it('cannot point at, or touch, a city on the far side', () => {
    withHome(createDefaultSave(1_700_000_000_000), true, (home, travelled) => {
      const tokyo = home.pinWorldCentre('world_3')!;
      expect(home.hitTestTarget(rayAt(tokyo))).toBe(false);
      home.step({ ...idle, handTips: [tokyo] });
      expect(travelled).toEqual([]);
      expect(home.hitTestTarget(rayAt(home.pinWorldCentre('world_1')!))).toBe(true);
    });
  });

  function homeControllers(home: HomeWorld) {
    const input = new HomeInput();
    const router = new InputRouter();
    const controller = (handedness: 'left' | 'right') => ({
      handedness, targetRaySpace: handedness, targetRayMode: 'tracked-pointer',
      gamepad: { ...new VirtualPad(), mapping: 'xr-standard' },
    });
    const left = controller('left');
    const right = controller('right');
    const identity = new THREE.Matrix4().elements;
    const poses = new Map<unknown, number[]>();
    function aim(hand: 'left' | 'right', target: THREE.Vector3Like | null) {
      if (target === null) {
        poses.delete(hand);
        return;
      }
      const eye = new THREE.Vector3(viewer.x, viewer.y, viewer.z);
      poses.set(hand, new THREE.Matrix4().lookAt(eye, new THREE.Vector3().copy(target), new THREE.Vector3(0, 1, 0)).setPosition(eye).elements);
    }
    function step(reverse = false) {
      router.beginFrame(idle.dt, false, viewer);
      const routed = router.sample([left, right], {
        getPose(space) {
          const matrix = poses.get(space);
          return matrix ? { transform: { matrix } } : null;
        },
      }, {}, identity);
      if (reverse) routed.rays.reverse();
      home.step(input.sample(routed, idle.dt, true, viewer, null, null));
    }
    return { left: left.gamepad, right: right.gamepad, aim, step };
  }

  it.each([false, true])('uses only the pressing controller even with reversed ray order (%s)', (reverse) => {
    withHome(createDefaultSave(1_700_000_000_000), true, (home, travelled) => {
      const { left, right, aim, step } = homeControllers(home);
      aim('left', home.cardButtonWorldCentre('travel'));
      aim('right', { x: 0, y: 1.45, z: 2 });
      right.buttons[XR_BUTTON.trigger].pressed = true;
      step(reverse);
      expect(travelled).toEqual([]);
      // A held off-target ray cannot turn into a click by crossing a pin.
      aim('right', home.pinWorldCentre('world_5'));
      step(reverse);
      expect(travelled).toEqual([]);
      right.buttons[XR_BUTTON.trigger].pressed = false;
      step();
      aim('right', null);
      right.buttons[XR_BUTTON.trigger].pressed = true;
      step(reverse);
      aim('right', home.pinWorldCentre('world_5'));
      step(reverse);
      expect(travelled).toEqual([]);
      right.buttons[XR_BUTTON.trigger].pressed = false;
      step();
      right.buttons[XR_BUTTON.trigger].pressed = true;
      step(reverse);
      step(reverse);
      expect(travelled).toEqual(['world_5']);
      // The second controller can make its own fresh press while the first is held.
      aim('left', home.pinWorldCentre('world_1'));
      left.buttons[XR_BUTTON.trigger].pressed = true;
      step(reverse);
      expect(travelled).toEqual(['world_5', 'world_1']);
    });
  });

  it.each(['left', 'right'] as const)('A/X can confirm the city with the %s controller, without accepting another ray', (hand) => {
    withHome(createDefaultSave(1_700_000_000_000), true, (home, travelled) => {
      const controllers = homeControllers(home);
      controllers.aim(hand === 'left' ? 'right' : 'left', home.pinWorldCentre('world_5'));
      controllers[hand].buttons[XR_BUTTON.primary].pressed = true;
      controllers.step();
      expect(travelled).toEqual([]);
      controllers.aim(hand, { x: 0, y: 1.45, z: 1 });
      controllers.step();
      expect(travelled).toEqual([]);
      controllers[hand].buttons[XR_BUTTON.primary].pressed = false;
      controllers.step();
      // A different city was painted on hover. Repaint before accepting a fresh confirmation.
      controllers[hand].buttons[XR_BUTTON.primary].pressed = true;
      controllers.step();
      expect(travelled).toEqual([]);
      controllers.aim(hand === 'left' ? 'right' : 'left', null);
      controllers[hand].buttons[XR_BUTTON.primary].pressed = false;
      controllers.step();
      controllers[hand].buttons[XR_BUTTON.primary].pressed = true;
      controllers.step();
      controllers.step();
      expect(travelled).toEqual(['world_1']);
    });
  });

  it.each([XR_BUTTON.trigger, XR_BUTTON.primary])('repaints a changed selection before Travel on button %s', (button) => {
    withHome(createDefaultSave(1_700_000_000_000), true, (home, travelled) => {
      const { right, aim, step } = homeControllers(home);
      aim('right', home.cardButtonWorldCentre('travel'));
      right.axes[2] = 1;
      right.buttons[button].pressed = true;
      step();
      right.axes[2] = 0;
      step();
      expect(home.selectedWorldId).toBe('world_2');
      expect(travelled).toEqual([]);
      right.buttons[button].pressed = false;
      step();
      aim('right', home.cardButtonWorldCentre('travel'));
      right.buttons[button].pressed = true;
      step();
      step();
      expect(travelled).toEqual(['world_2']);
    });
  });

  it('binds pinches to the initiating hand, preserves a direct fingertip, and guards a held pinch after a menu', () => {
    withHome(createDefaultSave(1_700_000_000_000), true, (home, travelled) => {
      const input = new HomeInput();
      const router = new InputRouter();
      const routed = router.sample([], null, null, new THREE.Matrix4().elements);
      routed.modality = 'hands';
      const other: UiRay = { ...rayAt(home.cardButtonWorldCentre('travel')!), hand: 'right', id: 1, selecting: false, justSelected: false };
      const pinch: UiRay = { ...rayAt(home.pinWorldCentre('world_5')!), hand: 'left', id: 2, selecting: true, justSelected: true };
      const step = (tip: THREE.Vector3Like | null = null) => home.step(input.sample(routed, idle.dt, true, viewer, tip, null));
      routed.rays.push(other, pinch);
      routed.handSelect = true;
      home.guardInput();
      step();
      expect(travelled).toEqual([]);
      routed.handSelect = pinch.justSelected = pinch.selecting = false;
      step();
      routed.handSelect = pinch.justSelected = pinch.selecting = true;
      step();
      pinch.justSelected = false;
      step();
      expect(travelled).toEqual(['world_5']);
      routed.handSelect = pinch.selecting = false;
      const tip = home.pinWorldCentre('world_1')!;
      step(tip);
      step(tip);
      expect(travelled).toEqual(['world_5', 'world_1']);
    });
  });

  it('eases round in under a second, and at once under Reduce Motion', () => {
    for (const reduced of [false, true]) {
      withHome(createDefaultSave(1_700_000_000_000), reduced, (home) => {
        home.step({ ...idle, stickX: 1 });
        home.step({ ...idle, stickX: 1 });
        expect(home.selectedWorldId).toBe('world_2');
        expect(isFront(home, 'world_2')).toBe(reduced);
        for (let i = 0; i < 20; i++) home.step(idle);
        expect(isFront(home, 'world_2')).toBe(true);
      });
    }
  });

  it('reaches all six places with the card buttons', () => {
    withHome(createDefaultSave(1_700_000_000_000), true, (home) => {
      const seen = new Set<string>();
      for (let i = 0; i < 6; i++) {
        const next = home.cardButtonWorldCentre('next')!;
        const ray = rayAt(next);
        home.step({ ...idle, rays: [ray], actionRay: ray, selectPressed: true });
        home.step({ ...idle, rays: [rayAt(next)] });
        seen.add(home.selectedWorldId);
      }
      expect(seen.size).toBe(6);
      const prev = rayAt(home.cardButtonWorldCentre('prev')!);
      home.step({ ...idle, rays: [prev], actionRay: prev, selectPressed: true });
      expect(home.selectedWorldId).toBe('pulp_rescue');
    });
  });

  it('keeps one globe, sky and sun, and turns the sun with the room', () => {
    const g = globalThis as unknown as { document?: unknown };
    const before = g.document;
    g.document = { createElement: makeStubCanvas };
    try {
      const a = createPlaceSky('home');
      expect(createPlaceSky('home').group).toBe(a.group);
      expect(a.group.visible).toBe(true);
    } finally {
      g.document = before;
    }
    expect(homeEarth().material).toBe(homeEarth().material);
    withHome(createDefaultSave(1_700_000_000_000), true, (home) => {
      home.recenter({ ...viewer, yaw: Math.PI });
      const sun = homeEarth().material.uniforms.uSunDir.value as THREE.Vector3;
      expect(sun.x).toBeGreaterThan(0);
      expect(sun.z).toBeLessThan(0);
      expect(sun.length()).toBeCloseTo(1, 6);
      expect(HOME_SUN_DIR.x).toBeLessThan(0);
    });
  });

  it('gives places a sky with stars all round, and leaves the cab its own', () => {
    const lowest = (p: THREE.BufferAttribute) => Math.min(...Array.from({ length: p.count }, (_, i) => p.getY(i) / 38));
    const cab = buildCabSky(makeStubCanvas);
    const places = buildCabSky(makeStubCanvas, { starFloorY: PLACE_SKY.starFloorY, starCount: PLACE_SKY.starCount });
    const at = (s: typeof cab) => s.stars.geometry.getAttribute('position') as THREE.BufferAttribute;
    expect(at(cab).count).toBe(CAB_STAR_COUNT);
    expect(lowest(at(cab))).toBeGreaterThanOrEqual(-0.1201);
    expect(at(places).count).toBe(2200);
    expect(lowest(at(places))).toBeLessThan(-0.9);
    cab.dispose();
    places.dispose();
  });
});

describe('Home: the markers', () => {
  const viewer = { x: 0, y: 1.45, z: 0, yaw: 0 };
  const frame = { dt: 0.05, presenting: true, viewer, rays: [], actionRay: null, selectPressed: false, handTips: [], stickX: 0, confirmPressed: false };

  /** Serves the real files; `broken` names the ones that answer 404. */
  function stubWeb(broken: () => readonly string[]) {
    vi.stubGlobal('document', { createElement: makeStubCanvas });
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close: () => undefined }));
    vi.stubGlobal('fetch', async (url: string) => {
      if (broken().some((name) => url.includes(name))) return { ok: false, status: 404 };
      const bytes = readFileSync(resolve(`.${url.split('?')[0]}`));
      const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      return { ok: true, arrayBuffer: async () => data, blob: async () => new Blob([data]) };
    });
  }

  function makeHome(reduced = false) {
    const paint = new CabPaint();
    const state = { reduced, passthrough: false };
    const place = new PlaceSession({
      gameplayScene: new THREE.Scene(),
      rig: new THREE.Group(),
      room: new THREE.Group(),
      cabFrame: new THREE.Group(),
      comfortOverlay: new THREE.Mesh(),
      xrCamera: new THREE.PerspectiveCamera(),
    });
    const home = new HomeWorld({
      place,
      paint,
      getSave: () => createDefaultSave(1_700_000_000_000),
      getFinishes: () => ['pristine', 'empty', 'empty', 'empty', 'empty'],
      getReach: () => 'normal',
      isReducedMotion: () => state.reduced,
      isPassthrough: () => state.passthrough,
      onTravel: () => undefined,
      onOpenSettings: () => undefined,
      onOpenResults: () => undefined,
      onContinue: () => undefined,
      pulseUiTap: () => undefined,
    });
    const find = <T extends THREE.Object3D = THREE.Mesh>(name: string): T => home.activeScene!.getObjectByName(name) as unknown as T;
    const marker = (id: string) => find<THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>>(`quest-home-pin-${id}`);
    return { home, paint, state, find, marker };
  }

  const IDS = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue'];
  const tris = (m: THREE.Mesh) => (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3;

  function expectShaded(m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>) {
    expect(m.material).toBeInstanceOf(THREE.MeshMatcapMaterial);
    expect(m.material.vertexColors).toBe(true);
    expect(m.material.map).not.toBeNull();
    for (const name of ['position', 'normal', 'uv', 'color']) expect(m.geometry.getAttribute(name)).toBeDefined();
  }

  async function settled(home: HomeWorld, done: () => boolean) {
    await vi.waitFor(() => expect(done()).toBe(true));
    home.step(frame);
  }

  async function withWeb(broken: string[], run: () => Promise<void>) {
    disposeHomePropTextures();
    stubWeb(() => broken);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      await run();
    } finally {
      disposeHomePropTextures();
      warn.mockRestore();
      vi.unstubAllGlobals();
    }
  }

  it('leaves no flat-colour marker, before or after the models arrive', async () => {
    await withWeb([], async () => {
      const { home, find, marker } = makeHome();
      home.begin({ hasUnfinishedRun: false });
      const noFlatOnTheGlobe = () =>
        find<THREE.Group>('quest-home-globe').traverse((node) => {
          expect(node).not.toBeInstanceOf(THREE.InstancedMesh);
          const m = (node as THREE.Mesh).material;
          if (m instanceof THREE.MeshBasicMaterial) expect(m.map).not.toBeNull();
        });
      noFlatOnTheGlobe();
      for (const id of IDS) expectShaded(marker(id));
      expect(tris(marker('world_5'))).toBe(12);
      expect(tris(marker('pulp_rescue'))).toBe(8);
      await settled(home, () => home.hasMarkerModels);
      for (const id of IDS) expectShaded(marker(id));
      noFlatOnTheGlobe();
      expect(tris(marker('world_5'))).toBe(2500);
      expect(tris(marker('pulp_rescue'))).toBe(3000);
      const size = (id: string) => {
        marker(id).geometry.computeBoundingBox();
        return marker(id).geometry.boundingBox!.getSize(new THREE.Vector3());
      };
      const station = size('world_5');
      expect(Math.max(station.x, station.y, station.z)).toBeCloseTo(0.1, 5);
      expect(size('pulp_rescue').y).toBeCloseTo(0.08, 5);
      for (const id of IDS.slice(4)) expect(marker(id).geometry.boundingBox!.getCenter(new THREE.Vector3()).length()).toBeLessThan(1e-6);
      home.exit();
    });
  });

  it.each([
    ['vr_home_lamp', [2500, 3000], false],
    ['vr_home_station', [12, 3000], true],
    ['vr_home_rescue', [2500, 8], true],
  ] as const)('lets %s fail alone', async (file, [station, rescue], room) => {
    await withWeb([`${file}.mlp`], async () => {
      const { home, marker } = makeHome();
      home.begin({ hasUnfinishedRun: false });
      await settled(home, () => tris(marker('world_5')) === station && tris(marker('pulp_rescue')) === rescue && home.hasRoomProps === room);
      expectShaded(marker('world_5'));
      expectShaded(marker('pulp_rescue'));
      home.exit();
    });
  });

  it('takes the shelf and its stars away with the room in passthrough (E3)', async () => {
    await withWeb([], async () => {
      const { home, state, find } = makeHome();
      home.begin({ hasUnfinishedRun: false });
      const shelf = () => find<THREE.Group>('quest-home-shelf');
      home.step(frame);
      expect(shelf().visible).toBe(true);
      state.passthrough = true;
      home.step(frame);
      expect(shelf().visible).toBe(false);
      state.passthrough = false;
      home.step(frame);
      expect(shelf().visible).toBe(true);
      home.exit();
    });
  });

  it.each([
    ['Home prop', fetchPropPair],
    ['prologue sample', fetchSamplePair],
  ])('fails a %s whose picture answers an error, so it is asked for again (E3)', async (_name, fetchPair) => {
    await withWeb(['lamp.webp'], async () => {
      const dir = '/src/quest/assets/vr';
      await expect(fetchPair(`${dir}/vr_home_lamp.mlp`, `${dir}/vr_home_lamp.webp`, 4)).rejects.toThrow(/404/);
    });
  });

  it('frees every marker, glow and material it made, ten times over', async () => {
    await withWeb([], async () => {
      const { home, find, marker } = makeHome();
      for (let i = 0; i < 10; i++) {
        home.begin({ hasUnfinishedRun: false });
        const stands = [marker('world_5').geometry, marker('pulp_rescue').geometry];
        const made = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>(stands);
        const freed = new Set<unknown>();
        const watch = () => {
          for (const m of [...IDS.map((id) => marker(id)), find('quest-home-halo')]) {
            made.add(m.geometry);
            made.add(m.material as THREE.Material);
          }
          made.add((find('quest-home-halo').material as THREE.MeshBasicMaterial).map!);
          for (const thing of made) thing.addEventListener('dispose' as never, () => freed.add(thing));
        };
        // The first time round the stand-ins are swapped out while the listeners are already on.
        watch();
        await settled(home, () => home.hasMarkerModels);
        watch();
        home.exit();
        expect(freed.size).toBe(made.size);
      }
    });
  });

  it('glows behind the chosen place only while it is in sight, and holds still under Reduce Motion', async () => {
    await withWeb([], async () => {
      const { home, state, find, marker } = makeHome();
      home.begin({ hasUnfinishedRun: false });
      await settled(home, () => home.hasMarkerModels);
      const halo = () => find<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>('quest-home-halo');
      const offset = (id: string) => halo().getWorldPosition(new THREE.Vector3()).distanceTo(marker(id).getWorldPosition(new THREE.Vector3()));
      expect(halo().material.blending).toBe(THREE.AdditiveBlending);
      expect(halo().visible).toBe(true);
      expect(offset('world_1')).toBeLessThan(0.07);

      const sizes: number[] = [];
      for (let i = 0; i < 60; i++) {
        home.step(frame);
        sizes.push(halo().scale.x);
      }
      const mid = (Math.max(...sizes) + Math.min(...sizes)) / 2;
      expect(Math.max(...sizes) / mid - 1).toBeGreaterThan(0.05);
      expect(Math.max(...sizes) / mid - 1).toBeLessThanOrEqual(0.081);

      state.reduced = true;
      const pose = () => [halo().scale.x, marker('world_5').rotation.y, marker('pulp_rescue').position.y];
      home.step(frame);
      const still = pose();
      for (let i = 0; i < 20; i++) home.step(frame);
      expect(pose()).toEqual(still);

      // Round the far side: a viewer behind the globe cannot see Toronto, so nothing glows through it.
      home.step({ ...frame, viewer: { x: 0, y: 1.45, z: -2, yaw: 0 } });
      expect(halo().visible).toBe(false);

      home.step({ ...frame, stickX: 1 });
      home.step(frame);
      expect(offset('world_2')).toBeLessThan(0.07);
      home.exit();
    });
  });

  it('keeps the station clear of the Starlight Sparkle however it is turned', async () => {
    await withWeb([], async () => {
      const { home, find, marker } = makeHome(true);
      home.begin({ hasUnfinishedRun: false });
      await settled(home, () => home.hasMarkerModels);
      const station = marker('world_5');
      const molarBottom = new THREE.Box3().setFromObject(find('quest-home-sparkle-molar'), true).min.y;
      const bob = 0.012;
      let top = -Infinity;
      for (const scale of [1.28, 1.48]) {
        for (let deg = 0; deg < 360; deg += 5) {
          station.scale.setScalar(scale);
          station.rotation.y = (deg * Math.PI) / 180;
          top = Math.max(top, new THREE.Box3().setFromObject(station, true).max.y);
        }
      }
      expect(top).toBeLessThan(molarBottom - bob);
      home.exit();
    });
  });
});
