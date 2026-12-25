import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import { CellFlag } from '../src/engine/types';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { DEFAULT_COMFORT_PREFS } from '../src/quest/comfortPrefs';
import { FinaleSession } from '../src/quest/finale/finaleSession';
import { BURSTS, nextLookKey, RideWorld } from '../src/quest/finale/RideWorld';
import { loadRideKit, type RideKit, type RideModel } from '../src/quest/finale/rideKit';
import { RIDE_PLACES } from '../src/quest/finale/rideLayout';
import { DirtyPatchCache, type DirtySearchGrid } from '../src/quest/guide';
import { VrTranslator } from '../src/quest/i18n/vrText';
import { FrameErrorGate } from '../src/quest/loop';
import { OverlayCard } from '../src/quest/panel/OverlayCard';
import { OverlayController } from '../src/quest/panel/overlayController';
import { VICTORY_ARM_SEC, type VictoryViewModel } from '../src/quest/panel/victoryModel';
import { loadQuestSave, memoryStorage } from '../src/quest/save';
import { drawnMotes } from '../src/quest/stage/ambientMotes';
import { CabSkyline } from '../src/quest/stage/cabSkyline';
import { hookBasicNearFade } from '../src/quest/stage/closeUp';
import { QuestStage } from '../src/quest/stage/QuestStage';
import type { PropMesh } from '../src/quest/stage/propAssets';
// @ts-expect-error: plain .mjs module shared with scripts/quest, no types.
import { compareFrames, indexByNorm } from '../scripts/quest/webParity.mjs';

const ROOT = resolve(__dirname, '..');

function makePropMesh(): PropMesh {
  return {
    vertexCount: 3,
    indexCount: 3,
    materialCount: 1,
    min: [0, 0, 0],
    max: [1, 1, 0],
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    colors: new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1]),
    mask: null,
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    indices: new Uint16Array([0, 1, 2]),
  };
}

function makeFakeRideKit(
  city: string,
  opts?: { omitModel?: string; onClose?: () => void },
): RideKit {
  const models = new Map<string, RideModel>();
  const mesh = makePropMesh();
  const names = new Set<string>(['tooth_hero', 'maple_leaf', 'no_trumpet', 'blossom', 'gold_star']);
  for (const p of RIDE_PLACES[city] ?? []) names.add(p.model);
  if (opts?.omitModel) names.delete(opts.omitModel);
  for (const name of names) {
    models.set(name, { near: mesh, far: mesh });
  }
  const picture = {
    width: 4,
    height: 4,
    close: opts?.onClose ?? (() => undefined),
  } as unknown as ImageBitmap;
  return { models, picture };
}

function makeSampleVictory(overrides: Partial<VictoryViewModel> = {}): VictoryViewModel {
  return {
    title: 'Plaque City Clear!',
    subtitle: 'Sparkling clean enamel across Toronto.',
    heroBadge: 'MISSION CLEAR',
    hostCityLabel: 'Toronto',
    themeAccent: '#38bdf8',
    themeSecondary: '#5eead4',
    themeTagline: 'Lakefront Fireworks',
    won: true,
    campaignMastered: false,
    gradeLabel: 'Grade S',
    starCount: 4,
    totalScore: 8400,
    scoreText: '8,400',
    cleanText: '96%',
    timeText: '1:45',
    ionsText: '+350 F⁻',
    pillars: [
      { id: 'restoration', label: 'Surface Restoration', value: 4200, accent: '#38bdf8' },
      { id: 'technique', label: 'Gentle Brushing & Combos', value: 1800, accent: '#5eead4' },
      { id: 'ecology', label: 'Helper Germs (6/6)', value: 1400, accent: '#facc15' },
      { id: 'partime', label: 'Par Time (2:00)', value: 1000, accent: '#a78bfa' },
    ],
    lesson: {
      kind: 'pearl',
      badge: 'DENTAL PEARL',
      meta: '1955 • Molars',
      title: 'Enamel Crystals',
      body: 'Hydroxyapatite prisms shield your teeth.',
    },
    sparkleSummary: '1 of 5 cusps bright',
    newBest: false,
    upgradesText: null,
    buttons: [
      { id: 'primary', label: 'Next city', hint: 'A', primary: true, action: { kind: 'city', cityId: 'world_2' } },
      { id: 'secondary', label: 'Replay', hint: '', primary: false, action: { kind: 'replay' } },
      { id: 'more', label: 'More', hint: '', primary: false, action: { kind: 'openMore' } },
    ],
    moreButtons: [
      { id: 'finale', label: 'Watch the flight again', hint: 'X', primary: false, action: { kind: 'watchFinale', ending: false } },
      { id: 'cities', label: 'All cities', hint: '', primary: false, action: { kind: 'openCities' } },
      { id: 'back', label: 'Back', hint: 'B', primary: false, action: { kind: 'closeMore' } },
    ],
    ...overrides,
  };
}

