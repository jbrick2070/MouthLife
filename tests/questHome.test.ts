import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { latLonToUnitVec3 } from '../src/engine/render/OrbitalEarthBackdrop';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { DEFAULT_COMFORT_PREFS, type ReachPref } from '../src/quest/comfortPrefs';
import { OverlayController } from '../src/quest/panel/overlayController';
import { buildVictoryViewModel } from '../src/quest/panel/victoryModel';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import {
  HOME_MIN_PIN_SPACING_M,
  latLonToUnitVec3Plain,
  minPinDistanceM,
  pickPin,
  pinPositions,
  reachDistanceM,
  sparkleLit,
  touchPin,
} from '../src/quest/places/homeLayout';
import { HomeWorld } from '../src/quest/places/HomeWorld';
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
    const step = (target?: 'acidRush' | 'acidRushStart', axis = 0) => {
      const point = target && home.cardButtonWorldCentre(target);
      if (target) expect(point).toBeTruthy();
      const rays = point ? [{ origin: viewer, direction: { x: point.x, y: point.y - viewer.y, z: point.z } }] : [];
      home.step({
        dt: 1 / 72, presenting: true, viewer, rays, handTips: [], stickX: axis,
        selectPressed: !!target && button === 'select', confirmPressed: !!target && button === 'confirm',
      });
    };
    try {
      expect(home.begin({ hasUnfinishedRun: false })).toBe(true);
      step();
      step('acidRush');
      step();
      if (!stickX) save.worlds.world_1.completed = eligible;
      step('acidRushStart', stickX);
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
      homeGuard.step({ dt: 0.016, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: true, handTips: [pin0], stickX: 0, confirmPressed: true });
      expect(travelled).toBe(0);
      homeGuard.step({ dt: 0.016, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: false, handTips: [], stickX: 0, confirmPressed: false });
      homeGuard.step({ dt: 0.016, presenting: true, viewer: { x: 0, y: 1.45, z: 0, yaw: 0 }, rays: [], selectPressed: false, handTips: [], stickX: 0, confirmPressed: true });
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