function stubCanvas2D() {
  const grad = { addColorStop() {} };
  const fakeCtx = {
    font: '700 38px sans-serif',
    fillStyle: '#fff',
    strokeStyle: '#fff',
    lineWidth: 1,
    lineCap: 'round',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    clearRect() {},
    fillRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    createLinearGradient: () => grad,
    measureText: (s: string) => ({ width: s.length * 20 }),
    fillText() {},
  } as unknown as CanvasRenderingContext2D;
  vi.stubGlobal('document', {
    createElement: (tag: string) => (tag === 'canvas' ? { width: 0, height: 0, getContext: () => fakeCtx } : {}),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('C7: Code review bug reproductions', () => {
  it('Point 1: space flight (orbit_aurora) keeps mirror, quay, and water hidden after step(1, 1)', () => {
    const kit = makeFakeRideKit('orbit_aurora');
    const ride = new RideWorld('orbit_aurora', kit);
    ride.step(1, 1);
    expect(ride.root.getObjectByName('ride-mirror')?.visible).toBe(false);
    expect(ride.root.getObjectByName('ride-quay')?.visible).toBe(false);
    expect(ride.root.getObjectByName('ride-water')?.visible).toBe(false);
    ride.dispose();
  });

  it('E3: the hug lets every burst finish, and its sea and sky flash with them', () => {
    const ride = new RideWorld('grand', makeFakeRideKit('grand'));
    const { uT, uFlash } = (ride as unknown as { shared: Record<string, THREE.IUniform> }).shared;
    const flash = uFlash.value as THREE.Color;
    const face = new THREE.Object3D();
    const lastEnd = Math.max(...BURSTS.map((b) => b.t)) + 3;
    for (const show of ['hug', 'celebrate'] as const) {
      let latest = 0;
      let lit = 0;
      for (let clock = 55; clock < 72; clock += 0.05) {
        if (show === 'hug') {
          // The ride itself has stopped at its end, long after the last burst.
          ride.step(34, clock, 34, 34);
          ride.hug(1, clock, face, false);
        } else ride.celebrate(clock, { won: true, roomShowing: false, still: false });
        latest = Math.max(latest, uT.value as number);
        if (flash.r + flash.g + flash.b > 0) lit++;
      }
      expect(latest).toBeGreaterThan(lastEnd - 0.1);
      expect(lit).toBeGreaterThan(100);
    }
    // A lost city has no fireworks, so nothing lights the walls.
    for (let clock = 55; clock < 72; clock += 0.05) {
      ride.celebrate(clock, { won: false, roomShowing: false, still: false });
      expect(flash.r + flash.g + flash.b).toBe(0);
    }
    // Beside the tooth of the hug (1.3 m to each side, 5 m away) and not behind it; where they are aimed in the flight.
    const { uApart } = (ride as unknown as { shared: Record<string, THREE.IUniform> }).shared;
    ride.step(34, 57, 34, 34);
    expect(uApart.value).toBe(0);
    ride.hug(1, 57, face, false);
    for (const b of BURSTS) expect(Math.abs(b.x + Math.sign(b.x) * uApart.value) / -(b.z + 45)).toBeGreaterThan(1.3 / 5);
    // Reduce Motion: no fireworks, no flashes.
    ride.step(34, 0, 34, 34, true);
    ride.hug(1, 57, face, true);
    expect(flash.r + flash.g + flash.b).toBe(0);
    ride.dispose();
  });

  it('E4: the ride sky is drawn after the city it hides behind', () => {
    const ride = new RideWorld('toronto', makeFakeRideKit('toronto'));
    const order = (name: string) => ride.root.getObjectByName(name)!.renderOrder;
    const dome = ride.root.getObjectByName('ride-sky') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(dome.material.transparent).toBe(false);
    for (const name of ['ride-city', 'ride-mirror']) expect(order('ride-sky')).toBeGreaterThan(order(name));
    ride.dispose();
  });

  it('Point 2: grand ending sky stays on grand look instead of drifting to Toronto', () => {
    expect(nextLookKey('grand')).toBe('grand');
    expect(nextLookKey('toronto')).toBe('new_orleans');
    expect(nextLookKey('orbit_aurora')).toBe('toronto');
    const kit = makeFakeRideKit('grand');
    const ride = new RideWorld('grand', kit);
    ride.step(0, 0);
    const skyMesh = ride.root.getObjectByName('ride-sky') as THREE.Mesh;
    const skyMat = skyMesh.material as THREE.ShaderMaterial;
    const startLow = (skyMat.uniforms.uSkyLow.value as THREE.Color).clone();
    // At t = 34 (past RING_FLIGHT.start + 4), arrive === 1.0 -> lerps to `next` look!
    ride.step(34, 1);
    const endLow = skyMat.uniforms.uSkyLow.value as THREE.Color;
    expect(endLow.r).toBeCloseTo(startLow.r, 5);
    expect(endLow.g).toBeCloseTo(startLow.g, 5);
    expect(endLow.b).toBeCloseTo(startLow.b, 5);
    ride.dispose();
  });

  it('Point 3: RideWorld.dispose closes its bitmap and loadRideKit closes decoded bitmap on decode failure', async () => {
    let closed = 0;
    const kit = makeFakeRideKit('toronto', { onClose: () => { closed++; } });
    const ride = new RideWorld('toronto', kit);
    ride.dispose();
    expect(closed).toBe(1);

    // loadRideKit with bad MLK1 bytes after createImageBitmap succeeded must close the bitmap.
    let loadedClosed = 0;
    const fakeBitmap = { width: 4, height: 4, close: () => { loadedClosed++; } } as unknown as ImageBitmap;
    vi.stubGlobal('createImageBitmap', vi.fn(async () => fakeBitmap));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]).buffer,
        blob: async () => new Blob([new Uint8Array([1, 2, 3])]),
        url,
      })),
    );
    await expect(loadRideKit('toronto')).rejects.toThrow(/MLK1/);
    expect(loadedClosed).toBe(1);

    // loadRideKit when kit fetch rejects after createImageBitmap succeeded must also close the bitmap.
    let rejectClosed = 0;
    const fakeBitmap2 = { width: 4, height: 4, close: () => { rejectClosed++; } } as unknown as ImageBitmap;
    vi.stubGlobal('createImageBitmap', vi.fn(async () => fakeBitmap2));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('.mlk')) {
          return { ok: false, status: 500, arrayBuffer: async () => new ArrayBuffer(0), blob: async () => new Blob([]) };
        }
        return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0), blob: async () => new Blob([new Uint8Array([1])]) };
      }),
    );
    await expect(loadRideKit('toronto')).rejects.toThrow(/500/);
    expect(rejectClosed).toBe(1);

    // Missing model throws in RideWorld, and FinaleSession.begin catches and closes every picture it had
    // decoded (the kit's and the flight's own), each once.
    stubCanvas2D();
    const sessionPicClosed: number[] = [];
    const sessionBitmap = () => {
      const i = sessionPicClosed.push(0) - 1;
      return { width: 4, height: 4, close: () => { sessionPicClosed[i]++; } } as unknown as ImageBitmap;
    };
    // Valid MLK1 header with empty JSON list `[]` -> loadRideKit succeeds, new RideWorld throws missing model.
    const emptyMlk = new Uint8Array([0x4d, 0x4c, 0x4b, 0x31, 2, 0, 0, 0, 0x5b, 0x5d]);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => sessionBitmap()));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => emptyMlk.buffer.slice(0),
        blob: async () => new Blob([new Uint8Array([1])]),
      })),
    );
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fs = new FinaleSession({
      renderer: {
        capabilities: { getMaxAnisotropy: () => 4 },
        xr: { isPresenting: false, getCamera: () => new THREE.PerspectiveCamera() },
      } as unknown as THREE.WebGLRenderer,
      gameplayScene: new THREE.Scene(),
      rig: new THREE.Group(),
      room: new THREE.Group(),
      cabFrame: new THREE.Group(),
      comfortOverlay: new THREE.Group(),
      xrCamera: new THREE.PerspectiveCamera(),
      overlayCard: { hide: () => undefined } as unknown as OverlayCard,
      soundEngine: { stopFinaleSong: () => undefined, setFinaleDucked: () => undefined } as unknown as never,
      cabAudio: { setLive: () => undefined } as unknown as never,
      haptics: { pulseBoth: () => undefined } as unknown as never,
      isReducedMotion: () => true,
      isPassthrough: () => false,
      onEnterSanctuary: () => undefined,
      onExitSanctuary: () => undefined,
    });
    fs.begin({
      report: {
        worldId: 'world_1',
        won: true,
        firstTimeCampaignClear: false,
        cleanPercent: 95,
        timeSec: 100,
        grade: 'S',
        stars: 4,
        totalScore: 8000,
        ionsEarned: 300,
        newBest: false,
        allGold: false,
        pillars: [],
        upgradesUnlocked: [],
        hostCity: 'Toronto',
      } as unknown as never,
      finishes: ['polished', 'empty', 'empty', 'empty', 'empty'],
    });
    // Wait for loadRideKit -> new RideWorld throw -> catch -> kit.picture.close().
    await new Promise((r) => setTimeout(r, 20));
    expect(sessionPicClosed.length).toBeGreaterThan(0);
    expect(sessionPicClosed).toEqual(sessionPicClosed.map(() => 1));
    fs.exit();
    warnSpy.mockRestore();
    const fsSrc = readFileSync(join(ROOT, 'src/quest/finale/finaleSession.ts'), 'utf8');
    expect(fsSrc).not.toContain('closePic');
  });

  it('Point 4: FrameErrorGate reports only the first failure in a streak and resets on success', () => {
    const gate = new FrameErrorGate();
    expect(gate.onError()).toBe(true);
    expect(gate.onError()).toBe(false);
    expect(gate.onError()).toBe(false);
    expect(gate.suppressed).toBe(2);
    gate.onSuccess();
    expect(gate.suppressed).toBe(0);
    expect(gate.onError()).toBe(true);
  });

  it('Point 4 & 5 & 9 (main.ts): animation loop throttles repeated errors, saves flush on visibilitychange, finaleNeedsRecenter clears on mount/end, and eye updates before syncBeacons', () => {
    const mainSrc = readFileSync(join(ROOT, 'src/quest/main.ts'), 'utf8');
    // Point 4: setAnimationLoop must gate consecutive errors instead of calling report(err) every failing frame.
    expect(mainSrc).not.toMatch(/renderer\.setAnimationLoop\(\(timeMs: number, frame\?: XRFrame\) => \{\s*try \{\s*drawFrame\(timeMs, frame \?\? null\);\s*\} catch \(err\) \{\s*report\(err\);\s*\}\s*\}\);/);
    // Point 5: flushIfChanged called inside document visibilitychange -> hidden AND XR session visibilitychange !== 'visible'.
    expect(mainSrc).toMatch(/document\.addEventListener\('visibilitychange',\s*\(\)\s*=>\s*\{\s*if\s*\(document\.visibilityState\s*===\s*'hidden'\)\s*\{\s*saves\.flushIfChanged\(\);/);
    expect(mainSrc).toMatch(/started\.addEventListener\('visibilitychange',\s*\(\)\s*=>\s*\{[^}]*if\s*\(started\.visibilityState\s*!==\s*'visible'\)\s*\{[^}]*saves\.flushIfChanged\(\);/);
    // Point 9: mountChoice and onSessionEnd clear finaleNeedsRecenter; drawFrame reads eye before syncBeacons.
    const mountIdx = mainSrc.indexOf('function mountChoice(');
    const mountEnd = mainSrc.indexOf('\nfunction ', mountIdx + 10);
    expect(mainSrc.slice(mountIdx, mountEnd)).toContain('finaleNeedsRecenter = false');
    const endIdx = mainSrc.indexOf('function onSessionEnd(');
    const endEnd = mainSrc.indexOf('\nfunction ', endIdx + 10);
    expect(mainSrc.slice(endIdx, endEnd)).toContain('finaleNeedsRecenter = false');
    const drawIdx = mainSrc.indexOf('function drawFrame(');
    const drawBody = mainSrc.slice(drawIdx);
    const eyeIdx = drawBody.indexOf('camera.getWorldPosition(eye);');
    const syncIdx = drawBody.indexOf('if (inCab) syncBeacons();');
    expect(eyeIdx).toBeGreaterThan(0);
    expect(syncIdx).toBeGreaterThan(eyeIdx);
  });

  it('Point 6: OverlayController never falls back to button 0 when selected is out of range', () => {
    const actions: string[] = [];
    const vm = makeSampleVictory();
    const ctrl = new OverlayController({
      card: {
        hide: () => undefined,
        hitTest: () => null,
        showVictory: () => undefined,
        showPause: () => undefined,
        showSettings: () => undefined,
        showCities: () => undefined,
      },
      getCurrentCity: () => ({ id: 'world_1', title: 'Toronto', museumMode: false }),
      getPlayableCities: () => [{ id: 'world_1', label: 'Toronto' }],
      getFallbackCityId: () => 'world_1',
      getComfortPrefs: () => DEFAULT_COMFORT_PREFS,
      applyComfortPrefs: () => undefined,
      getStageLook: () => 'classic',
      toggleAndSaveStageLook: () => undefined,
      isMuted: () => false,
      setMuted: () => undefined,
      getSave: () => createDefaultSave(),
      getMolarFinishes: () => ['empty', 'empty', 'empty', 'empty', 'empty'],
      rebuildVictoryModel: () => vm,
      isInSanctuary: () => false,
      attachOverlayToActiveView: () => undefined,
      startCityTransition: (id) => {
        actions.push(`city:${id}`);
        return true;
      },
      beginReplayFinale: (ending) => {
        actions.push(`replayFinale:${ending}`);
        return true;
      },
      exitFinaleKeepVictory: () => {
        actions.push('exitFinale');
        return true;
      },
      pressViewToggle: () => actions.push('toggleView'),
      holdInputNeutral: () => actions.push('neutral'),
      pulseUiTap: () => undefined,
      onStateChange: () => undefined,
    });

    // Pause card: out-of-range selected + A press and handleEnter must NOT trigger Resume (button 0).
    ctrl.openPause(0, false);
    ctrl.step({ dt: 0.05, presenting: false, away: false, reducedMotion: false, levels: { a: false, b: false, y: false, trigger: false, stickY: 0 }, ray: null });
    ctrl.selected = 99;
    ctrl.handleEnter();
    expect(ctrl.mode).toBe('pause');
    expect(ctrl.selected).toBeLessThan(ctrl.activePauseButtons.length);

    ctrl.selected = 99;
    ctrl.step({ dt: 0.05, presenting: false, away: false, reducedMotion: false, levels: { a: true, b: false, y: false, trigger: false, stickY: 0 }, ray: null });
    expect(ctrl.mode).toBe('pause');
    expect(actions).toEqual([]);
    // Even without an A press, stepping clamps an out-of-range selection so the highlight stays on a real button.
    ctrl.selected = 99;
    ctrl.step({ dt: 0.05, presenting: false, away: false, reducedMotion: false, levels: { a: false, b: false, y: false, trigger: false, stickY: 0 }, ray: null });
    expect(ctrl.selected).toBe(ctrl.activePauseButtons.length - 1);

    // Victory main & more views: out-of-range selected + A press / handleEnter must NOT trigger button 0 (Next city / replayFinale).
    ctrl.enterSanctuary();
    // Advance past VICTORY_ARM_SEC so presses are armed.
    ctrl.step({ dt: VICTORY_ARM_SEC + 0.1, presenting: false, away: false, reducedMotion: true, levels: { a: false, b: false, y: false, trigger: false, stickY: 0 }, ray: null });
    expect(ctrl.isArmed).toBe(true);
    ctrl.selected = 99;
    ctrl.handleEnter();
    expect(actions).toEqual([]);

    ctrl.selected = 99;
    ctrl.step({ dt: 0.05, presenting: false, away: false, reducedMotion: true, levels: { a: true, b: false, y: false, trigger: false, stickY: 0 }, ray: null });
    expect(actions).toEqual([]);

    ctrl.victoryMoreOpen = true;
    ctrl.step({ dt: 0.05, presenting: false, away: false, reducedMotion: true, levels: { a: false, b: false, y: false, trigger: false, stickY: 0 }, ray: null });
    ctrl.selected = 99;
    ctrl.step({ dt: 0.05, presenting: false, away: false, reducedMotion: true, levels: { a: true, b: false, y: false, trigger: false, stickY: 0 }, ray: null });
    expect(actions).toEqual([]);
  });

  it('Point 7: OverlayCard.showVictory redraws when any drawn VictoryViewModel field changes', () => {
    stubCanvas2D();
    let clock = 0;
    const card = new OverlayCard(8, () => (clock += 100));
    const base = makeSampleVictory();
    card.showVictory(base, 1, 0, null, 1, false, { view: 'result' });
    let lastVer = card.canvasTexture.version;

    const mutations: Array<[string, Partial<VictoryViewModel>]> = [
      ['subtitle', { subtitle: 'Even cleaner!' }],
      ['heroBadge', { heroBadge: 'GOLD RUN' }],
      ['hostCityLabel', { hostCityLabel: 'New Orleans' }],
      ['themeSecondary', { themeSecondary: '#facc15' }],
      ['themeTagline', { themeTagline: 'Mardi Gras Second Line' }],
      ['campaignMastered', { campaignMastered: true }],
      ['newBest', { newBest: true }],
      ['sparkleSummary', { sparkleSummary: '5 of 5 cusps bright' }],
      ['cleanText', { cleanText: '99%' }],
      ['timeText', { timeText: '1:12' }],
      ['ionsText', { ionsText: '+500 F⁻' }],
      ['upgradesText', { upgradesText: 'Bass Brush unlocked' }],
      ['pillars', { pillars: base.pillars.map((p, i) => (i === 0 ? { ...p, value: 4999 } : p)) }],
      ['lesson', { lesson: { ...base.lesson, title: 'Fluoride Shield' } }],
    ];
    for (const [field, patch] of mutations) {
      const next = makeSampleVictory(patch);
      card.showVictory(next, 1, 0, null, 1, false, { view: 'result' });
      expect(card.canvasTexture.version, `showVictory should redraw when ${field} changes`).toBeGreaterThan(lastVer);
      lastVer = card.canvasTexture.version;
    }
    card.dispose();
  });

  it('Point 8: VrTranslator keeps prior language & shared language on loader failure, and turns undefined slots into empty string', async () => {
    let sharedLang = 'en';
    const tr = new VrTranslator(
      {
        './locales/vr-de.json': async () => ({ default: { Settings: 'Einstellungen', 'Hello {0} {1}': 'Hallo {0} {1}' } }),
        './locales/vr-fr.json': async () => {
          throw new Error('network error');
        },
      },
      (s) => s,
      async (l) => {
        sharedLang = l;
      },
    );

    await tr.setLanguage('de');
    expect(tr.getLanguage()).toBe('de');
    expect(sharedLang).toBe('de');
    expect(tr.t('Settings')).toBe('Einstellungen');

    // Loading 'fr' fails -> must keep 'de' for both VR and shared translator!
    await tr.setLanguage('fr');
    expect(tr.getLanguage()).toBe('de');
    expect(sharedLang).toBe('de');
    expect(tr.t('Settings')).toBe('Einstellungen');

    // Undefined slot becomes empty string, never "undefined", while missing {1} stays {1}.
    expect(tr.t('Hello {0} {1}', undefined as unknown as string)).toBe('Hallo  {1}');
    await tr.setLanguage('en');
    expect(tr.t('Hello {0} {1}', undefined as unknown as string)).toBe('Hello  {1}');
  });

  it('Point 9: DirtyPatchCache uses 1024 multiplier, QuestStage spawns bubbles on first cab frame, CabSkyline disposes on throw, and hookBasicNearFade fails loudly', () => {
    // 1. DirtyPatchCache binId collision test at region 64 vs baseBinId 1, region 0.
    // CELL_SIZE = 0.25 -> gridW = 32 spans wx = 0.125..7.875 across bin 0 ([0,4)) and bin 1 ([4,8)).
    const grid: DirtySearchGrid = {
      worldWidth: 64,
      worldDepth: 32,
      gridW: 32,
      gridH: 8,
      density: new Float32Array(32 * 8).fill(1),
      flags: new Uint8Array(32 * 8).fill(CellFlag.PAINTABLE),
      districtIdxMap: new Int8Array(32 * 8).fill(0),
    };
    // wx < 4 -> bx=0 (baseBinId=0), region 64 -> old binId = 0*64 + 65 = 65; new = 0*1024 + 65 = 65.
    // 4 <= wx < 8 -> bx=1 (baseBinId=1), region 0 -> old binId = 1*64 + 1 = 65 (COLLISION!); new = 1*1024 + 1 = 1025.
    const regionOf = (x: number) => (x < 4 ? 64 : 0);
    const cache = DirtyPatchCache.build(grid, [{ id: 'd0', name: 'D0', subtitle: '', bounds: { minX: 0, maxX: 64, minZ: 0, maxZ: 32 } }], true, regionOf);
    const t1 = cache.nearestDirtyPatch(0, { x: 2, z: 1 }, null);
    const t2 = cache.nearestDirtyPatch(0, { x: 6, z: 1 }, null);
    expect(t1).not.toBeNull();
    expect(t2).not.toBeNull();
    expect(t1!.binId).toBe(65);
    expect(t2!.binId).toBe(1025);
    expect(t1!.binId).not.toBe(t2!.binId);

    // 2. CabSkyline constructor disposes already-built geometries when a later mesh fails.
    const backdrop = new CitySkylineBackdrop(plaqueCityCartridge);
    const disposeSpy = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
    let sphereCalls = 0;
    const origCompute = THREE.BufferGeometry.prototype.computeBoundingSphere;
    const sphereSpy = vi.spyOn(THREE.BufferGeometry.prototype, 'computeBoundingSphere').mockImplementation(function (this: THREE.BufferGeometry) {
      sphereCalls++;
      if (sphereCalls === 3) throw new Error('boom mid-build');
      return origCompute.call(this);
    });
    expect(() => new CabSkyline(plaqueCityCartridge, backdrop)).toThrow(/boom mid-build/);
    expect(disposeSpy.mock.calls.length).toBeGreaterThanOrEqual(3);
    sphereSpy.mockRestore();
    disposeSpy.mockRestore();
    backdrop.dispose();

    // 2. QuestStage first cab frame mound pop spawns bubbles (motes.update must run BEFORE bubblesAt).
    const bus = new EventBus();
    const saves = loadQuestSave(bus, memoryStorage());
    const stage = new QuestStage();
    const mounted = stage.mount(plaqueCityCartridge, saves.getSave(), 'classic');
    stage.setCabView(true, false);
    const eye = { x: mounted.session.probePos.x, y: 1.2, z: mounted.session.probePos.z };
    // First update populates mounds around eye (motes.points starts visible=false, then updates at end).
    // Reset motes.points.visible = false to simulate the very first cab frame with an immediate pop!
    stage.update({ frameDt: 0.016, nowSec: 1.0, view: 'cab', eye, metresPerUnit: 1, reducedMotion: false });
    // Now wipe a cell that currently holds a shown mound, force motes hidden (as on first cab entry), and update once.
    const dirtyCell = mounted.session.grid.density.findIndex((d, idx) => d > 0.5 && (mounted.session.grid.flags[idx] & CellFlag.PAINTABLE) !== 0);
    expect(dirtyCell).toBeGreaterThanOrEqual(0);
    // Clean ALL cells near eye so mounds pop on this frame, after simulating fresh cab entry (motes hidden + bubbles reset).
    stage.motes.resetBubbles();
    stage.motes.points.visible = false;
    mounted.session.grid.density.fill(0);
    const res = stage.update({ frameDt: 0.016, nowSec: 2.0, view: 'cab', eye, metresPerUnit: 1, reducedMotion: false });
    expect(res.moundPops.length).toBeGreaterThan(0);
    const bubbles = drawnMotes(stage.motes, eye, 2.05).filter((m) => m.kind === 'bubble');
    expect(bubbles.length).toBeGreaterThan(0);
    stage.dispose();

    // 3. hookBasicNearFade throws when any anchor fails to match.
    const mat = new THREE.MeshBasicMaterial();
    hookBasicNearFade(mat, { value: new THREE.Vector4(1, 1, 1, 2) }, false, false);
    const badShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: 'void main() {}', // missing #include <project_vertex>
      fragmentShader: 'void main() { #include <opaque_fragment> }',
    };
    expect(() => mat.onBeforeCompile(badShader as never, {} as never)).toThrow(/project_vertex/);
    const badFragShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: 'void main() { #include <project_vertex> }',
      fragmentShader: 'void main() {}', // missing #include <opaque_fragment>
    };
    expect(() => mat.onBeforeCompile(badFragShader as never, {} as never)).toThrow(/opaque_fragment/);
    mat.dispose();
  });

  it('Point 10: scripts/quest/webParity.mjs rejects mismatched frame lengths, colliding norm() names, and drops stale comment', () => {
    const src = readFileSync(join(ROOT, 'scripts/quest/webParity.mjs'), 'utf8');
    expect(src).not.toContain('Empty until such a task lands.');
    expect(() => compareFrames(Buffer.alloc(16), Buffer.alloc(32))).toThrow(/length mismatch/i);
    expect(compareFrames(Buffer.from([10, 20, 30, 255]), Buffer.from([11, 20, 30, 255]))).toEqual({ max: 1, differing: 1 });
    expect(() => indexByNorm(['assets/index-AAA.js', 'assets/index-BBB.js'])).toThrow(/collision/i);
    expect(indexByNorm(['assets/index-AAA.js', 'sw.js']).size).toBe(2);
  });
});
